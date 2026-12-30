# Titer Strategic Roadmap v37 (596 -> 608 Tools, Batches 161-163)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v36.md](roadmap-2027-v36.md).
Crosses the **600-tool milestone** in Batch 161.

## Baseline Shipped Through Batch 160 (`4825ebb79`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 596 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 115, `Molecular & Wet Lab`: 163, `Clinical & Method Comparison`: 93, `Statistics & Power`: 192, `Publishing & QC`: 33; `327` panels + `269` dialogs).
- **E2E Surface:** 754 Playwright specs, 5,263 assertions, 2,547 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.44.0`):** 22 wiring files per batch (`lab-workbench-registry`, `lab-workbench-dialog`, `workbench-calculator`, `cap-registry`, `package.json`, `scripts/scoped-gate.mjs`, `tests/lab-workbench`, `tests/workbench-calculator-mcp`, `tests/sweep180..191`, `tests/sweep193`, `tests/sweep194/audit-fixes.ts`). Every `ok: true` engine return is wrapped in `finiteOk(...)`.

## Track V37-A — Terry–Hoeffding Normal Scores, CLSI EP18 Risk Control, MERFISH/seqFISH & Posaconazole/Itraconazole PK (Batch 161, `596 -> 600`)

- **`S2-335` (`terry-hoeffding-scores`, panel, `Statistics & Power`):** Two-sample Terry–Hoeffding normal scores location test using Blom normal-score quantiles, exact permutation variance, two-sided normal p-value, and sample median shift.
- **`S2-336` (`clsi-ep18-risk-control`, panel, `Clinical & Method Comparison`):** CLSI EP18 risk-control plan evaluator computing baseline risk index (`S × P1 × P2 × 100`), residual risk after QC detection efficacy, risk reduction %, and acceptability tier.
- **`D4-272` (`merfish-seqfish-panel`, dialog, `Molecular & Wet Lab`):** MERFISH / seqFISH multiplexed spatial panel planner covering MHD4 codebook capacity bound, imaging acquisition runtime, and raw/compressed dataset storage.
- **`D4-273` (`posaconazole-itraconazole-pk`, dialog, `Pharmacology & Assays`):** Posaconazole and itraconazole antifungal TDM calculator covering trough target attainment, proportional dose adjustment with saturable-absorption caution, and parent+hydroxy active moiety sum.

## Track V37-B — Bowman–Shenton Normality, Tarone–Ware Log-Rank, Ribo-seq & Cefepime PK/PD (Batch 162, `600 -> 604`)

- **`S2-337` (`bowman-shenton-normality`, panel, `Statistics & Power`):** Bowman–Shenton finite-sample omnibus normality test with exact skewness/kurtosis moments.
- **`S2-338` (`tarone-ware-logrank`, panel, `Publishing & QC`):** Tarone–Ware (`w = sqrt(n_i)`) weighted log-rank survival test with hypergeometric variance and p-value.
- **`D4-274` (`riboseq-codon-periodicity`, dialog, `Molecular & Wet Lab`):** Ribo-seq ribosome profiling QC calculator for 3-nt frame periodicity, P-site coverage, and translation efficiency (TE).
- **`D4-275` (`cefepime-pkpd-ft-mic`, dialog, `Pharmacology & Assays`):** Cefepime beta-lactam PK/PD planner for CrCl-adjusted `fT > MIC %` and neurotoxicity trough alert.

## Track V37-C — Henze–Zirkler MVN, Peto–Prentice Survival, MNase-seq & Daptomycin AUC PK (Batch 163, `604 -> 608`)

- **`S2-339` (`henze-zirkler-normality`, panel, `Statistics & Power`):** Henze–Zirkler multivariate normality test for 2–4 variables.
- **`S2-340` (`peto-prentice-logrank`, panel, `Publishing & QC`):** Peto–Prentice–Wilcoxon survival test weighting early differences by Kaplan–Meier survival.
- **`D4-276` (`mnase-seq-nucleosome`, dialog, `Molecular & Wet Lab`):** MNase-seq nucleosome digestion, mononucleosome fraction QC, and repeat-length (NRL) calculator.
- **`D4-277` (`daptomycin-auc-pk-dosing`, dialog, `Pharmacology & Assays`):** Daptomycin AUC/MIC PK dosing calculator with weight-based dosing and `C_min` myopathy alert.
