# Titer Strategic Roadmap v46 (704 -> 716 Tools, Batches 188-190)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v45.md](roadmap-2027-v45.md).

## Baseline Shipped Through Batch 187 (`69418db3`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 704 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 142, `Molecular & Wet Lab`: 190, `Clinical & Method Comparison`: 109, `Statistics & Power`: 219, `Publishing & QC`: 44; `381` panels + `323` dialogs).
- **E2E Surface:** 862 Playwright specs, 5,731 assertions, 2,871 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.44.0`):** 22 wiring files per batch (incl. `sweep182/183` category counts and `tests/sweep194/audit-fixes.ts`). Every `ok: true` engine return is wrapped in `finiteOk(...)`.

## Track V46-A — Bulla Evenness, ICE Incidence Richness, ac4C-seq & Rifaximin PK (Batch 188, `704 -> 708`)

- **`S2-389` (`bulla-evenness-calc`, panel, `Statistics & Power`):** Bulla overlap `O = sum min(p_i, 1/S)` and evenness `E = (O - 1/S)/(1 - 1/S)`.
- **`S2-390` (`ice-incidence-est`, panel, `Publishing & QC`):** Incidence-based Coverage Estimator (ICE) with coverage `C_ICE` and CV^2 `gamma^2_ICE`.
- **`D4-326` (`ac4c-seq-red-calc`, dialog, `Molecular & Wet Lab`):** ac4C-seq NaCNBH3 reduction mix, C>T misincorporation rate %, and treated/mock delta QC.
- **`D4-327` (`rifaximin-he-pk`, dialog, `Pharmacology & Assays`):** Rifaximin TD/IBS-D/HE regimens, course tablet count, and fecal/MIC ratio.

## Track V46-B — Sheldon Evenness, Whittaker Beta, Pseudo-seq & Telavancin PK (Batch 189, `708 -> 712`)

- **`S2-391` (`sheldon-evenness-calc`, panel, `Statistics & Power`):** Sheldon evenness `E = exp(H')/S` with Hill `N1` and `N2`.
- **`S2-392` (`whittaker-beta-div`, panel, `Clinical & Method Comparison`):** Whittaker beta diversity `beta_W = gamma / mean(alpha) - 1`.
- **`D4-328` (`psiseq-cmc-calc`, dialog, `Molecular & Wet Lab`):** Pseudo-seq CMC modification mix, alkaline reversal buffer, and RT-stop ratio QC.
- **`D4-329` (`telavancin-renal-pk`, dialog, `Pharmacology & Assays`):** Telavancin 10 mg/kg dosing, CrCl renal gate, and 60-min IV infusion rate.

## Track V46-C — Alatalo Evenness, Harrison Beta Turnover, m1A-seq & Plazomicin PK (Batch 190, `712 -> 716`)

- **`S2-393` (`alatalo-evenness-calc`, panel, `Statistics & Power`):** Modified Hill's ratio (Alatalo) `F_{2,1} = (N2 - 1)/(N1 - 1)`.
- **`S2-394` (`harrison-beta-turn`, panel, `Clinical & Method Comparison`):** Harrison beta turnover `beta_H` and `beta_{-1}` from site richness and gamma.
- **`D4-330` (`m1a-seq-rt-calc`, dialog, `Molecular & Wet Lab`):** m1A-seq Dimroth rearrangement mix, RT mismatch/arrest %, and AlkB demethylation delta QC.
- **`D4-331` (`plazomicin-tdm-pk`, dialog, `Pharmacology & Assays`):** Plazomicin 15 mg/kg dosing, CrCl renal gate, and TDM trough `<3 ug/mL` interval check.
