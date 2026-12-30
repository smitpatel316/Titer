# Titer Strategic Roadmap v35 (572 -> 584 Tools, Batches 155-157)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v34.md](roadmap-2027-v34.md).

## Baseline Shipped Through Batch 154 (`460d1988`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 572 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 109, `Molecular & Wet Lab`: 157, `Clinical & Method Comparison`: 87, `Statistics & Power`: 188, `Publishing & QC`: 31; `315` panels + `257` dialogs).
- **E2E Surface:** 730 Playwright specs, 5,155 assertions, 2,465 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.42.0`):** 21 wiring files per batch (`lab-workbench-registry`, `lab-workbench-dialog`, `workbench-calculator`, `cap-registry`, `package.json`, `scripts/scoped-gate.mjs`, `tests/lab-workbench`, `tests/workbench-calculator-mcp`, `tests/sweep180..191`, `tests/sweep193`). `src/lib/whats-new.ts` remains pinned to `2.42.0` (`464` tools) per `sweep184`.

## Track V35-A — Doornik–Hansen Normality, CLSI EP39 Surrogate, Long-Read N50 & Linezolid PK (Batch 155, `572 -> 576`)

- **`S2-323` (`doornik-hansen-normality`, panel, `Statistics & Power`):** Doornik–Hansen (2008) small-sample omnibus normality test (`E = z1^2 + z2^2 ~ chi2(2)`) using exact skewness/kurtosis transformations.
- **`S2-324` (`clsi-ep39-surrogate-sample`, panel, `Clinical & Method Comparison`):** CLSI EP39 surrogate sample matrix-effect validation against native human specimen regression with allowable-bias verdict.
- **`D4-260` (`long-read-n50-nanopore`, dialog, `Molecular & Wet Lab`):** Nanopore/PacBio long-read QC helper (`N50`/`L50`/`N90`, flowcell coverage estimator, barcoded library pooling molarity).
- **`D4-261` (`linezolid-tdm-pk`, dialog, `Pharmacology & Assays`):** Linezolid dosing and TDM helper (weight-based pediatric/adult start dose, proportional trough adjustment to `2-8 mg/L`, `AUC24/MIC` check).

## Track V35-B — Kendall Tau-a, CLSI EP31 Verification, ISH/FISH & Mycophenolate AUC (Batch 156, `576 -> 580`)

- **`S2-325` (`kendall-tau-a-exact`, panel, `Publishing & QC`):** Kendall's `tau-a = (C - D) / (n*(n-1)/2)` concordance metric with tie-count disclosure and normal z-test.
- **`S2-326` (`clsi-ep31-verification`, panel, `Clinical & Method Comparison`):** CLSI EP31 comparative method verification and drift tolerance summary (mean bias, SD of diff, 95% LOA, % within tolerance).
- **`D4-262` (`in-situ-hybridization-ish`, dialog, `Molecular & Wet Lab`):** ISH/FISH probe dilution, formamide-adjusted stringency wash Tm, and signal-to-background SNR calculator.
- **`D4-263` (`mycophenolate-mpa-auc`, dialog, `Pharmacology & Assays`):** Mycophenolate limited-sampling `AUC0-12` (`C0/C0.5/C2`), proportional dose adjustment (`30-60 mg·h/L`), and salt conversion.

## Track V35-C — Lilliefors Normality, CLSI EP16 Risk Budget, CLIP-seq & Amikacin PK (Batch 157, `580 -> 584`)

- **`S2-327` (`lilliefors-ks-normal`, panel, `Statistics & Power`):** Lilliefors (1967) normality test using standardized empirical CDF `D` with Dallal–Wilkinson critical/p-value approximation.
- **`S2-328` (`clsi-ep16-uncertainty`, panel, `Clinical & Method Comparison`):** CLSI EP16 / biological-variability imprecision/bias budget and Six-Sigma metric `(TEa - |bias|) / CV`.
- **`D4-264` (`clip-seq-crosslink-calc`, dialog, `Molecular & Wet Lab`):** CLIP-seq / eCLIP RNase I titration dilution, UV crosslink fluence/time check, and IP/input enrichment ratio.
- **`D4-265` (`amikacin-interval-pk`, dialog, `Pharmacology & Assays`):** Amikacin extended-interval dosing (`15 mg/kg`), two-point `k_e` / `t1/2` / `C_max` / `C_min`, and `C_max/MIC` target check.
