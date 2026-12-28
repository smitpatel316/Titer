# Titer Strategic Roadmap v15 (2029 Continuation — 308 -> 320 Tools)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027.md](roadmap-2027.md) through [roadmap-2027-v14.md](roadmap-2027-v14.md).

## Baseline Shipped Through Batch 88 (`89737989`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 308 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 47, `Molecular & Wet Lab`: 88, `Clinical & Method Comparison`: 37, `Statistics & Power`: 119, `Publishing & QC`: 17; `183` panels + `125` dialogs).
- **Zero-Orphan Wiring Standard (13 files):** Every suite ships atomically with engine + React panel/dialog + strict finite numeric validation (`role="alert"`) + unit pin (`package.json` script & test chain) + `scripts/scoped-gate.mjs` leg + `src/lib/lab-workbench-registry.ts` entry + `src/components/lab-workbench-dialog.tsx` dispatch/mount + `src/lib/workbench-calculator.ts` adapter & MCP example + `src/lib/cap-registry.ts` `SMALL_INPUT_PARSERS` entries + updated hub count pins (`lab-workbench`, `workbench-calculator-mcp`, `sweep180–183`, `whats-new.ts` hub count only) + Playwright E2E spec.

## Track V15-A — Time-Dependent ROC, Mood/Fligner, Sterile Filter Vmax & Pediatric BSA (Batch 89, `308 -> 312` tools)

- **`S2-191` (`time-dependent-roc`, panel):** IPCW time-dependent sensitivity, specificity, `AUC(t_0)`, and optimal Youden cutoff at horizon `t_0` from `(time, event, marker)` survival rows.
- **`S2-192` (`mood-median-fligner`, panel):** Mood's median test across `k >= 2` groups vs grand median plus Fligner–Killeen rank-normal-score homogeneity of scale test.
- **`D4-128` (`sterile-filter-vmax`, dialog):** Bioprocess sterile filtration `V_max` sizing, area safety factor, and Darcy flux / pressure-drop calculation.
- **`D4-129` (`pediatric-bsa-dosing`, dialog):** Mosteller/DuBois BSA oncology dosing, Calvert carboplatin AUC dose, and pediatric maturation clearance scaling.

## Track V15-B — Hosmer–Lemeshow GOF, Xbar-R Control Chart, Sanger Prep & Transdermal Flux (Batch 90, `312 -> 316` tools)

- **`S2-193` (`hosmer-lemeshow-gof`, panel):** Hosmer–Lemeshow decile goodness-of-fit test (`χ^2`, `df`, p-value), calibration slope/intercept, and group observed-vs-expected table.
- **`S2-194` (`control-chart-xbar-r`, panel):** Shewhart `X̄` and `R` subgroup control limits (`A_2`, `D_3`, `D_4`) with Western Electric out-of-control rule flags.
- **`D4-130` (`sanger-sequencing-prep`, dialog):** Template mass + primer pmol premix sizing, BigDye dilution plan, and sequence read length/coverage planning.
- **`D4-131` (`transdermal-fick-flux`, dialog):** Steady-state Fick flux `J_ss`, permeability coefficient `K_p`, Potts–Guy prediction, and lag-time diffusivity.

## Track V15-C — Siegel–Tukey/Ansari, Mantel–Haenszel RR, Cell Sorting Purity & FIH MABEL (Batch 91, `316 -> 320` tools)

- **`S2-195` (`siegel-tukey-ansari`, panel):** Siegel–Tukey and Ansari–Bradley nonparametric two-sample scale/dispersion rank tests.
- **`S2-196` (`mantel-haenszel-rr`, panel):** Stratified `2×2` Mantel–Haenszel common risk ratio & risk difference with Greenland–Robins variance CIs and homogeneity check.
- **`D4-132` (`cell-sorting-purity`, dialog):** FACS sort yield/purity efficiency, Poisson droplet doublet rate, and sort time estimation by flow rate.
- **`D4-133` (`first-in-human-mabel`, dialog):** First-in-human MABEL receptor-occupancy starting dose, NOAEL safety factor check, and PAD/HED comparison table.
