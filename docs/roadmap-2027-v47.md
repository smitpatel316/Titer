# Titer Strategic Roadmap v47 (716 -> 728 Tools, Batches 191-193)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v46.md](roadmap-2027-v46.md).

## Baseline Shipped Through Titer `2.45.0` (`ddfaca287`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 716 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 145, `Molecular & Wet Lab`: 193, `Clinical & Method Comparison`: 111, `Statistics & Power`: 222, `Publishing & QC`: 45; `387` panels + `329` dialogs).
- **E2E Surface:** 874 Playwright specs, 5,767 assertions, 0 failures.
- **Zero-Orphan Wiring Standard (`2.45.0`):** 21 wiring files per batch (do NOT edit `tests/sweep194/audit-fixes.ts` — enforced as a floor by `tests/sweep195/wiring.ts`). Every `ok: true` engine return is wrapped in `finiteOk(...)`.

## Track V47-A — Molinari Evenness, Williams Beta, m7G-seq & Eravacycline PK (Batch 191, `716 -> 720`)

- **`S2-395` (`molinari-evenness-calc`, panel, `Statistics & Power`):** Molinari (1989) calibrated evenness `G_{2,1}` from Alatalo `F_{2,1}`.
- **`S2-396` (`williams-beta-turn`, panel, `Clinical & Method Comparison`):** Williams (1996) beta turnover `beta_{-3} = 1 - max(alpha)/gamma` and richness complementarity.
- **`D4-332` (`m7g-seq-alk-calc`, dialog, `Molecular & Wet Lab`):** m7G-seq NaBH4 reduction + aniline cleavage mix, cleavage %, and treated/mock delta QC.
- **`D4-333` (`eravacycline-pk-dosing`, dialog, `Pharmacology & Assays`):** Eravacycline 1 mg/kg q12h dosing, CYP3A4 inducer adjustment (1.5 mg/kg), and 60-min IV rate.

## Track V47-B — Kvalseth Evenness, Lennon Beta_sim, ICE-seq & Omadacycline PK (Batch 192, `720 -> 724`)

- **`S2-397` (`kvalseth-evenness-calc`, panel, `Statistics & Power`):** Kvalseth (1991) odds-measure evenness `E_k = (N2 - 1)/(S - 1)`.
- **`S2-398` (`lennon-beta-sim`, panel, `Publishing & QC`):** Lennon/Simpson turnover `beta_sim = min(b, c)/(a + min(b, c))` from shared/unique counts.
- **`D4-334` (`inosine-seq-ice-calc`, dialog, `Molecular & Wet Lab`):** ICE-seq acrylonitrile cyanoethylation mix, A>G conversion %, and editing ratio QC.
- **`D4-335` (`omadacycline-pk-dosing`, dialog, `Pharmacology & Assays`):** Omadacycline IV/PO CABP & ABSSSI loading/maintenance regimens, tablet count, and fasting gate.

## Track V47-C — Routledge Beta, Baselga Beta Partitioning, 5hmC oxBS & Lefamulin PK (Batch 193, `724 -> 728`)

- **`S2-399` (`routledge-beta-div`, panel, `Statistics & Power`):** Routledge (1977) beta diversity `beta_R = S^2/(2r + S) - 1`.
- **`S2-400` (`baselga-beta-nes`, panel, `Clinical & Method Comparison`):** Baselga (2010) pairwise beta partitioning (`beta_sor`, `beta_sim`, `beta_nes`).
- **`D4-336` (`hm5c-seq-bs-calc`, dialog, `Molecular & Wet Lab`):** 5hmC/5mC BS vs oxBS differential subtraction mix and QC gate.
- **`D4-337` (`lefamulin-pk-dosing`, dialog, `Pharmacology & Assays`):** Lefamulin CABP IV/PO regimens, Child-Pugh C reduction, and course unit count.
