# Titer Strategic Roadmap v51 (764 -> 776 Tools, Batches 203-205 — Milestone 770!)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v50.md](roadmap-2027-v50.md).

## Baseline Shipped Through Batch 202 (`060b1737b`, Titer `2.45.0`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 764 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 157, `Molecular & Wet Lab`: 205, `Clinical & Method Comparison`: 119, `Statistics & Power`: 234, `Publishing & QC`: 49; `411` panels + `353` dialogs).
- **E2E Surface:** 922 Playwright specs, 5,921 assertions, 3,057 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.45.0`):** 21 wiring files per batch (do NOT edit `tests/sweep194/audit-fixes.ts`). Every `ok: true` engine return is wrapped in `finiteOk(...)`.

## Track V51-A — Bray-Curtis Dissimilarity, Sørensen Beta Partition, ChIP-exo & Kanamycin PK (Batch 203, `764 -> 768`)

- **`S2-419` (`bray-curtis-dissim`, panel, `Statistics & Power`):** Bray-Curtis quantitative dissimilarity `sum|a-b| / sum(a+b)`.
- **`S2-420` (`sorensen-beta-turn`, panel, `Publishing & QC`):** Baselga (2010) Sørensen beta diversity partition (total, Simpson turnover, nestedness).
- **`D4-356` (`chip-exo-peak-calc`, dialog, `Molecular & Wet Lab`):** ChIP-exo lambda-exonuclease digest mix, footprint peak ratio, and background QC.
- **`D4-357` (`kanamycin-tb-pk-dosing`, dialog, `Pharmacology & Assays`):** Kanamycin 15 mg/kg MDR-TB IM/IV dosing, CrCl interval adjustment, and peak TDM / ototoxicity gate.

## Track V51-B — Dice Distance, Gower Distance, DamID-seq & PAS PK (Batch 204, `768 -> 772` — Milestone 770!)

- **`S2-421` (`dice-distance-calc`, panel, `Statistics & Power`):** Dice presence-absence distance `(b+c)/(2a+b+c)` and similarity.
- **`S2-422` (`gowers-distance-calc`, panel, `Clinical & Method Comparison`):** Gower range-normalized dissimilarity across quantitative features.
- **`D4-358` (`damid-seq-enrich-calc`, dialog, `Molecular & Wet Lab`):** DamID DpnI/DpnII digest mix, Dam/Dam-only log2 ratio, and GATC coverage QC.
- **`D4-359` (`pas-tb-pk-dosing`, dialog, `Pharmacology & Assays`):** p-Aminosalicylic acid (PAS) 4 g packet dosing, CrCl caution, and TSH/GI tolerance gate.

## Track V51-C — Rogers-Tanimoto, Russell-Rao, MNase-seq & Moxifloxacin TB PK (Batch 205, `772 -> 776`)

- **`S2-423` (`rogers-tanimoto-sim`, panel, `Statistics & Power`):** Rogers-Tanimoto binary matching similarity `(a+d)/(a+d+2(b+c))`.
- **`S2-424` (`russel-rao-sim`, panel, `Clinical & Method Comparison`):** Russell-Rao joint-presence similarity `a/(a+b+c+d)`.
- **`D4-360` (`mnase-seq-nuc-calc`, dialog, `Molecular & Wet Lab`):** MNase nucleosome digestion mix, mononucleosome fraction %, and 147 bp fragment QC.
- **`D4-361` (`moxifloxacin-tb-pk-dosing`, dialog, `Pharmacology & Assays`):** Moxifloxacin 400-800 mg MDR-TB dosing, fAUC/MIC target, and QTcF hold gate.
