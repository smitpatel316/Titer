// Unified Scientific Workbench & Calculators Registry (Roadmap W19-1).

export type WorkbenchCategory =
  | "Pharmacology & Assays"
  | "Molecular & Wet Lab"
  | "Clinical & Method Comparison"
  | "Statistics & Power"
  | "Publishing & QC";

export interface WorkbenchToolMeta {
  id: string;
  title: string;
  category: WorkbenchCategory;
  kind: "panel" | "dialog";
  description: string;
  keywords: readonly string[];
}

export const WORKBENCH_CATEGORIES: readonly WorkbenchCategory[] = [
  "Pharmacology & Assays",
  "Molecular & Wet Lab",
  "Clinical & Method Comparison",
  "Statistics & Power",
  "Publishing & QC",
];

export const WORKBENCH_TOOLS: readonly WorkbenchToolMeta[] = [
  // Pharmacology & Assays
  {
    id: "enzyme-kinetics",
    title: "Enzyme Kinetics (MM vs Hill)",
    category: "Pharmacology & Assays",
    kind: "panel",
    description: "Fits Michaelis-Menten and allosteric Hill models with AICc comparison and kcat/Km.",
    keywords: ["vmax", "km", "hill", "kcat", "michaelis", "menten", "enzyme", "aicc"],
  },
  {
    id: "receptor-binding",
    title: "Receptor Binding (Ki & Schild)",
    category: "Pharmacology & Assays",
    kind: "panel",
    description: "Cheng-Prusoff IC50-to-Ki conversion and Gaddum/Schild pA2 antagonism analysis.",
    keywords: ["ki", "ic50", "cheng", "prusoff", "schild", "pa2", "kd", "antagonist", "receptor"],
  },
  {
    id: "growth-kinetics",
    title: "Growth Kinetics & Doubling Time",
    category: "Pharmacology & Assays",
    kind: "panel",
    description: "Exponential growth rate, doubling time, and log-phase R² fitting.",
    keywords: ["doubling", "growth", "exponential", "proliferation", "cell", "rate"],
  },
  {
    id: "bioequivalence",
    title: "Average Bioequivalence (TOST)",
    category: "Pharmacology & Assays",
    kind: "panel",
    description: "FDA/EMA 80–125% and NTI 90–111% log-scale PK crossover/parallel TOST.",
    keywords: ["fda", "ema", "abe", "tost", "auc", "cmax", "crossover", "pk", "bioequivalence"],
  },
  {
    id: "elisa-4pl",
    title: "ELISA 4PL Standard Curve",
    category: "Pharmacology & Assays",
    kind: "dialog",
    description: "Four-parameter logistic standard-curve fit with recovery QC, LLOQ/ULOQ and unknown interpolation.",
    keywords: ["elisa", "4pl", "standard curve", "lloq", "uloq", "recovery", "od", "interpolation"],
  },
  {
    id: "dose-response-quick",
    title: "4PL Dose-Response Quick Fit (EC50/IC50)",
    category: "Pharmacology & Assays",
    kind: "panel",
    description: "Paste concentration/response pairs for an EC50/IC50, Hill slope and R² quick fit.",
    keywords: ["ec50", "ic50", "dose", "response", "4pl", "hill", "potency"],
  },
  {
    id: "protein-assay",
    title: "Protein Assay (BCA / Bradford)",
    category: "Pharmacology & Assays",
    kind: "dialog",
    description: "Linear & quadratic standard curve interpolation with blank subtraction and dilution factors.",
    keywords: ["bca", "bradford", "protein", "bsa", "standard curve", "od", "dilution", "lysate"],
  },
  // Molecular & Wet Lab
  {
    id: "buffer-calculator",
    title: "Buffer Recipe Calculator",
    category: "Molecular & Wet Lab",
    kind: "dialog",
    description: "Henderson-Hasselbalch masses for Tris, HEPES, Phosphate, Acetate, MES, and MOPS.",
    keywords: ["buffer", "ph", "pka", "tris", "hepes", "phosphate", "acetate", "mes", "mops", "molarity"],
  },
  {
    id: "oligo-pcr",
    title: "Primer Tm, ng↔pmol & PCR Mix",
    category: "Molecular & Wet Lab",
    kind: "dialog",
    description: "Nucleic acid mass/molar/copies converter, salt-adjusted Tm, and PCR master mix scaler.",
    keywords: ["primer", "oligo", "tm", "gc", "pcr", "master mix", "dna", "rna", "pmol", "copies"],
  },
  {
    id: "cell-seeding",
    title: "Hemocytometer & Plate Seeding",
    category: "Molecular & Wet Lab",
    kind: "dialog",
    description: "Cell viability %, concentration, and multi-well seeding volume recipe.",
    keywords: ["cell", "seeding", "hemocytometer", "viability", "trypan", "96-well", "plate"],
  },
  {
    id: "serial-dilution",
    title: "Serial Dilution Designer",
    category: "Molecular & Wet Lab",
    kind: "dialog",
    description: "Step-by-step stock transfer volumes for dose-response and standard curves.",
    keywords: ["serial", "dilution", "stock", "transfer", "concentration", "pipette"],
  },
  {
    id: "bio-unit-converter",
    title: "Bio-Unit Converter (M ↔ g/L)",
    category: "Molecular & Wet Lab",
    kind: "dialog",
    description: "Convert between molarity and mass concentration using molecular weight.",
    keywords: ["unit", "converter", "nm", "um", "mm", "mg/ml", "ug/ml", "mw", "molarity"],
  },
  {
    id: "qpcr-ddct",
    title: "qPCR ΔΔCt & Pfaffl",
    category: "Molecular & Wet Lab",
    kind: "dialog",
    description: "Livak 2^-ΔΔCt and Pfaffl efficiency-corrected relative expression from pasted Ct values.",
    keywords: ["qpcr", "ddct", "ct", "pfaffl", "livak", "fold change", "expression", "calibrator"],
  },
  {
    id: "western-blot",
    title: "Western Blot Densitometry",
    category: "Molecular & Wet Lab",
    kind: "dialog",
    description: "Loading-control normalization and fold change from pasted lane intensities, with background subtraction.",
    keywords: ["western", "blot", "densitometry", "loading control", "lane", "fold change", "background"],
  },
  {
    id: "plate-layout",
    title: "Plate Layout Designer (96 / 384)",
    category: "Molecular & Wet Lab",
    kind: "dialog",
    description: "Click wells to assign blanks, controls, standards and samples; autofill serial-dilution standards.",
    keywords: ["plate", "layout", "96-well", "384-well", "plate map", "replicates", "standards"],
  },
  // Clinical & Method Comparison
  {
    id: "passing-bablok",
    title: "Passing-Bablok Regression",
    category: "Clinical & Method Comparison",
    kind: "panel",
    description: "Nonparametric method-comparison slope/intercept CIs and CUSUM linearity test.",
    keywords: ["passing", "bablok", "cusum", "method comparison", "slope", "proportional bias"],
  },
  {
    id: "method-agreement",
    title: "Lin's CCC & Bland-Altman",
    category: "Clinical & Method Comparison",
    kind: "panel",
    description: "Concordance correlation coefficient, limits of agreement, and proportional bias check.",
    keywords: ["bland", "altman", "lin", "ccc", "concordance", "agreement", "loa"],
  },
  {
    id: "roc-cutoff",
    title: "ROC Cutoff & Paired DeLong",
    category: "Clinical & Method Comparison",
    kind: "panel",
    description: "Optimal Youden/closest-to-(0,1)/target thresholds plus exact paired DeLong AUC test.",
    keywords: ["roc", "auc", "delong", "youden", "cutoff", "sensitivity", "specificity", "ppv", "npv"],
  },
  {
    id: "diagnostic-accuracy",
    title: "Diagnostic Accuracy (2×2)",
    category: "Clinical & Method Comparison",
    kind: "panel",
    description: "Sensitivity, specificity, PPV/NPV, likelihood ratios, and Wilson 95% CIs.",
    keywords: ["sensitivity", "specificity", "ppv", "npv", "likelihood ratio", "wilson", "diagnostic"],
  },
  {
    id: "risk-ratios",
    title: "Risk/Odds Ratios & Exact Fisher",
    category: "Clinical & Method Comparison",
    kind: "panel",
    description: "2×2 contingency RR, OR, RD, NNT/NNH with Haldane-Anscombe and exact Fisher test.",
    keywords: ["odds ratio", "risk ratio", "fisher", "contingency", "nnt", "nnh", "2x2"],
  },
  // Statistics & Power
  {
    id: "noninferiority-tost",
    title: "Equivalence (TOST) & Non-Inferiority",
    category: "Statistics & Power",
    kind: "panel",
    description: "Additive TOST and one-sided non-inferiority across one-sample, paired, Welch, and Student.",
    keywords: ["tost", "equivalence", "non-inferiority", "margin", "welch", "paired"],
  },
  {
    id: "power-suite",
    title: "Multi-Group Power & Sample Size",
    category: "Statistics & Power",
    kind: "panel",
    description: "Power and required N for one-way ANOVA, two-proportion z, paired t, and correlation r.",
    keywords: ["power", "sample size", "anova", "cohen", "proportion", "paired", "correlation"],
  },
  {
    id: "survival-power",
    title: "Survival Trial Sample Size",
    category: "Statistics & Power",
    kind: "panel",
    description: "Schoenfeld and Freedman event/subject counts from target hazard ratio.",
    keywords: ["survival", "schoenfeld", "freedman", "hazard ratio", "power", "events", "trial"],
  },
  {
    id: "effect-sizes",
    title: "Effect Sizes (d, g, Δ, CLES)",
    category: "Statistics & Power",
    kind: "panel",
    description: "Cohen's d, Hedges' g, Glass's Δ, and common-language effect size from summary stats.",
    keywords: ["cohen", "hedges", "glass", "cles", "effect size", "nnt", "summary"],
  },
  {
    id: "bootstrap-ci",
    title: "Bootstrap CI & Permutation Test",
    category: "Statistics & Power",
    kind: "panel",
    description: "Deterministic seeded percentile bootstrap CIs and two-group permutation p-values.",
    keywords: ["bootstrap", "permutation", "nonparametric", "seed", "confidence interval", "resampling"],
  },
  {
    id: "km-logrank",
    title: "Kaplan-Meier & Log-Rank Test",
    category: "Statistics & Power",
    kind: "panel",
    description: "Two-group survival comparison: median survival, hazard ratio and Mantel-Cox log-rank p.",
    keywords: ["kaplan", "meier", "log-rank", "survival", "hazard", "censoring", "mantel"],
  },
  {
    id: "meta-diagnostics",
    title: "Meta-Analysis Diagnostics",
    category: "Statistics & Power",
    kind: "panel",
    description: "Leave-one-out influence, Baujat Q contributions and Rosenthal fail-safe N for a pooled meta-analysis.",
    keywords: ["meta-analysis", "leave-one-out", "baujat", "fail-safe", "influence", "heterogeneity", "diagnostics"],
  },
  {
    id: "volcano-hits",
    title: "Multiple-Testing & Volcano Hits",
    category: "Statistics & Power",
    kind: "panel",
    description: "BH/BY/Holm/Bonferroni/Sidak adjustment with volcano up/down hit classification from pasted features.",
    keywords: ["volcano", "fdr", "multiple testing", "bh", "holm", "bonferroni", "log2fc", "hits"],
  },
  // Publishing & QC
  {
    id: "outlier-suite",
    title: "Outlier Detection Suite",
    category: "Publishing & QC",
    kind: "panel",
    description: "Grubbs, Tukey IQR, and Modified Z-score outlier flagging with before/after means.",
    keywords: ["outlier", "grubbs", "tukey", "iqr", "modified z", "mad", "qc"],
  },
  {
    id: "plate-qc",
    title: "Microplate Assay QC (Z′ / SSMD)",
    category: "Publishing & QC",
    kind: "panel",
    description: "Z′-factor, SSMD, signal/background and edge-drift grading from positive/negative control wells.",
    keywords: ["plate qc", "z-prime", "z'", "ssmd", "hts", "controls", "edge drift", "assay quality"],
  },
  {
    id: "manuscript-stats",
    title: "Manuscript P-Value, FDR & CLD",
    category: "Publishing & QC",
    kind: "dialog",
    description: "Holm/BH FDR adjustment, APA/Nature/NEJM/GraphPad stars, and Compact Letter Display.",
    keywords: ["manuscript", "apa", "nature", "nejm", "fdr", "holm", "bh", "cld", "stars", "p-value"],
  },
  // Sweep 179: suites #681-#688, wired here because staging/2.27.0
  // (#676) wires #645-#680 only. Union at drain: 63 + 8 = 71 tools.
  {
    id: "mantel-haenszel",
    title: "Cochran-Mantel-Haenszel & Woolf Homogeneity",
    category: "Statistics & Power",
    kind: "panel",
    description: "Stratified 2x2 common odds ratio (Robins-Breslow-Greenland CI), CMH test and Woolf homogeneity.",
    keywords: ["mantel", "haenszel", "cmh", "stratified", "odds ratio", "woolf", "confounding"],
  },
  {
    id: "circular-stats",
    title: "Circular Statistics (Rayleigh, V-Test, Watson-Williams)",
    category: "Statistics & Power",
    kind: "panel",
    description: "Circular mean, Rayleigh uniformity, von Mises kappa, V-test vs an expected angle and Watson-Williams two-group test.",
    keywords: ["circular", "rayleigh", "von mises", "kappa", "circadian", "directional", "watson-williams", "v-test"],
  },
  {
    id: "polynomial-model-select",
    title: "Polynomial Degree Selection (AICc)",
    category: "Statistics & Power",
    kind: "panel",
    description: "Fits polynomial degrees 1-4 and selects by AICc weights with nested F tests.",
    keywords: ["polynomial", "aicc", "degree", "model selection", "quadratic", "cubic"],
  },
  {
    id: "gel-electrophoresis",
    title: "Gel Ladder Calibration & Recipes",
    category: "Molecular & Wet Lab",
    kind: "dialog",
    description: "Log-size vs distance ladder calibration from your own bands, plus SDS-PAGE and agarose recipes.",
    keywords: ["gel", "ladder", "sds-page", "agarose", "kda", "bp", "electrophoresis", "band"],
  },
  {
    id: "tolerance-intervals",
    title: "Statistical Tolerance Intervals",
    category: "Statistics & Power",
    kind: "panel",
    description: "Parametric (ISO 16269-6 k-factor) and nonparametric tolerance intervals with Wilks sample size.",
    keywords: ["tolerance interval", "wilks", "coverage", "confidence", "gmp", "iso 16269"],
  },
  {
    id: "icc-repeatability",
    title: "ICC & Repeatability (SEM / MDC95)",
    category: "Clinical & Method Comparison",
    kind: "panel",
    description: "McGraw-Wong ICC models with CIs, within-subject CV, SEM and MDC95.",
    keywords: ["icc", "intraclass", "repeatability", "sem", "mdc95", "reliability", "rater"],
  },
  {
    id: "poisson-regression-quick",
    title: "Poisson Rate Regression (Exposure Offset)",
    category: "Statistics & Power",
    kind: "panel",
    description: "Log-linear Poisson regression with exposure offset, IRR and overdispersion check.",
    keywords: ["poisson", "regression", "rate", "irr", "exposure", "offset", "overdispersion", "count"],
  },
  {
    id: "cell-media-osmolarity",
    title: "Media Osmolarity, Cryo Mix & Incubator Gas",
    category: "Molecular & Wet Lab",
    kind: "dialog",
    description: "Solution osmolarity from your solute list, 2x cryo-media mix and incubator gas partial pressures.",
    keywords: ["osmolarity", "mosm", "tonicity", "cryo", "dmso", "incubator", "co2", "media"],
  },
];

export function searchWorkbenchTools(
  query: string,
  category?: WorkbenchCategory | "All",
): WorkbenchToolMeta[] {
  const q = query.trim().toLowerCase();
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
  return WORKBENCH_TOOLS.filter((tool) => {
    if (category && category !== "All" && tool.category !== category) return false;
    if (tokens.length === 0) return true;
    const haystack = [tool.title, tool.category, tool.description, ...tool.keywords]
      .join(" ")
      .toLowerCase();
    return tokens.every((tok) => haystack.includes(tok));
  });
}
