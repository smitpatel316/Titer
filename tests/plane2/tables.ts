/// <reference types="node" />
// Lane C (Tables surface, seq 334, 335, 336, 338, 337, 339, 328, 330) pins.
// Run: node --import tsx tests/plane2/tables.ts
// Every pin here FAILS on the base (the exports do not exist there) and
// passes on the lane head. Ordinary results are bit-identical: the pins
// also assert the pre-existing behaviours the lane must not move (plain
// HTML paste without spans, sub/super-only labels, undeclared columns).
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { parseProjectFile, serializeProjectFile } from "../../src/lib/project-file";
import { formatLabelForPlotly, formatLabelNodes, richTitleSegments } from "../../src/lib/label-format";
import { followTable } from "../../src/store/references";
import type { ProjectNode, TableData } from "../../src/store/types";
import {
  checkPrismCompatibility,
  checkTableCompatibility,
  deleteColumns,
  integerBlockProblems,
  integerEntryProblem,
  isIntegralEntry,
  isIntegerColumn,
  newGroupedTable,
  newNestedTable,
  parseClipboardHTML,
  pasteSpecialBlock,
  renameColumn,
  renameSubcolumn,
  rowOrderForSort,
  rowsSortedMove,
  setIntegerColumn,
  sortRowsByColumn,
  toTSV,
} from "../../src/views/tables/table-data";

let passed = 0;
const pin = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
};

const col = (d: TableData, c: number) => d.rows.map((r) => r[c]);
const roundTrip = (data: TableData) => {
  const node: ProjectNode = { id: "t1", type: "table", name: "T", parentId: null, tableType: "column", data };
  const text = serializeProjectFile({ nodes: { t1: node }, rootOrder: ["t1"], childOrder: {}, activeNodeId: "t1" });
  const read = parseProjectFile(JSON.parse(text));
  if ("error" in read) throw new Error(read.error);
  return (read.project.nodes["t1"] as ProjectNode).data!;
};

// ── 334 sort rows by a column ────────────────────────────────────────────
const sortable: TableData = {
  columns: ["Title", "A", "B"],
  rows: [
    ["r2", "10", "x"],
    ["r1", "2", "y"],
    ["r3", null, "z"],
    ["r4", "2", "w"],
  ],
  excluded: ["0,1"],
  cellBackgrounds: { "1,2": "yellow" },
};
pin("334 asc: numeric order, ties stable, blanks last, marks follow their cells", () => {
  const s = sortRowsByColumn(sortable, 1, "asc");
  deepStrictEqual(col(s, 0), ["r1", "r4", "r2", "r3"]);
  deepStrictEqual(col(s, 1), ["2", "2", "10", null]);
  deepStrictEqual(s.excluded, ["2,1"]); // was row 0 ("10"), now row 2
  deepStrictEqual(s.cellBackgrounds, { "0,2": "yellow" });
});
pin("334 desc: blanks still last", () => {
  const s = sortRowsByColumn(sortable, 1, "desc");
  deepStrictEqual(col(s, 0), ["r2", "r1", "r4", "r3"]);
});
pin("334 text column sorts lexically; move maps every row to its new index", () => {
  const s = sortRowsByColumn(sortable, 2, "asc");
  deepStrictEqual(col(s, 2), ["w", "x", "y", "z"]);
  const move = rowsSortedMove(sortable, 1, "asc");
  ok(move.rows);
  deepStrictEqual([0, 1, 2, 3].map((r) => move.rows!(r)), [2, 0, 3, 1]);
  const node: ProjectNode = {
    id: "g1", type: "graph", name: "G", parentId: "t1", graphType: "xy-scatter",
    graphOptions: { points: { "A#0": { color: "#f00" } } } as never,
  };
  const followed = followTable(node, move, sortRowsByColumn(sortable, 1, "asc").columns);
  deepStrictEqual(Object.keys(followed.graphOptions!.points!), ["A#2"]);
});
pin("334 refusals: row bands and a missing column return the table unchanged", () => {
  const banded: TableData = { ...sortable, rowGroups: [{ name: "WT", count: 4 }] };
  strictEqual(sortRowsByColumn(banded, 1, "asc"), banded);
  strictEqual(rowOrderForSort(banded, 1, "asc"), null);
  strictEqual(sortRowsByColumn(sortable, 9, "asc"), sortable);
  strictEqual(sortRowsByColumn(sortable, 0, "asc"), sortable);
});
pin("334 linked paste anchor follows its row", () => {
  const linked: TableData = {
    ...sortable,
    linkedPaste: { sourcePath: "/tmp/x.csv", sourceName: "x.csv", kind: "csv", row: 0, col: 1, rows: 1, cols: 1, autoUpdate: true },
  };
  strictEqual(sortRowsByColumn(linked, 1, "asc").linkedPaste?.row, 2);
});

// ── 335 subcolumn titles ─────────────────────────────────────────────────
pin("335 grouped: rename one subcolumn's suffix, prefix and neighbours stay", () => {
  const g = newGroupedTable(2, 2);
  const renamed = renameSubcolumn(g, 2, "Rep A"); // A:Y2
  strictEqual(renamed.columns[2], "A:Rep A");
  strictEqual(renamed.columns[1], "A:Y1");
  strictEqual(renamed.columns[4], "B:Y2");
  strictEqual(renameSubcolumn(g, 1, "bad:title"), g);
  strictEqual(renameSubcolumn(g, 1, "  "), g);
  strictEqual(renameSubcolumn(g, 1, "Y2"), g); // would duplicate A:Y2
  strictEqual(renameSubcolumn(g, 0, "X"), g); // Title has no subcolumn
});
pin("335 nested: rename a replicate suffix; widths/decimals/integer follow the name", () => {
  const n = newNestedTable(1, 1, 2); // Title, A:S1:R1, A:S1:R2
  const marked: TableData = { ...n, widths: { "A:S1:R2": 99 }, decimals: { "A:S1:R2": 2 }, integerColumns: { "A:S1:R2": true } };
  const renamed = renameSubcolumn(marked, 2, "Rep A");
  strictEqual(renamed.columns[2], "A:S1:Rep A");
  deepStrictEqual(renamed.widths, { "A:S1:Rep A": 99 });
  deepStrictEqual(renamed.decimals, { "A:S1:Rep A": 2 });
  deepStrictEqual(renamed.integerColumns, { "A:S1:Rep A": true });
});

// ── 336 rich titles ──────────────────────────────────────────────────────
pin("336 segments: bold/italic markers, unmatched and escaped stay literal", () => {
  deepStrictEqual(richTitleSegments("**Dose** (µM)"), [
    { text: "Dose", bold: true },
    { text: " (µM)" },
  ]);
  deepStrictEqual(richTitleSegments("*log* conc"), [
    { text: "log", italic: true },
    { text: " conc" },
  ]);
  deepStrictEqual(richTitleSegments("p*"), [{ text: "p*" }]);
  deepStrictEqual(richTitleSegments("A\\*B"), [{ text: "A\\*B" }]);
  deepStrictEqual(richTitleSegments("**"), [{ text: "**" }]);
});
pin("336 render: Plotly and React convert bold/italic and compose with sub/super", () => {
  strictEqual(formatLabelForPlotly("**Dose**"), "<b>Dose</b>");
  strictEqual(formatLabelForPlotly("*log*"), "<i>log</i>");
  strictEqual(formatLabelForPlotly("**H_2O**"), "<b>H<sub>2</sub>O</b>");
  strictEqual(formatLabelForPlotly("plain"), "plain");
  strictEqual(formatLabelForPlotly("GFP^hi"), "GFP<sup>hi</sup>");
  const nodes = formatLabelNodes("**H_2O** plain");
  const tags = nodes.map((n) => (typeof n === "string" ? n : (n as { type: unknown }).type));
  ok(tags.includes("strong"));
  const strong = nodes.find((n) => typeof n !== "string") as { props: { children: unknown } };
  ok(Array.isArray(strong.props.children));
});
pin("336 plain fallback: stored title and text export keep the literal markers", () => {
  const d: TableData = { columns: ["Title", "**Dose**"], rows: [["a", "1"]] };
  const tsv = toTSV(d, { r0: 0, c0: 0, r1: 0, c1: 1 }, ".", { includeColumnTitles: true, includeRowTitles: true });
  ok(tsv.includes("**Dose**"), tsv);
  strictEqual(d.columns[1], "**Dose**");
});

// ── 337 integer entry ────────────────────────────────────────────────────
const intTable = (): TableData => setIntegerColumn({ columns: ["Title", "N", "X"], rows: [["a", "1", "1.5"]] }, "N", true);
pin("337 declaration and entry problem: whole values pass, fractions are named", () => {
  const d = intTable();
  ok(isIntegerColumn(d, 1));
  strictEqual(isIntegerColumn(d, 2), false);
  strictEqual(integerEntryProblem(d, 1, "42"), null);
  strictEqual(integerEntryProblem(d, 1, "1.0"), null); // already whole: no rounding
  strictEqual(integerEntryProblem(d, 1, ""), null);
  strictEqual(integerEntryProblem(d, 2, "1.5"), null); // undeclared column
  ok(integerEntryProblem(d, 1, "1.5")?.includes("whole numbers"));
  ok(integerEntryProblem(d, 1, "abc")?.includes("abc"));
  strictEqual(isIntegralEntry("1,5"), false);
  const cleared = setIntegerColumn(d, "N", false);
  strictEqual(cleared.integerColumns, undefined);
});
pin("337 blocks: every offending cell is listed with its column; rename/delete carry it", () => {
  const d = intTable();
  deepStrictEqual(integerBlockProblems(d, 0, 1, [["3", "1.5"], ["2.5", "x"]]), [
    { r: 1, c: 1, value: "2.5", column: "N" },
  ]);
  const renamed = renameColumn(d, 1, "Count");
  deepStrictEqual(renamed.integerColumns, { Count: true });
  const deleted = deleteColumns(d, 1, 1);
  strictEqual(deleted.integerColumns, undefined);
});

// ── 338 row-title show/hide persists (display-only) ─────────────────────
pin("338 hideRowTitles round-trips through .hlx and copy still carries titles", () => {
  const d: TableData = { columns: ["Title", "A"], rows: [["mouse 1", "5"]], hideRowTitles: true, integerColumns: { A: true } };
  const back = roundTrip(d);
  strictEqual(back.hideRowTitles, true);
  deepStrictEqual(back.integerColumns, { A: true });
  deepStrictEqual(back.rows, [["mouse 1", "5"]]);
  const tsv = toTSV(back, { r0: 0, c0: 0, r1: 0, c1: 1 }, ".", { includeColumnTitles: true, includeRowTitles: true });
  ok(tsv.includes("mouse 1"), tsv);
});

// ── 339 Excel HTML paste with merged cells ──────────────────────────────
pin("339 merged cells expand to a rectangle, value in the master, covered blank", () => {
  const html = `<table><tr><td colspan="2">head</td><td>3</td></tr><tr><td>1</td><td>2</td><td>4</td></tr></table>`;
  deepStrictEqual(parseClipboardHTML(html, false), [
    ["head", null, "3"],
    ["1", "2", "4"],
  ]);
  const tall = `<table><tr><td rowspan="2">a</td><td>b</td></tr><tr><td>c</td></tr><tr><td>d</td><td>e</td></tr></table>`;
  deepStrictEqual(parseClipboardHTML(tall, false), [
    ["a", "b"],
    [null, "c"],
    ["d", "e"],
  ]);
  const both = `<table><tr><td colspan="2" rowspan="2">m</td><td>3</td></tr><tr><td>6</td></tr></table>`;
  deepStrictEqual(parseClipboardHTML(both, false), [
    ["m", null, "3"],
    [null, null, "6"],
  ]);
});
pin("339 unchanged without spans; HTML still beats TSV, older-text still bypasses", () => {
  const plain = `<table><tr><td>1</td><td>2</td></tr></table>`;
  deepStrictEqual(parseClipboardHTML(plain, false), [["1", "2"]]);
  deepStrictEqual(pasteSpecialBlock(plain, "9\t9", { olderTextFormat: false, manyDigits: false }), [["1", "2"]]);
  deepStrictEqual(pasteSpecialBlock(plain, "9\t9", { olderTextFormat: true, manyDigits: false }), [["9", "9"]]);
});

// ── 328 compatibility checker ────────────────────────────────────────────
pin("328 clean table has no findings; risks are named, ordered and deterministic", () => {
  const clean: TableData = { columns: ["Title", "A"], rows: [["r", "1"]] };
  deepStrictEqual(checkTableCompatibility(clean, "column", "Clean"), []);
  const risky: TableData = {
    columns: ["Title", "A", "A"],
    rows: [["r", "1", "2"]],
    rowGroups: [{ name: "WT", count: 5 }],
    calculated: [{ name: "A", formula: "1+1" }],
    linkedPaste: { sourcePath: "/tmp/x.csv", sourceName: "x.csv", kind: "csv", row: 0, col: 1, rows: 1, cols: 1, autoUpdate: true },
  };
  const codes = checkTableCompatibility(risky, "column", "Risky").map((f) => f.code);
  deepStrictEqual(codes, [
    "duplicate-column-names",
    "row-groups-untiled",
    "calculated-variables-values-only",
    "linked-paste-values-only",
  ]);
  deepStrictEqual(checkTableCompatibility(risky, "column", "Risky"), checkTableCompatibility(risky, "column", "Risky"));
  const sub = renameSubcolumn(newGroupedTable(1, 1), 1, "Rep A");
  ok(checkTableCompatibility(sub, "grouped").some((f) => f.code === "nonstandard-subcolumn-title" && f.severity === "warn"));
});
pin("328 project level names floating-note sheets; 330 notes round-trip", () => {
  const nodes: ProjectNode[] = [
    {
      id: "t1", type: "table", name: "T", parentId: null, tableType: "column",
      data: { columns: ["Title", "A"], rows: [["r", "1"]] },
      floatingNotes: [{ id: "n1", text: "check this", color: "yellow", x: 10, y: 20 }],
    },
  ];
  const findings = checkPrismCompatibility(nodes);
  deepStrictEqual(findings.map((f) => f.code), ["floating-notes-not-exported"]);
  const text = serializeProjectFile({ nodes: { t1: nodes[0] }, rootOrder: ["t1"], childOrder: {}, activeNodeId: "t1" });
  const read = parseProjectFile(JSON.parse(text));
  if ("error" in read) throw new Error(read.error);
  deepStrictEqual((read.project.nodes["t1"] as ProjectNode).floatingNotes?.[0].text, "check this");
});

console.log(`\nplane2/tables: ${passed} pins passed`);
