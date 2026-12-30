# Titer Strategic Roadmap v41 (644 -> 656 Tools, Batches 173-175)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v40.md](roadmap-2027-v40.md).

## Baseline Shipped Through Batch 172 (`35bb3b43`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 644 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 127, `Molecular & Wet Lab`: 175, `Clinical & Method Comparison`: 99, `Statistics & Power`: 204, `Publishing & QC`: 39; `351` panels + `293` dialogs).
- **E2E Surface:** 802 Playwright specs, 5,479 assertions, 2,691 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.44.0`):** 22 wiring files per batch (incl. `sweep182/183` category counts and `tests/sweep194/audit-fixes.ts`). Every `ok: true` engine return is wrapped in `finiteOk(...)`.

## Track V41-A — Amari α-Divergence, Chao1 Richness, SLAM-seq & Micafungin PK (Batch 173, `644 -> 648`)

- **`S2-359` (`alpha-divergence-discrete`, panel, `Statistics & Power`):** Amari α-divergence `D_α(P‖Q)` with exact KL, reverse-KL, Hellinger², and Pearson χ² special cases plus Bhattacharyya coefficient.
- **`S2-360` (`chao1-richness-estimator`, panel, `Publishing & QC`):** Bias-corrected Chao1 asymptotic richness estimator, singleton/doubleton counts, SE, and sampling completeness %.
- **`D4-296` (`slam-seq-t2c-calc`, dialog, `Molecular & Wet Lab`):** SLAM-seq 4sU labeling dilution, IAA alkylation stoichiometry, and T>C conversion RNA half-life.
- **`D4-297` (`micafungin-pk-dosing`, dialog, `Pharmacology & Assays`):** Micafungin adult/pediatric indication dosing, infusion rate, and AUC₂₄/MIC target check.

## Track V41-B — Rényi Divergence, Morisita–Horn Overlap, Bru-seq & Anidulafungin PK (Batch 174, `648 -> 652`)

- **`S2-361` (`renyi-divergence-discrete`, panel, `Statistics & Power`):** Rényi divergence `D_α(P‖Q)` with KL, Bhattacharyya, and max-divergence limits.
- **`S2-362` (`morisita-horn-overlap`, panel, `Clinical & Method Comparison`):** Morisita–Horn community/repertoire similarity overlap index (0–1) with overlap tier.
- **`D4-298` (`bru-seq-pulse-calc`, dialog, `Molecular & Wet Lab`):** Bru-seq bromouridine pulse mix, anti-BrdU bead capture ratio, and nascent elongation index.
- **`D4-299` (`anidulafungin-pk-dosing`, dialog, `Pharmacology & Assays`):** Anidulafungin loading/maintenance dosing, infusion rate cap (<=1.1 mg/min), and AUC/MIC check.

## Track V41-C — Tsallis Divergence, Good–Turing Coverage, DRIP-seq & Caspofungin PK (Batch 175, `652 -> 656`)

- **`S2-363` (`tsallis-divergence-discrete`, panel, `Statistics & Power`):** Tsallis relative entropy `D_q(P‖Q)` with generalized KL limit and asymmetry index.
- **`S2-364` (`good-turing-coverage`, panel, `Clinical & Method Comparison`):** Good–Turing sample coverage estimator (`1 - f₁/N`), unseen probability mass, and extra sequencing depth guidance.
- **`D4-300` (`drip-seq-rloop-calc`, dialog, `Molecular & Wet Lab`):** DRIP-seq S9.6 IP stoichiometry, RNase H negative-control fold enrichment, and R-loop GC-skew QC.
- **`D4-301` (`caspofungin-pk-dosing`, dialog, `Pharmacology & Assays`):** Caspofungin loading/maintenance dosing, Child–Pugh hepatic adjustment, and BSA pediatric dose check.
