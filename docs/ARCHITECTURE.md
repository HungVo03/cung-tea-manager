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

`SheetsStore` cache metadata cấu trúc 15 tab trong 10 phút (tự xóa cache khi đọc/ghi lỗi để phục hồi khi schema thay đổi), giảm một nửa lượt đọc metadata khi cache 20 giây hết hạn. Chủ quán có thể kiểm tra và giải phóng khóa `pending` chưa commit qua `GET/POST /api/v1/pending` (tuần tự hóa qua `coordinated.serialize`). Tác vụ định kỳ `runJobs` tự dọn bản ghi kỹ thuật `Operations` quá 30 ngày (luôn giữ marker commit Google Sheets) và `ScheduledJobs` quá 90 ngày; dữ liệu nghiệp vụ chờ chốt chính sách lưu trữ với chủ quán. Khi gửi thông báo FCM HTTP v1 nhận phản hồi 404/410, Durable Object tự đánh dấu ngừng hoạt động cho thiết bị tương ứng.
