# Titer Roadmap v65 — Information-Theoretic & Regression Effect Sizes, 3D Chromatin Profiling QC & Tropical Medicine PK (1,076 -> 1,088)

Executed in 3 atomic batches of 4 fully wired workbench tools (2 panels + 2 dialogs per batch; zero-orphan across hub, dialog/panel, MCP adapter/examples, cap-registry, unit tests, wiring/sweep pins, and Playwright UI specs). Clean-room only.

## Track V65-A — Batch 255 (1,076 -> 1,080 tools)
- `S2-503` `theil-u-uncertainty` (panel, Statistics & Power): Theil's uncertainty coefficients `U(Y|X)`, `U(X|Y)`, symmetric `U`, and mutual information `I(X;Y)` for `R x C` contingency tables.
- `S2-504` `cohen-f-anova-effect` (panel, Clinical & Method Comparison): Cohen's `f` and `f^2` ANOVA/regression effect-size converter from partial `eta^2` or `F(df1, df2)`.
- `D4-440` `cut-run-chromatin-qc` (dialog, Molecular & Wet Lab): CUT&RUN pAG-MNase digestion mix planner, TF/nucleosome fragment-size & FRiP QC, and heterologous spike-in calibration QC.
- `D4-441` `artemether-lumefantrine-pk-dosing` (dialog, Pharmacology & Assays): Artemether-lumefantrine WHO 6-dose weight-band malaria schedule, fatty-meal/emesis gate, and QTc/CYP3A4-inducer gate.

## Track V65-B — Batch 256 (1,080 -> 1,084 tools)
- `S2-505` `goodman-kruskal-tau-nom` (panel, Statistics & Power): Goodman & Kruskal (1954) `tau` proportional-reduction-in-error nominal association and Margolin-Light test statistic.
- `S2-506` `rosemberg-failsafe-n` (panel, Clinical & Method Comparison): Rosenberg (2005) inverse-variance weighted fail-safe `N_+` for fixed-effects meta-analysis.
- `D4-442` `micro-c-chromatin-qc` (dialog, Molecular & Wet Lab): Micro-C dual-crosslinking & MNase planner, cis-long/trans contact QC, and dinucleosome ligation/duplication QC.
- `D4-443` `stibogluconate-pk-dosing` (dialog, Pharmacology & Assays): Sodium stibogluconate (`20 mg SbV/kg/d`) leishmaniasis dosing, ECG QTc/T-wave hold gate, and pancreatitis/hepatic gate.

## Track V65-C — Batch 257 (1,084 -> 1,088 tools)
- `S2-507` `minkowski-lp-dist` (panel, Statistics & Power): Overflow-safe Minkowski `L_p` metric alongside Manhattan (`L_1`), Euclidean (`L_2`), and Chebyshev (`L_inf`) limits.
- `S2-508` `cohen-f2-local-reg` (panel, Clinical & Method Comparison): Cohen's local `f^2`, partial `R^2`, and incremental `F` for hierarchical multiple regression blocks.
- `D4-444` `hi-chip-loop-qc` (dialog, Molecular & Wet Lab): HiChIP proximity-ligation & ChIP mix planner, long-range cis/FRiP enrichment QC, and biotin-pulldown artifact QC.
- `D4-445` `melarsoprol-pk-dosing` (dialog, Pharmacology & Assays): Melarsoprol 10-day `2.2 mg/kg/d` stage-2 *T. b. rhodesiense* dosing, prednisolone prophylaxis schedule, and encephalopathy/extravasation gate.
