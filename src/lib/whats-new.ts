// In-app "What's new" (seq 453, 2.0 launch): the visible close of the
// feedback loop — what shipped, in the app, so a user who reported
// something can see it land. One entry per release, newest first;
// Help ▸ What's New re-opens the dialog on demand, and it auto-shows
// once per version (the seen record below) after an update.
//
// What the dialog shows is only the entries newer than the version
// whose news was last shown (most recent first, max 3) — a user who
// updates every release sees one entry; one who skipped a release sees
// what they missed, never the whole history. The seen record is the
// previously-installed version for this purpose: it names the version
// the user was on when the news last showed. Older notes live on
// GitHub releases, linked from the dialog footer.
//
// The seen record is a localStorage key holding the last version whose
// news was shown, mirroring the startup guide's seen record
// (src/lib/startup-guide.ts): only an explicit match counts as seen, so
// no record, a garbled record or a refusal-shaped value all show the
// news — a bad value never silently takes it away. The helpers never
// throw (no localStorage in tests, private mode, or a full store).
//
// Entries are seeded from the release notes. The newest entry must
// name the version in package.json — pinned by the seq 542 check in
// tests/checks.ts, so a release can never again ship showing the
// previous version's news (2.0.0 shipped with only the 1.9.0 entry).

import pkg from "../../package.json" with { type: "json" };
const version = pkg.version;
import { isNewer } from "./version";

/** One release's news: the version it shipped in, a headline, and the
 *  few lines a user would care about. */
export interface WhatsNewEntry {
  version: string;
  title: string;
  items: string[];
}

/** The news, newest first. */
export const WHAT_S_NEW: WhatsNewEntry[] = [
  {
    version: "2.59.0",
    title: "Titer 2.59.0 \u2014 Scientific Workbench grows to 1124 tools (Batches 227-262)",
    items: [
      "The Scientific Workbench hub of 1124 tools adds 156 new calculators in Batches 227-262 \u2014 primer mass per reaction, centrifuge tube count, sequencing total bases, buffer salt mass, infusion duration, tablet total strength, dose interval count, bioavailability absorbed dose, lean mass from fat, step total distance, sleep total minutes, fluid intake per kg, variance from standard deviation, range from extremes, standard error from SD, and z score value calculators, plus roadmap v56-v67 panels and dialogs for binary association indices (Faith, Dennis, Fossum, Digby, Eyraud, tetrachoric, Hamming, Holley-Guilford, Scott pi, Bennett S, Stiles, Tarwid, McConnaughey, Austin-Colwell, Sorgenfrei, Bangdiwala, Loevinger, Fager-McGowan, Tversky, Kuder-Richardson KR20/KR21, Rogot-Goldberg, Gower-Legendre, Cicchetti-Feinstein), RNA QC (DMS-MaPseq, PARIS duplex, kethoxal, hiCLIP, BLESS DSB, GUIDE-seq off-target, Digenome-seq, CIRCLE-seq, DISCOVER-seq, SITE-seq, sBLISS, HTGTS), and PK dosing (cefoxitin, ceftaroline, pentamidine, atovaquone, pyrimethamine, dapsone, primaquine, artesunate, mefloquine, praziquantel, albendazole, ivermectin) \u2014 each with visible labels on every input and finite/range guards, runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 210 audit fixes ride along: quinine IV and other weight-based doses are capped and delivered-dose warnings surface capsule/tablet rounding; melarsoprol and other safety gates are reachable by AI assistants; dialogs no longer fabricate default inputs; zero-valid, overflow, degenerate and inconsistent inputs compute or error honestly instead of fabricating results.",
      "Sweep 208 audit fixes ride along: zero is accepted where the result is defined as zero (antibody concentration, daily calorie deficit, media per flask, DNA loading volume, enzyme volume, minutes per session, dose, volume per bag, and run in rise mode) while division directions still reject zero denominators and nonnumeric zero-like inputs still reject; medication course days accepts fractional tablets per day such as half-tablet dosing, with labels updated to match; and exact integer results above six significant figures display exactly instead of rounding at six significant figures.",
    ],
  },
  {
    version: "2.58.0",
    title: "Titer 2.58.0 \u2014 Scientific Workbench grows to 968 tools (Batch 226)",
    items: [
      "The Scientific Workbench hub of 968 tools adds 16 new calculators in Batch 226 \u2014 antibody mass per sample, body fat mass, calorie deficit total, clearance per kg, confidence interval width, culture flask count, DNA mass per lane, enzyme units per reaction, exercise session total duration, exposure per dose, infusion bag count, mean from total, medication course days, protein intake per kg, residual value, and slope from rise over run \u2014 each with two modes, visible labels on every input, and finite/range guards, runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 207 audit fixes ride along: exact whole counts at large magnitude (aliquot count, cumulative-dose cycles, gel buffer count, percentile count below) are accepted with a scale-aware tolerance instead of being rejected by float dust below one ulp, while genuinely fractional implied counts still reject; aliquot count and percentile count below display exactly instead of rounding to six significant figures; and the displayed percentile rank percent round-trips, so re-entering it recovers the same whole count below.",
    ],
  },
  {
    version: "2.57.0",
    title: "Titer 2.57.0 \u2014 Scientific Workbench grows to 952 tools (Batch 225)",
    items: [
      "The Scientific Workbench hub of 952 tools adds 16 new calculators in Batch 225 \u2014 aliquot count, ankle-brachial index, cumulative dose, drug amount per vial, ejection fraction percent, gel buffer volume, half-life count, heart rate reserve, margin of error, percentile rank percent, plasmid mass per reaction, protein yield per litre, t statistic for a mean difference, variance of the mean, waist-hip ratio, and weight-based infusion rate \u2014 each with two modes, visible labels on every input, and finite/range guards, runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 206 audit fixes ride along: Batch 224 results far outside the paired mode's input domain (bioavailability percent/oral AUC, A260 absorbance, elimination rate/half-life, F ratio/first variance, gel migration rate, incubation minutes per cycle, tidal volume, peak/trough ratio, variance/mean ratio/variance, volume of distribution/concentration, water intake per kg/total) are rejected instead of exported as valid, with exact-boundary round trips preserved; whole total cells and time in bed return exact integers; pooled two-sample degrees of freedom requires at least two per sample; peak concentration must be at least the trough (ratio at least 1); fractional average breath rates are allowed; viability percent strictly below 100 never displays as exactly 100; and whole counts (total cells, degrees of freedom, second sample size, sample total, time in bed) display exactly.",
    ],
  },
  {
    version: "2.56.0",
    title: "Titer 2.56.0 \u2014 Scientific Workbench grows to 936 tools (Batch 224)",
    items: [
      "The Scientific Workbench hub of 936 tools adds 16 new calculators in Batch 224 \u2014 molecular (incubation total duration, cell viability percent, DNA concentration from A260, gel run distance), pharmacology (volume of distribution, elimination rate constant, bioavailability percent, peak/trough ratio), clinical (pulse pressure, minute ventilation, water intake per kg, sleep efficiency percent), and statistics (F ratio of variances, two-sample degrees of freedom, sample total from groups, variance/mean ratio) \u2014 each with two modes, visible labels on every input, and finite/range guards, runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 205 audit fixes ride along: Batch 223 inverse results far outside the forward input domain (AUC segment/average, cell suspension volume/concentration, gel per-well volume, hydration rate/total, infusion rate, protein grams, RNA yield/total, dilution factor, sleep duration/cycle, sum of squares, BSA dose, proportion total) are rejected instead of exported as valid; zero total cells, gel volume, total calories, sleep cycle/duration and expected-count total are allowed where the result is defined; proportion-total requires at least one success and returns the whole total exactly; percent/proportion results strictly below 100 or 1 never display as exactly the cap; and exact-boundary dilution factor and dose per square metre survive floating-point error at the inclusive cap.",
    ],
  },
  {
    version: "2.55.0",
    title: "Titer 2.55.0 \u2014 Scientific Workbench grows to 920 tools (Batch 223)",
    items: [
      "The Scientific Workbench hub of 920 tools adds 16 new calculators in Batch 223 \u2014 molecular (cell suspension volume, sample dilution factor, gel well volume, RNA yield per million cells), pharmacology (infusion total volume, surface area dose total, AUC trapezoid segment, percent remaining), clinical (heart rate period, protein calorie grams, sleep cycle duration, hydration rate), and statistics (SD/variance, proportion percent, sum of squares mean, expected count from proportion) \u2014 each with two modes, visible labels on every input, and finite/range guards, runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 204 audit fixes ride along: Batch 222 inverse results far outside the forward input domain (implied volume, dose, interval, intake, dye, sample, quartiles, odds, mass, period, rate, stride, strength, Fahrenheit) are rejected instead of exported as valid; zero volume/dose/concentration/mass/distance/strength and zero probability/odds are allowed where the result is defined; whole-cells-needed no longer undercounts a real fraction just above an integer; and odds-from-probability never displays probability as exactly 1 for large finite odds.",
    ],
  },
  {
    version: "2.54.0",
    title: "Titer 2.54.0 \u2014 Scientific Workbench grows to 904 tools (Batch 222)",
    items: [
      "The Scientific Workbench hub of 904 tools adds 16 new calculators in Batch 222 \u2014 molecular (culture media volume, glycerol stock percent, protein loading mass, gel loading dye volume), pharmacology (dose interval frequency, tablet total dose, mg/mL to ug/mL concentration, daily dose total), clinical (fluid balance net, respiratory period, Fahrenheit/Celsius temperature, step count distance), and statistics (midrange, range width, odds from probability, interquartile range) \u2014 each with two modes, visible labels on every input, and finite/range guards, runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 203 audit fixes ride along: geometric/harmonic mean, RMS, urine rate, free-drug, receptor, DNA and antibiotic arithmetic preserve representable tiny results instead of underflowing to zero; impossible antibiotic dilutions (target above stock, stock volume above final volume) are rejected while zero target is allowed; percent-error inverse accepts below -100 for negative true values (only exactly -100 rejected); cell seeding requires integer counts and reports whole cells needed, zero DNA mass/amount is allowed; inverse results outside the forward domain (gel percent, implied heart rate, final weight, BUN, implied mean/RMS values) are rejected; and small nonzero Batch 221 results are no longer display-zeroed in tables or dialogs (significant-figure formatting throughout).",
    ],
  },
  {
    version: "2.53.0",
    title: "Titer 2.53.0 \u2014 Scientific Workbench grows to 888 tools (Batch 221)",
    items: [
      "The Scientific Workbench hub of 888 tools adds 16 new calculators in Batch 221 \u2014 wet-lab (antibiotic stock volume, cell seeding density, DNA amount in pmol, gel agarose mass), pharmacology (free drug concentration, percent inhibition, receptor occupancy, steady-state concentration), clinical (BUN/creatinine ratio, shock index, urine output rate, weight change percent), and statistics (coefficient of determination, geometric mean, harmonic mean, root mean square) \u2014 each with two modes, visible labels on every input, and finite/range guards, runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 202 audit fixes ride along: glucose-corrected sodium no longer errors below 100 mg/dL glucose (no correction instead), negative corrected/implied calcium is rejected while exact-zero boundary results are kept, percent error handles negative true values and its inverse cannot fabricate a zero true value, PCR mastermix reports whole reactions supported with the exact quotient unrounded, SEM requires integer n of at least 2, Beer-Lambert and titration arithmetic preserve representable results at magnitude extremes, the NNT overflow bound reads >1.79e308, and small nonzero Batch 220 results are no longer display-zeroed in tables or dialogs (significant-figure formatting throughout).",
    ],
  },
  {
    version: "2.52.0",
    title: "Titer 2.52.0 \u2014 Scientific Workbench grows to 872 tools (Batch 220)",
    items: [
      "The Scientific Workbench hub of 872 tools adds 16 new calculators in Batch 220 \u2014 molecular and wet-lab (centrifuge RCF/RPM, Beer-Lambert absorbance, PCR mastermix volume, titration molarity), pharmacology (infusion rate mL/h, weight-based dose mg/kg, extraction ratio, therapeutic index), clinical (albumin-corrected calcium, glucose-corrected sodium, cardiac output/stroke volume, target heart rate), and statistics (standard error of the mean, signed percent error, weighted mean, linear interpolation) \u2014 each with two modes, visible labels on every input, and finite/range guards, runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 201 audit fixes ride along: odds/risk ratios survive extreme 2x2 cells in log form with an honest >1.79e308 bound and integer cell counts; harm-direction risk difference reads NNH (equal rates: no finite NNT, shown not crashed), NNT rounded up to whole people without float-ceiling error; CI for a mean warns at small n and keeps endpoint precision; Devine/Mifflin constants are exact-value checked and adjusted BW warns at/below ideal; zero colonies read as a detection limit in the dialog; solute/stock arithmetic preserves representable results at magnitude extremes; small nonzero half-life/loading/maintenance/percent-solution/BSA values are not display-zeroed, the waist-height band label has no 0.59-0.6 gap, drop factor shows the whole-drop rate, and the sweep 199 overflow sentinel is the true >1.79e308 bound.",
    ],
  },
  {
    version: "2.51.0",
    title: "Titer 2.51.0 \u2014 Scientific Workbench grows to 856 tools (Batch 219)",
    items: [
      "The Scientific Workbench hub of 856 tools adds 16 new calculators in Batch 219 \u2014 molecular and wet-lab (agar plate CFU, stock dilution C1V1=C2V2, solute molarity/mass, percent w/v), pharmacology (drop factor, half-life decay, loading dose/Vd, maintenance rate/Css), clinical (BSA Mosteller, Devine IBW/adjusted BW, waist-height ratio, Mifflin-St Jeor BMR/TDEE), and statistics (odds/risk ratio 2x2, ARR/NNT, pooled SD/Cohen d, CI for a mean) \u2014 each with two modes, visible labels on every input, and finite/range guards, runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 200 audit fixes ride along: exact-multiple aliquot/vial counts no longer under- or over-count on float roundoff (and genuine large-value deficits/excesses are not snapped away); percent/fold change keep a representable log2FC when the fold overflows, with an honest >1.79e308 bound; SEM 95% CI warns for small n; S/F ratio cautions above SpO2 97% and shock index 0.5-0.7 reads NORMAL; BMI healthy max matches the Healthy class boundary, urine/BMI/z displays no longer round across thresholds, small nonzero values are not display-zeroed, implausible ultrapure resistivity and fractional tablet supply are caught, and the freeze-thaw gate reads AT LIMIT at max cycles.",
    ],
  },
  {
    version: "2.50.0",
    title: "Titer 2.50.0 \u2014 Scientific Workbench grows to 840 tools (Batch 218)",
    items: [
      "The Scientific Workbench hub of 840 tools adds 16 new calculators in Batch 218 \u2014 molecular and wet-lab QC (pipette accuracy, aliquot freeze-thaw planner, conductivity/TDS water QC, balance minimum weight), pharmacology and assay checks (AUC dose-clearance, tablet-splitting dose, dose banding, vial wastage), clinical and method-comparison checks (mean arterial pressure, urine output/oliguria, adult BMI class, oxygenation index), and statistics checks (diagnostic likelihood ratio, coefficient of variation, percent change/fold change, z-score reference) \u2014 each with two modes, visible labels on every input, and finite/range guards, runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 199 audit fixes ride along: Phi chi-square, Sokal-Sneath-3 ratio, Ruzicka/Steinhaus exported sums and Lennon denominator stay honest at extreme magnitudes (null with >1.8e308 shown instead of rejecting valid results or exporting silently scaled sums); delamanid 20-<30 kg asymmetric 50+25 mg band no longer exports a misleading twice-daily dose; TMP-SMX nearest-half rounding is consistent per-dose and daily, with a do-not-dispense-zero warning below half a tablet; teicoplanin loading, dalbavancin infusion and caspofungin infusion second inputs are real labeled inputs; accessible labels on every control in 28 recently changed dialogs.",
    ],
  },
  {
    version: "2.49.0",
    title: "Titer 2.49.0 \u2014 Scientific Workbench stays at 824 tools, sweep 198 clinical fixes",
    items: [
      "The Scientific Workbench hub of 824 tools gets a clinical-wiring pass (142 MCP tools, 96 on by default): caspofungin weight and enzyme-inducer inputs now drive the maintenance dose with EU SmPC / US label rules named per Child-Pugh band; TMP-SMX tablets derive from the current renal-adjusted weight dose (no stale tablet state, renal factor combined or explicitly not applied, fractional-tablet rounding shown); clindamycin and doxycycline adult regimens ignore stale pediatric weight, cap verdicts and capped-dose flags show in the dialog, and formerly silent second inputs (IV dose, fAUC daily dose/CL/fu) are real labeled inputs.",
      "Sweep 198 audit fixes ride along: Sorensen-Dice binary note carries its factor 2, Cole/Forbes/Gilbert/Sokal-Sneath-3/5 stay finite and correct at extreme count ratios, ethionamide/prothionamide supply counts match the finalized whole-tablet dose with the rounded dose and warning shown in the dialog, visible labels on assay and TB dialog second inputs, and historical What's New hub counts pinned exactly as shipped (2.47.0 = 788 tools, 2.48.0 = 824).",
    ],
  },
  {
    version: "2.48.0",
    title: "Titer 2.48.0 \u2014 Scientific Workbench grows to 824 tools (Batches 209-217)",
    items: [
      "The Scientific Workbench hub of 824 tools adds 36 new calculators across Batches 209-217 (Roadmap v53-v55) \u2014 binary association and forecast-skill suite (Anderberg, Braun-Blanquet, Cole, Doolittle, Forbes, Gilbert, Heidke, Jaccard binary distance, Kulczynski binary, Michael, Ochiai binary, Peirce, Simpson beta, Sokal-Sneath 2-5, Yule Y); nascent-RNA and chromatin QC planners (ATAC mitochondrial, DNase HS peak, GRO-seq run-on, icSHAPE, NET-seq Pol II, PRO-seq pause, SLAM-seq conversion, START-seq TSS, TT-seq labeling); and tuberculosis / NTM PK-TDM calculators (amikacin, azithromycin, clarithromycin, ethambutol, imipenem, isoniazid, rifampin, rifapentine, streptomycin) \u2014 each runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 197 audit fixes ride along (Batches 191-217): dialog second inputs and selector wiring reach their engines (dalbavancin hemodialysis, ceftolozane/teicoplanin indication, ICE/jackknife counts, epigenomics and TB dialog inputs), clinical caps and weight/renal bands (ethambutol 1600 mg cap, delamanid, levofloxacin, rifapentine, amikacin TDM schedule), whole-unit dose disclosure, Williams complementarity as gamma minus mean alpha, Molinari calibration threshold at sqrt(1/2), Mountford subset handling, and scale-invariant binary/diversity math at extreme magnitudes (Forbes, chord, Pianka, Patten, Renkonen, Ruzicka, Schoener, Kvalseth, Sokal-Sneath, Yule Q overflow text).",
    ],
  },
  {
    version: "2.47.0",
    title: "Titer 2.47.0 \u2014 Scientific Workbench grows to 788 tools (Batches 191-208)",
    items: [
      "The Scientific Workbench hub of 788 tools adds 72 new calculators across Batches 191-208 (Roadmap v47-v52) \u2014 beta-diversity, similarity and evenness suite (Baselga nestedness, Bray-Curtis, chord, Cody, Czekanowski, Dice distance, Gower, Hamann, Horn, Jaccard/Sorensen turnover, Kulczynski distance, Kvalseth, Lennon, Magurran Q, Molinari, Mountford, Patten, phi, Pianka, Rao quadratic entropy, Renkonen, Rogers-Tanimoto, Routledge, Russel-Rao, Ruzicka, Schoener, Simberloff rarefaction, Soergel, Sokal-Michener/Sneath, Steinhaus, Tanimoto, Williams, Yule Q, Baroni-Urbani-Buser); epigenomics sequencing QC and enrichment planners (bisulfite, ChIP-seq/ChIP-exo, CUT&Tag, DamID, DIP-seq 5hmC, DNAm modification, FAIRE, GLC/hm5C/TAPS 5mC, inosine ICE, m1A/m6Am/m7G, MNase, f5C/f5U); and tuberculosis and newer-antibiotic PK/TDM calculators (bedaquiline, capreomycin, clofazimine, cycloserine, delamanid, ethionamide, kanamycin, levofloxacin, moxifloxacin, PAS, pretomanid, prothionamide, pyrazinamide, rifabutin, terizidone, eravacycline, lefamulin, omadacycline) \u2014 each runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 198 audit fixes ride along: per-sample scale-invariant Kulczynski/Sorensen-Dice/Pianka math at extreme disparate magnitudes, count-ratio scaling (Rogers-Tanimoto, Sokal-Michener, Baroni-Urbani-Buser, Yule Q), Patten evenness in log space, large-array spread fixes (Williams, chord), accessible labels on antibiotic dialog selectors, doxycycline adult regimen ignoring stale pediatric weight, and a caspofungin note naming the EU SmPC weight rule with rifampin separated from other enzyme inducers.",
    ],
  },
  {
    version: "2.46.0",
    title: "Titer 2.46.0 \u2014 Scientific Workbench grows to 716 tools (Batches 171-190)",
    items: [
      "The Scientific Workbench hub of 716 tools adds 80 new calculators across Batches 171-190 (Roadmap v40-v46) \u2014 diversity and richness suite (R\u00e9nyi/Tsallis entropy and divergence, Jeffreys/PSI, Amari alpha-divergence, Morisita-Horn, Chao1/Chao2, ACE, ICE, jackknife-1/2, Good-Turing, Fisher alpha, Hurlbert rarefaction/PIE, Berger-Parker, Pielou, Gini-Simpson, Simpson/Heip/Camargo/Sheldon/Bulla/Alatalo/Smith-Wilson/McIntosh evenness, Margalef/Menhinick, Brillouin, Whittaker/Harrison beta diversity) and similarity/distance tools (S\u00f8rensen-Dice, Ochiai, Kulczynski, Canberra, Chebyshev, Manhattan, cosine); CLSI EP08 linearity; epigenomics and nascent-RNA planners (DRB/TT/Bru/SLAM/DRIP/MeDIP/hMeDIP/EM/oxBS/RRBS/WGBS/TAB/PAR-CLIP/eCLIP/iCLIP/NOMe/MeRIP/ac4C/Pseudo/m1A-seq); and ceftolozane-tazobactam, teicoplanin, micafungin, anidulafungin, caspofungin, TMP-SMX, metronidazole, doxycycline, clindamycin, tigecycline, tedizolid, minocycline, fidaxomicin, nitrofurantoin, fosfomycin, dalbavancin, oritavancin, rifaximin, telavancin and plazomicin PK/TDM calculators \u2014 each runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 196/197 audit fixes ride along: Bhattacharyya identical-distribution distance, Westgard R_4s, cefepime/piperacillin-tazobactam/ceftazidime-avibactam/aztreonam/ertapenem/ceftolozane fT>MIC up-crossing, colistin/posaconazole caps, fosfomycin SmPC renal bands, Chao1/Chao2/ICE/jackknife estimator corrections, scale-invariant diversity/divergence math at extreme magnitudes, enum typos in dialog engines failing loudly, and pediatric weight/indication wiring for doxycycline, clindamycin and TMP-SMX dialogs.",
    ],
  },
  {
    version: "2.45.0",
    title: "Titer 2.45.0 \u2014 Scientific Workbench grows to 636 tools (Batches 159-170)",
    items: [
      "The Scientific Workbench hub of 636 tools adds 48 new calculators across Batches 159-170 (Roadmap v36-v40) \u2014 Brier skill score, EWMA control limits, Westgard multi-rule QC and CLSI EP18/EP20/EP22/EP33 risk and drift tools; Terry-Hoeffding scores, Bowman-Shenton, Henze-Zirkler and Royston normality tests, Tarone-Ware, Peto-Prentice and Gehan-Breslow-Wilcoxon logrank variants, and Cochran-Armitage exact trend; distribution-distance suite (Bhattacharyya, Hellinger, Wasserstein-1D, Jensen-Shannon, Kullback-Leibler, total variation, energy distance, MMD-RBF, chi-square divergence); spatial Visium, RNA-Scope/smFISH, MERFISH/seqFISH, Ribo-seq, GRO-seq, PRO-seq, MNase-seq, RIP-seq, CAGE-seq, DamID-seq, BrdU-seq and ChIRP-seq planning calculators; and ganciclovir/valganciclovir, colistin, posaconazole/itraconazole, cefepime, daptomycin, piperacillin-tazobactam, flucytosine, isoniazid/rifampin, ceftazidime-avibactam, ethambutol/pyrazinamide, aztreonam and ertapenem PK/TDM calculators \u2014 each runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 195/196 audit fixes ride along: Batches 146-170 calculators fail loudly instead of reporting success with NaN or Infinity at extreme magnitudes, Henze-Zirkler/Royston/Buishand/Harris-Boyd are scale-invariant, Wilcoxon-Pratt exact p, footrule tie moments and scale/sign/PK-warning bundles land, and the phage packaging dialog now takes total PFU instead of a PFU/mL titer.",
    ],
  },
  {
    version: "2.44.0",
    title: "Titer 2.44.0 \u2014 Scientific Workbench grows to 588 tools (Batches 155-158)",
    items: [
      "The Scientific Workbench hub of 588 tools adds 16 new calculators across Batches 155-158 (Roadmap v35-v36) \u2014 Doornik-Hansen and Lilliefors normality tests, Kendall tau-a concordance and the two-sample Kolmogorov-Smirnov EDF test; CLSI EP16 Six-Sigma/biological-variation, EP19 total-error, EP31 verification and EP39 surrogate-sample tools; long-read N50/flowcell QC, ISH/FISH probe stringency, CLIP-seq/eCLIP workflow and Hi-C contact-matrix planning; and linezolid, mycophenolate MPA, amikacin and meropenem extended-infusion PK/TDM calculators \u2014 each runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 195 audit fixes ride along: every Batch 155-158 calculator now fails loudly instead of reporting success with NaN or Infinity at extreme magnitudes, Hi-C cis fraction no longer fabricates 0% when read counts overflow, Doornik-Hansen and Lilliefors are scale-invariant at 1e200/1e-200 magnitudes, and the two-sample KS parser rejects extra input lines instead of silently dropping them.",
    ],
  },
  {
    version: "2.43.0",
    title: "Titer 2.43.0 \u2014 Scientific Workbench grows to 572 tools (Batches 128-154)",
    items: [
      "The Scientific Workbench hub of 572 tools adds 108 new calculators across Batches 128-154 (Roadmap v26-v34) \u2014 rank/randomness/change-point and resistant scale tests, power and non-inferiority sizing; CLSI EP07/EP09/EP10/EP14/EP15/EP21/EP23-EP30/EP32/EP34/EP35/EP37 method-evaluation and traceability tools; siRNA, CHO, ATAC, comet, Southern/Northern, EMSA, ribosome-profiling, single-cell multiplet, yeast tetrad, phage lambda, DNA footprinting and prime-editing pegRNA planning; and a pharmacokinetics suite (hepatic, renal/dialysis, biliary, brain Kp,uu, vancomycin, aminoglycoside, digoxin, phenytoin, lithium, carbamazepine, valproate, tacrolimus, cyclosporine, theophylline, methotrexate, heparin, warfarin, sirolimus/everolimus) \u2014 each runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 190 and Sweep 194 audit fixes ride along: DerSimonian-Laird tau2 no longer doubles when one study dominates, EP09 uses exact-t intervals, EP24 undefined likelihood ratios report n/a instead of Infinity, and every Batch 128-154 calculator now fails loudly instead of reporting success with NaN or Infinity at extreme magnitudes.",
    ],
  },
  {
    version: "2.42.0",
    title: "Titer 2.42.0 \u2014 Scientific Workbench grows to 464 tools (Batches 124-127)",
    items: [
      "The Scientific Workbench hub of 464 tools adds 16 new calculators \u2014 point-biserial correlation, A260 purity ratios, QTc bands and qSOFA/SIRS/SOFA sepsis scores (Batch 124); eta/omega squared from F, PCR master-mix volumes, opioid MME bands and Charlson comorbidity (125); Cohen h for proportions, bacterial transformation efficiency, statin intensity and MMSE/MoCA/Mini-Cog bands (126); NNT from event rates, glucose-lactate flux, benzodiazepine equivalents and Barthel/Katz/Lawton ADL bands (127) \u2014 each runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 192 audit fixes ride along: an overflowing MAPE ratio no longer discards the whole prediction-error result, Seahorse spare capacity computes at extreme phase values and negative spare/maximal respiration now warns, cleanroom counts under the first tabulated limit read as that class or cleaner, and normalized mutual information is clamped to at most 1.",
    ],
  },
  {
    version: "2.41.0",
    title: "Titer 2.41.0 \u2014 Scientific Workbench grows to 448 tools (Batches 120-123)",
    items: [
      "The Scientific Workbench hub of 448 tools adds 16 new calculators \u2014 prediction error metrics, Seahorse OCR bioenergetics, cleanroom ISO class/GMP grade and NEWS2 early warning score (Batch 120); mutual information, DNA library molarity, PK/PD target attainment and liver fibrosis score bands (121); effective sample size for weights, CFSE division index, insulin TDD rules and PHQ-9/GAD-7 severity bands (122); partial correlation, Annexin V apoptosis quadrants, acetaminophen Rumack-Matthew and ABCD2/HAS-BLED/Caprini risk bands (123) \u2014 each runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 189 drain fixes ride along: corrupt first data rows are no longer swallowed as headers, extreme-scale inputs compute instead of overflowing or underflowing (Diebold-Mariano, Ljung-Box/ARCH, Chow, Theil-Sen, D'Agostino-Pearson, meta-heterogeneity, Breusch-Pagan/White, Jarque-Bera), Jonckheere-Terpstra gains continuity/tie corrections, Kendall tau is tie-adjusted tau-b, zero-valid lab endpoints are accepted, small nonzero results no longer display as zero, and clinical score typing (MELD dialysis, MELD-Na) is validated.",
    ],
  },
  {
    version: "2.40.0",
    title: "Titer 2.40.0 \u2014 Scientific Workbench grows to 432 tools (Batches 116-119)",
    items: [
      "The Scientific Workbench hub of 432 tools adds 16 new calculators \u2014 Theil-Sen robust slope, ChIP-qPCR percent input, HPLC resolution/plates and Glasgow Coma Scale (Batch 116); Jonckheere-Terpstra trend test, DNA fragment size profile, inhaler dose uniformity and CHA2DS2-VASc stroke risk (117); D'Agostino-Pearson omnibus normality, plasmid supercoil fraction, tablet coating weight gain and CURB-65 pneumonia score (118); meta-analysis heterogeneity (I2), antibody titration stain index, ICH Q1B photostability exposure and Wells DVT score (119) \u2014 each runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 188 drain fixes ride along: zero-valid lab measurements are accepted, HER2 amplified fractions require whole cells, small nonzero limits no longer display as zero, FRAP/calcium/solvent/exosome bounds are enforced, TDI and repeated-median handle extreme scales, corrupt first data rows are no longer swallowed as headers, Breusch-Pagan/White and GSEA are scale-stable, and the 2.38.0 What's New em dashes render correctly.",
    ],
  },
  {
    version: "2.39.0",
    title: "Titer 2.39.0 \u2014 Scientific Workbench grows to 416 tools (Batches 112-115)",
    items: [
      "The Scientific Workbench hub of 416 tools adds 16 new calculators \u2014 Ljung-Box/ARCH-LM residual diagnostics, DNA methylation beta/M-values, USP <905> content uniformity and Child-Pugh/MELD scores (Batch 112); Chow structural-break test, variant allele frequency and depth, Carr/Hausner powder flow and anion/osmolal gaps (113); Diebold-Mariano forecast comparison, copy-number log2 segments, tablet friability/tensile strength and corrected electrolytes (114); Hartung-Knapp meta-analysis, ATAC/ChIP FRiP, loss-on-drying/water activity and A-a gradient/P-F ratio (115) \u2014 each runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 188 fixes ride along: MR-Egger now orients exposure alleles before fitting, a corrupt first DESeq count row is no longer swallowed as a header (sample columns are capped too), HbA1c eAG refuses values that would go negative, PERCIST measurability includes equality with the threshold, and the visual-proof6 spec gets a longer timeout for cold transforms.",
    ],
  },
  {
    version: "2.38.0",
    title: "Titer 2.38.0 \u2014 Scientific Workbench grows to 400 tools (Batches 108-111)",
    items: [
      "The Scientific Workbench hub of 400 tools adds 16 new calculators \u2014 PET-PEESE publication-bias correction, Mendelian randomization IVW/Egger/weighted-median, ICH Q3D elemental-impurity PDE limits and cleaning-validation MACO/swab/rinse limits (Batch 108); Rubin multiple-imputation pooling, Cliff's delta/Vargha-Delaney A, sterilizing-filter integrity and viral-clearance LRV (109); Breusch-Pagan/White heteroscedasticity, Jarque-Bera normality, HbA1c eAG/GMI and CKD-EPI eGFR (110); GSEA enrichment score, DESeq median-of-ratios size factors, HER2 FISH ratio and PET SUV/SUL/PERCIST (111) \u2014 each runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 187 fixes ride along: the 2.36.0 What's New caps claim now names only the calculators that were capped in that release, and the newest-entry claim pins slice generically instead of going stale at each roll.",
    ],
  },
  {
    version: "2.37.0",
    title: "Titer 2.37.0 \u2014 Scientific Workbench grows to 384 tools (Batches 104-107)",
    items: [
      "The Scientific Workbench hub of 384 tools adds 16 new calculators \u2014 Cuzick ordered-group trend, Siegel repeated-median regression, hydrogel swelling/crosslink/mesh and autoclave F0 lethality (Batch 104); Bray-Curtis/Jaccard/Morisita-Horn dissimilarity, Huber/biweight robust location, bioprinting nozzle shear/filament and endotoxin limit/MVD (105); Boschloo unconditional exact 2x2, additive-interaction RERI, FRAP diffusion/mobile fraction and residual-solvent PDE limits (106); total deviation index/coverage probability, GUM uncertainty budgets, calcium-imaging deltaF/F0 and exosome yield/purity (107) \u2014 each runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 186 fixes ride along: Skillings-Mack tie-corrected covariance, Rosenbaum critical Gamma beyond 100, acceptance-sampling large-n accuracy, finite-output guards across the newest lab calculators, and RSABE results now labelled as a proxy wherever they appear.",
    ],
  },
  {
    version: "2.36.0",
    title: "Titer 2.36.0 \u2014 Scientific Workbench grows to 368 tools (Batches 100-103)",
    items: [
      "The Scientific Workbench hub of 368 tools adds 16 new calculators \u2014 Bowley/medcouple robust skewness, Begg-Mazumdar trim-and-fill, cryo-EM grid density/dose/Nyquist and PK accumulation/fluctuation/washout (Batch 100, completing Roadmap v18 at 100 wet-lab tools); Skillings-Mack incomplete blocks, Gini/Atkinson/Theil/Palma inequality, SPRI bead cleanup and crystallization drop/reservoir/cryoprotectant planning (101); distance correlation, Rosenbaum sensitivity bounds, AAV genome titer/dose/empty-full and PLGA microsphere loading/Higuchi release/depot dose (102); van Elteren stratified Wilcoxon, Quade rank ANCOVA, organ-chip shear/residence/oxygen and dry-powder blend/emitted dose/USP <905> uniformity (103) \u2014 each runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 186 fixes ride along: Begg rank correlation is now Kendall tau-b when standard errors tie, USP <905> stage-2 verdicts enforce the 75-125% of M unit range rule, organ-chip shear refuses channel height at or above width, and the medcouple and distance-correlation calculators cap input size instead of hanging.",
    ],
  },
  {
    version: "2.35.0",
    title: "Titer 2.35.0 \u2014 Scientific Workbench grows to 352 tools (Batches 83-99)",
    items: [
      "The Scientific Workbench hub of 352 tools adds 68 new calculators \u2014 sensitivity E-values, zero-truncated Poisson/Chao1, NHS crosslinking and ICH M12 DDI (Batch 83); paired TOST equivalence, Grubbs/Dixon/Rosner outliers, ion-exchange chromatography and receptor reserve (84); Cronbach alpha/McDonald omega, Kaplan-Meier median CIs, microplate dilution matrices and NCA MRT (85); Farrington-Manning noninferiority, Games-Howell, restriction digest mixes and PK/PD effect compartments (86); Fleming-Harrington log-rank, process capability Cpk/Ppk, SDS-PAGE casting and plasma protein binding (87); Harman/Bartlett KMO, Cochran Q, Golden Gate assembly and dissolution f2/Weibull (88); time-dependent ROC, Mood median/Fligner-Killeen, sterile-filter Vmax and pediatric BSA dosing (89); Hosmer-Lemeshow, Xbar-R control charts, Sanger prep and transdermal Fick flux (90); Siegel-Tukey/Ansari-Bradley, Mantel-Haenszel RR/RD, cell-sorting purity and first-in-human MABEL (91); Page trend, Somers D/gamma, ammonium-sulfate precipitation and dose-proportionality PK (92); Yuen trimmed t, runs/Von Neumann, IVT mRNA synthesis and inhalation lung deposition (93); Van der Waerden, Mardia normality, phage display and covalent kinact/KI (94); Peto meta-analysis, Wilson-Newcombe CIs, TEV protease cleavage and intravitreal PK (95); Escoufier RV/Procrustes, acceptance sampling AQL, yeast LiAc transformation and RSABE bioequivalence (96); Durbin BIBD ranks, Spearman-Brown prophecy, Sf9 baculovirus expression and allosteric ternary-complex models (97); Lin concordance CCC, Cramer-von Mises/Kuiper, NHS biotinylation and target-engagement RO (98); alpha diversity, CLSI EP12 qualitative performance, lentivirus MOI and pKa Henderson solubility (99) \u2014 each runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 185 fixes ride along: first-in-human MABEL corrected (was 1000x), Black-Leff EC50 and oligo annealed-fraction fixes, Cramer-von Mises/Durbin/Lin/RSABE scale and degenerate-input honesty, Peppas/NCA/parser corrections, Dettli/PCR/Bateman fixes, and non-mode enum typos in calculator inputs now fail loudly instead of silently computing the other branch.",
    ],
  },
  {
    version: "2.34.0",
    title: "Titer 2.34.0 \u2014 Scientific Workbench grows to 284 tools (Batches 69-82)",
    items: [
      "The Scientific Workbench hub of 284 tools adds 56 new calculators \u2014 Shewhart p/u charts, Wald SPRT, Caco-2 Papp/efflux and peptide pI/charge (Batch 69); Simon two-stage, Nelson-Aalen, electroporation and kLa/OTR (70); Dunnett, diagnostic-accuracy meta-analysis, PCR touchdown and logD/ligand efficiency (71); Tukey/Scheffe, Fleiss kappa, Van Deemter and CKD-EPI renal dosing (72); accrual survival, TOST sample size, CFSE/cell cycle and tonicity (73); Fagan chain, Anderson-Darling/Jarque-Bera normality, enzyme inhibition types and RNA-seq TPM (74); Mann-Whitney Hodges-Lehmann, Type S/M error, FDA HED and sucrose gradient/k-factor (75); McNemar/Stuart-Maxwell, Brier/net-benefit decision curves, crystallography Matthews and Cheng-Prusoff Ki (76); SMR/PAF/direct standardization, BCa ratio bootstrap, oligo duplex Gibbs and hepatic/renal clearance (77); Gage R&R, HKSJ meta-analysis, antibody engineering and DSC calorimetry (78); cure-mixture survival, exact paired tests, chemostat Monod and IV infusion loading (79); win ratio, Bayes factors, lipid CMC and flip-flop PK (80); Steiger dependent correlation, NNS/utility, ChIP-qPCR enrichment and toxicology margins (81); Bland-Altman replicates, MANOVA power, circular fluorescence and biologics viscosity (82) \u2014 each runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 184 fixes ride along: DSF van't Hoff enthalpy corrected (was 4x), Morrison Ki now divides by (1 + [S]/Km), thaw yield no longer double-counts viability, log-logistic AFT and multinomial logit scale/separation honesty, Passing-Bablok shifted-median and GRIM/GRIMMER completeness, funnel/Egger/Begg tie and scale fixes, and overflow guards so extreme inputs refuse instead of exporting Infinity or NaN.",
    ],
  },
  {
    version: "2.33.0",
    title: "Titer 2.33.0 \u2014 Scientific Workbench grows to 228 tools (Batches 59-68)",
    items: [
      "The Scientific Workbench hub of 228 tools adds 40 new calculators \u2014 Bland-Altman proportional bias, Youden threshold sweep, zero-inflated negative binomial, ridge trace/VIF, ELISA 4PL back-calculation, viability IC50, plasmid copy/ligation and qPCR efficiency (Batches 59-60); multinomial logit, bivariate copulas, MALDI adducts, freeze-thaw osmolality, hidden Markov/Viterbi, stratified log-rank, enzyme kcat/Morrison and Beer-Lambert mixes (61-62); log-logistic AFT, competing-risks CIF, SEC molecular weight, membrane dialysis, Bliss/HSA synergy, changepoint BIC, nanoparticle encapsulation and fluorescence anisotropy (63-64); CLSI EP05 precision, Egger/Begg bias, LC-MS matrix recovery, HPLC gradients, CLSI EP06 linearity, p-curve, DSF thermal shift and AUC sedimentation (65-66); Mantel-Cox trend, Hodges-Lehmann TOST, cyclic voltammetry, osmotic-pump dosing, CLSI EP17 LoB/LoD, GRIM/GRIMMER audit, SILAC/TMT proteomics and CLint IVIVE (67-68) \u2014 each runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "CodeRabbit review fixes from the 2.32.0 batch: Passing-Bablok now excludes -1 slopes, retains vertical pairs and averages even central slopes; Deming slope is cancellation-stable; flow spillover subtracts each detector's own unstained median; primer Tm applies the self-complementary symmetry correction; EWMA limits stay accurate at tiny lambda; large hurdle counts no longer freeze the panel.",
    ],
  },
  {
    version: "2.32.0",
    title: "Titer 2.32.0 \u2014 Scientific Workbench grows to 188 tools (Batches 57-58)",
    items: [
      "The Scientific Workbench hub of 188 tools adds 8 new calculators \u2014 weighted kappa and Gwet AC1 agreement, CUSUM/EWMA process control, hurdle Poisson counts, Deming/Passing-Bablok error-ratio sensitivity, flow staining index and spillover spreading, western densitometry with loading-control normalization, PCR primer Tm/GC with salt correction, and Michaelis-Menten with Ki/IC50 Cheng-Prusoff conversion \u2014 each runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
    ],
  },
  {
    version: "2.31.0",
    title: "Titer 2.31.0 \u2014 Scientific Workbench grows to 180 tools; sweep 182 fixes",
    items: [
      "The Scientific Workbench hub of 180 tools adds 4 new calculators \u2014 Mantel matrix correlation test (Pearson/Spearman with seeded label permutations), normal-normal empirical Bayes shrinkage (DerSimonian-Laird tau-squared, posterior means and credible intervals), siRNA/plasmid transfection master mixes with delta-delta-Ct knockdown, and buffer ionic strength/Debye length with Henderson-Hasselbalch speciation and Tris pKa temperature shift \u2014 each runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 182: degenerate-case and scale correctness fixes across the newest statistics and lab calculators \u2014 scale-invariant ordinal/beta standard errors, separation and precision-boundary refusals, Kalman steady-state gain, Markov/Moran threshold and overflow guards, qNMR purity above 100% refused, CD per-residue labelling, HTS strict-exceedance hit calling, purification header/zero-row handling, and Gibson/ITC whole-unit validation.",
    ],
  },
  {
    version: "2.30.0",
    title: "Titer 2.30.0 \u2014 reproducibility dialogs wired into the shell; sweep 181 fixes",
    items: [
      "Six dialogs that need your live project are now reachable: File \u25b8 Export R Scripts lists every analysis with a standalone reproducible R script (pinned package versions) for each supported one \u2014 unsupported analyses are marked as such, and scripts download one at a time; File \u25b8 Export RO-Crate Archive now opens a dialog that exports the FAIR archive (with title, description and scripts readme) and verifies an existing archive; File \u25b8 Inspect Word/PowerPoint Graphs shows each embedded graph's status against this project and updates only the ones you pick (or extracts the embedded project); Help \u25b8 Redacted Diagnostic Bundle builds a privacy-scrubbed bug-report bundle you can copy or save; the graph Export panel gains Hybrid SVG (dense points) \u2014 vector axes and text with raster points; and Run Script gains a template/description drafter with a live dry-run preview before anything applies. The Scientific Workbench hub of 176 tools adds 12 new calculators \u2014 proportional-odds ordinal logistic, beta regression, Kalman filter/RTS smoother, Markov chain/MFPT, Moran's I/Geary's C spatial autocorrelation, Firth logistic, qNMR purity, CD ellipticity/helix, HTS Z'-factor/SSMD hit calling, protein purification table, Gibson/Golden Gate/T4 ligation, and ITC thermodynamics/Wiseman c \u2014 each runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 181: degenerate-case and scale correctness fixes across statistics and lab calculators \u2014 complete-separation z/p values, Hosmer-Lemeshow with too few risk groups, Cox Schoenfeld scaling, RMST when a Kaplan-Meier curve reaches zero, ddPCR zero-positive intervals, and MCP mode validation so an unknown mode fails loudly.",
    ],
  },
  {
    version: "2.29.0",
    title: "Titer 2.29.0 \u2014 Scientific Workbench grows to 164 tools, all wired for AI assistants",
    items: [
      "Scientific Workbench & Calculators: the searchable hub of 164 tools (Analysis menu) now includes 84 more calculators \u2014 44 added since 2.28.0 and 40 whose engines landed earlier and are newly wired into the hub and MCP \u2014 group-sequential boundaries, RMST, exact CIs, autocorrelation, WLS/HC3, variance homogeneity, Cochran-Bowker, 2-compartment PK, ordered trends, bioassay potency, ridge/VIF, distribution distances, cosinor, DoE factorial, permutation tests, RSM, mediation, segmented and quantile regression, Krippendorff alpha, meta-regression, PLS, PERMANOVA, Box-Cox/Yeo-Johnson, Weibull AFT, GPD extremes, crossover bioequivalence, circular-linear regression, seasonal decomposition, path analysis, LDA, Harrell C-index, propensity IPTW, zero-inflated Poisson, canonical correlation, Granger causality, GEE, Cox Schoenfeld diagnostics, DeLong ROC comparison, negative-binomial MLE, Tobit, elastic net, and lab dialogs from ADC DAR and ddPCR to HPLC method transfer and protein-stability Arrhenius \u2014 each runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Prism import: two-way repeated-measures-by-columns mixed-effects analyses now compute with a REML engine instead of reporting as unsupported.",
      "Sweeps 178 and 180: correctness fixes across calibration, PK, rank, reliability, assumption, paired, bench and cloning suites, plus adapter mode validation so an unknown calculator mode fails loudly instead of computing the wrong thing.",
    ],
  },
  {
    version: "2.28.0",
    title: "Titer 2.28.0 \u2014 Scientific Workbench grows to 80 tools; sweep 179 correctness fixes",
    items: [
      "Scientific Workbench & Calculators: the searchable hub of 80 tools (Analysis menu) now also includes Cochran-Mantel-Haenszel/Woolf stratified odds ratios, circular statistics (Rayleigh, V-test, Watson-Williams), polynomial AICc degree selection, gel ladder calibration and recipes, statistical tolerance intervals, ICC repeatability (SEM/MDC95), Poisson rate regression, media osmolarity/cryo/incubator gas, Westgard QC with Cp/Cpk, Hardy-Weinberg/LD/SNP association, Finney probit LD10/LD50/LD90, Arrhenius/van 't Hoff/Nernst-GHK, a flow-cytometry single-stain compensation-controls spillover solver, weighted Cohen's kappa/PABAK/Gwet AC, FDR q-values with volcano hits, Deming method-comparison regression, and enzyme assay prep/kcat \u2014 each runnable by AI assistants through titer_run_workbench_calculator (142 MCP tools, 96 on by default).",
      "Sweep 179: correctness fixes across the new statistics and lab suites \u2014 real editable inputs instead of hard-coded demo data (gel ladder, osmolarity solutes, circular V-test/Watson-Williams), strict numeric parsing, honest verdicts and guards, and drain regressions in graph export/significance overlays.",
    ],
  },
  {
    version: "2.27.0",
    title: "Titer 2.27.0 \u2014 Scientific Workbench grows to 63 tools, all wired for AI assistants",
    items: [
      "Scientific Workbench & Calculators: the searchable hub of 63 tools (Analysis menu) now includes 32 calculators added since 2.25.0 \u2014 paired proportions, assumption diagnostics, PK dosing, cloning, nonparametric ranks, calibration LOD/LOQ, reliability, bench biophysics, Kruskal-Wallis/Dunn, correlation matrix, proportion trend, randomization/blinding, Welch ANOVA, Bayesian t-test, Poisson rates, viability QC, Friedman, chi-square tables, exponential decay, microbiology titers, logistic LD50, two-way ANOVA, reference intervals, FRET/microscopy, ANCOVA, Hill/Schild, parametric survival, HPLC system suitability, RM-ANOVA sphericity, Mann-Kendall/Theil-Sen/Pettitt trend, Hotelling T2/Mahalanobis and radioisotope decay \u2014 and AI assistants can run each through titer_run_workbench_calculator (142 MCP tools, 96 on by default). Correction (sweep 180): 12 further calculators whose engines were added by 2.27.0 \u2014 Cochran-Mantel-Haenszel/Woolf, circular statistics, polynomial AICc selection, gel ladder calibration, tolerance intervals, ICC repeatability, Poisson rate regression, media osmolarity, Westgard QC, Hardy-Weinberg/LD/SNP association, Finney probit and Arrhenius/van \u2019t Hoff/Nernst-GHK \u2014 were not yet reachable from the hub or MCP in 2.27.0; their wiring lands in a following release.",
    ],
  },
  {
    version: "2.26.0",
    title: "Titer 2.26.0 \u2014 Scientific Workbench hub wired for AI assistants; sweep 176 correctness fixes",
    items: [
      "Scientific Workbench & Calculators: the searchable hub of 31 tools is now reachable from Analysis, and AI assistants can run every one of those engines through a single read-only MCP tool (titer_run_workbench_calculator; call it with tool_id \"list\" for example inputs) \u2014 142 MCP tools, 96 on by default. Export-preflight inspection moved to the opt-in project group.",
      "Correction (sweep 179): the 20 suites in the next two lines shipped as engines in 2.26.0 but were not yet reachable from Analysis, the workbench hub or MCP in that release; their hub/MCP wiring lands in the following release together with Cochran-Mantel-Haenszel/Woolf, circular statistics (Rayleigh/V-test/Watson-Williams), polynomial AICc degree selection, gel ladder calibration, tolerance intervals, ICC repeatability, Poisson rate regression and media osmolarity. New analyses and lab calculators (engines added; wiring as just described): paired proportions (McNemar exact/mid-p, Cochran Q), normality/variance assumption diagnostics, 1-compartment PK dosing simulator, molecular cloning ligation/Gibson calculator, nonparametric rank suite (Mann-Whitney, Wilcoxon, Hodges-Lehmann), analytical calibration with ICH Q2(R1) LOD/LOQ, internal consistency and inter-rater reliability (Cronbach alpha, Fleiss kappa), and a bench biophysics dialog (centrifuge, NanoDrop, Beer-Lambert).",
      "More new analyses and lab calculators (same wiring note as above): Kruskal-Wallis/Dunn, correlation and partial-correlation matrix, proportion CIs with Cochran-Armitage trend, seeded block randomization and blinding codebook, one-way Welch ANOVA, Bayesian t-test (JZS), Poisson incidence rates, cell viability/cytotoxicity QC, Friedman/Nemenyi, R x C chi-square/G-test suite, one-phase exponential decay fitter, and microbiology CFU/TCID50/MOI calculator.",
      "Sweep 176: correctness fixes across calculators, statistics, publish/marketplace claims, reproducibility/Office/Prism export, MCP/AI/store, and UI wiring \u2014 including ELISA dilution-override recovery, collision-free manuscript pair keys, and fail-loud validation throughout.",
    ],
  },
  {
    version: "2.25.0",
    title: "Titer 2.25.0 \u2014 sweep 175 correctness fixes; ELISA, diagnostic-accuracy, multiple-testing and serial-dilution engines",
    items: [
      "Sweep 175: a full correctness pass over statistics/import, graphs/export, publish/docs claims, reproducibility/Office export and MCP/AI consent \u2014 including quoted-field plate parsing, export-preflight and synergy-heatmap fixes, RO-Crate/provenance and Office-relink hardening, and publish fail-loud guards. Two MCP tools that read arbitrary paths or execute a script dry-run (inspect-office, preview-script) moved to opt-in groups: 141 MCP tools, 96 on by default.",
      "New engines, honestly: ELISA 4PL standard-curve fit with recovery QC and interpolation, clinical diagnostic 2x2 accuracy with Bayes PPV/NPV, multiple-testing correction (BH/BY/Holm/Bonferroni/Sidak) with volcano-hit summary, and a serial-dilution recipe calculator with XY dose-response table generation, enzyme kinetics (Michaelis-Menten/Hill), survival log-rank power planner, bio-unit/molarity converter, method-comparison agreement (Lin CCC/Bland-Altman), receptor-binding Cheng-Prusoff/Schild, cell growth doubling-time, effect sizes/NNT, western-blot densitometry, outlier suite (Grubbs/Tukey/modified-Z), seeded bootstrap/permutation, 2x2 risk/odds ratios with exact Fisher, hemocytometer viability/seeding, TOST/non-inferiority, Passing-Bablok regression, ROC cutoff/DeLong, buffer calculator, protein assay, multi-group power suite, manuscript p-value/FDR formatter, oligo/PCR tools, searchable calculators hub, 4PL quick fitter, Kaplan-Meier/log-rank, and 96/384-well plate designer land as tested libraries with panels \u2014 menu and MCP wiring follows in a later release, so they are not yet reachable from the Analyze picker.",
    ],
  },
  {
    version: "2.24.0",
    title: "Titer 2.24.0 \u2014 meta-analysis, NCA and drug-synergy analyses, Prism round-trips, plate import and export preflight",
    items: [
      "New analyses: Meta-analysis pools one effect size + standard error per study (fixed-effects, DerSimonian-Laird or REML random-effects, with Cochran's Q, I\u00b2, tau\u00b2, prediction interval and Egger's asymmetry test) from a Column table; NCA pharmacokinetics summarises XY time\u2013concentration profiles (Cmax, Tmax, AUC/AUMC, lambda_z, half-life, MRT, and CL/F + Vz/F with a dose). Both are in the Analyze picker with checklists, and AI assistants can run them too (67 analysis types now, with drug-combination synergy below).",
      "Prism: multiple logistic regression, Bland-Altman, Deming regression and area under curve now write to .prism and import back \u2014 captured and proofed against real Prism 11.2 (converged logistic fit with profile-likelihood intervals, including on Column-format tables as Prism itself runs it).",
      "Accessibility: every graph now carries a visually hidden screen-reader summary \u2014 a per-series numeric table (N, min, max, mean, median) with no extra tab stops.",
      "Drug combination synergy: a Grouped dose matrix (row titles = drug A doses, group titles = drug B doses) scores Bliss, HSA, Loewe and ZIP delta with a synergy heatmap graph; File \u25b8 Import Microplate with Plate Map merges reader grids with a plate map in one dialog; File \u25b8 Export Print Preflight checks a PDF/EPS/TIFF export against journal width, DPI and outlined-text rules; and AI chat turns now show a change card with one-click revert.",
      "Also in this release: mixed-effects post-hoc contrasts (Kenward-Roger and Satterthwaite), MCP workflow prompts and read-only resources for AI assistants, fontless PDF/EPS text-as-paths export, four synthetic domain starter projects, and an i18n locale foundation.",
      "Gate hardening: the full E2E suite retries a load-flaked spec once and reports it as flaky instead of failing the release gate on a rotating timeout; targeted per-change runs stay strict.",
    ],
  },
  {
    version: "2.23.0",
    title: "Titer 2.23.0 \u2014 reproducibility wired up, plate/Excel/Office import, sweep 173+174 fixes",
    items: [
      "Reproducibility, wired up: File \u25b8 Export RO-Crate Archive writes a FAIR archive (project, provenance manifest with per-table checksums, report and table CSVs) and File \u25b8 Export Provenance Manifest writes the manifest alone; File \u25b8 Compare with Project File diffs another .hlx sheet by sheet and cell by cell and applies only the changes you accept, as one Undo step; and the Run Script dialog gains a Preview (dry run) that shows what a script would create, change and delete before it runs. AI assistants get the same five tools (140 MCP tools now, 97 on by default; the archive export, the file diff and applying a selective merge stay opt-in, and the merge asks first).",
      "Import, wired up: multi-grid plate-reader files and plate maps merge into one table, multi-sheet Excel workbooks get a sheet picker, and File \u25b8 Update Graphs in Word/PowerPoint updates embedded graph pictures in place (with hash checks before anything is overwritten). AI assistants get inspect/relink tools for the same.",
      "Reference plugins: qPCR \u0394\u0394Ct and ELISA plate-QC examples ship with an SDK guide; dense-scatter SVG export gains a hybrid vector composer; large tables use a columnar cache; and a redacted diagnostic bundle builder plus a validation-parity catalog land as tested libraries not yet wired into the app (no in-app bundle export or parity viewer yet).",
      "Sweeps 173+174: full correctness passes over statistics/Prism regeneration, UI/graphs, MCP/auth/publish and import/repro libraries \u2014 including REML/Egger edge cases, correlation overflow, second-curve handling, and publish fail-loud guards so a broken channel can never reset the build number or force-update floor.",
    ],
  },
  {
    version: "2.22.0",
    title: "Titer 2.22.0 \u2014 graph style presets, Prism regeneration edge cases fixed",
    items: [
      "Graph style presets: Format \u25b8 Style gains a preset picker (Okabe-Ito Clean, Nature Print, Cell Press, Viridis Minimal, Grayscale Print) that restyles a graph in one click, preserving its titles, ranges and data.",
      "Prism import: regenerated graphs now keep the analysis's selected data sets, refuse mismatched linked analyses (an ROC fit can no longer draw as a regression line), and never draw the same fitted curve twice.",
      "Multiple regression graphs: actual-vs-predicted and residual plots now honor every diagnostic mode (QQ, homoscedasticity, residual vs row), draw for analyses created with default settings, keep frozen results frozen, and show the analysis error when a fit fails.",
      "Correlation heatmaps no longer read 0 for very large values, and a second fitted curve can be shown or hidden even without a primary fit.",
    ],
  },
  {
    version: "2.21.0",
    title: "Titer 2.21.0 \u2014 Cite Titer, reproducible R script export, Prism graphs rebuild 27/27; new analysis engines land as tested libraries",
    items: [
      "Cite Titer: a new Help menu dialog gives APA, Nature / Methods, BibTeX and RIS citation formats (version, DOI and R engine included), and an offline Prism migration guide ships in the docs.",
      "Reproducibility: supported analysis results gain a Copy R script button that emits a standalone, runnable R script reproducing the analysis; where an analysis has no R script yet, the results say why instead of offering a button that cannot work.",
      "Prism: importing a .prism file now rebuilds all 27 of the 27 specimen graphs (was 14), including correlation heatmaps and dual-fit XY graphs.",
      "Under the hood, honestly: a batch of new engines lands as tested libraries not yet wired into menus \u2014 graph screen-reader summaries, Multiple Variables role adapters, flow single-stain spillover solving, meta-analysis, NCA PK and drug-synergy, journal figure presets, graph style presets, multi-grid plate-reader, plate-map merge and multi-sheet Excel readers, and DOCX/PPTX graph relinking (including embedded-project export). They are pinned by tests now; user-facing entry points follow in later releases.",
    ],
  },
  {
    version: "2.20.0",
    title: "Titer 2.20.0 \u2014 AI keys in auth.json (no keychain prompt on launch), Prism/stats and MCP/telemetry sweep-171 fixes",
    items: [
      "AI connections: API keys are stored in an auth.json file in the app data folder instead of the system keychain, so launching Titer no longer triggers a keychain password prompt. An existing keychain key can be imported with the Import saved key from keychain button in the AI panel.",
      "Statistics: nested t-test and nested ANOVA now use REML mixed-effects estimation, matching Prism. Prism and statistics: malformed result sheets and input data sets are refused honestly instead of importing garbage, unattached layouts and orphaned nested tables are handled, and subnormal summary mean-square values stay exact.",
      "MCP, telemetry and diagnostics: sweep-171 edge fixes ride inside, including diagnostics that survive closed pipes and telemetry consent state that cannot flip back on after a failed write.",
      "Tabs and marketplace: double-clicking empty tab-bar space opens a new tab; the plugin marketplace index falls back to a mirror with a stale notice instead of failing on a transient 503. Nonlinear 4PL fits use the canonical variable-slope orientation and Prism constraint settings round-trip. Gate/E2E hardening rides inside: output-dir guards, coverage combination and a test mock that mirrors the shell more faithfully.",
    ],
  },
  {
    version: "2.19.0",
    title: "Titer 2.19.0 \u2014 Prism ROC graphs rebuild on import, AI convert for thousands-grouped cells, entry-path and gate hardening",
    items: [
      "Prism: importing a .prism file now rebuilds its ROC curve graph too \u2014 the auto-created ROC graph is regenerated on the imported truth/score table, linked to the imported ROC analysis and drawn from your scores. 14 of the 27 specimen graphs now rebuild (was 9), plus layouts as figures.",
      "AI tools: assistants can convert thousands-grouped cells (1 234, 1'234) to plain numbers through the same edit-table tool that already handled decimal commas \u2014 the MCP mirror of the grid's convert command.",
      "Files: more entry paths are pinned end to end \u2014 drag-drop .tsv/.txt, uppercase .CSV, launching with a .hlx, and honest wording for missing vs damaged files.",
      "Gate/E2E hardening rides inside (sweep 167 lane C): the coverage runner can no longer delete outside its raw dir, a focused test can no longer pass the local gate as a subset, and the test mock now mirrors the shell for gone files and byte reads. Launch dialogs no longer flake the suite.",
    ],
  },
  {
    version: "2.18.0",
    title: "Titer 2.18.0 \u2014 saved scripts for AI assistants (133 tools, 94 on by default), Prism round-trip matrix, Excel-style table keyboard; sweep-167 fixes",
    items: [
      "AI tools: 133 MCP tools now (94 on by default). An assistant can list the scripts saved in a project; saving or deleting one stays in the opt-in destructive group and asks first, bound to the project named in the warning. Script text never lands in the Activity log, even when a call is refused.",
      "Prism: graph layout reconstruction on import, and an executable round-trip matrix over the specimen captures \u2014 every specimen imports, writes and re-imports with its tables and analyses preserved, checked on every release. Descriptive statistics cover all subcolumns of grouped/XY/nested tables, with a warning when a written average would diverge.",
      "Tables and figures: Excel-style keyboard navigation in tables, Shift/Escape while dragging, undo back to the saved state clears the modified mark, and space/apostrophe digit grouping with a typographic minus. The sample project groups its tables into folders and adds a Shapiro-Wilk normality demo.",
      "Statistics: repeated-measures combined-error degrees of freedom stay exact at extreme magnitudes, absolute-IC50 summaries name the EC50 halfway point and the absolute IC50 separately, and survival, ROC and Wilcoxon notes name their real reasons.",
      "Sweep-167 fixes ride inside: telemetry off can no longer be deleted by a failed re-write, Windows template-folder paths work, the tool allowlist migration cannot overwrite a concurrent Settings save, and diagnostics survive a closed pipe (EPIPE).",
    ],
  },
  {
    version: "2.17.0",
    title: "Titer 2.17.0 \u2014 MCP parity remainder (130 tools, 93 on by default), Prism remaining gaps, stats oracle fixes; sweep-163 fixes",
    items: [
      "AI tools: 130 MCP tools now (93 on by default). Preferences are fully readable/settable by an assistant (autosave, theme, decimal separator, print/graph defaults and more, validated before saving), AI providers can be listed without ever exposing keys, and templates/gallery are agent-manageable. Feedback sharing flips only through its opt-in group; telemetry consent and plugin trust stay yours. Existing customised tool selections are kept; the old read-only default migrates to the new default set.",
      "Prism: descriptive statistics and ROC now work off grouped/XY/nested tables (grouped ROC averages replicates per row, as Prism does), repeated-measures post-tests write and import, and nested t / nested one-way ANOVA round-trip \u2014 proofed against real Prism 11.2 specimens. Method variants Prism offers that Titer does not are named on import instead of silently dropped.",
      "Statistics: seven oracle-audited fixes \u2014 repeated-measures two-way post-hoc error term, tied rank-test exact P values and warnings, AUC with repeated X, early-ending log-rank pairs named, ROUT on mostly-identical columns, omitted-point reasons in nonlinear fits, and falling-curve summaries that name their direction.",
      "Telemetry and consent: nothing is sent before the first-run notice is answered, turning telemetry off is verified even when storage fails, and the privacy copy now states plainly that never-asked existing installs were switched on with a one-time notice (declined/off stays off).",
      "Sweep-163 fixes ride inside: ROC derived columns no longer leak into other analyses, hex scores read as text everywhere, blank cached values no longer render as empty columns, and the release gate/coverage tooling is hardened.",
    ],
  },
  {
    version: "2.16.0",
    title: "Titer 2.16.0 \u2014 AI tools on by default (88 of 123), telemetry on by default with opt-out; sweep-162 fixes",
    items: [
      "AI tools: most MCP tool groups are now on by default \u2014 88 of the 123 tools, including tables, analyses, graphs, tabs and settings \u2014 so an AI assistant can do real work without setup. Destructive, export, cloud, project, feedback and flow tools stay opt-in in Settings \u2192 AI Connections. If you had customised your tool groups before, your selection is kept exactly as it was \u2014 only the old read-only default moves to the new default.",
      "Telemetry: anonymous, aggregate app-behaviour counts are now on by default for installs that never answered the old ask, with a one-time notice. Anyone who declined before stays off, and you can turn it off anytime in Preferences \u2192 Privacy. File contents, names, paths and AI prompts are never collected.",
      "Prism: Multiple Variables variable types import back, multiple-regression format guards and contingency-table shapes are corrected. Descriptive-statistics and ROC analyses now import and write, and Spearman, Yates/trend and repeated-measures mappings round-trip (proofed against real Prism specimens).",
      "Statistics: multiple-regression coefficients carry 95% confidence intervals, and rank tests warn when P < 0.05 is unreachable at the sample size.",
      "Reports, folders and plugins: report type and string escaping are fixed, preference confirmation is bounded, manual folder folds are per-folder, and the Linux AppImage staging refuses directory destinations.",
    ],
  },
  {
    version: "2.15.18",
    title: "Titer 2.15.18 \u2014 single-variable Prism Multiple Variables tables write natively; sweep-161 fixes",
    items: [
      "Prism export: single-variable Multiple Variables tables now write as native multivariable tables (variable types included), so multiple-regression and correlation-matrix analyses on them round-trip to Prism and back; MV tables whose columns form grouped replicate/summary datasets still flatten to Column, and calculated-variable formulas, categorical level orders and the choice among multiple label variables are not written. Data-set subsets (sets) are honoured by the correlation, chi-square and regression writers and importers.",
      "Reports and CLI: dollar amounts and $math$ in names, notes and statistics stay literal text in Markdown/CSV/JSON exports, fitted curves are named in the omitted-tables notice, and extra cached-result fields are preserved instead of dropped.",
      "Clipboard and folders: drawing paste/cut can no longer land in a different tab than it started in, and a manually folded folder no longer stays folded when you switch folders.",
      "AI tools: invalid preference keys are refused cleanly, set values are visible in the activity log, and update status reports unknown instead of trusting a stale cached manifest.",
    ],
  },
  {
    version: "2.15.17",
    title: "Titer 2.15.17 \u2014 Prism write: two-way ANOVA, contingency, correlation, multiple regression",
    items: [
      "Prism export: ordinary two-way ANOVA (with post-tests by columns within rows or rows within columns), contingency-table Fisher/chi-square, Pearson correlation, and multiple linear regression are now written to .prism and recompute in Prism \u2014 and Prism files carrying them import back as the same analyses.",
      "AI tools: preferences are readable and settable over MCP, and update status is readable without installing anything (123 tools). Telemetry consent and installing updates stay yours.",
    ],
  },
  {
    version: "2.15.16",
    title: "Titer 2.15.16 \u2014 sweep-159 fixes: folders, clipboard, reports, Prism export",
    items: [
      "Folders: revealing a table in a collapsed folder no longer saves the folder as open, the folder keyboard cursor can no longer delete the wrong sheet, and folder updates over MCP report only changes that actually happened.",
      "Prism export: linear-regression inputs mirror the analysis exactly (selected Y datasets, pinned columns), fixed points win over force-origin, and compare-two-groups effect-size defaults round-trip.",
      "Reports: note text, summaries and names are escaped so they can never become report structure, links or tables, in the app and the headless CLI alike.",
      "Clipboard and conclusions: drawing copy/paste stays in order across panels, and conclusion wording for trend rows, smoothed derivatives and long p-value lists is corrected.",
    ],
  },
  {
    version: "2.15.15",
    title: "Titer 2.15.15 \u2014 Prism write: ANOVA, Kruskal\u2013Wallis, one-sample; more AI tools",
    items: [
      "Prism export: one-way ANOVA (ordinary and Brown-Forsythe/Welch, with Tukey/Dunnett/T3/Games-Howell/Bonferroni/\u0160\u00edd\u00e1k/Holm-\u0160\u00edd\u00e1k/LSD/FDR post-tests), Kruskal\u2013Wallis with Dunn, and one-sample t / Wilcoxon analyses are now written to .prism and recompute in Prism \u2014 they used to be named in the write report as not written.",
      "AI tools: a sheet's note, tags and Navigator highlight are controllable over MCP, a sheet can be made active, and tabs can be reordered (120 tools).",
      "Fixes: a failed table-folder update no longer applies its rename before erroring, creating a duplicate-named folder reports the numbered name it got, and linear-regression export no longer silently drops slope-comparison or weighting settings.",
    ],
  },
  {
    version: "2.15.14",
    title: "Titer 2.15.14 \u2014 Prism write: linear regression + two-group tests; folder tools for AI",
    items: [
      "Prism export: simple linear regression and compare-two-groups analyses (unpaired/Welch/paired t, Mann-Whitney, Wilcoxon) are now written to .prism and recompute in Prism \u2014 they used to be named in the write report as not written.",
      "AI tools: table folders are fully controllable over MCP \u2014 list, create, rename/recolor/collapse, delete (tables kept), and move tables in or out (117 tools).",
    ],
  },
  {
    version: "2.15.13",
    title: "Titer 2.15.13 \u2014 sweep-158 fixes: conclusions, reports, notes, folders",
    items: [
      "Conclusions: chi-square trend, survival, smooth/differentiate/integrate and baseline wording now match what the analysis actually computed.",
      "Reports and exports: note text and sheet/table names are escaped so they can never become report structure or links, in the app and the headless CLI alike.",
      "Notes and folders: \u2318B bolds note text while typing, bold-inside-italic parses correctly, and revealing a table no longer marks the project dirty.",
      "Flow gates: a polygon gate move can no longer collapse the ring, and a flat rotated ellipse can be resized again.",
      "Validation page: the published counts now label R-backed cases, refusals, graph figures and counts exactly.",
    ],
  },
  {
    version: "2.15.12",
    title: "Titer 2.15.12 \u2014 table folders, double-click settings, formatted notes",
    items: [
      "Sidebar: group tables into named, colored folders \u2014 create, rename, recolor, collapse, drag tables in and out, or use Move to Folder. Deleting a folder keeps its tables, and folders save with the project.",
      "Graphs: double-click an axis, the legend, the title or a series to open its Format-panel settings, scrolled into view and highlighted.",
      "Notes: bold, italic and underline runs in floating notes and sheet notes, with B/I/U buttons and \u2318B/\u2318I/\u2318U while editing.",
      "Prism export: table folders are named in the write report when a .prism/.pzfx file cannot carry them (the tables are written, ungrouped).",
    ],
  },
  {
    version: "2.15.11",
    title: "Titer 2.15.11 \u2014 plain words everywhere, axis titles grouped",
    items: [
      "Plain-words conclusions now cover binding, enzyme inhibition, dose-response special, spline/lowess, smooth/differentiate/integrate, remove-baseline and the table transforms \u2014 every analysis says what it found.",
      "Format panel: each axis title and its spacing now sit with that axis's scale, range and breaks instead of under Text.",
      "Headless CLI: convert writes atomically through the same validated path as export, so a crash cannot corrupt an existing output.",
    ],
  },
  {
    version: "2.15.10",
    title: "Titer 2.15.10 \u2014 sweep 157 fixes land",
    items: [
      "Flow gates: rotated-ellipse resize follows the drag, invisible or off-pair gates no longer catch drags, polygon handles and axis-break previews line up, log-axis moves keep their ratio width, and the population picker reads All events instead of blank.",
      "Reports and search: project reports now list graphs, figures and samples with their parent sheets, note text cannot inject report structure, deep MCP search covers table notes, and Copy Markdown carries DF/Dependency columns, the Data analyzed section and descriptive extras.",
      "Shortcuts: the catalog is platform-correct — Windows/Linux get Ctrl+Shift+S for Save As and no mac-only Duplicate/Close All — with New/Open, Fill Down, Notes, Inspector and User Guide added.",
      "Headless CLI: export/report/results can never overwrite the project being read (even through links or a read-only folder), stale cached results are named instead of rendered, piping to a closed pipe exits quietly, and failures exit 1 like sibling verbs.",
    ],
  },
  {
    version: "2.15.9",
    title: "Titer 2.15.9 \u2014 trend conclusions name their direction",
    items: [
      "Plain words: trend tests now say which way — a chi-square trend share rises or falls, survival gets longer or shorter, an ANOVA linear trend rises or falls with its slope. Descriptive statistics, PCA, k-means, hierarchical clustering, frequency distribution, Monte Carlo, multiple logistic and Poisson regression, mixed effects, competing risks and P-value stacks get plain-words conclusions too.",
      "Tables: select several columns and drag one header edge to set them all to the same width; double-click fits each selected column to its content — one Undo step.",
      "Drawings: text objects can be left, center or right aligned in their box (on screen and in exports), and Cut (Cmd/Ctrl+X, Edit menu) moves selected drawings through the clipboard like Copy/Paste.",
      "Sweep 157 fixes: a flow gate on other parameters no longer catches drags on this plot, the titer report CLI names a malformed cached result instead of leaving it blank, and deep MCP search finds info constant notes.",
    ],
  },
  {
    version: "2.15.8",
    title: "Titer 2.15.8 \u2014 drag flow gates to edit them on the plot",
    items: [
      "Flow cytometry: drag a rectangle, ellipse or polygon gate on the dot plot to move it, drag its edges/corners to resize, or drag polygon vertices to reshape; population stats recompute on release. The Population picker no longer lists All events twice.",
      "Copy Results as Markdown and the titer results CLI now keep exact values, mask unstable parameters like the results view, and name any tables they omit; info-sheet constant notes are searchable and editable (sweep 156).",
      "Keyboard Shortcuts dialog under Help, full project Markdown report (File menu and titer report CLI), and deep MCP search into info sheets and notes (tracks 25-28).",
    ],
  },
  {
    version: "2.15.7",
    title: "Titer 2.15.7 \u2014 biphasic/bell log-x phases start in order at molar-scale midpoints",
    items: [
      "Prism export: biphasic and bell-shaped log(concentration) models now start their two phases in the right order at the usual negative (molar-scale) midpoints instead of inverted; at zero or positive midpoints the starts are still identical or inverted (sweep 156/157).",
      "Analysis results can be copied as Markdown in one click, and exported headlessly with the new titer results CLI (Markdown/JSON/CSV).",
      "Project search now indexes Info Sheet constants and notes, with a #i filter for info sheets.",
    ],
  },
  {
    version: "2.15.6",
    title: "Titer 2.15.6 \u2014 Prism initial values start distinct and at the right scale",
    items: [
      "Prism export: paired-phase models (two/three-phase decay and association, sum of two Gaussians/Lorentzians, biphasic, bell-shaped, two-site competition) now start their phases at distinct values instead of identical ones (sweep 155).",
      "Linear-quadratic cell-death starts now match each variant's Y scale (fraction, percent, count), and log-Y semilog/log-log models start at unit sign instead of exp(YMAX) (sweep 155).",
    ],
  },
  {
    version: "2.15.5",
    title: "Titer 2.15.5 \u2014 semilog and log-log curves write to Prism",
    items: [
      "Prism export: semilog, log-log, exponential-growth (log population), and two-site competition models now write to .prism instead of being dropped (seq 289 tranche 6).",
      "Dose-response initial values fixed: every EC50/IC50 midpoint now starts at the midpoint concentration (sweep 154).",
    ],
  },
  {
    version: "2.15.4",
    title: "Titer 2.15.4 \u2014 cell-death curves write to Prism",
    items: [
      "Prism export: six linear-quadratic cell-death models now write to .prism instead of being dropped, with small-multiplier starting values (seq 289 tranche 5).",
      "Dose-response initial values fixed: Kd/Km/Khalf midpoints start at the midpoint concentration and allosteric Hill slope at unit sign (sweep 153).",
    ],
  },
  {
    version: "2.15.3",
    title: "Titer 2.15.3 \u2014 normalized curves write to Prism",
    items: [
      "Prism export: normalized agonist and inhibitor fits (3PL and variable-slope, concentration and log-concentration) now write to .prism instead of being dropped, with unit-slope starting values.",
      "Flow cytometry tests hardened against late first-run sheets stalling gating (sweep 152).",
    ],
  },
  {
    version: "2.15.2",
    title: "Titer 2.15.2 \u2014 seven more curves write to Prism",
    items: [
      "Prism export: asymmetric 5PL, biphasic, bell-shaped, and absolute IC50 fits (concentration and log-concentration forms) now write to .prism instead of being dropped.",
    ],
  },
  {
    version: "2.15.1",
    title: "Titer 2.15.1 \u2014 five more curves write to Prism",
    items: [
      "Prism export: agonist 3PL (X), damped sine wave, sinc, line through origin, and horizontal line fits now write to .prism instead of being dropped; beta growth-decay and lognormal exports also get distinct, sensible starting values.",
    ],
  },
  {
    version: "2.15.0",
    title: "Titer 2.15.0 \u2014 more curves survive the trip to Prism",
    items: [
      "Prism export: 26 more nonlinear fits now write to .prism instead of being dropped \u2014 cubic-to-sextic polynomials, hyperbola, 3PL/5PL dose-response, association and three-phase decay, growth curves, Michaelis-Menten family, sums of Gaussians/Lorentzians, and more.",
    ],
  },
  {
    version: "2.14.0",
    title: "Titer 2.14.0 \u2014 legend text, Resize Graph, multi-line titles",
    items: [
      "Graphs: edit legend text per series (revert to column titles any time) and choose square or rectangular legend keys.",
      "Graphs: Resize Graph scales the graph together with its fonts and symbols (80% / 125% in the Format panel).",
      "Tables: column titles can break over two lines with Shift+Enter; plus sweep-146/147 backup, telemetry and flow fixes.",
    ],
  },
  {
    version: "2.13.3",
    title: "Titer 2.13.3 \u2014 notes that minimize, Magic examples everywhere",
    items: [
      "Notes: floating notes can be minimized to one line and carry a web link that opens in your browser.",
      "Graphs: save any graph as a Match example on this machine and apply its style in any project, not just the current one.",
      "Backups: a backup generation can never reuse the previous snapshot's name after a relaunch; plus sweep-146 fixes.",
    ],
  },
  {
    version: "2.13.2",
    title: "Titer 2.13.2 \u2014 crash-safe backups and safer saving",
    items: [
      "Backups: a crash mid-backup can no longer tear the snapshot/sidecar pair, and a backup that fails verification is kept for inspection instead of being deleted.",
      "Saving: read-only files are refused instead of overwritten, and atomic saves preserve file permissions.",
      "Flow cytometry: Unicode names in Gating-ML workspaces import correctly; plus sweep-144 fixes and gate hardening.",
    ],
  },
  {
    version: "2.13.1",
    title: "Titer 2.13.1 \u2014 backup integrity and flow fixes",
    items: [
      "Backups: restore now verifies a checksum before using a snapshot, and a corrupt backup is kept for inspection instead of being pruned or restored.",
      "Flow cytometry: drawn polygon gates keep their exact shape, workspace imports resolve sample paths on the right drive, and flow histograms keep their default axis.",
      "Fixes: sweep-142 fixes across flow, plugins, Copy-Methods and plate import, plus a launch-refusal log so a refused start leaves a trace.",
    ],
  },
  {
    version: "2.13.0",
    title: "Titer 2.13.0 \u2014 workspace extensions, FlowJo gating, Venn/UpSet",
    items: [
      "Extensions: workspace extension panels with signed packages, scoped consent, managed installs and verified LabForge handoffs.",
      "Flow cytometry: flow graphs now label their axes, offer on-graph X/Y parameter pickers, and rectangle/polygon/ellipse gate tools that create populations with % of parent.",
      "Graphs: Venn and UpSet diagrams from Multiple Variables tables, with honest notes for overlaps that cannot be drawn exactly.",
      "Analyses: JZS Bayes-factor prior presets in the t-test wizards; Copy-Methods sentences for repeated-measures ANOVA, Friedman, chi-square, normality and KS tests.",
      "Import: an in-app Prism import summary shows what converted cleanly and what was lost; table formulas now fail loudly on bad references instead of reading as zero.",
      "Fixes: sweep-140 fixes across statistics, graphs, MCP/Rust, store/UI and test infrastructure.",
    ],
  },
  {
    version: "2.12.0",
    title: "Titer 2.12.0 \u2014 radar charts, plate import, agreement",
    items: [
      "Graphs: a new Radar chart type for comparing profiles across axes.",
      "Tables: microplate-reader import brings plate layouts straight into a table.",
      "Analyses: agreement statistics \u2014 intraclass correlation (ICC) and Cohen's kappa \u2014 plus profile-likelihood confidence intervals for GLMs, and equivalence bounds can be set in standardized (Cohen's d) units.",
      "Fixes: sweep-139 and CodeRabbit burn-down fixes across statistics, Check-in-R, reference bands, export/MCP, dialogs and test infrastructure.",
    ],
  },
  {
    version: "2.11.0",
    title: "Titer 2.11.0 \u2014 grouped outliers, named factors, one selection",
    items: [
      "Analyses: Identify outliers (ROUT/Grubbs) now runs per group on grouped tables, and grouped ANOVA narration, Copy-Methods and the wizard use your factor names.",
      "Graphs: group labels can sit on the X axis for separated grouped graphs, drawn text and labels take bold/italic/underline, and automatic axes write plain figures without thousands separators.",
      "Tables: one selection across table and graph, and pasting Excel thousands separators offers a convert.",
      "Fixes: 40 sweep-138 bugs across statistics, Prism conversion, flow, UI and test infrastructure.",
    ],
  },
  {
    version: "2.10.0",
    title: "Titer 2.10.0 \u2014 estimation panels, reference bands, bulk export",
    items: [
      "Estimation: Cumming multi-group estimation panels, log-difference and paired-ratio bootstrap intervals, and standardized-d TOST equivalence bounds.",
      "Graphs: reference lines can carry a band (typed \u00b1, or group SD / SEM / 95% CI), plus power and E-notation axis number formats.",
      "Export: bulk table-data export for the whole project, from the menu and MCP.",
      "Check-in-R slice 2: rank tests, Welch ANOVA, correlation matrices, weighted lines and Kendall now recompute in R.",
    ],
  },
  {
    version: "2.9.0",
    title: "Titer 2.9.0 \u2014 Check-in-R, Prism import loss report",
    items: [
      "Check-in-R: export the analysed data with a commented R script that recomputes the analysis in base R, and verify agreement in-app via webR.",
      "Prism import: a transferred / regenerated / dropped loss report, .pzfx input in the converter CLI, and batch directory conversion with a per-file report.",
      "Flow cytometry: .fcs files now open from File > Open, drag-and-drop, Open With and File > Import FCS File.",
      "Fixes: sweep-137 flow, updater, UI, lib-stats and test-infra lanes, sweep-140 colour/PNG/encoder guards, and a Prism grouped-import ceiling refusal.",
    ],
  },
  {
    version: "2.8.0",
    title: "Titer 2.8.0 \u2014 estimation, Bayes/TOST, Venn/UpSet, formulas",
    items: [
      "Estimation: seeded BCa and percentile Gardner-Altman estimation panel for two-group comparisons, with reproducible bootstrap intervals.",
      "Bayes and equivalence: JZS Bayes factors and TOST equivalence tests for one-sample and two-group t tests.",
      "Graphs and tables: Venn and UpSet set diagrams, A1 cell formulas in data tables, Copy-Methods sentences with journal export presets, plus sweep-136 graph/stats and CodeRabbit burn-down fixes.",
    ],
  },
  {
    version: "2.7.5",
    title: "Titer 2.7.5 \u2014 sweeps 136/139, FlowJo spillover duplicates",
    items: [
      "Flow: duplicate spillover keyword variants collapse to the last value with a named conflict note, every bare SPILL variant is handled, WSP entity and bound handling is fixed, and arcsinh subnormal, ellipse and FCS stem edge cases are corrected.",
      "Plugins, updater and workflows: plugin verifier coverage and recovery races are fixed, duplicate-name type refresh and linked-paste handling are corrected, and fractional series indices and trailing-caret parse streams are refused instead of silently misread.",
      "Testing: plane25 pin suites and a fourth FlowJo compensation E2E join the gate. Seq 750 remains open \u2014 narrowed, not a proven fix.",
    ],
  },
  {
    version: "2.7.4",
    title: "Titer 2.7.4 \u2014 sweep 138, FlowJo spillover spellings",
    items: [
      "Imports and tables: oversized .prism replicate ranges and over-declared layouts are refused instead of fabricating columns, group and subcolumn renames keep their variable types, level order and label variable, and cell-background paint clamps negative range starts.",
      "Export and flow: Keynote export refuses non-finite geometry, writing a ragged row wider than the table no longer crashes, and lone case or space variants of $SPILLOVER, $SPILL and $COMP are canonicalised so compensation is no longer silently absent.",
      "Testing: plane24 pin suites, a mounted-frame plugin provenance E2E and a third FlowJo compensation E2E join the gate. Seq 750 remains open \u2014 narrowed, not a proven fix.",
    ],
  },
  {
    version: "2.7.3",
    title: "Titer 2.7.3 \u2014 sweeps 135/137, FlowJo compensation shapes",
    items: [
      "Statistics and flow: huge-shape gamma and F distributions are accurate off-centre again, WSP ellipse gates survive extreme display scales, arcsinh keeps subnormal intermediates, and FCS export escapes Windows reserved file names with extensions.",
      "Plugins, imports and updates: attested panel plugins over the persistence cap launch from hash-verified recovered source, XLSX markup declarations no longer import as phantom rows, converter dialogs re-confirm only on real changes, and rollback staging no longer quits a forced update.",
      "Search and testing: floating notes are findable, variable-type level reads no longer crash on short rows, and sweep135/plane23 pin suites plus a nested FlowJo compensation E2E join the gate. Seq 750 remains open \u2014 narrowed, not a proven fix.",
    ],
  },
  {
    version: "2.7.2",
    title: "Titer 2.7.2 \u2014 sweeps 135\u2013136, security remainder, FlowJo compensation E2E",
    items: [
      "Workflows and export: cleaning empty rows no longer retargets exclusions, backgrounds or row-group bands onto the wrong data; .pzfx/.prism writers now name line-break collapse and renamed-title heading loss instead of rewriting silently, and comma-decimal export leaves renamed title columns alone.",
      "Security and updates: plugin probe fixtures are committed and hash-bound, side-by-side staging can enforce an expected checksum, the Linux harness X server requires an auth cookie, release CI drops its write grant, and the manifest signing ceremony is documented with an offline verifier. Signing itself is still held for the publisher-key ceremony.",
      "Testing: plane21/plane22 pin suites, a runtime-generated FlowJo compensation E2E with per-event oracle values, and strengthened CodeRabbit pins join the gate. Seq 750 remains open \u2014 narrowed with new crash evidence, not a proven fix.",
    ],
  },
  {
    version: "2.7.1",
    title: "Titer 2.7.1 \u2014 sweep 134 hardening",
    items: [
      "Plugins and updates: a stale project-bound plugin session no longer serves a new project, attestation loss on update stays disabled for review, translated Intel installs on Apple Silicon select the right update asset, and a wrong-architecture update is no longer offered as installable.",
      "FlowJo and statistics: markup-bearing XLSX processing instructions no longer import as phantom rows, gating depth caps measure the tree in either order, covariance scale handling is relative, and huge-shape gamma/F distributions stay accurate near the mean.",
      "Dialogs and wiring: converter controls respect the busy state, stale parse workers cannot fail their replacements, and sweep-134 pin suites join the gate. Seq 750 remains open \u2014 not a proven fix.",
    ],
  },
  {
    version: "2.7.0",
    title: "Titer 2.7.0 \u2014 plugin publisher attestation, updater hardening",
    items: [
      "Plugins: reserved plugin ids now require publisher attestation signed with the Titer publisher key, and project scope is guarded so a plugin cannot reach outside the project it was opened for.",
      "Updates: per-architecture update assets, publisher-signature verification, and clean-launch rollback \u2014 an update that fails its first launch rolls back instead of stranding the install.",
      "CodeRabbit rounds 19\u201320 and coverage ratchets: huge-shape distribution caps, duplicate import naming, dialog focus fallbacks for disconnected or disabled invokers, and equivalence-harness identity fixes. Seq 750 remains open \u2014 not a proven fix.",
    ],
  },
  {
    version: "2.6.5",
    title: "Titer 2.6.5 \u2014 sweep 133, CodeRabbit rounds 17\u201318, coverage ratchets",
    items: [
      "Bug sweep 133 landed across graphs, FlowJo, statistics, dialogs and Rust \u2014 wide spaghetti duplicate-X, logicle/arcsinh overflow, frequency bins at extreme ranges, fallback-menu hangs, forced-update throws, and updater/plugin-fetch races.",
      "Two more CodeRabbit burn-down rounds (17 and 18) fixed hidden-axis scale bars, summary overflow fallbacks, Windows CLI console handles, import-sheet IME keys, gating-ML naming, and plugin liveness checks.",
      "Testing: plane17/plane18 and sweep-133 pin suites are wired into the gate, Rust and TypeScript coverage baselines ratchet against regression, and the headless mocked-bridge E2E batch grows to 18 cases. Seq 750 remains open \u2014 this release is further mitigation, not a proven fix.",
    ],
  },
  {
    version: "2.6.4",
    title: "Titer 2.6.4 \u2014 sweep 132, dialog gate FIFO, headless E2E",
    items: [
      "Native dialogs and figure rendering now share one FIFO across windows: a render span no longer registers under another window's showing dialog, queued dialogs cannot be starved or freed by a stale release, and a forced update whose quit is cancelled at a save prompt presents again instead of lapsing.",
      "Bug sweep 132 landed across graphs, statistics, FlowJo, dialogs and Rust \u2014 duplicate-X gaps, weighted-fit overflow, density placement at extreme ranges, workspace spelling variants, and plugin fetch header hardening.",
      "Two more CodeRabbit burn-down rounds (16 and 16b) fixed graph insets and axis breaks, ROC and proportion-interval extremes, flow transform collapse guards, converter/dialog lifecycle races, and host-fetch spelling variants.",
      "Testing: a headless mocked-bridge E2E harness with coverage ratchet now gates the app in one command, alongside the new sweep-132 and round-16 pin suites. Seq 750 remains open \u2014 this release is further mitigation, not a proven fix.",
    ],
  },
  {
    version: "2.6.3",
    title: "Titer 2.6.3 \u2014 render spans wait for dialogs, sweep 131 fixes",
    items: [
      "Figure rendering now waits while a native dialog is showing in any window, and dialogs wait for rendering in return \u2014 the two directions of the same macOS crash class are both serialized process-wide, with every transition logged.",
      "A queued dialog can no longer be silently dropped when another window closes, and a failed dialog release is traced as failed, never as released.",
      "Bug sweep 131 landed: 61 fixes across views, statistics, dialogs, Rust/MCP and FlowJo \u2014 dense-trace export identity, ANOVA contrasts, telemetry windows, legacy gating export, plugin fetch hardening and MCP caps.",
      "Two more CodeRabbit review rounds landed (graphs, stats, flow, UI/a11y, Rust/MCP), including KDE extremes, through-origin guards, fallback-menu focus return and cross-process settings-save locking.",
    ],
  },
  {
    version: "2.6.2",
    title: "Titer 2.6.2 \u2014 dialogs serialize across every window, telemetry counts exactly once",
    items: [
      "Native dialogs and file panels now serialize process-wide across all project windows behind figure/graph rendering, closing the cross-window path behind a rare macOS crash during export. Every transition is logged.",
      "Anonymous telemetry (opt-in, off by default) now counts each day exactly once even after offline stretches, a queued payload can only be deleted as itself, and turning a kind off mid-send stops further sends immediately.",
      "A third CodeRabbit review sweep landed: calc-variable incremental parity, sparse-row handling, multifactor residuals, Dunnett control selection, graph/export caps and paste fidelity, FlowJo compensation honesty, and UI dialog replay, splitter and keyboard fixes.",
      "Import, export and figure edge cases tightened further: composed-figure shape caps, drawing-object paste sizes, axis tick limits, and disclosure text that matches what the app actually does.",
    ],
  },
  {
    version: "2.6.1",
    title: "Titer 2.6.1 \u2014 native dialogs no longer race figure export, plus a deep review-fix sweep",
    items: [
      "Native message dialogs and file panels now queue behind figure/graph rendering instead of presenting over it \u2014 the combination behind a rare macOS crash during export \u2014 and every dialog transition is logged.",
      "A second CodeRabbit review sweep landed six fix lanes: stats (cache bounds, segmental AICc, tiny-P accuracy), store/tables data integrity, graphs/export correctness, FlowJo and file-import honesty, UI disclosures and keyboard traps, and Rust/MCP/bridge hardening.",
      "Plugin requests can now follow redirects to declared origins on macOS, job listings page with offset, and cross-table analysis links that would silently fit the wrong data are refused with a clear message.",
      "Import and export edge cases tightened throughout: decimal-comma tables, linked-file refresh, paste-size ceilings, sheet names, colour validation, and axis-break exports all behave honestly at their limits.",
    ],
  },
  {
    version: "2.6.0",
    title: "Titer 2.6.0 — opt-in anonymous telemetry you can inspect, plus a full review-fix sweep",
    items: [
      "Anonymous telemetry arrives as two separate opt-in switches (usage and reliability), both off by default. Preferences shows exactly what would be sent, the queued daily payloads waiting on this machine, and delete controls — turning a switch off discards its queued data at once.",
      "The payload is counts and coarse buckets only: no identifiers, file names, paths, data values, prompts, or free text, at day granularity. The full contract and privacy page ship in the repo docs.",
      "A CodeRabbit review sweep of the whole history produced five fix lanes: export/grid raster caps and paste marks, clipboard and keyboard traps, workflow tab binding and backup snapshot guards, FlowJo/files format honesty, and a stats cluster across ANOVA, correlation, mixed models, and survival.",
      "Flow transforms now carry both convention versioning and Gating-ML output bounds, so legacy gate coordinates and bounded transforms round-trip without moving.",
      "Hardening throughout: unknown transforms are preserved instead of dropped, linked images and script effects fail honestly, and the new telemetry and review-fix suites run in the release gate.",
    ],
  },
  {
    version: "2.5.0",
    title: "Titer 2.5.0 — Batch Analyze dialog, omega-squared intervals, table tools for assistants",
    items: [
      "Batch Analyze gets a real dialog: pick the tests, set per-test settings, and collect the results into one async results node.",
      "Omega-squared now carries 95% confidence intervals (noncentral-F bounds) across the ANOVA family, with the total-omega interval pinned by design where it is unbounded.",
      "Assistants can drive the new table features over MCP — sort rows, rename subcolumns, integer-only columns, row titles — plus a read-only Prism-compatibility preflight that names risks before you export or save.",
      "More edit ops for assistants: paste-names and rename-subgroup join the table edit tool, matching the grid menu.",
      "Format honesty: the .prism/.pzfx writers now name every construct they drop, and OLE2 (.pzm/.pzt) refusals explain the Prism 10+ remedy.",
      "Graph fixes: the ridgeline top ridge no longer clips, slopegraph labels stop crowding, Number at Risk ticks honour a natural-log scale, and picture crop/rotation baking is pixel-exact.",
      "Sweep 129: 62 fixes from a full-codebase audit — raster exports draw every point again, canonical pooling in competing-risks and multifactor checks, scale-invariant Games-Howell, and store/UI/MCP freshness guards.",
      "Hardening throughout: linked-paste blocks tear safely on structural edits, group renames keep integer-only declarations, relocated Y titles stay on the sheet, and the docs counts are derived from the registries so they cannot drift.",
    ],
  },
  {
    version: "2.4.0",
    title: "Titer 2.4.0 — new graph types, axis and layout control, analysis surface",
    items: [
      "New graph types: raincloud and slopegraph, a competing-risks cumulative-incidence graph, and density/ridgeline plots on XY and Multiple Variables tables.",
      "Axes grow up: natural-log scale, minor ticks, reversed axes, tick-label prefix/suffix and rotation, frame and page colours, spines, origins, row-title labels, Y-title placement, category ticks, and a Graph Inspector.",
      "Tables and layout: sort rows, subcolumn and rich titles, integer entry, merged-cell paste, and layout objects you can place, rotate, align, lock, nudge and crop — picture crop and rotation now bake into exported pixels.",
      "Bar and XY appearance: bar labels and baseline, spaghetti strands, box-at-X, plotting order, hand-nudged points, grand-statistic lines, error envelopes on area plots, per-series line width and mode, and a screen-only point cap — exports always draw every point.",
      "Analysis surface: batch analyze, create-with-name, checklists, materialized data-operation results, search, two-proportion power, automatic degrees of freedom, a competing-risks analysis, Nakagawa R2, and a live-results figure panel.",
      "Finding your way: navigator search chips, source tooltips, hover previews, keyboard zoom, drag a table onto a graph, a Welcome Learn section, and Prism ZIP (.pzm) method import.",
      "Launch fix: Titer no longer refuses to open on managed Macs where the session probe reads clear inside a normal desktop session — it now refuses only when SSH markers agree.",
      "Hardening throughout: sweep-128 fixes for undo, caps, export, density, statistics and import, plus pzfx/xlsx/.pzf format remainders and MCP batch/workflow tools with a saved-workflow library.",
    ],
  },
  {
    version: "2.3.0",
    title: "Titer 2.3.0 — correctness hardening, route equivalence, accessibility",
    items: [
      "AI/MCP analyses can no longer publish or cache a stale result: if the data changes mid-run, the analysis reruns on the current data instead of returning the old outcome.",
      "The UI, MCP and workflow routes now behave the same where they used to diverge — workflow hosts get undo/redo and named undo steps, MCP-created graphs get autocomplete titles, and staleness is handled identically on every route.",
      "Statistics correctness at the extremes: descriptive statistics stay accurate at very large and very small magnitudes, and Dunnett, Fieller, Kruskal, repeated-measures and z-score edge cases refuse or compute correctly instead of silently returning wrong numbers.",
      "Flow cytometry hardening: a workspace file that could hang the importer is now bounded, and legacy scaling keywords, Gating-ML and compensation matrices are validated with named refusals.",
      "File-format hardening: clipboard/CSV imports refuse junk after closing quotes, and Prism/HLX import names every mark or padding it drops instead of dropping it silently.",
      "More Prism parity: automatic degrees of freedom, heatmap formatting, missing-value variables, hiding axis/scale bars, and extra axis ticks.",
      "Accessibility: keyboard grid rename, menu and tab-bar keyboard navigation, screen-reader labels and live regions, and higher-contrast error text.",
    ],
  },
  {
    version: "2.2.0",
    title: "Titer 2.2.0 — stress ceilings with loud refusals, new graph types, deeper analyses",
    items: [
      "Very large projects hit clear ceilings instead of hanging or silently truncating: imports, exports, grids, graphs, analyses, AI/MCP reads and project open/save now refuse loudly — naming what was cut and why — when a limit is reached, and undo retention is bounded by size with the shortening announced.",
      "New graph types: density plots, ridgeline plots and waterfall charts join the graph menu.",
      "Analyses: Kendall's tau-b correlation and nonparametric effect sizes (AUC / rank-biserial, epsilon-squared, Kendall's W, Hodges-Lehmann confidence intervals), omega-squared effect sizes across the ANOVA family with nested effect tables and diagnostics, and a multi-model AICc comparison table (compareModels) for curve fitting.",
      "Graph formatting now travels with saved layouts — the full formatting bundle is stored in saved layouts, and built-in layouts carry it too.",
      "Data operations: live sqrt, reciprocal, exp and square transforms, plus hyperbolic functions in calculated variables.",
      "Prism export/import now names every graph, figure and layout it drops, so nothing disappears silently.",
      "Also in 2.2.0: survival/clinical checks (Bland-Altman proportional and ratio checks, Cox proportional-hazards assumption test, ROC positive-class choice) and faster large-project loading.",
    ],
  },
  {
    version: "2.1.0",
    title: "Titer 2.1.0 — large-project speed, AI chat tool calling, graph and FlowJo depth, plugin hardening",
    items: [
      "Large projects are much faster: calculated-variable aggregates are computed once per recompute (MEAN over 100,000 rows measured 4.5 s to under 0.1 s), one-cell edits recompute only what changed, summary tables update incrementally, and spreadsheet/PZFX opening parses faster. Opening a large .hlx no longer blocks the window while it parses, and the statistics engine now starts on first use instead of at launch.",
      "AI chat: tool calling with Muse (Meta) models is verified working — the assistant can list, search and read your tables and graphs, with the in-app tool groups on by default so it can build graphs and figures — and a chat that fails mid-reply now says so in the transcript with your partial reply kept, instead of stopping silently.",
      "Graphs and figures: error bars can draw as a shaded band, legends toggle from the graph, figure panels get their own menus, linked images stay linked to their files, and multi-line text and fixed-look styling round out the new options.",
      "More parity: two-way repeated-measures ANOVA reports the full strata table with Greenhouse-Geisser correction alongside the uncorrected result, column graphs draw a summary table's stored SD/SEM as error bars, and graphs copy to the clipboard as SVG or 300 DPI PNG.",
      "Analyses: profile confidence intervals for curve fits, a more complete linear regression (interpolation intervals, runs test, constraints), and group-comparison results import from .prism files.",
      "FlowJo / FCS: the Gating-ML importer now reads the standard dialect (36 of 47 public fixtures, up from 3), .wsp workspaces open, compensation controls are honoured, $TIMESTEP scales Time to seconds, and legacy $PnE/$PnG scaling is linearised.",
      "Saving to Prism format now names any graphs or layouts it could not write, so nothing is dropped silently — the graphs themselves still are not written to .prism yet.",
      "Plugins are held to tighter bounds: network redirects are re-checked against declared origins, package entries are screened, a plugin can only use permissions it both declared and was granted, and disabling a plugin revokes its in-flight calls.",
      "Fixes: a backup/save race, imported row titles surviving export, and duplicate-name checks that no longer depend on letter case.",
      "Also in 2.1.0: table transpose and graph inset zoom; statistics edge cases across survival, correlation, nonlinear, contingency, t-test, ANOVA, descriptive and multiple-comparison analyses; accessibility passes over the grid, AI chat, graphs, dialogs, forms, toasts, menus and zoom; file-format fuzz hardening for CSV, Prism, spreadsheet, .pzfx, .hlx, clipboard, backup and graph export; and updater hardening (offline/proxy handling, download integrity, slow-quit swap, channel validation).",
      "AI chat tool rows now collapse to a one-line summary you can expand, and creating a graph through the assistant/MCP no longer drops excluded points silently.",
    ],
  },
  {
    version: "2.0.41",
    title: "Titer 2.0.41 — faster opening, saving, selection and backups, plus sweep fixes",
    items: [
      "Opening large projects is quicker: the duplicate check and the unchanged-contents compare on open no longer re-read or re-serialize the whole file — measured several-fold faster on large projects, with the same warnings and results.",
      "Saving large projects is quicker and smaller: big project files are now written as compact JSON (about a quarter smaller in testing), and older Titer versions still open them; files saved by older versions open as before.",
      "Graph selection on dense plots is quicker: the check that runs on every draw to drop selected points that are no longer drawn now reads point keys alone instead of restyling every point, and an empty selection skips building the selection ring altogether.",
      "Backups are faster: the automatic backup snapshot writes now travel as raw bytes instead of encoded text, so large projects back up in a fraction of the time.",
      "Fixes from the 2.0.40 review: R plugin analyses work again for groups of 256 rows or more; dense-graph error bars, axis breaks, legend toggling and off-scale alerts are corrected; and undo trimming for very large tables never drops your most recent step (Undo may still reach back fewer steps on huge tables).",
      "Imported row titles are preserved: headings from delimited and spreadsheet imports now survive export instead of being replaced.",
    ],
  },
  {
    version: "2.0.40",
    title: "Titer 2.0.40 — large-table speed: binary stats transfer, dense graphs, incremental edits",
    items: [
      "Faster analyses on large tables: long numeric columns now travel to the statistics engine as binary data instead of text it has to re-read on every run — data transfer measured roughly 18–31× faster at 100,000 rows, with results unchanged (verified bit-identical across 16 analysis families).",
      "Dense graphs draw every point: scatter, individual-value, and box/violin point layers above 5,000 points now render on a fast WebGL layer instead of thinning points away or freezing, and exports still hold the full data. Bubble charts keep their existing point cap, since each bubble carries its own size and colour.",
      "Editing large tables is quicker: a one-cell edit now re-reads only what changed instead of re-scanning the whole table — several-fold faster recalculation at 100,000 rows and up — and undo history for very large tables is trimmed to a memory budget, so Undo may reach back fewer steps instead of growing without bound.",
      "Load warnings and decimal commas, refined: warnings from a previous project no longer linger after load or close, and the decimal-comma Convert now spares columns you typed by hand as categorical or label, so level names are never rewritten.",
      "FlowJo / FCS: keyword sections with empty values are read more robustly, exact keyword spellings win, and per-channel data types no longer leak across channels.",
    ],
  },
  {
    version: "2.0.39",
    title: "Titer 2.0.39 — persistent load warnings, decimal-comma convert, and sweep fixes",
    items: [
      "Warnings that stay put: anything in an opened project that couldn't be read as it was — a panel kept as a placeholder, a linked image Titer can't display yet — now shows as a warning count in the status bar until you dismiss it, instead of a one-time dialog on open. Click the count to see them.",
      "Decimal commas: with a period decimal separator, cells typed or pasted as decimal-comma numbers (like 1,5) are now detected above the table with a one-click Convert to numbers. A bare thousands group like 1,234 is never converted by mistake.",
      "AI chat: disconnecting a provider that has no key no longer disturbs other windows, and an unreadable chat-tools record can no longer widen which tools are on. Tool calling with Muse models is still being verified, so Titer doesn't claim it works yet.",
      "Figures: updating a figure through MCP now preserves compatibility panels, drag-replacing a panel drops its stale payload, and free placement accounts for panel spans.",
      "FlowJo / FCS: per-channel data types are masked correctly, keyword sections tokenise by FCS version, duplicate keywords read last-wins, and required keywords match exactly.",
      "Graphs and tables: horizontal-axis alerts and number formats, significance-pair cleanup when a linked analysis is deleted, and the sample sheet's error notes button are fixed.",
    ],
  },
  {
    version: "2.0.38",
    title: "Titer 2.0.38 — no-silent-loss file compatibility, FlowJo FCS fixes, AI chat defaults, and sweep fixes",
    items: [
      "No silent loss: project files containing figure panels or graph options this version can't draw exactly as saved now open with those panels kept as named placeholders and the options preserved and reported on open — saving writes them back instead of dropping them.",
      "New graph: horizontal column bars (center bar with error whiskers and points overlay) are now available for Column tables, and deleting an analysis immediately clears graph links to it (undo restores both).",
      "FlowJo / FCS: exported FCS files now declare their byte order correctly, so they read back with the right values in Titer and other tools; more real-world FCS files open, including ones with padded or unterminated keyword sections or missing offset keywords; and stray flag bits in integer FCS data no longer distort the values.",
      "AI chat: the read and analysis tool groups are now on by default unless you've chosen otherwise (destructive and export tools stay opt-in), and Muse Ember models now show the effort selector. Tool calling with Muse models is still being verified, so Titer no longer implies it works until that check passes.",
      "Bug sweep cycle 114: floating notes now work on figure and sample sheets with bounded coordinates, the Clone Graph dialog remembers your checkbox choices, `titer diff` handles duplicate and reordered content correctly, and AI provider errors (including sign-in and rate-limit failures) are no longer misreported as tool rejections.",
      "Files: empty or BOM-prefixed .hlx files now open through the file association instead of failing, and release verification now checks the full set of published downloads.",
    ],
  },
  {
    version: "2.0.37",
    title: "Titer 2.0.37 — table-aware test advisor, expanded AI tool calling, CLI tools, and faster startup",
    items: [
      "Guided Test Advisor is now table-aware: it reads your open table to pre-fill the study-design answers, and the new `titer_recommend_tests` MCP tool lets AI assistants recommend tests for a table directly.",
      "AI chat tools: DeepSeek, Qwen, Kimi, and GLM now support in-app tool calling, joining Anthropic, OpenAI, Google Gemini, and OpenRouter.",
      "Headless CLI: `titer export` now supports `--format csv|tsv|json` and `--all` to export every table in a project to a directory, and new `titer inspect` and `titer validate` commands summarize and check project files without opening the app.",
      "Floating notes over MCP: AI assistants can now read, add, update, and delete the floating notes on your sheets through new MCP tools.",
      "Headless CLI diff: new `titer diff` compares two project files and reports what changed — tables, analyses, and graphs — without opening the app.",
      "Faster startup: AI chat, the integrated terminal, and optional workspace views now load on demand, cutting the initial app bundle size by more than half.",
      "Accessibility and reliability: resolved all keyboard/ARIA accessibility warnings, registered the missing FlowJo base-column IPC handler on desktop builds, and enforced zero-warning ESLint and Rust Clippy gates.",
    ],
  },
  {
    version: "2.0.36",
    title: "Titer 2.0.36 — stability fixes, FlowJo corrections, and export polish",
    items: [
      "AI chat: identical tool calls from the model are now de-duplicated, and a confirmation that times out is reported honestly instead of claiming you declined.",
      "Updates: cancelling a quit no longer leaves the update helper armed, and the status bar now shows when an update download is in progress.",
      "Launch dialogs are queued instead of stacking, autosave no longer re-alerts, and deleting a chat thread now asks first.",
      "FlowJo: compensation now matches FlowJo/FlowKit exactly on real files, population statistics are reported on the linear scale, and workspaces written by Titer open correctly in FlowJo.",
      "Drawing objects now appear in graph exports, and importing from TCC-protected folders offers a way forward instead of failing silently.",
      "Security hardening from code scanning: stricter feedback deserialization, safer XLSX/clipboard handling, and tighter workflow permissions.",
    ],
  },
  {
    version: "2.0.35",
    title: "Titer 2.0.35 — MCP settings, Anthropic tools, and accessibility fixes",
    items: [
      "AI Connections settings: in-app chat tools are now grouped into 10 toggles — turn whole tool groups on or off instead of all or nothing.",
      "AI chat with Anthropic: models reached directly through Anthropic now support tool calls, matching the Ollama and OpenRouter paths.",
      "Accessibility: the Frozen Title pane now reports the correct row index to screen readers, so VoiceOver navigation matches the visible table.",
      "CI: the macOS session-gate test is now correctly skipped on macOS, so release builds no longer fail on headless runners.",
    ],
  },
  {
    version: "2.0.34",
    title: "Titer 2.0.34 — AI chat, ZIP safety, and sweep fixes",
    items: [
      "AI chat with Ollama: tool calls streamed by Ollama are now captured — previously the app missed them and reported an empty reply.",
      "ZIP safety: entries whose declared size lies are now refused mid-stream instead of being fully decompressed first.",
      "Bug sweep cycle 105: 16 bugs fixed — case-sensitive paths on Linux, the UTF-16 import gate, forced-linear axes on three plot types, the Import button, save guards, export fixes, and CI parity pins.",
      "Prism 11 parity stays 452 of 470 — this release changes no parity counts.",
    ],
  },
  {
    version: "2.0.33",
    title: "Titer 2.0.33 — Broken-axis graph fix",
    items: [
      "Broken-axis graphs: text, brackets, and drawings placed on a broken-axis graph now store data coordinates — previously display coordinates were stored as data, so placements landed in the wrong spot.",
      "Bug sweep cycle 98 clean: the latest code-reading sweep found no confirmed bugs.",
      "Prism 11 parity stays 452 of 470 — this release changes no parity counts.",
    ],
  },
  {
    version: "2.0.32",
    title: "Titer 2.0.32 — Accessibility, updater, and export fixes",
    items: [
      "Accessibility: the data grid now exposes cells, headers, and the active cell to screen readers.",
      "Updater: the swap helper waits out a slow quit instead of deleting the staged update.",
      "Exports: batch PDF export protects case-equivalent filenames, and the Prism 8 schema validates under newer libxml.",
      "Plugins: a LabForge panel recovers on Open after restart, and an SSH launch now fails loudly with guidance instead of running windowless.",
      "Prism 11 parity stays 452 of 470 — this release changes no parity counts.",
    ],
  },
  {
    version: "2.0.31",
    title: "Titer 2.0.31 — Importer, backup, clipboard, and linked-refresh fixes",
    items: [
      "Importer: grouped summary tables stay grouped on .pzfx import, and parts-of-whole files now plan a fraction-of-total variant.",
      "Backups: cleanup no longer deletes unrelated .tmp- files — only managed temporary names are pruned.",
      "Clipboard: copy jobs now wait for osascript to exit instead of its pipes, fixing the Keynote handoff wedge.",
      "Linked data: a manual refresh is now bound to its own tab, and table move/rename is pinned to the right tab.",
      "Prism 11 parity stays 452 of 470 — this release changes no parity counts.",
    ],
  },
  {
    version: "2.0.30",
    title: "Titer 2.0.30 — Maintenance release: bug sweep clean, no user-visible changes",
    items: [
      "Bug sweep clean: the latest code-reading sweep found no confirmed bugs, so this release ships no user-visible changes.",
      "Prism 11 parity stays 452 of 470 — this release changes no parity counts.",
    ],
  },
  {
    version: "2.0.29",
    title: "Titer 2.0.29 — Maintenance release: bug sweep clean, no user-visible changes",
    items: [
      "Bug sweep clean: the latest code-reading sweep found no confirmed bugs, so this release ships no user-visible changes.",
      "Prism 11 parity stays 452 of 470 — this release changes no parity counts.",
    ],
  },
  {
    version: "2.0.28",
    title: "Titer 2.0.28 — Maintenance release: bug sweep clean, no user-visible changes",
    items: [
      "Bug sweep clean: the latest code-reading sweep found no confirmed bugs, so this release ships no user-visible changes.",
      "Prism 11 parity stays 452 of 470 — this release changes no parity counts.",
    ],
  },
  {
    version: "2.0.27",
    title: "Titer 2.0.27 — Sweep 88 fix: nested Groups panel sub-column format guard",
    items: [
      "Tables fix: on a table of summaries, the nested Groups panel no longer offers a sub-column format to pick — the format Select is guarded the same way the grouped and XY panels already were.",
      "Prism 11 parity stays 452 of 470 — this release changes no parity counts.",
    ],
  },
  {
    version: "2.0.26",
    title: "Titer 2.0.26 — Sweep 85 fixes: AI Chat, export, guidance, and graphs",
    items: [
      "AI Chat fixes: stale errors no longer linger, reload no longer drops the last turn, dead tool buttons work, stream errors are logged, and a failed thread delete is no longer silent.",
      "Export fixes: transparent TIFF, raster-PDF SMask, SVG stamp, and chained-FCS summary/version handling.",
      "Release and site verifier fixes, plus battery APPLICABLE and verdict gaps closed.",
      "Stats guidance fixes: log-Y fits are refused on summary tables, and guidance predict/compare routing is corrected.",
      "UI/Graphs fixes: summary-table error bars, search, Find, Duplicate, axis titles, summary descriptives, letters size, and y2TitleGap.",
      "Prism 11 parity stays 452 of 470 — this release changes no parity counts.",
    ],
  },
  {
    version: "2.0.25",
    title: "Titer 2.0.25 — AI Chat history, effort selector, and FlowJo FCS import",
    items: [
      "AI Chat history: conversations persist per project and provider as threads in the app-data dir — switch, rename, delete, reload the last turn, and start a New chat from the thread list, with Copy on assistant messages and a context-usage indicator.",
      "AI Chat effort selector: reasoning models offer an Effort level (Low / Medium / High, default Medium) next to Provider/Model; the choice persists per (provider, model) and reaches the request.",
      "AI Chat stream errors now surface the provider's cause instead of a generic failure, so an interrupted reply says what happened.",
      "ChatGPT one-click connect: connect ChatGPT from the AI connections dialog.",
      "FlowJo FCS import: import FlowJo FCS files into a project, with the MCP description corrected to match.",
      "Prism 11 parity stays 452 of 470 — this release changes no parity counts.",
    ],
  },
  {
    version: "2.0.24",
    title: "Titer 2.0.24 — Windows black-window fix",
    items: [
      "Windows black-window fix: project windows now navigate on Windows — the navigation filter allows the Windows http://tauri.localhost origin, so the webview loads instead of sitting black on about:blank with no JS bridge.",
      "Windows opaque window: project windows are opaque on Windows, so the desktop no longer shows through the page's semi-transparent background — macOS and Linux keep the frosted vibrancy look.",
      "Prism 11 parity stays 452 of 470 — the fix changes no parity counts.",
    ],
  },
  {
    version: "2.0.23",
    title: "Titer 2.0.23 — File > Duplicate, leaner agent docs, and sweep fixes",
    items: [
      "File > Duplicate: duplicate the open file to disk and open the copy in a new tab — Prism 11 parity is now 452 of 470, with no LACKS items left.",
      "Leaner agent docs: the agent-facing docs are trimmed to the minimal set, so the in-app guidance stays short and current.",
      "One-sample Kolmogorov–Smirnov test now refuses an unknown distribution or parameters instead of silently running as Normal.",
      "Terminal Restart race fixed: a killed shell's drain and exit events can no longer land on the fresh shell as a stale \"Exited\" banner.",
      "Sweep fixes: pins and docs corrections from the latest code read, including the wsp Comp1- prefix regression pin.",
    ],
  },
  {
    version: "2.0.22",
    title: "Titer 2.0.22 — In-app terminal and the titer command tool",
    items: [
      "In-app terminal: a real interactive shell in a toggleable bottom dock — run commands without leaving Titer.",
      "titer command tool: open, convert, and export files from the command line, with --version and --help.",
      "Sweep fixes: corrected BKY q-values — the two-way ANOVA reference now reports 14 discoveries, not 15 — plus other fixes from the latest code read.",
    ],
  },
  {
    version: "2.0.21",
    title: "Titer 2.0.21 — Bug-sweep fixes and feedback fixes",
    items: [
      "Bug sweep: 37 fixes from a full code read — including an FCS export overflow for files over 100 MB, nested-ANOVA corrections, workflow replay now enforcing the recorded table shape, and safer atomic writes.",
      "Feedback fixes: one-phase decay fits no longer blocked by a zero first response; Prism conversion keeps fits whose input had saved Transform data; regressions now use all replicates instead of only the first.",
      "Import and export: linked-data refresh, CSV delimiter handling, and case-equivalent export filenames fixed; table data protected on import, link, and export.",
      "Prism 11 parity stays at 451 of 470, with no LACKS items left.",
    ],
  },
  {
    version: "2.0.20",
    title: "Titer 2.0.20 — Axis breaks, Plot a Function, and the MCP tool loop",
    items: [
      "Axis breaks: numeric X and Y axes now offer Prism's Two/Three-segment breaks — Prism 11 parity is now 451 of 470, with no LACKS items left.",
      "Plot a Function (H24): the wizard path is fixed, so a function graph plots from the wizard as Prism does.",
      "AI Chat: the MCP tool loop now runs with 29 default tools, and a cancelled job is purged from the queue (q16).",
      "Keynote: live handoff proof — send a graph to Apple Keynote from the app, verified in real Keynote.",
    ],
  },
  {
    version: "2.0.19",
    title: "Titer 2.0.19 — Prism 11 parity",
    items: [
      "Prism 11 parity: 444 of 470 analyses and features now match Prism's output, verified against real Prism 11.",
      "Monte Carlo: coverage extended to nonlinear regression and two-way ANOVA.",
      "Results tabs: analysis results show red/green tabs, with fraction-of-total for all three totals.",
      "Grubbs' test, row-means, and office export fixes.",
    ],
  },
  {
    version: "2.0.18",
    title: "Titer 2.0.18 — AI Chat redesign and OpenRouter (launch preview)",
    items: [
      "AI Chat redesign: a compact sidebar and composer, with Send and Stop in one toolbar.",
      "OpenRouter (optional): connect a free model such as Nemotron 3 Ultra; your key is kept in the OS keychain and removed on disconnect — if the keychain refuses it, the connection lasts for that window only.",
      "Result preview: add an AI result to your next message explicitly, with the exact text and destination shown.",
      "Keyboard focus: Tab moves through the chat in a predictable order.",
    ],
  },
  {
    version: "2.0.17",
    title: "Titer 2.0.17 — Zero-grants guard, permission labels, and Nested import",
    items: [
      "Zero-grants guard: enabling a plugin with no permissions ticked now warns and needs explicit confirmation.",
      "Permission labels: plugin permissions show clear labels in review.",
      "Nested import (seq 305): convert imports to Nested, with a new MCP tool taking MCP to 102 tools.",
      "Templates (seq 167): new-project window stamp.",
      "Parity remainders, #6 follow-ups, a checks-memory fix, and test hygiene.",
    ],
  },
  {
    version: "2.0.16",
    title: "Titer 2.0.16 — UI polish, Mac E2E driver, template folders, and tab work",
    items: [
      "UI polish: tabs redesign, plugin surfaces, and a marketplace dialog refresh.",
      "Mac E2E driver: end-to-end verification now runs natively on the Mac.",
      "Templates: shared M6 template folders in the Welcome dialog.",
      "Tabs (seq 468): MCP tab tools — list, open, close, and activate tabs — taking MCP to 101 tools, plus run-on-close, run-on-open, and backup identities.",
      "Panel fix (seq 463): the panel now renders correctly.",
    ],
  },
  {
    version: "2.0.15",
    title: "Titer 2.0.15 — Parity gains, FlowJo FCS export, and AI chat providers",
    items: [
      "Prism parity up to 85.1%: row-means totals, residual diagnostics, nonlinear convergence and weighting, and the remaining export-format work.",
      "FlowJo: export a gated population to a new FCS file, from the UI or the new titer_export_flow_fcs MCP tool.",
      "AI chat: hosted providers (OpenAI, Anthropic, Gemini) join Ollama in the sidebar, with per-provider consent.",
      "MCP grows to 97 tools: unify-graphs and saved-layout tools, plus the FlowJo export tool.",
      "LabForge plugin fetch fixed: the app now allows the LabForge origin, so plugin pairing reaches the server.",
      "Upstream Helix 1.1.2 folded in: draw on graphs, movable significance brackets, and editable axis titles.",
    ],
  },
  {
    version: "2.0.14",
    title: "Titer 2.0.14 — Bug closeout: 44 fixes and a Windows build repair",
    items: [
      "Bug closeout: 44 reported bugs fixed — frozen-figure exports, FlowJo FCS import, the updater and installer, the plugin install flow, and the statistics engine.",
      "Windows: the installer builds again — a line-ending check that tripped on Windows runners is fixed, and the build now tolerates either line ending.",
      "Graphs now follow your Default font preference: change the font in Preferences and open graphs redraw in it.",
      "PDF and EPS exports: sans-serif labels now draw in Helvetica as intended, instead of Times-Roman.",
      "FCS import is stricter about malformed files: bad keyword casing, offset mismatches and text boundaries are refused with a clear message instead of misread.",
    ],
  },
  {
    version: "2.0.13",
    title: "Titer 2.0.13 — AI Chat, plugin panel fix, and Cox bounds",
    items: [
      "AI Chat: ask about your analysis in a panel that, in this release, runs entirely on this computer — local Ollama models only, nothing sent to the cloud, and your conversation never leaves the session.",
      "LabForge plugin: the panel renders again after restarting the app, and a denied connection stays denied.",
      "Cox regression: exact, Efron and Breslow confidence bounds are now correct when the covariate's units make the numbers tiny.",
      "Plugin security: the static gate now blocks the remaining R and JavaScript escape routes, and oversized plugin zips are rejected before they can exhaust memory.",
      "Exports: EPS files now render R², ±, °, µ and Greek letters correctly, and vector font sizes honor pt, in, cm, mm and pc units.",
    ],
  },
  {
    version: "2.0.12",
    title: "Titer 2.0.12 — FlowJo gating, tabs, and copy-table",
    items: [
      "FlowJo: gates are here — rect, polygon, ellipse, quadrant, range and boolean gates, with per-population statistics, and export to FlowJo .wsp workspaces.",
      "Tabs: the project now opens in tabs, with saved layouts and a welcome tab you can clone.",
      "Copy a table to the clipboard as a real table — Word and Excel paste a table instead of plain text.",
      "Multipage PDF: export several graphs as one PDF, one graph per page.",
      "QQ plots, paste-special placement, and the Import dialog's Placement tab.",
    ],
  },
  {
    version: "2.0.11",
    title: "Titer 2.0.11 — linked fits and fitted-graph fixes",
    items: [
      "Simple linear regression: linked fits now follow their data when columns move, and same-titled datasets no longer get mixed up.",
      "Graphs no longer propose a fitted line when several fits can't be told apart.",
      "Odds-ratio 95% CIs now offer the Baptista–Pike method, as Prism does.",
    ],
  },
  {
    version: "2.0.10",
    title: "Titer 2.0.10 — FlowJo repairs and plugin panel fix",
    items: [
      "FlowJo: Flow commands, compensation-aware transforms, and the module toggle all work again.",
      "FlowJo spillover (compensation) files now import correctly, including TSV matrices.",
      "Two-way ANOVA Games–Howell results are now correct at very large scales.",
      "LabForge plugin: the panel renders again after restarting the app.",
    ],
  },
  {
    version: "2.0.9",
    title: "Titer 2.0.9 — plugin file upload fixed",
    items: [
      "Plugin file uploads work again: plugin fetch now sends multipart/form-data properly, so LabForge submit-a-run (and any plugin upload) reaches the server instead of failing.",
    ],
  },
  {
    version: "2.0.8",
    title: "Titer 2.0.8 — MCP precision and runner validation",
    items: [
      "Bug #34 remainder finished: analysis runners validate parameter choices against the shared list, so an invalid option is caught instead of silently accepted.",
      "Computed values from MCP tools now keep their exact value at large scales — a number near 1e13 no longer loses its low digits to rounding.",
      "MCP tool counts corrected: 23 read-only and 61 mutating tools (the docs said 22 and 62).",
    ],
  },
  {
    version: "2.0.7",
    title: "Titer 2.0.7 — LabForge connection",
    items: [
      "LabForge connection: Titer now hosts the LabForge plugin — connect to a LabForge server from the plugin panel, with secure credential storage.",
      "Analysis runners now validate their parameter choices against the shared list, so an invalid option is caught instead of silently accepted (bug #34 remainder).",
    ],
  },
  {
    version: "2.0.6",
    title: "Titer 2.0.6 — in-place updates fixed",
    items: [
      "Check for Updates installs updates in place again: 2.0.3 opened GitHub instead, because the release was stamped with the old version number.",
      "The app now shows its real version — no more 2.0.1 on a newer build.",
      "If an install ever fails, Titer now says what went wrong and lets you choose the manual download, instead of opening GitHub on its own.",
    ],
  },
  {
    version: "2.0.3",
    title: "Titer 2.0.3 — bug wave #98–#111",
    items: [
      "Open-file safety, Nested-table paste, log-scale bar labels, and the fitted-curve and noncentral-t fixes from the #98–#111 bug wave.",
      "13-digit precision completed: centering now covers nested and multi-way ANOVA, Welch/Brown-Forsythe, compare-slopes, Deming regression, and fitLinear.",
      "Cycle-44 parked fixes across Prism regen, scripts, plugins, cloud, and MCP.",
    ],
  },
  {
    version: "2.0.2",
    title: "Titer 2.0.2 — What's New, citation, precision",
    items: [
      "What's New now shows only what you missed since your version, most recent first, capped at three.",
      "Citation support: the Zenodo DOI is in How to Cite, the README, and the site.",
      "13-digit precision fixed in ANOVA and regressions; grouped bars draw their points correctly.",
    ],
  },
  {
    version: "2.0.1",
    title: "Titer 2.0.1 — patch fixes",
    items: [
      "Keynote export fixed: graphs now export to a valid .key file that opens in Keynote.",
      "Greek symbols in graph labels now render in exported PDFs, and super/subscript formatting is preserved.",
      "Grouped-bars graph fixes, and Antigravity now sees all MCP tools by default, staying in sync as tools are added.",
      "Citation support: Titer ships a CITATION.cff, and the Zenodo DOI for citing Titer mints with this release.",
    ],
  },
  {
    version: "2.0.0",
    title: "Titer 2.0.0 — our public launch",
    items: [
      "Plugin marketplace, free only: install, enable, and run community plugins from inside Titer — no paid plugins, no marketplace cut, no license allowlist.",
      "Rebuilt Import dialog — five tabs (Source, View, Filter, Placement, Info & Notes) with a live preview grid — and .dat / .prn files now import directly.",
      "Mac clipboard fixes: Paste Special from the native menu, full-precision Excel values, table copies that paste as a real table, and graph copies as vector PDF.",
      "Help menu completed, and four new MCP tools bring the total to 80 (was 76) — every one of Titer's 61 analyses is reachable from an AI assistant.",
    ],
  },
  {
    version: "1.9.0",
    title: "Titer 1.9.0 — more Prism coverage",
    items: [
      "84.5% of Prism fully covered (397 of 470 features), with new analyses including multifactor ANOVA, hierarchical clustering, and parts-of-whole tables.",
      "One new MCP tool — 76 total — so every one of Titer's 61 analyses is reachable from an AI assistant.",
      "Global-fit notes now say when a Span comes from an unstable Top, and the 1.8.5 fixes (window menu, backup sheets, figure drag-and-drop, sample size & power) are in.",
    ],
  },
];

/** The localStorage key for "the What's New dialog has been shown for
 *  this version". Stored as the version string once shown. */
export const WHATS_NEW_SEEN_KEY = "titer.whats-new-seen";

/** The version whose news the dialog shows: the running app version. */
export function whatsNewVersion(): string {
  return version;
}

/** Whether the news shows for this version: only while the record does
 *  not already name it. */
export function shouldShowWhatsNew(storedValue: unknown): boolean {
  return storedValue !== whatsNewVersion();
}

/** A stored seen value that names a version ("2.0.0", "1.9", "v2.0.1",
 *  "2.0.2-rc.1", "V2.0.1"), or null when it names nothing usable — no
 *  record, a garbled record, or a refusal-shaped value. A bad value
 *  never silently takes the news away: it falls through to the current
 *  entry below. The optional pre-release and the case-insensitive `v`
 *  are accepted (BR-105): a pre-release install used to read as no
 *  record at all. */
export function seenVersion(storedValue: unknown): string | null {
  if (typeof storedValue !== "string") return null;
  const trimmed = storedValue.trim();
  return /^[vV]?\d+(\.\d+)*(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$/.test(trimmed) ? trimmed : null;
}

/** The entries of `entries` (newest first) newer than the version
 *  whose news was last shown, most recent first, max 3: what the
 *  dialog shows. No usable record (fresh install, or an update from
 *  before the dialog existed) shows only the newest entry — the user
 *  missed nothing they had. A record naming this version or newer
 *  (already seen, or a downgrade) shows nothing. */
export function filterWhatsNewEntries(entries: WhatsNewEntry[], storedSeen: unknown): WhatsNewEntry[] {
  const seen = seenVersion(storedSeen);
  if (seen === null) return entries[0] ? [entries[0]] : [];
  return entries.filter((entry) => isNewer(entry.version, seen)).slice(0, 3);
}

/** The entries the dialog shows for the stored seen record. */
export function visibleWhatsNewEntries(storedSeen: unknown): WhatsNewEntry[] {
  return filterWhatsNewEntries(WHAT_S_NEW, storedSeen);
}

/** The stored seen record, or unseen when nothing is stored. Never
 *  throws. */
export function readWhatsNewSeen(): string | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage.getItem(WHATS_NEW_SEEN_KEY);
  } catch {
    return null;
  }
}

/** Record the news as shown for this version — but only forward. The
 *  dialog's close calls this on every dismiss, including a manual
 *  Help ▸ What's New open after a downgrade; writing unconditionally
 *  moved the marker down ("2.1.0" → "2.0.1") and the newer version's
 *  news auto-opened again later (BR-108). So a stored version that is
 *  already this version or newer is left alone; only no record, a
 *  garbled record, or an older version is advanced. Never throws: a
 *  record that can't be stored simply shows the news again next launch. */
export function markWhatsNewSeen(): void {
  try {
    if (typeof localStorage === "undefined") return;
    const stored = seenVersion(localStorage.getItem(WHATS_NEW_SEEN_KEY));
    if (stored !== null && !isNewer(whatsNewVersion(), stored)) return;
    localStorage.setItem(WHATS_NEW_SEEN_KEY, whatsNewVersion());
  } catch {
    // Not kept: the news appears again next launch.
  }
}
