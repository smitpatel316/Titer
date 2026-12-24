# Seq 963 — Prism 11.2 specimen capture (descriptive / ROC / variants)

Captured 2026-12-22 ~15:00–15:10 PT in real GraphPad Prism 11.2.0
(build 337) on the Mac, ahead of the ~2027-01-03 licence expiry.
Clean-room: every input is synthetic, authored for this capture; no
user files. Method: Titer-written table-only starter `.prism` files
(origin/main `b2d4e91c` writer) opened in Prism, analysis created via
Analyze → Parameters dialog, then File → Save As. The saved files are
therefore Prism-serialized analyses (analysisClass / parameters /
results / result sheets) over synthetic tables — the specimen shapes a
writer must emit verbatim. Starter tables were disposable; only the
`seq963-*.prism` specimens are kept.

## Specimens

| File | Analysis (analysisClass) | Configuration | Prism-displayed result |
| --- | --- | --- | --- |
| `seq963-descriptive-default.prism` | `DESCRIPTIVE_STATISTICS` | Column Alpha/Beta, 8 rows (Beta one blank), defaults: Mean/SD/SEM + min/max/range, 4 sig digits | Alpha mean 5.163, SD 0.2669, SEM 0.09437, min 4.800, max 5.600, range 0.8000; Beta (n=7) mean 12.34, SD 0.4721, SEM 0.1784, min 11.70, max 13.00, range 1.300 |
| `seq963-descriptive-all-options.prism` | `DESCRIPTIVE_STATISTICS` | Same table, every dialog checkbox on (sum, quartiles, CV, geometric/harmonic/quadratic means, skewness/kurtosis, 90th percentile, all five CIs at 95%) | Alpha median 5.150, Q1 4.925, Q3 5.375; Beta median 12.40, Q1 11.90, Q3 12.80 (full values in results.json) |
| `seq963-roc-default.prism` | `ROC_CURVE` | Column Control vs Patient scores (6+6, one tie at 0.61), defaults: 95% CI, Wilson/Brown, report as Percentage | AUC 0.9306, SE 0.07338, 95% CI 0.7867–1.000, P = 0.0131; auto-created ROC graph |
| `seq963-roc-swapped-fraction.prism` | `ROC_CURVE` | Same table, control/patient roles swapped in dialog, report as Fraction | AUC still 0.9306 (Prism orients the curve), P = 0.0131 |
| `seq963-correlation-spearman.prism` | `CORRELATION` | Column X/Y/Z, "No. Compute nonparametric Spearman", control-vs-all (X control), two-tailed, 95% CI | X–Y r = 1.000, P < 0.0001 exact; X–Z r = −0.9286, P = 0.0022 exact |
| `seq963-contingency-yates.prism` | `CONTINGENCY_TABLE` | 2×2 (12/38, 22/28), method Yates' continuity corrected chi-square | χ² = 3.610, df 1, z = 1.900, P = 0.0574 ns |
| `seq963-contingency-trend.prism` | `CONTINGENCY_TABLE` | 3×2 (5/45, 12/38, 22/28), method chi-square test for trend | χ² = 15.02, df 1, P = 0.0001 |
| `seq963-twoway-rm-rows-matched.prism` | `TWO_WAY_ANOVA` | Grouped Control/Treated × 3 subcolumns, rows Low/Mid/High matched ("each row a time point"), full model, GG correction | Time×Column 5.105% P = 0.0102 ε = 0.5000; Time 66.36% P < 0.0001; Column 26.34% P = 0.0007 |
| `seq963-nested-table.prism` | — (table only) | Nested table Control/Treated × 3 subcolumns, 2 experiment rows, Prism-resaved | Presents as nested (format `nested`, y_replicates); nested ANOVA refused: "not enough data" at 2 rows |
| `seq963-mixed-project.prism` | `DESCRIPTIVE_STATISTICS` + 8 tables | One project with all 8 table kinds (column, xy, grouped, nested, multivariable, contingency, survival, parts_of_whole) + descriptive analysis on the column table, Prism-resaved | All 8 tables present with Prism formats; descriptive mean Alpha 5.075 / Beta 12.30 |

## Dialog facts recorded at capture

- Descriptive parameters: checkboxes Mean/SD/SEM (default on),
  Minimum/maximum/range (default on), Column sum, Quartiles,
  Coefficient of variation, Geometric mean + SD factor, Skewness and
  kurtosis, Harmonic mean, Percentile (level field, default 90),
  Quadratic mean, CI of mean/harmonic/geometric/quadratic/median
  (confidence level default 95%), significant digits (default 4).
  Parameters JSON: `content.calc` booleans `sum, mean, meanCI,
  coefficientOfVariation, skewnessAndKurtosis, minMaxRange, median,
  medianCI, percentiles, geometricMean, geometricMeanCI,
  harmonicMean, harmonicMeanCI, quadraticMean, quadraticMeanCI`;
  `content.data.handleReplicatesAs = "AVERAGE"`;
  `content.options.{confidenceLevel, percentileLevel}`.
- ROC is **Control-values vs Patient-values columns**, not a
  truth/score pair — there is no positive-class toggle. Parameters:
  `content.data.{controlID, patientID}` (col idx/title/uid),
  `content.options.{reportResultsAs: PERCENTAGE|FRACTION,
  confidenceMethod: WILSON_BROWN, confidenceLevel: 95}`. Result
  sheets: Area, Sensitivity & Specificity, ROC curve (+ graph).
  Any Titer truth/score ROC model must split into two score columns
  on write and re-join on import.
- Correlation dialog offers Pearson or Spearman only.
  **Kendall does not exist in Prism 11.2** (Analyze search "Kendall":
  no matching items). Spearman parameters:
  `experimentalDesign: "NONPARAMETRIC"`,
  `pairwiseDesign.type: "CONTROL_VS_ALL"` + `controlID`.
- Contingency method enum additions:
  `YATES_CONTINUITY_CORRECTED_CHI_SQUARE_TEST`,
  `CHI_SQUARE_TEST_FOR_TREND` (trend requires ≥3 rows; Yates is 2×2).
  Phi coefficient / Cramér's V are licence-gated in this install
  (dialog banner), not captured.
- RM two-way: `experimentalDesign: "REPEATED_MEASURES_BY_ROWS"`,
  `factorNames.rowFactor = "Time"`, `matchedFactor = "Subject"`,
  `repeatedMeasures.{method: OPTIONAL, dfMethod: LEGACY,
  assumeSphericity: false, …}`. Nonparametric two-way was not
  captured (no such dialog option seen; Friedman is one-way RM).

## Not captured / still owed

(Sweep 167: the first and third bullets below were superseded by
the seq963b addendum at the end of this file — descriptive on
grouped/XY/nested, ROC variants and nested analyses WERE captured
there. They are kept as the capture-time record, not current
state; the addendum and its HALF list govern.)

- Descriptive on grouped/XY tables, ROC confidence-method variants
  beyond Wilson/Brown, descriptive percentile/CI level variants:
  unobserved — register named-not-written, do not guess.
  [Superseded by seq963b addendum.]
- Mixed project has no graph/layout sheet (ROC specimen carries the
  auto-graph; seq701 carries layout). Exclusions / calculated
  variables in a mixed project not captured.
- Nested analysis (nested t / nested ANOVA) shape: table marker only.
  [Superseded by seq963b addendum.]
- Writer proof owed before any row closes: Titer-written file opens +
  computes in real Prism 11.2 with matching values, and these
  specimens import + recompute in Titer. Specimen existing = HALF.

Inputs in `inputs/`, displayed results in `results-text/`, hashes in
`SHA256SUMS.txt`.

Import check at b2d4e91c (2026-12-22): every specimen imports its
table(s) cleanly; the descriptive / ROC / Spearman / Yates / trend /
RM analyses are silently dropped (no unsupported-issue raised) —
the importer half of seq963 must also name these until mapped.
[Superseded: those analyses now import mapped (writer-lane addendum
below and seq963b); this paragraph is the b2d4e91c record only.]
Mixed project: 8/8 tables import (nested as Column with the
convert-back warning, survival with its coding warning).

Addendum (writer lane, stacked on this capture): descriptive + ROC
import and write, Spearman/Yates/trend/RM import mapping and write,
landed from these specimens — see the stacked PR. Computed-result
proof in real Prism 11.2 DONE 2026-12-22: six Titer-written files
(descriptive, ROC split, Spearman ALL_VS_ALL, Yates, trend, RM)
opened in Prism 11.2, calculated VALID, values matching the
specimens above (descriptive exact incl. adjusted G1/G2
skewness/kurtosis, ROC AUC 0.9306 SE 0.07338, Spearman r/P,
Yates chi2 3.610 P 0.0574, trend chi2 15.02 P 0.0001, RM
variation/P/epsilon). Specimen import + recompute in Titer also
matches. Unproven at that point: descriptive/ROC off column
tables, RM post-tests, nonparametric two-way, Kendall
(Titer-only), nested analysis, ROC confidence methods beyond
Wilson/Brown. [Superseded in part by the seq963b addendum below:
descriptive grouped/XY/nested, ROC grouped + Wilson/Clopper-
Pearson import naming, RM post-tests and nested t/ANOVA were
captured and proofed there; nonparametric two-way and Kendall do
not exist in Prism 11.2.]

## Addendum seq963b — remaining gaps (Dec 22 2026 evening)

Captured same method (synthetic starters, Prism 11.2, Save As;
autosave overwrites the current file after edits, so each specimen
was copied aside immediately — one early Clopper-Pearson save was
overwritten by the later Wilson edit and is preserved instead inside
`seq963b-descriptive-percentile75-ci90.prism`, whose ROC sheet is
CLOPPER_PEARSON).

| File | Analysis | Configuration | Prism-displayed result |
| --- | --- | --- | --- |
| `seq963b-descriptive-grouped-average.prism` | DESCRIPTIVE_STATISTICS | Grouped Control/Treated x3, rows Low/Mid/High/Peak, handleReplicatesAs AVERAGE | Control mean 16.25 SD 5.058; Treated mean 22.83 SD 8.048 |
| `seq963b-descriptive-grouped-subcolumns.prism` | DESCRIPTIVE_STATISTICS | Same, SUB_COLUMN (each subcolumn separately) | Per-subcolumn descriptives |
| `seq963b-descriptive-grouped-pooled.prism` | DESCRIPTIVE_STATISTICS | Same, COLUMN (all values one set) | n=12/group, Control SD 4.654, Treated SD 7.346 |
| `seq963b-descriptive-grouped-summary.prism` | DESCRIPTIVE_STATISTICS | Grouped y_sd_n summary, AVERAGE | Control mean 6.750, Treated 8.983 — Mean/SD/N treated as replicates |
| `seq963b-descriptive-xy.prism` | DESCRIPTIVE_STATISTICS | XY Alpha/Beta x2, AVERAGE | Alpha mean 5.150 SD 0.2490; Beta mean 12.28 SD 0.4320 |
| `seq963b-descriptive-percentile75-ci90.prism` | DESCRIPTIVE_STATISTICS + ROC_CURVE | Column, percentile 75 on, CI mean+median, confidence 90%; ROC CLOPPER_PEARSON | 25%/75% Alpha 4.925/5.375, Beta 11.90/12.80; ROC AUC 0.9306 P=0.0131 |
| `seq963b-roc-wilson.prism` | ROC_CURVE | Method Wilson (narrower) | confidenceMethod WILSON; AUC display as Wilson/Brown |
| `seq963b-roc-grouped.prism` | ROC_CURVE (+ descriptive COLUMN, RM rows posthoc) | Grouped Control vs Treated | AUC 0.7500 SE 0.1875 CI 0.3825-1.000 P=0.2482 (row-mean scores) |
| `seq963b-twoway-rm-posthoc-sidak.prism` | TWO_WAY_ANOVA | RM rows matched, custom factors Treatment/Dose/Animal, cells by columns within rows, Sidak | COMPARE_CELLS_BY_COLUMNS_WITHIN_ROWS_SINGLE_FAMILY; Dose x Treatment 3.949% |
| `seq963b-twoway-rm-posthoc-rows-sidak.prism` | TWO_WAY_ANOVA | RM, within each column compare rows, Sidak | COMPARE_CELLS_BY_ROWS_WITHIN_COLUMNS_SEPARATE_FAMILIES, controlID row Low |
| `seq963b-nested-t.prism` | NESTED_T_TEST | Nested Control/Treated x3, 4 experiments, defaults | P=0.0395, t=3.011 df=4.000, diff 5.500 |
| `seq963b-nested-anova.prism` | ONE_WAY_NESTED_ANOVA | Nested Control/Low/High x3, Sidak all-vs-all | P=0.0001, F=56.40 df 2,6.000 |

Dialog facts: ROC method popup has exactly Wilson/Brown
(WILSON_BROWN), Clopper-Pearson (CLOPPER_PEARSON), Wilson narrower
(WILSON). RM multiple-comparison kinds: No / row means / within each
column compare rows / each cell vs other in row / cell vs row+column
others. RM factor defaults Column Factor / Time / Subject.
Nonparametric two-way does not exist in Prism 11.2: Analyze search
"nonparametric" lists t, one-way, multiple-t only; "Scheirer" and
"Friedman" give no matching items. Nested 2-group ANOVA refused
(not enough data); 3 groups required.

Proof (writer lane, Dec 22 evening): Titer-written
proof963b-grouped.prism (grouped descriptive, RM Sidak groups +
rows) and proof963b-xy-nested.prism (XY descriptive, nested ANOVA
Sidak, nested t) opened in real Prism 11.2 and computed: grouped
descriptive median 16.50/23.50, RM Time x Column Factor 3.949%
P=0.0043 GG, XY descriptive mean 5.150/12.28 matching specimen,
nested ANOVA P=0.0001 F=56.40 matching specimen, nested t
P=0.0178. NOTE (sweep 167): that nested-t P does NOT match the
specimen above (seq963b-nested-t.prism / results-text/seq963b.txt:
P=0.0395, t=3.011, df=4.000, diff 5.500 on inputs/nested-t-963b.tsv),
and the proof file/data behind P=0.0178 were not retained in this
directory, so the discrepancy cannot be explained from specimen
evidence — it is not evidence that the written nested t matches
Prism on the specimen data. Owed: a live Prism read-back of a
Titer-written nested t on inputs/nested-t-963b.tsv expecting
P=0.0395. HALF: descriptive SUB_COLUMN/COLUMN and summary semantics
import with named warnings (Titer reports per subcolumn); ROC
Wilson/Clopper-Pearson import named, writer stays Wilson/Brown;
percentile/CI variants import named, Titer fixed set; RM
separate-family groups / single-family rows register unobserved;
custom factor names import named, writer emits Prism defaults.
