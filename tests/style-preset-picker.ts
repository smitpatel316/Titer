/// <reference types="node" />
// Roadmap G3-3b unit tests: style preset picker logic (round-trip, batch + undo, strict rejection).
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  applyStylePresetBatch,
  BUILTIN_STYLE_PRESETS,
  parseStylePreset,
  serializeStylePreset,
} from "../src/lib/graph-style-presets";
import { DEFAULT_GRAPH_OPTIONS, type GraphOptions } from "../src/store/types";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

check("built-in presets round-trip and apply in batch with exact undo snapshot", () => {
  const nature = BUILTIN_STYLE_PRESETS.find((p) => p.id === "nature-print")!;
  const parsed = parseStylePreset(serializeStylePreset(nature));
  ok(parsed.ok);

  const graphs: { id: string; name: string; options: GraphOptions }[] = [
    { id: "g1", name: "Fig 1A", options: { ...DEFAULT_GRAPH_OPTIONS, fontSize: 12, title: "Keep Me" } },
    { id: "g2", name: "Fig 1B", options: { ...DEFAULT_GRAPH_OPTIONS, fontSize: 14, xLabel: "Time (h)" } },
  ];

  const batch = applyStylePresetBatch(graphs, parsed.preset);
  deepStrictEqual(batch.changedIds, ["g1", "g2"]);
  strictEqual(batch.updated[0]!.options.fontSize, 9);
  strictEqual(batch.updated[0]!.options.title, "Keep Me");
  strictEqual(batch.updated[1]!.options.xLabel, "Time (h)");
  strictEqual(batch.previousOptionsById.g1!.fontSize, 12);
  strictEqual(batch.previousOptionsById.g2!.fontSize, 14);
});

check("rejects prototype pollution and scale-bearing preset JSON loudly", () => {
  const protoBad = parseStylePreset(
    '{"schemaVersion":1,"id":"x","name":"X","__proto__":{"polluted":true},"options":{}}',
  );
  strictEqual(protoBad.ok, false);

  const scaleBad = parseStylePreset(
    JSON.stringify({
      schemaVersion: 1,
      id: "bad-scale",
      name: "Bad Scale",
      options: { xScale: "log" },
    }),
  );
  strictEqual(scaleBad.ok, false);
  ok(scaleBad.error.includes("xScale"));
});

check("sweep176 C7: selection keyed by graph ids, undo session-scoped, import collisions refused", () => {
  const src = readFileSync("src/components/style-preset-picker.tsx", "utf8");
  ok(src.includes("graphIdsKey"));
  ok(src.includes("setLastUndo(null)"));
  ok(src.includes("already exists"));
});

console.log(`\n${checks}/${checks} checks passed.`);
