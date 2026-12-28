# Titer Strategic Roadmap v7 (2029 Continuation)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027.md](roadmap-2027.md) through [roadmap-2027-v6.md](roadmap-2027-v6.md).

## Baseline Shipped Through Batch 64 (`7eeda6df`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 204 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 27, `Molecular & Wet Lab`: 58, `Clinical & Method Comparison`: 19, `Statistics & Power`: 94, `Publishing & QC`: 6).
- **Zero-Orphan Wiring Standard:** Every suite ships atomically with engine + React panel/dialog + strict finite numeric validation (`role="alert"`) + unit pin (`package.json` script & test chain) + `scripts/scoped-gate.mjs` leg + `src/lib/lab-workbench-registry.ts` entry + `src/components/lab-workbench-dialog.tsx` dispatch/mount + `src/lib/workbench-calculator.ts` adapter & MCP example + `src/lib/cap-registry.ts` `SMALL_INPUT_PARSERS` entries + updated hub count pins + Playwright E2E spec.

## Track V7-A — Clinical Precision, Publication Bias & LC-MS/HPLC (Batch 65, `204 -> 208` tools)

- **`S2-143` (`clsi-ep05-precision`, panel):** Nested 1-way random-effects (Day × Replicate) CLSI EP05-A3 precision analysis (repeatability, between-day, within-lab SD/%CV, Satterthwaite df, exact χ² 95% CIs).
- **`S2-144` (`funnel-egger-bias`, panel):** Publication bias suite (inverse-variance FE & DerSimonian–Laird RE pooling, Egger's regression intercept test, Begg–Mazumdar rank correlation, Duval–Tweedie L₀ trim-and-fill).
- **`D4-80` (`lcms-matrix-recovery`, dialog):** ICH M10 LC-MS/MS bioanalysis QC (matrix factor, extraction recovery, process efficiency, carryover % vs LLOQ, incurred sample reanalysis ISR pass rate).
- **`D4-81` (`chromatography-gradient`, dialog):** HPLC/UHPLC geometric gradient method transfer scaling, system dwell volume/time & %B/CV slope, and buffered mobile-phase preparation with viscosity estimate.

## Track V7-B — Upcoming Queue (Batch 66, `208 -> 212` tools)

- **`clsi-ep06-linearity`:** CLSI EP06 polynomial linearity evaluation (linear vs quadratic/cubic lack-of-fit and allowable deviation from linearity).
- **`p-curve-evidential`:** P-curve evidential value & right-skewness diagnostic (binomial & Stouffer continuous tests).
- **`thermal-shift-dsf`:** Differential scanning fluorimetry (DSF) Boltzmann melting temperature $T_m$ & $\Delta T_m$ thermal shift.
- **`auc-sedimentation`:** Analytical ultracentrifugation (AUC) Svedberg sedimentation coefficient, $s_{20,w}$ correction & frictional ratio $f/f_0$.

## Track V7-C — Upcoming Queue (Batch 67, `212 -> 216` tools)

- **`mantel-cox-trend`:** Log-rank trend test across ordered dose/stage survival groups.
- **`nonparam-equivalence-tost`:** Nonparametric Mann–Whitney / Hodges–Lehmann equivalence (TOST).
- **`cyclic-voltammetry`:** Randles–Ševčík diffusion coefficient, peak separation $\Delta E_p$ & reversibility diagnostic.
- **`osmotic-pump-dosing`:** Implantable osmotic minipump formulation, fill concentration, steady-state CSS & depletion window.
