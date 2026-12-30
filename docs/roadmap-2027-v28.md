# Titer Strategic Roadmap v28 (488 -> 500 Tools — Milestone 500, Batches 134-136)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v27.md](roadmap-2027-v27.md).

## Baseline Shipped Through Batch 133 (`c049db10`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 488 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 88, `Molecular & Wet Lab`: 136, `Clinical & Method Comparison`: 71, `Statistics & Power`: 169, `Publishing & QC`: 24; `273` panels + `215` dialogs).
- **E2E Surface:** 646 Playwright specs, 4,777 assertions, 2,213 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.42.0`):** 21 wiring files per batch (`lab-workbench-registry`, `lab-workbench-dialog`, `workbench-calculator`, `cap-registry`, `package.json`, `scripts/scoped-gate.mjs`, `tests/lab-workbench`, `tests/workbench-calculator-mcp`, `tests/sweep180..191`, `tests/sweep193`). `src/lib/whats-new.ts` remains pinned to the shipped `2.42.0` (`464` tools) entry per `sweep184`.

## Track V28-A — CLSI EP07, Lepage Location-Scale, MWCO Ultrafiltration & Biliary EHR PK (Batch 134, `488 -> 492`)

- **`S2-281` (`clsi-ep07-interference-bias`, panel):** CLSI EP07 paired interferent difference mean bias, 95% CI, and pass/fail against allowable interference `d_max`.
- **`S2-282` (`lepage-location-scale`, panel):** Lepage combined Wilcoxon rank-sum + Ansari–Bradley joint location-and-scale nonparametric test (`D = Z_W² + Z_AB² ~ χ²(2)`).
- **`D4-218` (`ultrafiltration-mwco-conc`, dialog):** MWCO spin concentrator fold-concentration recovery, diafiltration buffer-exchange washes %, and MWCO cutoff sizing.
- **`D4-219` (`pk-biliary-enterohepatic`, dialog):** Enterohepatic recirculation (`EHR`) AUC inflation factor, biliary clearance `CL_bile`, and secondary peak recirculation ratio.

## Track V28-B — CLSI EP25, Cucconi Location-Scale, Cryostat & CNS Kp,uu PK (Batch 135, `492 -> 496`)

- **`S2-283` (`clsi-ep25-reagent-stability`, panel):** CLSI EP25 OLS drift slope, 95% CI, and estimated shelf-life against allowable drift limit.
- **`S2-284` (`cucconi-location-scale`, panel):** Cucconi two-sample joint location-and-scale rank test (`U`, `V`, correlation `ρ`, statistic `C`, asymptotic p-value).
- **`D4-220` (`cryostat-section-slide-plan`, dialog):** Cryostat/histology block section count, IF/IHC slide antibody volume, and wash-buffer batch prep.
- **`D4-221` (`pk-brain-kp-uu-unbound`, dialog):** CNS total brain-to-plasma partition `K_p`, unbound `K_p,uu`, and CSF-to-unbound-plasma exposure ratio.

## Track V28-C — Non-Inferiority Power, Conover Squared-Ranks, Desalting & Pulmonary PK (Batch 136, `496 -> 500` — Milestone 500!)

- **`S2-285` (`power-noninferiority-means`, panel):** Two-sample continuous non-inferiority sample size and achieved power for margin `Δ`, `SD`, `α`, and `1-β`.
- **`S2-286` (`conover-squared-ranks`, panel):** Conover squared-ranks `k`-sample nonparametric variance homogeneity test (`T` statistic, `χ²` `df = k - 1`, `p`).
- **`D4-222` (`gel-filtration-desalt-calc`, dialog):** PD-10 / Zeba spin desalting sample load check, dilution recovery factor, and theoretical salt removal %.
- **`D4-223` (`pk-pulmonary-inhaled-fp`, dialog):** Inhaled fine-particle dose (`FPD`), lung-deposited dose (`LDD`), and pulmonary-vs-swallowed absorption split.
