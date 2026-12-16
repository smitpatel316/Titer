/// <reference types="node" />
// Plane 6 lane C pins, standalone: `node --import tsx tests/plane6/graph-types.ts`.
// Stacked on plane5/graph-types-main (#168, base fda3a570 — pins 1-4 FAIL
// there, PASS here; 5-6 are ordinary-result guards that pass on both):
// two visual-proof defects found by rendering the #168 surfaces —
// (a) the ridgeline's top ridge was clipped flat: every ridge peaks at
//     slot + overlap (1.4 by default) but the y range topped out half a
//     slot above the top slot;
// (b) slopegraph endpoint labels printed over each other whenever
//     endpoints clustered (100 items in a few values, or two tied
//     endpoints) — the 500-item count limit never engaged. Labels are
//     now de-overlapped per side where they fit, omitted whole (with
//     the existing note) where they do not.
import { ok, strictEqual } from "node:assert/strict";
import type { ProjectNode } from "../../src/store/types";
import { newGraphOptions } from "../../src/views/graphs";
import { buildBaseFigure } from "../../src/views/graphs/graph-figure";

let n = 0;
const check = (name: string, fn: () => void) => {
  fn();
  n++;
  console.log(`ok ${n} - ${name}`);
};

const columnTable = (columns: string[], rows: (string | null)[][]): ProjectNode => ({
  id: "t1",
  type: "table",
  name: "Data",
  parentId: null,
  tableType: "column",
  data: { columns: ["Title", ...columns], rows },
});
const graphNode = (graphType: ProjectNode["graphType"], extra: Record<string, unknown> = {}): ProjectNode => ({
  id: "g1",
  type: "graph",
  name: "G",
  parentId: "t1",
  graphType,
  graphOptions: { ...newGraphOptions(graphType!), ...extra },
});
type Trace = { type?: string; name?: string; mode?: string; fill?: string; x?: unknown[]; y?: unknown[] };
const tracesOf = (fig: ReturnType<typeof buildBaseFigure>): Trace[] => (fig!.data ?? []) as Trace[];
const nums = (v: unknown[] | undefined) => v as number[];
const annotationsOf = (fig: ReturnType<typeof buildBaseFigure>) =>
  (fig!.layout.annotations ?? []) as { text?: string; x?: number; y?: number }[];
const notesOf = (fig: ReturnType<typeof buildBaseFigure>) =>
  annotationsOf(fig)
    .map((a) => a.text ?? "")
    .join(" ");

// --- (a) ridgeline: the top ridge's crown is inside the y range ---
const xyTable = (): ProjectNode => ({
  id: "t1",
  type: "table",
  name: "XY",
  parentId: null,
  tableType: "xy",
  data: {
    columns: ["Title", "X", "A", "B"],
    rows: [
      ["", "10", "1", "0.5"],
      ["", "20", "2", "1.5"],
      ["", "30", "2", "2.5"],
      ["", "40", "3", "3.5"],
      ["", "50", "4", null],
      ["", "60", "5", null],
      ["", "70", "9", null],
    ],
  },
});
check("ridgeline on XY: no ridge peaks above the y-axis range top (top ridge was clipped)", () => {
  const graph = graphNode("ridgeline-plot");
  const fig = buildBaseFigure(graph, { t1: xyTable(), g1: graph });
  const range = (fig!.layout.yaxis as { range: number[] }).range;
  const peak = Math.max(...tracesOf(fig).flatMap((t) => nums(t.y)));
  ok(peak <= range[1], `top ridge peak ${peak} within range top ${range[1]}`);
  const yaxis = fig!.layout.yaxis as { ticktext?: string[] };
  strictEqual(yaxis.ticktext?.join("|"), "A|B", "slots still named by set, first on top");
});
check("ridgeline single series (MV): its one ridge is not clipped either", () => {
  const table: ProjectNode = {
    id: "t1",
    type: "table",
    name: "MV",
    parentId: null,
    tableType: "multiple",
    data: {
      columns: ["Title", "Dose", "Resp"],
      rows: [
        ["s1", "1", "0.5"],
        ["s2", "2", "1.5"],
        ["s3", "2", "2.5"],
        ["s4", "3", "3.5"],
      ],
    },
  };
  const graph = graphNode("ridgeline-plot", { xVariable: "Resp" });
  const fig = buildBaseFigure(graph, { t1: table, g1: graph });
  const range = (fig!.layout.yaxis as { range: number[] }).range;
  const peak = Math.max(...tracesOf(fig).flatMap((t) => nums(t.y)));
  ok(peak <= range[1], `single ridge peak ${peak} within range top ${range[1]}`);
});

// --- (b) slopegraph endpoint labels: de-overlapped, or omitted by name ---
const slopeRows = (count: number): (string | null)[][] =>
  Array.from({ length: count }, (_, i) => {
    const before = 10 + (i % 7);
    return [`item${i + 1}`, `${before}`, `${before + ((i * 3) % 5)}`];
  });
check("slopegraph tied endpoints: same-side labels separated, none dropped", () => {
  const graph = graphNode("slopegraph");
  const table = columnTable(["Before", "After"], slopeRows(8));
  const fig = buildBaseFigure(graph, { t1: table, g1: graph });
  const anns = annotationsOf(fig).filter((a) => a.text?.startsWith("item"));
  strictEqual(anns.length, 16, "every endpoint still labelled");
  for (const x of [0, 1]) {
    const ys = anns.filter((a) => a.x === x).map((a) => a.y!);
    const sorted = [...ys].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++)
      ok(sorted[i] > sorted[i - 1], `x=${x} labels strictly separated (${sorted[i - 1]} < ${sorted[i]})`);
  }
});
check("slopegraph 100 clustered items: labels omitted whole with the note, lines all draw", () => {
  const graph = graphNode("slopegraph");
  const table = columnTable(["Before", "After"], slopeRows(100));
  const fig = buildBaseFigure(graph, { t1: table, g1: graph });
  strictEqual(annotationsOf(fig).filter((a) => a.text?.startsWith("item")).length, 0, "no overlapping endpoint labels");
  ok(notesOf(fig).includes("Endpoint labels are omitted"), `note names the omission: ${notesOf(fig)}`);
  strictEqual(
    tracesOf(fig).filter((t) => t.mode === "lines+markers").length,
    100,
    "every item's line still draws",
  );
});
check("slopegraph spread endpoints: labels stay at their values (ordinary result unchanged)", () => {
  const graph = graphNode("slopegraph");
  const table = columnTable(
    ["Before", "After"],
    [
      ["a", "0", "31"],
      ["b", "10", "41"],
      ["c", "20", "51"],
      ["d", "30", "61"],
    ],
  );
  const fig = buildBaseFigure(graph, { t1: table, g1: graph });
  const at = (x: number, text: string) => annotationsOf(fig).find((a) => a.x === x && a.text === text)?.y;
  strictEqual(at(0, "a"), 0);
  strictEqual(at(0, "d"), 30);
  strictEqual(at(1, "a"), 31);
  strictEqual(at(1, "d"), 61);
});

// --- raincloud guard: tied values all draw, jitter stays on the box side ---
check("raincloud with heavy ties: every value draws inside the box band", () => {
  const rows: (string | null)[][] = Array.from({ length: 20 }, (_, i) => [`r${i + 1}`, i < 14 ? "5" : `${i}`, null]);
  const graph = graphNode("raincloud-plot");
  const table = columnTable(["Tied", "Empty"], rows);
  const fig = buildBaseFigure(graph, { t1: table, g1: graph });
  const points = tracesOf(fig).filter((t) => t.type === "scatter" && t.mode === "markers");
  strictEqual(nums(points[0].y).length, 20, "all 20 values draw (14 tied at 5)");
  ok(nums(points[0].x).every((x) => x >= -0.5 && x < 0), "points stay on the box side of the category");
});

console.log(`\n${n} plane6 graph-types pins passed`);
