// Lane F (Plane Round 2) pins: heatmap / Multiple-Variables grouping.
// Run: node --import tsx tests/plane2/heatmap-mv-grouping.ts
// Seq interpretations (no seq text in repo; scopes from Round 1 PRs #137/#138):
//  359 grouping relations — one coherent reading of which MV variables group
//      rows, by which levels: levels merge case-insensitively everywhere
//      (dataset levelsOf, the two local copies, predictors, runners), cards
//      assign rows by canonical level, and groupingsOf names the relations.
//  358 remainder (#137: calculated-ness not carried on Dataset readings) —
//      Column.calculated carries the formula through both dataset readings.
//  357 remainder (#137 heatmap format shipped there) — a label-typed column
//      never becomes a heatmap (or MV strip) column.
//  361 parts-of-whole completion (#138 shipped the template) — the Series
//      list names every category row the builders paint (blank-title fallback
//      and duplicate-title keys included), and a negative part on the stacked
//      bar is named on the figure.
import * as ds from "../../src/lib/dataset";
import { readTable, levelsOf } from "../../src/lib/dataset";
import { GRAPHS, choosableSets, graphSeriesDataset, newGraphOptions, plotColumns } from "../../src/views/graphs";
import { paintOf } from "../../src/views/graphs/plot-helpers";
import { renameColumn } from "../../src/views/tables/table-data";
import { labelVariableOf } from "../../src/lib/variable-types";
import { compareTwoGroupsSpec } from "../../src/stats/column/compare-two-groups";
import { survivalGroups } from "../../src/stats/survival/base";
import { expandDesign, levelsOnRows } from "../../src/stats/multiple/predictors";
import { runExtractRearrange } from "../../src/stats/multiple/extract-rearrange";
import { runAnalysis } from "../../src/stats";
import { groupingNames } from "../../src/views/analyses/wizards/shared";
import type { TableData } from "../../src/store/types";

// New in this lane; read off the namespace so the base run reports pins
// instead of dying at link time on the missing exports.
type Grouping = { name: string; levels: string[]; variableType?: string; manual: boolean };
const canonicalLevelOf = (
  ds as unknown as {
    canonicalLevelOf?: (levels: readonly string[], text: string | null | undefined) => string | undefined;
  }
).canonicalLevelOf;
const groupingsOf = (ds as unknown as { groupingsOf?: (d: ReturnType<typeof readTable>) => Grouping[] }).groupingsOf;

let failures = 0;
function check(name: string, cond: boolean, detail = ""): void {
  if (cond) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ── Fixtures ──────────────────────────────────────────────────────────────
// One MV table: a categorical grouping variable with case-variant spellings,
// a continuous response, a numeric ID column hand-typed Label, and a
// calculated variable over the response.
const mv: TableData = {
  columns: ["Title", "Sex", "Resp", "IDnum", "Calc"],
  rows: [
    [null, "Male", "10", "101", "20"],
    [null, "male", "20", "102", "40"],
    [null, "Female", "30", "103", "60"],
    [null, "FEMALE", "40", "104", "80"],
  ],
  variableTypes: {
    Sex: { type: "categorical", manual: true },
    IDnum: { type: "label", manual: true },
  },
  levelOrder: { Sex: ["female", "male"] },
  labelVariable: "IDnum",
  calculated: [{ name: "Calc", formula: "Resp * 2" }],
};
const mvDs = readTable(mv);
const col = (name: string) => mvDs.columns.find((c) => c.name === name)!;

// ── 359: levels merge case-insensitively, in stored order ─────────────────
check("359 levelsOf merges case variants (first-seen spelling)", eq(levelsOf(col("Sex")), ["Female", "Male"]), JSON.stringify(levelsOf(col("Sex"))));
check(
  "359 canonicalLevelOf resolves case + blanks",
  typeof canonicalLevelOf === "function" &&
    canonicalLevelOf(["Male", "Female"], " male ") === "Male" &&
    canonicalLevelOf(["Male", "Female"], "FEMALE") === "Female" &&
    canonicalLevelOf(["Male"], "") === undefined &&
    canonicalLevelOf(["Male"], null) === undefined,
);
const plain = readTable({ columns: ["Title", "G"], rows: [["a", "Control"], ["b", "Treated"], ["c", "Control"]] });
check("359 ordinary levels unchanged", eq(levelsOf(plain.columns[0]!), ["Control", "Treated"]));

// ── 359: the grouping-relation surface ────────────────────────────────────
const groupings = typeof groupingsOf === "function" ? groupingsOf(mvDs) : [];
check(
  "359 groupingsOf excludes the label variable; Sex levels in stored order",
  eq(groupings.find((g) => g.name === "Sex"), {
    name: "Sex",
    levels: ["Female", "Male"],
    variableType: "categorical",
    manual: true,
  }) && !groupings.some((g) => g.name === "IDnum"),
  JSON.stringify(groupings),
);
check(
  "359 groupingsOf agrees with the survival wizard's groupingNames",
  eq(groupings.map((g) => g.name).sort(), groupingNames(mvDs, []).sort()),
  `${JSON.stringify(groupings.map((g) => g.name))} vs ${JSON.stringify(groupingNames(mvDs, []))}`,
);

// ── 359: runners pool case-variant rows ───────────────────────────────────
// compare-two-groups check path (pure): 3 spellings would read as 3 levels.
const ctg = compareTwoGroupsSpec.check!(mvDs.columns, {
  paired: false,
  gaussian: false,
  lognormal: false,
  equalVariance: true,
  tails: "two-sided",
  ratio: false,
  response: "Resp",
  groupBy: "Sex",
} as never);
check("359 t-test grouping pools Male/male (no level-count error)", ctg === undefined, String(ctg));
// survival groups (pure): two pooled groups of two subjects each.
const surv2 = survivalGroups(
  readTable({
    columns: ["Title", "Time", "Event", "Sex"],
    rows: [
      [null, "5", "1", "Male"],
      [null, "5", "0", "male"],
      [null, "9", "1", "Female"],
      [null, "9", "1", "female"],
    ],
    variableTypes: { Sex: { type: "categorical", manual: true } },
  }).columns,
  { time: "Time", status: "Event", groupBy: "Sex" },
);
check(
  "359 survival groups pool case variants",
  !("error" in surv2) &&
    eq(
      surv2.map((g) => [g.name, g.x, g.y]),
      [
        ["Male", [5, 5], [1, 0]],
        ["Female", [9, 9], [1, 1]],
      ],
    ),
  JSON.stringify(surv2),
);
// predictors: dummy coding pools case variants, reference is first merged level.
const predLevels = levelsOnRows(col("Sex"), [0, 1, 2, 3]);
const design = expandDesign([col("Sex")], [0, 1, 2, 3], true);
const dummy = design.design.find((d) => d.kind === "dummy");
check(
  "359 regression dummy-coding pools case variants",
  eq(predLevels, ["Female", "Male"]) && dummy?.level === "Male" && eq(dummy?.values, [1, 1, 0, 0]),
  `${JSON.stringify(predLevels)} ${JSON.stringify(design.design)}`,
);

// ── 359: extract-rearrange + multifactor (async runners, pure checks) ─────
const extracted = await runExtractRearrange(
  mvDs.columns,
  { target: "column", response: "Resp", grouping: "Sex" },
  mvDs.titles,
);
const extTable = !("error" in extracted) ? extracted.extracted?.table : undefined;
check(
  "359 extract-rearrange pools grouping levels into 2 data sets",
  !!extTable && eq(extTable.columns, ["Title", "Female", "Male"]),
  extTable ? JSON.stringify(extTable.columns) : JSON.stringify(extracted),
);
const mf = await runAnalysis("multifactor-anova", {
  columns: ["Title", "Sex", "Resp"],
  rows: [
    [null, "Male", "1"],
    [null, "male", "2"],
  ],
  variableTypes: { Sex: { type: "categorical", manual: true } },
}, { response: "Resp", factors: ["Sex"], posthoc: "none" } as never);
check(
  "359 multifactor pools case variants (one merged level refuses as such)",
  "error" in mf && mf.error.includes("only one level"),
  "error" in mf ? mf.error : "ran without the pooled-level refusal",
);

// ── 358: calculated-ness rides the Dataset reading ────────────────────────
check("358 full reading carries the formula on its column", col("Calc").calculated === "Resp * 2", String(col("Calc").calculated));
check("358 typed columns carry no formula", col("Resp").calculated === undefined && col("Sex").calculated === undefined);
// Incremental reading: a one-cell edit (diff-proven) keeps it; a formula-only
// edit updates it even though no cell moves.
const mvEdit = { ...mv, rows: mv.rows.map((r, i) => (i === 0 ? [r[0], r[1], "11", r[3], r[4]] : r)) };
check("358 incremental reading keeps the formula", readTable(mvEdit).columns.find((c) => c.name === "Calc")!.calculated === "Resp * 2");
const mvFormula = { ...mv, calculated: [{ name: "Calc", formula: "Resp * 3" }] };
check(
  "358 formula-only edit reaches the reading",
  readTable(mvFormula).columns.find((c) => c.name === "Calc")!.calculated === "Resp * 3",
);
// Identity through rename (the name-keyed model 358 already had, pinned):
// renaming the source remaps the formula; renaming the variable moves its
// formula, type, level order and label choice with it.
const renamedSource = renameColumn(mv, 2, "Response");
check(
  "358 rename remaps formula references",
  readTable(renamedSource).columns.find((c) => c.name === "Calc")!.calculated === "Response * 2",
);
const renamedVar = renameColumn(mv, 4, "Calc2");
check(
  "358 rename carries the calculated variable",
  readTable(renamedVar).columns.find((c) => c.name === "Calc2")!.calculated === "Resp * 2",
);
const renamedSex = renameColumn(mv, 1, "Gender");
check(
  "358 rename carries type + level order",
  readTable(renamedSex).variableTypes?.["Gender"]?.type === "categorical" &&
    eq(readTable(renamedSex).columns.find((c) => c.name === "Gender")!.levelOrder, ["female", "male"]),
);
check("358 label choice follows its column's rename", labelVariableOf(renameColumn(mv, 3, "Subject")) === "Subject");

// ── 357: a label column never becomes a heatmap / MV-strip column ─────────
const heatNames = plotColumns(mvDs, "heatmap", newGraphOptions("heatmap"), "multiple").map((c) => c.name);
check("357 MV heatmap excludes the label column", eq(heatNames, ["Resp", "Calc"]), JSON.stringify(heatNames));
const stripNames = plotColumns(mvDs, "mv-strip-plot", newGraphOptions("mv-strip-plot"), "multiple").map((c) => c.name);
check("357 MV strip plot excludes the label column", !stripNames.includes("IDnum") && stripNames.includes("Resp"), JSON.stringify(stripNames));
check(
  "357 dataset picker for the strip plot excludes the label set",
  !choosableSets("mv-strip-plot", mvDs, "multiple").includes("IDnum"),
  JSON.stringify(choosableSets("mv-strip-plot", mvDs, "multiple")),
);
// Ordinary heatmaps (grouped table, no variable types) are untouched.
const groupedDs = readTable({
  columns: ["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"],
  rows: [
    [null, "1", "2", "3", "4"],
    [null, "5", "6", "7", "8"],
  ],
  groups: 2,
  replicates: 2,
});
check(
  "357 grouped heatmap columns unchanged",
  eq(plotColumns(groupedDs, "heatmap", newGraphOptions("heatmap"), "grouped").map((c) => c.name), ["A", "B"]),
);

// ── 361: parts-of-whole series keys + negative note ───────────────────────
const pow: TableData = {
  columns: ["Title", "Share"],
  rows: [
    ["A", "30"],
    [null, "20"],
    ["A", "50"],
  ],
};
const powDs = readTable(pow);
const powOpts = newGraphOptions("pie");
const series = graphSeriesDataset("pie", powDs, "parts-of-whole", powOpts);
check(
  "361 pow series list names every painted category (blank fallback, duplicate key)",
  eq(series, ["A", "2", "A\u2060"]),
  JSON.stringify(series),
);
const powPaint = paintOf(powOpts, series.length, series);
const pieFig = GRAPHS["pie"].build(powDs.numeric, powOpts, powPaint, powDs.titles, undefined, "parts-of-whole");
const pieTrace = (pieFig.data[0] ?? {}) as { labels?: string[] };
check("361 pow pie labels match the series keys", eq(pieTrace.labels, series), JSON.stringify(pieTrace.labels));

const negPow = readTable({
  columns: ["Title", "Share"],
  rows: [
    ["A", "30"],
    ["B", "-10"],
    ["C", "20"],
  ],
});
const stackedOpts = newGraphOptions("pow-stacked");
const stackedFig = GRAPHS["pow-stacked"].build(negPow.numeric, stackedOpts, paintOf(stackedOpts, 3), negPow.titles, undefined, "parts-of-whole");
check(
  "361 stacked bar names a negative part on the figure",
  JSON.stringify(stackedFig).toLowerCase().includes("negative"),
);
const posFig = GRAPHS["pow-stacked"].build(powDs.numeric, stackedOpts, paintOf(stackedOpts, 3), powDs.titles, undefined, "parts-of-whole");
check("361 stacked bar stays quiet without negatives", !JSON.stringify(posFig).toLowerCase().includes("negative"));

// ── 359: bubble text colours pool case variants ───────────────────────────
const bubbleOpts = { ...newGraphOptions("bubble-plot"), xVariable: "Resp", yVariable: "Calc", bubbleColorVariable: "Sex" };
const bubbleCols = plotColumns(mvDs, "bubble-plot", bubbleOpts, "multiple");
const bubbleFig = GRAPHS["bubble-plot"].build(bubbleCols, bubbleOpts, paintOf(bubbleOpts, 1), mvDs.titles, undefined, "multiple");
const bubbleColors = ((bubbleFig.data[0] as { marker?: { color?: string[] } } | undefined)?.marker?.color ?? []) as string[];
check(
  "359 bubble text colour pools Male/male into one colour",
  bubbleColors.length === 4 && bubbleColors[0] === bubbleColors[1] && bubbleColors[2] === bubbleColors[3] && bubbleColors[0] !== bubbleColors[2],
  JSON.stringify(bubbleColors),
);

console.log(failures ? `\n${failures} FAILURE(S)` : "\nALL PASS");
process.exit(failures ? 1 : 0);
