# Titer Strategic Roadmap v26 (464 -> 476 Tools, Batches 128-130)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v25.md](roadmap-2027-v25.md).

## Baseline Shipped Through Batch 127 (`50d79ac5`, Titer 2.42.0)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 464 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 82, `Molecular & Wet Lab`: 130, `Clinical & Method Comparison`: 67, `Statistics & Power`: 163, `Publishing & QC`: 22; `261` panels + `203` dialogs).
- **Zero-Orphan Wiring Standard (`2.42.0`):** Every suite ships atomically with engine + React panel/dialog + strict finite numeric validation (`role="alert"`) + unit pin (`package.json` script & test chain) + `scripts/scoped-gate.mjs` leg + `src/lib/lab-workbench-registry.ts` entry + `src/components/lab-workbench-dialog.tsx` dispatch/mount + `src/lib/workbench-calculator.ts` adapter & MCP example + `src/lib/cap-registry.ts` `SMALL_INPUT_PARSERS` entries + updated hub count pins (`lab-workbench`, `workbench-calculator-mcp`, `sweep180–191`, `sweep193`) + Playwright E2E spec. `src/lib/whats-new.ts` remains pinned to the shipped `2.42.0` (`464` tools) release until the next release roll.

## Track V26-A — PABAK Kappa, Kendall's W, siRNA Knockdown & CNS MPO (Batch 128, `464 -> 468`)

- **`S2-269` (`kappas-prevalence-pabak`, panel):** Byrt–Bishop–Carlin `PABAK = 2·P_o − 1`, Prevalence Index `PI`, Bias Index `BI`, and raw Cohen's `κ` + 95% CI.
- **`S2-270` (`kendall-w-concordance`, panel):** Kendall's coefficient of concordance `W` with tie correction, Friedman `χ²` & p-value, and mean pairwise Spearman `r̄_s`.
- **`D4-206` (`sirna-knockdown-transfect`, dialog):** siRNA working stock/master-mix sizing, lipid-to-RNA complex ratio prep, and qPCR `ΔΔCt` knockdown %.
- **`D4-207` (`cns-mpo-bbb-score`, dialog):** Pfizer CNS MPO desirability score (`0–6.0`, Wager 2010/2016), unbound brain `K_{p,uu}`, and efflux ratio (`ER`) risk band.

## Track V26-B — Savage Scores, CLSI EP09 Bias, CHO Transient & Ligand Efficiency (Batch 129, `468 -> 472`)

- **`S2-271` (`savage-exponential-scores`, panel):** Savage two-sample exponential-scores test with tie-averaged scores, exact permutation mean/variance, Z, and two-sided p.
- **`S2-272` (`clsi-ep09-bias-limits`, panel):** CLSI EP09 OLS predicted bias at Medical Decision Level `X_c` + 95% CI, total error vs `TE_a%`, Sigma metric, and PASS/FAIL verdict.
- **`D4-208` (`mammalian-cho-transient`, dialog):** PEI/DNA complex sizing, CHO feed/enhancer additions, and specific productivity `q_P` (`pg/cell/day`).
- **`D4-209` (`ligand-efficiency-metrics`, dialog):** Ligand efficiency (`LE`), binding efficiency (`BEI`), surface efficiency (`SEI`), `LLE`/`LipE`, `LELP`, and fit quality (`FQ`).

## Track V26-C — Paired Hotelling Profile, Bonett ICC Sample Size, Trypsin Proteomics & Hemodialysis PK (Batch 130, `472 -> 476`)

- **`S2-273` (`hotelling-t2-paired-profile`, panel):** Paired multivariate profile analysis: flatness test (`H₀: Cμ = 0`, Hotelling `T²` / exact `F`) and zero-level test (`H₀: 1ᵀμ = 0`).
- **`S2-274` (`sample-size-icc-precision`, panel):** Bonett (2002) required subjects `n` for target ICC 95% CI width `w` with `k` raters plus Doros–Lew power vs `ICC₀`.
- **`D4-210` (`digestion-trypsin-proteomics`, dialog):** Trypsin:protein enzyme prep, DTT/IAA reduction-alkylation reagent volumes, and C18 StageTip loading check.
- **`D4-211` (`pk-renal-dialysis-extract`, dialog):** Hemodialysis extraction clearance `CL_HD`, fraction removed during HD session, and post-HD supplemental dose.
