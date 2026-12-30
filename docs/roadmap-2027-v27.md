# Titer Strategic Roadmap v27 (476 -> 488 Tools, Batches 131-133)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v26.md](roadmap-2027-v26.md).

## Baseline Shipped Through Batch 130 (`b089b2a6`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 476 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 85, `Molecular & Wet Lab`: 133, `Clinical & Method Comparison`: 69, `Statistics & Power`: 166, `Publishing & QC`: 23; `267` panels + `209` dialogs).
- **E2E Surface:** 634 Playwright specs, 4,725 assertions, 2,177 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.42.0`):** 21 wiring files per batch (`lab-workbench-registry`, `lab-workbench-dialog`, `workbench-calculator`, `cap-registry`, `package.json`, `scripts/scoped-gate.mjs`, `tests/lab-workbench`, `tests/workbench-calculator-mcp`, `tests/sweep180..191`, `tests/sweep193`). `src/lib/whats-new.ts` remains pinned to the shipped `2.42.0` (`464` tools) entry per `sweep184`.

## Track V27-A — CLSI EP15-A3, Box's M Covariance, IP Beads & Hepatic Well-Stirred PK (Batch 131, `476 -> 480`)

- **`S2-275` (`clsi-ep15-verification`, panel):** CLSI EP15-A3 precision Upper Verification Limits (`UVL`) for repeatability `s_R` and within-lab `s_WL` via Wilson–Hilferty chi-square quantile.
- **`S2-276` (`bartlett-box-m-cov`, panel):** Box's M test for homogeneity of covariance matrices across `k >= 2` groups (`M`, `c₁` factor, `χ²`, `df`, and p-value).
- **`D4-212` (`immunoprecipitation-bead-calc`, dialog):** IP bead slurry sizing from binding capacity, lysate protein input scaling, and 2×/4× Laemmli elution prep.
- **`D4-213` (`pk-hepatic-well-stirred`, dialog):** Well-stirred and parallel-tube hepatic clearance `CL_H` models plus first-pass `F_H · F_G` oral bioavailability ceiling.

## Track V27-B — Breslow–Day–Tarone, CLSI EP28 Ref Interval, Transwell & Enzyme Progress (Batch 132, `480 -> 484`)

- **`S2-277` (`mantel-haenszel-breslow-day`, panel):** Breslow–Day–Tarone test of odds-ratio homogeneity across `K >= 2` 2×2 strata (`χ²`, Tarone adjustment, `p`).
- **`S2-278` (`clsi-ep28-ref-interval`, panel):** CLSI EP28-A3c reference interval verification (`<= 2` outside verified), empirical 2.5th/97.5th percentiles, and Reed–Dixon outlier flag.
- **`D4-214` (`cell-transwell-migration`, dialog):** Transwell seeding density, Matrigel invasion index %, and TEER (`Ω·cm²`) barrier integrity calculation.
- **`D4-215` (`enzyme-progress-integrated`, dialog):** Substrate depletion %, linear initial-velocity window limit, and first-order `[S] << K_m` `k_cat / K_m` estimation.

## Track V27-C — Partial Mantel, Two-Rate Poisson Power, Flow FMO/Beads & Oral Flip-Flop PK (Batch 133, `484 -> 488`)

- **`S2-279` (`mantel-partial-three-matrix`, panel):** Smouse–Long–Sokal partial Mantel `r_{AB·C}` across three paired symmetric distance matrices with pairwise `r` and approximate p-value.
- **`S2-280` (`power-two-rates-poisson`, panel):** Square-root variance-stabilized person-time sample size and power for comparing two Poisson incidence rates.
- **`D4-216` (`flow-comp-beads-fmo`, dialog):** Antibody cocktail master-mix with overage, FMO tube omission matrix, and compensation-bead event acquisition planning.
- **`D4-217` (`pk-oral-flipflop-ka`, dialog):** Bateman oral `t_max` / `C_max`, oral `AUC` & apparent `CL/F`, and absorption-lag profile check.
