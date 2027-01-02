# Titer Roadmap 2027 — v67 (Cluster Validation, 3D Chromatin & Antimalarial PK)

- **Baseline:** Titer `2.58.0` on `main` (`1,100` verified workbench tools: `507` panels + `593` dialogs; Roadmap v66 Milestone 1,100 complete through Batch 260).
- **Target:** `1,112` verified workbench tools (`+12` across 3 atomic, zero-orphan, squash-merged batches of 4 tools each: Batches 261–263).
- **Clean-room invariant:** Every engine, UI panel/dialog, MCP adapter, unit test, and Playwright spec is clean-room GPL-3.0-or-later with strict `finiteOk` wrapping, overflow/underflow scaling, explicit enum validation, full UI parameter exposure, visible `<label>` + `aria-label`, and `TableData` export.

## Track V67-A — Batch 261 (`1,100 -> 1,104`)
- **S2-515 `silhouette-cluster-score`** (*Statistics & Power* panel): Rousseeuw (1987) cluster silhouette width ($s$), per-cluster mean silhouette, negative-silhouette count, and structure strength band.
- **S2-516 `cophenetic-corr-tree`** (*Clinical & Method Comparison* panel): Sokal & Rohlf (1962) cophenetic correlation coefficient ($c$), $c^2$, and ultrametric distance RMSE.
- **D4-452 `three-c-qpcr-loop-qc`** (*Molecular & Wet Lab* dialog): 3C-qPCR restriction digestion efficiency, BAC standard-curve PCR efficiency, and normalized relative crosslinking frequency.
- **D4-453 `quinine-pk-dosing`** (*Pharmacology & Assays* dialog): WHO IV quinine dihydrochloride loading/maintenance severe malaria dosing, oral quinine sulfate 7-day regimen, and hypoglycemia/QTc/cinchonism safety gate.

## Track V67-B — Batch 262 (`1,104 -> 1,108`)
- **S2-517 `dunn-cluster-index`** (*Statistics & Power* panel): Dunn (1974) cluster validity index ($D$) with selectable single-linkage or centroid inter-cluster separation over maximum intra-cluster diameter.
- **S2-518 `clark-evans-nn-index`** (*Clinical & Method Comparison* panel): Clark & Evans (1954) spatial nearest-neighbor index ($R$) with optional Donnelly (1978) edge correction and two-sided $z$-test.
- **D4-454 `gam-3d-cryosection-qc`** (*Molecular & Wet Lab* dialog): Genome Architecture Mapping (GAM) nuclear-profile (NP) collection planner, genomic window detection QC, and SLICE/co-segregation QC.
- **D4-455 `amodiaquine-pk-dosing`** (*Pharmacology & Assays* dialog): Artesunate-amodiaquine (ASAQ) WHO weight-band 3-day dosing, tablet supply planner, and agranulocytosis/hepatotoxicity/CYP2C8 safety gate.

## Track V67-C — Batch 263 (`1,108 -> 1,112`)
- **S2-519 `hartigan-cluster-rule`** (*Statistics & Power* panel): Hartigan's (1975) $H(k)$ cluster-count stopping criterion, SSE reduction %, and approximate incremental $F$-ratio.
- **S2-520 `krzanowski-lai-cluster`** (*Clinical & Method Comparison* panel): Krzanowski & Lai (1988) $KL(k)$ cluster selection index from consecutive within-cluster dispersions $W_{k-1}, W_k, W_{k+1}$.
- **D4-456 `chart-seq-lncrna-qc`** (*Molecular & Wet Lab* dialog): CHART-Seq antisense capture-oligo mix planner, RNase H elution recovery QC, and lncRNA chromatin-enrichment QC.
- **D4-457 `piperaquine-pk-dosing`** (*Pharmacology & Assays* dialog): Dihydroartemisinin-piperaquine (DHA-PPQ) WHO revised weight-band dosing, fasting administration schedule, and QTcF/repeat-course safety gate.
