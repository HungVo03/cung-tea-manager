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

## Nền giao dịch V2.5 — T67, thiết kế chưa nghiệm thu

**Phạm vi dữ liệu.** Giữ nguyên ID và dữ liệu V4 của `Ingredients`, `StockReports`, `StockReportDetails`, `SalaryRates` và `PayrollDetails`. Các bảng mở rộng cho sổ biến động kho, chứng từ, lô/mẻ, công thức và `PayrollTransactions` thuộc các tác vụ tiếp theo; cần chốt schema, quan hệ, migration và đối soát trước khi dùng. Không suy diễn báo cáo cũ thành phiếu nhập, không tự tạo số tồn đầu kỳ, giá hay hạn dùng.

**Hợp đồng giao dịch.** API hiện xác thực actor và nhận `Idempotency-Key` tùy chọn; khóa mới được định danh bằng hash của cặp actor/key, có tra khóa legacy khi actor khớp. Digest payload mới có phiên bản và chuẩn hóa thứ tự thuộc tính; digest legacy chỉ nhận lại đúng biểu diễn cũ. Với cùng actor/key, action và payload khác trả 409. Trước replay cần kiểm tra quyền hiện hành; hiện mới có kiểm tra chuyên biệt cho một số đường kho/lương, chưa chứng minh mọi đường ghi. Đường giao dịch V2.5 cần bắt buộc key, định danh giao dịch bền vững và danh sách phiên bản kỳ vọng theo tài nguyên/ID; service kiểm quyền, dữ liệu và version trong cùng lượt tuần tự trước khi ghi. Một movement mới phải có ID bất biến, ID giao dịch, tham chiếu mặt hàng/chứng từ, loại và số lượng biến động; số trước/sau và snapshot giá chỉ lưu khi có dữ liệu xác thực. Đây là đề xuất contract, chưa có service hoặc schema đầy đủ.

**Persistence và phục hồi.** Dùng Durable Object hiện có để tuần tự ghi theo cửa hàng và một spreadsheet Sheets hiện có. Một `spreadsheets.batchUpdate` chứa các thay đổi liên quan, operation/idempotency và marker hoàn thành trong `Operations`; marker phải tồn tại cùng lô với dữ liệu. Khi timeout, đọc marker trước khi quyết định; marker vắng tức thời không chứng minh lô không thể hoàn tất sau đó. Trạng thái chưa rõ phải giữ an toàn, không retry hoặc xóa khóa mù; cần bổ sung cơ chế phục hồi có bằng chứng kết quả cuối cùng trước khi nghiệm thu. Endpoint giải phóng `pending` legacy chưa đáp ứng điều kiện đó. `batchUpdate` không tự cung cấp so sánh phiên bản nguyên tử với writer ngoài Durable Object; việc sửa Sheets trực tiếp, script hoặc writer khác cần bị loại trừ hoặc có cơ chế fence được chứng minh. Không coi nhiều request hay spreadsheet là một giao dịch.

**Đọc có giới hạn.** Thiết kế dự kiến tách danh mục và trạng thái hiện tại khỏi ledger append-only. Dùng cache/index vị trí và phiên bản được kiểm chứng trong Durable Object; chỉ quét index ID khi khởi động lạnh, dựng lại hoặc phục hồi. Tra cứu lịch sử theo trang và dải hàng có giới hạn, không tải toàn bộ ledger cho mỗi nghiệp vụ. Cần kiểm chứng tính đúng khi thêm dòng, có dòng trống, thay đổi schema, cache hết hạn/khởi động lại và writer ngoài DO. Hot cache chỉ là tối ưu, không chứng minh đọc lạnh đã có giới hạn hoặc tính đúng sau ghi ngoài luồng. Schema/index, pagination và đường giao dịch mới chưa hoàn tất.

**Bằng chứng và giới hạn.** Checkpoint `0598cca` bổ sung ba test giả lập V4 xuyên API → repository → SheetsStore: một lô nhiều bảng kèm marker, lỗi sau khi dựng một phần dữ liệu tạm nhưng không ghi dữ liệu giả, timeout trước commit không gửi lại khi còn bất định, và timeout sau commit tra marker rồi replay một lần. Test mô phỏng tính nguyên tử phía Google, không xác nhận hành vi dịch vụ thật. Benchmark giả lập 35 mặt hàng/90 ngày tại `91e23b9` cho thấy 10 lần thao tác gây 10 lần batchGet toàn 23 ranges V4; p95 và số 429 giả lập không đại diện mạng hoặc quota thực. T67 chưa nghiệm thu về scoped reads, hợp đồng/persistence V2.5, phục hồi pending và quyền trên toàn bộ đường ghi.
