# Titer Strategic Roadmap v32 (536 -> 548 Tools, Batches 146-148)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v31.md](roadmap-2027-v31.md).

## Baseline Shipped Through Batch 145 (`e1a659f8`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 536 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 100, `Molecular & Wet Lab`: 148, `Clinical & Method Comparison`: 80, `Statistics & Power`: 180, `Publishing & QC`: 28; `297` panels + `239` dialogs).
- **E2E Surface:** 694 Playwright specs, 4,993 assertions, 2,357 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.42.0`):** 21 wiring files per batch (`lab-workbench-registry`, `lab-workbench-dialog`, `workbench-calculator`, `cap-registry`, `package.json`, `scripts/scoped-gate.mjs`, `tests/lab-workbench`, `tests/workbench-calculator-mcp`, `tests/sweep180..191`, `tests/sweep193`). `src/lib/whats-new.ts` remains pinned to the shipped `2.42.0` (`464` tools) entry per `sweep184`.

## Track V32-A — Cochran's C, CLSI EP27 Error Grid, Histology Paraffin & Carbamazepine PK (Batch 146, `536 -> 540`)

- **`S2-305` (`cochran-c-outlier-var`, panel):** Cochran's C outlier-variance test across `k >= 2` groups with harmonic `n̄` unbalanced warning and Bonferroni F-transform p-value.
- **`S2-306` (`clsi-ep27-error-grid`, panel):** CLSI EP27 / Consensus glucose error grid zone classification (Zones A–E) plus ISO 15197:2013 accuracy pass rate.
- **`D4-242` (`histology-paraffin-fixation`, dialog):** 10% NBF formalin fixation time & 10:1 volume, graded ethanol dehydration dilutions, and paraffin block section/slide yield.
- **`D4-243` (`carbamazepine-autoinduction-pk`, dialog):** Initial vs autoinduced carbamazepine clearance & half-life, maintenance dose targeting, and steady-state `Css` check.

## Track V32-B — Wilcoxon–Pratt, CLSI EP23 QC Risk, EMSA Gel-Shift & Valproate PK (Batch 147, `540 -> 544`)

- **`S2-307` (`wilcoxon-pratt-zero`, panel):** Pratt (1959) paired signed-rank test retaining zero differences with exact null mean, variance, tie correction, and continuity-corrected p-value.
- **`S2-308` (`clsi-ep23-qc-plan-risk`, panel):** CLSI EP23-A / Parvin `E(Nuf)` QC risk planner with Six Sigma metric, critical systematic error, and risk tiering.
- **`D4-244` (`emsa-gel-shift-kd-calc`, dialog):** EMSA fraction bound, Hill apparent `Kd` occupancy curve check, and poly(dI-dC) binding mastermix setup.
- **`D4-245` (`valproate-free-fraction-pk`, dialog):** Free valproate fraction, albumin-adjusted effective concentration, and IV/PO loading dose estimate.

## Track V32-C — Hartley's Fmax, CLSI EP37 Diff-in-Bias, Ribo-seq & Tacrolimus PK (Batch 148, `544 -> 548`)

- **`S2-309` (`hartley-fmax-variance`, panel):** Hartley's `F_max = max(s²)/min(s²)` variance-ratio homogeneity test with Bonferroni pairwise F-test p-value upper bound.
- **`S2-310` (`clsi-ep37-commutable-rm`, panel):** CLSI EP37 / IFCC difference-in-bias commutability evaluation with expanded uncertainty `U` and 3-tier verdict.
- **`D4-246` (`ribosome-profiling-rpkm`, dialog):** Ribo-seq translation efficiency (RPF/RNA), RNase I footprinting digest scaling, and sucrose gradient prep.
- **`D4-247` (`tacrolimus-trough-pk`, dialog):** Weight-based tacrolimus starting dose, linear dose-to-trough adjustment, and AUC₀₋₁₂ estimate from trough `C₀`.
