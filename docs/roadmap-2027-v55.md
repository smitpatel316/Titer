# Titer Strategic Roadmap v55 (812 -> 824 Tools, Batches 215-217)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v54.md](roadmap-2027-v54.md).

## Baseline Shipped Through Batch 214 (`4a86b245f`, Titer `2.46.0`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 812 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 169, `Molecular & Wet Lab`: 217, `Clinical & Method Comparison`: 127, `Statistics & Power`: 246, `Publishing & QC`: 53; `435` panels + `377` dialogs).
- **E2E Surface:** 970 Playwright specs, 6,089 assertions, 3,207 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.46.0`):** 21 wiring files per batch (do NOT edit `tests/sweep194/audit-fixes.ts`, `tests/sweep195/wiring.ts`, `tests/sweep196/wiring.ts`, or `tests/sweep197/audit-fixes.ts`). Every `ok: true` engine return is wrapped in `finiteOk(...)`; new Playwright specs import `{ expect, test } from "./fixtures"`.

## Track V55-A — Sokal-Sneath-5, Peirce Skill Score, SLAM-seq QC & Clarithromycin NTM PK (Batch 215, `812 -> 816`)

- **`S2-443` (`sokal-sneath5-sim`, panel, `Statistics & Power`):** Sokal-Sneath-5 geometric mean conditional similarity `a*d / sqrt((a+b)(a+c)(b+d)(c+d))`.
- **`S2-444` (`peirce-skill-index`, panel, `Publishing & QC`):** Peirce Skill Score (Hanssen-Kuipers / TSS) `a/(a+c) - b/(b+d)`.
- **`D4-380` (`slam-seq-conv-qc`, dialog, `Molecular & Wet Lab`):** SLAM-seq IAA alkylation mix, T>C conversion % QC, and background mismatch QC.
- **`D4-381` (`clarithromycin-ntm-pk-dosing`, dialog, `Pharmacology & Assays`):** Clarithromycin NTM daily/TIW dosing, CrCl <30 renal reduction gate, and QTc/CYP3A4 DDI gate.

## Track V55-B — Gilbert ETS, Heidke Skill Score, icSHAPE RNA QC & Azithromycin NTM PK (Batch 216, `816 -> 820`)

- **`S2-445` (`gilbert-skill-index`, panel, `Statistics & Power`):** Gilbert Skill Score (Equitable Threat Score) `(a - a_ref)/(a + b + c - a_ref)`.
- **`S2-446` (`heidke-skill-index`, panel, `Clinical & Method Comparison`):** Heidke Skill Score `2(ad-bc)/((a+c)(c+d)+(a+b)(b+d))`.
- **`D4-382` (`icshape-rna-qc`, dialog, `Molecular & Wet Lab`):** icSHAPE NAI-N3 RNA probing mix, click-biotin enrichment QC, and RT-stop signal-to-noise QC.
- **`D4-383` (`azithromycin-ntm-pk-dosing`, dialog, `Pharmacology & Assays`):** Azithromycin NTM daily/TIW dosing, QTc prolongation gate, and ototoxicity/GI tolerance check.

## Track V55-C — Doolittle/Clayton Skill, Sokal-Sneath-3, Start-seq QC & Imipenem NTM PK (Batch 217, `820 -> 824`)

- **`S2-447` (`doolittle-skill-index`, panel, `Statistics & Power`):** Doolittle / Clayton skill score `a/(a+b) - c/(c+d)` (PPV minus false omission rate).
- **`S2-448` (`sokal-sneath3-sim`, panel, `Clinical & Method Comparison`):** Sokal-Sneath-3 match/mismatch ratio `(a+d)/(b+c)` and log2 match odds.
- **`D4-384` (`start-seq-tss-qc`, dialog, `Molecular & Wet Lab`):** Start-seq short-capped RNA prep mix, RppH decapping efficiency %, and TSS precision QC.
- **`D4-385` (`imipenem-ntm-pk-dosing`, dialog, `Pharmacology & Assays`):** Imipenem-cilastatin NTM dosing, CrCl renal adjustment gate, and CNS/seizure risk gate.
