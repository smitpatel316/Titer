# Titer Strategic Roadmap v22 (400 -> 416 Tools, Batches 112-115)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v21.md](roadmap-2027-v21.md).
Sweep 188 fixes drain first (MR-Egger allele orientation, DESeq
header-swallow + column cap, HbA1c eAG positivity, PERCIST >=
threshold, visual-proof6 cold-transform timeout); Batches 112-115
build on top.

## Track V22-A — Ljung-Box/ARCH, Methylation, USP <905> & MELD (Batch 112, `400 -> 404`)

- **`S2-237` (`ljung-box-arch`, panel):** Ljung-Box Q and Engle ARCH-LM residual diagnostics.
- **`S2-238` (`dna-methylation-beta-mvalue`, panel):** Delta-beta, mean delta-M, hyper/hypo counts.
- **`D4-174` (`usp905-content-uniformity`, dialog):** Acceptance value, max SD at L1, stage-2 unit deviation.
- **`D4-175` (`child-pugh-meld`, dialog):** MELD, MELD-Na, Child-Pugh class.

## Track V22-B — Chow Break, VAF, Powder Flow & Gaps (Batch 113, `404 -> 408`)

- **`S2-239` (`chow-structural-break`, panel):** Chow F test between two regression regimes.
- **`S2-240` (`variant-allele-frequency`, panel):** VAF Wilson CI, depth for detection.
- **`D4-176` (`carr-hausner-flow`, dialog):** Carr index, Hausner ratio, angle of repose.
- **`D4-177` (`anion-osmolal-gap`, dialog):** Anion gap (albumin-corrected), calculated osmolality, osmolal gap.

## Track V22-C — Diebold-Mariano, Copy Number, Friability & Electrolytes (Batch 114, `408 -> 412`)

- **`S2-241` (`diebold-mariano-forecast`, panel):** DM test with Newey-West HAC variance.
- **`S2-242` (`copy-number-log2ratio`, panel):** Weighted log2 ratio, fraction altered, amp/del calls.
- **`D4-178` (`tablet-friability-qc`, dialog):** Friability vs 1.0% limit, tensile strength, weight deviation.
- **`D4-179` (`corrected-electrolytes`, dialog):** Corrected sodium/calcium, free-water deficit.

## Track V22-D — Hartung-Knapp, FRiP, Moisture & Oxygenation (Batch 115, `412 -> 416`)

- **`S2-243` (`hartung-knapp-meta`, panel):** DL tau^2, HK t CI, prediction interval.
- **`S2-244` (`atac-chip-frip`, panel):** Fraction of reads in peaks, usable reads.
- **`D4-180` (`moisture-water-activity`, dialog):** Loss on drying, dry-basis moisture, aw band.
- **`D4-181` (`aa-gradient-pf-ratio`, dialog):** A-a gradient, P/F ratio, oxygenation index.

Sweep 189 audits Batches 112-115 (wiring set-equal at 416, mode typos
fail loudly, caps and finite guards, sweep188 fixes pinned).
