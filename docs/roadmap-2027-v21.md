# Titer Strategic Roadmap v21 (384 -> 400 Tools, Batches 108-111)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v20.md](roadmap-2027-v20.md).
Sweep 187 fix lane (#887) drains first; Batches 108-111 build on top.

## Track V21-A — PET-PEESE, Mendelian Randomization, Q3D & MACO (Batch 108, `384 -> 388`)

- **`S2-229` (`pet-peese-meta`, panel):** PET/PEESE publication-bias correction, conditional estimate.
- **`S2-230` (`mendelian-randomization-ivw`, panel):** IVW, MR-Egger, weighted median, Cochran Q.
- **`D4-166` (`ich-q3d-elemental-pde`, dialog):** PDE concentration limit, exposure %PDE, max dose.
- **`D4-167` (`cleaning-validation-maco`, dialog):** MACO dose criterion, swab and rinse limits.

## Track V21-B — Rubin Pooling, Cliff Delta, Filter Integrity & Viral Clearance (Batch 109, `388 -> 392`)

- **`S2-231` (`rubin-mi-pooling`, panel):** Rubin multiple-imputation pooling, df, FMI, CI.
- **`S2-232` (`cliff-delta-vargha`, panel):** Cliff's delta, Vargha-Delaney A, CI, magnitude.
- **`D4-168` (`filter-integrity-test`, dialog):** Bubble point, diffusive-flow limit, pressure-hold leak.
- **`D4-169` (`viral-clearance-lrv`, dialog):** Step LRV, max post-step titer, spike dilution.

## Track V21-C — Breusch-Pagan/White, Jarque-Bera, HbA1c & eGFR (Batch 110, `392 -> 396`)

- **`S2-233` (`breusch-pagan-white`, panel):** Breusch-Pagan and White heteroscedasticity LM tests.
- **`S2-234` (`jarque-bera-normality`, panel):** Jarque-Bera from skewness/excess kurtosis.
- **`D4-170` (`hba1c-eag-gmi`, dialog):** eAG (ADAG), GMI from mean glucose, NGSP-to-IFCC.
- **`D4-171` (`egfr-ckdepi`, dialog):** CKD-EPI 2021 creatinine, 2012 cystatin C, absolute GFR.

## Track V21-D — GSEA, DESeq, HER2 FISH & PET SUV (Batch 111, `396 -> 400`)

- **`S2-235` (`gsea-enrichment-score`, panel):** Weighted enrichment score, peak, leading edge.
- **`S2-236` (`deseq-median-ratio`, panel):** DESeq median-of-ratios size factors.
- **`D4-172` (`her2-fish-ratio`, dialog):** HER2/CEP17 ratio group, copy band, amplified fraction.
- **`D4-173` (`pet-suv-percist`, dialog):** SUV, SUL (Janmahasatian LBM), PERCIST threshold.

Sweep 188 audits Batches 108-111 (wiring set-equal at 400, mode typos
fail loudly, caps and finite guards, sweep187 drain chained).
