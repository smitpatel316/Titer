# Titer Strategic Roadmap v25 (448 -> 464 Tools, Batches 124-127)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v24.md](roadmap-2027-v24.md).
Sweep 192 audits Batches 120-123 + the sweep189 drain first (MAPE
overflow, Seahorse spare-capacity overflow/warning, cleanroom
first-class band, normalized-MI clamp); Batches 124-127 build on top.

## Track V25-A — Point-Biserial, A260 Purity, QTc & Sepsis Scores (Batch 124, `448 -> 452`)

- **`S2-261` (`point-biserial-correlation`, panel):** Binary/continuous r, means, t.
- **`S2-262` (`a260-purity-ratios`, panel):** A260/A280, A260/A230, dsDNA ng/uL.
- **`D4-198` (`qtc-correction-bands`, dialog):** QTc bands, delta thresholds, RR to HR.
- **`D4-199` (`qsofa-sirs-sepsis`, dialog):** qSOFA/SIRS/SOFA bands.

## Track V25-B — Eta/Omega, Master Mix, Opioid MME & Charlson (Batch 125, `452 -> 456`)

- **`S2-263` (`eta-omega-squared`, panel):** Partial eta2/omega2/Cohen f from F.
- **`S2-264` (`pcr-master-mix`, panel):** Component volumes scaled with overage.
- **`D4-200` (`opioid-mme-bands`, dialog):** MME/day bands, oxy/hydrocodone conversion.
- **`D4-201` (`charlson-comorbidity`, dialog):** Score bands, age points, 10-year survival.

## Track V25-C — Cohen h, Transformation, Statin & Cognition (Batch 126, `456 -> 460`)

- **`S2-265` (`cohen-h-proportions`, panel):** Arcsine effect size, RD, odds ratio.
- **`S2-266` (`bacterial-transformation-efficiency`, panel):** cfu/ug DNA.
- **`D4-202` (`statin-intensity-bands`, dialog):** Atorva/rosuva/simvastatin intensity.
- **`D4-203` (`mmse-moca-cognitive`, dialog):** MMSE/MoCA/Mini-Cog bands.

## Track V25-D — NNT, Glucose-Lactate, Benzo & ADL (Batch 127, `460 -> 464`)

- **`S2-267` (`nnt-arr`, panel):** ARR, RRR, NNT/NNH from event rates.
- **`S2-268` (`glucose-lactate-flux`, panel):** Lactate yield vs theoretical max 2.
- **`D4-204` (`benzodiazepine-equivalents`, dialog):** Diazepam-equivalent doses.
- **`D4-205` (`barthel-adl-bands`, dialog):** Barthel/Katz/Lawton bands.

Sweep 193 audits Batches 124-127 (wiring set-equal at 464, mode typos
fail loudly, caps and finite guards, sweep192 pins stay chained).
