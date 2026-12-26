// Typed catalog of synthetic domain starter projects in samples/ and Prism extension helpers (Roadmap M7-2b).
export type SampleDomain = "pharmacology" | "immunology" | "clinical" | "molecular";

export interface DomainSampleMeta {
  id: string;
  filename: string;
  title: string;
  domain: SampleDomain;
  summary: string;
  analyses: string[];
}

export const SAMPLE_DOMAIN_LABELS: Record<SampleDomain, string> = {
  pharmacology: "Pharmacology",
  immunology: "Immunology",
  clinical: "Clinical",
  molecular: "Molecular Biology",
};

export const DOMAIN_SAMPLES: readonly DomainSampleMeta[] = [
  {
    id: "pharmacology-ic50",
    filename: "Pharmacology IC50.hlx",
    title: "Inhibitor Dose-Response (IC50)",
    domain: "pharmacology",
    summary: "Two-compound XY concentration-response table with duplicate replicates.",
    analyses: ["4PL Nonlinear Regression"],
  },
  {
    id: "immunology-cytokine",
    filename: "Immunology Cytokine.hlx",
    title: "Serum IL-6 Timecourse",
    domain: "immunology",
    summary: "Grouped cytokine timecourse across Vehicle, LPS, and LPS + Drug arms.",
    analyses: ["Two-way ANOVA (Tukey)"],
  },
  {
    id: "clinical-survival-roc",
    filename: "Clinical Survival ROC.hlx",
    title: "Survival & Biomarker ROC",
    domain: "clinical",
    summary: "Progression-free survival cohort paired with a diagnostic biomarker ROC dataset.",
    analyses: ["Kaplan-Meier Log-Rank", "ROC Curve"],
  },
  {
    id: "molecular-qpcr-elisa",
    filename: "Molecular qPCR ELISA.hlx",
    title: "qPCR Fold Change & ELISA",
    domain: "molecular",
    summary: "Gene expression fold-change comparison alongside an OD450 ELISA standard curve.",
    analyses: ["Unpaired t test", "Linear Regression"],
  },
];

const PRISM_EXTENSIONS = new Set([".prism", ".pzfx", ".pzt", ".prismt", ".pzm"]);

/** Return true if `filename` has a recognized GraphPad Prism project/template extension. */
export function isPrismExtension(filename: string): boolean {
  const clean = filename.trim().toLowerCase();
  const dot = clean.lastIndexOf(".");
  if (dot < 0) return false;
  return PRISM_EXTENSIONS.has(clean.slice(dot));
}
