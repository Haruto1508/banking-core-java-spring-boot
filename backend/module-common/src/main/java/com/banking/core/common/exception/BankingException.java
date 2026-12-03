package com.banking.core.common.exception;

import lombok.Getter;

/**
 * Base abstract runtime exception for all business domain errors.
 */
@Getter
public abstract class BankingException extends RuntimeException {

    private final ErrorCode errorCode;
    private final String messageKey;
    private final Object[] messageArgs;

    protected BankingException(ErrorCode errorCode) {
        this(errorCode, null, (Object[]) null);
    }

    protected BankingException(ErrorCode errorCode, String customMessage) {
        super(customMessage);
        this.errorCode = errorCode;
        this.messageKey = null;
        this.messageArgs = null;
    }

    protected BankingException(ErrorCode errorCode, String customMessage, Throwable cause) {
        super(customMessage, cause);
        this.errorCode = errorCode;
        this.messageKey = null;
        this.messageArgs = null;
    }

    protected BankingException(ErrorCode errorCode, String messageKey, Object[] messageArgs) {
        super((messageKey != null && !messageKey.isBlank()) ? messageKey : errorCode.getDefaultMessage());
        this.errorCode = errorCode;
        this.messageKey = messageKey;
        this.messageArgs = messageArgs;
    }

    /**
     * Returns the explicit i18n message key if provided, otherwise falls back to the {@link ErrorCode} key.
     */
    public String getResolvedMessageKey() {
        return (messageKey != null && !messageKey.isBlank()) ? messageKey : errorCode.getMessageKey();
    }
}
