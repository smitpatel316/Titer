# Titer Strategic Roadmap v3 (Q1 2028 Continuation)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027.md](roadmap-2027.md) and [roadmap-2027-v2.md](roadmap-2027-v2.md).

## Baseline Shipped Through Batch 46 (`f0e69bfa`)

- **Statistical Suites (`S2-1` .. `S2-104`):** 104 pure-TypeScript statistical engines and interactive React panels covering column, grouped, XY, contingency, multiple-variable, survival, reliability, extreme-value, causal mediation, bioequivalence, circular–linear, seasonal–trend decomposition, and path analysis / SEM methods.
- **Laboratory & Bioprocess Calculators (`D4-1` .. `D4-43`):** 43 domain calculators spanning molecular biology, qPCR, plate assays, chromatography, microscopy, electrophysiology, mass spec peptides & isotopes, NGS, bioprocess bioreactors, TFF/A280, SPR/BLI, preclinical allometry, microfluidics, immunology ELISA/NT50, LNP formulation, CRISPR editing, viral vector titer, ADC DAR, and TMDD receptor occupancy.
- **Verification Surface (`gate-surface`):** 1,115 `tests/**/*.{ts,tsx}` files inventoried, 298 Playwright E2E specs, 3,343 assertions, 0 failures.

## Track V3-A — Classification, Concordance, Causal Inference & Count Models

- **`S2-105` (Batch 47):** Two-Class Fisher Linear Discriminant Analysis (Mahalanobis $D^2$, Hotelling $T^2$, Wilks' $\Lambda$, exact LOO cross-validated accuracy).
- **`S2-106` (Batch 47):** Harrell's C-Index & Somers' $D_{xy}$ for Censored Survival (exact $O(n^2)$ delete-1 jackknife SE & 95% CI).
- **`S2-109` (Batch 48):** Propensity Score & Stabilized IPTW Causal Inference (ridge-IRLS logistic PS, Hajek ATE, SMD balance diagnostics, Kish ESS).
- **`S2-110` (Batch 48):** Zero-Inflated Poisson (ZIP) EM Estimator with 50:50 Boundary-Adjusted LRT vs Standard Poisson.

## Track V3-B — Digital PCR, Cell Therapy, Cryo/Lyo & Single-Cell Genomics

- **`D4-44` (Batch 47):** Droplet Digital PCR (ddPCR) Poisson Absolute Quantification, CNV & Rare Mutation Fractional Abundance Dialog.
- **`D4-45` (Batch 47):** Cell Therapy / CAR-T Expansion, Release Dose Harvest & E:T Co-Culture Dialog.
- **`D4-46` (Batch 48):** Cryopreservation 2× DMSO Freeze Mix, Lyophilization Cake Geometry & Post-Thaw Viable Yield Dialog.
- **`D4-47` (Batch 48):** Single-Cell RNA-seq Capture/Doublet Rate, Sequencing Budget & Rare-Cell Poisson Power Dialog.

## Track V3-C — Upcoming Queue (Batches 49–50)

- **Statistics (`S2-111` .. `S2-114`):** Canonical Correlation Analysis (CCA), Granger Causality F-test, Generalized Estimating Equations (GEE exchangeable), Proportional Hazards Schoenfeld-residual test.
- **Wet-Lab (`D4-48` .. `D4-51`):** Radioligand Scatchard & Cheng–Prusoff binding, 3D Organoid/Spheroid volume & doubling, Spectral flow spillover & spread matrix helper, Bioreactor fed-batch exponential feed profile.
- **Operating Rules:** Disjoint 4-PR batches, strict input validation with `role="alert"`, zero-warning `tsc`/`eslint`, unit pins wired into `package.json` + `gate-surface`, sequential Playwright E2E specs, merge and clean up every batch.
