# BankingCore — Tài liệu Đặc tả API (API Documentation)

**Phiên bản:** `1.0`  
**Tổng số Endpoint:** `39` API (38 Core Backend + 1 Edge API Gateway)  
**Cổng mặc định:**
- Edge API Gateway (Spring Cloud Gateway WebFlux): `http://localhost:8081`
- Core Banking Engine (Spring Boot MVC): `http://localhost:8080` (Nội bộ qua Gateway)
- Frontend Proxy (Nginx Docker): `http://localhost:5173/api/v1` & `http://localhost:5173/gateway/health`

---

## 1. Quy ước Chung (Headers, Wrapper & Error Codes)

### 1.1. Request Headers Chuẩn
| Header | Bắt buộc | Mô tả |
| :--- | :--- | :--- |
| `Content-Type` | Có (POST/PUT/PATCH) | `application/json` |
| `Authorization` | Tùy endpoint | `Bearer <JWT_ACCESS_TOKEN>` |
| `Idempotency-Key` | Khuyến nghị (Transfer/Payment) | Chuỗi duy nhất chống trùng lặp giao dịch khi retry mạng |
| `X-Correlation-Id` | Không (Gateway tự sinh) | UUID truy vết xuyên suốt Gateway → Core → DB → Logs |
| `Accept-Language` | Không (`vi` / `en`) | Ngôn ngữ thông báo trả về |

### 1.2. Cấu trúc Response Chuẩn (`ApiResponse<T>`)
```json
{
  "success": true,
  "message": "Operation message",
  "data": { ... },
  "errorCode": null,
  "timestamp": "2026-12-03T08:00:00Z",
  "correlationId": "uuid-trace-id"
}
```

### 1.3. Cấu trúc Phân trang (`PageResponse<T>`)
```json
{
  "content": [ ... ],
  "page": 0,
  "size": 20,
  "totalElements": 100,
  "totalPages": 5,
  "last": false
}
```

### 1.4. Bảng Mã lỗi Hệ thống (`ErrorCode.java`)
| Code | Tên hằng số | HTTP Status | Ý nghĩa |
| :--- | :--- | :---: | :--- |
| `ERR_GEN_001` | `INTERNAL_SERVER_ERROR` | `500` | Lỗi hệ thống không mong muốn |
| `ERR_GEN_002` | `INVALID_REQUEST_PAYLOAD` | `400` | Payload JSON sai định dạng / kiểu dữ liệu |
| `ERR_GEN_003` | `VALIDATION_FAILED` | `400` | Vi phạm `@Valid` annotation trên DTO |
| `ERR_GEN_004` | `RESOURCE_NOT_FOUND` | `404` | Không tìm thấy tài nguyên |
| `ERR_AUTH_001` | `UNAUTHORIZED` | `401` | Thiếu hoặc chưa xác thực JWT |
| `ERR_AUTH_002` | `ACCESS_DENIED` | `403` | Không đủ quyền RBAC / vi phạm sở hữu IDOR |
| `ERR_AUTH_003` | `ACCOUNT_LOCKED` | `403` | Tài khoản bị khóa do đăng nhập sai nhiều lần |
| `ERR_AUTH_004` | `INVALID_CREDENTIALS` | `401` | Sai username/email hoặc mật khẩu |
| `ERR_AUTH_005` | `USER_ALREADY_EXISTS` | `409` | Trùng username hoặc email |
| `ERR_AUTH_006` | `INVALID_TOKEN` | `401` | Refresh/Access token không hợp lệ, hết hạn hoặc đã revoke |
| `ERR_AUTH_007` | `USER_NOT_FOUND` | `404` | Không tìm thấy User |
| `ERR_CUS_001` | `CUSTOMER_ALREADY_EXISTS` | `409` | Trùng số CCCD (`identityNumber`) hoặc email |
| `ERR_CUS_002` | `CUSTOMER_NOT_FOUND` | `404` | Không tìm thấy hồ sơ khách hàng |
| `ERR_CUS_003` | `CUSTOMER_ALREADY_LINKED` | `409` | User đã liên kết với 1 hồ sơ CIF |
| `ERR_CUS_004` | `CUSTOMER_INVALID_STATUS` | `422` | Không thể thao tác do hồ sơ ở trạng thái `CLOSED` / không hợp lệ |
| `ERR_ACC_001` | `ACCOUNT_NOT_FOUND` | `404` | Không tìm thấy tài khoản ngân hàng |
| `ERR_ACC_002` | `ACCOUNT_FROZEN` | `422` | Tài khoản đang bị đóng băng (`FROZEN`) |
| `ERR_ACC_003` | `ACCOUNT_CLOSED` | `422` | Tài khoản đã đóng vĩnh viễn (`CLOSED`) |
| `ERR_ACC_004` | `ACCOUNT_HAS_REMAINING_BALANCE` | `422` | Không thể đóng tài khoản khi `balance != 0` |
| `ERR_TXN_001` | `INSUFFICIENT_BALANCE` | `422` | Số dư không đủ |
| `ERR_TXN_002` | `CURRENCY_MISMATCH` | `400` | Loại tiền tệ nguồn/đích hoặc giao dịch không khớp |
| `ERR_TXN_003` | `INVALID_TRANSACTION_AMOUNT` | `400` | Số tiền phải lớn hơn 0 (`>= 0.0001`) |
| `ERR_TXN_004` | `SAME_ACCOUNT_TRANSFER` | `400` | Tài khoản nguồn và đích trùng nhau |
| `ERR_TXN_005` | `IDEMPOTENCY_CONFLICT` | `409` | Request trùng `Idempotency-Key` đang được xử lý đồng thời |
| `ERR_TXN_006` | `IDEMPOTENCY_PAYLOAD_MISMATCH` | `422` | Trùng `Idempotency-Key` nhưng khác nội dung Payload |
| `ERR_TXN_007` | `TRANSACTION_ALREADY_REVERSED` | `422` | Giao dịch đã được hoàn tác trước đó |
| `ERR_LDG_001` | `LEDGER_UNBALANCED` | `500` | Vi phạm sổ cái kép (`SUM(DEBIT) != SUM(CREDIT)`) |
| `ERR_PAY_001` | `PAYMENT_FAILED` | `400` | Lỗi nghiệp vụ thanh toán |
| `ERR_PAY_002` | `PAYMENT_NOT_FOUND` | `404` | Không tìm thấy bản ghi thanh toán |

---

## 2. Danh mục Toàn bộ 39 API theo Module

### Nhóm 1: Kiến trúc & Gateway Health (2 APIs)
| STT | Method | Endpoint | Quyền | Controller | HTTP OK | Mô tả |
| :-: | :-: | :--- | :--- | :--- | :-: | :--- |
| 1 | `GET` | `/gateway/health` | `PUBLIC` | `GatewayHealthController.health` | `200` | Trạng thái Edge API Gateway (WebFlux Reactive `Mono`) |
| 2 | `GET` | `/api/v1/health` | `PUBLIC` | `HealthCheckController.checkHealth` | `200` | Ping Core Banking Engine qua Gateway |

---

### Nhóm 2: Xác thực & JWT (`module-auth`) (6 APIs)
| STT | Method | Endpoint | Quyền | Request DTO & Validation | HTTP OK |
| :-: | :-: | :--- | :--- | :--- | :-: |
| 3 | `POST` | `/api/v1/auth/register` | `PUBLIC` | `RegisterRequest`: `username` (`@NotBlank`, `3..50`), `email` (`@NotBlank`, `@Email`, `<=100`), `password` (`@NotBlank`, `8..100`) | `201` |
| 4 | `POST` | `/api/v1/auth/login` | `PUBLIC` | `LoginRequest`: `usernameOrEmail` (`@NotBlank`), `password` (`@NotBlank`) • *Bảo vệ Redis RateLimit* | `200` |
| 5 | `POST` | `/api/v1/auth/refresh` | `PUBLIC` | `RefreshTokenRequest`: `refreshToken` (`@NotBlank`) • *Token Rotation & Reuse Detection* | `200` |
| 6 | `POST` | `/api/v1/auth/logout` | `AUTHENTICATED` | `LogoutRequest`: `refreshToken` (`@NotBlank`) | `200` |
| 7 | `GET` | `/api/v1/auth/me` | `AUTHENTICATED` | Không có Body (trích xuất từ `@AuthenticationPrincipal`) | `200` |
| 8 | `POST` | `/api/v1/auth/users/{userId}/unlock` | `ROLE_ADMIN` | Path param `userId` (`UUID`) | `200` |

**Ví dụ Request/Response `POST /api/v1/auth/login`:**
```json
// Request
{
  "usernameOrEmail": "demo_user",
  "password": "Password@123"
}

// Response 200 OK
{
  "success": true,
  "message": "Authentication successful",
  "data": {
    "tokenType": "Bearer",
    "expiresInSeconds": 900,
    "accessToken": "<JWT>",
    "refreshToken": "<UUID>",
    "user": { "id": "...", "username": "demo_user", "role": "CUSTOMER" }
  }
}
```

---

### Nhóm 3: Hồ sơ Khách hàng CIF (`module-customer`) (6 APIs)
| STT | Method | Endpoint | Quyền | Request DTO / Params & Validation | HTTP OK |
| :-: | :-: | :--- | :--- | :--- | :-: |
| 9 | `POST` | `/api/v1/customers` | `AUTHENTICATED` | `CreateCustomerRequest`: `userId` (optional), `fullName` (`2..150`), `identityNumber` (`5..50`), `phoneNumber` (`^[+]?[0-9\\-\\s]{7,20}$`), `email` (`@Email`, `<=100`) | `201` |
| 10 | `GET` | `/api/v1/customers/me` | `AUTHENTICATED` | Không có Params (tìm theo JWT `userId`) | `200` |
| 11 | `GET` | `/api/v1/customers/{customerId}` | `AUTHENTICATED` | Path `customerId` (`UUID`) • *IDOR: `CUSTOMER` chỉ xem hồ sơ của mình* | `200` |
| 12 | `GET` | `/api/v1/customers` | `STAFF / ADMIN` | Query: `keyword`, `status` (`ACTIVE`/`INACTIVE`/`SUSPENDED`/`CLOSED`), `page=0`, `size=20`, `sort=createdAt` | `200` |
| 13 | `PUT` | `/api/v1/customers/{customerId}` | `AUTHENTICATED` | Path `customerId` (`UUID`) + `UpdateCustomerRequest` (`fullName`, `phoneNumber`, `email`) • *Chặn sửa `CLOSED`* | `200` |
| 14 | `PATCH` | `/api/v1/customers/{customerId}/status` | `STAFF / ADMIN` | Path `customerId` (`UUID`) + `UpdateCustomerStatusRequest`: `status` (`@NotNull CustomerStatus`) | `200` |

---

### Nhóm 4: Tài khoản Ngân hàng (`module-account`) (9 APIs)
| STT | Method | Endpoint | Quyền | Request DTO / Params & Validation | HTTP OK |
| :-: | :-: | :--- | :--- | :--- | :-: |
| 15 | `POST` | `/api/v1/accounts` | `AUTHENTICATED` | `OpenAccountRequest`: `customerId` (`@NotBlank`), `accountType` (`SAVINGS`/`CURRENT`, cấm `SYSTEM`), `currency` (`[A-Z]{3}`) | `201` |
| 16 | `GET` | `/api/v1/accounts/{accountId}` | `AUTHENTICATED` | Path `accountId` (`UUID`) • *IDOR Check* | `200` |
| 17 | `GET` | `/api/v1/accounts/customer/{customerId}` | `AUTHENTICATED` | Path `customerId` (`UUID`) • *IDOR Check* | `200` |
| 18 | `GET` | `/api/v1/accounts/{accountId}/balance` | `AUTHENTICATED` | Path `accountId` (`UUID`) • *IDOR Check* | `200` |
| 19 | `GET` | `/api/v1/accounts/lookup/{accountNumber}` | `AUTHENTICATED` | Path `accountNumber` (`String`, VD: `ACC-DEMO-001`) | `200` |
| 20 | `PATCH` | `/api/v1/accounts/{accountId}/freeze` | `STAFF / ADMIN` | Path `accountId` (`UUID`) | `200` |
| 21 | `PATCH` | `/api/v1/accounts/{accountId}/unfreeze` | `STAFF / ADMIN` | Path `accountId` (`UUID`) | `200` |
| 22 | `PATCH` | `/api/v1/accounts/{accountId}/close` | `ROLE_ADMIN` | Path `accountId` (`UUID`) • *Bắt buộc `balance == 0`* | `200` |
| 23 | `GET` | `/api/v1/accounts` | `STAFF / ADMIN` | Query: `page=0`, `size=50`, `status` (optional) | `200` |

---

### Nhóm 5: Giao dịch & Sổ cái Kép (`module-transaction` + `module-ledger`) (7 APIs)
| STT | Method | Endpoint | Quyền | Request DTO / Params & Validation | HTTP OK |
| :-: | :-: | :--- | :--- | :--- | :-: |
| 24 | `POST` | `/api/v1/transactions/deposit` | `STAFF / ADMIN` | `DepositRequest`: `accountId` (`UUID @NotNull`), `amount` (`>=0.0001`), `currency` (`[A-Z]{3}`), `description` (`<=255`) | `201` |
| 25 | `POST` | `/api/v1/transactions/sepay-simulate` | `AUTHENTICATED` | `DepositRequest`: giả lập Webhook nhận tiền VietQR / SePay | `201` |
| 26 | `POST` | `/api/v1/transactions/withdraw` | `STAFF / ADMIN` | `WithdrawalRequest`: `accountId`, `amount` (`>=0.0001`), `currency`, `description` | `201` |
| 27 | `POST` | `/api/v1/transactions/transfer` | `AUTHENTICATED` | Header `Idempotency-Key` + `TransferRequest`: `sourceAccountId`, `targetAccountId`, `amount` (`>=0.0001`), `currency`, `description` | `201` |
| 28 | `POST` | `/api/v1/transactions/{transactionId}/reverse` | `ROLE_ADMIN` | Path `transactionId` + `ReverseTransactionRequest`: `reason` (`@NotBlank`, `<=255`) | `201` |
| 29 | `GET` | `/api/v1/transactions/{transactionId}` | `AUTHENTICATED` | Path `transactionId` (`UUID`) • *IDOR Check* | `200` |
| 30 | `GET` | `/api/v1/transactions/account/{accountId}` | `AUTHENTICATED` | Path `accountId` + Query `type`, `status`, `page=0`, `size=20` • *IDOR Check* | `200` |

**Ví dụ `POST /api/v1/transactions/transfer`:**
```json
// Headers: Authorization: Bearer <JWT>, Idempotency-Key: SIM-TRF-001
{
  "sourceAccountId": "30000000-0000-0000-0000-000000000004",
  "targetAccountId": "30000000-0000-0000-0000-000000000002",
  "amount": 100000,
  "currency": "VND",
  "description": "Chuyen khoan noi bo"
}
```

---

### Nhóm 6: Thanh toán Hóa đơn (`module-payment`) (4 APIs)
| STT | Method | Endpoint | Quyền | Request DTO / Params & Validation | HTTP OK |
| :-: | :-: | :--- | :--- | :--- | :-: |
| 31 | `POST` | `/api/v1/payments` | `AUTHENTICATED` | Header `Idempotency-Key` + `CreatePaymentRequest`: `sourceAccountId`, `merchantAccountId`, `amount` (`>=0.0001`), `currency` (`[A-Z]{3}`), `paymentMethod` (`INTERNAL_ACCOUNT`/`BILL_PAYMENT`/`QR_CODE`), `description` | `201` |
| 32 | `POST` | `/api/v1/payments/{paymentId}/refund` | `STAFF / ADMIN` | Path `paymentId` (`UUID`) + `RefundPaymentRequest`: `reason` (`@NotBlank`, `<=255`) | `200` |
| 33 | `GET` | `/api/v1/payments/{paymentId}` | `AUTHENTICATED` | Path `paymentId` (`UUID`) • *IDOR Check* | `200` |
| 34 | `GET` | `/api/v1/payments/account/{accountId}` | `AUTHENTICATED` | Path `accountId` + Query `status`, `page=0`, `size=20` • *IDOR Check* | `200` |

---

### Nhóm 7: Kiểm toán, Thông báo & Đối soát (`module-audit`, `module-notification`, `reconciliation`) (5 APIs)
| STT | Method | Endpoint | Quyền | Params / Mô tả | HTTP OK |
| :-: | :-: | :--- | :--- | :--- | :-: |
| 35 | `GET` | `/api/v1/audit-logs` | `ROLE_ADMIN` | Query `status`, `page`, `size` — Xem toàn bộ Audit Log | `200` |
| 36 | `GET` | `/api/v1/audit-logs/actor/{actorId}` | `ROLE_ADMIN` | Path `actorId` + `Pageable` — Lọc Audit theo User thực hiện | `200` |
| 37 | `GET` | `/api/v1/audit-logs/resource/{resourceType}/{resourceId}` | `ROLE_ADMIN` | Path `resourceType`, `resourceId` + `Pageable` — Lọc theo tài nguyên | `200` |
| 38 | `GET` | `/api/v1/notifications/me` | `AUTHENTICATED` | Query `page`, `size` — Hộp thư thông báo sinh bởi Kafka Consumer | `200` |
| 39 | `GET` | `/api/v1/reconciliation/accounts/{accountId}` | `ROLE_ADMIN` | Path `accountId` — Đối chiếu `accounts.balance` vs `SUM(CREDIT - DEBIT)` | `200` |
