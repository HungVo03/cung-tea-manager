# Cưng Tea Manager V2.0

Ứng dụng quản lý vận hành một cửa hàng trà sữa. Giao diện tiếng Việt, múi giờ Việt Nam và hỗ trợ cài như PWA từ bản build.

## Chạy demo

Yêu cầu Node.js 24 và pnpm 11.25.0.

```sh
pnpm install
pnpm dev
```

Mở `http://localhost:3000`. Bản demo mở ở vai trò Chủ quán. Dùng nút **DEMO** hoặc menu tài khoản để chuyển giữa Chủ quán, Quản lý và Nhân viên. Trong trình duyệt đã đăng xuất, màn hình đăng nhập hiển thị ba tài khoản mẫu.

Demo dùng API Hono và lưu thay đổi vào `.data/demo.json`. Đổi đường dẫn bằng biến `DEMO_DATA_FILE`. Một tiến trình demo quản lý một tệp dữ liệu. Nếu dùng proxy riêng, đặt CUNG_TEA_PREVIEW_HOST thành hostname của proxy để Vite cho phép truy cập. Dùng **Thêm → Dữ liệu → Khôi phục dữ liệu mẫu** để đặt lại từ giao diện Chủ quán. Chrome hoặc Chromium có thể cài PWA từ `pnpm build && pnpm preview` trên localhost hoặc HTTPS. Khi ngoại tuyến, ứng dụng hiện hướng dẫn kết nối lại.

## Các lệnh

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
pnpm preview
```

Có thể đặt `PLAYWRIGHT_CHROMIUM_EXECUTABLE` thành đường dẫn tới Chromium có sẵn. Playwright chạy một tiến trình riêng trên cổng 3100, dùng dữ liệu riêng. `pnpm dev:worker` chạy backend Durable Object cục bộ sau khi build.

## Điểm vào

- [Kiến trúc và schema](docs/ARCHITECTURE.md)
- [Nghiệp vụ và phạm vi](docs/BLUEPRINT.md)
- [Thiết lập Cloudflare, Google Sheets, Drive và Firebase](docs/DEPLOYMENT.md)
- [Backlog](docs/TASKS.md)
- [Kết quả kiểm thử](docs/PROGRESS.md)
- [Bàn giao](docs/HANDOFF.md)
- [Quyết định nghiệp vụ](docs/KNOWLEDGE.md)
- API OpenAPI 3.1 tại `/api/v1/openapi.json`. Workspace là endpoint tổng hợp mà giao diện dùng cho dữ liệu màn hình.

Production cần thông tin cấu hình thật trước khi kiểm thử tích hợp. Chi phí phụ thuộc hạn mức còn lại và loại thư mục Drive được cấp. Bản demo chạy cục bộ với chi phí hạ tầng bằng 0.
