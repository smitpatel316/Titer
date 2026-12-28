# Titer Strategic Roadmap v6 (Q4 2028 Continuation)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027.md](roadmap-2027.md) through [roadmap-2027-v5.md](roadmap-2027-v5.md).

## Baseline Shipped Through Titer `2.32.0` (`168be0d1`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 188 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 24, `Molecular & Wet Lab`: 52, `Clinical & Method Comparison`: 19, `Statistics & Power`: 87, `Publishing & QC`: 6).
- **Zero-Orphan Wiring Standard:** Every new suite ships atomically with engine + React panel/dialog + strict finite numeric validation (`role="alert"`) + unit pin (`package.json` script & test chain) + `scripts/scoped-gate.mjs` leg + `src/lib/lab-workbench-registry.ts` entry + `src/components/lab-workbench-dialog.tsx` dispatch/mount + `src/lib/workbench-calculator.ts` adapter & MCP example + `src/lib/cap-registry.ts` `SMALL_INPUT_PARSERS` entries + updated hub count pins + Playwright E2E spec.

## Track V6-A — Categorical, Dependence, Regime-Switching & Stratified Survival

- **`S2-135` (Batch 61):** Multinomial Logistic Regression (baseline-category softmax MLE, relative risk ratios, McFadden pseudo-R² & accuracy).
- **`S2-136` (Batch 61):** Bivariate Copula Dependence Suite (exact Kendall's τ, Gaussian / Clayton / Gumbel fits, tail dependence & AIC selection).
- **`S2-137` (Batch 62):** 2-State Gaussian Hidden Markov Model (scaled Forward log-likelihood & log-space Viterbi decoding).
- **`S2-138` (Batch 62):** Stratified Mantel–Haenszel Log-Rank Survival Test (per-stratum breakdown, Peto HR & 95% CI).

## Track V6-B — Mass Spec, Cryobiology, Enzymology & Spectroscopy

- **`D4-72` (Batch 61):** MALDI/ESI Mass Spec Adduct, Charge-State Ladder & ppm Mass Error Dialog.
- **`D4-73` (Batch 61):** Freeze–Thaw Cryoprotectant Osmolality, Stepwise Dilution & Recovery Dialog.
- **`D4-74` (Batch 62):** Enzyme Turnover ($k_{\text{cat}}$, $k_{\text{cat}}/K_m$), Specific Activity & Morrison Tight-Binding Dialog.
- **`D4-75` (Batch 62):** UV–Vis Two-Component Beer–Lambert Deconvolution, Nucleic Acid Purity & Pathlength Dialog.

## Track V6-C — Upcoming Queue (Batches 63–64)

- **Batch 63 (`196 -> 200` tools):**
  - `S2-139`: Right-censored log-logistic AFT MLE (`log-logistic-aft`, panel).
  - `S2-140`: Competing risks cumulative incidence (Aalen-Johansen + Fine-Gray score test) (`competing-risks-cif`, panel).
  - `D4-76`: Size-exclusion chromatography (SEC) MW calibration, resolution & loading (`sec-mw-calibration`, dialog).
  - `D4-77`: Membrane dialysis buffer exchange, diafiltration & MWCO selector (`membrane-dialysis`, dialog).
- **Batch 64 (`200 -> 204` tools):**
  - `S2-141`: Drug combination synergy (Bliss independence & HSA excess) (`bliss-loewe-synergy`, panel).
  - `S2-142`: Exact DP optimal-partitioning changepoint detection (`poisson-changepoint`, panel).
  - `D4-78`: Nanoparticle encapsulation efficiency, drug loading, Korsmeyer-Peppas release & dose (`nanoparticle-encapsulation`, dialog).
  - `D4-79`: Fluorescence anisotropy / polarization, tight-binding $K_d$ & Perrin hydrodynamics (`fluorescence-anisotropy`, dialog).
