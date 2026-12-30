# Titer Strategic Roadmap v38 (608 -> 620 Tools, Batches 164-166)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v37.md](roadmap-2027-v37.md).

## Baseline Shipped Through Batch 163 (`8794fd434`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 608 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 118, `Molecular & Wet Lab`: 166, `Clinical & Method Comparison`: 94, `Statistics & Power`: 195, `Publishing & QC`: 35; `333` panels + `275` dialogs).
- **E2E Surface:** 766 Playwright specs, 5,317 assertions, 2,583 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.44.0`):** 22 wiring files per batch (incl. `sweep182/183` category counts and `tests/sweep194/audit-fixes.ts`). Every `ok: true` engine return is wrapped in `finiteOk(...)`.

## Track V38-A — Royston MVN, Bhattacharyya Distance, GRO-seq & Piperacillin-Tazo PK/PD (Batch 164, `608 -> 612`)

- **`S2-341` (`royston-mvn-normality`, panel, `Statistics & Power`):** Royston H multivariate normality test for 2–4 variables combining per-column Shapiro–Francia statistics with correlation-adjusted effective degrees of freedom.
- **`S2-342` (`bhattacharyya-distance-calc`, panel, `Clinical & Method Comparison`):** Gaussian Bhattacharyya distance `D_B`, overlap coefficient `BC`, and Bayes error upper bound between two sample vectors.
- **`D4-278` (`gro-seq-nascent-rna`, dialog, `Molecular & Wet Lab`):** GRO-seq nascent RNA planner covering pausing index, Br-UTP nuclear run-on reaction mix, and sense/antisense divergence ratio.
- **`D4-279` (`piperacillin-tazo-pkpd`, dialog, `Pharmacology & Assays`):** Piperacillin–tazobactam PK/PD calculator for `fT > MIC %`, CrCl-stratified dosing band, and infusion pump rate.

## Track V38-B — Gehan–Breslow, Hellinger Distance, RIP-seq & Flucytosine TDM (Batch 165, `612 -> 616`)

- **`S2-343` (`gehan-breslow-wilcoxon`, panel, `Publishing & QC`):** Gehan–Breslow generalized Wilcoxon survival test (`w_i = n_i`).
- **`S2-344` (`hellinger-distance-calc`, panel, `Statistics & Power`):** Discrete Hellinger distance, Bhattacharyya fidelity, and total-variation bounds for two distributions.
- **`D4-280` (`rip-seq-rna-ip-calc`, dialog, `Molecular & Wet Lab`):** RIP-seq fold enrichment, `% Input` qPCR recovery, and Protein A/G bead slurry planner.
- **`D4-281` (`flucytosine-tdm-pk`, dialog, `Pharmacology & Assays`):** Flucytosine 2-hr peak check, renal dosing interval, and weight-based daily dose split.

## Track V38-C — Wasserstein-1D, CLSI EP20 Error Budget, PRO-seq & INH/RIF TDM (Batch 166, `616 -> 620`)

- **`S2-345` (`wasserstein-1d-distance`, panel, `Statistics & Power`):** Exact 1D Wasserstein-1 (Earth Mover's) distance between two empirical vectors.
- **`S2-346` (`clsi-ep20-error-budget`, panel, `Clinical & Method Comparison`):** Clinical total-error budget allocator with pre-analytical allowance, remaining margin, and sigma metric.
- **`D4-282` (`pro-seq-runon-calc`, dialog, `Molecular & Wet Lab`):** PRO-seq biotin-NTP run-on mix, spike-in normalization factor, and pause-escape log2 fold change.
- **`D4-283` (`isoniazid-rifampin-tdm`, dialog, `Pharmacology & Assays`):** First-line TB TDM for isoniazid/rifampin 2-hr peak checks and adult weight-band dosing.
