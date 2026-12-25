# Bàn giao Cưng Tea Manager

## POS-FLOOR-1217 — Sơ đồ bàn là màn hình đầu của Bán hàng (17/12/2026)

- Phụ trách: Codex. Trạng thái: hoàn tất trên bản mẫu local; chưa commit, chưa push, chưa triển khai. Nhánh `main`, commit cơ sở `50176ca6` (nhánh local ahead `origin/main`).
- Phạm vi: `CungTea_POS_May_Order.html` và ghi chú bàn giao. Gộp lối vào sơ đồ bàn vào mục Bán hàng; chọn bàn hoặc bán mang về vẫn mở order; mục Bán hàng vẫn được chọn trong màn hình order.
- Kiểm thử Chrome headless với dữ liệu demo: mở sơ đồ bàn, chọn bàn, quay lại sơ đồ, mở đơn mang về đều đạt; không có lỗi JavaScript. Chưa kiểm thử thiết bị thật.
- Bảng theo dõi Google Sheets trả 404/không có quyền truy cập; chưa cập nhật bảng. GitHub connector không trả issue phù hợp; `gh` và `ecc` không có trên máy. Bản mẫu là file chưa được Git theo dõi, có sẵn trước tác vụ; các thay đổi khác được giữ nguyên.
- Tiếp theo: người dùng xem lại bản mẫu và cập nhật bảng theo dõi khi có quyền truy cập.

## Cập nhật quy tắc dự án, đồng bộ Production & Dọn dẹp Worktree (14/12/2026)

- Phụ trách: Antigravity. Trạng thái: đã hoàn tất tại `E:\cungteamanager` (nhánh `main`, **chưa push `origin/main`**).
- Quy tắc mới (`AGENTS.md`): `E:\cungteamanager` là thư mục làm việc chính duy nhất; không tạo thêm bản sao repository, checkout hoặc Git worktree nếu không có yêu cầu rõ ràng; giữ quy tắc kiểm tra Git trước khi sửa và không tự ý push trực tiếp lên `main`.
- Đồng bộ Production:
  - Production live (`https://cung-tea-manager.cung-tea.workers.dev`, Version ID `39e78555-f1de-47a9-90ca-a077c377e0bf`, deploy `14/12/2026 02:49:08 +07:00`) được build từ `codex/prepared-recipe-sync-1214` (`011c6c1b`) kèm 3 file sửa chưa commit (`apps/web/src/features/inventory-v25.tsx`, `apps/web/src/features/stock-page.tsx`, `apps/web/src/style.css`).
  - Đã fast-forward `main` lên `011c6c1b` và commit đồng bộ 3 file production nói trên cùng `AGENTS.md`, `docs/HANDOFF.md`.
  - Xác minh `pnpm typecheck` đạt và `pnpm build` tạo bundle `dist/assets/index-CdxgVtVH.js` (`454.23 kB`) + `dist/assets/index-DxAhgNMk.css` (`165.55 kB`) khớp hoàn toàn với production.
- Dọn dẹp & Bảo toàn:
  - Đã dừng Vite demo cổng `3226` (PID `19204`), xóa toàn bộ 54 worktree phụ (`.codex/worktrees/*` trừ `rewards-release`, `E:\cungteamanager\.worktrees\*`, `E:\cungteamanager-t*`) và các nhánh local tương ứng. Chỉ còn duy nhất `E:\cungteamanager` (`main`). Không xóa nhánh `origin/*` hay dữ liệu production/database.
  - Các thay đổi chưa tích hợp vào production (`inventory-history-separation`, `delete-confirm-1213`, `v25-ui`, `t87`, `t88-payslip`, `t61-admin-set-password`, `storage-and-business`, `t26-spec-completion`, `t59-account-recovery`, `t60-maintenance`, và diff trước đó của `main`) đã được xuất `.patch`/sao lưu file untracked tại:
    `C:\Users\HUNG VO\.gemini\antigravity\brain\ce42f47b-1fb2-4984-8a5c-d72502034ece\scratch\worktree-backups\`
- Tồn đọng / Tiếp theo:
  - `main` cục bộ đang ahead `origin/main` (cần người dùng quyết định khi nào push lên GitHub hoặc mở PR).
  - `CUNG_TEA_MANAGER_BUSINESS_SPEC_V2.0.md` vẫn giữ nguyên chỉnh sửa có sẵn ngoài phạm vi; `.pnpm-store/` giữ nguyên làm store pnpm local.
  - Xem xét tích hợp lần lượt các `.patch` đã bảo toàn (`inventory-history-separation`, `delete-confirm-1213`, `v25-ui`, `t87`, `t88-payslip`, `t61`) khi cần.

## Tối ưu giao diện Kho, Sửa/Xóa mặt hàng (14/12/2026)

- Phụ trách: Antigravity. Trạng thái: đã hoàn thiện và kiểm thử bản local (`http://localhost:3000`); chưa commit, chưa push; chưa triển khai lại production (production đang ở bản rollback `91e3ad94-fabd-4986-b73c-f71a123ba1f6` — `STOCK-UNIT-1213`). Nhánh `main`, commit cơ sở `0842f122`.
- Phạm vi:
  - `apps/api/src/services.ts`, `apps/api/src/openapi.ts`: thêm endpoint `DELETE /api/v1/ingredients/:id` kiểm tra ràng buộc tham chiếu (`409 CONFLICT` nếu đã có giao dịch/phiếu/công thức/mẫu kiểm kê) và dọn công thức sở hữu.
  - `apps/web/src/features/stock-page.tsx`: thêm nút `Xóa` và hộp thoại xác nhận (xóa hẳn hoặc chuyển ngừng sử dụng khi đã có lịch sử); đồng bộ hộp thoại `Sửa` theo mẫu `Tạo mới` (hiện đầy đủ quy đổi, tồn kho/giá nhập và công thức); giữ `Chi phí khác mỗi mẻ (đ)` cho Thành phẩm; bỏ `Đơn vị đóng gói` & `Định lượng mỗi gói` ở Thành phẩm, bỏ `Tồn mục tiêu` và `Thứ tự kiểm kê` khỏi form; hiển thị/nhập `Tồn tối thiểu` theo đơn vị đóng gói; đổi nhãn Nguyên liệu sang `Giá tồn kho` và `Giá nhập / gói`; đổi mục `Khả dụng / Vật lý` trên thẻ Thành phẩm và Nguyên liệu sang `Tồn kho / Quy đổi` (hiển thị `đơn vị đóng gói / đơn vị cơ sở`), bỏ `/ Mục tiêu`.
  - `apps/web/src/features/inventory-v25.tsx`: đổi cột bảng `Tối thiểu / Mục tiêu` thành `Tối thiểu`.
  - `apps/web/src/style.css`: dùng `grid-template-rows: subgrid` cho `.prepared-stats div` để căn thẳng hàng nhãn và số liệu giữa các cột.
  - `tests/inventory-catalog.test.ts`: bổ sung test cho `DELETE /api/v1/ingredients/:id`.
  - Ghi chú: `CUNG_TEA_MANAGER_BUSINESS_SPEC_V2.0.md` có thay đổi từ trước, ngoài phạm vi tác vụ này.
- Đã kiểm thử sau lần sửa cuối: `pnpm exec tsc --noEmit` đạt; `pnpm vitest run tests/inventory-catalog.test.ts` đạt (4/4); `pnpm build` đạt; `pnpm exec biome format --write` trên các file đã sửa đạt. Chưa chạy lại toàn bộ suite Vitest/Playwright E2E.
- Nhiệm vụ kế tiếp để deploy:
  1. Kiểm tra trực tiếp trên local (`http://localhost:3000`), rà soát lại dữ liệu `minimum` của các nguyên liệu hiện có trên production (tránh trường hợp `minimum` bị lưu theo giá trị đã chia hệ số quy đổi như `1/454`).
  2. Tách nhánh/commit các file trong phạm vi (không commit `.pnpm-store/`, `.worktrees/` hay thay đổi ngoài phạm vi).
  3. Chạy `pnpm exec wrangler deploy --env production --keep-vars` khi sẵn sàng phát hành.

## T126 — Mẫu kiểm kê theo giờ (13/12/2026)

- Phụ trách: Codex. Trạng thái: đã hoàn thiện và kiểm thử demo local; chưa push, chưa triển khai production theo yêu cầu. Nhánh `codex/t126-stocktake-templates`, worktree `C:/Users/HUNG VO/.codex/worktrees/t126-stocktake-templates/cungteamanager`; commit test RED `da8b04a7`, mã `dd87670b`, cơ sở `308c85b4` (PR #9 chưa gộp vào main).
- Phạm vi: `packages/contracts/src/index.ts`, API `services`, `inventory-v25`, `views`, `openapi`, adapter Google Sheets; giao diện kho và Hôm nay, `stock-template-dialog.tsx`, thông báo thao tác; `tests/stock-templates.test.ts`, `tests/stock-templates.spec.ts`, `playwright.t126.config.ts`.
- Chủ quán tạo/sửa/xóa mẫu, chọn nguyên liệu và giờ mở Việt Nam; nhân viên chọn mẫu, không thể lưu nháp hoặc gửi trước giờ (kiểm tra tại API). Mỗi nhân viên có báo cáo riêng theo ca và mẫu; tồn chỉ thay đổi sau duyệt. Giữ snapshot tên/danh sách; không xóa mẫu có báo cáo nháp hoặc đang chờ duyệt. Ca qua đêm: giờ sau 00:00 nằm trong ca tính sang ngày tiếp theo. Mẫu bị thiếu nguyên liệu hoạt động cần chủ quán cập nhật.
- Đã kiểm thử: 261 Vitest đạt trước các bổ sung cuối; sau thay đổi cuối 10 kiểm thử mục tiêu đạt, TypeScript và build đạt, Playwright Chrome 390px 1/1 đạt (tạo hai mẫu, gửi mẫu đầu, khóa mẫu cuối), kiểm tra Biome các file thay đổi đạt với một cảnh báo có sẵn. Biome toàn repo còn hai lỗi định dạng có sẵn ở `docs/HANDOFF.md` và `tests/payroll-rate-display.test.ts`.
- Demo local: `http://127.0.0.1:3226`, dữ liệu giả riêng `.data/t126-demo.json`; xác minh `/api/v1/config` trả `mode: demo`. Không dùng dữ liệu production. Vẫn cần người dùng thử nghiệp vụ trên thiết bị thực tế.
- Nếu về sau được yêu cầu tích hợp/triển khai: đối chiếu nhánh production/PR #9, sao lưu và thử migration trên bản sao; schema Sheets V2.5 cần bổ sung hai cột `StockReports.templateId`, `templateName` (có `upgradeHeaders`), cấu hình mẫu lưu trong Settings dạng JSON. Không nâng cấp hoặc ghi production trong tác vụ này.

## T101 — Lịch sử vận hành nhân viên, 12/12/2026

- Codex phụ trách; worktree `E:/cungteamanager/.worktrees/v25-ui`, nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`; chưa commit, chưa push, chưa deploy; bảng theo dõi chưa cập nhật.
- Chỉnh tổng quan tháng, phân nhóm hôm nay và trước đó, nhãn checklist/kiểm kê; giữ bộ lọc và giải trình. Phạm vi `operations.tsx`, `style.css`, `tests/stock-forms-local.spec.ts`; không đổi backend/database.
- TypeScript đạt, Playwright mục tiêu 1/1 kiểm tra tổng quan và lọc, đã xem bản demo nhân viên trên trình duyệt. Chưa gửi giải trình hoặc kiểm tra trên điện thoại thật.

## T100 — Chỉnh bảng thông báo sát mẫu, 12/12/2026

- Codex phụ trách; worktree `E:/cungteamanager/.worktrees/v25-ui`, nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`; chưa commit, chưa push, chưa deploy; bảng theo dõi chưa cập nhật.
- Chỉnh bố cục, thẻ, nút và trình bày trên điện thoại; nút xem tất cả trở lại bộ lọc tất cả. Phạm vi `main.tsx`, `components/lucian.tsx`, `style.css`. Không đổi backend/database.
- TypeScript đạt; Playwright mục tiêu 1/1; đã xem bảng trên trình duyệt local. Chưa kiểm tra thiết bị thật hoặc đánh dấu đã đọc.

## T99 — Giao diện thông báo, 12/12/2026

- Codex phụ trách; worktree `E:/cungteamanager/.worktrees/v25-ui`, nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`; chưa commit, chưa push, chưa deploy; bảng theo dõi chưa cập nhật.
- Chỉnh bảng thông báo, thêm lọc ca làm và nguyên liệu; giữ âm thanh, cài đặt và đánh dấu đã đọc. Phạm vi `main.tsx`, `components/lucian.tsx`, `style.css`, `tests/stock-forms-local.spec.ts`. Không đổi backend/database.
- TypeScript đạt; Playwright mục tiêu 1/1 kiểm tra bộ lọc và mở cài đặt; đã xem bảng trên trình duyệt local. Chưa kiểm tra thao tác đánh dấu đã đọc hay thiết bị thật.

## T98 — Giao diện chấm công quản trị, 12/12/2026

- Codex phụ trách; worktree `E:/cungteamanager/.worktrees/v25-ui`, nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`; chưa commit, chưa push, chưa deploy. Bảng theo dõi chưa cập nhật.
- Nhóm bản ghi theo ngày, thêm lọc thiếu giờ ra và đi muộn, giữ duyệt giờ và yêu cầu bổ sung; phạm vi `operations.tsx`, `style.css`, `tests/stock-forms-local.spec.ts`. Không đổi backend/database.
- TypeScript đạt; Playwright mục tiêu 1/1 kiểm tra lọc và mở duyệt giờ; đã xem giao diện demo local. Chưa lưu phê duyệt hoặc kiểm tra thiết bị thật.

## T92 — Gộp sản xuất vào thành phẩm, 12/12/2026

- Codex phụ trách; worktree `E:/cungteamanager/.worktrees/v25-ui`, nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`; thay đổi chưa commit, chưa push, chưa deploy. Bảng theo dõi chưa cập nhật.
- Lối tắt Sản xuất mở mục Thành phẩm; mục này gồm quản lý thành phẩm, nấu mẻ, tồn và hạn dùng, lịch sử. Giữ đường dẫn cũ. Phạm vi: `admin.tsx`, `stock-page.tsx`, `production-page.tsx`, `tests/stock-forms-local.spec.ts`.
- Kiểm tra TypeScript đạt; Playwright local 1/1 chuyển tab và mở hộp thoại nấu mẻ, chưa xác nhận sản xuất để tránh tạo giao dịch. Lần kiểm tra tại cổng 3201 bị treo tải dữ liệu; kiểm tra đạt trên máy chủ demo mới cổng 3202. Không đổi backend hoặc database.

## T90 — Các khoản bảng lương, 11/12/2026

- Codex phụ trách; worktree `E:/cungteamanager/.worktrees/v25-ui`, nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`; thay đổi chưa commit, chưa push, chưa deploy. Bảng theo dõi chưa cập nhật.
- Nhập thưởng chuyên cần, thưởng hiệu suất, phụ cấp và khấu trừ theo nhân viên/kỳ trên bản local; hiển thị trong bảng và mẫu phiếu chung; giữ thưởng cũ là thưởng khác. Chốt kỳ qua luồng V2.5, giữ các khoản nhập.
- Kiểm thử liên quan: Vitest 3/3, Playwright 1/1 nhập và xem phiếu, TypeScript kiểm tra riêng. Các giá trị kiểm thử đã được ghi vào dữ liệu demo local.
- Giới hạn: hiện chỉ nhập được cho nhân viên có ít nhất một ca có dữ liệu tính lương trong kỳ. Chưa xác minh cập nhật cột Google Sheets V4, dữ liệu kỳ cũ hoặc tạm ứng đối trừ qua nhiều kỳ; không coi bản này là sẵn sàng production. Cần giải quyết các trường hợp này và kiểm tra PDF thực tế trước khi phát hành.

## T89 — Thu nhập nhân viên và xuất phiếu, 11/12/2026

- Codex phụ trách; worktree `E:/cungteamanager/.worktrees/v25-ui`, nhánh `codex/t67-v25-ui-flows`, thay đổi chưa commit và chưa push; chưa deploy production.
- Thu nhập nhân viên đưa tổng lên trước, danh sách ca gọn; nút xuất mở cùng mẫu phiếu quản trị. PNG dùng ảnh từ giao diện mẫu, In / PDF dùng bố cục in của chính phiếu. Phạm vi: `operations.tsx`, `payroll-v25.tsx`, `payslip-template.tsx`, `payslip-template.css`, `package.json`, `pnpm-lock.yaml`, `tests/payslip-employee-export.spec.ts`.
- Kiểm thử: Vitest liên quan 2/2; Playwright nhân viên tải PNG và xác nhận nút gọi in, dùng Chrome local; kiểm tra thực tế PDF trong hộp thoại in chưa hoàn tất. Tiếp tục kiểm tra trên thiết bị thật và Sheets V4 trước khi phát hành. Bảng theo dõi chưa cập nhật; bàn giao ghi tại đây.

## T88 — Phiếu lương, gộp vào bản local V2.5, 11/12/2026

- Codex phụ trách; worktree `E:/cungteamanager/.worktrees/v25-ui`, nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`. Các thay đổi chưa commit, chưa push; giữ nguyên phần checklist và nguyên liệu đang làm.
- Phạm vi: nút xem phiếu lương từng nhân viên, thiết lập mẫu và xem trước; `apps/web/src/features/operations.tsx`, `payslip-template.tsx`, `payslip-template.css`, `packages/contracts/src/index.ts`, `apps/api/src/infrastructure/google.ts` và test T88.
- Demo riêng của worktree đã gộp: mở phiếu Lan Phạm, đối chiếu 7 ca và 889.933 đồng với bảng lương; thay đổi thiết lập, lưu và tải lại vẫn giữ. Vitest mục tiêu 2/2 và TypeScript đạt. Playwright mục tiêu từng bị treo, chưa xác nhận đạt.
- Còn lại: đối soát lưu thiết lập qua Google Sheets V4 thực tế và phiếu kỳ đã chốt; một số trường minh họa trong ảnh mẫu chưa có dữ liệu nghiệp vụ. Chưa deploy production. Bảng theo dõi chưa cập nhật; bàn giao ghi tại đây.

## T68, T72, T79–T81 — Bổ sung V2.5, 11/12/2026

- Codex phụ trách. Nhánh codex/t67-v25-ui-flows, worktree E:/cungteamanager/.worktrees/v25-ui. Thay đổi đang làm việc chưa commit, chưa push.
- Danh mục nguyên liệu lưu nhà cung cấp mặc định, phiếu nhập đề xuất nhà cung cấp khi các dòng cùng nhà cung cấp. Giá nhập gần nhất tính từ sổ nhập đã xác nhận, theo đơn vị cơ sở.
- Tiền lương hiển thị nhân viên, tổng thu nhập và chi tiết ca. Tác vụ định kỳ tạo kỳ từ ngày 1 đến ngày cuối tháng theo giờ Việt Nam, tránh tạo kỳ chồng lấn kỳ cũ. Duyệt giờ công thực hiện tại Chấm công.
- Đối soát bảng mẫu V4 lên V2.5, dữ liệu hư cấu, audit 28 nhóm dữ liệu không lỗi. Bản sao https://docs.google.com/spreadsheets/d/1c7wWvMprjd_cZZIbSLf9rygrF6WYEjYJbm_vhbHoltI/edit. Đã đọc lại nhà cung cấp, giá nhập, tồn và kỳ tháng.
- Kiểm thử trực tiếp demo đã bấm xem ca, lưu nhà cung cấp và xác nhận nhập. Hai Playwright mục tiêu đạt. Vitest 241/241 đạt trước thay đổi cuối loại phần duyệt ở màn lương. Chưa chạy lại toàn bộ Playwright theo yêu cầu mới.
- Còn lại nghiệm thu quy trình đồng bộ Sheets qua adapter và các điều kiện lịch chạy thực tế. Chưa deploy production.

## T67–T86 — Đồng bộ đặc tả và prototype V2.5, 11/12/2026

- Phụ trách Codex. Nguồn `Cung_Tea_Manager_V2.5_Dac_ta_day_du.md` và `Cung_Tea_Manager_V2.5_Prototype (1).html`. Worktree `E:/cungteamanager/.worktrees/v25-ui`, nhánh `codex/t67-v25-ui-flows` từ `1c88fd9`. Nhánh chưa push. T87 có worktree riêng.
- T69–T72. Điều hướng chủ quán 5 mục trên điện thoại, Kho 3 tab, tìm kiếm, nhập nhiều dòng giữ dữ liệu khi lỗi, điều chỉnh qua sổ kho và cấu hình kiểm kê có phiên bản. Phiếu kiểm kê lưu nháp, chủ quán duyệt toàn bộ rồi mới cập nhật tồn. Số đếm gốc và số duyệt được lưu riêng.
- T74–T78. Tạo phiên bản công thức, dự tính định lượng và giá, ghi nhận sản xuất, tồn mẻ và hạn dùng, lịch sử. Nhân viên theo quyền gửi hao hụt chờ duyệt. Chủ quán duyệt hoặc từ chối và có thể điều chỉnh số lượng, chọn mẻ.
- Checklist và T80–T84. Theo dõi tiến độ theo ca, giao checklist theo khoảng ngày và nhân viên, nhân bản mẫu, hướng dẫn từng mục, nhắc trước hạn. Lịch sử cá nhân có lọc ngày và dữ liệu lương/hao hụt, tạm ứng và đối soát giữ nội dung khi gửi lỗi. Báo cáo vận hành có lọc, phân trang, xuất Excel.
- T68. Schema V2.5 bổ sung cột kho và checklist, giữ layout cũ. Kiểm thử round-trip dữ liệu hư cấu; chưa đối soát trên bản sao Google Sheets thực tế. Phạm vi mã gồm `apps/web/src`, `apps/api/src`, `packages/contracts/src/index.ts`, `scripts/sheets.ts` và `tests`.
- Kiểm thử trực tiếp trên demo. Đã bấm đăng nhập, nhập phiếu hai dòng và thấy tồn tăng, tạo checklist và thấy mẫu mới. Playwright kiểm tra xung đột 409, sản xuất và Excel, duyệt kiểm kê/hao hụt, bàn phím và viewport 360/390/768/1440 px. Log giữ trong `.data` của worktree.
- Kết quả kiểm thử. Vitest 239/239, typecheck, lint và build đạt. Lint còn 7 cảnh báo non-null assertion ở test lương đã có từ nhánh nền. Playwright chạy toàn bộ lượt đầu đạt 80/89. Chín ca lỗi ở lượt đầu đều đã chạy lại đạt. Ca mới về cấu hình kiểm kê và giao mẫu checklist cũng đạt. Chưa có một lượt chạy mới đạt toàn bộ cùng lúc.
- Commit triển khai `46c913e`. Tab [nâng cấp kho](https://docs.google.com/spreadsheets/d/1KuXOHI_IKefyN5k9SwI_XuYphohI4bbjQ0FohKZ3Veo/edit#gid=246810123) đã cập nhật bằng chứng T68, T69, T71, T72, T74, T76, T77, T84 và T86. T86 đang nghiệm thu, T85 giữ BLOCKED.
- Còn mở. Đối soát migration và tải trên Google Sheets môi trường thử, thiết bị thật, tích hợp AI provider T85 và nghiệm thu đầy đủ. Chưa deploy production, chưa chạy migration dữ liệu thật.

## T67–T86 — Nghiệm thu Cưng Tea Manager V2.5, 09/12/2026

- **Phạm vi & trạng thái nhánh:** Worktree `E:/cungteamanager-t67`, nhánh `codex/t67-v25-upgrade` (**chưa push**, không sửa `E:/cungteamanager`, không deploy Production, không chạy migration dữ liệu thật, không phát sinh chi phí mới).
- **Bảng theo dõi tiến độ:** [Sheet tiến độ](https://docs.google.com/spreadsheets/d/1KuXOHI_IKefyN5k9SwI_XuYphohI4bbjQ0FohKZ3Veo/edit) (tab `nâng cấp kho` dòng 2–21 và `Danh sách việc` dòng 53–72). T67–T84 và T86 đạt `DONE`; **T85** đánh dấu `BLOCKED` cho kết nối LLM provider thực tế do chưa cấu hình API key/chi phí, phần backend/UI/fallback rule-based và test T16 đã hoàn thành & PASS.
- **Danh sách commit trên `codex/t67-v25-upgrade` (đến trước T86):**
  - `d102d50` feat(t67): complete V4 transaction fence recovery, replay auth guard, and scoped reads
  - `e5baf10` feat(t79): integrate salary rate history, period splits, and payroll preview
  - `ae7d741` feat(t68): add V2.5 schema contracts and dry-run migration/audit/rollback
  - `a4473de` feat(t69): enforce inventory catalog rules, role filtering, and Kho V2.5 UI
  - `f7b5f01` feat(t70): add append-only inventory ledger, reversals, and cache reconcile
  - `ddf8ebc` feat(t80): add payroll advances lifecycle, deduction cap, and UI
  - `eea0dac` feat(t71): add shift stocktake draft/submit reconciliation, late-review conflict guard, and UI
  - `a6e64b1` feat(t72): add multi-line purchase receipts, unit conversion, weighted avg cost, and UI
  - `ed14707` feat(t74): add versioned recipes with DFS cycle detection and conflict guard
  - `4c15135` feat(t75): add batch tracking, expiry refresh, FEFO allocator, and reconciliation
  - `71cbfb5` feat(t81): add payroll closing snapshot, post-close supplements, and multi-payments
  - `3e841f0` fix(t73): preserve V2.0 stock report notification title while keeping V2.5 summary
  - `f3e4f4a` feat(t76): add atomic production orders with FEFO and COGS calculation
  - `dc61fc0` feat(t77): add waste disposal, damaged/expired tracking, and staffWasteEnabled guard
  - `1ab3340` feat(t82): add personal payslip API, dispute requests, Vietnamese PNG/PDF export, and P0-C gate
  - `6d1019d` feat(t83): add operational overview suggestions, multi-recipe aggregator, and deduplicated alerts
  - `06d50d4` feat(t84): add paginated inventory, COGS, payroll reports and Excel exports
  - `f1d07d3` feat(t85): add read-only executive assistant with rule-based fallback and injection guard
- **Ma trận đối chiếu 100% đặc tả V2.5 & T01–T18:**
  - `SEC-01` (Phân quyền, cách ly NV, `assertWriteAuthorized` replay): `apps/api/src/{api,services,views,inventory-v25,payroll-v25,assistant-v25}.ts` → `tests/{v25-transactions,inventory-catalog,payroll-payslip,ops-reports,assistant-v25}.test.ts` (**PASS**)
  - `INV-01..05` (Danh mục 2 loại, sổ cái append-only & reversal, kiểm kê ca `DRAFT`/`SUBMITTED`, nhập kho quy đổi đơn vị & bình quân gia quyền, hao hụt & hủy): `apps/api/src/inventory-v25.ts`, `apps/web/src/features/inventory-v25.tsx` → `tests/{inventory-catalog,inventory-ledger,inventory-stocktake,inventory-stock-in,inventory-waste}.test.ts` (**PASS**)
  - `PRD-01..04` (Công thức phiên bản & chống vòng lặp DFS, mẻ sản xuất nguyên tử FEFO, theo dõi lô/hạn dùng, điều chỉnh ước tính): `apps/api/src/production-v25.ts` → `tests/{production-recipes,inventory-batches,production-cogs}.test.ts` (**PASS**)
  - `CST-01..03` (`null` ≠ `0`, `INCOMPLETE` khi thiếu giá vốn, tính COGS mẻ thành phẩm): `apps/api/src/{inventory-v25,production-v25,ops-v25}.ts` → `tests/{inventory-stock-in,production-cogs,ops-reports}.test.ts` (**PASS**)
  - `PAY-01..04` (Đơn giá lịch sử & tách kỳ VN, tạm ứng & khấu trừ, chốt lương snapshot bất biến & bổ sung sau chốt, phiếu lương cá nhân/khiếu nại/xuất PNG-PDF): `apps/api/src/{payroll-rates,payroll-integration,payroll-v25}.ts`, `apps/web/src/features/payroll-v25.tsx` → `tests/payroll-*.test.ts` (**PASS**)
  - `OPS-01..03` (Tổng quan cần nấu/nhập/kiểm, gộp nguyên liệu nhiều công thức, cảnh báo chống trùng, báo cáo phân trang & Excel đa tab): `apps/api/src/ops-v25.ts` → `tests/{ops-alerts,ops-reports}.test.ts` (**PASS**)
  - `AI-01..02` (Trợ lý chỉ đọc, lọc prompt injection, fallback quy tắc nội bộ khi tắt/hết hạn mức/lỗi): `apps/api/src/assistant-v25.ts`, `apps/web/src/features/assistant-v25.tsx` → `tests/assistant-v25.test.ts` (**PASS** backend/UI/fallback/T16; **BLOCKED** kết nối provider LLM thực tế do chưa có API key/không phát sinh chi phí)
  - Mục 9–13 & `T01–T18` (Nền tảng giao dịch V4 `ctm_tx_*`, dry-run migration/audit/rollback tương thích ngược, quota 90 ngày, giao diện tiếng Việt `DESIGN.md` 360–1440px): `apps/api/src/{infrastructure/google,v4-migration}.ts`, `packages/contracts/src/index.ts` → `tests/{v25-transactions,v4-migration,sheets,quota}.test.ts` + Playwright E2E (**PASS**)

## T66 — Hoàn thiện redesign web `apps/web`, Tự động hóa linh hoạt & Triển khai Production, 09/12/2026

- Phụ trách: Antigravity (kế tiếp từ phần dở của T66 trên `codex/t66-web-redesign`); trạng thái **Đã gộp vào `main` local và triển khai Production live, chưa push GitHub**.
- Nhánh & Git: Checkout `E:/cungteamanager`, nhánh `main` (fast-forward từ `codex/t66-web-redesign` `cbf0d80`).
- Production Live: Worker `cung-tea-manager` tại `https://cung-tea-manager.cung-tea.workers.dev`, Version ID **`c72add23-45e0-44d9-b64f-0596d359483f`** (`wrangler deploy --env production --keep-vars`, bundle `index-C7jMHAAS.js` / `index-AIJ3zxAq.css`, cron `*/15 * * * *`).
- Smoke test production: `GET /` HTTP 200 (chứa `index-C7jMHAAS.js`), `GET /api/v1/config` HTTP 200 (`data.mode = "production"`), `GET /api/v1/openapi.json` HTTP 200, `GET /api/v1/workspace` chưa đăng nhập HTTP 401.
- Tóm tắt thay đổi chính:
  - **Redesign web (`apps/web`)**: Chuẩn hóa breakpoint `.responsive-table` (`max-width: 768px`), `.table-wrap` (`min-width: 0`), `.view-stage` (`overflow-x: clip`), `.shift-day-card` (`overflow: hidden`); nâng vùng chạm mobile `< 850px` (`>= 40px`), ẩn pill phụ header `Hôm nay` ở `<= 400px`, đưa thanh điều hướng phụ `Thêm > Cấu hình` lên đầu trang; bổ sung `:focus-visible` thống nhất và hiển thị lỗi + nút `Thử lại` khi `workspace`/`config` lỗi ở chế độ demo.
  - **Tự động hóa linh hoạt (Phương án 1)**:
    - `packages/contracts/src/index.ts`: Bổ sung `automationRuleSchema`, `defaultAutomationRules`, `registrationNotifyEnabled` và `automationRules` trong `settingsInput`.
    - `apps/api/src/infrastructure/google.ts`: Bổ sung `registrationNotifyEnabled` & `automationRules` vào `v4SettingsSpec` (lưu dọc `v4-settings` trong tab `Settings` mà không cần đổi cấu trúc bảng 23 tab).
    - `apps/api/src/services.ts`: `runJobs` tách riêng 2 việc cốt lõi (`Tạo lịch tuần mới`, `Thông báo mở đăng ký`) và chỉ chạy các quy tắc thông báo trong `automationRules` đang bật (hỗ trợ 7 trigger theo ca + `DAILY_TIME` theo giờ Việt Nam).
    - `apps/web/src/features/admin.tsx` & `style.css`: Giao diện `Tự động hóa` chỉ giữ 2 việc cốt lõi và cho phép thêm (kèm 6 mẫu nhanh), sửa, xóa, bật/tắt từng thông báo tự động.
- Kiểm chứng: `pnpm lint` (134 tệp), `pnpm typecheck`, `pnpm build`, `pnpm test` (**166/166** Vitest trên 18 tệp); trên `codex/t66-web-redesign` đã chạy đạt **85/85** Playwright gốc (`pnpm test:e2e`) và **26/26** Playwright bổ sung (`apps/web/playwright.config.ts`, gồm `automation.spec.ts`, `layout-overflow.spec.ts`, `states.spec.ts`, `a11y-keyboard.spec.ts`).

## T65 — Hệ thống thiết kế `DESIGN.md`, nâng cấp giao diện `apps/web` & gộp bản chính local, 09/12/2026

- Phụ trách: Antigravity (`enhance-prompt`, `extract-design-md`, `gemini-frontend-design`, `crafting-ui` Track B: `lucian-uxui` + `unslop`, `modern-web-guidance`, `a11y-debugging`); trạng thái **Đã gộp sạch vào nhánh local `main` trên nền T64 (`d82ddc4`), chưa push GitHub**.
- Nhánh & Git: Checkout `E:/cungteamanager`, nhánh `main` (tạo mới từ `antigravity/t64-db-v4-migration` `d82ddc4`; trạng thái cũ của `codex/t28-integrate-agents` được lưu an toàn trong `git stash`).
- Phạm vi file T65:
  - `DESIGN.md` (mới: Design Brief, 5-line Direction, YAML tokens, ánh xạ Lucian `--ux-*`, component catalog).
  - `apps/web/src/components/{lucian-tokens.css,lucian-439.css,lucian-072.css,lucian.tsx,ui.tsx}`.
  - `apps/web/src/{main.tsx,style.css,admin-mobile.css}`.
  - `apps/web/src/features/{dashboard-hours-chart.tsx,report-hours-chart.tsx}`.
- Tóm tắt thay đổi:
  - **Hệ thống token & đồng bộ Admin Mobile**: khai báo `@theme` + `:root` thống nhất nền giấy kraft ấm `#f5f1e8`, xanh trà `#1d4d3a`, chữ phụ `--text-muted: #55645b` đạt WCAG AA (>=4.5:1), thay màu tím `#7c3aed` bằng `--bad-deep`, thêm `prefers-reduced-motion` trong `admin-mobile.css`, hạ weight `700/800` ngoài Lucian xuống `600`.
  - **Nâng cấp UI & Bố cục**: thêm thanh nhấn cạnh trái cho desktop sidebar active, bọc khung bảng desktop với `thead` sticky & hover row, tinh chỉnh hero Tổng quan (`--hero-surface: #163d2d`) + focus ring trắng trên nền tối, nâng cấp `Empty` với `.empty-icon` và tùy chọn `title`/`action`, đồng bộ màu & tooltip `DashboardHoursChart` / `ReportHoursChart`.
  - **Port Lucian UX/UI (`#439`, `#072`) & A11y**: port `#439` (`LucianSkeletonGrid`) cho `Loading()`, port `#072` (`InlineAlertBanner`) cho trạng thái mất mạng `!online`, bổ sung `tabIndex={-1}` cho `<main id="main">` và `aria-hidden="true"` cho icon trang trí (giữ nguyên `#408` AccountMenu, Brand Sound và motion T52/T53).
- Kiểm thử sau chỉnh sửa cuối trên `main`: `pnpm lint` (124 tệp, 0 lỗi), `pnpm typecheck` (0 lỗi), `pnpm build` (đạt), `pnpm test` (**165/165** Vitest trên 18 tệp), `pnpm test:e2e` (**85/85** Playwright đạt trên Chrome `360px`–`1440px`; đã cập nhật `tests/ui-brand-sound-batch.spec.ts` theo token mới `#f5f1e8`/`#1d4d3a` và `tests/shift-week.spec.ts` chọn ca tương lai không `.is-ongoing`).

## T64 — Nâng cấp DB & Quy tắc vận hành lên chuẩn V4 (Staging + Đối soát 100%, chưa cutover live), 09/12/2026

- Phụ trách: Antigravity (`superpowers:writing-plans` + `test-driven-development` + `verification-before-completion`); trạng thái: **Đã hoàn tất cutover production sang DB V4 (zero-downtime), đối soát 100% & push nhánh lên GitHub**.
- Nhánh & Git: Worktree `E:/cungteamanager-t64`, nhánh `antigravity/t64-db-v4-migration` từ `antigravity/t63-drive-backup-folder` (`aa8486f`), đã push lên `origin/antigravity/t64-db-v4-migration` (không push `main`, không sửa checkout `E:/cungteamanager`).
- Production V4 Live: Worker `cung-tea-manager` tại `https://cung-tea-manager.cung-tea.workers.dev` (code `32e69a94-755d-4736-8504-82932a7f0ad3`, đã cập nhật secret `SHEETS_ID` sang DB V4 `1j-hZl1TYMZ9M-PLPUpkkDqRnetta9clwNoInHPnJZrg` và cấp quyền Editor cho `tea-worker@cung-tea-manager-prod-202612.iam.gserviceaccount.com`). Smoke test live DB V4: `GET /` 200, `GET /api/v1/config` 200, `GET /api/v1/openapi.json` 200, `GET /api/v1/workspace` 401, `POST /api/v1/account-login` 401 (`Email hoặc mật khẩu chưa đúng.`, xác nhận đọc & parse thành công 23 bảng V4).
- Rollback safety: Giữ nguyên DB 15-tab cũ (`1PHZRLeU7AUXnozEFIdyzail7oMsQp9YJwVFMs0JMYz8`) và bản sao lưu nguyên trạng (`1sA1n1LTXisAu3vV1VR6Nyspp5_1uFmPL_-wGKm0eCHI`); có thể rollback tức thời bằng cách trỏ lại `SHEETS_ID` về `1PHZRLeU7AUXnozEFIdyzail7oMsQp9YJwVFMs0JMYz8`.
- Phạm vi file:
  - `packages/contracts/src/index.ts`: Bổ sung `ShiftTemplates.note` và `Shifts.deletedAt`.
  - `apps/api/src/{domain,seed,services,views,api}.ts`: Thêm `isActiveShift`, `activeShifts`, `stockStatusFromQuantity`; `DELETE /api/v1/shifts/:id` chuyển sang soft delete (`deletedAt`), lọc `activeShifts(db)` ở mọi luồng hoạt động/lịch/cron/dashboard/export (giữ `db.Shifts` cho FK lịch sử); `PATCH /api/v1/devices/:id` tắt thiết bị khác cùng token khi bật `active: true`.
  - `apps/api/src/infrastructure/google.ts`: Bổ sung `v4Sheets` (23 bảng), `v4SettingsSpec` (26 khóa dọc `key/value/valueType/meaning`), `sheetLayout` nhận diện V4/15-tab/23-tab cũ, đọc/ghi theo header và giá trị RAW (giữ nguyên `readableSheets` 15 tab để đọc live và rollback an toàn).
  - `apps/api/src/v4-migration.ts`, `scripts/{sheets,sheets-migrate-v4}.ts`, `package.json`: Chuẩn hóa `prepareV4Database` (khôi phục ca xóa mềm từ `Operations` + `AuditLogs`, chuẩn hóa `quantityStatus`), `auditV4Database` (kiểm tra 17 FK + PK + unique + token trùng), `verifyV4Migration`, `buildV4SpreadsheetRequests`, CLI `pnpm schema --v4` và `pnpm schema:migrate-v4`.
  - `tests/{business,sheets,v4-migration,preflight,quota}.test.ts`, `docs/superpowers/plans/2026-12-09-db-v4-migration.md`.
- DB V4 vận hành & Backup:
  - **DB V4 đang chạy production (`Cưng Tea Manager — Cơ sở dữ liệu vận hành V4`, 25 tab)**: `1j-hZl1TYMZ9M-PLPUpkkDqRnetta9clwNoInHPnJZrg` (`https://docs.google.com/spreadsheets/d/1j-hZl1TYMZ9M-PLPUpkkDqRnetta9clwNoInHPnJZrg/edit`).
  - **Bản sao lưu nguyên trạng DB cũ trước migration**: `1sA1n1LTXisAu3vV1VR6Nyspp5_1uFmPL_-wGKm0eCHI` (`https://docs.google.com/spreadsheets/d/1sA1n1LTXisAu3vV1VR6Nyspp5_1uFmPL_-wGKm0eCHI/edit`).
  - **DB 15-tab cũ (giữ nguyên để rollback)**: `1PHZRLeU7AUXnozEFIdyzail7oMsQp9YJwVFMs0JMYz8`.
  - **Kết quả đối soát**: Khớp 23/23 bảng, **404** bản ghi nghiệp vụ (429 dòng bảng tính gồm 26 khóa `Settings`), **15** ca hoạt động + **6** ca xóa mềm khôi phục với `deletedAt`, **387** FK kiểm tra (0 lỗi, 1 ngoại lệ hệ thống `Operations.employeeId = system`), giữ nguyên 2 thiết bị inactive dùng chung token kèm cảnh báo rà soát.
- Kiểm chứng: `pnpm lint` (121 tệp, 0 lỗi, 0 cảnh báo), `pnpm typecheck` (0 lỗi), `pnpm test` (**165/165** Vitest trên 18 tệp, gồm gia cố `Operations.result` trống và `POST /restore` tự tính lại `quantityStatus`), `pnpm build` (đạt), `pnpm exec wrangler deploy --env production --dry-run` (đạt), `git diff --check` (sạch).
- Tiếp theo: Rà soát PR/merge nhánh `antigravity/t64-db-v4-migration` vào `main` khi sẵn sàng; giữ DB 15-tab cũ và bản sao lưu thêm một thời gian trước khi lưu trữ hẳn.

## T63 — Đồng bộ sao lưu hằng ngày lên Google Drive `Cungtea DB/backup`, 08/12/2026

- Phụ trách: Antigravity; trạng thái: **Đã triển khai production và push nhánh lên GitHub**.
- Nhánh & Git: Worktree `E:/cungteamanager-t63`, nhánh `antigravity/t63-drive-backup-folder` từ `antigravity/t62-shift-dispatch-fix` (`584f3c4`).
- Production: Worker `cung-tea-manager` tại `https://cung-tea-manager.cung-tea.workers.dev`, phiên bản **`333f92a6-23b2-4989-8d3f-43b9fe45c58f`** (triển khai với `--keep-vars`, secret `DRIVE_BACKUP_FOLDER_ID` trỏ vào `Cungtea DB/backup` `1XHQy1qKZEyxE6iUDQCSSSmjdyMVeXGXj`).
- Thay đổi:
  - `apps/api/src/infrastructure/drive-photos.ts`: Tách helper `driveToken` và bổ sung `driveBackup` dùng chung OAuth2 (`DRIVE_PHOTOS_CLIENT_ID`, `DRIVE_PHOTOS_CLIENT_SECRET`, `DRIVE_PHOTOS_REFRESH_TOKEN`) để ghi bản sao lưu hằng ngày `cung-tea-YYYY-MM-DD.json` (loại `Devices`, tránh ghi trùng) vào `DRIVE_BACKUP_FOLDER_ID`.
  - `apps/api/src/worker.ts`: Chạy `driveBackup` hằng ngày (`backup-drive-day`) song song với R2 (`backup-r2-day`) trong `/_cron`. Thư mục ảnh checklist (`DRIVE_PHOTOS_FOLDER_ID`) giữ nguyên ID sau khi chuyển vào `Cungtea Manager`.
  - `tests/drive-photos.test.ts`: Bổ sung 3 unit test cho `driveBackup`.
- Kiểm chứng: `pnpm lint` (117 tệp, 0 lỗi), `pnpm typecheck` (0 lỗi), `pnpm test` (**156/156** Vitest trên 17 tệp), `pnpm build` (đạt), `git diff --check` (sạch). Smoke test production: `GET /` 200, `GET /api/v1/config` 200, `GET /api/v1/openapi.json` 200, `GET /api/v1/workspace` chưa đăng nhập 401.
- Lưu ý: Cron `*/15 * * * *` sẽ tự động ghi `cung-tea-2026-12-08.json` vào `Cungtea DB/backup` ở lượt chạy kế tiếp (trễ nhất 15 phút); có thể kiểm tra trực tiếp thư mục `backup` trên Drive sau 15 phút.

## T62 — Sửa lỗi hiển thị Lịch làm cá nhân, đồng bộ danh sách chờ ca & Dọn dữ liệu kiểm thử DB, 08/12/2026

- Phụ trách: Antigravity (`superpowers:systematic-debugging` + `test-driven-development` + `verification-before-completion`); trạng thái: **Đã triển khai production và push nhánh lên GitHub**.
- Nhánh & Git: Worktree `E:/cungteamanager-t62`, nhánh `antigravity/t62-shift-dispatch-fix` từ `origin/codex/t60-integrate-release` (`6d33089`), đã push lên `origin/antigravity/t62-shift-dispatch-fix`. Không sửa checkout chính `E:/cungteamanager` hay `E:/cungteamanager-t61`.
- Production: Worker `cung-tea-manager` tại `https://cung-tea-manager.cung-tea.workers.dev`, phiên bản **`5c8f72aa-8d7b-4a2e-855c-27f79d9125d3`** (triển khai bằng `--keep-vars`, bundle `index-BVQShleJ.js` / `operations-DPrKwlxG.js`, cron `*/15 * * * *`). Smoke test: `GET /` HTTP 200 (chứa `index-BVQShleJ.js`), `GET /api/v1/config` HTTP 200 (`mode: production`, có push), `GET /api/v1/openapi.json` HTTP 200, `GET /api/v1/workspace` chưa đăng nhập HTTP 401.
- Nguyên nhân gốc & thay đổi:
  - **UI `Lịch làm cá nhân` (`apps/web/src/features/admin-mobile-ui.tsx`)**: Trước đây dùng `.filter(...).slice(-5).reverse()` theo thứ tự ghi thô, nên khi xóa ca hôm nay → tạo lại → điều phối nhân viên vào ca mới (bản ghi mới append cuối bảng), ca ngày mai bị đẩy ra khỏi 5 dòng cuối và biến mất khỏi hộp thoại `Chi tiết nhân viên`. Đã sửa để hiển thị **đầy đủ tất cả ca sắp tới** (`shift.date >= data.today`, sắp tăng dần theo `startsAt`) + tối đa 5 ca đã qua gần nhất (`< data.today`) và hiển thị badge `WAITING` khi đang chờ.
  - **Backend ca & danh sách chờ (`apps/api/src/services.ts`)**:
    - `DELETE /api/v1/shifts/:id`: hủy cả đăng ký `WAITING` (không chỉ `CONFIRMED`), xóa sạch `cancelStatus`/`cancelReviewedBy`/`cancelReason` và gửi thông báo hủy ca.
    - `PATCH /api/v1/shifts/:id`: tự động đôn nhân viên `WAITING` hợp lệ theo FIFO khi tăng `capacity` qua helper `promoteWaitlist`.
    - `POST /api/v1/shift-registrations`: khi điều phối nhân viên đang `WAITING` mà ca còn suất, tự động đôn lên `CONFIRMED` thay vì giữ `WAITING`.
  - **UI Điều phối (`apps/web/src/features/operations.tsx`)**: Hiển thị nhãn `(Đang chờ)` cho các đăng ký `WAITING` trong danh sách quản lý đăng ký hiện có.
  - **Kiểm thử mới**: `tests/business.test.ts` (+4 case `T62`) và `tests/shift-week.spec.ts` (+1 E2E tái hiện xóa ca → tạo lại → điều phối giữ đủ ca ngày kế tiếp).
- Dọn dữ liệu kiểm thử DB vận hành (`1PHZRLeU7AUXnozEFIdyzail7oMsQp9YJwVFMs0JMYz8`):
  - Đã sao lưu toàn bộ trước khi dọn tại `https://docs.google.com/spreadsheets/d/12lTYtb_kBrQzCtjLa6jeLAfER2tKbMi07_-Hb_IkM2k/edit`.
  - Đã xóa sạch 4 nhân viên kiểm thử (`NV003`, `NV005`, `NV006`, `NV007`), mẫu ca `KIỂM THỬ T57`, 6 đăng ký kiểm thử, checklist `KIỂM THỬ T57`, 1 kết quả checklist thử, nguyên liệu `KIỂM THỬ T57 - không sử dụng`, 84 thông báo kiểm thử và 119 log `System` kiểm thử; chuyển bản ghi `WAITING` mồ côi `763c2aa0` sang `CANCELLED`; giữ nguyên toàn bộ 5 nhân viên thật, 9 nguyên liệu thật, `Check list đầu ca`, lịch/đăng ký thật và `system_sheet_commit`.
- Kiểm chứng sau chỉnh sửa cuối: `pnpm lint` (117 tệp, 0 lỗi), `pnpm typecheck` (0 lỗi), `pnpm test` (**153/153** Vitest trên 17 tệp), `pnpm build` (đạt), `pnpm exec wrangler deploy --env production --dry-run` (1093.59 KiB / gzip 198.85 KiB), Playwright (`tests/shift-week.spec.ts` **4/4**, `tests/admin-mobile-v3.spec.ts` **3/3**, `tests/admin-mobile-v5.spec.ts` **2/2**), `git diff --check` (sạch).
- Lưu ý vận hành: mẫu `Ca chiều` trên DB hiện đặt `16:15 – 10:30` (qua đêm 18,25 giờ, cần kiểm tra nếu muốn `22:30`); ca ngày `14/12/2026` đã bị xóa trong lúc thao tác thử trước đó.

## T60 — Tích hợp T58 và T59, triển khai production, 08/12/2026

- Phụ trách: Codex; trạng thái: đã triển khai, còn UAT điện thoại và email thật. Worktree `E:/cungteamanager-t60`, nhánh `codex/t60-integrate-release` đã push; commit mã `5df00da`, gồm T58 `80ccd2e` và thay đổi T59.
- Kiểm thử bản tích hợp: 149/149 Vitest, 84/84 Playwright, lint, typecheck, build và Wrangler dry-run đạt. Hai bài Playwright được bỏ URL cứng cổng 3100 để chạy độc lập trên cổng 3160.
- Nâng cấp Sheets production: tạm bảo trì API/cron, đợi lượt ghi, sao lưu riêng tư, bổ sung `ShiftRegistrations.cancelReason` và `Settings.openTime`, `Settings.closeTime` bằng batch tương đương `schema:upgrade`; đọc lại tiêu đề và số cột đúng. Không dùng `schema:upgrade` CLI do không có biến xác thực trong shell.
- Bản sao trước nâng cấp: `https://docs.google.com/spreadsheets/d/1TtLExDjtJjnVmHtxBzuduv9QpYiVonLPl6qre5rxs7M/edit` (riêng tư). Production Worker `f35880c1-aa17-4638-82a1-64fadbf27443`; mã trước bảo trì `9970745a-6de1-462f-a4e6-d88f8541d3d8` không tương thích trực tiếp với schema mới nếu rollback.
- Smoke: `/`, `/api/v1/config`, `/api/v1/openapi.json`, manifest trả 200; workspace không đăng nhập trả 401; cấu hình identity/push có mặt. Đăng nhập chủ quán hiện hữu tải danh sách nhân viên thật và thấy nút cấp lại mật khẩu/xóa tài khoản. Chưa gửi email thật, chưa thao tác xóa trên production, chưa UAT 10 kịch bản và điện thoại thật.

## T58 — Sửa toàn bộ 10 lỗi theo báo cáo tab Kịch bản kiểm thử, 08/12/2026

- Phụ trách: Antigravity; worktree `E:/cungteamanager-t58`, nhánh `antigravity/t58-qa-fixes` (**cục bộ, chưa push, chưa deploy production**), cơ sở `antigravity/t55-full-qa` (`665c0e0`, trên nền production T54 `16b5700`). Không sửa checkout chính `E:/cungteamanager`.
- Phạm vi file:
  - `packages/contracts/src/index.ts`, `apps/api/src/{api,openapi,seed,services}.ts`, `apps/api/src/infrastructure/google.ts`.
  - `apps/web/src/{main.tsx,style.css}`, `apps/web/src/lib/client.ts`, `apps/web/src/components/{lucian.tsx,lucian-408.css}`, `apps/web/src/features/{admin,operations,profile}.tsx`.
  - `tests/{client.test.ts,qa-plan-api.test.ts,qa-plan-e2e.spec.ts,sheets.test.ts,website.spec.ts}`, `docs/HANDOFF.md`.
- Các lỗi đã sửa theo báo cáo tab `Kịch bản kiểm thử`:
  1. `TC-02`: Cho phép `PATCH /api/v1/employees/:id` từ chối hồ sơ `PENDING` sang `LOCKED`/`LEFT` (cần quyền `employees.lock`, giữ role `EMPLOYEE`), revokes session nếu bị từ chối và bổ sung nút `Từ chối` cạnh nút `Duyệt` tại `#employees`.
  2. `TC-09`: Cho phép xóa trống `notes` của nhân viên (gửi chuỗi rỗng `""` để xóa sạch `notes` trên store và Google Sheets).
  3. `TC-10`: Backend trả mã lỗi `SESSION_REVOKED` (HTTP 401) khi `authTime < sessionRevokedAt`; frontend `client.ts` + `main.tsx` không gọi refresh vòng lặp mà logout ngay và đưa về màn `Đăng nhập` (kèm tự reload 1 lần khi gặp `vite:preloadError` sau deploy).
  4. `TC-11`: Bổ sung `PATCH /api/v1/me` cho nhân viên tự cập nhật `avatarUrl`, thêm nút `Đổi ảnh đại diện` & hiển thị `avatarUrl` trên `#profile`, `#employees`, sidebar và `AccountMenu`.
  5. `TC-12`: Trả rõ thông báo Zod custom (`Giờ bắt đầu và giờ kết thúc phải khác nhau.`) ở `api.ts` và bổ sung cảnh báo trùng giờ / ghi chú ca qua đêm ngay trong form Mẫu ca & Ca làm.
  6. `TC-19`: Bổ sung `ShiftRegistrations.cancelReason` (cộng `reason` ở `POST /api/v1/shift-registrations`), hộp thoại bắt buộc nhập lý do khi hủy ca sát giờ (`≤ lateCancelHours`), kèm hiển thị lý do trên thông báo và màn `Yêu cầu` của Admin.
  7. `TC-32`: Hiển thị đúng ghi chú phản hồi `Yêu cầu làm lại: <note>` trên màn `#today` và trong hộp thoại nộp ảnh minh chứng; tự xóa ghi chú làm lại cũ khi nhân viên gửi lại kết quả mới.
  8. `TC-47`: Bổ sung `openTime` & `closeTime` vào `Settings` (`settingsInput`, `seed.ts`, `services.ts` kiểm tra khác nhau) và giao diện `Cấu hình` (`#more/settings`), đồng thời cho phép xóa trống `contactPhone`.
  9. `TC-45` & `TC-50`: Khắc phục triệt để 4 lỗi tràn ngang mobile (`#shifts/requests` 360px/390px, `#history` 390px, `#shifts` 375px) bằng `overflow-x: clip` trên `html`, `.shell`, `.main-area`, `.main` (giữ nguyên `sticky` và hoạt ảnh chuyển trang).
- Kiểm chứng sau chỉnh sửa cuối:
  - `pnpm lint`: **115 tệp, 0 lỗi**.
  - `pnpm typecheck`: **0 lỗi**.
  - `pnpm test` / `pnpm test:coverage`: **147/147** Vitest đạt trên 16 tệp (coverage dòng `apps/api/src` + `packages/contracts/src` đạt **94,18%**).
  - `pnpm build` (đạt), `pnpm exec wrangler deploy --env production --dry-run` (đạt, 1091,64 KiB / gzip 198,55 KiB), `git diff --check` (sạch).
  - Playwright E2E (`PLAYWRIGHT_CHROMIUM_EXECUTABLE=chrome.exe`): xác nhận **83/83** bài đạt (82/83 lượt chạy gộp + `website.spec.ts:123` sau cập nhật TC-19 + `website.spec.ts:18` chạy lại riêng; 0 lỗi tràn ngang trên 360/375/390/430/1280px).
- Lưu ý quan trọng trước khi triển khai Production:
  - **BẮT BUỘC chạy `pnpm schema:upgrade --apply`** trên Google Sheets production trước (hoặc ngay lúc) deploy Worker mới để nâng cấp thêm cột cho `Settings` (`openTime`, `closeTime`: 24 → 26 cột) và `ShiftRegistrations` (`cancelReason`: 10 → 11 cột).
  - Sau khi deploy, thực hiện UAT lại 10 TC trên Production & điện thoại thật để xác nhận chuyển trạng thái từ `Cần kiểm tra lại` sang `Đạt`.

## T59 — Cấp lại mật khẩu và ngừng tài khoản, 08/12/2026

- Phụ trách: Codex; trạng thái: đã triển khai và kiểm thử cục bộ, chưa triển khai production. Worktree `E:/cungteamanager-t59`, nhánh `codex/t59-account-recovery`, cơ sở `665c0e0`; chưa commit, chưa push.
- Phạm vi: `apps/api/src/{services,openapi}.ts`, `apps/web/src/features/operations.tsx`, `apps/web/src/main.tsx`, `tests/account-management.test.ts`, `tests/account-management.spec.ts`, `tests/client.test.ts`.
- Chủ quán có thể gửi liên kết đặt lại mật khẩu đến email nhân viên; nút xóa ngừng đăng nhập, thu hồi phiên và tắt thiết bị, giữ hồ sơ và lịch sử. API mới kiểm tra quyền chủ quán và phiên bản dữ liệu; không xóa tài khoản Firebase. Nhân viên dùng email đăng ký tại màn Quên mật khẩu hiện có.
- Kiểm thử: `pnpm test` 139/139 (trước bài bổ sung kiểm tra lỗi Firebase); kiểm thử liên quan 11/11; `pnpm typecheck`, `pnpm lint`, `pnpm build` đạt; Playwright 3/3 trên cổng riêng, Firebase được giả lập.
- Còn lại: chưa xác minh email Firebase thật tới hộp thư nhân viên; cần tài khoản và hộp thư thử. Nhánh T58 đang sửa các file chung nên cần đối chiếu và tích hợp cẩn thận trước khi triển khai; không đẩy thẳng lên main.

## T55 — Kiểm thử toàn dự án theo kế hoạch 50 kịch bản, 08/12/2026

- Phụ trách: Antigravity; worktree `E:/cungteamanager-t55`, nhánh `antigravity/t55-full-qa` (**chưa push**, không push trực tiếp `main`), cơ sở `antigravity/t54-daily-staff-reset` (`16b5700`).
- Phạm vi file (chỉ thêm kiểm thử & bàn giao, không sửa mã ứng dụng): `tests/qa-plan-api.test.ts`, `tests/qa-plan-e2e.spec.ts`, `docs/HANDOFF.md`.
- Kiểm chứng tổng hợp:
  - `pnpm lint`: **115 tệp, 0 lỗi**.
  - `pnpm typecheck`: **0 lỗi**.
  - `pnpm test:coverage`: **138/138** Vitest đạt trên 16 tệp (129 nền T54 + 9 mới trong `tests/qa-plan-api.test.ts`); độ phủ dòng **94,12%** (`apps/api/src`: 95,1%, `packages/contracts/src`: 100%).
  - `pnpm build`: đạt (10,21s); `pnpm exec wrangler deploy --env production --dry-run`: đạt (1091,84 KiB / gzip 198,16 KiB).
  - Playwright E2E (`PLAYWRIGHT_CHROMIUM_EXECUTABLE=chrome.exe`): **74/78** đạt (`65/69` bộ nền T54 + `9/9` `tests/qa-plan-e2e.spec.ts`), **4 lỗi thật** đều là tràn ngang mobile trên bản T54.
  - Smoke production read-only (`https://cung-tea-manager.cung-tea.workers.dev`): `GET /` 200 (`app-splash`), `/manifest.webmanifest` 200, `/sw.js` 200, `/login-hero.webp` 200, `/api/v1/config` 200 (`mode: production`, Firebase & Push đã cấu hình), `/api/v1/workspace` chưa đăng nhập 401.
- Tổng kết 50 kịch bản trên Google Sheet (`Kịch bản kiểm thử` — `1KuXOHI_IKefyN5k9SwI_XuYphohI4bbjQ0FohKZ3Veo`): **35 Đạt · 11 Cần kiểm tra lại · 4 Chưa đạt**:
  - **4 TC `Chưa đạt`**:
    1. `TC-02`: Thiếu luồng & nút `Từ chối` yêu cầu tự đăng ký `PENDING` (`PATCH /employees/:id` trả HTTP 409 tại `apps/api/src/services.ts:388-394`; `#employees` chỉ có nút `Duyệt`).
    2. `TC-11`: Ẩn/hiện thu nhập đạt, nhưng tab `#profile` (`apps/web/src/features/profile.tsx:108`) chưa hiển thị `avatarUrl` và chưa có chức năng cho nhân viên tự tải ảnh đại diện (`input[type=file]` = 0).
    3. `TC-45`: Tương tác Tổng quan/Lịch sử đạt, nhưng màn `#history` trên mobile `390px` bị tràn ngang `scrollWidth = 402 > 390` (+12px, `tests/website.spec.ts:641` fail).
    4. `TC-50`: Banner offline & khóa 503 đạt, nhưng 4 bài E2E responsive mobile fail do tràn ngang: `#shifts/requests` +12px ở `360px`/`390px` (`tests/ui-overlap-motion.spec.ts:83`), `#history` +12px ở `390px` (`tests/website.spec.ts:641`), `#shifts` +1px ở `375px` (`tests/website.spec.ts:690`) — nguyên nhân gốc từ hoạt ảnh chuyển trang `transform: translateX(12px)` tại `apps/web/src/style.css:326`.
  - **11 TC `Cần kiểm tra lại`** (tự động/Demo/Worker đạt 100%, chờ UAT trên dịch vụ thật/điện thoại thật): `TC-01`, `TC-03`, `TC-04`, `TC-10`, `TC-21`, `TC-22`, `TC-31`, `TC-44`, `TC-47`, `TC-48`, `TC-49`.
- Tiếp theo:
  1. Mở nhánh sửa lỗi riêng cho 4 TC `Chưa đạt` (`TC-02`, `TC-11`, và tràn ngang `TC-45`/`TC-50` ở `style.css:326` + `#shifts` 375px).
  2. Thực hiện UAT thực tế 11 TC trên production & điện thoại thật tại quán, rồi cập nhật lại cột trạng thái trên Google Sheet.

## T54 — Tách mẻ nhập kho của chủ quán khỏi báo cáo ca nhân viên & đảm bảo reset hằng ngày trang Nhân viên, 08/12/2026

- Phụ trách: Antigravity; worktree `E:/cungteamanager-t54`, nhánh `antigravity/t54-daily-staff-reset` (đã push lên `origin/antigravity/t54-daily-staff-reset`), gốc `origin/main` `717558c`, commit mã `1cdba58`.
- Production: đã triển khai Cloudflare Workers `cung-tea-manager` tại `https://cung-tea-manager.cung-tea.workers.dev` bằng `--keep-vars`, phiên bản **`9970745a-6de1-462f-a4e6-d88f8541d3d8`** (bundle `index-DZYn6Z-n.js`). Smoke test: `/` HTTP 200 có bundle mới, `/api/v1/config` HTTP 200 (`mode: production`, push đã cấu hình), `/api/v1/workspace` chưa đăng nhập trả HTTP 401.
- Phạm vi file: `packages/contracts/src/index.ts`, `apps/api/src/services.ts`, `apps/api/src/views.ts`, `apps/web/src/features/dashboard.tsx`, `apps/web/src/features/operations.tsx`, `tests/business.test.ts`, `tests/ui-brand-sound-batch.spec.ts`, `docs/HANDOFF.md`.
- Tóm tắt thay đổi:
  - **Tách `POST /api/v1/stock-batches` khỏi `shiftId` của ca nhân viên**: thêm helper `stockBatchShiftId` / `isStockBatchShiftId` (`batch:YYYY-MM-DD`, không đổi schema 15 tab Google Sheets). Khi chủ quán chuẩn bị nguyên liệu mới và cập nhật số lượng qua `Nhập mẻ mới`, hệ thống lưu riêng vào `batch:YYYY-MM-DD`, giữ nguyên báo cáo gốc của nhân viên, cập nhật cảnh báo kho mới nhất trên Dashboard (`views.ts`, `dashboard.tsx`) và `Công việc → Nguyên liệu` (`StockReports` hiển thị nhãn `Nhập mẻ mới (Chủ quán)`), đồng thời **không bao giờ khóa hoặc chặn ca làm của nhân viên** gửi báo cáo nguyên liệu hằng ngày.
  - **Đảm bảo reset hằng ngày trên trang Nhân viên (`#today`)**: ưu tiên chọn ca của `data.today` trước các ca tồn đọng chưa chấm công ra từ hôm trước (vẫn giữ ca cũ trong dropdown kèm ngày nếu cần tan ca), và tự reset `choice`/bộ lọc/bản nháp khi đổi ngày `data.today` hoặc đổi `shift.id`, đảm bảo sang ngày hôm sau mọi mục checklist và nguyên liệu đều trở về trạng thái chưa kiểm để nhân viên kiểm tra lại từ đầu.
- Kiểm chứng: `pnpm lint` (113 tệp, 0 lỗi), `pnpm typecheck` (0 lỗi), `pnpm test` (**129/129** Vitest trên 15 tệp), `pnpm build` (đạt), Playwright E2E (**12/12** đạt trên `tests/ui-brand-sound-batch.spec.ts`, `tests/staff-v3.spec.ts`, `tests/today-mobile.spec.ts`).
- Lưu ý / Tiếp theo: Chưa đăng nhập production trên điện thoại thật sau triển khai; chưa cập nhật bảng tiến độ Google Sheets. Mở PR từ `antigravity/t54-daily-staff-reset` vào `main` để đồng bộ nhánh chính.

## T53 — Hiệu ứng mở ứng dụng, chuyển trang, thông báo và tab, 08/12/2026

- Phụ trách: Codex; worktree `E:/cungteamanager-t53`, nhánh `codex/t53-app-motion`, gốc `origin/main` `3a58505`. Commit kiểm thử `716331a`, mã `d10899a`.
- Phạm vi: `apps/web/index.html`, `apps/web/src/main.tsx`, `style.css`, `components/lucian.tsx`, `components/lucian-074.css`, `features/admin.tsx`, `features/operations.tsx`, `tests/app-motion.spec.ts`. Màn chào dùng biểu tượng `/icon.svg` sẵn có và dòng “Cưng Tea xin chào”; chuyển trang trượt nhẹ; bảng thông báo mở rộng từ tọa độ chuông; nội dung các tab chính có hiệu ứng nhẹ, có hỗ trợ giảm chuyển động.
- Kiểm chứng: 128 Vitest; lint, typecheck, build đạt; 13/13 Playwright cho màn chào, chuông, chuyển trang, giảm chuyển động và luồng Hôm nay. Lượt kiểm thử khác xác nhận 3 bài ca làm và 1 bài công việc; đã xem bảng thông báo trên Chromium mô phỏng 390 px. Chưa thử điện thoại thật. Build có cảnh báo annotation của Zod; Vite demo qua junction có thể không tải được font, bản build chứa font.
- Đã gộp [PR #6](https://github.com/HungVo03/cung-tea-manager/pull/6) vào `main` tại `1657518`; triển khai production Worker version `596d07a4-dc80-4f42-9ebe-ecdb0d75b2cd` với `--keep-vars`. Trang chủ và CSS mới HTTP 200, HTML có lời chào, API config trả production và push đã cấu hình; workspace chưa đăng nhập trả 401. Chưa đăng nhập production sau triển khai.
- Bảng tiến độ: đọc thông tin ô qua connector trả 404 trong phiên trước; chưa cập nhật. Tiếp theo: kiểm tra trên điện thoại thật.

## T52 — Thông báo và chuyển trang trên mobile, 08/12/2026

- Phụ trách: Codex. Đã triển khai production trên worktree `E:/cungteamanager-t52`, nhánh `codex/t52-mobile-motion`, dựa trên T51 `e0a506c`; PR #4 đã gộp vào `main` tại `b6e4e343`. Commit kiểm thử RED `a9ec6e1`, commit sửa `482982a`, bản triển khai `f3f67fa`.
- Phạm vi: `apps/web/src/components/lucian-074.css`, `apps/web/src/main.tsx`, `apps/web/src/style.css`, `apps/web/src/admin-mobile.css`, `tests/mobile-motion.spec.ts`. Bảng thông báo mobile mở phía trên bên phải; chuyển trang con chạy lại hiệu ứng; Cấu hình dùng hiệu ứng mờ để giữ thanh lưu cố định; tôn trọng giảm chuyển động.
- Kiểm thử: RED xác nhận 4 lỗi trước sửa; sau sửa 12/12 Playwright (mobile 360/390/430, desktop, thông báo, giảm chuyển động và chồng lấn), 128/128 Vitest, lint, typecheck và build đạt. Chưa thử điện thoại thật. Nội dung NotebookLM không tải trong phiên kiểm tra trước, nên áp dụng yêu cầu người dùng và tài liệu thiết kế T51; chưa đối chiếu đầy đủ mẫu gốc.
- Production `https://cung-tea-manager.cung-tea.workers.dev`, Worker version `ef26be09-080e-40c5-ab07-46caae8c7d8e`: trang chủ và CSS mới HTTP 200, API config xác nhận production và push đã cấu hình, workspace chưa đăng nhập trả 401. Deploy dùng `--keep-vars`. Chưa thử điện thoại thật hoặc đăng nhập sau triển khai.
- Bảng theo dõi Google Sheets trả 404 khi đọc metadata ô phục vụ cập nhật; chưa cập nhật bảng. Tiếp theo: kiểm tra điện thoại thật và đối chiếu thêm mẫu gốc khi truy cập được.

## T51 — Đồng bộ giao diện crafting-ui, Brand Sound «Cưng Chime & Boba Pop», Dropdown Avatar Lucian #408 & Nhập mẻ nguyên liệu mới (Admin), 07/12/2026

- Phụ trách: Antigravity (`superpowers` + `crafting-ui`: `lucian-uxui` `#408`, `#074`, `#416`, `#433` + `unslop`); trạng thái **Đã đồng bộ nền T50, push GitHub và triển khai Production**.
- Nhánh & Git: Worktree `E:/cungteamanager-t51`, nhánh `antigravity/t51-ui-brand-sound` rebase trên `origin/main` (`538fb3d`, đã gồm PR #3 T50), commit tính năng `0c6e20c`, đã push lên `origin/antigravity/t51-ui-brand-sound` (không push trực tiếp vào `main`; tạo PR tại `https://github.com/HungVo03/cung-tea-manager/pull/new/antigravity/t51-ui-brand-sound`).
- Production: Worker `cung-tea-manager` tại `https://cung-tea-manager.cung-tea.workers.dev` (cron `*/15 * * * *`), phiên bản **`fa86bdce-2a53-48c6-a129-1f88be4fd1e4`** (bản trước T50 để khôi phục: `59a39b12-b2ae-4002-bd84-aefc37aa3716`), giữ nguyên đủ bindings `TEA_STORE`, `STORAGE` (R2) và 3 biến môi trường `DRIVE_PHOTOS_*` bằng `--keep-vars`.
- Phạm vi file T51:
  - `packages/contracts/src/index.ts`, `apps/api/src/{services,views,openapi}.ts`
  - `apps/web/{index.html,public/manifest.webmanifest}`, `apps/web/src/{style.css,admin-mobile.css,main.tsx}`
  - `apps/web/src/components/{lucian.tsx,lucian-408.css,brand-sound-card.tsx}`, `apps/web/src/lib/brand-sound.ts`
  - `apps/web/src/features/{admin,operations,profile}.tsx`
  - `tests/{business.test.ts,notifications.test.ts,navigation.test.ts,brand-sound.test.ts,ui-brand-sound-batch.spec.ts,shift-week.spec.ts,website.spec.ts}`
  - `docs/superpowers/{specs/2026-12-07-ui-brand-sound-design.md,plans/2026-12-07-ui-brand-sound.md}`
- Tóm tắt thay đổi:
  - **Đồng bộ bảng màu & CSS Tokens**: thống nhất toàn bộ Desktop, Admin Mobile và Nhân viên về bảng màu giấy trà ấm (`#f7f4ee` / `#fdfbf7`) và xanh trà (`#214e3c` / `#163327`), loại bỏ ghi đè xám lạnh trong `admin-mobile.css`, đồng bộ `index.html`, `manifest.webmanifest`, `.staff-shell`, và nâng `.topbar` lên `z-index: 40`.
  - **Brand Sound «Cưng Chime & Boba Pop»**: module Web Audio API (`brand-sound.ts`: Boba Pop `420–580–380 Hz` nối hợp âm `C6–E6–G6`, reverb `1,1s`, limiter hướng `-14 LUFS`, cooldown `2,5s`), tự phát khi có thông báo chưa đọc mới, công tắc bật/tắt trên bảng `#074` và thẻ nghe thử (`BrandSoundPreviewCard`) tại _Cài đặt thông báo_ / _Cá nhân_.
  - **Motion & Dropdown Avatar Lucian `#408`**: thêm thanh trượt định vị GPU `.today-tabs-thumb` cho tab màn _Hôm nay_ (Nhân viên); port `AccountMenu` (`#408`) hợp nhất 1 nút avatar duy nhất trên header, bung từ góc trên phải, hỗ trợ phím mũi tên/`Escape`, _Trang cá nhân_, _Ca của tôi_ (Quản lý), _Đổi vai trò demo_ và _Đăng xuất_.
  - **Admin Nhập mẻ nguyên liệu mới (Phương án A)**: `POST /api/v1/stock-batches` (quyền `ingredients.edit` hoặc `work.edit`, không đổi schema 15 tab Google Sheets), cập nhật tồn kho vào báo cáo trong ngày, tính lại `ENOUGH / LOW / OUT`, cập nhật Dashboard theo trạng thái mới nhất của từng nguyên liệu trong ngày và tự phát/khắc phục cảnh báo kho; giao diện _Công việc → Nguyên liệu_ thêm dải tóm tắt kho và hộp thoại **Nhập mẻ mới** (`+1`, `+5`, `Đủ ngưỡng`, xem trước trạng thái).
- Kiểm chứng sau chỉnh sửa cuối & rebase T50: `pnpm lint` (111 tệp, 0 lỗi), `pnpm typecheck` (0 lỗi), `pnpm test` (**128/128** Vitest trên 15 tệp, gồm `drive-photos.test.ts` và `brand-sound.test.ts`), `pnpm build` (đạt, `index-DlDLG8Yz.js`), `PLAYWRIGHT_CHROMIUM_EXECUTABLE="C:/Program Files/Google/Chrome/Application/chrome.exe" pnpm test:e2e` (**60/60** Playwright đạt trước rebase), `pnpm exec wrangler deploy --env production --dry-run` (1089,03 KiB / gzip 197,96 KiB, đạt), smoke production (`/` HTTP 200 có `index-DlDLG8Yz.js` và `#f7f4ee`, `/manifest.webmanifest` HTTP 200, `/api/v1/config` HTTP 200 `mode: production`, `/api/v1/workspace` HTTP 401).
- Lưu ý: chưa cập nhật Google Sheets tiến độ do plugin `gsheets` chưa đăng nhập trong phiên; nên mở và gộp PR `antigravity/t51-ui-brand-sound` → `main` trên GitHub để đồng bộ nhánh chính.

## T50 — Ảnh checklist trên Google Drive, 07/12/2026

- Codex phụ trách; worktree `E:/cungteamanager-t50`, nhánh `codex/t50-drive-photos`, đang triển khai; không thay đổi checkout chính. Ảnh checklist mới được định tuyến tới Drive khi bật cấu hình; ảnh khác và sao lưu vẫn dùng R2, ảnh R2 cũ vẫn đọc được. Có thể tắt ghi Drive mà vẫn giữ khả năng đọc ảnh Drive.
- Đã tạo OAuth Personal mode chỉ cho tài khoản chủ Drive, cấp `drive.file` cho thư mục ảnh đã chọn; không bị giới hạn token Testing 7 ngày. Không ghi credentials vào git. Đã tải và đọc lại hai ảnh thử trên Drive thật, xác nhận thư mục và dữ liệu.
- Kiểm thử adapter chặn đọc tệp ngoài thư mục. Cần hoàn tất kiểm tra build, triển khai, xác minh upload checklist qua production và cập nhật trạng thái cuối. Bảng theo dõi trước đó trả 404 khi kiểm tra ô, chưa cập nhật.
## T49 — Kiểm tra R2 và gộp production vào main, 07/12/2026

- Phụ trách: Codex. PR #1 đã gộp vào `main`, merge commit `cbbdd3d`; nội dung mã khớp bản production `e362046`, hai lịch sử được giữ bằng merge commit `3e88768`.
- Production: ảnh PNG thử qua giao diện Chủ quán dùng cùng API `uploads` với checklist; tải xuống đối chiếu hash đạt, ảnh thử đã xóa và không lưu thay đổi cấu hình. Màn nhân viên có hai checklist hiện tại nhưng không yêu cầu ảnh; chưa kiểm tra giao diện minh chứng checklist cụ thể để tránh ghi kết quả vận hành.
- Cron 17:30 giờ Việt Nam đã tạo `backups/cung-tea-2026-12-07.json` trên bucket R2 production; đọc lại JSON thành công, các bảng chính có mặt, Devices rỗng. Chưa thử phục hồi để tránh ghi đè dữ liệu thật.
- Theo dõi tiếp: thử giao diện minh chứng khi có checklist thử yêu cầu ảnh và thử phục hồi trên môi trường riêng; theo dõi dung lượng R2. Bảng tiến độ chưa cập nhật được: connector kiểm tra cell trả 404; thông tin ghi tại đây.

## T48 — Ảnh và sao lưu trên Cloudflare R2, 07/12/2026

- Phụ trách: Codex. Nhánh `codex/t48-r2-storage`, dựa trên `antigravity/t47-ui-motion-perf` tại `9d3dc48`; giữ nguyên checkout chính. Phạm vi: Worker, adapter R2, cấu hình Wrangler, nhãn trạng thái nhân viên, kiểm thử và tài liệu triển khai.
- Bucket production riêng `cung-tea-manager-production`: ảnh mới lưu R2, ảnh Drive cũ tiếp tục đọc từ Drive; sao lưu JSON theo ngày Việt Nam không chứa token thiết bị. Các bản sao không tự xóa; theo dõi dung lượng và chi phí. Sửa nhãn PENDING thành Chờ duyệt.
- Đã deploy production Worker version `a9f6bc02-8523-4e74-bfca-3de84dfdb253`, commit `189177e` đã push. API cấu hình HTTP 200; R2 ghi/đọc/xóa tệp thử từ xa đạt. Vitest 119/119, Playwright 53/53, lint, typecheck, build và Wrangler dry-run đạt. Chưa xác minh tải ảnh checklist qua tài khoản thật và bản sao từ cron thực; cron chạy mỗi 15 phút. Bảng theo dõi đọc được nhưng kiểm tra ô qua connector trả 404, chưa cập nhật bảng.
- `main` và nhánh production không có lịch sử chung, không thể mở PR thông thường. Không ép ghép lịch sử; cần xử lý riêng trước khi đồng bộ `main`. Bước tiếp: kiểm tra bản sao `backups/` sau cron, xác minh tải ảnh và phục hồi trên môi trường thử, rồi cập nhật bảng theo dõi.

## T47 — Nâng cấp giao diện crafting-ui, thông báo #074, tối ưu hiệu suất mobile, phân quyền thông báo và triển khai production, 07/12/2026

- Antigravity phụ trách. Worktree `E:/cungteamanager-t47`, nhánh `antigravity/t47-ui-motion-perf` dựa trên `codex/t46-production` (`65a4c92`), commit tính năng `2d1380f`, đã push lên `origin/antigravity/t47-ui-motion-perf` (không push trực tiếp vào `main`).
- Worker production `cung-tea-manager` tại https://cung-tea-manager.cung-tea.workers.dev đang chạy phiên bản `43772b2a-098b-4230-b169-a571f51f9e5d` (cron `*/15 * * * *`). Bản T46 trước đó để khôi phục là `72b239bd-f0ad-41dd-8ff1-a6ea624d18e3`.
- Phạm vi:
  - Giao diện & chuyển động (`apps/web/src/style.css`, `admin-mobile.css`, `components/lucian.tsx`, `components/lucian-074.css`, `components/ui.tsx`, `main.tsx`): nâng cấp hoạt ảnh GPU, chuông và bảng thông báo #074 (lọc tab, đánh dấu tất cả đã đọc, hoàn trả focus), sửa các lỗi chồng ô nhập/nút trên mobile & desktop, giữ nguyên đầy đủ tính năng T42–T46.
  - Tối ưu mobile & kích thước gói (`apps/web/index.html`, `manifest.webmanifest`, `login-hero.webp`, `features/dashboard.tsx`, `dashboard-hours-chart.tsx`, `profile.tsx`, `admin.tsx`, `operations.tsx`, `login.tsx`): màn hình khởi động `.app-splash`, ảnh WebP `login-hero.webp`, tách lazy biểu đồ Recharts và `profile.tsx`, thanh tiến độ `scaleX`, loại bỏ mã/CSS thừa.
  - Phân quyền thông báo & thông báo đăng ký ca (`apps/api/src/services.ts`, `views.ts`, `worker.ts`, `apps/web/src/main.tsx`, `tests/notifications.test.ts`): thêm thông báo «Nhân viên đăng ký ca» / «Nhân viên vào danh sách chờ» gửi tới Chủ quán và tài khoản có quyền `shifts` khi nhân viên tự đăng ký ca; thêm lớp kiểm tra quyền `canReceiveNotification` dùng chung cho cả `workspace` và `worker` push để lọc thông báo vượt quyền (tài khoản chờ duyệt chỉ gửi/hiển thị cho quyền `employees.edit` + `employees.lock`, báo cáo nguyên liệu chỉ gửi/hiển thị cho quyền `work`, không tự báo lại cho người thao tác); lọc `allowedRoles` khi cron gửi «Đã mở đăng ký ca»; tắt thiết bị push khi đăng xuất để tránh rò rỉ thông báo khi đổi tài khoản trên cùng thiết bị.
- Kiểm chứng: `pnpm lint` (100 tệp, 0 lỗi), `pnpm typecheck` (0 lỗi), `pnpm test` (117/117 Vitest trên 12 tệp), `pnpm build`, Playwright (`tests/admin-mobile-v3.spec.ts`, `forms.spec.ts`, `work-navigation.spec.ts`, `notification-panel.spec.ts`, `account-approval.spec.ts` đạt 12/12 với `--workers=1`, cùng 50/53 ở lượt chạy song song trước đó — tổng 53/53 bài đã xác nhận), `wrangler deploy --env production --dry-run` và smoke production (`/` HTTP 200 có `app-splash` & `index-BT1Od3Gw.js`, `/login-hero.webp` HTTP 200, `/api/v1/config` HTTP 200 `mode: production`, `/api/v1/workspace` HTTP 401).
- Lưu ý bàn giao: plugin `gsheets` chưa đăng nhập nên chưa tự động cập nhật bảng theo dõi Google Sheets; cần mở PR từ `antigravity/t47-ui-motion-perf` vào `main` nếu muốn gộp nhánh.

## T46 — Triển khai tài khoản và cập nhật chấm công, 07/12/2026

- Codex, `codex/t46-production`, mã triển khai `706df1a`, chưa push. Worker production chạy 100% phiên bản `72b239bd-f0ad-41dd-8ff1-a6ea624d18e3`. Bản trước để khôi phục là `102bfd72-c113-4b98-aa50-67c40b66272f`.
- Gộp T44 và T45 với phần Antigravity bàn giao ở T42 về GPS và lọc Wi-Fi theo IPv4/IPv6/CIDR. Giữ địa chỉ HTTPS và schema Google Sheets production đang dùng. Phạm vi gồm API, `packages/contracts`, các màn Đăng nhập, Nhân viên, Thêm, Cấu hình, Hôm nay và kiểm thử liên quan.
- Cấp vai trò tùy chỉnh `TeaEmployeeProvisioning` cho tài khoản dịch vụ Worker với đúng hai quyền `firebaseauth.users.create` và `firebaseauth.users.get`.
- Đạt lint, typecheck, build, 111 Vitest và 48/48 Playwright trong lần chạy lại toàn bộ. Đã cập nhật mock bài khôi phục phiên sang API đăng nhập bằng email.
- Production đã tạo đúng một tài khoản thử bằng email (HTTP 202). Firebase và Sheets đã lưu hồ sơ `PENDING`, đăng nhập trước duyệt trả `ACCOUNT_PENDING` (403). Người dùng xác nhận điện thoại nhận thông báo nghiệp vụ khi app đã đóng. Người dùng báo đã bấm duyệt, nhưng Google Sheets và API đăng nhập vẫn trả trạng thái chờ. Đang xác minh thao tác duyệt và phản hồi hiển thị trên điện thoại.

## T45 — Cấp tài khoản và duyệt tự đăng ký, 07/12/2026

- Codex phụ trách. Worktree `E:/cungteamanager-t45`, nhánh `codex/t45-account-approval` dựa trên T44. Commit tính năng `fd3ab2f`, hiệu chỉnh đăng nhập bằng email `015f408`, chưa push và chưa triển khai.
- Phạm vi: hợp đồng tài khoản, API, Firebase Auth, lưu Google Sheets, form đăng nhập và đăng ký, danh sách Nhân viên, thông báo đẩy và kiểm thử.
- Quản lý có quyền tạo hồ sơ cấp tài khoản bằng email và mật khẩu ban đầu trực tiếp. Tự đăng ký luôn tạo hồ sơ Nhân viên chờ duyệt. Chủ quán và quản lý có quyền sửa và khóa nhận thông báo dẫn tới Nhân viên. Người tự đăng ký chỉ vào ứng dụng sau duyệt. Email là tên đăng nhập và địa chỉ khôi phục mật khẩu cho cả tài khoản mới lẫn tài khoản cũ.
- Kiểm chứng: 110 Vitest, 7 Playwright liên quan, lint, typecheck, build và Wrangler dry-run đạt. Firebase và phản hồi thông báo trong kiểm thử dùng mô phỏng.
- Tiếp theo: theo `docs/DEPLOYMENT.md`, cấp quyền Firebase cho Worker rồi phát hành. Bản hiệu chỉnh dùng cột email hiện có trong tab Employees. Kiểm tra tài khoản Firebase thử và thông báo trên điện thoại thật.

## T44 — Menu Thêm, hồ sơ nhân viên và form bật lên, 07/12/2026

- Codex phụ trách. Worktree `E:/cungteamanager-t44`, nhánh `codex/t44-forms`, commit tính năng `bea1a72`, chưa push và chưa triển khai. Demo dữ liệu hư cấu ở cổng 3044.
- Phạm vi: `apps/web/src/features/{admin,operations}.tsx`, `components/ui.tsx`, `style.css`, API nhân viên, adapter Google/Firebase và kiểm thử. Menu Thêm có nút bật thông báo ngay trên thiết bị. Form tạo chỉ có họ tên, email và chức vụ mặc định Nhân viên; các thông tin bổ sung nằm trong form sửa. Hộp thoại dùng chung bố cục trên mobile và desktop.
- Worker tạo tài khoản Firebase theo email của hồ sơ đang hoạt động. Nhân viên chọn **Quên mật khẩu?** để đặt mật khẩu lần đầu. UID hiện có được giữ khi cập nhật. Nếu Firebase đã có tài khoản cùng email nhưng chưa liên kết từ luồng này, liên hệ quản trị viên để đối soát.
- Kiểm chứng: 109 Vitest, 10 Playwright liên quan, lượt chạy cuối 2/2 Playwright cho menu và form có thêm xác nhận payload, lint, typecheck, build và Wrangler dry-run đạt. Đã xem ảnh Chromium 375 px và 1280 px. Luồng Firebase tạo tài khoản dùng phản hồi giả lập; chưa kiểm thử production hoặc nhận tin khi đóng ứng dụng trên điện thoại thật.
- Tiếp theo: trước khi triển khai bản này, cấp cho tài khoản dịch vụ Worker quyền `firebaseauth.users.create` và `firebaseauth.users.get`; thử tạo tài khoản mẫu ở môi trường thử và xác minh đặt mật khẩu, đăng nhập, kích hoạt và nhận thông báo trên điện thoại thật.

## T43 — Thông báo đẩy trên điện thoại, 07/12/2026

- Codex phụ trách. Worktree `E:/cungteamanager-t43`, nhánh `codex/t43-mobile-push` dựa trên T42 `b142db5`. Commit tính năng `caf6d01`, đã deploy và chưa push.
- Phạm vi: `apps/web/src/features/admin.tsx`, `apps/web/src/lib/push.ts`, `apps/web/public/sw.js`, `apps/api/src/infrastructure/google.ts`, `docs/DEPLOYMENT.md` và kiểm thử thông báo. Xin quyền ngay khi bấm, hướng dẫn cài lên màn hình chính trên iPhone/iPad, gắn tag để gộp bản gửi trùng và mở trang của ứng dụng khi chạm thông báo.
- Đạt lint, typecheck, build, 107 Vitest, hai bài Playwright thông báo và Wrangler dry-run. Bộ Edge đạt 41/42 bài, một bài khôi phục JSON hết thời gian đợi API và chạy riêng bằng Chrome đã đạt.
- Đã tạo cặp khóa Web Push trong Firebase, triển khai Cloudflare Worker production phiên bản `102bfd72-c113-4b98-aa50-67c40b66272f` và cấp quyền Firebase Cloud Messaging API Admin cho tài khoản dịch vụ Worker. API production trả cấu hình push, Service Worker mới trả HTTP 200, API thiết bị yêu cầu đăng nhập.
- Chrome trên Windows đăng ký FCM thật bằng hồ sơ thử riêng. Đóng toàn bộ tab ứng dụng trước khi gửi duy nhất một tin qua FCM HTTP v1. Chrome đã nhận đúng tiêu đề, mã chống trùng và đích `shifts`. Phép thử gửi trực tiếp tới token thử qua FCM, chưa chạy qua một nghiệp vụ tạo thông báo trong Worker. Còn xác nhận nhận tin trên Android hoặc iPhone thật khi ứng dụng đã đóng.

## T42 — Triển khai production trên Cloudflare, 07/12/2026

- Codex. Bản phát hành từ worktree `E:/cungteamanager-t42-release`, nhánh `codex/t42-release`; mã triển khai `32908d0` trên bản tích hợp `bc5970c`. Nhánh chưa push.
- Production tại https://cung-tea-manager.cung-tea.workers.dev, Worker `cung-tea-manager`, phiên bản `2122e049-45ff-49ea-ac5e-06e257d0e3c9`. Dùng `workers.dev` HTTPS trong lúc cửa hàng chưa có tên miền riêng.
- Firebase Spark bật Email/Password, khóa đăng ký công khai, đã tạo tài khoản Chủ quán `cungtea`. Chủ quán đặt mật khẩu qua nút **Quên mật khẩu?**. Google Sheets vận hành có 15 tab riêng, được khởi tạo bằng `pnpm bootstrap --apply` với Chủ quán và cấu hình mặc định.
- Phạm vi sửa thêm trong T42 gồm `apps/api/src/infrastructure/google.ts`, `tests/sheets.test.ts`, `wrangler.jsonc` và `docs/DEPLOYMENT.md`. Sửa cột `quantityStatus` bị lặp. Nâng cấp 9 tab trên bản sao pilot và đối chiếu tiêu đề cả 15 tab cùng bốn dòng dữ liệu đầu mỗi tab.
- Kiểm chứng đạt build, lint, typecheck, 103 Vitest, 42 Playwright (lượt chạy lại dùng timeout 60 giây sau một bài hết thời gian lúc cache Vite còn trống), dry-run, schema thật và preflight trực tiếp. Smoke production xác minh HTTPS, Firebase đăng nhập, API chưa đăng nhập trả 401, quyền OWNER và dữ liệu Sheets qua workspace. Chromium 390 px vào giao diện quản trị sau đăng nhập.
- Cron đã đăng ký mỗi 15 phút. Tiếp tục T23 để xác nhận một lần cron chạy thật, kiểm tra tài khoản Quản lý/Nhân viên, FCM trên điện thoại, sao lưu và ảnh qua Drive Shared Drive, GPS/IPv4 tại quán. T24 còn chốt lưu trữ dữ liệu nghiệp vụ.

## T41 — Màu header bản chính, 07/12/2026

- Codex: đổi header quản trị mobile sang xanh thương hiệu trong `apps/web/src/admin-mobile.css`; checkout `E:/cungteamanager`, nhánh `codex/t28-integrate-agents`, thay đổi chưa commit và chưa push.
- Đã kiểm tra build, Biome và màu header trên Chrome ở 390 px cho Tổng quan, Ca làm, Yêu cầu và Cấu hình. Demo cổng 3000 đã cập nhật; chưa kiểm tra trên điện thoại thật.
- Tiếp theo: xem trên điện thoại cùng Wi-Fi và phản hồi nếu cần chỉnh thêm.

## T40 — Tối ưu Figma Admin Mobile V5 (01 · Vận hành mỗi ngày), 06/12/2026

- Phụ trách: Antigravity. Chỉ chỉnh sửa trực tiếp trong Figma (`tf19Jb59evngLrobPqAvnO`, section `4:513` «01 · Vận hành mỗi ngày»), không thay đổi mã nguồn ứng dụng, nhánh hay commit.
- Bản sao lưu trước khi sửa: section `30:2698` mang tên «01 · Vận hành mỗi ngày (trước tối ưu T40)» đặt tại `(1840, 0)`.
- Thay đổi chính:
  - Dùng chung cả 4 màn (`4:516`, `4:620`, `4:765`, `4:912`): bỏ viền đáy/trái/phải thừa trên `Bottom navigation` (giữ viền trên 1 px); thống nhất nút trong section về cao `44 px`, bo `12 px`, icon `18 px`, khoảng cách `6 px`, chữ `Inter 14/600`; chuẩn hóa tiêu đề trang `26/700`, tiêu đề thẻ Tổng quan `15/600`, lề ngang `16 px` và khoảng cách nhóm `12/24 px`. Không sửa main component dùng chung để tránh ảnh hưởng các section `02..07`.
  - Tổng quan (`4:516`): đồng bộ 3 nút «Cần xử lý» rộng `128×44 px` (một dòng) với cột chữ `FILL` cắt `…`; 2 nút «Thao tác nhanh» chia đều `44 px`; bỏ ghi chú bản mẫu sát thanh điều hướng.
  - Ca làm (`4:620`): nút «Mẫu ca» và «Tạo lịch» chuẩn `44 px`, 7 ô ngày `FILL` đều trong `358 px`.
  - Yêu cầu (`4:765`): chip lọc cao `38 px`, padding ngang `14 px`; nút «Phê duyệt» chuyển sang biến thể `Primary` xanh đặc, nút «Từ chối» giảm độ đậm nền đỏ.
  - Cấu hình (`4:912`): thay icon `X` ở «Giờ mở cửa» / «Giờ đóng cửa» bằng `Lucide/clock`; bỏ `X` ở «Dung sai đi muộn (phút)» và thêm hậu tố `phút`; thanh «Lưu thay đổi» chỉ giữ viền trên + bóng nhẹ; tinh chỉnh khoảng cách `Content` để dòng gợi ý «Từ 0 đến 120 phút.» hiển thị đầy đủ phía trên thanh lưu.
- Kiểm chứng: đã chụp ảnh và đối chiếu trực tiếp 4 frame và cả section `4:513` sau khi sửa; thanh điều hướng đáy sạch đường kẻ thừa, nút đồng bộ chiều cao/cỡ chữ, không có nội dung tràn khung 390 px hay bị cắt chữ dở dang ở Cấu hình.
- Bản Dark Mode (**3 lựa chọn**): do file Figma giới hạn 1 mode/collection, đã tạo 3 collection biến riêng (`Cưng Tea / Semantic (Dark)` — Forest Night, `Dark · Graphite`, `Dark · Espresso`, mỗi bộ 24 biến) và 3 section tương ứng đặt dọc cột `x = 1840` để đối chiếu cạnh bản Sáng `4:513`:
  - `38:3253` — `01 · Vận hành mỗi ngày (Dark · Forest Night)` tại `(1840, 1040)`.
  - `42:3781` — `01 · Vận hành mỗi ngày (Dark · Graphite)` tại `(1840, 2080)`.
  - `42:4590` — `01 · Vận hành mỗi ngày (Dark · Espresso)` tại `(1840, 3120)`.
    Đã chụp kiểm chứng cả 3 bản đạt tương phản rõ nét, đồng bộ nút/thẻ/ô nhập.
- Bước tiếp theo: đồng bộ các thay đổi giao diện sang code web app (`apps/web`) nếu được duyệt.

## T39 — Giao diện Admin Mobile V3+, 06/12/2026

- Codex. Đã cập nhật theo bản Canvas Gemini đã chốt. Worktree `E:/cungteamanager-t39`, nhánh `codex/t39-admin-mobile-v3`, commit chức năng `881c7b7` trên bản chụp tích hợp `7889423`. Nhánh cục bộ, chưa ghép checkout chính. Demo riêng tại `http://127.0.0.1:3039/`.
- Phạm vi `apps/web/src/main.tsx`, `style.css`, `lib/navigation.ts`, các feature `dashboard`, `operations`, `admin`, `admin-mobile-ui`, `report-hours-chart`, `review-swipe`, hợp đồng `shifts/generate` và kiểm thử liên quan.
- Tổng quan có ba chỉ số bấm được và bảng xử lý ca tại chỗ. Nhân viên có bộ lọc từ ô số và hồ sơ mở từ tên/avatar. Ca làm có điều phối theo giờ đã phân, trạng thái chấm công cần kiểm tra, chênh lệch giờ yêu cầu và nhóm lương cần rà soát. Công việc có hai tab, duyệt theo lô với mục đủ điều kiện, biểu đồ tỷ lệ nguyên liệu và nhóm đủ thu gọn. Thêm có bốn nhóm và báo cáo kéo để xem theo ngày. Vuốt yêu cầu hoặc thông báo có 4 giây hoàn tác trước khi ghi.
- Sao chép tuần trước qua tùy chọn `copyPreviousWeek` của `shifts/generate`, chỉ thêm ca còn thiếu và giữ đăng ký ở lịch gốc. Chức năng xác nhận lương ghi nhận theo kỳ. Chủ quán có lối tắt tài khoản, quản lý có thêm Ca của tôi. Điều phối dùng số giờ đã phân trong tuần vì hệ thống chưa lưu hạn mức giờ riêng.
- Kiểm thử: 103 Vitest, độ phủ dòng API/contracts 94,26%; 39 Playwright toàn bộ, sau tinh chỉnh Báo cáo chạy lại 4 Playwright liên quan đều đạt. Đã kiểm tra sáu màn hình ở 360/390/430 px, kéo biểu đồ và vuốt có hoàn tác trong Chromium. Tiếp theo là kiểm tra điện thoại thật và tích hợp nhánh.

### T39 — Tích hợp vào checkout chính, 06/12/2026

- Codex. Đã áp dụng bản thay đổi T39 từ 7889423..f3f9b0f vào `E:/cungteamanager`, nhánh `codex/t28-integrate-agents` tại `c65994d`. Commit chức năng nguồn `881c7b7`. Đã đối chiếu 19 tệp tích hợp với bản nguồn và kiểm tra mã băm của 19 tệp có chỉnh sửa ngoài T39. Chưa commit hoặc push phần tích hợp.
- Chạy lại tại checkout chính: build, Biome, typecheck, 103 Vitest với độ phủ dòng API/contracts 94,26% và 40 Playwright đều đạt. Build có cảnh báo annotation từ Zod. Playwright dùng cổng 3100 và tệp dữ liệu riêng.
- Demo checkout chính tại `http://127.0.0.1:3000/#overview`. Sáu màn hình Admin ở 360/390/430 px không tràn ngang và kéo biểu đồ đổi số liệu. Còn thử trên điện thoại thật.

## T38 — Giao diện Nhân viên V3+, 06/12/2026

- Phụ trách Codex. Đã triển khai và kiểm thử trên demo tại worktree E:/cungteamanager-t38, nhánh codex/t38-staff-v3. Commit giao diện 6fde769; commit nền ff6f773 chụp các thay đổi đang có ở checkout tích hợp. Nhánh chưa push; checkout chính vẫn giữ nguyên.
- Phạm vi apps/web/src/main.tsx, style.css, features/operations.tsx, features/admin.tsx, components/ui.tsx, components/staff-ui.tsx, CSS Lucian #462 và #470, cấu hình Biome cho Tailwind v4 và các bài Playwright liên quan.
- Hôm nay có trượt chấm công, đồng hồ ca, kiểm kê nhanh và hoàn tác bản nháp trong 4 giây. Nút gửi báo cáo dùng API hiện có theo cả ca. Các tab Ca làm, Lịch sử và Cá nhân có lịch tuần/ẩn thu nhập, yêu cầu dạng bottom sheet và xác nhận đăng xuất. Giữ API, payload, route chính và phụ thuộc hiện có.
- Build Vite, typecheck, Biome, 102 Vitest và 37 Playwright đạt. Đã xem ảnh và thử chạm, hủy trượt, trượt ở Chromium mô phỏng điện thoại. Các khung 360, 390 và 430 px không tràn ngang, cuộn được đến mục kiểm kê cuối.
- Tiếp theo: rà soát trên điện thoại thật. Công tắc thông báo đẩy dùng tích hợp hiện có và cần xác minh với cấu hình Firebase thật trước khi áp dụng production.

### T38 — Đối chiếu mẫu Gemini, 06/12/2026

- Codex. Đã triển khai trong worktree E:/cungteamanager-t38, nhánh codex/t38-staff-v3, commit giao diện 687eda8, chưa push.
- Đối chiếu mã mẫu Gemini Cưng Tea / Nhân Viên V3+ và áp dụng màu, đầu trang, thẻ, điều hướng cho bốn tab. Phần khung xem thử và dữ liệu minh họa thuộc bản mẫu. Bản ứng dụng dùng dữ liệu Workspace cho thống kê tháng và dòng thời gian, dùng biểu mẫu và API hiện có để gửi giải trình.
- File: apps/web/src/main.tsx, apps/web/src/style.css, apps/web/src/features/operations.tsx, apps/web/src/features/admin.tsx, tests/staff-v3.spec.ts, tests/website.spec.ts.
- Build, typecheck, Biome, 102 Vitest và 37 Playwright đạt. Đã kiểm tra bản xem trước 360/390/430 px và trượt bằng cảm ứng mô phỏng. Bản demo mở ở cổng 3018. Còn xác nhận hiển thị trên điện thoại thật và thông báo đẩy production.

### T38 — Tích hợp vào dự án chính, 06/12/2026

- Codex. Đã áp dụng thay đổi T38 từ ff6f773..02099c7 vào E:/cungteamanager, nhánh codex/t28-integrate-agents tại c65994d. Commit giao diện nguồn 687eda8. Tích hợp chưa commit/push vì checkout còn các thay đổi ngoài T38.
- Đã đối chiếu toàn bộ tệp trong bản tích hợp trước khi thêm ghi chú này. Build, Biome, typecheck, 102 Vitest và 37 Playwright đạt. Playwright dùng cổng và tệp dữ liệu riêng.
- Đã mở tab Lịch sử vận hành bằng tài khoản nhân viên demo tại http://127.0.0.1:3000/#history. Dữ liệu demo cổng 3000 được giữ nguyên. Tiếp theo là xác nhận trên điện thoại thật.

## T37 — Tích hợp Hôm nay, 06/12/2026

- Codex; đã tích hợp checkout `E:/cungteamanager`, nhánh `codex/t28-integrate-agents`, HEAD `c65994d`; chưa commit/push. Giữ các thay đổi có sẵn.
- Phạm vi: `apps/web/src/features/operations.tsx`, `main.tsx`, `style.css`, `apps/api/src/domain.ts`, `tests/business.test.ts`, `tests/today-mobile.spec.ts`. Nguyên liệu bằng ngưỡng tối thiểu được tính đủ; trạng thái báo cáo đã lưu không thay đổi.
- Kiểm tra: 45 Vitest, Biome, typecheck và Playwright 390px đạt. Demo cổng 3000 đã khởi động lại để áp dụng backend. Còn thử điện thoại thật và rà soát commit.

## T36 — Tích hợp thông báo, 06/12/2026

- Codex; đã tích hợp vào checkout `E:/cungteamanager`, nhánh `codex/t28-integrate-agents`, HEAD `c65994d`; chưa commit/push. Giữ các thay đổi có sẵn.
- Phạm vi: `apps/web/src/main.tsx`, `style.css`, `lib/navigation.ts`, `tests/navigation.test.ts`, `tests/notification-panel.spec.ts`. Danh sách thả xuống, đọc và điều hướng màn hình theo vai trò; chưa có ID để mở chi tiết bản ghi.
- Kiểm thử: 14 Vitest, Biome và Playwright 390px đạt; demo chạy tại cổng 3000. Cần thử điện thoại thật cùng Wi-Fi.
- Tiếp theo: nhận phản hồi giao diện trên điện thoại, rà soát và commit phần liên quan.

## T34 — Trang đăng nhập Lucian UI, Điều hướng theo vai trò & Kiểm toán phân quyền V2.0, 05/12/2026

- Phụ trách: Antigravity; nhánh `codex/t28-integrate-agents` (chưa push).
- Phạm vi: `apps/api/src/{seed,views,api}.ts`, `apps/web/src/lib/{client,navigation}.ts`, `apps/web/src/components/{lucian-403.css,lucian.tsx}`, `apps/web/src/features/{login,dashboard,operations,admin}.tsx`, `apps/web/src/{main.tsx,style.css}`, `apps/web/public/login-hero.jpg`, `tests/{business.test,navigation.test,login-role.spec}.ts`.
- Đã triển khai:
  - **Trang đăng nhập mới (`crafting-ui` Track B + Lucian `#403` + ảnh `login-hero.jpg`)**: tách thành `LoginPage` (`apps/web/src/features/login.tsx`) với bố cục split-screen desktop / banner gọn trên mobile (`375px` không tràn ngang); Demo hỗ trợ 2 tab `Chọn vai trò` và `Email mẫu`; Production giữ nguyên Firebase Auth (`signInWithPassword`, `Quên mật khẩu?`) và khôi phục khóa đối soát 503 (`Tạm dừng để đối soát`).
  - **Điều hướng theo vai trò (`apps/web/src/lib/navigation.ts` + `main.tsx`)**: chuẩn hóa hash trái phép qua `resolveAuthorizedRoute` (nhân viên vào `#overview`, `#employees`, `#work`, `#more`, `#shifts/requests` tự chuyển về `#today`/`#shifts`; quản lý bị chặn tab/route không có quyền; bấm thông báo qua `resolveNotificationRoute`); reset state khi đổi vai trò (`key={active:current.id}`).
  - **Kiểm toán phân quyền V2.0 (Backend + Frontend)**: đồng bộ mặc định `MANAGER` tắt `settings`, `settings.roles`, `settings.backup`; ẩn số liệu lương trong `dashboard`, `workspace`, `exports/summary` và UI `Tổng quan`/`Báo cáo` khi không có quyền `payroll`; mở `GET /api/v1/roles` cho `settings.roles`; sửa `isStaff` và biểu mẫu `Employees` khi field bị `disabled`; đồng bộ cha–con trong `Phân quyền quản lý`.
- Kiểm thử sau chỉnh sửa cuối: `pnpm lint` (0 lỗi, 0 cảnh báo), `pnpm typecheck` (0 lỗi), `pnpm test` (**101/101** Vitest trên 9 tệp), `pnpm build` (đạt), `pnpm test:e2e` (**32/32** Playwright trên Chrome local).
- Lưu ý: `gemini-api` CLI và `GEMINI_API_KEY` chưa được cấu hình nên ảnh `login-hero.jpg` được tạo bằng `image-generator` tích hợp; plugin Google Sheets chưa đăng nhập nên chưa cập nhật lên bảng tiến độ.

## T26-UI-3 — Tự động lặp lịch tuần cuốn chiếu & Quản lý sửa/xóa nội dung từng ca, 05/12/2026

- Phụ trách: Antigravity; nhánh `antigravity/t26-spec-completion` (chưa push), tiếp nối từ `b0b4062`.
- Phạm vi: `packages/contracts/src/index.ts`, `apps/api/src/{services,openapi}.ts`, `apps/api/src/infrastructure/google.ts`, `apps/web/src/features/operations.tsx`, `apps/web/src/style.css`, `tests/{business.test,website.spec}.ts`.
- Đã triển khai:
  - **Tự động lặp lịch tuần cuốn chiếu từ `Mẫu ca`**: nâng cấp `runJobs()` tự động bổ sung các ngày còn thiếu cho 21 ngày tới (`auto-day` theo từng ngày, không phụ thuộc thứ Hai, không ghi đè ca đã sửa); tạo/cập nhật `Mẫu ca` có `autoRepeat` tự sinh sẵn 14 ngày tới; tab `Mẫu ca` hiển thị rõ lịch lặp (`Hằng ngày` / `T2..CN`) và badge `Lặp hàng tuần` / `Thủ công`.
  - **Quản lý sửa nội dung ca & xóa ca đơn lẻ**: mở rộng `PATCH /api/v1/shifts/:id` và hộp thoại `Sửa ca làm` cho phép chỉnh `Tên ca`, `Giờ bắt đầu`, `Giờ kết thúc`, `Số người`, và `Ghi chú nội dung ca` (hiển thị ngay trên thẻ ca `.shift-note`, đồng bộ cột `note` vào `ShiftSchedule` trên Google Sheets); bổ sung `DELETE /api/v1/shifts/:id` (kiểm tra quyền `shifts.edit`, `version`, chặn xóa nếu đã chấm công, hủy đăng ký & thông báo nhân viên, đánh dấu `auto-day` để không tự sinh lại ca ngày nghỉ).
- Kiểm thử sau chỉnh sửa cuối: `pnpm lint` (71 tệp, 0 lỗi, 0 cảnh báo), `pnpm typecheck` (0 lỗi), `pnpm test` (**87/87** Vitest trên 7 tệp), `pnpm build` (đạt), `pnpm test:e2e` (**26/26** Playwright trên Chrome local), `git diff --check` đạt.

## T28 — Tích hợp công việc các agent, 05/12/2026

- Phụ trách: Codex; thư mục làm việc chính `E:\cungteamanager`, nhánh `codex/t28-integrate-agents` (chưa push); commit mã tích hợp `c870d3b`, cơ sở `b0b4062` chứa lịch sử T20–T26.
- Giữ các thay đổi T26 chưa commit của Antigravity, đồng thời nhập T27: yêu cầu chọn tài khoản demo khi chưa có phiên, kiểm thử đăng nhập và điều chỉnh bộ Playwright. Các ghi chú T26 của Codex đã hiện diện trong tài liệu này và `docs/T26-HANDOFF.md`.
- Đã tạo bản sao lưu từng worktree, gồm dữ liệu cục bộ, tại `C:\Users\HUNG VO\.codex\backups\cungteamanager-merge-20261205-154121` và kiểm tra tính toàn vẹn archive. Không đưa bí mật hoặc dữ liệu cục bộ vào Git.
- Bản hợp nhất đạt build, typecheck, lint, 87 Vitest và 26 Playwright (chạy riêng cổng 3101 và dữ liệu thử riêng). Bài thử hủy ca tắt lặp tự động để tránh tạo ca trùng. Firebase, FCM, Drive và Cloudflare thật vẫn chờ xác minh.
- Dọn dẹp chưa xong: `git worktree remove --force` gỡ đăng ký `E:\cungteamanager-storage` nhưng báo thư mục chưa rỗng; lệnh xóa đệ quy phần còn lại bị chính sách chặn. `E:\cungteamanager-t20-t24` và `E:\cungteamanager-t27` vẫn còn; junction `node_modules` của T27 đã được khôi phục. Đã xóa tệp tạm `E:\cungteamanager-t27-snapshot.patch` sau khi xác nhận có bản sao lưu. Bảng tiến độ trả HTTP 404 khi cập nhật T28.

## T27 — Đăng nhập và màn hình theo vai trò, 05/12/2026

- Phụ trách: Codex; nhập vào thư mục chính theo T28. Giữ vai trò và quyền theo đặc tả V2.0; demo không tự đăng nhập Chủ quán khi chưa có phiên. Production vẫn dùng Firebase; giao diện và API phân quyền đã có từ T26.
- Trước khi tích hợp: build, typecheck, lint, 86 Vitest và 25 Playwright đạt tại worktree T27; font bị Vite chặn do liên kết thư viện sang checkout gốc. Firebase thực tế chưa được xác minh.

## T26-UI-2 — Quản lý CRUD Checklist (Thêm/Sửa/Xóa/Khôi phục) & Bố cục Ca làm thẻ ngày ngang, 05/12/2026

- Phụ trách: Antigravity; nhánh `antigravity/t26-spec-completion` (chưa push), tiếp nối từ `b0b4062`.
- Phạm vi: `packages/contracts/src/index.ts`, `apps/api/src/{api,services,openapi}.ts`, `apps/web/src/lib/client.ts`, `apps/web/src/main.tsx`, `apps/web/src/features/{operations,admin}.tsx`, `apps/web/src/style.css`, `tests/{business.test,website.spec}.ts`.
- Đã triển khai:
  - **Quản lý CRUD mẫu checklist (`Công việc -> Mẫu checklist`) & nguyên liệu**: bổ sung `DELETE /api/v1/checklists/:id` (xóa mềm `active: false` có kiểm tra quyền `work.edit`, optimistic `version`, giữ nguyên lịch sử `ChecklistResults`, ghi `AuditLogs`) và `PATCH /api/v1/checklists/:id` hỗ trợ khôi phục nhanh `{ version, active }`; cập nhật OpenAPI, `api()` client hỗ trợ `DELETE`. Giao diện `Mẫu checklist` có chip lọc theo ca + `Đã xóa`, thẻ xem trước danh sách công việc có thể ẩn/hiện, nút `Thêm mẫu`, `Sửa`, `Xóa` (hộp thoại xác nhận) và `Khôi phục`; tab `Nguyên liệu` bổ sung nút `Xóa` (xác nhận) và `Khôi phục`.
  - **Bố cục `Lịch làm việc` (`#shifts`) dạng thẻ ngày dọc + ca nằm ngang**: các ngày xếp dọc theo từng thẻ `.shift-day-card` (làm nổi bật `Hôm nay` và hiển thị tổng số ca/suất), bên trong mỗi thẻ ngày là dải `.shift-grid` nằm ngang cuộn mượt (`scroll-snap-type: x proximity` trên mobile, 0 tràn ngang tài liệu ở `375px`).
- Kiểm thử sau chỉnh sửa cuối: `pnpm lint` (70 tệp, 0 lỗi, 0 cảnh báo), `pnpm typecheck` (0 lỗi), `pnpm test` (**86/86** Vitest trên 7 tệp), `pnpm build` (đạt), `pnpm test:e2e` (**24/24** Playwright trên Chrome local, gồm test mobile `375px` kiểm tra bố cục ca ngang trong thẻ ngày và toàn bộ luồng thêm/sửa/xóa/khôi phục checklist + nguyên liệu), `git diff --check` đạt.

## T26-UI — Antigravity tái thiết kế giao diện mobile-first (`crafting-ui`: `lucian-uxui` + `unslop`), 05/12/2026

- Phụ trách: Antigravity; nhánh `antigravity/t26-spec-completion` (chưa push), tiếp nối từ `b0b4062`.
- Phạm vi: `apps/web/src/components/{lucian-tokens.css,lucian-416.css,lucian-433.css,lucian-435.css,lucian-014.css,lucian.tsx,ui.tsx}`, `apps/web/src/{style.css,main.tsx}`, `apps/web/src/features/{dashboard.tsx,operations.tsx,admin.tsx}`, `tests/website.spec.ts`.
- Đã triển khai theo `crafting-ui` Track B (`lucian-uxui` + `unslop`):
  - **Hệ thống token & bề mặt ấm (`unslop`)**: chuẩn hóa bảng màu giấy trà ấm + 1 màu nhấn xanh trà `#214e3c`, lưới khoảng cách `4px`, cỡ chữ tối thiểu `12px`, số liệu `tabular-nums`, vùng chạm mobile `44px` (`16px` input tránh auto-zoom iOS), bỏ câu chào có `!` và chữ in hoa giãn cách.
  - **Thành phần Lucian UX/UI (`#416`, `#433`, `#435`, `#014`)**: `SegmentedTabs` trượt mượt (`#416`) cho thanh tab và bộ chọn khoảng thời gian biểu đồ, `SwitchControl` co giãn mượt (`#433`) cho phân quyền và cấu hình, `LucianToast` vuốt ngang đóng và thanh đếm ngược (`#435`), `ProgressRing` vòng tiến độ SVG (`#014`) cho Checklist hôm nay và Dashboard.
  - **Tối ưu thao tác mobile & trực quan hóa**: Dialog chuyển thành **Bottom Sheet** trượt từ đáy màn hình trên `<640px`; toàn bộ bảng dữ liệu chuyển thành **Mobile Card** trên `<768px` (0 tràn ngang); màn hình `Hôm nay` đưa thẻ ca làm hiện tại + nút chấm công lớn lên đầu trang kèm chấm sống khi đang trong ca; **Checklist nguyên liệu** được thiết kế dạng danh sách trực tiếp đồng bộ với **Checklist vệ sinh**, cả hai đều hỗ trợ **ẩn/hiện (accordion)** kèm thanh tiến độ + vòng tròn `#014` (`Xác nhận báo cáo nguyên liệu` qua bottom-sheet tóm tắt), lọc nhóm nguyên liệu và nút `- / +` stepper; `Công việc -> Checklist` (Quản lý) hỗ trợ thu gọn/mở rộng từng ca; `Ca làm` thêm nút `Tuần trước / Hôm nay / Tuần sau`, thanh lấp đầy ca và thanh đăng ký nhiều ca nổi; Dashboard sắp xếp `Trung tâm xử lý` theo mức độ cần xử lý trước và thêm thanh phân bổ nguyên liệu.
- Kiểm thử sau chỉnh sửa cuối: `pnpm lint` (70 tệp, 0 lỗi, 0 cảnh báo), `pnpm typecheck` (0 lỗi), `pnpm test` (**85/85** Vitest trên 7 tệp), `pnpm build` (đạt), `pnpm test:e2e` (**23/23** Playwright trên Chrome local, gồm 5 kích thước responsive `360–1440px` và luồng mobile `375x812` & `390x844`), và rà soát thực tế toàn bộ **38 trạng thái màn hình/hộp thoại ở `375px`** (Chủ quán & Nhân viên) đạt `scrollWidth === 375`, `0` phần tử tràn ngang và `0` chữ `< 12px` (đã sửa tràn ngang `<fieldset class="u416-tl">` ở các trang có thanh tab, thu gọn nút trình sửa checklist, ẩn spinner ô số stepper, xếp 1 cột `Cấu hình`, tách khối `Bảo mật` và căn đều nút checklist `Hôm nay`).

## T26 — Antigravity hoàn thiện đối chiếu đặc tả V2.0 (tiếp tục từ Codex `85374ab`), 05/12/2026

- Phụ trách: Antigravity; nhánh `antigravity/t26-spec-completion` (chưa push), cơ sở `85374ab` (`codex/t26-spec-completion`), checkout `E:\cungteamanager`. Kế thừa toàn bộ phần Codex đã triển khai ở `85374ab` (không làm lại), không sửa checkout/worktree của Codex hay nhánh `antigravity/hardening-t14-t24`.
- Đã hoàn thiện theo đặc tả V2.0 (ưu tiên Chấm công, Phân quyền, Checklist và các module còn lại):
  - **Chấm công (M04)**: bán kính GPS mặc định `50m`; `REVIEW` không bị tính tồn đọng khi Check-out; khung khôi phục tại chỗ khi lỗi GPS/Wi-Fi (**Thử lại** + **Gửi yêu cầu điều chỉnh**); cảnh báo nhân viên cuối ca + chip lý do nhanh; hiển thị `reviewedBy` và `outstandingReason`; cấu hình ngưỡng check-in sớm; thông báo đi muộn/về sớm bất thường, nhắc check-in trễ và nhắc check-out cho quản lý; banner báo mất mạng.
  - **Phân quyền (M02)**: bổ sung `settings.roles` và `settings.backup`; chặn quản lý cấp/gán quyền vượt quá quyền của mình hoặc tự sửa vai trò mình; lọc tab/nút giao diện theo `can(data, right)` và bổ sung `staffNames` tối giản; gom nhóm giao diện phân quyền theo 7 nhóm dạng công tắc.
  - **Checklist (M06)**: thứ tự công việc `order` + trình sửa từng dòng (thêm/xóa/lên/xuống/hạn/kiểm tra/ảnh) cho cả tạo mới và sửa; ảnh minh chứng (`requiresPhoto`, `evidenceUrl`, `POST/GET /api/v1/uploads` qua local `.data/uploads` / DO / Google Drive + nén ảnh client); đủ 6 trạng thái (gồm badge `Quá hạn`, `Tồn đọng`); ghi chú phản hồi khi yêu cầu làm lại; đồng bộ tự động 30s trên `Hôm nay`.
  - **Các module khác (M01, M03, M05, M07, M08, M09, M10, M11, M12)**: tự sinh mã NV (`NV001`…), badge `Đang trong ca`/`Ngoài ca`, tải ảnh đại diện, lịch sử/lịch làm/thu hồi phiên trong chi tiết NV; `allowedRoles` & `autoRepeat` cho mẫu ca, kiểm tra `opensAt < closesAt`, tab `Lịch của tôi`, cảnh báo `Ca thiếu nhân viên`; chi tiết `Thu nhập` (M05.2), xuất Excel kỳ lương đúng khoảng ngày, thông báo cập nhật/thanh toán lương; phân loại số lượng nguyên liệu trực tiếp khi nhập; thu hồi phiên từ xa (`POST /api/v1/sessions/revoke` + kiểm tra `auth_time` JWT trong Worker); Dashboard `working/scheduledToday`, đủ Trung tâm xử lý và 4 trạng thái nguyên liệu; Báo cáo M10 đủ 6 nhóm + `exports/checklist` + `exports/summary`; Cài đặt `contactPhone`, `logoUrl`, mốc nhắc việc; sửa `endColumn()` (>26 cột) và `upgradeHeaders` tương thích cả `fda71d5` và `85374ab`.
- Kiểm thử cục bộ sau chỉnh sửa cuối: `pnpm lint` (64 tệp, 0 lỗi), `pnpm typecheck`, `pnpm test:coverage` (**85/85** Vitest trên 7 tệp, coverage dòng `apps/api/src` + `packages/contracts/src` đạt **93,66%**), `pnpm build`, `pnpm test:e2e` (**22/22** Playwright trên Chrome local), `pnpm exec wrangler deploy --env production --dry-run` (1052,66 KiB / gzip 190,10 KiB) và `git diff --check` đều đạt.
- Lưu ý: plugin Google Sheets chưa đăng nhập trong phiên nên chưa cập nhật trực tiếp lên Google Sheet tiến độ; chưa chạy `schema:upgrade --apply` trên Sheets thật hay kiểm thử Firebase/FCM/Drive/Cloudflare production thật (T23).

## T26 — Codex bàn giao Antigravity, 05/12/2026

- Trạng thái **đang thực hiện**; tài liệu chi tiết, quyết định người dùng, kiểm thử, rủi ro và việc tiếp theo: [T26-HANDOFF.md](T26-HANDOFF.md). Mã ở nhánh `codex/t26-spec-completion`, worktree `C:/Users/HUNG VO/.codex/worktrees/t26-spec-completion/cungteamanager`, commit `85374ab`, chưa push. Checkout gốc không bị sửa.
- 80/80 Vitest, 19/19 Playwright, lint, typecheck và build local đạt. Chưa thử migration Sheets, Firebase/FCM/Drive/Cloudflare production hoặc thiết bị tại quán. Chưa hoàn tất các module trong đặc tả. Hủy ca trong 2 giờ cần duyệt; lương vẫn cấu hình thủ công, chưa tính tăng ca/ngày lễ.

## T14 / T16 / T17 / T18 / T19 / T21 / T23 / T24 — hoàn thiện sẵn sàng triển khai (TDD + Review), 05/12/2026

- Phụ trách Antigravity (kết hợp quy trình Superpowers `test-driven-development`, `requesting-code-review`, `verification-before-completion`). Nhánh `antigravity/hardening-t14-t24` (chưa push), cơ sở `1bc5d4f`, checkout `E:\cungteamanager`. Đã dọn 3 nhánh tạm `swarm-*` cục bộ sau merge.
- Phần bổ sung hoàn thiện triển khai không phụ thuộc credentials thật:
  - Preflight & Ops (`T18`, `T21`, `T23`): `scripts/preflight.ts` kiểm tra định dạng `SHEETS_ID` (không URL/khoảng trắng), `GOOGLE_CLIENT_EMAIL`, `GOOGLE_PRIVATE_KEY` PEM, cảnh báo `env:push-partial` khi thiếu 1–2 biến Web Push, hỗ trợ `--bootstrap` kiểm tra `OWNER_UID`/`OWNER_NAME`/`OWNER_EMAIL`; thêm `wrangler deploy --env production --dry-run` vào `.github/workflows/ci.yml`; bổ sung Checklist sẵn sàng go-live trong `docs/DEPLOYMENT.md`.
  - Auth & Recovery UI (`T16`, `T17`, `T19`): thêm `sendPasswordReset` + nút **Quên mật khẩu?** trên màn hình đăng nhập production; thêm màn hình **Tạm dừng để đối soát** khi `workspace` production trả HTTP 503 để Chủ quán kiểm tra và giải phóng khóa `pending` trực tiếp qua `GET/POST /api/v1/pending`.
- Kiểm thử cục bộ sau chỉnh sửa cuối (Node 24, pnpm 11.25.0, Chrome `PLAYWRIGHT_CHROMIUM_EXECUTABLE`): `pnpm lint` (60 tệp, 0 lỗi, 0 cảnh báo), `pnpm typecheck`, `pnpm test:coverage` (**59/59** Vitest trên 7 tệp, coverage dòng `apps/api/src` + `packages/contracts/src` đạt **93,24%**), `pnpm build`, `pnpm test:e2e` (**12/12** Playwright), `wrangler dev --local --port 8791 --test-scheduled` (DO API + `/__scheduled` HTTP 200), `pnpm exec wrangler deploy --env production --dry-run` (1004,84 KiB / gzip 180,53 KiB) và `git diff --check` đều đạt.
- Phần còn chờ tài khoản/dịch vụ thật để đóng T14/T16/T17/T18/T19/T23/T24: xem mục Checklist sẵn sàng go-live trong `docs/DEPLOYMENT.md` (Firebase Auth/FCM thiết bị thật, Drive Shared Drive, Cloudflare Worker/DO & cron production, GPS/IPv4 tại cửa hàng, hạn mức tải thật và chốt retention dữ liệu nghiệp vụ với chủ quán).

## T14 / T16 / T17 / T18 / T19 / T23 / T24 — củng cố đa agent và xác minh trước bàn giao, 05/12/2026

- Điều phối bởi Antigravity với 3 agent song song (`auth-e2e` · `39c5ae9`, `sheets-do` · `a818e3d`, `preflight-ops` · `188086f`) và Superpowers `requesting-code-review` + `verification-before-completion`. Nhánh `antigravity/hardening-t14-t24` (chưa push), cơ sở `1bc5d4f`, checkout `E:\cungteamanager`.
- Đã hoàn thiện phần code/công cụ/kiểm thử không phụ thuộc credentials thật:
  - Client & Auth (`T17`): global `setUnauthorizedHandler` + deduplication bằng `useRef` (bảo vệ khi `logout()` giữa chừng), fallback `randomId()`, guard `navigator.geolocation`, tab **Tài khoản** cho Chủ quán/Quản lý.
  - Sheets, DO & Quota (`T14`, `T16`, `T24`): cache metadata 15 tab TTL 10 phút, `GET/POST /api/v1/pending` cho Chủ quán giải phóng khóa pending an toàn (tuần tự hóa qua `coordinated.serialize` và mô tả trong OpenAPI), tự tắt thiết bị FCM 404/410, tự dọn `Operations` (30 ngày, giữ marker commit) và `ScheduledJobs` (90 ngày).
  - Ops & Benchmark (`T18`, `T23`, `T24`): `pnpm preflight` / `pnpm preflight --check-live`, cập nhật `docs/DEPLOYMENT.md`; benchmark 90 ngày (15 nhân viên) đạt 9.799 dòng / 123.470 ô (< 1,24% giới hạn 10 triệu ô), ghi tăng thêm 1.530 bytes trong 1 `batchUpdate`, 30 lượt đọc dồn qua 2 cửa sổ chỉ gọi 1 metadata + 2 `batchGet`.
- Kiểm thử cục bộ sau chỉnh sửa cuối (Node 24, pnpm 11.25.0, Chrome `PLAYWRIGHT_CHROMIUM_EXECUTABLE`): `pnpm lint` (60 tệp, 0 lỗi, 0 cảnh báo), `pnpm typecheck`, `pnpm test:coverage` (**55/55** Vitest trên 7 tệp, coverage dòng `apps/api/src` + `packages/contracts/src` đạt **93,24%**), `pnpm build`, `pnpm test:e2e` (**10/10** Playwright), `wrangler dev --local --port 8788/8789 --test-scheduled` (DO API + `/__scheduled` HTTP 200), `pnpm exec wrangler deploy --env production --dry-run` (1004,84 KiB / gzip 180,53 KiB) và `git diff --check` đều đạt.
- Phần còn chờ tài khoản/dịch vụ thật: Firebase project & UID thật (đăng nhập, refresh token, đổi mật khẩu, khóa nhân viên, FCM trên thiết bị thật), Google Drive Shared Drive, Cloudflare Worker/DO & cron production (chỉ triển khai khi được phép), GPS/IPv4 tại cửa hàng, hạn mức đọc/ghi dưới tải thật và chốt chính sách retention dữ liệu nghiệp vụ với chủ quán.

## T03 / T14 / T16 / T19 / T20 / T23 / T24 — Google Sheets và hợp đồng API, 05/12/2026

- Phụ trách Codex Desktop. Nhánh `codex/t20-t24-minimal-storage`, worktree `E:/cungteamanager-t20-t24`. Schema `e1bad7c`, API `653f40d`. Phạm vi `apps/api/src`, `packages/contracts/src/index.ts`, `scripts/sheets*.ts`, `scripts/bootstrap.ts`, `tests` và tài liệu bàn giao.
- Spreadsheet pilot riêng có dữ liệu hư cấu. Đã tạo 15 tab có cột riêng theo nghiệp vụ, giảm từ 598 xuống 159 cột lưới tính trên toàn bộ file. Đã chuyển và đối chiếu sau khi đọc lại 1.014 bản ghi nguồn gồm marker kỹ thuật. Schema cũ vẫn được adapter hỗ trợ. Bản thử 5 tab đã được thay thế. [Google Sheets pilot 15 tab](https://docs.google.com/spreadsheets/d/1I2qDVESIVT9azItaedb6zUjleOcLMmMdm0HIPjwfB_g/edit)
- API Google Sheets thật dùng định danh pilot giả. Đạt ghi sau 429 giả lập, mất phản hồi sau khi batch đã commit, đọc đối soát marker, gọi lặp không nhân bản và đọc lại bằng store mới. Worker/Durable Object demo trên Wrangler local đọc/ghi được và chạy thử scheduled event HTTP 200.
- OpenAPI có schema request và response cho các tuyến chính, bản sao, Excel và các thao tác. API lịch sử hỗ trợ from/to, tối đa 90 ngày mỗi truy vấn, phân trang sau khi lọc và áp dụng quyền hiện có. Chỉ lưu một marker commit đang dùng. Thời hạn giữ dữ liệu nghiệp vụ và idempotency chờ chốt theo nhu cầu cửa hàng.
- Kiểm thử cục bộ đạt lint, typecheck, build, 21 Vitest và 8 Playwright. Coverage dòng API/contracts 71,2%. Còn xác minh Firebase Auth, Worker/DO và cron production, FCM trên thiết bị thật, Drive Shared Drive, GPS/mạng tại cửa hàng và hạn mức dưới tải. Bước tiếp theo là chạy T23 với tài khoản thử chính thức rồi chốt chính sách retention T24.

## T18 / T23 — bảo vệ khôi phục, 05/12/2026

- Phụ trách Codex; nhánh `codex/production-readiness`, checkout `E:\cungteamanager`. Cơ sở `54ffcb6`. Phạm vi: xác thực bản sao lưu trong `apps/api/src/services.ts`, kiểm thử `tests/business.test.ts` và quy ước LF trong `.gitattributes`.
- Production từ chối bản sao thay UID chủ quán đang đăng nhập hoặc có UID Firebase trùng. Kiểm thử API dùng định danh giả: trước sửa chấp nhận UID khác, sau sửa trả 409 và chấp nhận bản sao hợp lệ. Chưa kiểm thử Firebase thật.
- Chưa được coi là sẵn sàng vận hành: cần xác định yêu cầu cửa hàng, cấu hình và xác minh Firebase Auth/Cloudflare Durable Object, Drive, FCM, cron, phục hồi, quota và vận hành với dữ liệu thật. Spreadsheet pilot có dữ liệu giả; không dùng làm dữ liệu vận hành hoặc xóa tùy tiện. Chưa triển khai công khai.
- Chạy tại Windows với Node 24 và pnpm 11.25.0: lint, typecheck, 18 kiểm thử, build và 8 E2E (Chrome) đạt; coverage chưa đo. Gọi `pnpm test:e2e` trực tiếp để tránh Corepack truyền phiên bản pnpm khác cho webServer. Các commit trên nhánh này chưa được đẩy lên GitHub.

## Trạng thái hiện tại — 05/12/2026

- Repository: https://github.com/HungVo03/cung-tea-manager. Checkout Windows: `C:\Users\HUNG VO\Documents\Codex\2026-12-04\ti-p-t-c-ph-t\work\cung-tea-manager-v2`. Đọc `AGENTS.md`, `README.md`, `docs/DEPLOYMENT.md`, `docs/TASKS.md` và code thực tế trước khi sửa. Mỗi nhiệm vụ cần Task ID, người phụ trách và phạm vi file.
- Nhánh `codex/sheets-test-pilot` dựa trên `codex/cung-tea-v2` tại `c7cd165`; kết quả thử và sửa lệnh Node 24 ở `8396433`, tiếp theo là các commit bàn giao. Kiểm tra `git status -sb`, `git log` và remote trước khi tiếp tục; so sánh HEAD cục bộ với nhánh GitHub để xác định các thay đổi đã được chia sẻ.
- Các mục dưới đây là lịch sử theo từng giai đoạn. Khi có khác biệt, dùng mục cập nhật T16/T23 cuối tài liệu và xác minh lại tài nguyên thực tế. Sheet tiến độ riêng: https://docs.google.com/spreadsheets/d/1KuXOHI_IKefyN5k9SwI_XuYphohI4bbjQ0FohKZ3Veo/edit ; không dùng làm database.
- Chạy demo: Node 24, pnpm 11.25.0, `corepack pnpm install --frozen-lockfile`, `corepack pnpm dev`, mở `http://localhost:3000`. Demo độc lập Google/Firebase và lưu `.data/demo.json`; biến và secrets xem `.env.example`. Không ghi khóa, token, mật khẩu vào Git, chat, log hay sheet.
- Database thử nghiệm: https://docs.google.com/spreadsheets/d/1ZSz-nFXmxFrAgfiL7eHHhYZaugFIxNiUE9KnPQ_5tTQ/edit ; project `cung-tea-manager-test`, 23 bảng, hiện có dữ liệu và UID hư cấu từ pilot. Không xóa hay ghi đè dữ liệu khi chưa kiểm tra; bootstrap sẽ dừng nếu bảng cấu hình đã có dữ liệu. Khóa nằm ngoài Git trong `work\private-cung-tea` cùng cấp checkout, quyền Windows giới hạn; môi trường khác cần cấu hình secrets an toàn riêng.
- Điểm vào: `packages/contracts/src` (schema/API contracts), `apps/api/src/api.ts` và `services.ts` (API/nghiệp vụ), `infrastructure/google.ts` (Sheets), `repository.ts` (coordinator), `worker.ts` (Cloudflare Worker/Durable Object), `scripts/sheets.ts` và `scripts/bootstrap.ts`. Không thay đổi hợp đồng API hoặc làm demo phụ thuộc dịch vụ thật khi không cần thiết.
- Sheets thật đã được API Hono đọc/ghi với định danh giả và coordinator cục bộ: idempotency, xung đột version, tranh suất cuối và tạo lại coordinator đạt. Không suy diễn thành kiểm thử Firebase hoặc Durable Object thật. Firebase Auth, Cloudflare DO thật, FCM, Drive backup, Cron, pending và quota còn phải xác minh. Không triển khai công khai hoặc bật dịch vụ trả phí.
- Tại `8396433`: lint, typecheck, build, 17/17 test và 8/8 E2E đạt. Trước đó một E2E lỗi chờ toast nhưng đạt ở lần chạy lại. Harness `.data/sheets-pilot.ts` chỉ có cục bộ, bị Git bỏ qua và yêu cầu database trống; không chạy lại trên sheet đang có dữ liệu. Trên Windows, checkout CRLF từng khiến lint thất bại: giữ LF.
- Bước kế: T17/T23 thiết lập Firebase thử và UID thật; kiểm thử Worker/DO, xác thực vai trò và nhân viên bị khóa; tiếp tục FCM/Drive/Cron nếu có cấu hình. T16 theo dõi pending/quota; T22/T24 cập nhật bàn giao, tiến độ và hợp đồng. Agent khác lấy nhánh `codex/sheets-test-pilot` từ GitHub và kiểm tra commit trước khi làm.

## Lịch sử bàn giao ban đầu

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

## T32 — tích hợp xem thử, 05/12/2026

- Codex đã áp dụng thay đổi giao diện từ nhánh `codex/t32-work-navigation` (mã `a6d0259`, `97ba6fc`) vào checkout `E:\cungteamanager`, nhánh `codex/t28-integrate-agents`; thay đổi tích hợp chưa commit hoặc push. Giữ nguyên thay đổi ca làm đang dở. Phạm vi: `apps/web/src/features/admin.tsx`, `operations.tsx`, `style.css`, `tests/website.spec.ts`, `tests/work-navigation.spec.ts`.
- Server demo checkout chính `http://127.0.0.1:3000/#work/stock` đã hiển thị ba mục và bộ lọc Hôm nay/Tùy chỉnh. Typecheck, Biome các tệp liên quan và Playwright điều hướng/bộ lọc đạt. Cổng 3104 thuộc worktree T31 riêng; chưa thay đổi server đó. Chưa kiểm tra điện thoại thật; bước tiếp theo rà soát, tích hợp cùng phần ca làm và commit theo phạm vi.
- T32 tiếp tục: căn ô chọn báo cáo/ngày cùng hàng tiêu đề trên mobile; Biome đạt, kiểm tra trình duyệt 360/390 px cùng hàng và không tràn ngang. Đã áp dụng vào demo cổng 3000, thay đổi chưa commit/push.
- T32 tiếp tục: bốn ô trạng thái lọc danh sách, bấm lại bỏ lọc; bộ lọc tình trạng đồng bộ với Tùy chỉnh và báo khi không có kết quả. Playwright và Biome đạt; xác minh trực tiếp cổng 3000. Thay đổi chưa commit/push.

## T33 — Phân màu thông báo, 05/12/2026

- Phụ trách Codex; đã chạy demo, cần rà soát và commit. Checkout `E:\cungteamanager`, nhánh `codex/t28-integrate-agents`; chưa commit/push. Phạm vi `apps/web/src/main.tsx`, `apps/web/src/lib/notifications.ts`, `apps/web/src/style.css`, `tests/notifications.test.ts`; giữ thay đổi đang có.
- Phân loại theo tiêu đề/trang vì dữ liệu chưa có trường loại; gắn màu và nhãn Nguyên liệu, Checklist, Ca làm, Chấm công, Tiền lương, Khác, tách trạng thái chưa đọc. Nội dung tùy ý có thể phân loại chưa chính xác khi trùng từ khóa.
- 8 Vitest, typecheck, build, Biome đạt; đã xem popup demo với 3 loại. Cần kiểm tra điện thoại thật và rà soát thay đổi trước khi commit.

## T35 — Tích hợp giao diện lịch tuần Ca làm, 05/12/2026

- Phụ trách: Codex; trạng thái: đã tích hợp để xem demo, còn kiểm tra điện thoại thật và rà soát trước commit. Checkout `E:\cungteamanager`, nhánh `codex/t28-integrate-agents`, HEAD `c65994d`; thay đổi chưa commit/push. Nguồn worktree `E:\cungteamanager-t34`, nhánh `codex/t34-shift-ui`.
- Phạm vi: `apps/web/src/features/operations.tsx`, `apps/web/src/style.css`, `tests/website.spec.ts`, `tests/shift-week.spec.ts`; đã giữ các thay đổi khác đang có. Giao diện nhân viên hiển thị lịch dọc, dải ngày, hai chế độ ngày/tuần và xác nhận hủy, giữ nguyên nghiệp vụ.
- Demo `http://127.0.0.1:3000/#shifts`: đăng nhập vai trò Nhân viên, xem tại 390×844 có 7 ngày, 7 ca, không tràn ngang. Typecheck và lint đạt; 5 Playwright liên quan đạt trên server 3116 với dữ liệu thử riêng. Chưa kiểm tra điện thoại thật, chưa commit hoặc push. Tiếp theo: thử điện thoại, rà soát thay đổi và commit theo phạm vi.

## T41 — Đồng bộ Admin Mobile theo Figma, 07/12/2026

- Codex đã triển khai bốn màn trong node `49:4812`, khu vực «V6 · 01 · Vận hành mỗi ngày» của file Admin Mobile V5. Worktree `E:/cungteamanager-t41`, nhánh `codex/t41-admin-mobile-v5`, commit giao diện `c4d068e` dựa trên `f3f9b0f`. Nhánh nguồn cục bộ, chưa push. Kết quả tích hợp ghi bên dưới.
- Tổng quan có chỉ số và thao tác nhanh. Ca làm chọn ngày trong tuần và thu gọn thao tác phụ trên thẻ ca. Yêu cầu lọc theo loại và phân biệt mục chờ duyệt với lịch sử. Cấu hình có thanh lưu cố định và lưu qua API hiện có. Phạm vi gồm `apps/web/src/{main.tsx,admin-mobile.css,features/{dashboard,operations,admin}.tsx}` và `tests/{admin-mobile-v3,admin-mobile-v5,website}.spec.ts`.
- Build, lint, typecheck, 103 Vitest và 42 Playwright đạt. Chromium đã kiểm tra cả bốn màn tại 360, 390 và 430 px, gồm vị trí thanh Lưu và tràn ngang. Demo dữ liệu hư cấu tại `http://127.0.0.1:3041/#overview`. Bảng theo dõi đã ghi T41 ở «Danh sách việc» và «Ghi chú».
- Lịch Admin mobile bắt đầu vào thứ Hai.

### T41 — Tích hợp vào checkout chính, 07/12/2026

- Codex đã tích hợp T41 vào `E:/cungteamanager` trên `codex/t28-integrate-agents` tại `c65994d`. Tám tệp mã và kiểm thử khớp commit nguồn `c4d068e`. Đã đối chiếu nội dung 31 tệp có thay đổi ngoài phạm vi tích hợp. Phần tích hợp đang ở working tree, chưa commit hoặc push.
- Demo chính `http://127.0.0.1:3000/#overview` đã phục vụ bản T41. Chromium kiểm tra cả bốn màn ở 360, 390 và 430 px. Build, lint, typecheck, 103 Vitest và 42 Playwright đạt trên checkout chính. Playwright dùng cổng 3100 và tệp dữ liệu riêng.
- Tiếp theo là thử trên điện thoại thật. Ba trường cấu hình giờ mở cửa, giờ đóng cửa và ngày bắt đầu tuần cần hỗ trợ từ hợp đồng dữ liệu.
# T91 — Giao diện quản trị và kho (đã kiểm tra local)

- Phụ trách: Codex. Nhánh `codex/t67-v25-ui-flows`, chưa commit hoặc push; không deploy.
- Đã bổ sung thẻ thông tin quản lý, nhóm lối tắt, mở công thức từ từng thành phẩm và xem quy đổi khi nhập nguyên liệu. Giữ luồng chứng từ kho hiện tại.
- Thêm biểu mẫu tạo thành phẩm kèm công thức và giá vốn dự kiến; nguyên liệu có quy đổi, tồn đầu và giá nhập, lưu qua chứng từ kho. API `catalog-create` lưu gộp, không đổi schema DB. Sửa công thức thành phẩm hiện có thực hiện bằng nút riêng trong mục Thành phẩm.
- Kiểm tra: Vitest `catalog-create.test.ts` 1/1; Playwright `stock-forms-local.spec.ts` 2/2 (có tạo dữ liệu demo); TypeScript và build đạt. Đã xem trang Thêm trên trình duyệt; chưa kiểm tra giao diện dark mode, thiết bị thật hoặc Google Sheets production. Bảng theo dõi chưa cập nhật; tiếp theo rà soát phần còn lại và tích hợp khi phù hợp.

## T93 — Làm lại thành phẩm theo mẫu, 12/12/2026

- Codex phụ trách; worktree `E:/cungteamanager/.worktrees/v25-ui`, nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`; chưa commit, push hoặc deploy. Bảng theo dõi chưa cập nhật.
- Làm lại danh mục thành phẩm theo ảnh, thêm tìm kiếm và bộ lọc, nấu mẻ tại từng thành phẩm, thu gọn phần tồn theo mẻ và lịch sử. Phạm vi: `stock-page.tsx`, `production-page.tsx`, `style.css`, `tests/stock-forms-local.spec.ts`.
- TypeScript đạt; Playwright mục tiêu 1/1 đạt, kiểm tra lọc, mở hộp thoại nấu và tab theo dõi; đã xem giao diện demo trên trình duyệt. Không xác nhận tạo mẻ và không sửa backend/database.

## T94 — Giao diện nguyên liệu theo mẫu, 12/12/2026

- Codex phụ trách; worktree `E:/cungteamanager/.worktrees/v25-ui`, nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`; chưa commit, push hoặc deploy. Bảng theo dõi chưa cập nhật.
- Chỉnh danh sách nguyên liệu: tìm kiếm, lọc trạng thái và nhóm, thẻ tồn, giá nhập, nhà cung cấp và giá vốn; giữ thao tác nhập kho, thêm, sửa, điều chỉnh tồn. Phạm vi: `stock-page.tsx`, `style.css`, `tests/stock-forms-local.spec.ts`.
- Playwright mục tiêu 1/1 đạt, mở các hộp thoại và lọc; đã bấm lọc nhóm trên trình duyệt demo. Không ghi giao dịch; không sửa backend/database.

## T95 — Tổng quan kho theo mẫu, 12/12/2026

- Codex phụ trách; worktree `E:/cungteamanager/.worktrees/v25-ui`, nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`; chưa commit, push hoặc deploy. Bảng theo dõi chưa cập nhật.
- Điều chỉnh thẻ trạng thái, bố cục kiểm kê và lối vào hao hụt/lịch sử; giữ dữ liệu và thao tác hiện tại. Phạm vi: `stock-page.tsx`, `style.css`, `tests/stock-forms-local.spec.ts`.
- TypeScript đạt; Playwright mục tiêu 1/1 đạt, kiểm tra mở cấu hình, lịch sử, hao hụt; đã xem giao diện trên trình duyệt local. Không thay đổi backend/database và không tạo giao dịch.

### T96 — Giao diện theo dõi checklist admin

- Phụ trách: Codex. Trạng thái: đã chỉnh và kiểm tra local; chưa deploy, chưa push. Nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec` (thay đổi chưa commit).
- Phạm vi: `apps/web/src/features/admin.tsx`, `apps/web/src/style.css`, `tests/stock-forms-local.spec.ts`. Bổ sung tổng tiến độ theo ngày, thẻ ca và giữ chức năng duyệt hiện có. Không thay đổi BE/DB.
- Kiểm tra: TypeScript `pnpm exec tsc --noEmit` đạt; Playwright test theo dõi checklist 1/1 đạt; đã thử chuyển tab trên trình duyệt local. Nút nhắc nhở theo ảnh chưa triển khai; dữ liệu local không có kết quả chờ duyệt để thử thao tác duyệt.
- Bảng theo dõi chưa cập nhật trong lượt này. Tiếp theo: kiểm tra nhắc nhở và luồng duyệt với dữ liệu demo phù hợp nếu cần.

### T97 — Giao diện sửa mẫu checklist

- Phụ trách: Codex. Đã chỉnh local; chưa commit, push hoặc deploy. Nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`.
- Phạm vi: `apps/web/src/features/admin.tsx`, `apps/web/src/style.css`, `tests/stock-forms-local.spec.ts`; bố cục thông tin, quy tắc và danh sách công việc; giữ logic và API hiện có.
- Kiểm tra: TypeScript đạt; Playwright kiểm tra mở hộp thoại, thêm/xóa dòng nháp và hủy đạt 1/1; đã thử thêm/xóa dòng nháp trên trình duyệt. Chưa thử lưu thay đổi dữ liệu; bảng theo dõi chưa cập nhật.

### T102 — Nhắc nhân viên checklist và kiểm kê đầu ca

- Phụ trách: Codex. Trạng thái: hoàn thành trên local, chưa deploy.
- Nhánh: `codex/t67-v25-ui-flows`; HEAD `9c1c6ec`, thay đổi chưa commit/push. Giữ nguyên các thay đổi đang có trong worktree.
- Phạm vi: `apps/web/src/features/admin.tsx`, `apps/web/src/features/stock-page.tsx`, `apps/api/src/services.ts`, `packages/contracts/src/index.ts`, `tests/reminders.test.ts`.
- Nhắc theo ca, chỉ gửi tới nhân viên đang hoạt động có đăng ký ca CONFIRMED; phân quyền theo checklist/kiểm kê. Dùng hệ thống thông báo và hàng đợi push hiện có.
- Kiểm tra: `pnpm exec vitest run tests/reminders.test.ts` (1/1), `pnpm exec tsc --noEmit` (đạt); bấm cả hai nút trên demo local, giao diện xác nhận gửi thành công. Chưa kiểm tra push trên thiết bị thực.
- Bảng theo dõi chưa cập nhật; bước tiếp theo kiểm tra trên thiết bị thực khi cần và đồng bộ tracker. Không triển khai production.

### T103 — Thông báo thao tác và âm thanh đẩy

- Phụ trách: Codex; hoàn thành phần web trên local, chưa deploy. Nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`, chưa commit/push.
- Phạm vi: `apps/web/src/main.tsx`, `components/lucian.tsx`, `components/brand-sound-card.tsx`, `style.css`, `lib/operation-message.ts`, `tests/operation-message.test.ts`.
- Thông báo thao tác ở đầu màn hình; nội dung theo tài nguyên/trạng thái, giải trình có tên và ngày ca. Thiết lập ghi rõ chuông thương hiệu chỉ áp dụng khi app mở.
- Kiểm tra: TypeScript, Vitest thông báo và âm thanh; bấm thử gửi nhắc kiểm kê trên trình duyệt demo. Chưa kiểm tra push và âm thanh trên điện thoại thực.
- Giới hạn: Web Push không hỗ trợ chỉ định âm thanh tùy chỉnh khi app đóng/thiết bị khóa; cần ứng dụng native để thực hiện yêu cầu này. Bảng theo dõi chưa cập nhật.

### T104 — Hiển thị và đối soát kiểm kê đầu ca

- Phụ trách: Codex; local, chưa deploy. Nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`, chưa commit/push.
- Phạm vi: `apps/web/src/features/stock-page.tsx`, `operations.tsx`, `style.css`, `tests/stock-forms-local.spec.ts`.
- Quản lý xem danh sách đang cấu hình, tồn hiện tại và báo cáo theo ngày/ca; số đếm hiển thị riêng với tồn. Nhân viên được hướng dẫn nhập số thực tế và hoàn tất gửi. Tồn chỉ thay đổi sau duyệt như nghiệp vụ sẵn có. Bộ đếm chờ duyệt theo bộ lọc ngày/ca.
- Kiểm tra: `pnpm exec tsc --noEmit`, `pnpm exec vitest run tests/inventory-stocktake.test.ts` (2/2), Playwright mục kiểm kê (1/1; giả lập ca được xếp cho nhân viên vì tài khoản demo không có ca hôm nay); kiểm tra danh sách quản lý trên browser local. Chưa thử luồng đầy đủ trên điện thoại thực.
- Bảng theo dõi chưa cập nhật; dữ liệu danh sách hiện tại áp dụng báo cáo mới, các báo cáo đã gửi giữ danh sách và số đếm tại thời điểm gửi.

### T105 — Làm mới báo cáo kiểm kê trên trang quản lý

- Phụ trách: Codex; local, chưa deploy, commit hoặc push; nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`.
- Phạm vi: `apps/web/src/main.tsx`, `apps/web/src/features/stock-page.tsx`, `tests/inventory-stocktake.test.ts`. Trang tổng quan kho tự làm mới 5 giây khi đang mở và có nút Làm mới; báo cáo chỉ xuất hiện sau khi nhân viên gửi toàn bộ, tồn cập nhật sau quản lý duyệt.
- Kiểm tra: TypeScript đạt; Vitest kiểm kê 2/2 đạt, bao gồm dữ liệu báo cáo trong workspace quản lý; đã xem nút Làm mới trên browser local. Playwright không hoàn thành; chưa thử gửi thực tế giữa hai thiết bị. Bảng theo dõi chưa cập nhật.

### T106 — Gửi kiểm kê từng mặt hàng

- Codex phụ trách; local, chưa commit/push/deploy; nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`. Bảng theo dõi chưa cập nhật.
- Phạm vi: `packages/contracts/src/index.ts`, `apps/api/src/inventory-v25.ts`, `apps/web/src/features/operations.tsx`, `stock-page.tsx`, các kiểm thử kiểm kê. Mỗi số lượng được gửi riêng, quản lý duyệt các dòng đã nhận; dòng đã duyệt không bị ghi đè khi gửi tiếp. Nút nhắc giải thích cần chọn ca.
- Kiểm tra: Vitest kiểm kê 3/3, TypeScript đạt; Playwright kiểm tra giao diện gửi một dòng (mock lỗi API để không ghi dữ liệu), API test xác nhận gửi, duyệt, gửi tiếp. Chưa kiểm tra giữa hai thiết bị thực.

### T107 — Mặc định nhắc ca đang diễn ra

- Codex phụ trách; local, chưa commit/push/deploy; nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`. Bảng theo dõi chưa cập nhật.
- Phạm vi: `apps/web/src/features/stock-page.tsx`, `apps/web/src/lib/current-shift.ts`, `tests/current-shift.test.ts`. Khi lọc tất cả ca, nhắc ca duy nhất đang diễn ra; ca được chọn thủ công được ưu tiên. Không tự chọn khi không có ca hoặc nhiều ca trùng giờ.
- Kiểm tra: Vitest chọn ca và nhắc nhân viên 2/2 đạt; TypeScript đạt. Chưa gửi thông báo thực tế trong lượt này.

### T108 — Giao diện kiểm kê và cấu hình danh sách

- Codex phụ trách; local, chưa commit/push/deploy; nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`. Bảng theo dõi chưa cập nhật.
- Phạm vi: `stock-page.tsx`, `stock-count-config.tsx`, `style.css`. Cập nhật bố cục kiểm kê và hộp cấu hình theo ảnh; giữ danh sách mặt hàng và luồng gửi từng món đã yêu cầu. Biểu tượng dùng icon sẵn có thay cho minh họa riêng từng nguyên liệu.
- Kiểm tra: TypeScript đạt; Vitest kiểm kê/chọn ca 4/4; Playwright mở cấu hình, lịch sử và hao hụt 1/1; đã xem trang kho local. Chưa kiểm tra thiết bị thật.

### T109 — Khôi phục gửi toàn bộ báo cáo kiểm kê

- Codex phụ trách; local, chưa commit/push/deploy; nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`. Bảng theo dõi chưa cập nhật.
- Phạm vi: `operations.tsx`, `stock-page.tsx`, `inventory-v25.ts`, contracts và kiểm thử kiểm kê. Thay T106: nhân viên kiểm đủ rồi gửi một báo cáo; quản lý duyệt và có thể sửa số lượng; giữ tùy chọn lưu nháp. Dòng cũ đã xử lý được bảo vệ khỏi ghi đè.
- Kiểm tra: TypeScript đạt; Vitest kiểm kê 2/2; Playwright xác nhận nhập từng món không gửi và nút gửi chỉ mở khi kiểm đủ, payload đủ hai món giả lập (API trả lỗi giả lập); chưa thử giữa hai thiết bị thực.

### T110 — Chỉnh giao diện biểu mẫu kho

- Phụ trách: Codex. Trạng thái: chỉnh sửa local; chưa deploy, chưa push. Nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec` (thay đổi chưa commit).
- Phạm vi: `apps/web/src/features/stock-page.tsx`, `apps/web/src/style.css`. Sắp xếp biểu mẫu nguyên liệu và thành phẩm theo mẫu, giữ xử lý lưu và tính toán hiện có.
- Kiểm tra: `pnpm exec tsc --noEmit` đạt; kiểm tra trình duyệt biểu mẫu đang thực hiện. Chưa kiểm tra trên điện thoại thực.
- Theo dõi: chưa cập nhật bảng theo dõi; tiếp tục kiểm tra giao diện và luồng nhập liệu trên local.
- Bổ sung kết quả: `pnpm build` đạt. Playwright kiểm tra công thức không đạt vì môi trường thử nghiệm có 0 thành phẩm, dừng trước khi mở biểu mẫu; chưa xác nhận trực quan hoặc thao tác lưu hai biểu mẫu.

### T111 — Bổ sung giao diện đơn vị nguyên liệu

- Phụ trách: Codex; local, chưa deploy, chưa push; nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`, thay đổi chưa commit.
- Phạm vi: `apps/web/src/features/stock-page.tsx`, `apps/web/src/style.css`; bổ sung gợi ý đơn vị, nhãn và khối tính toán theo ảnh. Hệ số tiếp tục tính theo đơn vị cơ sở.
- Kiểm tra: `pnpm exec tsc --noEmit` đạt. Chưa kiểm tra trực quan trình duyệt hoặc trên điện thoại; cần kiểm tra tiếp luồng lưu và đối chiếu ảnh. Chưa cập nhật bảng theo dõi.

### T112 — Đối chiếu lại biểu mẫu nguyên liệu

- Phụ trách Codex; local, chưa deploy/push; nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`, chưa commit.
- File: `apps/web/src/features/stock-page.tsx`, `apps/web/src/features/stock-item-dialog.css`, `apps/web/src/style.css`. Bố cục hai cột, đầu biểu mẫu và đơn vị định lượng.
- Kiểm tra: mở biểu mẫu trực tiếp tại local và đối chiếu bố cục; chưa thử lưu dữ liệu hoặc kiểm tra trên điện thoại thực. Bảng theo dõi chưa cập nhật.

### T113 — Đồng bộ nhãn trường nguyên liệu

- Phụ trách Codex; nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`, chưa commit/push/deploy. Chỉnh nhãn số lượng tồn kho đúng ảnh mẫu trong `apps/web/src/features/stock-page.tsx`; các nhãn còn lại đã đối chiếu.
- Kiểm tra: `pnpm exec tsc --noEmit` đạt. Bảng theo dõi chưa cập nhật.

### T114 — Rút gọn tạo thành phẩm (Codex, 12/12/2026)

- Trạng thái: hoàn thành local; nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`, thay đổi chưa commit/push; không deploy production.
- Phạm vi: biểu mẫu tạo thành phẩm trong `apps/web/src/features/stock-page.tsx`, kiểm thử `tests/catalog-create.test.ts`. Tên, số lượng đầu ra công thức, đơn vị và nguyên liệu; mặc định một đơn vị, bật tùy chọn mẻ nhiều thành phẩm để đổi sản lượng. Dùng giá trị mặc định cho các trường kho khác.
- Kiểm tra: TypeScript web đạt; Vitest catalog-create đạt, gồm sản lượng 5 can; kiểm tra hiển thị biểu mẫu trên local. Chưa kiểm tra lưu thông qua giao diện và thiết bị thật. Bảng theo dõi chưa cập nhật.

### T115 — Sản lượng thành phẩm theo mẻ (Codex, 12/12/2026)

- Hoàn thành local; nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`, chưa commit/push; không deploy production.
- `apps/web/src/features/stock-page.tsx`, `apps/web/src/features/production-page.tsx`: hiển thị rõ số thành phẩm từ 1 mẻ trong tạo và sửa công thức; nấu mẻ hiển thị định mức và cập nhật lại sản lượng khi thay đổi số mẻ.
- Kiểm thử `tests/prepared-batch-local.spec.ts` trên server demo riêng: tạo 5 can/mẻ, nấu 2 mẻ, kiểm tra 10 can và 4 kg nguyên liệu: đạt. Vitest catalog-create và production-cogs: 3 test đạt; TypeScript web đạt. Chưa kiểm tra trên thiết bị thật. Bảng theo dõi chưa cập nhật.

### T116 — Chỉ hiện báo cáo kiểm kê nhân viên theo ngày (Codex, 12/12/2026)

- Hoàn thành local; nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`, chưa commit/push; không deploy production.
- `apps/web/src/features/stock-page.tsx`: bỏ danh mục cấu hình khỏi khu báo cáo, giữ bộ lọc ngày/ca, chỉ hiện báo cáo nhân viên đã gửi, loại báo cáo tổng hợp hệ thống; không có báo cáo thì để trống. Giữ chức năng cấu hình và duyệt.
- Kiểm tra: TypeScript web đạt; Playwright `tests/stock-reports-day.spec.ts` đạt trên local với báo cáo ngày chọn, ngày khác, nháp và bản ghi hệ thống. Cập nhật kỳ vọng trong `tests/stock-forms-local.spec.ts`; chưa chạy toàn bộ bộ kiểm thử đó. Bảng theo dõi chưa cập nhật.

### T117 — Giao diện báo cáo kiểm kê (Codex, 12/12/2026)

- Hoàn thành local; nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`, chưa commit/push; không deploy production.
- Phạm vi: `apps/web/src/features/stock-page.tsx`, `stock-item-dialog.css`, `tests/stock-reports-day.spec.ts`. Thẻ báo cáo hiển thị nhân viên, ca, giờ gửi nếu có, trạng thái, bảng số lượng, xem chi tiết và nút duyệt. Giữ lọc ngày và trạng thái trống.
- TypeScript web đạt; Playwright kiểm tra báo cáo theo ngày, cột, chi tiết và nút duyệt đạt trên local. Chưa kiểm tra thao tác duyệt thực tế hoặc thiết bị thật. Bảng theo dõi chưa cập nhật.

### T118 — Điều chỉnh số lượng trước duyệt kiểm kê (Codex, 12/12/2026)

- Hoàn thành local; nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`, chưa commit/push; không deploy production.
- Làm rõ nút điều chỉnh và duyệt, số nhân viên báo, ô số lượng quản lý xác nhận và lý do bắt buộc khi sửa; giữ nguyên đối soát phiên bản và cập nhật tồn khi duyệt. File `stock-page.tsx`, `stock-review-v25.tsx`, `tests/stock-reports-day.spec.ts`.
- Playwright local: sửa 2 thành 3, yêu cầu lý do và kiểm tra dữ liệu gửi đạt (API duyệt được giả lập); Vitest `inventory-stocktake.test.ts`: 2 test đạt, xác minh cập nhật tồn và lưu số nhân viên báo. TypeScript web đạt. Bảng theo dõi chưa cập nhật.

### T119 — Sửa số lượng ngay trên báo cáo (Codex, 12/12/2026)

- Hoàn thành local; nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`, chưa commit/push; không deploy production.
- `stock-page.tsx`, `stock-item-dialog.css`: số lượng quản lý xác nhận được sửa trực tiếp trên thẻ cho mọi dòng chờ duyệt; giữ số nhân viên báo, lý do khi sửa và đối soát phát sinh; duyệt toàn báo cáo. Yêu cầu kiểm kê lại vẫn có trong hộp thoại.
- TypeScript web đạt; Playwright local sửa ngay trên thẻ và xác nhận dữ liệu gửi đạt (API duyệt giả lập); Vitest inventory-stocktake 2 test đạt, xác minh backend ghi nhận tồn khi duyệt. Lần chạy đầu bị timeout lúc tải trang, chạy lại đạt. Bảng theo dõi chưa cập nhật.

### T120 — Chuẩn bị phát hành V2.5 và giữ sửa lỗi chấm công (Codex, 12/12/2026)

- Đang thực hiện; nhánh `codex/t67-v25-ui-flows`, HEAD `9c1c6ec`, thay đổi chưa commit/push; production chưa triển khai. Tracker chưa cập nhật.
- Đã tích hợp thay đổi T87 đang chạy production từ worktree `t87` vào `services.ts`, contracts, màn chấm công và kiểm thử; giữ nguyên các chức năng duyệt giờ V2.5. Chưa thay đổi worktree T87.
- Vitest 249/249 và typecheck đạt sau tích hợp; build đạt trước tích hợp; lint thất bại 53 lỗi và 14 cảnh báo. Cần chạy lại build và nghiệm thu tích hợp.
- Chặn phát hành: production hiện là Cloudflare `e59d3bcd-6e6e-4683-a25a-7dab1510b184`, database V4 còn thiếu cột V2.5 (đối chiếu header Ingredients). Cần sao lưu, thử nâng cấp trên bản sao thực tế, đối soát dữ liệu và có quy trình ngừng ghi trước khi nâng cấp schema production; không triển khai mù hoặc đẩy main khi chưa hoàn tất.
- Bổ sung: build đạt sau tích hợp; Playwright `t87-attendance.spec.ts` thất bại do timeout 30 giây, chưa xác nhận được luồng qua giao diện. Môi trường shell thiếu các biến kết nối Sheets nên chưa chạy kiểm tra migration qua script.

### T121 — Sao lưu và kiểm tra chuẩn bị phát hành (Codex, 12/12/2026)
- Phạm vi: ứng dụng V2.5, tích hợp T87, kiểm tra schema. Nhánh `codex/t67-v25-ui-flows`; chưa triển khai production; tracker chưa cập nhật.
- Bản sao lưu Google Sheets `1UPyYDhMkHDdFVqV6L2dUnxrxrF5rxpV0G3hoKpJZzKY`; bản thử `1JqiMaADKaAI5KyQcBo1MzpwpJeIH1_hXiQNTq07Sak0`. Bản thử đã bổ sung cột và 5 bảng: kiểm tra 28/28 header, đối chiếu toàn bộ vùng dữ liệu gốc 23/23 bảng với bản sao lưu; chưa kiểm chứng đọc/ghi từ ứng dụng bằng service account. Sao lưu là ảnh chụp lúc tạo, cần sao lưu lại khi dừng ghi trước cutover.
- Sửa hiển thị nút chủ quán điều chỉnh giờ trên giao diện mới, bảng báo cáo kiểm kê có ngữ nghĩa HTML phù hợp; formatter và lint đạt (14 cảnh báo). Typecheck và 249/249 Vitest đạt; Playwright báo thành công 2/2 luồng T87 và kiểm kê.
- Còn chặn: thiếu biến kết nối Sheets của service account trong shell để thử adapter đọc/ghi bản sao; cần thử trên bản sao, xác minh đóng băng và backup lại trước nâng cấp production. Chưa merge/push main, chưa deploy production.

### T122 — Kiểm tra Sheets thật trên bản sao (Codex, 12/12/2026)
- Bản thử `1JqiMaADKaAI5KyQcBo1MzpwpJeIH1_hXiQNTq07Sak0`: adapter đọc 28 nhóm, ghi/đọc nguyên liệu, chứng từ, sổ kho, kỳ lương và cột thưởng/khấu trừ; đối chiếu toàn vẹn 28 nhóm đạt. Dữ liệu thử chỉ có trên bản sao.
- Sửa biểu thức `fields` thiếu ngoặc gây HTTP 400 khi ghi thêm dòng, bổ sung test; sửa audit so sánh tập ID thay vì thứ tự ca và bổ sung test. Vitest mục tiêu 31/31, typecheck và lint các tệp sửa đạt; dry-run worker bảo trì đạt.
- Production chưa chuyển đổi; kế tiếp tạm dừng API/cron, xác minh ngừng ghi, sao lưu mới, nâng cấp schema, kiểm tra và triển khai. Bản sao lưu trước bảo trì `1UPyYDhMkHDdFVqV6L2dUnxrxrF5rxpV0G3hoKpJZzKY` là ảnh chụp cũ, cần tạo bản mới.
# T123 — Triển khai V2.5 production (2026-12-12)

- Phụ trách: Codex. Trạng thái: đã triển khai; nhánh `codex/t67-v25-ui-flows`, commit ứng dụng `679ca183` đã cập nhật `origin/main`.
- Sao lưu Sheets production sau khi bật bảo trì: `1HhaWqkTvemsxOvM-ohbjit9HE2F7kV9KtiZSdRKuy9E`. Đã thử nâng cấp trên bản sao và kiểm tra 28 bảng, 824 bản ghi; sau đó thêm cột và 5 bảng vào production, kiểm tra toàn vẹn lại thành công.
- Worker production version `ecaf1c67-e1ff-4983-857f-f7b471d8e2bb`; bảo trì đã kết thúc. Kiểm tra `/`, `/api/v1/config`, `/api/v1/openapi.json` trả 200; `/api/v1/workspace` chưa đăng nhập trả 401.
- Đã kiểm tra các thay đổi Sheets và migration bằng 31 kiểm thử mục tiêu; bộ kiểm thử trước đó 249/249, typecheck và build đạt. Hai luồng trình duyệt được báo đạt; chưa xác minh thao tác thực tế có đăng nhập hoặc thông báo đẩy trên điện thoại.
- Tiếp theo: xác minh các nghiệp vụ thật bằng tài khoản phù hợp, đặc biệt kiểm kê, duyệt, bảng lương và thông báo đẩy trên điện thoại; theo dõi vận hành sau triển khai.

## T125 — Xóa nhân viên và sửa kiểm kê mobile (12/12/2026)

- Phụ trách Codex. Worktree `C:/Users/HUNG VO/.codex/worktrees/t124-employee-delete/cungteamanager`, nhánh `codex/t124-employee-delete`. Chưa triển khai production.
- Thêm xóa mềm giữ lịch sử, xóa vĩnh viễn tài khoản và lịch sử cá nhân, giới hạn chủ quán và yêu cầu xác nhận. Giữ giao dịch kho chung, ẩn danh người thực hiện. Các bản sao lưu và lịch sử phiên bản Google Sheets trước đó không bị xóa. Cải thiện bố cục hướng dẫn kiểm kê trên mobile.
- Kiểm thử đã chạy trước bổ sung kiểm tra kho: 254/254 Vitest, typecheck, build và Wrangler dry-run đạt; 4/4 Playwright mobile đạt sau khi chạy lại riêng (lần đầu một test timeout khi chạy đồng thời với toàn bộ Vitest). Các test API, Drive, R2 và duyệt kiểm kê sau xóa đã chạy mục tiêu và đạt.
- Quyền production `firebaseauth.users.delete` chưa cấp cho tài khoản dịch vụ Worker. Nếu Firebase hoặc lưu trữ lỗi giữa các bước, có thể cần thao tác lại; các bước xóa được thiết kế để thử lại. Chưa xác minh xóa tài khoản Firebase thật và Sheets thật trên bản sao.
- Kế tiếp: xác nhận và cấp đúng quyền còn thiếu, kiểm tra lại, triển khai Worker, smoke test, xác minh nghiệp vụ với dữ liệu thử phù hợp; cập nhật bảng theo dõi.


### T126 — Cập nhật giao diện mẫu kiểm kê (13/12/2026)
- Codex; hoàn thành local trên nhánh `codex/t126-stocktake-templates`, chưa push hoặc triển khai.
- Cập nhật hộp thoại theo ảnh: tìm kiếm, chọn tất cả, bỏ chọn, đếm nguyên liệu và bố cục tương thích điện thoại. Giữ thao tác sửa/xóa và quy tắc giờ mở.
- Kiểm tra: TypeScript, Vite build và Playwright stock-templates (1/1) đạt. Cần người dùng xem lại giao diện local.

### T126 — Danh sách mẫu kiểm kê cho nhân viên (13/12/2026)
- Codex; hoàn thành local trên nhánh `codex/t126-stocktake-templates`, chưa push hoặc triển khai.
- Hiển thị tất cả mẫu, giờ mở và trạng thái; bấm mở/đóng danh sách nguyên liệu, xác nhận khi có dữ liệu chưa lưu. Giữ chặn kiểm trước giờ.
- Kiểm tra: TypeScript, Vite build và Playwright stock-templates (1/1) đạt; cần người dùng xem lại bản local.

### T126 — Đối chiếu báo cáo quản lý và nhân viên (13/12/2026)
- Codex; hoàn thành local trên nhánh `codex/t126-stocktake-templates`, chưa push hoặc triển khai.
- Báo cáo hiển thị đủ nguyên liệu, giữ báo cáo đang chờ kiểm lại trên màn hình quản lý; phía nhân viên phân biệt nháp, chờ duyệt, kiểm lại, đã duyệt và số lượng quản lý xác nhận. Thông báo nêu tên mẫu; nút kiểm lại mở đúng thao tác. Chỉnh hàng mẫu và các nút sửa/xóa gọn trên điện thoại.
- Kiểm thử: TypeScript, Vite build, Vitest mẫu kiểm kê 3/3 và Playwright 1/1 đối chiếu số lượng, gửi, yêu cầu kiểm lại, gửi lại và duyệt; chưa kiểm thử dữ liệu thật hoặc production.

### T126 — Tách báo cáo theo mẫu tại admin (13/12/2026)
- Codex; hoàn thành local trên nhánh `codex/t126-stocktake-templates`, chưa push hoặc triển khai.
- Nhóm báo cáo theo ID mẫu, hiển thị số báo cáo/chờ duyệt và nhóm rỗng; giữ báo cáo mẫu đã xóa và báo cáo cũ không theo mẫu.
- Kiểm tra: TypeScript, Vite build và Playwright 1/1 (nhóm mẫu, kiểm lại và duyệt) đạt; cần người dùng xem bản local.

### T126 — Giao diện trang Kho theo ảnh (13/12/2026)
- Codex; hoàn thành local trên nhánh `codex/t126-stocktake-templates`, chưa push hoặc triển khai.
- Tách khối thiết lập kiểm kê và báo cáo; chỉnh nhóm mẫu, danh sách nguyên liệu, nút chi tiết và khối gửi nhắc theo ảnh, có bố cục điện thoại.
- Kiểm tra TypeScript và Playwright 1/1 luồng báo cáo, yêu cầu kiểm lại và duyệt đạt; cần người dùng xem bản local.

### T126 — Ẩn báo cáo không theo mẫu tại admin (13/12/2026)
- Codex; hoàn thành local trên `codex/t126-stocktake-templates`, chưa push hoặc triển khai. Chỉ hiển thị báo cáo có mẫu và số chờ duyệt tương ứng; dữ liệu cũ không bị xóa, kể cả báo cáo chưa duyệt.
- Kiểm tra TypeScript và Playwright luồng báo cáo theo mẫu 1/1 đạt.

### T126 — Sửa bố cục xác nhận kiểm kê trên điện thoại (13/12/2026)
- Codex; hoàn thành local trên nhánh `codex/t126-stocktake-templates`, chưa push hoặc triển khai. Đưa ô xác nhận xuống dòng riêng, thể hiện rõ tồn khi đếm và số nhân viên báo.
- Kiểm tra TypeScript, Vite build, Playwright 1/1 với phép đo vị trí tại 390px và kiểm tra ảnh thực tế; chưa kiểm tra trên thiết bị vật lý.

### T126 — Thu gọn tổng quan kho trên điện thoại (13/12/2026)
- Codex; hoàn thành local trên `codex/t126-stocktake-templates`, chưa push hoặc triển khai. Thu gọn thẻ thống kê và khối kiểm kê, giữ chọn ngày/ca và nút nhắc.
- TypeScript và Vite build đạt; ảnh kiểm tra tại 390px không tràn ngang, các khối hiển thị gọn. Chưa kiểm tra trên điện thoại vật lý.

### T126 — Thu gọn nhóm báo cáo kiểm kê (13/12/2026)
- Codex; hoàn thành local trên `codex/t126-stocktake-templates`, chưa push hoặc triển khai. Bấm tên mẫu để đóng/mở báo cáo, số báo cáo và chờ duyệt vẫn hiển thị.
- TypeScript và Playwright 1/1 kiểm tra đóng/mở, kiểm lại và duyệt đạt.

### T126 — Hiệu ứng thu gọn báo cáo (13/12/2026)
- Codex; hoàn thành local trên `codex/t126-stocktake-templates`, chưa push hoặc triển khai. Thêm chuyển động mở/đóng và xoay mũi tên; trình duyệt cũ vẫn đóng/mở bình thường, chế độ giảm chuyển động không chạy hiệu ứng.
- Vite build đạt; kiểm thử Chrome 390px đóng/mở bằng bàn phím ở cả hai chế độ chuyển động đạt.

### T126 — Chỉnh trang Thêm và nút kiểm kê (13/12/2026)
- Codex; hoàn thành local trên `codex/t126-stocktake-templates`, chưa push hoặc triển khai. Ẩn lối tắt Sản xuất và nút Kho, sản xuất và lương tại Thêm; đồng bộ các thẻ trang Thêm, đặt Tạo mẫu kiểm kê và Gửi nhắc nhở cùng hàng.
- TypeScript, Vite build, Playwright login-role và stock-templates 4/4 đạt; ảnh 390px hai màn hình và đường dẫn báo cáo trực tiếp đã kiểm tra. Kiểm thử v25 mở rộng bị dừng vì chạy lâu, chưa hoàn tất.

- T126 / Codex: Cho phép đổi giờ kết thúc ca đã chấm công trong kỳ lương chưa khóa; tính lại chấm công, giữ giờ vào/ra thực tế. Giữ chặn sửa thuộc tính khác và ca thuộc kỳ đã chốt. Kiểm thử business: 68/68. Nhánh codex/t126-stocktake-templates, thay đổi chưa commit/push; chưa triển khai production.

## T127 — Việc checklist riêng theo ngày (không áp dụng toàn bộ mẫu), 13/12/2026

- Phụ trách: Antigravity (`antigravity/t127-daily-checklist` tại `E:/cungteamanager/.worktrees/t127-daily-checklist`, gộp trên nền `codex/t126-stocktake-templates` `f1fc0e02`); trạng thái: **Hoàn thành cục bộ, chưa push, chưa deploy production**.
- Phạm vi file:
  - `packages/contracts/src/index.ts`: Bổ sung helper `isDailyChecklist` (`id.startsWith('daily-')`) và trường `daily?: boolean` trong `inputs.checklists` / `patchInputs.checklists` (giữ nguyên 100% cấu trúc bảng Google Sheets V2.5, không cần migration DB).
  - `apps/api/src/services.ts`: Hỗ trợ `customId` trong `insert`; `POST /api/v1/checklists` khi `daily: true` bắt buộc `applyFrom === applyTo` (HTTP 400 nếu thiếu hoặc khác ngày), sinh `id = daily-<uuid>` và ghi audit `Tạo việc riêng ngày`; `PATCH` khi sửa `isDailyChecklist` tiếp tục khóa `applyFrom === applyTo`; `DELETE` ghi audit `Xóa việc riêng ngày`.
  - `apps/web/src/features/admin.tsx`: Bổ sung nút `+ Thêm việc riêng ngày` và thanh điều hướng ngày (`Ngày trước`, `Ngày sau`, `Hôm nay`) tại `Công việc → Theo dõi ca`, nút `+ Thêm việc cho ca này` trong từng thẻ ca, nhãn `Riêng ngày`, nút `Sửa`/`Xóa` trực tiếp tại `Theo dõi ca`, khung `Việc riêng ngày ... (chờ tạo ca)` nếu ngày đó chưa sinh ca, và lọc `!isDailyChecklist` khỏi `Danh sách mẫu`.
  - `apps/web/src/features/operations.tsx`: Lọc `!isDailyChecklist` ở danh sách checklist mặc định của `Mẫu ca`, và hiển thị nhãn `Việc riêng hôm nay` cho nhân viên trên `#today → Vệ sinh`.
  - `apps/web/src/lib/operation-message.ts`, `apps/web/src/style.css`: Chuẩn hóa toast và CSS responsive mobile/desktop cho `việc riêng ngày`.
  - `tests/{business.test.ts,operation-message.test.ts,daily-checklist.spec.ts}`: Bổ sung unit test backend/toast và Playwright E2E 390px tạo/sửa/xóa việc riêng ngày, xác minh không xuất hiện ở ngày khác hoặc `Danh sách mẫu`, và nhân viên hoàn thành trên `#today`.
- Kiểm chứng sau chỉnh sửa cuối:
  - `pnpm typecheck`: đạt (0 lỗi).
  - `pnpm exec biome check` trên 9 tệp sửa/thêm: đạt (0 lỗi).
  - `pnpm test`: **251/251** Vitest đạt trên **49/49** tệp.
  - `pnpm build`: đạt.
  - Playwright E2E (`PLAYWRIGHT_CHROMIUM_EXECUTABLE="C:/Program Files/Google/Chrome/Application/chrome.exe"`): `tests/daily-checklist.spec.ts` (**1/1**), `tests/admin-mobile-v5.spec.ts` (**2/2**), `apps/web/tests/layout-overflow.spec.ts` + `a11y-keyboard.spec.ts` (**11/11**).
- Lưu ý: Có chạy thử `tests/work-navigation.spec.ts` (lỗi do spec cũ tìm nút `'Theo dõi'` thay vì `'Theo dõi ca'`), `tests/qa-plan-e2e.spec.ts` (8/15 đạt, 7 ca cũ kiểm tra chuỗi toast `'Đã lưu'` thay vì `'Đã cập nhật thành công!'`), `tests/staff-v3.spec.ts` & `today-mobile.spec.ts` (spec cũ V2.0). Không sửa các spec ngoài phạm vi T127.
- Tiếp theo: Rà soát PR từ `antigravity/t127-daily-checklist` vào `main` và kiểm tra trực tiếp trên giao diện khi sẵn sàng.

## STOCK-UNIT-1213 — Đã triển khai production (2026-12-14)
- Codex; nhánh `codex/stock-pack-production`, worktree `C:/Users/HUNG VO/.codex/worktrees/stock-pack-production/cungteamanager`, commit `6c330f21`, chưa push. Nền `0842f122`: các bundle index, stock-page, operations, inventory, production được đối chiếu khớp production trước triển khai.
- Đã phát hành Worker `cung-tea-manager` version `91e3ad94-fabd-4986-b73c-f71a123ba1f6`, giữ biến môi trường và cron. Quy đổi tồn, ngưỡng, điều chỉnh, đếm và duyệt theo đóng gói; giá tồn đầu hiển thị theo gói; nhập kg/lít quy đổi gr/ml.
- Kiểm thử: 268 Vitest đạt trước sửa giao diện duyệt cuối; TypeScript, build và Wrangler dry-run đạt; Playwright demo 3/3 gồm kiểm kê nhân viên, duyệt và kho nhận đúng 454 gr. Production xác nhận 25 nguyên liệu, Rich's 192 hũ và 29.375đ/hũ. Chưa tạo giao dịch thật để kiểm thử ghi trên production.
- Chú ý: ngưỡng Rich's trước phát hành là 1 gr, sau quy đổi hiển thị khoảng 0,0022 hũ, giá trị lưu không tự đổi. Chủ quán có thể đặt lại theo số hũ mong muốn. Tính năng tách lịch sử khi xóa nguyên liệu ở worktree khác chưa phát hành và không thuộc bản này.
# POS-PRINTER-REVIEW-1218 — Rà soát máy in, Codex

- Trạng thái: đang mở; rà soát mã, chưa sửa hoặc đóng gói lại POS. POS `E:/cungteamanager-pos`, nhánh `antigravity/pos-v1`, HEAD `3b68cc5d`, thay đổi máy in đã có sẵn chưa commit/push.
- Phạm vi đã đọc: `apps/pos/src/android-printer.ts`, `PrinterSettings.tsx`, `LabelPrinterSettings.tsx`, `App.tsx`; cầu nối `apps/pos-android`, script build APK và test máy in. Có cấu hình riêng ESC/POS bill, TSPL tem qua USB hoặc LAN; chưa có kiểm thử máy in vật lý.
- Vấn đề: cấu hình USB lưu `deviceId`, cần xác minh và xử lý đổi ID sau tháo/cắm; lỗi render SVG tem hiện tạo tem dự phòng chỉ có mã đơn; cần ngăn báo thành công đối với tem thiếu thông tin. Luồng in tem Android chạy sau lưu đơn và chưa có hàng đợi bền vững trên thiết bị. Bluetooth chưa thấy triển khai.
- Kiểm thử mục tiêu chưa chạy được: Vitest lỗi khởi động không resolve được `esbuild` trong `node_modules` POS. APK hiện có là debug, chưa xác minh máy thật hoặc tạo bản release. Không truy cập được bảng Google Sheets.
- Tiếp theo: phối hợp với người đang sửa cùng các tệp; khôi phục dependency không ghi đè công việc khác, viết test tái hiện và sửa các lỗi trên; kiểm tra với model máy POS, máy in và cổng kết nối thực tế, sau đó build/ký APK và thử cài đặt/in.


## POS-DISPLAY-PRINT-1218 — Codex, đang phân tích
- Phạm vi yêu cầu: tên món mất trên máy POS, chữ bill bị bệt, tem ngược đầu và số thứ tự ly sai. POS nhánh antigravity/pos-v1 HEAD 3b68cc5d; nhiều thay đổi sẵn có, chưa sửa mã.
- Đã xác định: Android in tem đặt cupNumber theo từng dòng món và cupTotal=item.qty; API in lại và job tự động cũng đánh số theo từng dòng. Bill SVG thêm stroke cho chữ; nguyên nhân mất tên món trên Android chưa xác nhận. Chưa xác nhận hướng mặc định của máy in vật lý.
- Kiểm thử Vitest chưa khởi động được do thiếu esbuild trong node_modules của POS. Chưa sửa, build, deploy hoặc in thử thiết bị thật. Tiếp theo: khôi phục dependency an toàn; tái hiện UI trên WebView; bổ sung lựa chọn xoay tem 180 độ; sửa đánh số và kiểm thử cả in tự động, in lại và Android, tính đến đơn thêm món nhiều lần.

## POS-CUSTOMER-DISPLAY-1218 — Codex, phân tích
- Yêu cầu: màn hình phụ hiển thị riêng đơn cho khách; khi rảnh hiển thị ảnh/logo cấu hình, không phản chiếu báo cáo. Chưa triển khai.
- Hiện đã có CustomerDisplay.tsx và BroadcastChannel nhưng MainActivity chưa có Android Presentation/DisplayManager, nên trang cho khách chưa tự chiếm màn hình phụ. Cần kiểm tra thiết bị có cung cấp màn hình Android độc lập hay chỉ phản chiếu phần cứng; cần model POS. Khi đổi màn hình thu ngân cần xác định chế độ chờ và đồng bộ trạng thái lúc màn phụ kết nối lại, không lộ thông tin thu ngân.
- Cần khôi phục phụ thuộc kiểm thử esbuild, kiểm thử mô phỏng và build APK; nghiệm thu hai màn hình trên máy thật. Các lỗi giao diện/in ở POS-DISPLAY-PRINT-1218 vẫn chưa sửa.

## POS-DISPLAY-RECEIPT-1218 — Codex, đang kiểm tra
- POS: nhánh antigravity/pos-v1, HEAD 3b68cc5d; chưa commit/push/deploy. Giữ các thay đổi sẵn có. Phạm vi apps/pos/src/pos.css, packages/pos-domain/src/receipt-svg.ts, pos/tests/receipt-table.test.ts.
- Chỉnh hàng lưới theo nội dung và ngăn phần chữ thẻ món bị co; bảng chi tiết bill có đường kẻ, tên/giá/số lượng/thành tiền, chữ thường nhẹ hơn. Chưa xác nhận nguyên nhân trên máy thật.
- Kiểm tra: tạo SVG trực tiếp bằng Node và kiểm tra nội dung/kẻ/chữ đạt; git diff --check đạt. Vitest không khởi động do POS thiếu esbuild trong node_modules; chưa build APK, chưa thử màn hình hoặc máy in thật.
- Bảng tracker chưa đối chiếu/cập nhật trong lượt này. Tiếp theo: khôi phục dependency an toàn, chạy test và build, thử trên POS thật và in giấy trước khi phát hành.

## POS-SAPO-LAYOUT-1218 — Codex
- Trạng thái: đã sửa UI, cần build và nghiệm thu trên thiết bị. Phạm vi apps/pos/src/pos.css, apps/pos/src/App.tsx; nhánh antigravity/pos-v1, HEAD 3b68cc5d; chưa commit/push/deploy, giữ thay đổi có sẵn.
- Thanh bán hàng tách hai hàng ở 961–1280px để tránh chồng chữ, giữ ô tìm và nút không xuống dòng; thẻ món có ảnh cao cố định và phần nội dung không co; đầu giỏ chuyển thông tin đơn sang hàng riêng, nút thao tác gọn, nhãn Đổi đơn. Không đổi logic nghiệp vụ.
- Chromium kiểm tra fixture mô phỏng cấu trúc và CSS thực tế ở 1024x600, 1180x720, 1280x800 đạt các phép đo vị trí/nội dung; đây không phải kiểm thử ứng dụng đầy đủ hay máy Sapo. Script E:\cungteamanager\.data\check-sapo-layout.mjs. TypeScript POS đạt; git diff --check đạt. Vite build không chạy do node_modules thiếu esbuild/index.js; cần khôi phục dependencies rồi build và chạy ứng dụng thật, thử thiết bị. Chưa tạo APK hoặc cập nhật bản chạy.
- Tracker Google Sheet chưa đọc/cập nhật được trong lượt này; GitHub CLI không có. Tiếp theo: kiểm tra tracker, sửa môi trường build, test UI thật ba viewport và Android Sapo, sau đó chuẩn bị bản cài nếu được yêu cầu.

## POS-SAPO-OTA-140 — Codex
- Đã phát hành OTA 1.4.0 (versionCode 4), package com.cungtea.pos, cùng chứng chỉ 1.3.0; Worker cung-tea-pos-updates version 266932fc-6423-4e07-8f19-9417703dc78f, phiên bản trước 0bd1889f-c234-4d6c-99b9-23c50817cb9d. Không triển khai Worker bán hàng.
- Phạm vi: tăng apps/pos-android/app/build.gradle.kts lên 1.4.0; gói giao diện hiện tại gồm chỉnh layout POS-SAPO-LAYOUT-1218 và receipt SVG vào APK. Nhánh antigravity/pos-v1 HEAD 3b68cc5d; chưa commit/push; workspace có nhiều thay đổi từ trước.
- APK E:\cungteamanager\.data\pos-ota-setup\cung-tea-pos-1.4.0.apk, SHA256 9128716c651a9eccf0aa4e0d2c0fb7f5fd774c82b15d7fedfbb54fd989b7c7ac, size 11543885; staging public-v140, cấu hình wrangler-v140.jsonc. Manifest và APK 1.3.0 cũ vẫn giữ tại public, Worker mới vẫn phục vụ APK 1.3.0.
- Kiểm chứng Vite build đạt sau chạy ngoài sandbox; tsc POS đạt ở lượt trước; Gradle testDebugUnitTest và assembleDebug đạt; apksigner xác nhận chứng chỉ khớp 1.3.0; aapt xác nhận version 4; Wrangler dry-run đạt; manifest HTTPS và APK tải lại đối chiếu size/hash đạt. Chưa xác nhận bản cài trên Sapo, OTA/cài đè hoặc in thực tế. Máy phải đang dùng phiên bản có OTA 1.3.0; phiên bản 1.1.0 không mặc nhiên có OTA.
- Hướng dẫn: Thêm > Cập nhật hệ thống > Kiểm tra & Cập nhật APK; xác nhận Android khi được hỏi, không gỡ ứng dụng. Xác minh phiên bản 1.4.0 và kiểm tra tên/giá món, in thử. Tracker chưa cập nhật. Lần phát hành sau dùng wrangler-v140.jsonc hoặc cập nhật cấu hình để tránh đưa manifest 1.3.0 cũ lên lại.

## POS-RECEIPT-LABEL-141 — Codex
- Hoàn thành mã và phát hành OTA Android 1.4.1 (versionCode 5), nhánh POS antigravity/pos-v1 HEAD 3b68cc5d, chưa commit/push; giữ thay đổi có sẵn. Phạm vi packages/pos-domain/src/receipt-svg.ts, label-svg.ts, pos/tests/label-printer.test.ts, vietqr-escpos.test.ts, apps/pos-android/app/build.gradle.kts.
- Hóa đơn bỏ logo lớn, giảm khoảng trắng, độ đậm chữ và nét kẻ; tem đầu trang hiển thị bàn hoặc mã đơn, tên món lớn và tối đa hai dòng. Tên rất dài có thể rút gọn. Máy in qua server cần cập nhật server riêng; bản OTA chỉ cập nhật ứng dụng Android.
- Vitest 3 file/11 test đạt, TypeScript POS và git diff --check đạt; Vite build, Gradle testDebugUnitTest/assembleDebug đạt. Chữ ký APK khớp bản 1.4.0. Worker cập nhật version 77d7d6c5-bc63-4ca8-91a8-66cd9c8b569a; manifest và APK tải qua HTTPS khớp SHA256 và kích thước. Staging .data/pos-ota-setup/public-v141, wrangler-v141.jsonc.
- Chưa kiểm tra cài đặt trên Sapo hoặc in giấy/tem thật; cần thử trực tiếp tên món dài và độ đậm trên máy in. Tracker chưa cập nhật. Cập nhật trên POS: Thêm > Cập nhật hệ thống > Kiểm tra & Cập nhật APK; không gỡ ứng dụng.

## POS-COMPACT-142 — Codex
- Đã chỉnh màn hình Bán hàng POS cho tablet ngang/desktop: rail biểu tượng 60px, header một hàng, lưới bốn cột, danh mục và tiện ích gọn, nút giỏ có icon; giữ điều kiện hiển thị/quyền và các xử lý cũ. File apps/pos/src/App.tsx, pos.css và phiên bản Android build.gradle.kts; nhánh antigravity/pos-v1 HEAD 3b68cc5d, chưa commit/push, giữ thay đổi có sẵn.
- Đã phát hành OTA 1.4.2 versionCode 6, Worker cập nhật version a66f4622-7ba8-4045-977d-02f5b475c376. Staging .data/pos-ota-setup/public-v142 và wrangler-v142.jsonc. Manifest và APK HTTPS khớp hash/kích thước; chữ ký trùng 1.4.1.
- Kiểm chứng TypeScript POS, Vitest 2 file/3 test, Vite build, Gradle testDebugUnitTest/assembleDebug, diff check đều đạt. Chromium fixture dùng CSS thực tế tại 1024x600, 1180x720, 1280x800: bốn cột, 12 thẻ, tiện ích và thao tác giỏ một hàng, không cuộn trang; script E:/cungteamanager/.data/check-pos-compact.mjs. Chưa kiểm tra ứng dụng đầy đủ và máy Sapo thật, chưa cập nhật tracker. Tiếp theo: cập nhật qua Thêm > Cập nhật hệ thống và kiểm thử thực tế các thao tác với dữ liệu phù hợp.

## POS-MENU-144 — Codex
- Đã bỏ nút mở két thủ công, tinh gọn mục Thêm còn máy in, cập nhật (giữ quyền quản trị), đồng bộ cấu hình, làm mới dữ liệu, đăng xuất; đưa thao tác giỏ cùng hàng thông tin bàn trên tablet/desktop. Mục đồng bộ chỉ đổi nhãn, vẫn hiển thị trạng thái đồng bộ offline hiện có, không thực hiện đồng bộ cấu hình mới.
- Phạm vi POS: apps/pos/src/App.tsx, pos.css, apps/pos-android/app/build.gradle.kts; nhánh antigravity/pos-v1 HEAD 3b68cc5d, chưa commit/push; giữ các thay đổi khác. Build Android debug và TypeScript đạt, mô phỏng CSS 1024x600, 1180x720, 1280x800 đạt; chưa thử thiết bị thật.
- OTA 1.4.4 versionCode 8 đã deploy Worker cung-tea-pos-updates version dccad9ae-3498-4b2a-afdc-b04837b9edf1; dùng cùng chứng chỉ bản trước. Tracker chưa cập nhật; tiếp theo kiểm tra cập nhật trên máy thực tế.

## POS-CUSTOMER-SLIDES-145 — Codex
- Đã sửa apps/pos/src/CustomerDisplay.tsx, App.tsx: chọn tối đa 5 ảnh (mỗi ảnh tối đa 2 MB, nén trước khi lưu); ảnh nền màn khách tự đổi mỗi 5 giây và phủ màn hình khi không có đơn. Ảnh cũ một tấm được giữ làm dự phòng. versionCode 9 / 1.4.5; Android debug build, POS TypeScript và chữ ký đạt; chưa thử màn hình phụ thực tế.
- OTA Worker cung-tea-pos-updates version d7be5097-b21d-4f12-9c41-694578598f51; manifest live đã xác nhận. Lưu ý Android khởi động mặc định giao diện server, do đó APK không đảm bảo giao diện mới xuất hiện khi đang dùng server; chưa triển khai Worker bán hàng vì có thay đổi chung chưa kiểm chứng. Nút giao diện nội bộ trong APK đổi origin/localStorage; cần kiểm tra đăng nhập và dữ liệu trước khi hướng dẫn sử dụng lâu dài.
- Nhánh POS antigravity/pos-v1, chưa commit/push; tracker chưa cập nhật. Yêu cầu in tem chỉ lúc thanh toán vẫn chờ làm rõ thời điểm, chưa sửa: Android và API đều in khi xác nhận món; không coi đã xử lý.

## POS-CUSTOMER-146-DRAFT — Codex
- Chưa phát hành 1.4.6 theo yêu cầu. 1.4.5 là bản máy đang chạy; nhánh antigravity/pos-v1 HEAD 3b68cc5d, chưa commit/push. Tracker chưa cập nhật.
- Đã tăng giới hạn ảnh màn hình khách lên 10 MiB/ảnh, tối đa 5 ảnh; APK 1.4.6 từng build trước các sửa tiếp theo nên chưa bao gồm chúng và không được dùng làm bản cuối.
- Đã sửa mã địa chỉ trên các đường tạo hóa đơn POS thành Tổ 16 thôn Phước Ấm, Thăng An, Đà Nẵng; khi in tem Android ở các đường đang có, chỉ dùng bàn đang chọn nếu đơn tại bàn. Chưa xác minh trên thiết bị thực.
- Người dùng yêu cầu chỉ in tem tại quầy POS, nhấn Thanh toán mới in, treo đơn không in. CHƯA THỰC HIỆN: tạo đơn/batch hiện vẫn tự in ở cả Android và server; cần thiết kế chống in trùng khi mở lại thanh toán và xét đơn cũ trước khi sửa đồng bộ, sau đó test. Không coi thay đổi nhãn bàn là giải quyết luồng in.
- POS TypeScript đạt, Vitest 3 file/14 test đạt; chưa có kiểm thử chuyên biệt cho các thay đổi mới, chưa build lại sau sửa địa chỉ. Giao diện Android mặc định tải server, do đó chỉ phát hành APK không bảo đảm các sửa giao diện/server có hiệu lực; cần xác định cách cập nhật an toàn.
- Lần thử deploy Worker cập nhật trước khi người dùng dặn dừng không được thực hiện do hệ thống xét duyệt báo workspace hết credits. Không deploy thêm.
- Bổ sung theo xác nhận: tem Android đơn tại bàn giữ số bàn; đơn mang về dùng mã đơn, kể cả đường in lại. App.tsx đã kiểm tra loại đơn trước khi truyền tableLabel. Vitest label/android 2 file/10 test và TypeScript POS đạt; chưa thử in thật, chưa build lại hay phát hành 1.4.6. Luồng chỉ in khi nhấn Thanh toán vẫn chưa sửa.

## POS-PAYMENT-QR-146 — Codex, đang thực hiện
- Nhánh antigravity/pos-v1 HEAD 3b68cc5d, chưa commit/push và chưa phát hành 1.4.6. App.tsx và CustomerDisplay.tsx đọc settings.bank_transfer.qrImageUrl từ Admin, hiển thị khi chọn chuyển khoản/chia đôi và ẩn khi tiền mặt hoặc đóng hộp thanh toán; nút in tem trong chi tiết đơn đổi nhãn In lại tem, vẫn giữ quyền pos.reprint. Thiếu ảnh thì có thông báo. Chưa xác minh màn hình khách/máy thật và QR thực tế, chưa build lại APK.
- CHƯA hoàn thành: Android và API vẫn tự in khi lưu món/treo đơn; chưa chuyển in tem sang sau xác nhận thanh toán thành công. Auto-review từ chối lệnh chỉnh đồng loạt API/UI vì nguy cơ tắt nhầm luồng in, chưa có kiểm chứng đủ; cần triển khai có giới hạn, kiểm thử cả tạo/treo/thanh toán lỗi/thanh toán thành công/in lại và chống in trùng, không phát hành bản này trước khi hoàn thành.
- Kiểm tra: POS TypeScript đạt; Vitest 3 file/12 test hiện có đạt, không chứng minh toàn bộ luồng QR/in trên thiết bị. Tracker Google Sheet chưa cập nhật; không deploy.
- Cập nhật POS-PAYMENT-QR-146: đã sửa luồng in chỉ sau API xác nhận đơn completed trên POS Android direct; lưu/treo đơn không in, có in lại thủ công và bảo vệ không tự gửi lại khi kết quả không chắc chắn. TypeScript đạt, 52 file/148 test đạt, Android APK 1.4.6 đã build và kiểm tra chữ ký, chưa phát hành. Chi tiết và rủi ro server/frontend, đơn cũ và kiểm thử thiết bị xem E:\cungteamanager-pos\docs\HANDOFF.md mục POS-PAID-LABEL-146. Tracker chưa cập nhật.

## POS-RELEASE-146-UPDATE-UI — Codex, bị chặn phát hành
- Nhánh antigravity/pos-v1 HEAD 3b68cc5d; chưa commit/push. Phạm vi bổ sung: apps/pos/src/SystemUpdateView.tsx chỉ giữ nút Cập nhật APK, hiển thị phiên bản và thông báo; Android APK debug 1.4.6 đã build lại, SHA256 13a9a0b65ef7df7c732da8b0350de11c399f54dd667f7143cc800af23e6967dd, bản staged E:\cungteamanager\.data\pos-ota-setup\public-v146-final; chưa phát hành OTA.
- TypeScript POS đạt, 4 file/8 test tem đạt, build Android và build cloud đạt, Wrangler dry-run đạt. Chưa thử máy POS, máy in hoặc QR thật.
- Lệnh deploy production Worker cung-tea-pos-admin bị auto-review từ chối vì gói gồm các thay đổi server khác chưa xác minh ngoài phạm vi 1.4.6. Không deploy OTA để tránh phát hành APK thiếu backend/frontend đồng bộ. Cần xác minh/tách thay đổi server đang live và giải quyết từ chối trước khi phát hành đồng bộ. Google Sheet chưa cập nhật.

## POS-ONLY-146 — Codex, chuẩn bị cục bộ
- Xóa nút Mở trang đặt Online trong apps/pos/src/OnlineOrdersView.tsx; giữ tiếp nhận và xử lý đơn online. App.tsx đổi nhãn Cloud Admin Server thành Máy chủ POS Cloud và tiêu đề cập nhật, không thay URL. Không tìm thấy nút mở Admin trong giao diện POS; thay đổi này không chặn truy cập URL trực tiếp hay thay đổi phân quyền.
- TypeScript POS và build Android 1.4.6 đạt; chưa kiểm thử thiết bị. Đã cập nhật APK/manifest staging public-v146-final, chưa phát hành. Cloud assets cần build lại sau thay đổi này. Lệnh deploy server bị auto-review từ chối ở POS-RELEASE-146-UPDATE-UI; cần xử lý các thay đổi server ngoài phạm vi trước phát hành.

## POS-RELEASE-146-VERIFIED — Codex, đã phát hành
- Nhánh antigravity/pos-v1 HEAD 3b68cc5d; chưa commit/push. Phạm vi phát hành: POS 1.4.6, trang cập nhật APK gọn, bỏ liên kết mở trang order, thay đổi tem/QR/màn khách/bill đã ghi ở POS-PAID-LABEL-146.
- Đối chiếu sourcemap Worker production a6e8d611: 21 module pos-api và 12 module pos-domain/contracts đang dùng, ngoại trừ api.ts đều khớp theo checksum; diff api.ts chỉ bỏ 3 chỗ enqueue/process tem trước thanh toán và chỉnh khoảng trắng. Asset Admin/order/QR build trùng live; chỉ POS asset thay đổi.
- Đã deploy cung-tea-pos-admin version 9ee9c77b-cf3c-4bf6-bc0b-04bdd47dd6dc; /pos/ và health 200, orders không token 401. Đã deploy cung-tea-pos-updates version 96f286ca-bc09-4206-b3b8-e50723bc3cb2; version.json 1.4.6 code 10, APK tải lại SHA256 9f6944774ddccfac2ff15079ca8199e049eac6973e9e4f5be7bc31609a214744 khớp manifest, chứng chỉ khớp 1.4.5.
- Kiểm tra TypeScript POS, 52 file/148 test, build Android, build cloud, Wrangler dry-run đạt. Chưa thử OTA, thanh toán, màn khách và in tem/bill trên máy Sapo thực tế. Đơn cũ đã in tem có thể in trùng sau thanh toán. Bảng tracker chưa cập nhật.

## LABEL-X-001 — Codex, chưa hoàn thành
- Phạm vi dự kiến: in tem POS Android và máy chủ, căn trục ngang, offset cấu hình và kiểm thử TSPL. POS: nhánh `antigravity/pos-v1`, HEAD `3b68cc5d`, chưa commit/push tác vụ này; có nhiều thay đổi sẵn có.
- Đã khảo sát: SVG dùng viewBox 400 × 240 và tọa độ mép x=14/386; bitmap Android rộng `widthMm * 8`, TSPL dùng `DIRECTION` và `BITMAP 0,0`, chưa có offset X. Đường server dùng bitmap riêng và chưa phát DIRECTION. Không sửa mã sản phẩm.
- Đã chạy thử Vitest ngoài sandbox: test giả định đổi dấu offset giữa hai hướng thất bại vì hàm chưa tồn tại; test thử nghiệm đã được xóa. Chưa xác minh hướng trục vật lý TSPL hoặc máy in thật, chưa có bản sửa hay kiểm thử đạt. Chưa cập nhật bảng theo dõi.
- Tiếp theo: xác minh DIRECTION theo tài liệu/model máy in và tem thử thực tế; sau đó triển khai offset có đơn vị rõ ràng, padding theo kích thước tem, cấu hình cho các đường in, và test lệnh/bitmap hai hướng; giữ nguyên thay đổi sẵn có.

## POS-CLEAN-START-1220 — Codex, chưa hoàn thành
- Yêu cầu: chuẩn bị Admin và APK POS mới, dữ liệu vận hành trống, chỉ giữ danh mục và món từ APK được chỉ định; liên kết qua môi trường mới; không triển khai. Người dùng cho phép tạo bản sao tại E:\Cungtea-pos.
- Đã kiểm tra Git: Manager main, POS antigravity/pos-v1 đều có thay đổi có sẵn. APK hiện có cấu hình máy chủ POS cũ, không thể chỉ sao chép. Trích riêng categories/products từ APK thành E:\Cungtea-pos\menu-tu-apk.json: 14 danh mục, 91 món; không chép tables/promotions/settings. Chưa xác minh dữ liệu con của từng món, chưa nhập vào cơ sở dữ liệu mới.
- Chưa làm: mã nguồn sạch, khởi tạo dữ liệu, cấu hình cách ly Admin/POS, xây dựng APK mới, kiểm thử đồng bộ và đăng nhập; chưa triển khai. Không dùng APK gốc như bản sạch. Chưa cập nhật tracker. Manager main và POS antigravity/pos-v1 chưa tạo commit/push cho tác vụ.

## POS-CLEAN-START-1220 — Codex, cần tiếp tục
- Phạm vi do người dùng yêu cầu: bản sao Admin/POS tại E:\Cungtea-pos\source-clean, APK E:\Cungtea-pos\CungTea-POS-sach-debug.apk; không deploy hay xóa data cũ. Menu trích APK 14 danh mục/91 sản phẩm, không có nhân viên, đơn, khách, bàn, khuyến mãi, cài đặt. Vai trò hệ thống và cấu hình thiết bị sau khi tạo nhân viên để vận hành.
- Dùng Manager hiện tại xác thực OWNER; Worker dự kiến vẫn dùng tên và địa chỉ cũ nhưng bind lớp Durable Object CleanPosStore mới, cấu hình migration v2; chưa đối chiếu lịch sử migration production. APK package com.cungtea.pos.clean và trỏ URL cũ: không vận hành/đăng nhập trước khi backend mới được triển khai vì sẽ truy cập hệ thống cũ. Dữ liệu cũ vẫn còn nguyên.
- Đã sửa bản sao offline-outbox-sync.ts: nếu đồng bộ ca bị lỗi, conflict hoặc đang backoff, các sự kiện của ca đó chờ. Thêm clean-start.test.ts, clean-offline-reconnect.test.ts: kết nối lại tạo đúng một thanh toán và Admin thấy đơn. Typecheck, build web/APK, 83 file/242 test đạt; Worker CleanPosStore local 14/91 và bảng nghiệp vụ trống; Playwright login giả 1/1. APK SHA256 1FB0DFA8812965CD50B10D6E1E81BF6D8680A013AE88C70F82285888A00AAC4D.
- CHƯA xác minh Android, mạng, máy in, Manager thật, production hoặc xử lý mọi xung đột. Thời điểm thanh toán offline trên server vẫn là lúc nhận, có thể sai báo cáo; cần thiết kế/sửa/kiểm thử trước vận hành. Sync cần app đăng nhập và mạng/máy chủ khả dụng. Hiện không có Android kết nối.
- Nhánh nguồn POS antigravity/pos-v1 HEAD 3b68cc5d và Manager main; bản sao không có Git, chưa commit/push. Theo dõi Google Sheet POS-CLEAN-START-1220 Cần tiếp tục. Xem E:\Cungtea-pos\DOC-BAN-GIAO.md. Trước khi triển khai, đối chiếu migration thực tế, sao lưu và đối soát đồng bộ cũ, xác thực OWNER và kiểm thử end-to-end thiết bị; chỉ xóa dữ liệu cũ khi thực sự thực hiện chuyển đổi theo yêu cầu.

## POS-CLEAN-START-1220 — tiếp tục hoàn thiện đồng bộ
- Sửa giờ thanh toán offline: POS gửi `occurredAt` trong outbox; Worker chỉ chấp nhận cùng `X-Client-Tx-Id`, từ chối timestamp online không có mã và timestamp quá 5 phút tương lai. Replay giữ giờ thực thu ở payment batch, payments, completed order và hóa đơn, trong khi `created_at` ghi giờ server nhận. TDD đỏ→xanh đã được ghi ở kiểm thử tích hợp.
- Kiểm tra: POS test 83 files / 242 tests pass; `pnpm exec tsc --noEmit -p pos/tsconfig.pos.json` pass; POS/Admin/unified assets build pass; Wrangler dry-run pass; Gradle `:app:assembleDebug --rerun-tasks` pass; apksigner verify pass, aapt xác nhận package `com.cungtea.pos.clean` version 1.4.27. APK SHA256 `9BE8B5EC35D52ACC59E152A9E9BD3EAC5D12BEAEF75EF3181C9140C0673DED7A`.
- APK đã nhận bundle frontend mới. APK hiện vẫn dùng endpoint cũ; không mở để vận hành trước cutover. Chưa thử Android thật, mạng thực tế, app restart, nhiều thiết bị, in, OWNER thật hoặc production. Cần backup/đối soát và kiểm tra lịch sử DO migration trước cutover. Chưa deploy hoặc xóa data cũ. Source copy không có Git, không commit/push; task tiếp theo là hoàn thiện kiểm thử thiết bị/cutover và triển khai khi được chỉ định.

## POS-MENU-DRIVE-1220 — Codex (20/12/2026)
- Trạng thái: đã deploy Manager `37fd43bc-2ab6-418b-9204-25f398dd84ac` và POS `e21cbaca-9441-4c27-a02d-83fc6f1142ae`; chưa xác minh tải ảnh thật, đọc Drive và hiển thị trên POS bằng phiên OWNER.
- Manager: mở rộng uploads purpose menu, quyền OWNER, lưu riêng trong `DRIVE_MENU_FOLDER_ID`; dùng OAuth ảnh checklist. Worker production trước deploy đối chiếu 21 source-map backend; các tệp views/services khớp nội dung đang chạy; giao diện live được giữ từ assets production. OAuth Client ID và folder ID cấu hình trong `wrangler.jsonc`; secret giữ bằng `--keep-vars`.
- POS cục bộ: `E:/Cungtea-pos/source-clean`, không có metadata Git; thêm chọn/nén ảnh, gửi qua Manager, lưu URL vào món, sửa khả năng thử lại khi URL ảnh thay đổi. Không đụng các thay đổi có sẵn.
- Kiểm tra: Manager typecheck đạt, 9 kiểm thử Drive/quyền đạt; POS 88 tệp/252 kiểm thử đạt; build POS/Admin và dry-run hai Worker đạt; sau deploy các trang/API health trả 200, Manager dùng entry production cũ.
- Tiếp theo: đăng nhập OWNER, tải ảnh thật cho món được chọn, xác nhận file vào đúng thư mục Drive và ảnh hiện trên Admin/POS. Nếu lỗi kiểm tra refresh token OAuth còn hiệu lực và quyền của tài khoản OAuth với thư mục; không ghi secret vào tài liệu. Đồng bộ tracker nếu có quyền. Nhánh Manager main HEAD 50176ca6; thay đổi chưa commit/push.

### POS-MENU-DRIVE-1220 — kiểm tra production tiếp theo
- User tạo secret OAuth mới và cập nhật `DRIVE_PHOTOS_CLIENT_SECRET` trên Cloudflare. Phiên bản Manager ghi log chẩn đoán `640159fa-47b9-40a8-b6a0-89e5214374e1` trước cập nhật secret.
- GET kiểm tra metadata ảnh menu sau cập nhật trả 503; log OAuth báo `unauthorized_client`. Chưa tải ảnh thử và chưa xác nhận quyền ghi folder. Client ID/secret đã được nhận theo phản hồi nhưng phiên refresh token cũ không được Google chấp nhận; cần khôi phục ủy quyền Google và xác minh scope truy cập folder. Không ghi hay chia sẻ secret trong tài liệu.

### POS-MENU-DRIVE-1220 — khôi phục kết nối Drive
- Ngày 20/12/2026: Worker Manager dùng OAuth client thuộc dự án Personal, secret được chủ tài khoản cập nhật trên Cloudflare; biến DRIVE_PHOTOS_CLIENT_ID đồng bộ trong wrangler.jsonc. Phiên bản production 5a340123-49bb-4e02-a0cb-425a11ea0efd. Không ghi giá trị secret/token.
- Thử trên Admin production bằng món Sữa dừa sốt cốm non: tải ảnh thành công, Drive xác nhận file menu.jpg nằm trong thư mục Menu 1nuvPfTta-qcIF-c9vDcObHX0vs_vS9FA; POS web tải ảnh thành công 1280x960. Ảnh thử hiện vẫn gắn với món; không tạo hoặc xóa đơn hàng.
- Kiểm thử Manager drive-photos và menu-drive-upload: 2 tệp/9 test đạt. Đã kiểm tra đọc và ghi Drive thực tế; chưa thử tạo món mới qua UI production hoặc thiết bị Android thật. Trước deploy lại, giữ cấu hình biến và secret production; source Manager có các thay đổi khác chưa commit.

## CT-APP-SWITCH — Antigravity (25/12/2026)
- Trạng thái: hoàn thành triển khai cục bộ; chưa commit/push/deploy; chưa cập nhật bảng tracker ngoài.
- Phạm vi: `E:\cungteamanager` (nhánh `main`, giữ nguyên thay đổi sẵn có) và `E:\Cungtea-pos\source-clean` (nhánh `main`, giữ nguyên thay đổi sẵn có).
- Thay đổi Manager:
  - `apps/web/src/lib/app-switch.ts`: hằng origin cố định (`https://cung-tea-manager.cung-tea.workers.dev`, `https://cung-tea-pos-admin.cung-tea.workers.dev`), validate URL nghiêm ngặt (chỉ cho phép `https:` hoặc `http://localhost|127.0.0.1`), giao thức `postMessage` có kiểm tra `origin` + `iframe.contentWindow`, kiểm tra quyền `OWNER` trước khi gửi token, chống vòng lặp refresh.
  - `apps/web/src/features/app-switch.tsx`, `apps/web/src/features/app-switch.css`: trang chọn `Quản lý tài nguyên` / `Quản lý bán hàng` (responsive 375px–desktop theo token hiện có) và host iframe `PosAdminEmbedPage` có nút `Quay lại`, timeout tải 12s, xử lý lỗi/refresh/logout sạch, token chỉ giữ trong bộ nhớ.
  - `apps/web/src/main.tsx`: hiển thị trang chọn tại `#`, `#home`, `#login` (giữ nguyên deep link & thông báo như `#shifts/requests`, `#work/stock`), route `#pos-admin` chỉ cho `OWNER`, thêm nút quay lại trang chọn ở sidebar/topbar.
  - `tests/app-switch.test.ts`: 7 test protocol/validation/role/refresh-loop/route.
- Thay đổi POS Admin (`E:\Cungtea-pos\source-clean`):
  - `web/pos-admin/src/app-switch.ts`: phát hiện chế độ nhúng (`window.parent !== window` và `?embedded=manager`), validate origin cố định, kiểm tra `origin` + `window.parent`.
  - `web/pos-admin/src/App.tsx`: chế độ nhúng lắng nghe trước khi gửi `POS_READY`, xác thực token in-memory qua `/api/v1/auth/me` (chỉ `OWNER`), không đọc/ghi `sessionStorage`, không hiện form đăng nhập riêng, xử lý timeout/lỗi/thử lại/quay lại. Chế độ standalone giữ nguyên đăng nhập và thêm link `Về Cưng Tea Manager`.
  - `web/pos-admin/src/PosAdminApp.tsx`, `web/pos-admin/src/api.ts`: thêm tùy chọn `embeddedMode`, `managerHomeUrl`, `onAuthError` (yêu cầu Manager làm mới phiên khi API trả 401, tối đa một lần tự động mỗi lần mở POS).
  - `web/pos-admin/src/app-switch.test.ts`: 4 test origin/embedded/receiver/message.
- Kiểm thử:
  - Manager: `vitest run tests/app-switch.test.ts tests/navigation.test.ts` (2 file / 13 test đạt), `pnpm typecheck` (đạt), `pnpm build` (đạt).
  - POS Admin: `vitest run web/pos-admin/src/app-switch.test.ts --config web/pos/vite.config.ts --root .` (1 file / 4 test đạt), `pnpm --filter @cung-tea/pos-admin build` (đạt). `pnpm typecheck` toàn repo POS báo lỗi có sẵn ở các file ngoài phạm vi (`vite.config.ts`, `HomeSettingsTab.tsx`, `SurchargesTab.tsx`, `web/pos-api/src/api.ts`, `web/pos-online/*`, `web/pos/src/App.tsx`); không có lỗi trong các file CT-APP-SWITCH.
- Codex kiểm thử hai origin bằng Chrome và dữ liệu giả lập tại 375 px và 1280 px. Đăng nhập mới, mở lại bằng phiên lưu, mở POS, quay về trang chọn, làm mới phiên sau HTTP 401 và chặn quyền nhân viên đều đạt. 29 test liên quan đạt và hai giao diện build thành công.
- Chưa kiểm tra PWA đã cài trên thiết bị thật hoặc phiên Firebase production. Cần phát hành đồng bộ hai Worker để bật luồng mới.
