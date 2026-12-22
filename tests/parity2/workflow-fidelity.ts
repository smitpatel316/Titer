// Lane L8 (parity2/workflow-fidelity) pins — Workflow + file fidelity.
//
// NEW behaviour (FAIL on base, PASS on head): every construct a .prism /
// .pzfx export or import drops is NAMED in the transfer report — each
// graph and figure on export, each graph/layout sheet title on .prism
// import, and the compressed <Template> blob (analyses/graphs/layouts)
// on .pzfx import, which was previously dropped with no warning at all.
//
// REGRESSION pins (PASS on base and head, labelled): unsupported
// analyses were already named on export, the workflow engine already
// fails loudly, and .pzfx tables already round-tripped.
//
// Run standalone: node --import tsx tests/parity2/workflow-fidelity.ts
//
// Merge note (staging/2.2.0): main's seq-289 report shape superseded this
// lane's combined labelled `graphsNotWritten` — graphs/layouts are plain
// name lists split by kind, saved presets their own list, and the labelled
// detail (parent table, saved layout) rides in the warning text. N1/N2/N5
// pin that merged shape; the intent (every dropped construct named) is
// unchanged.

import JSZip from "jszip";
import { writePrism, formatWriteReport } from "../../src/lib/prism-write";
import { writePzfx, formatPzfxWriteReport } from "../../src/lib/pzfx-write";
import { parsePzfx } from "../../src/lib/pzfx";
import { convertPrism, formatReport } from "../../src/lib/prism";
import { buildPrism } from "../../converter/tests/build-prism";
import { toSaveWriteReport, importWarnings } from "../../src/store/mcp-document";
import type { PrismWriteReport } from "../../src/lib/prism-write-report";
import type { ProjectFilePayload } from "../../src/lib/project-file";
import { runWorkflow, type WorkflowHost } from "../../src/workflows";
import type { Workflow } from "../../src/workflows";
import { DEFAULT_GRAPH_OPTIONS } from "../../src/store/types";
import { captureLayoutStyle } from "../../src/lib/saved-layouts";
import { newGraphOptions } from "../../src/views/graphs";

let failures = 0;
function check(name: string, cond: boolean, detail = ""): void {
  if (cond) {
    console.log(`ok   ${name}`);
  } else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

// One table with an (unsupported-in-Prism) analysis and a graph, plus a
// figure at the root: the project whose graphs/figure must be named.
const project: ProjectFilePayload = {
  nodes: {
    t1: {
      id: "t1",
      type: "table",
      name: "Data 1",
      parentId: null,
      tableType: "column",
      data: {
        columns: ["Title", "A", "B"],
        rows: [
          [null, "1", "2"],
          [null, "3", "4"],
        ],
      },
    },
    a1: { id: "a1", type: "analysis", name: "ANOVA", parentId: "t1", analysisType: "anova" },
    g1: {
      id: "g1",
      type: "graph",
      name: "Scatter plot",
      parentId: "t1",
      graphType: "xy-scatter",
      graphOptions: DEFAULT_GRAPH_OPTIONS,
    },
    f1: { id: "f1", type: "figure", name: "Main figure", parentId: null, panels: [] },
    i1: {
      id: "i1",
      type: "info",
      name: "Project info 1",
      parentId: null,
      info: { constants: [], notes: "" },
    },
  },
  rootOrder: ["t1", "f1", "i1"],
  childOrder: { t1: ["a1", "g1"] },
  activeNodeId: "t1",
  savedLayouts: [{ id: "l1", name: "Journal", style: captureLayoutStyle(newGraphOptions("xy-scatter")) }],
};

async function main(): Promise<void> {
  // ── N1: .prism export names every dropped graph and figure ──
  const prismWritten = await writePrism(project, "2.0.41-test");
  const prismNames: string[] = prismWritten.report.graphsNotWritten ?? [];
  check(
    "N1 .prism export names the graph, the figure and the saved layout",
    JSON.stringify(prismNames) === JSON.stringify(["Scatter plot"]) &&
      JSON.stringify(prismWritten.report.layoutsNotWritten) === JSON.stringify(["Main figure"]) &&
      JSON.stringify(prismWritten.report.savedLayoutsNotWritten) === JSON.stringify(["Journal"]) &&
      prismWritten.report.issues.some(
        (i) => i.message.includes("Scatter plot") && i.message.includes("Data 1") && !i.message.includes("Journal"),
      ) &&
      prismWritten.report.issues.filter((i) => i.message.includes("Journal")).length === 0, // sweep 159: named via field only
    JSON.stringify(prismNames),
  );
  check(
    "N1 .prism graphs warning names them",
    prismWritten.report.issues.some(
      (i) => i.message.includes("Graphs and layouts are not written") && i.message.includes("Scatter plot") && i.message.includes("Main figure"),
    ),
    prismWritten.report.issues.map((i) => i.message).join(" | "),
  );
  check(
    "N1 formatWriteReport lists graphs not written",
    formatWriteReport(prismWritten.report).includes("Scatter plot") &&
      formatWriteReport(prismWritten.report).includes("Main figure"),
  );

  // ── N2: .pzfx export names every dropped graph and figure ──
  const pzfxWritten = writePzfx(project, "2.0.41-test");
  const pzfxNames: string[] = pzfxWritten.report.graphsNotWritten ?? [];
  check(
    "N2 .pzfx export names the graph, the figure and the saved layout",
    JSON.stringify(pzfxNames) === JSON.stringify(["Scatter plot"]) &&
      JSON.stringify(pzfxWritten.report.layoutsNotWritten) === JSON.stringify(["Main figure"]) &&
      JSON.stringify(pzfxWritten.report.savedLayoutsNotWritten) === JSON.stringify(["Journal"]) &&
      pzfxWritten.report.issues.some(
        (i) => i.message.includes("Scatter plot") && i.message.includes("Data 1") && !i.message.includes("Journal"),
      ) &&
      pzfxWritten.report.issues.filter((i) => i.message.includes("Journal")).length === 0, // sweep 159: named via field only
    JSON.stringify(pzfxNames),
  );
  check(
    "N2 formatPzfxWriteReport lists graphs not written",
    formatPzfxWriteReport(pzfxWritten.report).includes("Scatter plot") &&
      formatPzfxWriteReport(pzfxWritten.report).includes("Main figure") &&
      formatPzfxWriteReport(pzfxWritten.report).includes("Journal"),
  );

  // ── N6: round-trip oracle .pzfx — tables survive, losses are exactly the named ones ──
  const pzfxXml = new TextDecoder().decode(pzfxWritten.bytes);
  const back = parsePzfx(pzfxXml);
  const backTables = back.project.rootOrder
    .map((id) => back.project.nodes[id])
    .filter((n) => n?.type === "table");
  check(
    "N6 .pzfx round-trip preserves the table, names are the only losses",
    backTables.length === 1 &&
      backTables[0].name === "Data 1" &&
      JSON.stringify(backTables[0].data) === JSON.stringify(project.nodes.t1.data) &&
      pzfxNames.length === 1,
    `tables=${backTables.map((t) => t.name).join(",")}`,
  );

  // ── N3: .pzfx import warns on a non-empty <Template>, silently drops nothing ──
  const withTemplate = parsePzfx(
    pzfxXml.replace(
      '<Template dt:dt="bin.base64" xmlns:dt="urn:schemas-microsoft-com:datatypes"></Template>',
      '<Template dt:dt="bin.base64" xmlns:dt="urn:schemas-microsoft-com:datatypes">QUJDREVGRw==</Template>',
    ),
  );
  check(
    "N3 non-empty <Template> is warned as not transferred",
    withTemplate.issues.some(
      (i) => i.severity === "warning" && i.message.includes("<Template>") && i.message.includes("not transferred"),
    ),
    withTemplate.issues.map((i) => i.message).join(" | "),
  );
  check(
    "N3 empty <Template> (Titer-written) carries no such warning [regression]",
    !back.issues.some((i) => i.message.includes("<Template>")),
    back.issues.map((i) => i.message).join(" | "),
  );

  // ── N4: .prism import names graph/layout sheets by their map titles ──
  const built = await buildPrism({
    tables: [
      {
        sheetTitle: "Measurements",
        format: "column",
        dataFormat: "y_replicates",
        sets: [{ title: "Control", replicates: [1] }],
        csv: [["1"], ["2"]],
      },
    ],
  });
  const zip = await JSZip.loadAsync(built);
  const doc = JSON.parse(await zip.file("document.json")!.async("string")) as {
    sheets: Record<string, string[]>;
    sheetAttributesMap: Record<string, { title: string }>;
  };
  doc.sheets.graphs = ["11111111-2222-3333-4444-555555555555"];
  doc.sheets.layouts = ["66666666-7777-8888-9999-AAAAAAAAAAAA"];
  doc.sheetAttributesMap["11111111-2222-3333-4444-555555555555"] = { title: "Dose response graph" };
  doc.sheetAttributesMap["66666666-7777-8888-9999-AAAAAAAAAAAA"] = { title: "Layout 1" };
  zip.file("document.json", JSON.stringify(doc, null, 2));
  const prismBytes = await zip.generateAsync({ type: "uint8array" });
  const converted = await convertPrism(prismBytes, "named.prism");
  const graphNames: string[] = converted.report.graphNamesNotTransferred ?? [];
  const layoutNames: string[] = converted.report.layoutNamesNotTransferred ?? [];
  check(
    "N4 .prism import names the graph and layout sheets",
    converted.report.graphsNotTransferred === 1 &&
      converted.report.layoutsNotTransferred === 1 &&
      graphNames.length === 1 &&
      graphNames[0].includes("Dose response graph") &&
      layoutNames.length === 1 &&
      layoutNames[0].includes("Layout 1"),
    `graphs=${JSON.stringify(graphNames)} layouts=${JSON.stringify(layoutNames)}`,
  );
  check(
    "N4 formatReport and MCP importWarnings carry the names",
    formatReport(converted.report).includes("Dose response graph") &&
      formatReport(converted.report).includes("Layout 1") &&
      importWarnings(converted.report).some((w) => w.includes("Dose response graph")),
  );

  // ── N5: MCP save report carries the not-written lists (seq-289 shape:
  // graphs/layouts always, saved presets only when there are any) ──
  const withGraphs = toSaveWriteReport(prismWritten.report, "prism") as unknown as Record<string, unknown>;
  check(
    "N5 MCP write_report names graphs not written",
    Array.isArray(withGraphs.graphs_not_written) &&
      (withGraphs.graphs_not_written as string[]).some((n) => n.includes("Scatter plot")) &&
      JSON.stringify(withGraphs.layouts_not_written) === JSON.stringify(["Main figure"]) &&
      JSON.stringify(withGraphs.saved_layouts_not_written) === JSON.stringify(["Journal"]),
    JSON.stringify(withGraphs.graphs_not_written),
  );
  const bare: PrismWriteReport = {
    tables: ["T"],
    analyses: [],
    analysesNotWritten: [],
    infoSheets: [],
    issues: [],
  };
  const bareMapped = toSaveWriteReport(bare, "prism") as unknown as Record<string, unknown>;
  check(
    "N5 MCP write_report: empty graph/layout lists, saved-preset key omitted when none [regression]",
    JSON.stringify(bareMapped.graphs_not_written) === "[]" &&
      JSON.stringify(bareMapped.layouts_not_written) === "[]" &&
      !("saved_layouts_not_written" in bareMapped),
  );

  // ── R1: ANOVA writes to .prism since seq 963 (was named not-written) ──
  check(
    "R1 .prism export writes the ANOVA analysis (seq 963)",
    prismWritten.report.analyses.some((n) => n.includes("ANOVA")),
    JSON.stringify(prismWritten.report.analysesNotWritten),
  );

  // ── R2 [regression]: the workflow engine already fails loudly, never silently ──
  const wf: Workflow = {
    id: "lane-r2",
    name: "Lane R2",
    steps: [
      { kind: "import", id: "s1", tableType: "xy" },
      {
        kind: "analyze",
        id: "s2",
        table: { source: "import-step", stepId: "s1" },
        analysisType: "nonlinear-regression",
        params: { y: "Std", model: "sigmoidal-4pl-logx" },
        bindings: { y: { role: "y", index: 0 } },
      },
    ],
  };
  const host: WorkflowHost = {
    createTable: async (tableType, _data, name) => ({ nodeId: `${tableType}_1`, name: name ?? "table" }),
    updateTable: async () => {},
    createAnalysis: async () => ({
      nodeId: "a_1",
      name: "fit",
      outcome: { testType: "nonlinear-regression", stats: [], groups: [], notes: "" },
    }),
    createGraph: async (_t, graphType) => ({ nodeId: "g_1", name: graphType }),
    createFigure: async () => ({ nodeId: "f_1", name: "figure" }),
    exportFile: async (req) => ({ path: `/tmp/${req.fileName}` }),
  };
  const wfReport = await runWorkflow(wf, host, {
    inputs: [{ columns: ["Title", "Dose"], rows: [["r1", "1"]] }],
  });
  check(
    "R2 workflow wrong-shape step fails with a flag (already done)",
    wfReport.steps.find((s) => s.stepId === "s1")?.status === "failed" &&
      wfReport.steps.find((s) => s.stepId === "s2")?.status === "not-run" &&
      wfReport.flags.length > 0,
    JSON.stringify(wfReport.steps),
  );

  console.log(failures === 0 ? "\nworkflow-fidelity lane: all checks passed" : `\nworkflow-fidelity lane: ${failures} check(s) FAILED`);
  if (failures) process.exitCode = 1;
}

await main();
