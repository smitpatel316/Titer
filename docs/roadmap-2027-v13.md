# Titer Strategic Roadmap v13 (2029 Continuation)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027.md](roadmap-2027.md) through [roadmap-2027-v12.md](roadmap-2027-v12.md).

## Baseline Shipped Through Batch 82 (`711b2987`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 284 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 41, `Molecular & Wet Lab`: 82, `Clinical & Method Comparison`: 33, `Statistics & Power`: 114, `Publishing & QC`: 14; `171` panels + `113` dialogs).
- **Zero-Orphan Wiring Standard (13 files):** Every suite ships atomically with engine + React panel/dialog + strict finite numeric validation (`role="alert"`) + unit pin (`package.json` script & test chain) + `scripts/scoped-gate.mjs` leg + `src/lib/lab-workbench-registry.ts` entry + `src/components/lab-workbench-dialog.tsx` dispatch/mount + `src/lib/workbench-calculator.ts` adapter & MCP example + `src/lib/cap-registry.ts` `SMALL_INPUT_PARSERS` entries + updated hub count pins (`lab-workbench`, `workbench-calculator-mcp`, `sweep180–183`, `whats-new.ts` hub count only) + Playwright E2E spec.

## Track V13-A — E-Value Bias, Zero-Truncated Poisson, NHS Crosslinking & Static DDI (Batch 83, `284 -> 288` tools)

- **`S2-179` (`sensitivity-evalue-bias`, panel):** VanderWeele–Ding (2017) E-values for point RR/OR & CI limit, bias factor `B(RR_UD, RR_EU)`, and Cohen's `d` / HR conversions.
- **`S2-180` (`zero-truncated-poisson`, panel):** Exact Newton–Raphson zero-truncated Poisson MLE (`λ`, SE, 95% CI), Horvitz–Thompson unobserved `n_0` & total `N̂`, plus Chao1 and Zelterman estimators.
- **`D4-116` (`protein-crosslink-nhs`, dialog):** NHS/maleimide molar excess & DMSO% reaction setup, dual-wavelength fluorophore DOL, and pH-dependent NHS aqueous hydrolysis half-life.
- **`D4-117` (`drug-interaction-ddi-static`, dialog):** FDA / ICH M12 static DDI risk flags (`R_1` / `R_1,gut` reversible, `R_2` time-dependent inactivation, `R_3` CYP induction).

## Track V13-B — Paired TOST, Rosner/Dixon Outliers, Ion-Exchange & Receptor Reserve (Batch 84, `288 -> 292` tools)

- **`S2-181` (`equivalence-paired-tost`, panel):** Paired difference / log-ratio GMR TOST equivalence (`scale: "difference" | "ratio"`), 90% CI & verdict.
- **`S2-182` (`grubb-dixon-rosner`, panel):** Rosner iterative generalized ESD many-outlier test and Rorabacher Dixon `Q` small-sample (`3 ≤ n ≤ 30`) test.
- **`D4-118` (`chromatography-ion-exchange`, dialog):** IEX resin charge/pH guidance, linear salt gradient CV volume, and dynamic binding capacity (DBC) load sizing.
- **`D4-119` (`receptor-reserve-furchgott`, dialog):** Furchgott irreversible inactivation agonist `K_A`, receptor reserve `%`, and partial agonist `K_p`.

## Track V13-C — McDonald's Omega, KM Median CIs, Microplate Matrix & NCA MRT (Batch 85, `292 -> 296` tools)

- **`S2-183` (`cronbach-mcdonald-omega`, panel):** One-factor principal-axis McDonald's `ω_t`, Cronbach's `α`, Spearman–Brown split-half, and Guttman's `λ_6`.
- **`S2-184` (`kaplan-meier-median-ci`, panel):** Kaplan–Meier curve with log-log pointwise CIs, Brookmeyer–Crowley median/quartile 95% CIs (`"Not reached"` when > 0.5), and milestone table.
- **`D4-120` (`microplate-dilution-matrix`, dialog):** 2D checkerboard synergy matrix, dose-series stock prep, and multi-channel plate dead-volume budgeting.
- **`D4-121` (`pk-noncompartmental-mrt`, dialog):** Linear-up/log-down trapezoidal NCA (`AUC_0→t`, `AUC_0→∞`, `AUMC`, `MRT`, `CL`, `Vss`), steady-state accumulation, and extrapolation QC.
