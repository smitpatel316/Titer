# Titer Codebase Audit Backlog

Audited against `origin/main` (`9b3a6a64`, v2.0.35) on 2026-12-11. Covers five categories: **Bugs**, **Dead Code**, **Missing Logs**, **Bad Code Quality**, and **Bad UI**.

Note: M3 plugin groundwork modules (`src/plugins/review-view.tsx`, `src/plugins/ipc-guard.ts`, `src/plugins/host-fetch.ts`, `src/plugins/host-import.ts`, `src/plugins/secure-storage.ts`) are intentional M5 wire-up seams and are kept intact.

---

## 1. Bugs (`BL-01` – `BL-07`)

- [x] **BL-01** *(High, BUG + BAD_UI)* — **Uncaught export failure & stale format effect in `src/components/table-data-export-dialog.tsx`**
  - Added `error` state + `role="alert"` inline banner, added `initialFormat` (`selector.format`) to `useEffect` deps, cleared errors on format change/open, and caught + logged export failures via `logDiagnostic("table-data-export", err)`.
- [x] **BL-02** *(High, BUG)* — **Non-finite (`Infinity`/`NaN`) `width_in` / `height_in` bypass in `src-tauri/src/mcp.rs`**
  - Updated `export_graph` and `export_figure` to reject `!w.is_finite() || w <= 0.0` and `!h.is_finite() || h <= 0.0`.
- [x] **BL-03** *(Medium, BUG)* — **Timer leak & unguarded async `refresh()` in `src/components/ai-connections-dialog.tsx`**
  - Added `copyTimerRef` / `feedbackCopyTimerRef` cleared on re-copy, close, and unmount, plus `openRef` guards around async `refresh`, `copy`, `toggleToken`, and `copyFeedback` state updates.
- [x] **BL-04** *(Medium, BUG)* — **Unguarded async polling in `src/components/feedback-consent-dialog.tsx`**
  - Guarded `setOpen(false)` with a `cancelled` flag cleaned up alongside `clearInterval(timer)`.
- [x] **BL-05** *(Medium, BUG)* — **Unguarded async `refresh()` in `src/components/cloud-settings.tsx`**
  - Added `activeRef` guard in `refresh()` so closed/unmounted panels never update state after async completion.
- [x] **BL-06** *(Medium, BUG + MISSING_LOG)* — **Silent `deleteThread` failure in `src/lib/ai-chat-session.ts`**
  - Logged catch failures via `console.warn`, surfaced `"Could not delete the conversation."` via `this.error` + `this.onChange()` on error or `deleted === false`, and cleared `this.error` on success.
- [x] **BL-07** *(Medium, BUG / Panic safety)* — **Mutex poison panics & redundant `is_some()` + `.unwrap()` in Rust**
  - Added poison-tolerant `.lock()` helpers on `Projects` and `REngine` in `src-tauri/src/main.rs` and `McpState::lock` in `src-tauri/src/mcp.rs`, converted `cloud.rs` and `cloud_box.rs` locks to `.unwrap_or_else(|e| e.into_inner())`, and replaced `.is_some()` + `.unwrap()` in `main.rs` and `mcp.rs:list_jobs` with pattern matching.

---

## 2. Dead Code (`BL-08` – `BL-11`)

- [x] **BL-08** *(Low, DEAD_CODE)* — **Unused import in `src-tauri/src/ai.rs`**
  - Removed unused `provider_error_message` import.
- [x] **BL-09** *(Low, DEAD_CODE)* — **Unused items in `src-tauri/src/cloud.rs` & `src-tauri/src/cloud_box.rs`**
  - Removed `delete_byo_credentials`, `RemoteEntry::file`, `RemoteEntry::folder`, unused `CloudProvider::{provider_id, account}` methods, `MockProvider.account`, and `BOX_SCOPE_READONLY`; gated `mock_remote_edit` under `#[cfg(test)]`.
- [x] **BL-10** *(Low, DEAD_CODE)* — **Test-only / over-visible functions in `src-tauri/src/flow.rs` & `flow_store.rs`**
  - Gated `import_fcs_file` (`flow.rs`) and `readable_columns` (`flow_store.rs`) under `#[cfg(test)]`, and made `import_fcs_sample` private.
- [x] **BL-11** *(Low, DEAD_CODE)* — **Unused TypeScript exports across `src/`**
  - Removed verified zero-caller exports across `calcvars.ts` (including unused `parseCell` import), `cloud.ts`, `feedback-ui.ts`, `info-sheets.ts`, `preferences.ts`, `prism-nudge.ts`, `project-search.ts`, `axis-dates.ts`, `stats/column/base.ts`, `stats/types.ts`, `stats/xy/nonlinear-fit.ts`, `views/analyses/wizards.ts`, `views/graphs/plot-helpers.ts`, and `workflows/types.ts`.
  - Retained `cloudCreateFolder`, `cloudMove`, `cloudRevisions` in `src/native.ts` because `tests/checks.ts` explicitly verifies their camelCase IPC argument keys against `src-tauri/src/main.rs`.

---

## 3. Missing Logs (`BL-12` – `BL-17`)

- [x] **BL-12** *(High, MISSING_LOG)* — **Silent `.catch(() => {})` in `src/store/mcp-publish.ts`**
  - Replaced all 4 silent `.catch(() => {})` calls with `console.warn("[titer/mcp-publish] publish failed:", err)`.
- [x] **BL-13** *(High, MISSING_LOG)* — **Silent `.catch(() => {})` on `mcpCompleteJob` in `src/store/mcp-dispatch.ts`**
  - Logged warnings with `job.job_id` when `mcpCompleteJob` fails.
- [x] **BL-14** *(Medium, MISSING_LOG)* — **Diagnostic logging helper in `src/lib/error-log.ts` & `src/store/use-document.ts`**
  - Added path-scrubbed non-throwing `logDiagnostic(context, err)` in `error-log.ts` and wired it into save, copy, duplicate, family, template, backup-write, backup-corrupt, and apply-method catch blocks in `use-document.ts`.
- [x] **BL-15** *(Medium, MISSING_LOG)* — **Silent thread storage catches in `src/lib/ai-chat-session.ts`**
  - Logged warnings in `loadThreads`, `renameThread`, and `persistCurrentThread` without poisoning `saveQueue`.
- [x] **BL-16** *(Medium, MISSING_LOG)* — **Silent `let _ =` on session saves & R engine IPC emits in `src-tauri/src/main.rs`**
  - Logged errors via `eprintln!("titer: ...")` on `save_session` and `r-eval`/`r-interrupt`/`r-cancel`/`r-reset`/`no-windows` emits.
- [x] **BL-17** *(Medium, MISSING_LOG)* — **Silent `let _ =` on MCP activity/error logs & permissions in `src-tauri/src/mcp.rs`**
  - Logged failures via `eprintln!("titer-mcp: ...")` in `log_call`, `log_event`, and `set_permissions`.

---

## 4. Bad Code Quality (`BL-18` – `BL-19`)

- [x] **BL-18** *(Medium, CODE_QUALITY)* — **Eliminate all `cargo clippy` warnings in `src-tauri`**
  - Fixed all Clippy warnings across `mcp.rs`, `main.rs`, `cloud.rs`, `flow.rs`, `flow_store.rs`, `flow_gating.rs`, `flow_export.rs`, `backup.rs`, `updater.rs`, `ai.rs`, `ai_chat_threads.rs`, and `ai_chat_tools.rs`. `cargo clippy --offline` reports **0 warnings**.
- [x] **BL-19** *(Low, CODE_QUALITY)* — **Verify `broker/` and `feedback-server/` pass `cargo clippy --offline` cleanly**
  - Added `Default` impls for `RateLimiter` / `DedupeSet` and simplified `?` / range checks. Both crates report **0 warnings**.

---

## 5. Bad UI / UX / Accessibility (`BL-20` – `BL-24`)

- [x] **BL-20** *(High, BAD_UI)* — **Prevent vertical clipping in `<Dialog>` (`src/ui/dialog.tsx`)**
  - Added `max-h-[calc(100dvh_-_2rem)] overflow-y-auto` to `<dialog>` so tall dialogs stay scrollable.
- [x] **BL-21** *(Medium, BAD_UI)* — **Fix misleading Trash icon & pending guard on `"New chat"` in `src/components/ai-chat-panel.tsx`**
  - Replaced `<TrashIcon />` with `<PlusIcon />` on the `"New chat"` button and disabled it while `chat.pending`.
- [x] **BL-22** *(Medium, BAD_UI)* — **Visual `"Copied"` feedback on AI reply Copy button (`src/components/ai-chat-panel.tsx`)**
  - Added cleaned-up 2s `"Copied"` state swapping `<CopyIcon />` for `<CheckIcon />` and updating `aria-label` / `title`.
- [x] **BL-23** *(Medium, BAD_UI / A11Y)* — **Keyboard arrow navigation in `src/components/tab-bar.tsx`**
  - Added `ArrowLeft` / `ArrowRight` / `Home` / `End` tab switching and DOM focus management (`tabRefs`), retaining `tabIndex={0}` for keyboard reachability per `tests/checks.ts`.
- [x] **BL-24** *(Low, BAD_UI)* — **Inline error feedback on table data export failure (`src/components/table-data-export-dialog.tsx`)**
  - Completed with `BL-01`.

---

## Verification Summary (2026-12-11)

- `npm run check` (`tsc --noEmit`): 0 errors
- `npm run lint` (`eslint src`): 0 errors (79 warnings)
- `npx vite build`: succeeded
- `npm test` (`TITER_ALLOW_MISSING_CORPUS=1`, `NO_PROXY=127.0.0.1,localhost`):
  - `tests/checks.ts`: **1905/1905 checks passed** (including all R-package checks against local `webr-repo/`)
  - `tests/cloud.ts`: passed
  - `tests/prism.ts`: 30/30 passed
  - `tests/prism-regen.ts`: 126/126 passed
  - `tests/prism-write.ts`: 31/31 passed
  - `tests/pzfx-write.ts`: 58/58 passed
  - `tests/reference.ts`: passed
  - `tests/parity.ts`: 6/6 passed (external `PRISM_TEST_CORPUS_PRISM10` sweep skipped via `TITER_ALLOW_MISSING_CORPUS=1`)
  - `tests/packages.ts`: 220/220 passed
  - `tests/mcp-coverage-180.ts`: 109/109 rows passed (102 `titer_*` tools, 13 allowlist groups, 61 schema/runner keys)
  - `tests/sample-size-power.ts`: passed
  - `npm run test:workflows`: passed
  - `npm run test:converter`: 244/244 + 82/82 passed
- `cargo clippy --offline` (`src-tauri`, `broker`, `feedback-server`): 0 warnings
- `cargo test --offline --locked` (`src-tauri`, with `NO_PROXY=127.0.0.1,localhost`): 357 passed, 0 failed, 1 ignored
- `cargo test --offline` (`broker`): 17 passed, 0 failed
- `cargo test --offline` (`feedback-server`): 20 passed, 0 failed

---

## Deferred / Larger Architectural Items (Completed 2026-12-11)

- [x] **Split monolithic Rust modules**:
  - Decomposed `src-tauri/src/main.rs` (4,401 lines -> 934 lines) into focused modules: `session.rs` (111), `file_io.rs` (546), `clipboard.rs` (964), `cloud_commands.rs` (366), `platform.rs` (445), `r_engine.rs` (216), and `main_tests.rs` (873).
  - Decomposed `src-tauri/src/mcp.rs` (18,517 lines -> 1,906 lines) into `src-tauri/src/mcp/*.rs` using `rmcp` `ToolRouter` composition (`Self::tools_read() + Self::tools_tables() + Self::tools_analyses() + Self::tools_graphs()`): `settings.rs` (1,399), `clients.rs` (755), `args.rs` (2,234), `readers.rs` (1,203), `tools_read.rs` (2,404), `tools_tables.rs` (1,057), `tools_analyses.rs` (1,140), `tools_graphs.rs` (1,843), and `tests.rs` (4,646).
  - Added `tests/rust-source.ts` (`readRustMainSource()`, `readRustMcpSource()`) and updated Rust source pins in `tests/checks.ts`, `tests/mcp-coverage-180.ts`, and `tests/sample-size-power.ts` with zero weakened assertions (converting `mcp-readonly-split` to sorted set equality so submodule order never flakes while keeping the exact 26-tool set intact); restored `pub(crate) fn import_fcs_sample` in `src-tauri/src/flow.rs` and `SUPPORT_EMAIL` in `src/lib/feedback-ui.ts` caught by the full `tests/checks.ts` sweep.
- [x] **Add ESLint gate**:
  - Added `eslint@^9`, `@eslint/js@^9`, `typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-jsx-a11y`, and `globals` to `package.json` (`"lint": "eslint src"`), configured `eslint.config.mjs`, and wired `npm run lint` into `.github/workflows/release.yml` (`check` and `linux` jobs).
  - Fixed all ESLint errors (0 errors remaining), including 2 real `react-hooks/rules-of-hooks` bugs (`src/views/analyses/analysis-results-view.tsx`, `src/views/tables/table-view.tsx`), 1 unreachable duplicate `case "sextic":` (`src/views/graphs/fitted-curve.ts`), missing slider ARIA value props (`src/components/drawing-objects.tsx`), unused constant export (`src/stats/types.ts`), 8 `prefer-const` bindings, 6 `no-useless-escape` regexes, 4 `no-unused-expressions` statements, 6 documented intentional ASCII `no-control-regex` sanitizers, and 5 stale `eslint-disable` comments.
- [x] **Build `webr-repo/` locally for offline R package tests**:
  - Built vendored `webr-repo/` via `./scripts/build-webr-repo.sh` (`webr-repo/MANIFEST.json`, 72 packages / 88.9 MB in `webr-repo/bin/emscripten/contrib/4.6`), unlocking the full unfiltered `tests/checks.ts` (1,905/1,905) and `tests/packages.ts` (220/220) suites.
