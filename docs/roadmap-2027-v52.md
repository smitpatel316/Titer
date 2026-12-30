# Titer Strategic Roadmap v52 (776 -> 788 Tools, Batches 206-208 — Milestone 780!)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v51.md](roadmap-2027-v51.md).

## Baseline Shipped Through Batch 205 (`f1b8f8a57`, Titer `2.45.0`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 776 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 160, `Molecular & Wet Lab`: 208, `Clinical & Method Comparison`: 121, `Statistics & Power`: 237, `Publishing & QC`: 50; `417` panels + `359` dialogs).
- **E2E Surface:** 934 Playwright specs, 5,963 assertions, 3,093 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.45.0`):** 21 wiring files per batch (do NOT edit `tests/sweep194/audit-fixes.ts`). Every `ok: true` engine return is wrapped in `finiteOk(...)`.

## Track V52-A — Sokal-Michener, Yule's Q, ChIP-seq QC & Levofloxacin TB PK (Batch 206, `776 -> 780` — Milestone 780!)

- **`S2-425` (`sokal-michener-sim`, panel, `Statistics & Power`):** Sokal-Michener simple matching similarity `(a+d)/(a+b+c+d)` and Hamming distance.
- **`S2-426` (`yule-q-association`, panel, `Publishing & QC`):** Yule's Q association `(ad-bc)/(ad+bc)` and odds ratio from 2x2 counts.
- **`D4-362` (`chip-seq-peak-qc`, dialog, `Molecular & Wet Lab`):** ChIP-seq IP/Input mix, ENCODE FRiP %, and NSC/RSC cross-correlation QC.
- **`D4-363` (`levofloxacin-tb-pk-dosing`, dialog, `Pharmacology & Assays`):** Levofloxacin 750-1000 mg MDR-TB dosing, CrCl interval gate, and fAUC/MIC ratio.

## Track V52-B — Sokal-Sneath, Phi Correlation, CUT&Tag QC & Pyrazinamide PK (Batch 207, `780 -> 784`)

- **`S2-427` (`sokal-sneath-sim`, panel, `Statistics & Power`):** Sokal-Sneath-1 binary similarity `a/(a+2(b+c))` and distance.
- **`S2-428` (`phi-binary-corr`, panel, `Clinical & Method Comparison`):** Phi binary correlation `(ad-bc)/sqrt((a+b)(c+d)(a+c)(b+d))` and chi-square.
- **`D4-364` (`cutntag-peak-qc`, dialog, `Molecular & Wet Lab`):** CUT&Tag pA-Tn5 tagmentation mix, FRiP %, and spike-in scale factor QC.
- **`D4-365` (`pyz-tb-pk-dosing`, dialog, `Pharmacology & Assays`):** Pyrazinamide 25 mg/kg TB dosing, CrCl TIW adjustment, and ALT/uric acid gate.

## Track V52-C — Baroni-Urbani & Buser, Hamann, FAIRE-seq & Rifabutin PK (Batch 208, `784 -> 788`)

- **`S2-429` (`baroni-urbani-buser`, panel, `Statistics & Power`):** Baroni-Urbani & Buser binary similarity `(a+sqrt(ad))/(a+b+c+sqrt(ad))`.
- **`S2-430` (`hamann-sim-calc`, panel, `Clinical & Method Comparison`):** Hamann matching coefficient `((a+d)-(b+c))/(a+b+c+d)`.
- **`D4-366` (`faire-seq-enrich-calc`, dialog, `Molecular & Wet Lab`):** FAIRE-seq phenol-chloroform mix, open/input enrichment, and crosslinking QC.
- **`D4-367` (`rifabutin-tb-pk-dosing`, dialog, `Pharmacology & Assays`):** Rifabutin CYP3A4-adjusted dosing, ANC/platelet check, and peak TDM (0.45-0.9 µg/mL).
