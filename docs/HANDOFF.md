# Bàn giao Cưng Tea Manager

- Task ID T01–T22. AI phụ trách Codex Cloud. Xem trạng thái từng mục trong TASKS.md.
- Nhánh `codex/cung-tea-v2`. Commit triển khai và kiểm thử `efb4179`. Bản bàn giao gồm thêm commit cập nhật tài liệu này.
- Phạm vi gồm toàn bộ monorepo, API và demo, giao diện, contract 23 bảng, công cụ tích hợp và CI.
- File chính nằm trong apps/web, apps/api, packages/contracts, tests, scripts, docs, .github và wrangler.jsonc.
- Kết quả kiểm thử nằm trong PROGRESS.md.
- T23 là nhiệm vụ tiếp theo. Khi có credentials, chạy với tài khoản thử riêng để xác minh Sheets, Drive, Firebase, FCM và Cron. T24 xử lý phần tài liệu API, dữ liệu và theo dõi quy mô.

## T16, T22, T23 — thử nghiệm trên Windows 05/12/2026

- Phụ trách: Codex Desktop. Nhánh `codex/sheets-test-pilot`, cơ sở `c7cd165`; commit bàn giao là commit chứa mục này.
- Đã tạo spreadsheet riêng tư [Cưng Tea Manager — DB thử nghiệm](https://docs.google.com/spreadsheets/d/1ZSz-nFXmxFrAgfiL7eHHhYZaugFIxNiUE9KnPQ_5tTQ/edit). Hiện chỉ có tab trống `ChuaKhoiTao`, chưa có schema và chưa cấp quyền cho service account. Bảng tiến độ là file riêng.
- Demo Windows: website và API hoạt động, ghi và đọc lại nguyên liệu giả, E2E kiểm tra dữ liệu sau tải lại. Truy cập IP Wi-Fi từ máy chủ đã trả HTTP 200; chưa thử trên iPhone thật. HTTP qua Wi-Fi có thể không hỗ trợ `crypto.randomUUID` trên điện thoại.
- Cục bộ: `pnpm lint`, `pnpm typecheck`, `pnpm test` (17/17), `pnpm build`, `pnpm test:e2e` (8/8) đạt. Lần E2E đầu lỗi chờ thông báo, chạy riêng và chạy lại toàn bộ đều đạt. Dùng Chrome đã cài và pnpm 11.25.0. Lint trên Windows cần checkout LF; lần đầu checkout CRLF gây lỗi định dạng, sau chuẩn hóa checkout lint đạt.
- Worker production cục bộ thiếu cấu hình trả HTTP 503 `CONFIG`, không dùng demo. Chưa thử Sheets, Firebase Auth, FCM, Drive hay cạnh tranh qua dịch vụ thật.
- Bước tiếp: tạo Google Cloud project thử nghiệm, bật Sheets API, tạo service account, cấp Editor chỉ cho spreadsheet trên; cung cấp `SHEETS_ID`, `GOOGLE_CLIENT_EMAIL`, `GOOGLE_PRIVATE_KEY` qua shell riêng hoặc secret backend, không commit. Tạo Firebase test project, cấu hình Auth và các biến trong `.env.example`. Chạy `pnpm schema`, `pnpm schema --apply`, kiểm tra lại và chạy lại `--apply`; sau khi 23 tab hợp lệ, xóa tab trống `ChuaKhoiTao` nếu vẫn trống. Sau bootstrap thử API production, khởi động lại coordinator, tranh suất, idempotency và version, rồi cập nhật bằng chứng.

## T16 / T23 — cập nhật thử nghiệm Google Sheets, 05/12/2026

- Project `cung-tea-manager-test`, service account riêng được cấp Editor cho spreadsheet thử nghiệm. Đã chạy `schema --apply` hai lần: tạo 23 bảng, lần sau kiểm tra hợp lệ. Tab tạm trống đã xóa. Các bảng chứa dữ liệu hư cấu dùng để thử, không phải dữ liệu vận hành; không chạy bootstrap trước khi xử lý dữ liệu thử có kiểm soát.
- Dùng API Hono cùng `SheetsStore` và `coordinated` cục bộ với định danh giả: API đã ghi và đọc Google Sheets thật; ghi lặp idempotency không nhân bản, phiên bản cũ trả 409, hai yêu cầu tranh một suất tạo một xác nhận và một chờ, dữ liệu còn sau tạo lại store và coordinator. Schema và ID được kiểm tra khi đọc store.
- Đây không phải kiểm thử Firebase Auth thật hay Cloudflare Durable Object thật. Firebase, FCM, Drive backup, Cron, phục hồi pending và quota vẫn chưa xác minh; production Worker thiếu cấu hình trước đó trả 503. Không có triển khai công khai.
- `pnpm schema` và `pnpm bootstrap` cần Node 24 bật `--experimental-transform-types`; đã cập nhật lệnh để tránh lỗi Node strip-only. Khóa JSON để ngoài Git, không ghi khóa hoặc token vào tài liệu.
- Tiếp theo: thiết lập Firebase project thử, dùng UID thật và bootstrap trong spreadsheet sạch hoặc cô lập dữ liệu thử, kiểm thử Worker/Durable Object và các dịch vụ còn lại, cập nhật bảng tiến độ theo bằng chứng.
