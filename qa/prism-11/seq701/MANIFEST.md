# Seq 701 — Prism 11 fixture capture pack (pre-licence-expiry)

Licence expiry: ~2027-01-03 (renewed 2026-12-04). Reference install verified
2026-12-11 over SSH (bundle metadata only, no GUI): **GraphPad Prism 11.2.0,
CFBundleVersion 110337** (`/Applications/Prism 11.app`), matching the build
337 recorded in `../README.md`. Clean-room: every input below is synthetic,
authored for this capture; no user files, no Mansi files, nothing from
Downloads.

Status at pack creation (2026-12-11 ~11:24 PT): **GUI capture BLOCKED — Mac
in active use** (frontmost app cycling Antigravity → ChatGPT → Titer, HID
idle time 0.1–22 s across checks 11:24–11:27 PT; a later idle stretch
reached 92 s at ~11:30 PT, then input resumed — idle 0.25 s, Finder
frontmost, ~11:32 PT; screen not locked, Prism not running, no
caffeinate). Per the lane brief, GUI work was not forced.
This pack makes the capture a paste-and-save exercise the moment the Mac is
free: inputs in `inputs/`, exact options per project below, and independent
cross-check values (scipy 1.11.4, computed 2026-12-11) so a future lane can
tell a Prism result from a transcription error. Cross-checks are NOT Prism
outputs; Prism's displayed values must be recorded in the "Prism result"
column at capture time and the `.prism` file saved beside this manifest.

Conventions follow `../README.md`: synthetic input TSV + exact configuration
+ displayed outputs + Prism build + SHA-256 of each saved archive. Save each
project as `seq701-<name>.prism` in this directory. Note the README's known
hazard: Prism's Save / Save-a-Copy dialog has repeatedly left Save disabled
for multi-sheet projects — if that recurs, record it here, try Save (not
Save a Copy) immediately after creating each single-analysis project, and
keep the TSV + transcribed results as the durable record.

## 1. Group-comparison `.prism` projects (analysis-import unblock)

Only `NONLINEAR_REGRESSION`, `SURVIVAL` and `SIMPLE_LINEAR_REGRESSION` map
in `src/lib/prism.ts` today; these capture the analysis classes/options a
group-comparison importer must parse. One analysis per project (plus the
option permutations as separate analyses in the same project where Prism
allows), defaults unless stated, 4 significant digits.

| Project | Input | Table | Analyses / options to capture | Independent cross-check |
| --- | --- | --- | --- | --- |
| `seq701-ttest-unpaired.prism` | `inputs/column-two-group.tsv` | Column | Unpaired t, Student (equal SD); unpaired t, Welch; Mann–Whitney (two-sided) | Student t=8.108, df=14, p=1.17e-6; Welch t=8.108, df=13.89, p=1.24e-6; MW U=64, p=0.000155 |
| `seq701-ttest-paired.prism` | `inputs/column-paired.tsv` | Column, matched rows | Paired t; Wilcoxon matched-pairs signed-rank | Paired t=20.32, df=7, p=1.75e-7; Wilcoxon W=0, p=0.00781 |
| `seq701-ttest-onesample.prism` | `inputs/column-one-sample.tsv` | Column | One-sample t vs hypothetical mean 10; Wilcoxon vs 10 if offered | t=2.230, df=7, p=0.0610 |
| `seq701-anova-oneway.prism` | `inputs/column-three-group.tsv` | Column | One-way ANOVA (ordinary) + Tukey all-pairs; Kruskal–Wallis + Dunn if offered; Brown–Forsythe/Welch variant | F=32.92, p=3.26e-6; KW H=14.19, p=0.000830 |
| `seq701-anova-twoway.prism` | `inputs/grouped-twoway.tsv` | Grouped (rows Low/Mid/High, 3 replicates per cell) | Two-way ANOVA, Type III, with interaction; Tukey within-row comparisons | (record Prism F/df/p for row, column, interaction) |
| `seq701-contingency.prism` | `inputs/contingency-2x2.tsv`, `inputs/contingency-3x2.tsv` | Contingency | 2×2 Fisher + chi-square (no Yates) + odds ratio; 3×2 chi-square | Fisher p=0.0567, OR=0.402 (row-swapped reciprocal 2.49); χ²=4.456, df=1, p=0.0348; 3×2 χ²=11.96, df=2, p=0.00253 |
| `seq701-survival-options.prism` | `inputs/survival-two-group.tsv` | Survival (1=event, 0=censored) | Log-rank (Mantel–Cox); Gehan–Breslow–Wilcoxon; hazard ratio (Mantel–Haenszel) + median survival per group | (record Prism χ²/p/HR; SURVIVAL already maps, this pins option permutations) |
| `seq701-multiple-regression.prism` | `inputs/mv-multiple-regression.tsv` | Multiple Variables | Multiple linear regression Y ~ X1 + X2; correlation matrix (Pearson) if offered on same table | (record Prism coefficients/SE/p/R²) |

Prism result: _pending capture._

## 2. Profile-likelihood CIs, ill-conditioned nonlinear fits

| Project | Input | Fit | Options |
| --- | --- | --- | --- |
| `seq701-profile-4pl-truncated.prism` | `inputs/xy-4pl-truncated.tsv` | log(agonist) vs response, variable slope (4PL); data stops before the top plateau, so Top/EC50 are ill-conditioned | Confidence tab: profile-likelihood (asymmetrical) CIs; also record Wald CIs for the same fit and any "unstable"/ambiguous warnings verbatim |
| `seq701-profile-exp-decay.prism` | `inputs/xy-exp-decay-sparse.tsv` | One-phase decay; sparse late points ill-condition Plateau/K | Same: profile vs Wald, warnings verbatim |

Record best-fit values, both CI flavours, and whether Prism flags any
parameter unstable. Prism result: _pending capture._

## 3. Simple linear regression interpolation CIs + runs test

Project `seq701-linear-interp-runs.prism`, input
`inputs/xy-linear-interp-runs.tsv`, XY table, Simple Linear Regression,
unconstrained. Enable: interpolation at X = 5.5 (record interpolated Y,
95% CI of the mean response and, if offered separately, prediction
interval), runs test, confidence/prediction bands data if exportable.

Cross-check: slope 1.9509, intercept 0.8200, R² 0.9901, residual SD 0.6271;
at X=5.5, ŷ=11.550, 95% mean-response CI ±0.457, prediction interval
±1.517; residual sign pattern `++--+-+--+` (7 runs, 5+/5−).
Prism result: _pending capture._

## 4. Prism-authored `.pzt` / `.pzm` template & method files

From the two-group project (or a fresh Column project): save a template
(`seq701-template.pzt`) with data cleared, instructions text, and a link if
Prism offers one; save a method (`seq701-method.pzm`) carrying the unpaired
t-test analysis. Record: exact menu path used, whether links/instructions
survive save/reopen, file sizes + SHA-256, and whether Titer's
`src/lib/template.ts` envelope accepts or rejects each file (expected:
reject — Prism native format vs Titer JSON envelope; the fixture pins the
real bytes). Prism result: _pending capture._

## 5. Layout with embedded linked result table; script Table/WTable

- Layout: from `seq701-ttest-unpaired.prism`, create a layout containing the
  graph plus an embedded linked results table (Insert → results table /
  "show results on graph" equivalent); save as
  `seq701-layout-linked-table.prism` (or add the layout to the t-test
  project and note it). Export the layout to PDF beside it and record
  page size + SHA-256. Then change one data value, confirm the embedded
  table updates (linked, not pasted), and revert.
- Script: run a Prism script using `Table`/`WTable`/`EndTable`/`NextRow`
  writing the t-test results sheet to a text file; save the script
  (`seq701-table-script.pzc` or Prism's native extension) and its output
  (`seq701-table-output.txt`) here, recording exact formatting (delimiters,
  headers, number formatting). Titer currently defers these commands
  (`src/lib/prism-script.ts`); this pins the real output format.
  Prism result: _pending capture._

## Licence observations

- 2026-12-11: bundle version 11.2.0 (110337) confirmed; expiry ~2027-01-03
  per standing record (renewed 2026-12-04) — in-app licence/expiry text not
  yet observed this capture (GUI blocked, see status above). Known from
  `../README.md`: Standard licence restricts calculated variables and
  several Multiple Variables graph types; check whether multiple regression
  (item 1) and profile-likelihood CIs (item 2) are licence-gated and record
  any restriction dialog verbatim.
