# Kết quả kiểm thử

Ngày kiểm tra 04/12/2026 bằng Node 24, pnpm 11.25.0 và Chromium cài sẵn trong môi trường Cloud.

| Kiểm tra                                    | Kết quả                                                                                                                                                                   |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile`            | Đạt. Dùng store có quyền ghi của workspace Cloud                                                                                                                          |
| `pnpm lint`, `pnpm typecheck`, `pnpm build` | Đạt                                                                                                                                                                       |
| `pnpm test`                                 | 17 bài unit và tích hợp. Quy tắc giờ công qua ngày, lương, phân quyền, tranh suất, idempotency, điều chỉnh, chốt lương, stock/checklist chung, mở lại kho và an toàn XLSX |
| `pnpm test:e2e`                             | 8 bài Playwright đạt. Kiểm tra đổi vai trò, thao tác nhân viên, xét duyệt và xác nhận kỳ lương, quyền truy cập                                                            |
| Responsive                                  | 360, 390, 768, 1024 và 1440 px. Kiểm tra điều hướng và chiều rộng. Xem ảnh chụp cục bộ ở 390 và 1440 px trong phiên thực hiện                                             |
| PWA                                         | Chromium xác nhận service worker điều khiển bản build và trả trang hướng dẫn khi chuyển ngoại tuyến                                                                       |
| Worker demo                                 | Wrangler local, SQLite Durable Object. Tạo nguyên liệu rồi đọc lại qua HTTP                                                                                               |
| Worker production                           | `wrangler deploy --env production --dry-run` tạo gói, kiểm tra assets và binding thành công                                                                               |
| Production trên dịch vụ thật                | Chờ kiểm tra Sheets API, Drive, Firebase Auth, FCM, Cron, GPS và xác minh mạng tại cửa hàng                                                                               |

## Giới hạn và việc còn lại

- Demo chạy một cửa hàng và dùng dữ liệu tương đối theo ngày seed. Chấm công demo dùng giờ máy chủ với khung giờ nới rộng để trình diễn.
- PWA có màn hình ngoại tuyến. Ghi dữ liệu cần kết nối.
- OpenAPI mô tả các nhóm và trường đầu vào chính. Thêm schema chi tiết cho các action và response ở T24.
- Snapshot giao diện phù hợp dữ liệu demo và cửa hàng nhỏ. Đo số lượng bản ghi, quota và thời gian trả API trong pilot. Vận hành chính thức cần quy trình lưu trữ lịch sử và xử lý thao tác Sheets không rõ kết quả.
- Push nền, phiên Firebase hết hạn, cron trên Cloudflare, sao lưu thực tế và kiểm soát vị trí/mạng cần thử với tài khoản, thiết bị và địa chỉ thật trước khi đưa vào vận hành.
