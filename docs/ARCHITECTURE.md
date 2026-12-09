# Kiến trúc

React/Vite → Hono /api/v1 → services/domain → Repository → lưu trữ. Query Client dùng một snapshot theo vai trò và cập nhật cache sau mutation. Các endpoint theo tài nguyên hỗ trợ phân trang. Trạng thái nội bộ dùng UTC ISO 8601. Ngày nghiệp vụ dùng YYYY-MM-DD theo Asia/Ho_Chi_Minh. Tiền VND là số nguyên.

Demo Vite dùng tệp JSON ghi nguyên tử bằng rename. Demo Worker dùng Durable Object Storage. Production phối hợp mọi đọc/ghi trong một Durable Object và chỉ lưu nghiệp vụ chính thức tại Google Sheets. File tracking tiến độ là tài liệu riêng.

## Lưu trữ Google Sheets

Spreadsheet mới có 15 tab, tổng 159 cột lưới. Các tab nghiệp vụ tách số, boolean và văn bản thành cột riêng, có bộ lọc. Cột type phân biệt các loại bản ghi chung tab.

| Tab gộp          | Dữ liệu                                           |
| ---------------- | ------------------------------------------------- |
| Access           | Vai trò và quyền                                  |
| ShiftSchedule    | Mẫu ca và lịch ca                                 |
| Timekeeping      | Chấm công và yêu cầu điều chỉnh                   |
| InventoryReports | Phiếu nguyên liệu và dòng chi tiết                |
| Checklists       | Mẫu checklist và mục checklist                    |
| System           | Thiết bị, nhật ký, thao tác ghi và tác vụ định kỳ |

Chín tab riêng gồm Employees, ShiftRegistrations, SalaryRates, PayrollPeriods, PayrollDetails, ChecklistResults, Ingredients, Notifications và Settings. System lưu nội dung kỹ thuật dưới dạng JSON. API, demo và bản sao JSON tiếp tục dùng 23 nhóm dữ liệu bên dưới. Adapter tự nhận diện spreadsheet cũ.

## Hợp đồng dữ liệu

Trường chính xác, kiểu dữ liệu, nullable và validation nằm trong packages/contracts/src/index.ts. Mỗi bảng có id, version, createdAt, updatedAt. Các khóa ngoại dưới đây đều là ID ổn định.

| Bảng               | Trường nghiệp vụ và quan hệ                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------------- |
| Employees          | name, email, phone, role, active, uid Firebase tùy chọn                                                 |
| Roles              | code OWNER/MANAGER/EMPLOYEE, name                                                                       |
| Permissions        | role và key quyền, enabled                                                                              |
| Devices            | employeeId, label, token FCM, active                                                                    |
| ShiftTemplates     | name, start/end, capacity, active                                                                       |
| Shifts             | templateId, name, date, startsAt/endsAt, opensAt/closesAt, capacity                                     |
| ShiftRegistrations | shiftId, employeeId, CONFIRMED/WAITING/CANCELLED                                                        |
| Attendance         | shiftId, employeeId, inAt/outAt, breakMinutes, minutes, late, early                                     |
| AttendanceRequests | attendanceId, employeeId, đề nghị inAt/outAt, breakMinutes, reason, status, reviewedBy                  |
| SalaryRates        | employeeId, effective, hourly                                                                           |
| PayrollPeriods     | name, from/to, ESTIMATED/CONFIRMED/PAID                                                                 |
| PayrollDetails     | periodId, employeeId, attendanceId, date, minutes, hourly, basePay, allowance, bonus, adjustment, total |
| ChecklistTemplates | templateId, name, active                                                                                |
| ChecklistItems     | checklistId, name, active                                                                               |
| ChecklistResults   | shiftId, itemId, employeeId, DONE/ISSUE, note                                                           |
| Ingredients        | name, group, unit, minimum, active                                                                      |
| StockReports       | shiftId, employeeId, date                                                                               |
| StockReportDetails | reportId, ingredientId, quantity, good, note, ENOUGH/LOW/OUT/BAD                                        |
| Notifications      | employeeId, title, body, page, read                                                                     |
| Settings           | name, address, ngưỡng muộn, ngày mở đăng ký, nhắc giờ ra, lịch tự động, GPS, mạng IPv4                  |
| AuditLogs          | employeeId, action, subject, detail                                                                     |
| Operations         | employeeId, action, SHA-256 request, result, mã xác nhận batch                                          |
| ScheduledJobs      | key, slot, DONE/FAILED                                                                                  |

## Nhất quán

Queue chạy tuần tự trong một Durable Object. Trước khi ghi, API xác nhận phân quyền, phiên bản và điều kiện nghiệp vụ. Google Sheets nhận cập nhật nhiều bảng trong một batch có marker commit trong nhóm Operations. Khi mất kết nối, adapter đọc lại marker và giữ khóa ghi nếu kết quả còn bất định. Retry với backoff áp dụng cho lượt đọc và phản hồi quota ghi rõ ràng. Thiết kế giả định chỉ Worker và script khởi tạo được ghi vào spreadsheet.

Thao tác ghi từ UI có Idempotency-Key. Key gắn với actor, đích và hash nội dung. Máy khách dùng lại key khi kết nối lỗi ngay trong lượt gửi, tự làm mới Firebase ID token qua global `setUnauthorizedHandler` (chống gọi trùng bằng `useRef`) khi nhận HTTP 401 và có fallback UUID qua `crypto.getRandomValues` khi trình duyệt không hỗ trợ `crypto.randomUUID`. Đăng ký trùng, chấm công trùng, checklist chung và báo cáo ca được chặn bởi nghiệp vụ. Các quản lý đọc, sửa và xét duyệt trong phạm vi quyền được cấp.

`SheetsStore` cache metadata cấu trúc 15 tab trong 10 phút (tự xóa cache khi đọc/ghi lỗi để phục hồi khi schema thay đổi), giảm một nửa lượt đọc metadata khi cache 20 giây hết hạn. Chủ quán có thể kiểm tra và giải phóng khóa `pending` qua `GET/POST /api/v1/pending`; việc không thấy marker chưa chứng minh batch đã kết thúc, nên đường giải phóng legacy chưa đủ an toàn cho giao dịch V2.5 bất định. Tác vụ định kỳ `runJobs` dọn các `Operations` quá 30 ngày ngoài nhóm kho/lương được giữ lại (luôn giữ marker commit Google Sheets) và `ScheduledJobs` quá 90 ngày; dữ liệu nghiệp vụ chờ chốt chính sách lưu trữ với chủ quán. Khi gửi thông báo FCM HTTP v1 nhận phản hồi 404/410, Durable Object tự đánh dấu ngừng hoạt động cho thiết bị tương ứng.

## Nền giao dịch V2.5 — T67 (đã triển khai)

**Phạm vi dữ liệu.** Giữ nguyên ID và dữ liệu V4 của `Ingredients`, `StockReports`, `StockReportDetails`, `SalaryRates` và `PayrollDetails`. Các bảng mở rộng cho sổ biến động kho, chứng từ, lô/mẻ, công thức và `PayrollTransactions` thuộc các tác vụ tiếp theo; không suy diễn báo cáo cũ thành phiếu nhập, không tự tạo số tồn đầu kỳ, giá hay hạn dùng.

**Hợp đồng giao dịch.** API xác thực actor, nhận `Idempotency-Key`, định danh bằng hash `v2` của `[actorId, key]` và digest payload chuẩn hóa `canonicalJson`. Cùng actor/key nhưng khác action hoặc payload trả 409. Trước khi replay kết quả cũ, `assertWriteAuthorized` kiểm tra lại quyền hiện hành trên mọi route ghi (`writeRoutes`), trả 403 nếu quyền đã bị thu hồi.

**Persistence và phục hồi.** Durable Object tuần tự hóa đọc/ghi theo cửa hàng. `SheetsStore.save` trên V4 dùng `spreadsheets.batchUpdate` nguyên tử kèm `ctm_transaction_guard` (`updateNamedRange` + `deleteNamedRange` + `addNamedRange`) và marker `ctm_tx_*` trong `Operations`. Khi timeout, adapter kiểm tra marker trước khi quyết định; với khóa `fenced`, `clearPending` legacy bị chặn và phải đi qua `recoverFencedPending` để xoay guard vô hiệu hóa batch cũ trước khi giải phóng khóa.

**Đọc có giới hạn.** `SheetsStore` hỗ trợ `loadScoped(tables)` và `readTablePage(table, { page, limit })` đọc theo cửa sổ hàng giới hạn trên metadata đã cache mà không tải toàn bộ các bảng lịch sử khi phân trang.
