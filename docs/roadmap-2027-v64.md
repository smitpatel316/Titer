# Titer Roadmap v64 — Contingency & Effect-Size Indices, DSB/Chromatin Profiling QC & Neglected Tropical Disease PK (1,064 -> 1,076)

Executed in 3 atomic batches of 4 fully wired workbench tools (2 panels + 2 dialogs per batch; zero-orphan across hub, dialog/panel, MCP adapter/examples, cap-registry, unit tests, wiring/sweep pins, and Playwright UI specs). Clean-room only.

## Track V64-A — Batch 252 (1,064 -> 1,068 tools)
- `S2-497` `tschuprow-t-contingency` (panel, Statistics & Power): Tschuprow's `T`, Cramér's `V`, Pearson's `C`, and Sakoda's adjusted `C*` for rectangular `R x C` contingency tables.
- `S2-498` `orwin-failsafe-n` (panel, Clinical & Method Comparison): Orwin (1983) fail-safe `N` for reducing an observed meta-analytic effect size to a trivial criterion.
- `D4-434` `end-seq-dsb-qc` (dialog, Molecular & Wet Lab): END-seq agarose-plug DSB blunting planner, resection-length/enrichment QC, and strand-asymmetry QC.
- `D4-435` `fexinidazole-pk-dosing` (dialog, Pharmacology & Assays): Fexinidazole 10-day weight-tiered oral HAT dosing, mandatory solid-meal/vomiting gate, and QTcF/CSF-WBC/hepatic gate.

## Track V64-B — Batch 253 (1,068 -> 1,072 tools)
- `S2-499` `freeman-theta-ordinal` (panel, Statistics & Power): Freeman (1965) `theta` nominal-by-ordinal association coefficient.
- `S2-500` `rosenthal-besd-effect` (panel, Clinical & Method Comparison): Rosenthal & Rubin (1982) Binomial Effect Size Display (BESD) with RR, OR, and implied NNT.
- `D4-436` `t7e1-mismatch-qc` (dialog, Molecular & Wet Lab): T7 Endonuclease I (T7E1) re-annealing/digestion planner, densitometry indel % calculator, and WT background cleavage QC.
- `D4-437` `diethylcarbamazine-pk-dosing` (dialog, Pharmacology & Assays): Diethylcarbamazine (DEC) filariasis dosing, `Loa loa` microfilaremia encephalopathy gate, and onchocerciasis/urinary-pH gate.

## Track V64-C — Batch 254 (1,072 -> 1,076 tools)
- `S2-501` `cohen-w-chi-effect` (panel, Statistics & Power): Cohen (1988) `w` chi-square goodness-of-fit effect size and non-centrality calculator.
- `S2-502` `herfindahl-hhi-conc` (panel, Clinical & Method Comparison): Herfindahl-Hirschman Index (HHI), normalized `H*`, effective entity count `1/HHI`, and top-share concentration ratios.
- `D4-438` `cut-tag-chromatin-qc` (dialog, Molecular & Wet Lab): CUT&Tag pA-Tn5 tagmentation mix planner, FRiP/IgG enrichment QC, and *E. coli* spike-in normalization QC.
- `D4-439` `niclosamide-pk-dosing` (dialog, Pharmacology & Assays): Niclosamide cestode weight-tiered dosing (*Taenia* / *D. latum* / *H. nana*), *T. solium* cysticercosis/purgative gate, and chew/counseling gate.
