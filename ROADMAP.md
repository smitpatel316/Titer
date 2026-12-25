# Titer Next Roadmap

Planned on 2026-12-11 against `main` (`12534bd1`, v2.0.35), building on the completed codebase audit (`BACKLOG.md`: `BL-01`–`BL-24`, ESLint gate, vendored `webr-repo/`, and `main.rs`/`mcp.rs` modularization).

---

## Track 1 — Guided Statistical Test Advisor UI ("Which test should I run?") *(Completed)*

- **Motivation:** `src/lib/guidance.ts` already implements the complete `recommendTests()` decision engine and `GUIDANCE_QUESTIONS` taxonomy (30+ pinned test-selection scenarios covering compare, associate, predict, survival, distribution, curve fitting, and dimensionality reduction/clustering), plus plain-language explanations in `src/stats/report/conclusion.ts`. However, users had no UI dialog to consult the advisor or launch a recommended analysis directly onto their open table.
- **Delivered:**
  - Exported branch-aware question filtering (`visibleGuidanceQuestions`, `pruneGuidanceAnswers`) in `src/lib/guidance.ts`.
  - Added table-compatibility & picker mapping helpers (`pickerValueForAnalysis`, `tableTypesSupportingAnalysis`) in `src/views/analyses/index.ts`.
  - Added `TestAdvisorDialog` (`src/components/test-advisor-dialog.tsx`), reachable from **Analysis ▸ Which test should I run?…** (`src/app-menu.ts`) and from the **New Analysis** modal header (`src/components/app-shell.tsx`), with one-click launching on compatible open tables and direct Shapiro-Wilk normality-check shortcuts.

---

## Track 2 — Hosted AI Chat Tool Calling for OpenAI & Google Gemini *(Completed)*

- **Motivation:** After `seq 684` added Anthropic hosted tool support, `list_hosted_tool_models` in `src-tauri/src/ai_provider.rs` enabled in-app chat tools (Tier 1–4 MCP tools) only for `OpenRouter` and `Anthropic`, leaving `OpenAI` and `Google Gemini` users text-only despite `genai` supporting both tool-calling adapters.
- **Delivered:**
  - Added `list_openai_tool_models` (`GET {base}models` with Bearer auth, filtering text models and excluding legacy non-tool families `gpt-3.5-turbo-instruct`, `o1-mini`, `o1-preview`) in `src-tauri/src/ai_provider.rs`.
  - Added `list_gemini_tool_models` (`GET {base}models` with `x-goog-api-key` auth, requiring `generateContent` capability and text Gemini models) in `src-tauri/src/ai_provider.rs`.
  - Dispatched `AiProvider::OpenAi` and `AiProvider::Gemini` in `list_hosted_tool_models` with synthetic HTTP server tests mirroring `anthropic_tool_models_come_from_the_models_list`.

---

## Track 3 — Zero-Warning ESLint & Keyboard Accessibility Sweep *(Completed)*

- **Motivation:** `eslint.config.mjs` previously exited with 0 errors and **79 warnings** (37 `react-hooks/exhaustive-deps` plus 42 `jsx-a11y` interactive-element/focus warnings).
- **Delivered:**
  - Resolved all 37 `react-hooks/exhaustive-deps` warnings via memoized `useZoom` setters (`src/store/use-zoom.tsx`) and clean ref/dependency stabilization across `use-document.ts`, `app-menu.ts`, `use-analysis.ts`, `figure-view.tsx`, `panel-plot.tsx`, `graph-view.tsx`, `project-sidebar.tsx`, `grid.tsx`, `app-shell.tsx`, and dialogs.
  - Resolved all 42 `jsx-a11y` warnings with accessible modal backdrop handling, keyboard handlers, focusable ARIA headers/options (`grid.tsx`, `analysis-results-view.tsx`, `drawing-objects.tsx`, `figure-view.tsx`, `table-view.tsx`), and native `<dialog>` event listeners (`src/ui/dialog.tsx`).
  - Promoted `react-hooks/exhaustive-deps` and the 4 `jsx-a11y` rules to `"error"` in `eslint.config.mjs`, tightened `"lint": "eslint src --max-warnings 0"` in `package.json`, and added `tests/ui/dialogs-a1y.spec.ts`.

---

## Track 4 — Frontend Monolith Decomposition, CLI Export Expansion & OpenAI-Compat AI Tools *(Completed)*

- **Motivation:** While Rust (`main.rs`, `mcp.rs`) had already been modularized, four frontend files exceeded 3,400 lines, headless `titer export` only handled single-table CSV, and OpenAI-compatible AI providers lacked `list_hosted_tool_models` dispatch.
- **Delivered:**
  - Decomposed `src/views/analyses/wizards.ts` (6,709 L → 9 domain modules under `src/views/analyses/wizards/` + 135 L barrel), `src/stats/xy/nonlinear-regression.ts` (3,772 L → 3 modules: `nonlinear-regression.ts` 1,025 L, `nonlinear-helpers.ts` 2,211 L, `nonlinear-global.ts` 988 L), `src/store/mcp-dispatch.ts` (3,425 L → 5 modules: 617–1,615 L), and `src/store/use-document.ts` (4,077 L → `use-document.ts` 3,762 L + `document-helpers.ts` 226 L + `document-import.ts` 1,407 L), backed by `tests/ts-source.ts`.
  - Expanded headless `titer export` (`src-tauri/src/cli.rs`, `src-tauri/tauri.conf.json`) to support `--format csv|tsv|json` and `--all` directory export with filename sanitization and deduplication.
  - Added `list_openai_compat_tool_models` in `src-tauri/src/ai_provider.rs`, enabling hosted AI chat tool calling for `DeepSeek`, `Qwen`, `Kimi`, `Glm`, and `Muse` alongside `OpenAI`, `Gemini`, `Anthropic`, and `OpenRouter`.

---

## Track 5 — Rust `flow_get_base_column` IPC Fix & Zero-Warning Clippy Gate *(Completed)*

- **Delivered:**
  - Registered `flow_store::flow_get_base_column` in `tauri::generate_handler![]` (`src-tauri/src/main.rs`) so `src/flow/store.ts` base-column fluorescence stats work on desktop builds.
  - Resolved the `clippy::doc_lazy_continuation` doc-comment warning in `src-tauri/src/session_gate.rs`.
  - Promoted CI `cargo clippy` in `.github/workflows/release.yml` to `-- -D warnings` with Track 5 regression pins in `tests/checks.ts`.

---

## Track 6 — Bundle Code-Splitting & Cold-Startup Performance *(Completed)*

- **Delivered:**
  - Fixed Vite 8 native config warning in `vite.config.ts` (`./scripts/inline-plugin-isolation.ts`).
  - Eliminated `[INEFFECTIVE_DYNAMIC_IMPORT]` on `src/plugins/loader.ts` by switching `src/marketplace/wiring.ts` to static imports.
  - Lazy-loaded `AiChatPanel` (`src/components/inspector.tsx`), `TerminalPanel` (`src/components/app-shell.tsx`, mounted on first open while keeping persistent shell state), and optional workspace views `GalleryView`, `AnalysisView`, `GraphView`, `FigureView`, and `SampleView` (`src/components/workspace.tsx`) under `React.Suspense`.
  - Reduced the main Vite entry bundle `dist/assets/index-*.js` from `4,122.25 kB` (`1,235.84 kB` gzip) to `1,555.82 kB` (`464.97 kB` gzip), splitting out `ai-chat-panel` (`878.29 kB`), `terminal-panel` (`336.69 kB`), `graph-view`, `figure-view`, `sample-view`, `gallery-view`, `analysis-view`, and `analysis-results-view`.

---

## Track 7 — Remaining Monolith & Test-Suite Modularization *(Completed)*

- **Delivered:**
  - Decomposed `src/stats/xy/nonlinear-fit.ts` (3,559 L → 765 L barrel + fit runner) into `src/stats/xy/nonlinear-models.ts` (2,137 L) and `src/stats/xy/nonlinear-options.ts` (1,022 L).
  - Extracted analysis parameter schemas and strict validation from `src/lib/project-file.ts` (3,116 L → 3,216 L) into `src/lib/project-file-params.ts` (811 L).
  - Extracted pure multi-tab state & reducer helpers (`createTabsMachine`, `tabTitle`, `tabInfos`, `adjacentProjectTab`) from `src/store/use-project-store.tsx` (3,211 L → 4,322 L) into `src/store/project-tabs.ts` (208 L).
  - Created `tests/checks/` submodule architecture (`tests/checks/types.ts`, `tests/checks/tracks.ts`, `tests/checks/ai-chat.ts`) wired into `tests/checks.ts` with all Track 1–7 pins intact.

---

## Track 8 — Flow Cytometry Hardening & Expanded Playwright UI Coverage *(Completed)*

- **Delivered:**
  - Added Rust unit coverage (`base_column_reflects_compensation_without_display_transform` in `src-tauri/src/flow_store.rs`) and TypeScript store coverage (`InMemoryFlowStore.getBaseColumn` vs `getColumn` in `tests/checks/tracks.ts`) proving compensated base fluorescence stays untransformed beneath display transforms.
  - Added `tests/ui/analysis-wizard.spec.ts` (`analysis-wizard.html`, `analysis-wizard-fixture.tsx`) verifying `AnalysisWizard` Back/Next/Run navigation, `edit-analysis-params` in-place updates, and Escape cancellation in Playwright.

---

## Track 9 — `v2.0.37` Release Preparation *(Completed)*

- **Delivered:**
  - Bumped release version to `2.0.37` across `package.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, and `CITATION.cff`.
  - Added the `2.0.37` What's New entry in `src/lib/whats-new.ts` covering Guided Test Advisor, expanded AI tool calling, headless CLI exports, code-splitting startup gains, accessibility fixes, and the `flow_get_base_column` desktop fix.
  - Updated `tests/checks.ts` What's New assertions, added `track 9` version-sync verification in `tests/checks/tracks.ts`, and verified all TypeScript, ESLint, Vite, `npm test`, Playwright UI, and Rust Clippy/test gates.

---

## Track 10 — Guided Test Advisor MCP Surface (`titer_recommend_tests`) & Table-Aware Pre-Fill *(Completed)*

- **Delivered:**
  - Added read-only `titer_recommend_tests` MCP tool (schema in `src-tauri/src/mcp/args.rs`, handler in `src-tauri/src/mcp/tools_analyses.rs`, dispatch in `src/store/mcp-dispatch-project.ts` & `src/store/mcp-dispatch.ts`, and AI chat read-only tool group wiring) with optional `table_id` compatibility checking.
  - Added table-structure inference (`countPopulatedDatasets`, `inferGuidanceFromTable`) and validation (`parseGuidanceAnswers`) in `src/lib/guidance.ts`, and pre-populated `TestAdvisorDialog` (`src/components/test-advisor-dialog.tsx`) with a `"Match table"` quick-reset button.

---

## Track 11 — Headless CLI Expansion (`titer inspect` & `titer validate`) *(Completed)*

- **Delivered:**
  - Registered `inspect <project> [--json]` and `validate <file...> [--json]` subcommands in `src-tauri/tauri.conf.json` (`plugins.cli.subcommands`).
  - Implemented `inspect_project_file`, `validate_project_file`, `validate_project_files`, and unified extension validation (`check_project_extension`) in `src-tauri/src/cli.rs` with text + JSON output and Rust unit tests covering valid projects, dangling node references, malformed table schemas, Prism file refusal, and mixed batch exit status.
  - Added Track 11 verification pins in `tests/checks/tracks.ts`.

---

## Track 12 — Second-Wave Cold-Startup Code-Splitting *(Completed)*

- **Delivered:**
  - Lazy-loaded 18 modal-only dialogs in `src/components/app-shell.tsx` (`ConverterDialog`, `ExportAllDialog`, `TableDataExportDialog`, `AiConnectionsDialog`, `MarketplaceDialog`, `PluginPanelDialog`, `WelcomeDialog`, `RemotePickerDialog`, `CloudSettingsDialog`, `AnalysisWizard`, `ReanalysisDialog`, `WandDialog`, `SimulateDataDialog`, `SampleSizePowerDialog`, `TestAdvisorDialog`, `RegenerateGraphsDialog`, `ScriptDialog`, `PreferencesDialog`) wrapped in `React.Suspense` and mounted only while active.
  - Reduced the main entry chunk `dist/assets/index-*.js` from `1,559.87 kB` (`466.09 kB` gzip) to `1,429.10 kB` (`426.83 kB` gzip) and `dist/assets/use-project-store-*.js` from `1,161.86 kB` (`369.84 kB` gzip) to `794.79 kB` (`252.40 kB` gzip), splitting out ~500 kB into on-demand chunks with 0 Vite build warnings.
  - Added Track 12 verification pins in `tests/checks/tracks.ts`.

---

## Track 13 — Rust `--all-targets` Zero-Warning Clippy & Zero-Error Playwright Hygiene *(Completed)*

- **Delivered:**
  - Eliminated all Rust test-target Clippy warnings across `src-tauri` (`cloud_box.rs`, `flow.rs`, `flow_store.rs`, `mcp/tests.rs`, `cli.rs`), `broker/src/lib.rs`, and `feedback-server/src/lib.rs`, passing `cargo clippy --all-targets -- -D warnings` with 0 warnings on all 3 crates. Enforcement originally covered only `src-tauri` in `.github/workflows/release.yml` (seq 739); the check job now enforces `--all-targets -- -D warnings` on all 3 crates, and the Rust toolchain is pinned (`dtolnay/rust-toolchain@1.99.1` in every job) so a new stable clippy lint surfaces on a deliberate pin bump, not first at tag time.
  - Extracted pure `MockAiTransport` into `tests/ui/mock-ai-transport.ts` (eliminating duplicate `createRoot` / `removeChild` errors in `ai-chat-appshell-fixture.tsx`) and added `transformCallback` + `metadata` to `tests/ui/project-dialogs.spec.ts`. The zero-`pageerror` assertions originally covered only a handful of tests and nothing guarded `console.error` (seq 740); every spec now imports `test`/`expect` from the shared auto-fixture in `tests/ui/fixtures.ts`, which fails any test with a `pageerror` or a `console.error`.
  - Added Track 13 verification pins in `tests/checks/tracks.ts`.

---

## Track 14 — Expanded Playwright UI Coverage for Core Views & Dialogs *(Completed)*

- **Delivered:**
  - Added `tests/ui/power-and-export.spec.ts` (`power-and-export.html`, `power-and-export-fixture.tsx`) testing `SampleSizePowerDialog` (calculation, solve-mode switching, test switching, Escape dismissal) and `TableDataExportDialog` (XML vs delimited options toggling and Escape dismissal) with zero `pageerror` assertions.
  - Added `tests/ui/graph-and-figure.spec.ts` (`graph-and-figure.html`, `graph-and-figure-fixture.tsx`) testing `GraphView` live Plotly chart rendering + view switching and `FigureView` live panel + missing-graph placeholder recovery & removal with zero `pageerror` assertions.
  - Added Track 14 verification pins in `tests/checks/tracks.ts`.

---

## Track 15 — Remaining Monolith & `tests/checks.ts` Modularization *(Completed, re-scoped — seq 741)*

- **Delivered:**
  - Decomposed `src/views/graphs/format-sections.tsx` (2,302 L → 7-line barrel) into 4 cohesive domain modules: `src/views/graphs/format-sections-shared.tsx` (183 L), `src/views/graphs/format-sections-stats.tsx` (1160 L), `src/views/graphs/format-sections-data.tsx` (816 L), and `src/views/graphs/format-sections-style.tsx` (1029 L), wired into `readFormatSectionsSource()` in `tests/ts-source.ts`.
  - Extracted the self-contained headless CLI checks block from `tests/checks.ts` into `tests/checks/cli.ts` (125 L) (`registerCliChecks`) and added Track 15 verification pins in `tests/checks/tracks.ts`.
- **Re-scope (seq 741):** the originally planned split of `src-tauri/src/mcp/tests.rs` into domain submodules was NOT delivered in this track — it was still a single file (4,875 L) at the time — and the earlier "(Completed)" marking silently omitted it. That split is moved to Track 20's scope below; Track 15 is completed only for the two items above.

---

## Track 16 — Floating Notes MCP Surface (`titer_read_floating_notes`, `titer_add_floating_note`, `titer_update_floating_note`, `titer_delete_floating_note`) *(Completed)*

- **Motivation:** Titer supports color-coded sticky notes (`FloatingNote`: `{ id, text, color, x, y }`) pinned to any sheet node with full project Undo, yet no MCP read or write tools existed for agents to inspect, annotate, edit, or remove floating review notes.
- **Delivered:**
  - Added read-only `titer_read_floating_notes` (`ReadFloatingNotesArgs` in `src-tauri/src/mcp/args.rs`, `read_floating_notes` in `src-tauri/src/mcp/readers.rs`, handler in `src-tauri/src/mcp/tools_read.rs`, AI chat read-only summary in `src-tauri/src/ai_chat_tools.rs`).
  - Added mutating `titer_add_floating_note`, `titer_update_floating_note`, and `titer_delete_floating_note` (`src-tauri/src/mcp/tools_graphs.rs`) and frontend dispatch handlers (`executeAddFloatingNote`, `executeUpdateFloatingNote`, `executeDeleteFloatingNote` in `src/store/mcp-graphs.ts`, wired in `src/store/mcp-dispatch-types.ts` and `src/store/mcp-dispatch.ts`) backed by `updateFloatingNotes`.
  - Updated allowlist (`graphs` group), server instructions, UI copy, README, and counts (`103 → 107` total; `27 → 28` read-only; `76 → 79` mutating; `30 → 31` default chat tools) plus Rust unit/HTTP tests and `track 16` pin in `tests/checks/tracks.ts`.

---

## Track 17 — Headless CLI Project Diff (`titer diff <left> <right> [--json]`) *(Completed)*

- **Motivation:** Alongside `inspect`, `validate`, `convert`, and `export`, headless workflows benefit from a structural diff command comparing two `.hlx` / `.pzt` projects without launching the GUI.
- **Delivered:**
  - Registered `diff <left> <right> [--json]` in `src-tauri/tauri.conf.json` (`plugins.cli.subcommands`) with POSIX exit codes (`0` identical, `1` different, `2` error) in `src-tauri/src/cli.rs`.
  - Implemented `diff_project_files` in `src-tauri/src/cli.rs` comparing nodes (`added`/`removed`/`modified`), columns, row counts, changed cell counts, frozen state, floating notes, analyses, graphs, figures, and info sheets with Rust unit tests and `track 17` pin in `tests/checks/tracks.ts`.

---

## Track 18 — Third-Wave Cold-Startup Code-Splitting *(Completed)*

- **Motivation:** Remaining selector/prop-gated dialogs in `AppShell` and static imports of `writePrism` (and its report helpers) still inflated the initial entry bundle (`index-*.js`).
- **Delivered:**
  - Lazy-loaded 11 additional gated dialogs in `src/components/app-shell.tsx` (`ConvertToNestedDialog`, `ConvertNestedImportDialog`, `CloneGraphDialog`, `SavedLayoutsDialog`, `SavePromptDialog`, `TemplateDialog`, `RenameDialog`, `ConflictDialog`, `StartupGuideDialog`, `BackupRecoveryDialog`, `ImportDialog`) and `ImportDialog` in `src/views/tables/grid.tsx` under `React.Suspense`.
  - Extracted lightweight `src/lib/prism-write-report.ts` (`PrismWriteIssue`, `PrismWriteReport`, `PrismWriteResult`, `formatWriteReport`) re-exported from `src/lib/prism-write.ts`, and switched `src/store/use-document.ts`, `src/store/mcp-document.ts`, and `src/components/converter-dialog.tsx` to dynamic `import("../lib/prism-write")`.
  - Reduced the main entry chunk `dist/assets/index-*.js` from `1,429.09 kB` (`426.85 kB` gzip) to `1,346.36 kB` (`402.04 kB` gzip), splitting out `import-dialog` (`26.95 kB`), `prism-write` (`19.08 kB`), `startup-guide-dialog`, `saved-layouts-dialog`, and 7 more dialog chunks with 0 Vite build warnings, plus `track 18` pin in `tests/checks/tracks.ts`.

---

## Track 19 — Expanded Playwright UI Coverage (`ProjectSearch`, `InfoSheetView`, `FloatingNotesLayer`, `SimulateDataDialog`, `WandDialog`) *(Completed)*

- **Motivation:** Five interactive UI surfaces (`InfoSheetView`, `FloatingNotesLayer`, `ProjectSearch`, `SimulateDataDialog`, `WandDialog`) previously lacked browser Playwright test coverage.
- **Delivered:**
  - Added `tests/ui/notes-info-search.spec.ts` (`notes-info-search.html`, `notes-info-search-fixture.tsx`) exercising `InfoSheetView` constants/notes editing, `FloatingNotesLayer` add/edit/color/delete, and `ProjectSearch` filtering/navigation/Escape dismissal with zero `pageerror` assertions.
  - Added `tests/ui/simulate-and-wand.spec.ts` (`simulate-and-wand.html`, `simulate-and-wand-fixture.tsx`) exercising `SimulateDataDialog` distribution/table-type/validation controls and `WandDialog` preview/apply/prefix/Escape flows with zero `pageerror` assertions, plus `track 19` pin in `tests/checks/tracks.ts`.

---

## Track 20 — Vector Export, `mcp/tests.rs`, & `tests/checks.ts` Modularization *(Completed)*

- **Motivation:** `src/lib/vector-export.ts` (`2,052` lines), `src-tauri/src/mcp/tests.rs` (`4,875` lines), and `tests/checks.ts` (over 77,000 lines) remained large monolithic files that benefit from focused domain decomposition.
- **Delivered:**
  - Split `src/lib/vector-export.ts` (`35`-line barrel re-export) into `src/lib/vector-export-color.ts` (`215` lines), `src/lib/vector-export-svg.ts` (`1,150` lines), `src/lib/vector-export-pdf.ts` (`389` lines), and `src/lib/vector-export-eps.ts` (`199` lines).
  - Split `src-tauri/src/mcp/tests.rs` (`4,875` lines, `110` tests — moved from Track 15 per seq 741) into `src-tauri/src/mcp/tests/mod.rs` (`251` lines), `readers.rs` (`1,145` lines), `tools_and_jobs.rs` (`1,114` lines), `http_smoke.rs` (`1,966` lines), `allowlist_and_settings.rs` (`1,036` lines), and `feedback_and_backup.rs` (`685` lines), updating `tests/rust-source.ts` (`MCP_TEST_SUBMODULES`) so all Rust source pins remain intact.
  - Extracted `tests/checks/terminal.ts` (`163` lines, `registerTerminalChecks`) and `tests/checks/launch-dialog.ts` (`129` lines, `registerLaunchDialogChecks`) from `tests/checks.ts` (`88,819` lines), wired in `tests/checks.ts` with `track 20` pin in `tests/checks/tracks.ts`.

---

## Track 21 — Shared Utilities & Plugin/Graph Helper Cleanup *(Completed)*

- **Delivered:**
  - Consolidated duplicate `deepCopy` and `uniqueName` helpers into zero-dependency `src/lib/clone-utils.ts` across `src/lib/batch-analysis.ts`, `src/lib/clone-graph.ts`, `src/lib/graph-unify.ts`, `src/lib/wand.ts`, and `src/store/use-project-store.tsx`.
  - Consolidated duplicate `plainError` and `isRecord` helpers into `src/plugins/errors.ts` across `src/plugins/host-fetch.ts`, `src/plugins/host-import.ts`, `src/plugins/plugin-host.ts`, and `src/plugins/secure-storage.ts`.
  - Consolidated duplicate `coef` lookup into `src/views/graphs/plot-helpers.ts` for `binding-curve.ts`, `fitted-curve.ts`, and `logistic-curve.ts`.
  - Extracted `copyTextToClipboard` into `src/lib/clipboard-text.ts` and wired it into `CopyMethods` (`src/views/analyses/analysis-results-view.tsx`), with `track 21` pin in `tests/checks/tracks.ts`.

---

## Track 22 — Info Sheet Search & `#i` Filter Across Project Search *(Completed)*

- **Delivered:**
  - Added `#i` (`Info sheets`) kind filter to `FILTERS` / `KINDS` in `src/lib/search.ts` and the funnel filter menu in `src/components/project-search.tsx`.
  - Indexed Info Sheet constant names, constant values, and info notes across both `src/lib/search.ts` and `src/lib/project-search.ts` (`"info"` search field), keeping `#n` listing and `#c` cells-only exclusion intact.
  - Added `track 22` pins in `tests/checks/tracks.ts` and extended `tests/ui/notes-info-search.spec.ts` to verify searching constant values and `#i` filtering live.

---

## Track 23 — One-Click "Copy Results as Markdown" in Analysis Results View *(Completed)*

- **Delivered:**
  - Added pure GFM formatter `formatAnalysisMarkdown` (`src/lib/results-markdown.ts`) supporting headings, summary, equation, methods, summary statistics, ANOVA table, coefficients, comparisons, group descriptives, assumption checks, and notes with pipe/newline escaping and null handling.
  - Added `CopyMarkdownButton` (`data-testid="copy-results-markdown"`) in `src/views/analyses/analysis-results-view.tsx` backed by `copyTextToClipboard`.
  - Added `track 23` unit pin in `tests/checks/tracks.ts` and Playwright UI suite `tests/ui/results-markdown.spec.ts`.

---

## Track 24 — Headless CLI Analysis Results Export (`titer results`) *(Completed)*

- **Delivered:**
  - Registered `results <project> [--analysis|-a <id|name>] [--format|-f markdown|json|csv] [--output|-o <path>]` in `src-tauri/tauri.conf.json`.
  - Implemented `export_project_results` in `src-tauri/src/cli_results.rs` (wired via `mod cli_results;` in `src-tauri/src/main.rs` and `Some("results")` / `argv_needs_console` in `src-tauri/src/cli.rs`), exporting cached analysis results in sidebar order as Markdown, JSON, or CSV with clear handling for uncomputed, errored, and unmatched analyses.
  - Added Rust unit tests in `src-tauri/src/cli_results.rs` and `track 24` pin in `tests/checks/tracks.ts`.

---

## Track 25 — MCP `titer_search` Deep Content Search *(Completed)*

- **Delivered:**
  - Added `include_content` flag to `SearchArgs` (`src-tauri/src/mcp/args.rs`) and `search_nodes_with_options` (`src-tauri/src/mcp/readers.rs`), extending `titer_search` to match sheet `notes`, `info.constants` (name/value), `info.notes`, and `floatingNotes` with `"matched_in"` attribution when enabled.
  - Wired `include_content` through `src-tauri/src/mcp/tools_read.rs`, added `search_nodes_include_content_finds_info_constants_and_floating_notes` in `src-tauri/src/mcp/tests/tools_and_jobs.rs`, and added `track 25` pin in `tests/checks/tracks.ts`.

---

## Track 26 — Searchable Keyboard Shortcuts Dialog *(Completed)*

- **Delivered:**
  - Added shortcut catalog and filter helpers in `src/lib/shortcuts-catalog.ts` (`SHORTCUT_GROUPS`, `formatShortcut`, `filterShortcutGroups`) and lazy-loaded `KeyboardShortcutsDialog` (`src/components/keyboard-shortcuts-dialog.tsx`) with live filtering and Escape-to-close handling.
  - Wired `Help ▸ Keyboard Shortcuts…` in `src/app-menu.ts` and `React.Suspense` mounting in `src/components/app-shell.tsx`.
  - Added Playwright UI spec `tests/ui/keyboard-shortcuts.spec.ts` and `track 26` pin in `tests/checks/tracks.ts`.

---

## Track 27 — Full Project Markdown Report & File Menu Copy *(Completed)*

- **Delivered:**
  - Added `formatProjectReportMarkdown` in `src/lib/project-report.ts` (reusing `formatAnalysisMarkdown` / `mdCell` / `mdTable` from `src/lib/results-markdown.ts` and `methodsSentence` from `src/lib/copy-methods.ts`) to format inventory, info sheets, data tables, cached analysis results (demoted headings plus uncomputed/error statuses), and floating notes in sidebar order plus unreferenced nodes.
  - Wired `File ▸ Copy Project Report (Markdown)` in `src/app-menu.ts` backed by `copyTextToClipboard` and added `track 27` behavioral pin in `tests/checks/tracks.ts`.

---

## Track 28 — Headless CLI `titer report` Subcommand & Roadmap Sync *(Completed)*

- **Delivered:**
  - Registered `report <project> [--output|-o <path>]` in `src-tauri/tauri.conf.json`.
  - Implemented `export_project_report` in `src-tauri/src/cli_report.rs` (reusing `cli.rs` loaders and `cli_results.rs` format helpers, wired via `mod cli_report;` in `src-tauri/src/main.rs` and `Some("report")` / `argv_needs_console` in `src-tauri/src/cli.rs`), emitting full-project Markdown reports without booting the GUI or webR.
  - Added Rust unit tests in `src-tauri/src/cli_report.rs` and `track 28` pin in `tests/checks/tracks.ts`.
