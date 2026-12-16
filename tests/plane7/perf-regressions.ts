/// <reference types="node" />
// Plane 7 lane D — perf-regression pins: the STRUCTURAL guards behind the
// 2.1.0–2.2.0 stress ceilings (PRs #112–#119), re-measured on c122cf5d
// (2.4.0) in this lane's PR body. These pins lock the guards themselves —
// cap values, loud truncations/refusals, one-pass load shapes, the undo
// bytes budget, and the set-scoped analysis cache key — so a silent
// revert fails here instead of reappearing as a >5 s hang or a silent
// truncation at scale. Behaviour only: no timing asserts (wall-clock
// re-measurements live in the lane PR body as evidence).
//
// Run: node --import tsx tests/plane7/perf-regressions.ts
import { readFileSync } from "node:fs";
import {
  parseProjectText,
  serializeProjectFile,
  type ProjectFilePayload,
} from "../../src/lib/project-file";
import {
  COPY_CELL_LIMIT,
  EXCLUDE_CELL_LIMIT,
  FIND_MATCH_LIMIT,
  excludeOverLimitMessage,
  fillRange,
  filledCellCount,
  findCells,
  findNextCell,
  rangeCellCount,
  toggleExcluded,
  writeBlock,
  type Range,
} from "../../src/views/tables/table-data";
import * as pzfxNs from "../../src/lib/pzfx";
import { writePzfx } from "../../src/lib/pzfx-write";
import {
  VECTOR_EXPORT_SHAPE_CAP,
  exportShapeCount,
  hasWebglPoints,
  vectorExportTooLarge,
} from "../../src/views/graphs/plot-helpers";
import {
  UNDO_RETAINED_BYTES_MAX,
  UNDO_RETAINED_CELLS_MAX,
  trimUndoPastBytes,
  undoRetainedBytes,
  type Step,
} from "../../src/store/use-project-store";
import { MAX_HITS, searchProject } from "../../src/lib/search";
import { connectR, disconnectR } from "../../src/stats/webr";
import { runAnalysis } from "../../src/stats/index";
import type { TableData } from "../../src/store/types";

const { parsePzfx } = pzfxNs;
// Fallbacks so the pin fails on BEHAVIOUR (not link errors) against a
// tree predating the sweep-128 element cap (same pattern as
// tests/stress/import-export-ceiling.ts).
const MAX_PZFX_ELEMENTS = pzfxNs.MAX_PZFX_ELEMENTS ?? 2_500_000;

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` (${detail})` : ""}`);
  }
}
const eq = (name: string, got: unknown, want: unknown) =>
  check(name, JSON.stringify(got) === JSON.stringify(want), `got=${JSON.stringify(got)} want=${JSON.stringify(want)}`);

// ── 0. The cap values themselves (changing one must be deliberate) ─────────
eq("FIND_MATCH_LIMIT is 10,000", FIND_MATCH_LIMIT, 10_000);
eq("COPY_CELL_LIMIT is 4,000,000", COPY_CELL_LIMIT, 4_000_000);
eq("EXCLUDE_CELL_LIMIT is 4,000,000", EXCLUDE_CELL_LIMIT, 4_000_000);
eq("MAX_PZFX_CHARS is 32 MiB", pzfxNs.MAX_PZFX_CHARS, 32 * 1024 * 1024);
eq("MAX_PZFX_VALUES is 2,000,000", pzfxNs.MAX_PZFX_VALUES, 2_000_000);
eq("MAX_PZFX_ELEMENTS is 2,500,000", MAX_PZFX_ELEMENTS, 2_500_000);
eq("VECTOR_EXPORT_SHAPE_CAP is 50,000", VECTOR_EXPORT_SHAPE_CAP, 50_000);
eq("UNDO_RETAINED_BYTES_MAX is 128 MiB", UNDO_RETAINED_BYTES_MAX, 128 * 1024 * 1024);
eq("UNDO_RETAINED_CELLS_MAX is 32,000,000", UNDO_RETAINED_CELLS_MAX, 32_000_000);
eq("search MAX_HITS is 500", MAX_HITS, 500);
check(
  "exclude refusal message names the limit",
  excludeOverLimitMessage.includes(EXCLUDE_CELL_LIMIT.toLocaleString()),
  excludeOverLimitMessage,
);

// ── 1. Grid guards at pin scale (caps truncate loudly, counts stop early) ─
function makeTable(nRows: number): TableData {
  const rows: (string | null)[][] = [];
  for (let i = 0; i < nRows; i++) rows.push([`t${i}`, `v${i % 7}`, `v${(i + 1) % 7}`, i % 3 === 0 ? null : "x1"]);
  return { columns: ["Title", "A", "B", "C"], rows };
}
const whole = (t: TableData): Range => ({ r0: 0, c0: 1, r1: t.rows.length - 1, c1: t.columns.length - 1 });
{
  const table = makeTable(30);
  const capped = findCells(table, "v1", 5);
  eq("findCells caps at the limit and reports truncation", [capped.matches.length, capped.truncated], [5, true]);
  eq("findCells uncapped is not truncated", findCells(table, "v1", 10_000).truncated, false);
  // Targeted stepping reaches matches past the capped prefix.
  eq("findNextCell steps to the first match", findNextCell(table, "v1", { r: 0, c: 0 }, 1), { r: 0, c: 2 });
  eq("findNextCell wraps past the stored rows", findNextCell(table, "v1", { r: 999, c: 1 }, 1), { r: 0, c: 2 });
  eq("filledCellCount exact (nulls skipped)", filledCellCount(table, whole(table)), 80);
  const over = filledCellCount(table, whole(table), 10);
  check("filledCellCount stops just past its limit (early exit)", over > 10 && over <= 11, `count=${over}`);
  eq("rangeCellCount exact and clamped", [rangeCellCount(table, whole(table)), rangeCellCount(table, { r0: 0, c0: 0, r1: 999_999, c1: 999 })], [90, 120]);
  const excluded = toggleExcluded(table, { r0: 0, c0: 1, r1: 2, c1: 2 });
  eq("toggle excludes filled cells only", [...(excluded.excluded ?? [])].sort(), ["0,1", "0,2", "1,1", "1,2", "2,1", "2,2"]);
  check("paste keeps the mark, blank paste drops it", (writeBlock(excluded, 0, 1, [["n"]], "column").excluded ?? []).includes("0,1") && !(writeBlock(excluded, 0, 1, [[null]], "column").excluded ?? []).includes("0,1"));
  eq("clear drops only in-range marks (sweep-128 scan)", fillRange({ ...table, excluded: ["0,1", "0,2", "5,1", "5,3"] }, { r0: 0, c0: 1, r1: 0, c1: 2 }, null).excluded, ["5,1", "5,3"]);
}

// ── 2. PZFX import caps: oversized files refuse loudly, never partially ───
{
  const smallData: TableData = {
    columns: ["Title", "A", "B"],
    rows: [
      [null, "1", "2"],
      [null, "3", "4"],
      [null, "5", "6"],
    ],
  };
  const project = {
    nodes: { t1: { id: "t1", type: "table" as const, name: "S", parentId: null, tableType: "column" as const, data: smallData } },
    rootOrder: ["t1"],
    childOrder: { t1: [] },
    activeNodeId: "t1",
  };
  const valid = new TextDecoder().decode(writePzfx(project as never, "test").bytes);
  const loud = (back: ReturnType<typeof parsePzfx>) =>
    back.tables.length === 0 && back.issues.some((i) => i.severity === "error" && /too large to import/.test(i.message));
  check("pzfx over the char cap refuses loudly", loud(parsePzfx(valid + " ".repeat(pzfxNs.MAX_PZFX_CHARS))));
  const manyValues =
    `<?xml version="1.0" encoding="UTF-8"?><GraphPadPrismFile PrismXMLVersion="5.00">` +
    `<Table ID="Table0" TableType="OneWay"><Title>T</Title>` +
    `<YColumn><Title>Y</Title><Subcolumn>${"<d>1</d>".repeat(pzfxNs.MAX_PZFX_VALUES + 1)}</Subcolumn></YColumn></Table>` +
    `</GraphPadPrismFile>`;
  check("pzfx over the value cap refuses loudly", loud(parsePzfx(manyValues)));
  check("pzfx over the element cap refuses loudly", loud(parsePzfx(" ".repeat(64) + "<x/>".repeat(MAX_PZFX_ELEMENTS + 1))));
  check("truncated pzfx stays a loud error", (() => {
    const t = parsePzfx(valid.slice(0, Math.floor(valid.length * 0.6)));
    return t.tables.length === 0 && t.issues.some((i) => i.severity === "error");
  })());
  // Guard: a valid file round-trips cell-exact (the caps must not eat it).
  const back = parsePzfx(valid);
  const node = Object.values(back.project.nodes).find((n) => n.type === "table") as never as { data: TableData };
  eq("valid pzfx still imports every row", node.data.rows.length, 3);
}

// ── 3. Vector-export shape law: counting, cap verdict, refusal wording ────
{
  eq("points count one each", exportShapeCount([{ type: "scatter", mode: "markers", x: [1, 2, 3], y: [1, 2, 3] }]), 3);
  eq("lines-only path weighs 1/20", exportShapeCount([{ type: "scatter", mode: "lines", x: new Array(200).fill(0), y: new Array(200).fill(0) }]), 10);
  eq("error bars count on top of points", exportShapeCount([{ type: "scatter", mode: "markers", x: [1, 2], y: [1, 2], error_y: { array: [1, 1, 1] } }]), 5);
  eq("heatmap counts every cell", exportShapeCount([{ type: "heatmap", z: [[1, 2, 3], [4, 5, 6]] }]), 6);
  const grid256 = Array.from({ length: 256 }, () => new Array(256).fill(0));
  eq("contour cells weigh 1/20 (sweep-128 #9)", exportShapeCount([{ type: "contour", z: grid256 }]), 3277);
  check("256x256 contour stays under the vector cap", exportShapeCount([{ type: "contour", z: grid256 }]) < VECTOR_EXPORT_SHAPE_CAP);
  const msg = vectorExportTooLarge(500_000, "SVG") ?? "";
  check("refusal names count, cap and the raster way out", msg.includes("500,000") && msg.includes("50,000") && msg.includes("PNG"), msg);
  // The verdict lives at the call sites (`shapes > VECTOR_EXPORT_SHAPE_CAP`,
  // graph-export.ts); vectorExportTooLarge only formats the refusal.
  eq("cap verdict boundary: at-cap allowed, over-cap refused", [50_000 > VECTOR_EXPORT_SHAPE_CAP, 50_001 > VECTOR_EXPORT_SHAPE_CAP], [false, true]);
  eq("WebGL points detected, empty trace is not", [hasWebglPoints([{ type: "scattergl", x: [1] }]), hasWebglPoints([{ type: "scattergl", x: [] }])], [true, false]);
  // Past-cap shape at fixture scale: a 60k-point trace counts past the cap.
  const sixtyK = exportShapeCount([{ type: "scatter", mode: "markers", x: new Array(60_000).fill(0), y: new Array(60_000).fill(0) }]);
  check("60k points count past the 50k cap", sixtyK > VECTOR_EXPORT_SHAPE_CAP, `count=${sixtyK}`);
}

// ── 4. Undo retention bytes: sharing charged honestly, trim stops at budget
{
  const ROWS = 100;
  const cell = (tag: string, r: number, c: number) => `${tag}${r}:${c}:${"x".repeat(10)}`;
  const version = (tag: string, sharedRows?: TableData["rows"]): TableData => ({
    columns: ["", "X", "Y1"],
    rows: Array.from({ length: ROWS }, (_, r) =>
      sharedRows && r !== 50 ? sharedRows[r] : [null, cell(tag, r, 1), cell(tag, r, 2)],
    ),
  });
  const contentOf = (data: TableData) => ({
    nodes: { t: { id: "t", type: "table" as const, name: "T", parentId: null, tableType: "xy" as const, data } },
    rootOrder: ["t"],
    childOrder: {},
  });
  const stepOf = (label: string, data: TableData): Step => ({ label, content: contentOf(data) });
  const v0 = version("a");
  const sharesAll: TableData = { columns: v0.columns, rows: v0.rows.slice() };
  const sharesOneOff = version("b", v0.rows);
  const wholesale = version("c");
  eq("shared-outer-only version retains exactly the outer array", undoRetainedBytes([stepOf("e0", v0)], [], contentOf(sharesAll)), ROWS * 8);
  const oneOff = undoRetainedBytes([stepOf("e0", v0)], [], contentOf(sharesOneOff));
  check("one changed row charges that row, not the table", oneOff > ROWS * 8 && oneOff < ROWS * 8 * 4, `got ${oneOff}`);
  check("wholesale successor charges every row", undoRetainedBytes([stepOf("e0", v0)], [], contentOf(wholesale)) > oneOff * 10);
  eq("live version retains zero", undoRetainedBytes([stepOf("e0", v0)], [], contentOf(v0)), 0);
  const marks = Array.from({ length: 1000 }, (_, i) => `${i},1`);
  eq(
    "excluded marks held only by history are charged (40 B each)",
    undoRetainedBytes([stepOf("e0", { columns: v0.columns, rows: v0.rows.slice(), excluded: marks })], [], contentOf(sharesAll)),
    ROWS * 8 + 1000 * 40,
  );
  // Intermediate budget keeps exactly the newest steps that fit — the
  // pre-sweep-128 trim collapsed to a single step at any budget.
  const wholeChain = Array.from({ length: 6 }, (_, i) => version(`w${i}`));
  const pastWhole = wholeChain.slice(0, 5).map((d, i) => stepOf(`w${i}`, d));
  const oneVersion = undoRetainedBytes([stepOf("w4", wholeChain[4])], [], contentOf(wholeChain[5]));
  eq(
    "budget fitting exactly 3 wholesale versions keeps newest 3",
    trimUndoPastBytes(pastWhole, [], contentOf(wholeChain[5]), oneVersion * 3).map((s) => s.label),
    ["w2", "w3", "w4"],
  );
  eq("newest step survives even a 1-byte budget", trimUndoPastBytes(pastWhole, [], contentOf(wholeChain[5]), 1).map((s) => s.label), ["w4"]);
}

// ── 5. One-pass .hlx loads: shapes that were quadratic stay exact ─────────
const payloadOf = (nodes: ProjectFilePayload["nodes"], rootOrder: string[]): ProjectFilePayload =>
  ({ nodes, rootOrder, childOrder: {}, activeNodeId: rootOrder[0] }) as ProjectFilePayload;
function opened(text: string): Extract<ReturnType<typeof parseProjectText>, { project: ProjectFilePayload }> {
  const parsed = parseProjectText(text, { allowEmpty: true });
  if ("error" in parsed) throw new Error(`expected a successful open, got: ${JSON.stringify(parsed).slice(0, 200)}`);
  return parsed;
}
{
  // Many tables: every table, graph, root slot and child slot survives.
  const n = 3000;
  const nodes: Record<string, unknown> = {};
  const order: string[] = [];
  for (let i = 0; i < n; i++) {
    nodes[`t${i}`] = { id: `t${i}`, type: "table", name: `T${i}`, parentId: null, tableType: "column", data: { columns: ["Title", "A"], rows: [["r1", "1"], ["r2", "2"]] } };
    nodes[`g${i}`] = { id: `g${i}`, type: "graph", name: `G${i}`, parentId: `t${i}`, graphType: "xy-scatter", graphOptions: {} };
    order.push(`t${i}`);
  }
  const p = opened(serializeProjectFile(payloadOf(nodes as never, order)));
  eq("3,000-table project opens complete (6,000 nodes)", [Object.keys(p.project.nodes).length, p.project.rootOrder.length], [2 * n, n]);
  check("every table keeps its graph in child order", Array.from({ length: n }, (_, i) => (p.project.childOrder[`t${i}`] ?? []).includes(`g${i}`)).every(Boolean));
}
{
  // Single parent, 20,000 children, saved order reversed with a ghost and
  // a duplicate: the saved-order filter must stay exact (and, in source,
  // a Set lookup — pinned below; the old includes() scan was O(n^2)).
  const nChildren = 20_000;
  const nodes: Record<string, unknown> = {
    t0: { id: "t0", type: "table", name: "Table 0", parentId: null, tableType: "xy", data: { columns: ["Title", "X", "Y"], rows: [["row0", "0", "1"]] } },
  };
  const childIds: string[] = [];
  for (let i = 0; i < nChildren; i++) {
    childIds.push(`a${i}`);
    nodes[`a${i}`] = { id: `a${i}`, type: "analysis", name: `Analysis ${i}`, parentId: "t0", analysisType: "descriptive-statistics", analysisParams: {} };
  }
  const reversed = [...childIds].reverse();
  const proj: ProjectFilePayload = { nodes: nodes as never, rootOrder: ["t0"], childOrder: { t0: ["ghost", ...reversed, reversed[0]] }, activeNodeId: "t0" };
  const p = opened(serializeProjectFile(proj));
  eq("20,000-child load keeps every child", Object.keys(p.project.nodes).length, nChildren + 1);
  eq("saved child order wins, ghost dropped, duplicate collapsed", p.project.childOrder["t0"], reversed);
}
{
  // Nested-wide + grouped-mismatch shapes rebuild from the columns.
  const g = 40, s = 40;
  const cols = ["Title"];
  for (let gi = 0; gi < g; gi++) for (let si = 0; si < s; si++) cols.push(`G${gi}:S${si}:R1`);
  const row = ["r1", ...cols.slice(1).map((_, i) => `${i}`)];
  const nested = opened(serializeProjectFile(payloadOf(
    { t1: { id: "t1", type: "table", name: "N", parentId: null, tableType: "nested", data: { columns: cols, rows: [row], groups: g, subgroups: s, replicates: 1 } } } as never,
    ["t1"],
  )));
  eq("nested 40x40 shape recovered from columns", [nested.project.nodes.t1.data?.groups, nested.project.nodes.t1.data?.subgroups, nested.project.nodes.t1.data?.rows[0][1 + (1 * s + 2)]], [g, s, `${1 * s + 2}`]);
  const gg = 60, r = 3;
  const gcols = ["Title"];
  for (let gi = 0; gi < gg; gi++) for (let ri = 0; ri < r; ri++) gcols.push(`G${gi}:Y${ri + 1}`);
  const grouped = opened(serializeProjectFile(payloadOf(
    { t1: { id: "t1", type: "table", name: "G", parentId: null, tableType: "grouped", data: { columns: gcols, rows: [["r1", ...gcols.slice(1).map((_, i) => `${i}`)]], groups: 999, replicates: 999 } } } as never,
    ["t1"],
  )));
  eq("grouped declared-999 rebuilt from columns", [grouped.project.nodes.t1.data?.groups, grouped.project.nodes.t1.data?.replicates], [gg, r]);
}
{
  // Loud load caps + malformed contract + duplicate rescue.
  const drawings = Array.from({ length: 250 }, (_, i) => ({ kind: "text", x0: i, y0: i, text: `d${i}` }));
  const refLines = Array.from({ length: 15 }, (_, i) => ({ value: i }));
  const p = opened(serializeProjectFile(payloadOf(
    {
      t1: { id: "t1", type: "table", name: "T", parentId: null, tableType: "xy", data: { columns: ["Title", "X", "Y"], rows: [["r1", "1", "2"]] } },
      g1: { id: "g1", type: "graph", name: "G", parentId: "t1", graphType: "xy-scatter", graphOptions: { drawings, refLines } },
    } as never,
    ["t1"],
  )));
  const opts = p.project.nodes.g1.graphOptions as { drawings?: unknown[]; refLines?: unknown[] };
  eq("drawings/refLines caps keep the first 200/10", [opts.drawings?.length, opts.refLines?.length], [200, 10]);
  const msgs = p.issues.map((i) => i.message);
  check("dropped drawings and ref lines are named", msgs.some((m) => /drawings past the 200/.test(m) && /left out/.test(m)) && msgs.some((m) => /reference lines past the 10/.test(m) && /left out/.test(m)), msgs.join(" | "));
  const truncated = serializeProjectFile(payloadOf(
    { t1: { id: "t1", type: "table", name: "T", parentId: null, tableType: "column", data: { columns: ["Title", "A"], rows: [["r1", "1"]] } } } as never,
    ["t1"],
  )).slice(0, 40);
  check("truncated JSON returns { error }, never throws", "error" in parseProjectText(truncated));
  const nodeJson = JSON.stringify({ id: "t1", type: "table", name: "T", parentId: null, tableType: "column", data: { columns: ["Title", "A"], rows: [["r1", "1"]] } });
  const copies = Array.from({ length: 12 }, () => `"t1":${nodeJson}`).join(",");
  const dup = opened(`{"app":"titer","schemaVersion":1,"project":{"nodes":{${copies}},"rootOrder":["t1"],"childOrder":{},"activeNodeId":"t1"}}`);
  check("duplicate-id rescue keeps all 12 copies and warns", Object.keys(dup.project.nodes).length === 12 && dup.issues.some((i) => /appears 12 times/.test(i.message)));
}
{
  // 100k-row round-trip: every cell survives open -> save -> open.
  const rows: string[][] = [];
  for (let i = 0; i < 100_000; i++) rows.push([`R${i}`, `${i * 0.001}`, `${i % 1000}`]);
  const proj = payloadOf(
    { t1: { id: "t1", type: "table", name: "Big", parentId: null, tableType: "xy", data: { columns: ["Title", "X", "Y"], rows } } } as never,
    ["t1"],
  );
  const once = opened(serializeProjectFile(proj));
  const twice = opened(serializeProjectFile(once.project));
  eq("100k rows survive two opens", [(once.project.nodes.t1.data?.rows ?? []).length, (twice.project.nodes.t1.data?.rows ?? []).length], [100_000, 100_000]);
  eq("last row cell survives", twice.project.nodes.t1.data?.rows[99_999], ["R99999", "99.999", "999"]);
}

// ── 6. Search cap stays honest at scale (MAX_HITS + last-object findable) ──
{
  const nodes: Record<string, never> = {};
  const order: string[] = [];
  for (let i = 0; i < 200; i++) {
    nodes[`t${i}`] = { id: `t${i}`, type: "table", name: `Table ${i}`, parentId: null } as never;
    nodes[`a${i}`] = { id: `a${i}`, type: "analysis", name: `Analysis ${i}`, parentId: `t${i}` } as never;
    nodes[`g${i}`] = { id: `g${i}`, type: "graph", name: `Graph ${i}`, parentId: `t${i}` } as never;
    order.push(`t${i}`, `a${i}`, `g${i}`);
  }
  eq("broad search caps at MAX_HITS", searchProject(nodes as never, order, "a").length, MAX_HITS);
  eq("unique term still finds the last object", searchProject(nodes as never, order, "Graph 199").map((h) => h.nodeId), ["g199"]);
}

// ── 7. Analysis recalc scope: set-scoped runs skip unrelated edits ─────────
{
  function mulberry(seed: number) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const gauss = (rand: () => number) => {
    let u = 0;
    while (u === 0) u = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
  };
  const makeAnalyzed = (n: number, seed: number): TableData => {
    const rand = mulberry(seed);
    const rows: (string | null)[][] = new Array(n);
    for (let r = 0; r < n; r++) rows[r] = [`r${r}`, String(10 + gauss(rand)), String(20 + gauss(rand)), null];
    return { columns: ["Title", "A", "B", "C"], rows, excluded: [] } as TableData;
  };
  const editCell = (t: TableData, r: number, c: number, v: string | null): TableData => {
    const rows = t.rows.slice();
    const row = rows[r].slice();
    row[c] = v;
    rows[r] = row;
    return { ...t, rows };
  };
  const canned = (seq: number): Record<string, number | null> => ({
    probe: seq, t: seq, df: 10, p: 0.5,
    n_0: 5, m_0: 1, s_0: 1, e_0: 0.1, md_0: 1,
    n_1: 5, m_1: 2, s_1: 1, e_1: 0.1, md_1: 2,
    n_2: 5, m_2: 3, s_2: 1, e_2: 0.1, md_2: 3,
  });
  let stubCalls = 0;
  connectR(async () => canned(++stubCalls));
  try {
    const v1 = makeAnalyzed(2000, 5);
    const scoped = { sets: ["A"] } as Parameters<typeof runAnalysis>[2];
    const first = await runAnalysis("descriptive-statistics", v1, scoped);
    check("set-scoped first run executes R", stubCalls > 0);
    const afterFirst = stubCalls;
    const sameAgain = await runAnalysis("descriptive-statistics", v1, scoped);
    eq("same version reuses with zero new R evaluations", [stubCalls - afterFirst, sameAgain === first], [0, true]);
    const afterSame = stubCalls;
    await runAnalysis("descriptive-statistics", editCell(v1, 100, 2, "999"), scoped);
    eq("unrelated-column edit does not re-run a set-scoped analysis", stubCalls - afterSame, 0);
    const afterUnrelated = stubCalls;
    await runAnalysis("descriptive-statistics", editCell(editCell(v1, 100, 2, "999"), 100, 1, "888"), scoped);
    check("read-column edit re-runs", stubCalls > afterUnrelated);
  } finally {
    disconnectR();
  }
}

// ── 8. Source-shape pins: guards that behaviour alone cannot catch ────────
// A quadratic scan returns the same ANSWERS given enough time, so the
// one-pass shapes are pinned in source as well (the status-bar pattern
// memory-ceiling uses). Each must fail if the guard is reverted.
{
  const read = (rel: string) => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");
  const projectFile = read("src/lib/project-file.ts");
  check("children grouped in one pass (childrenByParent map)", projectFile.includes("childrenByParent"));
  check("saved-order filter is a Set lookup, not a linear scan", projectFile.includes("new Set(children)") && !projectFile.includes(".filter((id) => children.includes(id))"));
  const readers = read("src-tauri/src/mcp/readers.rs");
  check("MCP payload cap is 64 KiB", readers.includes("MAX_TOOL_PAYLOAD_BYTES: usize = 64 * 1024"));
  check("MCP search cap is 100 with totals", readers.includes("SEARCH_MAX_RESULTS: usize = 100"));
  check("MCP cap passes end in the empty stub pass", readers.includes("(0, 50, 0)"));
  check("MCP table values hard row cap is 1000", read("src-tauri/src/mcp.rs").includes("HARD_MAX_ROWS: usize = 1000"));
  const mcpExport = read("src/store/mcp-export.ts");
  const capAt = mcpExport.indexOf("copyCells > COPY_CELL_LIMIT");
  const tsvAt = mcpExport.indexOf("const tsv = toTSV");
  check("MCP copy-table refuses past the copy cap before serializing", capAt >= 0 && tsvAt > capAt);
}

if (failures) {
  console.log(`\nplane7 perf-regressions: ${failures} FAILURE(S)`);
  process.exit(1);
}
console.log("\nplane7 perf-regressions pins passed");


