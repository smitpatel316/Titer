# Titer Strategic Roadmap v53 (788 -> 800 Tools, Batches 209-211 — Milestone 800!)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v52.md](roadmap-2027-v52.md).

## Baseline Shipped Through Batch 208 (`29d9b737b`, Titer `2.46.0`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 788 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 163, `Molecular & Wet Lab`: 211, `Clinical & Method Comparison`: 123, `Statistics & Power`: 240, `Publishing & QC`: 51; `423` panels + `365` dialogs).
- **E2E Surface:** 946 Playwright specs, 6,005 assertions, 3,129 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.46.0`):** 21 wiring files per batch (do NOT edit `tests/sweep194/audit-fixes.ts`, `tests/sweep195/wiring.ts`, `tests/sweep196/wiring.ts`, or `tests/sweep197/audit-fixes.ts`). Every `ok: true` engine return is wrapped in `finiteOk(...)`; new Playwright specs import `{ expect, test } from "./fixtures"`.

## Track V53-A — Binary Ochiai, Binary Jaccard Distance, DNase-seq SPOT QC & Rifapentine PK (Batch 209, `788 -> 792`)

- **`S2-431` (`ochiai-binary-sim`, panel, `Statistics & Power`):** Binary Ochiai similarity `a / sqrt((a+b)(a+c))` and distance.
- **`S2-432` (`jaccard-binary-dist`, panel, `Publishing & QC`):** Binary Jaccard distance `(b+c)/(a+b+c)` and similarity.
- **`D4-368` (`dnase-hs-peak-qc`, dialog, `Molecular & Wet Lab`):** DNase-seq nuclei digest mix, SPOT %, and fragment ladder QC.
- **`D4-369` (`rifapentine-tb-pk-dosing`, dialog, `Pharmacology & Assays`):** Rifapentine 3HP / 4-month 1200 mg daily regimen, high-fat meal note, and ALT/bilirubin safety gate.

## Track V53-B — Yule's Y Colligation, Sokal-Sneath-2, ATAC-seq Mito/TSS QC & Ethambutol PK (Batch 210, `792 -> 796`)

- **`S2-433` (`yule-y-colligation`, panel, `Statistics & Power`):** Yule's Y coefficient of colligation `(sqrt(ad)-sqrt(bc))/(sqrt(ad)+sqrt(bc))`.
- **`S2-434` (`sokal-sneath2-sim`, panel, `Clinical & Method Comparison`):** Sokal-Sneath-2 binary similarity `2(a+d)/(2(a+d)+b+c)` and distance.
- **`D4-370` (`atac-mito-qc-calc`, dialog, `Molecular & Wet Lab`):** ATAC-seq Tn5 transposition mix, mitochondrial read % QC, and TSS enrichment QC.
- **`D4-371` (`ethambutol-tb-pk-dosing`, dialog, `Pharmacology & Assays`):** Ethambutol 15-25 mg/kg TB dosing, CrCl <30 TIW renal gate, and optic acuity/vision gate.

## Track V53-C — Binary Kulczynski-2, Braun-Blanquet, PRO-seq Pausing & Isoniazid PK (Batch 211, `796 -> 800` — Milestone 800!)

- **`S2-435` (`kulczynski-binary-sim`, panel, `Statistics & Power`):** Binary Kulczynski-2 similarity `0.5*(a/(a+b) + a/(a+c))` and distance.
- **`S2-436` (`braun-blanquet-sim`, panel, `Clinical & Method Comparison`):** Braun-Blanquet similarity `a/max(a+b,a+c)` and Simpson overlap `a/min(a+b,a+c)`.
- **`D4-372` (`pro-seq-pause-qc`, dialog, `Molecular & Wet Lab`):** PRO-seq biotin-NTP run-on mix, promoter-proximal pausing index, and spike-in QC.
- **`D4-373` (`isoniazid-tb-pk-dosing`, dialog, `Pharmacology & Assays`):** Isoniazid 5 mg/kg / 900 mg TIW TB dosing, NAT2 peak TDM (3-6 µg/mL), and ALT/neuropathy gate.
