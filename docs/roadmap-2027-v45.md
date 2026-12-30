# Titer Strategic Roadmap v45 (692 -> 704 Tools, Batches 185-187 — Milestone 700!)

Clean-room GPL-3.0-or-later continuation of [roadmap-2027-v44.md](roadmap-2027-v44.md).

## Baseline Shipped Through Batch 184 (`38518af8`)

- **Scientific Workbench Hub (`WORKBENCH_TOOLS`):** 692 registered, hub-dispatched, MCP-adapted tools across all 5 categories (`Pharmacology & Assays`: 139, `Molecular & Wet Lab`: 187, `Clinical & Method Comparison`: 107, `Statistics & Power`: 216, `Publishing & QC`: 43; `375` panels + `317` dialogs).
- **E2E Surface:** 850 Playwright specs, 5,695 assertions, 2,835 test files, 0 failures.
- **Zero-Orphan Wiring Standard (`2.44.0`):** 22 wiring files per batch (incl. `sweep182/183` category counts and `tests/sweep194/audit-fixes.ts`). Every `ok: true` engine return is wrapped in `finiteOk(...)`.

## Track V45-A — Fisher's Alpha, Chao2 Incidence Richness, iCLIP-seq & Fosfomycin PK (Batch 185, `692 -> 696`)

- **`S2-383` (`fisher-alpha-diversity`, panel, `Statistics & Power`):** Fisher's log-series `α` solved by bisection on `S = α ln(1 + N/α)`, parameter `x = N/(N+α)`, and asymptotic SE.
- **`S2-384` (`chao2-incidence-richness`, panel, `Publishing & QC`):** Chao2 incidence-based richness estimator (`S_obs`, `Q1`, `Q2`, `T` samples) with bias-corrected fallback and Chao 1987 log-normal 95% CI.
- **`D4-320` (`iclip-seq-cdna-calc`, dialog, `Molecular & Wet Lab`):** iCLIP 254 nm UV exposure time, L3 linker ligation master mix scaling, and cDNA circularization/dedup QC.
- **`D4-321` (`fosfomycin-uti-pk`, dialog, `Pharmacology & Assays`):** Fosfomycin oral/IV regimens, CrCl-tiered IV dosing interval gate, and urine `C_max/MIC` check.

## Track V45-B — Smith–Wilson Evenness, Jackknife-2 Richness, NOMe-seq & Dalbavancin PK (Batch 186, `696 -> 700` — Milestone 700!)

- **`S2-385` (`smith-wilson-evenness`, panel, `Statistics & Power`):** Smith–Wilson evenness `E_var = 1 - (2/π) arctan(Var(ln n))` from positive taxon counts.
- **`S2-386` (`jackknife2-richness-est`, panel, `Clinical & Method Comparison`):** Second-order Jackknife incidence richness estimator from `S_obs`, `Q1`, `Q2`, and `k` samples.
- **`D4-322` (`nomeseq-gpcc-calc`, dialog, `Molecular & Wet Lab`):** NOMe-seq M.CviPI GpC methyltransferase mix, bisulfite conversion check, and GCH/WCG ratio QC.
- **`D4-323` (`dalbavancin-pk-dosing`, dialog, `Pharmacology & Assays`):** Dalbavancin single/two-dose ABSSSI regimen, CrCl <30 dose reduction, 30-min IV rate, and `fAUC/MIC`.

## Track V45-C — Hurlbert PIE, ACE Richness, MeRIP-seq & Oritavancin PK (Batch 187, `700 -> 704`)

- **`S2-387` (`hurlbert-pie-calc`, panel, `Statistics & Power`):** Hurlbert's Probability of Interspecific Encounter `PIE = (N/(N-1))(1 - Σ p_i²)` and effective species `1/(1-PIE)`.
- **`S2-388` (`ace-richness-est`, panel, `Clinical & Method Comparison`):** Abundance-based Coverage Estimator (ACE) with rare threshold `k`, `C_ace`, `γ²_ace`, and `S_ace`.
- **`D4-324` (`merip-m6a-peak-calc`, dialog, `Molecular & Wet Lab`):** MeRIP-seq RNA fragmentation mix, anti-m6A IP/Input split, and IP/Input fold enrichment QC.
- **`D4-325` (`oritavancin-pk-dosing`, dialog, `Pharmacology & Assays`):** Oritavancin single 1200 mg IV dose (3 h D5W-only infusion with NS warning), reconstitution, and `fAUC/MIC`.
