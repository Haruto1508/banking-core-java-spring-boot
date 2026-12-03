package com.banking.core.account.domain.exception;

import com.banking.core.common.exception.BankingException;
import com.banking.core.common.exception.ErrorCode;

/**
 * Domain-specific exception for the Account module.
 */
public class AccountException extends BankingException {

    public AccountException(ErrorCode errorCode, String message) {
        super(errorCode, message);
    }

    public AccountException(ErrorCode errorCode) {
        super(errorCode);
    }

    private AccountException(ErrorCode errorCode, String messageKey, Object[] messageArgs) {
        super(errorCode, messageKey, messageArgs);
    }

    /**
     * Creates an AccountException backed by a parameterized i18n message code.
     */
    public static AccountException withMessageCode(
            ErrorCode errorCode, String messageKey, Object... args) {
        return new AccountException(errorCode, messageKey, args);
    }
}
