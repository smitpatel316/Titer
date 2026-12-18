/// <reference types="node" />
// Seq 949 (plane29 lane B) pins: Identify outliers on a Grouped table runs
// PER GROUP — each column group ("Low:Y1..Y3" pooled as Low) tested on its
// own with the existing ROUT/Grubbs machinery — never pooled across groups
// and never per replicate sub-column. Excluding a flagged cell marks it
// (the stored text stays), every reader (analysis + graph, both through
// readTable) stops counting it, and restoring it brings it back.
//
// Base 98bc6fce (2.9.0): FAIL — grouped tables do not offer "outliers" at
// all, and a direct run treats each replicate sub-column ("Low:Y1") as its
// own group. PASS on head.
// Standalone: `node --import tsx tests/plane29/seq949-grouped-outliers.ts`
// (npm run test:plane29).
//
// Hand math for the Grubbs fixture (groups Low/High, 3 replicates x 4 rows
// = 12 values each):
//   Low: eleven 10s and one 40 at row 4 / Low:Y1. Mean 12.5, SS = 11*2.5^2
//   + 27.5^2 = 825, SD = sqrt(75), G = 27.5/sqrt(75) = 3.17542648... — the
//   maximum attainable G for n=12 ((n-1)/sqrt(n)), so t is unbounded and
//   P = 0. After removing it iteration re-tests eleven equal 10s (SD 0,
//   stops): exactly one flagged cell.
//   High: 98,99,100,101,102,100,99,101,100,98,102,100. Mean 100, SS = 20,
//   SD = sqrt(20/11), G = 2/sqrt(20/11) = 1.48323969..., below the n=12
//   alpha=0.05 critical value (~2.85): nothing flagged.
//   Pooled (all 24 values as one sample): mean 56.25, SD 45.1001..., the
//   most extreme value is a legitimate High 102 with G = 1.0254..., below
//   the n=24 critical value: nothing flagged. The per-group run flagging
//   Low's 40 while the pooled run flags nothing is the divergence proof.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { readTable, groupsOf } from "../../src/lib/dataset";
import { tTwoSidedP } from "../../src/lib/student-t";
import { runAnalysis } from "../../src/stats";
import { runGrubbs, runRout } from "../../src/stats/column/rout";
import type { AnalysisOutcome } from "../../src/stats/types";
import {
  analysisOptionsForTable,
  analysisTypesOfferedForTable,
  tableTypesSupportingAnalysis,
} from "../../src/views/analyses/index";
import { WIZARDS } from "../../src/views/analyses/wizards";
import { GRAPHS, newGraphOptions } from "../../src/views/graphs/index";
import { paintOf } from "../../src/views/graphs/plot-helpers";
import { startR } from "../../src/stats/webr";
import type { TableData } from "../../src/store/types";

let pass = 0;
const failed: string[] = [];
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    pass++;
    console.log(`ok - ${name}`);
  } catch (err) {
    failed.push(name);
    console.log(`FAIL - ${name}\n  ${err instanceof Error ? err.message : String(err)}`);
  }
}

const near = (got: number | null | undefined, want: number, tol = 1e-6): void => {
  ok(got != null && Math.abs(got - want) <= tol, `got ${got}, want ${want} ±${tol}`);
};

/** The Grubbs grouped fixture: Low's 40 sits at row index 3, column Low:Y1
 *  (full-grid col 1, so its excluded key is "3,1"). */
const grubbsGrouped = (extra: Partial<TableData> = {}): TableData =>
  ({
    columns: ["Title", "Low:Y1", "Low:Y2", "Low:Y3", "High:Y1", "High:Y2", "High:Y3"],
    rows: [
      ["R1", "10", "10", "10", "98", "102", "100"],
      ["R2", "10", "10", "10", "99", "100", "98"],
      ["R3", "10", "10", "10", "100", "99", "102"],
      ["R4", "40", "10", "10", "101", "101", "100"],
    ],
    groups: 2,
    replicates: 3,
    ...extra,
  }) as TableData;

/** High values above in group order: Y1 column [98,99,100,101], Y2 [102,100,
 *  99,101], Y3 [100,98,102,100] — the same twelve numbers the hand math uses. */

/** The ROUT grouped fixture: varied values near 10 / 100, Low's outlier 40. */
const routGrouped = (): TableData =>
  grubbsGrouped({
    rows: [
      ["R1", "9.8", "10.2", "9.9", "99", "101", "100"],
      ["R2", "10.1", "10.0", "9.7", "100", "99", "101"],
      ["R3", "10.3", "10.0", "9.9", "99", "100", "100"],
      ["R4", "40", "10.1", "10.0", "101", "100", "99"],
    ],
  });

const must = (o: AnalysisOutcome): Exclude<AnalysisOutcome, { error: string }> => {
  if ("error" in o) throw new Error(o.error);
  return o;
};

await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));

await check("grouped tables offer Identify outliers (picker, MCP gate, catalog); summary grouped tables do not", () => {
  const values = analysisOptionsForTable("grouped").map((o) => o.value);
  ok(values.includes("outliers"), `grouped picker: ${values.join(",")}`);
  ok(analysisTypesOfferedForTable("grouped").includes("outliers"), "MCP concrete gate must offer outliers for grouped");
  ok(tableTypesSupportingAnalysis("outliers").includes("grouped"), "catalog must list grouped for outliers");
  // A table of summaries (data.summary) offers only summary-capable tests;
  // a summaries sub-column format table lists it like two-way ANOVA does and
  // the launcher/runner refuse it with the raw-replicate message (pinned
  // below) — either way its means are never tested as values.
  const summary: TableData = {
    columns: ["Title", "A:Mean", "A:SD", "A:N", "B:Mean", "B:SD", "B:N"],
    rows: [["r1", "10", "2", "4", "20", "4", "9"]],
    groups: 2,
    replicates: 3,
    summary: "sd",
  } as TableData;
  ok(
    !analysisOptionsForTable("grouped", summary).some((o) => o.value === "outliers"),
    "a grouped table of summaries has no raw values to test",
  );
});

await check(
  "Grubbs on grouped data is per-group: hand-verified G/P, Low's cell flagged with its column named, High clean",
  async () => {
    const data = grubbsGrouped();
    const out = must(await runAnalysis("outliers", data, { method: "grubbs", alpha: 0.05, iterate: true }));
    strictEqual(out.stats.find((s) => s.label === "Groups analyzed")?.value, 2);
    strictEqual(out.stats.find((s) => s.label === "Total observations")?.value, 24);
    strictEqual(out.stats.find((s) => s.label === "Outliers detected")?.value, 1);
    const byGroup = Object.fromEntries((out.outlierGroups ?? []).map((g) => [g.group, g]));
    deepStrictEqual(Object.keys(byGroup).sort(), ["High", "Low"]);
    // Low: G = 27.5/sqrt(75) by hand; the extreme attains the n=12 maximum, so P = 0.
    near(byGroup["Low"]?.grubbs?.g, 27.5 / Math.sqrt(75), 1e-9);
    strictEqual(byGroup["Low"]?.grubbs?.extreme, 40);
    // Mathematically t is unbounded here (G attains the n=12 maximum), so
    // P = 0; in floating point the denominator lands a hair above 0 and P
    // comes out ~1e-77 — pin the bound, not the last bit.
    ok((byGroup["Low"]?.grubbs?.p ?? 1) < 1e-70, `Low P: ${byGroup["Low"]?.grubbs?.p}`);
    strictEqual(byGroup["Low"]?.points, 12);
    strictEqual(byGroup["Low"]?.outliers, 1);
    strictEqual(byGroup["Low"]?.mean, 10);
    // High: G = 2/sqrt(20/11) by hand; P from the same closed form the
    // literature gives (t^2 = n(n-2)G^2/((n-1)^2-nG^2), P = n * two-sided t tail).
    const gHigh = 2 / Math.sqrt(20 / 11);
    near(byGroup["High"]?.grubbs?.g, gHigh, 1e-9);
    const t2 = (12 * 10 * gHigh * gHigh) / (121 - 12 * gHigh * gHigh);
    near(byGroup["High"]?.grubbs?.p, Math.min(1, 12 * tTwoSidedP(Math.sqrt(t2), 10)), 1e-9);
    strictEqual(byGroup["High"]?.outliers, 0);
    ok((byGroup["High"]?.grubbs?.p ?? 1) > 0.05, "High's extreme must not be significant at alpha 0.05");
    // The note names the exact cell (group, row, replicate column) so the user
    // can exclude it — a bare row number cannot identify a grouped cell.
    ok(
      (out.notes ?? "").includes(
        "Flagged as outliers (Grubbs' test, α = 0.05): Low row 4, Low:Y1 (value 40, P = 0.0000)",
      ),
      `notes: ${out.notes}`,
    );
    // Descriptives are per group, not per sub-column and not pooled.
    const desc = Object.fromEntries((out.groups ?? []).map((g) => [g.name, g]));
    deepStrictEqual(Object.keys(desc).sort(), ["High", "Low"]);
    strictEqual(desc["Low"]?.n, 12);
    near(desc["Low"]?.mean, 12.5, 1e-9);
  },
);

await check("pooled-vs-per-group divergence: one pooled sample flags nothing, per-group flags Low's 40", async () => {
  const data = grubbsGrouped();
  const cols = readTable(data).columns;
  const pooledValues = cols.flatMap((c) => c.values);
  strictEqual(pooledValues.length, 24);
  const pooled = must(
    await runGrubbs([
      { name: "All", values: pooledValues, rows: pooledValues.map((_, i) => i), cells: [], byRow: pooledValues },
    ]),
  );
  strictEqual(pooled.stats.find((s) => s.label === "Outliers detected")?.value, 0);
  // The pooled extreme is a legitimate High value (102) with hand G 45.75/45.1001...
  const mean = pooledValues.reduce((a, b) => a + b, 0) / 24;
  const sd = Math.sqrt(pooledValues.reduce((a, b) => a + (b - mean) ** 2, 0) / 23);
  near(pooled.outlierGroups?.[0]?.grubbs?.g, Math.max(...pooledValues.map((v) => Math.abs(v - mean))) / sd, 1e-9);
  const perGroup = must(await runGrubbs(cols));
  strictEqual(perGroup.stats.find((s) => s.label === "Outliers detected")?.value, 1);
  // Per GROUP (2 groups of 12), not per replicate sub-column (6 groups): on
  // the base the sub-column run also flags 1 by coincidence (Low:Y1 alone,
  // n=4), so the group count is what pins the unit.
  strictEqual(perGroup.stats.find((s) => s.label === "Groups analyzed")?.value, 2);
  strictEqual(perGroup.outlierGroups?.find((g) => g.group === "Low")?.points, 12);
});

await check(
  "ROUT on grouped data is per-group: Low's 40 flagged at Q=1, High clean, robust means near each group",
  async () => {
    const out = must(await runAnalysis("outliers", routGrouped(), { q: 1 }));
    strictEqual(out.stats.find((s) => s.label === "Groups analyzed")?.value, 2);
    strictEqual(out.stats.find((s) => s.label === "Outliers detected")?.value, 1);
    const byGroup = Object.fromEntries((out.outlierGroups ?? []).map((g) => [g.group, g]));
    deepStrictEqual(Object.keys(byGroup).sort(), ["High", "Low"]);
    strictEqual(byGroup["Low"]?.outliers, 1);
    strictEqual(byGroup["Low"]?.points, 12);
    strictEqual(byGroup["High"]?.outliers, 0);
    near(byGroup["Low"]?.robustMean, 10, 0.5);
    near(byGroup["High"]?.robustMean, 100, 0.5);
    ok((out.notes ?? "").includes("Low row 4, Low:Y1 (value 40)"), `notes: ${out.notes}`);
  },
);

await check("column tables keep the existing per-column behaviour and note format (bit-identical)", async () => {
  const data: TableData = {
    columns: ["Title", "A", "B"],
    rows: [
      [null, "1.2", "2.1"],
      [null, "1.5", "2.4"],
      [null, "1.1", "2.0"],
      [null, "1.4", "2.2"],
      [null, "9.8", "2.3"],
    ],
  } as TableData;
  const grubbs = must(await runGrubbs(readTable(data).columns, { method: "grubbs" }));
  ok(
    (grubbs.notes ?? "").includes("Flagged as outliers (Grubbs' test, α = 0.05): A row 5 (value 9.8"),
    `notes: ${grubbs.notes}`,
  );
  ok(!(grubbs.notes ?? "").includes("A:Y"), `notes must stay unqualified on a column table: ${grubbs.notes}`);
  const routData: TableData = {
    columns: ["Title", "D"],
    rows: [1, 2, 3, 4, 5, 6, 7, 8, 9, 100].map((v) => [null, String(v)]),
  } as TableData;
  const rout = must(await runRout(readTable(routData).columns, { q: 1 }));
  strictEqual(rout.stats.find((s) => s.label === "Outliers detected")?.value, 1);
  ok((rout.notes ?? "").includes("Outliers: D row 10 (value 100)."), `notes: ${rout.notes}`);
});

await check(
  "excluding the flagged cell marks it without deleting it: analysis and graph stop counting it, restoring brings it back",
  async () => {
    const data = grubbsGrouped();
    const excludedData = grubbsGrouped({ excluded: ["3,1"] });
    // No silent data loss: the stored text is untouched; only the mark differs.
    strictEqual(excludedData.rows[3][1], "40");
    deepStrictEqual(excludedData.excluded, ["3,1"]);
    const ds = readTable(excludedData);
    const low = groupsOf(ds.columns).find((g) => g.name === "Low");
    ok(low, "Low group must exist");
    strictEqual(low?.columns.flatMap((c) => c.values).length, 11);
    ok(!low?.columns.flatMap((c) => c.values).includes(40), "excluded 40 must not read as data");
    const clean = must(await runGrubbs(ds.columns, { method: "grubbs" }));
    strictEqual(clean.stats.find((s) => s.label === "Outliers detected")?.value, 0);
    strictEqual(clean.outlierGroups?.find((g) => g.group === "Low")?.points, 11);
    // Graph consistency: the grouped-box points trace is built from the same
    // reading, so the excluded point leaves the graph exactly as it leaves
    // the analysis — and returns when the mark is removed.
    const pointsOf = (d: TableData): number[] => {
      const dataset = readTable(d);
      const options = { ...newGraphOptions("grouped-box"), showPoints: true };
      const fig = GRAPHS["grouped-box"].build(dataset.columns, options, paintOf(options, 2), dataset.titles);
      return (fig.data as { y?: unknown[] }[]).flatMap((t) => (Array.isArray(t.y) ? (t.y as number[]) : []));
    };
    ok(pointsOf(data).includes(40), "graph must draw the 40 before exclusion");
    ok(!pointsOf(excludedData).includes(40), "graph must not draw the excluded 40");
    ok(pointsOf(grubbsGrouped()).includes(40), "graph must draw it again once restored (no excluded mark)");
  },
);

await check("a grouped table of summaries refuses Identify outliers instead of testing its means", async () => {
  const summary: TableData = {
    columns: ["Title", "A:Mean", "A:SD", "A:N", "B:Mean", "B:SD", "B:N"],
    rows: [
      ["r1", "10", "2", "4", "20", "4", "9"],
      ["r2", "12", "3", "4", "22", "6", "9"],
    ],
    groups: 2,
    replicates: 3,
    summaryFormat: "mean-sd-n",
  } as TableData;
  const out = await runAnalysis("outliers", summary, { method: "grubbs" });
  ok(
    "error" in out && /raw replicate/.test(out.error),
    `expected a raw-replicate refusal, got ${JSON.stringify(out).slice(0, 200)}`,
  );
});

await check(
  "params.sets scopes grouped outliers to the named groups; a single-replicate group still qualifies its note",
  async () => {
    const data = grubbsGrouped();
    const highOnly = must(await runAnalysis("outliers", data, { method: "grubbs", sets: ["High"] }));
    strictEqual(highOnly.stats.find((s) => s.label === "Groups analyzed")?.value, 1);
    strictEqual(highOnly.stats.find((s) => s.label === "Outliers detected")?.value, 0);
    deepStrictEqual(
      (highOnly.outlierGroups ?? []).map((g) => g.group),
      ["High"],
    );
    // One replicate per group: the group is still the unit, and the note still
    // names the replicate column so the cell is identifiable.
    const single: TableData = {
      columns: ["Title", "Low:Y1", "High:Y1"],
      rows: [
        ["R1", "10", "98"],
        ["R2", "10", "99"],
        ["R3", "10", "100"],
        ["R4", "40", "101"],
        ["R5", "10", "102"],
        ["R6", "10", "100"],
        ["R7", "10", "99"],
        ["R8", "10", "101"],
        ["R9", "10", "100"],
        ["R10", "10", "98"],
        ["R11", "10", "102"],
        ["R12", "10", "100"],
      ],
      groups: 2,
      replicates: 1,
    } as TableData;
    const out = must(await runAnalysis("outliers", single, { method: "grubbs" }));
    strictEqual(out.stats.find((s) => s.label === "Groups analyzed")?.value, 2);
    strictEqual(out.stats.find((s) => s.label === "Outliers detected")?.value, 1);
    ok((out.notes ?? "").includes("Low row 4, Low:Y1 (value 40"), `notes: ${out.notes}`);
  },
);

await check("the outliers wizard on a grouped table asks for groups and keeps them in params.sets", () => {
  const three: TableData = {
    columns: ["Title", "Low:Y1", "High:Y1", "Mid:Y1"],
    rows: [["R1", "10", "100", "50"]],
    groups: 3,
    replicates: 1,
  } as TableData;
  const wiz = WIZARDS["outliers"];
  ok(wiz, "outliers wizard must exist");
  const questions = wiz!.questions({}, readTable(three), "grouped").filter((q) => q !== false);
  const setsQ = questions.find((q) => q.id === "sets");
  ok(setsQ && setsQ.kind === "names", `sets question: ${JSON.stringify(setsQ)}`);
  if (setsQ?.kind === "names") deepStrictEqual(setsQ.options, ["Low", "High", "Mid"]);
  const done = wiz!.finish({ sets: ["Low", "Mid"], q: 1 }, readTable(three), "grouped");
  deepStrictEqual((done.params as { sets?: string[] } | undefined)?.sets, ["Low", "Mid"]);
});

console.log(
  `\nplane29/seq949-grouped-outliers: ${pass} passed, ${failed.length} failed${failed.length ? ` (${failed.join("; ")})` : ""}`,
);
process.exit(failed.length ? 1 : 0);
