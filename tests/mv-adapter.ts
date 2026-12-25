/// <reference types="node" />
// S2-2 regression tests: Multiple Variables classic-analysis role adapters.
// Run: node --import tsx tests/mv-adapter.ts
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { isGrouped, readTable } from "../src/lib/dataset";
import {
  adaptMvToColumnTable,
  adaptMvToGroupedTable,
  adaptMvToSurvivalTable,
  adaptMvToXyTable,
} from "../src/stats/multiple/mv-adapter";
import type { TableData } from "../src/store/types";

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

const mvTable: TableData = {
  columns: ["Title", "Subject", "Treatment", "Timepoint", "Response", "Dose", "Event"],
  rows: [
    ["1", "S1", "Control", "T0", "10.0", "1", "0"],
    ["2", "S2", "Control", "T0", "12.0", "1", "1"],
    ["3", "S3", "Drug", "T0", "15.0", "10", "1"],
    ["4", "S4", "Drug", "T0", "18.0", "10", "0"],
    ["5", "S5", "Drug", "T1", "22.0", "100", "1"],
    ["6", "S6", "Control", "T1", "11.0", "100", "0"],
    ["7", "S7", "Drug", "T1", "", "100", "1"], // missing response
  ],
};

check("adaptMvToColumnTable matches canonical Column table & drops missing rows", () => {
  const res = adaptMvToColumnTable(mvTable, {
    response: "Response",
    group: "Treatment",
    groupOrder: ["Drug", "Control"],
  });
  ok(!("error" in res));
  deepStrictEqual(res.groups, ["Drug", "Control"]);
  strictEqual(res.droppedRows, 1);
  deepStrictEqual(res.table.columns, ["Title", "Drug", "Control"]);
  const ds = readTable(res.table);
  deepStrictEqual(ds.columns[0]!.values, [15, 18, 22]);
  deepStrictEqual(ds.columns[1]!.values, [10, 12, 11]);
});

check("adaptMvToGroupedTable builds Prism subcolumns colFactor:Y1, Y2", () => {
  const res = adaptMvToGroupedTable(mvTable, {
    response: "Response",
    rowFactor: "Timepoint",
    colFactor: "Treatment",
  });
  ok(!("error" in res));
  deepStrictEqual(res.rowLevels, ["T0", "T1"]);
  deepStrictEqual(res.colLevels, ["Control", "Drug"]);
  strictEqual(res.maxReplicates, 2);
  strictEqual(res.droppedRows, 1);
  deepStrictEqual(res.table.columns, ["Title", "Control:Y1", "Control:Y2", "Drug:Y1", "Drug:Y2"]);
  deepStrictEqual(res.table.rows[0], ["T0", "10", "12", "15", "18"]);
});

check("adaptMvToXyTable sorts X and groups series cleanly", () => {
  const res = adaptMvToXyTable(mvTable, { x: "Dose", y: "Response", seriesBy: "Treatment" });
  ok(!("error" in res));
  deepStrictEqual(res.series, ["Control", "Drug"]);
  strictEqual(res.droppedRows, 1);
  deepStrictEqual(res.table.rows.map((r) => r[1]), ["1", "10", "100"]);
});

check("adaptMvToSurvivalTable validates binary events and emits canonical format", () => {
  const res = adaptMvToSurvivalTable(mvTable, {
    time: "Dose",
    event: "Event",
    group: "Treatment",
  });
  ok(!("error" in res));
  deepStrictEqual(res.groups, ["Control", "Drug"]);
  strictEqual(res.droppedRows, 0);
  deepStrictEqual(res.table.columns, ["Title", "Time", "Control", "Drug"]);
  deepStrictEqual(res.table.rows[0], ["1", "1", "0", null]);
  deepStrictEqual(res.table.rows[2], ["3", "10", null, "1"]);

  // Non-binary event must refuse
  const bad: TableData = {
    columns: ["Title", "Time", "Event"],
    rows: [["1", "5", "2"]],
  };
  ok("error" in adaptMvToSurvivalTable(bad, { time: "Time", event: "Event" }));
});

check("adapters refuse missing role columns loudly", () => {
  ok("error" in adaptMvToColumnTable(mvTable, { response: "Nope", group: "Treatment" }));
  ok("error" in adaptMvToGroupedTable(mvTable, { response: "Response", rowFactor: "Nope", colFactor: "Treatment" }));
  ok("error" in adaptMvToXyTable(mvTable, { x: "Nope", y: "Response" }));
});

// ── Sweep 173 pins ──────────────────────────────────────────────────

check("sweep173 A8: all four adapters skip excluded cells and count them dropped", () => {
  // Exclude row 2 (S3, Drug/T0/15) response cell: columns Title=0,
  // Subject=1, Treatment=2, Timepoint=3, Response=4, Dose=5, Event=6.
  const withExcluded: TableData = { ...mvTable, excluded: ["2,4"] };
  const col = adaptMvToColumnTable(withExcluded, { response: "Response", group: "Treatment" });
  ok(!("error" in col));
  strictEqual(col.droppedRows, 2); // excluded + missing response
  deepStrictEqual(readTable(col.table).columns[1]!.values, [18, 22]); // Drug without 15
  const grp = adaptMvToGroupedTable(withExcluded, {
    response: "Response",
    rowFactor: "Timepoint",
    colFactor: "Treatment",
  });
  ok(!("error" in grp));
  strictEqual(grp.droppedRows, 2);
  const xy = adaptMvToXyTable(withExcluded, { x: "Dose", y: "Response", seriesBy: "Treatment" });
  ok(!("error" in xy));
  strictEqual(xy.droppedRows, 2);
  // Survival: exclude an Event cell instead.
  const survExcluded: TableData = { ...mvTable, excluded: ["0,6"] };
  const surv = adaptMvToSurvivalTable(survExcluded, { time: "Dose", event: "Event", group: "Treatment" });
  ok(!("error" in surv));
  strictEqual(surv.droppedRows, 1);
  strictEqual(surv.table.rows.length, mvTable.rows.length - 1);
});

check("sweep173 A9: grouped adapter carries groups/replicates; bad level/dup names refuse", () => {
  const grp = adaptMvToGroupedTable(mvTable, {
    response: "Response",
    rowFactor: "Timepoint",
    colFactor: "Treatment",
  });
  ok(!("error" in grp));
  strictEqual(grp.table.groups, 2);
  strictEqual(grp.table.replicates, 2);
  ok(isGrouped(grp.table), "adapted grouped table must read as grouped");
  // Level name with ":" corrupts Level:Y1 encoding.
  const colon: TableData = {
    columns: ["Title", "Response", "Row", "Col"],
    rows: [["1", "5", "T0", "Drug:10mg"]],
  };
  ok("error" in adaptMvToGroupedTable(colon, { response: "Response", rowFactor: "Row", colFactor: "Col" }));
  // Group named Title duplicates the leading column.
  const title: TableData = {
    columns: ["Title", "Response", "Group"],
    rows: [["1", "5", "Title"]],
  };
  ok("error" in adaptMvToColumnTable(title, { response: "Response", group: "Group" }));
  // Duplicate source column names resolve ambiguously.
  const dup: TableData = {
    columns: ["Title", "Response", "Response", "Group"],
    rows: [["1", "5", "6", "A"]],
  };
  ok("error" in adaptMvToColumnTable(dup, { response: "Response", group: "Group" }));
});

console.log(`\n${passed}/${passed} checks passed.`);
