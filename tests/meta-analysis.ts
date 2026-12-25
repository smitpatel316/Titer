/// <reference types="node" />
// S2-5 regression tests: Meta-Analysis (FE, DL, REML, Egger) & Funnel plot.
// Benchmark: Colditz et al. (1994) BCG vaccine 13-trial dataset (metafor::dat.bcg).
// Run: node --import tsx tests/meta-analysis.ts
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import {
  binary2x2ToLogOr,
  binary2x2ToLogRr,
  runMetaAnalysis,
  type Binary2x2Study,
  type MetaStudy,
} from "../src/stats/column/meta-analysis";
import { buildFunnelPlotData } from "../src/views/graphs/funnel-plot";

// Colditz et al. (1994) / Viechtbauer (2010) metafor::dat.bcg
const BCG_TRIALS: Binary2x2Study[] = [
  { name: "Aronson 1948", eventsTreat: 4, nTreat: 123, eventsCtrl: 11, nCtrl: 139 },
  { name: "Ferguson 1949", eventsTreat: 6, nTreat: 306, eventsCtrl: 29, nCtrl: 303 },
  { name: "Rosenthal 1960", eventsTreat: 3, nTreat: 231, eventsCtrl: 11, nCtrl: 220 },
  { name: "Hart 1977", eventsTreat: 62, nTreat: 13598, eventsCtrl: 248, nCtrl: 12867 },
  { name: "Frimodt-Moller 1973", eventsTreat: 33, nTreat: 5069, eventsCtrl: 47, nCtrl: 5808 },
  { name: "Stein 1953", eventsTreat: 180, nTreat: 1541, eventsCtrl: 372, nCtrl: 1451 },
  { name: "Vandiviere 1973", eventsTreat: 8, nTreat: 2545, eventsCtrl: 10, nCtrl: 629 },
  { name: "TPT Madras 1980", eventsTreat: 505, nTreat: 88391, eventsCtrl: 499, nCtrl: 88391 },
  { name: "Coetzee 1968", eventsTreat: 29, nTreat: 7499, eventsCtrl: 45, nCtrl: 7277 },
  { name: "Rosenthal 1961", eventsTreat: 17, nTreat: 1716, eventsCtrl: 65, nCtrl: 1665 },
  { name: "Comstock 1974", eventsTreat: 186, nTreat: 50634, eventsCtrl: 141, nCtrl: 27338 },
  { name: "Comstock 1976", eventsTreat: 5, nTreat: 2498, eventsCtrl: 3, nCtrl: 2341 },
  { name: "Comstock 1974b", eventsTreat: 27, nTreat: 16913, eventsCtrl: 29, nCtrl: 17854 },
];

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

const close = (actual: number, expected: number, tol: number, label: string) => {
  ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= tol,
    `${label}: got ${actual}, expected ${expected} (tol ${tol})`,
  );
};

const bcgRr = binary2x2ToLogRr(BCG_TRIALS);
const bcg = binary2x2ToLogOr(BCG_TRIALS);

check("BCG 13-trial benchmark (log-RR): FE, DL, and REML match metafor::rma", () => {
  const fe = runMetaAnalysis(bcgRr, { method: "fixed" });
  const dl = runMetaAnalysis(bcgRr, { method: "dl" });
  const reml = runMetaAnalysis(bcgRr, { method: "reml" });
  ok(!("error" in fe) && !("error" in dl) && !("error" in reml));
  close(fe.estimate, -0.430285, 1e-4, "FE log-RR");
  close(fe.q, 152.2330, 1e-2, "Cochran's Q (RR)");
  close(fe.i2, 92.1173, 1e-2, "I² (RR)");
  close(dl.tau2, 0.308760, 1e-4, "DL tau² (RR)");
  close(dl.estimate, -0.714117, 1e-4, "DL log-RR");
  close(reml.tau2, 0.313243, 1e-4, "REML tau² (RR)");
  close(reml.estimate, -0.714532, 1e-4, "REML log-RR");
});

check("BCG 13-trial benchmark (log-OR): Fixed-Effects matches exact calculation", () => {
  const fe = runMetaAnalysis(bcg, { method: "fixed" });
  ok(!("error" in fe));
  close(fe.estimate, -0.436139, 1e-4, "FE log-OR");
  close(fe.q, 163.1649, 1e-2, "Cochran's Q (OR)");
  close(fe.i2, 92.6455, 1e-2, "I² (OR)");
  strictEqual(fe.tau2, 0);
  strictEqual(fe.df, 12);
  ok(fe.qPValue < 1e-10);
  close(fe.studies.reduce((s, x) => s + x.weightPct, 0), 100, 1e-9, "weights sum to 100%");
});

check("BCG 13-trial benchmark (log-OR): DL & REML match exact calculation", () => {
  const dl = runMetaAnalysis(bcg, { method: "dl" });
  const reml = runMetaAnalysis(bcg, { method: "reml" });
  ok(!("error" in dl) && !("error" in reml));
  close(dl.tau2, 0.366343, 1e-4, "DL tau² (OR)");
  close(dl.estimate, -0.747392, 1e-4, "DL log-OR");
  close(reml.tau2, 0.337772, 1e-4, "REML tau² (OR)");
  close(reml.estimate, -0.745178, 1e-4, "REML log-OR");
  ok(reml.predLow !== null && reml.predHigh !== null && reml.predLow < reml.ciLow && reml.predHigh > reml.ciHigh);
});

check("homogeneous studies yield tau² = 0, I² = 0, FE == DL == REML", () => {
  const hom: MetaStudy[] = [
    { name: "S1", effect: 0.5, se: 0.2 },
    { name: "S2", effect: 0.52, se: 0.25 },
    { name: "S3", effect: 0.48, se: 0.18 },
    { name: "S4", effect: 0.51, se: 0.22 },
  ];
  const fe = runMetaAnalysis(hom, { method: "fixed" });
  const dl = runMetaAnalysis(hom, { method: "dl" });
  const reml = runMetaAnalysis(hom, { method: "reml" });
  ok(!("error" in fe) && !("error" in dl) && !("error" in reml));
  strictEqual(dl.tau2, 0);
  strictEqual(reml.tau2, 0);
  strictEqual(dl.i2, 0);
  close(dl.estimate, fe.estimate, 1e-12, "DL == FE");
  close(reml.estimate, fe.estimate, 1e-12, "REML == FE");
});

check("Egger's test distinguishes asymmetric small-study bias from symmetry", () => {
  const asym: MetaStudy[] = [
    { name: "Big1", effect: 0.02, se: 0.05 },
    { name: "Big2", effect: 0.04, se: 0.06 },
    { name: "Med1", effect: 0.35, se: 0.15 },
    { name: "Med2", effect: 0.45, se: 0.18 },
    { name: "Sm1", effect: 1.1, se: 0.35 },
    { name: "Sm2", effect: 1.4, se: 0.42 },
  ];
  const sym: MetaStudy[] = [
    { name: "A", effect: -0.2, se: 0.3 },
    { name: "B", effect: 0.2, se: 0.3 },
    { name: "C", effect: -0.1, se: 0.15 },
    { name: "D", effect: 0.1, se: 0.15 },
    { name: "E", effect: 0.0, se: 0.08 },
  ];
  const rAsym = runMetaAnalysis(asym);
  const rSym = runMetaAnalysis(sym);
  ok(!("error" in rAsym) && !("error" in rSym));
  ok(rAsym.egger !== null && rAsym.egger.pValue < 0.05, `expected asymmetric p < 0.05, got ${rAsym.egger?.pValue}`);
  ok(rSym.egger !== null && rSym.egger.pValue > 0.2, `expected symmetric p > 0.2, got ${rSym.egger?.pValue}`);
});

check("buildFunnelPlotData builds inverted Y-axis and pseudo-95%/99% funnel lines", () => {
  const reml = runMetaAnalysis(bcg, { method: "reml" });
  ok(!("error" in reml));
  const funnel = buildFunnelPlotData(bcg, reml, { show99: true });
  ok(funnel.yAxisRange[0] > funnel.yAxisRange[1] && funnel.yAxisRange[1] === 0);
  strictEqual(funnel.points.length, 13);
  strictEqual(funnel.funnel95.x.length, 3);
  ok(funnel.funnel99 && funnel.funnel99.x[2]! > funnel.funnel95.x[2]!);
});

check("runMetaAnalysis refuses < 2 studies or non-positive SE", () => {
  ok("error" in runMetaAnalysis([{ name: "OnlyOne", effect: 0, se: 0.1 }]));
  ok("error" in runMetaAnalysis([
    { name: "A", effect: 0, se: 0 },
    { name: "B", effect: 1, se: 0.2 },
  ]));
});


check("sweep173 C8: funnel filters invalid studies; empty/non-finite is invalid geometry", () => {
  const funnel = buildFunnelPlotData(
    [
      { name: "ok", effect: 0.5, se: 0.1 },
      { name: "nan-se", effect: 0.5, se: Number.NaN },
      { name: "neg-se", effect: 0.5, se: -0.1 },
      { name: "inf-se", effect: 0.5, se: Infinity },
      { name: "nan-effect", effect: Number.NaN, se: 0.1 },
    ],
    { estimate: 0.5 },
  );
  strictEqual(funnel.valid, true);
  strictEqual(funnel.points.length, 1);
  deepStrictEqual(funnel.omittedStudies, ["nan-se", "neg-se", "inf-se", "nan-effect"]);
  const empty = buildFunnelPlotData([], { estimate: 0.5 });
  strictEqual(empty.valid, false);
  strictEqual(empty.funnel95.x.length, 0);
  strictEqual(buildFunnelPlotData([{ name: "a", effect: 1, se: 0.1 }], { estimate: Number.NaN }).valid, false);
});

console.log(`\n${passed}/${passed} checks passed.`);
