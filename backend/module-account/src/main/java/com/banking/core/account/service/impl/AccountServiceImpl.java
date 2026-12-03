package com.banking.core.account.service.impl;

import com.banking.core.account.api.dto.request.OpenAccountRequest;
import com.banking.core.account.api.dto.response.AccountResponse;
import com.banking.core.account.domain.entity.Account;
import com.banking.core.account.domain.enums.AccountStatus;
import com.banking.core.account.domain.enums.AccountType;
import com.banking.core.account.domain.exception.AccountException;
import com.banking.core.account.domain.repository.AccountRepository;
import com.banking.core.account.service.AccountService;
import com.banking.core.audit.exposed.AuditApi;
import com.banking.core.auth.domain.enums.Role;
import com.banking.core.common.exception.ErrorCode;
import com.banking.core.common.exception.ResourceNotFoundException;
import com.banking.core.customer.exposed.CustomerApi;
import com.banking.core.customer.exposed.CustomerSummaryDto;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.security.SecureRandom;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Implementation of AccountService handling account lifecycle and REST-facing operations.
 */
@Service
@RequiredArgsConstructor
public class AccountServiceImpl implements AccountService {

    private static final Logger log = LoggerFactory.getLogger(AccountServiceImpl.class);
    private static final SecureRandom RANDOM_GENERATOR = new SecureRandom();
    private static final DateTimeFormatter ACC_DATE_FORMAT = DateTimeFormatter.ofPattern("yyyyMMdd");

    private final AccountRepository accountRepository;
    private final CustomerApi customerApi;
    private final AuditApi auditApi;

    // =========================================================================
    // AccountService — called by AccountController
    // =========================================================================

    /**
     * Opens a new bank account after verifying that the customer exists and is ACTIVE.
     * Generates a unique account number in the format "ACC-YYYYMMDD-NNNNNN".
     */
    @Override
    @Transactional
    public AccountResponse openAccount(OpenAccountRequest request, UUID requesterUserId, Role requesterRole) {
        UUID customerId = UUID.fromString(request.customerId());

        // Verify customer exists and is ACTIVE
        CustomerSummaryDto customerSummary = customerApi.findCustomerById(customerId)
                .orElseThrow(() -> ResourceNotFoundException.withMessageCode(
                        ErrorCode.CUSTOMER_NOT_FOUND, "error.customer.not_found.by_id", customerId));

        if (!customerApi.isCustomerActive(customerId)) {
            throw AccountException.withMessageCode(
                    ErrorCode.CUSTOMER_INVALID_STATUS, "error.customer.inactive_for_account");
        }

        // IDOR: CUSTOMER role can only open an account for themselves
        verifyAccountOwnershipIfCustomerRole(customerSummary, requesterUserId, requesterRole);

        // SYSTEM account type is reserved for internal use
        if (request.accountType() == AccountType.SYSTEM) {
            throw AccountException.withMessageCode(
                    ErrorCode.INVALID_REQUEST_PAYLOAD, "error.account.system_type_reserved");
        }

        String accountNumber = generateUniqueAccountNumber();
        String normalizedCurrency = request.currency().toUpperCase();

        Account newAccount = Account.builder()
                .customerId(customerId)
                .accountNumber(accountNumber)
                .accountType(request.accountType())
                .currency(normalizedCurrency)
                .balance(BigDecimal.ZERO)
                .status(AccountStatus.ACTIVE)
                .build();

        Account savedAccount = accountRepository.save(newAccount);
        log.info("Opened account id={} number={} for customer={}", savedAccount.getId(), accountNumber, customerId);
        auditApi.recordAuditLog(
                requesterUserId != null ? requesterUserId.toString() : "SYSTEM",
                requesterRole != null ? requesterRole.name() : "SYSTEM",
                "ACCOUNT_OPENED", "ACCOUNT", savedAccount.getId().toString(),
                null, "SUCCESS", "accountNumber=" + accountNumber + ", currency=" + normalizedCurrency);

        return mapToAccountResponse(savedAccount);
    }

    /**
     * Retrieves account details by ID with CUSTOMER role IDOR check.
     */
    @Override
    @Transactional(readOnly = true)
    public AccountResponse getAccountById(UUID accountId, UUID requesterUserId, Role requesterRole) {
        Account account = findAccountOrThrow(accountId);
        verifyAccountAccessIfCustomerRole(account, requesterUserId, requesterRole);
        return mapToAccountResponse(account);
    }

    /**
     * Lists all accounts for a customer; CUSTOMER role may only view their own.
     */
    @Override
    @Transactional(readOnly = true)
    public List<AccountResponse> getAccountsByCustomer(UUID customerId, UUID requesterUserId, Role requesterRole) {
        if (requesterRole == Role.CUSTOMER) {
            // Resolve the customer linked to the authenticated user
            CustomerSummaryDto ownCustomer = customerApi.findCustomerByUserId(requesterUserId)
                    .orElseThrow(() -> ResourceNotFoundException.withMessageCode(
                            ErrorCode.CUSTOMER_NOT_FOUND, "error.customer.no_profile_linked"));
            if (!ownCustomer.id().equals(customerId)) {
                throw new AccessDeniedException("error.auth.access_denied.customer_only_view_accounts");
            }
        }

        return accountRepository.findByCustomerId(customerId)
                .stream()
                .filter(a -> a.getAccountType() != AccountType.SYSTEM)
                .map(this::mapToAccountResponse)
                .collect(Collectors.toList());
    }

    /**
     * Returns the balance for an account; delegates to getAccountById for access control.
     */
    @Override
    @Transactional(readOnly = true)
    public AccountResponse getBalance(UUID accountId, UUID requesterUserId, Role requesterRole) {
        return getAccountById(accountId, requesterUserId, requesterRole);
    }

    /**
     * Freezes an ACTIVE account. Only ADMIN/STAFF should call this endpoint.
     */
    @Override
    @Transactional
    public AccountResponse freezeAccount(UUID accountId) {
        Account account = findAccountOrThrow(accountId);
        account.freeze();
        Account updated = accountRepository.save(account);
        log.info("Froze account id={}", accountId);
        auditApi.recordAuditLog("STAFF_OR_ADMIN", "STAFF_OR_ADMIN", "ACCOUNT_FROZEN",
                "ACCOUNT", accountId.toString(), null, "SUCCESS", null);
        return mapToAccountResponse(updated);
    }

    /**
     * Unfreezes a FROZEN account. Only ADMIN/STAFF should call this endpoint.
     */
    @Override
    @Transactional
    public AccountResponse unfreezeAccount(UUID accountId) {
        Account account = findAccountOrThrow(accountId);
        account.unfreeze();
        Account updated = accountRepository.save(account);
        log.info("Unfroze account id={}", accountId);
        auditApi.recordAuditLog("STAFF_OR_ADMIN", "STAFF_OR_ADMIN", "ACCOUNT_UNFROZEN",
                "ACCOUNT", accountId.toString(), null, "SUCCESS", null);
        return mapToAccountResponse(updated);
    }

    /**
     * Permanently closes an account; balance must be zero before closing.
     */
    @Override
    @Transactional(readOnly = true)
    public AccountResponse lookupByAccountNumber(String accountNumber) {
        Account account = accountRepository.findByAccountNumber(accountNumber.trim())
                .orElseThrow(() -> ResourceNotFoundException.withMessageCode(
                        ErrorCode.ACCOUNT_NOT_FOUND, "error.account.not_found.by_number", accountNumber));
        return mapToAccountResponse(account);
    }

    @Override
    @Transactional
    public AccountResponse closeAccount(UUID accountId) {
        Account account = findAccountOrThrow(accountId);
        account.close();
        Account updated = accountRepository.save(account);
        log.info("Closed account id={}", accountId);
        auditApi.recordAuditLog("ADMIN", "ADMIN", "ACCOUNT_CLOSED",
                "ACCOUNT", accountId.toString(), null, "SUCCESS", null);
        return mapToAccountResponse(updated);
    }

    // =========================================================================
    // Private helpers
    // =========================================================================

    /**
     * Loads an account by ID or throws ResourceNotFoundException.
     */
    private Account findAccountOrThrow(UUID accountId) {
        return accountRepository.findById(accountId)
                .orElseThrow(() -> ResourceNotFoundException.withMessageCode(
                        ErrorCode.ACCOUNT_NOT_FOUND, "error.account.not_found.by_id", accountId));
    }

    /**
     * Enforces IDOR check: a CUSTOMER may only open/view accounts they own.
     */
    private void verifyAccountOwnershipIfCustomerRole(
            CustomerSummaryDto customer, UUID requesterUserId, Role requesterRole) {
        if (requesterRole == Role.CUSTOMER) {
            if (customer.userId() == null || !customer.userId().equals(requesterUserId)) {
                throw new AccessDeniedException("error.auth.access_denied.customer_only_open_accounts");
            }
        }
    }

    /**
     * Enforces IDOR check: a CUSTOMER may only access their own accounts.
     * Resolves the customer linked to the authenticated user and compares customer IDs.
     */
    private void verifyAccountAccessIfCustomerRole(Account account, UUID requesterUserId, Role requesterRole) {
        if (requesterRole == Role.CUSTOMER) {
            CustomerSummaryDto ownCustomer = customerApi.findCustomerByUserId(requesterUserId)
                    .orElseThrow(() -> new AccessDeniedException("error.auth.access_denied.no_customer_profile"));
            if (!ownCustomer.id().equals(account.getCustomerId())) {
                throw new AccessDeniedException("error.auth.access_denied.customer_only_accounts");
            }
        }
    }

    @Override
    @Transactional(readOnly = true)
    public Page<AccountResponse> getAllAccounts(String status, Pageable pageable) {
        Page<Account> page;
        if (status != null && !status.isBlank()) {
            try {
                AccountStatus accountStatus = AccountStatus.valueOf(status.toUpperCase());
                page = accountRepository.findByStatusOrderByCreatedAtDesc(accountStatus, pageable);
            } catch (IllegalArgumentException e) {
                page = accountRepository.findAllByOrderByCreatedAtDesc(pageable);
            }
        } else {
            page = accountRepository.findAllByOrderByCreatedAtDesc(pageable);
        }
        return page.map(this::mapToAccountResponse);
    }

    /**
     * Generates a unique account number in format "ACC-YYYYMMDD-NNNNNN".
     * Retries up to 5 times in the unlikely event of a collision.
     */
    private String generateUniqueAccountNumber() {
        String datePart = LocalDate.now().format(ACC_DATE_FORMAT);
        for (int attempt = 0; attempt < 5; attempt++) {
            int randomSuffix = 100000 + RANDOM_GENERATOR.nextInt(900000);
            String candidate = "ACC-" + datePart + "-" + randomSuffix;
            if (!accountRepository.existsByAccountNumber(candidate)) {
                return candidate;
            }
        }
        throw AccountException.withMessageCode(
                ErrorCode.INTERNAL_SERVER_ERROR, "error.account.number_generation_failed");
    }

    /**
     * Maps an Account entity to the full AccountResponse DTO.
     */
    private AccountResponse mapToAccountResponse(Account account) {
        return new AccountResponse(
                account.getId(),
                account.getCustomerId(),
                account.getAccountNumber(),
                account.getAccountType(),
                account.getCurrency(),
                account.getBalance(),
                account.getStatus(),
                account.getCreatedAt(),
                account.getUpdatedAt()
        );
    }
}
