# Titer Strategic Roadmap v34 (560 -> 572 Tools, Batches 152-154)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v33.md](roadmap-2027-v33.md).

## Baseline Shipped Through Batch 151 (`eeb930a9`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 560 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 106, `Molecular & Wet Lab`: 154, `Clinical & Method Comparison`: 85, `Statistics & Power`: 185, `Publishing & QC`: 30; `309` panels + `251` dialogs).
- **E2E Surface:** 718 Playwright specs, 5,101 assertions, 2,429 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.42.0`):** 21 wiring files per batch (`lab-workbench-registry`, `lab-workbench-dialog`, `workbench-calculator`, `cap-registry`, `package.json`, `scripts/scoped-gate.mjs`, `tests/lab-workbench`, `tests/workbench-calculator-mcp`, `tests/sweep180..191`, `tests/sweep193`). `src/lib/whats-new.ts` remains pinned to `2.42.0` (`464` tools) per `sweep184`.

## Track V34-A — Klotz Scale, CLSI EP30 Calibrator, DNase Footprinting & Sirolimus/Everolimus PK (Batch 152, `560 -> 564`)

- **`S2-317` (`klotz-normal-scores-scale`, panel, `Statistics & Power`):** Klotz (1962) two-sample normal-scores scale/dispersion test using exact tie-averaged squared normal quantiles and permutation mean/variance.
- **`S2-318` (`clsi-ep30-commutable-cal`, panel, `Clinical & Method Comparison`):** CLSI EP30-A commutable calibrator matrix-bias evaluation against patient-specimen regression prediction with expanded uncertainty.
- **`D4-254` (`dna-footprinting-dnase-calc`, dialog, `Molecular & Wet Lab`):** DNase I footprinting specific activity (cpm/fmol), titration working dilution, and band-intensity footprint protection %.
- **`D4-255` (`sirolimus-everolimus-pk`, dialog, `Pharmacology & Assays`):** mTOR inhibitor weight-based loading/maintenance starting dose, proportional trough adjustment, and steady-state/washout timing.

## Track V34-B — Spearman Footrule, CLSI EP29 Uncertainty, CRISPR Prime Editing & Voriconazole PK (Batch 153, `564 -> 568`)

- **`S2-319` (`spearman-footrule-rank`, panel, `Publishing & QC`):** Spearman footrule `F = sum(|r_i - s_i|)` rank-order discrepancy metric, normalized `F*`, exact expectation/variance, and normal z-test.
- **`S2-320` (`clsi-ep29-traceability`, panel, `Clinical & Method Comparison`):** CLSI EP29-A measurement uncertainty budget combining `u_Rw`, `u_cal`, and `u_bias` into expanded `U = k * u_c` and % of TEa.
- **`D4-256` (`crispr-prime-peg-rna-calc`, dialog, `Molecular & Wet Lab`):** CRISPR prime editing pegRNA RTT/PBS length and Tm estimator, PE3 nicking guide spacing check, and plasmid/RNP mass stoichiometry.
- **`D4-257` (`voriconazole-cyp2c19-pk`, dialog, `Pharmacology & Assays`):** Voriconazole CYP2C19-stratified dosing helper, proportional trough adjustment (`1-5.5 mg/L`), and hepatic impairment scaling.

## Track V34-C — Abbe/von Neumann Ratio, Blomqvist Beta, CUT&RUN/CUT&Tag & Busulfan PK (Batch 154, `568 -> 572`)

- **`S2-321` (`abbe-von-neumann-ratio`, panel, `Statistics & Power`):** von Neumann / Abbe successive-difference drift ratio test with exact variance, z-score, and two-sided p-value.
- **`S2-322` (`blomqvist-beta-medial`, panel, `Statistics & Power`):** Blomqvist's medial correlation coefficient `beta` from median-quadrant counts with standard error and normal z-test.
- **`D4-258` (`cut-and-run-tag-calc`, dialog, `Molecular & Wet Lab`):** CUT&RUN / CUT&Tag bead and pAG-MNase/Tn5 scaling, E. coli spike-in normalization factor, and sequencing library nM pooling.
- **`D4-259` (`busulfan-auc-conditioning`, dialog, `Pharmacology & Assays`):** Busulfan conditioning starting dose, AUC-targeted proportional dose adjustment, and 4-day cumulative exposure check.
