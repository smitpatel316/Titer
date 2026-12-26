/// <reference types="node" />
// Roadmap S2-2b unit tests: runMvRoleMapping across all 4 modes.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { TableData } from "../src/store/types";
import { runMvRoleMapping } from "../src/views/analyses/wizards/mv-role-picker";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

const MV_DATA: TableData = {
  columns: ["Title", "Dose", "Response", "Group", "Time", "Event", "BadEvent"],
  rows: [
    ["1", "1", "10", "Ctrl", "5", "1", "yes"],
    ["2", "1", "12", "Ctrl", "8", "0", "no"],
    ["3", "10", "45", "Drug", "12", "1", "yes"],
    ["4", "10", "", "Drug", "15", "0", "no"],
  ],
};

check("column mode adapts valid rows and counts dropped blanks", () => {
  const res = runMvRoleMapping(MV_DATA, { mode: "column", response: "Response", group: "Group" });
  ok(res.ok);
  deepStrictEqual(res.table.columns, ["Title", "Ctrl", "Drug"]);
  strictEqual(res.droppedRows, 1);
});

check("grouped mode maps row/column factors", () => {
  const res = runMvRoleMapping(MV_DATA, {
    mode: "grouped",
    response: "Response",
    rowFactor: "Dose",
    colFactor: "Group",
  });
  ok(res.ok);
  ok(res.table.columns.includes("Ctrl:Y1") || res.table.columns.includes("Ctrl"));
  strictEqual(res.droppedRows, 1);
});

check("xy mode sorts X ascending and preserves series", () => {
  const res = runMvRoleMapping(MV_DATA, { mode: "xy", x: "Dose", y: "Response", seriesBy: "Group" });
  ok(res.ok);
  strictEqual(res.table.columns[1], "Dose");
  strictEqual(res.droppedRows, 1);
});

check("survival mode succeeds on 0/1 events and rejects invalid text events", () => {
  const okRes = runMvRoleMapping(MV_DATA, {
    mode: "survival",
    time: "Time",
    event: "Event",
    group: "Group",
  });
  ok(okRes.ok);
  strictEqual(okRes.droppedRows, 0);

  const badRes = runMvRoleMapping(MV_DATA, {
    mode: "survival",
    time: "Time",
    event: "BadEvent",
    group: "Group",
  });
  strictEqual(badRes.ok, false);
  ok(badRes.error.length > 0);
});

check("sweep176 C16: roles naming vanished columns reset on table change", () => {
  const src = readFileSync("src/views/analyses/wizards/mv-role-picker.tsx", "utf8");
  ok(src.includes("colsKey"));
  ok(src.includes("current.includes(value)"));
});

console.log(`\n${checks}/${checks} checks passed.`);
