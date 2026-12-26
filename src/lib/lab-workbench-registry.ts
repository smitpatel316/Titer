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
    id: "protein-assay",
    title: "Protein Assay (BCA / Bradford)",
    category: "Pharmacology & Assays",
    kind: "dialog",
    description: "Linear & quadratic standard curve interpolation with blank subtraction and dilution factors.",
    keywords: ["bca", "bradford", "protein", "bsa", "standard curve", "od", "dilution", "lysate"],
  },
  {
    id: "pk-dosing",
    title: "PK Dosing Simulation (IV / Oral)",
    category: "Pharmacology & Assays",
    kind: "panel",
    description: "Repeated-dose IV/oral concentration profile, steady-state peak/trough, accumulation and loading dose.",
    keywords: ["pk", "pharmacokinetics", "dosing", "steady state", "accumulation", "loading dose", "half-life", "clearance"],
  },
  {
    id: "calibration-lod",
    title: "Calibration Curve & LOD/LOQ (ICH Q2)",
    category: "Pharmacology & Assays",
    kind: "panel",
    description: "Weighted/unweighted calibration fit with ICH Q2 LOD/LOQ from demo standards.",
    keywords: ["calibration", "lod", "loq", "ich", "q2", "standard curve", "weighted regression", "detection limit"],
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
    id: "cloning-calculator",
    title: "Cloning: Ligation & Transformation",
    category: "Molecular & Wet Lab",
    kind: "dialog",
    description: "Insert mass for molar-ratio ligation plus transformation efficiency (CFU/µg).",
    keywords: ["cloning", "ligation", "gibson", "insert", "vector", "transformation", "cfu", "molar ratio"],
  },
  {
    id: "bench-biophysics",
    title: "Bench Biophysics & Spectroscopy",
    category: "Molecular & Wet Lab",
    kind: "dialog",
    description: "Centrifuge RCF/RPM, NanoDrop nucleic-acid quantification, and Beer-Lambert concentration.",
    keywords: ["centrifuge", "rcf", "rpm", "nanodrop", "a260", "beer-lambert", "spectroscopy", "purity"],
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
    id: "paired-proportions",
    title: "Paired Proportions (McNemar & Cochran's Q)",
    category: "Statistics & Power",
    kind: "panel",
    description: "McNemar exact/asymptotic test for paired binary outcomes and Cochran's Q for repeated measures.",
    keywords: ["mcnemar", "cochran", "paired", "proportions", "binary", "discordant", "repeated measures"],
  },
  {
    id: "assumption-diagnostics",
    title: "Assumption Diagnostics (Normality & Variance)",
    category: "Statistics & Power",
    kind: "panel",
    description: "Normality (Jarque-Bera, D'Agostino) and equal-variance (Levene, Bartlett) checks with a test recommendation.",
    keywords: ["normality", "jarque-bera", "dagostino", "levene", "bartlett", "variance", "assumptions", "diagnostics"],
  },
  {
    id: "nonparam-rank",
    title: "Nonparametric Rank Tests (Mann-Whitney & Wilcoxon)",
    category: "Statistics & Power",
    kind: "panel",
    description: "Mann-Whitney U and Wilcoxon signed-rank with Hodges-Lehmann estimates and effect sizes.",
    keywords: ["mann-whitney", "wilcoxon", "nonparametric", "rank", "hodges-lehmann", "signed-rank"],
  },
  {
    id: "reliability-suite",
    title: "Reliability (Cronbach's α & Fleiss' κ)",
    category: "Statistics & Power",
    kind: "panel",
    description: "Internal consistency (Cronbach's alpha) and inter-rater agreement (Fleiss' kappa).",
    keywords: ["cronbach", "alpha", "fleiss", "kappa", "reliability", "inter-rater", "internal consistency"],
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
    id: "manuscript-stats",
    title: "Manuscript P-Value, FDR & CLD",
    category: "Publishing & QC",
    kind: "dialog",
    description: "Holm/BH FDR adjustment, APA/Nature/NEJM/GraphPad stars, and Compact Letter Display.",
    keywords: ["manuscript", "apa", "nature", "nejm", "fdr", "holm", "bh", "cld", "stars", "p-value"],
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
