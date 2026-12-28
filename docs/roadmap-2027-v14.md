# Titer Strategic Roadmap v14 (2029 Continuation — Milestone 300+)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027.md](roadmap-2027.md) through [roadmap-2027-v13.md](roadmap-2027-v13.md).

## Baseline Shipped Through Batch 85 (`db784909`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 296 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 44, `Molecular & Wet Lab`: 85, `Clinical & Method Comparison`: 35, `Statistics & Power`: 116, `Publishing & QC`: 16; `177` panels + `119` dialogs).
- **Zero-Orphan Wiring Standard (13 files):** Every suite ships atomically with engine + React panel/dialog + strict finite numeric validation (`role="alert"`) + unit pin (`package.json` script & test chain) + `scripts/scoped-gate.mjs` leg + `src/lib/lab-workbench-registry.ts` entry + `src/components/lab-workbench-dialog.tsx` dispatch/mount + `src/lib/workbench-calculator.ts` adapter & MCP example + `src/lib/cap-registry.ts` `SMALL_INPUT_PARSERS` entries + updated hub count pins (`lab-workbench`, `workbench-calculator-mcp`, `sweep180–183`, `whats-new.ts` hub count only) + Playwright E2E spec.

## Track V14-A — Farrington–Manning NI, Games–Howell, Restriction Digest & PK/PD Effect Compartment (Batch 86, `296 -> 300` tools — **Milestone 300**)

- **`S2-185` (`farrington-manning-ni`, panel):** Farrington–Manning constrained-MLE score test for non-inferiority & equivalence of two independent proportions (RD/RR), Miettinen–Nurminen score CIs, and required per-arm sample size.
- **`S2-186` (`games-howell-posthoc`, panel):** Games–Howell unequal-variance all-pairs post-hoc test with Welch–Satterthwaite `df`, Studentized Range `q` p-values, simultaneous `(1 - α)` CIs, and compact letter display.
- **`D4-122` (`restriction-digest-mix`, dialog):** Single/double restriction digest master mix, star-activity glycerol ceiling (`<= 5%`) check, and fragment molar-end stoichiometry.
- **`D4-123` (`pkpd-effect-compartment`, dialog):** Sheiner `k_e0` biophase effect-compartment lag, Dayneka indirect response turnover (`R_0`, `R_ss`), and PK/PD driver indices (`fCmax/MIC`, `fAUC/MIC`, `fT>MIC%`).

## Track V14-B — Fleming–Harrington Log-Rank, Process Capability Cpk, SDS-PAGE Casting & Plasma Protein Binding (Batch 87, `300 -> 304` tools)

- **`S2-187` (`fleming-harrington-logrank`, panel):** Fleming–Harrington `G^{ρ,γ}` weighted log-rank test suite `(0,0)/(1,0)/(0,1)/(1,1)` plus custom `(ρ,γ)` and MaxCombo summary.
- **`S2-188` (`process-capability-cpk`, panel):** GMP / Six Sigma process capability indices (`C_p`, `C_pk`, `C_pm`, `P_p`, `P_pk`), Bissell/Nagata 95% CI, Sigma level, and expected OOS PPM.
- **`D4-124` (`sdspage-gel-casting`, dialog):** Resolving/stacking acrylamide recipes (30%/40% stocks), kDa `%T` selector, and linear gradient chamber volumes.
- **`D4-125` (`plasma-protein-binding`, dialog):** RED equilibrium dialysis `f_u` with Kalvass–Maurer dilution correction & recovery QC, blood-to-plasma `R_b`/`K_p,rbc`, and unbound exposure margin.

## Track V14-C — KMO/Bartlett Factorability, Cochran's Q, Golden Gate Assembly & Dissolution f2/BCS (Batch 88, `304 -> 308` tools)

- **`S2-189` (`harman-bartlett-kmo`, panel):** Overall & per-variable KMO MSA, Bartlett's sphericity test, and Jacobi eigenvalue scree / Kaiser count.
- **`S2-190` (`cochran-q-repeated`, panel):** Cochran's `Q` test for matched binary outcomes (`k >= 3`), Berry–Mielke `R` / `η_Q^2` effect sizes, and Holm–Bonferroni McNemar post-hoc pairs.
- **`D4-126` (`golden-gate-assembly`, dialog):** Type IIS multi-fragment molar stoichiometry, reaction master mix, and cycling/fidelity scaling plan.
- **`D4-127` (`dissolution-f2-weibull`, dialog):** FDA/EMA Moore–Flanner `f_1`/`f_2` similarity, Korsmeyer–Peppas & Higuchi release kinetics, and BCS Dose Number classification.
