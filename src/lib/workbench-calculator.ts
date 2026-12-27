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
import { runCochransQ, runMcNemarTest } from "../stats/contingency/paired-proportions";
import { runAssumptionDiagnostics } from "../stats/column/assumption-diagnostics";
import { simulatePkDosing } from "../stats/xy/pk-dosing-sim";
import { computeLigationPlan, computeTransformationEfficiency } from "./cloning-calculator";
import { runMannWhitneySuite, runWilcoxonSignedRank } from "../stats/column/nonparam-rank-suite";
import { analyzeCalibrationCurve } from "../stats/xy/calibration-lod";
import { computeCronbachAlpha, computeFleissKappa } from "../stats/column/reliability-suite";
import { analyzeNucleicAcidUv, computeBeerLambert, convertCentrifuge } from "./bench-biophysics";
import { runKruskalDunn } from "../stats/column/kruskal-dunn-suite";
import { computeCorrelationMatrix, computePartialCorrelation } from "../stats/xy/correlation-suite";
import { computeProportionCis, runCochranArmitageTrend } from "../stats/contingency/proportion-trend";
import { generateRandomizationPlan } from "./randomization-blinding";
import { runWelchAnovaSuite } from "../stats/column/welch-anova-suite";
import { runJzsBayesTTest } from "../stats/column/bayes-t-suite";
import { comparePoissonRates, computeSinglePoissonRate } from "../stats/contingency/poisson-rates";
import { analyzeViabilityAssay } from "./viability-assay";
import { runFriedmanPostHoc } from "../stats/column/friedman-posthoc";
import { analyzeContingencyTable, runGoodnessOfFit } from "../stats/contingency/chisq-table-suite";
import { fitExponentialDecay } from "../stats/xy/exp-decay-quick";
import { computeCfuTiter, computeMoiPlan, computeReedMuenchTcid50 } from "./microbiology-titer";
import { fitLogisticQuick } from "../stats/xy/logistic-quick";
import { runTwoWayAnovaSuite } from "../stats/grouped/two-way-anova-suite";
import { computeReferenceIntervals } from "../stats/column/reference-intervals";
import { computeDegreeOfLabeling, computeFret, computeMicroscopyResolution } from "./spectroscopy-optics";
import { runAncovaSuite } from "../stats/column/ancova-suite";
import { computeChengPrusoffKi, fitHillCooperativity, fitSchildRegression } from "../stats/xy/hill-schild-pd";
import { fitParametricSurvival } from "../stats/survival/parametric-survival";
import { computeChromatographyPeak, computeInjectionRsd, computePeakResolution } from "./chromatography-qc";
import { runRmSphericitySuite } from "../stats/column/rm-sphericity-suite";
import { runTrendChangePointSuite } from "../stats/xy/trend-changepoint";
import { runHotellingMahalanobis } from "../stats/multiple/hotelling-mahalanobis";
import { computeIsotopeDecay, computeSpecificActivity, convertRadioactivity } from "./radioisotope-decay";
// Sweep 179 (#681-#688; #676 wires #645-#680, union = 71 tools).
import { runMantelHaenszel } from "../stats/contingency/mantel-haenszel";
import { runCircularStats } from "../stats/column/circular-stats";
import { fitPolynomialModelSelect } from "../stats/xy/polynomial-model-select";
import { computeAgaroseGelRecipe, computeSdsPageRecipe, fitGelLadder } from "./gel-electrophoresis";
import { computeToleranceIntervals } from "../stats/column/tolerance-intervals";
import { runIccRepeatability } from "../stats/column/icc-repeatability";
import { fitPoissonRegressionQuick } from "../stats/xy/poisson-regression-quick";
import { computeCryoMediaMix, computeIncubatorGas, computeSolutionOsmolarity } from "./cell-media-osmolarity";
import { runWestgardSpc } from "../stats/column/westgard-spc";
import { computeLinkageDisequilibrium, testHardyWeinberg, testSnpAssociation } from "../stats/contingency/hardy-weinberg-ld";
import { fitProbitLd50 } from "../stats/xy/probit-ld50";
import { computeNernstGhk, fitArrhenius, fitVantHoff } from "./biophysics-thermo";
import { computeSpilloverFromControls } from "../flow/comp-controls";
import { computeWeightedKappa } from "../stats/contingency/weighted-kappa";
import { computeFdrSuite } from "../stats/column/fdr-qvalue-suite";
import { computeDemingRegression } from "../stats/xy/deming-method-suite";
import { computeEnzymeActivity, computeEnzymeDilution, computeSaturationPlan } from "./enzyme-assay-prep";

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
  "paired-proportions": { bothPos: 20, posToNeg: 15, negToPos: 3, bothNeg: 42 },
  "assumption-diagnostics": { groups: [{ name: "A", values: [10.1, 9.8, 10.3, 10.0, 9.9, 10.2, 10.4, 9.7] }, { name: "B", values: [12.2, 11.9, 12.1, 12.4, 12.0, 11.8, 12.3, 12.1] }] },
  "pk-dosing": { route: "iv-bolus", doseMg: 100, vdL: 20, clLPerHr: 2, tauHr: 12, nDoses: 8 },
  "cloning-calculator": { vectorBp: 4000, vectorMassNg: 50, vectorConcNgUl: 50, totalVolumeUl: 20, inserts: [{ name: "GFP", lengthBp: 1000, molarRatio: 3, concNgUl: 25 }] },
  "nonparam-rank": { a: [10, 12, 11, 13, 12, 14], b: [2, 3, 4, 2, 5, 3] },
  "calibration-lod": { standards: [{ conc: 0, response: 1 }, { conc: 10, response: 21 }, { conc: 20, response: 41 }, { conc: 50, response: 101 }, { conc: 100, response: 201 }], options: { weighting: "none", blankSd: 0.4, unknownResponse: 61 } },
  "reliability-suite": { matrix: [[5, 5, 4, 5], [4, 4, 4, 5], [2, 2, 1, 2], [3, 3, 2, 3], [5, 4, 5, 5], [1, 2, 1, 1]] },
  "bench-biophysics": { radiusCm: 8.5, rpm: 10000 },
  "kruskal-dunn": { groups: [{ name: "Control", values: [1, 2, 3, 2, 4] }, { name: "Low", values: [6, 7, 8, 9, 7] }, { name: "High", values: [15, 16, 18, 17, 19] }], options: { adjustment: "holm" } },
  "correlation-suite": { variables: [{ name: "X", values: [1, 2, 3, 4, 5, 6] }, { name: "Y", values: [2, 4, 6, 8, 10, 12] }, { name: "Z", values: [12, 10, 8, 6, 4, 2] }], method: "pearson" },
  "proportion-trend": { successes: 15, trials: 20, nullP: 0.5 },
  "randomization-blinding": { arms: ["Control", "Treated"], strata: ["Female", "Male"], nPerArm: 6, seed: 42 },
  "welch-anova": { groups: [{ name: "Control", values: [10.1, 9.8, 10.2, 10.0, 9.9] }, { name: "Low", values: [12.5, 13.8, 11.2, 14.0, 12.1] }, { name: "High", values: [18.0, 21.5, 16.2, 23.1, 19.4] }], options: { adjustment: "holm" } },
  "bayes-t": { design: "two-sample", groupA: [10.2, 11.1, 10.8, 12.0, 11.5, 10.9, 11.8, 11.2], groupB: [8.1, 8.9, 8.4, 9.2, 8.7, 8.5, 9.0, 8.6] },
  "poisson-rates": { eventsA: 24, exposureA: 100, eventsB: 10, exposureB: 100 },
  "viability-assay": { blankControls: [100, 104, 96, 100], vehicleControls: [1000, 1020, 980, 1000], samples: [{ name: "Drug 1uM", readings: [540, 560, 550] }] },
  "friedman-posthoc": { matrix: [[1, 3, 5], [2, 4, 6], [1, 2, 5], [2, 5, 7], [3, 4, 8], [1, 3, 6]], options: { conditionNames: ["Pre", "Mid", "Post"] } },
  "chisq-table": { table: [[30, 10, 5], [10, 20, 25], [5, 15, 30]] },
  "exp-decay": { points: [0, 1, 2, 4, 6, 10, 16].map((time) => ({ time, value: 10 + 100 * Math.exp(-0.4 * time) })) },
  "microbiology-titer": { plates: [{ dilutionFactor: 1e-4, volumePlatedMl: 0.1, colonies: 185 }, { dilutionFactor: 1e-4, volumePlatedMl: 0.1, colonies: 195 }, { dilutionFactor: 1e-5, volumePlatedMl: 0.1, colonies: 20 }] },
  "logistic-quick": { rows: [{ x: 0, events: 1, trials: 20 }, { x: 1, events: 3, trials: 20 }, { x: 2, events: 10, trials: 20 }, { x: 3, events: 17, trials: 20 }, { x: 4, events: 19, trials: 20 }] },
  "two-way-anova": { cells: [{ factorA: "Control", factorB: "Low", values: [10, 11, 12] }, { factorA: "Control", factorB: "High", values: [12, 13, 14] }, { factorA: "Treated", factorB: "Low", values: [14, 15, 16] }, { factorA: "Treated", factorB: "High", values: [24, 25, 26] }] },
  "reference-intervals": { values: [98, 102, 95, 110, 88, 120, 105, 99, 101, 97, 103, 108, 92, 115, 100, 106, 94, 111, 89, 118, 104, 96, 109, 93, 112, 107, 90, 116, 102, 99] },
  "spectroscopy-optics": { mode: "distance", rNm: 4.9, r0Nm: 4.9 },
  "ancova-suite": { groups: [{ name: "Control", points: [{ x: 1, y: 13 }, { x: 2, y: 13 }, { x: 3, y: 15 }, { x: 4, y: 19 }] }, { name: "Drug A", points: [{ x: 2, y: 21 }, { x: 3, y: 22 }, { x: 4, y: 25 }, { x: 5, y: 27 }] }] },
  "hill-schild-pd": { ic50: 100, ligandConc: 10, kd: 10, unit: "nM" },
  "parametric-survival": { observations: [{ time: 2, event: 1 }, { time: 5, event: 1 }, { time: 8, event: 0 }, { time: 10, event: 1 }, { time: 15, event: 1 }] },
  "chromatography-qc": { tR: 10.0, t0: 1.0, widthMethod: "half-height", width: 0.2, frontWidth05: 0.2, tailWidth05: 0.24, columnLengthMm: 150 },
  "rm-sphericity": { matrix: [[10.2, 14, 18], [12, 16.2, 20], [11, 15, 19.2], [13.8, 18, 22], [13, 16.8, 21], [9, 13, 16.8]], options: { conditionNames: ["Pre", "Mid", "Post"] } },
  "trend-changepoint": { points: [{ x: 1, y: 7 }, { x: 2, y: 9 }, { x: 3, y: 11 }, { x: 4, y: 13 }, { x: 5, y: 15 }, { x: 6, y: 17 }, { x: 7, y: 19 }, { x: 8, y: 21 }] },
  "hotelling-mahalanobis": { groupA: [[5, 1], [6, 2], [4, 2], [5, 3], [6, 1]], groupB: [[1, 1], [2, 2], [0, 2], [1, 3], [2, 1]], options: { featureNames: ["X", "Y"] } },
  "radioisotope-decay": { initialActivity: 10, elapsedHours: 342.432, halfLifeHours: 342.432 },
  "mantel-haenszel": { strata: [{ name: "Site 1", a: 20, b: 10, c: 10, d: 20 }, { name: "Site 2", a: 40, b: 20, c: 10, d: 20 }, { name: "Site 3", a: 16, b: 8, c: 12, d: 24 }] },
  "circular-stats": { angles: [350, 355, 0, 5, 10, 358, 2, 352, 8, 0], options: { unit: "degrees", expectedAngle: 0, compareAngles: [170, 175, 180, 185, 190] } },
  "polynomial-model-select": { points: [0, 1, 2, 3, 4, 5, 6, 7].map((x) => ({ x, y: 2 + 3 * x + 0.5 * x * x })), options: { maxDegree: 3 } },
  "gel-electrophoresis": { ladder: [{ distanceMm: 10, size: 100 }, { distanceMm: 20, size: 50 }, { distanceMm: 30, size: 25 }, { distanceMm: 40, size: 12.5 }], unknowns: [25], unit: "kDa" },
  "tolerance-intervals": { values: [97, 98, 98, 99, 100, 100, 101, 102, 102, 103], options: { coverageP: 0.95, confidence: 0.95, sided: "two-sided" } },
  "icc-repeatability": { matrix: [[9, 2, 5, 8], [6, 1, 3, 2], [8, 4, 6, 8], [7, 1, 2, 6], [10, 5, 6, 9], [6, 2, 4, 7]] },
  "poisson-regression-quick": { rows: [{ x: 0, count: 5, exposure: 1 }, { x: 1, count: 10, exposure: 1 }, { x: 2, count: 20, exposure: 1 }, { x: 3, count: 40, exposure: 1 }, { x: 4, count: 80, exposure: 1 }] },
  "cell-media-osmolarity": { solutes: [{ name: "NaCl", molarityM: 0.14, dissociationI: 2 }, { name: "KCl", molarityM: 0.005, dissociationI: 2 }, { name: "Glucose", molarityM: 0.01, dissociationI: 1 }] },
  "westgard-spc": { values: [99, 101, 100, 99.5, 100.5, 100.2, 99.8], options: { targetMean: 100, targetSd: 2, lsl: 92, usl: 108 } },
  "hardy-weinberg-ld": { nAA: 25, nAB: 50, nBB: 25 },
  "probit-ld50": { rows: [{ dose: 10, dead: 1, total: 20 }, { dose: 31.62, dead: 4, total: 20 }, { dose: 100, dead: 10, total: 20 }, { dose: 316.23, dead: 16, total: 20 }, { dose: 1000, dead: 19, total: 20 }] },
  "biophysics-thermo": { points: [{ tempC: 15, rateK: 0.001 }, { tempC: 25, rateK: 0.002 }, { tempC: 35, rateK: 0.0038 }, { tempC: 45, rateK: 0.007 }] },
  "flow-comp-controls": {"fluorochromes": ["FITC", "PE"], "tubes": [{"fluorochrome": "FITC", "channels": {"FITC": [900, 910, 920, 930, 940, 950, 960, 970, 980, 990, 1000, 1010, 1020, 1030, 1040, 1050, 1060, 1070, 1080, 1090], "PE": [90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109]}}, {"fluorochrome": "PE", "channels": {"FITC": [45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64], "PE": [900, 910, 920, 930, 940, 950, 960, 970, 980, 990, 1000, 1010, 1020, 1030, 1040, 1050, 1060, 1070, 1080, 1090]}}]},
  "weighted-kappa": { matrix: [[15, 1, 0], [2, 20, 1], [0, 1, 10]], weighting: "quadratic" },
  "fdr-qvalue": { rows: [{ feature: "G1", log2Fc: 2.0, pValue: 0.001 }, { feature: "G2", log2Fc: -1.8, pValue: 0.008 }, { feature: "G3", log2Fc: 1.2, pValue: 0.039 }, { feature: "G4", log2Fc: -1.1, pValue: 0.041 }, { feature: "G5", log2Fc: 0.2, pValue: 0.42 }], method: "bh", fdrAlpha: 0.05, fcCutoff: 1.0 },
  "deming-method": { pairs: [{ x: 1, y: 5.1 }, { x: 2, y: 7.0 }, { x: 3, y: 9.2 }, { x: 4, y: 10.9 }, { x: 5, y: 13.1 }, { x: 6, y: 15.0 }] },
  "enzyme-assay-prep": { deltaAbsPerMin: 0.0622, extinctionM: 6220, pathLengthCm: 1, assayVolumeMl: 1, enzymeVolumeMl: 0.05, proteinMgPerMl: 0.5, mwKda: 60 },
};

/** Sweep 179 A4: adapter-level mode fields are validated here, not
 *  by the engines — an unknown mode used to fall through to a
 *  default calculator and return success for the wrong computation.
 *  An omitted mode keeps the historical default. */
/** Sweep 180 (extends sweep 179 A4 to the 2.27.0 cases): adapter-level
 *  mode fields are validated here, not by the engines — an unknown mode
 *  used to fall through to a default calculator and return success for
 *  the wrong computation. An omitted mode keeps the historical default. */
function modeOf(input: Obj, allowed: readonly string[], fallback: string): string {
  const mode = input.mode;
  if (mode === undefined || mode === null) return fallback;
  if (typeof mode !== "string" || !allowed.includes(mode))
    throw new Error(
      `input.mode must be one of ${allowed.map((m) => JSON.stringify(m)).join(", ")}; got ${JSON.stringify(mode)}.`,
    );
  return mode;
}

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
        return modeOf(input, ["cheng-prusoff", "schild"], "cheng-prusoff") === "schild"
          ? computeSchildRegression(arr(input.points, "points"), input)
          : computeChengPrusoff(input as never);
      case "growth-kinetics": return analyzeExponentialGrowth(arr(input.points, "points"), input);
      case "bioequivalence": return computeBioequivalence(input as never);
      case "elisa-4pl": return fitAndInterpolateElisa4pl(arr(input.standards, "standards"), arr(input.unknowns ?? [], "unknowns"), input.options);
      case "dose-response-quick": return fitDoseResponse4PL(arr(input.points, "points"), input);
      case "protein-assay": return analyzeProteinAssay(arr(input.standards, "standards"), arr(input.unknowns ?? [], "unknowns"), input.options);
      case "buffer-calculator": return computeBufferRecipe(input as never);
      case "oligo-pcr": {
        const mode = modeOf(input, ["oligo", "convert", "pcr-mix"], "oligo");
        if (mode === "convert") return convertNucleicAcid(input as never);
        if (mode === "pcr-mix") return computePcrMasterMix(input as never);
        return analyzeOligo(String(input.sequence ?? ""), input.saltMm);
      }
      case "cell-seeding": return computeCellSeedingPlan(input as never);
      case "serial-dilution": return buildSerialDilutionRecipe(input as never);
      case "bio-unit-converter": {
        const mode = modeOf(input, ["convert", "stock-mass", "c1v1"], "convert");
        if (mode === "stock-mass") return computeStockMassMg(input.targetConc, input.concUnit, input.volumeMl, input.mwDa);
        if (mode === "c1v1") return solveC1V1(input as never);
        return { value: convertConcentration(input.value, input.from, input.to, input.mwDa), from: input.from, to: input.to };
      }
      case "qpcr-ddct": return computeQpcrDdct(arr(input.samples, "samples"), input.options ?? {});
      case "western-blot": return normalizeWesternBlot(arr(input.lanes, "lanes"), input.options ?? {});
      case "plate-layout": {
        // Sweep 179 A4: format 999 used to become 96 and the string
        // "false" became true via Boolean().
        if (input.format !== undefined && input.format !== 96 && input.format !== 384)
          throw new Error(`input.format must be 96 or 384; got ${JSON.stringify(input.format)}.`);
        if (input.excludeEdgeWells !== undefined && typeof input.excludeEdgeWells !== "boolean")
          throw new Error(
            `input.excludeEdgeWells must be a boolean; got ${JSON.stringify(input.excludeEdgeWells)}.`,
          );
        let layout = createPlateLayout(input.format ?? 96, input.excludeEdgeWells ?? false);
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
        return modeOf(input, ["single", "paired-delong"], "single") === "paired-delong"
          ? comparePairedRocCurves(arr(input.labels, "labels"), arr(input.scoresA, "scoresA"), arr(input.scoresB, "scoresB"), input.positive, input.alpha)
          : analyzeRocCutoffs(arr(input.pairs, "pairs"), input.positive, input.options ?? input);
      case "diagnostic-accuracy": return computeDiagnosticAccuracy(input as never, input.options ?? input);
      case "risk-ratios": return computeContingencyRiskMetrics(input as never, input.options ?? input);
      case "noninferiority-tost": return runNonInferiorityTost(input as never);
      case "power-suite": return computePowerSuite(input as never);
      case "survival-power":
        return modeOf(input, ["sample-size", "power-for-events"], "sample-size") === "power-for-events"
          ? { power: computeSurvivalPowerForEvents(input.events, input.hazardRatio, input) }
          : computeSurvivalSampleSize(input as never);
      case "effect-sizes":
        return modeOf(input, ["two-group", "nnt"], "two-group") === "nnt"
          ? computeNntFromRates(input.controlRate, input.treatmentRate)
          : computeTwoGroupEffectSizes(input as never);
      case "bootstrap-ci":
        return modeOf(input, ["bootstrap", "bootstrap-ci", "permutation"], "bootstrap") === "permutation"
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
      case "paired-proportions":
        return modeOf(input, ["mcnemar", "cochran-q"], "mcnemar") === "cochran-q"
          ? runCochransQ(arr(input.matrix, "matrix"), input.conditionNames, input.alpha)
          : runMcNemarTest(input as never);
      case "assumption-diagnostics": return runAssumptionDiagnostics(arr(input.groups, "groups"), input.options);
      case "pk-dosing": return simulatePkDosing(input as never);
      case "cloning-calculator":
        return modeOf(input, ["ligation", "transformation"], "ligation") === "transformation" ? computeTransformationEfficiency(input as never) : computeLigationPlan(input as never);
      case "nonparam-rank":
        return modeOf(input, ["mann-whitney", "wilcoxon"], "mann-whitney") === "wilcoxon"
          ? runWilcoxonSignedRank(arr(input.before ?? input.a, "before"), arr(input.after ?? input.b, "after"), input.alpha)
          : runMannWhitneySuite(arr(input.a, "a"), arr(input.b, "b"), input.alpha);
      case "calibration-lod": return analyzeCalibrationCurve(arr(input.standards, "standards"), input.options ?? {});
      case "reliability-suite":
        return modeOf(input, ["cronbach-alpha", "fleiss-kappa"], "cronbach-alpha") === "fleiss-kappa"
          ? computeFleissKappa(arr(input.matrix, "matrix"), input.alpha)
          : computeCronbachAlpha(arr(input.matrix, "matrix"));
      case "bench-biophysics": {
        const mode = modeOf(input, ["centrifuge", "uv", "beer-lambert"], "centrifuge");
        if (mode === "uv") return analyzeNucleicAcidUv(input as never);
        if (mode === "beer-lambert") return computeBeerLambert(input as never);
        return convertCentrifuge(input as never);
      }
      case "kruskal-dunn": return runKruskalDunn(arr(input.groups, "groups"), input.options ?? {});
      case "correlation-suite":
        return modeOf(input, ["matrix", "partial"], "matrix") === "partial"
          ? computePartialCorrelation(arr(input.x, "x"), arr(input.y, "y"), arr(input.zControl ?? input.z, "zControl"))
          : computeCorrelationMatrix(arr(input.variables, "variables"), input.method ?? "pearson");
      case "proportion-trend":
        return modeOf(input, ["proportion-cis", "trend"], "proportion-cis") === "trend"
          ? runCochranArmitageTrend(arr(input.groups, "groups"), input.alpha)
          : computeProportionCis(input as never);
      case "randomization-blinding": return generateRandomizationPlan(input as never);
      case "welch-anova": return runWelchAnovaSuite(arr(input.groups, "groups"), input.options ?? {});
      case "bayes-t": return runJzsBayesTTest(input as never);
      case "poisson-rates":
        return modeOf(input, ["compare", "single"], "compare") === "single" ? computeSinglePoissonRate(input as never) : comparePoissonRates(input as never);
      case "viability-assay": return analyzeViabilityAssay(input as never);
      case "friedman-posthoc": return runFriedmanPostHoc(arr(input.matrix, "matrix"), input.options ?? {});
      case "chisq-table":
        return modeOf(input, ["contingency", "goodness-of-fit"], "contingency") === "goodness-of-fit"
          ? runGoodnessOfFit(arr(input.observed, "observed"), arr(input.expectedWeights, "expectedWeights"), input.alpha)
          : analyzeContingencyTable(arr(input.table, "table"));
      case "exp-decay": return fitExponentialDecay(arr(input.points, "points"), input.options ?? {});
      case "microbiology-titer": {
        const mode = modeOf(input, ["cfu", "tcid50", "moi"], "cfu");
        if (mode === "tcid50") return computeReedMuenchTcid50(arr(input.dilutions, "dilutions"), input.inoculumMl);
        if (mode === "moi") return computeMoiPlan(input as never);
        return computeCfuTiter(arr(input.plates, "plates"));
      }
      case "logistic-quick": return fitLogisticQuick(arr(input.rows, "rows"), input.options ?? {});
      case "two-way-anova": return runTwoWayAnovaSuite(arr(input.cells, "cells"), input.options ?? {});
      case "reference-intervals": return computeReferenceIntervals(arr(input.values, "values"), input.options ?? {});
      case "spectroscopy-optics": {
        const mode = modeOf(input, ["distance", "resolution", "dol"], "distance");
        if (mode === "resolution") return computeMicroscopyResolution(input as never);
        if (mode === "dol") return computeDegreeOfLabeling(input as never);
        return computeFret(input as never);
      }
      case "ancova-suite": return runAncovaSuite(arr(input.groups, "groups"), input.options ?? {});
      case "hill-schild-pd": {
        const mode = modeOf(input, ["cheng-prusoff", "schild", "hill"], "cheng-prusoff");
        if (mode === "schild") return fitSchildRegression(arr(input.points, "points"), input.options ?? {});
        if (mode === "hill") return fitHillCooperativity(arr(input.points, "points"), input.options ?? {});
        return computeChengPrusoffKi(input as never);
      }
      case "parametric-survival": return fitParametricSurvival(arr(input.observations, "observations"), input.options ?? {});
      case "chromatography-qc": {
        const mode = modeOf(input, ["peak", "resolution", "rsd"], "peak");
        if (mode === "resolution") return computePeakResolution(input as never);
        if (mode === "rsd") return computeInjectionRsd(input as never);
        return computeChromatographyPeak(input as never);
      }
      case "rm-sphericity": return runRmSphericitySuite(arr(input.matrix, "matrix"), input.options ?? {});
      case "trend-changepoint": return runTrendChangePointSuite(arr(input.points, "points"), input.options ?? {});
      case "hotelling-mahalanobis": return runHotellingMahalanobis(arr(input.groupA, "groupA"), arr(input.groupB, "groupB"), input.options ?? {});
      case "radioisotope-decay": {
        const mode = modeOf(input, ["decay", "convert", "specific-activity"], "decay");
        if (mode === "convert") return convertRadioactivity(input.value, input.unit);
        if (mode === "specific-activity") return computeSpecificActivity(input as never);
        return computeIsotopeDecay(input as never);
      }
      case "mantel-haenszel": return runMantelHaenszel(arr(input.strata, "strata"), input.options ?? {});
      case "circular-stats": return runCircularStats(arr(input.angles, "angles"), input.options ?? {});
      case "polynomial-model-select": return fitPolynomialModelSelect(arr(input.points, "points"), input.options ?? {});
      case "gel-electrophoresis": {
        const mode = modeOf(input, ["ladder", "sds-page", "agarose"], "ladder");
        if (mode === "sds-page") return computeSdsPageRecipe(input as never);
        if (mode === "agarose") return computeAgaroseGelRecipe(input as never);
        return fitGelLadder(input as never);
      }
      case "tolerance-intervals": return computeToleranceIntervals(arr(input.values, "values"), input.options ?? {});
      case "icc-repeatability": return runIccRepeatability(arr(input.matrix, "matrix"), input.options ?? {});
      case "poisson-regression-quick": return fitPoissonRegressionQuick(arr(input.rows, "rows"), input.options ?? {});
      case "cell-media-osmolarity": {
        const mode = modeOf(input, ["osmolarity", "cryo", "gas"], "osmolarity");
        if (mode === "cryo") return computeCryoMediaMix(input as never);
        if (mode === "gas") return computeIncubatorGas(input as never);
        return computeSolutionOsmolarity(arr(input.solutes, "solutes"));
      }
      case "westgard-spc": return runWestgardSpc(arr(input.values, "values"), input.options ?? {});
      case "hardy-weinberg-ld": {
        const mode = modeOf(input, ["hwe", "ld", "snp"], "hwe");
        if (mode === "ld") return computeLinkageDisequilibrium(input as never);
        if (mode === "snp") return testSnpAssociation(input as never);
        return testHardyWeinberg(input as never);
      }
      case "probit-ld50": return fitProbitLd50(arr(input.rows, "rows"), input.options ?? {});
      case "biophysics-thermo": {
        const mode = modeOf(input, ["arrhenius", "vant-hoff", "nernst-ghk"], "arrhenius");
        if (mode === "vant-hoff") return fitVantHoff(arr(input.points, "points"));
        if (mode === "nernst-ghk") return computeNernstGhk(input as never);
        return fitArrhenius(arr(input.points, "points"));
      }
      case "flow-comp-controls":
        return computeSpilloverFromControls(arr(input.tubes, "tubes"), {
          fluorochromes: arr(input.fluorochromes, "fluorochromes"),
          ...(input.unstained ? { unstained: input.unstained } : {}),
          ...(input.method ? { method: input.method } : {}),
        });
      case "weighted-kappa": return computeWeightedKappa(input as never);
      case "fdr-qvalue": return computeFdrSuite(input as never);
      case "deming-method": return computeDemingRegression(input as never);
      case "enzyme-assay-prep": {
        const mode = modeOf(input, ["activity", "saturation", "dilution"], "activity");
        if (mode === "saturation") return computeSaturationPlan(input as never);
        if (mode === "dilution") return computeEnzymeDilution(input as never);
        return computeEnzymeActivity(input as never);
      }
      default: return { error: `Workbench tool "${toolId}" has no MCP adapter yet.` };
    }
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
