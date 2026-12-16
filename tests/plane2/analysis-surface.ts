/// <reference types="node" />
// Plane Round 2, Lane D (analysis surface) pins:
//  349 assumption checklists for the inferential wizards that had none;
//  343 materializing data-op results (transform-data, transform-concentrations,
//      normalize, remove-baseline, fraction-of-total, transpose) as real tables;
//  347 analysis search: the picker filter + navigator search by analysis type;
//  348 two-proportion (2x2) sample size/power, Cohen's h oracle values;
//  342 multiple-logistic fitted probabilities for the observed-vs-fitted graph;
//  350 normalize wizard: every stored param round-trips through the wizard.
// Run: node --import tsx tests/plane2/analysis-surface.ts
import { ok, strictEqual, throws } from "node:assert/strict";
import { readTable } from "../../src/lib/dataset";
import type { TableData } from "../../src/store/types";
import { CHECKLISTS, CHECKLIST_KEYS, WIZARDS } from "../../src/views/analyses/wizards";
import { answersFromParams } from "../../src/views/analyses/wizards/params-to-answers";
import {
  materializeTransformed,
  materializeConverted,
  materializeNormalized,
  materializeBaselineRemoved,
  materializeFractionsOfTotal,
  materializeTransposed,
} from "../../src/lib/materialize-result";
import { filterSelectorOptions } from "../../src/components/universal-modal";
import { searchProject } from "../../src/lib/search";
import { searchProject as searchSidebar } from "../../src/lib/project-search";
import { solveSampleSizePower, validateSampleSizeParams } from "../../src/stats/sample-size-power";
import { fittedProbabilities } from "../../src/views/graphs/observed-fitted";
import type { AnalysisResult } from "../../src/stats/types";

const dummy = readTable({ columns: ["", "Y"], rows: [["a", "1"], ["b", "2"]] });

// ── 349: checklists exist and resolve from their wizards ─────────────────────
const CHECKLISTED = [
  "chi-square",
  "chi-square-gof",
  "binomial-test",
  "mcnemar",
  "nested-t-test",
  "nested-anova",
  "multiple-regression",
  "multiple-logistic-regression",
  "poisson-regression",
  "deming-regression",
  "simple-logistic-regression",
  "bland-altman",
  "roc-curve",
  "shapiro-wilk",
] as const;
for (const key of CHECKLISTED) {
  ok((CHECKLIST_KEYS as string[]).includes(key), `349: CHECKLISTS has “${key}”`);
  const list = CHECKLISTS[key];
  ok(list.items.length >= 3, `349: “${key}” checklist has at least 3 items`);
  for (const item of list.items) {
    ok(item.assumption.trim().length > 0, `349: “${key}” item states an assumption`);
    ok((item.ifNot ?? "").trim().length > 0, `349: “${key}” item says what to do otherwise`);
  }
  const wizard = WIZARDS[key];
  ok(wizard?.checklist, `349: wizard “${key}” resolves a checklist`);
  const resolved = wizard!.checklist!({}, dummy, undefined);
  strictEqual(resolved?.title, list.title, `349: wizard “${key}” resolves its own checklist`);
}

// ── 343: data-op results materialize as real tables ──────────────────────────
// transform-data: one table, the transformed column beside its title column.
const transformed = materializeTransformed({
  column: "Y",
  label: "log10(Y)",
  original: [10, 100, null],
  values: [1, 2, null],
  excluded: 1,
});
strictEqual(transformed.table.columns.join("|"), "|log10(Y)", "343: transformed table columns");
strictEqual(transformed.table.rows[0].join("|"), "|1", "343: transformed row 1");
strictEqual(transformed.table.rows[2][1], null, "343: untransformable value stays blank");

// transform-concentrations: converted molar values, row-aligned with gaps blank.
const converted = materializeConverted({
  column: "Dose",
  fromUnit: "M",
  toUnit: "µM",
  values: [
    { row: 2, original: 0.001, converted: 1000 },
    { row: 4, original: 1e-9, converted: 0.001 },
  ],
});
strictEqual(converted.table.columns.join("|"), "|Dose (µM)", "343: converted table columns");
strictEqual(converted.table.rows.length, 4, "343: converted table keeps source row positions");
strictEqual(converted.table.rows[0][1], null, "343: gap row blank");
strictEqual(converted.table.rows[1][1], "1000", "343: converted value at its row");

// normalize on an XY table: X plus normalized Y, row titles kept.
const normalized = materializeNormalized({
  column: "Y",
  method: "Percent of largest value",
  reference: 16,
  asPercent: true,
  referenceDescription: "Largest value: 16",
  rows: [
    { row: "r1", x: 0.1, original: 8, normalized: 50 },
    { row: "r2", x: 1, original: 16, normalized: 100 },
    { row: "r3", x: 10, original: 4, normalized: null },
  ],
});
strictEqual(normalized.table.columns.join("|"), "Title|X|Y", "343: normalized XY columns");
strictEqual(normalized.table.rows[0].join("|"), "r1|0.1|50", "343: normalized XY row");
strictEqual(normalized.table.rows[2][2], null, "343: unnormalizable value blank");

// remove-baseline on an XY table: X plus subtracted Y.
const baseline = materializeBaselineRemoved({
  column: "Y",
  baseline: 2,
  method: "Constant: 2",
  rows: [
    { row: "r1", x: 2, original: 5, baseline: 2, subtracted: 3 },
    { row: "r2", x: 4, original: 1, baseline: 2, subtracted: -1 },
  ],
});
strictEqual(baseline.table.columns.join("|"), "Title|X|Y", "343: baseline XY columns");
strictEqual(baseline.table.rows[1].join("|"), "r2|4|-1", "343: baseline row");

// fraction-of-total: percent column per source column.
const fractions = materializeFractionsOfTotal({
  column: "Counts",
  total: 200,
  format: "percent",
  ci: "none",
  rows: [
    { row: "a", original: 50, total: 200, value: 25 },
    { row: "b", original: 150, total: 200, value: 75 },
  ],
});
strictEqual(fractions.table.columns.join("|"), "|Counts", "343: fractions columns");
strictEqual(fractions.table.rows[0].join("|"), "a|25", "343: fractions row");

// transpose: the swapped table as-is.
const transposed = materializeTransposed({
  columns: ["Title", "r1", "r2"],
  rows: [
    ["Y", 1, 2],
    ["Z", "x", null],
  ],
});
strictEqual(transposed.table.columns.join("|"), "Title|r1|r2", "343: transposed columns");
strictEqual(transposed.table.rows[1].join("|"), "Z|x|", "343: transposed row keeps text, blank stays blank");

// ── 347: picker filter + navigator search by analysis type ───────────────────
const pickerOptions = [
  { value: "anova", label: "One-way ANOVA" },
  { value: "t", label: "Unpaired t test" },
  { value: "kruskal", label: "Kruskal-Wallis test" },
];
strictEqual(filterSelectorOptions(pickerOptions, "").length, 3, "347: empty filter keeps all");
strictEqual(filterSelectorOptions(pickerOptions, "anova").map((o) => o.value).join(","), "anova", "347: label substring filter");
strictEqual(filterSelectorOptions(pickerOptions, "TEST").length, 2, "347: case-insensitive, honest counts");
strictEqual(filterSelectorOptions(pickerOptions, "zzz").length, 0, "347: no match filters to none");

const nodes = {
  t1: {
    id: "t1", type: "table", name: "Data 1", parentId: null,
    data: { columns: ["", "Y"], rows: [["a", "1"]] } as TableData,
  },
  a1: { id: "a1", type: "analysis", name: "Untitled", parentId: "t1", analysisType: "anova" },
};
const order = Object.keys(nodes);
// ⌘F search finds the analysis by its test's name even though its own name doesn't match.
const hits = searchProject(nodes as never, order, "anova");
ok(hits.some((h) => h.nodeId === "a1" && h.where === "Analysis"), "347: ⌘F search matches analysis type");
strictEqual(hits.filter((h) => h.nodeId === "a1").length, 1, "347: one type hit per analysis");
// Sidebar search: same, reported as the "type" field.
const sidebar = searchSidebar(nodes as never, ["t1"], { t1: ["a1"] }, "ANOVA");
ok(sidebar.some((m) => m.nodeId === "a1" && m.fields.includes("type")), "347: sidebar search matches analysis type");

// ── 348: two-proportion sample size (2×2), Cohen's h oracle ──────────────────
// h = 2·asin(√p1) − 2·asin(√p0); n per group = 2·((z_{1−α/2} + z_power)/h)².
// p0=0.2, p1=0.3: h = 0.231984, n = 291.689 → 292 (α=0.05 two-sided, power 0.8).
const solve2p = (params: Parameters<typeof solveSampleSizePower>[0]) =>
  solveSampleSizePower(validateSampleSizeParams(params));
const nSolve = solve2p({ test: "two-proportions", solveFor: "n", p0: 0.2, p1: 0.3, power: 0.8, alpha: 0.05 });
ok(Math.abs(nSolve.n - 291.6894) < 0.01, `348: n per group for 0.2 vs 0.3 is 291.69 (got ${nSolve.n})`);
strictEqual(nSolve.nRounded, 292, "348: rounded up to 292");
ok(Math.abs(nSolve.effect - 0.231984) < 1e-6, `348: Cohen's h is 0.231984 (got ${nSolve.effect})`);
// p0=0.5, p1=0.6: h = 0.201358, n = 387.169.
const nSolve2 = solve2p({ test: "two-proportions", solveFor: "n", p0: 0.5, p1: 0.6, power: 0.8 });
ok(Math.abs(nSolve2.n - 387.1687) < 0.01, `348: n per group for 0.5 vs 0.6 is 387.17 (got ${nSolve2.n})`);
// Round trip: power at n=292 is 0.8004.
const pSolve = solve2p({ test: "two-proportions", solveFor: "power", p0: 0.2, p1: 0.3, n: 292 });
ok(Math.abs(pSolve.power - 0.800418) < 0.001, `348: power at n=292 is 0.8004 (got ${pSolve.power})`);
// Effect given directly as h, and one-sided.
const hSolve = solve2p({ test: "two-proportions", solveFor: "n", effect: 0.231984, power: 0.8, alternative: "one-sided" });
ok(Math.abs(hSolve.n - 229.7635) < 0.05, `348: one-sided n from h is 229.76 (got ${hSolve.n})`);
// Bad inputs refuse loudly.
throws(() => validateSampleSizeParams({ test: "two-proportions", solveFor: "n", p0: 0.3, p1: 0.3, power: 0.8 }), /differ/, "348: equal proportions refuse");
throws(() => validateSampleSizeParams({ test: "two-proportions", solveFor: "n", p0: 0.2, power: 0.8 }), /p1|both|effect/, "348: missing second proportion refuses");

// ── 342: multiple-logistic fitted probabilities (observed-vs-fitted hook) ────
const lrCols = readTable({
  columns: ["", "Y", "X"],
  rows: [["r1", "0", "0"], ["r2", "1", "1"], ["r3", "1", "2"]],
}).columns;
const lrResult = {
  coefficients: [
    { term: "Intercept", estimate: -1 },
    { term: "X", estimate: 2 },
  ],
} as unknown as AnalysisResult;
const probs = fittedProbabilities(lrCols, lrResult, { dependent: "Y", predictors: ["X"] } as never);
ok(probs !== null, "342: fitted probabilities computed");
ok(Math.abs(probs![0].fitted - 0.2689414213699951) < 1e-12, "342: σ(−1) at X=0");
ok(Math.abs(probs![1].fitted - 0.7310585786300049) < 1e-12, "342: σ(1) at X=1");
ok(Math.abs(probs![2].fitted - 0.9525741268224334) < 1e-12, "342: σ(3) at X=2");
strictEqual(probs![1].observed, 1, "342: observed outcome carried along");

// ── 350: normalize wizard covers every stored param (round trip) ─────────────
const xyTable = readTable({ columns: ["X", "Y", "C"], rows: [["0", "8", "2"], ["1", "16", "4"]] });
const normalizeWizard = WIZARDS["normalize"];
ok(normalizeWizard, "350: normalize wizard exists");
const roundTrip = (params: Record<string, unknown>) => {
  const answers = answersFromParams("normalize", params as never, xyTable, "xy");
  ok(answers !== null, `350: answers rebuilt for ${params.normalizeMethod}`);
  const finished = normalizeWizard!.finish(answers!, xyTable, "xy");
  return finished.params as Record<string, unknown>;
};
const rt1 = roundTrip({ ys: ["Y"], x: "X", normalizeMethod: "percent-of-largest", asPercent: false });
strictEqual(rt1.asPercent, false, "350: fraction scale round-trips");
const rt2 = roundTrip({ ys: ["Y"], x: "X", normalizeMethod: "percent-of-mean-controls", asPercent: true, controls: ["C"] });
strictEqual((rt2.controls as string[]).join(","), "C", "350: controls round-trip");
const rt3 = roundTrip({ ys: ["Y"], x: "X", normalizeMethod: "percent-of-constant", constantHook: "Top dose" });
strictEqual(rt3.constantHook, "Top dose", "350: constant hook round-trips");
const rt4 = roundTrip({
  ys: ["Y"], x: "X", normalizeMethod: "zero-to-hundred",
  zeroDef: "constant", zeroConstantHook: "Baseline", hundredDef: "sum",
});
strictEqual(rt4.zeroConstantHook, "Baseline", "350: zero hook round-trips");
strictEqual(rt4.hundredDef, "sum", "350: hundred-def round-trips");

console.log("plane2/analysis-surface: all pins pass");
