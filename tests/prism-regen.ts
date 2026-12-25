// Graph-regen tests (Plane seq 291, 1.8.1 fast follow-up).
//
//   R1  sidecar mapping table (§3): every dataset-format row, BUG-9
//       precedence (table y_cv_n beats dataset y_sd_n), xy + linked
//       nonlinear fit, grouped / survival / contingency / nested,
//       unknown format, isAutoCreated=false, missing inputDataSets,
//       unresolvable source, missing graph sheet
//   R2  heuristic rules H1–H6 (§4) on .pzfx-shaped tables
//   R3  `applyRegenDecisions`: one decision per proposal, unknown /
//       duplicate / missing decisions refused, unreconstructible never
//       confirmed, overrides validated, creation via createGraph +
//       renameNode with the plan's name
//   R4  the MCP pair: list returns the same plans the dialog shows,
//       regenerate refuses missing/unknown decisions, a completed run
//       consumes the plans
//   R5  the import-time plan registry (set / get / project-id guard / clear)
//   R6  the REAL Prism encoding (seq 313): graph inputDataSets as BARE
//       STRINGS — the planner must resolve them end to end, and the
//       "Source table not imported" reason stays only for genuinely
//       missing tables; the converter tolerates a bare-string analysis
//       input too (defensive — real analysis sheets use objects).
//   R8  seq 962 layouts: a layout sheet's linkedGraphSheets annotate
//       the plans, confirming rebuilds the layout as a figure over the
//       created graphs (partial rebuild names the missing graph), a
//       surface without createFigure warns instead of dropping it, and
//       the MCP list exposes the layout membership. Pinned on the real
//       Prism 11.2 synthetic capture seq701-layout-linked-table.prism.
//   R7  TITER-590: the fitted-line dataset (DS_ATTR_LINE) resolves to the
//       imported analysis — the "Data 1" graph of the real Prism 11 SLR
//       fixture becomes the scatter plus linked fit; a line with no
//       imported analysis stays unreconstructible, as does a line-only
//       graph; the created graph's link, the live recompute after a data
//       edit, and the saved-project round-trip are pinned on the fixture.
//
// Fixtures are synthetic `.prism` ZIPs built here (following tests/prism.ts
// P15) — never Mansi's files, never a real Prism install. The Y CV row
// (R1) pins the design's derived-SD mapping; whether Prism's Y CV auto
// graph actually draws SD bars is still UNVERIFIED against real Prism 11
// (design §3 open point) — the derivation is disclosed on the row, and if
// Prism draws something else this row changes, it doesn't ship as fact.
/// <reference types="node" />
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { convertPrism, formatReport } from "../src/lib/prism";
import { parseProjectFile, serializeProjectFile } from "../src/lib/project-file";
import { runAnalysis } from "../src/stats";
import { startR } from "../src/stats/webr";
import {
  applyRegenDecisions,
  clearRegenPlans,
  getRegenPlans,
  mapSidecarGraph,
  planGraphRegeneration,
  planPzfxGraphs,
  regenPlanCounts,
  setRegenPlans,
  type GraphPlan,
  type RegenDecision,
} from "../src/lib/prism-graph-regen";
import type { PzfxImport } from "../src/lib/pzfx";
import type { GraphType, ProjectNode } from "../src/store/types";
import type { McpJob } from "../src/native";
import { executeListRegenerableGraphs, executeRegenerateGraphs } from "../src/store/mcp-graphs";
import { correlationOf } from "../src/views/graphs/heatmap";
import { fittedLinear } from "../src/views/graphs/observed-fitted";
import { addMlrResiduals } from "../src/views/graphs/residuals";

let failures = 0;
let checks = 0;
function check(name: string, ok: boolean, detail: string) {
  checks++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name} — ${detail}`);
  if (!ok) failures++;
}

const uid = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

// ── Synthetic .prism builder ─────────────────────────────────────────────

interface FxDataset {
  uid: string;
  format: string;
  title: string;
  subs: number;
}
interface FxTable {
  sheet: string;
  table: string;
  name: string;
  format: string;
  dataFormat: string;
  datasets: FxDataset[];
  x?: { uid: string; title: string };
  replicatesCount?: number;
  rows: string[][];
}
interface FxGraph {
  uid: string;
  title: string;
  auto?: boolean;
  inputs?: string[];
  writeSheet?: boolean;
  /** Real Prism 11 writes graph inputDataSets as BARE STRINGS (seq 313);
   *  the synthetic default is {uid} objects. "strings" pins the real encoding. */
  inputEncoding?: "objects" | "strings";
}
interface FxAnalysis {
  uid: string;
  title: string;
  sheetUid: string;
  datasets: { uid: string; title: string }[];
  equation: string;
  /** Defensive tolerance only: real Prism writes analysis inputDataSets as
   *  {uid, title, idx} objects (verified across the public corpus) — a
   *  bare-string entry must still import, never silently drop the link. */
  inputsBare?: boolean;
  /** SIMPLE_LINEAR_REGRESSION support (default NONLINEAR_REGRESSION):
   *  forceOrigin constrains the line through (0, 0). */
  analysisClass?: "SIMPLE_LINEAR_REGRESSION" | "NONLINEAR_REGRESSION";
  forceOrigin?: boolean;
  /** Derived line datasets, each with the result sheet + data sheet
   *  that own it (the real Prism layout: the analysis's "Line" result
   *  sheet points at a data sheet whose table holds the line dataset). */
  lineResults?: { resultUid: string; dataSheetUid: string; lineUid: string }[];
}

const rep = () => ({
  "@class": "DriverReplicate",
  valueType: "real",
  commonAttributes: ["NUMERIC"],
  decimalsLength: 1,
  significantDigitsCount: 7,
  lastRow: 1,
  firstRow: 0,
});

async function buildFxZip(
  tables: FxTable[],
  graphs: FxGraph[],
  analyses: FxAnalysis[] = [],
  /** Datasets that belong to no table (a fitted-line dataset lives in the
   *  analysis's own result table): written as set JSON only, so the
   *  planner must resolve them by their attributes, never by a table. */
  extraSets: { uid: string; format: string; attributes: string[] }[] = [],
): Promise<Uint8Array> {
  const z = new JSZip();
  const titles: Record<string, { title: string }> = {};
  for (const t of tables) titles[t.sheet] = { title: t.name };
  z.file(
    "document.json",
    JSON.stringify({
      "@class": "Document",
      createdBy: { name: "Prism", version: "10.3.0" },
      formatVersion: "1-4-1",
      sheets: {
        data: tables.map((t) => t.sheet),
        graphs: graphs.map((g) => g.uid),
        layouts: [],
        analyses: analyses.map((a) => a.uid),
        info: [],
      },
      sheetAttributesMap: titles,
    }),
  );
  for (const t of tables) {
    const totalCols = (t.x ? 1 : 0) + t.datasets.reduce((n, d) => n + d.subs, 0);
    z.file(
      `data/sheets/${t.sheet}/sheet.json`,
      JSON.stringify({
        "@class": "DataSheet",
        title: t.name,
        table: {
          uid: t.table,
          format: t.format,
          dataFormat: t.dataFormat,
          dataSets: t.datasets.map((d) => d.uid),
          ...(t.x ? { xDataSet: t.x.uid } : {}),
          ...(t.replicatesCount !== undefined ? { replicatesCount: t.replicatesCount } : {}),
        },
      }),
    );
    z.file(
      `data/tables/${t.table}/content.json`,
      JSON.stringify({ numberOfColumns: totalCols, numberOfRows: t.rows.length, version: 1 }),
    );
    z.file(`data/tables/${t.table}/data.csv`, t.rows.map((r) => r.join(",")).join("\n") + "\n");
    for (const d of t.datasets) {
      z.file(
        `data/sets/${d.uid}.json`,
        JSON.stringify({
          "@class": "DataSet",
          uid: d.uid,
          format: d.format,
          title: d.title,
          attributes: ["DS_ATTR_Y"],
          replicates: Array.from({ length: d.subs }, rep),
        }),
      );
    }
    if (t.x) {
      z.file(
        `data/sets/${t.x.uid}.json`,
        JSON.stringify({
          "@class": "DataSet",
          uid: t.x.uid,
          format: "y_single",
          title: t.x.title,
          attributes: ["DS_ATTR_X"],
          replicates: [rep()],
        }),
      );
    }
  }
  for (const s of extraSets) {
    z.file(
      `data/sets/${s.uid}.json`,
      JSON.stringify({
        "@class": "DataSet",
        uid: s.uid,
        format: s.format,
        title: "",
        attributes: s.attributes,
        replicates: [rep()],
      }),
    );
  }
  for (const g of graphs) {
    if (g.writeSheet === false) continue;
    z.file(
      `graphs/${g.uid}/sheet.json`,
      JSON.stringify({
        "@class": "GraphSheet",
        title: g.title,
        isAutoCreated: g.auto !== false,
        inputDataSets: (g.inputs ?? []).map((u) => (g.inputEncoding === "strings" ? u : { uid: u })),
      }),
    );
  }
  for (const a of analyses) {
    const analysisClass = a.analysisClass ?? "NONLINEAR_REGRESSION";
    z.file(
      `analyses/${a.uid}/sheet.json`,
      JSON.stringify({
        "@class": "AnalysisSheet",
        title: a.title,
        analysisClass,
        inputSheets: [{ uid: a.sheetUid }],
        inputDataSets: a.inputsBare
          ? a.datasets.map((d) => d.uid)
          : a.datasets.map((d) => ({ uid: d.uid, title: d.title })),
        ...(a.lineResults
          ? { resultSheets: a.lineResults.map((r) => ({ uid: r.resultUid, title: "Line" })) }
          : {}),
      }),
    );
    z.file(
      `analyses/${a.uid}/parameters.json`,
      JSON.stringify(
        analysisClass === "SIMPLE_LINEAR_REGRESSION"
          ? {
              analysisClass,
              content: {
                model: {
                  ...(a.forceOrigin === true
                    ? { constrainLineToFixedPoint: true, fixedPoint: { x: 0, y: 0 } }
                    : {}),
                },
              },
            }
          : {
              analysisClass,
              content: { model: { equation: { name: a.equation } } },
            },
      ),
    );
    for (const r of a.lineResults ?? []) {
      z.file(
        `analyses/${a.uid}/result_sheets/${r.resultUid}.json`,
        JSON.stringify({
          "@class": "AnalysisView",
          uid: r.resultUid,
          dataSheet: r.dataSheetUid,
          name: "Line",
        }),
      );
      // The "Line" result sheet's data sheet: a real Prism file lists
      // it only through the result sheet, never in document.json's data
      // list — so it is written here, not as an FxTable, and nothing
      // imports it as a data table.
      z.file(
        `data/sheets/${r.dataSheetUid}/sheet.json`,
        JSON.stringify({
          "@class": "DataSheet",
          title: `${a.title}:Line`,
          table: {
            uid: r.dataSheetUid,
            format: "xy",
            dataFormat: "y_single",
            dataSets: [r.lineUid],
          },
        }),
      );
    }
  }
  return new Uint8Array(await z.generateAsync({ type: "uint8array" }));
}

const col = (sheetN: number, tableN: number, name: string, dataFormat: string, dsFormat: string, subs: number): FxTable => ({
  sheet: uid(sheetN),
  table: uid(tableN),
  name,
  format: "column",
  dataFormat,
  datasets: [{ uid: uid(tableN + 1), format: dsFormat, title: "A", subs }],
  rows: [
    ["1", "2", "3"].slice(0, subs),
    ["4", "5", "6"].slice(0, subs),
  ],
});

// ── R1: the sidecar mapping table ────────────────────────────────────────

const tables: FxTable[] = [
  col(11, 21, "Col replicates", "y_replicates", "y_replicates", 3),
  col(12, 22, "Col SD", "y_sd", "y_sd", 2),
  col(13, 23, "Col SD N", "y_sd_n", "y_sd_n", 3),
  col(14, 24, "Col SE", "y_se", "y_se", 2),
  col(15, 25, "Col SE N", "y_se_n", "y_se_n", 3),
  col(16, 26, "Col CV N", "y_cv_n", "y_cv_n", 3),
  // BUG-9: the table says y_cv_n, the dataset says y_sd_n — the table wins.
  col(17, 27, "Col CV table SD dataset", "y_cv_n", "y_sd_n", 3),
  col(18, 28, "Col single", "y_single", "y_single", 1),
  col(19, 29, "Col plus minus", "y_plus_minus", "y_plus_minus", 3),
  col(20, 30, "Col high low", "y_high_low", "y_high_low", 3),
  {
    sheet: uid(31), table: uid(41), name: "XY single", format: "xy", dataFormat: "y_single",
    datasets: [{ uid: uid(42), format: "y_single", title: "A", subs: 1 }],
    x: { uid: uid(43), title: "Dose" },
    rows: [["0", "1"], ["1", "2"]],
  },
  {
    sheet: uid(32), table: uid(44), name: "XY SD N", format: "xy", dataFormat: "y_sd_n",
    datasets: [{ uid: uid(45), format: "y_sd_n", title: "A", subs: 3 }],
    x: { uid: uid(46), title: "Dose" },
    rows: [["0", "1", "0.1", "5"], ["1", "2", "0.2", "5"]],
  },
  {
    sheet: uid(33), table: uid(47), name: "XY SE N", format: "xy", dataFormat: "y_se_n",
    datasets: [{ uid: uid(48), format: "y_se_n", title: "A", subs: 3 }],
    x: { uid: uid(49), title: "Dose" },
    rows: [["0", "1", "0.1", "5"], ["1", "2", "0.2", "5"]],
  },
  {
    sheet: uid(34), table: uid(50), name: "XY dose-response", format: "xy", dataFormat: "y_replicates",
    datasets: [{ uid: uid(51), format: "y_replicates", title: "Response", subs: 3 }],
    x: { uid: uid(52), title: "Dose" },
    rows: [["0", "1", "2", "3"], ["1", "4", "5", "6"]],
  },
  {
    sheet: uid(35), table: uid(53), name: "Grouped data", format: "grouped", dataFormat: "y_replicates",
    datasets: [
      { uid: uid(54), format: "y_replicates", title: "Control", subs: 2 },
      { uid: uid(55), format: "y_replicates", title: "Treated", subs: 2 },
    ],
    replicatesCount: 2,
    rows: [["1", "2", "3", "4"], ["5", "6", "7", "8"]],
  },
  {
    sheet: uid(36), table: uid(56), name: "Survival data", format: "survival", dataFormat: "y_single",
    datasets: [
      { uid: uid(57), format: "y_single", title: "A", subs: 1 },
      { uid: uid(58), format: "y_single", title: "B", subs: 1 },
    ],
    x: { uid: uid(59), title: "Days" },
    rows: [["1", "1", "0"], ["2", "1", "1"]],
  },
  {
    sheet: uid(37), table: uid(60), name: "Contingency data", format: "contingency", dataFormat: "y_single",
    datasets: [
      { uid: uid(61), format: "y_single", title: "Yes", subs: 1 },
      { uid: uid(62), format: "y_single", title: "No", subs: 1 },
    ],
    rows: [["10", "5"], ["8", "7"]],
  },
  {
    sheet: uid(38), table: uid(63), name: "Nested data", format: "nested", dataFormat: "y_sd_n",
    datasets: [{ uid: uid(64), format: "y_sd_n", title: "A", subs: 3 }],
    rows: [["1", "0.1", "5"], ["2", "0.2", "5"]],
  },
  col(39, 65, "Col unknown format", "y_weird", "y_weird", 2),
];

const graphFor = (n: number, table: FxTable, title: string, extra: Partial<FxGraph> = {}): FxGraph => ({
  uid: uid(100 + n),
  title,
  inputs: table.datasets.map((d) => d.uid),
  ...extra,
});

const graphs: FxGraph[] = [
  graphFor(1, tables[0], "Col replicates graph"),
  graphFor(2, tables[1], "Col SD graph"),
  graphFor(3, tables[2], "Col SD N graph"),
  graphFor(4, tables[3], "Col SE graph"),
  graphFor(5, tables[4], "Col SE N graph"),
  graphFor(6, tables[5], "Col CV N graph"),
  graphFor(7, tables[6], "Col CV table SD dataset graph"),
  graphFor(8, tables[7], "Col single graph"),
  graphFor(9, tables[8], "Col plus minus graph"),
  graphFor(10, tables[9], "Col high low graph"),
  graphFor(11, tables[10], "XY single graph"),
  graphFor(12, tables[11], "XY SD N graph"),
  graphFor(13, tables[12], "XY SE N graph"),
  graphFor(14, tables[13], "XY dose-response graph"),
  graphFor(15, tables[14], "Grouped graph"),
  graphFor(16, tables[15], "Survival graph"),
  graphFor(17, tables[16], "Contingency graph"),
  graphFor(18, tables[17], "Nested graph"),
  graphFor(19, tables[18], "Unknown format graph"),
  // Edge cases: hand-made, no inputs, unresolvable source, missing sheet.
  graphFor(20, tables[1], "Hand-made graph", { auto: false }),
  { uid: uid(121), title: "No inputs graph", inputs: [] },
  { uid: uid(122), title: "Missing source graph", inputs: ["deadbeef-dead-beef-dead-beefdeadbeef"] },
  { uid: uid(123), title: "Missing sheet graph", writeSheet: false },
];

const analyses: FxAnalysis[] = [
  {
    uid: uid(200),
    title: "Nonlin fit of XY dose-response",
    sheetUid: tables[13].sheet,
    datasets: [{ uid: uid(51), title: "Response" }],
    equation: "Sigmoidal, 4PL, X is log(concentration)",
  },
];

const bytes = await buildFxZip(tables, graphs, analyses);
const converted = await convertPrism(bytes, "regen-fixture.prism");
check("R1 fixture converts", converted.report.tables.length === 19, `${converted.report.tables.length} tables`);
check(
  "R1 nonlinear fit imported",
  converted.report.analyses.length === 1 && converted.report.analyses[0].includes("Nonlin fit"),
  converted.report.analyses.join("; "),
);
const plans = await planGraphRegeneration(await (async () => {
  const { default: JSZip } = await import("jszip");
  return JSZip.loadAsync(bytes);
})(), converted);
check("R1 one plan per graph", plans.length === 23, `${plans.length} plans`);

const byTitle = (title: string) => plans.find((p) => p.prismTitle === title)!;
const expectPlan = (
  title: string,
  graphType: string,
  error: string,
  extra: string,
) => {
  const p = byTitle(title);
  check(
    `R1 ${title}`,
    p.reconstructible && p.graphType === graphType && p.error === error,
    `${p.graphType}/${p.error} (want ${graphType}/${error}) ${extra}`,
  );
};
expectPlan("Col replicates graph", "mean-error", "sem", "replicates default SEM");
check(
  "R1 replicates offers individual/box-violin",
  JSON.stringify(byTitle("Col replicates graph").adjustAlternatives ?? []) === JSON.stringify(["individual", "box-violin"]),
  JSON.stringify(byTitle("Col replicates graph").adjustAlternatives),
);
expectPlan("Col SD graph", "mean-error", "sd", "");
expectPlan("Col SD N graph", "mean-error", "sd", "");
expectPlan("Col SE graph", "mean-error", "sem", "");
expectPlan("Col SE N graph", "mean-error", "sem", "");
expectPlan("Col CV N graph", "mean-error", "sd", "derived SD");
check(
  "R1 y_cv_n discloses the derivation (UNVERIFIED vs real Prism 11)",
  (byTitle("Col CV N graph").derivedError ?? "").includes("mean × CV% / 100"),
  byTitle("Col CV N graph").derivedError ?? "no disclosure",
);
expectPlan("Col CV table SD dataset graph", "mean-error", "sd", "BUG-9: table y_cv_n wins over dataset y_sd_n");
check(
  "R1 BUG-9 row discloses the derivation",
  (byTitle("Col CV table SD dataset graph").derivedError ?? "").includes("mean × CV% / 100"),
  byTitle("Col CV table SD dataset graph").derivedError ?? "no disclosure",
);
expectPlan("Col single graph", "mean-error", "none", "single value per group");
expectPlan("Col plus minus graph", "mean-error", "none", "asymmetric");
check(
  "R1 plus-minus discloses the asymmetric limit",
  (byTitle("Col plus minus graph").limitNote ?? "").includes("asymmetric"),
  byTitle("Col plus minus graph").limitNote ?? "no note",
);
expectPlan("Col high low graph", "mean-error", "none", "asymmetric");
expectPlan("XY single graph", "xy-scatter", "none", "");
expectPlan("XY SD N graph", "xy-scatter", "sd", "");
expectPlan("XY SE N graph", "xy-scatter", "sem", "");
const xyFit = byTitle("XY dose-response graph");
check(
  "R1 xy + nonlinear fit links the imported analysis",
  xyFit.reconstructible && xyFit.graphType === "xy-scatter" && xyFit.error === "sem" && !!xyFit.linkedAnalysisId,
  `${xyFit.graphType}/${xyFit.error} link=${xyFit.linkedAnalysisId ?? "none"}`,
);
check(
  "R1 sigmoidal fit offers logistic-curve as an Adjust alternative",
  JSON.stringify(xyFit.adjustAlternatives ?? []) === JSON.stringify(["logistic-curve"]),
  JSON.stringify(xyFit.adjustAlternatives),
);
check(
  "R1 linked analysis is the imported nonlinear node",
  converted.project.nodes[xyFit.linkedAnalysisId ?? ""]?.analysisType === "nonlinear-regression",
  converted.project.nodes[xyFit.linkedAnalysisId ?? ""]?.name ?? "no node",
);
expectPlan("Grouped graph", "grouped-bars", "sem", "");
check(
  "R1 grouped offers scatter/box/lines",
  JSON.stringify(byTitle("Grouped graph").adjustAlternatives ?? []) ===
    JSON.stringify(["grouped-scatter", "grouped-box", "grouped-lines"]),
  JSON.stringify(byTitle("Grouped graph").adjustAlternatives),
);
expectPlan("Survival graph", "survival", "none", "");
expectPlan("Contingency graph", "grouped-bars", "none", "");
expectPlan("Nested graph", "mean-error", "sd", "nested imports as column");

const expectUnreconstructible = (title: string, wantReason: string, plan?: GraphPlan) => {
  const p = plan ?? byTitle(title);
  check(
    `R1 ${title} — no proposal`,
    !p.reconstructible && p.graphType === null && (p.reason ?? "").includes(wantReason),
    p.reason ?? "reconstructible",
  );
};
expectUnreconstructible("Unknown format graph", "No confident mapping");
expectUnreconstructible("Hand-made graph", "Custom graph");
expectUnreconstructible("No inputs graph", "No source table recorded");
expectUnreconstructible("Missing source graph", "Source table not imported");
expectUnreconstructible("Missing sheet graph", "missing or unreadable", plans.find((p) => p.proposalId === `prism:${uid(123)}`));

const counts = regenPlanCounts(plans);
check("R1 counts", counts.regenerable === 18 && counts.notRegenerable === 5, `${counts.regenerable}/${counts.notRegenerable}`);
converted.report.regenerableGraphs = counts.regenerable;
check(
  "R1 report points at Regenerate",
  formatReport(converted.report).includes("Regenerate graphs… can rebuild the 18 auto-created ones"),
  "pointer missing",
);

// Direct mapping checks the fixture can't reach: an unknown table format,
// and a null subcolumn count (malformed ranges) falling back to the table.
check(
  "R1 mapSidecarGraph unknown table format",
  mapSidecarGraph({
    tableFormat: "multiple", tableDataFormat: "y_single", datasetFormat: "y_single",
    subcolumnCount: 1, isAutoCreated: true, hasInputDatasets: true, sourceResolvable: true,
  }).reconstructible === false,
  "multiple should not map",
);
const nullCount = mapSidecarGraph({
  tableFormat: "column", tableDataFormat: "y_sd_n", datasetFormat: "y_se_n",
  subcolumnCount: null, isAutoCreated: true, hasInputDatasets: true, sourceResolvable: true,
});
check(
  "R1 null subcolumn count falls back to the table format",
  nullCount.reconstructible && nullCount.graphType === "mean-error" && nullCount.error === "sd",
  JSON.stringify(nullCount),
);

// R2-58: a grouped sidecar graph honours the resolved summary format —
// it used to ignore it and always draw tableDefault ("sem") error bars,
// so a y_sd_n grouped table got SEM bars and y_cv_n / y_single /
// y_plus_minus lost their mapping entirely.
const groupedMapping = (format: string, subcolumnCount: number, tableErrorIsSd = false) =>
  mapSidecarGraph({
    tableFormat: "grouped",
    tableDataFormat: format,
    datasetFormat: format,
    subcolumnCount,
    isAutoCreated: true,
    hasInputDatasets: true,
    sourceResolvable: true,
    tableErrorIsSd,
  });
{
  const sdN = groupedMapping("y_sd_n", 3);
  check(
    "R2-58 grouped y_sd_n draws SD bars, not SEM",
    sdN.reconstructible && sdN.graphType === "grouped-bars" && sdN.error === "sd",
    JSON.stringify(sdN),
  );
  const cvN = groupedMapping("y_cv_n", 3);
  check(
    "R2-58 grouped y_cv_n draws derived SD bars",
    cvN.reconstructible && cvN.error === "sd" && (cvN.derivedError ?? "").includes("mean × CV% / 100"),
    JSON.stringify(cvN),
  );
  const single = groupedMapping("y_single", 1);
  check(
    "R2-58 grouped y_single draws no error bars",
    single.reconstructible && single.error === "none",
    JSON.stringify(single),
  );
  const pm = groupedMapping("y_plus_minus", 3);
  check(
    "R2-58 grouped y_plus_minus draws no bars and notes the asymmetric limit",
    pm.reconstructible && pm.error === "none" && (pm.limitNote ?? "").includes("asymmetric"),
    JSON.stringify(pm),
  );
  const reps = groupedMapping("y_replicates", 2);
  check(
    "R2-58 grouped y_replicates still defaults to SEM",
    reps.reconstructible && reps.error === "sem",
    JSON.stringify(reps),
  );
  const repsSd = groupedMapping("y_replicates", 2, true);
  check(
    "R2-58 grouped y_replicates on an SD table still defaults to SD",
    repsSd.reconstructible && repsSd.error === "sd",
    JSON.stringify(repsSd),
  );
}

// ── R2: the .pzfx heuristics H1–H6 ───────────────────────────────────────

const pzfxNode = (
  id: string,
  name: string,
  tableType: ProjectNode["tableType"],
  columns: string[],
  rows: (string | null)[][],
  extra: Partial<ProjectNode["data"]> = {},
): ProjectNode => ({
  id,
  type: "table",
  name,
  parentId: null,
  tableType,
  data: { columns, rows, ...extra },
});

const pzfxTables: ProjectNode[] = [
  pzfxNode("t-surv", "Survival", "survival", ["Title", "Days", "A", "B"], [["r1", "1", "1", "0"], ["r2", "2", "1", "1"]]),
  pzfxNode("t-grp", "Grouped", "grouped", ["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"], [["r1", "1", "2", "3", "4"]], { groups: 2, replicates: 2 }),
  pzfxNode("t-xy", "XY", "xy", ["Title", "X", "A", "B"], [["r1", "0", "1", "2"], ["r2", "1", "3", "4"]]),
  pzfxNode("t-xy-sd", "XY SD", "xy", ["Title", "X", "A_MEAN", "A_SD", "A_N"], [["r1", "0", "1", "0.1", "5"]]),
  pzfxNode("t-xy-rep", "XY rep", "xy", ["Title", "X", "A_1", "A_2"], [["r1", "0", "1", "2"]]),
  pzfxNode("t-xy-text", "XY text X", "xy", ["Title", "X", "A"], [["r1", "low", "1"], ["r2", "high", "2"]]),
  pzfxNode("t-col-rep", "Column rep", "column", ["Title", "A_1", "A_2", "B_1", "B_2"], [["r1", "1", "2", "3", "4"]]),
  pzfxNode("t-col-sd", "Column SD", "column", ["Title", "A_MEAN", "A_SD", "A_N"], [["r1", "1", "0.1", "5"]]),
  pzfxNode("t-col-sem", "Column SEM", "column", ["Title", "A_MEAN", "A_SEM", "A_N"], [["r1", "1", "0.1", "5"]]),
  pzfxNode("t-col-cv", "Column CV", "column", ["Title", "A_MEAN", "A_CV", "A_N"], [["r1", "1", "10", "5"]]),
  pzfxNode("t-col-pm", "Column PM", "column", ["Title", "A_MEAN", "A_PLUSERROR", "A_MINUSERROR"], [["r1", "1", "0.2", "0.1"]]),
  pzfxNode("t-col-1", "Column single", "column", ["Title", "A", "B"], [["r1", "1", "2"]]),
  pzfxNode("t-col-sd-fmt", "Column rep SD table", "column", ["Title", "A_1", "A_2"], [["r1", "1", "2"]], { errorFormat: "sd" }),
  pzfxNode("t-cont", "Contingency", "contingency", ["Title", "Yes", "No"], [["r1", "10", "5"]]),
];
const pzfxImport: PzfxImport = {
  project: {
    nodes: Object.fromEntries(pzfxTables.map((n) => [n.id, n])),
    rootOrder: pzfxTables.map((n) => n.id),
    childOrder: Object.fromEntries(pzfxTables.map((n) => [n.id, []])),
    activeNodeId: pzfxTables[0].id,
  },
  tables: pzfxTables.map((n) => n.name),
  infoSheets: [],
  issues: [],
};
const hPlans = planPzfxGraphs(pzfxImport);
check("R2 one heuristic plan per table", hPlans.length === 14, `${hPlans.length} plans`);
const hById = (id: string) => hPlans.find((p) => p.proposalId === `pzfx:${id}`)!;
const expectHeuristic = (id: string, rule: string, graphType: string | null, error: string | null) => {
  const p = hById(id);
  check(
    `R2 ${rule} ${id}`,
    p.origin === "heuristic" &&
      p.heuristicRule === rule &&
      p.graphType === graphType &&
      p.error === error &&
      (graphType === null ? !p.reconstructible : p.reconstructible),
    `${p.heuristicRule} ${p.graphType}/${p.error} reconstructible=${p.reconstructible}`,
  );
};
expectHeuristic("t-surv", "H1", "survival", "none");
expectHeuristic("t-grp", "H2", "grouped-bars", "sem");
expectHeuristic("t-xy", "H3", "xy-scatter", "none");
expectHeuristic("t-xy-sd", "H3", "xy-scatter", "sd");
expectHeuristic("t-xy-rep", "H3", "xy-scatter", "sem");
expectHeuristic("t-col-rep", "H4", "mean-error", "sem");
expectHeuristic("t-col-sd", "H5", "mean-error", "sd");
expectHeuristic("t-col-sem", "H5", "mean-error", "sem");
expectHeuristic("t-col-cv", "H5", "mean-error", "sd");
check(
  "R2 H5 CV discloses the derivation",
  (hById("t-col-cv").derivedError ?? "").includes("mean × CV% / 100"),
  hById("t-col-cv").derivedError ?? "no disclosure",
);
expectHeuristic("t-col-pm", "H5", "mean-error", "none");
check(
  "R2 H5 plus-minus discloses the asymmetric limit",
  (hById("t-col-pm").limitNote ?? "").includes("asymmetric"),
  hById("t-col-pm").limitNote ?? "no note",
);
expectHeuristic("t-col-1", "H4", "mean-error", "sem");
expectHeuristic("t-col-sd-fmt", "H4", "mean-error", "sd");
expectHeuristic("t-cont", "H6", "grouped-bars", "none");
{
  const p = hById("t-xy-text");
  check(
    "R2 H3 non-numeric X — no proposal",
    !p.reconstructible && p.graphType === null && (p.reason ?? "").includes("isn't numeric"),
    p.reason ?? "reconstructible",
  );
}
check(
  "R2 every heuristic row is badged by rule",
  hPlans.filter((p) => p.reconstructible).every((p) => p.origin === "heuristic" && !!p.heuristicRule),
  "a row lacks its rule badge",
);

// ── R3: applying decisions ───────────────────────────────────────────────

const applyNodes: Record<string, ProjectNode> = {
  tbl1: {
    id: "tbl1", type: "table", name: "Data 1", parentId: null, tableType: "column",
    data: { columns: ["Title", "A_1", "A_2"], rows: [["r1", "1", "2"], ["r2", "3", "4"]] },
  },
  tbl2: {
    id: "tbl2", type: "table", name: "Dose", parentId: null, tableType: "xy",
    data: { columns: ["Title", "X", "Y"], rows: [["r1", "0", "1"], ["r2", "1", "2"]] },
  },
  ana1: {
    id: "ana1", type: "analysis", name: "Nonlin fit (Y)", parentId: "tbl2",
    analysisType: "nonlinear-regression", analysisParams: { model: "sigmoidal-4pl-logx" },
  },
  ana2: {
    id: "ana2", type: "analysis", name: "Other fit", parentId: "tbl1",
    analysisType: "nonlinear-regression", analysisParams: { model: "sigmoidal-4pl-logx" },
  },
};
const applyPlans: GraphPlan[] = [
  {
    proposalId: "p1", prismTitle: "Graph One", sourceTableId: "tbl1", sourceTableName: "Data 1",
    graphType: "mean-error", error: "sem", origin: "sidecar", reconstructible: true,
  },
  {
    proposalId: "p2", prismTitle: "Dose graph", sourceTableId: "tbl2", sourceTableName: "Dose",
    graphType: "xy-scatter", error: "none", linkedAnalysisId: "ana1", origin: "sidecar", reconstructible: true,
  },
  {
    proposalId: "p3", prismTitle: "Custom graph", sourceTableId: null, sourceTableName: null,
    graphType: null, error: null, origin: "sidecar", reconstructible: false, reason: "Custom graph — it was made by hand.",
  },
];
const stubDeps = () => {
  const created: { id: string; parentId: string; graphType: string; options: unknown }[] = [];
  const renamed: [string, string][] = [];
  return {
    created,
    renamed,
    deps: {
      getState: () => ({ nodes: applyNodes }),
      createGraph: (parentId: string, graphType: GraphType, options?: unknown) => {
        const id = `graph_${created.length + 1}`;
        created.push({ id, parentId, graphType, options });
        applyNodes[id] = { id, type: "graph", name: "Mean and Error", parentId, graphType, graphOptions: options as never };
        return id;
      },
      renameNode: (id: string, name: string) => {
        renamed.push([id, name]);
        if (applyNodes[id]) applyNodes[id].name = name;
      },
    },
  };
};
const allDecisions = (overrides: Record<string, RegenDecision["overrides"]> = {}): RegenDecision[] =>
  applyPlans.map((p) => ({
    proposalId: p.proposalId,
    action: p.reconstructible ? "confirm" : "skip",
    ...(overrides[p.proposalId] ? { overrides: overrides[p.proposalId] } : {}),
  }));
const expectThrow = (name: string, fn: () => unknown, want: string) => {
  try {
    fn();
    check(name, false, "did not throw");
  } catch (err) {
    check(name, (err instanceof Error ? err.message : String(err)).includes(want), err instanceof Error ? err.message : String(err));
  }
};
{
  const s = stubDeps();
  const report = applyRegenDecisions(applyPlans, allDecisions(), s.deps);
  check("R3 confirm builds the graph with the plan's name", report.created.length === 2, `${report.created.length} created`);
  check("R3 graph name is the Prism title", s.renamed[0]?.[1] === "Graph One", JSON.stringify(s.renamed[0]));
  check(
    "R3 options carry the plan's error + title",
    (s.created[0].options as { error?: string; title?: string }).error === "sem" &&
      (s.created[0].options as { error?: string; title?: string }).title === "Graph One",
    JSON.stringify(s.created[0].options),
  );
  check(
    "R3 linked analysis rides regAnalysisId",
    (s.created[1].options as { regAnalysisId?: string }).regAnalysisId === "ana1",
    JSON.stringify(s.created[1].options),
  );
  check("R3 unreconstructible listed, not built", report.notReconstructible.length === 1, `${report.notReconstructible.length}`);
}
{
  const s = stubDeps();
  const decisions = allDecisions();
  decisions[0].action = "skip";
  const report = applyRegenDecisions(applyPlans, decisions, s.deps);
  check("R3 skip builds nothing for that row", report.created.length === 1 && report.skipped.length === 1, `${report.created.length}/${report.skipped.length}`);
}
expectThrow("R3 missing decision refused", () => applyRegenDecisions(applyPlans, allDecisions().slice(0, 2), stubDeps().deps), "no decision for");
expectThrow(
  "R3 unknown proposal refused",
  () => applyRegenDecisions(applyPlans, [...allDecisions(), { proposalId: "nope", action: "skip" }], stubDeps().deps),
  "Unknown proposal",
);
expectThrow(
  "R3 duplicate decision refused",
  () => applyRegenDecisions(applyPlans, [...allDecisions(), allDecisions()[0]], stubDeps().deps),
  "Two decisions",
);
expectThrow(
  "R3 confirm on unreconstructible refused",
  () => applyRegenDecisions(applyPlans, allDecisions().map((d) => (d.proposalId === "p3" ? { ...d, action: "confirm" as const } : d)), stubDeps().deps),
  "can't be rebuilt",
);
expectThrow(
  "R3 override to an unoffered type refused",
  () => applyRegenDecisions(applyPlans, allDecisions({ p1: { graphType: "survival" } }), stubDeps().deps),
  "not offered for a column table",
);
expectThrow(
  "R3 override to a bad error refused",
  () => applyRegenDecisions(applyPlans, allDecisions({ p1: { error: "bogus" } }), stubDeps().deps),
  "must be one of",
);
expectThrow(
  "R3 override to an empty name refused",
  () => applyRegenDecisions(applyPlans, allDecisions({ p1: { name: "  " } }), stubDeps().deps),
  "must not be empty",
);
expectThrow(
  "R3 link to another table's analysis refused",
  () => applyRegenDecisions(applyPlans, allDecisions({ p2: { linkedAnalysisId: "ana2" } }), stubDeps().deps),
  "belongs to another table",
);
{
  const s = stubDeps();
  const report = applyRegenDecisions(applyPlans, allDecisions({ p2: { linkedAnalysisId: null } }), s.deps);
  check(
    "R3 clearing the link builds without it",
    report.created.length === 2 && (s.created[1].options as { regAnalysisId?: string }).regAnalysisId === undefined,
    JSON.stringify(s.created[1].options),
  );
}
{
  // R2-58: validate-then-create — an invalid decision must not leave the
  // earlier graphs behind, or a retry duplicates them. p1 confirms
  // cleanly and p2 carries a bad error override: the throw must happen
  // with NOTHING created.
  const s = stubDeps();
  let message = "";
  try {
    applyRegenDecisions(applyPlans, allDecisions({ p2: { error: "bogus" } }), s.deps);
  } catch (err) {
    message = err instanceof Error ? err.message : String(err);
  }
  check("R2-58 invalid second decision still refused", message.includes("must be one of"), message || "did not throw");
  check(
    "R2-58 invalid second decision creates nothing (validate-then-create)",
    s.created.length === 0,
    `${s.created.length} graph(s) created before the throw`,
  );
}
expectThrow("R3 empty plans refused", () => applyRegenDecisions([], [], stubDeps().deps), "no import-time graph plans");

// ── R4: the MCP pair ─────────────────────────────────────────────────────

const mcpNodes: Record<string, ProjectNode> = {
  tbl1: {
    id: "tbl1", type: "table", name: "Data 1", parentId: null, tableType: "column",
    data: { columns: ["Title", "A_1", "A_2"], rows: [["r1", "1", "2"]] },
  },
};
const mcpPlans: GraphPlan[] = [
  {
    proposalId: "m1", prismTitle: "Graph One", sourceTableId: "tbl1", sourceTableName: "Data 1",
    graphType: "mean-error", error: "sem", origin: "sidecar", reconstructible: true,
  },
  {
    proposalId: "m2", prismTitle: "Custom", sourceTableId: null, sourceTableName: null,
    graphType: null, error: null, origin: "sidecar", reconstructible: false, reason: "Custom graph — it was made by hand.",
  },
];
const mcpJob = (action: string, args: unknown): McpJob => ({
  job_id: `job-${action}`,
  project_id: "project-1",
  action,
  args,
  status: "queued",
});
const mcpDeps = () => {
  const created: string[] = [];
  return {
    created,
    deps: {
      getState: () => ({ nodes: mcpNodes, rootOrder: ["tbl1"], childOrder: { tbl1: [] }, activeNodeId: "tbl1" }),
      createGraph: (parentId: string, graphType: GraphType) => {
        const id = `graph_${created.length + 1}`;
        created.push(id);
        mcpNodes[id] = { id, type: "graph", name: "Mean and Error", parentId, graphType };
        return id;
      },
      renameNode: (id: string, name: string) => {
        if (mcpNodes[id]) mcpNodes[id].name = name;
      },
    },
  };
};
clearRegenPlans();
expectThrow(
  "R4 list with no plans errors",
  () => executeListRegenerableGraphs(mcpJob("list-regenerable-graphs", {}), mcpDeps().deps),
  "no import-time graph plans",
);
setRegenPlans("project-1", mcpPlans);
{
  const out = executeListRegenerableGraphs(mcpJob("list-regenerable-graphs", {}), mcpDeps().deps);
  const proposals = (out.result as { proposals: { proposal_id: string }[] }).proposals;
  check("R4 list returns the same plans the dialog shows", proposals.length === 2 && proposals[0].proposal_id === "m1", `${proposals.length} proposals`);
}
expectThrow(
  "R4 regenerate with a missing decision refused",
  () =>
    executeRegenerateGraphs(
      mcpJob("regenerate-graphs", { decisions: [{ proposal_id: "m1", action: "confirm" }] }),
      mcpDeps().deps,
    ),
  "no decision for",
);
expectThrow(
  "R4 regenerate with an unknown decision refused",
  () =>
    executeRegenerateGraphs(
      mcpJob("regenerate-graphs", {
        decisions: [
          { proposal_id: "m1", action: "confirm" },
          { proposal_id: "m2", action: "skip" },
          { proposal_id: "nope", action: "skip" },
        ],
      }),
      mcpDeps().deps,
    ),
  "Unknown proposal",
);
check(
  "R4 refused runs don't consume the plans",
  (getRegenPlans("project-1") ?? []).length === 2,
  "plans were consumed by a refused run",
);
{
  const d = mcpDeps();
  const out = executeRegenerateGraphs(
    mcpJob("regenerate-graphs", {
      decisions: [
        { proposal_id: "m1", action: "confirm" },
        { proposal_id: "m2", action: "skip" },
      ],
    }),
    d.deps,
  );
  const result = out.result as { created: { graph_id: string }[]; skipped: unknown[] };
  check("R4 regenerate creates the confirmed graph", result.created.length === 1 && d.created.length === 1, `${result.created.length} created`);
  // m2 is unreconstructible: skipping it is not a user skip — it lands in
  // the "not reconstructible" bucket, so `skipped` stays empty.
  check("R4 an unreconstructible row is neither created nor user-skipped", result.skipped.length === 0, `${result.skipped.length} skipped`);
}
expectThrow(
  "R4 a completed run consumes the plans",
  () => executeListRegenerableGraphs(mcpJob("list-regenerable-graphs", {}), mcpDeps().deps),
  "no import-time graph plans",
);

// ── R5: the registry ─────────────────────────────────────────────────────

setRegenPlans("project-9", mcpPlans);
check("R5 get by project id", getRegenPlans("project-9")?.length === 2, "wrong plans");
check("R5 a stale project id sees nothing", getRegenPlans("project-1") === null, "leaked across projects");
check("R5 an unkeyed read sees the current plans", getRegenPlans()?.length === 2, "unkeyed read missed");
clearRegenPlans();
check("R5 clear empties the registry", getRegenPlans() === null, "plans survived clear");

// ── R6: the real Prism encoding (seq 313) ───────────────────────────────
//
// Real Prism 11 writes a graph sheet's inputDataSets as BARE STRINGS
// (verified on the public corpus: every real .prism graph sheet —
// 1f-zenodo-16883557, 20240619-collection, 3e/4b-f, angley-summary,
// b-domain-paper, zenodo-23478977 — lists plain UID strings, never
// {uid} objects). The R1 fixture writes objects, so it never exercised
// the real encoding — the planner read input.uid (undefined for a
// string) and reported every real graph "Source table not imported".
// This fixture is shaped like the real files: bare-string graph inputs
// (one per dataset, three UIDs on the grouped graph's row in the
// 1.8.2 Mac proof's RT-162-A file), analysis sheets still objects.
const realTables: FxTable[] = [
  col(71, 81, "Real column", "y_sd_n", "y_sd_n", 3),
  {
    sheet: uid(72), table: uid(83), name: "Real grouped", format: "grouped", dataFormat: "y_replicates",
    datasets: [
      { uid: uid(84), format: "y_replicates", title: "Control", subs: 2 },
      { uid: uid(85), format: "y_replicates", title: "Treated", subs: 2 },
    ],
    replicatesCount: 2,
    rows: [["1", "2", "3", "4"], ["5", "6", "7", "8"]],
  },
  {
    sheet: uid(73), table: uid(86), name: "Real XY dose-response", format: "xy", dataFormat: "y_replicates",
    datasets: [{ uid: uid(87), format: "y_replicates", title: "Response", subs: 3 }],
    x: { uid: uid(88), title: "Dose" },
    rows: [["0", "1", "2", "3"], ["1", "4", "5", "6"]],
  },
];
const realGraphs: FxGraph[] = [
  { uid: uid(171), title: "Real column graph", inputs: [uid(82)], inputEncoding: "strings" },
  { uid: uid(172), title: "Real grouped graph", inputs: [uid(84), uid(85)], inputEncoding: "strings" },
  { uid: uid(173), title: "Real XY graph", inputs: [uid(87)], inputEncoding: "strings" },
  { uid: uid(174), title: "Real missing graph", inputs: ["deadbeef-dead-beef-dead-beefdeadbeef"], inputEncoding: "strings" },
];
const realAnalyses: FxAnalysis[] = [
  {
    uid: uid(270),
    title: "Nonlin fit of Real XY dose-response",
    sheetUid: realTables[2].sheet,
    datasets: [{ uid: uid(87), title: "Response" }],
    equation: "Sigmoidal, 4PL, X is log(concentration)",
    // Converter tolerance pin: a bare-string analysis input must still
    // import and register the graph→analysis link.
    inputsBare: true,
  },
];
const realBytes = await buildFxZip(realTables, realGraphs, realAnalyses);
const realConverted = await convertPrism(realBytes, "regen-real-encoding.prism");
check("R6 real-encoding fixture converts", realConverted.report.tables.length === 3, `${realConverted.report.tables.length} tables`);
check(
  "R6 nonlinear fit imports from a bare-string analysis input",
  realConverted.report.analyses.length === 1 && realConverted.report.analyses[0].includes("Nonlin fit"),
  realConverted.report.analyses.join("; "),
);
check(
  "R6 bare-string analysis input still registers the graph→analysis link",
  realConverted.prismIndex?.analysisNodeByDatasetUid[uid(87)] !== undefined,
  JSON.stringify(realConverted.prismIndex?.analysisNodeByDatasetUid ?? {}),
);
const realPlans = await planGraphRegeneration(await JSZip.loadAsync(realBytes), realConverted);
check("R6 one plan per graph", realPlans.length === 4, `${realPlans.length} plans`);
const realByTitle = (title: string) => realPlans.find((p) => p.prismTitle === title)!;
{
  const p = realByTitle("Real column graph");
  check("R6 bare-string input resolves (column)", p.reconstructible && p.graphType === "mean-error" && p.error === "sd", `${p.graphType}/${p.error} ${p.reason ?? ""}`);
}
{
  const p = realByTitle("Real grouped graph");
  check("R6 bare-string inputs resolve (grouped, 2 datasets)", p.reconstructible && p.graphType === "grouped-bars" && p.error === "sem", `${p.graphType}/${p.error} ${p.reason ?? ""}`);
}
{
  const p = realByTitle("Real XY graph");
  check(
    "R6 bare-string input resolves + links the imported analysis (xy)",
    p.reconstructible && p.graphType === "xy-scatter" && p.error === "sem" && !!p.linkedAnalysisId,
    `${p.graphType}/${p.error} link=${p.linkedAnalysisId ?? "none"}`,
  );
  check(
    "R6 linked analysis is the imported nonlinear node",
    realConverted.project.nodes[p.linkedAnalysisId ?? ""]?.analysisType === "nonlinear-regression",
    realConverted.project.nodes[p.linkedAnalysisId ?? ""]?.name ?? "no node",
  );
}
{
  const p = realByTitle("Real missing graph");
  check(
    "R6 a genuinely missing table keeps the reason (bare-string dead UID)",
    !p.reconstructible && p.graphType === null && (p.reason ?? "").includes("Source table not imported"),
    p.reason ?? "reconstructible",
  );
}
{
  const c = regenPlanCounts(realPlans);
  check("R6 counts", c.regenerable === 3 && c.notRegenerable === 1, `${c.regenerable}/${c.notRegenerable}`);
}
// End to end over the MCP pair: list shows the same plans, regenerate
// creates the three graphs, and the run consumes the plans.
{
  const nodes = realConverted.project.nodes;
  const created: string[] = [];
  const deps = {
    getState: () => ({
      nodes,
      rootOrder: realConverted.project.rootOrder,
      childOrder: realConverted.project.childOrder,
      activeNodeId: realConverted.project.activeNodeId,
    }),
    createGraph: (parentId: string, graphType: GraphType) => {
      const id = `graph_${created.length + 1}`;
      created.push(id);
      nodes[id] = { id, type: "graph", name: "Mean and Error", parentId, graphType };
      return id;
    },
    renameNode: (id: string, name: string) => {
      if (nodes[id]) nodes[id].name = name;
    },
  };
  clearRegenPlans();
  setRegenPlans("project-1", realPlans); // mcpJob() keys jobs to project-1
  const listed = executeListRegenerableGraphs(mcpJob("list-regenerable-graphs", {}), deps);
  check(
    "R6 list-regen shows the real-encoding plans",
    ((listed.result as { proposals: unknown[] }).proposals.length === 4),
    `${(listed.result as { proposals: unknown[] }).proposals.length} proposals`,
  );
  const out = executeRegenerateGraphs(
    mcpJob("regenerate-graphs", {
      decisions: realPlans.map((p) => ({ proposal_id: p.proposalId, action: p.reconstructible ? "confirm" : "skip" })),
    }),
    deps,
  );
  const result = out.result as { created: { graph_id: string; name: string }[] };
  check("R6 regenerate creates the three graphs", result.created.length === 3 && created.length === 3, `${result.created.length} created`);
  check(
    "R6 created graphs carry the Prism titles",
    JSON.stringify(result.created.map((g) => g.name).sort()) ===
      JSON.stringify(["Real XY graph", "Real column graph", "Real grouped graph"]),
    JSON.stringify(result.created.map((g) => g.name)),
  );
}
expectThrow(
  "R6 a completed run consumes the plans",
  () => executeListRegenerableGraphs(mcpJob("list-regenerable-graphs", {}), {
    getState: () => ({ nodes: {}, rootOrder: [], childOrder: {}, activeNodeId: "" }),
    createGraph: () => "x",
    renameNode: () => {},
  }),
  "no import-time graph plans",
);

// ── R7: TITER-590 — the fitted line resolves to the imported analysis ────

// The real Prism 11 fixture's "Data 1" graph lists the Y dataset AND the
// derived regression-line dataset. The line set carries DS_ATTR_LINE and
// lives in the analysis's own "Line" result table — no data table holds
// it — so before the fix the planner rejected the graph as "Source table
// not imported". After the fix the line resolves to the imported SLR
// analysis and the plan is the scatter plus linked fit; the graph is
// built and drawn from Titer's recomputed analysis, never from Prism's
// derived values.
const fx590Bytes = new Uint8Array(
  readFileSync(new URL("./testdata/prism/prism11-linear-regression.prism", import.meta.url)),
);
const fx590Converted = await convertPrism(fx590Bytes, "prism11-linear-regression.prism");
const fx590Plans = await planGraphRegeneration(await JSZip.loadAsync(fx590Bytes), fx590Converted);
const fx590ByTitle = (title: string) => fx590Plans.find((p) => p.prismTitle === title)!;
const fx590Analysis = Object.values(fx590Converted.project.nodes).find((n) => n.type === "analysis");
check("R7 one plan per graph in the fixture", fx590Plans.length === 2, `${fx590Plans.length} plans`);
{
  const p = fx590ByTitle("Data 1");
  check(
    "R7 TITER-590: fitted-line dataset resolves to the imported analysis",
    p.reconstructible &&
      p.graphType === "xy-scatter" &&
      p.error === "none" &&
      p.linkedAnalysisId === fx590Analysis?.id &&
      p.sourceTableName === "Data 1",
    `${p.graphType}/${p.error} link=${p.linkedAnalysisId ?? "none"} ${p.reason ?? ""}`,
  );
}
{
  const p = fx590ByTitle("Data 2");
  check(
    "R7 a graph with no inputs stays unreconstructible",
    !p.reconstructible && (p.reason ?? "").includes("No source table recorded"),
    p.reason ?? "reconstructible",
  );
}
{
  const c = regenPlanCounts(fx590Plans);
  check("R7 counts", c.regenerable === 1 && c.notRegenerable === 1, `${c.regenerable}/${c.notRegenerable}`);
}
// Apply the plan the way the dialog / MCP tool does, against the converted
// project's own nodes — then the graph's table linkage, the live fit after
// a data edit, and the saved-project round-trip are all pinned on the
// real fixture.
{
  const nodes = fx590Converted.project.nodes;
  const table = Object.values(nodes).find((n) => n.type === "table");
  if (!table || table.type !== "table" || !table.data) throw new Error("no Data 1 table");
  const analysis = fx590Analysis;
  if (!analysis) throw new Error("no SLR analysis node");
  const created: { id: string; parentId: string; graphType: string; options: unknown }[] = [];
  const deps = {
    getState: () => ({ nodes }),
    createGraph: (parentId: string, graphType: GraphType, options?: unknown) => {
      const id = "graph_590_1";
      created.push({ id, parentId, graphType, options });
      nodes[id] = { id, type: "graph", name: "Mean and Error", parentId, graphType, graphOptions: options as never };
      (fx590Converted.project.childOrder[parentId] ??= []).push(id);
      return id;
    },
    renameNode: (id: string, name: string) => {
      if (nodes[id]) nodes[id].name = name;
    },
  };
  const report = applyRegenDecisions(
    fx590Plans,
    fx590Plans.map((p) => ({
      proposalId: p.proposalId,
      action: p.reconstructible ? ("confirm" as const) : ("skip" as const),
    })),
    deps,
  );
  check("R7 apply creates the fitted graph", report.created.length === 1, `${report.created.length} created`);
  const g = created[0];
  if (g) {
    check("R7 graph hangs off the Data 1 table", g.parentId === table.id, g.parentId);
    check(
      "R7 graph links the imported analysis (regAnalysisId)",
      (g.options as { regAnalysisId?: string }).regAnalysisId === analysis.id,
      JSON.stringify(g.options),
    );
    check("R7 analysis belongs to the same table", analysis.parentId === table.id, analysis.parentId ?? "no parent");
    check("R7 graph takes the Prism title", nodes[g.id]?.name === "Data 1", nodes[g.id]?.name ?? "no node");
  }
  // Recompute after a data edit: the fit must move — the line is Titer's
  // live recomputation from the table, not Prism's baked derived values.
  await startR(fileURLToPath(new URL("../node_modules/webr/dist/", import.meta.url)));
  const edited = { ...table.data, rows: table.data.rows.map((r) => [...r]) };
  edited.rows[5]![2] = "20"; // last pair (6,13) -> (6,20)
  const out = await runAnalysis("linear-regression", edited, { y: "Y", forceOrigin: false });
  if ("error" in out) throw new Error(out.error);
  const slope = out.stats.find((s) => s.label === "Slope")?.value;
  check(
    "R7 editing the data moves the fit",
    slope !== undefined && slope !== null && Math.abs(slope - 2.086) > 0.5,
    `slope=${slope}`,
  );
  // Saved project reopening: the graph and its link survive a
  // serialize/parse round-trip with no error issues.
  const parsed = parseProjectFile(JSON.parse(serializeProjectFile(fx590Converted.project)));
  if ("error" in parsed) throw new Error(parsed.error);
  check(
    "R7 round-trip has no error issues",
    parsed.issues.filter((i) => i.severity === "error").length === 0,
    parsed.issues.map((i) => i.message).join(" | "),
  );
  const reopened = Object.values(parsed.project.nodes).find((n) => n.type === "graph");
  check(
    "R7 graph survives reopening with its link",
    (reopened as { graphOptions?: { regAnalysisId?: string } } | undefined)?.graphOptions?.regAnalysisId ===
      analysis.id,
    JSON.stringify((reopened as { graphOptions?: unknown } | undefined)?.graphOptions ?? "no graph"),
  );
}
// The same rule, pinned synthetically: a fitted-line dataset only
// resolves to an imported analysis. With no analysis for the Y dataset
// the graph is not proposed (with the fitted-line reason, not the
// misleading missing-source one); a line-only graph has no source data
// at all; and a non-line dataset outside any table is still a missing
// source.
const neg590Tables: FxTable[] = [
  {
    sheet: uid(401),
    table: uid(411),
    name: "No analysis XY",
    format: "xy",
    dataFormat: "y_single",
    datasets: [{ uid: uid(412), format: "y_single", title: "A", subs: 1 }],
    x: { uid: uid(413), title: "X" },
    rows: [
      ["0", "1"],
      ["1", "2"],
    ],
  },
];
const neg590LineUid = uid(414);
const neg590OrphanUid = uid(415);
const neg590NoSymUid = uid(416);
const neg590Graphs: FxGraph[] = [
  { uid: uid(420), title: "Line without analysis graph", inputs: [uid(412), neg590LineUid] },
  { uid: uid(421), title: "Line only graph", inputs: [neg590LineUid] },
  { uid: uid(422), title: "Orphan dataset graph", inputs: [neg590OrphanUid] },
  // Sweep 173: a raw line-only series (DS_ATTR_NO_SYM, no DS_ATTR_LINE,
  // no proved owning analysis) must not be treated as a fitted line.
  { uid: uid(423), title: "No-sym orphan graph", inputs: [uid(412), neg590NoSymUid] },
];
const neg590Bytes = await buildFxZip(neg590Tables, neg590Graphs, [], [
  { uid: neg590LineUid, format: "y_single", attributes: ["DS_ATTR_Y", "DS_ATTR_LINE", "DS_ATTR_NO_SYM"] },
  { uid: neg590OrphanUid, format: "y_single", attributes: ["DS_ATTR_Y"] },
  { uid: neg590NoSymUid, format: "y_single", attributes: ["DS_ATTR_Y", "DS_ATTR_NO_SYM"] },
]);
const neg590Converted = await convertPrism(neg590Bytes, "regen-590-negative.prism");
const neg590Plans = await planGraphRegeneration(await JSZip.loadAsync(neg590Bytes), neg590Converted);
const neg590ByTitle = (title: string) => neg590Plans.find((p) => p.prismTitle === title)!;
{
  const p = neg590ByTitle("Line without analysis graph");
  check(
    "R7 a fitted line with no imported analysis is not proposed",
    !p.reconstructible && (p.reason ?? "").includes("wasn't imported"),
    p.reason ?? "reconstructible",
  );
}
{
  const p = neg590ByTitle("Line only graph");
  check(
    "R7 a line-only graph has no source data",
    !p.reconstructible && (p.reason ?? "").includes("only a fitted line"),
    p.reason ?? "reconstructible",
  );
}
{
  const p = neg590ByTitle("Orphan dataset graph");
  check(
    "R7 a non-line dataset outside any table is still a missing source",
    !p.reconstructible && (p.reason ?? "").includes("Source table not imported"),
    p.reason ?? "reconstructible",
  );
}
{
  const p = neg590ByTitle("No-sym orphan graph");
  check(
    "sweep173 DS_ATTR_NO_SYM alone is not a fitted line (raw series not dropped)",
    !p.reconstructible && (p.reason ?? "").includes("Source table not imported"),
    p.reason ?? "reconstructible",
  );
}

// ── R7 follow-up (TITER-590): two fits on the same source Y ────────────
// Two Simple Linear Regression analyses fit the SAME Y dataset — one
// unconstrained, one forced through the origin. Each analysis owns its
// derived line dataset through its "Line" result sheet, so the graph
// that plots a line must receive the fit its line actually references,
// not whichever fit the shared dataset-to-analysis map happens to hold
// (the last writer). Before the fix both graphs linked the forced-origin
// fit; after it each graph links its own line's analysis, and a graph
// plotting both lines is reported as unsupported instead of silently
// drawing one of them.
const twoFitY = uid(501);
const twoFitX = uid(502);
const twoFitLineA = uid(503);
const twoFitLineB = uid(504);
// Round 2: a fitted-line dataset with NO owner metadata — no "Line"
// result sheet names it, so the importer records no proved owner for
// it. A graph mixing it with a resolved line must be declined, not
// drawn with only the resolved line.
const twoFitLineC = uid(505);
const twoFitTables: FxTable[] = [
  {
    sheet: uid(511), table: uid(512), name: "Two fits XY", format: "xy", dataFormat: "y_single",
    datasets: [{ uid: twoFitY, format: "y_single", title: "Y", subs: 1 }],
    x: { uid: twoFitX, title: "X" },
    rows: [["0", "1"], ["1", "3"], ["2", "5"], ["3", "7"]],
  },
];
const twoFitGraphs: FxGraph[] = [
  { uid: uid(520), title: "Unconstrained fit graph", inputs: [twoFitY, twoFitLineA] },
  { uid: uid(521), title: "Forced-origin fit graph", inputs: [twoFitY, twoFitLineB] },
  { uid: uid(522), title: "Both fits graph", inputs: [twoFitY, twoFitLineA, twoFitLineB] },
  { uid: uid(523), title: "Mixed known/unresolved lines graph", inputs: [twoFitY, twoFitLineA, twoFitLineC] },
];
const twoFitAnalyses: FxAnalysis[] = [
  {
    uid: uid(530), title: "SLR unconstrained", sheetUid: uid(511),
    datasets: [{ uid: twoFitY, title: "Y" }], equation: "",
    analysisClass: "SIMPLE_LINEAR_REGRESSION",
    lineResults: [{ resultUid: uid(531), dataSheetUid: uid(532), lineUid: twoFitLineA }],
  },
  {
    uid: uid(533), title: "SLR forced origin", sheetUid: uid(511),
    datasets: [{ uid: twoFitY, title: "Y" }], equation: "",
    analysisClass: "SIMPLE_LINEAR_REGRESSION", forceOrigin: true,
    lineResults: [{ resultUid: uid(534), dataSheetUid: uid(535), lineUid: twoFitLineB }],
  },
];
const twoFitBytes = await buildFxZip(twoFitTables, twoFitGraphs, twoFitAnalyses, [
  { uid: twoFitLineA, format: "y_single", attributes: ["DS_ATTR_Y", "DS_ATTR_LINE", "DS_ATTR_NO_SYM"] },
  { uid: twoFitLineB, format: "y_single", attributes: ["DS_ATTR_Y", "DS_ATTR_LINE", "DS_ATTR_NO_SYM"] },
  // No lineResults entry names twoFitLineC in either analysis, so the
  // importer records no proved owner for it.
  { uid: twoFitLineC, format: "y_single", attributes: ["DS_ATTR_Y", "DS_ATTR_LINE", "DS_ATTR_NO_SYM"] },
]);
const twoFitConverted = await convertPrism(twoFitBytes, "regen-590-two-fits.prism");
const twoFitPlans = await planGraphRegeneration(await JSZip.loadAsync(twoFitBytes), twoFitConverted);
const twoFitByTitle = (title: string) => twoFitPlans.find((p) => p.prismTitle === title)!;
const twoFitNodes = Object.values(twoFitConverted.project.nodes).filter((n) => n.type === "analysis");
const twoFitUnconstrained = twoFitNodes.find(
  (n) => (n as { analysisParams?: { forceOrigin?: boolean } }).analysisParams?.forceOrigin !== true,
);
const twoFitForced = twoFitNodes.find(
  (n) => (n as { analysisParams?: { forceOrigin?: boolean } }).analysisParams?.forceOrigin === true,
);
check("R7 two fits import as two analyses", twoFitNodes.length === 2, `${twoFitNodes.length} analyses`);
{
  const p = twoFitByTitle("Unconstrained fit graph");
  check(
    "R7 two fits: the unconstrained line links the unconstrained fit",
    p.reconstructible && p.linkedAnalysisId === twoFitUnconstrained?.id,
    `${p.graphType} link=${p.linkedAnalysisId ?? "none"} ${p.reason ?? ""}`,
  );
}
{
  const p = twoFitByTitle("Forced-origin fit graph");
  check(
    "R7 two fits: the forced-origin line links the forced-origin fit",
    p.reconstructible && p.linkedAnalysisId === twoFitForced?.id,
    `${p.graphType} link=${p.linkedAnalysisId ?? "none"} ${p.reason ?? ""}`,
  );
}
{
  const p = twoFitByTitle("Both fits graph");
  check(
    "R7 two fits: a graph plotting both lines is not proposed",
    !p.reconstructible && (p.reason ?? "").includes("more than one analysis"),
    p.reason ?? "reconstructible",
  );
}
{
  const p = twoFitByTitle("Mixed known/unresolved lines graph");
  check(
    "R7 two fits: a graph mixing a resolved line with an unresolved line is not proposed",
    !p.reconstructible && (p.reason ?? "").includes("can't be proved"),
    p.reason ?? "reconstructible",
  );
}
// ── R7 follow-up round 3 (TITER-590): several unresolved lines ─────────
// Only ONE fit (the unconstrained SLR) is imported on the raw Y dataset,
// and the graph plots raw Y plus line B and line C — neither line has a
// proved owner (line B's forced-origin analysis isn't in the file; line C
// is owned by no analysis at all). The raw-dataset fallback must not
// substitute the single imported fit for both lines: neither line refers
// to it, and the two lines could belong to two different fits. Before
// the fix the plan was reconstructible, linked to the unconstrained fit;
// after it the graph is declined as unsupported.
const oneFitGraphs: FxGraph[] = [
  { uid: uid(524), title: "Two unresolved lines graph", inputs: [twoFitY, twoFitLineB, twoFitLineC] },
];
const oneFitBytes = await buildFxZip(twoFitTables, oneFitGraphs, [twoFitAnalyses[0]], [
  { uid: twoFitLineA, format: "y_single", attributes: ["DS_ATTR_Y", "DS_ATTR_LINE", "DS_ATTR_NO_SYM"] },
  { uid: twoFitLineB, format: "y_single", attributes: ["DS_ATTR_Y", "DS_ATTR_LINE", "DS_ATTR_NO_SYM"] },
  { uid: twoFitLineC, format: "y_single", attributes: ["DS_ATTR_Y", "DS_ATTR_LINE", "DS_ATTR_NO_SYM"] },
]);
const oneFitConverted = await convertPrism(oneFitBytes, "regen-590-one-fit.prism");
const oneFitPlans = await planGraphRegeneration(await JSZip.loadAsync(oneFitBytes), oneFitConverted);
{
  const p = oneFitPlans.find((x) => x.prismTitle === "Two unresolved lines graph")!;
  check(
    "R7 two fits: a graph plotting several unresolved lines is not proposed",
    !p.reconstructible && (p.reason ?? "").includes("more than one fitted line"),
    p.reason ?? "reconstructible",
  );
}

// ── R8 (seq 962): layout reconstruction from the real capture ──────────
{
  const bytes = readFileSync(
    fileURLToPath(new URL("../qa/prism-11/seq701/seq701-layout-linked-table.prism", import.meta.url)),
  );
  const converted = await convertPrism(new Uint8Array(bytes), "seq701-layout-linked-table.prism");
  const plans = await planGraphRegeneration(await JSZip.loadAsync(bytes), converted);
  const inLayout = plans.filter((p) => (p.layouts ?? []).some((l) => l.title === "Layout 1"));
  check(
    "R8 layout membership annotated from linkedGraphSheets",
    inLayout.length === 2 && inLayout.every((p) => p.layouts![0].graphProposalIds.length === 2),
    `${inLayout.map((p) => p.prismTitle).join(" | ")}`,
  );
  const nodes: Record<string, ProjectNode> = { ...converted.project.nodes };
  let seq = 0;
  const renames: [string, string][] = [];
  const report = applyRegenDecisions(
    plans,
    plans.map((p) => ({ proposalId: p.proposalId, action: p.reconstructible ? "confirm" : "skip" }) as RegenDecision),
    {
      getState: () => ({ nodes }),
      createGraph: (parentId, graphType) => {
        const id = `r8-graph-${++seq}`;
        nodes[id] = { id, type: "graph", name: "Graph", parentId, graphType };
        return id;
      },
      createFigure: (graphIds) => {
        const id = `r8-figure-${++seq}`;
        nodes[id] = { id, type: "figure", name: "Figure", parentId: null };
        (nodes[id] as { panels?: unknown }).panels = graphIds;
        return id;
      },
      renameNode: (id, name) => {
        renames.push([id, name]);
        if (nodes[id]) nodes[id].name = name;
      },
    },
  );
  check(
    "R8 layout rebuilt as a figure over the created graphs",
    report.figures.length === 1 &&
      report.figures[0].name === "Layout 1" &&
      report.figures[0].graphIds.length === 2 &&
      nodes[report.figures[0].figureId]?.name === "Layout 1",
    JSON.stringify(report.figures),
  );
  // Lane A: the layout's estimation plot rebuilds too, so the figure
  // is complete and no left-out warning fires.
  check(
    "R8 full layout rebuild warns about nothing left out",
    !report.warnings.some((w) => w.includes("Layout 1")),
    report.warnings.join(" | ") || "no warnings",
  );
  // Skipping the estimation plot makes it partial again, named.
  const nodesSkip: Record<string, ProjectNode> = { ...converted.project.nodes };
  const skipReport = applyRegenDecisions(
    plans,
    plans.map(
      (p) =>
        ({
          proposalId: p.proposalId,
          action: p.prismTitle.startsWith("Estimation Plot") ? "skip" : "confirm",
        }) as RegenDecision,
    ),
    {
      getState: () => ({ nodes: nodesSkip }),
      createGraph: (parentId, graphType) => {
        const id = `r8s-graph-${++seq}`;
        nodesSkip[id] = { id, type: "graph", name: "Graph", parentId, graphType };
        return id;
      },
      createFigure: () => {
        const id = `r8s-figure-${++seq}`;
        nodesSkip[id] = { id, type: "figure", name: "Figure", parentId: null };
        return id;
      },
      renameNode: () => {},
    },
  );
  check(
    "R8 partial layout rebuild names the graph left out",
    skipReport.warnings.some((w) => w.includes("Layout 1") && w.includes("Estimation Plot")),
    skipReport.warnings.join(" | ") || "no warnings",
  );
  // A surface that cannot create figures names the layout, never drops it.
  const nodes2: Record<string, ProjectNode> = { ...converted.project.nodes };
  const report2 = applyRegenDecisions(
    plans,
    plans.map((p) => ({ proposalId: p.proposalId, action: p.reconstructible ? "confirm" : "skip" }) as RegenDecision),
    {
      getState: () => ({ nodes: nodes2 }),
      createGraph: (parentId, graphType) => {
        const id = `r8b-graph-${++seq}`;
        nodes2[id] = { id, type: "graph", name: "Graph", parentId, graphType };
        return id;
      },
      renameNode: () => {},
    },
  );
  check(
    "R8 no-createFigure surface warns instead of silently dropping the layout",
    report2.figures.length === 0 && report2.warnings.some((w) => w.includes("Layout 1") && w.includes("not rebuilt")),
    report2.warnings.join(" | ") || "no warnings",
  );
  // MCP list exposes layout membership through the tool entry path.
  setRegenPlans("project-1", plans);
  const out = executeListRegenerableGraphs(mcpJob("list-regenerable-graphs", {}), mcpDeps().deps);
  const proposals = (out.result as { proposals: { layouts?: { title: string }[] }[] }).proposals;
  check(
    "R8 MCP list exposes layout membership",
    proposals.some((p) => (p.layouts ?? []).some((l) => l.title === "Layout 1")),
    JSON.stringify(proposals.map((p) => p.layouts ?? null)),
  );
  clearRegenPlans();
}

// ── R9 (seq962/963 matrix): graph regeneration coverage over every
// synthetic Prism 11.2 capture — pinned counts, so a planner change
// that silently stops rebuilding a family fails by number. Lane D:
// the 5 ROC-curve result graphs rebuild as roc-curve (9/27 -> 14/27,
// pinned by R10 below). Lane A: the remaining 13 — estimation plots,
// MLR actual-vs-predicted / residual / parameter covariance,
// correlation Pearson r / XY data, survival proportions, and the
// two-fit profile XY graphs — rebuild too (14/27 -> 27/27, pinned
// by R11 below). Sweep 170: the graph and
// layout totals are counted from each specimen's document.json, not
// from the plans — a planner that stopped listing a graph or a
// layout would otherwise shrink both sides of the comparison.
{
  let total = 0;
  let rebuildable = 0;
  let layouts = 0;
  let graphsIn = 0;
  let layoutsIn = 0;
  for (const dir of ["../qa/prism-11/seq701", "../qa/prism-11/seq963"]) {
    const abs = fileURLToPath(new URL(dir + "/", import.meta.url));
    for (const f of readdirSync(abs).filter((x) => x.endsWith(".prism")).sort()) {
      const bytes = new Uint8Array(readFileSync(`${abs}${f}`));
      const conv = await convertPrism(bytes, f);
      const zip = await JSZip.loadAsync(bytes);
      const doc = JSON.parse(await zip.file("document.json")!.async("string"));
      graphsIn += Array.isArray(doc.sheets?.graphs) ? doc.sheets.graphs.length : 0;
      layoutsIn += Array.isArray(doc.sheets?.layouts) ? doc.sheets.layouts.length : 0;
      const plans = await planGraphRegeneration(zip, conv);
      total += plans.length;
      rebuildable += plans.filter((p) => p.reconstructible).length;
      layouts += new Set(plans.flatMap((p) => (p.layouts ?? []).map((l) => l.layoutUid))).size;
      for (const p of plans) {
        if (!p.reconstructible && !p.reason) throw new Error(`${f}: declined graph “${p.prismTitle}” has no reason`);
      }
    }
  }
  check(
    "R9 specimen graph-regeneration matrix counts (totals from document.json)",
    graphsIn === 27 && layoutsIn === 1 && total === graphsIn && rebuildable === 27 && layouts === layoutsIn,
    `${rebuildable}/${total} graphs rebuildable of ${graphsIn} in document.json, ${layouts}/${layoutsIn} layout(s) across seq701+seq963 captures`,
  );
}

// ── R10 (Lane D): ROC-curve graph regeneration from the real captures.
// Prism's auto ROC graph plots the analysis's "ROC curve" result
// dataset; the planner resolves it to the imported ROC analysis +
// truth/score table and proposes Titer's roc-curve graph, linked.
{
  for (const f of [
    "seq963-roc-default.prism",
    "seq963-roc-swapped-fraction.prism",
    "seq963b-roc-wilson.prism",
    "seq963b-roc-grouped.prism",
    "seq963b-descriptive-percentile75-ci90.prism",
  ]) {
    const bytes = readFileSync(fileURLToPath(new URL(`../qa/prism-11/seq963/${f}`, import.meta.url)));
    const converted = await convertPrism(new Uint8Array(bytes), f);
    const plans = await planGraphRegeneration(await JSZip.loadAsync(bytes), converted);
    const roc = plans.find((p) => p.prismTitle.startsWith("ROC curve"));
    check(
      `R10 ${f} ROC graph rebuildable as roc-curve`,
      !!roc && roc.reconstructible && roc.graphType === "roc-curve" && roc.error === "none",
      JSON.stringify(roc),
    );
    const table = roc?.sourceTableId ? converted.project.nodes[roc.sourceTableId] : undefined;
    const analysis = roc?.linkedAnalysisId ? converted.project.nodes[roc.linkedAnalysisId] : undefined;
    check(
      `R10 ${f} source is the truth/score table, link is the ROC analysis`,
      !!table && table.type === "table" && !!analysis && analysis.type === "analysis" &&
        analysis.parentId === table.id,
      `${table?.name} / ${analysis?.name}`,
    );
    // Confirming creates the graph through applyRegenDecisions.
    const nodes: Record<string, ProjectNode> = { ...converted.project.nodes };
    let seq = 0;
    const report = applyRegenDecisions(
      plans,
      plans.map((p) => ({ proposalId: p.proposalId, action: p.reconstructible ? "confirm" : "skip" }) as RegenDecision),
      {
        getState: () => ({ nodes }),
        createGraph: (parentId, graphType, graphOptions) => {
          const id = `r10-graph-${++seq}`;
          nodes[id] = { id, type: "graph", name: "Graph", parentId, graphType, graphOptions };
          return id;
        },
        renameNode: (id, name) => { if (nodes[id]) nodes[id].name = name; },
      },
    );
    const created = report.created.find((c) => c.graphType === "roc-curve");
    check(
      `R10 ${f} confirm creates roc-curve graph linked to the analysis`,
      !!created && nodes[created.graphId]?.parentId === table?.id &&
        nodes[created.graphId]?.graphOptions?.regAnalysisId === analysis?.id,
      JSON.stringify(report.created),
    );
  }
}

// Sweep 170 pins: malformed
// layouts/linkedGraphSheets never crash the planner; a layout with
// zero regenerated graphs warns by name (graph titles from
// sheetAttributesMap, never prism:<uid>); layout copy says "can
// rebuild … when its graphs regenerate", not "rebuilds each".
{
  const bytes = readFileSync(
    fileURLToPath(new URL("../qa/prism-11/seq701/seq701-layout-linked-table.prism", import.meta.url)),
  );
  const converted = await convertPrism(new Uint8Array(bytes), "seq701-layout-linked-table.prism");
  const plans = await planGraphRegeneration(await JSZip.loadAsync(bytes), converted);

  const mutateZip170 = async (fn: (z: JSZip, doc: any) => void | Promise<void>) => {
    const z = await JSZip.loadAsync(bytes);
    const doc = JSON.parse(await z.file("document.json")!.async("string"));
    await fn(z, doc);
    z.file("document.json", JSON.stringify(doc));
    return JSZip.loadAsync(await z.generateAsync({ type: "uint8array" }));
  };
  // layouts as a string, not a list.
  const badLayouts = await planGraphRegeneration(
    await mutateZip170((_z, doc) => { doc.sheets.layouts = "Layout 1"; }),
    converted,
  );
  check("S170e non-array sheets.layouts does not crash planner",
    badLayouts.length === plans.length && badLayouts.every((p) => !p.layouts?.length),
    `${badLayouts.length} plans`);
  // linkedGraphSheets as an object, not a list.
  const badLinked = await planGraphRegeneration(
    await mutateZip170(async (z, doc) => {
      const layoutUid = doc.sheets.layouts[0];
      const sheet = JSON.parse(await z.file(`layouts/${layoutUid}/sheet.json`)!.async("string"));
      sheet.linkedGraphSheets = { first: sheet.linkedGraphSheets[0] };
      z.file(`layouts/${layoutUid}/sheet.json`, JSON.stringify(sheet));
    }),
    converted,
  );
  // Sweep 171: the layout now lists as an unreconstructible row
  // naming it instead of vanishing (its linked graphs read as none).
  check("S170f non-array linkedGraphSheets does not crash planner",
    badLinked.length === plans.length + 1 &&
      badLinked.some((p) => !p.reconstructible && p.reason?.includes("Layout 1")),
    `${badLinked.length} plans`);

  // Skip everything: the layout rebuilds nothing and must warn by
  // name instead of vanishing.
  const nodes170: Record<string, ProjectNode> = { ...converted.project.nodes };
  const skipReport = applyRegenDecisions(
    plans,
    plans.map((p) => ({ proposalId: p.proposalId, action: "skip" }) as RegenDecision),
    {
      getState: () => ({ nodes: nodes170 }),
      createGraph: () => { throw new Error("no graph should be created"); },
      createFigure: () => { throw new Error("no figure should be created"); },
      renameNode: () => {},
    },
  );
  check("S170g zero-graph layout warns by name, no prism:<uid>",
    skipReport.figures.length === 0 &&
      skipReport.warnings.some(
        (w) => w.includes("Layout 1") && w.includes("not rebuilt") && w.includes("none of its graphs") && !w.includes("prism:"),
      ),
    skipReport.warnings.join(" | ") || "no warnings");

  // A linked graph with no plan is named from sheetAttributesMap
  // (graphTitles), never by its prism:<uid>.
  const ghostPlans = structuredClone(plans);
  for (const p of ghostPlans)
    for (const l of p.layouts ?? []) {
      l.graphProposalIds.push("prism:GHOST170");
      l.graphTitles = { ...(l.graphTitles ?? {}), "prism:GHOST170": "Ghost Graph" };
    }
  const ghostNodes: Record<string, ProjectNode> = { ...converted.project.nodes };
  let ghostSeq = 0;
  const ghostReport = applyRegenDecisions(
    ghostPlans,
    ghostPlans.map((p) => ({ proposalId: p.proposalId, action: p.reconstructible ? "confirm" : "skip" }) as RegenDecision),
    {
      getState: () => ({ nodes: ghostNodes }),
      createGraph: (parentId, graphType) => {
        const id = `s170-graph-${++ghostSeq}`;
        ghostNodes[id] = { id, type: "graph", name: "Graph", parentId, graphType };
        return id;
      },
      createFigure: (graphIds) => {
        const id = `s170-figure-${++ghostSeq}`;
        ghostNodes[id] = { id, type: "figure", name: "Figure", parentId: null };
        (ghostNodes[id] as { panels?: unknown }).panels = graphIds;
        return id;
      },
      renameNode: (id, name) => { if (ghostNodes[id]) ghostNodes[id].name = name; },
    },
  );
  check("S170h unplanned linked graph named from sheetAttributesMap",
    ghostReport.warnings.some((w) => w.includes("Ghost Graph")) &&
      !ghostReport.warnings.some((w) => w.includes("prism:GHOST170")),
    ghostReport.warnings.join(" | ") || "no warnings");

  // Sweep 171: malformed inputDataSets ({}) declines, never crashes.
  const badInputs = await planGraphRegeneration(
    await mutateZip170(async (z, doc) => {
      for (const graphUid of doc.sheets.graphs) {
        const sheet = JSON.parse(await z.file(`graphs/${graphUid}/sheet.json`)!.async("string"));
        sheet.inputDataSets = {};
        z.file(`graphs/${graphUid}/sheet.json`, JSON.stringify(sheet));
      }
    }),
    converted,
  );
  check("S171a non-array inputDataSets declines, no crash",
    badInputs.length > 0 && badInputs.every((p) => !p.reconstructible && !!p.reason),
    JSON.stringify(badInputs.map((p) => p.reason)));

  // Sweep 171: a layout linking only an unplanned graph is listed
  // and warns by name instead of vanishing silently.
  const ghostLayoutPlans = await planGraphRegeneration(
    await mutateZip170(async (z, doc) => {
      const layoutUid = doc.sheets.layouts[0];
      const sheet = JSON.parse(await z.file(`layouts/${layoutUid}/sheet.json`)!.async("string"));
      sheet.linkedGraphSheets = ["GHOST171"];
      z.file(`layouts/${layoutUid}/sheet.json`, JSON.stringify(sheet));
    }),
    converted,
  );
  const ghostLayoutNodes: Record<string, ProjectNode> = { ...converted.project.nodes };
  const ghostLayoutReport = applyRegenDecisions(
    ghostLayoutPlans,
    ghostLayoutPlans.map((p) => ({ proposalId: p.proposalId, action: "skip" }) as RegenDecision),
    {
      getState: () => ({ nodes: ghostLayoutNodes }),
      createGraph: () => { throw new Error("no graph should be created"); },
      createFigure: () => { throw new Error("no figure should be created"); },
      renameNode: () => {},
    },
  );
  check("S171b layout linked only to unplanned graph warns by name",
    ghostLayoutPlans.some((p) => !p.reconstructible && p.reason?.includes("Layout 1")) &&
      ghostLayoutReport.warnings.some((w) => w.includes("Layout 1") && w.includes("not rebuilt")),
    ghostLayoutReport.warnings.join(" | ") || "no warnings");

  const layoutCopy = formatReport({
    ...converted.report,
    layoutsNotTransferred: 2,
    layoutNamesNotTransferred: undefined,
  });
  check("S170i layout copy is conditional, not a rebuild promise",
    layoutCopy.includes("can rebuild each as a figure when its graphs regenerate") &&
      !layoutCopy.includes("rebuilds each"),
    layoutCopy.split("\n").find((l) => l.startsWith("Layouts")) ?? layoutCopy);
}

// Sweep 171 pin: a graph mixing an ROC result dataset with a raw
// dataset declines with the ROC-specific reason, not the false
// multi-table one.
{
  const rocBytes171 = readFileSync(
    fileURLToPath(new URL("../qa/prism-11/seq963/seq963-roc-default.prism", import.meta.url)),
  );
  const rocConverted171 = await convertPrism(new Uint8Array(rocBytes171), "seq963-roc-default.prism");
  const z171 = await JSZip.loadAsync(rocBytes171);
  const doc171 = JSON.parse(await z171.file("document.json")!.async("string"));
  const rawUid171 = rocConverted171.prismIndex?.tables[0]?.datasetUids[0];
  for (const graphUid of doc171.sheets.graphs) {
    const sheet = JSON.parse(await z171.file(`graphs/${graphUid}/sheet.json`)!.async("string"));
    if (Array.isArray(sheet.inputDataSets) && rawUid171) {
      sheet.inputDataSets = [...sheet.inputDataSets, rawUid171];
      z171.file(`graphs/${graphUid}/sheet.json`, JSON.stringify(sheet));
    }
  }
  const mixed171 = await planGraphRegeneration(
    await JSZip.loadAsync(await z171.generateAsync({ type: "uint8array" })),
    rocConverted171,
  );
  const mixedRoc171 = mixed171.find((p) => p.prismTitle.startsWith("ROC curve"));
  check("S171c mixed ROC inputs decline with ROC-specific reason",
    !!mixedRoc171 && !mixedRoc171.reconstructible &&
      (mixedRoc171.reason?.includes("ROC curve result") ?? false) &&
      !(mixedRoc171.reason?.includes("more than one table") ?? false),
    mixedRoc171?.reason ?? "no ROC plan");
}

// ── R11 (Lane A): the 13 formerly-declined result graphs rebuild and
// confirm with the right link option on the created graph.
{
  const cases: [string, string, string, string][] = [
    // file, title prefix, graphType, link option ("" = none)
    ["seq701/seq701-ttest-unpaired.prism", "Estimation Plot: Unpaired", "estimation-plot", "ttestAnalysisId"],
    ["seq701/seq701-ttest-paired.prism", "Estimation Plot: Paired", "estimation-plot", "ttestAnalysisId"],
    ["seq701/seq701-multiple-regression.prism", "Actual vs Predicted", "observed-fitted", "mlrAnalysisId"],
    ["seq701/seq701-multiple-regression.prism", "Residual plot", "residuals", "mlrAnalysisId"],
    ["seq701/seq701-multiple-regression.prism", "Parameter covariance", "covariance-heatmap", "mlrAnalysisId"],
    ["seq701/seq701-multiple-regression.prism", "Pearson r", "heatmap", ""],
    ["seq963/seq963-correlation-spearman.prism", "XY data", "xy-scatter", ""],
    ["seq701/seq701-survival-options.prism", "Data 1", "survival", ""],
    ["seq701/seq701-profile-4pl-truncated.prism", "Data 1", "xy-scatter", "regAnalysisId"],
    ["seq701/seq701-profile-exp-decay.prism", "Data 1", "xy-scatter", "regAnalysisId"],
  ];
  for (const [file, prefix, graphType, linkOption] of cases) {
    const bytes = readFileSync(fileURLToPath(new URL(`../qa/prism-11/${file}`, import.meta.url)));
    const converted = await convertPrism(new Uint8Array(bytes), file);
    const plans = await planGraphRegeneration(await JSZip.loadAsync(bytes), converted);
    const plan = plans.find((p) => p.prismTitle.startsWith(prefix));
    check(
      `R11 ${file} “${prefix}” rebuildable as ${graphType}`,
      !!plan && plan.reconstructible && plan.graphType === graphType,
      JSON.stringify(plan),
    );
    const nodes: Record<string, ProjectNode> = { ...converted.project.nodes };
    let seq = 0;
    const report = applyRegenDecisions(
      plans,
      plans.map((p) => ({ proposalId: p.proposalId, action: "confirm" }) as RegenDecision),
      {
        getState: () => ({ nodes }),
        createGraph: (parentId, type, graphOptions) => {
          const id = `r11-graph-${++seq}`;
          nodes[id] = { id, type: "graph", name: "Graph", parentId, graphType: type, graphOptions };
          return id;
        },
        renameNode: (id, name) => { if (nodes[id]) nodes[id].name = name; },
      },
    );
    const created = report.created.find((c) => c.name.startsWith(prefix));
    const opts = (created ? nodes[created.graphId]?.graphOptions : undefined) as
      | Record<string, unknown>
      | undefined;
    check(
      `R11 ${file} “${prefix}” confirm creates ${graphType} with ${linkOption || "no link option"}`,
      !!created &&
        created.graphType === graphType &&
        (linkOption
          ? // Require the primary link itself first: comparing two
            // undefineds passed when the plan lost linkedAnalysisId.
            typeof plan?.linkedAnalysisId === "string" &&
            plan.linkedAnalysisId.length > 0 &&
            opts?.[linkOption] === plan.linkedAnalysisId
          : !opts?.regAnalysisId && !opts?.ttestAnalysisId && !opts?.mlrAnalysisId),
      JSON.stringify(opts),
    );
    if (prefix === "Pearson r")
      check(
        "R11 Pearson r confirm carries the correlation heatmap mode",
        opts?.heatmapCorrelation === "pearson" && opts?.heatmapShowValues === true,
        JSON.stringify(opts),
      );
    if (file.includes("profile"))
      check(
        `R11 ${file} second fit rides in regAnalysisId2`,
        !!plan?.secondLinkedAnalysisId &&
          plan.secondLinkedAnalysisId !== plan.linkedAnalysisId &&
          opts?.regAnalysisId2 === plan.secondLinkedAnalysisId,
        JSON.stringify(opts),
      );
  }
  // Pure builder math: correlation (Pearson/Spearman, ties, constant)
  // and the MLR fitted values behind actual-vs-predicted / residuals.
  const col = (name: string, byRow: (number | null)[]) =>
    ({ name, byRow, values: byRow.filter((v): v is number => v != null), cells: [] }) as never;
  check(
    "R11 correlationOf pearson/spearman/constant",
    correlationOf(col("a", [1, 2, 3, 4]), col("b", [2, 4, 6, 8]), "pearson") === 1 &&
      correlationOf(col("a", [1, 2, 3, 4]), col("b", [8, 6, 4, 2]), "spearman") === -1 &&
      correlationOf(col("a", [1, 1, 1, 1]), col("b", [1, 2, 3, 4]), "pearson") === null,
    "",
  );
  const fitted = fittedLinear(
    [col("Y", [3, 5]), col("X1", [1, 2])] as never,
    { coefficients: [{ term: "Intercept", estimate: 1 }, { term: "X1", estimate: 2 }] } as never,
    { dependent: "Y", predictors: ["X1"] } as never,
  );
  check(
    "R11 fittedLinear is the linear predictor",
    JSON.stringify(fitted) ===
      JSON.stringify([
        { observed: 3, fitted: 3, row: 1 },
        { observed: 5, fitted: 5, row: 2 },
      ]),
    JSON.stringify(fitted),
  );
}


// ── CodeRabbit #560 remainder pins (2.22.0): overflow-safe Pearson,
// MLR default dependent, MV residual modes, ROC-kind confirmation
// guard, duplicate second-fit owner, correlation sets preservation.
{
  const col = (name: string, byRow: (number | null)[]) =>
    ({ name, byRow, values: byRow.filter((v): v is number => v != null), cells: [] }) as never;
  const big = [1e80, 2e80, 3e80, 4e80];
  check(
    "CR560 Pearson at 1e80 scale is 1, not overflow 0",
    correlationOf(col("a", big), col("b", big.map((v) => v * 2)), "pearson") === 1,
    "",
  );
  const fittedDefault = fittedLinear(
    [col("Y", [3, 5]), col("X1", [1, 2])] as never,
    { coefficients: [{ term: "Intercept", estimate: 1 }, { term: "X1", estimate: 2 }] } as never,
    undefined,
  );
  check(
    "CR560 fittedLinear resolves the runner's default dependent",
    JSON.stringify(fittedDefault) ===
      JSON.stringify([
        { observed: 3, fitted: 3, row: 1 },
        { observed: 5, fitted: 5, row: 2 },
      ]),
    JSON.stringify(fittedDefault),
  );
  const mlrCols = [col("Y", [1, 4, 9]), col("X1", [1, 2, 3])] as never;
  const mlrOutcome = { coefficients: [{ term: "Intercept", estimate: 0 }, { term: "X1", estimate: 2 }] } as never;
  const mlrParams = { dependent: "Y", predictors: ["X1"] } as never;
  const paint = new Proxy({}, { get: () => () => "#000" }) as never;
  const traceOf = (mode: string) => {
    const fig = { data: [] as unknown[], layout: {} } as never;
    addMlrResiduals(fig, mlrCols, mlrOutcome, mlrParams, paint, { residualsAs: mode } as never);
    return (fig as { data: { x?: number[]; y?: number[] }[] }).data;
  };
  check(
    "CR560 MLR residuals honor homoscedasticity + row modes",
    JSON.stringify(traceOf("homoscedasticity")[0]?.y) === JSON.stringify([1, 0, 3]) &&
      JSON.stringify(traceOf("row")[0]?.x) === JSON.stringify([1, 2, 3]) &&
      traceOf("qq").length === 2,
    JSON.stringify(traceOf("row")),
  );
  // Confirmation guards over a synthetic project.
  const nodes: Record<string, ProjectNode> = {
    tbl: {
      id: "tbl", type: "table", name: "Data", parentId: null, tableType: "xy",
      data: { columns: ["Title", "A", "B", "C"], rows: [] },
    } as ProjectNode,
    roc: { id: "roc", type: "analysis", name: "ROC", parentId: "tbl", analysisType: "roc-curve" } as ProjectNode,
    fitA: { id: "fitA", type: "analysis", name: "Fit A", parentId: "tbl", analysisType: "nonlinear-regression" } as ProjectNode,
    fitB: { id: "fitB", type: "analysis", name: "Fit B", parentId: "tbl", analysisType: "nonlinear-regression" } as ProjectNode,
    tbl2: {
      id: "tbl2", type: "table", name: "Vars", parentId: null, tableType: "multiple",
      data: { columns: ["Title", "A", "B", "C"], rows: [] },
    } as ProjectNode,
    corr: {
      id: "corr", type: "analysis", name: "Corr", parentId: "tbl2", analysisType: "correlation",
      analysisParams: { sets: ["B", "C"] },
    } as ProjectNode,
  };
  const depsFor = (created: { graphType: string; options: Record<string, unknown> }[]) => ({
    getState: () => ({ nodes }),
    createGraph: (parentId: string, graphType: GraphType, options?: unknown) => {
      const id = `cr560-graph-${created.length + 1}`;
      created.push({ graphType, options: options as Record<string, unknown> });
      nodes[id] = { id, type: "graph", name: "Graph", parentId, graphType, graphOptions: options as never };
      return id;
    },
    renameNode: (id: string, name: string) => { if (nodes[id]) nodes[id].name = name; },
  });
  const plan = (over: Partial<GraphPlan>): GraphPlan =>
    ({
      proposalId: "cr560", prismTitle: "G", sourceTableId: "tbl", sourceTableName: "Data",
      graphType: "xy-scatter", error: "none", origin: "sidecar", reconstructible: true, ...over,
    }) as GraphPlan;
  let threw = "";
  try {
    applyRegenDecisions(
      [plan({ linkedAnalysisId: "roc" })],
      [{ proposalId: "cr560", action: "confirm" }],
      depsFor([]),
    );
  } catch (err) {
    threw = err instanceof Error ? err.message : String(err);
  }
  check("CR560 ROC analysis refused on xy-scatter at confirmation", threw.includes("cannot be linked"), threw);
  const dupCreated: { graphType: string; options: Record<string, unknown> }[] = [];
  applyRegenDecisions(
    [plan({ linkedAnalysisId: "fitA", secondLinkedAnalysisId: "fitB" })],
    [{ proposalId: "cr560", action: "confirm", overrides: { linkedAnalysisId: "fitB" } }],
    depsFor(dupCreated),
  );
  check(
    "CR560 duplicate second-fit owner dropped",
    dupCreated[0]?.options.regAnalysisId === "fitB" && dupCreated[0]?.options.regAnalysisId2 === undefined,
    JSON.stringify(dupCreated[0]?.options),
  );
  const corrCreated: { graphType: string; options: Record<string, unknown> }[] = [];
  applyRegenDecisions(
    [plan({ graphType: "heatmap", sourceTableId: "tbl2", linkedAnalysisId: "corr", linkOption: "none", extraOptions: { heatmapCorrelation: "pearson" } })],
    [{ proposalId: "cr560", action: "confirm" }],
    depsFor(corrCreated),
  );
  check(
    "CR560 correlation sets preserved on regenerated heatmap",
    JSON.stringify(corrCreated[0]?.options.sets) === JSON.stringify(["B", "C"]),
    JSON.stringify(corrCreated[0]?.options),
  );
}
// Sweep 173 A16: overriding the graph type of a two-curve profile
// plan must refuse, not silently drop the second fitted curve.
{
  const bytes = readFileSync(
    fileURLToPath(new URL("../qa/prism-11/seq701/seq701-profile-4pl-truncated.prism", import.meta.url)),
  );
  const converted = await convertPrism(new Uint8Array(bytes), "seq701-profile-4pl-truncated.prism");
  const plans = await planGraphRegeneration(await JSZip.loadAsync(bytes), converted);
  const plan = plans.find((p) => p.secondLinkedAnalysisId);
  check("sweep173 profile plan carries a second curve", !!plan, JSON.stringify(plans.map((p) => p.prismTitle)));
  if (plan) {
    let threw = "";
    try {
      applyRegenDecisions(
        plans,
        plans.map((p) => ({
          proposalId: p.proposalId,
          action: p.proposalId === plan.proposalId ? ("confirm" as const) : ("skip" as const),
          ...(p.proposalId === plan.proposalId
            ? { overrides: { graphType: "logistic-curve" as const } }
            : {}),
        })),
        {
          getState: () => ({ nodes: converted.project.nodes }),
          createGraph: () => "sweep173-graph",
          renameNode: () => {},
        },
      );
    } catch (err) {
      threw = err instanceof Error ? err.message : String(err);
    }
    check(
      "sweep173 second curve graph-type override refuses instead of dropping it",
      threw.includes("second fitted curve") || threw.includes("cannot be linked"),
      threw || "did not throw",
    );
  }
}

// ── Sweep 174 pins: 1e308 Pearson, default-dependent with a leading
// text column, stale sets on linked-analysis replace.
{
  const col = (name: string, byRow: (number | null)[]) =>
    ({ name, byRow, values: byRow.filter((v): v is number => v != null), cells: [] }) as never;
  const huge = [1e308, 1.2e308, 1.4e308, 1.6e308];
  check(
    "S174 Pearson at 1e308 scale is 1, not NaN",
    correlationOf(col("a", huge), col("b", huge.map((v) => v / 2)), "pearson") === 1,
    "",
  );
  const fittedTextFirst = fittedLinear(
    [
      { name: "Group", byRow: [null, null], values: [], cells: ["a", "b"], variableType: "categorical" },
      col("Y", [3, 5]),
      col("X1", [1, 2]),
    ] as never,
    { coefficients: [{ term: "Intercept", estimate: 1 }, { term: "X1", estimate: 2 }] } as never,
    undefined,
  );
  check(
    "S174 fittedLinear default dependent skips leading text column",
    JSON.stringify(fittedTextFirst) ===
      JSON.stringify([
        { observed: 3, fitted: 3, row: 1 },
        { observed: 5, fitted: 5, row: 2 },
      ]),
    JSON.stringify(fittedTextFirst),
  );
  const nodes174: Record<string, ProjectNode> = {
    tbl2: {
      id: "tbl2", type: "table", name: "Vars", parentId: null, tableType: "multiple",
      data: { columns: ["Title", "A", "B", "C"], rows: [] },
    } as ProjectNode,
    corr: {
      id: "corr", type: "analysis", name: "Corr", parentId: "tbl2", analysisType: "correlation",
      analysisParams: { sets: ["B", "C"] },
    } as ProjectNode,
    corrAll: {
      id: "corrAll", type: "analysis", name: "CorrAll", parentId: "tbl2", analysisType: "correlation",
      analysisParams: {},
    } as ProjectNode,
  };
  const created174: { graphType: string; options: Record<string, unknown> }[] = [];
  applyRegenDecisions(
    [{
      proposalId: "s174", prismTitle: "G", sourceTableId: "tbl2", sourceTableName: "Vars",
      graphType: "heatmap", error: "none", origin: "sidecar", reconstructible: true,
      linkedAnalysisId: "corr", linkOption: "none",
      extraOptions: { heatmapCorrelation: "pearson", sets: ["B", "C"] },
    } as never],
    [{ proposalId: "s174", action: "confirm", overrides: { linkedAnalysisId: "corrAll" } }],
    {
      getState: () => ({ nodes: nodes174 }),
      createGraph: (parentId: string, graphType: GraphType, options?: unknown) => {
        const id = `s174-graph-${created174.length + 1}`;
        created174.push({ graphType, options: options as Record<string, unknown> });
        nodes174[id] = { id, type: "graph", name: "Graph", parentId, graphType, graphOptions: options as never };
        return id;
      },
      renameNode: (id: string, name: string) => { if (nodes174[id]) nodes174[id].name = name; },
    },
  );
  check(
    "S174 replacing linked analysis drops stale plan sets",
    created174[0]?.options.sets === undefined,
    JSON.stringify(created174[0]?.options),
  );
}

console.log(`\n${checks - failures}/${checks} checks passed.`);
process.exit(failures ? 1 : 0);
