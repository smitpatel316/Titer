/// <reference types="node" />
// Hardening pin for plane3/xy-lines-envelopes (#153), stacked fix branch
// plane4/hardening-inset-dense. Run: node --import tsx tests/plane4/hardening-inset.ts
// FAIL on the #153 head (389afbe9), PASS on the fix head.
// Defect: withInset copied the screen traces AFTER the dense layer had
// decimated them for the screen (seq 371), so the inset panel showed
// only the stride-sampled subset of its window (84 of 501 points) — on
// screen and, the restore bookkeeping stripped from the copy, in every
// export too, while the main panel restored all 6000. The inset now
// copies from the dense layer's full trace when one stands behind a
// screen trace (one copy per full trace, however the layer split it).
import { strictEqual } from "node:assert/strict";
import { readTable } from "../../src/lib/dataset";
import { GRAPHS, newGraphOptions } from "../../src/views/graphs/index";
import { paintOf, vectorTraces } from "../../src/views/graphs/plot-helpers";
import { withInset } from "../../src/views/graphs/graph-inset";
import type { GraphOptions } from "../../src/store/types";

const n = 6000;
const ds = readTable({
  columns: ["Title", "X", "A"],
  rows: Array.from({ length: n }, (_, i) => [null, String(i), String(i % 97)]),
} as never);
const options = {
  ...newGraphOptions("xy-scatter"),
  xyStyle: "points" as const,
  screenPointCap: 1000,
  inset: { xMin: 0, xMax: 500, yMin: 0, yMax: 500, xDomain: [0.6, 0.95], yDomain: [0.65, 0.95] },
} as unknown as GraphOptions;
const fig = GRAPHS["xy-scatter"].build(ds.columns, options, paintOf(options, 1), ds.titles);
withInset(fig, options);

type T = { x?: unknown[]; xaxis?: string };
const traces = fig.data as T[];
const count = (list: T[], inset: boolean) =>
  list.filter((t) => (inset ? t.xaxis && t.xaxis !== "x" : !t.xaxis || t.xaxis === "x")).reduce((s, t) => s + (t.x?.length ?? 0), 0);

strictEqual(count(traces, false), 1000, "screen main panel is decimated to the cap");
strictEqual(count(traces, true), 501, "screen inset holds every in-window point, not the decimated subset");

const exported = vectorTraces(fig.data) as T[];
strictEqual(count(exported, false), n, "export main panel restores every point");
strictEqual(count(exported, true), 501, "export inset holds every in-window point");

console.log("hardening-inset: 4 pins passed");
