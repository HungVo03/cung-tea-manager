# T51 — Thiết kế đồng bộ giao diện crafting-ui, Brand Sound & Nhập mẻ nguyên liệu mới

## Mục tiêu & Định hướng (`crafting-ui`: `unslop` + `lucian-uxui`)

- **Sản phẩm**: Hệ thống quản lý vận hành cửa hàng **Cưng Tea** (Chủ quán, Quản lý, Nhân viên).
- **Tính cách giao diện**: Ấm áp, gọn gàng, chính xác, đậm chất giấy trà & lá trà (`#f7f4ee` / `#fdfbf7` + `#214e3c` / `#163327`).
- **Nguyên tắc**:
  - Giữ **1 nguồn CSS token duy nhất** tại `:root` cho toàn bộ Desktop, Admin Mobile và Nhân viên (xóa ghi đè xám lạnh `#f3f5f6` / `#194a36`).
  - Nhịp lưới `4px`, bo góc lồng nhau (`8–10px` control, `12–16px` card, `16–20px` panel), số liệu `tabular-nums`, câu chữ tiếng Việt tự nhiên không dấu `!`, không glow/gradient lòe loẹt.
  - Chuẩn hóa motion tokens (`--ease`, `--ease-out-soft`, `--ease-spring`, `--dur-fast/med/enter`) và tôn trọng `prefers-reduced-motion: reduce`.

## 5 Hạng mục triển khai

1. **Đồng bộ màu sắc & CSS Tokens**: Thống nhất toàn bộ biến màu về bảng màu giấy trà ấm + xanh trà `#214e3c` trên `style.css`, `admin-mobile.css`, `lucian-tokens.css`, `index.html`, `manifest.webmanifest`.
2. **Brand Sound «Cưng Chime & Boba Pop» (Web Audio API)**:
   - Pha 1 (`0–110ms`): Boba Pop `420 → 580 → 380 Hz`.
   - Pha 2 (`90ms–1,2s`): Chuông thủy tinh `C6 (1046,5 Hz) – E6 (1318,5 Hz) – G6 (1568 Hz)` kèm hài âm nhẹ, reverb ~`1,1s` và limiter hướng `-14 LUFS`.
   - Tự phát khi có thông báo chưa đọc mới (cooldown `2,5s`, tôn trọng autoplay policy), kèm công tắc bật/tắt & nút **Nghe thử** ở _Cài đặt thông báo_, _Trang cá nhân_ và đầu bảng thông báo `#074`.
3. **Hiệu ứng chuyển động**: Bảng thông báo `#074` và Dropdown Avatar `#408` cùng bung từ góc trên phải (`transform-origin: top right`); bổ sung thanh trượt định vị GPU cho tab màn _Hôm nay_ (Nhân viên); đồng bộ micro-interactions nút bấm/chuyển trang.
4. **Menu Header — Dropdown Avatar Lucian `#408`**: Hợp nhất nút avatar trên topbar thành 1 nút duy nhất mở dropdown neo dưới avatar (_Trang cá nhân_, _Ca của tôi_ cho Quản lý, _Đổi vai trò demo_ ở Demo, _Đăng xuất_), hỗ trợ phím mũi tên/`Escape`/click ngoài.
5. **Quy trình Admin Nhập mẻ nguyên liệu mới (Phương án A)**:
   - `POST /api/v1/stock-batches` (quyền `ingredients.edit` hoặc `work.edit`) cập nhật trực tiếp vào báo cáo tồn kho trong ngày (hoặc tự tạo theo ca trong ngày), không đổi schema 15 tab Google Sheets.
   - Tự tính lại `ENOUGH / LOW / OUT`, cập nhật Dashboard theo trạng thái mới nhất của từng nguyên liệu trong ngày và tự phát/khắc phục cảnh báo kho.
