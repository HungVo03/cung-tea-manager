# Cưng Tea Manager — Giao diện web (T66)

Tài liệu này ghi nhận kết quả hoàn thiện redesign giao diện trong phạm vi `apps/web` cho Task T66, đồng bộ với hệ thống token tại `../../DESIGN.md` và đặc tả nghiệp vụ `../../CUNG_TEA_MANAGER_BUSINESS_SPEC_V2.0.md`.

## Phạm vi giao diện đã rà soát & hoàn thiện

- **Bản sắc & hệ thống dùng chung:** Xanh trà (`#1d4d3a`), nền giấy kraft ấm (`#f5f1e8`), chữ Be Vietnam Pro, tiếng Việt; bảo toàn toàn bộ `.uNNN` CSS và comment bản quyền MIT của Lucian UX/UI Prompt.
- **Điều hướng & bố cục responsive (360 / 390 / 768 / 1440 px):**
  - Shell nhân viên (4 mục: `Hôm nay`, `Ca làm`, `Lịch sử`, `Cá nhân`) và quản trị (5 mục: `Tổng quan`, `Nhân viên`, `Ca làm`, `Công việc`, `Thêm`), hỗ trợ `safe-area-inset-bottom`, `.view-stage` dùng `overflow-x: clip`, không tràn ngang, nội dung cuối trang không bị thanh điều hướng đáy che.
  - Header `Hôm nay` của nhân viên trên màn hình hẹp (`<= 400px`) ẩn pill thương hiệu phụ để giữ tên gọn gàng.
  - Mục `Thêm > Cấu hình` trên mobile (`< 850px`) giữ thanh điều hướng phụ (`Về Thêm` và tab `Cấu hình | Tự động hóa | Gửi thông báo`) ở đầu trang thay vì đẩy xuống cuối trang.
- **Bảng dữ liệu & danh sách:**
  - Chuyển breakpoint `.responsive-table` sang `max-width: 768px` (khớp token `tableCard: 768px` trong `DESIGN.md`), thêm `min-width: 0` cho `.table-wrap` để tránh tràn bảng ở tablet `768px` (`Nhân viên`, `Tiền lương`).
  - Thẻ ca ngày (`.shift-day-card`) đặt `min-width: 0; overflow: hidden` để cuộn ngang mượt trong vùng chứa.
- **Vùng chạm, khả năng truy cập & giảm chuyển động:**
  - Nâng vùng chạm tối thiểu `40px` trên mobile/tablet (`< 850px`) cho `.admin-person-link`, tab khoảng thời gian biểu đồ (`.admin-shell .u416-tab`) và nút `.admin-v5-stock-alert .btn`.
  - Bổ sung `:focus-visible` thống nhất (`2px solid var(--green)`, `outline-offset: 2px`) cho `summary`, `[role="tab"]`, `[role="slider"]`, `[tabindex]`.
  - Đảm bảo `prefers-reduced-motion: reduce` đưa mọi animation về `0.001ms`.
- **Trạng thái & điều phối ca:**
  - Trang đăng nhập hiển thị thông báo lỗi và nút `Thử lại` khi tải `workspace` hoặc `config` thất bại (kể cả chế độ demo).
  - Báo cáo có nút `Thử lại` khi tải thất bại; nút lưu mẻ nguyên liệu chỉ báo `Đang lưu…` khi đang gửi và giữ disabled khi chưa chọn số lượng.
  - Điều phối ca hỗ trợ ca đã đủ người (thêm vào danh sách chờ) và không hiển thị nhân viên đã chấm công trong lựa chọn xóa.

## Kiểm chứng thực tế

- `pnpm lint` (Biome): đạt (`133` file).
- `pnpm typecheck` (`tsc --noEmit`): đạt.
- `pnpm build` (Vite): đạt (`index.css` 129.81 kB / gzip 25.42 kB; `index.js` 332.73 kB / gzip 104.57 kB).
- `pnpm test` (Vitest): `165 / 165` đạt (`18` file).
- `pnpm test:e2e` (Playwright gốc): `85 / 85` đạt.
- `pnpm exec playwright test -c apps/web/playwright.config.ts`: `24 / 24` đạt (`dialogs`, `report-states`, `shift-assignment`, `stock-state`, `layout-overflow`, `states`, `a11y-keyboard`).

## Giới hạn chưa kiểm chứng

- Chưa kiểm tra trên thiết bị di động thật (iOS Safari, Android Chrome).
- Chưa kiểm tra trên trình duyệt Safari / Firefox hoặc bằng phần mềm đọc màn hình (NVDA / VoiceOver).
- POS không thuộc phạm vi đặc tả V2 hiện tại.
