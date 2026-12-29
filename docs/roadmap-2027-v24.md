# Titer Strategic Roadmap v24 (432 -> 448 Tools, Batches 120-123)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v23.md](roadmap-2027-v23.md).
Sweep 189 lanes A-E drain first (PRs #896-#900: stats/lab bounds,
header-swallow, scale overflow, display zeroing, JT/tau-b, lane-E
BP/JB/repeated-median/DESeq/HbA1c fixes); Batches 120-123 build on top.

## Track V24-A — Prediction Error, Seahorse OCR, Cleanroom & NEWS2 (Batch 120, `432 -> 436`)

- **`S2-253` (`prediction-error-metrics`, panel):** RMSE/MAE/bias/R2/MAPE.
- **`S2-254` (`seahorse-ocr-bioenergetics`, panel):** Mito stress-test components.
- **`D4-190` (`cleanroom-iso-class`, dialog):** ISO 14644-1 classes, GMP grade.
- **`D4-191` (`news2-early-warning`, dialog):** NEWS2 bands, red flag, monitoring.

## Track V24-B — Mutual Information, Library Molarity, PK/PD & Fibrosis (Batch 121, `436 -> 440`)

- **`S2-255` (`mutual-information-contingency`, panel):** MI bits, entropies, NMI.
- **`S2-256` (`dna-library-molarity`, panel):** nM from ng/uL + fragment size.
- **`D4-192` (`pkpd-target-attainment`, dialog):** %fT>MIC, AUC/MIC, Cmax/MIC.
- **`D4-193` (`liver-fibrosis-scores`, dialog):** FIB-4/APRI/NFS bands.

## Track V24-C — Effective Sample Size, CFSE, Insulin & PHQ/GAD (Batch 122, `440 -> 444`)

- **`S2-257` (`effective-sample-size-weights`, panel):** Kish ESS, design effect.
- **`S2-258` (`cfse-division-index`, panel):** Division/proliferation indices.
- **`D4-194` (`insulin-tdd-rules`, dialog):** 1800/500 rules, basal share.
- **`D4-195` (`phq9-gad7-severity`, dialog):** PHQ-9/GAD-7/PHQ-2 bands.

## Track V24-D — Partial Correlation, Annexin V, Rumack-Matthew & Risk Bands (Batch 123, `444 -> 448`)

- **`S2-259` (`partial-correlation-r`, panel):** Partial r from pairwise r, Fisher CI.
- **`S2-260` (`annexin-v-apoptosis-quadrants`, panel):** Apoptosis quadrant %.
- **`D4-196` (`acetaminophen-rumack-matthew`, dialog):** 150-line at 4/8/12 h.
- **`D4-197` (`abcd2-hasbled-caprini`, dialog):** TIA/bleeding/VTE risk bands.

Sweep 191 audits Batches 120-123 (wiring set-equal at 448, mode typos
fail loudly, caps and finite guards, sweep189 drain pins stay chained).
