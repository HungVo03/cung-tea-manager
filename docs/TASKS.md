# Backlog theo phụ thuộc

Dùng bảng này khi khởi tạo GitHub Issues. Bảng tính bàn giao là ảnh chụp trạng thái ban đầu và có các cột để người nhận cập nhật.

| ID  | Nhiệm vụ                        | Phụ thuộc     | Trạng thái              | Phạm vi / ghi chú                                                                                                      |
| --- | ------------------------------- | ------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| T01 | Kiến trúc và yêu cầu            | —             | Đã triển khai           | docs/BLUEPRINT.md, docs/ARCHITECTURE.md                                                                                |
| T02 | Khởi tạo monorepo               | T01           | Đã triển khai           | pnpm, TypeScript, Biome, Vite                                                                                          |
| T03 | Schema và API contracts         | T02           | Đã triển khai           | Hợp đồng 23 nhóm dữ liệu; Sheets mới dùng 15 tab, OpenAPI 3.1                                                          |
| T04 | Demo Repository                 | T03           | Đã triển khai           | Tệp JSON nguyên tử, thêm Durable Object demo                                                                           |
| T05 | Giao diện và design system      | T02           | Đã triển khai           | React, Tailwind, Lucide, Slot và component dùng chung                                                                  |
| T06 | Xác thực demo và quyền          | T03, T04, T05 | Đã triển khai           | Ba vai trò và quyền theo actor                                                                                         |
| T07 | Quản lý nhân viên               | T06           | Đã triển khai           | Hồ sơ, trạng thái, lịch sử, quyền quản lý                                                                              |
| T08 | Quản lý ca                      | T07           | Đã triển khai           | Mẫu, lịch, tranh suất, đôn danh sách chờ                                                                               |
| T09 | Chấm công                       | T08           | Đã triển khai           | Vào/ra, giờ nghỉ, yêu cầu và xét duyệt                                                                                 |
| T10 | Checklist                       | T08           | Đã triển khai           | Theo mẫu ca, kết quả chung, ghi chú                                                                                    |
| T11 | Báo cáo nguyên liệu             | T08           | Đã triển khai           | 20 nguyên liệu mẫu, trạng thái và cảnh báo                                                                             |
| T12 | Tiền lương                      | T09           | Đã triển khai           | Đơn giá có hiệu lực, chốt, thanh toán, Excel                                                                           |
| T13 | Dashboard và báo cáo            | T09–T12       | Đã triển khai           | Dữ liệu thật từ API, lọc, biểu đồ, xuất tệp                                                                            |
| T14 | Thông báo và tác vụ             | T08–T13       | Chờ xác minh production | Worker/DO demo đã chạy local; đã thêm tự tắt token FCM 404/410 và test DO/cron giả lập. Chờ cron production & FCM thật |
| T15 | PWA và responsive               | T05–T14       | Đã triển khai           | Manifest, service worker, giao diện 5 viewport                                                                         |
| T16 | Google Sheets adapter           | T03, T04      | Chờ xác minh production | Đối soát bản thử 15 tab; đã phủ test 429/mất phản hồi/pending lock/23→15 tab. Còn quota tải thật & Worker production   |
| T17 | Firebase adapter                | T06, T14      | Chờ xác minh production | Đã thêm tự làm mới token 401, fallback UUID, tab Tài khoản cho Owner/Manager, test JWT/client. Chờ tài khoản Firebase  |
| T18 | Sao lưu và Excel                | T12, T13, T16 | Chờ xác minh production | JSON/XLSX, bảo vệ UID khôi phục và test Drive backup. Cần xác minh Drive Shared Drive thật                             |
| T19 | Kiểm thử                        | T07–T18       | Cần tiếp tục            | 41 Vitest, 8 Playwright, coverage dòng API/contracts 92,86%. Còn dịch vụ thật và thiết bị                              |
| T20 | Refactor và tối ưu              | T19           | Đã triển khai           | 23 → 15 tab, 598 → 159 cột lưới trên dữ liệu pilot                                                                     |
| T21 | Tài liệu và cấu hình triển khai | T16–T20       | Đã triển khai           | CI, biến môi trường, bootstrap, Cloudflare                                                                             |
| T22 | Bàn giao nhiều AI               | T19–T21       | Đã triển khai           | AGENTS, HANDOFF và bảng tiến độ                                                                                        |
| T23 | Pilot tích hợp chính thức       | T16, T17, T18 | Cần tiếp tục            | Tạo sandbox trên tài khoản được cấp, thử UID, Cron, Drive, FCM, GPS/mạng                                               |
| T24 | Tăng độ phủ hợp đồng và dữ liệu | T23           | Cần tiếp tục            | OpenAPI, lọc lịch sử 90 ngày, tự dọn `Operations` (30 ngày) & `ScheduledJobs` (90 ngày). Còn retention nghiệp vụ       |
