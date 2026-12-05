# Kết quả kiểm thử

Ngày kiểm tra 05/12/2026 trên Windows bằng Node 24, pnpm 11.25.0 và Chrome đã cài (`PLAYWRIGHT_CHROMIUM_EXECUTABLE`).

| Kiểm tra                                    | Kết quả                                                                                                                                                                             |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile`            | Đạt                                                                                                                                                                                 |
| `pnpm lint`, `pnpm typecheck`, `pnpm build` | Đạt (0 lỗi, 0 cảnh báo Biome)                                                                                                                                                       |
| `pnpm test` / `pnpm test:coverage`          | 41 bài unit và tích hợp (5 tệp: `business`, `sheets`, `storage`, `worker`, `client`). Coverage dòng `apps/api/src` + `packages/contracts/src`: 92,86% (stmts 91,43%, branch 84,53%) |
| `pnpm test:e2e`                             | 8 bài Playwright đạt (17,3s). Kiểm tra đổi vai trò, thao tác nhân viên, xét duyệt và xác nhận kỳ lương, quyền truy cập và 5 viewport responsive                                     |
| Responsive                                  | 360, 390, 768, 1024 và 1440 px. Kiểm tra điều hướng và chiều rộng                                                                                                                   |
| PWA                                         | Chromium xác nhận service worker điều khiển bản build và trả trang hướng dẫn khi chuyển ngoại tuyến                                                                                 |
| Worker demo                                 | Wrangler local, SQLite Durable Object. Tạo nguyên liệu rồi đọc lại qua HTTP và chạy scheduled event                                                                                 |
| Worker production                           | `wrangler deploy --env production --dry-run` tạo gói (1001,22 KiB / gzip 179,79 KiB), kiểm tra assets, Durable Object và biến môi trường thành công                                 |
| Production trên dịch vụ thật                | Sheets 15 tab đã thử với định danh giả; vẫn chờ xác minh Firebase Auth, FCM trên thiết bị thật, Drive Shared Drive, Worker/Cron production, GPS và mạng tại cửa hàng                |

## Giới hạn và việc còn lại

- Demo chạy một cửa hàng và dùng dữ liệu tương đối theo ngày seed. Chấm công demo dùng giờ máy chủ với khung giờ nới rộng để trình diễn.
- PWA có màn hình ngoại tuyến. Ghi dữ liệu cần kết nối.
- Dữ liệu kỹ thuật (`Operations` 30 ngày trừ marker commit, `ScheduledJobs` 90 ngày) đã tự dọn trong `runJobs`; retention dữ liệu nghiệp vụ chờ chủ quán chốt.
- Snapshot giao diện phù hợp dữ liệu demo và cửa hàng nhỏ. Đo số lượng bản ghi, quota và thời gian trả API trong pilot tải thật.
- Push nền, Firebase Auth/refresh token thật, cron trên Cloudflare production, sao lưu Drive Shared Drive và kiểm soát vị trí/mạng cần thử với tài khoản, thiết bị và địa chỉ thật trước khi đưa vào vận hành.
