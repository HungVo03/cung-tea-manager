# T26 — Bàn giao Codex → Antigravity (05/12/2026)

## Trạng thái cập nhật bởi Antigravity (05/12/2026)

- Nhánh tiếp tục: `antigravity/t26-spec-completion` (từ `85374ab`, chưa push) tại `E:\cungteamanager`.
- Đã triển khai các phần còn thiếu/lệch trong danh sách bàn giao ở trên: chấm công (mặc định 50m, khôi phục GPS/Wi-Fi tại chỗ, cảnh báo cuối ca, `REVIEW` không chặn check-out, thông báo bất thường), phân quyền (`settings.roles`, `settings.backup`, không tự nâng quyền, lọc UI cho vai trò tùy chỉnh, 7 nhóm công tắc), checklist (ảnh minh chứng `/api/v1/uploads` + Drive, thứ tự `order`, trình sửa từng dòng khi tạo/sửa, 6 trạng thái gồm `Quá hạn`/`Tồn đọng`, phản hồi làm lại, đồng bộ 30s), nhân viên (mã `NV001`, trạng thái trong ca/ngoài ca, tải ảnh, thu hồi phiên), ca làm (`allowedRoles`, `autoRepeat`, `opensAt < closesAt`, `Lịch của tôi`, cảnh báo thiếu người), lương (chi tiết thu nhập M05.2, lọc Excel theo kỳ), báo cáo M10 (6 nhóm + `exports/checklist` + `exports/summary`), cài đặt (`contactPhone`, `logoUrl`, mốc nhắc việc) và `upgradeHeaders` tương thích cả `fda71d5` lẫn `85374ab`.
- Kiểm thử sau chỉnh sửa cuối: `pnpm lint`, `pnpm typecheck`, `pnpm test:coverage` (**85/85** Vitest, 93,66% line coverage), `pnpm build`, `pnpm test:e2e` (**22/22** Playwright), `wrangler deploy --env production --dry-run` và `git diff --check` đều đạt.
- Việc còn lại thuộc T23 (cần credentials thật): chạy `pnpm schema:upgrade --apply` trên bản sao dữ liệu pilot, kiểm thử Firebase Auth/FCM, Google Drive Shared Drive, Cloudflare Worker/DO & cron production và thiết bị tại cửa hàng.

## Mục tiêu và trạng thái

- Yêu cầu: triển khai các điểm lệch theo `E:/cungteamanager/CUNG_TEA_MANAGER_BUSINESS_SPEC_V2.0.md`, ưu tiên chấm công, phân quyền và checklist; kiểm thử thực tế.
- Trạng thái: **Đang thực hiện, chưa hoàn tất toàn bộ đặc tả và chưa sẵn sàng production**. Phụ trách trước bàn giao: Codex. Antigravity tiếp tục sau khi đọc tài liệu này.
- Worktree: `C:/Users/HUNG VO/.codex/worktrees/t26-spec-completion/cungteamanager`; nhánh `codex/t26-spec-completion`, commit mã `85374ab`, cơ sở `fda71d5`. Nhánh và các commit chưa push. Checkout `E:/cungteamanager` đang ở nhánh `antigravity/hardening-t14-t24`; không sửa hoặc reset nó. File đặc tả V2.0 là untracked trong checkout gốc, không nằm trong commit.
- Kế hoạch: `docs/T26-PLAN.md`; trạng thái phối hợp tại bảng tiến độ dự án, tab Danh sách việc / Ghi chú, mã T26. GitHub Issues khi kiểm tra không có issue; cần đối chiếu lại trước khi làm tiếp.

## Quyết định chủ dự án đã chốt trong phiên

- Giữ lương cấu hình thủ công, chưa áp dụng quy tắc tăng ca/ngày lễ.
- Nhân viên hủy ca trong vòng **2 giờ** trước giờ bắt đầu cần quản lý duyệt; ngưỡng có thể chỉnh trong Cấu hình. Giữ chỗ cho tới khi duyệt; chỉ sau duyệt mới hủy và đôn danh sách chờ. Không tự thay đổi quyết định này.

## Đã triển khai trong commit mã

- Chấm công: gửi độ chính xác GPS từ trình duyệt, backend kiểm tra ngưỡng; nhân viên cuối ca ghi lý do nếu còn checklist; yêu cầu bổ sung/điều chỉnh cả khi thiếu bản ghi hoặc thiếu giờ ra; quản lý duyệt, lưu lịch sử và thông báo.
- Quyền: chủ quán tạo chức vụ tùy chỉnh; nhóm quyền cộng quyền theo hành động; backend kiểm tra quyền và không cho quản lý tự gán chức vụ cao hơn. Quyền cũ không có bản ghi hành động kế thừa từ nhóm để không khóa chức năng đang dùng.
- Checklist: cấu hình kiểm duyệt và hạn riêng theo từng công việc đã tạo, chuyển chờ kiểm tra, duyệt/làm lại; thông báo quá hạn có chống nhắc trùng. Chưa có ảnh minh chứng/tải file và còn cần rà soát các trạng thái, đồng bộ nhiều thiết bị.
- Ca: chọn nhiều ca gửi một lần có tính nguyên tử; mẫu ca có ngày áp dụng và cấu hình mở/đóng đăng ký; quản lý có mục ca cá nhân; có yêu cầu/duyệt hủy sát giờ.
- Nhân viên: bổ sung ngày bắt đầu, URL ảnh, ghi chú, tạm khóa/đã nghỉ và lọc trạng thái. Chưa có tạo/mời tài khoản Firebase tự động, ảnh là URL chứ chưa tải file.
- Nguyên liệu: thứ tự kiểm tra, tách tình trạng số lượng khỏi chất lượng cho báo cáo mới; lọc ngày, ca, nhóm và trạng thái. Dữ liệu cũ có `status=BAD` không lưu ngưỡng số lượng: UI ghi chưa lưu ngưỡng thay vì suy diễn lịch sử.
- Lương: thêm trạng thái chờ xác nhận, vẫn cập nhật dự kiến cho tới khi xác nhận; giữ đường xác nhận trực tiếp để tương thích cũ. Dashboard thêm chỉ số hôm nay/trung tâm xử lý. Báo cáo và Excel có bộ lọc khoảng ngày tối đa 90 ngày, nhân viên và ca.
- Phiên production được lưu để khôi phục khi mở lại; đăng xuất đồng bộ tab cùng trình duyệt. Token/refresh token hiện ở localStorage: cần đánh giá XSS, giải pháp quản lý/thu hồi phiên từ xa và kiểm thử Firebase thật; chưa coi là hoàn thành bảo mật phiên.

## Kiểm thử đã chạy trong worktree

- `pnpm lint`, `pnpm typecheck`, `pnpm test`: đạt, **80/80 Vitest** (7 tệp).
- `pnpm build`: đạt. Rollup cảnh báo chú thích `@__PURE__` từ dependency Zod, build vẫn thành công.
- `PLAYWRIGHT_CHROMIUM_EXECUTABLE="C:/Program Files/Google/Chrome/Application/chrome.exe" pnpm test:e2e`: **19/19 Playwright** đạt trên Chrome local; gồm GPS mô phỏng, yêu cầu/duyệt hủy 2 giờ, đăng ký nhiều ca, yêu cầu giờ công, tạo chức vụ, duyệt checklist, phiên Firebase giả lập và responsive.
- `git diff --check`: đạt trước commit mã. Các test trên chạy cục bộ/demo hoặc giả lập; không khẳng định đã thử GPS/IP tại quán, Firebase/FCM/Drive/Cloudflare production hay điện thoại thật.

## Dữ liệu và rủi ro trước khi chạy production

- Hợp đồng tại `packages/contracts/src`, code `apps/api/src` và `apps/web/src` đã thay đổi. Schema cột Google Sheets cũ **không tương thích trực tiếp**: adapter sẽ báo lỗi khi tiêu đề không khớp. Có `pnpm schema:upgrade` để kiểm tra và `--apply` để thêm cột; chỉ nhận chính xác schema cũ được nhận diện, không chạy tự động. Đã kiểm thử đối chiếu tiêu đề 15/23 tab fda71d5 và đọc giả lập; **chưa chạy nâng cấp, ghi hoặc khôi phục trên Sheets thật**.
- Trước khi thử migration: tạo bản sao và kiểm tra phục hồi, dùng spreadsheet pilot cô lập, dừng/khóa các phiên ghi, xem `scripts/sheets-upgrade.ts`, chạy chế độ kiểm tra, đối chiếu cột/dữ liệu, sau đó mới xem xét `--apply`; kiểm tra lại `pnpm schema`, dữ liệu cũ và ghi/đọc mới. Không dùng bảng tiến độ làm database, không ghi secrets vào bàn giao.
- Thay đổi checklist/ca/permissions có thể ảnh hưởng dữ liệu lịch sử hoặc vai trò tùy chỉnh. Cần review độc lập quyền chi tiết và luồng đa vai trò; đặc biệt kiểm tra màn hình cho chức vụ tùy chỉnh chỉ có một phần quyền, quy tắc không tự nâng quyền, cạnh tranh đăng ký/hủy, lịch ca qua ngày và cấu hình cửa sổ đăng ký không hợp lệ.
- Cần kiểm thử đồng thời các thay đổi trên Firefox/Safari/iPhone; kiểm tra an toàn token lưu localStorage, logout từ xa, thiết bị bị khóa, thông báo FCM, thông báo khi website đóng và Firebase token thật.

## Việc tiếp theo

1. Kiểm tra `git status -sb`, `git log`, đọc đặc tả và mã trong **worktree T26**; review diff `fda71d5..85374ab` và xác minh nhánh chưa được push. Không reset checkout gốc hoặc ghi đè thay đổi của Antigravity.
2. Chạy lại các kiểm tra trong môi trường của mình. Xem các test T26 tại `tests/business.test.ts`, `tests/sheets.test.ts`, `tests/website.spec.ts`; bổ sung test cho các trường hợp biên và kiểm thử migrations trên dữ liệu pilot riêng.
3. Tiếp tục phần thiếu theo đối chiếu T25: ảnh minh chứng và file Drive, tài khoản mời/Firebase, thu hồi phiên từ xa, cấu hình/hạn checklist và các trạng thái còn thiếu, điều kiện đăng ký ca, báo cáo phân tích/Excel đầy đủ, thông báo và cấu hình nghiệp vụ chưa có. Không áp dụng tăng ca/ngày lễ khi chưa được chốt.
4. Chạy pilot T23 với tài khoản, thiết bị và dịch vụ thật được cấp; kiểm tra phục hồi/backup, race, quota và cập nhật kết quả vào bảng cùng `docs/HANDOFF.md`. Chưa triển khai hoặc push nhánh trong phiên này.
