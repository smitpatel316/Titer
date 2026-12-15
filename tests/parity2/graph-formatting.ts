// Parity2 lane L6 (graph formatting) pins — standalone:
//   node --import tsx tests/parity2/graph-formatting.ts
// Regression pins pass on the base and on the head; gap pins fail on the
// base (the extended layout capture and the built-in layouts do not exist
// there) and pass on the head. Dynamic/namespace access keeps a missing
// export a failed check here rather than a load error on the base.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as layoutsNs from "../../src/lib/saved-layouts";
import { parseProjectFile, serializeProjectFile, type ProjectFilePayload } from "../../src/lib/project-file";
import type { GraphOptions, ProjectNode } from "../../src/store/types";
import { newGraphOptions } from "../../src/views/graphs";
import { makeInitialState, reducer } from "../../src/store/use-project-store";
import { executeApplyLayout, executeDeleteLayout, executeRenameLayout, type GraphJobDeps } from "../../src/store/mcp-graphs";
import { unifyOptions } from "../../src/lib/graph-unify";
import { asMatched } from "../../src/lib/graph-match";
import { exportPreset } from "../../src/views/graphs/graph-export";
import { yAxisRange } from "../../src/views/graphs/plot-helpers";
import { PALETTES } from "../../src/lib/palettes";

const L = layoutsNs as unknown as Record<string, any>;
const failures: string[] = [];
let passed = 0;
function check(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`PASS ${name}`);
  } catch (err) {
    failures.push(name);
    console.log(`FAIL ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
}
const opts = (patch: Partial<GraphOptions> = {}): GraphOptions => ({ ...newGraphOptions("xy-scatter"), ...patch });

// ── Regression pins (pass on base and head) ─────────────────────────────
check("regression: captureLayoutStyle carries the seq-459 base fields", () => {
  const style = layoutsNs.captureLayoutStyle(opts({ fontSize: 16, xLabel: "Time (h)", tickDirection: "inside", tickLength: 7 }));
  assert.equal(style.fontSize, 16);
  assert.equal(style.xLabel, "Time (h)");
  assert.equal(style.tickDirection, "inside");
  assert.equal(style.tickLength, 7);
});

check("regression: unify (copy format) copies style but never the graph title", () => {
  const table: ProjectNode = { id: "t1", type: "table", name: "T", parentId: null, tableType: "xy", data: { columns: ["Title", "X", "Y1"], rows: [["a", "1", "2"]] } };
  const src: ProjectNode = { id: "gs", type: "graph", name: "Src", parentId: "t1", graphType: "xy-scatter", graphOptions: opts({ title: "Source title", fontSize: 20, tickDirection: "inside" }) };
  const dst: ProjectNode = { id: "gd", type: "graph", name: "Dst", parentId: "t1", graphType: "xy-scatter", graphOptions: opts({ title: "Dest title" }) };
  const nodes = { t1: table, gs: src, gd: dst };
  const { options } = unifyOptions(asMatched(dst, nodes), asMatched(src, nodes));
  assert.equal(options.fontSize, 20);
  assert.equal(options.tickDirection, "inside");
  assert.equal(options.title, "Dest title");
});

check("regression: the publication export preset is TIFF at 300 DPI", () => {
  assert.deepEqual(exportPreset("publication"), { format: "tiff", dpi: "300" });
  assert.equal(exportPreset("nope"), null);
});

check("regression: a log10 axis draws minor ticks at 2-9x each power, honoring tickDirection none", () => {
  const axis = yAxisRange(opts({ yScale: "log10", yMin: 1, yMax: 1000, tickDirection: "outside" }), false, "none") as any;
  const minor = axis.minor.tickvals as number[];
  for (const v of [2, 5, 9, 20, 50, 90, 200, 900]) assert.ok(minor.includes(v), `minor tick ${v} missing`);
  assert.equal(axis.minor.ticks, "outside");
  const none = yAxisRange(opts({ yScale: "log10", yMin: 1, yMax: 1000, tickDirection: "none" }), false, "none") as any;
  assert.equal(none.minor.ticks, "");
});

check("regression: an old layout file without the new fields reads with them absent (apply keeps the target's own)", () => {
  // Simulate a pre-L6 file: strip every post-seq-459 key from a capture.
  const raw: Record<string, unknown> = { ...layoutsNs.captureLayoutStyle(opts({ fontSize: 15 })) };
  for (const k of ["y2Label", "xNumberFormat", "yNumberFormat", "y2NumberFormat", "xDateFormat", "xElapsedFormat", "lettersLocation", "lettersDirection", "lettersIdentifier", "fitWidth", "fitDash", "fitColor", "bandFill", "bandColor", "titleStyle", "xLabelStyle", "yLabelStyle", "y2LabelStyle", "legendStyle", "noteStyle", "note"]) delete raw[k];
  const read = layoutsNs.readLayoutStyle(JSON.parse(JSON.stringify(raw)));
  assert.ok(read);
  assert.equal(read.fontSize, 15);
  assert.equal((read as any).titleStyle, undefined);
  assert.equal((read as any).fitWidth, undefined);
});

// ── Gap 1: saved layouts capture the full formatting bundle ─────────────
const styledOpts = opts({
  xLabel: "Time (h)",
  yLabel: "Response",
  y2Label: "Right (%)",
  titleStyle: { bold: true, color: "#112233" },
  xLabelStyle: { italic: true },
  yLabelStyle: { fontSize: 15 },
  y2LabelStyle: { underline: true },
  legendStyle: { color: "#445566" },
  noteStyle: { bold: false, italic: true },
  note: { x: 10, y: 20 },
  xNumberFormat: { format: "scientific", decimals: 3 },
  yNumberFormat: { format: "decimal", decimals: 2 },
  y2NumberFormat: { format: "auto" },
  xDateFormat: "2024-01-16",
  xElapsedFormat: "h:mm",
  lettersLocation: "outside",
  lettersDirection: "stacked",
  lettersIdentifier: "upper",
  fitWidth: 2.5,
  fitDash: "dash",
  fitColor: "#445566",
  bandFill: 0.25,
  bandColor: "#778899",
});

check("gap1: captureLayoutStyle carries text styles, fit/band style, number/date formats, CLD and y2 label", () => {
  const style = layoutsNs.captureLayoutStyle(styledOpts);
  assert.deepEqual((style as any).titleStyle, { bold: true, color: "#112233" });
  assert.deepEqual((style as any).xLabelStyle, { italic: true });
  assert.deepEqual((style as any).yLabelStyle, { fontSize: 15 });
  assert.deepEqual((style as any).y2LabelStyle, { underline: true });
  assert.deepEqual((style as any).legendStyle, { color: "#445566" });
  assert.deepEqual((style as any).noteStyle, { bold: false, italic: true });
  assert.deepEqual((style as any).note, { x: 10, y: 20 });
  assert.equal((style as any).y2Label, "Right (%)");
  assert.deepEqual((style as any).xNumberFormat, { format: "scientific", decimals: 3 });
  assert.deepEqual((style as any).yNumberFormat, { format: "decimal", decimals: 2 });
  assert.deepEqual((style as any).y2NumberFormat, { format: "auto" });
  assert.equal((style as any).xDateFormat, "2024-01-16");
  assert.equal((style as any).xElapsedFormat, "h:mm");
  assert.equal((style as any).lettersLocation, "outside");
  assert.equal((style as any).lettersDirection, "stacked");
  assert.equal((style as any).lettersIdentifier, "upper");
  assert.equal((style as any).fitWidth, 2.5);
  assert.equal((style as any).fitDash, "dash");
  assert.equal((style as any).fitColor, "#445566");
  assert.equal((style as any).bandFill, 0.25);
  assert.equal((style as any).bandColor, "#778899");
});

check("gap1: the extended style round-trips through readLayoutStyle (the .hlx reader)", () => {
  const style = layoutsNs.captureLayoutStyle(styledOpts);
  const read = layoutsNs.readLayoutStyle(JSON.parse(JSON.stringify(style)));
  assert.deepEqual(read, style);
});

check("gap1: bogus new fields are dropped field-by-field, never the whole layout", () => {
  const style = layoutsNs.captureLayoutStyle(styledOpts) as any;
  const read = layoutsNs.readLayoutStyle({
    ...style,
    yNumberFormat: { format: "bogus" },
    lettersLocation: "sideways",
    fitDash: "zigzag",
    fitColor: "red",
    titleStyle: { color: "red", fontSize: "big", bold: true },
  }) as any;
  assert.ok(read, "layout still readable");
  assert.equal(read.yNumberFormat, undefined);
  assert.equal(read.lettersLocation, undefined);
  assert.equal(read.fitDash, undefined);
  assert.equal(read.fitColor, undefined);
  assert.deepEqual(read.titleStyle, { bold: true });
});

const table: ProjectNode = {
  id: "t1", type: "table", name: "Doses", parentId: null, tableType: "xy",
  data: { columns: ["Title", "X", "Y1"], rows: [["a", "1", "2.5"]] },
};
const graphNode = (id: string, o: GraphOptions): ProjectNode =>
  ({ id, type: "graph", name: id, parentId: "t1", graphType: "xy-scatter", graphOptions: o }) as ProjectNode;

check("gap1: the extended layout persists through .hlx save/open", () => {
  const style = layoutsNs.captureLayoutStyle(styledOpts);
  const payload: ProjectFilePayload = {
    nodes: { t1: table, g1: graphNode("g1", styledOpts) },
    rootOrder: ["t1"], childOrder: { t1: ["g1"] }, activeNodeId: "g1",
    savedLayouts: [{ id: "l1", name: "Journal", style }],
  } as ProjectFilePayload;
  const text = serializeProjectFile(payload);
  assert.ok(text.includes("titleStyle"), "the file carries the text style");
  const result = parseProjectFile(JSON.parse(text));
  if ("error" in result) throw new Error(result.error);
  assert.deepEqual(result.project.savedLayouts, [{ id: "l1", name: "Journal", style }]);
});

check("gap1: applying an extended layout overwrites those fields and keeps the target's data/title/scales", () => {
  const style = layoutsNs.captureLayoutStyle(styledOpts);
  const target = opts({ title: "Keep me", yMin: 5, yScale: "log10", fontSize: 9 });
  const applied = layoutsNs.applyLayoutStyle(target, style) as any;
  assert.deepEqual(applied.titleStyle, { bold: true, color: "#112233" });
  assert.equal(applied.fitWidth, 2.5);
  assert.equal(applied.y2Label, "Right (%)");
  assert.equal(applied.title, "Keep me");
  assert.equal(applied.yMin, 5);
  assert.equal(applied.yScale, "log10");
});

// ── Sweep 128: materialized defaults are not captured ───────────────────
check("sweep128: capture omits the seven defaulted fields; apply keeps the target's own", () => {
  const seven = [
    "xDateFormat",
    "xElapsedFormat",
    "lettersLocation",
    "lettersDirection",
    "lettersIdentifier",
    "fitWidth",
    "bandFill",
  ] as const;
  const plain = layoutsNs.captureLayoutStyle(opts()) as any;
  for (const k of seven) assert.equal(plain[k], undefined, `${k} omitted at its default`);
  // Applying that plain layout leaves a customized target's seven intact.
  const target = opts({
    xDateFormat: "2024-01-16",
    xElapsedFormat: "h:mm",
    lettersLocation: "outside",
    lettersDirection: "stacked",
    lettersIdentifier: "upper",
    fitWidth: 2.5,
    bandFill: 0.25,
  }) as any;
  const applied = layoutsNs.applyLayoutStyle(target, plain) as any;
  for (const k of seven) assert.equal(applied[k], target[k], `${k} survives a plain layout`);
  // Built-ins inherit the omission: Publication resets none of the seven.
  const pub = (L.BUILT_IN_LAYOUTS as any[]).find((b) => b.id === "builtin:publication");
  for (const k of seven) assert.equal(pub.style[k], undefined, `built-in omits ${k}`);
  const themed = L.applyBuiltInLayout(target, pub) as any;
  for (const k of seven) assert.equal(themed[k], target[k], `${k} survives Publication`);
});

// ── Gap 2: built-in (factory) named layouts ─────────────────────────────
check("gap2: built-in layouts exist, are unique, valid through the file reader, and use catalog palettes", () => {
  const builtins = L.BUILT_IN_LAYOUTS as any[];
  assert.ok(Array.isArray(builtins) && builtins.length >= 2, "at least two built-in layouts");
  const ids = builtins.map((b) => b.id);
  assert.equal(new Set(ids).size, ids.length, "ids unique");
  for (const b of builtins) {
    assert.ok(typeof b.name === "string" && b.name.length > 0);
    assert.deepEqual(layoutsNs.readLayoutStyle(JSON.parse(JSON.stringify(b.style))), b.style, `${b.id} round-trips`);
    if (b.style.palette) assert.ok(PALETTES.some((p) => p.name === b.style.palette.name), `${b.id} palette in catalog`);
  }
});

check("gap2: applying a built-in takes its bundle but keeps the target's labels, title, ranges and sets", () => {
  const applyBuiltIn = L.applyBuiltInLayout as any;
  const byId = L.builtinLayoutById as any;
  assert.equal(typeof applyBuiltIn, "function");
  const pub = byId("builtin:publication");
  assert.ok(pub, "builtin:publication resolves");
  const target = opts({ title: "Keep", xLabel: "Dose (µM)", yLabel: "Viability", yMin: 3, sets: ["Y1"] });
  const applied = applyBuiltIn(target, pub) as any;
  assert.equal(applied.fontSize, pub.style.fontSize);
  assert.equal(applied.tickDirection, pub.style.tickDirection);
  assert.deepEqual(applied.palette, pub.style.palette);
  assert.equal(applied.xLabel, "Dose (µM)");
  assert.equal(applied.yLabel, "Viability");
  assert.equal(applied.title, "Keep");
  assert.equal(applied.yMin, 3);
  assert.deepEqual(applied.sets, ["Y1"]);
});

check("gap2: the store applies a built-in layout by id in one undoable step", () => {
  let s = reducer(makeInitialState(), {
    type: "load",
    nodes: { t1: table, g2: graphNode("g2", opts({ xLabel: "Dose", fontSize: 9 })) },
    rootOrder: ["t1"], childOrder: { t1: ["g2"] }, activeNodeId: "g2", filePath: null,
  } as any);
  s = reducer(s, { type: "applyLayout", layoutId: "builtin:publication", graphId: "g2" } as any);
  const applied = s.nodes.g2.graphOptions as any;
  assert.equal(applied.tickDirection, "inside");
  assert.equal(applied.xLabel, "Dose");
  assert.equal(applied.fontSize, 11);
  s = reducer(s, { type: "undo" } as any);
  assert.equal((s.nodes.g2.graphOptions as any).fontSize, 9);
});

check("gap2: MCP apply accepts a built-in id; rename/delete refuse it by name; unknown ids list the built-ins", () => {
  let s = reducer(makeInitialState(), {
    type: "load",
    nodes: { t1: table, g2: graphNode("g2", opts({ xLabel: "Dose" })) },
    rootOrder: ["t1"], childOrder: { t1: ["g2"] }, activeNodeId: "g2", filePath: null,
  } as any);
  const deps: GraphJobDeps = {
    getState: () => ({ nodes: s.nodes, rootOrder: s.rootOrder, childOrder: s.childOrder, activeNodeId: s.activeNodeId, savedLayouts: s.savedLayouts }),
    saveLayout: () => { throw new Error("unused"); },
    applyLayout: (layoutId, graphId) => { s = reducer(s, { type: "applyLayout", layoutId, graphId } as any); },
    renameLayout: (layoutId, name) => { s = reducer(s, { type: "renameLayout", layoutId, name } as any); },
    updateLayout: (layoutId, graphId) => { s = reducer(s, { type: "updateLayout", layoutId, graphId } as any); },
    deleteLayout: (layoutId) => { s = reducer(s, { type: "deleteLayout", layoutId } as any); },
  } as GraphJobDeps;
  const job = (action: string, args: Record<string, unknown>) => ({ job_id: "j", project_id: "project-1", action, args, status: "queued" as const });
  const applied = executeApplyLayout(job("apply-layout", { layout_id: "builtin:publication", graph_id: "g2" }), deps).result as any;
  assert.equal(applied.layout_name, "Publication");
  assert.equal((s.nodes.g2.graphOptions as any).tickDirection, "inside");
  assert.throws(() => executeRenameLayout(job("rename-layout", { layout_id: "builtin:publication", name: "X" }), deps), /built-in/);
  assert.throws(() => executeDeleteLayout(job("delete-layout", { layout_id: "builtin:publication" }), deps), /built-in/);
  assert.throws(() => executeApplyLayout(job("apply-layout", { layout_id: "nope", graph_id: "g2" }), deps), /no saved layout with id “nope”.*builtin:publication/s);
});

check("gap2: the Saved Layouts dialog offers the built-in layouts", () => {
  const dialog = readFileSync("src/components/saved-layouts-dialog.tsx", "utf8");
  assert.ok(dialog.includes("BUILT_IN_LAYOUTS"), "dialog lists built-ins");
  assert.ok(/Built-in/.test(dialog), "dialog labels the section");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) { console.log(`failed: ${failures.join("; ")}`); process.exit(1); }
