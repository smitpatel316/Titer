import { expect, test } from "./fixtures";
import {
  applyStylePresetBatch,
  BUILTIN_STYLE_PRESETS,
  parseStylePreset,
  serializeStylePreset,
} from "../../src/lib/graph-style-presets";
import { DEFAULT_GRAPH_OPTIONS } from "../../src/store/types";

test("graph style preset serializes, validates, and batch-applies with undo snapshots", async () => {
  const nature = BUILTIN_STYLE_PRESETS.find((p) => p.id === "nature-print")!;
  const json = serializeStylePreset(nature);
  const parsed = parseStylePreset(json);
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) return;

  const graphs = [
    { id: "g1", options: { ...DEFAULT_GRAPH_OPTIONS, title: "Panel A", fontSize: 14, yMin: 0, yMax: 10 } },
    { id: "g2", options: { ...DEFAULT_GRAPH_OPTIONS, title: "Panel B", fontSize: 16, xMin: 1, xMax: 5 } },
  ];
  const batch = applyStylePresetBatch(graphs, parsed.preset);
  expect(batch.changedIds).toEqual(["g1", "g2"]);
  expect(batch.updated[0]!.options.title).toBe("Panel A");
  expect(batch.updated[0]!.options.yMax).toBe(10);
  expect(batch.updated[0]!.options.fontSize).toBe(9);
  expect(batch.previousOptionsById.g1!.fontSize).toBe(14);
  expect(batch.previousOptionsById.g2!.fontSize).toBe(16);
  expect(parseStylePreset('{"schemaVersion":1,"id":"a","name":"A","options":{"__proto__":{}}}').ok).toBe(false);
});
