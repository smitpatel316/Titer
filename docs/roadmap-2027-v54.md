# Titer Strategic Roadmap v54 (800 -> 812 Tools, Batches 212-214)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v53.md](roadmap-2027-v53.md).

## Baseline Shipped Through Batch 211 (`5999aa2ed`, Titer `2.46.0` — Milestone 800!)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 800 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 166, `Molecular & Wet Lab`: 214, `Clinical & Method Comparison`: 125, `Statistics & Power`: 243, `Publishing & QC`: 52; `429` panels + `371` dialogs).
- **E2E Surface:** 958 Playwright specs, 6,047 assertions, 3,171 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.46.0`):** 21 wiring files per batch (do NOT edit `tests/sweep194/audit-fixes.ts`, `tests/sweep195/wiring.ts`, `tests/sweep196/wiring.ts`, or `tests/sweep197/audit-fixes.ts`). Every `ok: true` engine return is wrapped in `finiteOk(...)`; new Playwright specs import `{ expect, test } from "./fixtures"`.

## Track V54-A — Simpson Beta-Diversity, Anderberg Dissimilarity, GRO-seq QC & Rifampin PK (Batch 212, `800 -> 804`)

- **`S2-437` (`simpson-beta-div`, panel, `Statistics & Power`):** Baselga additive partitioning — Simpson turnover `min(b,c)/(a+min(b,c))`, Sørensen total, and nestedness-resultant dissimilarity.
- **`S2-438` (`anderberg-dissim`, panel, `Publishing & QC`):** Anderberg (Sokal-Sneath-1) binary similarity `a/(a+2(b+c))` and dissimilarity.
- **`D4-374` (`gro-seq-runon-qc`, dialog, `Molecular & Wet Lab`):** GRO-seq Br-UTP run-on mix, anti-BrdU fold-enrichment QC, and strand specificity QC.
- **`D4-375` (`rifampin-tb-pk-dosing`, dialog, `Pharmacology & Assays`):** Rifampin 10 mg/kg / high-dose TB dosing, 2h peak TDM (8-24 µg/mL), and CYP3A4/2C9 DDI gate.

## Track V54-B — Forbes Association, Sokal-Sneath-4, TT-seq Labeling QC & Streptomycin PK (Batch 213, `804 -> 808`)

- **`S2-439` (`forbes-assoc-index`, panel, `Statistics & Power`):** Forbes association coefficient `N*a/((a+b)(a+c))` and log2 enrichment.
- **`S2-440` (`sokal-sneath4-sim`, panel, `Clinical & Method Comparison`):** Sokal-Sneath-4 conditional probability similarity `0.25*(a/(a+b)+a/(a+c)+d/(b+d)+d/(c+d))` and distance.
- **`D4-376` (`tt-seq-labeling-qc`, dialog, `Molecular & Wet Lab`):** TT-seq 4sU pulse-labeling mix, biotin-HPDP capture efficiency %, and intron/exon nascent enrichment QC.
- **`D4-377` (`streptomycin-tb-pk-dosing`, dialog, `Pharmacology & Assays`):** Streptomycin 15 mg/kg TB dosing, CrCl renal interval gate, and trough/ototoxicity gate.

## Track V54-C — Michael Association, Cole C7, NET-seq Pol II QC & Amikacin NTM PK (Batch 214, `808 -> 812`)

- **`S2-441` (`michael-binary-sim`, panel, `Statistics & Power`):** Michael's binary association `4*(ad-bc)/((a+d)^2+(b+c)^2)`.
- **`S2-442` (`cole-assoc-index`, panel, `Clinical & Method Comparison`):** Cole's C7 interspecific association coefficient from 2x2 counts.
- **`D4-378` (`net-seq-pol2-qc`, dialog, `Molecular & Wet Lab`):** NET-seq chromatin Pol II IP mix, 3'-linker ligation ratio, and nascent splicing QC.
- **`D4-379` (`amikacin-ntm-pk-dosing`, dialog, `Pharmacology & Assays`):** Amikacin NTM 15 mg/kg daily / 25 mg/kg TIW dosing, peak/trough TDM gate, and audiometry/renal safety gate.
