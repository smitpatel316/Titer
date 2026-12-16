/// <reference types="node" />
// Lane F (Plane Round 3): seq 408 row-title tick labels, 409 frame style +
// page colours, 410 origin position, 411 per-spine colour/thickness,
// 412 Y-title location/rotation, 413 Graph Inspector, 414 categorical
// tick controls. Pins the shared applyAxisFrame pass, persistence,
// layouts, unify guards and the inspector's resolved rows. Every pin
// fails on the base commit (the options and the pass do not exist there).
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseProjectFile,
  serializeProjectFile,
  type ProjectFilePayload,
} from "../../src/lib/project-file";
import {
  captureLayoutStyle,
  readLayoutStyle,
} from "../../src/lib/saved-layouts";
import { styleFieldMaps, UNIFY_EXTRA_KEYS } from "../../src/lib/graph-unify";
import { DEFAULT_GRAPH_OPTIONS, GRAPH_LIMITS, type GraphOptions, type ProjectNode } from "../../src/store/types";
import { newGraphOptions, type GraphFigure } from "../../src/views/graphs";
import { applyAxisFrame, resolvedFrameColors } from "../../src/views/graphs/axis-frame";
import { graphInspectorGroups } from "../../src/views/graphs/graph-inspector";
import type { CheckRegistrar } from "../checks/types";

const opts = (patch: Partial<GraphOptions> = {}): GraphOptions => ({ ...DEFAULT_GRAPH_OPTIONS, ...patch });

function fig(patch: Record<string, unknown> = {}): GraphFigure {
  return {
    data: [],
    layout: {
      paper_bgcolor: "#ffffff",
      plot_bgcolor: "#ffffff",
      font: { color: "#111827", size: 13 },
      margin: { l: 60, r: 16, t: 16, b: 40 },
      xaxis: { type: "linear", title: { text: "X", standoff: 12 }, linecolor: "#111827", linewidth: 1 },
      yaxis: { type: "linear", title: { text: "Y units", standoff: 2, font: { size: 13 } }, linecolor: "#111827", linewidth: 1 },
      ...patch,
    },
  } as unknown as GraphFigure;
}

const layout = (f: GraphFigure) => f.layout as unknown as Record<string, Record<string, unknown>>;

export function registerAxisFrameInspectorChecks(check: CheckRegistrar): void {
  check("laneF 408: row titles label a numeric X axis (untitled row keeps its number, duplicates collapse)", () => {
    const f = fig();
    applyAxisFrame(f, opts({ xRowTitleLabels: true }), {
      rowTitles: ["ctrl", "low dose", "low dose", null],
      rowXs: [0, 10, 10, 30],
    });
    const x = layout(f).xaxis;
    strictEqual(x.tickmode, "array");
    deepStrictEqual(x.tickvals, [0, 10, 30]);
    deepStrictEqual(x.ticktext, ["ctrl", "low dose", "30"]);
  });

  check("laneF 408: row-title labels never touch a log axis, a broken X axis, or an unset option", () => {
    const log = fig({ xaxis: { type: "log", title: { text: "X" } } });
    applyAxisFrame(log, opts({ xRowTitleLabels: true }), { rowTitles: ["a"], rowXs: [1] });
    strictEqual(layout(log).xaxis.tickmode, undefined);
    const broken = fig();
    applyAxisFrame(broken, opts({ xRowTitleLabels: true, xBreak: { segments: 2, style: "|", gapPercent: 10, ranges: [{}, {}] } }), {
      rowTitles: ["a"],
      rowXs: [1],
    });
    strictEqual(layout(broken).xaxis.tickmode, undefined);
    const userTicks = fig();
    applyAxisFrame(userTicks, opts({ xRowTitleLabels: true, xTicks: [7, 8] }), { rowTitles: ["a"], rowXs: [7] });
    strictEqual(layout(userTicks).xaxis.tickmode, undefined, "user-added ticks (402) win over row titles");
    const off = fig();
    const before = JSON.stringify(off);
    applyAxisFrame(off, opts(), { rowTitles: ["a"], rowXs: [1] });
    strictEqual(JSON.stringify(off), before, "defaults leave the figure byte-identical");
  });

  check("laneF 409: frame box mirrors every spine, none hides spines, paper/plot colours replace the background", () => {
    const boxed = fig();
    applyAxisFrame(boxed, opts({ frameStyle: "box", paperColor: "#ffeeee", plotColor: "#eef4ff" }));
    strictEqual(layout(boxed).xaxis.mirror, true);
    strictEqual(layout(boxed).yaxis.mirror, true);
    strictEqual(boxed.layout.paper_bgcolor, "#ffeeee");
    strictEqual(boxed.layout.plot_bgcolor, "#eef4ff");
    const none = fig();
    applyAxisFrame(none, opts({ frameStyle: "none", paperColor: "not-a-colour" }));
    strictEqual(layout(none).xaxis.showline, false);
    strictEqual(layout(none).yaxis.showline, false);
    strictEqual(none.layout.paper_bgcolor, "#ffffff", "an invalid page colour is ignored, never painted");
    const open = fig();
    applyAxisFrame(open, opts({ frameStyle: "open" }));
    strictEqual(layout(open).xaxis.mirror, undefined);
    deepStrictEqual(resolvedFrameColors(opts({ background: "transparent" })).paper, "rgba(0,0,0,0)");
    strictEqual(resolvedFrameColors(opts({ background: "transparent", paperColor: "#123456" })).paper, "#123456");
  });

  check("laneF 410: origin lines draw at the crossing values in the crossed spine's look; log axes take none", () => {
    const f = fig();
    applyAxisFrame(f, opts({ xOrigin: 2, yOrigin: 5, ySpineColor: "#cc0000", xSpineWidth: 3 }));
    const shapes = layout(f).shapes as unknown as Record<string, unknown>[];
    strictEqual(shapes.length, 2);
    const vertical = shapes.find((s) => s.x0 === 2) as Record<string, unknown>;
    const horizontal = shapes.find((s) => s.y0 === 5) as Record<string, unknown>;
    ok(vertical && horizontal, "both crossing lines drawn");
    deepStrictEqual(vertical.line, { color: "#cc0000", width: 1 }, "vertical line takes the Y spine's look");
    deepStrictEqual(horizontal.line, { color: "#111827", width: 3 }, "horizontal line takes the X spine's look");
    strictEqual(vertical.yref, "paper");
    strictEqual(horizontal.xref, "paper");
    const log = fig({ xaxis: { type: "log" } });
    applyAxisFrame(log, opts({ xOrigin: 2 }));
    strictEqual(layout(log).shapes, undefined, "no origin line on a log axis");
  });

  check("laneF 411: per-spine colour/thickness override only their spine, with the horizontal swap", () => {
    const f = fig();
    applyAxisFrame(f, opts({ xSpineColor: "#0044cc", xSpineWidth: 2.5 }));
    strictEqual(layout(f).xaxis.linecolor, "#0044cc");
    strictEqual(layout(f).xaxis.linewidth, 2.5);
    strictEqual(layout(f).yaxis.linecolor, "#111827", "the Y spine keeps the shared axis ink");
    const horiz = fig();
    applyAxisFrame(horiz, opts({ ySpineColor: "#009900" }), { horizontal: true });
    strictEqual(layout(horiz).xaxis.linecolor, "#009900", "logical Y settings land on the physical X axis");
    strictEqual(layout(horiz).yaxis.linecolor, "#111827");
  });

  check("laneF 412: a relocated Y title becomes a placed annotation; the defaults keep the axis title", () => {
    const moved = fig();
    applyAxisFrame(moved, opts({ yTitleLocation: 0.9, yTitleRotation: 0 }));
    strictEqual(layout(moved).yaxis.title, undefined);
    const anns = layout(moved).annotations as unknown as Record<string, unknown>[];
    strictEqual(anns.length, 1);
    strictEqual(anns[0].text, "Y units");
    strictEqual(anns[0].y, 0.9);
    strictEqual(anns[0].textangle, 0);
    const centred = fig();
    applyAxisFrame(centred, opts({ yTitleLocation: 0.5, yTitleRotation: -90 }));
    strictEqual((layout(centred).yaxis.title as Record<string, unknown>).text, "Y units");
    strictEqual(layout(centred).annotations, undefined, "default placement draws exactly as before");
  });

  check("laneF 414: category labels thin by skip and turn by angle; log power ticks are untouched", () => {
    const cat = fig({
      xaxis: { type: "linear", tickmode: "array", tickvals: [0, 1, 2, 3, 4], ticktext: ["a", "b", "c", "d", "e"], autotickangles: [0, 90] },
    });
    applyAxisFrame(cat, opts({ catTickSkip: 2, catTickRotate: -45 }));
    deepStrictEqual(layout(cat).xaxis.tickvals, [0, 2, 4]);
    deepStrictEqual(layout(cat).xaxis.ticktext, ["a", "c", "e"]);
    strictEqual(layout(cat).xaxis.tickangle, -45);
    strictEqual(layout(cat).xaxis.autotickangles, undefined);
    const powers = fig({ yaxis: { type: "log", tickmode: "array", tickvals: [1, 10], ticktext: ["1", "10"] } });
    applyAxisFrame(powers, opts({ catTickSkip: 5, catTickRotate: 30 }));
    deepStrictEqual(layout(powers).yaxis.ticktext, ["1", "10"], "a log axis keeps its powers");
    strictEqual(layout(powers).yaxis.tickangle, undefined);
  });

  check("laneF 413: the inspector resolves graph, point and drawing picks read-only", () => {
    const graphGroups = graphInspectorGroups({
      options: opts({ frameStyle: "box", paperColor: "#aabbcc", xSpineWidth: 4 }),
      selectedKeys: [],
      drawnStyleOf: () => undefined,
    });
    const graphRows = Object.fromEntries(graphGroups[0].rows.map((r) => [r.label, r.value]));
    strictEqual(graphRows["Frame"], "box");
    strictEqual(graphRows["Paper colour"], "#aabbcc");
    strictEqual(graphRows["X spine"], "#111827, 4 px");
    const pointGroups = graphInspectorGroups({
      options: opts({ points: { "Y1#2": { size: 11 } } }),
      selectedKeys: ["Y1#2", "Y1#3"],
      drawnStyleOf: () => ({ color: "#d55e00", size: 9, shape: "square", fill: 0.5, outline: 1.5 }),
    });
    const pointRows = Object.fromEntries(pointGroups[0].rows.map((r) => [r.label, r.value]));
    strictEqual(pointGroups[0].title, "Picked point");
    strictEqual(pointRows["Drawn colour"], "#d55e00");
    strictEqual(pointRows["Drawn shape"], "square");
    strictEqual(pointRows["Also picked"], "1 more");
    ok(pointRows["Its own style"].includes("size: 11"), "the point's own override is named");
    const drawingGroups = graphInspectorGroups({
      options: opts(),
      selectedKeys: ["Y1#2"],
      drawnStyleOf: () => undefined,
      pickedDrawing: { kind: "line", x0: 1, y0: 2, x1: 3, y1: 4, width: 2, dash: "dash", color: "#0000cc", text: "note" },
    });
    strictEqual(drawingGroups[0].title, "Picked drawing", "a picked drawing wins over picked points");
    strictEqual(Object.fromEntries(drawingGroups[0].rows.map((r) => [r.label, r.value]))["Text"], "note");
  });

  check("laneF persistence: every new option round-trips the file; a bogus frame style reads as unset", () => {
    const table: ProjectNode = {
      id: "t1",
      type: "table",
      name: "Doses",
      parentId: null,
      tableType: "xy",
      data: { columns: ["Title", "X", "Y1"], rows: [["a", "1", "2"], ["b", "2", "3"]] },
    };
    const graph: ProjectNode = {
      id: "g1",
      type: "graph",
      name: "Plot",
      parentId: "t1",
      graphType: "xy-scatter",
      graphOptions: {
        ...newGraphOptions("xy-scatter"),
        xRowTitleLabels: true,
        frameStyle: "box",
        paperColor: "#112233",
        plotColor: "#445566",
        xOrigin: 1.5,
        yOrigin: -2,
        xSpineColor: "#cc0000",
        ySpineWidth: 3,
        yTitleLocation: 0.75,
        yTitleRotation: -45,
        catTickSkip: 3,
        catTickRotate: 30,
      },
    };
    const payload: ProjectFilePayload = { nodes: { t1: table, g1: graph }, rootOrder: ["t1"], childOrder: { t1: ["g1"] }, activeNodeId: "g1" };
    const text = serializeProjectFile(payload);
    const result = parseProjectFile(JSON.parse(text));
    if ("error" in result) throw new Error(result.error);
    const back = result.project.nodes.g1.graphOptions as GraphOptions;
    strictEqual(back.xRowTitleLabels, true);
    strictEqual(back.frameStyle, "box");
    strictEqual(back.paperColor, "#112233");
    strictEqual(back.plotColor, "#445566");
    strictEqual(back.xOrigin, 1.5);
    strictEqual(back.yOrigin, -2);
    strictEqual(back.xSpineColor, "#cc0000");
    strictEqual(back.ySpineWidth, 3);
    strictEqual(back.yTitleLocation, 0.75);
    strictEqual(back.yTitleRotation, -45);
    strictEqual(back.catTickSkip, 3);
    strictEqual(back.catTickRotate, 30);
    const tampered = JSON.parse(text) as { project: { nodes: Record<string, { graphOptions: Record<string, unknown> }> } };
    tampered.project.nodes.g1.graphOptions.frameStyle = "wobbly";
    tampered.project.nodes.g1.graphOptions.paperColor = "red-ish";
    const repaired = parseProjectFile(tampered);
    if ("error" in repaired) throw new Error(repaired.error);
    const fixed = repaired.project.nodes.g1.graphOptions as GraphOptions;
    strictEqual(fixed.frameStyle, undefined, "an unknown frame style reads as unset (open)");
    strictEqual(fixed.paperColor, undefined, "a non-hex page colour reads as unset");
  });

  check("laneF layouts + unify: appearance fields carry, data-named fields stay out, guards refuse the right axis", () => {
    const style = captureLayoutStyle(
      opts({ frameStyle: "none", paperColor: "#102030", xSpineColor: "#ff0000", catTickSkip: 4, xOrigin: 9, xRowTitleLabels: true }),
    );
    strictEqual(style.frameStyle, "none");
    strictEqual(style.paperColor, "#102030");
    strictEqual(style.xSpineColor, "#ff0000");
    strictEqual(style.catTickSkip, 4);
    strictEqual((style as unknown as Record<string, unknown>).xOrigin, undefined, "an origin names data values — not the look");
    strictEqual((style as unknown as Record<string, unknown>).xRowTitleLabels, undefined, "row-title labels name the source rows — not the look");
    const read = readLayoutStyle({ paperColor: "#102030", xSpineColor: "blue", frameStyle: "box", yTitleRotation: -30 });
    ok(read, "the layout reads");
    strictEqual(read.paperColor, "#102030");
    strictEqual(read.xSpineColor, undefined, "a non-hex spine colour is dropped on read");
    strictEqual(read.frameStyle, "box");
    strictEqual(read.yTitleRotation, -30);
    ok((UNIFY_EXTRA_KEYS as readonly string[]).includes("frameStyle"));
    ok((UNIFY_EXTRA_KEYS as readonly string[]).includes("yTitleRotation"));
    ok(!(UNIFY_EXTRA_KEYS as readonly string[]).includes("xOrigin"));
    const noRight = { type: "xy-scatter" as const, table: "xy", options: opts(), series: [] };
    const source = { type: "xy-scatter" as const, table: "xy", options: opts({ y2SpineWidth: 3 }), series: [] };
    ok(styleFieldMaps("y2SpineWidth", noRight, source)?.includes("no right Y"), "a right-spine field needs a right axis");
  });

  check("laneF MCP + panel surface: the validator lists and the Format controls name every field", () => {
    const root = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
    const mcp = readFileSync(join(root, "src/store/mcp-graphs.ts"), "utf8");
    for (const key of ["xRowTitleLabels", "paperColor", "plotColor", "xOrigin", "yOrigin", "xSpineColor"])
      ok(mcp.includes(`"${key}"`), `mcp-graphs must validate ${key}`);
    ok(mcp.includes('frameStyle: "frameStyle"'), "mcp-graphs must offer the frame choice");
    for (const key of ["yTitleLocation", "yTitleRotation", "catTickSkip", "catTickRotate", "xSpineWidth"])
      ok(key in GRAPH_LIMITS, `${key} rides the MCP limit fields through GRAPH_LIMITS`);
    const panel = readFileSync(join(root, "src/views/graphs/format-panel.tsx"), "utf8");
    for (const label of [
      "Use row titles as X tick labels",
      "Frame, spines & titles",
      "Page (paper) colour",
      "Y title along axis",
      "Show every Nth category label",
      "Graph Inspector",
    ])
      ok(panel.includes(label), `the Format panel must offer ${label}`);
    const view = readFileSync(join(root, "src/views/graphs/graph-view.tsx"), "utf8");
    ok(view.includes("applyAxisFrame(fig, curBuildOptions"), "the graph view applies the frame pass");
    const figFile = readFileSync(join(root, "src/views/graphs/graph-figure.ts"), "utf8");
    ok(figFile.includes("applyAxisFrame(fig, buildOptions"), "the export builder applies the frame pass");
    ok(figFile.includes("applyAxisFrame(fig, options, { horizontal: GRAPHS[type].horizontal })"), "the flow export builder applies it too");
  });
}
