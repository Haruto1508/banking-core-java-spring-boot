package com.banking.core.transaction.domain.exception;

import com.banking.core.common.exception.BankingException;
import com.banking.core.common.exception.ErrorCode;

/**
 * Domain exception for the Transaction module.
 */
public class TransactionException extends BankingException {

    public TransactionException(ErrorCode errorCode, String message) {
        super(errorCode, message);
    }

    public TransactionException(ErrorCode errorCode) {
        super(errorCode);
    }

    private TransactionException(ErrorCode errorCode, String messageKey, Object[] messageArgs) {
        super(errorCode, messageKey, messageArgs);
    }

    /**
     * Creates a TransactionException backed by a parameterized i18n message code.
     */
    public static TransactionException withMessageCode(
            ErrorCode errorCode, String messageKey, Object... args) {
        return new TransactionException(errorCode, messageKey, args);
    }
}
