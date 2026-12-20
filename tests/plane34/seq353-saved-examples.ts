/// <reference types="node" />
// Plane seq 353 remainder: Prism Magic examples beyond the current
// project. In-project Match/Batch Magic already shipped; this lane
// adds graphs saved as examples on this machine, offered in every
// project through the same property toggles.
//   node --import tsx tests/plane34/seq353-saved-examples.ts
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { matched, type Matched } from "../../src/lib/graph-match";
import {
  deleteSavedExample,
  loadSavedExamples,
  MAX_SAVED_EXAMPLES,
  parseSavedExamples,
  saveGraphExample,
  savedExampleAsMatched,
} from "../../src/lib/saved-graph-examples";
import { DEFAULT_GRAPH_OPTIONS } from "../../src/store/types";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
};

const fakeStorage = () => {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
};

const exampleGraph: Matched = {
  type: "individual",
  table: "t-other-project",
  options: { ...DEFAULT_GRAPH_OPTIONS, pointSize: 9, lineWidth: 3 },
  series: ["Control", "Treated"],
};

check("save, reload, and apply a saved example in another project", () => {
  const storage = fakeStorage();
  const saved = saveGraphExample("Journal style", exampleGraph, storage, 1000);
  strictEqual(saved.length, 1);
  const loaded = loadSavedExamples(storage);
  strictEqual(loaded[0].name, "Journal style");
  strictEqual(loaded[0].options.pointSize, 9);
  const target: Matched = {
    type: "individual",
    table: "t-this-project",
    options: { ...DEFAULT_GRAPH_OPTIONS, pointSize: 4 },
    series: ["A", "B"],
  };
  const next = matched(target, savedExampleAsMatched(loaded[0]), ["points", "lines"]);
  strictEqual(next.pointSize, 9, "ticked property copies across projects");
  strictEqual(next.lineWidth, 3);
});

check("table-bound properties never copy from a saved example", () => {
  const storage = fakeStorage();
  const withPoints: Matched = {
    ...exampleGraph,
    options: { ...exampleGraph.options, points: { "Control#0": { color: "#ff0000" } } as never },
  };
  const [entry] = saveGraphExample("Styled", withPoints, storage, 1000);
  const target: Matched = {
    type: "individual",
    table: "t-this-project",
    options: { ...DEFAULT_GRAPH_OPTIONS },
    series: ["A"],
  };
  const next = matched(target, savedExampleAsMatched(entry), ["styled"]);
  strictEqual(next.points, undefined, "per-point styling stays with its own table");
});

check("re-saving the same name refreshes; delete removes; list caps", () => {
  const storage = fakeStorage();
  saveGraphExample("Style", exampleGraph, storage, 1000);
  const refreshed = saveGraphExample(
    "Style",
    { ...exampleGraph, options: { ...exampleGraph.options, pointSize: 12 } },
    storage,
    2000,
  );
  strictEqual(refreshed.length, 1, "same name replaces, never duplicates");
  strictEqual(refreshed[0].options.pointSize, 12);
  strictEqual(deleteSavedExample(refreshed[0].id, storage).length, 0);
  for (let i = 0; i < MAX_SAVED_EXAMPLES + 5; i++) {
    saveGraphExample(`E${i}`, exampleGraph, storage, 3000 + i);
  }
  strictEqual(loadSavedExamples(storage).length, MAX_SAVED_EXAMPLES, "capped");
});

check("malformed storage reads as no examples, never half-applied", () => {
  strictEqual(parseSavedExamples(null).length, 0);
  strictEqual(parseSavedExamples("not json").length, 0);
  strictEqual(parseSavedExamples("{}").length, 0);
  strictEqual(
    parseSavedExamples(JSON.stringify([{ id: "x", name: "N", type: "no-such-graph", options: {}, series: [] }])).length,
    0,
    "unknown graph type dropped",
  );
  strictEqual(
    parseSavedExamples(JSON.stringify([{ id: "x", name: "N", type: "individual", options: "nope", series: [] }])).length,
    0,
    "non-object options dropped",
  );
});

check("Match section offers saved examples and saving this graph", () => {
  const ui = read("src/views/graphs/match-graph.tsx");
  ok(ui.includes("Saved examples"), "saved group in the chooser");
  ok(ui.includes("Save This Graph as Example"), "save action");
  ok(ui.includes("Delete Saved Example"), "delete action");
  ok(!ui.includes("if (!others.length) return null"), "section shows in a one-graph project");
  ok(
    ui.includes("!parentTable?.data") && ui.includes("Match is for"),
    "flow graphs (sample parent, no table) never reach asMatched",
  );
});

console.log(`plane34 seq353: ${passed} checks passed`);
