# Titer Roadmap v62 — Interrater Agreement, Psychometric Precision, Off-Target Capture QC & Antiparasitic PK (1,040 -> 1,052)

Executed in 3 atomic batches of 4 fully wired workbench tools (2 panels + 2 dialogs per batch; zero-orphan across hub, dialog/panel, MCP adapter/examples, cap-registry, unit tests, wiring/sweep pins, and Playwright UI specs). Clean-room only.

## Track V62-A — Batch 246 (1,040 -> 1,044 tools)
- `S2-485` `james-demaree-rwg` (panel, Statistics & Power): James, Demaree & Wolf (1984) within-group interrater agreement `r_WG` and multi-item `r_WG(J)` against discrete uniform null variance.
- `S2-486` `brown-hauenstein-awg` (panel, Clinical & Method Comparison): Brown & Hauenstein (2005) scale-invariant interrater agreement `a_WG` with feasible-mean range check.
- `D4-422` `idlv-capture-qc` (dialog, Molecular & Wet Lab): IDLV capture co-transduction MOI/mix planner, clustered integration site (CLIS) off-target enrichment QC, and LAM-PCR junction complexity QC.
- `D4-423` `suramin-pk-dosing` (dialog, Pharmacology & Assays): Suramin stage-1 HAT test-dose & weekly dosing schedule, pre-dose urinalysis proteinuria/cast renal gate, and onchocerciasis/optic-adrenal safety gate.

## Track V62-B — Batch 247 (1,044 -> 1,048 tools)
- `S2-487` `kelley-true-score` (panel, Statistics & Power): Kelley (1927) regressed true score, SEM, SEE, and normal confidence interval.
- `S2-488` `lord-binomial-sem` (panel, Clinical & Method Comparison): Lord (1955) conditional binomial score-level SEM and precision band.
- `D4-424` `tag-seq-offtarget-qc` (dialog, Molecular & Wet Lab): TAG-seq dsODN/RNP nucleofection planner, off-target tag integration specificity QC, and strand/orientation balance QC.
- `D4-425` `tinidazole-pk-dosing` (dialog, Pharmacology & Assays): Tinidazole indication-specific dosing, ethanol disulfiram-window & CYP3A4 gate, and hemodialysis/hepatic gate.

## Track V62-C — Batch 248 (1,048 -> 1,052 tools)
- `S2-489` `conger-multi-kappa` (panel, Statistics & Power): Conger (1980) exact multi-rater generalized kappa with rater-marginal heterogeneity vs Fleiss kappa.
- `S2-490` `subkoviak-single-admin` (panel, Clinical & Method Comparison): Subkoviak (1976) single-administration mastery decision consistency `p_0` and `kappa_S`.
- `D4-426` `change-seq-offtarget-qc` (dialog, Molecular & Wet Lab): CHANGE-seq circularization/exonuclease mix planner, in-vitro cleavage specificity QC, and circle-junction duplication QC.
- `D4-427` `mebendazole-pk-dosing` (dialog, Pharmacology & Assays): Mebendazole anthelmintic indication dosing, high-fat bioavailability & metronidazole SJS/TEN gate, and high-dose hepatic/neutropenia gate.
