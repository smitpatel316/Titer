# Titer Strategic Roadmap v12 (2029 Continuation)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027.md](roadmap-2027.md) through [roadmap-2027-v11.md](roadmap-2027-v11.md).

## Baseline Shipped Through Batch 79 (`7debef4b`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 272 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 38, `Molecular & Wet Lab`: 79, `Clinical & Method Comparison`: 30, `Statistics & Power`: 111, `Publishing & QC`: 14; `165` panels + `107` dialogs).
- **Zero-Orphan Wiring Standard (13 files):** Every suite ships atomically with engine + React panel/dialog + strict finite numeric validation (`role="alert"`) + unit pin (`package.json` script & test chain) + `scripts/scoped-gate.mjs` leg + `src/lib/lab-workbench-registry.ts` entry + `src/components/lab-workbench-dialog.tsx` dispatch/mount + `src/lib/workbench-calculator.ts` adapter & MCP example + `src/lib/cap-registry.ts` `SMALL_INPUT_PARSERS` entries + updated hub count pins (`lab-workbench`, `workbench-calculator-mcp`, `sweep180–183`, `whats-new.ts` hub count only) + Playwright E2E spec.

## Track V12-A — Hierarchical Win Ratio, Bayes Factors, Lipid/Detergent CMC & Flip-Flop PK (Batch 80, `272 -> 276` tools)

- **`S2-173` (`win-ratio-hierarchical`, panel):** Unmatched Finkelstein–Schoenfeld / Pocock 2-tier hierarchical win ratio, win odds, net benefit, and Bebu–Lachin U-statistic 95% CI / p-value.
- **`S2-174` (`bayes-factor-proportion`, panel):** Exact Beta-Binomial `BF_10` and 64-point Gauss–Legendre Ly–Verhagen–Wagenmakers Pearson correlation `BF_10` with Jeffreys evidence labels.
- **`D4-110` (`membrane-lipid-cmc`, dialog):** Detergent free monomer / micelle calculator (presets `DDM`, `LMNG`, `CHAPS`, `OG`, `Triton-X100`, `SDS`, `Tween-20`), liposome lamellarity / trapped volume, and thin-film lipid stock recipe.
- **`D4-111` (`bioavailability-flip-flop`, dialog):** Bateman oral PK (`t_max`, `C_max`, `AUC`, `ka = ke` limit), flip-flop absorption kinetics check, and Wagner–Nelson cumulative fraction absorbed profile.

## Track V12-B — Dependent Correlations, Screening NNS/Utility, ChIP-seq & Safety Margins (Batch 81, `276 -> 280` tools)

- **`S2-175` (`steigers-dependent-corr`, panel):** Overlapping Williams / Steiger and non-overlapping Pearson–Filon / Steiger tests for dependent correlation coefficients.
- **`S2-176` (`diagnostic-net-benefit-nnt`, panel):** Screening Number Needed to Screen (NNS) / biopsy burden and threshold clinical utility comparison.
- **`D4-112` (`chromatin-chip-enrichment`, dialog):** ChIP-qPCR `% Input`, fold enrichment over IgG control, and exogenous spike-in normalization scale factors.
- **`D4-113` (`toxicology-margin-ti`, dialog):** Therapeutic Index (`TI`) / Certain Safety Factor (`CSF`), exposure Margin of Safety (`MoS`), and hERG IC50 / free C_max cardiac safety margin.

## Track V12-C — Replicate Bland–Altman, MANOVA Power, Fluorescence QY/Quenching & Biologics Viscosity (Batch 82, `280 -> 284` tools)

- **`S2-177` (`bland-altman-replicates`, panel):** Bland–Altman limits of agreement with repeated measurements per subject (Carstensen/Bland–Altman 1999 within- & between-subject variance components).
- **`S2-178` (`multivariate-power-manova`, panel):** Wilks' Lambda / Pillai's Trace Rao F-approximation and multivariate power / sample-size estimation.
- **`D4-114` (`spectroscopy-circular-fluo`, dialog):** Relative fluorescence quantum yield (`Φ`), Stern–Volmer dynamic/static quenching, and Lakowicz inner-filter correction.
- **`D4-115` (`biologics-formulation-visc`, dialog):** Hagen–Poiseuille syringe glide force, Ross–Minton high-concentration mAb viscosity, and injectable dose volume / needle gauge checker.
