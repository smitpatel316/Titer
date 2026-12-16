# Plane-zero verdicts — Round 9 Lane A (audit-first)

Base: `origin/main` @ `c122cf5d1ce3bce4dfeead62fd2f96c4274bc64d` (re-fetched this session; 2.4.0 build 71; still current at branch creation). Branch `plane9/plane-zero-verdicts`. Audit-only lane: no feature builds. Verdicts are against **current main** — builds that exist only in OPEN PRs (#199, #200, stacked drain) do not count as shipped.

## Method

- 315–425 asks/evidence carried from open PR #200's 111-row table (same base SHA), one row re-verdicted for main state (365: fix in open #200, not landed).
- 755–787 carried from open PR #199's 33-row table, verdicts adjusted to main state (761 pin fix, 780 roving, 783 Alt+Arrow exist only in open #199).
- Specials (94, 174, 181, 184, 185, 289, 750, 753, 754) verdicted from PR #140/#162/#173/#174/#178/#184/#185/#189/#190 bodies + mechanical rechecks on main (file/symbol greps this session).
- Mechanical spot-checks this lane: every `src/**` file cited in PR #200 (81 files) exists on main; PR #199 citations exist except the two expected absences (`batch-analyze-dialog` → open #175, `publisher-attestation` → held #132); 10/10 sampled symbols present (checkTableCompatibility, richTitleSegments, CHECKLISTS, screenPointCap, etaCI, pzfxCellValue, extremeScale, planBatchAnalysis, listSavedWorkflows, createProductionWorkflowHost). Closed stacked heads verified ancestors of base (`git merge-base --is-ancestor`).
- Seq texts are not in the repo (Round 1 finding). Asks marked reconstructed are from landing-PR bodies/code comments, never invented; unattested seqs stay unattested.

## Counts (153 seqs)

| verdict | count | seqs |
|---|---|---|
| SHIPPED | 113 | 315, 316, 317, 318, 319, 320, 323, 324, 325, 327, 330, 331, 332, 333, 334, 335, 336, 338, 339, 340, 341, 342, 344, 345, 346, 347, 348, 349, 350, 351, 352, 353, 354, 355, 356, 357, 358, 359, 360, 361, 362, 363, 364, 366, 367, 368, 369, 372, 373, 374, 375, 376, 377, 378, 379, 380, 381, 383, 384, 385, 386, 387, 388, 389, 391, 392, 394, 396, 397, 399, 401, 402, 403, 404, 405, 406, 407, 408, 409, 411, 413, 414, 415, 416, 418, 419, 420, 421, 422, 757, 758, 760, 761, 762, 763, 765, 766, 767, 768, 769, 772, 773, 774, 775, 776, 777, 778, 779, 781, 782, 784, 786, 787 |
| PARTIAL | 19 | 94, 181, 328, 329, 337, 343, 365, 371, 398, 410, 412, 417, 423, 425, 759, 770, 771, 780, 783 |
| PINNED | 1 | 390 |
| CANCEL-RECOMMENDED | 3 | 321, 322, 326 |
| HELD | 2 | 755, 756 |
| NEEDS-SMIT | 3 | 174, 184, 185 |
| DEFERRED | 2 | 753, 754 |
| ATLAS-OWNED | 3 | 289, 750, 764 |
| UNATTESTED-MISSING | 7 | 370, 382, 393, 395, 400, 424, 785 |
| **total** | **153** | |

## Ideation-gate read

**No — the brief list is not the whole open set.** The no-pending-PR core matches the brief (NEEDS-SMIT 174/184/185 + DEFERRED 753/754 + HELD 755/756 + ATLAS-OWNED 289/750/764 + UNATTESTED seven 370/382/393/395/400/424/785). Additional open items found in the table: (1) CANCEL-RECOMMENDED 321/322/326 stay open in Plane until Atlas cancels them; (2) every PARTIAL remainder rides an open PR in the 2.5.0 drain (#172, #173, #174, #175, #177, #178, #179, #180, #181, #182, #184, #186, #189, #190, #191, plus audits #199/#200) — Plane cannot close those seqs until that stack lands; (3) PINNED 390 still owes its confirmation fixture (seq 310 Mac slot). Plane-zero (nothing open but Smit/Atlas/deferred/unattested) is reached only after the drain lands and Atlas cancels or texts the unattested seven.

## Verdict table (numeric order)

| seq | ask | verdict | evidence |
|---|---|---|---|
| 94 | Guidance + workflows Phase 3 (production workflow host; test guidance) — reconstructed from PR #140 body | PARTIAL | Guidance shipped, no gap (rechecked): `src/lib/guidance.ts:1` (seq-94 header) + `src/components/test-advisor-dialog.tsx` + checklists `src/views/analyses/wizards/checklists.ts:50`. Host shipped #140 MERGED: `src/store/workflow-host.ts:32` `createProductionWorkflowHost`. MCP tools + saved library shipped #162-ancestor: `src-tauri/src/mcp/tools_analyses.rs:1266` draft, `:1307` run; `src/lib/workflow-library.ts:55`. MCP import hookup: `src/store/mcp-dispatch-tables.ts:185`. Remainders: host `readTableData` absent on main → open #190 (seq 759); UI import hookup has no caller (`src/store/use-document.ts` importDataFile path; zero UI `runWorkflow` callers in components/views); export writer loud-fails by design on MCP path `src/store/mcp-dispatch-project.ts:372` |
| 174 | MCP ops for #139 table features (sort/subcolumn/integer/titles + compat tool) — reconstructed from PR #174 body | NEEDS-SMIT | Open PR #174 (stacked on #139, MERGED; base `plane2/tables-surface`, ancestors verified). In-repo ask from #174 body residuals: live MCP round-trip against a running Tauri host + 109-tool inventory-count reconciliation at landing. No separate Smit decision is recorded in the repo beyond the Atlas snapshot. Verdict only; not built here |
| 181 | Mixed-effects DF completion (Auto DF; Nakagawa R² + diagnostics; batch analyze; ω² CIs) — reconstructed from PR #140/#173 bodies | PARTIAL | Shipped on main: DF Auto `src/stats/types.ts:1761` + schema + wizard `src/views/analyses/wizards/shared.ts:35` (#140 MERGED); Nakagawa R² `src/stats/mixed/mixed-effects.ts:454` + residual diagnostics `:397` (commit `49abcc50`, #155-ancestor); batch planner `src/lib/batch-analysis.ts` + Rust tool `src-tauri/src/mcp/tools_analyses.rs:1213` (#162-ancestor). Remainders OPEN: partial-ω² CI #173 (`plane5/omega-ci`), total-ω² pinned-by-design proof #189 (stacked on #173), batch dialog #175 (absent on main), per-test params #178 (stacked on #175) |
| 184 | Eyedropper visual proof (present/absent/cancel) — reconstructed from PR #184 body | NEEDS-SMIT | Open PR #184 (stacked on #143, MERGED), spec-only. In-repo ask from #184 body: real Chromium picker needs a human OS-level gesture and cannot be driven headless; mock proves wiring only — needs Smit-side visual proof. Verdict only; untouched |
| 185 | Updater hardening completion incl. publisher-signature ceremony — reconstructed from PR #185 body; seq text not in repo | NEEDS-SMIT | Open PR #185 (base `main`), code complete in its body (36 pin checks; cargo 451 passed). Ceremony scoped to Smit in #185 body verbatim: generate publisher keypair offline → set pubkey constant → channel signs → verify live → `REQUIRE_MANIFEST_SIGNATURE=true`. No key generated/configured in this lane; #132/#185 key ceremonies HELD |
| 289 | Prism-write completeness (dropped-graph report; MULTIPLE_TWO_SAMPLE_TESTS; firstRow param) — reconstructed from code comments | ATLAS-OWNED | Atlas-owned per brief (no swarm evidence needed beyond naming). Repo refs inventoried: `src/lib/prism-write.ts:9,412`, `src/lib/prism-write-report.ts:17,77`, round-trip pin `tests/prism-write.ts:1026` |
| 315 | Welcome Learn section (Startup Guide / What's New / guides) | SHIPPED | `src/components/welcome-dialog.tsx:367` Learn section, `:150` onOpenGuide; #159 merged |
| 316 | Drag table onto open graph as source (+ keyboard menu path, thumbnail revocation) | SHIPPED | `src/lib/graph-source-drag.ts:1`; `src/components/project-sidebar.tsx:489` Add-as-Source menu; revocation `src/lib/navigator-zoom.ts:111` (#144 + #166 ancestor) |
| 317 | Navigator search filter chips + count live region | SHIPPED | `src/components/project-search.tsx:231` chips, `:163` live region; #144 |
| 318 | Source-link tooltips (sidebar + graph header button) | SHIPPED | `src/ui/layout.tsx:145` titleText; `src/views/graphs/graph-view.tsx:1697` source button; #144 |
| 319 | Keyboard/button zoom for graph + figure panes | SHIPPED | `src/views/graphs/graph-view.tsx:2283` zoom cluster; `src/views/figures/figure-view.tsx:1574`; #144 |
| 320 | Eyedropper screen colour pick (feature-detected) | SHIPPED | `src/lib/eyedropper.ts:1` (absent on WKWebView by design); `src/views/graphs/style-menus.ts:239`; #143. Visual proof remainder: open #184 (Needs-Smit), untouched |
| 321 | Finder Quick Look preview (.appex) | CANCEL-RECOMMENDED | No appex target exists or is buildable in Tauri; absence pinned `tests/plane4/cancel-candidates.ts:111`; #159 verdict stands, not built |
| 322 | macOS native tabbed windows | CANCEL-RECOMMENDED | Internal project tabs already serve it (`src/components/tab-bar.tsx`); no NSWindow tabbing API in Tauri; pin `tests/plane4/cancel-candidates.ts:115` |
| 323 | Unstable-parameter detection for difficult fits | SHIPPED | `src/stats/types.ts:849`; warning `src/stats/xy/nonlinear-helpers.ts:1822`; pin `tests/checks.ts:21203` |
| 324 | Live-linked results panel in figures | SHIPPED | `src/lib/figure.ts:777` Add Results Panel; kind `src/store/types.ts:1943`; #155 merged |
| 325 | Cell background colours (tables + results paint-bucket) | SHIPPED | `src/lib/cell-colors.ts:1`; reader `src/lib/project-file.ts:1682`; MCP paint ops `src/store/mcp-dispatch-tables.ts:472` |
| 326 | Send by Email (mail composer handoff) | CANCEL-RECOMMENDED | No cross-platform attachment handoff a local-only app can drive honestly (#159 analysis); absence pin `tests/plane4/cancel-candidates.ts:120` |
| 327 | Sidebar hover/focus previews + cached graph thumbnails | SHIPPED | `src/lib/navigator-zoom.ts:97` one-render-per-version cache; preview `src/components/project-sidebar.tsx:121`; #144 + #166 ancestor (revocation) |
| 328 | Prism compatibility preflight checker | PARTIAL | GUI shipped #139: `src/views/tables/table-data.ts:2753` `checkTableCompatibility`. Remainder: MCP read tool — open #174 (Needs-Smit), untouched |
| 329 | Legacy Prism .pzm method import | PARTIAL | ZIP container shipped #159: `src/lib/template.ts:119` conversion path. OLE2 loudly refused, pinned #167 merged (`tests/plane5/ole2-pzm.ts` + spec `tests/plane5/ole2-pzm-spec.md`); reader mutations open #177. .pzt template-open still refused (named #159 remainder) |
| 330 | Floating notes on tables/sheets | SHIPPED | `src/views/tables/table-view.tsx:146` AddFloatingNoteButton; `src/store/types.ts:1818`; MCP notes `src/store/mcp-dispatch.ts:23` (#139 closed by pinning existing surface) |
| 331 | MV variable types half B: category autocomplete + label refusal in analyses | SHIPPED | `src/lib/category-autocomplete.ts:1`; resolved type `src/lib/dataset.ts:27` |
| 332 | Date/elapsed XY X column | SHIPPED | `src/lib/date-time.ts:1`; `src/lib/axis-dates.ts:1`; .prism round-trip `src/lib/prism.ts:1333` |
| 333 | Per-column decimal places | SHIPPED | `src/lib/decimal-format.ts:1`; `src/store/types.ts:1726`; menu `src/views/tables/grid-menu.ts:289` |
| 334 | Sort table rows by a column | SHIPPED | `src/views/tables/table-data.ts:489` sortRowsByColumn; #139 merged |
| 335 | Rename a grouped subcolumn title | SHIPPED | `src/views/tables/table-data.ts:981` renameSubcolumn; #139 |
| 336 | Rich titles (**bold** / *italic* markers) | SHIPPED | `src/lib/label-format.ts:188` richTitleSegments; #139 |
| 337 | Integer-only columns (refuse fractional entry) | PARTIAL | Core shipped #139: `src/store/types.ts:1739`, refusal `src/views/tables/grid.tsx:570`. Remainders (open, untouched): group/subgroup rename silently disarms the guard — #181; MCP write-table carry — #174 |
| 338 | Hide row titles (display-only) | SHIPPED | `src/store/types.ts:1735` hideRowTitles; `src/views/tables/grid.tsx:316`; #139 |
| 339 | Excel HTML paste with merged cells | SHIPPED | `src/views/tables/table-data.ts:2571` colspan/rowspan expansion; #139 |
| 340 | Stored categorical level order | SHIPPED | `src/lib/dataset.ts:32` levels in stored order, `:698` reorder-by-stored-order |
| 341 | Transform-data completion (K functions, cross-column, column functions) | SHIPPED | `src/stats/column/transform-data.ts:11` documented set incl. seq 341, `:54` isKTransform |
| 342 | Results-on-graph hooks (MLR fitted probabilities) | SHIPPED | `src/views/graphs/observed-fitted.ts:101`; option `src/store/types.ts:643`; #142 merged |
| 343 | Materialize data-op results as real tables | PARTIAL | UI shipped #142: `src/lib/materialize-result.ts:2`. Remainder: MCP materialize leg is a named GAP in open #179 (read→create compose only) |
| 344 | Fraction-of-total "all" denominators + ungraphable-result tab signal | SHIPPED | `src/stats/xy/fraction-of-total.ts:96` totalBy "all"; `src/styles.css:25` seq-344 red tab |
| 345 | Transform concentrations materializes | SHIPPED | `src/lib/materialize-result.ts:75` materializeConverted; #142 closed-by-inventory + 343 |
| 346 | Remove-baseline materializes | SHIPPED | `src/lib/materialize-result.ts:91` materializeBaselineRemoved; #142 |
| 347 | Analysis search (picker filter text + test-name search) | SHIPPED | `src/components/universal-modal.tsx:10` filterOptions; `src/lib/search.ts:80` test-name match; #142 |
| 348 | Two-proportion sample-size/power (Cohen's h) | SHIPPED | `src/stats/sample-size-power.ts:12`; #142 (oracle n=292/group in lane pins) |
| 349 | Wizard assumption checklists for 14 inferential tests | SHIPPED | `src/views/analyses/wizards/checklists.ts:45` CHECKLISTS, `:1209` checklistFor; #142 |
| 350 | Normalize options completeness (methods/scale/controls/hooks) | SHIPPED | `src/stats/xy/normalize.ts:48` NORMALIZE_LABEL (all methods); #142 closed-by-inventory, params round-trip pin `tests/plane2/analysis-surface.ts` |
| 351 | Summary centre/error choices (geometric mean/SD/CI, range, IQR) | SHIPPED | `src/lib/summary.ts:61` geometricMean, `:69` geometricSdFactor, `:81` geometricCi; hand pins `tests/checks.ts:11356` |
| 352 | Per-graph font face | SHIPPED | `src/store/types.ts:876` fontFamily; reader `src/lib/project-file.ts:296`; #143 merged |
| 353 | Prism Magic worked examples | SHIPPED | `src/lib/templates.ts:168` example-magic-match; #143 |
| 354 | One-graph-per-data-set guidance ("Graph this Data Set") | SHIPPED | `src/components/dataset-manager-dialog.tsx:86`; count fn `src/lib/dataset-manager.ts:206`; #143 |
| 355 | Legend direct edit (second press renames the data set) | SHIPPED | `src/lib/dataset-manager.ts:180`; `src/views/graphs/graph-view.tsx:2034`; #143 |
| 356 | Corner-drag graph resize (bottom-left, keyboard too) | SHIPPED | `src/views/graphs/plot-helpers.ts:629` corner drag; `src/views/graphs/graph-view.tsx:1594`; #143 |
| 357 | Heatmap Format completion + label-column exclusion | SHIPPED | `src/store/types.ts:704` cell fields; `src/views/graphs/heatmap.ts:28`; exclusion #141. Covariance always-shown values = pinned design (#137/#141) |
| 358 | MV variable objects, label-safe defaults, calculated flags on Dataset | SHIPPED | `src/lib/dataset.ts:745` variableObjectsOf, `:37` Column.calculated formula; #137 + #141 |
| 359 | Grouping relations: canonical (case-insensitive) level pooling | SHIPPED | `src/lib/dataset.ts:724` levelsOf by levelKey, `:795` groupingsOf; #141 merged |
| 360 | Bar value annotations (inside/outside) | SHIPPED | `src/views/graphs/plot-helpers.ts:2207` barLabelParts; `src/store/types.ts:137`; #152 merged |
| 361 | Parts-of-whole completion (template + series keys + negative naming) | SHIPPED | Generic blank template `src/lib/templates.ts:40`, example `:133`; series keys `src/views/graphs/index.ts:478`; negative note `src/views/graphs/pow-stacked.ts:62`; #138 + #141 |
| 362 | Spaghetti strands + box-at-X graph type | SHIPPED | `src/views/graphs/xy-scatter.ts:26` spaghetti; `src/views/graphs/xy-box.ts:1`; #152 |
| 363 | Plotting order (points/bars/lines on top) | SHIPPED | `src/views/graphs/plot-helpers.ts:2237` stable reorder; `src/store/types.ts:139`; #152 |
| 364 | Bar baseline (non-zero base) | SHIPPED | `src/views/graphs/plot-helpers.ts:2225` barBaseOf; #152 |
| 365 | Hand-nudged points (pointOffsets) | PARTIAL | XY + grouped-replicates shipped #152/#160-ancestor (`src/views/graphs/xy-scatter.ts:40`, `src/views/graphs/grouped-common.ts:374`). Summary path: no points drawn (`grouped-common.ts:356`), panel refuses (`src/views/graphs/graph-view.tsx:1805`) — **this PR** adds the missing MCP loud refusal (build + update, summary grouped types; grouped-bars showPoints-off). Remainders pinned precisely below **On main at this audit: the fix is open PR #200, not landed — PARTIAL on main.** |
| 366 | Error envelopes (shaded bands) on XY area | SHIPPED | `src/views/graphs/xy-area.ts:30` envelope under area; #153 merged |
| 367 | Connect-across-gaps + per-series line width | SHIPPED | `src/store/types.ts:795` connectGaps, `:1344` SeriesStyle.lineWidth; `src/views/graphs/plot-helpers.ts:162`; #153 |
| 368 | Per-series XY draw mode + before-after singleton subjects | SHIPPED | `src/store/types.ts:1346` SeriesStyle.xyStyle; `src/views/graphs/before-after.ts:41` singleton markers; #153 |
| 369 | Grand mean/median reference lines | SHIPPED | `src/views/graphs/plot-helpers.ts:2261` grand lines; `src/store/types.ts:429`; #152 |
| 370 | *(no ask reconstructable — see Method finding 2)* | UNATTESTED-MISSING | Zero hits: `git grep "seq 370"` on main, all PR #1–#195 bodies/titles, all branch tips. Cannot build an unknown; needs Plane text or cancel |
| 371 | Screen point decimation with honest export restore | PARTIAL | Cap + vector restore shipped #153: `src/store/types.ts:798` screenPointCap, restore `src/views/graphs/plot-helpers.ts:376` (vectorTraces); inset copy fixed #157-ancestor (`src/views/graphs/graph-inset.ts:123`). Remainder: rasterTraces restores denseFullErrors but not denseFullPoints — open #191 (Round-7 drain), untouched |
| 372 | Calcvars conditional aggregates (*IF) + window functions | SHIPPED | `src/lib/calcvars.ts:9` part A built, `:12` part B built, `:241` aggregate table |
| 373 | Change Parameters (reopen wizard prefilled; F12) | SHIPPED | `src/views/analyses/analysis-wizard.tsx:42`; menu `src/app-menu.ts:807` |
| 374 | MCP set-decimal-places op | SHIPPED | `src/lib/decimal-format.ts:37` setDecimalPlaces; op `src/store/mcp-dispatch-tables.ts:740` |
| 375 | Per-series centre/error override + no dead-key clear rule | SHIPPED | `src/store/types.ts:1336` per-series choice; clears `src/store/mcp-graphs.ts` (seq-375 comment at validation) |
| 376 | Calcvars COUNT only on valued rows | SHIPPED | `src/lib/calcvars.ts:326` COUNT description/syntax; pin `tests/checks.ts:51420` |
| 377 | Calcvars COUNTA counts text too | SHIPPED | `src/lib/calcvars.ts:238` COUNTA counts non-blank text included; pin `tests/checks.ts:51462` |
| 378 | Write-table replace preserves MV row-label source | SHIPPED | `src/store/mcp-dispatch-types.ts:864`; pins `tests/checks.ts:65286` |
| 379 | Label variables refused as grouping variables/factors | SHIPPED | `src/stats/column/compare-two-groups.ts:184`; `src/stats/multiple/multifactor-anova.ts:259`; `src/stats/survival/base.ts:57` |
| 380 | Eadie-Hofstee transform (X := Y/X) | SHIPPED | `src/stats/column/transform-data.ts:684`; `src/stats/types.ts:245` |
| 381 | Hanes-Woolf transform (Y := X/Y) | SHIPPED | `src/stats/column/transform-data.ts:433` |
| 382 | *(no ask reconstructable — pharmacology cluster 380–386 otherwise complete; types.ts:247 "all six" = 380/381/383/384/385/386)* | UNATTESTED-MISSING | Zero hits in repo/PRs/branches (same search as 370). Needs Plane text or cancel |
| 383 | Hill plot transform (logit of Y/Ymax) | SHIPPED | `src/stats/column/transform-data.ts:693`; required Ymax `:809` |
| 384 | Lineweaver-Burk double-reciprocal | SHIPPED | `src/stats/column/transform-data.ts:323`; `src/stats/types.ts:240` |
| 385 | Log-log transform (both axes log10) | SHIPPED | `src/stats/column/transform-data.ts:17`; wizard pairing `src/views/analyses/wizards/column.ts:1024` |
| 386 | Scatchard re-plot (X := Y, Y := Y/X) | SHIPPED | `src/stats/column/transform-data.ts:446` |
| 387 | Ambiguous-fit identification + parameter dependency report | SHIPPED | `src/stats/xy/nonlinear-helpers.ts:1868`; check `src/stats/xy/nonlinear-options.ts:962`; `src/stats/types.ts:953` |
| 388 | Derived quantities name unstable source parameters | SHIPPED | `src/stats/xy/nonlinear-options.ts:889`; pins `tests/checks.ts:21356` |
| 389 | Multifactor Cohen's f + % of total variation per term | SHIPPED | `src/stats/multiple/multifactor-anova.ts:450`; pin `tests/checks.ts:64175` |
| 390 | MV level order in .prism / .pzfx writes | PINNED | Format ceiling, investigation closed: `tests/checks.ts:65123` verdict block + pins `:65150/:65182/:65208` (Prism 8 XSD has no field; order kept in .hlx, demotion warned). Confirmation fixture owed (Prism 11.2-written .pzfx with reordered levels, seq 310 Mac slot) — pins fail on purpose if a field ever appears |
| 391 | Transform schema enums advertise hanes-woolf / lineweaver-burk | SHIPPED | `src-tauri/src/analysis-params-schema.json` (hanes-woolf ×2); pins `tests/checks.ts:65265` |
| 392 | Multifactor partial-eta-squared 95% CIs | SHIPPED | `src/stats/multiple/multifactor-anova.ts:409` etaCI helper; pin `tests/checks.ts:64270` |
| 393 | *(no ask reconstructable)* | UNATTESTED-MISSING | Zero hits (same search as 370). Needs Plane text or cancel |
| 394 | Figure drag-and-drop hit-test on Mac (elementFromPoint null) | SHIPPED | `src/lib/figure-drag.ts:89` bounding-rect hit-test; pin `tests/checks.ts:5119` |
| 395 | *(no ask reconstructable)* | UNATTESTED-MISSING | Zero hits (same search as 370). Needs Plane text or cancel |
| 396 | Window menu project list (AppKit's on macOS) | SHIPPED | `src/native.ts:1681`, rationale `:1733`; pin `tests/checks.ts:6847` |
| 397 | Startup/import dialogs as plain overlays, not native `<dialog>` (Mac WebKit) | SHIPPED | `src/components/startup-guide-dialog.tsx:7`; `src/views/tables/import-dialog.tsx:4` |
| 398 | Survival formatting (censor marks, band colour, at-risk sizing; step position) | PARTIAL | Shipped #151-merged + #160-ancestor: censorSymbol `src/store/types.ts:733`, band colour `src/views/graphs/survival.ts:304`, at-risk size `src/store/types.ts:266`. Step position PINNED by design: hv only (right-continuous KM; vh misstates the estimator) — pin `tests/plane4/partials-completion.ts:218`, re-pinned in this lane |
| 399 | Small Format completions: wire dead fit options (fitWidth/Color/Dash, bandFill/Color) | SHIPPED | XY overlays #151-merged; binding/generated #160-ancestor: `src/views/graphs/binding-curve.ts:32` fitLine, `src/views/graphs/generated-curves.ts:35` |
| 400 | *(no ask reconstructable — axis cluster begins at 401)* | UNATTESTED-MISSING | Zero hits (same search as 370). Needs Plane text or cancel |
| 401 | Hide axis + scale bars | SHIPPED | `src/store/types.ts:900` hidden axes, `:321` ScaleBar; reader `src/lib/project-file.ts:596`; #137 merged |
| 402 | Additional major/minor ticks + grid control | SHIPPED | `src/store/types.ts:907` tick lists; reader `src/lib/project-file.ts:607`; #137 |
| 403 | Natural-log (ln) axis scale, ticks at e^k | SHIPPED | `src/views/graphs/plot-helpers.ts:1909`; `src/store/types.ts:472`; #149 merged |
| 404 | Number formats on log axes | SHIPPED | `src/views/graphs/plot-helpers.ts:1376` log-axis relabelling; #149 |
| 405 | Computed minor ticks on/off per axis | SHIPPED | `src/store/types.ts:980`; `src/views/graphs/plot-helpers.ts:1700`; #149 |
| 406 | Reverse axis (incl. broken-axis XOR) | SHIPPED | `src/store/types.ts:971`; `src/views/graphs/plot-helpers.ts:1756`; #149 |
| 407 | Tick-label prefix/suffix + rotation | SHIPPED | `src/store/types.ts:990` prefix/suffix, `:1001` angle; `src/views/graphs/plot-helpers.ts:1781`; #149 |
| 408 | Row-title X tick labels | SHIPPED | `src/views/graphs/axis-frame.ts:26`; `src/store/types.ts:930`; #148 merged |
| 409 | Frame style (box/open/none) + paper/plot colours | SHIPPED | `src/store/types.ts:194` frameStyle, `:935` colours; paper precedence #170-ancestor; #148 |
| 410 | Origin position (crossing spines) | PARTIAL | Crossing lines shipped #148 (`src/store/types.ts:943` xOrigin/yOrigin; drawn in axis-frame pass). Spine *position* PINNED impossible: Plotly overlay axes have no fractional placement (evidence + composition pin `tests/plane4/partials-completion.ts:239`, re-pinned here). Edge spines stay by design |
| 411 | Per-spine colour/thickness | SHIPPED | `src/views/graphs/axis-frame.ts:47` resolved spine look; `src/store/types.ts:950`; #148 |
| 412 | Y-title location/rotation | PARTIAL | Shipped #148: `src/store/types.ts:234` location, `:237` rotation. Remainder (open #182): relocated title can exit the sheet at extremes (visual finding #161); clamp hardening untouched |
| 413 | Graph Inspector (read-only resolved values) | SHIPPED | `src/views/graphs/graph-inspector.ts:1`; rows `src/views/graphs/format-panel.tsx:121`; #148 |
| 414 | Categorical tick skip/rotate controls | SHIPPED | `src/store/types.ts:239` catTickSkip, `:241` catTickRotate; #148 |
| 415 | Cross-project drawing-object placement (clipboard transfer) | SHIPPED | `src/lib/layout-objects.ts:339` transfer; window paste `src/components/drawing-objects.tsx:357`; #154 merged |
| 416 | Numeric placement panel (X/Y/W/H) | SHIPPED | `src/components/drawing-objects.tsx:719`; `src/lib/layout-objects.ts:292`; #154 |
| 417 | Rotate drawing objects | PARTIAL | Sheet/figure rotation shipped #154 (`src/lib/drawing-object-export.ts:60`); graph picture bake shipped #171-ancestor (`src/lib/drawing-object-export.ts:287` prepareDrawingObjects). Remainder: ceil epsilon + pixel proof — open #186 (stacked, untouched) |
| 418 | Drawing-object export (sheet objects into images) | SHIPPED | `src/lib/drawing-object-export.ts:1`; merge `src/store/mcp-export.ts:441` (seq-238 exporters, extended #154) |
| 419 | Align / distribute / lock objects | SHIPPED | `src/lib/layout-objects.ts:74`; locked refusal `src/store/mcp-graphs.ts` seq-419 branch; #154 |
| 420 | Rulers, guides, snap | SHIPPED | `src/components/drawing-objects.tsx:631` rulers, `:243` snap; #154 |
| 421 | Marquee select, arrow nudge, Shift-constrained drag | SHIPPED | `src/components/drawing-objects.tsx:273` marquee, `:217` constrained drag; #154 |
| 422 | Pairwise bracket formatting (end length, label position/colour) | SHIPPED | `src/store/types.ts:580`; `src/views/graphs/significance-overlay.ts:193`; #151 merged |
| 423 | Number-at-Risk table on log axes | PARTIAL | log10/log2 shipped #151: `src/views/graphs/survival.ts:76`, `:338`. Remainder: ln-scale at-risk ticks — open #172 (stacked on #151), untouched. (#169-ancestor fixed ln axis *labels* at 3 s.f., not at-risk columns) |
| 424 | *(no ask reconstructable)* | UNATTESTED-MISSING | Zero hits (same search as 370). Needs Plane text or cancel |
| 425 | Picture import / crop / border | PARTIAL | Shipped #154: crop display `src/components/drawing-objects.tsx:546`, border `src/lib/drawing-object-export.ts:239`; graph bake #171-ancestor. Remainder: epsilon/proof — open #186, untouched |
| 750 | (no ask in repo) | ATLAS-OWNED | Atlas-owned per amendment gate-read. Repo inventory this lane: `git grep seq 750` on main = 0 hits (src/tests/docs/*.md). No build; Atlas supplies Plane text or cancels |
| 753 | (no ask in repo) | DEFERRED | Deferred per Atlas snapshot (round brief). Repo inventory this lane: `git grep seq 753` on main = 0 hits; no PR title/body hit (#1–#200 searched). Do not build until Atlas un-defers with text |
| 754 | (no ask in repo) | DEFERRED | Deferred per Atlas snapshot (round brief). Repo inventory this lane: `git grep seq 754` on main = 0 hits; no PR title/body hit (#1–#200 searched). Do not build until Atlas un-defers with text |
| 755 | Publisher signing (reserved-id attestation) | HELD | #132 OPEN implements it; absent on main (`src/plugins/publisher-attestation.ts` does not exist). #132 body: private key generated in lane env, must move offline/destroy copies; LabForge signed build + signing tooling outstanding. Ceremony decision is Smit's; nothing generated here. |
| 756 | Guard project scope (boundProjectId) | HELD | Implemented on #132 (`boundProjectId` host-side at launch, guard denies foreign `projectId`); on main `grep -rn boundProjectId src/` = 0 hits. Drains with #132 separately. Residual named in #132: tableId-only calls rely on host router. |
| 757 | Excluded/cell-color carry in MCP writes | SHIPPED | `src/store/mcp-dispatch-tables.ts:220-223` (marks without data throw loudly, seq 757); commit `38dd20fc` ancestor of main. |
| 758 | MCP stale-cache rerun (checkFreshness) | SHIPPED | `src/store/mcp-dispatch-analyses.ts:261` `checkFreshness` + bounded rerun; `tests/equiv/l5-stale.ts:468,608`; equiv l5 **11/11** run this lane. |
| 759 | Workflow stale verification (host readTableData) | PARTIAL | Engine verification on main (`src/workflows/run.ts:217,353,389,435`); production host `src/store/workflow-host.ts:32` offers NO `readTableData` on main (plane8 pin asserts absence). Complete fix verified by diff inspection on open #190 (`plane7/pinned-divergences`, workflow-host +21 lines: readTableData over getNode + settleCommit). Not duplicated. |
| 760 | Missing-id canonical messages | SHIPPED | `src/lib/missing-node.ts:1`; equiv l4 **5/5** + plane 760 section pass this lane. |
| 761 | Graph title/name (create-with-name) | SHIPPED | `src/store/mcp-graphs.ts:1351,1447`; create-with-name `src/store/use-project-store.tsx:2952-2960,3390-3398`. Plane pin **36/37 base -> 37/37 head**; plane8 behavioral forwarding pin (name 5th arg, title follows, clash refused pre-create, blank title wins). Production pin fix (stale mock) is open PR #199; production semantics are on main. |
| 762 | Undo labels / host undo-redo | SHIPPED | Labels verbatim; equiv l2 **8/8** with pinned divergence Typing-vs-"Edit Table" (whole-table MCP write has no grid-typing equivalent — #133 design, retained). `WorkflowHost.undo/redo` `src/workflows/run.ts:66,69`. Create-with-name one-undo-step shipped (see 761). |
| 763 | AI-chat rows/aliases | SHIPPED | Commits `6781aff8`+`3c2a3ae1` ancestors of main; `src/components/ai-chat-panel.tsx:653`, `src/lib/ai-chat-session.ts:330`, `src/lib/ollama.ts:83`. |
| 764 | (ask not in repo — Atlas-owned) | ATLAS-OWNED | Zero refs in `src/`/`tests/` (only precision-fixture numerals). Atlas owns 764 proof per round brief; no build here. |
| 765 | Clipboard strict paste | SHIPPED | `src/views/tables/table-data.ts:2298-2301`; format-fuzz **21/21** run this lane. |
| 766 | .hlx named drops | SHIPPED | `src/lib/project-file.ts:753`; format-fuzz pass. |
| 767 | .pzfx cell text | SHIPPED | `src/lib/pzfx.ts:329,388` `pzfxCellValue`; commit `de8c5a80` ancestor; format-fuzz + format-remainders pass. |
| 768 | CSV junk-after-quote | SHIPPED | `src/lib/prism-csv.ts:19-23`; format-fuzz 768 checks pass. |
| 769 | XLSX CDATA import | SHIPPED | `src/lib/tabular-import.ts:268`; pins pass. |
| 770 | .prism break naming / writer report | PARTIAL | `src/lib/prism-write.ts:546` on main. Full writer-report completeness is open #177 (stacked #167) per its body. |
| 771 | Bubble export fidelity (raster restore) | PARTIAL | Screen cap named + `denseFullPoints` tagged `src/views/graphs/bubble-plot.ts:177-186`; `vectorTraces` restores all 6001 points (behavioral probe + plane8 pin). `rasterTraces` still exports the decimated subset (probe: raster 3001 vs vector 6001) = #191 defect A, open `plane7/export-fidelity` (no bubble-specific pin there — owed on that stack). Pinned as expected-current in plane8 pin; must flip when #191 lands. |
| 772 | Survival stats correctness | SHIPPED | `tests/plane/stats-correctness.ts:243-259` hand log-rank 25/17; suite **41/41** run this lane. *Shared remainders for 772–778: partial-ω² CI open #173; total-ω² pinned-by-design proof open #189 (stacked); batch per-test params open #175→#178 (stacked). |
| 773 | Correlation/regression correctness | SHIPPED | `tests/plane/stats-correctness.ts:163-171`; 41/41. *Shared remainders for 772–778: partial-ω² CI open #173; total-ω² pinned-by-design proof open #189 (stacked); batch per-test params open #175→#178 (stacked). |
| 774 | Nonlinear-fit correctness | SHIPPED | `:184-198` exact 4PL recovery; 41/41. *Shared remainders for 772–778: partial-ω² CI open #173; total-ω² pinned-by-design proof open #189 (stacked); batch per-test params open #175→#178 (stacked). |
| 775 | Contingency correctness | SHIPPED | `:201-212` Fisher hand value 162/792; 41/41. *Shared remainders for 772–778: partial-ω² CI open #173; total-ω² pinned-by-design proof open #189 (stacked); batch per-test params open #175→#178 (stacked). |
| 776 | Rank-test correctness | SHIPPED | `:215-226` refusals with cause; 41/41. DO-NOT-FIX Friedman Dunn tie untouched. *Shared remainders for 772–778: partial-ω² CI open #173; total-ω² pinned-by-design proof open #189 (stacked); batch per-test params open #175→#178 (stacked). |
| 777 | ANOVA correctness | SHIPPED | `:229-239` hand F=12, P=1/49; 41/41. *Shared remainders for 772–778: partial-ω² CI open #173; total-ω² pinned-by-design proof open #189 (stacked); batch per-test params open #175→#178 (stacked). |
| 778 | Descriptive extremes (extremeScale) | SHIPPED | `src/stats/column/descriptive-statistics.ts:7,23-27` `extremeScale`; superseded pin `tests/checks.ts:85247`; commit `8883a799` ancestor. *Shared remainders for 772–778: partial-ω² CI open #173; total-ω² pinned-by-design proof open #189 (stacked); batch per-test params open #175→#178 (stacked). |
| 779 | Grid rename keyboard (Shift+F2) | SHIPPED | `src/views/tables/grid.tsx:688-690` Shift+F2 + Ctrl+Shift+F2 nested top-group (commit `25616b05` ancestor; pin `tests/plane4/postland-legs.ts:217`). #138's "top group mouse-only" residual superseded on main. |
| 780 | Menu fallback menubar (roving tabindex) | PARTIAL | `src/native.ts:1796` fallback (pre-existing). This PR: menubar roving (above). PINNED residue: picture-only fallback items render as textless buttons (actions preserved, no name/image — `buttonFor` in `src/native.ts`); rendering picture items as images is scoped out. Roving-tabindex remainder is built only in open PR #199 — PARTIAL on main. |
| 781 | Preferences aria-describedby | SHIPPED | `src/components/preferences-dialog.tsx:139`; a11y node pin pass this lane. |
| 782 | Live regions + web undo routing | SHIPPED | `src/components/status-bar.tsx:141` always-mounted; DOM proof `tests/ui/undo-routing4.spec.ts:1-8` on main (`4ea7f003` ancestor); neighbour UI run pass. |
| 783 | TabBar roving/Delete/Alt+Arrow reorder | PARTIAL | Pre-existing: `src/components/tab-bar.tsx` Delete-close + close buttons `tabIndex={-1}`. This PR: Alt+Arrow reorder (above). PINNED residue: (a) no `tabpanel` association — `role="tablist"` at `src/components/tab-bar.tsx:62`, zero `tabpanel` in `src/`; views render route-wise in AppShell without a panel id. Same structural class as Results tablist (`src/views/analyses/analysis-results-view.tsx:559`, tab-owned sections interleaved via context `:59-87`; #195's pin stands: one id per tab is not trivially correct). Needs a panel-structure decision, not a drive-by. (b) Results cell-background paint context-menu-only (#195 pinned minor, unchanged). Alt+Arrow reorder is built only in open PR #199 — PARTIAL on main; tabpanel residue pinned (#195). |
| 784 | AA error token (no text-red-600) | SHIPPED | `grep -rn text-red-600 src/` = **0** (plane8 pin scans every src .ts/.tsx); AA token pin passes. |
| 785 | (no ask reconstructable — see evidence) | UNATTESTED-MISSING | Zero hits for seq 785 in `src/`/`tests/`; zero in PR bodies #130/#132/#133/#138/#145 — every range skips 785 (779-784+786 in #138/#195 titles); `git log --grep=785` has no such seq commit. No ask exists in-repo to build against; needs the Plane seq text (product decision). Scoped remainder named, not invented. PINNED in PR #199 wording; harmonised here to UNATTESTED-MISSING (same evidence). |
| 786 | Parts-of-Whole template | SHIPPED | `src/lib/templates.ts:48,129`; commit `bfab4371` ancestor (#138). |
| 787 | Merge .pzf | SHIPPED | `src/store/document-import.ts:395`, `src/store/mcp-document.ts:503`; format-remainders **11/11** incl. 787 checks run this lane. |

## Notes

- DO-NOT-FIX pins untouched (Friedman Dunn tie, fci/xci [0,0] truncation, etaCI header typo, pzfx comma-decimal heuristic).
- PR #46 proof remains Atlas-owned per brief; not verdicted here beyond naming (#46 MERGED, hlx-worker-parse).
- Companion pin: `tests/plane9/plane-zero-verdicts.ts` (doc completeness: 153 seqs, one row each).
