/// <reference types="node" />
// G3-3 regression tests: reusable .titer-style.json presets & Lab Theme Packs.
// Run: node --import tsx tests/graph-style-presets.ts
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import {
  applyStylePresetBatch,
  applyStylePresetToOptions,
  BUILTIN_STYLE_PRESETS,
  extractStylePreset,
  parseStylePreset,
  serializeStylePreset,
  STYLE_PRESET_SCHEMA_VERSION,
} from "../src/lib/graph-style-presets";
import {
  exportSavedExampleAsPresetJson,
  importPresetJsonAsSavedExample,
} from "../src/lib/saved-graph-examples";
import { DEFAULT_GRAPH_OPTIONS, type GraphOptions } from "../src/store/types";

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

check("all 5 built-in Lab Theme Packs are valid and round-trip cleanly", () => {
  strictEqual(BUILTIN_STYLE_PRESETS.length, 5);
  const expected = ["okabe-ito-clean", "nature-print", "cell-press", "viridis-minimal", "grayscale-print"];
  deepStrictEqual(BUILTIN_STYLE_PRESETS.map((p) => p.id), expected);
  for (const preset of BUILTIN_STYLE_PRESETS) {
    const json = serializeStylePreset(preset);
    const parsed = parseStylePreset(json);
    ok(parsed.ok, `${preset.id} should parse cleanly`);
    strictEqual(parsed.preset.schemaVersion, STYLE_PRESET_SCHEMA_VERSION);
    strictEqual(parsed.preset.id, preset.id);
    ok(parsed.preset.palette && parsed.preset.palette.colors.length >= 4);
  }
});

check("extractStylePreset excludes data-bound fields", () => {
  const opts: GraphOptions = {
    ...DEFAULT_GRAPH_OPTIONS,
    title: "Secret Experiment",
    xLabel: "Dose (nM)",
    yLabel: "Viability (%)",
    xMin: 1,
    xMax: 100,
    yMin: 0,
    yMax: 120,
    refLines: [{ value: 50, width: 1, color: "#000000", dash: "dash" }],
    fontSize: 10,
    tickDirection: "inside",
    frameStyle: "open",
  };
  const preset = extractStylePreset("Lab Theme", opts, { id: "lab-theme" });
  const raw = preset.options as Record<string, unknown>;
  strictEqual(raw.title, undefined);
  strictEqual(raw.xLabel, undefined);
  strictEqual(raw.yLabel, undefined);
  strictEqual(raw.xMin, undefined);
  strictEqual(raw.xMax, undefined);
  strictEqual(raw.yMin, undefined);
  strictEqual(raw.yMax, undefined);
  strictEqual(raw.refLines, undefined);
  strictEqual(preset.options.fontSize, 10);
  strictEqual(preset.options.tickDirection, "inside");
});

check("parseStylePreset rejects malformed, wrong-version, and prototype-polluting JSON", () => {
  strictEqual(parseStylePreset("").ok, false);
  strictEqual(parseStylePreset("not-json").ok, false);
  strictEqual(parseStylePreset("[]").ok, false);
  strictEqual(parseStylePreset(JSON.stringify({ schemaVersion: 99, id: "x", name: "X", options: {} })).ok, false);
  strictEqual(parseStylePreset('{"schemaVersion":1,"id":"x","name":"X","options":{"__proto__":{"polluted":true}}}').ok, false);
  strictEqual(parseStylePreset('{"schemaVersion":1,"id":"x","name":"X","constructor":{},"options":{}}').ok, false);
  strictEqual(parseStylePreset('{"schemaVersion":1,"id":"x","name":"X","options":{"prototype":{}}}').ok, false);
});

check("applyStylePresetToOptions preserves data-specific fields", () => {
  const current: GraphOptions = {
    ...DEFAULT_GRAPH_OPTIONS,
    title: "Cohort A",
    xMin: 0,
    xMax: 50,
    yMin: -10,
    yMax: 100,
    refLines: [{ value: 0, width: 1, color: "#ff0000", dash: "dot" }],
  };
  const next = applyStylePresetToOptions(current, BUILTIN_STYLE_PRESETS[0]!);
  strictEqual(next.title, "Cohort A");
  strictEqual(next.xMin, 0);
  strictEqual(next.xMax, 50);
  strictEqual(next.yMin, -10);
  strictEqual(next.yMax, 100);
  strictEqual(next.refLines?.length, 1);
  strictEqual(next.fontSize, 11);
  strictEqual(next.palette?.name, "okabe-ito");
});

check("applyStylePresetBatch updates multiple graphs and returns undo snapshots", () => {
  const graphs = [
    { id: "g1", options: { ...DEFAULT_GRAPH_OPTIONS, title: "G1", fontSize: 13 } },
    { id: "g2", options: { ...DEFAULT_GRAPH_OPTIONS, title: "G2", fontSize: 15 } },
    { id: "g3", options: applyStylePresetToOptions({ ...DEFAULT_GRAPH_OPTIONS, title: "G3" }, BUILTIN_STYLE_PRESETS[1]!) },
  ];
  const res = applyStylePresetBatch(graphs, BUILTIN_STYLE_PRESETS[1]!);
  deepStrictEqual(res.changedIds, ["g1", "g2"]);
  strictEqual(res.updated[0]!.options.fontSize, 9);
  strictEqual(res.updated[1]!.options.fontSize, 9);
  strictEqual(res.updated[0]!.options.title, "G1");
  // Restore from undo snapshot
  strictEqual(res.previousOptionsById.g1!.fontSize, 13);
  strictEqual(res.previousOptionsById.g2!.fontSize, 15);
  strictEqual(res.previousOptionsById.g3, undefined);
});

check("saved-graph-examples JSON bridge round-trips cleanly", () => {
  const example = {
    id: "ex1",
    name: "Lab Standard",
    type: "mean-error" as const,
    options: { ...DEFAULT_GRAPH_OPTIONS, fontSize: 10, axisWidth: 0.8, frameStyle: "open" as const },
    series: ["Control"],
    savedAt: 1700000000000,
  };
  const json = exportSavedExampleAsPresetJson(example);
  const imported = importPresetJsonAsSavedExample(json, "mean-error");
  ok(imported !== null);
  strictEqual(imported.id, "ex1");
  strictEqual(imported.name, "Lab Standard");
  strictEqual(imported.options.fontSize, 10);
  strictEqual(importPresetJsonAsSavedExample("{}", "mean-error"), null);
});


check("sweep173 C6: parser validates types/enums/ranges/nested; arrays and size/scale rejected loudly", () => {
  const base = { schemaVersion: 1, id: "x", name: "X" };
  const bad = (options: unknown) => parseStylePreset(JSON.stringify({ ...base, options })).ok;
  strictEqual(bad({ fontSize: "huge" }), false);
  strictEqual(bad({ fontSize: -999 }), false);
  strictEqual(bad({ tickDirection: "sideways" }), false);
  strictEqual(bad({ frameStyle: 123 }), false);
  strictEqual(bad({ xLabelStyle: { fontSize: "huge" } }), false);
  strictEqual(bad({ xLabelStyle: { evil: true } }), false);
  strictEqual(bad({ width: 800 }), false);
  strictEqual(bad({ xScale: "log10" }), false);
  strictEqual(bad({ fontSize: [11] }), false);
  strictEqual(bad({ nope: 1 }), false);
  strictEqual(bad({ fontSize: 11, tickDirection: "outside", xLabelStyle: { fontSize: 12, bold: true } }), true);
  const viridis = BUILTIN_STYLE_PRESETS.find((p) => p.id === "viridis-minimal")!;
  strictEqual(viridis.palette?.name, "viridis");
});

check("sweep173 C10: saved example export/import keeps type+series; savedAt/name/id clamped", () => {
  const example = {
    id: "e".repeat(200),
    name: "N".repeat(200),
    type: "xy-scatter" as const,
    options: { ...DEFAULT_GRAPH_OPTIONS, fontSize: 10 },
    series: ["Control", "Treated"],
    savedAt: 1e20,
  };
  const json = exportSavedExampleAsPresetJson(example); // must not throw RangeError
  const imported = importPresetJsonAsSavedExample(json, "mean-error")!;
  strictEqual(imported.type, "xy-scatter");
  deepStrictEqual(imported.series, ["Control", "Treated"]);
  ok(imported.name.length <= 120);
  ok(imported.id.length <= 120);
  ok(Number.isFinite(imported.savedAt) && Math.abs(imported.savedAt) <= 8.64e15);
});

check("sweep176 E18: invalid palette / unknown top-level fields rejected loudly", () => {
  const base = { schemaVersion: 1, id: "x", name: "X", options: {} };
  const parse = (extra: Record<string, unknown>) =>
    parseStylePreset(JSON.stringify({ ...base, ...extra })).ok;
  strictEqual(parse({ palette: { name: "p", kind: "categorical", colors: ["#ff0000", "not-a-color"] } }), false);
  strictEqual(parse({ palette: { name: "p", kind: "rainbow", colors: ["#ff0000"] } }), false);
  strictEqual(parse({ palette: { name: "p", kind: "categorical", colors: [] } }), false);
  strictEqual(parse({ palette: "okabe-ito" }), false);
  strictEqual(parse({ surprise: true }), false);
  strictEqual(parse({ description: 42 }), false);
  strictEqual(parse({ createdAt: 1700000000000 }), false);
  strictEqual(parse({ palette: { name: "p", kind: "sequential", colors: ["#ff0000", "#00ff00"] } }), true);
  strictEqual(parse({ description: "fine", createdAt: "2026-12-25T00:00:00Z" }), true);
});

console.log(`\n${passed}/${passed} checks passed.`);
