package com.banking.core.payment.domain.exception;

import com.banking.core.common.exception.BankingException;
import com.banking.core.common.exception.ErrorCode;

/**
 * Domain exception for the Payment module.
 */
public class PaymentException extends BankingException {

    public PaymentException(ErrorCode errorCode, String message) {
        super(errorCode, message);
    }

    public PaymentException(ErrorCode errorCode) {
        super(errorCode);
    }

    private PaymentException(ErrorCode errorCode, String messageKey, Object[] messageArgs) {
        super(errorCode, messageKey, messageArgs);
    }

    /**
     * Creates a PaymentException backed by a parameterized i18n message code.
     */
    public static PaymentException withMessageCode(
            ErrorCode errorCode, String messageKey, Object... args) {
        return new PaymentException(errorCode, messageKey, args);
    }
}
