# Titer Strategic Roadmap v50 (752 -> 764 Tools, Batches 200-202 — Milestone 760!)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v49.md](roadmap-2027-v49.md).

## Baseline Shipped Through Batch 199 (`1102190f3`, Titer `2.45.0`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 752 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 154, `Molecular & Wet Lab`: 202, `Clinical & Method Comparison`: 117, `Statistics & Power`: 231, `Publishing & QC`: 48; `405` panels + `347` dialogs).
- **E2E Surface:** 910 Playwright specs, 5,879 assertions, 3,021 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.45.0`):** 21 wiring files per batch (do NOT edit `tests/sweep194/audit-fixes.ts`). Every `ok: true` engine return is wrapped in `finiteOk(...)`.

## Track V50-A — Rao Quadratic Entropy, Jaccard Beta Partition, Bisulfite QC & Prothionamide PK (Batch 200, `752 -> 756`)

- **`S2-413` (`rao-quadratic-entropy`, panel, `Statistics & Power`):** Rao's quadratic entropy `Q = sum_{i,j} d_{ij} p_i p_j` from abundances and optional symmetric distance matrix.
- **`S2-414` (`jaccard-beta-turn`, panel, `Publishing & QC`):** Baselga (2012) Jaccard beta diversity partition (total, turnover, nestedness).
- **`D4-350` (`bis-seq-methyl-qc`, dialog, `Molecular & Wet Lab`):** Bisulfite-seq conversion mix, unmethylated lambda C>T conversion %, and CpG methylation QC.
- **`D4-351` (`prothionamide-pk-dosing`, dialog, `Pharmacology & Assays`):** Prothionamide 15-20 mg/kg MDR-TB dosing, 250 mg tablet course, and GI/LFT/TSH gate.

## Track V50-B — Horn Overlap, Soergel Distance, 5hmC Pull-Down & Terizidone PK (Batch 201, `756 -> 760` — Milestone 760!)

- **`S2-415` (`horn-overlap-index`, panel, `Statistics & Power`):** Horn (1966) information-theoretic overlap index `R_0` between two community vectors.
- **`S2-416` (`soergel-distance-calc`, panel, `Clinical & Method Comparison`):** Soergel quantitative distance `sum |a_i - b_i| / sum max(a_i, b_i)`.
- **`D4-352` (`dip-seq-5hmc-calc`, dialog, `Molecular & Wet Lab`):** 5hmC pull-down/labeling mix, enrichment ratio, and background QC.
- **`D4-353` (`terizidone-pk-dosing`, dialog, `Pharmacology & Assays`):** Terizidone 10-15 mg/kg MDR-TB dosing, CrCl renal gate, and peak TDM.

## Track V50-C — Kulczynski Dissimilarity, Mountford Similarity, SMF-seq & Capreomycin PK (Batch 202, `760 -> 764`)

- **`S2-417` (`kulczynski-dist-calc`, panel, `Statistics & Power`):** Quantitative Kulczynski dissimilarity `1 - 0.5*(sum min/sum A + sum min/sum B)`.
- **`S2-418` (`mountford-sim-calc`, panel, `Clinical & Method Comparison`):** Mountford (1962) similarity solved numerically from species counts `(a, b, j)`.
- **`D4-354` (`smf-seq-footprint-calc`, dialog, `Molecular & Wet Lab`):** Single-molecule footprinting methyltransferase mix, GpC/CpG methylation %, and co-occupancy QC.
- **`D4-355` (`capreomycin-pk-dosing`, dialog, `Pharmacology & Assays`):** Capreomycin 15 mg/kg IM/IV dosing, CrCl interval adjustment, and K+/auditory safety gate.
