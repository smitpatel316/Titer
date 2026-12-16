/// <reference types="node" />
// Lane B (stats/tables/store) CodeRabbit pins, Round 13.
// Run: node --import tsx tests/plane13/b.ts
// Each FIX pin FAILS on origin/main (6458ce43) and passes on the lane head;
// CONTROL pins pass on both (ordinary behavior must not move).
// Med#8/#9/#10 calcvars incremental-vs-full divergence (duplicate source
// names, stored-blank intermediates, formatting-hidden -0 changes),
// Low#258 sparse data-op results dropping source rows on materialize,
// Med#49 multifactor Shapiro-Wilk on fitted-model residuals (not saturated
// cell means), Low#256 saved Dunnett controls vs pooled canonical levels,
// Low#48 summary-fit fixed-point/interpolation coordinate validation,
// Low#47 two-way pair-count hoist (source contract; output bit-identical),
// Low#66/#67/#68 plugin R wrapper semantics (mget order, delayedAssign
// single evaluation, match.fun descend=FALSE).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import {
  addCalculatedVariable,
  recomputeCalculated,
  recomputeCalculatedFrom,
  setCalculatedFormula,
} from "../../src/lib/calcvars";
import { formatCellNumber } from "../../src/lib/numeric";
import { readTable } from "../../src/lib/dataset";
import {
  materializeBaselineRemoved,
  materializeColumnMath,
  materializeFractionsOfTotal,
  materializeNormalized,
} from "../../src/lib/materialize-result";
import { newGroupedTable } from "../../src/views/tables/table-data";
import type { TableData } from "../../src/store/types";

let passed = 0;
let failed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL - ${name}: ${e instanceof Error ? e.message : String(e)}`);
  }
};

const table = (columns: string[], rows: (string | null)[][]): TableData =>
  ({ columns, rows }) as TableData;
const calcValues = (d: TableData, name: string): (string | null)[] => {
  const ci = d.columns.indexOf(name);
  return d.rows.map((r) => r[ci] ?? null);
};
const addVar = (d: TableData, name: string, formula: string): TableData => {
  const r = addCalculatedVariable(d, name, formula);
  if ("error" in r) throw new Error(r.error);
  return r.data;
};
const editCell = (d: TableData, r: number, c: number, v: string | null): TableData => ({
  ...d,
  rows: d.rows.map((row, i) => (i === r ? row.map((x, j) => (j === c ? v : x)) : row)),
});
const titlesOf = (d: TableData): (string | null)[] => d.rows.map((r) => r[0] ?? null);

async function main(): Promise<void> {
  // Boot webR from the local dist before the stats runners' lazy engine
  // notices (the plane12/a.ts pattern).
  const { startR, evalPluginNamedVector } = await import("../../src/stats/webr");
  await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));
  const { runNormalize } = await import("../../src/stats/xy/normalize");
  const { runRemoveBaseline } = await import("../../src/stats/xy/remove-baseline");
  const { runFractionOfTotal } = await import("../../src/stats/xy/fraction-of-total");
  const { runMultifactorAnova, multifactorTerms } = await import(
    "../../src/stats/multiple/multifactor-anova"
  );
  const { withReport } = await import("../../src/stats/report/index");
  const { runLineOfSummaries } = await import("../../src/stats/xy/linear-regression");

  // ── Med#8: duplicate source names — incremental dirty-check must watch
  // the column the evaluator reads (byName = last match), not the first.
  await check("Med8 duplicate names: editing the last A recomputes B (incremental = full)", () => {
    const prev = addVar(table(["Title", "A", "A"], [[null, "1", "2"]]), "B", "A * 2");
    deepStrictEqual(calcValues(prev, "B"), ["4"]); // evaluator reads the last A
    const edited = editCell(prev, 0, 2, "3");
    deepStrictEqual(calcValues(recomputeCalculated(edited), "B"), ["6"]); // full control
    deepStrictEqual(calcValues(recomputeCalculatedFrom(edited, prev), "B"), ["6"]);
  });
  await check("Med8 control: editing only the first A leaves B (both paths)", () => {
    const prev = addVar(table(["Title", "A", "A"], [[null, "1", "2"]]), "B", "A * 2");
    const edited = editCell(prev, 0, 1, "9");
    deepStrictEqual(calcValues(recomputeCalculatedFrom(edited, prev), "B"), ["4"]);
  });

  // ── Med#9: a stored blank may hide Infinity — carry-over must re-evaluate
  // blank rows instead of treating the blank as the exact value.
  await check("Med9 stored blank: downstream reads the overflowed intermediate, not blank", () => {
    let prev = table(["Title", "A", "D"], [[null, "1", "1"]]);
    prev = addVar(prev, "B", "A * 1e308 * 2"); // Infinity -> stored blank
    prev = addVar(prev, "C", "IF(B > 0, D, 0)");
    deepStrictEqual(calcValues(prev, "B"), [null]);
    deepStrictEqual(calcValues(prev, "C"), ["1"]);
    const edited = editCell(prev, 0, 2, "2");
    deepStrictEqual(calcValues(recomputeCalculated(edited), "C"), ["2"]); // full control
    const inc = recomputeCalculatedFrom(edited, prev);
    deepStrictEqual(calcValues(inc, "B"), [null]);
    deepStrictEqual(calcValues(inc, "C"), ["2"]);
  });

  // ── Med#10: a -0 behind "0" text is a real change — downstream rows of a
  // zero/blank-valued variable must re-evaluate, not trust equal text.
  await check("Med10 hidden -0: ATAN2 flips sign through the incremental path", () => {
    let prev = table(["Title", "A"], [[null, "0"]]);
    prev = addVar(prev, "B", "A");
    prev = addVar(prev, "C", "ATAN2(-1, B)");
    deepStrictEqual(calcValues(prev, "C"), [formatCellNumber(Math.PI)]);
    const set = setCalculatedFormula(prev, "B", "-A");
    if ("error" in set) throw new Error(set.error);
    deepStrictEqual(calcValues(recomputeCalculated(set.data), "C"), [formatCellNumber(-Math.PI)]); // full control
    deepStrictEqual(calcValues(set.data, "C"), [formatCellNumber(-Math.PI)]); // incremental (setCalculatedFormula)
    deepStrictEqual(calcValues(set.data, "B"), ["0"]); // text unchanged, value -0
  });

  // ── Low#258: sparse data-op results keep source row positions when
  // materialized (blank source rows stay blank rows, never dropped).
  await check("Low258 normalize: blank middle source row stays a blank row", async () => {
    const data = table(["Title", "A"], [[null, "10"], [null, null], [null, "30"]]);
    const out = await runNormalize(readTable(data).columns, { normalizeMethod: "percent-of-largest", ys: ["A"] }, titlesOf(data));
    if ("error" in out) throw new Error(out.error);
    const m = materializeNormalized(out.normalized![0]);
    strictEqual(m.table.rows.length, 3);
    deepStrictEqual(m.table.rows[1], [null, null]);
    strictEqual(m.table.rows[0][1], formatCellNumber((10 / 30) * 100));
    strictEqual(m.table.rows[2][1], formatCellNumber(100));
  });
  await check("Low258 column math: row holding one value stays blank at its position", async () => {
    const data = table(["Title", "A", "B"], [[null, "10", "1"], [null, "20", null], [null, "30", "3"]]);
    const out = await runRemoveBaseline(
      readTable(data).columns,
      { columnMathOperation: "subtract", columnMathA: "A", columnMathB: "B" },
      titlesOf(data),
    );
    if ("error" in out) throw new Error(out.error);
    const m = materializeColumnMath(out.columnMath!);
    strictEqual(m.table.rows.length, 3);
    deepStrictEqual(m.table.rows[1], [null, null]);
    strictEqual(m.table.rows[0][1], "9");
    strictEqual(m.table.rows[2][1], "27");
  });
  await check("Low258 column math (XY): blank filler carries the X cell blank too", async () => {
    const data = table(
      ["Title", "X", "A", "B"],
      [[null, "100", "10", "1"], [null, "200", "20", null], [null, "300", "30", "3"]],
    );
    const out = await runRemoveBaseline(
      readTable(data).columns,
      { columnMathOperation: "subtract", columnMathA: "A", columnMathB: "B", x: "X" },
      titlesOf(data),
    );
    if ("error" in out) throw new Error(out.error);
    const m = materializeColumnMath(out.columnMath!);
    strictEqual(m.tableType, "xy");
    deepStrictEqual(m.table.rows, [
      ["Row 1", "100", "9"],
      [null, null, null],
      ["Row 3", "300", "27"],
    ]);
  });
  await check("Low258 baseline removal: blank source row stays blank", async () => {
    const data = table(["Title", "A"], [[null, "10"], [null, null], [null, "30"]]);
    const out = await runRemoveBaseline(
      readTable(data).columns,
      { baselineMethod: "first-value", ys: ["A"] },
      titlesOf(data),
    );
    if ("error" in out) throw new Error(out.error);
    const m = materializeBaselineRemoved(out.baselineRemoved![0]);
    strictEqual(m.table.rows.length, 3);
    deepStrictEqual(m.table.rows[1], [null, null]);
    strictEqual(m.table.rows[0][1], "0");
    strictEqual(m.table.rows[2][1], "20");
  });
  await check("Low258 fraction-of-total: blank source row stays blank", async () => {
    const data = table(["Title", "A"], [[null, "1"], [null, null], [null, "3"]]);
    const out = await runFractionOfTotal(
      readTable(data).columns,
      { totalBy: "column", format: "percent", ci: "none", ys: ["A"] },
      titlesOf(data),
    );
    if ("error" in out) throw new Error(out.error);
    const m = materializeFractionsOfTotal(out.fractionsOfTotal![0]);
    strictEqual(m.table.rows.length, 3);
    deepStrictEqual(m.table.rows[1], [null, null]);
    strictEqual(m.table.rows[0][1], "25");
    strictEqual(m.table.rows[2][1], "75");
  });
  await check("Low258 control: dense results materialize unchanged", async () => {
    const data = table(["Title", "A"], [[null, "10"], [null, "20"], [null, "30"]]);
    const out = await runNormalize(readTable(data).columns, { normalizeMethod: "percent-of-largest", ys: ["A"] }, titlesOf(data));
    if ("error" in out) throw new Error(out.error);
    const m = materializeNormalized(out.normalized![0]);
    strictEqual(m.table.rows.length, 3);
    ok(m.table.rows.every((r) => r[1] !== null), "no filler blanks for dense results");
  });

  // ── Med#49: four-factor one-per-cell — Shapiro-Wilk must test the fitted
  // model's residuals (the 4-way contrast), not all-zero cell residuals.
  await check("Med49 multifactor residuals: normality is tested on the fitted residuals", async () => {
    const rows: (string | null)[][] = [];
    for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) for (const d of [-1, 1])
      rows.push([null, String(10 + a * b * c * d), String(a), String(b), String(c), String(d)]);
    const data = table(["Title", "Resp", "A", "B", "C", "D"], rows);
    const params = { response: "Resp", factors: ["A", "B", "C", "D"], posthoc: "none" as const };
    const columns = readTable(data).columns;
    const out = await runMultifactorAnova(columns, params);
    if ("error" in out) throw new Error(out.error);
    const reported = await withReport("multifactor-anova", params, data, columns, out);
    const normality = (reported.checks ?? []).find((ch) => ch.text.includes("Normality"));
    ok(normality, "a normality check is reported");
    ok(!normality!.text.includes("not tested"), `normality tested on fitted residuals, got: ${normality!.text}`);
    ok(normality!.text.includes("Shapiro-Wilk"), "Shapiro-Wilk named");
  });
  await check("Med49 control: saturated three-factor design still tests normality", async () => {
    const rows: (string | null)[][] = [];
    let i = 0;
    for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1])
      for (let rep = 0; rep < 2; rep++) rows.push([null, String(10 + a + 2 * b + 3 * c + ((i++) % 3)), String(a), String(b), String(c)]);
    const data = table(["Title", "Resp", "A", "B", "C"], rows);
    const params = { response: "Resp", factors: ["A", "B", "C"], posthoc: "none" as const };
    const columns = readTable(data).columns;
    const out = await runMultifactorAnova(columns, params);
    if ("error" in out) throw new Error(out.error);
    const reported = await withReport("multifactor-anova", params, data, columns, out);
    const normality = (reported.checks ?? []).find((ch) => ch.text.includes("Normality"));
    ok(normality && !normality.text.includes("not tested"), "saturated control still tested");
  });

  // ── Low#256: a saved Dunnett control spelled with a pooled-away case
  // variant resolves against the canonical levels (incl. combinations).
  await check("Low256 Dunnett: saved control 'a' resolves to canonical 'A'", async () => {
    const data = table(
      ["Title", "Resp", "F"],
      [
        [null, "10", "A"], [null, "11", "A"], [null, "12", "A"],
        [null, "13", "a"], [null, "14", "a"], [null, "15", "a"],
        [null, "20", "B"], [null, "21", "B"], [null, "22", "B"],
      ],
    );
    const out = await runMultifactorAnova(readTable(data).columns, {
      response: "Resp", factors: ["F"], posthoc: "dunnett", control: "a",
    });
    if ("error" in out) throw new Error(out.error);
    ok((out.comparisons ?? []).length > 0, "Dunnett comparisons against the canonical control");
  });
  await check("Low256 Dunnett combination: saved 'a (x)' resolves to canonical 'A (X)'", async () => {
    const data = table(
      ["Title", "Resp", "F", "G"],
      [
        [null, "10", "A", "X"], [null, "12", "a", "x"],
        [null, "20", "A", "Y"], [null, "22", "a", "Y"],
        [null, "15", "B", "X"], [null, "17", "B", "x"],
        [null, "25", "B", "Y"], [null, "27", "B", "Y"],
      ],
    );
    const term = multifactorTerms(["F", "G"]).find((t) => t.includes(":"));
    ok(term, "two-way term label found");
    const out = await runMultifactorAnova(readTable(data).columns, {
      response: "Resp", factors: ["F", "G"], posthoc: "dunnett", posthocTerm: term, control: "a (x)",
    });
    if ("error" in out) throw new Error(out.error);
    ok((out.comparisons ?? []).length > 0, "Dunnett comparisons for the combination control");
  });

  // ── Low#48: the summary-fit runner must refuse non-finite fixed-point /
  // interpolation coordinates instead of silently dropping them.
  const summaryXY = (): TableData => ({
    ...newGroupedTable(1, 3, ["Title", "X"], "sd"),
    rows: [
      [null, "0", "10", "2", "4"],
      [null, "1", "12", "3", "4"],
      [null, "2", "14", "2", "4"],
    ],
  });
  await check("Low48 summary fit: NaN fixed point refused, not dropped to a plain fit", async () => {
    const out = await runLineOfSummaries(readTable(summaryXY()).columns, {
      forceOrigin: false, fixedPoint: { x: Number.NaN, y: 1 },
    });
    ok("error" in out && /fixed point/i.test(out.error), `finite-coordinate refusal, got: ${JSON.stringify(out).slice(0, 160)}`);
  });
  await check("Low48 summary fit: NaN interpolateX refused", async () => {
    const out = await runLineOfSummaries(readTable(summaryXY()).columns, {
      forceOrigin: false, interpolateX: Number.NaN,
    });
    ok("error" in out && /interpolate/i.test(out.error), `finite-coordinate refusal, got: ${JSON.stringify(out).slice(0, 160)}`);
  });
  await check("Low48 control: finite fixed point still fits", async () => {
    const out = await runLineOfSummaries(readTable(summaryXY()).columns, {
      forceOrigin: false, fixedPoint: { x: 1, y: 12 },
    });
    ok(!("error" in out), "finite fixed point accepted");
  });

  // ── Low#47: pair counts hoisted out of the comparison loops (source
  // contract — the generated R and every number are unchanged).
  await check("Low47 two-way: pair counts computed once, not per comparison", () => {
    const src = readFileSync(fileURLToPath(new URL("../../src/stats/grouped/two-way-anova.ts", import.meta.url)), "utf8");
    ok(/const rowPairCount = pairIndices\(rowNames\.length\)\.length/.test(src), "row pair count hoisted");
    ok(/const groupPairCount = pairIndices\(groupNames\.length\)\.length/.test(src), "group pair count hoisted");
    ok(!/ci\("mean\(a\)-mean\(b\)", rowNames\.length, "n-1", pairIndices\(/.test(src), "row loop uses the hoisted count");
    ok(!/pairIndices\(groupNames\.length\)\.length\}\)/.test(src.split("const groupPairCount")[1] ?? ""), "group loop uses the hoisted count");
  });

  // ── Low#66/#67/#68: plugin R wrapper semantics, exercised through the
  // plugin eval path.
  await check("Low66 mget: 4th positional binds ifnotfound like base R", async () => {
    const v = await evalPluginNamedVector(`c(v=mget("zzz", environment(), "any", list(7))[[1]])`);
    strictEqual(v.v, 7);
  });
  await check("Low67 delayedAssign: x evaluated exactly once", async () => {
    const v = await evalPluginNamedVector(
      `s<-new.env();s$n<-0;nm<-function(){s$n<-s$n+1;paste0("x",s$n)};delayedAssign(nm(),7);` +
        `c(n=s$n,a=as.numeric(exists("x1",inherits=FALSE)),b=as.numeric(exists("x2",inherits=FALSE)))`,
    );
    strictEqual(v.n, 1);
    strictEqual(v.a, 1);
    strictEqual(v.b, 0);
  });
  await check("Low68 match.fun descend=FALSE: non-function in caller's caller errors like base", async () => {
    const v = await evalPluginNamedVector(
      `g<-function(FUN) match.fun(FUN, descend=FALSE);mean<-5;c(v=tryCatch({g("mean");1},error=function(e)2))`,
    );
    strictEqual(v.v, 2);
  });
  await check("Low68 controls: descend=TRUE skips the shadow; unshadowed descend=FALSE resolves", async () => {
    const t = await evalPluginNamedVector(
      `g<-function(FUN) match.fun(FUN, descend=TRUE);mean<-5;c(v=g("mean")(c(2,4)))`,
    );
    strictEqual(t.v, 3);
    const f = await evalPluginNamedVector(`c(v=match.fun("mean", descend=FALSE)(c(2,4)))`);
    strictEqual(f.v, 3);
  });
  await check("Low68 source: wrapper resolves descend=FALSE in the caller's caller, mode any", () => {
    const src = readFileSync(fileURLToPath(new URL("../../src/stats/webr.ts", import.meta.url)), "utf8");
    const start = src.indexOf("__titer_safe_match_fun__");
    const slice = src.slice(start, src.indexOf("__titer_safe_do_call__", start));
    ok(slice.includes("parent.frame(2)"), "caller's caller consulted");
    ok(slice.includes('mode = "any"'), "mode-any resolution");
  });

  console.log(`\nplane13/b: ${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
  process.exit(0); // R/webr session would otherwise hold the event loop
}

void main();

