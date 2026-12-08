# Cưng Tea DB V4 Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nâng cấp schema Google Sheets lên chuẩn V4 (23 bảng nghiệp vụ tách riêng + hỗ trợ tab tài liệu), áp dụng soft delete `Shifts.deletedAt`, chuẩn hóa `StockReportDetails.quantityStatus`, `Settings` dọc `key/value/valueType/meaning`, kiểm soát 1 thiết bị active/token và migrate + đối soát 100% dữ liệu live sang Google Sheet V4 Staging không mất dữ liệu.

**Architecture:** Giữ nguyên tương thích ngược với 15-tab (`readableSheets`) và 23-tab cũ (`legacySheets`) để đảm bảo đọc live và rollback an toàn; bổ sung layout `v4Sheets` (đọc/ghi theo header và giá trị RAW) trong `SheetsStore`; tách logic chuẩn hóa/khôi phục ca xóa mềm, kiểm toán 17 FK và đối soát sang module `apps/api/src/v4-migration.ts`.

**Tech Stack:** TypeScript, Zod, Hono, Cloudflare Workers/Durable Objects, Vitest, Google Sheets API v4 (`gsheets` CLI & `GoogleClient`).

**Spec:** `c:\Users\HUNG VO\Downloads\CungTea_V4_Kiem_tra_va_migration.md`

## Global Constraints

- Không sửa trực tiếp checkout `E:/cungteamanager`; làm việc trên worktree `E:/cungteamanager-t64`, nhánh `antigravity/t64-db-v4-migration`.
- Bảo toàn 100% ID gốc (`owner`, `store`, `system_sheet_commit`, UUID), timestamp ISO 8601 UTC có `T` và mili giây, không sửa tay dữ liệu live.
- Không cắt chuyển (cutover) production Worker trong lượt này; chỉ tạo backup live và V4 Staging + đối soát.
- Mọi thay đổi đều theo TDD (viết test thất bại trước khi sửa code).

---

### Task 1: Contracts, Domain Helpers & Seed (`packages/contracts/src/index.ts`, `apps/api/src/domain.ts`, `apps/api/src/seed.ts`)

- [ ] Viết test kiểm tra `entities.Shifts` hỗ trợ `deletedAt`, `entities.ShiftTemplates` hỗ trợ `note`, `isActiveShift`/`activeShifts`, `stockStatusFromQuantity`.
- [ ] Chạy test xác nhận fail.
- [ ] Cập nhật `packages/contracts/src/index.ts`, `apps/api/src/domain.ts`, `apps/api/src/seed.ts`.
- [ ] Chạy test xác nhận pass.

### Task 2: Soft Delete `Shifts.deletedAt` & Device Token Invariant (`apps/api/src/services.ts`, `apps/api/src/views.ts`, `apps/api/src/api.ts`)

- [ ] Viết test trong `tests/business.test.ts` cho soft delete ca làm, lọc `activeShifts` ở mọi luồng hoạt động/lịch/cron/dashboard/export, và tắt thiết bị khác cùng token khi bật active.
- [ ] Chạy test xác nhận fail.
- [ ] Cập nhật `services.ts`, `views.ts`, `api.ts`.
- [ ] Chạy test xác nhận pass.

### Task 3: Google Sheets Adapter V4 (`apps/api/src/infrastructure/google.ts`)

- [ ] Viết test trong `tests/sheets.test.ts` cho `v4Sheets` layout detection, header-based mapping, `v4-settings` dọc, `StockReportDetails.quantityStatus`, `Shifts.deletedAt`, RAW values, và `pending` recovery.
- [ ] Chạy test xác nhận fail.
- [ ] Cập nhật `apps/api/src/infrastructure/google.ts` giữ nguyên `readableSheets` (22 cột `ShiftSchedule`) và bổ sung `v4Sheets` + `v4SettingsSpec`.
- [ ] Chạy test xác nhận pass.

### Task 4: Thư viện & CLI Migration V4 (`apps/api/src/v4-migration.ts`, `scripts/sheets.ts`, `scripts/sheets-migrate-v4.ts`)

- [ ] Viết test trong `tests/v4-migration.test.ts` cho `prepareV4Database`, `auditV4Database`, `verifyV4Migration`, `buildV4SpreadsheetRequests`.
- [ ] Chạy test xác nhận fail.
- [ ] Triển khai `apps/api/src/v4-migration.ts`, cập nhật `scripts/sheets.ts` (`--v4`), tạo `scripts/sheets-migrate-v4.ts` và script `schema:migrate-v4` trong `package.json`.
- [ ] Bổ sung test trong `tests/preflight.test.ts` & `tests/quota.test.ts`.
- [ ] Chạy test xác nhận pass.

### Task 5: Backup Live, Migrate & Đối soát V4 Staging

- [ ] Copy backup nguyên trạng DB live (`1PHZRLeU7AUXnozEFIdyzail7oMsQp9YJwVFMs0JMYz8`).
- [ ] Đọc toàn bộ 15 tab live với `UNFORMATTED_VALUE --json`, parse qua `SheetsStore` (`readableSheets`).
- [ ] Chạy `prepareV4Database` + `auditV4Database`, tạo spreadsheet V4 Staging mới và ghi 25 tab qua `raw-batch`.
- [ ] Đọc ngược lại 23 bảng từ V4 Staging qua `SheetsStore` (`v4Sheets`), chạy `verifyV4Migration` & `auditV4Database` xác nhận khớp 100%.

### Task 6: Kiểm chứng toàn diện, Commit, Push & Bàn giao

- [ ] Chạy `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm exec wrangler deploy --env production --dry-run`, `git diff --check`.
- [ ] Cập nhật `docs/HANDOFF.md`, commit & push `antigravity/t64-db-v4-migration`.
- [ ] Cập nhật bảng theo dõi tiến độ (`1KuXOHI_IKefyN5k9SwI_XuYphohI4bbjQ0FohKZ3Veo`).
