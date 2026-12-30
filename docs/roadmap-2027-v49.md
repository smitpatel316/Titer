# Titer Strategic Roadmap v49 (740 -> 752 Tools, Batches 197-199 — Milestone 750!)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v48.md](roadmap-2027-v48.md).

## Baseline Shipped Through Batch 196 (`7c39c0413`, Titer `2.45.0`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 740 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 151, `Molecular & Wet Lab`: 199, `Clinical & Method Comparison`: 115, `Statistics & Power`: 228, `Publishing & QC`: 47; `399` panels + `341` dialogs).
- **E2E Surface:** 898 Playwright specs, 5,839 assertions, 2,985 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.45.0`):** 21 wiring files per batch (do NOT edit `tests/sweep194/audit-fixes.ts`). Every `ok: true` engine return is wrapped in `finiteOk(...)`.

## Track V49-A — Chord Distance, Ruzicka Similarity, TAPS-seq & Clofazimine PK (Batch 197, `740 -> 744`)

- **`S2-407` (`chord-distance-calc`, panel, `Statistics & Power`):** Orloci (1967) chord distance `sqrt(2*(1 - cos))` on L2-normalized vectors.
- **`S2-408` (`ruzicka-sim-calc`, panel, `Publishing & QC`):** Ruzicka quantitative Jaccard similarity `sum min / sum max`.
- **`D4-344` (`taps-seq-5mc-calc`, dialog, `Molecular & Wet Lab`):** TAPS-seq pyridine borane reduction mix, C>T conversion %, and 5mC spike-in QC.
- **`D4-345` (`clofazimine-pk-dosing`, dialog, `Pharmacology & Assays`):** Clofazimine MDR-TB/leprosy regimens, capsule count, and QTcF gate.

## Track V49-B — Tanimoto Similarity, Czekanowski Index, 5hmC Glc & Cycloserine PK (Batch 198, `744 -> 748`)

- **`S2-409` (`tanimoto-sim-calc`, panel, `Statistics & Power`):** Continuous Tanimoto (extended Jaccard) similarity and distance.
- **`S2-410` (`czekanowski-sim-calc`, panel, `Clinical & Method Comparison`):** Czekanowski quantitative similarity and L1 normalized distance.
- **`D4-346` (`glc-seq-5hmc-calc`, dialog, `Molecular & Wet Lab`):** 5hmC beta-GT glucosylation mix, protection %, and spike-in QC.
- **`D4-347` (`cycloserine-pk-dosing`, dialog, `Pharmacology & Assays`):** Cycloserine 10-15 mg/kg dosing, CrCl renal gate, and peak TDM (20-35 ug/mL).

## Track V49-C — Kempton-Taylor Q, Simberloff Rarefaction SE, DNA 6mA IP & Ethionamide PK (Batch 199, `748 -> 752` — Milestone 750!)

- **`S2-411` (`magurran-alpha-div`, panel, `Statistics & Power`):** Kempton-Taylor interquartile slope Q-statistic from species counts.
- **`S2-412` (`simberloff-rarefaction`, panel, `Clinical & Method Comparison`):** Rarefaction expected richness `E(S_m)` and analytical hypergeometric SE.
- **`D4-348` (`dnam-mod-enrichment`, dialog, `Molecular & Wet Lab`):** DNA 6mA/4mC IP/Input enrichment mix, fold enrichment, and background QC.
- **`D4-349` (`ethionamide-pk-dosing`, dialog, `Pharmacology & Assays`):** Ethionamide 15-20 mg/kg MDR-TB dosing, 250 mg tablet count, and TSH/LFT note.
