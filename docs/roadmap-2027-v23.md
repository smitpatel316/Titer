# Titer Strategic Roadmap v23 (416 -> 432 Tools, Batches 116-119)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v22.md](roadmap-2027-v22.md).
Sweep 188 lanes A-E drain first (PRs #890-#894: lab/stats bounds,
header-swallow, scale overflow, display zeroing, whats-new escape);
Batches 116-119 build on top.

## Track V23-A — Theil-Sen, ChIP-qPCR, HPLC Suitability & GCS (Batch 116, `416 -> 420`)

- **`S2-245` (`theil-sen-slope`, panel):** Median pairwise slope/intercept, Kendall tau.
- **`S2-246` (`chip-qpcr-percent-input`, panel):** Percent input, fold over IgG.
- **`D4-182` (`hplc-resolution-plates`, dialog):** Resolution, plates/HETP, USP tailing.
- **`D4-183` (`glasgow-coma-scale`, dialog):** GCS total, severity band, airway threshold.

## Track V23-B — Jonckheere-Terpstra, Fragment Profile, Inhaler & CHA2DS2-VASc (Batch 117, `420 -> 424`)

- **`S2-247` (`jonckheere-terpstra-trend`, panel):** Ordered-alternatives trend test.
- **`S2-248` (`dna-fragment-size-profile`, panel):** Mass-weighted mean/median, threshold fraction.
- **`D4-184` (`inhaler-dose-uniformity`, dialog):** Delivered dose, FPF, uniformity window.
- **`D4-185` (`cha2ds2-vasc-risk`, dialog):** Annual stroke risk, band, age points.

## Track V23-C — D'Agostino-Pearson, Supercoil, Coating & CURB-65 (Batch 118, `424 -> 428`)

- **`S2-249` (`dagostino-pearson-omnibus`, panel):** Skewness/kurtosis omnibus K2.
- **`S2-250` (`plasmid-supercoil-fraction`, panel):** Supercoiled % mean +/- SD.
- **`D4-186` (`tablet-coating-weight-gain`, dialog):** Weight gain, coating mass, batch yield.
- **`D4-187` (`curb65-pneumonia-score`, dialog):** Mortality, disposition band, urea criterion.

## Track V23-D — Heterogeneity I2, Stain Index, ICH Q1B & Wells DVT (Batch 119, `428 -> 432`)

- **`S2-251` (`meta-heterogeneity-i2`, panel):** Cochran Q, I2, DL tau^2, pooled effects.
- **`S2-252` (`antibody-titration-stain-index`, panel):** Stain index, optimal concentration.
- **`D4-188` (`photostability-ich-q1b`, dialog):** Visible/UV exposure vs Q1B targets, exposure time.
- **`D4-189` (`wells-dvt-score`, dialog):** Two/three-tier bands, calf criterion.

Sweep 190 audits Batches 116-119 (wiring set-equal at 432, mode typos
fail loudly, caps and finite guards, sweep188 drain pins stay chained).
