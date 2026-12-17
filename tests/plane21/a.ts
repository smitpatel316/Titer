// Sweep 135 Lane A pins. Run independently with `npm run test:plane21`.
// FAIL on main 3219c06a, PASS on plane21/sweep135.
//
// A1 (high): a workflow clean step's drop-empty-rows carried positional
//   "row,col" annotations (excluded cells, cell backgrounds), row-group
//   bands and the linked-paste anchor over unchanged — after rows above
//   them were dropped they silently pointed at different cells (wrong
//   exclusion fed to analyses), or out of range. The grid's structural
//   edits remap all four (table-data.ts deleteRows); the clean step now
//   does the same.
// A2 (low): Navigator project search counted a row title twice — once as
//   "row title" and again as a "cell" — inflating the hit count and
//   misreporting the field. Mirrors lib/search.ts, which keeps column 0
//   out of the cell hits.

import { applyCleanOps } from "../../src/workflows/run";
import { searchProject } from "../../src/lib/project-search";
import type { ProjectNode, TableData } from "../../src/store/types";
import { strictEqual, deepStrictEqual, ok } from "node:assert/strict";

let failures = 0;
function check(name: string, cond: boolean, detail = ""): void {
  if (cond) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

// ── A1: drop-empty-rows remaps positional annotations ──────────────────
{
  const data: TableData = {
    columns: ["Title", "Y1", "Y2"],
    rows: [
      ["keep-1", "1", "2"],
      ["", "", ""], // dropped (index 1)
      ["keep-2", "3", "4"], // index 2 -> 1
      ["keep-3", "5", "6"], // index 3 -> 2
    ],
    excluded: ["2,1"], // the "3" cell
    cellBackgrounds: { "3,2": "blue" }, // the "6" cell
    rowGroups: [
      { name: "G1", count: 2 }, // rows 0-1 -> only row 0 kept
      { name: "G2", count: 2 }, // rows 2-3 -> both kept
    ],
    linkedPaste: {
      sourcePath: "/tmp/in.csv",
      sourceName: "in.csv",
      kind: "csv",
      row: 2,
      col: 1,
      rows: 2,
      cols: 2,
      autoUpdate: true,
    },
  };
  const cleaned = applyCleanOps(data, [{ op: "drop-empty-rows" }]);
  deepStrictEqual(cleaned.rows.map((r) => r[0]), ["keep-1", "keep-2", "keep-3"]);
  check("A1 excluded follows its cell", JSON.stringify(cleaned.excluded) === JSON.stringify(["1,1"]), JSON.stringify(cleaned.excluded));
  check(
    "A1 excluded cell still reads 3",
    cleaned.excluded?.[0] != null && cleaned.rows[Number(cleaned.excluded[0].split(",")[0])]?.[1] === "3",
  );
  check("A1 background follows its cell", cleaned.cellBackgrounds?.["2,2"] === "blue", JSON.stringify(cleaned.cellBackgrounds));
  check(
    "A1 row-group bands recount kept rows",
    JSON.stringify(cleaned.rowGroups) === JSON.stringify([{ name: "G1", count: 1 }, { name: "G2", count: 2 }]),
    JSON.stringify(cleaned.rowGroups),
  );
  check("A1 linked-paste anchor shifts up", cleaned.linkedPaste?.row === 1, JSON.stringify(cleaned.linkedPaste?.row));
  check("A1 input untouched", data.rows.length === 4 && data.excluded?.[0] === "2,1");
}
{
  // An annotation on the dropped row itself goes with it; emptied fields
  // are omitted, not left as empty containers.
  const data: TableData = {
    columns: ["Title", "Y1"],
    rows: [
      ["", ""], // dropped
      ["b", "7"],
    ],
    excluded: ["0,1"],
    cellBackgrounds: { "0,1": "red" },
    linkedPaste: {
      sourcePath: "/tmp/in.csv",
      sourceName: "in.csv",
      kind: "csv",
      row: 0,
      col: 1,
      rows: 1,
      cols: 1,
      autoUpdate: false,
    },
  };
  const cleaned = applyCleanOps(data, [{ op: "drop-empty-rows" }]);
  check("A1 dropped-row exclusion removed", cleaned.excluded === undefined, JSON.stringify(cleaned.excluded));
  check("A1 dropped-row background removed", cleaned.cellBackgrounds === undefined, JSON.stringify(cleaned.cellBackgrounds));
  check("A1 anchor dropped -> link dropped", cleaned.linkedPaste === undefined);
}
{
  // No empty rows: identical reference back (the runner skips the write).
  const data: TableData = { columns: ["Title", "Y1"], rows: [["a", "1"]], excluded: ["0,1"] };
  check("A1 no-op returns same object", applyCleanOps(data, [{ op: "drop-empty-rows" }]) === data);
  // drop then exclude-non-numeric: keys computed on the post-drop grid.
  const mixed: TableData = {
    columns: ["Title", "Y1"],
    rows: [
      ["", ""],
      ["b", "x"], // non-numeric -> excluded at its NEW index 0
    ],
  };
  const out = applyCleanOps(mixed, [{ op: "drop-empty-rows" }, { op: "exclude-non-numeric" }]);
  check("A1 exclude-after-drop uses new indices", JSON.stringify(out.excluded) === JSON.stringify(["0,1"]), JSON.stringify(out.excluded));
}

// ── A2: row titles are not also cells ──────────────────────────────────
{
  const nodes: Record<string, ProjectNode> = {
    t1: {
      id: "t1",
      type: "table",
      name: "Doses",
      parentId: null,
      tableType: "column",
      data: { columns: ["Title", "Y1"], rows: [["aspirin", "2.5"], ["other", "aspirin"]] },
    },
  };
  const byTitle = searchProject(nodes, ["t1"], {}, "aspirin");
  strictEqual(byTitle.length, 1);
  // One title hit + one real cell hit = 2, fields both, snippet from title.
  check("A2 count is title+cell once each", byTitle[0].count === 2, JSON.stringify(byTitle[0]));
  ok(byTitle[0].fields.includes("row title") && byTitle[0].fields.includes("cell"));
  const titleOnly = searchProject(
    { t1: { ...nodes.t1, data: { columns: ["Title", "Y1"], rows: [["aspirin", "2.5"]] } } },
    ["t1"],
    {},
    "aspirin",
  );
  check(
    "A2 title-only match: count 1, no cell field",
    titleOnly.length === 1 && titleOnly[0].count === 1 && !titleOnly[0].fields.includes("cell"),
    JSON.stringify(titleOnly[0]),
  );
  const cellOnly = searchProject(nodes, ["t1"], {}, "2.5");
  check("A2 data cell still a cell hit", cellOnly.some((m) => m.fields.includes("cell") && m.count === 1), JSON.stringify(cellOnly));
}

if (failures) {
  console.log(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log("\nplane21/a: all checks passed");
