# Titer Strategic Roadmap v20 (368 -> 384 Tools, Batches 104-107)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v19.md](roadmap-2027-v19.md).
Sweep 186 fix lanes (#881-#885) drain first; Batches 104-107 build on top.

## Track V20-A — Cuzick, Repeated Median, Hydrogel & Autoclave (Batch 104, `368 -> 372`)

- **`S2-221` (`cuzick-trend-test`, panel):** Cuzick rank trend across ordered groups, exact permutation variance.
- **`S2-222` (`repeated-median-regression`, panel):** Siegel repeated-median robust line, OLS contrast.
- **`D4-158` (`hydrogel-swelling-mesh`, dialog):** Swelling ratio/water content, crosslink density, mesh size.
- **`D4-159` (`autoclave-f0-lethality`, dialog):** F0 lethality, D-value log reduction, required hold time.

## Track V20-B — Dissimilarity, Robust Location, Bioprinting & Endotoxin (Batch 105, `372 -> 376`)

- **`S2-223` (`bray-curtis-jaccard-dissimilarity`, panel):** Bray-Curtis, Ruzicka/Jaccard/Sorensen, Morisita-Horn.
- **`S2-224` (`huber-biweight-location`, panel):** Huber and Tukey biweight M-estimates with MAD scale.
- **`D4-160` (`bioprinting-extrusion-flow`, dialog):** Nozzle shear, filament diameter, print time/volume.
- **`D4-161` (`endotoxin-mvd-lal`, dialog):** Endotoxin limit EL=K/M, maximum valid dilution, dilution check.

## Track V20-C — Boschloo, RERI, FRAP & Residual Solvents (Batch 106, `376 -> 380`)

- **`S2-225` (`boschloo-exact-test`, panel):** Boschloo unconditional exact 2x2 test with Fisher contrast.
- **`S2-226` (`additive-interaction-reri`, panel):** RERI with delta-method CI, attributable proportion, synergy index.
- **`D4-162` (`frap-recovery-diffusion`, dialog):** Soumpasis diffusion, mobile fraction, recovery curve.
- **`D4-163` (`residual-solvent-pde-limit`, dialog):** ICH Q3C option 1 / dose-based PDE limits, exposure %PDE.

## Track V20-D — TDI, GUM Uncertainty, Calcium & Exosomes (Batch 107, `380 -> 384`)

- **`S2-227` (`total-deviation-index`, panel):** TDI90/TDI95 and coverage probability with Wilson CI.
- **`S2-228` (`measurement-uncertainty-gum`, panel):** GUM combined/expanded uncertainty budget with contributions.
- **`D4-164` (`calcium-imaging-dff`, dialog):** deltaF/F0, peak SNR, photobleach correction.
- **`D4-165` (`exosome-isolation-yield`, dialog):** NTA concentration, recovery yield, particle:protein purity.

Sweep 187 audits Batches 104-107 (wiring set-equal at 384, mode typos
fail loudly, caps and finite guards, sweep186 drain fixes chained).
