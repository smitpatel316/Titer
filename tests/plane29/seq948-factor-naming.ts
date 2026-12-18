/// <reference types="node" />
// Seq 948 (plane29 lane A) pins: grouped ANOVA factor naming in the
// plain-words narration (conclusionOf), the Copy-Methods sentences
// (seq 942 surface), and the three-way wizard's term labels.
// Base origin/main 98bc6fce (2.9.0), re-fetched at lane start.
//
// Present/absent on base (verified in code before building):
// - two-way conclusion: generic "the groups" / "the rows" / "the row" only.
// - three-way conclusion: hardcoded "factor A" / "the A×B interaction".
// - multifactor conclusion: already names real factors via the runner's
//   term labels ("Treatment", "Treatment:Time") — pinned as already-present.
// - copy-methods: two-way / three-way / multifactor return undefined.
// - three-way wizard: "Factor A (column groups)" with no level names.
//
// Naming rules (stated here, implemented in src/lib/factor-names.ts):
// - Factor A levels: the chosen column-group names (params.sets ∩ sets
//   holding numbers, else every such set), in table order.
// - Factor B levels (two-way): titles of rows holding numbers in the chosen
//   sets; (three-way): the first band's titles, as the runner labels B.
// - Factor C levels: the row-group band names.
// - A factor is NAMED only when it has ≥2 levels, every level is non-blank,
//   and no two levels are equal. Otherwise it keeps the narration's
//   long-standing generic words ("the groups" two-way; "factor B" / the
//   lettered interactions three-way, matching the ANOVA table's term
//   labels) — duplicates never silently collide, no name is invented, and
//   an unnamed table's narration is bit-identical to base.
// - A named factor reads `the <structural> (<quoted levels>)`, listing at
//   most 4 levels, then `and N more`.
// - Every expected string below is hand-derived from these rules and the
//   fixture rows (statistic/df/P labels the runners actually emit), then
//   locked as an exact snapshot.
//
// Clean-room: fixtures are re-derived here from Titer's own runner output
// shapes and the rules above; no external source text or fixtures were used.
//
// Standalone: `node --import tsx tests/plane29/seq948-factor-naming.ts`
import { readTable } from "../../src/lib/dataset";
import { methodsSentence, COPY_METHODS_TYPES } from "../../src/lib/copy-methods";
import { conclusionOf } from "../../src/stats/report/conclusion";
import { withReport } from "../../src/stats/report/index";
import { runTwoWayAnova } from "../../src/stats/grouped/two-way-anova";
import { runThreeWayAnova } from "../../src/stats/grouped/three-way-anova";
import { runMultifactorAnova } from "../../src/stats/multiple/multifactor-anova";
import { GROUPED_WIZARDS } from "../../src/views/analyses/wizards/grouped";
import { startR } from "../../src/stats/webr";
import { fileURLToPath } from "node:url";
import type { TableData } from "../../src/store/types";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail = ""): void {
  if (cond) {
    pass++;
    console.log(`ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name} ${detail}`);
  }
}
function eq(name: string, got: unknown, want: unknown): void {
  check(name, got === want, `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
}
const has = (name: string, text: string | undefined, needle: string) =>
  check(name, !!text?.includes(needle), `got ${JSON.stringify(text)} wants ${JSON.stringify(needle)}`);
const lacks = (name: string, text: string | undefined, needle: string) =>
  check(name, !!text && !text.includes(needle), `got ${JSON.stringify(text)} must lack ${JSON.stringify(needle)}`);

/** A grouped table: `groups` column sets × 2 replicates, one row per title. */
function groupedTable(groups: string[], titles: (string | null)[], fill = "1"): TableData {
  return {
    columns: ["Title", ...groups.flatMap((g) => [`${g}:Y1`, `${g}:Y2`])],
    rows: titles.map((t) => [t, ...groups.flatMap(() => [fill, fill])]),
    groups: groups.length,
    replicates: 2,
  } as TableData;
}

function twoWayResult(pg: number, pr: number, pi?: number) {
  return {
    testType: "two-way-anova",
    subtitle: "Ordinary two-way ANOVA",
    groups: [],
    comparisons: [],
    stats: [
      { label: "Group F", value: 1 },
      { label: "Group DFn", value: 1 },
      { label: "Group P value", value: pg },
      { label: "Row F", value: 1 },
      { label: "Row DFn", value: 1 },
      { label: "Row P value", value: pr },
      ...(pi === undefined
        ? []
        : [
            { label: "Interaction F", value: 1 },
            { label: "Interaction DFn", value: 1 },
            { label: "Interaction P value", value: pi },
          ]),
    ],
  } as never;
}

const twoWay = (table: TableData, params: unknown, pg: number, pr: number, pi?: number) =>
  conclusionOf("two-way-anova", params as never, twoWayResult(pg, pr, pi), undefined, readTable(table));

// ── Two-way narration names its factors from the table ─────────────────────
{
  const table = groupedTable(["Control", "Drug"], ["Week 1", "Week 2"]);
  eq(
    "two-way: named groups+rows, interaction/group significant, rows not",
    twoWay(table, { sets: ["Control", "Drug"] }, 0.032, 0.4, 0.011),
    "The difference between the column groups (“Control” and “Drug”) depends on the rows (“Week 1” and “Week 2”) " +
      "(a significant interaction, P = 0.011): look at the comparisons within each row or group, not only at the overall effects. " +
      "Overall, the column groups (“Control” and “Drug”) differ (P = 0.032). " +
      "The data don't show an overall difference between the rows (“Week 1” and “Week 2”) (P = 0.4).",
  );
  eq(
    "two-way: unnamed rows keep structural words, groups still named",
    twoWay(table && groupedTable(["Control", "Drug"], [null, null]), undefined, 0.5, 0.011, 0.9),
    "The data don't show that the difference between the column groups (“Control” and “Drug”) depends on the row (interaction P = 0.9). " +
      "The data don't show an overall difference between the column groups (“Control” and “Drug”) (P = 0.5). " +
      "Overall, the rows differ (P = 0.011).",
  );
  const three = groupedTable(["Control", "Drug", "Treated"], ["Week 1", "Week 2"]);
  eq(
    "two-way: params.sets scopes the named groups (unscored set left out)",
    twoWay(three, { sets: ["Drug", "Treated"] }, 0.032, 0.011),
    "Overall, the column groups (“Drug” and “Treated”) differ (P = 0.032). " +
      "Overall, the rows (“Week 1” and “Week 2”) differ (P = 0.011).",
  );
  const sixRows = groupedTable(["Control", "Drug"], ["W1", "W2", "W3", "W4", "W5", "W6"]);
  eq(
    "two-way: more than 4 row titles are capped with a count",
    twoWay(sixRows, undefined, 0.032, 0.011),
    "Overall, the column groups (“Control” and “Drug”) differ (P = 0.032). " +
      "Overall, the rows (“W1”, “W2”, “W3”, “W4” and 2 more) differ (P = 0.011).",
  );
}

// Duplicate level names must not silently collide (unit pin on a hand-built
// Dataset: live grouped sets are unique by construction, so duplicates can
// only arrive through a stale/saved params shape).
{
  const table = readTable(groupedTable(["Control", "Drug"], ["Week 1", "Week 2"]));
  const dup = {
    ...table,
    sets: [
      { name: "Drug", columns: table.sets[0]!.columns },
      { name: "Drug", columns: table.sets[1]!.columns },
    ],
  } as never;
  eq(
    "two-way: duplicate group names fall back to the structural phrase",
    conclusionOf("two-way-anova", undefined, twoWayResult(0.032, 0.011), undefined, dup),
    "Overall, the groups differ (P = 0.032). Overall, the rows (“Week 1” and “Week 2”) differ (P = 0.011).",
  );
}

// ── Three-way narration names A, B, C and their interactions ───────────────
const BANDS = [
  { name: "In vitro", count: 2 },
  { name: "In vivo", count: 2 },
];
function threeWayResult(ps: Record<string, number>) {
  return {
    testType: "three-way-anova",
    subtitle: "Ordinary three-way ANOVA",
    groups: [],
    stats: Object.entries(ps).map(([term, value]) => ({ label: `${term} P value`, value })),
  } as never;
}
const ALL3 = { A: 0.032, B: 0.4, C: 0.011, "A:B": 0.9, "A:C": 0.5, "B:C": 0.9, "A:B:C": 0.9 };
const APH = "the column groups (“Control” and “Drug”)";
const BPH = "the rows (“Week 1” and “Week 2”)";
const CPH = "the row groups (“In vitro” and “In vivo”)";
const ABPH = `the interaction between ${APH} and ${BPH}`;
const ACPH = `the interaction between ${APH} and ${CPH}`;
const BCPH = `the interaction between ${BPH} and ${CPH}`;
const ABCPH = `the interaction among ${APH}, ${BPH} and ${CPH}`;
{
  const table = readTable(groupedTable(["Control", "Drug"], ["Week 1", "Week 2", "Week 3", "Week 4"]));
  eq(
    "three-way: A and C significant, named from groups/bands/titles",
    conclusionOf("three-way-anova", undefined, threeWayResult(ALL3), undefined, table, BANDS),
    `${APH} and ${CPH} affect the response (P = 0.032, P = 0.011). ` +
      `The data don't show an effect of ${BPH}, ${ABPH}, ${ACPH}, ${BCPH} and ${ABCPH}.`,
  );
  const none = { A: 0.9, B: 0.9, C: 0.9, "A:B": 0.9, "A:C": 0.9, "B:C": 0.9, "A:B:C": 0.9 };
  eq(
    "three-way: nothing significant names every main effect",
    conclusionOf("three-way-anova", undefined, threeWayResult(none), undefined, table, BANDS),
    `The data don't show an effect of ${APH}, ${BPH} and ${CPH}, or of any interaction between them.`,
  );
  eq(
    "three-way: without rowGroups, B/C keep their letters, A still named",
    conclusionOf("three-way-anova", undefined, threeWayResult(ALL3), undefined, table),
    `${APH} and factor C affect the response (P = 0.032, P = 0.011). ` +
      `The data don't show an effect of factor B, the interaction between ${APH} and factor B, ` +
      `the interaction between ${APH} and factor C, the B×C interaction ` +
      `and the interaction among ${APH}, factor B and factor C.`,
  );
  const blankB = readTable(groupedTable(["Control", "Drug"], [null, null, "Week 3", "Week 4"]));
  const text = conclusionOf("three-way-anova", undefined, threeWayResult(ALL3), undefined, blankB, BANDS);
  has("three-way: blank first-band title leaves B at its letter", text, "effect of factor B,");
  lacks("three-way: blank first-band title is never invented as “Row 1”", text, "“Row 1”");
}

// ── Multifactor: already named on base (pin honestly, no behaviour change) ─
{
  const result = {
    testType: "multifactor-anova",
    groups: [],
    stats: [
      { label: "Treatment P value", value: 0.4 },
      { label: "Time P value", value: 0.011 },
      { label: "Treatment:Time P value", value: 0.9 },
    ],
  } as never;
  eq(
    "multifactor: conclusion already names its real factors (base behaviour)",
    conclusionOf("multifactor-anova", { response: "Resp", factors: ["Treatment", "Time"] } as never, result, undefined, {} as never),
    "“Time” affects “Resp” (P = 0.011). The data don't show an effect of “Treatment” and “Treatment:Time”.",
  );
  // Clean control: the untouched one-way case reads exactly as before.
  const oneWay = {
    testType: "anova",
    groups: [{ name: "A" }, { name: "B" }, { name: "C" }],
    comparisons: [],
    stats: [
      { label: "P value", value: 0.032 },
      { label: "R squared (eta squared)", value: 0.25 },
    ],
  } as never;
  eq(
    "control: one-way ANOVA narration unchanged",
    conclusionOf("anova", undefined, oneWay, undefined, {} as never),
    "At least one group's mean differs from the others (P = 0.032). " +
      "The differences between the groups account for 25% of all the variation in the values (R²).",
  );
}

// ── Copy-Methods sentences name the effects the result carries ─────────────
// methodsSentence reads only (params, result): the column groups come from
// result.groups; rows/row groups are not carried by a finished result, so
// they keep their structural words (stated limitation, pinned below).
const grpNames = (names: string[]) => names.map((name) => ({ name, n: 4, mean: 1 })) as never;
function cmTwoWay(subtitle: string, rows: [string, number, number, number, number?][], dfdResid?: number) {
  const stats: { label: string; value: number }[] = [];
  for (const [e, f, dfn, pv, dfd] of rows) {
    stats.push({ label: `${e} F`, value: f }, { label: `${e} DFn`, value: dfn }, { label: `${e} P value`, value: pv });
    if (dfd !== undefined) stats.push({ label: `${e} DFd`, value: dfd });
  }
  if (dfdResid !== undefined) stats.push({ label: "DFd (residual)", value: dfdResid });
  return { testType: "two-way-anova", subtitle, groups: grpNames(["Control", "Drug"]), stats } as never;
}
{
  eq(
    "copy-methods two-way ordinary: F per effect, shared residual df",
    methodsSentence(
      "two-way-anova",
      undefined,
      cmTwoWay("Ordinary two-way ANOVA", [["Group", 4.2, 1, 0.052], ["Row", 9.1, 1, 0.011], ["Interaction", 0.85, 1, 0.375]], 12),
    ),
    "A two-way ANOVA examined the column groups (“Control” and “Drug”) and the rows: " +
      "the effect of the column groups was F(1, 12) = 4.20, p = .052; the effect of the rows was F(1, 12) = 9.10, p = .011; " +
      "the interaction was F(1, 12) = 0.85, p = .375.",
  );
  eq(
    "copy-methods two-way repeated-measures: per-effect df",
    methodsSentence(
      "two-way-anova",
      undefined,
      cmTwoWay(
        "Repeated-measures two-way ANOVA",
        [["Group", 4.2, 1, 0.052, 14], ["Row", 9.1, 1, 0.011, 28], ["Interaction", 0.85, 1, 0.375, 28]],
      ),
    ),
    "A repeated-measures two-way ANOVA examined the column groups (“Control” and “Drug”) and the rows: " +
      "the effect of the column groups was F(1, 14) = 4.20, p = .052; the effect of the rows was F(1, 28) = 9.10, p = .011; " +
      "the interaction was F(1, 28) = 0.85, p = .375.",
  );
  const srh = {
    testType: "two-way-anova",
    subtitle: "Scheirer-Ray-Hare test",
    groups: grpNames(["Control", "Drug"]),
    stats: [
      { label: "Group H", value: 3.1 }, { label: "Group DFn", value: 1 }, { label: "Group P value", value: 0.078 },
      { label: "Row H", value: 12.4 }, { label: "Row DFn", value: 1 }, { label: "Row P value", value: 0.001 },
      { label: "Interaction H", value: 0.2 }, { label: "Interaction DFn", value: 1 }, { label: "Interaction P value", value: 0.655 },
    ],
  } as never;
  eq(
    "copy-methods Scheirer-Ray-Hare: H per effect, no dfd invented",
    methodsSentence("two-way-anova", undefined, srh),
    "A Scheirer-Ray-Hare test examined the column groups (“Control” and “Drug”) and the rows: " +
      "the effect of the column groups was H(1) = 3.10, p = .078; the effect of the rows was H(1) = 12.40, p = .001; " +
      "the interaction was H(1) = 0.20, p = .655.",
  );
  eq(
    "copy-methods two-way without any DFd: no faithful sentence",
    methodsSentence("two-way-anova", undefined, cmTwoWay("Ordinary two-way ANOVA", [["Group", 4.2, 1, 0.052], ["Row", 9.1, 1, 0.011]])),
    undefined,
  );
  const threeStats: { label: string; value: number }[] = [];
  for (const [t, f, pv] of [["A", 4.2, 0.052], ["B", 0.5, 0.49], ["C", 9.1, 0.011], ["A:B", 0.85, 0.375], ["A:C", 2.0, 0.17], ["B:C", 0.1, 0.75], ["A:B:C", 0.3, 0.59]] as [string, number, number][]) {
    threeStats.push({ label: `${t} F`, value: f }, { label: `${t} DFn`, value: 1 }, { label: `${t} P value`, value: pv });
  }
  threeStats.push({ label: "DFd (residual)", value: 24 });
  const threeRes = { testType: "three-way-anova", groups: grpNames(["Control", "Drug"]), stats: threeStats } as never;
  eq(
    "copy-methods three-way: every term with its F, named where carried",
    methodsSentence("three-way-anova", undefined, threeRes),
    "A three-way ANOVA tested every main effect and interaction: " +
      "the column groups (“Control” and “Drug”): F(1, 24) = 4.20, p = .052; the rows: F(1, 24) = 0.50, p = .490; " +
      "the row groups: F(1, 24) = 9.10, p = .011; " +
      "the interaction between the column groups (“Control” and “Drug”) and the rows: F(1, 24) = 0.85, p = .375; " +
      "the interaction between the column groups (“Control” and “Drug”) and the row groups: F(1, 24) = 2.00, p = .170; " +
      "the interaction between the rows and the row groups: F(1, 24) = 0.10, p = .750; " +
      "the interaction among the column groups (“Control” and “Drug”), the rows and the row groups: F(1, 24) = 0.30, p = .590.",
  );
  const multiRes = {
    testType: "multifactor-anova",
    groups: [],
    stats: [
      { label: "Treatment F", value: 2.5 }, { label: "Treatment DFn", value: 1 }, { label: "Treatment P value", value: 0.131 },
      { label: "Time F", value: 9.1 }, { label: "Time DFn", value: 1 }, { label: "Time P value", value: 0.008 },
      { label: "Treatment:Time F", value: 0.4 }, { label: "Treatment:Time DFn", value: 1 }, { label: "Treatment:Time P value", value: 0.535 },
      { label: "DFd (residual)", value: 16 },
    ],
  } as never;
  eq(
    "copy-methods multifactor: real factor names, response named",
    methodsSentence("multifactor-anova", { response: "Resp", factors: ["Treatment", "Time"] } as never, multiRes),
    "A multifactor ANOVA examined the effects of “Treatment” and “Time” on “Resp”: " +
      "Treatment: F(1, 16) = 2.50, p = .131; Time: F(1, 16) = 9.10, p = .008; Treatment:Time: F(1, 16) = 0.40, p = .535.",
  );
  const before = JSON.stringify(threeRes);
  methodsSentence("three-way-anova", undefined, threeRes);
  eq("copy-methods never mutates the result", JSON.stringify(threeRes), before);
  check(
    "copy-methods types now include the three grouped ANOVAs",
    (COPY_METHODS_TYPES as string[]).includes("two-way-anova") &&
      (COPY_METHODS_TYPES as string[]).includes("three-way-anova") &&
      (COPY_METHODS_TYPES as string[]).includes("multifactor-anova"),
  );
  eq(
    "copy-methods unsupported type still offers no sentence",
    methodsSentence("descriptive-statistics", undefined, { testType: "descriptive-statistics", groups: [], stats: [] } as never),
    undefined,
  );
}

// ── Three-way wizard term labels name the table's levels (values unchanged) ─
{
  const table = readTable(groupedTable(["Control", "Drug"], ["Week 1", "Week 2", "Week 3", "Week 4"]));
  const questions = GROUPED_WIZARDS["three-way-anova"]!.questions({ posthoc: "tukey" }, table, "grouped", BANDS);
  const term = questions.find((q) => q && "id" in q && q.id === "posthocTerm") as
    | { options?: { value: string; label: string }[] }
    | undefined;
  const opts = term?.options ?? [];
  eq(
    "wizard three-way: term values unchanged",
    opts.map((o) => o.value).join(","),
    "A,B,C,A:B,A:C,B:C,A:B:C",
  );
  has("wizard three-way: Factor A label names the column groups", opts[0]?.label, "column groups “Control” and “Drug”");
  has("wizard three-way: Factor C label names the row groups", opts[2]?.label, "row groups “In vitro” and “In vivo”");
  eq("wizard three-way: interaction labels keep their letters", opts[3]?.label, "Interaction A:B");
}

// ── Generate-to-results: real runners → withReport names the factors ────────
async function generate(): Promise<void> {
  await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));
  const data2: TableData = {
    columns: ["Title", "Control:Y1", "Control:Y2", "Drug:Y1", "Drug:Y2"],
    rows: [
      ["Week 1", "1", "2", "5", "6"],
      ["Week 2", "3", "8", "9", "4"],
    ],
    groups: 2,
    replicates: 2,
  } as TableData;
  const table2 = readTable(data2);
  const params2 = { design: "ordinary", posthoc: "none", posthocTarget: "groups" } as never;
  const out2 = await runTwoWayAnova(table2.columns, params2, table2.titles);
  check("generate two-way: runner runs", !("error" in out2), "error" in out2 ? out2.error : "");
  if (!("error" in out2)) {
    const reported = await withReport("two-way-anova", params2, data2, table2.columns, out2);
    has("generate two-way: summary names the column groups", reported.summary, "“Control”");
    has("generate two-way: summary names the second group", reported.summary, "“Drug”");
    has("generate two-way: summary names the rows", reported.summary, "“Week 1”");
    lacks("generate two-way: summary has no generic Factor A/B", reported.summary, "Factor A");
    has("generate two-way: copy-methods names the groups", methodsSentence("two-way-anova", params2, reported), "“Control” and “Drug”");
  }

  const data3: TableData = {
    columns: ["Title", "Control:Y1", "Control:Y2", "Drug:Y1", "Drug:Y2"],
    rows: [
      ["Week 1", "1", "2", "5", "6"],
      ["Week 2", "3", "8", "9", "4"],
      ["Week 1", "2", "3", "6", "7"],
      ["Week 2", "4", "9", "10", "5"],
    ],
    groups: 2,
    replicates: 2,
    rowGroups: BANDS,
  } as TableData;
  const table3 = readTable(data3);
  const params3 = { posthoc: "none" } as never;
  const out3 = await runThreeWayAnova(table3.columns, params3, table3.titles, BANDS);
  check("generate three-way: runner runs", !("error" in out3), "error" in out3 ? out3.error : "");
  if (!("error" in out3)) {
    const reported = await withReport("three-way-anova", params3, data3, table3.columns, out3);
    has("generate three-way: summary names the row groups", reported.summary, "“In vitro”");
    has("generate three-way: summary names the second band", reported.summary, "“In vivo”");
    has("generate three-way: summary names the column groups", reported.summary, "“Drug”");
    lacks("generate three-way: summary has no “factor A”", reported.summary, "factor A");
  }

  const mvRows: (string | null)[][] = [];
  for (const tr of ["A", "B"]) for (const ti of ["X", "Y"]) for (let r = 0; r < 3; r++) {
    mvRows.push([null, String(10 + (tr === "B" ? 5 : 0) + (ti === "Y" ? 2 : 0) + r), tr, ti]);
  }
  const dataM: TableData = { columns: ["Title", "Resp", "Treatment", "Time"], rows: mvRows } as TableData;
  const colsM = readTable(dataM).columns;
  const paramsM = { response: "Resp", factors: ["Treatment", "Time"], posthoc: "none" } as never;
  const outM = await runMultifactorAnova(colsM, paramsM);
  check("generate multifactor: runner runs", !("error" in outM), "error" in outM ? outM.error : "");
  if (!("error" in outM)) {
    const reported = await withReport("multifactor-anova", paramsM, dataM, colsM, outM);
    has("generate multifactor: summary names Treatment", reported.summary, "Treatment");
    has("generate multifactor: copy-methods names the factors", methodsSentence("multifactor-anova", paramsM, reported), "“Treatment” and “Time”");
  }
}

generate()
  .then(() => {
    console.log(`\nseq948-factor-naming: ${pass} pass, ${fail} fail`);
    process.exit(fail ? 1 : 0);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
