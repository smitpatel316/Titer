/// <reference types="node" />
// Plane 8 lane D — Round-trip audit (FINAL parity round).
//
// ONE seeded mega-project exercising the R2–R7 surface on main
// (c122cf5d): tables (sort-ordered rows / integerColumns / rich titles /
// subcolumns / floating notes / cell backgrounds / rowGroups bands /
// summary formats / MV variableTypes+levelOrder+labelVariable+calculated),
// analyses (ANOVA effectSizes incl. omega/eta, competing-risks, chi-square,
// two-way ANOVA, descriptive), graphs (raincloud / slopegraph / density /
// waterfall / ln axis / frame+page colors / picture+layout drawing objects
// / figure results+image+blank panels), info sheets, scripts, saved
// layouts, frozen graph, transform table — then:
//
//   .hlx : save → load → save → load deep-equal (ids preserved, so no
//          normalization beyond the file envelope), every load issue
//          printed; second-save byte stability modulo `savedAt`.
//   .pzfx / .prism : write → re-import → per-table cell/column/type diff
//          against the original, and a NAMED-LOSS audit: every original
//          construct that did not come back must be named in the write
//          report (by table/node name or construct name) — an unnamed
//          loss is a FAIL here, not a shrug.
//   .pzf : parsePzf (import-only format) → mergeProjects into the mega
//          project → .hlx round-trip; merged tables must survive, and
//          the merge report must name every skipped/dropped link.
//   workflow library: serializeWorkflow → parseWorkflowFile deep-equal,
//          and the saved-workflow library over in-memory storage.
//
// Named-loss concerns carry an owner: "main" hard-fails here; "177" is the
// inventory open PR #177 (plane6/format-remainders) implements on its
// stacked branch — reported as KNOWN-OPEN-177 (loud, counted, non-fatal
// on main) and pinned hard by the stacked verification PR based on #177.
// Integer-only columns + hidden row titles were unnamed in BOTH writers
// (main and #177 alike) — fixed on main in this lane.
//
// Run: node --import tsx tests/plane8/roundtrip-audit.ts
// Base pin: this file FAILs on c122cf5d for each defect it pins (see the
// PR body verdict table); each FAIL below names its fix.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseProjectText, serializeProjectFile, type ProjectFilePayload } from "../../src/lib/project-file";
import { writePzfx } from "../../src/lib/pzfx-write";
import { parsePzfx } from "../../src/lib/pzfx";
import { writePrism, formatWriteReport } from "../../src/lib/prism-write";
import { convertPrism } from "../../src/lib/prism";
import { parsePzf } from "../../src/lib/pzf";
import { mergeProjects, formatMergeReport } from "../../src/lib/project-merge";
import { newGraphOptions } from "../../src/views/graphs";
import { captureLayoutStyle } from "../../src/lib/saved-layouts";
import { transformTable } from "../../src/lib/transform";
import { ELISA_DAY_WORKFLOW } from "../../src/workflows/examples/elisa-day";
import { parseWorkflowFile, serializeWorkflow } from "../../src/workflows/serialize";
import { listSavedWorkflows, saveSavedWorkflow, type WorkflowLibraryStorage } from "../../src/lib/workflow-library";
import type { GraphOptions, GraphType, ProjectNode, TableData, TableType } from "../../src/store/types";
import type { AnalysisParams, AnalysisType } from "../../src/stats/types";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const APP = "8.0.0-roundtrip-audit";

let failures = 0;
let checks = 0;
let knownOpen177 = 0;
function check(name: string, fn: () => void): void {
  checks++;
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    failures++;
    console.log(`FAIL ${name} — ${err instanceof Error ? err.message : String(err)}`);
  }
}
function expect(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

// ── Seeded synthetic data (mulberry32; synthetic only) ───────────────────
function rng(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(20261216);
const gauss = (m: number, sd: number) =>
  m + sd * Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
const f2 = (v: number) => v.toFixed(2);
const fi = (v: number) => String(Math.round(v));
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

// ── Deep diff (path-level, capped) ───────────────────────────────────────
function diffs(a: unknown, b: unknown, path: string, out: string[]): void {
  if (out.length > 120) return;
  if (Object.is(a, b)) return;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") {
    out.push(`${path}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`);
    return;
  }
  if (Array.isArray(a) !== Array.isArray(b)) {
    out.push(`${path}: array/object mismatch`);
    return;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) out.push(`${path}: length ${a.length} -> ${b.length}`);
    for (let i = 0; i < Math.min(a.length, b.length); i++) diffs(a[i], b[i], `${path}[${i}]`, out);
    return;
  }
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  for (const k of new Set([...Object.keys(ao), ...Object.keys(bo)])) {
    if (!(k in ao)) out.push(`${path}.${k}: <absent> -> ${JSON.stringify(bo[k])?.slice(0, 120)}`);
    else if (!(k in bo)) out.push(`${path}.${k}: ${JSON.stringify(ao[k])?.slice(0, 120)} -> <absent>`);
    else diffs(ao[k], bo[k], `${path}.${k}`, out);
  }
}
const showDiffs = (label: string, a: unknown, b: unknown): string[] => {
  const out: string[] = [];
  diffs(a, b, label, out);
  return out;
};

// ── The mega-project ─────────────────────────────────────────────────────
const PNG_1PX =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=";

const nodes: Record<string, ProjectNode> = {};
const rootOrder: string[] = [];
const childOrder: Record<string, string[]> = {};
function table(id: string, name: string, tableType: TableType, data: TableData): void {
  nodes[id] = { id, type: "table", name, parentId: null, tableType, data };
  rootOrder.push(id);
  childOrder[id] = [];
}
function analysis(t: string, id: string, name: string, analysisType: AnalysisType, analysisParams?: AnalysisParams): void {
  nodes[id] = { id, type: "analysis", name, parentId: t, analysisType, analysisParams };
  childOrder[t].push(id);
}
function graph(t: string, id: string, name: string, graphType: GraphType, extra: Partial<GraphOptions> = {}): void {
  nodes[id] = {
    id,
    type: "graph",
    name,
    parentId: t,
    graphType,
    graphOptions: { ...newGraphOptions(graphType), ...extra },
  };
  childOrder[t].push(id);
}

// 1. Column table — rich titles (unicode, colon, µ), integers, excluded,
//    cell background, widths/decimals, sorted rows (descending values:
//    sort is an operation on rows; the order itself must persist).
{
  const rows = range(8).map((r) => [
    `R${r + 1}`,
    fi(gauss(50 - r * 3, 2)), // Vehicle: integers, descending trend = sorted
    f2(gauss(30 - r * 1.5, 2)), // Low: Dose
    f2(gauss(18 - r, 1.5)), // High µM
  ]);
  table("t-col", "Column: doses µM — rich", "column", {
    columns: ["Title", "Vehicle", "Low: Dose", "High µM"],
    rowTitleHeader: "Subject",
    rows,
    excluded: ["0,2"],
    cellBackgrounds: { "1,1": "yellow" },
    widths: { Vehicle: 120 },
    decimals: { Vehicle: 0 },
    integerColumns: { Vehicle: true },
    freezeTitle: true,
    hideRowTitles: true,
    notes: "table-level provenance note",
    linkedPaste: {
      sourcePath: "/tmp/roundtrip-audit/linked.csv",
      sourceName: "linked.csv",
      kind: "csv",
      row: 0,
      col: 1,
      rows: 2,
      cols: 2,
      autoUpdate: true,
    },
  });
  const t = nodes["t-col"];
  t.notes = "node note on the column table";
  t.tags = ["red"];
  t.highlight = "blue";
  t.floatingNotes = [{ id: "fn-col-1", text: "check mouse 3", color: "pink", x: 12, y: 34 }];
  analysis("t-col", "a-anova", "ANOVA + Tukey (effect sizes)", "anova", {
    posthoc: "tukey",
    equalSd: true,
    effectSizes: true,
  });
  analysis("t-col", "a-desc", "Descriptives", "descriptive-statistics");
  graph("t-col", "g-rain", "Raincloud", "raincloud-plot", {
    densityBandwidth: 1.7,
    title: "Raincloud — rich µ title",
    titleStyle: { fontSize: 18, bold: true, color: "#123456", fontFamily: "Arial, sans-serif" },
    yLabelStyle: { italic: true },
    frameStyle: "box",
    paperColor: "#112233",
    plotColor: "#445566",
    fontFamily: "Arial, sans-serif",
    yScale: "ln",
    series: { Vehicle: { color: "#4477AA", shape: "diamond", pattern: "diagonal" } },
    legend: { x: 0.05, y: 0.95 },
  });
  nodes["g-rain"].drawingObjects = [
    { id: "d1", kind: "text", x: 10, y: 20, width: 120, height: 24, text: "n = 8", fontSize: 13, color: "#000000" },
    {
      id: "d2",
      kind: "picture",
      x: 30,
      y: 60,
      width: 80,
      height: 40,
      src: PNG_1PX,
      crop: { left: 0.1, top: 0.2, width: 0.5, height: 0.5 },
      rotation: 90,
      locked: true,
      strokeWidth: 3,
      color: "#FF0000",
    },
    { id: "d3", kind: "line", x: 0, y: 0, width: 50, height: 50, flip: true, strokeWidth: 2, groupId: "grp1" },
  ];
  nodes["g-rain"].drawingGuides = { x: [10, 20], y: [30] };
  nodes["g-rain"].drawingSnap = false;
  nodes["g-rain"].floatingNotes = [{ id: "fn-g1", text: "graph note", color: "green", x: 5, y: 6 }];
  graph("t-col", "g-slope", "Slopegraph", "slopegraph", { title: "Before — after" });
  graph("t-col", "g-water", "Waterfall", "waterfall", {});
  graph("t-col", "g-dens", "Density ln", "density-plot", { yScale: "ln", densityBandwidth: 0.6 });
  graph("t-col", "g-frozen", "Frozen scatter (raincloud copy)", "raincloud-plot", {
    densityBandwidth: 2.5,
  });
  nodes["g-frozen"].frozen = true;
  nodes["g-frozen"].frozenData = { ...(JSON.parse(JSON.stringify(nodes["t-col"].data)) as TableData), summary: "sem" };
}

// Transform table computed from the column table (percent of control).
{
  const src = nodes["t-col"];
  const transform = { from: "t-col", kind: "percent-of-control" as const, control: "Vehicle" };
  table("t-col-pct", "Column % of Vehicle", "column", transformTable(src.data!, "column", transform));
  nodes["t-col-pct"].transform = transform;
  graph("t-col-pct", "g-pct", "Percent bars", "individual", {});
}

// Column table of summaries (Mean/SD/N on one row).
{
  table("t-colsum", "Column summaries", "column", {
    columns: ["Title", "A:Mean", "A:SD", "A:N"],
    rows: [["Only row", "10", "2", "5"]],
    groups: 1,
    replicates: 3,
    summary: "sd",
  });
}

// 2. XY table — X error subcolumn ("Time error"), ln Y scale, right Y,
//    regression overlay link, number formats, axis break + inset fields.
{
  const xs = [0.5, 1, 2, 4, 8, 16, 32];
  const crv = (x: number) => 5 + 95 / (1 + 10 ** ((Math.log10(x) + 0.5) * 1.2));
  const rows = xs.map((x, r) => [
    null,
    String(x),
    f2(gauss(x * 0.05, 0.01)),
    f2(gauss(crv(x), 2)),
    f2(gauss(crv(x) * 0.4, 3)),
    fi(gauss(20 + r * 5, 2)), // Occupancy (%): integers
  ]);
  table("t-xy", "XY dose — response", "xy", {
    columns: ["Title", "Time (h)", "Time (h) error", "Drug", "Drug B", "Occupancy (%)"],
    rows,
    integerColumns: { "Occupancy (%)": true },
    errorFormat: "sd",
  });
  analysis("t-xy", "a-xyfit", "4PL fit", "nonlinear-regression", {
    y: "Drug",
    model: "sigmoidal-4pl-logx",
  } as AnalysisParams);
  graph("t-xy", "g-xy", "XY ln right-Y", "xy-scatter", {
    regAnalysisId: "a-xyfit",
    yScale: "ln",
    rightYDataset: "Occupancy (%)",
    y2Label: "Occupancy (%)",
    y2Min: 0,
    y2Max: 100,
    yMin: 1,
    yMax: 120,
    yNumberFormat: { format: "decimal", decimals: 1 },
    xNumberFormat: { format: "scientific" },
    errorBandOpacity: 0.4,
    showLegend: false,
    xLabel: "Time (h)",
    yLabel: "Response (µM)",
  });
}

// 3. Grouped table — rowGroups (factor-C bands), replicates.
{
  const rows = range(4).map((r) => [
    `Item ${r + 1}`,
    f2(gauss(10 + r, 1)),
    f2(gauss(10 + r, 1)),
    f2(gauss(20 + r, 1)),
    f2(gauss(20 + r, 1)),
    f2(gauss(30 + r, 1)),
    f2(gauss(30 + r, 1)),
  ]);
  table("t-grp", "Grouped with bands", "grouped", {
    columns: ["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2", "C:Y1", "C:Y2"],
    rows,
    groups: 3,
    replicates: 2,
    rowGroups: [
      { name: "WT", count: 2 },
      { name: "KO", count: 2 },
    ],
  });
  analysis("t-grp", "a-twoway", "Two-way ANOVA", "two-way-anova", {
    design: "ordinary",
    posthoc: "tukey",
    posthocTarget: "groups",
  } as AnalysisParams);
  graph("t-grp", "g-grp-lines", "Grouped lines", "grouped-lines", {});
}

// 4. Grouped summary table (mean-sd-n subcolumns per group).
{
  const rows = range(3).map((r) => [
    `D${r + 1}`,
    f2(gauss(10, 1)),
    f2(gauss(2, 0.2)),
    "5",
    f2(gauss(20, 1)),
    f2(gauss(3, 0.2)),
    "5",
  ]);
  table("t-grpsum", "Grouped summaries", "grouped", {
    columns: ["Title", "A:Mean", "A:SD", "A:N", "B:Mean", "B:SD", "B:N"],
    rows,
    groups: 2,
    replicates: 3,
    summaryFormat: "mean-sd-n",
  });
  graph("t-grpsum", "g-grpsum", "Summary bars", "grouped-bars", {});
}

// 5. Nested table.
{
  table("t-nest", "Nested", "nested", {
    columns: ["Title", "A:S1:R1", "A:S1:R2", "A:S2:R1", "A:S2:R2", "B:S1:R1", "B:S1:R2", "B:S2:R1", "B:S2:R2"],
    rows: [
      ["Day 1", "10", "11", "12", "13", "20", "21", "22", "23"],
      ["Day 2", "14", "15", "16", "17", "24", "25", "26", "27"],
    ],
    groups: 2,
    subgroups: 2,
    replicates: 2,
  });
  analysis("t-nest", "a-nested-desc", "Nested descriptives", "descriptive-statistics");
}

// 6. Multiple Variables — variableTypes, levelOrder, labelVariable,
//    calculated column (integer formula so recompute is byte-stable),
//    integerZeros etc.
{
  const rows = range(6).map((r) => {
    const resp = 10 * (r + 1);
    return [
      null,
      `S${r + 1}`,
      r % 2 ? "low" : "high",
      String(resp),
      String(resp + 1), // BMI (calculated: Resp + 1)
    ];
  });
  table("t-mv", "MV cases", "multiple", {
    columns: ["Title", "Subject", "Dose", "Resp", "BMI"],
    rows,
    variableTypes: {
      Subject: { type: "label", manual: true },
      Dose: { type: "categorical", manual: true },
      Resp: { type: "continuous", manual: false },
    },
    levelOrder: { Dose: ["high", "low"] },
    labelVariable: "Subject",
    calculated: [{ name: "BMI", formula: "Resp + 1" }],
    integerColumns: { Resp: true, BMI: true },
    decimals: { BMI: 1 },
  });
  graph("t-mv", "g-mv-scatter", "MV scatter strips", "mv-strip-plot", { xVariable: "Resp", yVariable: "BMI" });
}

// 7. Competing-risks MV table + analysis.
{
  const rows = range(10).map((r) => [
    null,
    String(2 + r * 3),
    String(r % 3), // 0 censored, 1/2 causes
    r % 2 ? "ArmB" : "ArmA",
  ]);
  table("t-cr", "Competing risks cohort", "multiple", {
    columns: ["Title", "Time", "Status", "Arm"],
    rows,
    variableTypes: {
      Time: { type: "continuous", manual: true },
      Status: { type: "categorical", manual: true },
      Arm: { type: "categorical", manual: true },
    },
  });
  analysis("t-cr", "a-cr", "Competing risks", "competing-risks", {
    time: "Time",
    status: "Status",
    groupBy: "Arm",
  } as AnalysisParams);
}

// 8. Contingency + survival + parts-of-whole.
{
  table("t-cont", "Contingency counts", "contingency", {
    columns: ["Title", "Yes", "No"],
    rows: [
      ["Group A", fi(gauss(40, 3)), fi(gauss(10, 2))],
      ["Group B", fi(gauss(15, 2)), fi(gauss(35, 3))],
    ],
    integerColumns: { Yes: true, No: true },
  });
  analysis("t-cont", "a-chi", "Chi-square / Fisher", "chi-square", {
    test: "fisher",
    effectSizes: true,
  } as AnalysisParams);
}
{
  table("t-surv", "Survival", "survival", {
    columns: ["Title", "Time", "Ctrl", "Drug"],
    rows: range(6).map((r) => [null, String((r + 1) * 10), r % 3 ? "1" : "0", "1"]),
  });
  analysis("t-surv", "a-surv-desc", "Survival descriptives", "descriptive-statistics");
  graph("t-surv", "g-surv", "KM curves", "survival", {
    survivalShowAtRisk: true,
    survivalAtRiskSize: 11,
    censorSymbol: "x",
  });
}
{
  table("t-pow", "Parts of whole", "parts-of-whole", {
    columns: ["Title", "Alpha", "Beta", "Gamma"],
    rows: [
      ["Batch 1", "40", "35", "25"],
      ["Batch 2", "30", "45", "25"],
    ],
  });
}

// Info sheet linked to the column table (constant notes survive?).
nodes["info-1"] = {
  id: "info-1",
  type: "info",
  name: "Project info (rich)",
  parentId: null,
  notes: "info node note",
  floatingNotes: [{ id: "fn-info", text: "pinned", color: "yellow", x: 1, y: 2 }],
  info: {
    constants: [
      { id: "c1", name: "Alpha dose (µM)", value: "10", notes: "per-const note" },
      { id: "c2", name: "Batch", value: "B-2026-µ" },
    ],
    notes: "free-form info notes\nsecond line",
    linkedTableId: "t-col",
  },
};
rootOrder.push("info-1");

// Figure — graph panel + results panel + image panel + blank panel,
// layout objects, guides, page colour.
nodes["fig-1"] = {
  id: "fig-1",
  type: "figure",
  name: "Figure 1 — mega",
  parentId: null,
  floatingNotes: [{ id: "fn-fig", text: "fig note", color: "blue", x: 3, y: 4 }],
  highlight: "green",
  panels: [
    {
      graphId: "g-rain",
      graphName: "Raincloud",
      label: "A",
      labelManual: true,
      title: "Panel A title",
      titleStyle: { bold: true, fontSize: 15 },
      row: 0,
      col: 0,
      rowSpan: 1,
      colSpan: 1,
    },
    {
      graphId: "",
      kind: "results",
      analysisId: "a-anova",
      analysisName: "ANOVA + Tukey (effect sizes)",
      label: "B",
      title: "Results panel",
      row: 0,
      col: 1,
      rowSpan: 1,
      colSpan: 1,
    },
    {
      graphId: "",
      kind: "image",
      imageData: PNG_1PX,
      imageName: "gel.png",
      label: "C",
      title: "Gel image",
      row: 1,
      col: 0,
      rowSpan: 1,
      colSpan: 1,
    },
    { graphId: "", kind: "blank", label: "D", title: "", row: 1, col: 1, rowSpan: 1, colSpan: 1 },
  ],
  grid: { rows: 2, cols: 2 },
  figureSize: { widthIn: 7.5, heightIn: 5 },
  labelStyle: { position: "top-left", fontSizePt: 14, bold: true, fontFamily: "Arial, sans-serif", color: "#111111", italic: true, underline: true },
  figureTitle: "Figure 1 title µ",
  figureTitleStyle: { fontSize: 20, bold: true },
  sharedLegend: "shared",
  figureBackground: "#202020",
  dpi: "300",
  drawingObjects: [
    { id: "fo1", kind: "rect", x: 5, y: 5, width: 100, height: 50, color: "#0000FF", fill: "#FFFF00", strokeWidth: 2 },
    { id: "fo2", kind: "text", x: 10, y: 10, width: 200, height: 30, text: "layout text", fontSize: 12 },
    {
      id: "fo3",
      kind: "picture",
      x: 40,
      y: 40,
      width: 60,
      height: 60,
      src: PNG_1PX,
      crop: { left: 0.1, top: 0.1, width: 0.5, height: 0.5 },
      rotation: 45,
    },
  ],
  drawingGuides: { x: [100], y: [200] },
  drawingSnap: false,
};
rootOrder.push("fig-1");
childOrder["fig-1"] = [];

const payload: ProjectFilePayload = {
  nodes,
  rootOrder,
  childOrder,
  activeNodeId: "t-col",
  projectName: "Mega round-trip µ",
  scripts: [{ id: "s1", name: "On-open script", text: "// hello µ\nprint(1)", runOnOpen: true, runOnClose: false }],
  savedLayouts: [
    {
      id: "layout-1",
      name: "My layout µ",
      style: captureLayoutStyle({ ...newGraphOptions("individual"), title: "Layout µ title" }),
    },
  ],
};

// ── .hlx leg: save → load → save → load ──────────────────────────────────
const text1 = serializeProjectFile(payload);
const load1 = parseProjectText(text1);
check("hlx load1 parses", () => expect("project" in load1, "error" in load1 ? load1.error : "?"));
if ("project" in load1) {
  console.log(`INFO hlx load1 issues (${load1.issues.length}): ${JSON.stringify(load1.issues)}`);
  console.log(`INFO hlx load1 updated=${load1.updated}`);
  check("hlx in-memory == load1 (deep-equal, ids preserved)", () => {
    const d = showDiffs("project", payload, load1.project);
    expect(d.length === 0, `${d.length} diffs:\n${d.slice(0, 40).join("\n")}`);
  });
  check("hlx load1 of own save: no issues, not updated (valid files unchanged)", () => {
    expect(load1.issues.length === 0, `issues: ${JSON.stringify(load1.issues)}`);
    expect(load1.updated === false, `updated=${load1.updated}`);
  });
  const text2 = serializeProjectFile(load1.project);
  const load2 = parseProjectText(text2);
  check("hlx load2 parses", () => expect("project" in load2, "error" in load2 ? load2.error : "?"));
  if ("project" in load2) {
    console.log(`INFO hlx load2 issues (${load2.issues.length}): ${JSON.stringify(load2.issues)} updated=${load2.updated}`);
    check("hlx load1 == load2 (deep-equal)", () => {
      const d = showDiffs("project", load1.project, load2.project);
      expect(d.length === 0, `${d.length} diffs:\n${d.slice(0, 40).join("\n")}`);
    });
    check("hlx second-save idempotence (bytes stable modulo savedAt)", () => {
      const strip = (t: string) =>
        t.replace(/"savedAt": "[^"]*"/, '"savedAt": "X"');
      // text1 vs text2 should match too once load1 == payload is repaired;
      // the pinned law is text2 == text3 (a saved file re-saves identically).
      const text3 = serializeProjectFile(load2.project);
      expect(strip(text2) === strip(text3), "text2 != text3 modulo savedAt");
      if (strip(text1) !== strip(text2)) console.log("INFO hlx text1 != text2 modulo savedAt (first-load coercion present)");
    });
    check("hlx load of own save reports no issues and not updated", () => {
      expect(load2.issues.length === 0, `issues: ${JSON.stringify(load2.issues)}`);
      expect(load2.updated === false, `updated=${load2.updated}`);
    });
  }
}

// ── .pzfx / .prism legs: re-import diff + named-loss audit ───────────────
interface BackTable {
  name: string;
  tableType?: string;
  data?: TableData;
}
const backTables = (p: ProjectFilePayload): BackTable[] =>
  p.rootOrder
    .map((id) => p.nodes[id])
    .filter((n) => n?.type === "table")
    .map((n) => ({ name: n!.name, tableType: n!.tableType, data: n!.data }));
const origTables = backTables(payload);

/** Original table whose name matches a token in the report text, or whose
 *  (lossy) back-table name derives from it (split tables keep the prefix). */
function namedIn(reportText: string, tableName: string): boolean {
  return reportText.includes(tableName);
}

interface Concern {
  table: string;
  what: string;
  token: string;
  /** "177": implemented by open PR #177 on its stacked branch (see header). */
  owner?: "main" | "177";
}

function auditFormat(
  label: string,
  reportText: string,
  back: ProjectFilePayload,
  // constructs (per original table) that are allowed to vanish IF named:
  concerns: Concern[],
): void {
  const backs = backTables(back);
  console.log(`INFO ${label} back tables: ${backs.map((t) => `${t.name} (${t.tableType})`).join(" | ")}`);
  // Cell-level loss per original table: find its back-table(s) by exact
  // name first, else by prefix (split tables "Name (SDN)" etc.).
  for (const orig of origTables) {
    const exact = backs.filter((b) => b.name === orig.name);
    const parts = exact.length ? exact : backs.filter((b) => b.name.startsWith(orig.name));
    check(`${label} cells preserved: ${orig.name}`, () => {
      expect(parts.length > 0, `no back-table for “${orig.name}” (backs: ${backs.map((b) => b.name).join(", ")})`);
      const cellAt = (t: BackTable, r: number, c: number) => t.data?.rows[r]?.[c] ?? null;
      const all = parts;
      const cols = orig.data?.columns ?? [];
      const rows = orig.data?.rows ?? [];
      for (let c = 1; c < cols.length; c++) {
        for (let r = 0; r < rows.length; r++) {
          const want = rows[r]?.[c] ?? null;
          // grouped/pzfx regroups subcolumns; a value may sit in another
          // column of the same back-table — check presence in the row.
          const got = all.some((t) => {
            const bc = t.data?.columns ?? [];
            for (let cc = 1; cc < bc.length; cc++) if (cellAt(t, r, cc) === want && want !== null) return true;
            return false;
          });
          expect(want === null || got, `row ${r} col ${cols[c]} value ${JSON.stringify(want)} not found in back row`);
        }
      }
    });
  }
  // Named-loss audit: each concern's token must appear in the report.
  for (const concern of concerns) {
    const name = `${label} named loss: ${concern.table} — ${concern.what}`;
    if (concern.owner === "177") {
      checks++;
      if (reportText.includes(concern.token)) console.log(`PASS ${name} (named on this base already)`);
      else {
        knownOpen177++;
        console.log(`KNOWN-OPEN-177 ${name} — report never names “${concern.token}” (pinned hard on the #177-stacked verification)`);
      }
      continue;
    }
    check(name, () => {
      expect(
        reportText.includes(concern.token),
        `report never names “${concern.token}”.\n--- report ---\n${reportText.slice(0, 3000)}`,
      );
    });
  }
  void namedIn;
}

const concernsFor = (extra: Concern[]) => extra;

// Graph/figure/layout/analysis losses are construct-level, named by node name.
const constructConcerns = (fmt: string) => {
  const out: Concern[] = [];
  for (const n of Object.values(payload.nodes)) {
    if (n.type === "graph" || n.type === "figure")
      out.push({ table: n.name, what: `${fmt} drops ${n.type} nodes`, token: n.name });
    if (n.type === "analysis")
      out.push({ table: n.name, what: `${fmt} analyses (params/results)`, token: n.name });
  }
  return out;
};

try {
  const pzfx = writePzfx(payload, APP);
  const pzfxReport = `${JSON.stringify(pzfx.report)}\n${pzfx.report.issues.map((i) => i.message).join("\n")}`;
  console.log(`INFO pzfx report issues:\n${pzfx.report.issues.map((i) => `- ${i.message}`).join("\n")}`);
  console.log(`INFO pzfx graphsNotWritten=${JSON.stringify(pzfx.report.graphsNotWritten)} layouts=${JSON.stringify(pzfx.report.layoutsNotWritten)} savedLayouts=${JSON.stringify(pzfx.report.savedLayoutsNotWritten)} analysesNotWritten=${JSON.stringify(pzfx.report.analysesNotWritten)}`);
  const pzfxBack = parsePzfx(new TextDecoder().decode(pzfx.bytes));
  console.log(`INFO pzfx import issues: ${JSON.stringify(pzfxBack.issues)}`);
  auditFormat(
    "pzfx",
    pzfxReport + "\n" + pzfxBack.issues.map((i) => i.message).join("\n"),
    pzfxBack.project,
    concernsFor([
      ...constructConcerns(".pzfx"),
      { table: "My layout µ", what: "saved layout presets", token: "My layout µ" },
      { table: "MV cases", what: "multiple table type", token: "MV cases" },
      { table: "Competing risks cohort", what: "multiple table type (CR)", token: "Competing risks cohort" },
      { table: "Nested", what: "nested table type", token: "Nested" },
      { table: "Grouped summaries", what: "summaryFormat named", token: "Grouped summaries" },
      // Fixed on main in this lane (unnamed in both writers before):
      { table: "Column: doses µM — rich", what: "integerColumns lost", token: "integer-only" },
      { table: "Column: doses µM — rich", what: "hidden row titles lost", token: "hidden row" },
      { table: "MV cases", what: "integerColumns lost (MV)", token: "integer-only" },
      // Implemented by open PR #177 (stacked branch) — hard-pinned there:
      { table: "MV cases", what: "variableTypes lost", token: "variable types", owner: "177" },
      { table: "MV cases", what: "levelOrder lost", token: "level orders", owner: "177" },
      { table: "MV cases", what: "calculated formulas lost", token: "calculated", owner: "177" },
      { table: "MV cases", what: "labelVariable lost", token: "label variable", owner: "177" },
      { table: "Column: doses µM — rich", what: "floating notes lost", token: "floating", owner: "177" },
      { table: "Column: doses µM — rich", what: "cellBackgrounds lost", token: "cell background", owner: "177" },
      { table: "Column: doses µM — rich", what: "decimals lost", token: "decimal", owner: "177" },
      { table: "Column: doses µM — rich", what: "widths lost", token: "column widths", owner: "177" },
      { table: "Column: doses µM — rich", what: "provenance note lost", token: "provenance", owner: "177" },
      { table: "Column: doses µM — rich", what: "node note lost", token: "its note", owner: "177" },
      { table: "Column: doses µM — rich", what: "tags lost", token: "its tags", owner: "177" },
      { table: "Column: doses µM — rich", what: "highlight lost", token: "its highlight", owner: "177" },
      { table: "Column: doses µM — rich", what: "linkedPaste link lost", token: "linked-paste", owner: "177" },
      { table: "Grouped with bands", what: "rowGroups bands lost", token: "row bands", owner: "177" },
      { table: "XY dose — response", what: "errorFormat lost", token: "error format", owner: "177" },
      { table: "Column % of Vehicle", what: "transform link lost", token: "transform link", owner: "177" },
      { table: "On-open script", what: "project scripts lost", token: "scripts not written", owner: "177" },
      { table: "Mega round-trip µ", what: "project name lost", token: "Project name", owner: "177" },
      { table: "Project info (rich)", what: "constant notes lost", token: "info constant", owner: "177" },
    ]),
  );
} catch (err) {
  check("pzfx write+reimport", () => {
    throw err;
  });
}

try {
  const prism = await writePrism(payload, APP);
  const prismReport = `${JSON.stringify(prism.report)}\n${formatWriteReport(prism.report)}\n${prism.report.issues.map((i) => i.message).join("\n")}`;
  console.log(`INFO prism report issues:\n${prism.report.issues.map((i) => `- ${i.message}`).join("\n")}`);
  console.log(`INFO prism graphsNotWritten=${JSON.stringify(prism.report.graphsNotWritten)} layouts=${JSON.stringify(prism.report.layoutsNotWritten)} analysesNotWritten=${JSON.stringify(prism.report.analysesNotWritten)}`);
  const prismBack = await convertPrism(prism.bytes, "roundtrip-audit.prism");
  console.log(`INFO prism import issues: ${JSON.stringify(prismBack.report.issues)}`);
  auditFormat(
    "prism",
    prismReport + "\n" + prismBack.report.issues.map((i) => i.message).join("\n"),
    prismBack.project,
    concernsFor([
      ...constructConcerns(".prism"),
      { table: "My layout µ", what: "saved layout presets", token: "My layout µ" },
      { table: "MV cases", what: "multiple table type flattened", token: "MV cases" },
      { table: "Competing risks cohort", what: "multiple table type flattened (CR)", token: "Competing risks cohort" },
      // Sweep 161: MV variable types write as VariableDataSet
      // currentTypes in the native multivariable table — no longer lost.
      { table: "MV cases", what: "levelOrder lost", token: "level orders" },
      { table: "MV cases", what: "calculated formulas lost", token: "calculated" },
      { table: "MV cases", what: "labelVariable lost", token: "label variable" },
      // Fixed on main in this lane (unnamed in both writers before):
      { table: "Column: doses µM — rich", what: "integerColumns lost", token: "integer-only" },
      { table: "Column: doses µM — rich", what: "hidden row titles lost", token: "hidden row" },
      { table: "Column: doses µM — rich", what: "floating notes lost", token: "floating" },
      { table: "Column: doses µM — rich", what: "cellBackgrounds lost", token: "cell background" },
      { table: "Column: doses µM — rich", what: "decimals lost", token: "decimal places" },
      { table: "Column: doses µM — rich", what: "widths lost", token: "column widths" },
      { table: "Column: doses µM — rich", what: "provenance note lost", token: "provenance" },
      { table: "Column: doses µM — rich", what: "node note lost", token: "its note" },
      { table: "Column: doses µM — rich", what: "tags lost", token: "its tags" },
      { table: "Column: doses µM — rich", what: "highlight lost", token: "its highlight" },
      { table: "Column: doses µM — rich", what: "linkedPaste link lost", token: "linked-paste" },
      { table: "XY dose — response", what: "errorFormat lost", token: "error format" },
      { table: "Grouped with bands", what: "rowGroups bands lost", token: "row bands" },
      { table: "Column % of Vehicle", what: "transform link lost", token: "transform link" },
      { table: "On-open script", what: "project scripts lost", token: "scripts not written" },
      { table: "Project info (rich)", what: "constant notes lost", token: "info constant" },
      { table: "Nested", what: "nested type named (native or flattened)", token: "Nested" },
    ]),
  );
} catch (err) {
  check("prism write+reimport", () => {
    throw err;
  });
}

// ── .pzf leg: import-only → merge into mega → .hlx round-trip ────────────
{
  const bytes = new Uint8Array(readFileSync(join(HERE, "..", "testdata", "aggregates-size.pzf")));
  const pzf = parsePzf(bytes);
  console.log(`INFO pzf tables=${JSON.stringify(pzf.tables)} issues=${JSON.stringify(pzf.issues)}`);
  check("pzf fixture imports tables", () => expect(pzf.tables.length > 0, "no tables imported"));
  check("pzf import names its type loss per table", () => {
    const text = pzf.issues.map((i) => i.message).join("\n");
    for (const t of pzf.tables) expect(text.includes(t), `issue never names table “${t}”`);
  });
  const merged = mergeProjects(
    { nodes: payload.nodes, rootOrder: payload.rootOrder, childOrder: payload.childOrder, activeNodeId: payload.activeNodeId },
    { nodes: pzf.project.nodes, rootOrder: pzf.project.rootOrder, childOrder: pzf.project.childOrder, activeNodeId: pzf.project.activeNodeId },
    "aggregates-size.pzf",
  );
  console.log(`INFO merge report:\n${formatMergeReport(merged.report)}`);
  check("pzf merge: every imported table lands starred, none skipped unnamed", () => {
    expect(merged.report.skipped.length === 0, `skipped: ${JSON.stringify(merged.report.skipped)}`);
    expect(merged.report.dropped.length === 0, `dropped: ${JSON.stringify(merged.report.dropped)}`);
    for (const t of pzf.tables) expect(merged.report.tables.some((n) => n.endsWith(t)), `merged tables ${merged.report.tables.join(", ")} missing ${t}`);
  });
  const mergedPayload: ProjectFilePayload = {
    nodes: merged.nodes,
    rootOrder: merged.rootOrder,
    childOrder: merged.childOrder,
    activeNodeId: merged.activeNodeId,
  };
  const mtext = serializeProjectFile(mergedPayload);
  const mload = parseProjectText(mtext);
  check("pzf merged project .hlx round-trips (merged == loaded)", () => {
    expect("project" in mload, "error" in mload ? mload.error : "?");
    if (!("project" in mload)) return;
    const d = showDiffs("merged", mergedPayload, mload.project);
    expect(d.length === 0, `${d.length} diffs:\n${d.slice(0, 30).join("\n")}`);
  });
}

// ── Workflow library leg ──────────────────────────────────────────────────
{
  const text = serializeWorkflow(ELISA_DAY_WORKFLOW);
  const back = parseWorkflowFile(text);
  check("workflow file round-trip deep-equal", () => {
    expect(back.ok, back.ok ? "" : back.error);
    if (!back.ok) return;
    expect(back.issues.length === 0, `issues ${JSON.stringify(back.issues)}`);
    const d = showDiffs("workflow", ELISA_DAY_WORKFLOW, back.workflow);
    expect(d.length === 0, `${d.length} diffs:\n${d.slice(0, 20).join("\n")}`);
  });
  const mem = new Map<string, string>();
  const storage: WorkflowLibraryStorage = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => void mem.set(k, v),
  };
  const saved = saveSavedWorkflow(ELISA_DAY_WORKFLOW, storage);
  check("workflow library save/list round-trip", () => {
    expect(saved.ok, saved.ok ? "" : JSON.stringify(saved.issues));
    const listed = listSavedWorkflows(storage);
    expect(listed.length === 1, `listed ${listed.length}`);
    const d = showDiffs("library", ELISA_DAY_WORKFLOW, listed[0]);
    expect(d.length === 0, `${d.length} diffs:\n${d.slice(0, 20).join("\n")}`);
  });
}

console.log(`\nroundtrip-audit: ${checks - failures - knownOpen177}/${checks} passed (${knownOpen177} known-open-177), ${failures} failed`);
process.exit(failures ? 1 : 0);
