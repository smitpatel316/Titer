# Titer Strategic Roadmap v5 (Q3 2028 Continuation)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027.md](roadmap-2027.md), [roadmap-2027-v2.md](roadmap-2027-v2.md), [roadmap-2027-v3.md](roadmap-2027-v3.md), and [roadmap-2027-v4.md](roadmap-2027-v4.md).

## Baseline Shipped Through Batch 54 (`9154941a`)

- **Statistical Suites (`S2-1` .. `S2-122`):** 122 pure-TypeScript statistical engines and interactive React panels covering parametric/nonparametric inference, ANOVA/DOE/RSM, survival/competing-risks/Cox PH diagnostics, diagnostic calibration/DeLong ROC, causal mediation/IPTW, extreme value GPD, bioequivalence, circular–linear, STL decomposition, path analysis/SEM, Fisher LDA, Harrell's C-index, ZIP/NB2 counts, Tobit left-censored regression, Elastic Net/Lasso/Ridge, ordinal logistic, Beta regression, 1D Kalman filter/RTS smoother, and discrete-time Markov chains.
- **Laboratory & Bioprocess Calculators (`D4-1` .. `D4-59`):** 59 domain calculators spanning molecular biology, qPCR/ddPCR, ELISA/immunology, LC-MS peptides/isotopes, NGS/single-cell genomics, microfluidics, LNP formulation, CRISPR editing, viral vectors, ADC DAR, TMDD receptor occupancy, CAR-T expansion, cryo/lyo formulation, radioligand binding, 3D organoids, spectral flow, fed-batch bioreactors, DLS/zeta potential, antimicrobial MIC/FICI, HPLC-to-UHPLC transfer, Arrhenius/Gibbs-Helmholtz stability, qNMR purity, CD ellipticity, HTS Z'-factor/SSMD, and protein purification tables.
- **Verification Surface (`gate-surface`):** 1,217 `tests/**/*.{ts,tsx}` files inventoried, 330 Playwright E2E specs, 3,491 assertions, 0 failures on Titer `2.29.0`.
- **Wiring note (sweep 182):** the `S2-119` .. `S2-122` / `D4-56` .. `D4-59` engines, panels/dialogs, unit pins and UI fixtures merged in #799-#806, but those PRs did not register them in the workbench hub, MCP adapter, scoped-gate legs or cap-registry, so they were not reachable from the app/MCP on main at the baseline; that wiring is in staging/2.30.0 (#798), which also wires `S2-123`/`S2-124`/`D4-60`/`D4-61` (176 tools). "Shipped" above means merged engines/panels, not hub-reachable at baseline.

## Track V5-A — Penalized Separation, Spatial/Matrix Inference & Empirical Bayes

- **`S2-123` (Batch 55):** Firth (1993) Bias-Reduced Penalized Logistic Regression (finite MLE under complete separation).
- **`S2-124` (Batch 55):** Global Moran's I & Geary's C Spatial Autocorrelation with randomization variance.
- **`S2-125` (Batch 56):** Mantel Matrix Correlation Test (Pearson & Spearman with seeded permutations).
- **`S2-126` (Batch 56):** Normal–Normal Empirical Bayes Shrinkage (DerSimonian–Laird `tau2` & posterior credible intervals).

## Track V5-B — Molecular Assembly, ITC Thermodynamics, Transfection & Buffers

- **`D4-60` (Batch 55):** Gibson Assembly, Golden Gate & T4 DNA Ligation Stoichiometry Dialog.
- **`D4-61` (Batch 55):** ITC Thermodynamics (`ΔG = ΔH - TΔS`), Wiseman `c`-Parameter & Dilution Ratio Dialog.
- **`D4-62` (Batch 56):** siRNA / Plasmid Transfection Master Mix & `ΔΔCt` Knockdown Dialog.
- **`D4-63` (Batch 56):** Buffer Ionic Strength, Debye Length, Henderson–Hasselbalch & Tris `pKa(T)` Dialog.

## Track V5-C — Upcoming Queue (Batches 57–58)

- **Statistics (`S2-127` .. `S2-130`):** Weighted kappa / Gwet's AC1 agreement, CUSUM / EWMA statistical process control, hurdle Poisson count model, Deming / Passing–Bablok orthogonal error ratio sensitivity.
- **Wet-Lab (`D4-64` .. `D4-67`):** Flow cytometry staining index & spillover spreading, western blot densitometry & loading control normalization, PCR primer Tm / GC / salt correction, enzyme Michaelis–Menten & Ki/IC50 Cheng–Prusoff converter.
- **Operating Rules:** Disjoint 4-PR batches, strict finite numeric validation with `role="alert"`, zero-warning `tsc`/`eslint`, unit pins wired into the `package.json` test chain + a scoped-gate leg, panel/dialog registered in the lab-workbench registry + hub dispatch + MCP adapter/example, exported parsers declared in cap-registry (`gate-surface` only inventories test files; it does not wire suites), sequential Playwright E2E specs, rebase onto `origin/main` before merging, clean up every batch.
