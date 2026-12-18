/// <reference types="node" />
// Sweep-138 lane pins (stats-formulas): Check-in-R Kendall method, R
// script comment injection, reserved contingency headers, formula grid
// growth / clear-dependents / canonical keys, infinite TOST bounds,
// APA P formatting, Venn/journal invalid inputs, bootstrap guards.
// Standalone: node --import tsx tests/sweep138/stats-formulas.ts
import { deepStrictEqual, ok, strictEqual, throws } from "node:assert/strict";
import { bayesTostParamError } from "../../src/stats/bayes-tost";
import { compareCheckInR, prepareCheckInR, type CheckInRBundle } from "../../src/lib/checkin-r";
import { apaP, methodsSentence } from "../../src/lib/copy-methods";
import { bcaAdjustedQuantiles, quantileType6Sorted } from "../../src/stats/estimation-bootstrap";
import {
  clearCellFormula,
  createFormulaModel,
  isA1FormulaText,
  readCellFormulas,
  shiftFormulaReferences,
} from "../../src/lib/formula-engine";
import { JOURNAL_PRESETS, journalDrawSize } from "../../src/lib/journal-presets";
import { circleIntersectionArea, distanceForOverlap, layoutFromCounts } from "../../src/lib/venn-geometry";
import type { TableData } from "../../src/store/types";

let passed = 0;
async function pin(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}
const table = (partial: Partial<TableData> & Pick<TableData, "columns" | "rows">): TableData =>
  ({ ...partial }) as TableData;
const col = (name: string, values: number[]) =>
  ({ name, values, rows: values.map((_, i) => i), byRow: Object.fromEntries(values.map((v, i) => [i, v])) }) as never;
const result = (over: Record<string, unknown>) =>
  ({ testType: "compare-two-groups", stats: [], groups: [], notes: "", ...over }) as never;

await pin("checkin-r recomputes Kendall as Kendall, never Pearson", () => {
  const out = prepareCheckInR({
    result: result({ testType: "correlation" }),
    columns: [col("A", [1, 2, 3, 4]), col("B", [2, 3, 5, 4])],
    params: { method: "kendall", mode: "two-datasets", datasets: ["A", "B"] },
  }) as CheckInRBundle;
  ok(!("error" in out), JSON.stringify(out));
  ok(out.script.includes('method="kendall"'), out.script);
  ok(!out.script.includes('method="pearson"'), out.script);
});

await pin("checkin-r script comments cannot be escaped by a newline in the title", () => {
  const bundle = prepareCheckInR({
    result: result({ subtitle: "T test\nsystem('id')" }),
    columns: [col("A", [1, 2, 3]), col("B", [2, 3, 4])],
    params: { paired: false, gaussian: true, equalVariance: true, ratio: false, tails: "two-sided" },
    createdAt: "now\nsystem('id2')",
  }) as CheckInRBundle;
  ok(!("error" in bundle), JSON.stringify(bundle));
  ok(!bundle.script.split("\n").some((l) => l.startsWith("system(")), bundle.script);
});

await pin("checkin-r contingency headers are R-parseable (reserved / dot-digit)", () => {
  const bundle = prepareCheckInR({
    result: result({ testType: "chi-square" }),
    columns: [col("TRUE", [10, 20]), col(".5 dose", [30, 40])],
    params: { test: "chi-square" },
  }) as CheckInRBundle;
  ok(!("error" in bundle), JSON.stringify(bundle));
  ok(bundle.webRCode.includes("x_TRUE="), bundle.webRCode);
  ok(bundle.webRCode.includes("x_.5_dose="), bundle.webRCode);
});

await pin("checkin-r compare: identical infinities pass, not NaN-fail", () => {
  const bundle = {
    quantities: [{ key: "odds_ratio", label: "Odds ratio", kind: "estimate", expected: Infinity }],
  } as unknown as CheckInRBundle;
  strictEqual(compareCheckInR(bundle, { odds_ratio: Infinity }).rows[0]?.verdict, "PASS");
});

await pin("formula range picks up cells written past the old grid edge", () => {
  const model = createFormulaModel({ headerRows: 0, a1RowOffset: 0 });
  model.rebuildFromMatrix([["1", "=SUM(A1:A99)"]]);
  strictEqual(model.getResolvedAt(0, 1), 1);
  model.setCellRaw(2, 0, "10");
  strictEqual(model.getResolvedAt(0, 1), 11);
  ok(model.dependenciesOf(0, 1).some((c) => c.row === 2 && c.col === 0));
});

await pin("clearing a formula re-derives its dependents", () => {
  const data = table({
    columns: ["Title", "A", "B"],
    rows: [[null, "5", "6"]],
    cellFormulas: { "0,1": "=5", "0,2": "=B1+1" },
  });
  const cleared = clearCellFormula(data, 0, 1);
  strictEqual(cleared.rows[0]?.[1], null);
  strictEqual(cleared.rows[0]?.[2], "1"); // blank B1 reads as 0
});

await pin("formula keys canonicalize; SUM-of-literals is A1; shift leaves function names", () => {
  deepStrictEqual(readCellFormulas({ "01,2": "=B1+1" }, 3, 4), { "1,2": "=B1+1" });
  strictEqual(isA1FormulaText("=SUM(1,2)"), true);
  strictEqual(isA1FormulaText("=SUM(Response)"), false);
  strictEqual(shiftFormulaReferences("=LOG10(A1)", { rowDelta: 1 }), "=LOG10(A2)");
});

await pin("infinite TOST bounds are a parameter error, not a silent omission", () => {
  ok(bayesTostParamError({ equivalenceLower: -Infinity, equivalenceUpper: Infinity }));
  ok(bayesTostParamError({ equivalenceLower: 0, equivalenceUpper: Infinity }));
  strictEqual(bayesTostParamError({ equivalenceLower: -1, equivalenceUpper: 1 }), undefined);
});

await pin("apaP never prints p = 1.000 or an out-of-range P", () => {
  strictEqual(apaP(0.9999), "p > .999");
  strictEqual(apaP(1.5), "p = —");
  strictEqual(apaP(-0.2), "p = —");
  strictEqual(apaP(0.0463), "p = .046");
});

await pin("copy-methods Welch ANOVA names only the test it quotes; missing d CI is omitted", () => {
  const anova = methodsSentence("anova", undefined, result({
    groups: [{ name: "A" }, { name: "B" }],
    stats: [
      { label: "F (Welch)", value: 3.2 },
      { label: "DFn", value: 2 },
      { label: "DFd", value: 17.5 },
      { label: "P value", value: 0.04 },
    ],
  }) as never);
  ok(anova?.startsWith("A Welch's ANOVA compared"), anova);
  const t = methodsSentence("compare-two-groups", { paired: false, gaussian: true, tails: "two-sided" } as never, result({
    subtitle: "Unpaired t test",
    groups: [{ name: "A", mean: 1 }, { name: "B", mean: 2 }],
    stats: [
      { label: "t", value: 2 },
      { label: "df", value: 10 },
      { label: "P value", value: 0.04 },
      { label: "Mean difference", value: 1 },
      { label: "95% CI lower", value: 0.1 },
      { label: "95% CI upper", value: 1.9 },
      { label: "Cohen's d", value: 0.5 },
    ],
  }) as never);
  ok(t?.includes("Cohen's d was 0.50.") && !t.includes("[—, —]"), t);
});

await pin("venn geometry rejects negative/NaN radii, distances and counts", () => {
  strictEqual(circleIntersectionArea(-1, 1, 0), 0);
  strictEqual(circleIntersectionArea(1, 1, -1), 0);
  strictEqual(circleIntersectionArea(Number.NaN, 1, 0), 0);
  strictEqual(distanceForOverlap(1, 1, Number.NaN) > 1.9, true); // NaN target = no overlap
  const layout = layoutFromCounts(Number.NaN, 10, 10, Number.NaN, 0, 0);
  ok(Number.isFinite(layout.rA) && Number.isFinite(layout.dAB), JSON.stringify(layout));
});

await pin("journal draw size stays finite for a degenerate own size", () => {
  const size = journalDrawSize(JOURNAL_PRESETS[0]!, "single", { width: 0, height: 100 });
  ok(Number.isFinite(size.width) && Number.isFinite(size.height), JSON.stringify(size));
});

await pin("bootstrap quantile/BCa guards reject NaN level and bad confidence", () => {
  throws(() => quantileType6Sorted([1, 2, 3], Number.NaN), /finite/);
  throws(() => bcaAdjustedQuantiles(0.5, 0, 1.5), /confidence/);
  throws(() => bcaAdjustedQuantiles(0.5, 0, Number.NaN), /confidence/);
});

console.log(`\nsweep138 stats-formulas: ${passed} pins passed`);
