// MCP adapter for the Scientific Workbench calculators (post-2.25.0).
// One read-only MCP tool dispatches to the same pure engines the hub
// panels/dialogs use; input is a JSON object whose fields mirror each
// engine's TypeScript input (see WORKBENCH_MCP_EXAMPLES).
import { WORKBENCH_TOOLS } from "./lab-workbench-registry";
import { analyzeEnzymeKinetics } from "../stats/xy/enzyme-kinetics-summary";
import { computeChengPrusoff, computeSchildRegression } from "../stats/xy/receptor-binding-summary";
import { analyzeExponentialGrowth } from "../stats/xy/growth-kinetics";
import { computeBioequivalence } from "../stats/xy/bioequivalence";
import { fitAndInterpolateElisa4pl } from "./elisa-standard-curve";
import { fitDoseResponse4PL } from "../stats/xy/dose-response-quick";
import { analyzeProteinAssay } from "./protein-assay";
import { computeBufferRecipe } from "./buffer-calculator";
import { analyzeOligo, computePcrMasterMix, convertNucleicAcid } from "./oligo-pcr-calc";
import { computeCellSeedingPlan } from "./cell-seeding";
import { buildSerialDilutionRecipe } from "./serial-dilution";
import { computeStockMassMg, convertConcentration, solveC1V1 } from "./bio-unit-converter";
import { computeQpcrDdct } from "./qpcr-ddct";
import { normalizeWesternBlot } from "./western-blot-norm";
import { assignWellRole, createPlateLayout, fillSerialDilutionStandards, plateLayoutToTableData, summarizePlateLayout } from "./plate-layout-designer";
import { runPassingBablok } from "../stats/xy/passing-bablok";
import { computeMethodAgreement } from "../stats/column/method-agreement";
import { analyzeRocCutoffs, comparePairedRocCurves } from "../stats/column/roc-cutoff";
import { computeDiagnosticAccuracy } from "../stats/contingency/diagnostic-accuracy";
import { computeContingencyRiskMetrics } from "../stats/contingency/risk-ratios";
import { runNonInferiorityTost } from "../stats/column/noninferiority-tost";
import { computePowerSuite } from "../stats/column/power-suite";
import { computeSurvivalPowerForEvents, computeSurvivalSampleSize } from "../stats/survival/survival-power";
import { computeNntFromRates, computeTwoGroupEffectSizes } from "../stats/column/effect-sizes";
import { computeBootstrapCi, runTwoGroupPermutationTest } from "../stats/column/bootstrap-ci";
import { compareSurvivalLogRank, computeKaplanMeier } from "../stats/survival/km-logrank";
import { computeMetaDiagnostics } from "../stats/column/meta-diagnostics";
import { classifyVolcanoHits } from "../stats/column/multiple-testing";
import { detectOutliers } from "../stats/column/outlier-suite";
import { computePlateQc } from "./plate-qc";
import { formatManuscriptStats } from "./manuscript-stats-format";
// Sweep 179 (#681-#688; #676 wires #645-#680, union = 71 tools).
import { runMantelHaenszel } from "../stats/contingency/mantel-haenszel";
import { runCircularStats } from "../stats/column/circular-stats";
import { fitPolynomialModelSelect } from "../stats/xy/polynomial-model-select";
import { computeAgaroseGelRecipe, computeSdsPageRecipe, fitGelLadder } from "./gel-electrophoresis";
import { computeToleranceIntervals } from "../stats/column/tolerance-intervals";
import { runIccRepeatability } from "../stats/column/icc-repeatability";
import { fitPoissonRegressionQuick } from "../stats/xy/poisson-regression-quick";
import { computeCryoMediaMix, computeIncubatorGas, computeSolutionOsmolarity } from "./cell-media-osmolarity";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- JSON boundary; engines validate fields
type Obj = Record<string, any>;
const obj = (v: unknown): Obj => {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("input must be a JSON object");
  return v as Obj;
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- JSON boundary; engines validate fields
const arr = (v: unknown, name: string): any[] => {
  if (!Array.isArray(v)) throw new Error(`input.${name} must be an array`);
  return v;
};

export const WORKBENCH_MCP_EXAMPLES: Record<string, Obj> = {
  "enzyme-kinetics": { points: [0,5,10,20,40].map((substrate) => ({ substrate, velocity: substrate === 0 ? 0 : 120 * substrate / (15 + substrate) })), enzymeConc: 2 },
  "receptor-binding": { mode: "cheng-prusoff", ic50M: 1e-7, ligandConcM: 1e-8, kdM: 1e-8 },
  "growth-kinetics": { points: [{ time: 0, value: 100 }, { time: 24, value: 200 }, { time: 48, value: 400 }] },
  "bioequivalence": { parameterName: "AUC", testValues: [100, 110, 95, 105], referenceValues: [100, 105, 98, 102] },
  "elisa-4pl": { standards: [{ concentration: 0, signals: [0.05] }, { concentration: 1, signals: [0.12] }, { concentration: 10, signals: [0.55] }, { concentration: 100, signals: [1.8] }, { concentration: 500, signals: [2.45] }], unknowns: [{ sample: "A", group: "Ctrl", dilutionFactor: 1, signals: [0.62] }] },
  "dose-response-quick": { points: [{ conc: 0.1, response: 5 }, { conc: 1, response: 20 }, { conc: 10, response: 55 }, { conc: 100, response: 90 }, { conc: 1000, response: 98 }], useLogX: false },
  "protein-assay": { standards: [{ concentration: 0, od: 0.02 }, { concentration: 0.5, od: 0.32 }, { concentration: 1, od: 0.62 }], unknowns: [{ name: "A", od: 0.42, dilutionFactor: 1 }] },
  "buffer-calculator": { presetId: "tris", targetPh: 7.5, concentrationMm: 50, volumeMl: 500 },
  "oligo-pcr": { mode: "oligo", sequence: "ACGTACGTACGTACGTACGT", saltMm: 50 },
  "cell-seeding": { liveCounts: [90, 95], deadCounts: [5, 5], dilutionFactor: 2, stockVolumeMl: 5, targetCellsPerWell: 10000, wellCount: 96, wellVolumeUl: 100 },
  "serial-dilution": { topConcentration: 100, unit: "uM", stockConcentration: 1000, dilutionFactor: 3, steps: 8, replicates: 2, wellVolumeUl: 100 },
  "bio-unit-converter": { mode: "convert", value: 1, from: "uM", to: "nM" },
  "qpcr-ddct": { samples: [{ sample: "C1", group: "Control", targetCts: [25], referenceCts: [18] }, { sample: "T1", group: "Treated", targetCts: [23], referenceCts: [18] }], options: { controlGroup: "Control" } },
  "western-blot": { lanes: [{ lane: "1", group: "Control", targetIntensity: 100, loadingIntensity: 50 }, { lane: "2", group: "Treated", targetIntensity: 200, loadingIntensity: 50 }], options: { controlGroup: "Control" } },
  "plate-layout": { format: 96, excludeEdgeWells: false, assignments: [{ wells: ["A1"], role: "blank" }] },
  "passing-bablok": { x: [1, 2, 3], y: [1.1, 2.1, 3.1] },
  "method-agreement": { reference: [1, 2, 3], candidate: [1.1, 2.1, 3.1] },
  "roc-cutoff": { pairs: [{ score: 5, label: "Case" }, { score: 2, label: "Control" }, { score: 6, label: "Case" }, { score: 3, label: "Control" }], positive: "Case" },
  "diagnostic-accuracy": { tp: 40, fp: 10, fn: 5, tn: 45 },
  "risk-ratios": { exposedEvent: 20, exposedNoEvent: 80, unexposedEvent: 10, unexposedNoEvent: 90 },
  "noninferiority-tost": { design: "one-sample", mode: "equivalence", testValues: [0.1, -0.1, 0.2, 0], marginLow: -1, marginHigh: 1 },
  "power-suite": { kind: "one-way-anova", groupsK: 3, cohensF: 0.25 },
  "survival-power": { hazardRatio: 0.5, alpha: 0.05, power: 0.8, method: "schoenfeld" },
  "effect-sizes": { n1: 20, mean1: 10, sd1: 2, n2: 20, mean2: 12, sd2: 2 },
  "bootstrap-ci": { values: [1, 2, 3, 4], seed: 42 },
  "km-logrank": { groupA: [{ time: 5, event: true }], groupB: [{ time: 8, event: true }] },
  "meta-diagnostics": { studies: [{ label: "A", effect: 0.5, se: 0.2 }, { label: "B", effect: 0.3, se: 0.25 }, { label: "C", effect: 0.7, se: 0.3 }], method: "reml" },
  "volcano-hits": { features: [{ feature: "Gene A", log2Fc: 2, pValue: 0.001 }], method: "bh", alpha: 0.05, fcThreshold: 1 },
  "outlier-suite": { values: [1, 2, 3, 100], method: "grubbs" },
  "plate-qc": { positiveControls: [100, 105], negativeControls: [5, 6] },
  "manuscript-stats": { comparisons: [{ id: "c1", groupA: "A", groupB: "B", pValue: 0.01 }], adjustment: "bh" },
  "mantel-haenszel": { strata: [{ name: "Site 1", a: 20, b: 10, c: 10, d: 20 }, { name: "Site 2", a: 40, b: 20, c: 10, d: 20 }, { name: "Site 3", a: 16, b: 8, c: 12, d: 24 }] },
  "circular-stats": { angles: [350, 355, 0, 5, 10, 358, 2, 352, 8, 0], options: { unit: "degrees", expectedAngle: 0, compareAngles: [170, 175, 180, 185, 190] } },
  "polynomial-model-select": { points: [0, 1, 2, 3, 4, 5, 6, 7].map((x) => ({ x, y: 2 + 3 * x + 0.5 * x * x })), options: { maxDegree: 3 } },
  "gel-electrophoresis": { ladder: [{ distanceMm: 10, size: 100 }, { distanceMm: 20, size: 50 }, { distanceMm: 30, size: 25 }, { distanceMm: 40, size: 12.5 }], unknowns: [25], unit: "kDa" },
  "tolerance-intervals": { values: [97, 98, 98, 99, 100, 100, 101, 102, 102, 103], options: { coverageP: 0.95, confidence: 0.95, sided: "two-sided" } },
  "icc-repeatability": { matrix: [[9, 2, 5, 8], [6, 1, 3, 2], [8, 4, 6, 8], [7, 1, 2, 6], [10, 5, 6, 9], [6, 2, 4, 7]] },
  "poisson-regression-quick": { rows: [{ x: 0, count: 5, exposure: 1 }, { x: 1, count: 10, exposure: 1 }, { x: 2, count: 20, exposure: 1 }, { x: 3, count: 40, exposure: 1 }, { x: 4, count: 80, exposure: 1 }] },
  "cell-media-osmolarity": { solutes: [{ name: "NaCl", molarityM: 0.14, dissociationI: 2 }, { name: "KCl", molarityM: 0.005, dissociationI: 2 }, { name: "Glucose", molarityM: 0.01, dissociationI: 1 }] },
};

export function runWorkbenchCalculator(toolId: string, rawInput: unknown): unknown {
  const input = obj(rawInput ?? {});
  const known = WORKBENCH_TOOLS.some((t) => t.id === toolId);
  if (!known) {
    return { error: `Unknown workbench tool "${toolId}". Tools: ${WORKBENCH_TOOLS.map((t) => t.id).join(", ")}` };
  }
  try {
    switch (toolId) {
      case "enzyme-kinetics": return analyzeEnzymeKinetics(arr(input.points, "points"), input);
      case "receptor-binding":
        return input.mode === "schild"
          ? computeSchildRegression(arr(input.points, "points"), input)
          : computeChengPrusoff(input as never);
      case "growth-kinetics": return analyzeExponentialGrowth(arr(input.points, "points"), input);
      case "bioequivalence": return computeBioequivalence(input as never);
      case "elisa-4pl": return fitAndInterpolateElisa4pl(arr(input.standards, "standards"), arr(input.unknowns ?? [], "unknowns"), input.options);
      case "dose-response-quick": return fitDoseResponse4PL(arr(input.points, "points"), input);
      case "protein-assay": return analyzeProteinAssay(arr(input.standards, "standards"), arr(input.unknowns ?? [], "unknowns"), input.options);
      case "buffer-calculator": return computeBufferRecipe(input as never);
      case "oligo-pcr":
        if (input.mode === "convert") return convertNucleicAcid(input as never);
        if (input.mode === "pcr-mix") return computePcrMasterMix(input as never);
        return analyzeOligo(String(input.sequence ?? ""), input.saltMm);
      case "cell-seeding": return computeCellSeedingPlan(input as never);
      case "serial-dilution": return buildSerialDilutionRecipe(input as never);
      case "bio-unit-converter":
        if (input.mode === "stock-mass") return computeStockMassMg(input.targetConc, input.concUnit, input.volumeMl, input.mwDa);
        if (input.mode === "c1v1") return solveC1V1(input as never);
        return { value: convertConcentration(input.value, input.from, input.to, input.mwDa), from: input.from, to: input.to };
      case "qpcr-ddct": return computeQpcrDdct(arr(input.samples, "samples"), input.options ?? {});
      case "western-blot": return normalizeWesternBlot(arr(input.lanes, "lanes"), input.options ?? {});
      case "plate-layout": {
        let layout = createPlateLayout(input.format === 384 ? 384 : 96, Boolean(input.excludeEdgeWells));
        for (const a of arr(input.assignments ?? [], "assignments")) {
          layout = assignWellRole(layout, arr(a.wells, "assignments[].wells"), a.role, a.label ?? "");
        }
        if (input.serialStandards) {
          const filled = fillSerialDilutionStandards(layout, input.serialStandards);
          if ("error" in filled) return filled;
          layout = filled;
        }
        return { layout, summary: summarizePlateLayout(layout), table: plateLayoutToTableData(layout) };
      }
      case "passing-bablok": return runPassingBablok(arr(input.x, "x"), arr(input.y, "y"), input);
      case "method-agreement": return computeMethodAgreement(arr(input.reference, "reference"), arr(input.candidate, "candidate"), input);
      case "roc-cutoff":
        return input.mode === "paired-delong"
          ? comparePairedRocCurves(arr(input.labels, "labels"), arr(input.scoresA, "scoresA"), arr(input.scoresB, "scoresB"), input.positive, input.alpha)
          : analyzeRocCutoffs(arr(input.pairs, "pairs"), input.positive, input.options ?? input);
      case "diagnostic-accuracy": return computeDiagnosticAccuracy(input as never, input.options ?? input);
      case "risk-ratios": return computeContingencyRiskMetrics(input as never, input.options ?? input);
      case "noninferiority-tost": return runNonInferiorityTost(input as never);
      case "power-suite": return computePowerSuite(input as never);
      case "survival-power":
        return input.mode === "power-for-events"
          ? { power: computeSurvivalPowerForEvents(input.events, input.hazardRatio, input) }
          : computeSurvivalSampleSize(input as never);
      case "effect-sizes":
        return input.mode === "nnt"
          ? computeNntFromRates(input.controlRate, input.treatmentRate)
          : computeTwoGroupEffectSizes(input as never);
      case "bootstrap-ci":
        return input.mode === "permutation"
          ? runTwoGroupPermutationTest(arr(input.groupA, "groupA"), arr(input.groupB, "groupB"), input)
          : computeBootstrapCi(arr(input.values, "values"), input);
      case "km-logrank":
        return input.groupB
          ? compareSurvivalLogRank(arr(input.groupA, "groupA"), arr(input.groupB, "groupB"), input.alpha)
          : computeKaplanMeier(arr(input.groupA ?? input.observations, "groupA"), input.alpha);
      case "meta-diagnostics": return computeMetaDiagnostics(arr(input.studies, "studies"), input.method ?? "reml", input.options ?? input);
      case "volcano-hits": return classifyVolcanoHits(arr(input.features, "features"), input);
      case "outlier-suite": return detectOutliers(arr(input.values, "values"), input);
      case "plate-qc": return computePlateQc(input as never);
      case "manuscript-stats": return formatManuscriptStats(arr(input.comparisons, "comparisons"), input.options ?? input);
      case "mantel-haenszel": return runMantelHaenszel(arr(input.strata, "strata"), input.options ?? {});
      case "circular-stats": return runCircularStats(arr(input.angles, "angles"), input.options ?? {});
      case "polynomial-model-select": return fitPolynomialModelSelect(arr(input.points, "points"), input.options ?? {});
      case "gel-electrophoresis":
        if (input.mode === "sds-page") return computeSdsPageRecipe(input as never);
        if (input.mode === "agarose") return computeAgaroseGelRecipe(input as never);
        return fitGelLadder(input as never);
      case "tolerance-intervals": return computeToleranceIntervals(arr(input.values, "values"), input.options ?? {});
      case "icc-repeatability": return runIccRepeatability(arr(input.matrix, "matrix"), input.options ?? {});
      case "poisson-regression-quick": return fitPoissonRegressionQuick(arr(input.rows, "rows"), input.options ?? {});
      case "cell-media-osmolarity":
        if (input.mode === "cryo") return computeCryoMediaMix(input as never);
        if (input.mode === "gas") return computeIncubatorGas(input as never);
        return computeSolutionOsmolarity(arr(input.solutes, "solutes"));
      default: return { error: `Workbench tool "${toolId}" has no MCP adapter yet.` };
    }
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
