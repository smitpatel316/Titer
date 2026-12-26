/// <reference types="node" />
// S2-5 regression tests: Meta-Analysis (FE, DL, REML, Egger) & Funnel plot.
// Benchmark: Colditz et al. (1994) BCG vaccine 13-trial dataset (metafor::dat.bcg).
// Run: node --import tsx tests/meta-analysis.ts
import { deepStrictEqual, ok, strictEqual, throws } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PARAM_CHOICES } from "../src/lib/param-choices";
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

// ── Sweep 173 pins ──────────────────────────────────────────────────

check("sweep173 A4: REML tau2 > 0 even when Q <= df with unequal variances", () => {
  const studies: MetaStudy[] = [
    { name: "Precise", effect: 0, se: 0.1 },
    { name: "B", effect: 0.9, se: 1 },
    { name: "C", effect: 0.9, se: 1 },
  ];
  const reml = runMetaAnalysis(studies, { method: "reml" });
  ok(!("error" in reml));
  close(reml.q, 1.588235294117647, 1e-9, "Q < df");
  ok(reml.q < reml.df);
  close(reml.tau2, 0.05320207938983897, 1e-9, "REML tau2 > 0 despite Q <= df");
});

check("sweep173 A4: 1e6-rescaled BCG REML is the rescaled REML, not DL", () => {
  const scaled = bcgRr.map((s) => ({ name: s.name, effect: s.effect * 1e6, se: s.se * 1e6 }));
  const reml = runMetaAnalysis(scaled, { method: "reml" });
  const dl = runMetaAnalysis(scaled, { method: "dl" });
  ok(!("error" in reml) && !("error" in dl));
  close(reml.tau2 / 1e12, 0.313243, 1e-4, "rescaled REML tau2");
  close(reml.estimate / 1e6, -0.714532, 1e-4, "rescaled REML estimate");
  ok(Math.abs(reml.tau2 - dl.tau2) / 1e12 > 0.001, "REML must not collapse to DL under rescaling");
});

check("sweep173 A5: REML I2/H2 are tau2-based (metafor), fixed stays Q-based", () => {
  const reml = runMetaAnalysis(bcgRr, { method: "reml" });
  const fe = runMetaAnalysis(bcgRr, { method: "fixed" });
  ok(!("error" in reml) && !("error" in fe));
  close(reml.i2, 92.2214, 1e-2, "REML I2 (tau2/(tau2+s2))");
  close(reml.h2, 12.8557, 1e-2, "REML H2 = 1/(1-I2)");
  close(fe.i2, 92.1173, 1e-2, "FE I2 (Q-based)");
  close(fe.h2, fe.q / fe.df, 1e-9, "FE H2 = Q/df");
});

check("sweep173 A6: alpha validation, extreme SEs, Egger perfect fit, 2x2 validation", () => {
  ok("error" in runMetaAnalysis(bcgRr, { alpha: 0 }));
  ok("error" in runMetaAnalysis(bcgRr, { alpha: 1 }));
  ok("error" in runMetaAnalysis(bcgRr, { alpha: Number.NaN }));
  ok("error" in runMetaAnalysis(bcgRr, { alpha: -0.05 }));
  // Extreme SE magnitudes pool without NaN.
  for (const se of [1e-200, 1e200]) {
    const res = runMetaAnalysis(
      [
        { name: "A", effect: 0, se },
        { name: "B", effect: se, se },
        { name: "C", effect: 2 * se, se },
      ],
      { method: "reml" },
    );
    ok(!("error" in res), `se=${se}`);
    ok(Number.isFinite(res.estimate) && Number.isFinite(res.se) && Number.isFinite(res.z));
    close(res.estimate / se, 1, 1e-9, `estimate at se=${se}`);
  }
  // Egger perfect fit with nonzero intercept: t = +Inf, P = 0.
  const perfect = runMetaAnalysis([
    { name: "A", effect: 1.2, se: 0.1 },
    { name: "B", effect: 1.4, se: 0.2 },
    { name: "C", effect: 2.0, se: 0.5 },
  ]);
  ok(!("error" in perfect));
  ok(perfect.egger !== null);
  close(perfect.egger!.intercept, 2, 1e-9, "Egger intercept (perfect fit)");
  ok(perfect.egger!.t === Infinity || perfect.egger!.t > 1e6, `Egger t=${perfect.egger!.t}`);
  ok(perfect.egger!.pValue < 1e-6, `Egger p=${perfect.egger!.pValue}`);
  // 2x2 converters refuse impossible counts.
  const bad = (patch: Partial<Binary2x2Study>): Binary2x2Study[] => [
    { name: "X", eventsTreat: 1, nTreat: 10, eventsCtrl: 1, nCtrl: 10, ...patch },
  ];
  throws(() => binary2x2ToLogOr(bad({ eventsTreat: 11 })));
  throws(() => binary2x2ToLogRr(bad({ nTreat: 0, eventsTreat: 0 })));
  throws(() => binary2x2ToLogOr(bad({ eventsCtrl: -1 })));
  throws(() => binary2x2ToLogRr(bad({ eventsTreat: 1.5 })));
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

check("CR563: uninformative study does not stop REML; Egger zero; disparate SEs refuse; H2 finite", () => {
  const r = runMetaAnalysis(
    [2, 4, 0, 2].map((effect, i) => ({ name: String(i), effect, se: [0.1, 1, 1, 1e7][i]! })),
    { method: "reml" },
  );
  ok(!("error" in r));
  ok(r.tau2 > 2.4, `REML tau2 converged past first step, got ${r.tau2}`);
  const e = runMetaAnalysis(
    [0.1, 0.1, 0.1].map((effect, i) => ({ name: String(i), effect, se: [0.6, 1, 1.5][i]! })),
    { method: "reml" },
  );
  ok(!("error" in e));
  strictEqual(e.egger?.t, 0, "numerical-zero Egger intercept is t=0");
  ok("error" in runMetaAnalysis(
    [0, 0, 0].map((effect, i) => ({ name: String(i), effect, se: [1e-100, 1e60, 1e60][i]! })),
    { method: "fixed" },
  ));
  const h = runMetaAnalysis(
    [-1e10, 1e10].map((effect, i) => ({ name: String(i), effect, se: 1 })),
    { method: "dl" },
  );
  ok(!("error" in h));
  ok(Number.isFinite(h.h2) && h.h2 > 1e19, `H2 finite, got ${h.h2}`);
});

check("agent-facing schema enums are narrowed per analysis (sweep 176 D8)", () => {
  const schema = JSON.parse(readFileSync("src-tauri/src/analysis-params-schema.json", "utf8")) as Record<
    string,
    { params: { name: string; enum?: string[] }[] }
  >;
  const enumOf = (type: string, name: string) =>
    schema[type]?.params.find((p) => p.name === name)?.enum;
  deepStrictEqual(enumOf("meta-analysis", "method"), ["fixed", "dl", "reml"]);
  deepStrictEqual(PARAM_CHOICES["meta-analysis"]?.method, ["fixed", "dl", "reml"]);
  // The other new analyses' enums stay inside what their runners accept.
  deepStrictEqual(enumOf("nca-pk", "aucMethod"), ["linear-up-log-down", "linear"]);
  deepStrictEqual(enumOf("drug-synergy", "responseType"), ["inhibition", "viability"]);
  // Cross-family method values stay narrowed everywhere else too.
  deepStrictEqual(enumOf("correlation", "method"), ["pearson", "spearman", "kendall"]);
  deepStrictEqual(enumOf("spline-lowess", "method"), ["spline", "lowess"]);
  deepStrictEqual(enumOf("outliers", "method"), ["rout", "grubbs"]);
});

console.log(`\n${passed}/${passed} checks passed.`);
