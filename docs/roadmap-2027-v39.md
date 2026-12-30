# Titer Strategic Roadmap v39 (620 -> 632 Tools, Batches 167-169)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v38.md](roadmap-2027-v38.md).

## Baseline Shipped Through Batch 166 (`6ebb0901`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 620 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 121, `Molecular & Wet Lab`: 169, `Clinical & Method Comparison`: 96, `Statistics & Power`: 198, `Publishing & QC`: 36; `339` panels + `281` dialogs).
- **E2E Surface:** 778 Playwright specs, 5,371 assertions, 2,619 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.44.0`):** 22 wiring files per batch (incl. `sweep182/183` category counts and `tests/sweep194/audit-fixes.ts`). Every `ok: true` engine return is wrapped in `finiteOk(...)`.

## Track V39-A — Jensen–Shannon, CLSI EP33 Drift, CAGE-seq & Ceftazidime-Avibactam PK (Batch 167, `620 -> 624`)

- **`S2-347` (`jensen-shannon-divergence`, panel, `Statistics & Power`):** Symmetric Jensen–Shannon divergence in bits/nats and metric `JS = sqrt(JSD)`.
- **`S2-348` (`clsi-ep33-drift-verify`, panel, `Clinical & Method Comparison`):** Analytical drift verification reporting OLS slope per run, total modeled drift, `% drift`, and pass/fail verdict.
- **`D4-284` (`cageseq-tss-enrichment`, dialog, `Molecular & Wet Lab`):** CAGE-seq TSS enrichment fold, cap-capture recovery %, and promoter interquartile width (IQW).
- **`D4-285` (`ceftazidime-avibactam-pk`, dialog, `Pharmacology & Assays`):** Ceftazidime–avibactam `fT > MIC %`, CrCl dosing band, and free avibactam trough check.

## Track V39-B — Energy Distance, Total Variation, DamID-seq & EMB/PZA TDM (Batch 168, `624 -> 628`)

- **`S2-349` (`energy-distance-two-sample`, panel, `Statistics & Power`):** Székely–Rizzo 1D two-sample energy distance and normalized separation statistic.
- **`S2-350` (`total-variation-distance`, panel, `Publishing & QC`):** Discrete Total Variation distance `TV`, overlap `1 - TV`, and `L_inf` bin gap.
- **`D4-286` (`damid-seq-lamina-calc`, dialog, `Molecular & Wet Lab`):** DamID-seq enrichment score, GATC site density, and 1.1x DpnI digest mix.
- **`D4-287` (`ethambutol-pyrazinamide-pk`, dialog, `Pharmacology & Assays`):** Ethambutol/pyrazinamide 2-hr peak checks and adult weight-band dosing.

## Track V39-C — KL Divergence, RBF MMD, BrdU Repli-seq & Aztreonam PK/PD (Batch 169, `628 -> 632`)

- **`S2-351` (`kullback-leibler-discrete`, panel, `Statistics & Power`):** Discrete KL divergence (bits/nats), reverse KL, and symmetric Jeffreys divergence.
- **`S2-352` (`mmd-rbf-two-sample`, panel, `Publishing & QC`):** Unbiased two-sample Gaussian RBF Maximum Mean Discrepancy (`MMD^2_u`) with median heuristic bandwidth.
- **`D4-288` (`brdu-seq-replication-calc`, dialog, `Molecular & Wet Lab`):** Repli-seq E/L timing score, BrdU pulse-labeling dilution, and S-phase cell budget.
- **`D4-289` (`aztreonam-renal-pkpd`, dialog, `Pharmacology & Assays`):** Aztreonam `fT > MIC %`, CrCl renal dosing band, and infusion reconstitution rate.
