package com.banking.core.common.exception;

/**
 * Thrown when an account does not have sufficient balance to perform a debit or withdrawal.
 */
public class InsufficientBalanceException extends BankingException {

    public InsufficientBalanceException() {
        super(ErrorCode.INSUFFICIENT_BALANCE);
    }

    public InsufficientBalanceException(String message) {
        super(ErrorCode.INSUFFICIENT_BALANCE, message);
    }

    private InsufficientBalanceException(String messageKey, Object[] messageArgs) {
        super(ErrorCode.INSUFFICIENT_BALANCE, messageKey, messageArgs);
    }

    /**
     * Creates an InsufficientBalanceException backed by a parameterized i18n message code.
     */
    public static InsufficientBalanceException withMessageCode(String messageKey, Object... args) {
        return new InsufficientBalanceException(messageKey, args);
    }
}
