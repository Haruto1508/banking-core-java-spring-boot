# BankingCore — Tài liệu Đặc tả Use Case theo Từng Role

**Phiên bản:** `1.0`  
**Phạm vi:** Toàn bộ 39 API Endpoints trên 7 nhóm chức năng (`module-auth`, `module-customer`, `module-account`, `module-transaction`, `module-ledger`, `module-payment`, `module-audit`, `module-notification`, `api-gateway`)  
**Cơ chế phân quyền:** Spring Security 6 Stateless JWT + Method-level RBAC (`@PreAuthorize`) + Bảo vệ chống truy cập chéo dữ liệu (**IDOR Ownership Check**) tại tầng Service.

---

## 1. Tổng quan Tác nhân (Actors / Roles) & Ma trận Phân quyền

Hệ thống `BankingCore` định nghĩa `Role` tại [Role.java](file:///C:/Projects/BankingCore/backend/module-auth/src/main/java/com/banking/core/auth/domain/enums/Role.java) và cấu hình bảo mật tại [SecurityConfig.java](file:///C:/Projects/BankingCore/backend/module-auth/src/main/java/com/banking/core/auth/security/SecurityConfig.java):

| Role / Tác nhân | Token JWT | Phạm vi Dữ liệu | Số API / Use Case Độc lập & Kế thừa |
| :--- | :---: | :--- | :--- |
| **`PUBLIC` (Khách / Monitor)** | Không yêu cầu | Endpoint công khai (`permitAll()`) | 5 Use Cases (Health, Register, Login, Refresh) |
| **`CUSTOMER` (`ROLE_CUSTOMER`)** | Bắt buộc (`Bearer`) | **Chỉ dữ liệu thuộc CIF của chính mình** *(IDOR Check)* | 19 Use Cases (`AUTHENTICATED` + Tự phục vụ cá nhân) |
| **`STAFF` (`ROLE_STAFF`)** | Bắt buộc (`Bearer`) | **Toàn hệ thống** (hỗ trợ quầy, bỏ qua IDOR) | 8 UC Quầy độc lập + 19 UC chung (không bị chặn IDOR) |
| **`ADMIN` (`ROLE_ADMIN`)** | Bắt buộc (`Bearer`) | **Toàn quyền hệ thống** | Toàn bộ quyền `STAFF` + 7 UC Độc quyền Quản trị / Audit / Đối soát |

```mermaid
flowchart LR
    PUB["PUBLIC / Guest"] --> UC_AUTH["Health, Register, Login, Refresh"]
    CUS["ROLE_CUSTOMER"] --> UC_CUS["CIF Ca nhan, Mo/Xem TK, Chuyen khoan, Thanh toan, Thong bao"]
    STF["ROLE_STAFF"] --> UC_STF["Tim CIF/TK, Freeze/Unfreeze, Nap/Rut Quầy, Hoan tien"]
    STF --> UC_CUS
    ADM["ROLE_ADMIN"] --> UC_ADM["Mo khoa User, Dong TK, Dao Giao dich, Audit Logs, Doi soat"]
    ADM --> UC_STF
```

> **Quy tắc IDOR (Insecure Direct Object Reference Protection):**  
> Khi người gọi có role `CUSTOMER`, các Service (`CustomerServiceImpl`, `AccountServiceImpl`, `TransactionServiceImpl`, `TransactionQueryServiceImpl`, `PaymentServiceImpl`) tự động truy vấn hồ sơ `customer.userId` gắn với JWT đang đăng nhập. Nếu truy xuất/chuyển tiền từ tài nguyên không thuộc quyền sở hữu, hệ thống ném `AccessDeniedException` (`HTTP 403`, `ERR_AUTH_002`).

---

## 2. Nhóm `PUBLIC` — Khách vãng lai & Hệ thống Giám sát

Không yêu cầu `Authorization` Header. Cấu hình trực tiếp trong `PUBLIC_ENDPOINTS` của `SecurityConfig.java`.

### `UC-PUB-01` — Kiểm tra Sức khỏe Edge API Gateway
- **API:** `GET /gateway/health` (`GatewayHealthController`)
- **Mô tả:** Kiểm tra nhanh trạng thái sống của tầng Edge Router (Spring Cloud Gateway WebFlux cổng `:8081`) mà không cần đi xuống Core Engine hay DB.
- **Điều kiện tiên quyết:** Gateway container đang chạy.
- **Luồng chính:** Client/Load Balancer gửi `GET /gateway/health` → Gateway trả `Mono` JSON `{ status: "UP" }`.
- **Kết quả (`HTTP 200`):** Xác nhận Edge Gateway hoạt động bình thường.

### `UC-PUB-02` — Kiểm tra Sức khỏe Core Banking Engine
- **API:** `GET /api/v1/health` (`HealthCheckController`)
- **Mô tả:** Kiểm tra kết nối thông suốt từ Client → API Gateway (`:8081`) → Core Backend (`:8080`).
- **Luồng chính:** Gateway gắn `X-Correlation-Id` → chuyển tiếp qua `SecurityConfig` (`permitAll`) → `HealthCheckController` trả trạng thái `UP`, tên service `core-banking-system` và timestamp.
- **Ngoại lệ:** Nếu Core Backend dừng hoạt động → Gateway trả `502/503`.

### `UC-PUB-03` — Đăng ký Tài khoản Người dùng mới
- **API:** `POST /api/v1/auth/register` (`AuthController.register`)
- **Mô tả:** Người dùng mới tạo tài khoản đăng nhập hệ thống (mặc định gán quyền `CUSTOMER`).
- **Điều kiện tiên quyết:** Payload hợp lệ (`username` 3–50 ký tự, `email` đúng định dạng `<= 100`, `password` 8–100 ký tự).
- **Luồng chính:**
  1. Gateway chuyển request vào Core; `@Valid` kiểm tra DTO `RegisterRequest`.
  2. `AuthServiceImpl` kiểm tra trùng `username` / `email` trong DB.
  3. Mã hóa mật khẩu bằng `BCryptPasswordEncoder(12)`, lưu bản ghi bảng `users` với `role = CUSTOMER`.
  4. Ghi nhận sự kiện `USER_REGISTERED` vào Audit Log và trả thông tin User kèm cặp JWT (`201 Created`).
- **Ngoại lệ:**
  - `HTTP 400` (`ERR_GEN_003`): Sai định dạng email hoặc mật khẩu quá ngắn.
  - `HTTP 409` (`ERR_AUTH_005`): `username` hoặc `email` đã tồn tại.

### `UC-PUB-04` — Đăng nhập Hệ thống & Cấp JWT Token
- **API:** `POST /api/v1/auth/login` (`AuthController.login`)
- **Mô tả:** Xác thực bằng `usernameOrEmail` và `password` để nhận Access Token (JWT) và Refresh Token.
- **Luồng chính:**
  1. `RateLimitingFilter` kiểm tra bộ đếm trên **Redis** (`rate_limit:login:<ip>`) chống Brute-Force.
  2. `AuthServiceImpl` tìm user, kiểm tra trạng thái khóa (`LOCKED` / `failedLoginAttempts`), đối chiếu mật khẩu BCrypt.
  3. Đặt lại số lần sai về `0`, sinh `accessToken` (JWT TTL `900s`) và lưu `refreshToken` (UUID) vào DB.
  4. Ghi Audit Log `USER_LOGIN` và trả token (`200 OK`).
- **Ngoại lệ:**
  - `HTTP 401` (`ERR_AUTH_004`): Sai mật khẩu hoặc tên đăng nhập (tăng bộ đếm sai; vượt ngưỡng sẽ khóa user).
  - `HTTP 403` (`ERR_AUTH_003`): Tài khoản đang bị khóa (`ACCOUNT_LOCKED`), cần Admin mở khóa (`UC-ADM-01`).
  - `HTTP 429`: Vượt quá giới hạn tốc độ đăng nhập trên Redis.

### `UC-PUB-05` — Làm mới Access Token (Refresh Token Rotation)
- **API:** `POST /api/v1/auth/refresh` (`AuthController.refresh`)
- **Mô tả:** Đổi Refresh Token còn hạn lấy Access Token mới và quay vòng Refresh Token mới.
- **Luồng chính:** Kiểm tra Refresh Token trong DB (chưa hết hạn, chưa bị revoke) → thu hồi token cũ → phát hành cặp Access Token & Refresh Token mới (`200 OK`).
- **Ngoại lệ:** `HTTP 401` (`ERR_AUTH_006`): Refresh Token không tồn tại, đã hết hạn hoặc bị phát hiện tái sử dụng (Token Reuse Detection → thu hồi toàn bộ chuỗi token).

---

## 3. Nhóm `ROLE_CUSTOMER` — Khách hàng Cá nhân (`AUTHENTICATED` + IDOR)

Khách hàng sau khi đăng nhập sở hữu toàn bộ nhóm Use Case tự phục vụ (`@PreAuthorize("isAuthenticated()")`), mọi thao tác đọc/ghi trên CIF, Tài khoản, Giao dịch, Hóa đơn đều được đối chiếu chủ sở hữu tại tầng Service.

### 3.1. Phiên đăng nhập & Hồ sơ Khách hàng (`CIF`)

| Mã UC | Tên Use Case | Endpoint | Quy tắc & Ghi chú Nghiệp vụ |
| :--- | :--- | :--- | :--- |
| `UC-CUS-01` | Xem thông tin tài khoản hiện tại | `GET /api/v1/auth/me` | Trích `userId` từ `@AuthenticationPrincipal`, trả `id`, `username`, `email`, `role`, `status`. |
| `UC-CUS-02` | Đăng xuất khỏi hệ thống | `POST /api/v1/auth/logout` | Thu hồi (`revoke`) `refreshToken` gửi lên trong DB, ngăn làm mới phiên tiếp theo (`200 OK`). |
| `UC-CUS-03` | Tạo hồ sơ Khách hàng (CIF) | `POST /api/v1/customers` | Validate `fullName`, `identityNumber` (CCCD), `phoneNumber`, `email`. Cấm trùng CCCD (`409 ERR_CUS_001`) hoặc User đã liên kết CIF khác (`409 ERR_CUS_003`). |
| `UC-CUS-04` | Xem hồ sơ CIF của bản thân | `GET /api/v1/customers/me` | Tự động tìm bản ghi `customers` có `user_id` khớp với JWT hiện tại (`404` nếu chưa tạo CIF). |
| `UC-CUS-05` | Xem chi tiết hồ sơ CIF theo UUID | `GET /api/v1/customers/{customerId}` | **IDOR Check:** `CUSTOMER` chỉ được truyền `customerId` của chính mình; truyền ID người khác trả `403 ERR_AUTH_002`. |
| `UC-CUS-06` | Cập nhật thông tin liên hệ CIF | `PUT /api/v1/customers/{customerId}` | **IDOR Check** + chặn sửa nếu trạng thái CIF đang là `CLOSED` (`422 ERR_CUS_004`). |

---

### 3.2. Quản lý Tài khoản Ngân hàng (`module-account`)

#### `UC-CUS-07` — Mở Tài khoản Ngân hàng Mới
- **API:** `POST /api/v1/accounts`
- **Điều kiện tiên quyết:** Khách hàng đã có hồ sơ CIF ở trạng thái `ACTIVE`. Loại tài khoản hợp lệ là `SAVINGS` hoặc `CURRENT` (cấm tạo `SYSTEM`).
- **Luồng chính:**
  1. Kiểm tra CIF tồn tại & đang `ACTIVE` qua `CustomerApi`.
  2. **IDOR Check:** Nếu caller là `CUSTOMER`, `customer.userId` phải khớp JWT.
  3. Sinh số tài khoản duy nhất, khởi tạo `balance = 0`, `status = ACTIVE`, lưu PostgreSQL (`201 Created`).
- **Ngoại lệ:** `404 ERR_CUS_002` (không có CIF), `422 ERR_CUS_004` (CIF chưa `ACTIVE`), `403 ERR_AUTH_002` (mở hộ người khác).

#### `UC-CUS-08`..`UC-CUS-11` — Tra cứu Tài khoản & Số dư

| Mã UC | Tên Use Case | Endpoint | Chi tiết xử lý & Ngoại lệ |
| :--- | :--- | :--- | :--- |
| `UC-CUS-08` | Xem danh sách tài khoản của mình | `GET /api/v1/accounts/customer/{customerId}` | **IDOR Check:** Chỉ cho phép xem danh sách thuộc `customerId` của chính User (`403` nếu sai). |
| `UC-CUS-09` | Xem chi tiết một tài khoản | `GET /api/v1/accounts/{accountId}` | **IDOR Check:** Trả số tài khoản, loại (`SAVINGS`/`CURRENT`), tiền tệ, số dư, trạng thái (`ACTIVE`/`FROZEN`/`CLOSED`). |
| `UC-CUS-10` | Kiểm tra nhanh số dư tài khoản | `GET /api/v1/accounts/{accountId}/balance` | **IDOR Check:** Trả thông tin số dư realtime của tài khoản thuộc sở hữu. |
| `UC-CUS-11` | Tra cứu người nhận theo Số tài khoản | `GET /api/v1/accounts/lookup/{accountNumber}` | Cho phép mọi user đã đăng nhập tìm `accountId`, tên hiển thị/loại tiền tệ theo `accountNumber` để làm đích chuyển khoản (`404` nếu không tồn tại). |

---

### 3.3. Chuyển khoản, Thanh toán & Thông báo (`module-transaction`, `module-payment`, `module-notification`)

#### `UC-CUS-12` — Chuyển khoản Nội bộ (ACID + Idempotency + Sổ cái Kép)
- **API:** `POST /api/v1/transactions/transfer`
- **Header khuyến nghị:** `Idempotency-Key`
- **Điều kiện tiên quyết:** Tài khoản nguồn thuộc quyền sở hữu User, cả 2 tài khoản đều `ACTIVE`, cùng `currency`, `amount >= 0.0001`, nguồn khác đích, số dư nguồn `>= amount`.
- **Luồng chính:**
  1. `RateLimitingFilter` kiểm tra hạn mức chuyển khoản trên Redis.
  2. `IdempotencyService` tạo/kiểm tra khóa idempotency trong transaction `REQUIRES_NEW` riêng (chống gửi đúp khi retry mạng).
  3. **IDOR Check:** Xác nhận `sourceAccount` thuộc về `customer` đang đăng nhập.
  4. `AccountApi` khóa 2 tài khoản bằng Pessimistic Lock (`SELECT ... FOR UPDATE`) **theo thứ tự tăng dần UUID** chống Deadlock.
  5. Ghi Nợ (Debit) nguồn, Ghi Có (Credit) đích; `LedgerApi` ghi cặp bút toán đối ứng Sổ cái kép (`SUM(DEBIT) == SUM(CREDIT)`).
  6. Phát sự kiện giao dịch lên **Kafka** (`tx.events` / notification) và trả `201 Created` (`TXN-*`).
- **Ngoại lệ:**
  - `400 ERR_TXN_002 / 003 / 004`: Lệch tiền tệ, số tiền `<= 0`, hoặc chuyển cùng 1 tài khoản.
  - `403 ERR_AUTH_002`: Chuyển tiền từ tài khoản người khác.
  - `409 ERR_TXN_005` / `422 ERR_TXN_006`: Đụng độ xử lý song song hoặc trùng `Idempotency-Key` nhưng khác payload.
  - `422 ERR_ACC_002 / 003 / ERR_TXN_001`: Tài khoản đóng băng/đã đóng hoặc số dư không đủ.

#### `UC-CUS-13` — Giả lập Nhận tiền Webhook VietQR / SePay
- **API:** `POST /api/v1/transactions/sepay-simulate`
- **Mô tả:** Mô phỏng luồng callback nhận tiền chuyển khoản từ cổng thanh toán bên ngoài: ghi Có tài khoản đích đối ứng tài khoản Kho quỹ hệ thống `SYS-GL-VAULT-001` trên Sổ cái kép và phát Kafka thông báo.

#### `UC-CUS-14`..`UC-CUS-15` — Xem Lịch sử & Chi tiết Giao dịch

| Mã UC | Tên Use Case | Endpoint | Quy tắc |
| :--- | :--- | :--- | :--- |
| `UC-CUS-14` | Xem lịch sử giao dịch theo tài khoản | `GET /api/v1/transactions/account/{accountId}` | Hỗ trợ lọc `type`, `status`, phân trang `page`, `size`. **IDOR Check:** chỉ xem tài khoản của mình. |
| `UC-CUS-15` | Xem chi tiết giao dịch theo UUID | `GET /api/v1/transactions/{transactionId}` | **IDOR Check:** Khách hàng phải là chủ sở hữu của tài khoản nguồn hoặc đích trong giao dịch. |

#### `UC-CUS-16` — Thanh toán Hóa đơn / QR Code / Merchant
- **API:** `POST /api/v1/payments`
- **Điều kiện tiên quyết:** Header `Idempotency-Key` (khuyến nghị), `paymentMethod` thuộc `INTERNAL_ACCOUNT` / `BILL_PAYMENT` / `QR_CODE`.
- **Luồng chính:**
  1. Kiểm tra IDOR: `sourceAccountId` thuộc sở hữu khách hàng.
  2. `PaymentServiceImpl` ủy quyền `TransactionApi` thực hiện trừ tiền nguồn → cộng tiền `merchantAccountId` + ghi Sổ cái kép.
  3. Lưu bản ghi `payments` (trạng thái `COMPLETED`) và phát sự kiện Kafka (`201 Created`).
- **Ngoại lệ:** `400 ERR_PAY_001`, `422 ERR_TXN_001` (thiếu số dư), `403 ERR_AUTH_002`.

#### `UC-CUS-17`..`UC-CUS-19` — Tra cứu Hóa đơn & Hộp thư Thông báo

| Mã UC | Tên Use Case | Endpoint | Chi tiết |
| :--- | :--- | :--- | :--- |
| `UC-CUS-17` | Xem lịch sử thanh toán theo tài khoản | `GET /api/v1/payments/account/{accountId}` | Lọc `status`, phân trang. **IDOR Check** tài khoản nguồn. |
| `UC-CUS-18` | Xem chi tiết hóa đơn thanh toán | `GET /api/v1/payments/{paymentId}` | **IDOR Check:** chỉ chủ tài khoản thanh toán mới xem được (`404 ERR_PAY_002` nếu không tồn tại). |
| `UC-CUS-19` | Xem hộp thư thông báo cá nhân | `GET /api/v1/notifications/me` | Đọc thông báo biến động số dư / giao dịch do Kafka Listener bất đồng bộ ghi vào bảng `notifications` theo `recipientUserId` từ JWT (`200 OK`). |

---

## 4. Nhóm `ROLE_STAFF` — Giao dịch viên Quầy & Nhân viên Vận hành

Ngoài toàn bộ API thuộc nhóm `AUTHENTICATED` (với đặc quyền **không bị chặn IDOR** khi tra cứu/thao tác hỗ trợ khách hàng), `ROLE_STAFF` có các Use Case chuyên biệt được gắn `@PreAuthorize("hasAnyRole('STAFF', 'ADMIN')")` hoặc `@PreAuthorize("hasAnyRole('ADMIN', 'STAFF')")`:

### `UC-STF-01` — Tìm kiếm & Quản lý Danh sách Khách hàng (CIF)
- **API:** `GET /api/v1/customers`
- **Mô tả:** Tìm kiếm toàn bộ khách hàng theo `keyword` (tên, CCCD, email, SĐT) và `status` (`ACTIVE`/`INACTIVE`/`SUSPENDED`/`CLOSED`) có phân trang (`200 OK`).
- **Ngoại lệ:** `CUSTOMER` gọi sẽ bị chặn ngay ở Security (`HTTP 403`).

### `UC-STF-02` — Thay đổi Trạng thái Hồ sơ Khách hàng
- **API:** `PATCH /api/v1/customers/{customerId}/status`
- **Mô tả:** Chuyển đổi trạng thái vòng đời CIF (`ACTIVE`, `INACTIVE`, `SUSPENDED`, `CLOSED`) khi xác minh KYC hoặc tạm ngưng hồ sơ. Ghi Audit Log thao tác.

### `UC-STF-03` — Xem Toàn bộ Danh sách Tài khoản Hệ thống
- **API:** `GET /api/v1/accounts`
- **Mô tả:** Truy vấn phân trang tất cả tài khoản ngân hàng (lọc tùy chọn theo `status`: `ACTIVE`, `FROZEN`, `CLOSED`) phục vụ chăm sóc khách hàng và kiểm tra tại quầy.

### `UC-STF-04` — Đóng băng (Freeze) Tài khoản
- **API:** `PATCH /api/v1/accounts/{accountId}/freeze`
- **Mô tả:** Chuyển tài khoản `ACTIVE` → `FROZEN` để tạm khóa mọi giao dịch ghi Nợ/rút tiền/chuyển khoản khi khách hàng báo mất hoặc có dấu hiệu bất thường. Tự động ghi Audit Log `ACCOUNT_FROZEN`.
- **Ngoại lệ:** `404 ERR_ACC_001` (không tìm thấy tài khoản), `422 ERR_ACC_003` (tài khoản đã `CLOSED`).

### `UC-STF-05` — Mở băng (Unfreeze) Tài khoản
- **API:** `PATCH /api/v1/accounts/{accountId}/unfreeze`
- **Mô tả:** Khôi phục tài khoản đang `FROZEN` → `ACTIVE` và ghi Audit Log `ACCOUNT_UNFROZEN`.

### `UC-STF-06` — Nạp Tiền mặt tại Quầy (Cash Deposit)
- **API:** `POST /api/v1/transactions/deposit`
- **Mô tả:** Giao dịch viên thu tiền mặt tại quầy và nạp vào tài khoản khách hàng.
- **Luồng chính:**
  1. Xác thực quyền `STAFF / ADMIN`.
  2. Acquire Pessimistic Lock (`FOR UPDATE`) trên tài khoản đích & kiểm tra tài khoản `ACTIVE`, khớp `currency`.
  3. Ghi Có (Credit) vào tài khoản khách hàng.
  4. `LedgerApi` ghi cặp bút toán Sổ cái kép đối ứng với tài khoản **Kho quỹ hệ thống (`SYS-GL-VAULT-001`)**: `DEBIT Vault` / `CREDIT Customer`.
  5. Phát sự kiện Kafka thông báo biến động số dư và trả `201 Created`.
- **Ngoại lệ:** `400 ERR_TXN_002 / 003`, `404 ERR_ACC_001`, `422 ERR_ACC_002 / 003`.

### `UC-STF-07` — Rút Tiền mặt tại Quầy (Cash Withdrawal)
- **API:** `POST /api/v1/transactions/withdraw`
- **Mô tả:** Giao dịch viên chi tiền mặt tại quầy và trừ số dư tài khoản khách hàng.
- **Luồng chính:** Khóa `FOR UPDATE` tài khoản khách hàng → kiểm tra `balance >= amount` & trạng thái `ACTIVE` → trừ số dư → ghi Sổ cái kép (`DEBIT Customer` / `CREDIT SYS-GL-VAULT-001`) → phát Kafka alert → trả `201 Created`.
- **Ngoại lệ:** `422 ERR_TXN_001` (số dư không đủ), `422 ERR_ACC_002 / 003`.

### `UC-STF-08` — Hoàn tiền Hóa đơn / Giao dịch Merchant (Payment Refund)
- **API:** `POST /api/v1/payments/{paymentId}/refund`
- **Mô tả:** Nhân viên hỗ trợ hoàn lại tiền cho khách hàng theo mã thanh toán `paymentId` kèm lý do bắt buộc (`reason`).
- **Luồng chính:** `PaymentServiceImpl` gọi `TransactionApi.reverse()` tạo giao dịch đảo ngược **Append-Only** trên Sổ cái kép, chuyển trạng thái hóa đơn sang `REFUNDED`, phát sự kiện Kafka và trả `200 OK`.
- **Ngoại lệ:** `404 ERR_PAY_002`, `422 ERR_TXN_007` (đã hoàn tác trước đó).

---

## 5. Nhóm `ROLE_ADMIN` — Quản trị Hệ thống, Sổ cái & Kiểm toán

`ROLE_ADMIN` kế thừa toàn bộ chức năng của `STAFF` & `CUSTOMER`, đồng thời nắm giữ **7 Use Case nhạy cảm nhất** (`@PreAuthorize("hasRole('ADMIN')")`) ảnh hưởng trực tiếp tới an ninh hệ thống, đóng băng vòng đời tài khoản, đảo sổ cái tài chính và đối soát kiểm toán.

### `UC-ADM-01` — Mở khóa Tài khoản Người dùng bị Khóa
- **API:** `POST /api/v1/auth/users/{userId}/unlock` (`AuthController.unlockUser`)
- **Mô tả:** Gỡ bỏ trạng thái `LOCKED` và reset bộ đếm đăng nhập sai (`failedLoginAttempts = 0`) cho user bị khóa do Brute-Force. Ghi Audit Log sự kiện mở khóa.
- **Ngoại lệ:** `403` nếu không phải `ADMIN`; `404 ERR_AUTH_007` nếu `userId` không tồn tại.

### `UC-ADM-02` — Đóng Tài khoản Ngân hàng Vĩnh viễn
- **API:** `PATCH /api/v1/accounts/{accountId}/close` (`AccountController.closeAccount`)
- **Điều kiện tiên quyết:** Số dư tài khoản bắt buộc phải bằng **`0`** (`balance == 0`).
- **Luồng chính:** Kiểm tra `balance.compareTo(ZERO) == 0` → chuyển trạng thái tài khoản sang `CLOSED` (không thể mở lại) → ghi Audit Log `ACCOUNT_CLOSED` (`200 OK`).
- **Ngoại lệ:** `422 ERR_ACC_004` (`ACCOUNT_HAS_REMAINING_BALANCE`) nếu tài khoản vẫn còn số dư.

### `UC-ADM-03` — Đảo Giao dịch (Transaction Reversal — Append-Only Ledger)
- **API:** `POST /api/v1/transactions/{transactionId}/reverse` (`TransactionController.reverse`)
- **Mô tả:** Sửa sai giao dịch tài chính đã hạch toán mà **tuyệt đối không UPDATE/DELETE** dòng sổ cái cũ.
- **Luồng chính:**
  1. Kiểm tra giao dịch gốc tồn tại và chưa từng bị đảo (`status != REVERSED`).
  2. Khóa cả 2 tài khoản liên quan theo thứ tự UUID tăng dần, hoàn trả số dư từ tài khoản nhận về tài khoản gửi.
  3. Tạo bản ghi Transaction mới loại `REVERSAL` + cặp bút toán Sổ cái kép đảo chiều tương ứng (`Append-Only`).
  4. Ghi Audit Log, phát sự kiện Kafka thông báo và trả `201 Created`.
- **Ngoại lệ:** `404 ERR_GEN_004`, `422 ERR_TXN_007` (`TRANSACTION_ALREADY_REVERSED`), `422 ERR_TXN_001` (tài khoản đích không còn đủ số dư để thu hồi).

### `UC-ADM-04` — Xem Toàn bộ Nhật ký Kiểm toán Hệ thống (Audit Logs)
- **API:** `GET /api/v1/audit-logs` (`AuditController`)
- **Mô tả:** Xem danh sách toàn bộ dấu vết kiểm toán (ai làm gì, vào lúc nào, trạng thái `SUCCESS`/`FAILURE`, phân trang `page`, `size`, lọc `status`).

### `UC-ADM-05` — Truy vết Audit Log theo Người thực hiện (Actor)
- **API:** `GET /api/v1/audit-logs/actor/{actorId}` (`AuditController`)
- **Mô tả:** Điều tra toàn bộ hành vi của một nhân viên, admin hoặc khách hàng cụ thể trong hệ thống.

### `UC-ADM-06` — Truy vết Audit Log theo Tài nguyên (Resource)
- **API:** `GET /api/v1/audit-logs/resource/{resourceType}/{resourceId}` (`AuditController`)
- **Mô tả:** Xem lịch sử mọi tác động trên một thực thể cụ thể (ví dụ `resourceType = ACCOUNT` hoặc `TRANSACTION`, kèm `resourceId` UUID) phục vụ thanh tra / tra soát nội bộ.

### `UC-ADM-07` — Đối soát Số dư Tài khoản vs Sổ cái Kép (Reconciliation)
- **API:** `GET /api/v1/reconciliation/accounts/{accountId}` (`ReconciliationController`)
- **Mô tả:** Engine kiểm tra tính toàn vẹn tài chính cốt lõi của Core Banking.
- **Luồng chính:**
  1. Đọc `recordedBalance` hiện tại từ bảng `accounts` (`module-account`).
  2. Tính toán độc lập `ledgerCalculatedBalance = SUM(CREDIT) - SUM(DEBIT)` trực tiếp từ bảng `ledger_entries` (`module-ledger`).
  3. So sánh độ lệch `discrepancy = recordedBalance - ledgerCalculatedBalance` và trả kết quả `balanced: true/false` (`200 OK`).
- **Giá trị nghiệp vụ:** Phát hiện tức thời sai lệch số dư kế toán nếu có bất kỳ lỗi ghi dữ liệu bất thường nào.

---

## 6. Bảng Đối chiếu Nhanh Toàn bộ 39 API theo Role (Quick Reference)

| Nhóm Quyền | Số lượng | Các API thuộc phạm vi quản lý |
| :--- | :---: | :--- |
| **`PUBLIC`** | **5** | `GET /gateway/health`, `GET /api/v1/health`, `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh` |
| **`ROLE_CUSTOMER` (`AUTHENTICATED` + IDOR)** | **19** | `GET /auth/me`, `POST /auth/logout`, `POST /customers`, `GET /customers/me`, `GET/PUT /customers/{id}`, `POST /accounts`, `GET /accounts/{id}`, `GET /accounts/customer/{id}`, `GET /accounts/{id}/balance`, `GET /accounts/lookup/{num}`, `POST /transactions/transfer`, `POST /transactions/sepay-simulate`, `GET /transactions/{id}`, `GET /transactions/account/{id}`, `POST /payments`, `GET /payments/{id}`, `GET /payments/account/{id}`, `GET /notifications/me` |
| **`ROLE_STAFF` (+ toàn bộ `AUTHENTICATED`)** | **8 độc lập + 19 chung** | `GET /customers`, `PATCH /customers/{id}/status`, `GET /accounts`, `PATCH /accounts/{id}/freeze`, `PATCH /accounts/{id}/unfreeze`, `POST /transactions/deposit`, `POST /transactions/withdraw`, `POST /payments/{id}/refund` *(và truy cập các API tra cứu/mở/cập nhật không bị giới hạn IDOR)* |
| **`ROLE_ADMIN` (+ toàn bộ `STAFF`)** | **7 độc quyền + 27 chung** | `POST /auth/users/{id}/unlock`, `PATCH /accounts/{id}/close`, `POST /transactions/{id}/reverse`, `GET /audit-logs`, `GET /audit-logs/actor/{id}`, `GET /audit-logs/resource/{type}/{id}`, `GET /reconciliation/accounts/{id}` |
