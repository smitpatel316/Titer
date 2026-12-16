/// <reference types="node" />
// Plane 5 lane B pins (stacked on plane3/axis-scales, PR #149), standalone:
// `node --import tsx tests/plane5/ln-ticks.ts`.
// FAIL on the stacked base (614e3cd2): ln tick labels at full precision
// ("2.71828", "2980.96") and two figure notes printing on the same line.
// PASS on head. Ordinary log10/log2 labels are pinned bit-identical.
import { ok, strictEqual } from "node:assert/strict";
import { newGraphOptions, GRAPHS, type GraphFigure } from "../../src/views/graphs/index";
import { readTable } from "../../src/lib/dataset";
import { addNote, paintOf } from "../../src/views/graphs/plot-helpers";
import { graphAlertsFor } from "../../src/lib/graph-alerts";

let n = 0;
const check = (name: string, fn: () => void) => {
  fn();
  n++;
  console.log(`ok ${n} - ${name}`);
};

const xyCols = readTable({
  columns: ["X", "A"],
  rows: [
    ["0.5", "10"],
    ["2", "100"],
    ["9", "1000"],
  ],
}).numeric;
const axisOf = (f: GraphFigure, key: string) => f.layout[key] as Record<string, unknown>;
const close = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
const labelsAt = (f: GraphFigure, key: string) => {
  const axis = axisOf(f, key);
  const vals = axis.tickvals as number[];
  const texts = axis.ticktext as string[];
  return (v: number) => texts[vals.findIndex((t) => close(t, v))];
};

check("ln tick labels: 3 significant figures in the plain window, e^k beyond", () => {
  const o = { ...newGraphOptions("xy-scatter"), yScale: "ln" as const };
  const f = GRAPHS["xy-scatter"].build(xyCols, o, paintOf(o, 1));
  const at = labelsAt(f, "yaxis");
  strictEqual(at(1), "1", "e^0");
  strictEqual(at(Math.E), "2.72", "e^1 rounds to 3 s.f., not 2.71828");
  strictEqual(at(Math.E ** 2), "7.39", "e^2");
  strictEqual(at(Math.E ** -2), "0.135", "e^-2");
  strictEqual(at(Math.E ** 8), "2980", "e^8 rounds to 3 s.f., not 2980.96");
  strictEqual(at(Math.E ** 14), "e<sup>14</sup>", "beyond the window stays e^k");
  strictEqual(at(Math.E ** -14), "e<sup>-14</sup>", "below the window stays e^k");
});

check("log10 and log2 tick labels unchanged (bit-identical)", () => {
  const o10 = { ...newGraphOptions("xy-scatter"), yScale: "log10" as const };
  const at10 = labelsAt(GRAPHS["xy-scatter"].build(xyCols, o10, paintOf(o10, 1)), "yaxis");
  strictEqual(at10(1), "1");
  strictEqual(at10(1000), "1000");
  strictEqual(at10(1e7), "10<sup>7</sup>");
  const o2 = { ...newGraphOptions("xy-scatter"), yScale: "log2" as const };
  const at2 = labelsAt(GRAPHS["xy-scatter"].build(xyCols, o2, paintOf(o2, 1)), "yaxis");
  strictEqual(at2(8), "8");
  strictEqual(at2(2 ** 25), "2<sup>25</sup>");
});

check("two notes stack instead of printing over each other; a lone note is unmoved", () => {
  const o = newGraphOptions("xy-scatter");
  const fig: GraphFigure = { data: [], layout: {} };
  addNote(fig, "first", o);
  const anns = () => (fig.layout.annotations ?? []) as { text?: string; y?: number }[];
  strictEqual(anns()[0].y, 0.98, "lone note keeps its corner exactly");
  addNote(fig, "second", o);
  addNote(fig, "third", o);
  const ys = anns().map((a) => a.y);
  strictEqual(ys[0], 0.98, "first note unmoved by later ones");
  ok(Math.abs(ys[1]! - (0.98 - 0.045)) < 1e-12, `second steps down one line, got ${ys[1]}`);
  ok(Math.abs(ys[2]! - (0.98 - 2 * 0.045)) < 1e-12, `third steps down two lines, got ${ys[2]}`);
  strictEqual(new Set(ys).size, 3, "no two notes share a line");
});

check("two graph alerts (the ln+break screenshot's pair) render on separate lines", () => {
  const traces = [{ type: "scatter", x: [5], y: [5] }];
  const alerts = graphAlertsFor(traces, { error: "sd", xMin: 0, xMax: 3, yMin: undefined, yMax: undefined, xBreak: undefined, yBreak: undefined }, "xy-scatter");
  strictEqual(alerts.length, 2, "error-bars alert + off-scale alert");
  const o = newGraphOptions("xy-scatter");
  const fig: GraphFigure = { data: traces, layout: {} };
  for (const alert of alerts) addNote(fig, alert, o);
  const anns = (fig.layout.annotations ?? []) as { y?: number; x?: number }[];
  strictEqual(anns.length, 2);
  ok(anns[0].y !== anns[1].y, `alerts on separate lines: ${anns[0].y} vs ${anns[1].y}`);
  ok(anns[0].x === anns[1].x, "same corner, stepped lines (not scattered)");
});

console.log(`\n${n} plane5 ln-ticks pins passed`);
