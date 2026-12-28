# Titer Strategic Roadmap v18 (2029 Continuation — 344 -> 356 Tools, Batch 100 & 100 Wet-Lab Tools)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027.md](roadmap-2027.md) through [roadmap-2027-v17.md](roadmap-2027-v17.md).

## Baseline Shipped Through Batch 97 (`3afcb551`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 344 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 56, `Molecular & Wet Lab`: 97, `Clinical & Method Comparison`: 41, `Statistics & Power`: 129, `Publishing & QC`: 21; **201 panels** + 143 dialogs).
- **E2E Surface:** 502 Playwright specs, 4,197 assertions, 1,749 test files, 0 failures.
- **Zero-Orphan Wiring Standard (13 files):** Every suite ships atomically with engine + React panel/dialog + strict finite numeric validation (`role="alert"`) + unit pin (`package.json` script & test chain) + `scripts/scoped-gate.mjs` leg + `src/lib/lab-workbench-registry.ts` entry + `src/components/lab-workbench-dialog.tsx` dispatch/mount + `src/lib/workbench-calculator.ts` adapter & MCP example + `src/lib/cap-registry.ts` `SMALL_INPUT_PARSERS` entries + updated hub count pins (`lab-workbench`, `workbench-calculator-mcp`, `sweep180–183`, `whats-new.ts` hub count only) + Playwright E2E spec.

## Track V18-A — Lin's CCC, Cramér–von Mises/Kuiper, NHS Biotinylation & Target Engagement RO (Batch 98, `344 -> 348` tools)

- **`S2-209` (`lin-concordance-ccc`, panel):** Lin's concordance correlation coefficient `ρ_c = r · C_b`, precision `r`, accuracy `C_b`, location/scale shifts `u, v`, Fisher-z 95% CI, and McBride agreement rating.
- **`S2-210` (`cramer-von-mises-ks`, panel):** Two-sample Cramér–von Mises `T` / `ω²` and Kuiper `V = D⁺ + D⁻` distribution tests with asymptotic p-values.
- **`D4-146` (`biotinylation-nhs-labeling`, dialog):** NHS-ester molar excess reagent sizing, HABA/avidin biotin DOL, and fluorescent dye DOL at A280/Amax.
- **`D4-147` (`target-engagement-ro-pk`, dialog):** Free-drug receptor occupancy (`C_u / (C_u + K_d)`), target `C_avg` for desired RO, and biomarker `I_max` inhibition shift.

## Track V18-B — Alpha Diversity, CLSI EP12, Lentivirus MOI & Henderson–Hasselbalch Solubility (Batch 99, `348 -> 352` tools)

- **`S2-211` (`shannon-simpson-diversity`, panel):** Ecological/microbiome alpha diversity: Shannon `H'`, Pielou `J'`, Simpson `1 - D`, Inverse Simpson `1/D`, Chao1 richness, and effective species `exp(H')`.
- **`S2-212` (`clsi-ep12-qualitative`, panel):** CLSI EP12 qualitative agreement: PPA, NPA, OPA with Wilson 95% CIs, Cohen's `κ`, and McNemar exact/CC p-value.
- **`D4-148` (`lentivirus-transduction-moi`, dialog):** Lentiviral volume sizing from MOI/TU, Poisson single-copy VCN fraction, and puromycin kill-curve/split planning.
- **`D4-149` (`pka-henderson-solubility`, dialog):** Henderson–Hasselbalch pH-dependent solubility, BCS dose number `D_o`, and salt-screen `pH_max`.

## Track V18-C — Medcouple Skewness, Trim-and-Fill, Cryo-EM Grids & PK Steady-State Accumulation (Batch 100, `352 -> 356` tools — **100 Wet-Lab Tools!**)

- **`S2-213` (`bowley-medcouple-skew`, panel):** Robust Hubert–Vandervieren Medcouple `MC`, Bowley quartile skewness, and skewness-adjusted boxplot outlier fences.
- **`S2-214` (`begg-mazumdar-trimfill`, panel):** Duval–Tweedie Trim-and-Fill (`L_0` / `R_0` missing `k_0`, mirror-imputed studies, original vs adjusted pooled effect + 95% CI).
- **`D4-150` (`cryoem-grid-blotting`, dialog):** Cryo-EM particle surface density in vitreous ice, total electron dose exposure (`e⁻/Å²`), and CTF Nyquist pixel sizing.
- **`D4-151` (`pk-accumulation-ss-index`, dialog):** Steady-state accumulation index `R_ss`, peak-to-trough fluctuation swing, and washout half-lives to threshold.