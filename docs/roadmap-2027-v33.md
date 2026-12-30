# Titer Strategic Roadmap v33 (548 -> 560 Tools, Batches 149-151)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v32.md](roadmap-2027-v32.md).

## Baseline Shipped Through Batch 148 (`390799ec`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 548 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 103, `Molecular & Wet Lab`: 151, `Clinical & Method Comparison`: 83, `Statistics & Power`: 182, `Publishing & QC`: 29; `303` panels + `245` dialogs).
- **E2E Surface:** 706 Playwright specs, 5,047 assertions, 2,393 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.42.0`):** 21 wiring files per batch (`lab-workbench-registry`, `lab-workbench-dialog`, `workbench-calculator`, `cap-registry`, `package.json`, `scripts/scoped-gate.mjs`, `tests/lab-workbench`, `tests/workbench-calculator-mcp`, `tests/sweep180..191`, `tests/sweep193`). `src/lib/whats-new.ts` remains pinned to the shipped `2.42.0` (`464` tools) entry per `sweep184`.

## Track V33-A — Buishand Range, CLSI C28 Harris–Boyd, scRNA Multiplet & Cyclosporine PK (Batch 149, `548 -> 552`)

- **`S2-311` (`buishand-range-changepoint`, panel):** Buishand (1982) rescaled adjusted range `R_b` and `Q_b` change-point test with change index `k*`, pre/post means, and interpolated Table 1 critical verdict.
- **`S2-312` (`clsi-c28-partition-harris`, panel):** CLSI C28-A3 / Harris–Boyd subgroup partitioning test (`z`, `z*`, SD ratio, `PARTITION`/`COMBINE`).
- **`D4-248` (`single-cell-multiplet-poisson`, dialog):** Single-cell droplet Poisson multiplet rate, target loading volume, and sequencing read budget planner.
- **`D4-249` (`cyclosporine-c0-c2-pk`, dialog):** Cyclosporine weight-based starting dose, proportional `C2` adjustment, and `AUC0-4` screening proxy.

## Track V33-B — Rousseeuw Sn/Qn Scale, CLSI EP32 Uncertainty, Yeast Tetrad & Heparin PK (Batch 150, `552 -> 556`)

- **`S2-313` (`sn-qn-rousseeuw-scale`, panel):** Rousseeuw & Croux (1993) 50%-breakdown scale estimators `S_n` and `Q_n` alongside SD and normal-consistent MAD.
- **`S2-314` (`clsi-ep32-metrological-trace`, panel):** CLSI EP32 / ISO 17511 uncertainty propagation chain (`uCal`, `uBias`, `uRw`, expanded `U`, variance-share %, verdict).
- **`D4-250` (`yeast-tetrad-dissection-calc`, dialog):** Yeast tetrad map distance (cM), spore viability %, and 2:2 Mendelian chi-square segregation check.
- **`D4-251` (`heparin-anti-xa-dosing`, dialog):** UFH weight-based bolus/infusion, anti-Xa titration scaling, and renal-adjusted enoxaparin dosing.

## Track V33-C — Tukey Trimean/Midhinge, O'Brien Global Rank-Sum, Lambda Phage & Warfarin PK (Batch 151, `556 -> 560`)

- **`S2-315` (`tukey-trimean-midhinge`, panel):** Tukey resistant location/spread summary (midhinge, trimean, Gastwirth estimator, IQR, inner/outer fence outliers).
- **`S2-316` (`o-brien-rank-sum`, panel):** O'Brien (1984) global multi-endpoint rank-sum test pooling mid-ranks across endpoints with Welch t-test inference.
- **`D4-252` (`phage-lambda-packaging-calc`, dialog):** Bacteriophage lambda PFU/mL titer, packaging efficiency (pfu/µg), and MOI lysate prep helper.
- **`D4-253` (`warfarin-inr-maintenance`, dialog):** Warfarin weekly % dose adjustment, split daily tablet schedule, and Rosendaal TTR % estimate.
