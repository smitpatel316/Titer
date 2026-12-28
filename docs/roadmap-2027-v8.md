# Titer Strategic Roadmap v8 (2029 Continuation)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027.md](roadmap-2027.md) through [roadmap-2027-v7.md](roadmap-2027-v7.md).

## Baseline Shipped Through Batch 67 (`91d99487`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 216 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 28, `Molecular & Wet Lab`: 62, `Clinical & Method Comparison`: 21, `Statistics & Power`: 96, `Publishing & QC`: 9).
- **Zero-Orphan Wiring Standard:** Every suite ships atomically with engine + React panel/dialog + strict finite numeric validation (`role="alert"`) + unit pin (`package.json` script & test chain) + `scripts/scoped-gate.mjs` leg + `src/lib/lab-workbench-registry.ts` entry + `src/components/lab-workbench-dialog.tsx` dispatch/mount + `src/lib/workbench-calculator.ts` adapter & MCP example + `src/lib/cap-registry.ts` `SMALL_INPUT_PARSERS` entries + updated hub count pins + Playwright E2E spec.

## Track V8-A — Clinical Detection Limits, Integrity Audit, Proteomics & DMPK (Batch 68, `216 -> 220` tools)

- **`S2-149` (`clsi-ep17-lob-lod`, panel):** CLSI EP17-A2 Limit of Blank (LoB) & Limit of Detection (LoD) — parametric & nonparametric rank-interpolated LoB, pooled low-level SD, and $c_p$-adjusted LoD.
- **`S2-150` (`grim-sprite-audit`, panel):** GRIM & GRIMMER granularity/consistency audit for reported integer-scale means and SDs (exact sum-of-squares parity and minimum integer variance bounds).
- **`D4-86` (`silac-tmt-proteomics`, dialog):** SILAC heavy/light incorporation & cell doublings, TMT isobaric multiplexing reagent prep, and trypsin/DTT/IAA digestion recipe calculator.
- **`D4-87` (`in-vitro-clint-ivive`, dialog):** Microsomal $CL_{\text{int}}$ IVIVE scaling, well-stirred hepatic blood clearance & extraction ratio ($E_H, F_H$), and Hallifax–Houston $f_{u,\text{mic}}$ prediction.

## Track V8-B — SPC Attribute Charts, Sequential Testing, Permeability & Peptide Physics (Batch 69, `220 -> 224` tools)

- **`S2-151` (`shewhart-p-u-chart`, panel):** Variable-subgroup Shewhart p- and u-charts with Laney $\sigma_z$ overdispersion factor.
- **`S2-152` (`sequential-sprt-wald`, panel):** Wald Sequential Probability Ratio Test (SPRT) for Binomial and Normal streams with exact ASN.
- **`D4-88` (`caco2-papp-efflux`, dialog):** Caco-2 $P_{\text{app}}$ AB/BA permeability, efflux ratio, Transwell recovery, and TEER tight-junction QC.
- **`D4-89` (`isoelectric-charge-peptide`, dialog):** Strict IUPAC peptide net charge/pI, Pace 280 nm extinction coefficients, and Kyte–Doolittle hydropathy/aliphatic index.

## Track V8-C — Upcoming Queue (Batch 70, `224 -> 228` tools)

- **`simon-two-stage-trial`:** Simon's optimal & minimax Phase II two-stage oncology trial designs.
- **`nelson-aalen-hazard`:** Nelson–Aalen cumulative hazard & Fleming–Harrington survival estimator with Greenwood/Aalen 95% CIs.
- **`electroporation-field`:** Electroporation field strength, RC decay time constant, and energy density calculator.
- **`bioprocess-oxygen-mass-transfer`:** Bioreactor $k_La$, oxygen transfer rate (OTR), and power-per-volume ($P/V$) scale-up.
