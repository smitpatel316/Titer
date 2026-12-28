# Titer Strategic Roadmap v10 (2029 Continuation)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027.md](roadmap-2027.md) through [roadmap-2027-v9.md](roadmap-2027-v9.md).

## Baseline Shipped Through Batch 73 (`5b450763`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 248 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 32, `Molecular & Wet Lab`: 73, `Clinical & Method Comparison`: 26, `Statistics & Power`: 105, `Publishing & QC`: 12; `153` panels + `95` dialogs).
- **Zero-Orphan Wiring Standard (13 files):** Every suite ships atomically with engine + React panel/dialog + strict finite numeric validation (`role="alert"`) + unit pin (`package.json` script & test chain) + `scripts/scoped-gate.mjs` leg + `src/lib/lab-workbench-registry.ts` entry + `src/components/lab-workbench-dialog.tsx` dispatch/mount + `src/lib/workbench-calculator.ts` adapter & MCP example + `src/lib/cap-registry.ts` `SMALL_INPUT_PARSERS` entries + updated hub count pins (`lab-workbench`, `workbench-calculator-mcp`, `sweep180–183`, `whats-new.ts` hub count only) + Playwright E2E spec.

## Track V10-A — Bayesian Fagan Chain, Normality Battery, Enzyme Inhibition & RNA-seq (Batch 74, `248 -> 252` tools)

- **`S2-161` (`bayesian-diagnostic-fagan`, panel):** Sequential Bayesian likelihood-ratio (Fagan nomogram) post-test probability chain across 1–10 diagnostic tests.
- **`S2-162` (`anderson-darling-normality`, panel):** Omnibus normality battery combining Stephens Anderson–Darling (`A*²`), Jarque–Bera (`JB`), and D'Agostino–Pearson (`K²`).
- **`D4-98` (`michaelis-inhibition-types`, dialog):** Apparent `Km/Vmax` across competitive/uncompetitive/noncompetitive/mixed inhibition, Dixon `Ki` intersection, and mixed velocity/inhibition.
- **`D4-99` (`rna-seq-tpm-fpkm`, dialog):** Gene-level TPM/FPKM/CPM normalization, DESeq2 median-of-ratios size factors, and sequencing read-depth CV targeting.

## Track V10-B — Hodges–Lehmann CI, Precision/Type S&M, FDA HED & Gradient Centrifugation (Batch 75, `252 -> 256` tools)

- **`S2-163` (`mann-whitney-hodges-ci`, panel):** Tie-corrected Mann–Whitney `U`, exact Hodges–Lehmann shift + Moses CI, rank-biserial correlation, and Vargha–Delaney `A12`.
- **`S2-164` (`cohen-d-power-precision`, panel):** CI-width precision sample size (mean `t`-df, Wilson proportion) and Gelman–Carlin Type S sign / Type M exaggeration ratios.
- **`D4-100` (`allometric-dose-hed`, dialog):** FDA 2005 species `Km` HED/MRSD scaling, Mosteller/Du Bois BSA dosing, and MABEL receptor-occupancy starting dose.
- **`D4-101` (`centrifuge-sucrose-gradient`, dialog):** Sucrose 20 °C density/molarity/RI, CsCl density from refractive index, and rotor `k`-factor run-time scaling.

## Track V10-C — Stuart–Maxwell, Recalibration/ECE, Crystallography & Schild/Black–Leff (Batch 76, `256 -> 260` tools)

- **`S2-165` (`mcnemar-stuart-maxwell`, panel):** `k×k` Stuart–Maxwell & Bhapkar marginal homogeneity tests plus exact 2×2 McNemar mid-p.
- **`S2-166` (`brier-net-benefit-dca`, panel):** Brier score / IPA, Newton–Raphson logistic recalibration intercept & slope, and quantile-binned ECE.
- **`D4-102` (`crystallography-matthews`, dialog):** Matthews coefficient (`V_M`) & solvent content, Bragg `d`-spacing resolution, and cryo-EM grid particle density.
- **`D4-103` (`radioligand-cheng-ki`, dialog):** Schild `pA2` regression, Leff–Dougall functional `Kb`, and Black–Leff operational agonist response model.
