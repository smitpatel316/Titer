# Titer Strategic Roadmap v42 (656 -> 668 Tools, Batches 176-178)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v41.md](roadmap-2027-v41.md).

## Baseline Shipped Through Batch 175 (`9182eb22`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 656 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 130, `Molecular & Wet Lab`: 178, `Clinical & Method Comparison`: 101, `Statistics & Power`: 207, `Publishing & QC`: 40; `357` panels + `299` dialogs).
- **E2E Surface:** 814 Playwright specs, 5,533 assertions, 2,727 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.44.0`):** 22 wiring files per batch (incl. `sweep182/183` category counts and `tests/sweep194/audit-fixes.ts`). Every `ok: true` engine return is wrapped in `finiteOk(...)`.

## Track V42-A — Berger–Parker, Canberra Distance, MeDIP-seq & TMP-SMX PK (Batch 176, `656 -> 660`)

- **`S2-365` (`berger-parker-dominance`, panel, `Statistics & Power`):** Berger–Parker dominance `d = N_max/N`, reciprocal `1/d`, top share %, and tier.
- **`S2-366` (`canberra-distance-calc`, panel, `Clinical & Method Comparison`):** Canberra distance skipping `0/0` pairs plus Adkins normalized distance.
- **`D4-302` (`medip-seq-ip-calc`, dialog, `Molecular & Wet Lab`):** MeDIP-seq antibody mix, methylated/unmethylated spike specificity, and adapter molarity.
- **`D4-303` (`trimethoprim-smx-pk`, dialog, `Pharmacology & Assays`):** TMP-SMX weight-based dosing (PJP/SSTI), CrCl renal band, and DS/SS tablet count.

## Track V42-B — Pielou Evenness, Cosine Similarity, hMeDIP-seq & Metronidazole PK (Batch 177, `660 -> 664`)

- **`S2-367` (`pielou-evenness-calc`, panel, `Statistics & Power`):** Pielou evenness `J' = H'/ln(S)`, Shannon `H'`, and effective species `exp(H')`.
- **`S2-368` (`cosine-similarity-calc`, panel, `Publishing & QC`):** Scale-safe cosine similarity, cosine distance, and angular distance.
- **`D4-304` (`hmedip-seq-5hmc-calc`, dialog, `Molecular & Wet Lab`):** hMeDIP-seq 5hmC antibody mix, 5hmC/5mC cross-reactivity ratio, and shearing dilution.
- **`D4-305` (`metronidazole-pk-dosing`, dialog, `Pharmacology & Assays`):** Metronidazole regimen (anaerobic/C. diff/hepatic C), infusion rate, and AUC/MIC check.

## Track V42-C — Margalef/Menhinick, Sørensen–Dice, EM-seq & Doxycycline PK (Batch 178, `664 -> 668`)

- **`S2-369` (`margalef-menhinick-richness`, panel, `Statistics & Power`):** Margalef `(S-1)/ln(N)` and Menhinick `S/sqrt(N)` richness indices.
- **`S2-370` (`sorensen-dice-overlap`, panel, `Clinical & Method Comparison`):** Quantitative and binary Sørensen–Dice overlap indices.
- **`D4-306` (`em-seq-conversion-calc`, dialog, `Molecular & Wet Lab`):** EM-seq master mix, lambda unmethylated conversion QC, and pUC19 protection QC.
- **`D4-307` (`doxycycline-pk-dosing`, dialog, `Pharmacology & Assays`):** Doxycycline adult/pediatric dosing, IV concentration phlebitis check, and fAUC/MIC check.
