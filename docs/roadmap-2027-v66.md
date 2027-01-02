# Titer Roadmap 2027 — v66 (Milestone 1,100 Workbench Tools)

- **Baseline:** Titer `2.58.0` on `main` (`1,088` verified workbench tools: `501` panels + `587` dialogs; Roadmap v65 complete through Batch 257).
- **Target:** `1,100` verified workbench tools (`+12` across 3 atomic, zero-orphan, squash-merged batches of 4 tools each: Batches 258–260 — crossing **1,100 scientific workbench tools**!).
- **Clean-room invariant:** Every engine, UI panel/dialog, MCP adapter, unit test, and Playwright spec is clean-room GPL-3.0-or-later with strict finite-result checks (`finiteOk`), overflow/underflow scaling, explicit enum validation, full UI parameter exposure, visible `<label>` + `aria-label`, and `TableData` export.

## Track V66-A — Batch 258 (`1,088 -> 1,092`)
- **S2-509 `tucker-congruence-phi`** (*Statistics & Power* panel): Tucker's factor congruence coefficient ($\phi$), sign-invariant $|\phi|$, Pearson $r$, and Lorenzo-Seva & ten Berge (2006) similarity band.
- **S2-510 `fowlkes-mallows-index`** (*Clinical & Method Comparison* panel): Fowlkes-Mallows index ($FM$), Rand Index ($RI$), and Hubert-Arabie Adjusted Rand Index ($ARI$) from an $R \times C$ clustering contingency matrix.
- **D4-446 `chia-pet-loop-qc`** (*Molecular & Wet Lab* dialog): ChIA-PET bridge-linker ligation & ChIP mix planner, intra-chromosomal PET / self-ligation ratio QC, and FRiP/duplication gate.
- **D4-447 `meglumine-antimoniate-pk`** (*Pharmacology & Assays* dialog): Meglumine antimoniate (Glucantime, `81 mg SbV/mL`) WHO `20 mg SbV/kg/d` dosing, ECG QTcF/electrolyte hold gate, and pancreas/LFT/renal gate.

## Track V66-B — Batch 259 (`1,092 -> 1,096`)
- **S2-511 `calinski-harabasz-idx`** (*Statistics & Power* panel): Calinski-Harabasz variance ratio criterion ($CH$), between/within sum of squares, and $\eta^2$ across $k \ge 2$ clusters.
- **S2-512 `v-measure-cluster`** (*Clinical & Method Comparison* panel): Rosenberg & Hirschberg (2007) V-Measure ($V_\beta$), homogeneity ($h$), completeness ($c$), and arithmetic NMI from an $R \times C$ contingency matrix.
- **D4-448 `plac-seq-loop-qc`** (*Molecular & Wet Lab* dialog): PLAC-Seq proximity-ligation & ChIP reaction planner, cis-long (>10 kb) enrichment QC, and duplication/dangling-end QC.
- **D4-449 `chloroquine-pk-dosing`** (*Pharmacology & Assays* dialog): Chloroquine base `25 mg/kg` 3-day malaria dosing (base/phosphate salt & tablet conversion), weekly prophylaxis, and QTc/retinal/resistance safety gate.

## Track V66-C — Batch 260 (`1,096 -> 1,100` — Milestone 1,100!)
- **S2-513 `davies-bouldin-index`** (*Statistics & Power* panel): Davies-Bouldin cluster separation index ($DB$) with selectable MAD or RMS intra-cluster scatter plus worst-pair cluster diagnostics.
- **S2-514 `f-beta-precision-recall`** (*Clinical & Method Comparison* panel): Generalized $F_\beta$ score, $F_1$, precision, recall, specificity, binary Fowlkes-Mallows, and Youden's informedness ($J$).
- **D4-450 `capture-c-target-qc`** (*Molecular & Wet Lab* dialog): Capture-C biotinylated oligo hybridization mix planner, viewpoint on-target/cis-trans QC, and duplication/fold-enrichment gate.
- **D4-451 `tafenoquine-pk-dosing`** (*Pharmacology & Assays* dialog): Tafenoquine *P. vivax* radical cure & prophylaxis dosing plus mandatory quantitative G6PD `>= 70%` and pregnancy/psychiatric safety gate.
