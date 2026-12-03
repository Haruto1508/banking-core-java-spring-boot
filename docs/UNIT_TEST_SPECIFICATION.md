# BankingCore — Tài liệu Đặc tả Unit Test (Chuẩn lập File Excel)

Tài liệu này tổng hợp đầy đủ các Test Case cho từng module Backend của dự án **BankingCore** theo cấu trúc cột chuẩn QA/Engineering để bạn dễ dàng đưa vào **Microsoft Excel** (hoặc mở trực tiếp file đi kèm [`UNIT_TEST_TEMPLATE.csv`](./UNIT_TEST_TEMPLATE.csv)).

---

## 1. Cấu trúc các Cột cho File Excel Unit Test

Bạn nên tạo bảng Excel gồm **12 cột** chính (cộng thêm cột trạng thái thực thi `Actual Result / Status / Tester / Date`):

| Tên Cột Excel | Ý nghĩa / Quy ước nhập liệu |
| :--- | :--- |
| **Test Case ID** | Mã định danh duy nhất theo module: `UT-AUTH-001`, `UT-CUS-001`, `UT-ACC-001`, `UT-TXN-001`, `UT-LDG-001`, `UT-PAY-001`, `UT-AUD-001`, `UT-NTF-001`, `UT-REC-001`, `UT-SEC-001` |
| **Module** | Tên module Gradle: `module-auth`, `module-customer`, `module-account`, `module-transaction`, `module-ledger`, `module-payment`, `module-audit`, `module-notification`, `module-bootstrap`, `gateway` |
| **Target Class** | Lớp Java cần kiểm thử (VD: `TransactionServiceImpl`, `RateLimitingFilter`) |
| **Target Method** | Hàm cần test (VD: `transfer(...)`, `openAccount(...)`, `closeAccount(...)`) |
| **Test Title / Scenario** | Mô tả ngắn gọn kịch bản kiểm thử (Happy path / Boundary / Negative / Security) |
| **Test Type** | Phân loại: `Positive`, `Negative`, `Validation`, `Security / RBAC`, `IDOR`, `Concurrency`, `Integration` |
| **Actor Role** | Vai trò giả lập: `PUBLIC`, `CUSTOMER`, `STAFF`, `ADMIN` |
| **Precondition / Mock Setup** | Điều kiện đầu vào, dữ liệu DB hoặc mock repository trả về trước khi gọi hàm |
| **Input Data** | Dữ liệu truyền vào DTO / Path / Header (`amount`, `currency`, `Idempotency-Key`, v.v.) |
| **Expected Outcome** | Hành vi mong đợi (lưu DB, ghi sổ cái, gọi Kafka/Audit, giá trị trả về) |
| **Expected Error / HTTP** | `HTTP 200/201` hoặc mã lỗi nghiệp vụ chính xác (`ERR_TXN_001 / 422`, `ERR_AUTH_002 / 403`, ...) |
| **Java Test Reference** | Class kiểm thử tham chiếu sẵn trong source (`AuthServiceImplTest`, `TransactionServiceImplTest`, ...) |

---

## 2. Danh sách Test Case Chi tiết theo từng Module

### 2.1. `module-auth` (`AuthServiceImpl` & `AuthController`)
| Test Case ID | Method | Scenario / Mô tả | Test Type | Precondition / Mock | Input Data | Expected Outcome / HTTP / ErrorCode |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| `UT-AUTH-001` | `register` | Đăng ký thành công User mới với `ROLE_CUSTOMER` | Positive | `existsByUsername=false`, `existsByEmail=false` | `username="new_u"`, `email="a@b.com"`, `password="Pass@123"` | Hash BCrypt, lưu User ACTIVE, sinh JWT + RefreshToken (`HTTP 201`) |
| `UT-AUTH-002` | `register` | Từ chối đăng ký khi trùng Username | Negative | `existsByUsername=true` | `username="demo_user"` | Ném `BusinessException(ERR_AUTH_005 / 409 USER_ALREADY_EXISTS)` |
| `UT-AUTH-003` | `register` | Validate password < 8 ký tự / sai email | Validation | `@Valid RegisterRequest` | `password="123"`, `email="invalid"` | Trả `ERR_GEN_003 / 400 VALIDATION_FAILED` |
| `UT-AUTH-004` | `login` | Đăng nhập thành công và reset `failedLoginAttempts = 0` | Positive | User `ACTIVE`, password khớp BCrypt | `usernameOrEmail="demo_user"`, `password="Password@123"` | Sinh JWT + RefreshToken, ghi Audit `USER_LOGIN` (`HTTP 200`) |
| `UT-AUTH-005` | `login` | Sai mật khẩu liên tiếp đạt ngưỡng khóa tài khoản | Negative | User `ACTIVE`, `failedLoginAttempts = max-1` | `password="WrongPass"` | Đặt `status=LOCKED`, `lockedUntil != null` -> `ERR_AUTH_004` / lần sau `ERR_AUTH_003 (403)` |
| `UT-AUTH-006` | `refreshToken` | Xoay vòng Refresh Token hợp lệ | Positive | RefreshToken `revoked=false`, chưa hết hạn | `refreshToken="<valid_uuid>"` | Thu hồi token cũ, phát hành Access + Refresh Token mới (`HTTP 200`) |
| `UT-AUTH-007` | `refreshToken` | Phát hiện tái sử dụng Token đã bị thu hồi (Reuse Detection) | Security | RefreshToken có `revoked=true` | `refreshToken="<revoked_uuid>"` | Thu hồi toàn bộ RefreshToken của User + ném `ERR_AUTH_006 (401 INVALID_TOKEN)` |
| `UT-AUTH-008` | `logout` | Đăng xuất thu hồi RefreshToken | Positive | Token đang tồn tại | `refreshToken="<valid_uuid>"` | Đặt `revoked=true`, ghi Audit `USER_LOGOUT` (`HTTP 200`) |
| `UT-AUTH-009` | `unlockUser` | Admin mở khóa User bị `LOCKED` | Positive | Caller có `ROLE_ADMIN`, User `LOCKED` | `userId=<uuid>` | Đặt `ACTIVE`, `failedLoginAttempts=0`, `lockedUntil=null` (`HTTP 200`) |
| `UT-AUTH-010` | `unlockUser` | Customer hoặc Staff cố gọi `/unlock` | Security / RBAC | Caller có `ROLE_CUSTOMER` | `userId=<uuid>` | Spring `@PreAuthorize` chặn (`HTTP 403 ACCESS_DENIED`) |

---

### 2.2. `module-customer` (`CustomerServiceImpl` & `CustomerController`)
| Test Case ID | Method | Scenario / Mô tả | Test Type | Precondition / Mock | Input Data | Expected Outcome / HTTP / ErrorCode |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| `UT-CUS-001` | `createCustomer` | `CUSTOMER` tạo hồ sơ KYC tự liên kết `userId` của mình | Positive | User chưa có CIF, CCCD chưa tồn tại | `fullName="Nguyen A"`, `identityNumber="07919..."`, `phone="+84901234567"` | Tự gán `userId=currentUser.id`, sinh `CIF-*`, ghi Audit (`HTTP 201`) |
| `UT-CUS-002` | `createCustomer` | Từ chối tạo CIF khi trùng CCCD (`identityNumber`) | Negative | `existsByIdentityNumber=true` | `identityNumber="<existing>"` | Ném `ERR_CUS_001 / 409 CUSTOMER_ALREADY_EXISTS` |
| `UT-CUS-003` | `createCustomer` | Sai định dạng SĐT hoặc tên rỗng | Validation | `@Valid CreateCustomerRequest` | `phoneNumber="abc"`, `fullName=""` | Ném `ERR_GEN_003 / 400 VALIDATION_FAILED` |
| `UT-CUS-004` | `getCustomerById` | Customer xem hồ sơ của người khác (IDOR) | IDOR | Caller `CUSTOMER` `userA`, target thuộc `userB` | `customerId=<userB_cif>` | Ném `ERR_AUTH_002 / 403 ACCESS_DENIED` |
| `UT-CUS-005` | `getCustomerById` | Không tìm thấy `customerId` | Negative | `findById=Optional.empty()` | `customerId=<random_uuid>` | Ném `ERR_CUS_002 / 404 CUSTOMER_NOT_FOUND` |
| `UT-CUS-006` | `updateCustomer` | Cập nhật thông tin khi hồ sơ đang `CLOSED` | Negative | Customer có `status = CLOSED` | `UpdateCustomerRequest` hợp lệ | Ném `ERR_CUS_004 / 422 CUSTOMER_INVALID_STATUS` |
| `UT-CUS-007` | `updateCustomerStatus` | Staff/Admin chuyển trạng thái sang `CLOSED` | Positive | Caller `STAFF`, Customer `ACTIVE` | `status=CLOSED` | Lưu trạng thái mới, ghi Audit `CUSTOMER_STATUS_UPDATED` (`HTTP 200`) |
| `UT-CUS-008` | `searchCustomers` | Customer gọi API tìm kiếm toàn danh sách CIF | Security / RBAC | Caller `ROLE_CUSTOMER` | `GET /api/v1/customers` | Bị chặn `403 Forbidden` |

---

### 2.3. `module-account` (`AccountServiceImpl` & `AccountController`)
| Test Case ID | Method | Scenario / Mô tả | Test Type | Precondition / Mock | Input Data | Expected Outcome / HTTP / ErrorCode |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| `UT-ACC-001` | `openAccount` | Mở tài khoản `SAVINGS` cho Customer `ACTIVE` | Positive | Customer `ACTIVE`, quyền hợp lệ | `customerId`, `accountType=SAVINGS`, `currency="VND"` | Khởi tạo `balance=0`, sinh `ACC-*`, `status=ACTIVE` (`HTTP 201`) |
| `UT-ACC-002` | `openAccount` | Mở tài khoản cho Customer không tồn tại / `INACTIVE` | Negative | Customer không tồn tại hoặc không `ACTIVE` | `customerId`, `accountType=CURRENT` | Ném `ERR_CUS_002 (404)` hoặc `ERR_CUS_004 (422)` |
| `UT-ACC-003` | `openAccount` | Cố tình truyền `accountType = SYSTEM` qua API | Negative / Edge | Caller bất kỳ | `accountType=SYSTEM` | Bị từ chối (`400` / Business validation vì `SYSTEM` là tài khoản nội bộ) |
| `UT-ACC-004` | `openAccount` | Currency không đúng 3 ký tự in hoa (`vn`, `US1`) | Validation | `@Valid OpenAccountRequest` | `currency="vn"` | Trả `ERR_GEN_003 / 400 VALIDATION_FAILED` |
| `UT-ACC-005` | `getAccountById` | Customer xem tài khoản của Customer khác | IDOR | Caller `userA`, Account thuộc `userB` | `accountId=<userB_acc>` | Ném `ERR_AUTH_002 / 403 ACCESS_DENIED` |
| `UT-ACC-006` | `freezeAccount` | Staff đóng băng tài khoản `ACTIVE` -> `FROZEN` | Positive | Account `ACTIVE` | `accountId` | Cập nhật `status=FROZEN` (`HTTP 200`) |
| `UT-ACC-007` | `unfreezeAccount` | Staff mở đóng băng tài khoản `FROZEN` -> `ACTIVE` | Positive | Account `FROZEN` | `accountId` | Cập nhật `status=ACTIVE` (`HTTP 200`) |
| `UT-ACC-008` | `closeAccount` | Admin đóng tài khoản khi `balance == 0` | Positive | Account `balance = 0.0000`, Caller `ADMIN` | `accountId` | Cập nhật `status=CLOSED` (`HTTP 200`) |
| `UT-ACC-009` | `closeAccount` | Admin cố đóng tài khoản vẫn còn số dư (`balance > 0`) | Negative | Account `balance = 1000` | `accountId` | Ném `ERR_ACC_004 / 422 ACCOUNT_HAS_REMAINING_BALANCE` |
| `UT-ACC-010` | `closeAccount` | Staff (không phải Admin) gọi `PATCH /close` | Security / RBAC | Caller `ROLE_STAFF` | `accountId` | Chặn `HTTP 403 ACCESS_DENIED` |

---

### 2.4. `module-transaction` & `module-ledger` (`TransactionServiceImpl`, `LedgerServiceImpl`, `TransactionEventListener`)
| Test Case ID | Method | Scenario / Mô tả | Test Type | Precondition / Mock | Input Data | Expected Outcome / HTTP / ErrorCode |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| `UT-TXN-001` | `deposit` | Nạp tiền vào tài khoản khách hàng (`ACTIVE`) | Positive | Caller `STAFF`, Account `ACTIVE`, Vault `SYS-GL-VAULT-001` tồn tại | `amount=500000`, `currency="VND"` | Cộng tiền Customer, ghi bút toán DEBIT Vault / CREDIT Customer, `HTTP 201` |
| `UT-TXN-002` | `withdraw` | Rút tiền hợp lệ khi đủ số dư | Positive | Caller `STAFF`, `balance=1000000` | `amount=200000`, `currency="VND"` | Trừ tiền Customer, ghi DEBIT Customer / CREDIT Vault, `HTTP 201` |
| `UT-TXN-003` | `withdraw` | Rút tiền vượt quá số dư khả dụng | Negative | Account `balance=100000` | `amount=500000` | Ném `ERR_TXN_001 / 422 INSUFFICIENT_BALANCE` |
| `UT-TXN-004` | `transfer` | Chuyển khoản thành công giữa 2 tài khoản cùng tiền tệ | Positive | Source `ACTIVE` đủ tiền, Target `ACTIVE`, cùng `VND` | `source != target`, `amount=100000`, `Idempotency-Key="K1"` | Khóa 2 TK theo thứ tự UUID, Debit Source, Credit Target, ghi 2 LedgerEntry + Kafka (`201`) |
| `UT-TXN-005` | `transfer` | Chuyển khoản tới chính tài khoản nguồn (`source == target`) | Negative / Boundary | Source = Target | `sourceAccountId == targetAccountId` | Ném `ERR_TXN_004 / 400 SAME_ACCOUNT_TRANSFER` |
| `UT-TXN-006` | `transfer` | Chuyển khoản khác loại tiền tệ (`VND` -> `USD`) | Negative | Source `VND`, Target `USD` | `currency="VND"` | Ném `ERR_TXN_002 / 400 CURRENCY_MISMATCH` |
| `UT-TXN-007` | `transfer` | Chuyển khoản từ tài khoản đang bị `FROZEN` hoặc `CLOSED` | Negative | Source `status=FROZEN` | `amount=10000` | Ném `ERR_ACC_002 / 422 ACCOUNT_FROZEN` |
| `UT-TXN-008` | `transfer` | Gửi lại cùng `Idempotency-Key` và cùng Payload | Positive / Idempotency | Đã có bản ghi `COMPLETED` khớp hash | `Idempotency-Key="K1"` (payload giống) | Trả về response cache cũ ngay, KHÔNG trừ tiền lần 2 |
| `UT-TXN-009` | `transfer` | Gửi lại `Idempotency-Key` cũ nhưng khác số tiền/đích | Negative / Idempotency | Đã có bản ghi khác request hash | `Idempotency-Key="K1"`, `amount=999999` | Ném `ERR_TXN_006 / 422 IDEMPOTENCY_PAYLOAD_MISMATCH` |
| `UT-TXN-010` | `transfer` | `CUSTOMER` cố chuyển tiền từ tài khoản người khác | IDOR | Caller `userA`, Source thuộc `userB` | `sourceAccountId=<userB>` | Ném `ERR_AUTH_002 / 403 ACCESS_DENIED` |
| `UT-TXN-011` | `transfer` | Số tiền `<= 0` (VD: `0` hoặc `-100`) | Validation | `@Valid TransferRequest` | `amount=0` hoặc `-100` | Trả `ERR_GEN_003 / 400 VALIDATION_FAILED` |
| `UT-TXN-012` | `reverse` | Admin hoàn tác giao dịch `SUCCESS` | Positive | Caller `ADMIN`, TX `SUCCESS` | `transactionId`, `reason="Tra soat"` | Đổi gốc sang `REVERSED`, đảo tiền, tạo REVERSAL + Reversal Journal (`201`) |
| `UT-TXN-013` | `reverse` | Hoàn tác lại giao dịch đã `REVERSED` | Negative | TX đã có `status=REVERSED` | `transactionId` | Ném `ERR_TXN_007 / 422 TRANSACTION_ALREADY_REVERSED` |
| `UT-LDG-001` | `recordTransferJournal` | Kiểm tra cân bằng sổ cái kép `DEBIT == CREDIT` | Positive | Bút toán Transfer hợp lệ | `amount=100000` | Tạo 1 `LedgerJournal` + 2 `LedgerEntry` đối ứng tổng bằng 0 (`ERR_LDG_001` nếu lệch) |
| `UT-LDG-002` | `calculateLedgerBalance` | Tính tổng số dư sổ cái (`SUM(CREDIT) - SUM(DEBIT)`) | Positive | Nhiều bút toán Credit & Debit | `accountId` | Trả giá trị chính xác khớp `accounts.balance` |
| `UT-TXN-014` | `onTransactionCommitted` | Bắn sự kiện sang Kafka khi `kafkaEnabled=true` | Positive | Config `kafkaEnabled=true` | `TransactionCompletedEvent` | Gọi `KafkaTemplate.send(...)` tới topic giao dịch |
| `UT-TXN-015` | `transfer` (20 threads) | Chuyển khoản qua lại A⇄B đồng thời đa luồng | Concurrency | 20 luồng thực thi song song | Chuyển A->B & B->A đồng thời | Không Deadlock nhờ khóa UUID tăng dần, tổng tiền hệ thống bảo toàn |

---

### 2.5. `module-payment` (`PaymentServiceImpl` & `PaymentController`)
| Test Case ID | Method | Scenario / Mô tả | Test Type | Precondition / Mock | Input Data | Expected Outcome / HTTP / ErrorCode |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| `UT-PAY-001` | `processPayment` | Thanh toán hóa đơn / QR thành công qua `TransactionApi` | Positive | Source `ACTIVE`, Merchant khác Source, đủ tiền | `source != merchant`, `amount=350000`, `BILL_PAYMENT` | Ủy quyền `TransactionApi.transfer()`, lưu Payment `COMPLETED`, `HTTP 201` |
| `UT-PAY-002` | `processPayment` | Thanh toán khi `sourceAccountId == merchantAccountId` | Negative | Source = Merchant | `sourceAccountId == merchantAccountId` | Ném `ERR_TXN_004` / `ERR_PAY_001 (400)` |
| `UT-PAY-003` | `refundPayment` | Staff/Admin hoàn tiền hóa đơn đã `COMPLETED` | Positive | Caller `STAFF`, Payment `COMPLETED` | `paymentId`, `reason="Khach huy don"` | Gọi `TransactionApi.reverse()`, cập nhật Payment `REFUNDED` (`HTTP 200`) |
| `UT-PAY-004` | `refundPayment` | Hoàn tiền hóa đơn không tồn tại hoặc đã hoàn | Negative | `findById=empty` hoặc `REFUNDED` | `paymentId` | Ném `ERR_PAY_002 (404)` hoặc `ERR_PAY_001 (400)` |
| `UT-PAY-005` | `getPaymentById` | Customer xem hóa đơn của người khác | IDOR | Caller `userA`, Payment thuộc `userB` | `paymentId` | Ném `ERR_AUTH_002 / 403 ACCESS_DENIED` |

---

### 2.6. `module-audit`, `module-notification`, `reconciliation` & `Security`
| Test Case ID | Method / Class | Scenario / Mô tả | Test Type | Precondition / Mock | Input Data | Expected Outcome / HTTP / ErrorCode |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| `UT-AUD-001` | `AuditServiceImpl.recordAuditLog` | Ghi Audit Log và ẩn dữ liệu nhạy cảm (`password`, `token`) | Security | Metadata chứa field `password`/`token` | `action="USER_LOGIN"`, metadata map | Lưu `audit_logs` với trường nhạy cảm đã bị redact (`***`) |
| `UT-AUD-002` | `AuditController` | Non-Admin truy cập `/api/v1/audit-logs/**` | Security / RBAC | Caller `STAFF` hoặc `CUSTOMER` | `GET /api/v1/audit-logs` | Chặn `HTTP 403 ACCESS_DENIED` |
| `UT-NTF-001` | `NotificationServiceImpl` | Lưu & truy vấn thông báo của người dùng hiện tại | Positive | User có bản ghi notification | `userId`, `page=0, size=20` | Trả danh sách thông báo sắp xếp `createdAt DESC` (`HTTP 200`) |
| `UT-REC-001` | `ReconciliationController` | Admin chạy đối soát sau nạp/chuyển tiền | Positive | Balance khớp sổ cái kép | `GET /reconciliation/accounts/{id}` | Trả `balanced=true`, `discrepancy=0` (`HTTP 200`) |
| `UT-REC-002` | `ReconciliationController` | Customer gọi API đối soát | Security / RBAC | Caller `ROLE_CUSTOMER` | `GET /reconciliation/accounts/{id}` | Chặn `HTTP 403 ACCESS_DENIED` |
| `UT-SEC-001` | `RateLimitingFilter` | Vượt quá hạn mức request trên `/auth/login` | Security | Số request > quota/phút trên Redis | Gửi liên tiếp vượt ngưỡng | Trả `HTTP 429 Too Many Requests` |
| `UT-SEC-002` | `RateLimitingFilter` | Không chặn Rate Limit với API GET thông thường | Positive | Request `GET /api/v1/health` | 50 request liên tục | Cho phép đi qua (`HTTP 200`) |
| `UT-GW-001` | `CorrelationIdFilter` | Gateway tự sinh `X-Correlation-Id` nếu Client không gửi | Positive | Header không có `X-Correlation-Id` | Request bất kỳ qua `:8081` | Header `X-Correlation-Id` được gắn UUID trước khi forward sang `:8080` |
