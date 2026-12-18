// Lane H (plane3/remainders-round12) pins — Round 1-2 remainders:
//   A. Mixed-effects Nakagawa marginal/conditional R² + residual
//      diagnostics (#140 pinned scope; hand oracle from the returned
//      coefficients + variance components, existing rows bit-identical).
//   B. Competing-risks stacked-step CIF graph (#145 pinned scope;
//      hand-oracle CIF values from #145's pin: (1,1)(2,2)(3,1)(4,0)
//      (5,2)(6,1)(7,0)(8,0) -> CIF1 0.40625, CIF2 0.28125).
//   C. Seq 324 live-results figure panel (#143 pinned scope: panel kind
//      bound to an analysis node, live re-render, freeze snapshot,
//      figure export shape, .hlx round-trip).
//   D. Seq 94 guidance verification (#140 inventory found no gap;
//      verified here, nothing invented).
//
// Run: node --import tsx tests/plane3/remainders-round12.ts
// On base (bc400c17) every section fails: A rows absent, B/C modules
// absent, D passes (it pins existing behaviour — the base-fail for the
// lane is A/B/C).

import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runAnalysis } from "../../src/stats";
import { recommendTests } from "../../src/lib/guidance";
import { setPackageRepo, startR } from "../../src/stats/webr";
import type { TableData } from "../../src/store/types";

let passed = 0;
let failed = 0;
const ok = (cond: boolean, label: string) => {
  if (cond) {
    passed++;
    console.log(`ok - ${label}`);
  } else {
    failed++;
    console.log(`FAIL - ${label}`);
  }
};
const close = (got: number | null | undefined, want: number, tol: number, label: string) =>
  ok(got != null && Math.abs(got - want) <= tol, `${label} (got ${got}, want ${want} ±${tol})`);

// ── webR setup (the tests/reference.ts pattern) ────────────────────────
const REPO_DIR = fileURLToPath(new URL("../../webr-repo/", import.meta.url));
if (existsSync(`${REPO_DIR}MANIFEST.json`)) {
  const repoServer = createServer((req, res) => {
    const path = decodeURIComponent(req.url!.split("?")[0]).replace(/^\/+/, "");
    const file = resolve(REPO_DIR, path);
    if (!path || !file.startsWith(REPO_DIR) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end(readFileSync(file));
  });
  await new Promise<void>((r) => repoServer.listen(0, "127.0.0.1", r));
  setPackageRepo(`http://127.0.0.1:${(repoServer.address() as { port: number }).port}`, { allowCdnFallback: false });
  await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));
} else {
  console.log("FAIL - webr-repo missing; mixed-effects section cannot run");
  failed++;
}

const table = (columns: string[], rows: string[][]): TableData => ({
  columns,
  rows: rows.map((row) => row.map((c) => (c === "" ? null : c))),
});

// ── A. Nakagawa R² + residual diagnostics ──────────────────────────────
const mixedBalanced = table(
  ["Title", "T0", "T1", "T2", "T3"],
  [
    ["", "9.7045", "11.5133", "12.2417", "13.8187"],
    ["", "12.5892", "13.0329", "15.6618", "16.8125"],
    ["", "8.9771", "9.9979", "11.5858", "13.3258"],
    ["", "14.2309", "16.3722", "17.4250", "19.5062"],
    ["", "16.8885", "18.9439", "19.7039", "21.1721"],
    ["", "13.6587", "15.4921", "16.7787", "18.6763"],
  ],
);
const mixedParams = {
  subjectId: "row" as const,
  randomStructure: "intercept" as const,
  fixedFactors: ["Treatment", "T"],
  subjectFactor: { name: "Treatment", levels: ["Control", "Control", "Control", "Treated", "Treated", "Treated"] },
};

const mix = await runAnalysis("mixed-effects", mixedBalanced, mixedParams);
if ("error" in mix) {
  ok(false, `A0 mixed-effects runs (error: ${mix.error})`);
} else {
  ok(true, "A0 mixed-effects runs");
  const stat = (label: string) => mix.stats.find((s) => s.label === label)?.value;
  // A1: the new rows exist beside AIC/BIC.
  for (const label of [
    "Marginal R² (Nakagawa)",
    "Conditional R² (Nakagawa)",
    "Residuals Shapiro-Wilk W",
    "Residuals Shapiro-Wilk P",
    "Residual SD",
    "Fitted-residual correlation",
  ])
    ok(stat(label) !== undefined, `A1 row present: ${label}`);
  // A2: existing rows bit-identical to base bc400c17 (recorded by probe).
  ok(stat("AIC") === 53.65583729647215, `A2 AIC bit-identical (got ${stat("AIC")})`);
  ok(stat("BIC") === 59.54610644821188, `A2 BIC bit-identical (got ${stat("BIC")})`);
  ok(stat("Log-likelihood") === -21.827918648236075, "A2 log-likelihood bit-identical");
  ok(stat("REML criterion") === 43.65583729647215, "A2 REML criterion bit-identical");
  const coef = (term: string) => mix.coefficients?.find((c) => c.term === term);
  ok(coef("Intercept")?.estimate === 10.192615833333798, "A2 intercept bit-identical");
  ok(coef("Treatment (Treated vs Control)")?.estimate === 4.965608333332901, "A2 treatment bit-identical");
  ok(coef("T")?.estimate === 1.4972116666666602, "A2 time bit-identical");
  const vc = (group: string) => mix.varianceComponents?.find((v) => v.group === group)?.variance;
  // A3: hand oracle — recompute Nakagawa variances in TS from the
  // returned coefficients and variance components over the observed
  // design (intercept, Treated dummy, tm 0..3; 6 subjects x 4 times).
  const b0 = coef("Intercept")!.estimate!;
  const b1 = coef("Treatment (Treated vs Control)")!.estimate!;
  const b2 = coef("T")!.estimate!;
  const fittedFixed: number[] = [];
  for (let s = 0; s < 6; s++) for (let tm = 0; tm < 4; tm++) fittedFixed.push(b0 + (s >= 3 ? b1 : 0) + b2 * tm);
  const meanF = fittedFixed.reduce((a, b) => a + b, 0) / fittedFixed.length;
  const vf = fittedFixed.reduce((a, b) => a + (b - meanF) ** 2, 0) / (fittedFixed.length - 1);
  const vr = vc("Subject")!;
  const ve = vc("Residual")!;
  const denom = vf + vr + ve;
  close(stat("Marginal R² (Nakagawa)"), vf / denom, 1e-9, "A3 marginal R² matches TS oracle");
  close(stat("Conditional R² (Nakagawa)"), (vf + vr) / denom, 1e-9, "A3 conditional R² matches TS oracle");
  const marg = stat("Marginal R² (Nakagawa)")!;
  const cond = stat("Conditional R² (Nakagawa)")!;
  ok(cond >= marg && marg >= 0 && cond <= 1, `A3 ordering 0 <= marginal (${marg}) <= conditional (${cond}) <= 1`);
  // A4: residual diagnostics well-formed.
  const w = stat("Residuals Shapiro-Wilk W");
  const p = stat("Residuals Shapiro-Wilk P");
  const rsd = stat("Residual SD");
  const cor = stat("Fitted-residual correlation");
  ok(w != null && w > 0 && w <= 1, `A4 Shapiro W in (0,1] (got ${w})`);
  ok(p != null && p >= 0 && p <= 1, `A4 Shapiro P in [0,1] (got ${p})`);
  ok(rsd != null && rsd > 0, `A4 residual SD positive (got ${rsd})`);
  ok(cor != null && cor >= -1 && cor <= 1, `A4 fitted-residual correlation in [-1,1] (got ${cor})`);
}

// A5: perfect-fit dataset (subject offsets + exact time trend, no
// group). REML residual variance -> 0, so conditional R² -> 1; the
// marginal must still match the TS oracle, and the diagnostics rows
// must be null-or-valid (never an error, never a crash).
const perfect = table(
  ["Title", "T0", "T1", "T2", "T3"],
  [0, 5, 10, 15, 20, 25].map((off) => ["", ...[0, 1, 2, 3].map((tm) => String(off + 3 + 2 * tm))]),
);
const perf = await runAnalysis("mixed-effects", perfect, {
  subjectId: "row" as const,
  randomStructure: "intercept" as const,
  fixedFactors: ["T"],
});
if ("error" in perf) {
  ok(false, `A5 perfect-fit runs (error: ${perf.error})`);
} else {
  const stat = (label: string) => perf.stats.find((s) => s.label === label)?.value;
  const bT = perf.coefficients?.find((c) => c.term === "T")?.estimate;
  ok(bT != null && Math.abs(bT - 2) < 1e-6, `A5 perfect-fit slope ~2 (got ${bT})`);
  const fixed: number[] = [];
  for (let s = 0; s < 6; s++) for (let tm = 0; tm < 4; tm++) fixed.push(3 + 2 * tm);
  const meanF = fixed.reduce((a, b) => a + b, 0) / fixed.length;
  const vf = fixed.reduce((a, b) => a + (b - meanF) ** 2, 0) / (fixed.length - 1);
  const vr = perf.varianceComponents?.find((v) => v.group === "Subject")?.variance ?? 0;
  const ve = perf.varianceComponents?.find((v) => v.group === "Residual")?.variance ?? 0;
  close(stat("Marginal R² (Nakagawa)"), vf / (vf + vr + ve), 1e-9, "A5 perfect-fit marginal matches oracle");
  const cond = stat("Conditional R² (Nakagawa)");
  ok(cond != null && cond > 0.999999, `A5 perfect-fit conditional R² ~1 (got ${cond})`);
  const w = stat("Residuals Shapiro-Wilk W");
  ok(w === null || w === undefined || (w > 0 && w <= 1), `A5 perfect-fit Shapiro W null-or-valid (got ${w})`);
}

// A6 (sweep 129): only the Shapiro call is guarded inside the residual
// diagnostics — it errors for n>5000 (and n<3, constant residuals), and
// one tryCatch around all four diagnostics blanked the residual SD and
// fitted-residual correlation on every large fit. String pin (a >5000-obs
// lmer fit is too heavy for this file); the A4 rows pin the values.
{
  const src = readFileSync(new URL("../../src/stats/mixed/mixed-effects.ts", import.meta.url), "utf8");
  ok(
    src.includes("sw<-tryCatch(stats::shapiro.test(rs),error=function(e)list(statistic=NA_real_,p.value=NA_real_))") &&
      src.includes("c(sd=stats::sd(rs),w=unname(sw$statistic),p=sw$p.value,cor=stats::cor(fs,rs))"),
    "A6 Shapiro guarded alone; SD/correlation computed outside it",
  );
  // A7 (sweep 129): the Auto note when pbkrtest is unavailable branches
  // on sattOk — Legacy served when the Satterthwaite columns are absent,
  // and the note must not claim Satterthwaite there.
  ok(
    src.includes("v.sattOk === 1") &&
      src.includes("Auto used the Legacy degrees of freedom — the pbkrtest package needed for Kenward-Roger is not available"),
    "A7 Auto note names Legacy when neither KR nor Satterthwaite served",
  );
}

// ── B. Competing-risks CIF lib + stacked-step graph ────────────────────
// Dynamic imports: on base these modules do not exist and the section
// fails by name instead of crashing the whole pin.
let cifLib: typeof import("../../src/lib/competing-risks-cif") | null = null;
try {
  cifLib = await import("../../src/lib/competing-risks-cif");
} catch {
  cifLib = null;
}
ok(cifLib !== null, "B0 src/lib/competing-risks-cif exists");
if (cifLib) {
  const { cumulativeIncidence } = cifLib;
  // B1: #145 hand oracle.
  const oracle = cumulativeIncidence([
    { t: 1, status: 1 }, { t: 2, status: 2 }, { t: 3, status: 1 }, { t: 4, status: 0 },
    { t: 5, status: 2 }, { t: 6, status: 1 }, { t: 7, status: 0 }, { t: 8, status: 0 },
  ]);
  ok(JSON.stringify(oracle.t) === JSON.stringify([1, 2, 3, 5, 6]), `B1 grid is event times (got ${oracle.t})`);
  ok(JSON.stringify(oracle.causes) === JSON.stringify([1, 2]), `B1 causes (got ${oracle.causes})`);
  const eqArr = (got: number[], want: number[], label: string) =>
    ok(got.length === want.length && got.every((v, i) => Math.abs(v - want[i]) < 1e-12), `${label} (got ${got})`);
  eqArr(oracle.cif[0], [0.125, 0.125, 0.25, 0.25, 0.40625], "B1 CIF1 steps");
  eqArr(oracle.cif[1], [0, 0.125, 0.125, 0.28125, 0.28125], "B1 CIF2 steps");
  // B2: ties — two causes + a censoring at the same time.
  const ties = cumulativeIncidence([
    { t: 2, status: 1 }, { t: 2, status: 2 }, { t: 2, status: 0 }, { t: 5, status: 1 }, { t: 5, status: 2 },
  ]);
  eqArr(ties.cif[0], [0.2, 0.5], "B2 tied CIF1");
  eqArr(ties.cif[1], [0.2, 0.5], "B2 tied CIF2");
  // B3: single cause reduces to 1 - KM survival.
  const single = cumulativeIncidence([
    { t: 1, status: 1 }, { t: 2, status: 0 }, { t: 3, status: 1 }, { t: 4, status: 1 }, { t: 6, status: 0 },
  ]);
  // KM: t1 S=4/5=.8; t3 risk3 S=.8*2/3; t4 risk2 S=...*.5 = .8*(2/3)*(1/2)=.2666; CIF1=1-S.
  close(single.cif[0].at(-1), 1 - 0.8 * (2 / 3) * (1 / 2), 1e-12, "B3 single-cause CIF = 1-KM");
  // B4: edges loud in the lib, quiet (zeros) for all-censored.
  const throws = (fn: () => unknown, re: RegExp) => {
    try {
      fn();
      return false;
    } catch (e) {
      return re.test(e instanceof Error ? e.message : String(e));
    }
  };
  ok(throws(() => cumulativeIncidence([{ t: 1, status: -1 }]), /status/i), "B4 negative status names status");
  ok(throws(() => cumulativeIncidence([{ t: 1, status: 1.5 }]), /status/i), "B4 fractional status names status");
  ok(throws(() => cumulativeIncidence([{ t: 0, status: 1 }]), /time/i), "B4 zero time names time");
  ok(throws(() => cumulativeIncidence([]), /observation/i), "B4 empty observations named");
  const allCens = cumulativeIncidence([{ t: 1, status: 0 }, { t: 2, status: 0 }]);
  ok(allCens.causes.length === 0 && allCens.t.length === 0, "B4 all-censored -> no causes, no grid");
}

let graphMod: typeof import("../../src/views/graphs/competing-risks-cif") | null = null;
try {
  graphMod = await import("../../src/views/graphs/competing-risks-cif");
} catch {
  graphMod = null;
}
ok(graphMod !== null, "B5 src/views/graphs/competing-risks-cif exists");

const graphsIndex = await import("../../src/views/graphs");
ok((graphsIndex.GRAPHS as Record<string, unknown>)["competing-risks-cif"] !== undefined, "B6 graph registered in GRAPHS");
ok(
  graphsIndex.graphOptions("multiple").some((o) => o.value === "competing-risks-cif"),
  "B6 offered for Multiple Variables tables",
);
ok(graphsIndex.graphGlyph("competing-risks-cif") === "lines", "B6 glyph is lines");
// Counts corrected at sweep-129 integration: registry and README
// both stood at 66 (61 standard + 5 FlowJo) on base c122cf5d; the
// 63 / 60-55 expectations were stale on base too (identical lines).
// Seq 939 (2.8.0) adds Venn + UpSet to the standard pickers: 68
// total (63 standard + 5 FlowJo). Round 30 adds Radar: 69 total
// (64 standard + 5 FlowJo).
ok(Object.keys(graphsIndex.GRAPHS).length === 69, `B6 registry count 69 (got ${Object.keys(graphsIndex.GRAPHS).length})`);
const readme = readFileSync(fileURLToPath(new URL("../../README.md", import.meta.url)), "utf8");
ok(
  readme.includes("**69 graph types** (64 in the standard pickers, plus 5 opt-in FlowJo types)"),
  "B6 README count 69/64 updated",
);

if (graphMod && cifLib) {
  const { readTable } = await import("../../src/lib/dataset");
  const { newGraphOptions } = graphsIndex;
  const mv = table(
    ["Title", "Time", "Outcome", "Arm"],
    [
      ["s1", "1", "1", "A"], ["s2", "2", "2", "A"], ["s3", "3", "1", "A"], ["s4", "4", "0", "A"],
      ["s5", "5", "2", "A"], ["s6", "6", "1", "A"], ["s7", "7", "0", "A"], ["s8", "8", "0", "A"],
      ["s9", "1", "2", "B"], ["s10", "2", "1", "B"], ["s11", "5", "1", "B"],
    ],
  );
  const dataset = readTable(mv);
  // B7: deriver — explicit picks, complete cases, cox-style columns.
  const cols = graphMod.competingRisksColumns(dataset, { time: "Time", status: "Outcome" });
  ok(cols !== null && cols.map((c) => c.name).join("|") === "Time|All subjects", `B7 deriver single group (got ${cols?.map((c) => c.name)})`);
  const colsG = graphMod.competingRisksColumns(dataset, { time: "Time", status: "Outcome", groupBy: "Arm" });
  ok(
    colsG !== null && colsG.map((c) => c.name).join("|") === "Time|Arm = A|Arm = B",
    `B7 deriver groups (got ${colsG?.map((c) => c.name)})`,
  );
  ok(graphMod.competingRisksColumns(dataset, { time: "Nope", status: "Outcome" }) === null, "B7 missing time pick -> null");
  ok(graphMod.competingRisksColumns(dataset, { time: "Arm", status: "Outcome" }) === null, "B7 non-numeric time pick -> null");
  ok(graphMod.competingRisksColumns(dataset, { time: "Time", status: "Time" }) === null, "B7 time-as-status pick -> null");
  ok(
    graphMod.competingRisksColumns(dataset, { time: "Time", status: "Outcome", groupBy: "Outcome" }) === null,
    "B7 group-by-status pick -> null",
  );
  // B8: stacked traces for the oracle subjects (single group, A rows only
  // in cols context would mix B; use the deriver columns over all 11
  // rows and check stack invariants + totals from the lib).
  const paint = {
    color: (_n: string, i: number) => ["#111", "#222", "#333"][i % 3],
    line: (_n: string, _i: number) => ({ color: "#111", width: 2 }),
  } as never;
  const fig = graphMod.competingRisksCif.build(cols!, newGraphOptions("competing-risks-cif"), paint);
  const traces = fig.data as Array<Record<string, unknown>>;
  ok(traces.length === 2, `B8 single-group stack has one trace per cause (got ${traces.length})`);
  ok(traces.every((t) => t.stackgroup === "competing-risks"), "B8 traces share the stackgroup");
  ok(
    traces.every((t) => (t.line as Record<string, unknown>)?.shape === "hv"),
    "B8 step shape hv",
  );
  // Totals: stack top at the last grid time = sum of final CIFs from lib.
  const libAll = cifLib.cumulativeIncidence([
    { t: 1, status: 1 }, { t: 2, status: 2 }, { t: 3, status: 1 }, { t: 4, status: 0 },
    { t: 5, status: 2 }, { t: 6, status: 1 }, { t: 7, status: 0 }, { t: 8, status: 0 },
    { t: 1, status: 2 }, { t: 2, status: 1 }, { t: 5, status: 1 },
  ]);
  const wantTotal = libAll.cif[0].at(-1)! + libAll.cif[1].at(-1)!;
  const top = traces.reduce((acc, t) => acc + ((t.y as number[]).at(-1) ?? 0), 0);
  close(top, wantTotal, 1e-12, "B8 stack top equals summed final CIFs");
  // B9: two groups -> one subplot row per group, disjoint y domains.
  const figG = graphMod.competingRisksCif.build(colsG!, newGraphOptions("competing-risks-cif"), paint);
  const tracesG = figG.data as Array<Record<string, unknown>>;
  ok(tracesG.length === 4, `B9 two-group stack traces (got ${tracesG.length})`);
  const axes = new Set(tracesG.map((t) => t.yaxis));
  ok(axes.size === 2, `B9 groups draw on separate y axes (got ${[...axes]})`);
  const layout = figG.layout as Record<string, Record<string, unknown>>;
  const dom0 = layout.yaxis?.domain as number[];
  const dom1 = layout.yaxis2?.domain as number[];
  ok(!!dom0 && !!dom1 && (dom0[1] <= dom1[0] || dom1[1] <= dom0[0]), "B9 group domains disjoint");
  // B10: series names for paint/legend sizing.
  const series1 = graphsIndex.graphSeriesDataset("competing-risks-cif", readTable(mv), "multiple", newGraphOptions("competing-risks-cif"));
  ok(series1.length === 2, `B10 single-group series are the causes (got ${series1})`);
}

// ── C. Seq 324 live-results figure panel ───────────────────────────────
let resultsPanel: typeof import("../../src/views/figures/results-panel") | null = null;
try {
  resultsPanel = await import("../../src/views/figures/results-panel");
} catch {
  resultsPanel = null;
}
ok(resultsPanel !== null, "C0 src/views/figures/results-panel exists");
if (resultsPanel) {
  const fixture = {
    testType: "t-test",
    subtitle: "Welch's t test",
    stats: [
      { label: "Mean difference", value: 1.5 },
      { label: "P value", value: 0.031 },
    ],
    groups: [],
    notes: "fixture",
  } as never;
  const tbl = resultsPanel.resultsPanelTable(fixture);
  ok(tbl.header.join("|") === "Statistic|Value", `C1 table header (got ${tbl.header})`);
  ok(tbl.rows[0][0] === "Mean difference", `C1 first row label (got ${tbl.rows[0]})`);
  ok(tbl.rows.length === 2, `C1 one row per stat (got ${tbl.rows.length})`);
  // C2: live vs frozen resolution.
  const panel = { graphId: "", kind: "results", analysisId: "a1", label: "A", title: "", row: 0, col: 0, rowSpan: 1, colSpan: 1 } as never;
  const live = resultsPanel.resultsPanelResult(panel, {} as never, { a1: { id: "a1", type: "analysis", cachedResult: fixture } } as never);
  ok(live === (fixture as unknown), "C2 unfrozen panel resolves the live cached result");
  const frozenFig = { frozen: true, frozenResultsByAnalysis: { a1: { stats: [{ label: "Frozen", value: 9 }] } } } as never;
  const frozen = resultsPanel.resultsPanelResult(panel, frozenFig, { a1: { id: "a1", type: "analysis", cachedResult: fixture } } as never);
  ok(frozen?.stats?.[0]?.label === "Frozen", "C2 frozen figure resolves its snapshot, not the live result");
  const missing = resultsPanel.resultsPanelResult(panel, {} as never, {} as never);
  ok(missing === undefined, "C2 missing analysis resolves undefined (placeholder)");
  // C3: export figure is a Plotly table over the same cells.
  const fig = resultsPanel.resultsPanelFigure(fixture, { width: 400, height: 300 });
  const trace = (fig.data as Array<Record<string, unknown>>)[0];
  ok(trace?.type === "table", "C3 export figure is a table trace");
  const cells = trace?.cells as { values: string[][] };
  const headerVals = (trace?.header as { values?: string[] } | undefined)?.values;
  ok(headerVals?.join("|") === "Statistic|Value", "C3 export header matches editor table");
  ok(cells?.values?.[0]?.[0] === "Mean difference", "C3 export first cell matches editor table");
  // C4: .hlx round-trip (serializeProjectFile -> parseProjectText).
  const { serializeProjectFile, parseProjectText } = await import("../../src/lib/project-file");
  const figureNode = {
    id: "fig1",
    type: "figure",
    name: "Figure 1",
    panels: [
      { graphId: "", kind: "results", analysisId: "a1", analysisName: "Welch's t test", label: "A", title: "", row: 0, col: 0, rowSpan: 1, colSpan: 1 },
    ],
    grid: { rows: 1, cols: 1 },
    frozen: true,
    frozenResultsByAnalysis: { a1: fixture },
  };
  const tableNode = {
    id: "t1",
    type: "table",
    name: "T",
    tableType: "column",
    data: { columns: ["Title", "A"], rows: [["r1", "1"], ["r2", "2"]] },
  };
  const text = serializeProjectFile({
    nodes: { t1: tableNode, fig1: figureNode, a1: { id: "a1", type: "analysis", name: "Welch's t test", parentId: "t1", cachedResult: fixture } },
    rootOrder: ["t1", "fig1"],
    childOrder: { t1: ["a1"] },
    projectName: "pin",
  } as never);
  const parsed = parseProjectText(text);
  type FigBack = {
    panels?: Array<{ kind?: string; analysisId?: string }>;
    frozenResultsByAnalysis?: Record<string, { stats?: Array<{ label: string }> }>;
  };
  const back = ("error" in parsed ? undefined : parsed.project.nodes["fig1"]) as unknown as FigBack | undefined;
  ok(back?.panels?.[0]?.kind === "results", `C4 panel kind survives .hlx (got ${back?.panels?.[0]?.kind})`);
  ok(back?.panels?.[0]?.analysisId === "a1", "C4 panel analysisId survives .hlx");
  ok(back?.frozenResultsByAnalysis?.a1?.stats?.[0]?.label === "Mean difference", "C4 frozen snapshot survives .hlx");
  // C5: old-shape panel (kind absent) still reads as a graph panel.
  const legacy = serializeProjectFile({
    nodes: { t1: tableNode, fig2: { id: "fig2", type: "figure", name: "F", panels: [{ graphId: "g1", label: "A", title: "", row: 0, col: 0, rowSpan: 1, colSpan: 1 }], grid: { rows: 1, cols: 1 } } },
    rootOrder: ["t1", "fig2"],
    childOrder: {},
    projectName: "pin",
  } as never);
  const legacyParsed = parseProjectText(legacy);
  const back2 = ("error" in legacyParsed ? undefined : legacyParsed.project.nodes["fig2"]) as unknown as FigBack | undefined;
  ok(back2?.panels?.[0]?.kind === undefined || back2?.panels?.[0]?.kind === "graph", "C5 legacy panel reads as graph kind");
}

// ── D. Seq 94 guidance verification (no remainder built) ───────────────
const recs = recommendTests({ goal: "compare", groups: 2, outcome: "continuous", design: "independent", distribution: "gaussian" });
ok(recs.some((r) => r.analysis === "compare-two-groups"), `D1 two-group gaussian compare recommends compare-two-groups (got ${recs.map((r) => r.analysis)})`);
const recsCat = recommendTests({ goal: "compare", groups: 2, outcome: "categorical", design: "independent" });
ok(!recsCat.some((r) => (r.analysis as string) === "t-test" || (r.analysis as string) === "welch-t-test"), "D1 categorical outcome never gets a means test");
for (const goal of ["compare", "associate", "predict", "survival", "curve", "reduce"] as const) {
  const r = recommendTests({ goal });
  ok(r.length > 0, `D2 goal ${goal} recommends something`);
}
// Distribution deliberately recommends nothing until groups is answered
// (guidance.ts:567) — pin that contract instead of inventing a gap.
ok(recommendTests({ goal: "distribution" }).length === 0, "D2 distribution waits for the groups answer");
ok(recommendTests({ goal: "distribution", groups: 1 }).length > 0, "D2 distribution with groups=1 recommends something");

console.log(`\nremainders-round12: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

