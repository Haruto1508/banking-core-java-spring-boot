package com.banking.core.ledger.domain.exception;

import com.banking.core.common.exception.BankingException;
import com.banking.core.common.exception.ErrorCode;

/**
 * Domain exception for the Ledger module (e.g. unbalanced journal entries).
 */
public class LedgerException extends BankingException {

    public LedgerException(ErrorCode errorCode, String message) {
        super(errorCode, message);
    }

    public LedgerException(ErrorCode errorCode) {
        super(errorCode);
    }

    private LedgerException(ErrorCode errorCode, String messageKey, Object[] messageArgs) {
        super(errorCode, messageKey, messageArgs);
    }

    /**
     * Creates a LedgerException backed by a parameterized i18n message code.
     */
    public static LedgerException withMessageCode(
            ErrorCode errorCode, String messageKey, Object... args) {
        return new LedgerException(errorCode, messageKey, args);
    }
}
