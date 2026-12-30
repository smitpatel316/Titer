# Titer Strategic Roadmap v31 (524 -> 536 Tools, Batches 143-145)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v30.md](roadmap-2027-v30.md).

## Baseline Shipped Through Batch 142 (`1914c83d`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 524 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 97, `Molecular & Wet Lab`: 145, `Clinical & Method Comparison`: 77, `Statistics & Power`: 178, `Publishing & QC`: 27; `291` panels + `233` dialogs).
- **E2E Surface:** 682 Playwright specs, 4,939 assertions, 2,321 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.42.0`):** 21 wiring files per batch (`lab-workbench-registry`, `lab-workbench-dialog`, `workbench-calculator`, `cap-registry`, `package.json`, `scripts/scoped-gate.mjs`, `tests/lab-workbench`, `tests/workbench-calculator-mcp`, `tests/sweep180..191`, `tests/sweep193`). `src/lib/whats-new.ts` remains pinned to the shipped `2.42.0` (`464` tools) entry per `sweep184`.

## Track V31-A — Epps–Singleton, CLSI EP14 Commutability, Southern/Northern Probe & Lithium PK (Batch 143, `524 -> 528`)

- **`S2-299` (`epps-singleton-edf`, panel):** Epps–Singleton (1986) empirical characteristic function two-sample test (`W2 ~ chi2(4)` with small-sample `c(m,n)` correction).
- **`S2-300` (`clsi-ep14-commutability`, panel):** CLSI EP14-A3 commutability evaluation using OLS (optional log-transform) prediction interval on clinical pairs vs reference material `(x_RM, y_RM)`.
- **`D4-236` (`southern-northern-probe-calc`, dialog):** Probe melting temperature (`Tm`), specific activity (`dpm/µg`), and SSC stringency wash prep.
- **`D4-237` (`lithium-pk-dosing`, dialog):** Zermatten renal lithium clearance estimate, maintenance dose targeting, and steady-state `Css` check.

## Track V31-B — Noether Wilcoxon Power, CLSI EP26 Lot Verification, PFGE & Theophylline PK (Batch 144, `528 -> 532`)

- **`S2-301` (`power-wilcoxon-noether`, panel):** Noether (1987) distribution-free Mann–Whitney sample size from stochastic superiority `P(X>Y)`.
- **`S2-302` (`clsi-ep26-lot-reagent-verif`, panel):** CLSI EP26-A reagent lot-to-lot verification comparing paired mean bias against rejection limit (`RL`) from critical difference (`CD`) and repeatability (`sr`).
- **`D4-238` (`pulse-field-gel-pfge-calc`, dialog):** PFGE switch-time ramping, agarose plug cell loading, and voltage-gradient setup.
- **`D4-239` (`theophylline-pk-infusion`, dialog):** Theophylline loading dose, steady-state IV infusion rate, and aminophylline salt conversion.

## Track V31-C — Donner Kappa Power, CLSI EP10 Prelim Eval, LAMP Primer Mix & Methotrexate PK (Batch 145, `532 -> 536`)

- **`S2-303` (`power-kappa-donner`, panel):** Donner/Cantor binary two-rater Cohen's kappa sample size (`κ₀`, `κ₁`, prevalence `π`, `α`, power).
- **`S2-304` (`clsi-ep10-prelim-eval`, panel):** CLSI EP10-A3 preliminary quantitative evaluation (low/mid/high bias, carryover, linear drift, repeatability SD).
- **`D4-240` (`isothermal-lamp-primer-mix`, dialog):** LAMP 6-primer stock mastermix, Bst polymerase reaction setup, and colorimetric LOD dilution helper.
- **`D4-241` (`methotrexate-leucovorin-pk`, dialog):** High-dose methotrexate elimination half-life, 24/48/72 hr nomogram risk tier, and leucovorin rescue dose.
