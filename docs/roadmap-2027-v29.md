# Titer Strategic Roadmap v29 (500 -> 512 Tools, Batches 137-139)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v28.md](roadmap-2027-v28.md).

## Baseline Shipped Through Batch 136 (`726e77e0` — Milestone 500)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 500 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 91, `Molecular & Wet Lab`: 139, `Clinical & Method Comparison`: 73, `Statistics & Power`: 172, `Publishing & QC`: 25; `279` panels + `221` dialogs).
- **E2E Surface:** 658 Playwright specs, 4,831 assertions, 2,249 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.42.0`):** 21 wiring files per batch (`lab-workbench-registry`, `lab-workbench-dialog`, `workbench-calculator`, `cap-registry`, `package.json`, `scripts/scoped-gate.mjs`, `tests/lab-workbench`, `tests/workbench-calculator-mcp`, `tests/sweep180..191`, `tests/sweep193`). `src/lib/whats-new.ts` remains pinned to the shipped `2.42.0` (`464` tools) entry per `sweep184`.

## Track V29-A — Bartels Randomness, CLSI EP21 TAE, Chromatin Sonication & Urinary PK (Batch 137, `500 -> 504`)

- **`S2-287` (`bartels-rank-randomness`, panel):** Bartels rank version of von Neumann's ratio test for autocorrelation/randomness (`RVN`, exact null variance, two-sided `z` and `p`).
- **`S2-288` (`clsi-ep21-total-analytical-err`, panel):** CLSI EP21 nonparametric total analytical error (empirical 2.5th/97.5th bounds, % within `±TE_a`, absolute or % mode).
- **`D4-224` (`chromatin-sonication-shearing`, dialog):** ChIP sonication cycle/energy budget, chromatin DNA input scaling, and shearing recovery yield check.
- **`D4-225` (`pk-urinary-excretion-fe`, dialog):** Renal excretion fraction `f_e`, renal clearance `CL_R = Ae_∞ / AUC`, and sigma-minus elimination rate `k_e`.

## Track V29-B — Pettitt Change-Point, CLSI EP34 Dilution, ATAC-seq Tn5 & Nonlinear MM PK (Batch 138, `504 -> 508`)

- **`S2-289` (`pettitt-change-point-rank`, panel):** Pettitt nonparametric single change-point rank test (`K_T`, index `t*`, asymptotic p-value).
- **`S2-290` (`clsi-ep34-extended-dilution`, panel):** CLSI EP34 extended measuring interval dilution recovery %, mean % bias, 95% CI, and pass/fail verdict.
- **`D4-226` (`atac-seq-tn5-transposase`, dialog):** ATAC-seq nuclei count scaling, Tn5 tagmentation mix prep, and library PCR cycle recommendation.
- **`D4-227` (`pk-michaelis-menten-nonlinear`, dialog):** Saturable Michaelis–Menten steady-state `C_ss`, dose rate for target `C_ss`, and two-dose `V_max`/`K_m` estimation.

## Track V29-C — Buderer Diagnostic Power, Steel–Dwass, LNP N/P Ratio & Vancomycin AUC (Batch 139, `508 -> 512`)

- **`S2-291` (`power-diagnostic-sens-spec`, panel):** Buderer (1996) diagnostic study sample size for target sensitivity/specificity CI half-width and prevalence.
- **`S2-292` (`steel-dwass-all-pairs`, panel):** All-pairs nonparametric Steel–Dwass multiple comparisons across `k >= 3` groups with tie-adjusted `Z`/`q` and adjusted p-values.
- **`D4-228` (`liposome-lnp-np-ratio-calc`, dialog):** LNP ionizable-lipid/mRNA N/P molar charge ratio, ethanol-phase lipid stock mix, and microfluidic FRR total flow planning.
- **`D4-229` (`vancomycin-auc-sawchuk`, dialog):** Sawchuk–Zaske two-sample `k_e`/`V_d`, 24-hour `AUC_24` estimation, and dose adjustment for target `AUC_24`.
