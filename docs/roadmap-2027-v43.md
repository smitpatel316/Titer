# Titer Strategic Roadmap v43 (668 -> 680 Tools, Batches 179-181)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v42.md](roadmap-2027-v42.md).

## Baseline Shipped Through Batch 178 (`fb10c4226`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 668 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 133, `Molecular & Wet Lab`: 181, `Clinical & Method Comparison`: 103, `Statistics & Power`: 210, `Publishing & QC`: 41; `363` panels + `305` dialogs).
- **E2E Surface:** 826 Playwright specs, 5,587 assertions, 2,763 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.44.0`):** 22 wiring files per batch (incl. `sweep182/183` category counts and `tests/sweep194/audit-fixes.ts`). Every `ok: true` engine return is wrapped in `finiteOk(...)`.

## Track V43-A — Gini–Simpson, Chebyshev Distance, oxBS-seq & Clindamycin PK (Batch 179, `668 -> 672`)

- **`S2-371` (`gini-simpson-index`, panel, `Statistics & Power`):** Simpson dominance `D`, Gini–Simpson `1-D`, inverse Simpson `1/D`, and unbiased finite-sample index.
- **`S2-372` (`chebyshev-distance-calc`, panel, `Publishing & QC`):** Chebyshev `L_∞` distance, Manhattan `L_1`, and dominant coordinate index.
- **`D4-308` (`oxbs-seq-5mc-calc`, dialog, `Molecular & Wet Lab`):** oxBS-seq oxidation mix, 5hmC subtraction (`BS - oxBS`), and oxidation efficiency QC.
- **`D4-309` (`clindamycin-pk-dosing`, dialog, `Pharmacology & Assays`):** Clindamycin adult/pediatric dosing, IV concentration cap (<=18 mg/mL), and rate cap (<=30 mg/min).

## Track V43-B — Ochiai Similarity, Kulczynski Index, RRBS Digest & Tigecycline PK (Batch 180, `672 -> 676`)

- **`S2-373` (`ochiai-similarity-index`, panel, `Statistics & Power`):** Ochiai incidence similarity and Szymkiewicz–Simpson overlap coefficient.
- **`S2-374` (`kulczynski-similarity-calc`, panel, `Clinical & Method Comparison`):** Quantitative and binary Kulczynski similarity indices.
- **`D4-310` (`rrbs-seq-digest-calc`, dialog, `Molecular & Wet Lab`):** RRBS MspI digest mix, size-selection window, and bisulfite conversion QC.
- **`D4-311` (`tigecycline-pk-dosing`, dialog, `Pharmacology & Assays`):** Tigecycline standard/high-dose regimen, Child–Pugh C adjustment, and fAUC/MIC check.

## Track V43-C — Simpson Evenness, Manhattan Distance, WGBS Depth & Tedizolid PK (Batch 181, `676 -> 680`)

- **`S2-375` (`simpson-evenness-calc`, panel, `Statistics & Power`):** Simpson evenness `E_{1/D} = (1/D)/S`, dominance `D`, and effective species.
- **`S2-376` (`manhattan-distance-calc`, panel, `Clinical & Method Comparison`):** Manhattan `L_1` distance, mean absolute deviation, and Bray-scaled distance.
- **`D4-312` (`wgbs-seq-depth-calc`, dialog, `Molecular & Wet Lab`):** WGBS coverage depth, required read pairs, and lambda conversion QC.
- **`D4-313` (`tedizolid-pk-dosing`, dialog, `Pharmacology & Assays`):** Tedizolid 200 mg q24h regimen, infusion rate check, and fAUC/MIC check.
