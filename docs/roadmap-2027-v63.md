# Titer Roadmap v63 — Unbiased Interrater Agreement, Dependent Correlations, Generalizability, Multiplexed Editing QC & HAT/Antiparasitic PK (1,052 -> 1,064)

Executed in 3 atomic batches of 4 fully wired workbench tools (2 panels + 2 dialogs per batch; zero-orphan across hub, dialog/panel, MCP adapter/examples, cap-registry, unit tests, wiring/sweep pins, and Playwright UI specs). Clean-room only.

## Track V63-A — Batch 249 (1,052 -> 1,056 tools)
- `S2-491` `lindell-rwg-star` (panel, Statistics & Power): Lindell, Brandt & Whitney (1999) unbiased multi-item interrater agreement `r*_WG(J)` with maximum-dissensus lower bound.
- `S2-492` `finn-r-agreement` (panel, Clinical & Method Comparison): Finn (1970) `r_F` interrater reliability for restricted-variance ratings alongside one-way `ICC(1,1)`.
- `D4-428` `one-seq-offtarget-qc` (dialog, Molecular & Wet Lab): ONE-seq synthetic oligo-library cleavage mix planner, ONE-score off-target enrichment QC, and library barcode uniformity QC.
- `D4-429` `secnidazole-pk-dosing` (dialog, Pharmacology & Assays): Secnidazole single-dose 2 g granule dosing, 96h ethanol/breastfeeding abstinence gate, and candidiasis/warfarin interaction gate.

## Track V63-B — Batch 250 (1,056 -> 1,060 tools)
- `S2-493` `cohen-q-corr-diff` (panel, Statistics & Power): Cohen (1988) `q` independent correlation-difference effect size, Fisher-z test, and confidence interval.
- `S2-494` `meng-dep-corr` (panel, Clinical & Method Comparison): Meng, Rosenthal & Rubin (1992) overlapping dependent correlations Z-test and CI with positive-definite matrix validation.
- `D4-430` `ttiss-offtarget-qc` (dialog, Molecular & Wet Lab): TTISS multiplexed sgRNA pool nucleofection planner, per-guide specificity index QC, and multiplex library balance QC.
- `D4-431` `pyrantel-pk-dosing` (dialog, Pharmacology & Assays): Pyrantel pamoate base-equivalent weight dosing, piperazine antagonism/hepatic gate, and household repeat-dosing/age gate.

## Track V63-C — Batch 251 (1,060 -> 1,064 tools)
- `S2-495` `zou-corr-diff-ci` (panel, Statistics & Power): Zou (2007) asymptotic hybrid confidence interval for independent and overlapping dependent correlation differences.
- `S2-496` `brennan-phi-dependability` (panel, Clinical & Method Comparison): Brennan & Kane (1977) one-facet G/D-study generalizability `E*rho^2`, dependability `Phi`, and domain-referenced `Phi(lambda)`.
- `D4-432` `rhampseq-edit-qc` (dialog, Molecular & Wet Lab): rhAmpSeq multiplexed RNase H2 PCR planner, background-subtracted editing allele QC, and amplicon panel uniformity QC.
- `D4-433` `eflornithine-pk-dosing` (dialog, Pharmacology & Assays): Eflornithine (DFMO) NECT vs monotherapy HAT stage-2 dosing, renal CrCl adjustment gate, and myelosuppression/seizure gate.
