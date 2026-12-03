package com.banking.core.common.exception;

/**
 * Thrown when a requested resource (Account, Customer, Transaction, etc.) is not found.
 */
public class ResourceNotFoundException extends BankingException {

    public ResourceNotFoundException(String message) {
        super(ErrorCode.RESOURCE_NOT_FOUND, message);
    }

    public ResourceNotFoundException(ErrorCode errorCode) {
        super(errorCode);
    }

    public ResourceNotFoundException(ErrorCode errorCode, String message) {
        super(errorCode, message);
    }

    private ResourceNotFoundException(ErrorCode errorCode, String messageKey, Object[] messageArgs) {
        super(errorCode, messageKey, messageArgs);
    }

    /**
     * Creates a ResourceNotFoundException backed by a parameterized i18n message code.
     */
    public static ResourceNotFoundException withMessageCode(
            ErrorCode errorCode, String messageKey, Object... args) {
        return new ResourceNotFoundException(errorCode, messageKey, args);
    }
}
