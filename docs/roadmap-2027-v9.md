# Titer Strategic Roadmap v9 (2029 Continuation)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027.md](roadmap-2027.md) through [roadmap-2027-v8.md](roadmap-2027-v8.md).

## Baseline Shipped Through Batch 70 (`8a4d315f`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 236 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 30, `Molecular & Wet Lab`: 70, `Clinical & Method Comparison`: 23, `Statistics & Power`: 102, `Publishing & QC`: 11; `147` panels + `89` dialogs).
- **Zero-Orphan Wiring Standard (13 files):** Every suite ships atomically with engine + React panel/dialog + strict finite numeric validation (`role="alert"`) + unit pin (`package.json` script & test chain) + `scripts/scoped-gate.mjs` leg + `src/lib/lab-workbench-registry.ts` entry + `src/components/lab-workbench-dialog.tsx` dispatch/mount + `src/lib/workbench-calculator.ts` adapter & MCP example + `src/lib/cap-registry.ts` `SMALL_INPUT_PARSERS` entries + updated hub count pins (`lab-workbench`, `workbench-calculator-mcp`, `sweep180–183`, `whats-new.ts` hub count only) + Playwright E2E spec.

## Track V9-A — Multiple Comparisons, DTA Meta-Analysis, PCR Ramp & LogD/LE (Batch 71, `236 -> 240` tools)

- **`S2-155` (`dunnett-many-to-one`, panel):** Exact equicorrelated Dunnett many-to-one multiple comparisons vs control (two-sided, greater, less) with Gauss–Legendre multivariate-t CDF, simultaneous CIs, and adjusted p-values.
- **`S2-156` (`diagnostic-odds-bivariate`, panel):** Diagnostic test accuracy (DTA) meta-analysis: DerSimonian–Laird pooled DOR/Se/Sp/LR+/LR-, heterogeneity (`Q, I², τ²`), and Moses–Littenberg SROC curve (`Q*`).
- **`D4-92` (`pcr-touchdown-annealing`, dialog):** Polymerase-specific annealing temperatures (Taq/Phusion/Q5), touchdown ramp schedule builder, and PCR master-mix volume calculator with overage.
- **`D4-93` (`lipophilicity-logd-pka`, dialog):** Henderson–Hasselbalch `logD(pH)` (acid/base/zwitterion), pH-dependent solubility profile, and ligand efficiency metrics (`pIC50, LE, LLE, LELP`).

## Track V9-B — Post-Hoc Contrasts, Fleiss' Kappa, Van Deemter & Renal Dosing (Batch 72, `240 -> 244` tools)

- **`S2-157` (`scheffe-tukey-hsd`, panel):** Tukey–Kramer studentized-range HSD pairwise comparisons & Scheffé linear contrasts with exact simultaneous CIs.
- **`S2-158` (`fleiss-kappa-rater`, panel):** Fleiss' multi-rater kappa with Fleiss (1979) null variance, z-test, 95% CI, per-category kappa, and Landis–Koch band.
- **`D4-94` (`hplc-van-deemter`, dialog):** Van Deemter plate height (`H, N`), Purnell chromatographic resolution (`Rs`), and Kozeny–Carman column backpressure.
- **`D4-95` (`renal-gfr-dose-adjust`, dialog):** 2021 race-free CKD-EPI eGFR, Cockcroft–Gault CrCl, Dettli renal dose adjustment, and AUC24/MIC target dosing.

## Track V9-C — Survival Accrual, TOST Sample Size, Cell Cycle & Tonicity (Batch 73, `244 -> 248` tools)

- **`S2-159` (`kaplan-meier-sample-accrual`, panel):** Lachin–Foulkes / Schoenfeld survival trial sample size with uniform accrual, follow-up, and competing dropout hazard.
- **`S2-160` (`power-equivalence-tost-n`, panel):** Sample size planning for TOST parallel means, 2×2 crossover bioequivalence (`t`-df exact power), and two-proportion equivalence.
- **`D4-96` (`cell-cycle-doubling-flow`, dialog):** CFSE proliferation indices (Roederer 2011), Begg S-phase transit / potential doubling time, and flask passage scheduling.
- **`D4-97` (`formulation-tonicity-osmol`, dialog):** NaCl-equivalent (`E`-value) tonicity, freezing-point depression adjustment, and multi-excipient osmolality QC.
