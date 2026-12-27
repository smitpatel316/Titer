# Titer Strategic Roadmap v2 (H2 2027)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027.md](roadmap-2027.md).

## Baseline Shipped Through Batch 41 (`a8dfa6d3`)

- **Statistical Suites (`S2-1` .. `S2-92`):** 92 pure-TypeScript statistical engines and interactive React panels covering column, grouped, XY, contingency, multiple-variable, survival, agreement, sequential, Bayesian, robust, non-parametric, causal, compositional, and diagnostic calibration methods.
- **Laboratory & Bioprocess Calculators (`D4-1` .. `D4-35`):** 35 domain calculators spanning molecular biology, qPCR, plate assays, chromatography, microscopy, electrophysiology, mass spec peptides, NGS sequencing, bioprocess bioreactors, TFF/A280, SPR/BLI kinetics, and preclinical allometry/FDA HED/MABEL.
- **Verification Surface (`gate-surface`):** 1,055 `tests/**/*.{ts,tsx}` files inventoried, 278 Playwright E2E specs, 3,249 assertions, 0 failures.

## Track V2-A — Clinical Trials, Evidence Synthesis & Reliability

- **`S2-93` (Batch 42):** Net Reclassification Improvement (continuous & categorical NRI) & Integrated Discrimination Improvement (IDI) — Pencina (2008, 2011).
- **`S2-94` (Batch 42):** Cluster-Randomized Trial (CRT) & Stepped-Wedge (Woertman 2013) Sample Size & Design Effect Suite.
- **`S2-95` (Batch 42):** Fixed- & Mixed-Effects Meta-Regression (DerSimonian–Laird + Knapp–Hartung adjustment, $R^2$ analog).
- **`S2-99` (Batch 44):** Censored Weibull Accelerated Failure / Hazard-Shape Reliability Suite (exact MLE, B10 life, LRT vs exponential).

## Track V2-B — Chemometrics, Omics & Extreme-Value Statistics

- **`S2-96` (Batch 43):** Partial Least Squares Regression (NIPALS PLS1) with exact LOO $Q^2$ and Wold VIP scores.
- **`S2-97` (Batch 43):** PERMANOVA Multivariate Distance Group Test (Euclidean, Manhattan, Bray–Curtis, exact 1D ANOVA identity).
- **`S2-98` (Batch 43):** Box–Cox & Yeo–Johnson Optimal Power Transformation (profile log-likelihood CI & Jarque–Bera).
- **`S2-100` (Batch 44):** Extreme Value Peak-Over-Threshold GPD (Hosking–Wallis PWM estimators, return levels, tail regimes).

## Track V2-C — Analytical Chemistry, Microfluidics, Immunology & Formulation

- **`D4-36` (Batch 42):** LC-MS Molecular Formula Exact Mass, DBE, ESI Adducts & Isotope Pattern (M / M+1 / M+2) Dialog.
- **`D4-37` (Batch 43):** Microfluidics Channel Wall Shear Stress, Reynolds Regime & Péclet Mixing Length Dialog.
- **`D4-38` (Batch 44):** Immunology Neutralization Titer (GMT, GMFR, seroconversion, log10 NT50 interpolation, serial dilution) Dialog.
- **`D4-39` (Batch 44):** Lipid Nanoparticle (LNP) Formulation (N/P ratio, 4-lipid stock recipe, microfluidic FRR/TFR mixing) Dialog.

## Track V2-D — Upcoming Queue (Batches 45+)

- **Bioequivalence & Pharmacology:** 2×2 crossover ABE/RSABE, population PK summary, target-mediated drug disposition helpers.
- **Multivariate & Time Series:** Path analysis / simplified SEM, ARIMA / seasonal trend decomposition, circular–linear correlation & regression.
- **Wet-Lab Expansion:** CRISPR HDR/KO editing efficiency, AAV/lentivirus titer & vg/mL recovery, ADC drug-to-antibody ratio (DAR) UV/MS calculator.
- **Operating Rules:** Every feature ships in disjoint 4-PR batches with strict input validation, zero-warning `tsc`/`eslint`, unit pins wired into `package.json` + `gate-surface`, and sequential Playwright E2E coverage.
