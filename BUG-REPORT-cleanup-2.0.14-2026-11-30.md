# BUG-REPORT.md cleanup — 54 entries removed (Nov 30, 2026, 2.0.14 batch)

Source: `BUG-REPORT.md` at main `f5cd24c9` (1015 lines, 55 Active). Fixes merged to main in the 2.0.14 batch — batch merge `f5cd24c9` ("Merge check/bug-closeout-overnight into main (2.0.14: bug closeout — 44 bugs fixed, Windows CRLF fix, reference re-baseline, version pins 2.0.14)", tag `v2.0.14`). Removed the 54 entries fully fixed by the 2.0.14 batch (44) and by fixes already in main (10) — both their summary-table rows and their detail sections. Nothing else was altered (verified by diffing entry numbers before/after: the 1 remaining entry is exactly the original set minus the 54 removed numbers).

Header updated: **1 Active (1 High, 0 Medium, 0 Low)** (was 55 Active: 26 High, 26 Medium, 3 Low). The Round 2 / Recheck 1 / Recheck 2 / Recheck 3 / New lines now read 0 remaining in each group (all fixed in 2.0.14 and removed — the entry numbers are preserved in those lines as a historical record). The header note listing high-priority regressions (`#45`, `#98`, `#47`, `#33`, `#107`, `#103`, `#25`, `#121`) was removed with the entries, and a one-sentence pointer to this audit log was added beside the Nov 27 / 2.0.13 removal sentences. Table counts re-verified from the file: Partial 0, Open 1, New 0; High 1, Medium 0, Low 0.

## Caveats

### ⚠️ #6 caveat — NO payload-based pin (carried from the 2.0.13 audit log)

**#6's payload-based pin could not be embedded (safety flag).** The code fix is in main (`b7c89816`, removed from the report in the 2.0.13 cleanup) and the 2.0.13 batch gate was green, but there is **NO pin for #6** — no payload-based check demonstrating the bypass on the old code and the block on the fixed code was landed. The `tests/checks.ts` change in `b7c89816` (+72) covers the gate hardening without an exploit-payload pin. If a payload pin is ever wanted for #6, it must be re-attempted (and may hit the same flag); do not claim #6 is pin-covered. Carried here so the caveat is not lost when the report shrinks to one entry.

### ⚠️ #103 — removed as fixed-in-main, flagged for Smit to re-confirm

**#103 was removed as fixed-in-main on the coordinator's code verification, and is flagged for Smit to re-confirm.** The original brief marked #103 EXCLUDED (design question: force-origin handling, needs Smit's decision). Code evidence says the fix merged in 2.0.4 (`fix/precision-compare-slopes`, `ffd99836`): `regression-overlay.ts` `linearFitProblem` handles `forceOrigin` + returns `"all X values are the same"` on `sxx === 0`, `fitLinear` centers, and `bandAt` evaluates `(x0 - xbar)^2 / sxx` — both remainder items are addressed, with pin seq 575. The coordinator accepted FIXED-IN-MAIN on that evidence. If Smit disagrees with the force-origin design settlement, #103 goes back in as an Open entry.

### ⚠️ #134 — R12 FAIL-demo not demonstrated (owed, not blocking)

**#134's R12 FAIL-demo was not demonstrated (claim-starved).** The pin PASS on R11 + the 2.0.14 batch gate green cover the fix; the FAIL-demo (showing the byte-0 deletion on the old code) is recorded as owed, not blocking. Do not claim #134 has a demonstrated FAIL pin.

### #4 HELD — left in place

**#4 (Plane seq 521) is HELD by Smit and was never a removal candidate.** It stays in the report as the single remaining Active entry. Its fix exists on branch `bugfix/plugin-permission-spoof @ e498722` (still on origin) but is held; do not brief or merge it without Smit's word.

## Removed entries

### 2a fold-ins (12)

### #9 [High, Partial] — Cloud conflict "Overwrite" always fails (`expectedVersion ?? handle.version`), while offline-opened remote files silently overwrite remote edits
- Fix: branch `fix/bug9-cloud-overwrite` @ `56985045` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `bd3dfb7f`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `expectedVersion` handling in `src/lib/cloud.ts` / `src/store/use-document.ts` no longer falls back to the stale handle version on explicit overwrite.

### #10 [High, Partial] — Concurrent Box token refresh deletes fresh single-use tokens and signs user out; deleted tokens leave permanent zombie accounts
- Fix: branch `fix/bug10-box-token-refresh` @ `fd81d120` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `c4a76c55`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `cloud_box.rs` no longer zeroes `expires_at_unix` unconditionally on token refresh. Note: #10 never had a Hatch cargo run (Mac cargo verdict only, 19/0/1).

### #17 [High, Partial] — Freezing a graph does not freeze it — `mergedGraphData` always reads live `parent.data` and overrides `frozenData`
- Fix: branch `fix/bug17-freeze-graph` @ `a1809615` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `741add1e`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `pruneFrozenSnapshots` in `use-project-store.tsx` / `project-file.ts`, with `graph-figure.ts` routing frozen analyses through `overlayAnalysisData`.

### #19 [High, Partial] — `use-document.ts` reads stale `latest.current` immediately after `dispatch`, dropping `runOnClose` script changes on close and skipping crash-recovery backup refresh in `revertToSaved`
- Fix: branch `fix/bug19-stale-latest` @ `883f9041` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `6881497c`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `src/lib/quit-save.ts` exists and `includeScriptChange` is wired into `use-document.ts`.

### #20 [High, Partial] — Save/load round-trip regressions in `project-file.ts`: frozen graphs/figures always reopen `updated: true`, blank/image figure panels trigger false "missing graph" warnings, and `rootOrder`/`orphanedDataSet` mismatches
- Fix: branch `fix/bug20-save-load-roundtrip` @ `e07597fc` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `cacddc24`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `pruneFrozenSnapshots` in the save/load round-trip; merge-ordered with #17 (shared pruning).

### #25 [High, Partial] — `.prism` import drops `summaryFormat` on grouped summary tables (treating Mean/SD/N as raw replicates) and fails to sanitize `:` or pad ragged subcolumns
- Fix: branch `fix/bug25-grouped-summary` @ `3e986057` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `0c502d5a`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `prism.ts` grouped-summary import no longer drifts the excluded-cell cursor (`colCursor += entry.count` remainder closed).

### #33 [High, Partial] — `titer_read_results` returns stale cached results after table mutations and returns `not_computed` for frozen/orphaned/cloned analyses with saved `cachedResult`
- Fix: branch `fix/bug33-stale-results` @ `fcb78674` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `836920fc`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `results_dropped_by_publish` / `stale_results_from_table_edits` guards in `mcp.rs`; `convertTableToNested` snapshots/restores orphaned `cachedResult`.

### #37 [High, Partial] — `applyFitOptions` (`transformNlsCall`) silently strips built-in `lower=`/`upper=` bounds on 17+ models whenever weights, fixed params, bounds, or robust/Poisson IRLS are used — and crashes on `logistic-growth` / `gompertz-growth`
- Fix: branch `fix/bug37-fit-bounds` @ `df98e313` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `0d3eacff`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `globalParamBounds` / `filterDerivTheta` present; intrinsic per-term bounds honored in `applyFitOptions` and `runGlobalNonlinear`.

### #122 [High, New] — Unbounded `1..=$PAR` loop in `flow.rs::check_datatype` enables permanent main-thread CPU DoS from a ~90-byte FCS file
- Fix: branch `fix/bug122-fcs-dos` @ `f0099823` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `d179cc61`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `flow.rs::check_datatype` loop is bounded (Mac cargo 200/0/1).

### #123 [High, New] — Unchecked slice bounds and arithmetic overflow panics in `flow.rs` staging (`rebuild_dataset`, `shift_other_offsets`, `shifted`) crash the backend on malformed FCS files
- Fix: branch `fix/bug123-fcs-panics` @ `0403ffff` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `15abcf1e`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: checked `shifted` arithmetic, `text_start < 58` refusal in `inspect_chain`, non-exact `lookup` in `flow.rs`.

### #124 [High, New] — Case-sensitive and untrimmed FCS keyword matching in `flow.rs` bypasses offset/datatype safety guards and corrupts staged files
- Fix: branch `fix/bug124-fcs-keywords` @ `d391891b` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `50485bfd`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `lookup` in `flow.rs` is case-insensitive and trims keywords. Note: the Hatch gate read RED on cargo NOT-RUN only; direct claim runs cover it (205 passed / 0 failed).

### #125 [High, New] — Synchronous file I/O on the macOS main thread (TCC deadlock) + missing `.tfcs` extension/URL/size guards & raw-byte leak in `flow_import_fcs` / `flow_load_sample_file` / `titer_import_fcs`
- Fix: branch `fix/bug125-fcs-main-thread` @ `8597e533` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `7f5d6888`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: async `flow_import_fcs` with `.tfcs` extension/URL/size guards on the sample-file path.

### 2b fold-ins (19)

### #127 [High, New] — Flow transform math defects (Rust + TS): `solveMonotonic` maps `NaN` → `-2` and `±Infinity` → `0` (unguarded in `viewer.ts`), `arcsinh` allows `A = -M` division by zero, and `log` is non-monotonic below `T·base^{-M}`
- Fix: branch `fix/bug127-transform-math` @ `d3524c36` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `de1003b9`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `solveMonotonic` NaN/±Infinity guards, `arcsinh` `A = -M` guard, monotonic `log` in `src/flow/transforms.ts` / `src-tauri/src/flow_transform.rs`.

### #128 [High, New] — PDF and EPS vector exports silently render Arial, Helvetica, and default sans-serif text in `Times-Roman` because `"sans-serif".includes("serif")` is `true`
- Fix: branch `fix/bug128-sans-serif-font` @ `9a6a1f53` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `ab670d50`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: sans-serif font routing in the vector export path (gate GREEN, 8 legs, checks 1396).

### #129 [High, New] — `Preferences ▸ Data Entry ▸ Clipboard` title options corrupt in-app `⌘C`→`⌘V` / Paste Transposed / Paste Special and disagree on decimal formatting between `toTSV` and `toHTMLTable`
- Fix: branch `fix/bug129-clipboard-titles` @ `8cd80235` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `28bd941b`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: clipboard `toTSV` / `toHTMLTable` title options agree and no longer corrupt paste paths.

### #130 [High, New] — `Preferences ▸ Appearance ▸ Measurement units` (`cm`) creates an impossible-to-satisfy unit mismatch in `FigureView` size validation
- Fix: branch `fix/bug130-cm-units` @ `8737c60d` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `10849a7a`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: the bug-130 pin for the cm unit mismatch (the FigureView cm fix itself already landed at base via seq 225 remainder L4; this tip adds the pin).

### #131 [Medium, New] — `flow-density-plot` and `flow-contour-plot` hide all Y-axis controls in `FormatPanel` despite declaring `axes: XY_AXES`
- Fix: branch `fix/bug131-flow-axes` @ `7e802193` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `2c30cf85`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: Y-axis controls shown for `flow-density-plot` / `flow-contour-plot` (gate GREEN, 6 legs, checks 1396).

### #132 [Medium, New] — `scree-plot`, `silhouette-plot`, and `forest-plot` `axes()` / `logScaleOffered()` contradict their builders on log scales
- Fix: branch `fix/bug132-log-scale-axes` @ `007f1659` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `b107878c`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `axes()` / `logScaleOffered()` agree with the builders on log scales (checks 1396, ref 552, mcp-coverage).

### #133 [Medium, New] — Updater lacks concurrency guard (racing on `Titer-update.zip`) and silently reports offline cached manifests as `"up to date"`
- Fix: branch `fix/bug133-updater-race` @ `952e7800` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `19838550`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: updater concurrency guard + offline cached manifests no longer reported as up to date (checks 1400).

### #134 [Medium, New] — Staging an FCS file with exclusive `text_end == data_start` deletes byte 0 of DATA and misaligns all events
- Fix: branch `fix/bug134-fcs-text-end` @ `89f69b55` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `5d714a97`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `parse_text` / `rebuild_dataset` / `shifted` in `flow.rs` handle exclusive `text_end == data_start` without deleting byte 0. See the #134 caveat above: R12 FAIL-demo not demonstrated (owed, not blocking).

### #135 [Medium, New] — `FlowStore::apply_compensation` bypasses LRU budget eviction (~2× memory), `invert_matrix` can return `NaN`/`Inf` on overflow, and `parse_sidecar` uses unchecked multiplication
- Fix: branch `fix/bug135-compensation-lru` @ `da3d1fca` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `893e8b24`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: LRU budget eviction in `apply_compensation`, overflow-safe `invert_matrix`, checked `parse_sidecar` multiplication. Note: the cargo pin tests never ran on Hatch (gdk-sys build failure, environmental); Mac cargo verdict still owed; the batch gate is the backstop.

### #136 [Medium, New] — `smoothGrid` returns all-`NaN` grids when `sigma <= 0` or `gridDim < Math.ceil(3 * sigma)`
- Fix: branch `fix/bug136-smooth-grid` @ `7042104f` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `ce3cbfdb`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: the exact-repro pin for the `smoothGrid` sigma/gridDim guard (pin-only lane — the fix itself already landed in main as `07ec28c2`).

### #137 [Medium, New] — `computePopulationStats` reports wrong `% Parent` / `% Grandparent` / `% Total` (`100%` or `>100%`) when top-level populations (`parentId: null`) carry predicates
- Fix: branch `fix/bug137-population-stats` @ `3619b9e5` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `9ebd8548`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `computePopulationStats` percentages correct for top-level populations with predicates (checks 1395, ref 552, mcp-coverage).

### #138 [Medium, New] — `readOptions` in `project-file.ts` overwrites `GRAPH_LIMITS` clamping for `flowBins` and `flowDownsampleCap`
- Fix: branch `fix/bug138-graph-limits` @ `a1065622` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `71362e5e`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `readOptions` respects `GRAPH_LIMITS` clamping for `flowBins` / `flowDownsampleCap`.

### #139 [Medium, New] — `use-project-store.tsx` `case "create"` crashes on regex metacharacters in flow sample/table names (`nextName`), overwrites nodes & duplicates `rootOrder` on colliding `sampleId`, and drifts `rootOrder` vs `parseProjectFile`
- Fix: branch `fix/bug139-create-crash` @ `b2a20f12` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `86ad60bf`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `nextName` escapes regex metacharacters; `case "create"` no longer overwrites nodes / duplicates `rootOrder` on colliding `sampleId`.

### #140 [Medium, New] — New Preferences (`P-value format`, `Default font`, `Exports folder`) are unwired or non-reactive across primary consumers
- Fix: branch `fix/bug140-prefs-unwired` @ `4120f33f` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `fc882160`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `P-value format`, `Default font`, and `Exports folder` preferences wired and reactive in their consumers.

### #141 [Medium, New] — `Preferences ▸ Print ▸ Scale (%)` clamps every keystroke to `[50, 200]`, making it impossible to type multi-digit percentages (`80`, `120`, `150`)
- Fix: branch `fix/bug141-print-scale` @ `9628ca0d` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `aa4ef6b0`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: Print Scale (%) accepts multi-digit percentages while typing (clamp applied on commit, not per keystroke).

### #142 [Medium, New] — `Create an Info sheet with each new data table` (`L13`) is skipped by `createTable`, while `createTableWithGraph` bypasses `MAX_INFO_SHEETS`, duplicates `"Info Sheet"` names, reverses `rootOrder`, and ignores `Autocomplete titles`
- Fix: branch `fix/bug142-info-sheet` @ `995d1832` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `31086b2a`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `createTable` honors L13, `createTableWithGraph` respects `MAX_INFO_SHEETS` and no longer duplicates Info Sheet names or reverses `rootOrder`.

### #143 [Medium, New] — Unescaped newlines in `PrintSettings.headerText` break or inject rules into `@media print` CSS in `printPageCss`
- Fix: branch `fix/bug143-print-css` @ `42c9b6a8` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `844df265`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `printPageCss` escapes newlines in `PrintSettings.headerText`.

### #144 [Medium, New] — `Extended log file` (`L16`) sends `navigator.userAgent` and `location.href` to the remote feedback server despite promising local-log-only detail
- Fix: branch `fix/bug144-extended-log` @ `e49f3a40` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `6ddf0409`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: extended log context stays local-only (checks 1396 + cargo 9/9).

### #145 [Low, New] — `prism-script.ts` `runScript` stamps `ctx.current` as `{ kind: "table" }` pointing to a non-table `rootOrder[0]` (e.g. a Flow `sample`)
- Fix: branch `fix/bug145-script-current` @ `01ca9029` (pre-rebase tip; rebased into staging), merged to the 2.0.14 batch in `f73f9ee3`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `runScript` falls back to the first real table node instead of tagging `rootOrder[0]` as a table.

### Fix lanes (13; #50 + #73 share one lane)

### #45 [Medium, Partial] — Box OAuth loopback flow has bind-after-open race, aborts on single non-callback socket, blocks Tokio worker, and leaks thread/port on timeout
- Fix: branch `fix/bug45-closeout`, commit `7fa6e5c0` "Fix bug45: clear O_NONBLOCK on accepted loopback stream so the OAuth callback is not dropped on macOS" (with pre-fix FAIL pin `22f031c3`), merged to the 2.0.14 batch in `fdb92c48`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `src-tauri/src/cloud.rs` clears nonblocking on the accepted loopback stream (`handle_loopback_connection`).

### #46 [Medium, Partial] — Auto-updater `download_update` and `apply_update` block the macOS main thread and accept arbitrary HTTPS URLs / unverified bundles
- Fix: branch `fix/bug46-closeout`, commit `41309a32` "fix(bug46): randomize the update staging dir (Round 2 Issue 46 remainder)" (+ rustfmt follow-up `512f49e4`), merged to the 2.0.14 batch in `27961ab1`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: Linux staging dir in `src-tauri/src/updater.rs` is randomized per update instead of the predictable `titer-update-{purpose}`.

### #50 [Medium, Partial] — `titer_export_all_graphs` and Figure exports omit `deps.run` / `rootOrder`; `buildGraphFigure` diverges from `GraphView` (drops `sourceTableIds`, `frozenData`, `sigAnalysisIds`, number/date formatting)
- Fix: branch `fix/bug50-73-closeout` (shared lane with #73), commit `21b9b73e` "Fix #50 + #73: frozen figures export/draw from their snapshots" (with pre-fix FAIL pins `63c69542`), merged to the 2.0.14 batch in `2fadffe0`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: frozen Figures export/draw from their snapshots; `frozenFigureNodes` wired into `figure-export.ts`; `buildGraphFigure` routes frozen significance analyses through `overlayAnalysisData`.

### #52 [Medium, Partial] — Renaming a column/group blanks dependent `% of control` transformed tables, edits overwrite frozen transformed tables, and `followTable` misses newly added column-name fields
- Fix: branch `fix/bug52-closeout`, commit `9c13dee2` "bug52: followTable renames transform-data constants + select-transform nested variables" (with pre-fix FAIL pin `b8115c1a`), merged to the 2.0.14 batch in `1746c536`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `followTable` in `src/store/references.ts` covers `TransformDataParams.constants` and nested `SelectTransformParams` fields.

### #57 [Medium, Partial] — `prism-script.ts`: `DuplicateDataTable Clear` leaks phantom exclusions, `Import` at `row = 0` drops first CSV row, Survival tables mis-index Y columns by 1, `ExportTable All` without `SetPath` targets `/`, and script table mutations leave calculated variables & transformed tables stale
- Fix: branch `fix/bug57-closeout`, commit `e8380e12` "fix/bug57-closeout: followChildren keeps frozen transform tables, drops stale cachedResult" (with pre-fix FAIL pin `f6c3b73c`), merged to the 2.0.14 batch in `343a762b`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `followChildren` in `src/lib/prism-script.ts` guards frozen transforms and clears stale `cachedResult`.

### #60 [Medium, Partial] — `.prism` import destroys line breaks in Info Sheet `notes` via `plainTitle()` and lacks bounds/type guards on malformed `document.json` / `content.json` and large row/column spreads
- Fix: branch `fix/bug60-closeout`, commit `7eb9fb57` "BUG-60: replace Math.min/max spread over occupied rows with a loop", merged to the 2.0.14 batch in `e57f69fc`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `prism-write.ts` computes the occupied-row min/max with a loop instead of spreading per-row `occupied` into `Math.min`/`Math.max` (no more call-stack overflow above ~125k rows).

### #72 [High, Partial] — Startup flush race and permanent unsent-duplicate loop in `CrashReportDialog` / `main.tsx` / `mcp_flush_error_log`
- Fix: branch `fix/bug72-closeout`, commit `e5c3a1ea` "Fix bug72: serialize error-log appends with the flush on ERROR_LOG_FLUSH_LOCK" (with pre-fix FAIL pin `553be895` + pin-helper fix `9993711e`), merged to the 2.0.14 batch in `89d2c8a0`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `mcp_log_error` / `record_rust_panic` in `src-tauri/src/mcp.rs` append under `ERROR_LOG_FLUSH_LOCK`, so errors appended during an in-flight flush can no longer be wiped.

### #73 [Medium, Partial] — Freezing or re-freezing a graph overrides the snapshot of a previously frozen Figure
- Fix: branch `fix/bug50-73-closeout` (shared lane with #50), commit `21b9b73e` "Fix #50 + #73: frozen figures export/draw from their snapshots" (with pre-fix FAIL pins `63c69542`), merged to the 2.0.14 batch in `2fadffe0`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: freezing a Figure containing an already-frozen graph snapshots the frozen data (not live `parent.data`); Figure export/copy uses `frozenFigureNodes`; multi-table graphs inside frozen Figures snapshot `sourceTableIds`.

### #82 [High, Partial] — `formatFigureLabels` HTML-escapes `<br>` and `<b>` across graph overlays, tooltips, and survival tables
- Fix: branch `fix/bug82-closeout`, commit `d33034e9` "bug 82: format ^/_ markers in <br>/<b>/<i>-bearing labels" (with pre-fix FAIL pin `8d0ac2b0`), merged to the 2.0.14 batch in `632e02d9`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `isAlreadyFormatted` in `src/lib/label-format.ts` no longer short-circuits labels with unformatted `^`/`_`/`>` markers.

### #89 [High, Partial] — `webr.ts` P-12 claim-stamp matching uses a 5-second fuzzy window and never clears `claimStamps` on install/reset/release
- Fix: branch `fix/bug89-closeout`, commit `042036d6` "Fix #89 closeout: claim-token deletes are compare-before-delete (dropClaimToken)" (with pre-fix FAIL pin `f223fd2e`), merged to the 2.0.14 batch in `b223b686`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `claimTokens.delete` in `src/stats/webr.ts` only deletes the token the current attempt owns.

### #90 [High, Partial] — `webr.ts` `ensurePackages` resolves as success while packages are still `"loading"` when an evicted joined batch settles after a retry started
- Fix: branch `fix/bug90-closeout`, commit `c91d19c9` "lane-90: handle idle (not-loaded) packages in ensurePackages repeat loop" (with pre-fix FAIL pin `a1171cef`), merged to the 2.0.14 batch in `4f7554c1`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `ensurePackages` in `src/stats/webr.ts` handles the `"idle"` state instead of spinning in the 100 ms poll until the 360 s deadline.

### #95 [Medium, Partial] — `parseXlsx` skips self-closing `<si/>` (and `<si ...>` with attributes) in `sharedStrings.xml`, shifting all subsequent cell strings off by 1, and concatenates `<rPh>` phonetic runs
- Fix: branch `fix/bug95-closeout`, commit `b12b243e` "Fix bug95: lazy <si> attribute match so <si />/<si foo=\"1\"/> don't swallow the next entry; strip <rPh> in inlineStr cells" (with pre-fix FAIL pin `8ba60df9`), merged to the 2.0.14 batch in `f369de7a`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: shared-strings regex in `src/lib/tabular-import.ts` no longer lets `[^>]*` eat the `/`; `inlineStr` cells strip `<rPh>`.

### #121 [High, New] — Linux `installUpdate` downloads the ~137 MB macOS `.app.zip`, promises restart-to-install, and crashes into macOS-only `apply_update` (and `!asset && forced` fails to quit)
- Fix: branch `fix/bug121-closeout`, commit `0f0f654f` "WIP bug121: Linux installUpdate redirects to releases before download; forced paths quit; Rust download_update refuses off macOS", merged to the 2.0.14 batch in `d7ef1b5d`, merged to main in `f5cd24c9` (tag `v2.0.14`).
- Evidence on the merged tip: `installUpdate` in `src/updates.ts` checks `!deps.isMacOs()` (redirect to releases) before `if (!asset)`, and both forced return paths call `quitApp()`; `download_update` in `src-tauri/src/updater.rs` refuses off macOS.

### Fixed in main (10)

### #47 [Medium, Partial] — Failed `titer_open_project`, `titer_import_prism`, `titer_create_project`, and `titer_cloud_download` leak a blank window and hijack `last_published`
- Fix: branch `bugfix/r2-mcp-rust` merged into the 2.0.4 batch in `c7126af2` (ancestor of main `f5cd24c9`). Note: the branch tip `d2d1d72` is not itself an ancestor of main — the fix reached main via that merge commit.
- Evidence on the merged tip: `abandon_window` call sites in `src-tauri/src/mcp.rs` guard on `created` (only a window this open created is abandoned), and `abandon_window` runs `clear_window` even when the close fails. Residual (not blocking, no new lane): a stuck window re-publishing `last_published` later was not statically provable — worth a re-probe in a future batch gate.

### #98 [High, Partial] — `open_file` IPC permits arbitrary executable launch (no extension allowlist), Windows `cmd /C start` shell injection, and macOS `open` flag injection
- Fix: branch `bugfix/br-98-106-109-open-file-safety` @ `c4d9f219`, ancestor of main `f5cd24c9` (merged in the 2.0.4/2.0.5/2.0.6 batches; Mac cargo verdict GREEN, 149 passed / 0 failed). Branch deleted from origin.
- Evidence on the merged tip: `open_file` IPC allowlists extensions and blocks shell/flag injection on Windows (`cmd /C start`) and macOS (`open`).

### #99 [High, Partial] — `pasteNames` (upstream 1.1.1) corrupts Nested tables (`isNested` omitted), drops column metadata/calculated formulas, and cross-renames lead/group collisions
- Fix: branch `bugfix/br-99-paste-names` @ `815cd8ad`, ancestor of main `f5cd24c9`. Branch deleted from origin.
- Evidence on the merged tip: `pasteNames` preserves `isNested`, column metadata/calculated formulas, and lead/group names.

### #100 [High, Partial] — Upstream 1.1.1 `axisKind` is not wired into `FormatPanel`: `rowsAt: "values"` and `histogram`/`qq-plot` lose X controls, `grouped-stacked`/`residuals` offer dead Log controls, `grouped-hbars` mislabels value axis as `"Y"`, and `scree-plot`/`dendrogram` misdeclare `XY_AXES`
- Fix: branch `bugfix/br-100-axis-kind-format-panel` @ `60195352`, ancestor of main `f5cd24c9` (merged via `7cda0366` into the 2.0.5 batch; note it was reverted once in the 2.0.4 batch `34f50c12`, then re-merged). Branch deleted from origin.
- Evidence on the merged tip: `axisKind` wired into `FormatPanel` with the correct X controls per plot kind.

### #101 [High, Partial] — Point labels on Horizontal Bars (`grouped-hbars`) with Log scale transform `y` instead of `x`, placing labels at `10^v` off-canvas and `NaN` on row 0
- Fix: branch `bugfix/br-101-hbars-labels-log` @ `4cf647ca`, ancestor of main `f5cd24c9`. Branch deleted from origin.
- Evidence on the merged tip: `grouped-hbars` point labels with Log scale transform `x`, not `y`.

### #103 [Medium, Partial] — `2db68ed1` linear-regression centering missed `compare-slopes.ts`, `report/checks.ts`, and `regression-overlay.ts` (crashes or inflates graph CI bands on 13-digit data)
- Fix: branch `fix/precision-compare-slopes` merged into the 2.0.4 batch in `ffd99836`, with `e404abbc` (center before `lm` in compare-slopes), `c0d5f58e` (centered checks residuals), `ffa4fadb` (pin, seq 575) — all ancestors of main `f5cd24c9`.
- Evidence on the merged tip: `regression-overlay.ts` `linearFitProblem` handles `forceOrigin` + returns `"all X values are the same"` on `sxx === 0`, `fitLinear` centers, and `bandAt` evaluates `(x0 - xbar)^2 / sxx`. See the #103 caveat above: removed as fixed-in-main per the coordinator's code verification, **flagged for Smit to re-confirm**.

### #105 [Medium, Partial] — `isNewer` and `seenVersion` invert semver pre-release ordering (`2.0.2-rc.1 > 2.0.2`) and reject pre-release / uppercase-`V` seen strings
- Fix: branch `bugfix/br-105-108-version-seen` @ `21fec3d6` (shared with #108), ancestor of main `f5cd24c9` (merged `1ba15969` into the 2.0.4 batch; full npm gate GREEN, 1202 checks). Branch deleted from origin.
- Evidence on the merged tip: `isNewer` / `seenVersion` order semver pre-releases correctly and accept pre-release / uppercase-`V` seen strings.

### #107 [Medium, Partial] — `noncentralTCdf` overflows `tt * tt` for `|t| ≥ 1.34e154` (returning `normalCdf(-delta)` instead of `1`/`0`) and `noncentralTTwinSeriesModeCentered` breaks at `|δ| ≥ 1e6` / large `df + δ`
- Fix: branch `bugfix/br-107-noncentral-t` @ `2f78b316`, ancestor of main `f5cd24c9` (merged `88ca1b94` into the 2.0.4 batch; scoped npm gate GREEN, 1201 checks). Branch deleted from origin.
- Evidence on the merged tip: `noncentralTCdf` / `noncentralTTwinSeriesModeCentered` handle the overflow / large-`δ` ranges.

### #108 [Low, Partial] — `WhatsNewDialog` `close()` unconditionally overwrites `titer.whats-new-seen` with the running version, regressing the seen marker after a downgrade
- Fix: branch `bugfix/br-105-108-version-seen` @ `21fec3d6` (shared with #105), ancestor of main `f5cd24c9` (merged `1ba15969` into the 2.0.4 batch). Branch deleted from origin.
- Evidence on the merged tip: `WhatsNewDialog` `close()` no longer overwrites the seen marker on downgrade.

### #110 [Low, Partial] — `fitLabels` produces `dtick: NaN` on coincident adjacent ticks (`at[1] === at[0]`), and `graph-view.tsx` checks `!current` after `Plotly.relayout` instead of immediately after `Plotly.react`
- Fix: branch `bugfix/br-104-110-graph-helpers` @ `f853d1e4`, ancestor of main `f5cd24c9` (merged `c28fd2a6` into the 2.0.4 batch). Branch deleted from origin.
- Evidence on the merged tip: `fitLabels` handles coincident adjacent ticks; `graph-view.tsx` checks `!current` immediately after `Plotly.react`.

## Verification (run before commit)

- Headings before vs after: 55 → 1; summary-table rows before vs after: 55 → 1; the two sets agree. Removed set equals exactly {9, 10, 17, 19, 20, 25, 33, 37, 45, 46, 47, 50, 52, 57, 60, 72, 73, 82, 89, 90, 95, 98, 99, 100, 101, 103, 105, 107, 108, 110, 121, 122, 123, 124, 125, 127, 128, 129, 130, 131, 132, 133, 134, 135, 136, 137, 138, 139, 140, 141, 142, 143, 144, 145} (54 numbers) in both; nothing added. Remaining set is exactly {4}.
- Severity counts re-counted from the table: High 26 → 1, Medium 26 → 0, Low 3 → 0 (removed: 25 High, 26 Medium, 3 Low). Status counts after: Partial 0, Open 1, New 0.
- No `[PARTIALLY FIXED]` heading and no summary-table row remains for any of the 54 numbers. The only remaining mentions of removed numbers in the file are the header round lines (historical record, annotated "fixed in 2.0.14 and removed") and the audit-pointer sentence.
- No consecutive `---` separators; no empty `##` section headings; file ends cleanly after Issue #4 (50 lines).
- Issue #4's entry is byte-identical before/after (sha256 `5c24ca2338225645b8de1cd3ba0adfefc150318130e28c00dd0fe6a9283a43f6`), apart from the trailing `---` separator that used to separate it from Issue #9, dropped as designed since #4 is now the last entry.
- Fix-ancestor verification: all 43 staging `Merge fix/bug…` commits (covering the 44 staging bugs; #50 + #73 share one merge) are in the merge range `f5cd24c9^1..f5cd24c9^2`; staging tip `f1574f8d` is an ancestor of main. Spot-checked fix commits `7fa6e5c0` (#45), `41309a32` (#46), `e5c3a1ea` (#72) are ancestors of `f5cd24c9`. Fixed-in-main tips verified as ancestors of `f5cd24c9`: `c4d9f219` (#98), `815cd8ad` (#99), `60195352` (#100), `4cf647ca` (#101), `e404abbc` / `c0d5f58e` / `ffa4fadb` (#103), `21fec3d6` (#105/#108), `2f78b316` (#107), `f853d1e4` (#110); #47 reached main via merge `c7126af2` (its branch tip `d2d1d72` is not itself an ancestor — see #47's note).
- The two copies of this audit log (repo root + `~/workspace/.helix-bugsweep/bugreport/`) are byte-identical (sha256 checked before commit).
