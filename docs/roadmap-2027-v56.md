# Titer Strategic Roadmap v56 (968 -> 980 Tools, Batches 228-230)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v55.md](roadmap-2027-v55.md) on top of Titer `2.58.0` (`a6be40366`, Batches 218-226 shipped).

## Baseline Shipped Through Batch 226 (`a6be40366`, Titer `2.58.0`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 968 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 208, `Molecular & Wet Lab`: 256, `Clinical & Method Comparison`: 165, `Statistics & Power`: 285, `Publishing & QC`: 54; `441` panels + `527` dialogs).
- **Zero-Orphan Wiring Standard (`2.58.0`):** 32 wiring files per batch (keeping `src/lib/whats-new.ts` historical entries untouched). Every `ok: true` engine return is wrapped in `finiteOk(...)`; every input carries a visible `<label>` and `aria-label`; new Playwright specs import `{ expect, test } from "./fixtures"`.

## Track V56-A — Faith Binary Similarity, Dennis Association, DMS-MaPseq QC & Cefoxitin NTM PK (Batch 228, `968 -> 972`)

- **`S2-449` (`faith-binary-sim`, panel, `Statistics & Power`):** Faith (1983) binary similarity `(a + 0.5*d) / (a + b + c + d)` and distance.
- **`S2-450` (`dennis-assoc-index`, panel, `Publishing & QC`):** Dennis (1965) binary association `(ad - bc) / sqrt(N*(a+b)*(a+c))`.
- **`D4-386` (`dms-mapseq-qc`, dialog, `Molecular & Wet Lab`):** DMS-MaPseq probing mix, A/C mutation rate % QC, and G/U background QC.
- **`D4-387` (`cefoxitin-ntm-pk-dosing`, dialog, `Pharmacology & Assays`):** Cefoxitin NTM 200 mg/kg/day (cap 12 g/day) dosing, CrCl renal interval gate, and cytopenia/LFT gate.

## Track V56-B — Fossum Association, Digby Tetrachoric, PARIS Duplex QC & Ceftaroline PK (Batch 229, `972 -> 976`)

- **`S2-451` (`fossum-assoc-index`, panel, `Statistics & Power`):** Fossum (1966) binary association `N*(a - 0.5)^2 / ((a+b)(a+c))`.
- **`S2-452` (`digby-tet-assoc`, panel, `Clinical & Method Comparison`):** Digby (1983) tetrachoric correlation approximation `((ad)^(3/4) - (bc)^(3/4)) / ((ad)^(3/4) + (bc)^(3/4))`.
- **`D4-388` (`paris-duplex-qc`, dialog, `Molecular & Wet Lab`):** PARIS psoralen RNA crosslinking mix, 2D-gel duplex recovery %, and gapped-read chimeric % QC.
- **`D4-389` (`ceftaroline-pk-dosing`, dialog, `Pharmacology & Assays`):** Ceftaroline 600 mg q12h/q8h dosing, CrCl renal dose-adjustment gate, and neutropenia/Coombs gate.

## Track V56-C — Eyraud Association, Cosine-Pi Tetrachoric, Kethoxal-seq QC & Pentamidine PK (Batch 230, `976 -> 980`)

- **`S2-453` (`eyraud-assoc-index`, panel, `Statistics & Power`):** Eyraud (1936) binary association `N^2*(N*a - (a+b)(a+c)) / ((a+b)(a+c)(b+d)(c+d))`.
- **`S2-454` (`tetrachoric-approx-binary`, panel, `Clinical & Method Comparison`):** Cosine-pi tetrachoric approximation `cos(pi / (1 + sqrt(ad/bc)))`.
- **`D4-390` (`kethoxal-rna-qc`, dialog, `Molecular & Wet Lab`):** Kethoxal-seq N3-kethoxal probing mix, biotin-azide capture %, and single-stranded G enrichment QC.
- **`D4-391` (`pentamidine-pk-dosing`, dialog, `Pharmacology & Assays`):** Pentamidine IV 4 mg/kg/day PCP dosing, CrCl renal interval gate, and hypoglycemia/QTc/pancreatitis gate.
