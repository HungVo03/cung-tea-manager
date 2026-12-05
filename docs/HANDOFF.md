# Bàn giao Cưng Tea Manager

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
- Dọn dẹp chưa xong: `git worktree remove --force` gỡ đăng ký `E:\cungteamanager-storage` nhưng báo thư mục chưa rỗng; lệnh xóa đệ quy phần còn lại bị chính sách chặn. `E:\cungteamanager-t20-t24` và `E:\cungteamanager-t27` vẫn còn; junction `node_modules` của T27 đã được khôi phục. Bảng tiến độ trả HTTP 404 khi cập nhật T28.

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
