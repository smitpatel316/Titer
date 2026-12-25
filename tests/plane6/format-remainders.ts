/// <reference types="node" />
// Plane Round 6 lane F (format remainders), stacked on #167
// (plane5/ole2-pzm-spec, base main @ bc400c17).
//
// Item 1 — OLE2 .pzm/.pzt: still no reader. No lawful OLE2 fixture exists
// in-tree (qa/prism-11/seq701 captures are Prism 11 ZIP files; seq 701), and
// the inner Prism payload layout is not derivable clean-room, so this lane
// extends #167's refusal pins with malformed-container mutations and pins
// the remedy wording (re-save from Prism 10 or later — the .prism format is
// Prism 10+). The detector remains magic-level by design: it never parses
// the compound file, so truncated/bad-chain/oversized declarations refuse
// identically instead of hanging or allocating on attacker-shaped input.
//
// Item 2 — .prism/.pzfx writer report completeness (289-adjacent naming
// only; no Prism-11 crash verdict — that is Atlas's): a project holding one
// of each construct is exported through both writers, and EVERY construct
// the writers drop must be named in the report. Round-trip oracle: export,
// re-import, and the losses observed back are exactly losses the write
// report named. New pins FAIL on the stacked base and PASS on this head;
// pins labelled [regression] already pass on base.
//
// Run: node --import tsx tests/plane6/format-remainders.ts

import { detectForeignTemplate, foreignTemplateMessage } from "../../src/lib/template";
import { writePrism, formatWriteReport } from "../../src/lib/prism-write";
import { writePzfx, formatPzfxWriteReport } from "../../src/lib/pzfx-write";
import { convertPrism } from "../../src/lib/prism";
import { parsePzfx } from "../../src/lib/pzfx";
import type { ProjectFilePayload } from "../../src/lib/project-file";
import type { AnalysisParams } from "../../src/stats/types";

let failures = 0;
function check(name: string, cond: boolean, detail = ""): void {
  if (cond) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}
const includes = (haystack: string[], needle: string) => haystack.some((m) => m.includes(needle));

// ── Part A: OLE2 refusal mutations ──────────────────────────────────────
// Minimal valid CFB, generated field-by-field from the published container
// layout (same construction as #167's tests/plane5/ole2-pzm.ts, 1536 bytes:
// 512 header + directory sector + FAT sector). Synthetic bytes only.
const ENDOFCHAIN = 0xfffffffe;
const FATSECT = 0xfffffffd;
const FREESECT = 0xffffffff;
const NOSTREAM = 0xffffffff;
function buildMinimalCfb(): Uint8Array {
  const bytes = new Uint8Array(1536);
  const view = new DataView(bytes.buffer);
  [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1].forEach((b, i) => (bytes[i] = b));
  view.setUint16(24, 0x003e, true);
  view.setUint16(26, 3, true);
  view.setUint16(28, 0xfffe, true);
  view.setUint16(30, 9, true);
  view.setUint16(32, 6, true);
  view.setUint32(44, 1, true);
  view.setUint32(48, 0, true);
  view.setUint32(56, 4096, true);
  view.setUint32(60, ENDOFCHAIN, true);
  view.setUint32(68, ENDOFCHAIN, true);
  view.setUint32(76, 1, true);
  for (let i = 1; i < 109; i++) view.setUint32(76 + i * 4, FREESECT, true);
  const dir = 512;
  for (let i = 0; i < "Root Entry".length; i++) view.setUint16(dir + i * 2, "Root Entry".charCodeAt(i), true);
  view.setUint16(dir + 64, 22, true);
  bytes[dir + 66] = 5;
  bytes[dir + 67] = 1;
  view.setUint32(dir + 68, NOSTREAM, true);
  view.setUint32(dir + 72, NOSTREAM, true);
  view.setUint32(dir + 76, NOSTREAM, true);
  view.setUint32(dir + 116, ENDOFCHAIN, true);
  for (let e = 1; e < 4; e++) {
    view.setUint32(dir + e * 128 + 68, NOSTREAM, true);
    view.setUint32(dir + e * 128 + 72, NOSTREAM, true);
    view.setUint32(dir + e * 128 + 76, NOSTREAM, true);
  }
  view.setUint32(1024, ENDOFCHAIN, true);
  view.setUint32(1028, FATSECT, true);
  for (let i = 2; i < 128; i++) view.setUint32(1024 + i * 4, FREESECT, true);
  return bytes;
}
const cfb = buildMinimalCfb();

function expectRefusal(label: string, bytes: Uint8Array, detection: string): void {
  check(`A ${label}: detected as ${detection}`, detectForeignTemplate(bytes) === detection);
  for (const name of ["Legacy.pzt", "Legacy.pzm"]) {
    const msg = foreignTemplateMessage(name, bytes);
    check(
      `A ${label}: ${name} refused with accurate remedy`,
      msg !== null &&
        msg.includes(`“${name}”`) &&
        msg.includes("GraphPad Prism") &&
        msg.includes(".prism file") &&
        msg.includes("Import Prism File") &&
        msg.includes("Prism 10 or later"),
      msg ?? "null",
    );
  }
}

expectRefusal("valid compound file", cfb, "prism-container");
expectRefusal("magic only (8 bytes, truncated header)", cfb.slice(0, 8), "prism-container");
expectRefusal("header only (512 bytes, sectors missing)", cfb.slice(0, 512), "prism-container");
expectRefusal("cut mid-directory sector (700 bytes)", cfb.slice(0, 700), "prism-container");
const loopChain = new Uint8Array(cfb);
{
  const v = new DataView(loopChain.buffer);
  v.setUint32(1024, 0, true); // FAT[0] loops the directory chain to itself
  v.setUint32(76, 999, true); // DIFAT points past the file
}
expectRefusal("bad sector chain (FAT loop, wild DIFAT)", loopChain, "prism-container");
const oversized = new Uint8Array(cfb);
{
  const v = new DataView(oversized.buffer);
  // Root Entry streamSize (offset +120, 8 bytes) declares 2^40 bytes.
  v.setUint32(512 + 120, 0, true);
  v.setUint32(512 + 124, 0x100, true);
}
expectRefusal("oversized declared stream (2^40 bytes)", oversized, "prism-container");
const brokenMagic = new Uint8Array(cfb);
brokenMagic[0] = 0x00;
check(
  "A broken magic still refuses (hedged) [regression]",
  detectForeignTemplate(brokenMagic) === "not-titer" &&
    (foreignTemplateMessage("Legacy.pzt", brokenMagic) ?? "").includes("may be damaged"),
);
check(
  "A lossy-text shape still sniffs the container [regression]",
  detectForeignTemplate("ÐÏ\u0011\u00e0\u00a1\u00b1\u001a\u00e1rest") === "prism-container",
);

// ── Part B/C fixture: one of every construct ────────────────────────────
// Alpha: every table bit the writers may drop. Multi: MV extras. XYDate:
// date X conversion + day-first. GroupedMismatch: declared summary format
// the columns do not hold. NestedFlat: non-uniform nesting. Transformed:
// transform link. Fit/Surv/MTT: written analyses with unwritten params.
const project: ProjectFilePayload = {
  nodes: {
    tA: {
      id: "tA", type: "table", name: "Alpha", parentId: null, tableType: "column",
      notes: "node note A", tags: ["red"], highlight: "yellow",
      floatingNotes: [{ id: "fn1", text: "sticky", color: "yellow", x: 0, y: 0 }],
      frozen: true,
      data: {
        columns: ["Title", "Col1", "Col 2"],
        rows: [[null, "1", "2"], ["r2", "3", "4"]],
        notes: "provenance A",
        simulation: { distribution: "gaussian", mean: 0, sd: 1, n: 2, datasets: 1, seed: 1, tableType: "column" },
        linkedPaste: { sourcePath: "/tmp/x.csv", sourceName: "x.csv", kind: "csv", row: 0, col: 1, rows: 1, cols: 1, autoUpdate: true },
        widths: { Col1: 200 },
        decimals: { Col1: 2 },
        cellBackgrounds: { "0,1": "yellow" },
        freezeTitle: true,
        errorFormat: "sd",
        rowTitleHeader: "My Rows",
        excluded: ["1,1"],
      },
    },
    tB: {
      id: "tB", type: "table", name: "Multi", parentId: null, tableType: "multiple",
      data: {
        columns: ["Title", "Dose", "Resp", "Calc"],
        rows: [[null, "1", "10", "20"], [null, "2", "20", "40"]],
        calculated: [{ name: "Calc", formula: "=Resp * 2" }],
        variableTypes: { Dose: { type: "continuous", manual: true } },
        levelOrder: { Dose: ["1", "2"] },
        labelVariable: "Resp",
      },
    },
    tC: {
      id: "tC", type: "table", name: "XYDate", parentId: null, tableType: "xy",
      data: {
        columns: ["Title", "X", "Y"],
        rows: [["2024-01-16", "2024-01-16", "a\nb"], ["2024-01-23", "2024-01-23", "3"]],
        xFormat: "date",
        xConversion: { units: "weeks", startDate: "2024-01-01", dayFirst: true },
      },
    },
    tD: {
      id: "tD", type: "table", name: "GroupedMismatch", parentId: null, tableType: "grouped",
      data: {
        columns: ["Title", "G:Y1", "G:Y2"],
        rows: [[null, "1", "2"], [null, "3", "4"]],
        summaryFormat: "mean-sd-n",
        rowGroups: [{ name: "WT", count: 2 }],
        groups: 1,
        replicates: 2,
      },
    },
    tE: {
      id: "tE", type: "table", name: "NestedFlat", parentId: null, tableType: "nested",
      data: {
        columns: ["Title", "A_MEAN", "A_SD", "B_MEAN"],
        rows: [[null, "1", "2", "3"], [null, "4", "5", "6"]],
        subgroups: 2,
        replicates: 1,
      },
    },
    tF: {
      id: "tF", type: "table", name: "Transformed", parentId: null, tableType: "column",
      transform: { from: "tA", kind: "log10" },
      data: { columns: ["Title", "Col1"], rows: [[null, "1"], [null, "2"]] },
    },
    aAnova: { id: "aAnova", type: "analysis", name: "Anova One", parentId: "tA", analysisType: "anova" },
    aPlugin: { id: "aPlugin", type: "analysis", name: "Plugin One", parentId: "tA", pluginAnalysisId: "plugin:acme:acas" },
    aNlreg: {
      id: "aNlreg", type: "analysis", name: "Fit One", parentId: "tC",
      analysisType: "nonlinear-regression",
      analysisParams: {
        model: "sigmoidal-4pl-logx", y: "Y", ciMethod: "profile",
        weights: "1/y2", bounds: { Bottom: [0, null] }, fixed: { Top: 100 },
        rout: true, q: 1, interpolate: true, compareWith: "Y",
        maxIterations: 500, replicates: "means",
      } as AnalysisParams,
      notes: "fit note", tags: ["blue"], highlight: "red",
      floatingNotes: [{ id: "fn2", text: "s", color: "pink", x: 0, y: 0 }],
      resultCellBackgrounds: { "Statistics|0|1": "green" },
      frozen: true,
    },
    aSurv: {
      id: "aSurv", type: "analysis", name: "Surv One", parentId: "tA",
      analysisType: "survival",
      analysisParams: { curveTest: "trend", correction: "none" } as AnalysisParams,
    },
    aMtt: {
      id: "aMtt", type: "analysis", name: "MTT One", parentId: "tA",
      analysisType: "multiple-t-tests",
      analysisParams: { paired: false, gaussian: true, pooledSd: false, correction: "fdr", q: 10 } as AnalysisParams,
    },
    aOrphan: { id: "aOrphan", type: "analysis", name: "Orphan Analysis", parentId: null, analysisType: "anova" },
    g1: { id: "g1", type: "graph", name: "Graph One", parentId: "tA", graphType: "xy-scatter" },
    f1: { id: "f1", type: "figure", name: "Figure One", parentId: null, panels: [] },
    s1: { id: "s1", type: "sample", name: "Sample One", parentId: null },
    i1: {
      id: "i1", type: "info", name: "Info One", parentId: null, frozen: true,
      info: {
        constants: [
          { id: "c1", name: "Alpha", value: "1", notes: "const note" },
          { id: "c2", name: "", value: "blank-name" },
          { id: "c3", name: "Beta", value: "2" },
        ],
        notes: "sheet notes",
        linkedTableId: "tA",
      },
    },
    tOrphan: {
      id: "tOrphan", type: "table", name: "Orphan Table", parentId: null, tableType: "column",
      data: { columns: ["Title", "Z"], rows: [[null, "9"]] },
    },
    iOrphan: {
      id: "iOrphan", type: "info", name: "Orphan Info", parentId: null,
      info: { constants: [{ id: "c9", name: "Gamma", value: "3" }], notes: "" },
    },
  },
  rootOrder: ["tA", "tB", "tC", "tD", "tE", "tF", "f1", "s1", "i1"],
  childOrder: { tA: ["aAnova", "aPlugin", "aSurv", "aMtt", "g1"], tC: ["aNlreg"] },
  activeNodeId: "tA",
  template: { kind: "template", name: "MyTpl", description: "desc", instructions: "do things" },
  projectName: "ProjName",
  scripts: [{ id: "sc1", name: "Script One", text: "// hi", runOnOpen: true, runOnClose: false }],
  savedLayouts: [{ id: "lay1", name: "Journal", style: {} as never }],
  fileUnknowns: { futureEnvelopeKey: 1 },
  projectUnknowns: { futureProjectKey: 2 },
};

const bareProject: ProjectFilePayload = {
  nodes: {
    t1: {
      id: "t1", type: "table", name: "Plain", parentId: null, tableType: "column",
      data: { columns: ["Title", "A"], rows: [[null, "1"], [null, "2"]] },
    },
  },
  rootOrder: ["t1"],
  childOrder: {},
  activeNodeId: "t1",
};

// ── Part B: .prism writer names every dropped construct ─────────────────
async function partB(): Promise<void> {
  const { report } = await writePrism(project, "plane6-test");
  const msgs = report.issues.map((i) => i.message);
  const named = (label: string, needle: string) =>
    check(`B .prism names ${label}`, includes(msgs, needle), msgs.join(" | ").slice(0, 400));

  check(
    "B .prism grouped mismatch says format not held / written as replicates",
    msgs.some((m) => m.includes("GroupedMismatch") && m.includes("mean-sd-n") && m.includes("replicates")),
    msgs.join(" | ").slice(0, 400),
  );
  named("NLREG weights", "weights");
  // 2.20.0 (#546): NLREG bounds/fixed now round-trip through .prism,
  // so they must NOT be named as dropped.
  check("B .prism NLREG bounds/fixed not named as dropped (they round-trip)", !includes(msgs, "bounds"), msgs.join(" | ").slice(0, 400));
  named("NLREG ROUT", "ROUT");
  check(
    "B .prism NLREG warning names the analysis, its weights, and does not claim ciMethod lost",
    msgs.some((m) => m.includes("Fit One") && m.includes("weights") && m.includes("not written")) &&
      !msgs.some((m) => m.includes("ciMethod")),
    msgs.join(" | ").slice(0, 400),
  );
  check(
    "B .prism names survival param choices",
    msgs.some((m) => m.includes("Surv One") && (m.includes("curve test") || m.includes("correction"))),
    msgs.join(" | ").slice(0, 400),
  );
  check(
    "B .prism names MTT q",
    msgs.some((m) => m.includes("MTT One") && m.includes("q")),
    msgs.join(" | ").slice(0, 400),
  );
  named("date X day-first reading", "day-first");
  named("blank-name info constant", "no name");
  named("template block", "MyTpl");
  named("project name", "ProjName");
  named("unknown envelope/project keys", "futureEnvelopeKey");
  // [regression] already named on base:
  check(
    "B .prism regression: graphs/analyses/samples/scripts named [regression]",
    JSON.stringify(report.graphsNotWritten) === JSON.stringify(["Graph One"]) &&
      report.analyses.some((n) => n.includes("Anova One")) &&
      report.analysesNotWritten.some((n) => n.includes("Plugin One")) &&
      report.analysesNotWritten.some((n) => n.includes("Orphan Analysis")) &&
      includes(msgs, "Sample One") &&
      includes(msgs, "Script One") &&
      // Sweep 159: saved layouts named via the field, not an issue.
      report.savedLayoutsNotWritten?.includes("Journal") === true &&
      !includes(msgs, "Journal"),
    JSON.stringify(report.analysesNotWritten),
  );
  check(
    "B .prism formatWriteReport carries the new names",
    formatWriteReport(report).includes("MyTpl") && formatWriteReport(report).includes("ProjName"),
  );

  // Round-trip oracle (.prism): observed losses == named losses.
  const written = await writePrism(project, "plane6-test");
  const back = await convertPrism(written.bytes, "plane6.prism");
  const backNodes = Object.values(back.project.nodes);
  const backTable = (name: string) => backNodes.find((n) => n.type === "table" && n.name === name);
  const fit = backNodes.find((n) => n.type === "analysis" && n.name.startsWith("Fit One"));
  const fitParams = (fit?.analysisParams ?? {}) as Record<string, unknown>;
  const infoBack = backNodes.find((n) => n.type === "info" && n.name === "Info One");
  check(
    "B .prism round-trip: Alpha values survive, dropped bits stay dropped (and were named above)",
    JSON.stringify(backTable("Alpha")?.data?.columns) === JSON.stringify(["Title", "Col1", "Col 2"]) &&
      backTable("Alpha")?.data?.cellBackgrounds === undefined &&
      backTable("Alpha")?.data?.decimals === undefined &&
      backTable("Alpha")?.data?.linkedPaste === undefined &&
      JSON.stringify(backTable("Alpha")?.data?.excluded) === JSON.stringify(["1,1"]),
  );
  check(
    "B .prism round-trip: NLREG weights/ROUT stay lost, bounds/fixed preserved (#546)",
    fit !== undefined && fitParams.weights === undefined && fitParams.rout === undefined &&
      JSON.stringify(fitParams.bounds) === JSON.stringify({ Bottom: [0, null] }) &&
      JSON.stringify(fitParams.fixed) === JSON.stringify({ Top: 100 }),
    JSON.stringify(fitParams),
  );
  check(
    "B .prism round-trip: grouped mismatch reads back without the declared format",
    backTable("GroupedMismatch")?.data?.summaryFormat !== "mean-sd-n",
  );
  check(
    "B .prism round-trip: blank-name constant absent (named at write)",
    (infoBack?.info?.constants ?? []).every((c) => c.name !== "") &&
      (infoBack?.info?.constants ?? []).some((c) => c.name === "Alpha"),
  );
  check(
    "B .prism round-trip: orphan table/info absent (named at write) [regression]",
    backTable("Orphan Table") === undefined &&
      backNodes.every((n) => !(n.type === "info" && n.name === "Orphan Info")),
  );

  const bare = await writePrism(bareProject, "plane6-test");
  check(
    "B .prism bare project: no warnings at all [regression]",
    bare.report.issues.length === 0 && JSON.stringify(bare.report.tables) === JSON.stringify(["Plain"]),
    JSON.stringify(bare.report.issues),
  );
}

// ── Part C: .pzfx writer names every dropped construct ──────────────────
function partC(): void {
  const { report, bytes } = writePzfx(project, "plane6-test");
  const msgs = report.issues.map((i) => i.message);
  const named = (label: string, needle: string) =>
    check(`C .pzfx names ${label}`, includes(msgs, needle), msgs.join(" | ").slice(0, 400));

  named("Alpha cell background colors", "cell background");
  named("Alpha decimal places", "decimal");
  named("Alpha linked-paste link", "linked-paste");
  named("Alpha simulation spec", "simulation");
  named("Alpha provenance note", "provenance");
  named("Alpha column widths", "widths");
  named("Alpha frozen title/SD format/row heading", "My Rows");
  named("Alpha node note/tags/highlight/floating note", "floating note");
  named("Multi calculated variables", "calculated");
  named("Multi variable types", "variable types");
  named("GroupedMismatch row bands", "WT");
  named("GroupedMismatch summary mismatch", "mean-sd-n");
  named("Transformed transform link", "transform");
  named("XYDate X conversion", "conversion");
  named("flow sample", "Sample One");
  named("project script", "Script One");
  named("template block", "MyTpl");
  named("project name", "ProjName");
  named("unknown keys", "futureProjectKey");
  named("info constant notes", "constant notes are not written");
  named("orphan table missing from order", "Orphan Table");
  named("orphan info missing from order", "Orphan Info");
  named("frozen sheets", "frozen");
  check(
    "C .pzfx regression: analyses/graphs named [regression]",
    report.analysesNotWritten.some((n) => n.includes("Fit One")) &&
      JSON.stringify(report.graphsNotWritten) === JSON.stringify(["Graph One"]) &&
      report.savedLayoutsNotWritten?.includes("Journal") === true &&
      !includes(msgs, "Journal"),
    JSON.stringify(report.analysesNotWritten),
  );
  check(
    "C .pzfx formatPzfxWriteReport carries the new names",
    formatPzfxWriteReport(report).includes("Sample One") && formatPzfxWriteReport(report).includes("MyTpl"),
  );

  // Round-trip oracle (.pzfx): losses observed back were named at write.
  const back = parsePzfx(new TextDecoder().decode(bytes));
  const backNodes = Object.values(back.project.nodes);
  const backTable = (name: string) => backNodes.find((n) => n.type === "table" && n.name === name);
  const infoBack = backNodes.find((n) => n.type === "info" && n.name === "Info One");
  check(
    "C .pzfx round-trip: Alpha values+exclusions survive, presentation bits stay dropped",
    JSON.stringify(backTable("Alpha")?.data?.columns) === JSON.stringify(["Title", "Col1", "Col 2"]) &&
      JSON.stringify(backTable("Alpha")?.data?.excluded) === JSON.stringify(["1,1"]) &&
      backTable("Alpha")?.data?.cellBackgrounds === undefined,
  );
  check(
    "C .pzfx round-trip: sample/orphans absent (named at write)",
    backNodes.every((n) => n.type !== "sample") &&
      backTable("Orphan Table") === undefined &&
      backNodes.every((n) => !(n.type === "info" && n.name === "Orphan Info")),
  );
  check(
    "C .pzfx round-trip: constant notes absent, named constants present",
    (infoBack?.info?.constants ?? []).every((c) => c.notes === undefined) &&
      (infoBack?.info?.constants ?? []).some((c) => c.name === "Alpha"),
    JSON.stringify(infoBack?.info?.constants),
  );
  check(
    "C .pzfx round-trip: XYDate row titles/dates kept as row titles (conversion named at write)",
    backTable("XYDate") !== undefined,
  );

  const bare = writePzfx(bareProject, "plane6-test");
  check(
    "C .pzfx bare project: no warnings at all [regression]",
    bare.report.issues.length === 0 && JSON.stringify(bare.report.tables) === JSON.stringify(["Plain"]),
    JSON.stringify(bare.report.issues),
  );
}

await partB();
partC();
console.log(failures === 0 ? "\nplane6/format-remainders: all pins pass" : `\nplane6/format-remainders: ${failures} pin(s) FAILED`);
if (failures) process.exitCode = 1;
