# Titer Strategic Roadmap v30 (512 -> 524 Tools, Batches 140-142)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v29.md](roadmap-2027-v29.md).

## Baseline Shipped Through Batch 139 (`904fc9e3`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 512 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 94, `Molecular & Wet Lab`: 142, `Clinical & Method Comparison`: 75, `Statistics & Power`: 175, `Publishing & QC`: 26; `285` panels + `227` dialogs).
- **E2E Surface:** 670 Playwright specs, 4,885 assertions, 2,285 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.42.0`):** 21 wiring files per batch (`lab-workbench-registry`, `lab-workbench-dialog`, `workbench-calculator`, `cap-registry`, `package.json`, `scripts/scoped-gate.mjs`, `tests/lab-workbench`, `tests/workbench-calculator-mcp`, `tests/sweep180..191`, `tests/sweep193`). `src/lib/whats-new.ts` remains pinned to the shipped `2.42.0` (`464` tools) entry per `sweep184`.

## Track V30-A — Cox–Stuart Sign Trend, CLSI EP24 Cutoff, IF Coloc & Hartford Aminoglycoside (Batch 140, `512 -> 516`)

- **`S2-293` (`cox-stuart-trend-sign`, panel):** Cox–Stuart exact binomial sign test for monotonic trend in an ordered sequence (`n+`, `n−`, exact two-sided p-value via `lgamma`).
- **`S2-294` (`clsi-ep24-cutoff-utility`, panel):** CLSI EP24 diagnostic cutoff utility table (sensitivity, specificity, Youden's `J`, PPV/NPV, `LR+`/`LR−`, accuracy, F1).
- **`D4-230` (`immunofluorescence-coloc-calc`, dialog):** Confocal Airy pinhole sizing (`AU`), Nyquist lateral pixel sampling, and Manders overlap coefficient helper.
- **`D4-231` (`aminoglycoside-hartford-pk`, dialog):** Extended-interval aminoglycoside Hartford dosing (`7 mg/kg` + CrCl interval), two-point `k_e`/`V_d`, and peak/trough prediction.

## Track V30-B — Fligner–Policello, CLSI EP35 Matrix Eq, Y2H Mating & Phenytoin PK (Batch 141, `516 -> 520`)

- **`S2-295` (`fligner-policello-rank`, panel):** Fligner–Policello nonparametric two-sample test without equal-shape assumption (`U_FP` and two-sided asymptotic p-value).
- **`S2-296` (`clsi-ep35-sample-matrix-eq`, panel):** CLSI EP35 serum-vs-plasma matrix equivalence paired % bias, 95% CI, and pass/fail against allowable bias.
- **`D4-232` (`yeast-two-hybrid-mating`, dialog):** Y2H mating efficiency %, diploid screen library coverage, and 3-AT autoactivation titration prep.
- **`D4-233` (`phenytoin-sheiner-tozer-pk`, dialog):** Sheiner–Tozer hypoalbuminemia correction, Winter–Tozer renal correction, and free-fraction phenytoin check.

## Track V30-C — Hanley–McNeil AUC Power, BWS EDF Test, Comet Assay & Digoxin PK (Batch 142, `520 -> 524`)

- **`S2-297` (`power-auc-hanley-mcneil`, panel):** Hanley–McNeil (1982) sample size planning for single-classifier AUC vs null `AUC₀` given `α`, power, and class ratio.
- **`S2-298` (`baumgartner-weiss-schindler`, panel):** Baumgartner–Weiß–Schindler (1998) two-sample EDF rank statistic `B` and asymptotic p-value.
- **`D4-234` (`comet-assay-dna-damage`, dialog):** Comet assay % tail DNA, Olive tail moment (`OTM`), and tail-to-head migration index.
- **`D4-235` (`digoxin-jelliffe-dosing`, dialog):** Jelliffe digoxin loading dose, renal-adjusted maintenance clearance, and steady-state `C_ss` check.
