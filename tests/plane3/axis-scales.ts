/// <reference types="node" />
// Pin tests for lane plane3/axis-scales (seq 403 ln scale, 404 log number
// formats, 405 minor ticks, 406 reverse axis, 407 tick-label prefix/suffix
// and rotation). Standalone: `node --import tsx tests/plane3/axis-scales.ts`.
// Ordinary results (linear/log10/log2 defaults) are pinned bit-identical
// alongside each new behaviour.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { DEFAULT_GRAPH_OPTIONS, type GraphOptions } from "../../src/store/types";
import { parseProjectFile, serializeProjectFile } from "../../src/lib/project-file";
import { readTable } from "../../src/lib/dataset";
import {
  applyAdditionalTicks,
  applyAxisLabelExtras,
  applyAxisReversal,
  applyMinorTicks,
  applyNumberFormats,
  computedMinorTickvals,
  curveXs,
  paintOf,
} from "../../src/views/graphs/plot-helpers";
import { applyAxisBreaks } from "../../src/views/graphs/axis-breaks";
import { GRAPHS, newGraphOptions, type GraphFigure } from "../../src/views/graphs/index";
import { captureLayoutStyle, readLayoutStyle } from "../../src/lib/saved-layouts";
import { styleFieldMaps, UNIFY_SCALAR_KEYS } from "../../src/lib/graph-unify";

const fig = (layout: Record<string, unknown>, data: unknown[] = []): GraphFigure =>
  ({ data, layout }) as unknown as GraphFigure;
const opts = (patch: Partial<GraphOptions> = {}): GraphOptions => ({ ...newGraphOptions("xy-scatter"), ...patch });
const axisOf = (f: GraphFigure, key: string) => f.layout[key] as Record<string, unknown>;
const close = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));

const xyCols = readTable({
  columns: ["X", "A", "B"],
  rows: [
    ["0.5", "10", "3"],
    ["2", "100", "30"],
    ["9", "1000", "300"],
  ],
}).numeric;
const xyFig = (patch: Partial<GraphOptions>) => {
  const o = opts(patch);
  return GRAPHS["xy-scatter"].build(xyCols, o, paintOf(o, 1));
};

// ── seq 403: natural-log scale ─────────────────────────────────────────────

{
  const f = xyFig({ yScale: "ln", yMin: 1, yMax: Math.E ** 4 });
  const y = axisOf(f, "yaxis");
  strictEqual(y.type, "log");
  // Ticks are the powers of e (computed in ln space), carried on Plotly's
  // log10 axis like every log scale here; the range is log10-converted.
  const vals = y.tickvals as number[];
  ok(vals.some((v) => close(v, 1)));
  ok(vals.some((v) => close(v, Math.E)));
  ok(vals.some((v) => close(v, Math.E ** 3)));
  ok(vals.some((v) => close(v, Math.E ** -2)));
  ok(!vals.some((v) => close(v, 10)));
  const texts = y.ticktext as string[];
  const at = (v: number) => texts[vals.findIndex((t) => close(t, v))];
  strictEqual(at(1), "1");
  // Plane5 lane B (stacked fix-forward): ln plain labels round to 3
  // significant figures (2.72, not 2.71828) — the visual proof's finding.
  strictEqual(at(Math.E), "2.72");
  strictEqual(at(Math.E ** 14), "e<sup>14</sup>");
  const range = y.range as number[];
  ok(close(range[0], 0));
  ok(close(range[1], 4 * Math.log10(Math.E)));
  // ln minors default on, between the powers (next power is 2.718x).
  const minor = y.minor as Record<string, unknown>;
  const mv = minor.tickvals as number[];
  ok(mv.some((v) => close(v, 2 * Math.E)));
  ok(mv.some((v) => close(v, 1.5 * Math.E ** 2)));
  ok(mv.some((v) => close(v, 2.5 * Math.E ** -1)));

  // X ln scale likewise; even log spacing makes curveXs identical to log10.
  const fx = xyFig({ xScale: "ln" });
  strictEqual(axisOf(fx, "xaxis").type, "log");
  ok((axisOf(fx, "xaxis").tickvals as number[]).some((v) => close(v, Math.E ** 2)));
  deepStrictEqual(curveXs([0.5, 9], "ln", 8), curveXs([0.5, 9], "log10", 8));

  // Invalid (≤0) range bound on an ln axis: no crash, no bogus range — the
  // good bound alone constrains, as on log10; the panel counts the ≤0
  // values it leaves out (403's loud guard, shared log-left-out count).
  const bad = xyFig({ yScale: "ln", yMin: 0, yMax: 100 });
  const by = axisOf(bad, "yaxis");
  strictEqual(by.range, undefined);
  deepStrictEqual(by.autorangeoptions, { maxallowed: 2 });

  // Ordinary log10/log2/linear axes unchanged.
  const f10 = xyFig({ yScale: "log10" });
  const y10 = axisOf(f10, "yaxis");
  ok((y10.tickvals as number[]).some((v) => close(v, 1000)));
  strictEqual((y10.ticktext as string[])[(y10.tickvals as number[]).indexOf(1000)], "1000");
  strictEqual((y10.ticktext as string[])[(y10.tickvals as number[]).indexOf(1e7)], "10<sup>7</sup>");
  ok(((y10.minor as Record<string, unknown>).tickvals as number[]).some((v) => close(v, 20)));
  const f2 = xyFig({ yScale: "log2" });
  const y2 = axisOf(f2, "yaxis");
  ok((y2.tickvals as number[]).some((v) => close(v, 8)));
  strictEqual(y2.minor, undefined); // log2's minor-free default stands
  const fl = xyFig({});
  ok(axisOf(fl, "yaxis").type !== "log"); // linear is Plotly's default type
  strictEqual(axisOf(fl, "yaxis").tickvals, undefined);
}

// ── seq 404: number formats on log axes ────────────────────────────────────

{
  const f = xyFig({ yScale: "log10", yNumberFormat: { format: "decimal", decimals: 1 } });
  applyNumberFormats(f, opts({ yScale: "log10", yNumberFormat: { format: "decimal", decimals: 1 } }));
  const y = axisOf(f, "yaxis");
  const vals = y.tickvals as number[];
  const texts = y.ticktext as string[];
  strictEqual(texts[vals.indexOf(1)], "1.0");
  strictEqual(texts[vals.indexOf(1000)], "1000.0");
  strictEqual(texts[vals.indexOf(0.01)], "0.0"); // 0.01 at one decimal

  const s = xyFig({ yScale: "ln", yNumberFormat: { format: "scientific", decimals: 2 } });
  applyNumberFormats(s, opts({ yScale: "ln", yNumberFormat: { format: "scientific", decimals: 2 } }));
  const sy = axisOf(s, "yaxis");
  const sv = sy.tickvals as number[];
  const st = sy.ticktext as string[];
  strictEqual(st[sv.findIndex((v) => close(v, 1))], "1.00e+0");
  strictEqual(st[sv.findIndex((v) => close(v, Math.E ** 3))], "2.01e+1");

  // Automatic keeps the powers' own labels; a linear axis is untouched by
  // the log branch, and a category axis never takes a format.
  const a = xyFig({ yScale: "log10" });
  const before = JSON.stringify(axisOf(a, "yaxis"));
  applyNumberFormats(a, opts({ yScale: "log10" }));
  strictEqual(JSON.stringify(axisOf(a, "yaxis")), before);

  // Composition with seq 402: a user tick added to a formatted log axis
  // keeps the formatted power labels and takes the format itself.
  const c = fig({ yaxis: { type: "log", tickmode: "array", tickvals: [1, 10, 100], ticktext: ["1", "10", "100"] } });
  const co = opts({ yTicks: [5], yNumberFormat: { format: "decimal", decimals: 1 } });
  applyNumberFormats(c, co);
  applyAdditionalTicks(c, co);
  deepStrictEqual(axisOf(c, "yaxis").ticktext, ["1.0", "5.0", "10.0", "100.0"]);
}

// ── seq 405: minor ticks (computed per scale, composing with seq 402) ─────

{
  // Computed minors: log axes subdivide each power interval; linear axes
  // subdivide their step (or listed ticks) fivefold.
  deepStrictEqual(
    computedMinorTickvals({ type: "log", tickvals: [1, 10, 100] }).slice(0, 3),
    [2, 3, 4],
  );
  ok(computedMinorTickvals({ type: "log", tickvals: [1, Math.E] }).some((v) => close(v, 2)));
  ok(computedMinorTickvals({ type: "log", tickvals: [2, 4] }).some((v) => close(v, 3)));
  deepStrictEqual(
    computedMinorTickvals({ type: "linear", dtick: 10, range: [0, 20] }),
    [2, 4, 6, 8, 12, 14, 16, 18],
  );
  deepStrictEqual(
    computedMinorTickvals({ type: "linear", tickvals: [0, 10, 20] }),
    [2, 4, 6, 8, 12, 14, 16, 18],
  );
  deepStrictEqual(computedMinorTickvals({ type: "linear" }), []);

  // On: a linear axis with a step gains explicit minor tickvals.
  const on = fig({ yaxis: { type: "linear", range: [0, 20], dtick: 10 } });
  applyMinorTicks(on, opts({ yShowMinorTicks: true }));
  deepStrictEqual((axisOf(on, "yaxis").minor as Record<string, unknown>).tickvals, [2, 4, 6, 8, 12, 14, 16, 18]);

  // On log2 (minor-free by default): the midpoint of each doubling.
  const l2 = xyFig({ yScale: "log2" });
  applyMinorTicks(l2, opts({ yScale: "log2", yShowMinorTicks: true }));
  const l2minor = axisOf(l2, "yaxis").minor as Record<string, unknown>;
  ok((l2minor.tickvals as number[]).some((v) => close(v, 3)));
  ok((l2minor.tickvals as number[]).some((v) => close(v, 1.5)));

  // Off: log10's default minors are suppressed (marks and grid gone).
  const off = xyFig({ yScale: "log10" });
  applyMinorTicks(off, opts({ yScale: "log10", yShowMinorTicks: false }));
  const offMinor = axisOf(off, "yaxis").minor as Record<string, unknown>;
  strictEqual(offMinor.tickvals, undefined);
  strictEqual(offMinor.ticks, "");
  strictEqual(offMinor.showgrid, false);

  // Off suppresses only computed minors: hand-listed seq-402 minors stay.
  const both = fig({ yaxis: { type: "linear", minor: { tickmode: "array", tickvals: [0.25, 6], ticks: "outside" } } });
  applyMinorTicks(both, opts({ yShowMinorTicks: false, yMinorTicks: [0.25] }));
  deepStrictEqual((axisOf(both, "yaxis").minor as Record<string, unknown>).tickvals, [0.25]);

  // Unset (auto): nothing changes, bit-identical; broken/category skip.
  const plain = fig({ yaxis: { type: "linear", dtick: 10, range: [0, 20] } });
  const before = JSON.stringify(plain);
  applyMinorTicks(plain, opts());
  strictEqual(JSON.stringify(plain), before);
  const cat = fig({ xaxis: { type: "category" } });
  applyMinorTicks(cat, opts({ xShowMinorTicks: true }));
  strictEqual(axisOf(cat, "xaxis").minor, undefined);

  // Horizontal graphs: the y keys land on the physical x axis.
  const hz = fig({ xaxis: { type: "linear", range: [0, 20], dtick: 10 }, yaxis: { type: "category" } });
  applyMinorTicks(hz, opts({ yShowMinorTicks: true }), true);
  deepStrictEqual((axisOf(hz, "xaxis").minor as Record<string, unknown>).tickvals, [2, 4, 6, 8, 12, 14, 16, 18]);
}

// ── seq 406: reverse axis ──────────────────────────────────────────────────

{
  // Explicit range swaps; autorange reverses; one bound keeps its clamp.
  const r = fig({ xaxis: { type: "linear", range: [0, 10], autorange: false } });
  applyAxisReversal(r, opts({ xReversed: true }));
  deepStrictEqual(axisOf(r, "xaxis").range, [10, 0]);
  const a = fig({ yaxis: { type: "linear" } });
  applyAxisReversal(a, opts({ yReversed: true }));
  strictEqual(axisOf(a, "yaxis").autorange, "reversed");
  const one = fig({ yaxis: { type: "linear", autorangeoptions: { maxallowed: 5 } } });
  applyAxisReversal(one, opts({ yReversed: true }));
  strictEqual(axisOf(one, "yaxis").autorange, "reversed");
  deepStrictEqual(axisOf(one, "yaxis").autorangeoptions, { maxallowed: 5 });

  // Log axes reverse too (range ends swap in log10 space).
  const lg = xyFig({ yScale: "log10", yMin: 1, yMax: 1000 });
  applyAxisReversal(lg, opts({ yScale: "log10", yMin: 1, yMax: 1000, yReversed: true }));
  deepStrictEqual(axisOf(lg, "yaxis").range, [3, 0]);

  // Limits already high-to-low XOR with the toggle: reversing again
  // restores ascending order.
  const rr = fig({ xaxis: { type: "linear", range: [10, 0], autorange: false } });
  applyAxisReversal(rr, opts({ xReversed: true }));
  deepStrictEqual(axisOf(rr, "xaxis").range, [0, 10]);

  // Unset: bit-identical. Broken axes are the break's business (below).
  const plain = fig({ xaxis: { type: "linear", range: [0, 10], autorange: false } });
  const before = JSON.stringify(plain);
  applyAxisReversal(plain, opts());
  strictEqual(JSON.stringify(plain), before);

  // Breaks compose: segments resolve ascending; the toggle flips the
  // display range, and limits-reversed XOR toggle decides the draw.
  const scatter = (vals: number[]) =>
    fig({ xaxis: { type: "linear" }, yaxis: { type: "linear" } }, [{ type: "scatter", mode: "markers", x: vals, y: vals.map(() => 1) }]);
  const brk = { segments: 2, style: "|", gapPercent: 10, ranges: [{ min: 0, max: 5 }, { min: 10, max: 20 }] } as const;
  const b1 = scatter([1, 15]);
  applyAxisBreaks(b1, opts({ xBreak: brk as never }));
  deepStrictEqual(axisOf(b1, "xaxis").range, [0, 1]);
  const b2 = scatter([1, 15]);
  applyAxisBreaks(b2, opts({ xBreak: brk as never, xReversed: true }));
  deepStrictEqual(axisOf(b2, "xaxis").range, [1, 0]);
  // Same break, reversed draw: the display map is unchanged (segments
  // still ascend in display coords); the flipped range [1, 0] mirrors
  // data, ticks and glyphs together on screen.
  const lo1 = (b1.data[0] as { x: number[] }).x[0];
  const lo2 = (b2.data[0] as { x: number[] }).x[0];
  strictEqual(lo1, lo2);
  // High-to-low limits XOR the toggle back to ascending.
  const b3 = scatter([1, 15]);
  applyAxisBreaks(b3, opts({ xBreak: brk as never, xMin: 20, xMax: 0, xReversed: true }));
  deepStrictEqual(axisOf(b3, "xaxis").range, [0, 1]);
  const b4 = scatter([1, 15]);
  applyAxisBreaks(b4, opts({ xBreak: brk as never, xMin: 20, xMax: 0 }));
  deepStrictEqual(axisOf(b4, "xaxis").range, [1, 0]);
  // Reversal alone never breaks the axis into segments.
  const nb = scatter([1, 15]);
  applyAxisReversal(nb, opts({ xReversed: true }));
  strictEqual(axisOf(nb, "xaxis").tickmode, undefined);
}

// ── seq 407: tick-label prefix/suffix and rotation ─────────────────────────

{
  // Listed ticks (log powers): labels are wrapped textually.
  const f = xyFig({ yScale: "log10" });
  applyAxisLabelExtras(f, opts({ yScale: "log10", yTickPrefix: "~", yTickSuffix: " µg" }));
  const y = axisOf(f, "yaxis");
  const vals = y.tickvals as number[];
  strictEqual((y.ticktext as string[])[vals.indexOf(10)], "~10 µg");

  // Automatic ticks: Plotly's own tickprefix/ticksuffix compose with them.
  const a = fig({ xaxis: { type: "linear" } });
  applyAxisLabelExtras(a, opts({ xTickPrefix: "$", xTickSuffix: "k" }));
  strictEqual(axisOf(a, "xaxis").tickprefix, "$");
  strictEqual(axisOf(a, "xaxis").ticksuffix, "k");

  // Category labels are names, not numbers: never prefixed.
  const c = fig({ yaxis: { type: "category", tickmode: "array", tickvals: [0], ticktext: ["A"] } });
  applyAxisLabelExtras(c, opts({ yTickSuffix: "!" }));
  deepStrictEqual(axisOf(c, "yaxis").ticktext, ["A"]);
  strictEqual(axisOf(c, "yaxis").ticksuffix, undefined);

  // Rotation: degrees, clamped; category axes take it too (their main use).
  const t = fig({
    xaxis: { type: "category", tickmode: "array", tickvals: [0], ticktext: ["long label"], autotickangles: [0, 90] },
    yaxis: { type: "linear" },
  });
  applyAxisLabelExtras(t, opts({ xTickAngle: -45, yTickAngle: 370 }));
  strictEqual(axisOf(t, "xaxis").tickangle, -45);
  strictEqual(axisOf(t, "yaxis").tickangle, 180); // clamped to ±180

  // Unset: bit-identical; a date X takes no prefix (skipped like seq 402).
  const plain = fig({ xaxis: { type: "linear" }, yaxis: { type: "log", tickmode: "array", tickvals: [1], ticktext: ["1"] } });
  const before = JSON.stringify(plain);
  applyAxisLabelExtras(plain, opts());
  strictEqual(JSON.stringify(plain), before);
  const d = fig({ xaxis: { type: "linear", tickmode: "array", tickvals: [0], ticktext: ["2024"] } });
  applyAxisLabelExtras(d, opts({ xTickSuffix: "!" }), false, { dateX: true });
  deepStrictEqual(axisOf(d, "xaxis").ticktext, ["2024"]);

  // Horizontal swap: y keys land on the physical x axis.
  const hz = fig({ xaxis: { type: "linear" }, yaxis: { type: "category" } });
  applyAxisLabelExtras(hz, opts({ yTickPrefix: ">" }), true);
  strictEqual(axisOf(hz, "xaxis").tickprefix, ">");
}

// ── persistence, layouts, unify ────────────────────────────────────────────

{
  const nodes = {
    t1: { id: "t1", type: "table", name: "T", parentId: null, tableType: "xy", data: { columns: [], rows: [] } },
    g1: {
      id: "g1", type: "graph", name: "G", parentId: "t1", graphType: "xy-scatter",
      graphOptions: {
        ...DEFAULT_GRAPH_OPTIONS, xScale: "ln", yReversed: true, xShowMinorTicks: true,
        yTickPrefix: "~", yTickSuffix: " µg", xTickAngle: -45,
      },
    },
  };
  const text = serializeProjectFile({ nodes, rootOrder: ["t1", "g1"], childOrder: { t1: ["g1"] }, activeNodeId: "g1" } as never);
  const parsed = parseProjectFile(JSON.parse(text));
  if ("error" in parsed) throw new Error(parsed.error);
  const o = parsed.project.nodes.g1.graphOptions!;
  strictEqual(o.xScale, "ln");
  strictEqual(o.yReversed, true);
  strictEqual(o.xShowMinorTicks, true);
  strictEqual(o.yTickPrefix, "~");
  strictEqual(o.yTickSuffix, " µg");
  strictEqual(o.xTickAngle, -45);

  // Bogus values refused field by field.
  const bogus = JSON.parse(text) as { project: { nodes: Record<string, { graphOptions: Record<string, unknown> }> } };
  bogus.project.nodes.g1.graphOptions = {
    ...bogus.project.nodes.g1.graphOptions,
    xScale: "ln2", yReversed: "yes", xTickAngle: "steep", yTickPrefix: 4,
  };
  const parsed2 = parseProjectFile(bogus);
  if ("error" in parsed2) throw new Error(parsed2.error);
  const o2 = parsed2.project.nodes.g1.graphOptions!;
  strictEqual(o2.xScale, "linear"); // bogus choice reads as the default
  strictEqual(o2.yReversed, undefined);
  strictEqual(o2.xTickAngle, undefined);
  strictEqual(o2.yTickPrefix, undefined);

  // Layouts carry the label look (prefix/suffix/angle/minor mode) but not
  // reversal — a scale property, like scales and ranges (see types.ts).
  const style = captureLayoutStyle({
    ...DEFAULT_GRAPH_OPTIONS, yReversed: true, yTickSuffix: " µg", xTickAngle: -45, xShowMinorTicks: false,
  } as GraphOptions);
  strictEqual(style.yTickSuffix, " µg");
  strictEqual(style.xTickAngle, -45);
  strictEqual(style.xShowMinorTicks, false);
  strictEqual((style as unknown as Record<string, unknown>).yReversed, undefined);
  const read = readLayoutStyle({ yTickSuffix: 3, xTickAngle: -30, yReversed: true })!;
  strictEqual(read.yTickSuffix, undefined);
  strictEqual(read.xTickAngle, -30);
  strictEqual((read as unknown as Record<string, unknown>).yReversed, undefined);

  // Unify carries the new look/scale-direction keys with axis guards.
  ok(UNIFY_SCALAR_KEYS.includes("yReversed"));
  ok(UNIFY_SCALAR_KEYS.includes("xTickAngle"));
  const ex = { type: "xy-scatter", options: opts({ yReversed: true }) } as never;
  strictEqual(styleFieldMaps("yReversed", ex, ex), null);
  strictEqual(styleFieldMaps("y2Reversed", { type: "xy-scatter", options: opts() } as never, ex), "no right Y axis");
  strictEqual(styleFieldMaps("xTickPrefix", ex, ex), null);
}

console.log("axis-scales pins: all passed");
