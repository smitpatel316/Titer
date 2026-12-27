# Titer Strategic Roadmap v4 (Q2 2028 Continuation)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027.md](roadmap-2027.md), [roadmap-2027-v2.md](roadmap-2027-v2.md), and [roadmap-2027-v3.md](roadmap-2027-v3.md).

## Baseline Shipped Through Batch 50 (`a0c690de`)

- **Statistical Suites (`S2-1` .. `S2-114`):** 114 pure-TypeScript statistical engines and interactive React panels spanning parametric/nonparametric inference, ANOVA/DOE/RSM, survival/competing-risks/reliability/Cox PH diagnostics, diagnostic calibration/NRI/IDI, causal mediation & IPTW, extreme value GPD, bioequivalence, circular–linear, seasonal–trend decomposition, path analysis/SEM, Fisher LDA, Harrell's C-index, ZIP, CCA, Granger causality, and GEE exchangeable longitudinal regression.
- **Laboratory & Bioprocess Calculators (`D4-1` .. `D4-51`):** 51 domain calculators covering molecular biology, qPCR/ddPCR, plate/ELISA/immunology, LC-MS peptides & isotopes, NGS & single-cell genomics, microfluidics, LNP formulation, CRISPR editing, viral vectors, ADC DAR, TMDD receptor occupancy, CAR-T cell therapy, cryo/lyo formulation, radioligand binding, 3D organoids, spectral flow cytometry, and fed-batch bioreactors.
- **Verification Surface (`gate-surface`):** 1,163 `tests/**/*.{ts,tsx}` files inventoried, 314 Playwright E2E specs, 3,413 assertions, 0 failures.

## Track V4-A — Diagnostic Comparison, Overdispersed Counts, Censored & Regularized Regression

- **`S2-115` (Batch 51):** DeLong (1988) Paired ROC AUC Comparison with Structural Covariance & 95% CI.
- **`S2-116` (Batch 51):** Negative Binomial (NB2) Exact Profile MLE & Boundary-Adjusted Overdispersion LRT vs Poisson.
- **`S2-117` (Batch 52):** Left-Censored Type-I Tobit Regression (EM Algorithm, Inverse Mills Ratio & OLS Attenuation Comparison).
- **`S2-118` (Batch 52):** Elastic Net / Lasso / Ridge Regularized Regression (Coordinate Descent & 5-Fold CV RMSE).

## Track V4-B — Colloids, Antimicrobial Synergy, Chromatography Transfer & Protein Stability

- **`D4-52` (Batch 51):** DLS Stokes–Einstein Hydrodynamic Diameter, PDI & Smoluchowski/Hückel Zeta Potential Dialog.
- **`D4-53` (Batch 51):** Antimicrobial FICI Checkerboard Synergy, MBC/MIC Ratio & Broth Microdilution Dialog.
- **`D4-54` (Batch 52):** HPLC-to-UHPLC USP <621> Method Transfer, Resolution/Plates & Dwell Volume Delay Dialog.
- **`D4-55` (Batch 52):** Protein Stability Arrhenius Acceleration, Gibbs–Helmholtz Folding & $Q_{10}$ Shelf-Life Dialog.

## Track V4-C — Upcoming Queue (Batches 53–54)

- **Statistics (`S2-119` .. `S2-122`):** Ordinal logistic (proportional odds), Beta regression (unit-interval proportions), 1D Kalman filter smoother, Discrete-time Markov chain stationary distribution & mean first passage.
- **Wet-Lab (`D4-56` .. `D4-59`):** qNMR purity & potency, Circular dichroism (CD) mean residue ellipticity, HTS assay $Z'$-factor & SSMD screen QC, Cell lysis & protein purification yield/enrichment table.
- **Operating Rules:** Disjoint 4-PR batches, strict input validation with `role="alert"`, zero-warning `tsc`/`eslint`, unit pins wired into `package.json` + `gate-surface`, sequential Playwright E2E specs, merge and clean up every batch.
