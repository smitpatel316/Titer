/// <reference types="node" />
// Pin tests for lane plane/parity-mediums (seq 181 remainder, 357, 358,
// 401, 402). Standalone: `node --import tsx tests/parity-mediums/parity-mediums.ts`.
// Ordinary well-behaved results are pinned bit-identical alongside each
// new behaviour (untouched options draw exactly as before).
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_GRAPH_OPTIONS, type GraphOptions, type TableData } from "../../src/store/types";
import { parseProjectFile, serializeProjectFile, validateAnalysisParams } from "../../src/lib/project-file";
import { readTable, variableObjectsOf } from "../../src/lib/dataset";
import {
  applyAdditionalTicks,
  applyAxisVisibility,
  applyScaleBars,
  paintOf,
} from "../../src/views/graphs/plot-helpers";
import { GRAPHS, newGraphOptions, variablePair, type GraphFigure } from "../../src/views/graphs/index";
import { heatmapCellText } from "../../src/views/graphs/heatmap";
import { addCovarianceHeatmap } from "../../src/views/graphs/covariance-heatmap";
import { parseTicksText } from "../../src/views/graphs/panel-controls";
import { dfMethodOf } from "../../src/views/analyses/wizards/shared";
import { captureLayoutStyle, readLayoutStyle } from "../../src/lib/saved-layouts";
import { styleFieldMaps } from "../../src/lib/graph-unify";

const fig = (layout: Record<string, unknown>): GraphFigure =>
  ({ data: [], layout }) as unknown as GraphFigure;
const opts = (patch: Partial<GraphOptions> = {}): GraphOptions => ({ ...newGraphOptions("xy-scatter"), ...patch });
const axisOf = (f: GraphFigure, key: string) => f.layout[key] as Record<string, unknown>;

// ── seq 402: additional ticks ─────────────────────────────────────────────

{
  // Automatic axis: user majors become the tick set (stated in the panel),
  // sorted and deduplicated, labelled with the shared num().
  const f = fig({ xaxis: { type: "linear" }, yaxis: { type: "linear" } });
  applyAdditionalTicks(f, opts({ xTicks: [10, 2, 10, 5.5] }));
  const x = axisOf(f, "xaxis");
  strictEqual(x.tickmode, "array");
  deepStrictEqual(x.tickvals, [2, 5.5, 10]);
  deepStrictEqual(x.ticktext, ["2", "5.5", "10"]);

  // A number-format axis labels its added ticks in that format.
  const g = fig({ xaxis: { type: "linear" }, yaxis: { type: "linear" } });
  applyAdditionalTicks(g, opts({ yTicks: [1.23456], yNumberFormat: { format: "decimal", decimals: 2 } }));
  deepStrictEqual(axisOf(g, "yaxis").ticktext, ["1.23"]);

  // Listed ticks (a log axis's powers): user ticks merge in, a float twin
  // of a listed power (10^-3 vs 0.001) does not duplicate.
  const h = fig({ xaxis: { type: "log", tickmode: "array", tickvals: [0.001, 0.01, 0.1, 1], ticktext: ["a", "b", "c", "d"] } });
  applyAdditionalTicks(h, opts({ xTicks: [0.001, 5] }));
  deepStrictEqual(axisOf(h, "xaxis").tickvals, [0.001, 0.01, 0.1, 1, 5]);
  deepStrictEqual(axisOf(h, "xaxis").ticktext, ["a", "b", "c", "d", "5"]);

  // Minor ticks always add, preserving the axis's minor grid styling.
  const m = fig({ yaxis: { type: "linear", minor: { showgrid: true, gridcolor: "#eee", ticks: "outside", ticklen: 3 } } });
  applyAdditionalTicks(m, opts({ yMinorTicks: [0.25, 0.75] }));
  const minor = axisOf(m, "yaxis").minor as Record<string, unknown>;
  strictEqual(minor.tickmode, "array");
  deepStrictEqual(minor.tickvals, [0.25, 0.75]);
  strictEqual(minor.showgrid, true);
  strictEqual(minor.ticklen, 3);

  // Skipped where the panel says none draw: broken axis, category axis,
  // date X. Untouched options leave the figure bit-identical.
  const broken = { segments: 2, style: "|", gapPercent: 10, ranges: [{}, {}] } as const;
  const b = fig({ yaxis: { type: "linear" } });
  applyAdditionalTicks(b, opts({ yTicks: [1], yMinorTicks: [2], yBreak: broken as never }));
  strictEqual(axisOf(b, "yaxis").tickvals, undefined);
  const c = fig({ xaxis: { type: "category", tickmode: "array", tickvals: [0] } });
  applyAdditionalTicks(c, opts({ xTicks: [1] }));
  deepStrictEqual(axisOf(c, "xaxis").tickvals, [0]);
  const d = fig({ xaxis: { type: "linear" } });
  applyAdditionalTicks(d, opts({ xTicks: [1] }), false, { dateX: true });
  strictEqual(axisOf(d, "xaxis").tickvals, undefined);
  const plain = fig({ xaxis: { type: "linear" }, yaxis: { type: "linear", dtick: 5 } });
  const before = JSON.stringify(plain);
  applyAdditionalTicks(plain, opts());
  strictEqual(JSON.stringify(plain), before);

  // Horizontal graphs keep value settings in the y keys: yTicks land on
  // the physical xaxis.
  const hz = fig({ xaxis: { type: "linear" }, yaxis: { type: "category" } });
  applyAdditionalTicks(hz, opts({ yTicks: [7] }), true);
  deepStrictEqual(axisOf(hz, "xaxis").tickvals, [7]);

  // The panel's text parsing: separators, junk and repeats.
  deepStrictEqual(parseTicksText("1, 2.5; 3 abc 1 -1"), [-1, 1, 2.5, 3]);
  deepStrictEqual(parseTicksText(""), []);
}

// ── seq 401: hidden axes + scale bars ─────────────────────────────────────

{
  const f = fig({
    xaxis: { type: "linear", showgrid: true, ticks: "outside", title: { text: "Dose" }, minor: { showgrid: true, ticks: "outside" } },
    yaxis: { type: "linear", title: { text: "Y" } },
  });
  applyAxisVisibility(f, opts({ xHidden: true }));
  const x = axisOf(f, "xaxis");
  strictEqual(x.showline, false);
  strictEqual(x.showticklabels, false);
  strictEqual(x.ticks, "");
  strictEqual(x.showgrid, false);
  strictEqual((x.title as Record<string, unknown>).text, "");
  strictEqual((x.minor as Record<string, unknown>).ticks, "");
  // The other axis is untouched; no hidden option leaves all bit-identical.
  strictEqual((axisOf(f, "yaxis").title as Record<string, unknown>).text, "Y");
  const plain = fig({ xaxis: { type: "linear", title: { text: "Dose" } } });
  const before = JSON.stringify(plain);
  applyAxisVisibility(plain, opts());
  strictEqual(JSON.stringify(plain), before);
  // Horizontal swap: yHidden hides the physical xaxis there.
  const hz = fig({ xaxis: { type: "linear" }, yaxis: { type: "category" } });
  applyAxisVisibility(hz, opts({ yHidden: true }), true);
  strictEqual(axisOf(hz, "xaxis").showline, false);

  // Scale bar on a ranged axis: length in data units, caps, written label.
  const s = fig({ xaxis: { type: "linear", range: [0, 100] }, yaxis: { type: "linear", range: [-10, 10] } });
  applyScaleBars(s, opts({ xScaleBar: { length: 20 }, yScaleBar: { length: 5, label: "5 units" } }));
  const shapes = (s.layout.shapes as Record<string, unknown>[]) ?? [];
  const anns = (s.layout.annotations as Record<string, unknown>[]) ?? [];
  strictEqual(shapes.length, 6);
  const xbar = shapes.find((sh) => sh.xref === "x" && sh.yref === "paper" && sh.x0 !== sh.x1)!;
  strictEqual((xbar.x1 as number) - (xbar.x0 as number), 20);
  strictEqual(anns.find((a) => a.xref === "x")?.text, "20");
  strictEqual(anns.find((a) => a.yref === "y")?.text, "5 units");
  // Anchored 2% in from the axis start, on both bars.
  strictEqual(xbar.x0, 2);
  const ybar = shapes.find((sh) => sh.yref === "y" && sh.xref === "paper" && sh.y0 !== sh.y1)!;
  strictEqual(ybar.y0, -10 + 20 * 0.02);

  // A bar longer than the span is not drawn (it would lie); an automatic
  // axis with no listed ticks has nothing to anchor to.
  const long = fig({ xaxis: { type: "linear", range: [0, 10] } });
  applyScaleBars(long, opts({ xScaleBar: { length: 50 } }));
  strictEqual(long.layout.shapes, undefined);
  const auto = fig({ xaxis: { type: "linear" } });
  applyScaleBars(auto, opts({ xScaleBar: { length: 2 } }));
  strictEqual(auto.layout.shapes, undefined);
  // Listed ticks anchor when no range is set.
  const ticked = fig({ xaxis: { type: "linear", tickmode: "array", tickvals: [0, 50, 100] } });
  applyScaleBars(ticked, opts({ xScaleBar: { length: 25, color: "#ff0000" } }));
  const tshapes = (ticked.layout.shapes as Record<string, unknown>[]) ?? [];
  strictEqual(tshapes.length, 3);
  strictEqual((tshapes[0].line as Record<string, unknown>).color, "#ff0000");
  // Untouched: no shapes or annotations appear.
  const plain2 = fig({ xaxis: { type: "linear", range: [0, 1] } });
  applyScaleBars(plain2, opts());
  strictEqual(plain2.layout.shapes, undefined);
}

// ── persistence (.hlx round-trip) + layouts ───────────────────────────────

{
  const nodes = {
    t1: {
      id: "t1", type: "table", name: "Dose", parentId: null, tableType: "xy",
      data: { columns: ["Title", "X", "Y"], rows: [[null, "1", "2"], [null, "3", "4"]] },
    },
    g1: {
      id: "g1", type: "graph", name: "G", parentId: "t1", graphType: "xy-scatter",
      graphOptions: {
        ...DEFAULT_GRAPH_OPTIONS, xHidden: true, yTicks: [3, 1, 3], yMinorTicks: [0.5],
        xScaleBar: { length: 2, label: "2 units" }, heatmapGap: 4, heatmapZMin: -1,
      },
    },
  };
  const text = serializeProjectFile({
    nodes, rootOrder: ["t1", "g1"], childOrder: { t1: ["g1"] }, activeNodeId: "g1",
  } as never);
  const parsed = parseProjectFile(JSON.parse(text));
  if ("error" in parsed) throw new Error(parsed.error);
  const o = parsed.project.nodes.g1.graphOptions!;
  strictEqual(o.xHidden, true);
  deepStrictEqual(o.yTicks, [3, 1, 3]); // verbatim; dedup is a draw-time rule
  deepStrictEqual(o.yMinorTicks, [0.5]);
  deepStrictEqual(o.xScaleBar, { length: 2, label: "2 units" });
  strictEqual(o.heatmapGap, 4);
  strictEqual(o.heatmapZMin, -1);

  // Bogus file values are refused field by field, the rest kept.
  const bogus = JSON.parse(text) as { project: { nodes: Record<string, { graphOptions: Record<string, unknown> }> } };
  bogus.project.nodes.g1.graphOptions = {
    ...bogus.project.nodes.g1.graphOptions,
    xScaleBar: { length: -2 }, xTicks: ["a", 5, null], yHidden: "yes",
  };
  const parsed2 = parseProjectFile(bogus);
  if ("error" in parsed2) throw new Error(parsed2.error);
  const o2 = parsed2.project.nodes.g1.graphOptions!;
  strictEqual(o2.xScaleBar, undefined);
  deepStrictEqual(o2.xTicks, [5]);
  strictEqual(o2.yHidden, undefined);

  // Layouts carry the look (hidden axes, heatmap cell look) and not the
  // data-referring colour limits; a bogus layout field drops alone.
  const style = captureLayoutStyle({ ...DEFAULT_GRAPH_OPTIONS, xHidden: true, heatmapGap: 5, heatmapZMin: 9 } as GraphOptions);
  strictEqual(style.xHidden, true);
  strictEqual(style.heatmapGap, 5);
  strictEqual((style as unknown as Record<string, unknown>).heatmapZMin, undefined);
  const read = readLayoutStyle({ xHidden: "yes", heatmapGap: 3, heatmapColorbarTitle: "Cov" })!;
  strictEqual(read.xHidden, undefined);
  strictEqual(read.heatmapGap, 3);
  strictEqual(read.heatmapColorbarTitle, "Cov");

  // Unify carries a hidden axis like gridlines, and refuses a right-axis
  // hide where the target has no right axis.
  const ex = { type: "xy-scatter", options: opts({ y2Hidden: true }) } as never;
  strictEqual(styleFieldMaps("xHidden", ex, ex), null);
  strictEqual(styleFieldMaps("y2Hidden", { type: "xy-scatter", options: opts() } as never, ex), "no right Y axis");
}

// ── seq 357: heatmap formatting completion ────────────────────────────────

{
  const cols = readTable({
    columns: ["Title", "A", "B"],
    rows: [[null, "0.123456789", "2"], [null, "3", "4"]],
  }).numeric;
  const base = { ...newGraphOptions("heatmap"), heatmapShowValues: true };
  const plain = GRAPHS.heatmap.build(cols, base, paintOf(base, 0));
  const pt = plain.data[0] as Record<string, unknown>;
  // Untouched: no gap/limits keys, num() values — exactly as before.
  strictEqual(pt.xgap, undefined);
  strictEqual(pt.zmin, undefined);
  deepStrictEqual(pt.text, [["0.1235", "2"], ["3", "4"]]);

  const fancy: GraphOptions = {
    ...base, heatmapGap: 3, heatmapZMin: -1, heatmapZMax: 9,
    heatmapCellSize: 20, heatmapDecimals: 2, heatmapColorbarTitle: "Level",
  };
  const tr = GRAPHS.heatmap.build(cols, fancy, paintOf(fancy, 0)).data[0] as Record<string, unknown>;
  strictEqual(tr.xgap, 3);
  strictEqual(tr.ygap, 3);
  strictEqual(tr.zmin, -1);
  strictEqual(tr.zmax, 9);
  deepStrictEqual(tr.text, [["0.12", "2.00"], ["3.00", "4.00"]]);
  strictEqual((tr.textfont as Record<string, unknown>).size, 20);
  strictEqual(((tr.colorbar as Record<string, unknown>).title as Record<string, unknown>).text, "Level");

  // An inverted colour pair carries neither limit on the plain heatmap.
  const inv = { ...base, heatmapZMin: 9, heatmapZMax: -1 };
  const invTr = GRAPHS.heatmap.build(cols, inv, paintOf(inv, 0)).data[0] as Record<string, unknown>;
  strictEqual(invTr.zmin, undefined);
  strictEqual(invTr.zmax, undefined);

  strictEqual(heatmapCellText(1.2345), "1.234"); // num(): 4 significant figures… (1.2345 → "1.234")
  strictEqual(heatmapCellText(1.2345, 0), "1");
  strictEqual(heatmapCellText(1.2345, 99), "1.2345000000"); // clamped to 10 decimals

  // Covariance heatmap: user limits win per end; an inverted pair falls
  // back to the symmetric auto limits; decimals apply to its values too.
  const outcome = {
    covariance: { variables: ["a", "b"], values: [[4, -1], [-1, 9]] },
  } as never;
  const covFig = fig({});
  addCovarianceHeatmap(covFig, outcome, opts({ heatmapZMin: 0 }));
  const ct = covFig.data[0] as Record<string, unknown>;
  strictEqual(ct.zmin, 0);
  strictEqual(ct.zmax, 9); // symmetric auto maxAbs = 9 stands
  const invFig = fig({});
  addCovarianceHeatmap(invFig, outcome, opts({ heatmapZMin: 5, heatmapZMax: 5, heatmapDecimals: 1 }));
  const it = invFig.data[0] as Record<string, unknown>;
  strictEqual(it.zmin, -9);
  strictEqual(it.zmax, 9);
  deepStrictEqual(it.text, [["4.0", "-1.0"], ["-1.0", "9.0"]]);
}

// ── seq 358: MV variable objects + label-safe graph defaults ─────────────

{
  const data = {
    columns: ["Title", "ID", "Dose", "Sex", "Resp"],
    rows: [
      [null, "101", "0.5", "F", "2"],
      [null, "102", "1", "M", "4"],
      [null, "103", "2", "F", "6"],
    ],
    variableTypes: {
      ID: { type: "label", manual: true },
      Dose: { type: "continuous", manual: false },
      Sex: { type: "categorical", manual: true },
      Resp: { type: "continuous", manual: true },
    },
    levelOrder: { Sex: ["m", "f"] },
  } as unknown as TableData;
  const table = readTable(data);
  const vars = variableObjectsOf(table);
  deepStrictEqual(vars.map((v) => v.name), ["ID", "Dose", "Sex", "Resp"]);
  deepStrictEqual(vars.map((v) => v.type), ["label", "continuous", "categorical", "continuous"]);
  deepStrictEqual(vars.map((v) => v.manual), [true, false, true, true]);
  deepStrictEqual(vars[2].levels, ["M", "F"]); // stored order wins over entry order
  deepStrictEqual(vars[1].levels, []);

  const pair = variablePair(table.numeric, opts());
  deepStrictEqual([pair[0]?.name, pair[1]?.name], ["Dose", "Resp"]); // ID label skipped by default
  const explicit = variablePair(table.numeric, opts({ xVariable: "ID", yVariable: "Dose" }));
  deepStrictEqual([explicit[0]?.name, explicit[1]?.name], ["Dose", "Resp"]); // …and by choice
  // An untyped table reads exactly as before: first two numeric columns.
  const untyped = readTable({
    columns: ["Title", "ID", "Dose", "Resp"],
    rows: [[null, "101", "0.5", "2"], [null, "102", "1", "4"]],
  } as unknown as TableData);
  const before = variablePair(untyped.numeric, opts());
  deepStrictEqual([before[0]?.name, before[1]?.name], ["ID", "Dose"]);
}

// ── seq 181 remainder: Auto denominator DF ────────────────────────────────

{
  deepStrictEqual(validateAnalysisParams("mixed-effects", { dfMethod: "auto" }).errors, []);
  deepStrictEqual(validateAnalysisParams("rm-anova", { mixed: true, dfMethod: "auto" }).errors, []);
  ok(validateAnalysisParams("mixed-effects", { dfMethod: "sometimes" }).errors.length >= 1);
  strictEqual(dfMethodOf({ dfMethod: "auto" }), "auto"); // preserved, not rewritten
  strictEqual(dfMethodOf({}), "kenward-roger"); // pre-choice answers keep the old default
  strictEqual(dfMethodOf({ dfMethod: "bogus" }), "kenward-roger");

  const schema = JSON.parse(
    readFileSync(new URL("../../src-tauri/src/analysis-params-schema.json", import.meta.url), "utf8"),
  ) as Record<string, { params?: { name: string; enum?: string[] }[] }>;
  const mixedParam = schema["mixed-effects"]?.params?.find((p) => p.name === "dfMethod");
  ok(mixedParam?.enum?.includes("auto"), `mixed-effects schema dfMethod must offer "auto"`);
  ok(mixedParam?.enum?.includes("kenward-roger"), "mixed-effects schema keeps the explicit methods");
  // rm-anova's schema enum is asserted verbatim by a shared pin this lane
  // must not edit (tests/checks.ts one-way-mixed-audit), so "auto" is
  // accepted by validation + the engine there but listed at integration.
  const rmParam = schema["rm-anova"]?.params?.find((p) => p.name === "dfMethod");
  deepStrictEqual(rmParam?.enum, ["legacy", "satterthwaite", "kenward-roger"]);
}

console.log("PASS: parity-mediums pins (seq 181 auto, 357, 358, 401, 402)");
