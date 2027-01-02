# Titer Roadmap v61 — Multi-Part Psychometrics, Targeted CRISPR Structural-Variant QC & Neglected-Disease PK (1,028 -> 1,040)

Executed in 3 atomic batches of 4 fully wired workbench tools (2 panels + 2 dialogs per batch; zero-orphan across hub, dialog/panel, MCP adapter/examples, cap-registry, unit tests, wiring/sweep pins, and Playwright UI specs). Clean-room only.

## Track V61-A — Batch 243 (1,028 -> 1,032 tools)
- `S2-479` `raju-beta-rel` (panel, Statistics & Power): Raju (1977) beta reliability coefficient for unequal-length subtests.
- `S2-480` `perreault-leigh-ir` (panel, Clinical & Method Comparison): Perreault & Leigh (1989) nominal inter-coder reliability index `I_r`.
- `D4-416` `uditas-edit-qc` (dialog, Molecular & Wet Lab): UDiTaS Tn5 tagmentation mix, structural-variant junction capture % QC, and UMI deduplication QC.
- `D4-417` `nifurtimox-pk-dosing` (dialog, Pharmacology & Assays): Nifurtimox Chagas disease weight-tiered dosing, CNS/neuropathy gate, and porphyria/alcohol contraindication gate.

## Track V61-B — Batch 244 (1,032 -> 1,036 tools)
- `S2-481` `mosier-composite-rel` (panel, Statistics & Power): Mosier (1943) reliability of a weighted composite score.
- `S2-482` `swaminathan-hambleton-k` (panel, Clinical & Method Comparison): Swaminathan, Hambleton & Algina (1974) mastery-classification consistency `P_o` and `k_m`.
- `D4-418` `cast-seq-offtarget-qc` (dialog, Molecular & Wet Lab): CAST-Seq decoy-oligo LM-PCR mix, translocation hotspot fold QC, and aberration sensitivity QC.
- `D4-419` `triclabendazole-pk-dosing` (dialog, Pharmacology & Assays): Triclabendazole fascioliasis weight-based dosing, QTc prolongation gate, and biliary/hepatic gate.

## Track V61-C — Batch 245 (1,036 -> 1,040 tools)
- `S2-483` `angoff-split-rel` (panel, Statistics & Power): Angoff (1953) non-parallel split-half reliability `4*Cov / (Var_T - (Var_1 - Var_2)^2/Var_T)`.
- `S2-484` `gilmer-feldt-rel` (panel, Clinical & Method Comparison): Gilmer & Feldt (1983) congeneric multi-part reliability coefficient.
- `D4-420` `pem-seq-dsb-qc` (dialog, Molecular & Wet Lab): PEM-seq biotinylated primer-extension mix, editing/translocation ratio QC, and RMB deduplication QC.
- `D4-421` `paromomycin-pk-dosing` (dialog, Pharmacology & Assays): Paromomycin luminal amebiasis/giardiasis weight-based dosing, intestinal ulceration absorption gate, and renal/ototoxicity gate.
