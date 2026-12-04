# Triển khai có kiểm soát

## Cloudflare

1. Chạy các kiểm thử trong README. Build tài sản tĩnh bằng `pnpm build`.
2. Tạo các binding bí mật cho môi trường `production` bằng trang cấu hình Workers hoặc `pnpm exec wrangler secret put TÊN --env production`. Xem tên biến trong .env.example. Firebase web API key là cấu hình client có thể công khai, khóa riêng của service account chỉ nằm tại backend.
3. Cấu hình route HTTPS của cửa hàng tại Cloudflare. Tên Worker, tài sản tĩnh, SQLite Durable Object migration và cron 15 phút nằm trong wrangler.jsonc. Preview URL và workers.dev đã tắt sẵn.
4. Sau khi được phép triển khai, dùng `pnpm exec wrangler deploy --env production`. Thử đăng nhập từng vai trò và đối soát một ca, một báo cáo, một kỳ lương bằng spreadsheet thử riêng trước khi chuyển dữ liệu thật.

Cloudflare có Durable Objects SQLite ở gói Free. Google Sheets có hạn mức theo phút và khuyến nghị giữ payload nhỏ. Kiểm tra hạn mức và khả năng dùng Drive Shared Drive trên tài khoản cụ thể trước khi bật sao lưu tự động.

- [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Cloudflare Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- [Google Sheets API limits](https://developers.google.com/workspace/sheets/api/limits)
- [Firebase pricing](https://firebase.google.com/pricing)

## Google Sheets và Drive

1. Tạo spreadsheet nghiệp vụ riêng, bật Sheets API và Drive API trong dự án Google Cloud, rồi cấp quyền chỉnh sửa spreadsheet cho service account. Thư mục sao lưu cần thuộc Shared Drive có quyền phù hợp cho service account.
2. Nạp SHEETS_ID, GOOGLE_CLIENT_EMAIL và GOOGLE_PRIVATE_KEY vào môi trường shell riêng. Chạy `pnpm schema` để kiểm tra. Với bảng trống, chạy `pnpm schema --apply` để thêm các tab thiếu. Script dừng khi tiêu đề tab hiện có không khớp. Nó giữ nguyên dữ liệu sẵn có.
3. Các tiêu đề cột lấy từ schema. Giá trị ô được lưu dạng văn bản chứa JSON nguyên thủy để giữ chính xác đơn vị tiền, boolean, chuỗi, mảng và giá trị rỗng. Ví dụ UID có dấu ngoặc kép trong ô văn bản. Đặt OWNER_UID, OWNER_NAME và OWNER_EMAIL, rồi chạy `pnpm bootstrap --apply` để tạo chủ quán và cấu hình ban đầu khi các tab cấu hình còn trống.
4. Thêm DRIVE_FOLDER_ID để scheduler ghi một bản sao JSON mỗi ngày (giờ Việt Nam). Có thể tải và phục hồi bản sao từ tài khoản Chủ quán. Token thiết bị được loại khỏi bản sao khi xuất, vì vậy thiết bị cần đăng ký lại sau khôi phục.
5. Khi adapter báo chờ đối soát, xem khóa `pending` trong Durable Object và kiểm tra ID marker ở tab Operations. Nếu marker xuất hiện, lượt đọc tiếp theo tự mở khóa. Nếu provider xác nhận yêu cầu đã thất bại và marker vắng mặt, cần vận hành có kiểm soát để giải phóng pending. Lưu snapshot trước mọi thao tác phục hồi thủ công.

## Firebase

1. Bật Email/Password Authentication, tạo tài khoản chủ quán rồi gắn UID vào hồ sơ bằng script bootstrap. Sau đó tạo tài khoản Firebase và gắn UID đúng cho từng nhân viên ở màn hình Nhân viên.
2. Cấu hình FIREBASE_PROJECT_ID và FIREBASE_API_KEY. Backend xác minh chữ ký, issuer, audience và token expiry, sau đó lấy quyền từ hồ sơ đang hoạt động trong Sheets.
3. Với thông báo đẩy, bật FCM HTTP v1 và cấp quyền gửi thông báo cho service account. Cấu hình Firebase web app và VAPID public key, dùng giao diện Cá nhân trên HTTPS để đăng ký trình duyệt. Cấu hình FIREBASE_APP_ID, FIREBASE_MESSAGING_SENDER_ID và FIREBASE_VAPID_KEY để bật tùy chọn cho web. Lời nhắc bên trong ứng dụng vẫn dùng bảng Notifications.
4. Cron và Google Drive/Firebase production cần kiểm thử thực tế với credentials trên môi trường riêng.

- [Xác minh Firebase ID token](https://firebase.google.com/docs/auth/admin/verify-id-tokens)
- [Firebase Cloud Messaging Web](https://firebase.google.com/docs/cloud-messaging/js/client)
- [Sheets batch update](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/batchUpdate)
