# Triển khai có kiểm soát

## Cloudflare

1. Chạy các kiểm thử trong README. Chạy `pnpm preflight` để kiểm tra biến môi trường bắt buộc và tùy chọn (định dạng `SHEETS_ID`, `GOOGLE_CLIENT_EMAIL`, `GOOGLE_PRIVATE_KEY` PEM, cảnh báo khi cấu hình thiếu một phần Web Push), thêm `--bootstrap` nếu sắp chạy bootstrap (`OWNER_UID`, `OWNER_NAME`, `OWNER_EMAIL`), hoặc `pnpm preflight --check-live` để kiểm tra thêm kết nối thực tế tới Google Sheets (15/23 tab), Google Drive (`DRIVE_FOLDER_ID`) và Firebase Identity Toolkit trước khi triển khai. Build tài sản tĩnh bằng `pnpm build`.
2. Tạo các binding bí mật cho môi trường `production` bằng trang cấu hình Workers hoặc `pnpm exec wrangler secret put TÊN --env production`. Xem tên biến trong .env.example. Firebase web API key là cấu hình client có thể công khai, khóa riêng của service account chỉ nằm tại backend.
3. Môi trường production dùng HTTPS qua `workers.dev` khi cửa hàng chưa có tên miền riêng. Tên Worker, tài sản tĩnh, SQLite Durable Object migration và cron 15 phút nằm trong `wrangler.jsonc`. Preview URL vẫn tắt.
4. Sau khi được phép triển khai, dùng `pnpm exec wrangler deploy --env production`. Thử đăng nhập từng vai trò và đối soát một ca, một báo cáo, một kỳ lương bằng spreadsheet thử riêng trước khi chuyển dữ liệu thật.

Cloudflare có Durable Objects SQLite ở gói Free. Google Sheets có hạn mức theo phút và khuyến nghị giữ payload nhỏ. Kiểm tra hạn mức và khả năng dùng Drive Shared Drive trên tài khoản cụ thể trước khi bật sao lưu tự động.

- [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Cloudflare Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- [Google Sheets API limits](https://developers.google.com/workspace/sheets/api/limits)
- [Firebase pricing](https://firebase.google.com/pricing)

## Google Sheets và Drive

1. Tạo spreadsheet nghiệp vụ riêng, bật Sheets API và Drive API trong dự án Google Cloud, rồi cấp quyền chỉnh sửa spreadsheet cho service account. Thư mục sao lưu cần thuộc Shared Drive có quyền phù hợp cho service account.
2. Nạp SHEETS_ID, GOOGLE_CLIENT_EMAIL và GOOGLE_PRIVATE_KEY vào môi trường shell riêng. Chạy `pnpm schema` để kiểm tra. Với bảng trống, chạy `pnpm schema --apply` để thêm các tab thiếu. Script dừng khi tiêu đề tab hiện có không khớp. Nó giữ nguyên dữ liệu sẵn có.
3. Spreadsheet mới dùng 15 tab và có bộ lọc. Nếu file mới có tab mặc định, kiểm tra tab đó trống trước khi xóa. Đặt OWNER_UID, OWNER_NAME và OWNER_EMAIL, rồi chạy `pnpm bootstrap --apply` khi dữ liệu cấu hình còn trống.
4. Thêm DRIVE_FOLDER_ID để scheduler ghi một bản sao JSON mỗi ngày (giờ Việt Nam). Có thể tải và phục hồi bản sao từ tài khoản Chủ quán. Token thiết bị được loại khỏi bản sao khi xuất, vì vậy thiết bị cần đăng ký lại sau khôi phục.
5. Khi adapter báo chờ đối soát, xem khóa `pending` trong Durable Object và đối chiếu ID pending với trường request của dòng system_sheet_commit trong tab System hoặc Operations. Nếu khớp, lượt đọc tiếp theo tự mở khóa. Nếu provider xác nhận yêu cầu đã thất bại và marker vắng mặt, dùng tài khoản `OWNER` để xử lý có kiểm soát trực tiếp trên giao diện web (màn hình **Tạm dừng để đối soát** khi HTTP 503) hoặc qua API phục hồi (lưu snapshot/bản sao JSON trước mọi thao tác):
   - Gọi `GET /api/v1/pending` (yêu cầu Bearer token của `OWNER`, trả `403` với vai trò khác) để kiểm tra `{ pendingId, committed }`.
   - Nếu `pendingId` khác `null` và `committed === false` (đã xác nhận thao tác không ghi lên Sheets), gọi `POST /api/v1/pending` với body `{ "id": "<pendingId>", "confirm": true }` để giải phóng khóa (`{ cleared: true, id }`). Endpoint trả `409` nếu không khớp `pendingId` hoặc `committed === true`.

### Chuyển từ 23 tab sang 15 tab

1. Tạm dừng các nguồn ghi, kiểm tra Durable Object đã đối soát hết pending và giữ một bản sao JSON riêng.
2. Dùng SHEETS_ID của spreadsheet đích trống, chạy `pnpm schema --apply`. Đặt SOURCE_SHEETS_ID là spreadsheet 23 tab.
3. Chạy `pnpm schema:migrate` để kiểm tra. Thêm `--apply` để sao chép sang đích và đọc lại đối chiếu từng nhóm bản ghi. `pnpm schema:migrate --verify` chạy đối soát độc lập trước khi phát sinh ghi ở đích. Dữ liệu nghiệp vụ được kiểm tra đầy đủ, marker kỹ thuật được tạo mới. Bản ghi copy trực tiếp có thể chứa token thiết bị, vì vậy quyền của đích phải giới hạn như nguồn.
4. Chỉ chuyển cấu hình SHEETS_ID của Worker sau khi đối soát thành công. Giữ nguồn để có thể quay lại trước khi ghi ở đích. Sau khi đích đã có dữ liệu mới, cần đối soát chênh lệch trước khi quay lại.
5. Mỗi ô JSON giới hạn an toàn 49.000 ký tự và mỗi lô ghi 1,8 MB. Với snapshot lớn hơn giới hạn, cần chia kế hoạch chuyển đổi và đối soát trước khi dùng dữ liệu thật.

## Firebase

Trước khi cập nhật T45, sao lưu Sheet, dừng các nguồn ghi và chạy `pnpm schema:upgrade` trên bản sao thử. Dùng `pnpm schema:upgrade --apply` để thêm cột `username` ở cuối tab Employees trước khi Worker mới đọc dữ liệu. Phiên bản Worker cũ kiểm tra tiêu đề cột, nên cần phối hợp thời điểm nâng cấp dữ liệu và triển khai.

1. Bật Email/Password Authentication, tạo tài khoản chủ quán rồi gắn UID vào hồ sơ bằng script bootstrap. Giữ đăng ký công khai ở trạng thái tắt. Worker tạo tài khoản Firebase khi quản lý cấp tài khoản hoặc nhân viên tự đăng ký. Người tự đăng ký chỉ vào ứng dụng sau khi người có quyền sửa và khóa tài khoản duyệt ở mục **Nhân viên**. Tài khoản mới dùng tên đăng nhập và mật khẩu. Email dùng để khôi phục mật khẩu. Tài khoản cũ chưa có tên đăng nhập vẫn dùng email để đăng nhập.
2. Cấu hình FIREBASE_PROJECT_ID và FIREBASE_API_KEY. Cấp tài khoản dịch vụ Worker quyền `firebaseauth.users.create` và `firebaseauth.users.get` trong dự án Firebase để tạo tài khoản và đối soát khi thử lại. Backend xác minh chữ ký, issuer, audience và token expiry, sau đó lấy quyền từ hồ sơ đang hoạt động trong Sheets.
3. Với thông báo đẩy, bật FCM HTTP v1 và cấp quyền gửi thông báo cho service account. Cấu hình Firebase web app và VAPID public key, dùng **Thêm → Bật thông báo** hoặc **Cá nhân** trên HTTPS để đăng ký trình duyệt. Cấu hình FIREBASE_APP_ID, FIREBASE_MESSAGING_SENDER_ID và FIREBASE_VAPID_KEY để bật tùy chọn cho web. Lời nhắc bên trong ứng dụng vẫn dùng bảng Notifications.
4. Trong Firebase Console, mở **Project settings → Cloud Messaging → Web Push certificates** để lấy khóa công khai VAPID. Với dự án mới, tạo cặp khóa một lần. Lấy App ID và Messaging Sender ID từ cấu hình ứng dụng Web ở tab General.
5. Sau khi nạp đủ cấu hình vào Worker, kiểm tra `GET /api/v1/config` có `data.identity.push`. Trên điện thoại, chọn **Thêm → Bật thông báo** hoặc bật trong **Cá nhân** và chọn **Cho phép**. Với iPhone hoặc iPad từ 16.4, thêm ứng dụng vào màn hình chính rồi mở từ biểu tượng.
6. Thử bằng tài khoản và thông báo riêng trong môi trường thử. Kiểm tra khi đã đóng ứng dụng, lúc khóa màn hình, khi chạm vào tin và sau khi tắt thông báo trên thiết bị. Cron và Google Drive cũng cần kiểm thử với cấu hình thật riêng.

- [Xác minh Firebase ID token](https://firebase.google.com/docs/auth/admin/verify-id-tokens)
- [Firebase Cloud Messaging Web](https://firebase.google.com/docs/cloud-messaging/web/get-started)
- [Sheets batch update](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/batchUpdate)

## Checklist sẵn sàng go-live (T23 / T24)

1. Nạp biến môi trường vào shell riêng và chạy `pnpm preflight --bootstrap --check-live`.
2. Khởi tạo spreadsheet sạch 15 tab bằng `pnpm schema --apply` rồi chạy `pnpm bootstrap --apply`.
3. Nạp secrets lên Cloudflare production bằng `pnpm exec wrangler secret put TÊN --env production`, build với `pnpm build` và triển khai khi được phép bằng `pnpm exec wrangler deploy --env production`.
4. Chạy smoke test trên môi trường thật: đăng nhập 3 vai trò, thử **Quên mật khẩu?** / đổi mật khẩu / khóa nhân viên, đăng ký nhận thông báo FCM trên thiết bị thật, chạy cron 15 phút kiểm tra sao lưu Google Drive Shared Drive, thử GPS và IPv4 tại cửa hàng, và đo quota đọc/ghi Sheets thực tế.
5. Chốt chính sách lưu trữ dữ liệu nghiệp vụ (chấm công, lương, báo cáo nguyên liệu, thông báo) với chủ quán (`T24`).
