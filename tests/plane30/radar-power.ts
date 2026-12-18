/// <reference types="node" />
// Pins for Round 30 lane C: radar (spider) charts + the sample-size/power
// calculator's edge behaviour.
//
// Radar values below are hand-derived from the fixtures (per-row means of
// the replicates, computed by hand in the fixture comment). Power
// known-answers are analytic normal-theory values derived in the comments
// from embedded z constants (independent of the engine's noncentral-CDF
// bisection the R `pwr` pins in tests/sample-size-power.ts exercise) —
// plus the refusal edges (zero/negative/huge/non-finite) that file does
// not pin. Run: `node --import tsx tests/plane30/radar-power.ts`
import { ok, strictEqual, throws } from "node:assert/strict";
import { readTable } from "../../src/lib/dataset";
import type { ProjectNode, TableData } from "../../src/store/types";
import {
  GRAPHS,
  graphGlyph,
  graphOptions,
  graphHasValueAxis,
  newGraphOptions,
  type GraphFigure,
} from "../../src/views/graphs";
import { buildBaseFigure } from "../../src/views/graphs/graph-figure";
import { paintOf } from "../../src/views/graphs/plot-helpers";
import { parseProjectFile, serializeProjectFile } from "../../src/lib/project-file";
import { centralChiSquareCdf, lgamma, noncentralChiSquareCdf, noncentralFCdf } from "../../src/stats/distributions";
import {
  SAMPLE_SIZE_TESTS,
  solveSampleSizePower,
  validateSampleSizeParams,
  type SampleSizeParams,
} from "../../src/stats/sample-size-power";

const queue: [string, () => void | Promise<void>][] = [];
const check = (name: string, fn: () => void | Promise<void>) => queue.push([name, fn]);
const close = (actual: number, expected: number, tol: number, what: string) =>
  ok(Math.abs(actual - expected) <= tol, `${what}: got ${actual}, want ${expected} ±${tol}`);

// ── Radar fixtures ─────────────────────────────────────────────────────────
// Grouped: rows are the axes, groups are the polygons. Per-row means by hand:
//   Control (Y1+Y2)/2 = [(2+4)/2, (4+6)/2, (3+5)/2, (5+7)/2] = [3, 5, 4, 6]
//   Drug    (Y1+Y2)/2 = [(6+8)/2, (2+4)/2, (8+6)/2, (4+6)/2] = [7, 3, 7, 5]
const grouped = (rows: string[][]): TableData => ({
  columns: ["Title", "Control:Y1", "Control:Y2", "Drug:Y1", "Drug:Y2"],
  rows,
  groups: 2,
  replicates: 2,
});
const mainGrouped = grouped([
  ["Speed", "2", "4", "6", "8"],
  ["Strength", "4", "6", "2", "4"],
  ["Endurance", "3", "5", "8", "6"],
  ["Flexibility", "5", "7", "4", "6"],
]);
const figOf = (data: TableData, tableType: "grouped" | "parts-of-whole", patch = {}) => {
  const ds = readTable(data);
  const options = { ...newGraphOptions("radar"), ...patch };
  const fig: GraphFigure = GRAPHS.radar.build(
    ds.numeric,
    options,
    paintOf(options, 4),
    ds.titles,
    ds.summary,
    tableType,
  );
  return { fig, options };
};
type Trace = Record<string, unknown>;
const tracesOf = (fig: GraphFigure) => fig.data as Trace[];
const notesOf = (fig: GraphFigure) =>
  ((fig.layout.annotations as Record<string, unknown>[]) ?? []).map((a) => String(a.text ?? "")).join(" | ");
const polarOf = (fig: GraphFigure) => fig.layout.polar as Record<string, Record<string, unknown>>;

check("radar build: one closed scatterpolar polygon per group, angles at the row titles", () => {
  const { fig } = figOf(mainGrouped, "grouped");
  const traces = tracesOf(fig);
  strictEqual(traces.length, 2, "two group polygons");
  for (const t of traces) {
    strictEqual(t.type, "scatterpolar");
    strictEqual(t.fill, "toself", "polygon is filled");
    const r = t.r as number[];
    const theta = t.theta as number[];
    strictEqual(r.length, 5, "closed loop: 4 axes + repeat");
    strictEqual(r[4], r[0], "loop closes on the first axis");
    strictEqual(theta[4], theta[0], "loop closes angularly");
    strictEqual(t.mode, "lines+markers");
  }
  strictEqual(traces[0]!.name, "Control");
  strictEqual(traces[1]!.name, "Drug");
  // Hand-derived per-row means (fixture comment above).
  strictEqual((traces[0]!.r as number[]).slice(0, 4).join(","), "3,5,4,6", "Control means");
  strictEqual((traces[1]!.r as number[]).slice(0, 4).join(","), "7,3,7,5", "Drug means");
  strictEqual((traces[0]!.theta as number[]).join(","), "0,90,180,270,0", "axes at quarter turns");
  const polar = polarOf(fig);
  strictEqual(
    (polar.domain!.x as number[]).join(","),
    "0.1,0.9",
    "polar domain inset so axis labels stay in the figure",
  );
  const angular = polar.angularaxis!;
  strictEqual((angular.tickvals as number[]).join(","), "0,90,180,270");
  strictEqual(
    (angular.ticktext as string[]).join(","),
    "Speed,Strength,Endurance,Flexibility",
    "axis labels are the row titles",
  );
  strictEqual(angular.rotation, 90, "first axis points up");
  // Radial range starts at zero and pads the largest drawn value (7) by 5%.
  const radial = polar.radialaxis!;
  strictEqual((radial.range as number[])[0], 0);
  close((radial.range as number[])[1]!, 7 * 1.05, 1e-12, "radial max pads the data max");
  ok(!notesOf(fig).includes("not drawn"), "clean data draws without an omission note");
});

check("radar build: median centres agree on symmetric replicate pairs", () => {
  // Two replicates per cell: the median is their mean, so the median-centred
  // radar carries the same hand-derived means as the mean-centred one.
  const { fig } = figOf(mainGrouped, "grouped", { center: "median" });
  strictEqual((tracesOf(fig)[1]!.r as number[]).slice(0, 4).join(","), "7,3,7,5", "Drug medians");
});

check("radar build: a negative centre omits its series loudly, never silently mirrors it", () => {
  // Drug Flexibility replicates are -2 and -4 → mean -3. A negative radius
  // in polar coordinates plots on the opposite axis in Plotly, so the
  // series must be omitted and named, not drawn wrong.
  const bad = grouped([
    ["Speed", "2", "4", "6", "8"],
    ["Strength", "4", "6", "2", "4"],
    ["Endurance", "3", "5", "8", "6"],
    ["Flexibility", "5", "7", "-2", "-4"],
  ]);
  const { fig } = figOf(bad, "grouped");
  const traces = tracesOf(fig);
  strictEqual(traces.length, 1, "only Control is drawn");
  strictEqual(traces[0]!.name, "Control");
  const notes = notesOf(fig);
  ok(notes.includes("Drug"), `note names the omitted series: ${notes}`);
  ok(notes.includes("Flexibility"), "note names the offending axis");
  ok(notes.includes("-3"), "note gives the offending value");
  ok(/negative/i.test(notes), "note says why");
});

check("radar build: a missing centre omits its series and names the missing axis", () => {
  const sparse = grouped([
    ["Speed", "2", "4", "6", "8"],
    ["Strength", "4", "6", "2", "4"],
    ["Endurance", "3", "5", "", ""],
    ["Flexibility", "5", "7", "4", "6"],
  ]);
  const { fig } = figOf(sparse, "grouped");
  strictEqual(tracesOf(fig).length, 1, "Drug has no value at Endurance, so no Drug polygon");
  const notes = notesOf(fig);
  ok(notes.includes("Drug") && notes.includes("Endurance"), `note names series and axis: ${notes}`);
});

check("radar build: fewer than three axes draws nothing and says so", () => {
  const thin = grouped([
    ["Speed", "2", "4", "6", "8"],
    ["Strength", "4", "6", "2", "4"],
  ]);
  const { fig } = figOf(thin, "grouped");
  strictEqual(tracesOf(fig).length, 0, "a two-axis radar is a line, not a polygon");
  ok(/at least three/i.test(notesOf(fig)), `note explains: ${notesOf(fig)}`);
});

check("radar build: an all-zero series still draws (a point at the centre), range falls back to 1", () => {
  const zeros = grouped([
    ["Speed", "0", "0", "6", "8"],
    ["Strength", "0", "0", "2", "4"],
    ["Endurance", "0", "0", "8", "6"],
    ["Flexibility", "0", "0", "4", "6"],
  ]);
  const { fig } = figOf(zeros, "grouped");
  const traces = tracesOf(fig);
  strictEqual(traces.length, 2, "both series drawn");
  strictEqual((traces[0]!.r as number[]).join(","), "0,0,0,0,0", "Control sits at the centre");
  close((polarOf(fig).radialaxis!.range as number[])[1]!, 7 * 1.05, 1e-12, "range still pads Drug's max");
});

check("radar build: Parts-of-Whole reads datasets as polygons across the row categories", () => {
  const pow: TableData = {
    columns: ["Title", "Pre", "Post"],
    rows: [
      ["A", "1", "4"],
      ["B", "2", "3"],
      ["C", "3", "2"],
      ["D", "4", "1"],
    ],
  };
  const { fig } = figOf(pow, "parts-of-whole");
  const traces = tracesOf(fig);
  strictEqual(traces.map((t) => t.name).join(","), "Pre,Post", "one polygon per data set");
  strictEqual((traces[0]!.r as number[]).join(","), "1,2,3,4,1");
  strictEqual((traces[1]!.r as number[]).join(","), "4,3,2,1,4");
  strictEqual((polarOf(fig).angularaxis!.ticktext as string[]).join(","), "A,B,C,D");
});

check("radar build: a summary-format grouped table plots its stored Means", () => {
  const summary: TableData = {
    columns: ["Title", "Control:Mean", "Control:SD", "Drug:Mean", "Drug:SD"],
    rows: [
      ["Speed", "3", "1", "7", "1"],
      ["Strength", "5", "1", "3", "1"],
      ["Endurance", "4", "1", "7", "1"],
      ["Flexibility", "6", "1", "5", "1"],
    ],
    groups: 2,
    summaryFormat: "mean-sd",
  };
  const { fig } = figOf(summary, "grouped");
  strictEqual((tracesOf(fig)[0]!.r as number[]).join(","), "3,5,4,6,3", "Control stored Means");
  strictEqual((tracesOf(fig)[1]!.r as number[]).join(","), "7,3,7,5,7", "Drug stored Means");
});

check("radar registration: label, axis-less family, glyph, pickers, summary pickers", () => {
  strictEqual(GRAPHS.radar.label, "Radar");
  strictEqual(GRAPHS.radar.family, "radar");
  strictEqual(
    graphHasValueAxis("radar", newGraphOptions("radar")),
    false,
    "no cartesian value axis (no reference lines)",
  );
  strictEqual(graphGlyph("radar"), "lines");
  ok(
    graphOptions("grouped").some((o) => o.value === "radar"),
    "grouped tables offer Radar",
  );
  ok(
    graphOptions("parts-of-whole").some((o) => o.value === "radar"),
    "Parts-of-Whole tables offer Radar",
  );
  ok(
    graphOptions("grouped", "sd").some((o) => o.value === "radar"),
    "summary grouped tables offer Radar",
  );
  strictEqual(
    graphOptions("column").some((o) => o.value === "radar"),
    false,
    "Column tables do not (rows are replicates, not axes)",
  );
  strictEqual(
    graphOptions("multiple").some((o) => o.value === "radar"),
    false,
    "Multiple Variables tables do not in this slice",
  );
  ok(newGraphOptions("radar").fill < 1, "new polygons start translucent so overlaps read");
  // The legend auto-shows with more than one polygon (the toggle still wins):
  const two = figOf(mainGrouped, "grouped").fig;
  strictEqual(two.layout.showlegend, true, "two polygons: legend on by default");
  const one = figOf(mainGrouped, "grouped", { showLegend: false }).fig;
  strictEqual(one.layout.showlegend, false, "the user's hide wins");
  const solo = {
    columns: ["Title", "Control:Y1"],
    rows: [
      ["Speed", "3"],
      ["Strength", "5"],
      ["Endurance", "4"],
      ["Flexibility", "6"],
    ],
    groups: 1,
    replicates: 1,
  } as TableData;
  strictEqual(figOf(solo, "grouped").fig.layout.showlegend, false, "one polygon: no legend by default");
});

check("radar figure path: the shared headless builders carry the polar traces (the export path)", async () => {
  const nodes: Record<string, ProjectNode> = {
    t1: { id: "t1", type: "table", name: "Profiles", parentId: null, tableType: "grouped", data: mainGrouped },
    g1: { id: "g1", type: "graph", name: "Radar", parentId: "t1", graphType: "radar" },
  };
  const base = buildBaseFigure(nodes.g1, nodes);
  ok(base, "base figure builds headlessly");
  strictEqual(tracesOf(base!).filter((t) => t.type === "scatterpolar").length, 2, "export draws both polygons");
  ok(JSON.stringify(base!.layout).includes("Speed"), "export layout carries the axis labels");
});

check("radar project file: a saved radar graph reopens as radar", () => {
  const payload = {
    nodes: {
      t1: { id: "t1", type: "table", name: "Profiles", parentId: null, tableType: "grouped", data: mainGrouped },
      g1: { id: "g1", type: "graph", name: "Radar", parentId: "t1", graphType: "radar" },
    },
    rootOrder: ["t1"],
    childOrder: { t1: ["g1"] },
    activeNodeId: "g1",
  } as unknown as Parameters<typeof serializeProjectFile>[0];
  const read = parseProjectFile(JSON.parse(serializeProjectFile(payload)) as never);
  if ("error" in read) throw new Error(read.error);
  strictEqual(read.project.nodes.g1!.graphType, "radar", "the type survives a save/reload");
});

// ── Power/sample-size: present-pin + analytic known answers + refusals ────
// z constants (standard normal quantiles, embedded to full precision):
//   Phi^-1(0.975) = 1.959963984540054   Phi^-1(0.80) = 0.8416212335729143
const Z975 = 1.959963984540054;
const Z80 = 0.8416212335729143;
const solve = (params: SampleSizeParams) => solveSampleSizePower(validateSampleSizeParams(params));

check("power present-pin: the nine-test registry covers t / ANOVA / proportions", () => {
  strictEqual(
    SAMPLE_SIZE_TESTS.join(","),
    "one-sample-t,two-sample-t,welch-t,paired-t,one-way-anova,pearson-correlation,one-proportion,two-proportions,chi-square",
  );
});

check("power known-answer: one-proportion arcsine n from the hand-derived normal formula", () => {
  // Derivation (Cohen's arcsine h, normal approximation — the engine's own
  // method for one proportion): h = 0.5, alpha = 0.05 two-sided, power 0.8.
  //   n = ((z_{1-alpha/2} + z_{power}) / h)^2 = ((1.959964 + 0.841621)/0.5)^2
  //     = (5.603170)^2 = 31.3955 (per the embedded constants below).
  const expected = ((Z975 + Z80) / 0.5) ** 2;
  const r = solve({ test: "one-proportion", solveFor: "n", effect: 0.5, power: 0.8, alpha: 0.05 });
  close(r.n, expected, 0.005, "arcsine one-proportion n");
  strictEqual(r.nRounded, 32, "rounded up to whole subjects");
});

check("power known-answer: two-proportion n from p0/p1 via the arcsine formula", () => {
  // p0 = 0.50, p1 = 0.65: h = 2*asin(sqrt(0.65)) - 2*asin(sqrt(0.50))
  //   = 2*(0.937481 - 0.785398) = 0.304166 (asin values by the embedded formula).
  // Per-group n = 2*((z_{1-alpha/2} + z_{power}) / h)^2 (two-sample arcsine).
  const h = Math.abs(2 * Math.asin(Math.sqrt(0.65)) - 2 * Math.asin(Math.sqrt(0.5)));
  const expected = 2 * ((Z975 + Z80) / h) ** 2;
  const r = solve({ test: "two-proportions", solveFor: "n", power: 0.8, alpha: 0.05, p0: 0.5, p1: 0.65 });
  close(r.effect, h, 1e-12, "h derived from the proportions");
  close(r.n, expected, 0.05, "two-proportion per-group n");
});

check("power round-trip: power solved at the solved n returns the target (self-consistency)", () => {
  const atN = solve({ test: "two-sample-t", solveFor: "n", effect: 0.5, power: 0.8, alpha: 0.05 });
  const back = solve({ test: "two-sample-t", solveFor: "power", effect: 0.5, n: atN.n, alpha: 0.05 });
  close(back.power, 0.8, 1e-6, "power at the solved n");
});

check("power refusals: zero, negative, non-finite and out-of-range inputs throw naming the field", () => {
  const bad: [unknown, RegExp][] = [
    [{ test: "two-sample-t", solveFor: "n", effect: 0.5, power: 0.8, alpha: 0 }, /alpha/],
    [{ test: "two-sample-t", solveFor: "n", effect: 0.5, power: 0.8, alpha: 1 }, /alpha/],
    [{ test: "two-sample-t", solveFor: "n", effect: 0.5, power: 0.8, alpha: NaN }, /alpha/],
    [{ test: "two-sample-t", solveFor: "n", effect: 0.5, power: 0.8, alpha: Infinity }, /alpha/],
    [{ test: "two-sample-t", solveFor: "n", effect: 0, power: 0.8 }, /effect/],
    [{ test: "two-sample-t", solveFor: "n", effect: -0.5, power: 0.8 }, /effect/],
    [{ test: "two-sample-t", solveFor: "n", effect: Infinity, power: 0.8 }, /effect/],
    [{ test: "two-sample-t", solveFor: "power", effect: 0.5, n: 0 }, /\bn\b/],
    [{ test: "two-sample-t", solveFor: "power", effect: 0.5, n: 1 }, /\bn\b/],
    [{ test: "two-sample-t", solveFor: "power", effect: 0.5, n: -10 }, /\bn\b/],
    [{ test: "two-sample-t", solveFor: "power", effect: 0.5, n: NaN }, /\bn\b/],
    [{ test: "two-sample-t", solveFor: "n", effect: 0.5, power: 1 }, /power/],
    [{ test: "two-sample-t", solveFor: "n", effect: 0.5, power: 0 }, /power/],
    [
      { test: "two-sample-t", solveFor: "n", effect: 0.5, power: 0.05, alpha: 0.05 },
      /power must be greater than alpha/,
    ],
    [{ test: "pearson-correlation", solveFor: "n", effect: 1, power: 0.8 }, /effect \(r\)/],
    [{ test: "pearson-correlation", solveFor: "n", effect: 1.5, power: 0.8 }, /effect \(r\)/],
    [{ test: "one-proportion", solveFor: "n", effect: 4, power: 0.8 }, /effect \(h\)/],
    [{ test: "two-proportions", solveFor: "n", power: 0.8, p0: 0.5, p1: 0.5 }, /must differ/],
    [{ test: "two-proportions", solveFor: "n", power: 0.8, p0: -0.1, p1: 0.6 }, /p0/],
    [{ test: "two-proportions", solveFor: "n", power: 0.8, p0: 0.4, p1: 1.4 }, /p1/],
    [{ test: "two-proportions", solveFor: "n", power: 0.8, p0: 0.4, p1: 0.6, effect: 0.3 }, /not both/],
    [{ test: "one-way-anova", solveFor: "n", effect: 0.25, power: 0.8 }, /groups/],
    [{ test: "one-way-anova", solveFor: "n", effect: 0.25, power: 0.8, groups: 1 }, /groups/],
    [{ test: "one-way-anova", solveFor: "n", effect: 0.25, power: 0.8, groups: 2.5 }, /groups/],
    [{ test: "welch-t", solveFor: "n", effect: 0.5, power: 0.8, sdRatio: 0 }, /SD ratio/],
    [{ test: "welch-t", solveFor: "n", effect: 0.5, power: 0.8, sdRatio: -2 }, /SD ratio/],
    [{ test: "nope", solveFor: "n", effect: 0.5, power: 0.8 }, /Unknown sample-size test/],
    [{ test: "two-sample-t", solveFor: "banana", effect: 0.5, power: 0.8 }, /solve_for/],
  ];
  for (const [params, pattern] of bad)
    throws(() => validateSampleSizeParams(params), pattern, `must refuse ${JSON.stringify(params)}`);
});

check("power refusals: an unreachable target throws instead of returning a capped fiction", () => {
  // d = 1e-6 at power 0.8 needs n ≈ ((1.96+0.84)/1e-6)^2 ≈ 7.8e12 per group —
  // past the solver's bracket, so it must refuse by name.
  throws(
    () => solve({ test: "one-sample-t", solveFor: "n", effect: 1e-6, power: 0.8 }),
    /not reachable/,
    "unreachable power target must throw",
  );
});

// Independent full-window Poisson-mixture oracle for the noncentral
// chi-square CDF (the definition: sum_j Poisson(lambda/2)_j * F_{df+2j}(x)),
// computed term by term with exported lgamma/central CDF — no stride.
const fullChiSquareCdf = (x: number, df: number, lambda: number) => {
  const mu = lambda / 2;
  const lo = Math.max(0, Math.floor(mu - 15 * Math.sqrt(mu + 1) - 10));
  const hi = Math.ceil(mu + 15 * Math.sqrt(mu + 1) + 10);
  let maxLog = -Infinity;
  const logs: number[] = [];
  for (let j = lo; j <= hi; j++) {
    const lj = j * Math.log(mu) - mu - lgamma(j + 1);
    logs.push(lj);
    if (lj > maxLog) maxLog = lj;
  }
  let sum = 0;
  let wsum = 0;
  for (let j = lo; j <= hi; j++) {
    const w = Math.exp(logs[j - lo]! - maxLog);
    wsum += w;
    sum += w * centralChiSquareCdf(x, df + 2 * j);
  }
  return sum / wsum;
};

check("power huge inputs: giant n completes promptly and sits at power 1, not a hang", () => {
  // Before the mixture stride, ANOVA at n=1e10 evaluated ~1e6 incomplete
  // betas per power call (~40 s) and chi-square at n=1e12 did not finish.
  const anova = solve({ test: "one-way-anova", solveFor: "power", effect: 0.25, groups: 4, n: 1e10 });
  ok(anova.power > 0.999999, `ANOVA power at n=1e10 must be ~1 (got ${anova.power})`);
  const chi = solve({ test: "chi-square", solveFor: "power", effect: 0.3, chiSquareDf: 3, n: 1e12 });
  ok(chi.power > 0.999999, `chi-square power at n=1e12 must be ~1 (got ${chi.power})`);
});

check("distributions stride: huge-lambda mixture matches the full-window oracle", () => {
  // lambda = 200000 puts ~9.5k terms in the +-15-sigma window, past the
  // stride cap; the strided sum must still match the term-by-term oracle.
  const lambda = 200000;
  for (const x of [190000, 200000, 210000]) {
    const engine = noncentralChiSquareCdf(x, 10, lambda);
    const oracle = fullChiSquareCdf(x, 10, lambda);
    close(engine, oracle, 1e-7, `ncx2 CDF at x=${x}, lambda=${lambda}`);
  }
  // The F form shares the weights: at huge lambda its CDF must land in
  // (0, 1) near the distribution's centre — a stride bug (dropped mass)
  // shows up as a value pinned at a boundary. The noncentral F mean is
  // df2*(df1+lambda) / (df1*(df2-2)) ≈ 66668 here, so the CDF there is
  // interior (not a precise pin — the ncx2 oracle above is the accuracy pin).
  const fMean = (100000 * (3 + lambda)) / (3 * (100000 - 2));
  const f = noncentralFCdf(fMean, 3, 100000, lambda);
  ok(f > 0.05 && f < 0.95, `ncf at huge lambda stays interior at its mean (got ${f})`);
});

let passed = 0;
for (const [name, fn] of queue) {
  await fn();
  passed++;
  console.log(`ok - ${name}`);
}
console.log(`\nplane30 radar-power: ${passed} checks passed`);
