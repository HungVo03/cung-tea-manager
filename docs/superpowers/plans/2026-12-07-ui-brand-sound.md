# T51 — Implementation Plan

> **For agentic workers:** Follow TDD (failing test first -> minimal implementation -> verify pass -> refactor) in worktree `E:/cungteamanager-t51` (`antigravity/t51-ui-brand-sound`).

**Goal:** Synchronize Cưng Tea Manager's UI tokens, motion, Brand Sound («Cưng Chime & Boba Pop»), Lucian #408 Account Menu, and Admin Stock Batch Restock (`POST /api/v1/stock-batches`) without changing the 15-tab Google Sheets schema.

**Spec:** `docs/superpowers/specs/2026-12-07-ui-brand-sound-design.md`

- [ ] Task 1: Backend & Contracts — `POST /api/v1/stock-batches` + latest-per-ingredient dashboard aggregation (TDD)
- [ ] Task 2: Brand Sound «Cưng Chime & Boba Pop» Web Audio module & preview UI (TDD)
- [ ] Task 3: Synchronize colors, CSS tokens, `crafting-ui` polish & `today-tabs` sliding indicator
- [ ] Task 4: Header Menu — Port Lucian `#408` Account Menu
- [ ] Task 5: Admin UI — New Stock Batch Restock dialog & stock status bar
- [ ] Task 6: Full verification (`lint`, `typecheck`, `test`, `build`, `test:e2e`, `wrangler dry-run`, `HANDOFF.md`, commit)
