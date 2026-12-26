/// <reference types="node" />
// Deterministic generator for 4 synthetic domain starter projects under samples/ (Roadmap M7-2).
// Synthetic biologically realistic data only — never user/patient files.
// Run: node --import tsx scripts/generate-domain-samples.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { serializeProjectFile, type ProjectFilePayload } from "../src/lib/project-file";
import { DEFAULT_GRAPH_OPTIONS, type ProjectNode } from "../src/store/types";

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildPharmacologyIc50(): ProjectFilePayload {
  const rand = makeRng(20261201);
  const logDoses = [-9, -8.5, -8, -7.5, -7, -6.5, -6, -5.5, -5];
  const hill = (ld: number, logIc50: number, top: number, bottom: number, h: number) =>
    bottom + (top - bottom) / (1 + Math.pow(10, (logIc50 - ld) * h));
  const noise = () => (rand() - 0.5) * 4;

  const rows = logDoses.map((ld, i) => [
    String(i + 1),
    ld.toFixed(1),
    (hill(ld, -7.0, 98, 2, 1.1) + noise()).toFixed(2),
    (hill(ld, -7.0, 98, 2, 1.1) + noise()).toFixed(2),
    (hill(ld, -6.1, 96, 4, 0.95) + noise()).toFixed(2),
    (hill(ld, -6.1, 96, 4, 0.95) + noise()).toFixed(2),
  ]);

  const nodes: Record<string, ProjectNode> = {
    t1: {
      id: "t1",
      type: "table",
      name: "Inhibitor Dose-Response",
      parentId: null,
      tableType: "xy",
      data: {
        columns: ["Title", "Log[M]", "Compound A:Y1", "Compound A:Y2", "Compound B:Y1", "Compound B:Y2"],
        rows,
      },
    },
    a1: {
      id: "a1",
      type: "analysis",
      name: "4PL IC50 Fit",
      parentId: "t1",
      analysisType: "nonlinear-regression",
      analysisParams: { model: "sigmoidal-4pl" } as never,
    },
    g1: {
      id: "g1",
      type: "graph",
      name: "IC50 Curves",
      parentId: "t1",
      graphType: "xy-scatter",
      graphOptions: { ...DEFAULT_GRAPH_OPTIONS, title: "Dose-Response Inhibition", xLabel: "log10 [Inhibitor] (M)", yLabel: "Inhibition (%)" },
    },
  };

  return { nodes, rootOrder: ["t1"], childOrder: { t1: ["a1", "g1"] }, activeNodeId: "t1" };
}

function buildImmunologyCytokine(): ProjectFilePayload {
  const rand = makeRng(20261202);
  const jitter = (m: number, sd: number) => (m + (rand() - 0.5) * 2 * sd).toFixed(1);
  const timepoints: [string, number, number, number][] = [
    ["0 h", 12, 13, 12],
    ["4 h", 22, 118, 54],
    ["12 h", 24, 185, 76],
    ["24 h", 20, 96, 42],
  ];
  const rows = timepoints.map(([tp, v, lps, drug]) => [
    tp,
    jitter(v, 3), jitter(v, 3), jitter(v, 3),
    jitter(lps, 12), jitter(lps, 12), jitter(lps, 12),
    jitter(drug, 8), jitter(drug, 8), jitter(drug, 8),
  ]);

  const nodes: Record<string, ProjectNode> = {
    t1: {
      id: "t1",
      type: "table",
      name: "Serum IL-6 (pg/mL)",
      parentId: null,
      tableType: "grouped",
      data: {
        columns: [
          "Title",
          "Vehicle:Y1", "Vehicle:Y2", "Vehicle:Y3",
          "LPS:Y1", "LPS:Y2", "LPS:Y3",
          "LPS + Drug:Y1", "LPS + Drug:Y2", "LPS + Drug:Y3",
        ],
        rows,
      },
    },
    a1: {
      id: "a1",
      type: "analysis",
      name: "Two-way ANOVA",
      parentId: "t1",
      analysisType: "two-way-anova",
      analysisParams: { posthoc: "tukey", interaction: true } as never,
    },
    g1: {
      id: "g1",
      type: "graph",
      name: "IL-6 Timecourse",
      parentId: "t1",
      graphType: "grouped-bars",
      graphOptions: { ...DEFAULT_GRAPH_OPTIONS, title: "Serum IL-6 Response", xLabel: "Timepoint", yLabel: "IL-6 (pg/mL)" },
    },
  };

  return { nodes, rootOrder: ["t1"], childOrder: { t1: ["a1", "g1"] }, activeNodeId: "t1" };
}

function buildClinicalSurvivalRoc(): ProjectFilePayload {
  const survRows: (string | null)[][] = [
    ["P01", "4", "1", null], ["P02", "7", "1", null], ["P03", "10", "1", null],
    ["P04", "12", "0", null], ["P05", "15", "1", null], ["P06", "18", "1", null],
    ["P07", "9", null, "1"], ["P08", "14", null, "0"], ["P09", "19", null, "1"],
    ["P10", "22", null, "0"], ["P11", "26", null, "1"], ["P12", "30", null, "0"],
  ];
  const rocRows: (string | null)[][] = [
    ["1", "0", "1.2"], ["2", "0", "1.8"], ["3", "0", "2.1"], ["4", "0", "2.6"], ["5", "0", "3.0"],
    ["6", "1", "2.9"], ["7", "1", "3.4"], ["8", "1", "3.9"], ["9", "1", "4.5"], ["10", "1", "5.1"],
  ];

  const nodes: Record<string, ProjectNode> = {
    t1: {
      id: "t1",
      type: "table",
      name: "Cohort Survival (months)",
      parentId: null,
      tableType: "survival",
      data: { columns: ["Title", "Time", "Standard", "Experimental"], rows: survRows },
    },
    a1: {
      id: "a1",
      type: "analysis",
      name: "Kaplan-Meier Log-Rank",
      parentId: "t1",
      analysisType: "survival",
      analysisParams: { curveTest: "logrank", correction: "none" } as never,
    },
    g1: {
      id: "g1",
      type: "graph",
      name: "Survival Curves",
      parentId: "t1",
      graphType: "survival",
      graphOptions: { ...DEFAULT_GRAPH_OPTIONS, title: "Progression-Free Survival", xLabel: "Months", yLabel: "Survival (%)" },
    },
    t2: {
      id: "t2",
      type: "table",
      name: "Biomarker ROC",
      parentId: null,
      tableType: "column",
      data: { columns: ["Title", "Outcome", "Score"], rows: rocRows },
    },
    a2: {
      id: "a2",
      type: "analysis",
      name: "ROC Curve",
      parentId: "t2",
      analysisType: "roc-curve",
      analysisParams: { truth: "Outcome", score: "Score" } as never,
    },
    g2: {
      id: "g2",
      type: "graph",
      name: "ROC Plot",
      parentId: "t2",
      graphType: "roc-curve",
      graphOptions: { ...DEFAULT_GRAPH_OPTIONS, title: "Biomarker Diagnostic ROC" },
    },
  };

  return {
    nodes,
    rootOrder: ["t1", "t2"],
    childOrder: { t1: ["a1", "g1"], t2: ["a2", "g2"] },
    activeNodeId: "t1",
  };
}

function buildMolecularQpcrElisa(): ProjectFilePayload {
  const nodes: Record<string, ProjectNode> = {
    t1: {
      id: "t1",
      type: "table",
      name: "Gene Expression (Fold Change)",
      parentId: null,
      tableType: "column",
      data: {
        columns: ["Title", "Control", "Treated"],
        rows: [
          ["Rep 1", "0.98", "3.42"],
          ["Rep 2", "1.05", "3.89"],
          ["Rep 3", "0.94", "3.15"],
          ["Rep 4", "1.09", "4.01"],
          ["Rep 5", "0.96", "3.64"],
        ],
      },
    },
    a1: {
      id: "a1",
      type: "analysis",
      name: "Unpaired t test",
      parentId: "t1",
      analysisType: "compare-two-groups",
      analysisParams: { paired: false, gaussian: true, equalVariance: false, ratio: false, tails: "two-sided" },
    },
    g1: {
      id: "g1",
      type: "graph",
      name: "Expression Comparison",
      parentId: "t1",
      graphType: "individual",
      graphOptions: { ...DEFAULT_GRAPH_OPTIONS, title: "Relative Expression (2^-ddCt)", yLabel: "Fold Change" },
    },
    t2: {
      id: "t2",
      type: "table",
      name: "ELISA Standard Curve",
      parentId: null,
      tableType: "xy",
      data: {
        columns: ["Title", "Concentration (ng/mL)", "OD450"],
        rows: [
          ["S1", "0", "0.04"],
          ["S2", "5", "0.21"],
          ["S3", "10", "0.39"],
          ["S4", "20", "0.74"],
          ["S5", "40", "1.46"],
          ["S6", "80", "2.89"],
        ],
      },
    },
    a2: {
      id: "a2",
      type: "analysis",
      name: "Standard Curve Linear Fit",
      parentId: "t2",
      analysisType: "linear-regression",
      analysisParams: { forceOrigin: false } as never,
    },
    g2: {
      id: "g2",
      type: "graph",
      name: "ELISA Calibration",
      parentId: "t2",
      graphType: "xy-scatter",
      graphOptions: { ...DEFAULT_GRAPH_OPTIONS, title: "ELISA Standard Curve", xLabel: "Concentration (ng/mL)", yLabel: "OD450" },
    },
  };

  return {
    nodes,
    rootOrder: ["t1", "t2"],
    childOrder: { t1: ["a1", "g1"], t2: ["a2", "g2"] },
    activeNodeId: "t1",
  };
}

export function buildDomainSamples(): Record<string, ProjectFilePayload> {
  return {
    "Pharmacology IC50.hlx": buildPharmacologyIc50(),
    "Immunology Cytokine.hlx": buildImmunologyCytokine(),
    "Clinical Survival ROC.hlx": buildClinicalSurvivalRoc(),
    "Molecular qPCR ELISA.hlx": buildMolecularQpcrElisa(),
  };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const outDir = fileURLToPath(new URL("../samples/", import.meta.url));
  mkdirSync(outDir, { recursive: true });
  const samples = buildDomainSamples();
  for (const [filename, payload] of Object.entries(samples)) {
    const json = serializeProjectFile(payload);
    writeFileSync(`${outDir}${filename}`, json, "utf8");
    console.log(`Wrote samples/${filename} (${json.length} bytes)`);
  }
}
