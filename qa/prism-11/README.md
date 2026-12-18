# Prism 11 parity evidence

Reference install: GraphPad Prism 11.2.0 (build 337), macOS. Live capture started November 28, 2026. Use synthetic inputs or the public corpus.

Most Prism-native artifacts named below (`*.tsv` pastes, `*.prism`, `*.pdf`) are proprietary captures and are **not committed to this repo** (Low #1) — they are named in plain text, not linked, because a clean checkout cannot resolve them. Exceptions: `prism11-linear-regression.prism` is committed under `tests/testdata/prism/` and its SHA-256 matches the hash recorded below, and the seq-701 capture set under `seq701/` (synthetic inputs, results text, `.prism` captures, manifest and `SHA256SUMS.txt`) is committed as the durable record for that batch. The values and hashes recorded in this file are the durable record for the rest; the missing captures themselves cannot be re-captured byte-for-byte from this record alone, because neither their contents nor their hashes are recorded here.

## Verified live

- The Create screen offers XY, Column, Grouped, Contingency, Survival, Parts of Whole, Multiple Variables, and Nested tables.
- XY tables offer individual Y values, replicates, and precomputed errors. X can be numeric, numeric with errors, date, or elapsed time.
- The Navigator exposes data, info, results, graphs, and layouts. A new XY table gets a linked graph.
- Pasting the six pairs in `linear-regression.tsv` into X and Y and running Simple Linear Regression with the unconstrained defaults produced the following displayed values.

| Statistic | Prism 11.2.0 |
| --- | ---: |
| Slope | 2.086 |
| Y-intercept | -0.4667 |
| X-intercept | 0.2237 |
| Slope standard error | 0.1966 |
| Intercept standard error | 0.7655 |
| Slope 95% CI | 1.540 to 2.631 |
| Y-intercept 95% CI | −2.592 to 1.659 |
| X-intercept 95% CI | −1.047 to 1.013 |
| R² | 0.9657 |
| Residual standard deviation | 0.8223 |
| F (df 1, 4) | 112.6 |
| Slope p value | 0.0004 |

The dialog used four significant digits, automatic fitted-line endpoints at X = 1 and 6, and enabled the confidence intervals at X = 0 and Y = 0. Runs test, residual plot, and confidence bands were off. After restarting Prism, I saved [the native project](../../tests/testdata/prism/prism11-linear-regression.prism), closed it, and reopened it from disk. Prism showed the linked analysis and reproduced the displayed R² and p value. The archive also passed an integrity check. SHA-256: `ef555389be0a0977f89a458a08cc9062adfce77dc0b37300f36316af61769491`. Titer import and export are separate checks.

## Capture queue

| Priority | Workflow | Preserve before expiry |
| --- | --- | --- |
| 1 | Repeated-measures and nested mixed effects | Balanced control and unbalanced case with a missing cell; Legacy, Kenward–Roger and Satterthwaite settings, F, numerator and denominator df, p values, contrasts and availability of corrections |
| 1 | Calculated variables | Conditional aggregation, arithmetic around aggregates, partition/order/window clauses, blank and tie handling, recalculation after editing source cells |
| 1 | Project exchange | Prism 11-generated project with mixed table types, analysis descendants, graph/layout, exclusions and calculated variables; verify reopening; compare Titer import against source, and separately exercise Titer export where supported |
| 2 | Cox and contingency | Cox with tied event times, censoring and disparate predictors under each tie method; large-count Baptista–Pike confidence intervals |
| 2 | Multiple variables and clustering | Graph type and role combinations, independent level ordering, reordering in analysis outputs, clustering settings and license availability |
| 2 | Graphs, figures and exports | Representative graph families and panel layout; export dimensions, axis/label formatting, error bars, and vector glyph behavior |
| 3 | Remaining workflows | Compare each table family, import source, analysis option/result, automation, and integration against Titer and the public guides. Record live availability for tier-dependent features and keep product decisions explicit. |

For each case, capture input, exact configuration, displayed/exported outputs, Prism build, and Titer revision when compared. Track the associated engineering work in Plane after confirming the gap. Menu presence alone is evidence of availability, and numerical parity requires a comparison.

Sources: [Prism 11.2 release notes](https://www.graphpad.com/updates/prism-11-2-0-release-notes), [Prism 11 user guide](https://www.graphpad.com/guides/prism/latest/user-guide/index.htm), the Titer validation notes (repository root; no committed VALIDATION.md exists).

## One-way repeated measures with a missing value

Paste `one-way-reml.tsv` (not committed) into a Column table with subjects matched across rows. Use One-Way ANOVA, choose matched rows and explicitly select mixed effects. Keep Gaussian distribution, GLM initial values, and retain zero-variance terms. No pairwise comparisons were requested.

| Method | F | Numerator df | Denominator df | Displayed p |
| --- | ---: | ---: | ---: | --- |
| Kenward–Roger | 40.37 | 2.000 | 11.05 | <0.0001 |
| Satterthwaite | 40.37 | 2.000 | 11.10 | <0.0001 |
| Legacy | 40.37 | 2 | 11 | <0.0001 |

Prism reported seven subjects, one missing value, random subject SD 2.039, residual SD 0.9521, and matching likelihood-ratio statistic 14.08 with one df and p = 0.0002 under Kenward–Roger. The automatic model choice says it uses Kenward–Roger if a value is missing and Geisser–Greenhouse repeated-measures ANOVA if the table is complete. Titer already has method-related code and tests. Compare against these observed outputs through its one-way analysis workflow before filing an implementation gap.

The Legacy result was captured from the live results table. Prism’s Save dialog left Save disabled for this project, so the TSV and results above are the durable record.

## Existing Plane work

The full 579-item Plane scan found TITER-186 already in progress for live Prism 11 round-trip automation, TITER-289 for the export round-trip blocker, TITER-181 for mixed-effects degrees of freedom and automatic selection, and TITER-156 / TITER-372 for calculated variables. TITER-372 is Done. Use these issues when matching verified defects to existing work.

## License restriction confirmed in the app

The installed Prism 11.2.0 can create a Multiple Variables table and accept synthetic numeric input. In the Data Inspector, the formula entry button is disabled and Prism displays a license restriction for calculated variables. This blocks live validation of both core formulas and the 11.2 formula extensions under the current entitlement. Existing Plane work also records a Standard-license restriction for nine Prism 11.1 Multiple Variables graph types (TITER-209). Public documentation and Titer's own test coverage can establish scope, while actual Prism results require an entitlement that exposes the feature.

The current Titer guide reports an existing baseline of 397 fully covered items out of 470. That is the repo's stated baseline. It was not independently reverified by this capture.

## Large-count odds-ratio confidence interval

Paste `contingency-large-counts.tsv` (not committed) into a 2×2 Contingency table. Select Fisher's exact test, two-sided, enable Odds ratio, and select Baptista–Pike with 95% confidence and four significant digits. Prism showed Fisher p < 0.0001, odds ratio 1.137 (95% CI 1.074–1.202), and reciprocal 0.8798 (95% CI 0.8319–0.9309). The result explicitly identified Baptista–Pike. The installed license exposed this workflow, while the separate Phi option was restricted.

Titer's `src/stats/contingency/chi-square.ts` currently reports the conditional estimate and interval from R's `fisher.test`. Candidate gap: offer Baptista–Pike as an explicit choice in the existing contingency workflow. Preserve the conditional estimate/interval for existing saved analyses. Test the displayed precision against this case and add independent small-count, sparse, and row-swapped cases. Test Fisher's p value independently of the interval choice. [GraphPad contingency guide](https://graphpad.com/guides/prism/latest/statistics/stat_howto_contingency_tables.htm)

## Restricted feature research

| Workflow | Documented behavior and Titer acceptance target | Existing coverage |
| --- | --- | --- |
| Calculated variables | Formulas reference table variables and update downstream on edits. Check the public function list by name and behavior, including blank propagation, invalid inputs, and conditional/windowed aggregates. Keep parser, inspector, persistence, and MCP behavior aligned. | TITER-156 tracks remaining formula/inspector functionality. TITER-372 is Done and current tests cover filters, partitions, ordering, windows, and conditional aggregates. |
| Categorical Multiple Variables graphs | Pair a categorical axis with a continuous variable for bars, box plots, violins, and column scatter. Preserve summaries, error bars and connecting lines where appropriate. Compare each shape and role combination through graph creation, save/reopen, export, and MCP. | TITER-209 already tracks these graph kinds. |
| Categorical ordering | Support entry/name/row/frequency sorts, reversal and manual ordering, independent graph order, and analysis ordering. Verify that ordering controls never change the categorical values or reorder source data. | Titer has four presets and stored table orders in `src/lib/variable-types.ts`. TITER-340 covers categorical ordering, TITER-358 covers graph data objects and level order, and TITER-390 covers Prism-format persistence. |
| Analysis roles from Multiple Variables tables | Filter eligible role assignments by variable type. Exercise nonlinear regression, Kaplan–Meier, t tests, and multifactor ANOVA with categorical and continuous columns and multiple responses where supported. | TITER-157 and TITER-158 cover core analysis paths. Role picker details need a separate comparison. |
| Automated K-means cluster selection | Evaluate candidate k over the configured range, report each documented index and recommendation, choose the modal recommendation, and fit the selected k. Define tie and invalid-index handling explicitly and test deterministic seeds. | Titer has K-means and diagnostic graph paths. No consensus selector surfaced in the initial source and Plane title checks. Verify descriptions and existing K-means acceptance criteria before filing a new item. |
| Restricted effect sizes and survival outputs | Compare ANOVA η², partial η² and Cohen's f, contingency Φ and Cramér's V, t-test effect sizes, and the survival number-at-risk display including axis changes and optional cumulative censoring. | Titer has these statistical families and risk tables. Attribute gaps to individual methods, interval choices or graph behaviors after verification. |

Public sources: [license feature inventory](https://www.graphpad.com/support/faq/restricted-features/), [11.1 feature details](https://www.graphpad.com/updates/prism-11-1-0-release-notes), [formula reference](https://www.graphpad.com/guides/prism/latest/user-guide/available_functions_transforms_table.htm), [cluster selection methods](https://www.graphpad.com/guides/prism/latest/statistics/stat_clustering_optimal_cluster_number.htm).

## Cox regression with tied event times

Paste `cox-tied-events.tsv` (not committed) into a Multiple Variables table. Set A as time, B as outcome (0 censored, 1 event, other values missing), and C as the only continuous main effect. No interactions or transforms. Prism analyzed 12 rows, eight events, four censored observations and two events tied at time 2.

| Ties setting | Coefficient | 95% profile interval | Hazard ratio | 95% profile interval | AIC |
| --- | ---: | --- | ---: | --- | ---: |
| Auto, resolved to Exact | 0.9542 | 0.04696–2.096 | 2.597 | 1.048–8.134 | 23.87 |
| Efron | 0.9440 | 0.04364–2.069 | 2.570 | 1.045–7.913 | 25.28 |
| Breslow | 0.9202 | 0.02549–2.034 | 2.510 | 1.026–7.646 | 25.64 |

Prism's selector also offers explicit Exact. Auto says it uses Exact for few ties and Efron otherwise. The switch threshold was not measured. Titer's current Cox PH runner exposes Efron and Breslow and reports Wald intervals. Auto/Exact selection and profile-likelihood intervals are candidates for a parity brief, with backward compatibility for existing analyses. This fixture does not test the extreme-risk convergence changes in Prism 11.2.

The multi-sheet audit project now holds three input tables and three linked analyses. Save a Copy showed a disabled Save button in both the QA folder and a local temporary folder, so no multi-sheet archive was verified in this session.

## Figure layout and PDF export

Created a populated portrait standard layout with two stacked linked graphs, starting with Data 1. Prism placed the matched-column plot above the contingency bars. The dialog also exposes an explicit grid, blank canvas, placeholders, page orientation, background and optional master title.

Exported `prism11-layout.pdf` (not committed) with PDF, actual size, RGB and white background. Poppler identified one 448 × 692 pt page. Rendering showed both panels, axes and the lower legend. Prism also offered EPS, SVG, TIFF, JPEG, PNG and BMP. Their output bytes and options were not individually tested. PDF SHA-256: `a1d2ce0330e3c01d935fb238f2bec8983084fc2725463f594cc39661ab435e09`.

## Titer 2.0.9 regression project exchange

Tested Titer source revision `269778360fc4d6136beae92b401a897ed8240e89` using its production Prism converter and writer. All six XY pairs transferred exactly, and Titer preserved the imported table cells on re-import of its own export. The Titer-written project (`titer209-regression.prism`, not committed) also opened as a native project in Prism 11.2.0 and displayed the expected XY values. The Titer import and writer test suites both passed.

The converter recognized the source analysis as `SIMPLE_LINEAR_REGRESSION` but omitted it even though Titer has its own linear-regression analysis. The source fitted graph lists the original Y dataset and the derived regression line. The graph regeneration planner declined that graph with a missing-source reason. The second source graph is empty and has no dataset links. This is a verified gap in analysis transfer and fitted-graph regeneration on the fixture. TITER-291 tracks graph regeneration broadly; the Plane title scan did not find a dedicated simple-linear-regression transfer issue. The successful table-only exchange does not resolve the separate multi-sheet work tracked in TITER-186 and TITER-289.

A Muse brief for analysis transfer should pin the supplied Prism fixture, recreate the regression on the correct X/Y input with the observed settings, recompute rather than importing stale results, and report separately any unsupported options. Validate linked line regeneration with a separate assertion after analysis transfer is supported. Keep the source archive byte-identical and preserve honest transfer reporting.

The graph regeneration suite passed 105/105. The native .prism import and writer suites passed 30/30 and 31/31 respectively. The legacy PZFX writer suite finished 39/56 on this Mac: all 17 failures came from lxml rejecting the supplied XSD's nondeterministic content model before it could validate the output fixtures. This run did not establish a writer defect. The live native multi-sheet save remains blocked by the disabled Save control, and the Titer GUI picker did not activate Open on the fixture. The successful exchange used the production converter/writer directly and Prism's GUI for final reopening.

## Export parity against Titer main

Compared the observed Prism 11.2 layout export dialog and the public Prism 11 export guide with Titer remote main `2b489a8a709e834d4ca027fa92b1fd36005f1ba0`. Export-related paths compared here were unchanged from the local test checkout `26977836`.

| Workflow | Evidence and disposition |
| --- | --- |
| Graph/layout formats | The seven formats seen on Prism Mac (PDF, EPS, SVG, TIFF, JPEG, PNG, BMP) are present in Titer's shared format list. Titer also exposes 100, 300, 600, and 1200 DPI for raster output. This is a source/UI capability check. |
| Export sizing | Prism's dialog has Actual and target width, and the published guide defines the boundary as the visible objects with a small margin. Titer graphs have current-size/custom-width choices. Titer figures have configurable canvas dimensions. Compare scope and scaling of a layout-level export width override before calling this equivalent. See TITER-216. |
| Print color and TIFF | Titer has CMYK for PDF/EPS/TIFF and grayscale paths. Titer's TIFF writer emits RGB, CMYK or grayscale using PackBits. The guide also lists indexed color and monochrome TIFF. Track these under TITER-216. |
| Single PDF from several sheets | Prism documents a combined, multi-page export, including its `ExportAllPDF` script command. Titer's export planner emits a separate file per sheet. Its script interprets the first argument as a folder. An executable two-graph probe confirmed that `ExportAllPDF "combined.pdf"` plans `combined.pdf/Graph 1.pdf` and `combined.pdf/Graph 2.pdf`; adding `RGB, CLEAR` stops with an unexpected-argument error. See TITER-295 for the earlier separate-file script implementation. |

For the combined-PDF gap, pin a two-page export with stable order, physical page dimensions and vector content where supported. Cover the filename and color/background handling. Preserve the existing separate-file workflow for Titer scripts and UI users. The comparison used public documentation for multi-page semantics and did not live-export multiple pages from Prism.

Sources: [Prism export options](https://www.graphpad.com/guides/prism/latest/user-guide/exporting_options.htm), [Prism script export commands](https://www.graphpad.com/guides/prism/latest/user-guide/exporting_a_graph_or_layout.htm).

## Titer 2.0.10 continuation

The Mac app showed the 2.0.10 release notes. Running **File → Import Prism File** on a byte-identical local copy of the regression fixture opened a new Titer project. Its report identified Prism 11.2.0.337 and format 1-6-2, transferred one data table and one info sheet, and transferred zero analyses and zero of two graph sheets. One graph contains the fitted line and the other is empty. The report also listed two orphan sheets and skipped an empty Data 2. **File → Open** selected the same file but displayed directions to the dedicated importer. This resolves the earlier GUI reproduction blocker. The import dialog's explanation that the analysis is unsupported in Titer refers to the converter. Simple linear regression is available as a native analysis.

The live Plane search found the following existing work. These issues cover the specific gaps in the earlier captures.

| Plane issue | Finding |
| --- | --- |
| [TITER-588](https://plane.smitpatel.net/titer/browse/TITER-588/) | Import linked simple linear regression from .prism |
| [TITER-590](https://plane.smitpatel.net/titer/browse/TITER-590/) | Regenerate the fitted graph after importing the analysis |
| [TITER-589](https://plane.smitpatel.net/titer/browse/TITER-589/) | Baptista–Pike odds-ratio intervals |
| [TITER-591](https://plane.smitpatel.net/titer/browse/TITER-591/) | Exact ties and profile-likelihood intervals for Cox regression |
| [TITER-592](https://plane.smitpatel.net/titer/browse/TITER-592/) | Consensus cluster-number selection for K-means |

### One-way mixed-effects results

Ran the seven-subject fixture through the production `runAnalysis("rm-anova", data, { mixed: true, posthoc: "none" })` path with bundled webR runtime code. The one-way runner and dispatch sources are identical in the 2.0.9 checkout and remote 2.0.10 main. For the Kenward–Roger case, Titer returned F = 40.3661033, df = (2, 11.0512011), p = 0.00000831789, subject SD = 2.0385019 and residual SD = 0.9520772. These match the corresponding displayed Prism values at their reported precision. Titer's result had no matching likelihood-ratio statistic, degrees of freedom, or p value.

The one-way wizard and runner expose a fixed Kenward–Roger method. Supplying each of the other two method names programmatically to the same runner returned the same Kenward–Roger result. Prism gave denominator df 11.10 under Satterthwaite and 11 under Legacy. Titer's separate general mixed-effects runner exposes all three choices, so its coverage does not carry over to the one-way workflow. Posted the one-way method-selector and matching LRT reproduction as a comment on [TITER-181](https://plane.smitpatel.net/titer/browse/TITER-181/). Balanced and missing-data automatic paths, nested models, and adjusted contrasts still need independent cases. [Prism 11.2 release notes](https://www.graphpad.com/updates/prism-11-2-0-release-notes)

### Broader source audit

GitHub confirmed remote main at `2b489a8a709e834d4ca027fa92b1fd36005f1ba0`. The following differences are grounded in public Prism documentation and Titer source. Feature parity for each row also needs a save/reopen check and MCP coverage where the workflow has an MCP entry point.

| Area | Gap or remaining comparison | Titer evidence |
| --- | --- | --- |
| Project exchange | Native Prism analysis import is limited to recognized nonlinear models and survival. Check source dataset selection, fitting options, result-sheet links, frozen results and layout reconstruction across the other analysis families. The survival mapping sets log-rank and Holm explicitly, so alternate Prism settings need a fixture. The regression import failure above is live-confirmed. | [Prism converter](../../src/lib/prism.ts), [graph regeneration](../../src/lib/prism-graph-regen.ts), TITER-186/289/291/588/590 |
| Templates and methods | Titer has template and method UX, including its own .pzt/.pzm files. Check cross-application compatibility independently. Both use .pzt, while Titer expects its own JSON project envelope and Prism documents a native project opened as a template. Test an actual Prism-authored .pzt with links and instructions. | [Titer template format](../../src/lib/template.ts), [Prism templates](https://graphpad.com/guides/prism/latest/user-guide/templates.htm) |
| MV graph roles | Titer exposes Prism 11.1 graph names and reuses plot builders that group by column. Prism can encode a categorical variable as the axis and summarize a separate continuous variable by its levels. Compare long-form categories, independent order, paired profiles and rendering of missing levels. | [Titer MV graph builders](../../src/views/graphs/mv-graphs.ts), [Prism MV graph guide](https://graphpad.com/guides/prism/latest/user-guide/using_multiple_variables_graphs.htm), TITER-209/340/358 |
| MV graph objects | The matrix heatmap plots numeric table cells. Prism also groups by both categorical axis variables and aggregates a separate metric, including a categorical mode. Check graph-level confidence ellipses and convex hulls independently from generic drawing shapes. Compare per-level color and size, combined legends and switching object visibility. | [Titer heatmap](../../src/views/graphs/heatmap.ts), [Prism heatmap roles and aggregation](https://www.graphpad.com/guides/prism/latest/user-guide/mv_graphs_heatmaps.htm), TITER-358 |
| Curve-fitting diagnostics | Prism offers profile-likelihood and Wald parameter intervals. Titer’s shared nonlinear fitter reports Wald-style intervals, and the global, binding and enzyme paths explicitly document this limitation. Titer has weighting, model comparison, parameter transforms and difficult-fit handling in parts of its fitting stack. In the shared fit code, unstable estimates remain available as numeric values with a flag. Prism documents replacing an unstable estimate and interval with an unstable status. Check built-in, user equation and global paths independently on identifiable and nonidentifiable fixtures. | [Titer fitting code](../../src/stats/xy/nonlinear-fit.ts), [Prism Confidence tab](https://www.graphpad.com/guides/prism/latest/curve-fitting/reg_confidence_tab.htm) |
| Scripting | Titer explicitly defers `Open`, `Close`, `SaveAs`, `DuplicateFamily`, `ImportLink`, `InsertDataLink`, `Regenerate`, `SendToWord`, `SendToPP` and `Table/WTable/EndTable/NextRow`. Its `ForEach` can loop by count or sheet and rejects directory enumeration. Some operations have standalone GUI or MCP equivalents. The combined-PDF mismatch is recorded above. | [Titer interpreter](../../src/lib/prism-script.ts), [Prism scripting overview](https://www.graphpad.com/guides/prism/latest/user-guide/overview.htm), [Prism Open/Save commands](https://graphpad.com/guides/prism/latest/user-guide/opening_and_saving_prism_files.htm), [Prism DuplicateFamily](https://graphpad.com/guides/prism/latest/user-guide/creating_new_sheets.htm) |
| Platform integrations | Prism Windows documents embedded source files and live Excel linking. Titer's linked-text and Office export workflows cover other use cases. Check Windows EMF/WMF and editable OLE output separately from macOS vector copy and Office/Keynote export. | [Titer linked paste](../../src/lib/linked-paste.ts), [Titer Office export](../../src/lib/office-export.ts), [Prism linking and embedding](https://www.graphpad.com/guides/prism/latest/user-guide/using_linking_and_embedding_objects.htm) |
| Collaboration | Prism documents publishing, shared project permissions, comments and editor updates within a workspace. Titer's Box integration transfers files and the desktop analysis remains local. A hosted discussion workspace is a product-scope difference. | [Titer cloud](../../src/lib/cloud.ts), [Prism Cloud workspace roles](https://www.graphpad.com/guides/prism/latest/user-guide/prism_cloud_sharing.htm) |

### Coverage still open

The three public guides and 11.x release notes establish a reference inventory, while the older 397/470 baseline has no corresponding item-by-item ledger in this checkout. Remaining coverage includes the complete equation/model catalog, all analysis result tabs and downstream chains, all dataset and axis formatting options, table limits and file encodings, print and accessibility behavior, Windows-native integration, and 11.x bug-fix regressions. The current Prism entitlement limits live coverage of Pro and Enterprise workflows. A complete audit needs itemized Prism and Titer evidence for those surfaces before reporting a revised parity percentage.

Reference entry points: [Analyze menu inventory](https://graphpad.com/guides/prism/latest/user-guide/analyze_menu_groups.htm), [Statistics Guide](https://www.graphpad.com/guides/prism/latest/statistics/index.htm), [Curve Fitting Guide](https://www.graphpad.com/guides/prism/latest/curve-fitting/index.htm), [Prism 11.0 notes](https://www.graphpad.com/updates/prism-11-0-0-release-notes), [Prism 11.1 notes](https://www.graphpad.com/updates/prism-11-1-0-release-notes), [Prism 11.2 notes](https://www.graphpad.com/updates/prism-11-2-0-release-notes).

The regression archive currently on disk has SHA-256 `ef555389be0a0977f89a458a08cc9062adfce77dc0b37300f36316af61769491`. That is the hash of both the local GUI import copy and its source for this pass. The ZIP integrity check passed. The earlier capture recorded a different archive hash, so the current artifact's provenance beyond the live import and ZIP check remains unverified.

### Additional concrete gaps

- **Tabular import capacity.** The CSV/TSV/workbook conversion path caps input at 50,000 rows and 500 columns. Synthetic 50,001-row and 501-column inputs each produced the corresponding truncation notice. Prism documents tables with up to 2,048 dataset columns and row counts limited by available memory and disk. Its 512-subcolumn limit uses a different unit from Titer's flat import width. This comparison concerns Titer's tabular importer. [Titer import limits](../../src/lib/tabular-import.ts#L393), [Prism table limits](https://graphpad.com/guides/prism/latest/user-guide/data_table_limits.htm)
- **Native simple linear regression results.** Titer's single-series results include slope and Y-intercept with intervals, R² and slope p value. The default result builder omits the X-intercept and CI, slope and intercept standard errors, residual SD and F test displayed by Prism on the same six-pair case. Its constraint parameter offers forcing the origin. Prism also documents forcing a user-specified point and an optional runs test. These are analysis output and configuration gaps, independent of TITER-588's project import. [Titer linear regression](../../src/stats/xy/linear-regression.ts#L137), [Prism regression guide](https://www.graphpad.com/guides/prism/latest/curve-fitting/reg_linear_regression_with_prism.htm), [Prism runs test](https://www.graphpad.com/guides/prism/latest/curve-fitting/runstestfollowinglinearregression.htm)

## Mac audit conclusion

Comparison target: GraphPad Prism **11.2.0 build 337** and installed Titer **2.0.10**, with Titer source at remote main `2b489a8a709e834d4ca027fa92b1fd36005f1ba0`. This is a feature-family census of the Mac desktop applications. It incorporates the live File, Edit, View, Insert, Analyze, Change, Arrange, Family, Window and Help menus, the official guides, and the cases above. Menu presence establishes availability. Source establishes what a path offers. A matching numerical or rendered result requires a fixture.

### Mac feature ledger

| Surface | Titer coverage and remaining difference | Evidence |
| --- | --- | --- |
| Project and Finder lifecycle | Titer has project open/save, recent files, Rename/Move, autosave, recovery backups, and Revert to Saved. Prism exposes a system version browser and native project tabs with Merge All Windows. Titer uses separate project windows. The Prism app ships Quick Look preview and thumbnail extensions, and the installed Titer app has no PlugIns directory. | Live menus and installed bundle inventory. [GraphPad Mac features](https://www.graphpad.com/guides/prism/latest/user-guide/features-in-mac-but-not-window.htm), [Titer backup](../../src/lib/backup.ts), [Titer project menu](../../src/app-menu.ts) |
| Project exchange and packaging | Titer has native .hlx, merge, conversion, .prism/.pzfx/.pzf import paths, and .prism/.pzfx export paths. Prism compatibility checking is a separate live Mac command. Analysis and graph fidelity, mixed-sheet round trips, reusable Prism template interchange, and compatibility with legacy native formats have different evidence and acceptance tests. | Prior fixture and [converter](../../src/lib/prism.ts), [writer](../../src/lib/prism-write.ts), TITER-186/289/291/588/590 |
| Navigation, reuse and organization | Both offer linked-sheet inspection, duplicate/save family, project search, gallery and reusable templates/methods. Prism offers thumbnails by section and family, including data/results/info/layouts. Titer's gallery is graph-oriented. Prism family print/email and multi-sheet operations have broader scope than Titer's current-sheet actions. | Live menus, [Titer gallery](../../src/lib/gallery.ts), [Prism Navigator](https://www.graphpad.com/guides/prism/latest/user-guide/using_prism_navigator.htm), [Prism gallery](https://graphpad.com/guides/prism/latest/user-guide/using_prismgallery.htm) |
| Eight data table families | Column, XY, Grouped, Nested, Multiple Variables, Contingency, Survival and Parts of Whole appear in both apps. Titer has XY date/elapsed handling, replicate and summary paths, exclusions, series, formatting, paste special, and linked-file paste. Verified tabular-import truncation remains a capacity difference. Full combinations of summary/error columns, exclusions and format conversion have limited live evidence. | Live menus, [table types](../../src/store/types.ts), [table import](../../src/lib/tabular-import.ts), [Prism table limits](https://graphpad.com/guides/prism/latest/user-guide/data_table_limits.htm) |
| Data processing | Transform, concentration conversion, normalize, prune, baseline math, transpose, fractions, outliers, extract/rearrange and select/transform all map to Titer workflows. Verify row/column identities, missing/excluded values and linked outputs before treating each configuration as numerically equivalent. | Live Prism Analyze menu and [Titer analysis dispatch](../../src/stats/index.ts) |
| Exploration and summaries | Descriptives, row statistics, correlations, frequency distribution, normality/lognormality, one-sample distribution comparison, smooth/differentiate/integrate, AUC, PCA and p stacks map to Titer workflows. The menu census establishes equivalents. Exact tail handling, reporting, method selection and downstream result columns vary by analysis. | Live Prism Analyze menu and [Titer analysis dispatch](../../src/stats/index.ts) |
| Group comparisons and effect sizes | Titer covers t/rank tests, one-sample comparisons, one-/two-/three-way and multifactor ANOVA, multiple comparisons, nested tests, contingency, Bland–Altman and ROC. The one-way mixed-effects method and matching LRT are verified gaps. Nested and higher-way df, contrasts, variance-boundary behavior and effect-size intervals have partial evidence. | Existing REML and contingency fixtures, [Titer analysis dispatch](../../src/stats/index.ts), [Prism 11.2 notes](https://www.graphpad.com/updates/prism-11-2-0-release-notes), TITER-181/589 |
| Regression, equation library and interpolation | Titer has corresponding linear, logistic, Deming, spline/LOWESS, multiple regression, nonlinear, interpolation and function plotting workflows. Built-in polynomials through sixth order and centered variants exist. Prism additionally supports authoring implicit and differential equations. Titer's parser accepts explicit Y-as-a-function-of-X equations. The shared fitter also refuses fixed/bounded line and polynomial parameters. Numerical gaps in regression output and nonlinear confidence intervals are recorded above. | [Titer nonlinear models](../../src/stats/xy/nonlinear-fit.ts), [user-equation grammar](../../src/stats/xy/user-defined.ts), [Prism equation authoring](https://www.graphpad.com/guides/prism/latest/curve-fitting/reg_how_to_creating_a_new_equation_2.htm) |
| Survival, clustering and simulation | Titer has survival curves and risk tables with optional cumulative censoring, Cox, hierarchical and K-means, simulated datasets and Monte Carlo. Exact/Auto Cox ties, Cox profile intervals and consensus k selection are known gaps. Simulation distribution, output shape and rerun behavior need option-level checks, especially Prism's dedicated 2×2 workflow and script regeneration. | [Titer survival rendering](../../src/views/graphs/survival.ts), [simulation](../../src/stats/simulation/simulate.ts), [Prism analysis inventory](https://graphpad.com/guides/prism/latest/user-guide/analyze_menu_groups.htm), TITER-591/592 |
| Multiple Variables and 11.x | Titer implements calculated variables, conditional aggregates, window clauses and categorical order settings. It also exposes many categorical graph types. Prism 11.1–11.2 adds role assignment, level controls and direct object property remapping. Titer's column-based chart builders and matrix heatmap leave gaps for long-form role assignment and grouped metrics. Fit, save, reopen and export behavior for license-restricted combinations remains documentation/source evidence. | [Formula engine](../../src/lib/calcvars.ts), [MV charts](../../src/views/graphs/mv-graphs.ts), [Prism 11.0](https://www.graphpad.com/updates/prism-11-0-0-release-notes), [11.1](https://www.graphpad.com/updates/prism-11-1-0-release-notes), [11.2](https://www.graphpad.com/updates/prism-11-2-0-release-notes) |
| Results, info sheets and live links | Titer has analysis reports, derived data and live info constants for selected consumers. Prism exposes typed results tabs, live analysis-result constants, and linked rectangular result ranges embedded on graph/layout pages. Titer's drawing kinds do not include linked tables. Check each graphable results tab before counting downstream chaining as equivalent. | [Titer info hooks](../../src/lib/info-sheets.ts), [drawing object model](../../src/store/types.ts), [Prism results tabs](https://graphpad.com/guides/prism/latest/user-guide/analysis-tabs2.htm), [linked result tables](https://graphpad.com/guides/prism/latest/user-guide/using_showing_results_on_a_graph.htm) |
| Graph families and formatting | Titer has a substantial library across all table families, including categorical summaries, regression/diagnostic overlays, survival, heatmaps and plotted clustering results. It has legends, dates, axis limits/ticks, right Y and reference lines. Prism's discontinuous axes support per-segment range, relative width and ticks. Titer's script explicitly recognizes the segment argument and applies the request to the whole axis. Native eyedropper and project-wide spell checking have no corresponding Titer control established in this pass. | [Titer graph registry](../../src/views/graphs/index.ts), [format panel](../../src/views/graphs/format-panel.tsx), [axis script path](../../src/lib/prism-script.ts), [Prism discontinuous axes](https://www.graphpad.com/guides/prism/latest/user-guide/discontinuous_and_hidden_axes.htm) |
| Layouts, annotations and arrangement | Titer figures use linked panels, a grid, drawing objects, grouping and z-order. Prism has placeholders and guides, view/export layout controls, embedded result tables, object distribution and scientific axis alignment. Grid alignment and equal physical plot-area scaling are different behaviors and require a two-panel fixture for exact comparison. | Live Prism layout/Arrange and Titer Figure/Arrange, [Titer figure view](../../src/views/figures/figure-view.tsx), [Prism layouts](https://www.graphpad.com/guides/prism/latest/user-guide/using_creating_a_new_layout.htm), [Prism guides and snapping](https://graphpad.com/guides/prism/latest/user-guide/aligning_objects.htm) |
| Mac publishing and print | All seven observed graph file extensions have Titer equivalents. Remaining differences include multi-page PDF, print scopes, JPEG CMYK, TIFF indexed/monochrome, layout export sizing and native share destinations. Titer File → Print prints the current sheet with its configured CSS page. Prism offers sheet selections, section, project and family scopes. Titer offers PowerPoint and Keynote export paths. Test payload fidelity separately from menu presence. | Live Prism export/print and Titer File menus, [Titer page setup](../../src/lib/print-settings.ts), [graph export](../../src/views/graphs/graph-export.ts), [Prism export](https://www.graphpad.com/guides/prism/latest/user-guide/exporting_options.htm), TITER-216/295 |
| Automation and Mac services | Titer runs a subset of Prism scripts and has MCP automation. Prism's Mac route additionally includes Automator launch and existing script/file lifecycle semantics. The deferred commands listed above are grounded in the interpreter. Titer's app has its own storage and lab integration paths. Prism's native Share Sheet/Family/Project, LabArchives, Luma and Prism Cloud were observed as commands. Logged-in service operations were outside the live comparison. | [Titer script](../../src/lib/prism-script.ts), live File menu, [Prism Mac features](https://www.graphpad.com/guides/prism/latest/user-guide/features-in-mac-but-not-window.htm), [LabArchives](https://www.graphpad.com/guides/prism/latest/user-guide/labarchives.htm) |
| Accessibility, shortcuts and preferences | Both apps expose menus and substantial accessibility trees on macOS. Prism has keyboard shortcuts for section navigation, sheet/result tabs, script and graph workflows, plus contextual defaults. Titer has app preferences and keyboard navigation. AX inspection does not establish VoiceOver usability or keyboard parity for all controls. | Live AX inspection, [Prism Mac shortcuts](https://www.graphpad.com/guides/prism/latest/user-guide/keyboard_shortcuts.htm), [Titer Preferences](../../src/components/preferences-dialog.tsx) |

### Final comparison checks

- Re-ran the six-pair fixture through Titer's production linear-regression runner. Slope 2.0857143, Y-intercept −0.4666667, R² 0.9656901, slope p = 0.0004465861, slope CI 1.5399507–2.6314779 and intercept CI −2.5921106–1.6587773 match Prism at the captured display precision. The missing diagnostics listed above were absent from the returned result rows.
- Reopened the local synthetic Prism archive and opened the graph export dialog. PDF exposed Actual/custom width, Clear/White background and an All to one file option disabled for a single selection. In Gallery view, both graph sheets were selected. The batch export options enabled All to one file, and selecting it switched that radio button on. The native destination popover did not complete the subsequent export, so this establishes the live mode and leaves the output bytes and page count unverified. The Titer script probe established the separate-file behavior.
- Confirmed installed bundle versions and the two Prism Quick Look extensions. No platform-exclusive Windows features enter the Mac gap list.
- The live license supported standard workflows and restricted calculated variables and several Multiple Variables options. Paid-service operation, all equation/option permutations, large workload timings, and assistive technology performance remain unverified. The historic 397/470 inventory has a different scope and is unsuitable as a denominator for this Mac census.

The best-supported implementation handoff starts with faithful project exchange and analysis outputs. Prioritize the regression import and fitted graph pair, one-way mixed-model method dispatch, Cox ties and intervals, Baptista–Pike, and the combined-PDF compatibility remainder. Publish the broader Mac differences as capabilities with explicit acceptance evidence. Prism Cloud, LabArchives, Luma and Apple-native integration are scope decisions for a local-first desktop app. No implementation was started during this audit.
