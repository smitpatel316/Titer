# Titer Roadmap v59 — Asymmetric Similarity, Psychometric Reliability, Cell-Free CRISPR & Antiparasitic PK (1,004 -> 1,016)

Executed in 3 atomic batches of 4 fully wired workbench tools (2 panels + 2 dialogs per batch; zero-orphan across hub, dialog/panel, MCP adapter/examples, cap-registry, unit tests, wiring/sweep pins, and Playwright UI specs). Clean-room only.

## Track V59-A — Batch 237 (1,004 -> 1,008 tools)
- `S2-467` `tversky-binary-sim` (panel, Statistics & Power): Tversky (1977) asymmetric prototype/variant binary similarity `a / (a + alpha*b + beta*c)`.
- `S2-468` `kuder-richardson-kr20` (panel, Clinical & Method Comparison): Kuder-Richardson Formula 20 (1937) dichotomous test internal consistency reliability.
- `D4-404` `site-seq-offtarget-qc` (dialog, Molecular & Wet Lab): SITE-seq cell-free Cas9 RNP titration mix, enrichment fold QC, and cleavage reproducibility % QC.
- `D4-405` `praziquantel-pk-dosing` (dialog, Pharmacology & Assays): Praziquantel schistosomiasis weight-based dosing, CYP3A4 inducer contraindication gate, and neuro/ocular safety gate.

## Track V59-B — Batch 238 (1,008 -> 1,012 tools)
- `S2-469` `rogot-goldberg-agreement` (panel, Statistics & Power): Rogot & Goldberg (1966) two-category agreement index `A1 = a/(2a+b+c) + d/(2d+b+c)`.
- `S2-470` `kuder-richardson-kr21` (panel, Clinical & Method Comparison): Kuder-Richardson Formula 21 (1937) rapid dichotomous test reliability from K, mean, and total variance.
- `D4-406` `sbliss-dsb-qc` (dialog, Molecular & Wet Lab): sBLISS suspension DSB T7-promoter linker mix, IVT RNA yield QC, and UMI deduplication QC.
- `D4-407` `albendazole-pk-dosing` (dialog, Pharmacology & Assays): Albendazole echinococcosis/neurocysticercosis weight-tiered dosing, fatty-meal check, and LFT/CBC gate.

## Track V59-C — Batch 239 (1,012 -> 1,016 tools)
- `S2-471` `gower-legendre-sim` (panel, Statistics & Power): Gower & Legendre (1986) parametric binary similarity `(a+d)/(a+d+theta*(b+c))`.
- `S2-472` `cicchetti-feinstein-ppos` (panel, Clinical & Method Comparison): Cicchetti & Feinstein (1990) paired positive and negative specific agreement (`P_pos`, `P_neg`).
- `D4-408` `htgts-transloc-qc` (dialog, Molecular & Wet Lab): LAM-HTGTS bait-primer linear amplification mix, junction capture % QC, and translocation complexity QC.
- `D4-409` `ivermectin-pk-dosing` (dialog, Pharmacology & Assays): Ivermectin strongyloidiasis/onchocerciasis weight-based dosing, Loa loa microfilaremia gate, and weight floor gate.
