# Titer Strategic Roadmap v48 (728 -> 740 Tools, Batches 194-196)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v47.md](roadmap-2027-v47.md).

## Baseline Shipped Through Batch 193 (`2de1d2fe3`, Titer `2.45.0`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 728 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 148, `Molecular & Wet Lab`: 196, `Clinical & Method Comparison`: 113, `Statistics & Power`: 225, `Publishing & QC`: 46; `393` panels + `335` dialogs).
- **E2E Surface:** 886 Playwright specs, 5,803 assertions, 2,949 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.45.0`):** 21 wiring files per batch (do NOT edit `tests/sweep194/audit-fixes.ts`). Every `ok: true` engine return is wrapped in `finiteOk(...)`.

## Track V48-A — Cody Beta, Pianka Niche Overlap, m6Am-seq & Bedaquiline PK (Batch 194, `728 -> 732`)

- **`S2-401` (`cody-beta-turn`, panel, `Statistics & Power`):** Cody (1975) beta turnover `beta_C = (g + l)/2` from species gains and losses.
- **`S2-402` (`pianka-niche-overlap`, panel, `Publishing & QC`):** Pianka (1973) symmetric niche overlap `O_{jk}` from two abundance vectors.
- **`D4-338` (`m6am-seq-calc`, dialog, `Molecular & Wet Lab`):** m6Am-seq FTO demethylation mix, cap-proximal ratio, and FTO/mock delta QC.
- **`D4-339` (`bedaquiline-pk-dosing`, dialog, `Pharmacology & Assays`):** Bedaquiline MDR-TB loading/maintenance regimen, 100 mg tablet count, and QTcF gate.

## Track V48-B — Schoener Overlap, Renkonen Similarity, f5C-seq & Delamanid PK (Batch 195, `732 -> 736`)

- **`S2-403` (`schoener-niche-overlap`, panel, `Statistics & Power`):** Schoener (1968) niche overlap `D = 1 - 0.5 sum |p_ij - p_ik|`.
- **`S2-404` (`renkonen-percent-sim`, panel, `Clinical & Method Comparison`):** Renkonen (1938) percentage similarity `100 * sum min(p_ij, p_ik)`.
- **`D4-340` (`f5c-seq-red-calc`, dialog, `Molecular & Wet Lab`):** f5C-seq redBS reduction mix, C>T conversion %, and spike-in QC.
- **`D4-341` (`delamanid-pk-dosing`, dialog, `Pharmacology & Assays`):** Delamanid MDR-TB adult/pediatric dosing, tablet count, and albumin warning gate.

## Track V48-C — Steinhaus Similarity, Patten Evenness, 5fU-seq & Pretomanid PK (Batch 196, `736 -> 740`)

- **`S2-405` (`steinhaus-sim-calc`, panel, `Statistics & Power`):** Steinhaus/Motyka quantitative similarity `2 sum min(x, y)/(sum x + sum y)`.
- **`S2-406` (`patten-evenness-calc`, panel, `Clinical & Method Comparison`):** Patten (1962) redundancy `R` and evenness `1 - R` from integer counts.
- **`D4-342` (`f5u-seq-calc`, dialog, `Molecular & Wet Lab`):** 5fU chemical labeling mix, enrichment ratio, and background QC.
- **`D4-343` (`pretomanid-pk-dosing`, dialog, `Pharmacology & Assays`):** Pretomanid BPaL/BPaLM 200 mg daily regimen, tablet count, and hepatotoxicity gate.
