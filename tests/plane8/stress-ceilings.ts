/// <reference types="node" />
// Lane E (Plane 8) — stress-ceiling re-check pins: caps and refusals stay
// loud at every R2–R7 surface on current code; no silent truncation.
//
// Stacked on plane7/export-fidelity (#191, d28db936) over origin/main
// c122cf5d: §3 pins the post-#191 export honesty fixes (raster decimation
// restore, inset full errors, legend visibility) and FAILS against the
// c122cf5d sources; every other section pins behaviour that already holds
// on c122cf5d and must not regress. Seeded synthetic data only, generated
// in-process. Behaviour/count pins only — no timing asserts (wall-clock
// evidence lives in the PR body, median-of-3).
// Run: node --import tsx tests/plane8/stress-ceilings.ts
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { parseProjectText, serializeProjectFile, type ProjectFilePayload } from "../../src/lib/project-file";
import { writePzfx } from "../../src/lib/pzfx-write";
import { svgToEps, svgToPdf } from "../../src/lib/vector-export";
import { tableToXlsx } from "../../src/store/mcp-export";
import { planBatchAnalysis } from "../../src/lib/batch-analysis";
import type { Column } from "../../src/lib/dataset";
import { DEFAULT_GRAPH_OPTIONS, type GraphOptions, type TableData } from "../../src/store/types";
import {
  exportShapeCount,
  paintOf,
  rasterTraces,
  vectorTraces,
  VECTOR_EXPORT_SHAPE_CAP,
  vectorExportTooLarge,
} from "../../src/views/graphs/plot-helpers";
import { slopegraph } from "../../src/views/graphs/slopegraph";
import { raincloudPlot } from "../../src/views/graphs/raincloud-plot";
import { withInset } from "../../src/views/graphs/graph-inset";
import {
  filledCellCount,
  findCells,
  integerBlockProblems,
  newGroupedTable,
  sortRowsByColumn,
  writeBlock,
} from "../../src/views/tables/table-data";
import { undoRetainedBytes, type Step } from "../../src/store/use-project-store";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name} ${detail}`);
  }
}
const eq = (name: string, got: unknown, want: unknown) =>
  check(name, JSON.stringify(got) === JSON.stringify(want), `got=${JSON.stringify(got)} want=${JSON.stringify(want)}`);
const read = (p: string) => readFileSync(p, "utf8");
const col = (name: string, values: number[]): Column =>
  ({
    name,
    cells: values.map(String),
    byRow: [...values],
    values,
    rows: values.map((_, i) => i),
  }) as Column;
const ptsOf = (traces: unknown[]) =>
  (traces as Record<string, any>[]).reduce(
    (s, t) => s + (Array.isArray(t.x) ? t.x.filter((v: unknown) => v !== null).length : 0),
    0,
  );

// ── 1. Tables at the ceiling ─────────────────────────────────────────────
{
  const rows: (string | null)[][] = new Array(1_000_000);
  for (let i = 0; i < 1_000_000; i++) rows[i] = [`t${i}`, String((i * 7919) % 1_000_003)];
  const t: TableData = { columns: ["Title", "A"], rows };
  const sorted = sortRowsByColumn(t, 1, "asc");
  const vs = sorted.rows.map((r) => Number(r[1]));
  check(
    "sort 1M rows completes, sorted, none lost",
    sorted.rows.length === 1_000_000 && vs.every((v, i) => i === 0 || vs[i - 1] <= v),
    `rows=${sorted.rows.length}`,
  );
}
{
  const rows: (string | null)[][] = new Array(500_000);
  for (let i = 0; i < 500_000; i++) rows[i] = [`t${i}`, "needle"];
  const t: TableData = { columns: ["Title", "A"], rows };
  const f = findCells(t, "needle");
  eq("find over 500k matches caps at 10,000 flagged truncated", [f.matches.length, f.truncated], [10_000, true]);
}
{
  const small: TableData = { columns: ["Title", "A"], rows: [["t0", "1"]] };
  const block: (string | null)[][] = new Array(1_000_000);
  for (let i = 0; i < 1_000_000; i++) block[i] = [String(i)];
  const pasted = writeBlock(small, 1, 1, block, "column");
  eq("paste of 1M rows lands whole (no silent row cap)", [pasted.rows.length, pasted.rows[1_000_000]?.[1]], [1_000_001, "999999"]);
  // Grouped/nested pastes that overflow columns are refused loudly by the
  // grid caller (columnsBeyond + advice, grid.tsx) — the pure layer never
  // grows a grouped table's columns past its group structure.
  const grouped = newGroupedTable(1, 2);
  const over = writeBlock(grouped, 0, 1, [["x", "y", "z", "w"]], "grouped");
  eq("grouped writeBlock adds no columns past the group structure", over.columns.length, grouped.columns.length);
}
{
  const t: TableData = { columns: ["Title", "A"], rows: [["t", "1"]], integerColumns: { A: true } };
  const block: (string | null)[][] = new Array(1_000_000);
  for (let i = 0; i < 1_000_000; i++) block[i] = ["1.5"];
  const problems = integerBlockProblems(t, 0, 1, block);
  eq("integer bulk validation names all 1M bad cells (grid refuses whole paste, first 3 + count)", problems.length, 1_000_000);
  eq("integer problem anchors the first cell", problems[0], { r: 0, c: 1, value: "1.5", column: "A" });
}
{
  // filledCellCount early-exit keeps the exclude-cap check cheap at scale.
  const rows: (string | null)[][] = new Array(500_000);
  for (let i = 0; i < 500_000; i++) rows[i] = [null, "1", "2", "3", "4", "5", "6", "7", "8", "9"];
  const t: TableData = { columns: ["Title", ...Array.from({ length: 9 }, (_, i) => `C${i}`)], rows };
  const over = filledCellCount(t, { r0: 0, c0: 1, r1: 499_999, c1: 9 }, 4_000_000);
  check("filledCellCount stops just past the exclude limit", over > 4_000_000 && over <= 4_000_009, `count=${over}`);
}

// ── 2. Vector-export shape cap at 500k (every export path) ───────────────
{
  const scatter = [{ type: "scatter", mode: "markers", x: new Array(500_000).fill(0), y: new Array(500_000).fill(0) }];
  const scattergl = [{ type: "scattergl", mode: "markers", x: new Array(500_000).fill(0), y: new Array(500_000).fill(0) }];
  const lines = [{ type: "scatter", mode: "lines", x: new Array(500_000).fill(0), y: new Array(500_000).fill(0) }];
  const heat = [{ type: "heatmap", z: Array.from({ length: 500 }, () => new Array(1000).fill(0)) }];
  const contour = [{ type: "contour", z: Array.from({ length: 1000 }, () => new Array(1000).fill(0)) }];
  const bars = [{ type: "bar", y: new Array(30_000).fill(0), error_y: { array: new Array(30_000).fill(1) } }];
  eq("500k markers count 500,000 shapes", exportShapeCount(scatter), 500_000);
  eq("500k WebGL markers count 500,000 shapes", exportShapeCount(scattergl), 500_000);
  eq("500k lines-only points weigh 1/20 (one path)", exportShapeCount(lines), 25_000);
  eq("500×1000 heatmap counts every cell", exportShapeCount(heat), 500_000);
  eq("1000×1000 contour weighs 1/20 per cell (at, not over, the cap)", exportShapeCount(contour), 50_000);
  eq("30k bars + 30k error bars count 60,000", exportShapeCount(bars), 60_000);
  const msg = vectorExportTooLarge(500_000, "SVG");
  check(
    "refusal names count, cap and the raster way out",
    msg.includes("500,000") && msg.includes("50,000") && msg.includes("PNG") && msg.includes("every point is still drawn"),
    msg,
  );
  // Every vector-export caller enforces the cap (graph, figure panel,
  // script, MCP) — a missed caller is the silent-hang defect class.
  for (const [label, path] of [
    ["graph", "src/views/graphs/graph-export.ts"],
    ["figure panel", "src/views/figures/figure-export.ts"],
    ["script", "src/views/graphs/script-graph-export.ts"],
    ["MCP", "src/store/mcp-export.ts"],
  ] as const) {
    const src = read(path);
    check(
      `${label} export enforces the 50k shape cap`,
      src.includes("exportShapeCount") && src.includes("VECTOR_EXPORT_SHAPE_CAP") && src.includes("vectorExportTooLarge"),
      path,
    );
  }
  check("cap is 50,000", VECTOR_EXPORT_SHAPE_CAP === 50_000, String(VECTOR_EXPORT_SHAPE_CAP));
}

// ── 3. Post-#191 export honesty at scale (FAIL on c122cf5d) ───────────────
{
  // A: raster hybrid must restore decimated points whole (60k, not the
  // 10k screen stride subset), and no dense bookkeeping rides into the file.
  const full = {
    type: "scatter", mode: "markers", name: "S",
    x: Array.from({ length: 60_000 }, (_, i) => i),
    y: Array.from({ length: 60_000 }, (_, i) => i % 7),
  };
  const screen: any = {
    type: "scattergl", mode: "markers", name: "S",
    x: full.x.filter((_, i) => i % 6 === 0), y: full.y.filter((_, i) => i % 6 === 0),
    meta: { denseFullPoints: full },
  };
  const out = rasterTraces([screen]) as any[];
  eq("raster hybrid restores all 60,000 decimated points", ptsOf(out), 60_000);
  check(
    "no dense meta rides into the raster export",
    out.every((t) => !t.meta?.denseFullPoints && !t.meta?.denseAux && !t.meta?.denseFullErrors),
    `metas=${out.map((t) => Object.keys(t.meta ?? {}).join("+") || "none").join(",")}`,
  );
  check("restored points stay WebGL (scattergl/markers)", out[0].type === "scattergl" && out[0].mode === "markers", `${out[0].type}/${out[0].mode}`);
}
{
  // F: legend-hidden decimated series stays hidden when a sibling part
  // (not the restoring one) carries the visibility flag.
  const full = { type: "scatter", mode: "lines+markers", x: [1, 2, 3], y: [1, 2, 3] };
  const parts: any[] = [
    { type: "scattergl", mode: "markers", x: [1, 3], y: [1, 3], meta: { denseFullPoints: full } },
    { type: "scatter", mode: "lines", x: [1, 3], y: [1, 3], visible: false, meta: { denseFullPoints: full, denseAux: "x" } },
  ];
  const out = vectorTraces(parts) as any[];
  eq("legend-hidden decimated series exports hidden (one restored trace)", [out.length, out[0]?.visible], [1, false]);
}
{
  // B: inset of a thinned-error carrier copies the FULL error bars
  // (500 in-window), not the screen subset (167), at 6k scale.
  const N = 6000;
  const xs = Array.from({ length: N }, (_, i) => i);
  const fullErr = { type: "scatter", mode: "markers", x: xs, y: xs.map((i) => i % 5), error_y: { array: xs.map(() => 1) } };
  const thinned = xs.filter((_, i) => i % 3 === 0);
  const carrier: any = {
    type: "scatter", mode: "markers", x: thinned, y: thinned.map((i) => i % 5),
    error_y: { array: thinned.map(() => 1) },
    meta: { denseAux: "err", denseFullErrors: fullErr },
  };
  const fig: any = { data: [carrier], layout: { xaxis: {}, yaxis: {}, plot_bgcolor: "#ffffff" } };
  const opts: GraphOptions = {
    ...DEFAULT_GRAPH_OPTIONS,
    inset: { xMin: 100, xMax: 599, yMin: 0, yMax: 4, xDomain: [0.6, 0.95], yDomain: [0.6, 0.95] },
  } as GraphOptions;
  withInset(fig, opts);
  const copy = fig.data.find((t: any) => t.xaxis && t.xaxis !== "x");
  eq("inset window holds 500 points and 500 full error bars", [copy?.x?.length, copy?.error_y?.array?.length], [500, 500]);
}

// ── 4. Label/item ceilings: slopegraph + raincloud at 5k ─────────────────
{
  const n = 5000;
  const a = Array.from({ length: n }, (_, i) => i % 97);
  const b = a.map((v) => v + 1);
  const o: GraphOptions = { ...DEFAULT_GRAPH_OPTIONS };
  const fig = slopegraph.build([col("L", a), col("R", b)], o, paintOf(o, 2, ["L", "R"]), a.map((_, i) => `Item ${i + 1}`));
  const notes = ((fig.layout as any).annotations ?? []).map((x: any) => String(x.text ?? "")).join(" | ");
  check("slopegraph 5k items: label omission is named on the figure", notes.includes("labels are omitted for 5000 items"), notes.slice(0, 160));
  check("slopegraph 5k items: every endpoint still drawn (≥10,000 points)", ptsOf(fig.data) >= 10_000, `pts=${ptsOf(fig.data)} traces=${fig.data.length}`);
}
{
  const vals = Array.from({ length: 5000 }, (_, i) => (i * 37) % 101);
  const o: GraphOptions = { ...DEFAULT_GRAPH_OPTIONS };
  const fig = raincloudPlot.build([col("G", vals)], o, paintOf(o, 1, ["G"]));
  const exported = vectorTraces(fig.data);
  check("raincloud 5k points: vector export draws every point", ptsOf(exported) >= 5000, `exportPts=${ptsOf(exported)}`);
}

// ── 5. Exports: XLSX refusal, pzfx write, SVG→PDF/EPS honesty ────────────
{
  const row = [null, "1", "2"];
  const t: TableData = { columns: ["Title", "A", "B"], rows: new Array(1_048_577).fill(row) } as TableData;
  let msg = "";
  try {
    await tableToXlsx(t, "T");
  } catch (e) {
    msg = e instanceof Error ? e.message : String(e);
  }
  check(
    "XLSX past Excel's row limit refuses naming cap + CSV way out",
    msg.includes("at most 1,048,576") && msg.includes("1,048,578") && msg.includes("CSV or TXT"),
    msg.slice(0, 140),
  );
}
{
  const rows: (string | null)[][] = new Array(500_000);
  for (let i = 0; i < 500_000; i++) rows[i] = [null, String(i % 1000), String(i % 997)];
  const payload: any = {
    nodes: { t: { id: "t", type: "table", name: "Big", parentId: null, tableType: "column", data: { columns: ["Title", "A", "B"], rows } } },
    rootOrder: ["t"], childOrder: { t: [] }, activeNodeId: "t",
  };
  const { bytes } = writePzfx(payload, "2.4.0");
  check("pzfx write of 500k rows completes whole (9+ MB out)", bytes.length > 9_000_000, `bytes=${bytes.length}`);
}
{
  // Lines-only 500k sits under the shape cap by the 1/20 rule; the
  // converter must still carry every point (compressed, not dropped).
  const N = 60_000;
  const pts: string[] = [];
  for (let i = 0; i < N; i++) pts.push(`${i % 800},${(i * 7) % 600}`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600"><path d="M${pts.join(" L")}" fill="none" stroke="#000"/></svg>`;
  const pdf = Buffer.from(svgToPdf(svg)).toString("latin1");
  let lines = 0;
  const re = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(pdf))) {
    try {
      const text = inflateSync(Buffer.from(m[1], "latin1")).toString("latin1");
      lines += (text.match(/ l\n/g) ?? []).length;
    } catch {
      /* non-stream text */
    }
  }
  eq("PDF of a 60k-point path carries every lineto (compressed, not decimated)", lines, N - 1);
  const eps = new TextDecoder().decode(svgToEps(svg));
  check("EPS of the same path carries the drawing (uncompressed, ≥ SVG size)", eps.length >= svg.length, `eps=${eps.length} svg=${svg.length}`);
}

// ── 6. Batch analyze over 200 tables: linear plan, named skips ───────────
{
  const nodes: Record<string, any> = {};
  const childOrder: Record<string, string[]> = {};
  for (let t = 0; t < 200; t++) {
    const id = `t${t}`;
    const rows: (string | null)[][] = new Array(200).fill([null, "1", "2"]);
    nodes[id] = { id, type: "table", name: `T${t}`, parentId: null, tableType: "column", data: { columns: ["Title", "A", "B"], rows } };
    childOrder[id] = [];
  }
  nodes.g0 = { id: "g0", type: "graph", name: "G", parentId: "t0" };
  const targets = [...Object.keys(nodes)];
  const r = planBatchAnalysis(
    { nodes, childOrder },
    "one-sample-t",
    {},
    targets,
    undefined,
    (() => { let k = 0; return () => `a${k++}`; })(),
  );
  eq("batch over 200 tables creates 200 analyses", r.report.created.length, 200);
  eq("batch names the non-table skip", r.report.skipped, [{ tableId: "g0", tableName: "G", reason: "isn't a data table" }]);
}

// ── 7. Projects: layout-object load cap + undo bytes at 1M rows ──────────
{
  const drawings = Array.from({ length: 1000 }, (_, i) => ({ kind: "text", x0: i, y0: i, text: `d${i}` }));
  const payload: ProjectFilePayload = {
    nodes: {
      t1: { id: "t1", type: "table", name: "T", parentId: null, tableType: "xy", data: { columns: ["Title", "X", "Y"], rows: [["r1", "1", "2"]] } },
      g1: { id: "g1", type: "graph", name: "G", parentId: "t1", graphType: "xy-scatter", graphOptions: { drawings } },
    },
    rootOrder: ["t1"], childOrder: { t1: [] }, activeNodeId: "t1",
  } as never;
  const parsed = parseProjectText(serializeProjectFile(payload), { allowEmpty: true });
  const msgs = "project" in parsed ? parsed.issues.map((i) => i.message) : [];
  const kept = "project" in parsed ? (parsed.project.nodes.g1?.graphOptions as any)?.drawings?.length : -1;
  eq("1,000 drawing objects load capped at the 200 keep-limit", kept, 200);
  check("dropped drawings are named on load", msgs.some((m) => /drawing/.test(m) && /past the 200/.test(m) && /left out/.test(m)), msgs.join(" | ").slice(0, 160));
}
{
  const ROWS = 1_000_000;
  const mk = (tag: string) => Array.from({ length: ROWS }, (_, r) => [null, `${tag}${r}`, `${r}`]) as (string | null)[][];
  const dataOf = (rows: (string | null)[][]): TableData => ({ columns: ["Title", "A", "B"], rows });
  const contentOf = (data: TableData) => ({
    nodes: { t: { id: "t", type: "table" as const, name: "T", parentId: null, tableType: "column" as const, data } },
    rootOrder: ["t"], childOrder: {},
  });
  const stepOf = (label: string, data: TableData): Step => ({ label, content: contentOf(data) });
  const base = mk("a");
  const shared = dataOf(base.slice());
  shared.rows[500_000] = [null, "changed", "0"];
  const wholesale = dataOf(mk("b"));
  const oneOff = undoRetainedBytes([stepOf("e0", dataOf(base))], [], contentOf(shared));
  const whole = undoRetainedBytes([stepOf("e0", dataOf(base))], [], contentOf(wholesale));
  check(
    "undo at 1M rows: wholesale successor charges ≫ one-row edit (sharing discrimination holds)",
    whole > oneOff * 10 && oneOff < ROWS * 8 * 2,
    `oneOff=${oneOff} wholesale=${whole}`,
  );
}

// ── 8. MCP payload ladder (structural tripwires; Rust bench in PR body) ──
{
  const readers = read("src-tauri/src/mcp/readers.rs");
  const mcpRs = read("src-tauri/src/mcp.rs");
  check("MCP payload cap is 64 KiB with a truncation note", readers.includes("MAX_TOOL_PAYLOAD_BYTES: usize = 64 * 1024") && readers.includes("truncation_note"));
  check("MCP table-values hard row cap is 1,000", mcpRs.includes("HARD_MAX_ROWS: usize = 1000"));
  check("MCP cap ladder ends in the empty-stub pass (0, 50, 0)", readers.includes("(0, 50, 0)"));
  const exp = read("src/store/mcp-export.ts");
  const capAt = exp.indexOf("copyCells > COPY_CELL_LIMIT");
  const serAt = exp.indexOf("toTSV", Math.max(0, capAt));
  check("MCP copy-table refuses past COPY_CELL_LIMIT before serializing", capAt >= 0 && serAt > capAt);
}

console.log(failures ? `\nplane8 stress-ceilings pins FAILED (${failures})` : "\nplane8 stress-ceilings pins passed");
process.exit(failures ? 1 : 0);
