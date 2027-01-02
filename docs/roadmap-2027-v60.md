# Titer Roadmap v60 — Psychometric Reliability, SEM Composite Validity, In-Situ DSB Capture & Antiprotozoal PK (1,016 -> 1,028)

Executed in 3 atomic batches of 4 fully wired workbench tools (2 panels + 2 dialogs per batch; zero-orphan across hub, dialog/panel, MCP adapter/examples, cap-registry, unit tests, wiring/sweep pins, and Playwright UI specs). Clean-room only.

## Track V60-A — Batch 240 (1,016 -> 1,020 tools)
- `S2-473` `pearson-heron-cos` (panel, Statistics & Power): Pearson & Heron (1913) cosine tetrachoric approximation `cos(pi*sqrt(bc)/(sqrt(ad)+sqrt(bc)))`.
- `S2-474` `joreskog-rho-rel` (panel, Clinical & Method Comparison): Werts, Linn & Joreskog (1974) composite reliability `rho_c` and Fornell-Larcker AVE from standardized factor loadings.
- `D4-410` `dsbcapture-seq-qc` (dialog, Molecular & Wet Lab): DSBCapture in situ DSB end-repair/A-tailing mix, P5-adapter capture fold QC, and break-precision % QC.
- `D4-411` `nitazoxanide-pk-dosing` (dialog, Pharmacology & Assays): Nitazoxanide age-tiered antiprotozoal dosing, food co-administration check, and protein-binding DDI gate.

## Track V60-B — Batch 241 (1,020 -> 1,024 tools)
- `S2-475` `flanagan-rulon-rel` (panel, Statistics & Power): Flanagan (1937) / Rulon (1939) split-half reliability `1 - Var(D)/Var(T)`.
- `S2-476` `kristof-three-part-rel` (panel, Clinical & Method Comparison): Kristof (1974) congeneric three-part reliability from part covariances `c12, c13, c23` and total variance.
- `D4-412` `break-seq-dsb-qc` (dialog, Molecular & Wet Lab): Break-seq agarose-plug DSB end-labeling mix, plug DNA integrity QC, and peak-overlap % QC.
- `D4-413` `miltefosine-pk-dosing` (dialog, Pharmacology & Assays): Miltefosine leishmaniasis weight-tiered dosing, teratogenicity/contraception gate, and hepatic/renal gate.

## Track V60-C — Batch 242 (1,024 -> 1,028 tools)
- `S2-477` `livingston-k2-rel` (panel, Statistics & Power): Livingston (1972) criterion-referenced reliability `k^2` around mastery/clinical cutoff `C`.
- `S2-478` `holsti-coder-agree` (panel, Clinical & Method Comparison): Holsti (1969) inter-coder reliability `2*M / (N1 + N2)` for unequal coding totals.
- `D4-414` `gotis-offtarget-qc` (dialog, Molecular & Wet Lab): GOTI two-cell embryo injection mix, FACS tdTomato+ purity % QC, and SNV enrichment QC.
- `D4-415` `benznidazole-pk-dosing` (dialog, Pharmacology & Assays): Benznidazole Chagas disease weight-based dosing, dermatologic/neuropathy toxicity gate, and alcohol/disulfiram gate.
