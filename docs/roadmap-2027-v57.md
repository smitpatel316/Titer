# Titer Strategic Roadmap v57 (980 -> 992 Tools, Batches 231-233)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v56.md](roadmap-2027-v56.md).

## Baseline Shipped Through Batch 230 (`92286cef8`, Titer `2.58.0`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 980 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 211, `Molecular & Wet Lab`: 259, `Clinical & Method Comparison`: 167, `Statistics & Power`: 288, `Publishing & QC`: 55; `447` panels + `533` dialogs).
- **E2E Surface:** 1,138 Playwright specs, 6,784 assertions, 3,750 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.58.0`):** 32 wiring files per batch (keeping `src/lib/whats-new.ts` historical entries untouched). Every `ok: true` engine return is wrapped in `finiteOk(...)`; every input carries a visible `<label>` and `aria-label`; new Playwright specs import `{ expect, test } from "./fixtures"`.

## Track V57-A — Binary Hamming Distance, Holley-Guilford G, hiCLIP QC & Atovaquone PK (Batch 231, `980 -> 984`)

- **`S2-455` (`hamming-binary-dist`, panel, `Statistics & Power`):** Normalized binary Hamming distance `(b+c)/(a+b+c+d)` and mismatch count.
- **`S2-456` (`holley-guilford-g`, panel, `Publishing & QC`):** Holley-Guilford G agreement index `((a+d)-(b+c))/(a+b+c+d)`.
- **`D4-392` (`hiclip-rna-qc`, dialog, `Molecular & Wet Lab`):** hiCLIP RBP-duplex linker ligation mix, hybrid chimeric read % QC, and UV crosslink enrichment QC.
- **`D4-393` (`atovaquone-pk-dosing`, dialog, `Pharmacology & Assays`):** Atovaquone PCP/babesiosis suspension dosing, high-fat meal check, and rifampin/LFT DDI gate.

## Track V57-B — Scott's Pi, Bennett's S-Score, BLESS DSB QC & Pyrimethamine PK (Batch 232, `984 -> 988`)

- **`S2-457` (`scott-pi-binary`, panel, `Statistics & Power`):** Scott's Pi inter-rater agreement for 2x2 binary ratings.
- **`S2-458` (`bennett-s-agreement`, panel, `Clinical & Method Comparison`):** Bennett, Alpert & Goldstein k-category S-score `(k*P_o - 1)/(k - 1)`.
- **`D4-394` (`bless-dsb-qc`, dialog, `Molecular & Wet Lab`):** BLESS DNA DSB blunting/linker mix, streptavidin capture fold QC, and DSB SNR QC.
- **`D4-395` (`pyrimethamine-pk-dosing`, dialog, `Pharmacology & Assays`):** Pyrimethamine weight-tiered toxoplasmosis dosing, leucovorin pairing check, and CBC cytopenia gate.

## Track V57-C — Stiles Association, Tarwid Co-occurrence, GUIDE-seq QC & Dapsone PK (Batch 233, `988 -> 992`)

- **`S2-459` (`stiles-assoc-index`, panel, `Statistics & Power`):** Stiles (1961) Yates-corrected log10 binary association index.
- **`S2-460` (`tarwid-binary-assoc`, panel, `Clinical & Method Comparison`):** Tarwid (1960) normalized co-occurrence association from 2x2 counts.
- **`D4-396` (`guide-seq-offtarget-qc`, dialog, `Molecular & Wet Lab`):** GUIDE-seq dsODN tag integration mix, on-target integration % QC, and off-target specificity QC.
- **`D4-397` (`dapsone-pk-dosing`, dialog, `Pharmacology & Assays`):** Dapsone PCP dosing, G6PD screening gate, and methemoglobinemia/hemolysis safety gate.
