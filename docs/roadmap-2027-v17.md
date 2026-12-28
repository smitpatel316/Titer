# Titer Strategic Roadmap v17 (2029 Continuation — 332 -> 344 Tools, 200+ Panels)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027.md](roadmap-2027.md) through [roadmap-2027-v16.md](roadmap-2027-v16.md).

## Baseline Shipped Through Batch 94 (`aade044f`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 332 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 53, `Molecular & Wet Lab`: 94, `Clinical & Method Comparison`: 40, `Statistics & Power`: 126, `Publishing & QC`: 19; `195` panels + `137` dialogs).
- **Zero-Orphan Wiring Standard (13 files):** Every suite ships atomically with engine + React panel/dialog + strict finite numeric validation (`role="alert"`) + unit pin (`package.json` script & test chain) + `scripts/scoped-gate.mjs` leg + `src/lib/lab-workbench-registry.ts` entry + `src/components/lab-workbench-dialog.tsx` dispatch/mount + `src/lib/workbench-calculator.ts` adapter & MCP example + `src/lib/cap-registry.ts` `SMALL_INPUT_PARSERS` entries + updated hub count pins (`lab-workbench`, `workbench-calculator-mcp`, `sweep180–183`, `whats-new.ts` hub count only) + Playwright E2E spec.

## Track V17-A — Peto Rare-Event Meta, Wilson–Newcombe Diff, TEV Cleavage & Intravitreal PK (Batch 95, `332 -> 336` tools)

- **`S2-203` (`peto-odds-meta-rare`, panel):** Peto one-step fixed-effects rare-event meta-analysis (`O - E`, `V`, pooled OR + 95% CI, Z, p, heterogeneity `Q` / `I²`).
- **`S2-204` (`wilson-newcombe-diff`, panel):** Newcombe–Wilson hybrid score 95% CI for difference of two independent proportions (Method 10), Wilson individual CIs, and continuity-corrected Z test.
- **`D4-140` (`protease-cleavage-tev`, dialog):** TEV / HRV-3C molar protease ratio & mass sizing, Arrhenius/temperature-time scaling, and cleaved tag/target IMAC recovery planning.
- **`D4-141` (`ocular-intravitreal-pk`, dialog):** Intravitreal half-life estimation from hydrodynamic MW, dosing interval to `IC90` trough, and eye injection volume/IOP safety check.

## Track V17-B — Escoufier RV Similarity, AQL Acceptance Sampling, Yeast LiAc & RSABE (Batch 96, `336 -> 340` tools)

- **`S2-205` (`mantel-procrustes-rv`, panel):** Escoufier's `RV` and modified `RV₂` matrix similarity between two paired multivariate blocks with standardized Z and p-value.
- **`S2-206` (`acceptance-sampling-aql`, panel):** Exact binomial OC curve `P_a(p)`, Producer's risk `α` at AQL, Consumer's risk `β` at LTPD, AOQL, and `(n, c)` GMP lot-release check.
- **`D4-142` (`yeast-transformation-liac`, dialog):** LiAc/PEG/ssDNA master mix, OD600 harvest prep, and CFU library transformation efficiency.
- **`D4-143` (`bioequivalence-rsabe`, dialog):** FDA reference-scaled average BE bound, EMA widened limits, and within-subject `CV_wR` sample size.

## Track V17-C — Durbin BIBD, Spearman–Brown Prophecy, Baculovirus Sf9 & Allosteric Ternary Model (Batch 97, `340 -> 344` tools — **201 Panels!**)

- **`S2-207` (`durbin-bibd-rank`, panel):** Durbin's rank test for Balanced Incomplete Block Designs (`t`, `b`, `k`, `r`, `λ`) with chi-square p-value and Conover pairwise contrasts.
- **`S2-208` (`spearman-brown-prophecy`, panel):** Spearman–Brown length/replicate prophecy (`r_k` & required `k`), attenuation-corrected true correlation, and ICC averaging gain.
- **`D4-144` (`baculovirus-sf9-expression`, dialog):** MOI virus inoculum volume, Sf9 culture split/scale-up, and baculovirus harvest yield QC.
- **`D4-145` (`allosteric-tern-modulator`, dialog):** Allosteric ternary complex model affinity shift (`α`), ceiling Schild shift, and operational `αβ` efficacy modulation.
