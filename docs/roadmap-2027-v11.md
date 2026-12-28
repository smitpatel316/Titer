# Titer Strategic Roadmap v11 (2029 Continuation)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027.md](roadmap-2027.md) through [roadmap-2027-v10.md](roadmap-2027-v10.md).

## Baseline Shipped Through Batch 76 (`b3916377`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 260 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 35, `Molecular & Wet Lab`: 76, `Clinical & Method Comparison`: 28, `Statistics & Power`: 108, `Publishing & QC`: 13; `159` panels + `101` dialogs).
- **Zero-Orphan Wiring Standard (13 files):** Every suite ships atomically with engine + React panel/dialog + strict finite numeric validation (`role="alert"`) + unit pin (`package.json` script & test chain) + `scripts/scoped-gate.mjs` leg + `src/lib/lab-workbench-registry.ts` entry + `src/components/lab-workbench-dialog.tsx` dispatch/mount + `src/lib/workbench-calculator.ts` adapter & MCP example + `src/lib/cap-registry.ts` `SMALL_INPUT_PARSERS` entries + updated hub count pins (`lab-workbench`, `workbench-calculator-mcp`, `sweep180–183`, `whats-new.ts` hub count only) + Playwright E2E spec.

## Track V11-A — SMR/PAF/Direct Standardization, BCa Ratio Bootstrap, Oligo Gibbs & Clearance (Batch 77, `260 -> 264` tools)

- **`S2-167` (`poisson-smr-attributable`, panel):** Standardized Mortality Ratio (exact Ulm/chi-square & Byar CIs), Levin/Miettinen Population Attributable Fraction (with delta-method CI & prevented fraction), and Fay–Feuer Gamma direct age-standardized rate.
- **`S2-168` (`bootstrap-bca-ratio`, panel):** Deterministic Mulberry32 two-sample BCa & percentile bootstrap for ratio statistics (`mean-ratio`, `gmr`, `median-ratio`) with leave-one-out jackknife acceleration and Fieller parametric comparison.
- **`D4-104` (`oligo-duplex-gibbs`, dialog):** Full SantaLucia (1998) unified nearest-neighbor DNA duplex thermodynamics (`ΔH°`, `ΔS°`, `ΔG°37`, `Tm`, annealed fraction), Owczarzy (2004/2008) monovalent/divalent salt `Tm` correction, and Cavaluzzi–Borer/Tataurov `ε_260` extinction/concentration.
- **`D4-105` (`pk-renal-hepatic-clearance`, dialog):** Well-stirred hepatic blood clearance (`CL_H`, `E_H`, `F_H`), oral bioavailability & CYP DDI `AUCR`, and renal filtration/secretion/reabsorption mechanism ratio.

## Track V11-B — Gage R&R, HKSJ Meta-Analysis, Antibody Engineering & DSC Calorimetry (Batch 78, `264 -> 268` tools)

- **`S2-169` (`gage-rr-measurement`, panel):** Balanced crossed Part × Operator × Replicate Gage R&R ANOVA with pooled/unpooled interaction, AIAG `%StudyVar`, `%Contribution`, `%Tolerance`, and `ndc`.
- **`S2-170` (`meta-hksj-prediction`, panel):** Random-effects Hartung–Knapp–Sidik–Jonkman (HKSJ) meta-analysis (`paule-mandel` / `dl`) with `t_{k-1}` CI and `t_{k-2}` 95% prediction interval.
- **`D4-106` (`antibody-engineering-scfv`, dialog):** Format valency & molarity (`IgG`, `Fab`, `F(ab')2`, `scFv`, `VHH`, `IgM`), bivalent avidity effective concentration (`C_eff`, enhancement `β`, `ΔΔG`), and `k_off` residence time / `pKd`.
- **`D4-107` (`biocalorimetry-dsc-tm`, dialog):** Differential scanning calorimetry van 't Hoff cooperativity ratio (`ΔH_vH / ΔH_cal`), Gibbs–Helmholtz protein stability curve (`T_s`, `ΔG_max`, `T_cold`), and Brandts–Lin ligand `ΔTm → K_d`.

## Track V11-C — Mixture Cure Survival, Exact Paired Nonparametrics, Chemostat Monod & IV Infusion (Batch 79, `268 -> 272` tools)

- **`S2-171` (`survival-cure-mixture`, panel):** Parametric exponential/Weibull mixture cure model (EM estimation of cure fraction `π`, uncured median, landmark `S_pop(t)`, AIC, and Maller–Zhou plateau check).
- **`S2-172` (`exact-sign-wilcoxon-signed`, panel):** Exact paired Binomial sign test, exact DP Wilcoxon signed-rank test (tie-corrected normal fallback for `n > 20`/ties), Walsh-average Hodges–Lehmann pseudomedian, and exact Tukey CI.
- **`D4-108` (`fermentation-chemostat-monod`, dialog):** Monod chemostat steady state, washout `D_crit`/`D_opt`/max productivity, and respiratory quotient (`RQ`) / Pirt maintenance balance.
- **`D4-109` (`iv-infusion-bolus-loading`, dialog):** Constant-rate IV infusion accumulation profile, exact loading bolus + maintenance rate trajectory, and post-infusion exponential decay with `AUC_0_∞`.
