/// <reference types="node" />
// Sweep-137 lane pins (lib-stats): grouped/XY summary series truncation,
// calculated-column series overwrite, direct fillSeries cap/finiteness,
// prototype-named MV columns, duplicate-name last-column consistency,
// Title-only stale variable types, fractional/NaN moveLevel indices,
// duplicate/invalid parse-stream messages, and the strengthened
// plane21/24/25 + sweep133/134/135 source pins.
// Standalone:
//   node --import tsx tests/sweep137/lib-stats.ts
import { deepStrictEqual, ok, strictEqual, throws } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assembleParseStream, type ParseStreamMessage } from "../../src/lib/project-parse";
import { fillSeries, generateXSeries, MAX_SERIES_VALUES } from "../../src/lib/series";
import {
  categoricalLevels,
  entryLevelKeys,
  moveLevel,
  orderedLevelKeys,
  readLevelOrder,
  readVariableTypes,
  refreshLevelOrder,
  refreshVariableTypes,
  renameLevel,
  rowLabelsOf,
  setLevelOrder,
  setVariableTypeAuto,
  variableTypesOf,
} from "../../src/lib/variable-types";
import type { ProjectNode, TableData } from "../../src/store/types";

let passed = 0;
async function pin(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}
const own = (record: object, key: string) => Object.prototype.hasOwnProperty.call(record, key);
const table = (partial: Partial<TableData> & Pick<TableData, "columns" | "rows">): TableData => ({ ...partial });

// ── Series: summary shape, calculated columns, direct-call guards ───
await pin("generateXSeries fills every row of a grouped/XY summary table", () => {
  const data = table({
    columns: ["Title", "X", "A:Mean", "A:SD", "A:N"],
    rows: [
      [null, null, "1", "0.1", "3"],
      [null, null, "2", "0.2", "3"],
      [null, null, "3", "0.3", "3"],
      [null, null, "4", "0.4", "3"],
    ],
    groups: 1,
    replicates: 3,
    summary: "sd",
  });
  const out = generateXSeries(data, 10, 5);
  deepStrictEqual(
    out.rows.map((r) => r[1]),
    ["10", "15", "20", "25"],
  );
  const filled = fillSeries(data, 2, 0, [7, 8, 9]);
  deepStrictEqual(
    filled.rows.map((r) => r[2]),
    ["7", "8", "9", "4"],
  );
});
await pin("a series that cannot fit a one-row Column summary table is refused, not truncated", () => {
  const data = table({
    columns: ["Title", "A:Mean", "A:SD", "A:N"],
    rows: [[null, null, null, null]],
    summary: "sd",
  });
  throws(() => fillSeries(data, 1, 0, [1, 2]), /one row/);
  throws(() => fillSeries(data, 1, 1, [1]), /one row/);
  strictEqual(fillSeries(data, 1, 0, [7]).rows[0]?.[1], "7", "CONTROL one value fits");
});
await pin("fillSeries refuses a calculated column whose formula owns its values", () => {
  const data = table({
    columns: ["Title", "A", "B"],
    rows: [
      [null, "1", "2"],
      [null, "2", "3"],
    ],
    calculated: [{ name: "B", formula: "A + 1" }],
  });
  throws(() => fillSeries(data, 2, 0, [9, 9]), /calculated variable/);
  deepStrictEqual(
    fillSeries(data, 1, 0, [9, 8]).rows.map((r) => r[1]),
    ["9", "8"],
    "CONTROL an ordinary column still fills",
  );
});
await pin("direct fillSeries enforces the value cap and finiteness", () => {
  const data = table({ columns: ["Title", "A"], rows: [[null, null]] });
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    throws(() => fillSeries(data, 1, 0, [bad]), /finite/);
  }
  throws(() => fillSeries(data, 1, 0, Array.from({ length: MAX_SERIES_VALUES + 1 }, () => 1)), /at most/);
  strictEqual(fillSeries(data, 1, 0, [1.5]).rows[0]?.[1], "1.5", "CONTROL finite values fill");
});

// ── Variable types: prototype-named columns ─────────────────────────
await pin("prototype-named columns get own variable-type entries", () => {
  const data = table({
    columns: ["Title", "__proto__", "toString", "Other"],
    rows: [
      [null, "Male", "Red", "1"],
      [null, "Female", "Blue", "2"],
    ],
    variableTypes: { Other: { type: "continuous", manual: false } },
  });
  const types = variableTypesOf(data);
  ok(own(types, "__proto__"), "__proto__ must be an own entry");
  ok(own(types, "toString"), "toString must be an own entry");
  strictEqual(types["__proto__"]?.type, "categorical");
  strictEqual(types["toString"]?.type, "categorical");
  ok(JSON.stringify(types).includes('"__proto__"'), "the __proto__ entry must survive JSON");
});
await pin("refreshVariableTypes stores __proto__ and then reaches identity", () => {
  const data = table({
    columns: ["Title", "__proto__"],
    rows: [
      [null, "Male"],
      [null, "Female"],
    ],
  });
  const refreshed = refreshVariableTypes(data);
  ok(refreshed.variableTypes && own(refreshed.variableTypes, "__proto__"));
  strictEqual(refreshed.variableTypes?.["__proto__"]?.type, "categorical");
  strictEqual(refreshVariableTypes(refreshed), refreshed, "settled refresh must be identity");
});
await pin("readVariableTypes/readLevelOrder keep __proto__ entries", () => {
  const columns = ["Title", "__proto__", "toString"];
  const types = readVariableTypes(
    JSON.parse('{"__proto__":{"type":"label","manual":true},"toString":{"type":"categorical","manual":false}}'),
    columns,
  );
  ok(types && own(types, "__proto__") && own(types, "toString"));
  strictEqual(types?.["__proto__"]?.type, "label");
  const order = readLevelOrder(JSON.parse('{"__proto__":["blue","red"],"toString":["x"]}'), columns);
  ok(order && own(order, "__proto__") && own(order, "toString"));
  deepStrictEqual(order?.["__proto__"], ["blue", "red"]);
});
await pin("level helpers do not read inherited levelOrder entries", () => {
  const data = table({
    columns: ["Title", "toString"],
    rows: [
      [null, "Red"],
      [null, "Blue"],
    ],
    levelOrder: { Other: ["x"] },
  });
  deepStrictEqual(orderedLevelKeys(data, "toString"), ["red", "blue"]);
  const renamed = renameLevel(data, "toString", "Red", "Crimson");
  deepStrictEqual(
    renamed.rows.map((r) => r[1]),
    ["Crimson", "Blue"],
  );
  const blank = table({
    columns: ["Title", "toString"],
    rows: [[null, null]],
    levelOrder: { Other: ["x"] },
  });
  strictEqual(setLevelOrder(blank, "toString", []), blank, "a phantom inherited order must not drop real entries");
});
await pin("refreshLevelOrder keeps and extends a __proto__ order", () => {
  const data = table({
    columns: ["Title", "__proto__"],
    rows: [
      [null, "Red"],
      [null, "Blue"],
      [null, "Green"],
    ],
    levelOrder: JSON.parse('{"__proto__":["blue","red"]}') as Record<string, string[]>,
  });
  const refreshed = refreshLevelOrder(data);
  ok(refreshed.levelOrder && own(refreshed.levelOrder, "__proto__"));
  deepStrictEqual(refreshed.levelOrder?.["__proto__"], ["blue", "red", "green"]);
});

// ── Variable types: duplicates, stale entries, move indices ────────
await pin("name-based variable helpers resolve the last duplicate column", () => {
  const data = table({
    columns: ["Title", "A", "A"],
    rows: [
      [null, "1", "Male"],
      [null, "2", "Female"],
    ],
  });
  strictEqual(variableTypesOf(data)["A"]?.type, "categorical");
  deepStrictEqual(entryLevelKeys(data, "A"), ["male", "female"]);
  deepStrictEqual(
    categoricalLevels(data, "A").map((l) => l.name),
    ["Male", "Female"],
  );
  strictEqual(setVariableTypeAuto(data, "A", true).variableTypes?.["A"]?.type, "categorical");
  const renamed = renameLevel(data, "A", "Male", "Man");
  deepStrictEqual(renamed.rows[0], [null, "1", "Man"], "only the last duplicate is renamed");
  const labelled = table({
    columns: ["Title", "A", "A"],
    rows: [
      [null, "First", "Last"],
      [null, "Uno", "Final"],
    ],
    variableTypes: { A: { type: "label", manual: true } },
    labelVariable: "A",
  });
  deepStrictEqual(rowLabelsOf(labelled), ["Last", "Final"]);
});
await pin("refreshVariableTypes drops stale entries from a Title-only table", () => {
  const stale = table({
    columns: ["Title"],
    rows: [["Row 1"]],
    variableTypes: { A: { type: "label", manual: true } },
  });
  const refreshed = refreshVariableTypes(stale);
  ok(refreshed !== stale, "stale entries must not ride through refresh");
  strictEqual(refreshed.variableTypes, undefined);
  const clean = table({ columns: ["Title"], rows: [["Row 1"]] });
  strictEqual(refreshVariableTypes(clean), clean, "CONTROL no stale entries stays identity");
});
await pin("moveLevel refuses fractional and NaN indices", () => {
  const data = table({
    columns: ["Title", "Group"],
    rows: [
      [null, "A"],
      [null, "B"],
      [null, "C"],
    ],
    variableTypes: { Group: { type: "categorical", manual: true } },
  });
  strictEqual(moveLevel(data, "Group", 0.5, 2), data);
  strictEqual(moveLevel(data, "Group", Number.NaN, 1), data);
  strictEqual(moveLevel(data, "Group", 0, 1.5), data);
  deepStrictEqual(moveLevel(data, "Group", 0, 2).levelOrder?.["Group"], ["b", "c", "a"], "CONTROL integer move works");
});

// ── Project parse stream protocol ───────────────────────────────────
const streamOf = (messages: ParseStreamMessage[]): AsyncIterable<ParseStreamMessage> => ({
  async *[Symbol.asyncIterator]() {
    yield* messages;
  },
});
const meta = (rowsTotal = 0): ParseStreamMessage => ({
  kind: "meta",
  meta: {},
  issues: [],
  updated: false,
  rowsTotal,
});
const node = (id: string, name = id): ProjectNode => ({
  id,
  type: "table",
  name,
  parentId: null,
  data: { columns: ["Title", "A"], rows: [] },
});
async function rejectsWith(messages: ParseStreamMessage[], pattern: RegExp): Promise<void> {
  let error: unknown;
  try {
    await assembleParseStream(streamOf(messages));
  } catch (e) {
    error = e;
  }
  ok(error instanceof Error && pattern.test(error.message), `expected ${pattern}, got ${String(error)}`);
}
await pin("assembleParseStream rejects duplicate meta and duplicate node heads", async () => {
  await rejectsWith([meta(1), meta(0), { kind: "done" }], /duplicate meta/);
  await rejectsWith(
    [
      meta(),
      { kind: "node", nodeId: "n1", head: node("n1", "First"), holders: [] },
      { kind: "node", nodeId: "n1", head: node("n1", "Second"), holders: [] },
      { kind: "done" },
    ],
    /duplicate node/,
  );
});
await pin("assembleParseStream rejects an unknown announced rows mode", async () => {
  await rejectsWith(
    [
      meta(1),
      {
        kind: "node",
        nodeId: "n1",
        head: node("n1"),
        holders: [{ path: ["data"], rows: 1, mode: "bogus" as unknown as "joined" }],
      },
      { kind: "rows", nodeId: "n1", path: ["data"], mode: "bogus" as unknown as "joined", data: "x" },
      { kind: "done" },
    ],
    /unknown rows mode/,
  );
});
await pin("assembleParseStream keeps a __proto__ node as an own entry", async () => {
  const result = await assembleParseStream(
    streamOf([
      meta(),
      { kind: "node", nodeId: "__proto__", head: node("__proto__", "Proto"), holders: [] },
      { kind: "done" },
    ]),
  );
  ok(!("error" in result), "stream must assemble");
  if (!("error" in result)) {
    ok(own(result.project.nodes, "__proto__"), "__proto__ node must be own");
    strictEqual(result.project.nodes["__proto__"]?.name, "Proto");
  }
});
await pin("CONTROL assembleParseStream still assembles a normal cloned holder", async () => {
  const result = await assembleParseStream(
    streamOf([
      meta(1),
      {
        kind: "node",
        nodeId: "n1",
        head: node("n1"),
        holders: [{ path: ["data"], rows: 1, mode: "cloned" }],
      },
      { kind: "rows", nodeId: "n1", path: ["data"], mode: "cloned", data: [["Row 1", "1"]] },
      { kind: "done" },
    ]),
  );
  ok(!("error" in result));
  if (!("error" in result)) deepStrictEqual(result.project.nodes["n1"]?.data?.rows, [["Row 1", "1"]]);
});

// ── Strengthened assigned-file pins stay strengthened ───────────────
await pin("assigned pin files keep their sweep137 strengthenings (source)", () => {
  const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
  for (const rel of ["../sweep134/plugins.ts", "../sweep135/plugins.ts"]) {
    ok(read(rel).includes("store\\s*\\.\\s*relaunchPanelFrame"), `${rel} must pin the store receiver`);
  }
  const rust = read("../sweep133/rust.ts");
  ok(rust.includes("let sinh_m = (t.m * LN10).sinh();"), "sweep133 must pin the sinh_m definition");
  ok(rust.includes("log_sinh_from_log_abs(delta.abs().ln()"), "sweep133 must pin the log-domain inverse");
  const plane21 = read("../plane21/f.ts");
  ok(plane21.includes("\\bL\\d+\\b") && plane21.includes("channel\\.ts|updater\\.rs"), "plane21 must pin all line-ref forms");
  const plane24 = read("../plane24/e.ts");
  ok(plane24.includes("once uppercased"), "plane24 header must not claim the closed mock divergence is live");
  ok(plane24.includes("batchBody") && plane24.includes("headless runner executes the batch array"), "plane24 batch pin must strip comments and pin execution");
  const plane25 = read("../plane25/b.ts");
  ok(
    plane25.split('replace(`location="3"`, `location="99"`)').length - 1 >= 2,
    "plane25 C3 failure detail must describe the asserted XML",
  );
});

console.log(`\nsweep137 lib-stats: ${passed} pins passed`);
