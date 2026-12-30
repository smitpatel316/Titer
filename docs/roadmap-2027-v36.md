# Titer Strategic Roadmap v36 (584 -> 596 Tools, Batches 158-160)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v35.md](roadmap-2027-v35.md).

## Baseline Shipped Through Batch 157 (`e9743692c`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 584 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 112, `Molecular & Wet Lab`: 160, `Clinical & Method Comparison`: 90, `Statistics & Power`: 190, `Publishing & QC`: 32; `321` panels + `263` dialogs).
- **E2E Surface:** 742 Playwright specs, 5,209 assertions, 2,501 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.42.0`):** 21 wiring files per batch (`lab-workbench-registry`, `lab-workbench-dialog`, `workbench-calculator`, `cap-registry`, `package.json`, `scripts/scoped-gate.mjs`, `tests/lab-workbench`, `tests/workbench-calculator-mcp`, `tests/sweep180..191`, `tests/sweep193`). `src/lib/whats-new.ts` remains pinned to `2.42.0` (`464` tools) per `sweep184`.

## Track V36-A — Two-Sample KS, CLSI EP19 Readiness, Hi-C Matrix & Meropenem PK (Batch 158, `584 -> 588`)

- **`S2-329` (`kolmogorov-smirnov-two`, panel, `Statistics & Power`):** Two-sample Kolmogorov–Smirnov EDF test (`D = sup |F_m - G_n|`) with Stephens finite-sample shift and asymptotic Kolmogorov series p-value.
- **`S2-330` (`clsi-ep19-method-eval`, panel, `Clinical & Method Comparison`):** CLSI EP19 analytical performance summary reporting bias %, CV %, recovery %, total error (`|bias| + 1.65*CV`), and TEa verdict.
- **`D4-266` (`hi-c-contact-matrix-calc`, dialog, `Molecular & Wet Lab`):** Hi-C contact matrix bin-pair count, expected pairs per bin, and cis/trans ratio QC calculator.
- **`D4-267` (`meropenem-extended-infusion`, dialog, `Pharmacology & Assays`):** Meropenem extended-infusion `fT > MIC %` estimator, CrCl-stratified renal regimen, and infusion pump rate calculator.

## Track V36-B — Brier Skill Score, Westgard Multi-Rule QC, Visium Spatial & Ganciclovir PK (Batch 159, `588 -> 592`)

- **`S2-331` (`brier-skill-score`, panel, `Publishing & QC`):** Brier score, climatology reference `BS_ref`, Brier Skill Score (`BSS`), and base-rate calibration summary.
- **`S2-332` (`westgard-multi-rule-qc`, panel, `Clinical & Method Comparison`):** Westgard multi-rule QC evaluator (`1_3s`, `2_2s`, `R_4s`, `4_1s`, `10_x`) across ordered z-scores with rule flags and rejection verdict.
- **`D4-268` (`spatial-visium-spot-calc`, dialog, `Molecular & Wet Lab`):** Spatial transcriptomics spot coverage, sequencing read budget per spot, and tissue capture area planner.
- **`D4-269` (`ganciclovir-valganciclovir-pk`, dialog, `Pharmacology & Assays`):** Ganciclovir weight-based IV dosing, CrCl-stratified valganciclovir schedule, and pediatric `7*BSA*CrCl` estimator.

## Track V36-C — EWMA Control Limits, CLSI EP22 FMEA Risk, RNAscope/smFISH & Colistin PK (Batch 160, `592 -> 596`)

- **`S2-333` (`ewma-control-limits`, panel, `Statistics & Power`):** EWMA control chart calculator with time-varying `UCL(t)/LCL(t)`, asymptotic limits, and first out-of-control index.
- **`S2-334` (`clsi-ep22-risk-mitigation`, panel, `Clinical & Method Comparison`):** CLSI EP22 / FMEA analytical risk priority evaluator (`S × O × D` RPN, residual risk reduction %, acceptability tier).
- **`D4-270` (`rna-scope-smfish-calc`, dialog, `Molecular & Wet Lab`):** RNAscope / smFISH probe dilution, puncta-per-cell H-score binning, and z-stack Nyquist step check.
- **`D4-271` (`colistin-cba-pk-dosing`, dialog, `Pharmacology & Assays`):** Colistin (CMS/CBA) guideline loading dose, CrCl-based daily maintenance CBA, and MU-to-mg CBA conversion.
