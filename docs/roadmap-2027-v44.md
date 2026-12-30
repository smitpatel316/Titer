# Titer Strategic Roadmap v44 (680 -> 692 Tools, Batches 182-184)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v43.md](roadmap-2027-v43.md).

## Baseline Shipped Through Batch 181 (`1a126fd6`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 680 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 136, `Molecular & Wet Lab`: 184, `Clinical & Method Comparison`: 105, `Statistics & Power`: 213, `Publishing & QC`: 42; `369` panels + `311` dialogs).
- **E2E Surface:** 838 Playwright specs, 5,641 assertions, 2,799 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.44.0`):** 22 wiring files per batch (incl. `sweep182/183` category counts and `tests/sweep194/audit-fixes.ts`). Every `ok: true` engine return is wrapped in `finiteOk(...)`.

## Track V44-A — Brillouin Diversity, Heip/Buzas Evenness, TAB-seq & Minocycline PK (Batch 182, `680 -> 684`)

- **`S2-377` (`brillouin-diversity-calc`, panel, `Statistics & Power`):** Exact Brillouin index `HB`, `HB_max`, and Brillouin evenness from integer counts.
- **`S2-378` (`heip-evenness-calc`, panel, `Publishing & QC`):** Heip `(exp(H')-1)/(S-1)` and Buzas–Gibson `exp(H')/S` evenness indices.
- **`D4-314` (`tab-seq-5hmc-calc`, dialog, `Molecular & Wet Lab`):** TAB-seq β-GT glycosylation mix, TET1 oxidation mix, and 5hmC protection QC.
- **`D4-315` (`minocycline-pk-dosing`, dialog, `Pharmacology & Assays`):** Minocycline standard/high-dose regimens, IV dilution/rate, and fAUC/MIC check.

## Track V44-B — McIntosh Diversity, Camargo Evenness, PAR-CLIP & Fidaxomicin PK (Batch 183, `684 -> 688`)

- **`S2-379` (`mcintosh-diversity-calc`, panel, `Statistics & Power`):** McIntosh dominance `D_Mc` and evenness `E_Mc` from taxon counts.
- **`S2-380` (`camargo-evenness-calc`, panel, `Clinical & Method Comparison`):** Camargo pairwise evenness `E'` from taxon abundances.
- **`D4-316` (`par-clip-t2c-calc`, dialog, `Molecular & Wet Lab`):** PAR-CLIP 4sU pulse mix, 365 nm UV crosslink dose, and T>C conversion QC.
- **`D4-317` (`fidaxomicin-pk-dosing`, dialog, `Pharmacology & Assays`):** Fidaxomicin standard/extended-pulsed C. diff regimen, tablet count, and fecal/MIC ratio.

## Track V44-C — Hurlbert Rarefaction, Jackknife1 Richness, eCLIP & Nitrofurantoin PK (Batch 184, `688 -> 692`)

- **`S2-381` (`rarefaction-expected-richness`, panel, `Statistics & Power`):** Log-gamma Hurlbert rarefaction expected richness `E(S_m)` at subsample depth `m`.
- **`S2-382` (`jackknife1-richness-est`, panel, `Clinical & Method Comparison`):** First-order Jackknife richness estimator `S_obs + f1*(k-1)/k`.
- **`D4-318` (`eclip-seq-input-calc`, dialog, `Molecular & Wet Lab`):** eCLIP 254 nm UV dose, size-matched input split, and IP/SMInput fold enrichment.
- **`D4-319` (`nitrofurantoin-renal-pk`, dialog, `Pharmacology & Assays`):** Nitrofurantoin regimen, CrCl >=30 renal safety gate, and urine concentration/MIC check.
