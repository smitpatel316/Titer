# Titer Strategic Roadmap v16 (2029 Continuation — 320 -> 332 Tools)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027.md](roadmap-2027.md) through [roadmap-2027-v15.md](roadmap-2027-v15.md).

## Baseline Shipped Through Batch 91 (`fa9dc5ae`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 320 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 50, `Molecular & Wet Lab`: 91, `Clinical & Method Comparison`: 39, `Statistics & Power`: 122, `Publishing & QC`: 18; `189` panels + `131` dialogs).
- **Zero-Orphan Wiring Standard (13 files):** Every suite ships atomically with engine + React panel/dialog + strict finite numeric validation (`role="alert"`) + unit pin (`package.json` script & test chain) + `scripts/scoped-gate.mjs` leg + `src/lib/lab-workbench-registry.ts` entry + `src/components/lab-workbench-dialog.tsx` dispatch/mount + `src/lib/workbench-calculator.ts` adapter & MCP example + `src/lib/cap-registry.ts` `SMALL_INPUT_PARSERS` entries + updated hub count pins (`lab-workbench`, `workbench-calculator-mcp`, `sweep180–183`, `whats-new.ts` hub count only) + Playwright E2E spec.

## Track V16-A — Page Trend, Somers' D/Gamma, Ammonium Sulfate & Dose Proportionality (Batch 92, `320 -> 324` tools)

- **`S2-197` (`page-trend-repeated`, panel):** Page's `L` ordered trend test for randomized blocks (`k >= 3`, `n >= 3`) with exact `E[L]`, `Var[L]`, Z, one-sided p-value, and Friedman `χ^2`.
- **`S2-198` (`somers-d-goodman-kruskal`, panel):** Ordered `r × c` contingency table concordant/discordant pairs → Goodman–Kruskal `γ`, Somers' `D(Y|X)`/`D(X|Y)`, Kendall's `τ_b`/`τ_c`, ASE, Z, and p-value.
- **`D4-134` (`protein-precip-amsulf`, dialog):** EnCor/Green–Hughes solid `(NH₄)₂SO₄` g/L precipitation at 0°C/25°C, two-step differential cut plan, and dialysis residual salt decay.
- **`D4-135` (`dose-proportionality-pk`, dialog):** Gough/Smith power model `ln(AUC) = α + β ln(Dose)` 90% CI check, dose-normalized CV%, and Michaelis–Menten saturable clearance.

## Track V16-B — Yuen Trimmed t, Wald–Wolfowitz Runs, IVT mRNA & Inhalation Deposition (Batch 93, `324 -> 328` tools)

- **`S2-199` (`trimmed-yuen-welch`, panel):** Yuen's trimmed-mean t-test, Winsorized variance SE, Yuen–Welch df, 95% CI, and robust `δ_R`.
- **`S2-200` (`nelson-runs-wald-wolfowitz`, panel):** Wald–Wolfowitz runs test above/below median, turning-point cyclical test, and Von Neumann ratio `η`.
- **`D4-136` (`ivt-mrna-synthesis`, dialog):** T7 IVT master mix, cap:GTP stoichiometry, and A260 mRNA yield.
- **`D4-137` (`inhalation-lung-deposition`, dialog):** MMAD/GSD/FPF cascade impactor summary, delivered lung dose, and pulmonary:systemic ratio.

## Track V16-C — Van der Waerden, Mardia Multivariate Normality, Phage Display & Covalent kinact/Ki (Batch 94, `328 -> 332` tools)

- **`S2-201` (`van-der-waerden-rank`, panel):** Van der Waerden normal-scores k-sample nonparametric ANOVA (`T_1`, df, p, `ε^2`, pairwise table).
- **`S2-202` (`multivariate-mardia-skew`, panel):** Mardia's multivariate skewness `b_{1,p}` & kurtosis `b_{2,p}` normality tests plus Mahalanobis outlier count.
- **`D4-138` (`biopanning-phage-display`, dialog):** Library diversity coverage, panning enrichment factor, and A269/A320 virion quantification.
- **`D4-139` (`covalent-kinact-ki`, dialog):** Hyperbolic `k_inact / K_I` covalent potency, pre-steady burst site titration, and time-dependent IC50 shift.
