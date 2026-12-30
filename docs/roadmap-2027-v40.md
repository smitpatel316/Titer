# Titer Strategic Roadmap v40 (632 -> 644 Tools, Batches 170-172)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v39.md](roadmap-2027-v39.md).

## Baseline Shipped Through Batch 169 (`237f0520`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 632 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 124, `Molecular & Wet Lab`: 172, `Clinical & Method Comparison`: 97, `Statistics & Power`: 201, `Publishing & QC`: 38; `345` panels + `287` dialogs).
- **E2E Surface:** 790 Playwright specs, 5,425 assertions, 2,655 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.44.0`):** 22 wiring files per batch (incl. `sweep182/183` category counts and `tests/sweep194/audit-fixes.ts`). Every `ok: true` engine return is wrapped in `finiteOk(...)`.

## Track V40-A — Cochran–Armitage Trend, Chi-Square Divergence, ChIRP-seq & Ertapenem PK/PD (Batch 170, `632 -> 636`)

- **`S2-353` (`cochran-armitage-exact`, panel, `Statistics & Power`):** Linear trend test for ordered 2×k tables (`score cases controls`).
- **`S2-354` (`chi-square-divergence`, panel, `Clinical & Method Comparison`):** Pearson χ², Neyman χ², and symmetric triangular discrimination.
- **`D4-290` (`chrip-seq-rna-chromatin`, dialog, `Molecular & Wet Lab`):** ChIRP-seq probe tiling, even/odd peak Jaccard QC, and glutaraldehyde crosslink mix.
- **`D4-291` (`ertapenem-renal-pkpd`, dialog, `Pharmacology & Assays`):** Ertapenem `fT > MIC %`, CrCl dosing band, and albumin-adjusted free fraction.

## Track V40-B — Rényi Entropy, CLSI EP08 Linearity, DRB-seq & Ceftolozane-Tazo PK/PD (Batch 171, `636 -> 640`)

- **`S2-355` (`renyi-entropy-discrete`, panel, `Statistics & Power`):** Rényi entropy `H_α`, collision/min-entropy, and Hill diversity.
- **`S2-356` (`clsi-ep08-linearity-check`, panel, `Clinical & Method Comparison`):** Polynomial nonlinearity check comparing linear vs quadratic OLS fits.
- **`D4-292` (`drp-seq-rna-pol-calc`, dialog, `Molecular & Wet Lab`):** DRB elongation velocity, 100 mM stock treatment mix, and washout wave-front.
- **`D4-293` (`ceftolozane-tazo-pkpd`, dialog, `Pharmacology & Assays`):** Ceftolozane–tazobactam `fT > MIC %`, indication/renal dosing, and pump rate.

## Track V40-C — Tsallis Entropy, Jeffreys/PSI Divergence, TT-seq & Teicoplanin PK (Batch 172, `640 -> 644`)

- **`S2-357` (`tsallis-entropy-discrete`, panel, `Statistics & Power`):** Tsallis non-extensive entropy `S_q`, maximum entropy, and normalized index.
- **`S2-358` (`jeffreys-divergence-calc`, panel, `Publishing & QC`):** Symmetric Jeffreys / PSI divergence with drift tier and top-contributing bin.
- **`D4-294` (`tt-seq-nascent-calc`, dialog, `Molecular & Wet Lab`):** TT-seq 4sU pulse dilution, synthesis rate, and RNA half-life ratio.
- **`D4-295` (`teicoplanin-trough-pk`, dialog, `Pharmacology & Assays`):** Teicoplanin loading dose, trough target check, and CrCl interval.
