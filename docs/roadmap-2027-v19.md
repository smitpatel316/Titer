# Titer Strategic Roadmap v19 (356 -> 368 Tools, Batches 101-103)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v18.md](roadmap-2027-v18.md).
Batch 100 completed v18 Track C (352 -> 356: Bowley/medcouple robust
skewness, Begg-Mazumdar trim-and-fill, cryo-EM grid density/dose/Nyquist,
PK accumulation/fluctuation/washout — 100 wet-lab tools).

## Track V19-A — Skillings-Mack, Gini/Theil, SPRI Beads & Crystallization (Batch 101, `356 -> 360`)

- **`S2-215` (`skillings-mack-blocks`, panel):** Skillings-Mack rank test for incomplete block designs (missing cells), chi-square p-value. (Jonckheere-Terpstra was already shipped inside `ordered-trend`; not duplicated.)
- **`S2-216` (`gini-inequality-suite`, panel):** Gini, Atkinson (epsilon 0.5/1), Theil T/L, Palma ratio.
- **`D4-152` (`spri-bead-cleanup`, dialog):** SPRI bead ratio volumes + size-cutoff guide, final PEG/NaCl, ethanol wash prep.
- **`D4-153` (`protein-crystallization-screen`, dialog):** Sitting-drop equilibration, reservoir dilution, cryoprotectant addition.

## Track V19-B — Distance Correlation, Rosenbaum Bounds, AAV & PLGA (Batch 102, `360 -> 364`)

- **`S2-217` (`distance-correlation-suite`, panel):** Szekely distance correlation/covariance with Pearson contrast.
- **`S2-218` (`rosenbaum-sensitivity-bounds`, panel):** Rosenbaum Gamma bounds (sign score) + critical Gamma.
- **`D4-154` (`aav-vector-genome-titer`, dialog):** ddPCR genome titer, dose volume by weight, empty/full fraction.
- **`D4-155` (`plga-microsphere-depot`, dialog):** Loading/encapsulation efficiency, Higuchi release, depot dose.

## Track V19-C — Van Elteren, Quade, Organ-Chip & DPI (Batch 103, `364 -> 368`)

- **`S2-219` (`van-elteren-stratified-wilcoxon`, panel):** Stratified Wilcoxon with 1/(N+1) weights, tie-corrected.
- **`S2-220` (`quade-rank-ancova`, panel):** Quade rank ANCOVA group F test on rank residuals.
- **`D4-156` (`organ-chip-perfusion`, dialog):** Wall shear stress, residence time, oxygen delivery.
- **`D4-157` (`inhaled-dry-powder-blending`, dialog):** Carrier/fines blend, emitted/fine-particle dose, USP <905> acceptance value.

Sweep 186 audits Batches 100-103 (wiring set-equal at 368, mode typos
fail loudly, Begg tau-b, USP <905> stage-2 range rule, organ-chip
geometry guard, O(n^2) input caps).
