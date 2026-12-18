/// <reference types="node" />
/* global console, process */
/* eslint-disable @typescript-eslint/no-explicit-any */
// Lane C (Round 23): coverage hotspot behaviour tests on the 2.7.1 base
// (origin/main e5b6824b). Standalone:
//   node --import tsx tests/plane23/c.ts
// Targets the NEVER-SERVED/undercovered files from the R20/R21 lists:
// prism-write (report helpers + write shapes), wsp-reader warning
// branches, prism.ts pure helpers, calcvars direct APIs, mcp-graphs
// drawing executors, and use-project-store pure helpers. Rows are
// PASS-on-base coverage pins unless labelled FIX (FAIL on base, PASS
// on head after the mcp-graphs crop fix).
//
// Staging overlap: src/lib/prism-write.ts is in the staging/2.7.2 diff
// (row-title heading hunk ~line 604). The prism-write rows here pin
// only behaviour identical on main and staging — the sentinel shape
// (columns[0] "Title" + rowTitleHeader "Subject") — and never the
// renamed-columns[0] shape that hunk changes. src/store/mcp-graphs.ts
// is not in the staging diff.
//
// Held: full TS/Rust coverage suites NOT run (disk 17 GiB free at
// every decision point, below the 20 GiB threshold; see PR body).
// Non-finite wsp gate-bound rows held: probed unreachable — the log
// transform clamps negative bounds to its floor (finite), and ellipse
// radii stay finite even at f64-extreme covariance/distanceSquare.
// Deliberately NOT duplicated: prism-write W1-W18 round-trips
// (tests/prism-write.ts), wsp sweeps 131-134/plane16b branches,
// prism layout-spec helpers, calcvars checks.ts/plane13 rows,
// mcp-graphs plane15/a Low335 + plane18/g/19/g rows, store tabs
// plane18/g/19/g rows. Synthetic data only.
import { parseFlowWorkspace } from "../../src/flow/wsp-reader";
import {
  archivedPrismFitProblem,
  daysBetween,
  excludedRowsBySubcolumn,
  inputDatasetUid,
  parsePrismDate,
  plainTitle,
  replicateCount,
  replicateRangeProblems,
  resolveDataFormat,
  subcolumnNames,
} from "../../src/lib/prism";
import { writePrism } from "../../src/lib/prism-write";
import {
  collectGraphsLayoutsNotWritten,
  formatWriteReport,
  graphsLayoutsWarning,
  unwrittenGraphNames,
} from "../../src/lib/prism-write-report";
import {
  calculatedVariable,
  dependenciesOf,
  evaluateFormula,
  formulaHasText,
  formulaOfText,
  isCalculatedColumn,
  isFormulaText,
  makeCalculatedVariable,
  parseFormula,
  readCalculated,
  removeCalculatedVariable,
  renameCalculatedReferencesMany,
  renameVariablesInFormula,
  validateFormula,
} from "../../src/lib/calcvars";
import {
  executeAddFloatingNote,
  executeArrangeDrawingObjects,
  executeDeleteDrawingObject,
  executeUpdateDrawingObject,
  type GraphJobDeps,
  type GraphJobState,
} from "../../src/store/mcp-graphs";
import {
  adjacentProjectTab,
  evictStateTableCaches,
  makeInitialState,
  tabInfos,
  tabTitle,
  uniqueNodeId,
} from "../../src/store/use-project-store";
import type { McpJob } from "../../src/native";

let passed = 0;
let failed = 0;
const failures: string[] = [];
function check(name: string, cond: boolean, detail?: string): void {
  if (cond) {
    passed++;
    console.log(`ok ${passed + failed} - ${name}`);
  } else {
    failed++;
    failures.push(detail ? `${name} (${detail})` : name);
    console.log(`FAIL ${passed + failed} - ${name}${detail ? ` :: ${detail}` : ""}`);
  }
}
function throwsCheck(name: string, fn: () => unknown, re: RegExp): void {
  try {
    fn();
    check(name, false, "did not throw");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    check(name, re.test(msg), `threw: ${msg}`);
  }
}
const j = (v: unknown): string => JSON.stringify(v);
const eq = (a: unknown, b: unknown): boolean => j(a) === j(b);

// ── A: prism-write report helpers + write shapes (staging-safe rows) ────
{
  const proj: any = {
    nodes: {
      t1: { id: "t1", type: "table", name: "Main" },
      g1: { id: "g1", type: "graph", name: "Plot A", parentId: "t1" },
      f1: { id: "f1", type: "figure", name: "Fig 1" },
      gOrphan: { id: "gOrphan", type: "graph", name: "Orphan", parentId: "gone" },
      gNoParent: { id: "gNoParent", type: "graph", name: "Lonely", parentId: null },
    },
    rootOrder: ["t1", "f1", "missing-id"],
    childOrder: { t1: ["g1"] },
    savedLayouts: [{ id: "l1", name: "Preset A" }],
  };
  const collected = collectGraphsLayoutsNotWritten(proj);
  check(
    "A1 collectGraphsLayoutsNotWritten names root+child+orphans once, skips missing ids",
    eq(collected.graphsNotWritten, ["Plot A", "Orphan", "Lonely"]) &&
      eq(collected.layoutsNotWritten, ["Fig 1"]) &&
      eq(collected.savedLayoutsNotWritten, ["Preset A"]),
    j(collected),
  );
  check(
    "A2 unwrittenGraphNames labels figure, graphed table, orphan and parentless graph",
    eq(unwrittenGraphNames({ ...proj, activeNodeId: null }), [
      "“Plot A” (graph on “Main”)",
      "“Fig 1” (figure/layout)",
      "“Orphan” (graph)",
      "“Lonely” (graph)",
    ]),
    j(unwrittenGraphNames({ ...proj, activeNodeId: null })),
  );
  check(
    "A3 graphsLayoutsWarning is null for a graphless project",
    graphsLayoutsWarning({ graphsNotWritten: [], layoutsNotWritten: [] }, "reason") === null,
  );
  check(
    "A4 graphsLayoutsWarning graphs-only names them in the subject",
    graphsLayoutsWarning({ graphsNotWritten: ["A", "B"] }, "reason")?.message ===
      "Graphs are not written (“A”, “B”) — reason Re-create them in Prism from the tables.",
  );
  check(
    "A5 graphsLayoutsWarning both kinds with detail keeps the subject bare",
    graphsLayoutsWarning({ graphsNotWritten: ["A"], layoutsNotWritten: ["F"] }, "reason", [
      "detail one",
      "detail two",
    ])?.message ===
      "Graphs and layouts are not written — reason Not written: detail one; detail two. Re-create them in Prism from the tables.",
  );
  check(
    "A6 graphsLayoutsWarning layouts-only names them in the subject",
    graphsLayoutsWarning({ layoutsNotWritten: ["F1"] }, "reason")?.message ===
      "Layouts are not written (“F1”) — reason Re-create them in Prism from the tables.",
  );
  const formatted = formatWriteReport({
    tables: ["T1", "T2"],
    analyses: [],
    analysesNotWritten: ["X (unsupported)"],
    graphsNotWritten: ["A"],
    layoutsNotWritten: [],
    savedLayoutsNotWritten: ["Preset A"],
    infoSheets: ["Info"],
    issues: [
      { severity: "error", message: "boom" },
      { severity: "warning", message: "careful" },
    ],
  });
  check(
    "A7 formatWriteReport renders every section incl. Error/Warning lines",
    formatted ===
      "Tables written: 2 — T1, T2\nAnalyses written: 0\nInfo sheets written: 1 — Info\nAnalyses not written (not yet supported in Prism): X (unsupported)\nGraphs not written: 1 — A\nSaved layout style presets not written: 1 — Preset A\nError: boom\nWarning: careful",
    formatted,
  );
  check(
    "A8 formatWriteReport empty report is just the two zero counts",
    formatWriteReport({ tables: [], analyses: [], analysesNotWritten: [], infoSheets: [], issues: [] }) ===
      "Tables written: 0\nAnalyses written: 0",
  );
}
{
  let threw = "";
  try {
    await writePrism(
      { nodes: { f1: { id: "f1", type: "figure", name: "F" } }, rootOrder: ["f1"], childOrder: {}, activeNodeId: null } as never,
      "9.9",
    );
  } catch (e) {
    threw = e instanceof Error ? e.message : String(e);
  }
  check(
    "A9 writePrism refuses a project with no data tables",
    threw === "This project has no data tables to write — a .prism file with no tables isn't a Prism file.",
    threw,
  );
  const skipped = await writePrism(
    {
      nodes: {
        t1: { id: "t1", type: "table", name: "Thin", parentId: null, tableType: "column", data: { columns: ["Title"], rows: [[null]] } },
        t2: { id: "t2", type: "table", name: "Full", parentId: null, tableType: "column", data: { columns: ["Title", "A"], rows: [[null, "1"]] } },
      },
      rootOrder: ["t1", "t2"],
      childOrder: { t1: [], t2: [] },
      activeNodeId: "t2",
    } as never,
    "9.9",
  );
  check(
    "A10 writePrism skips a title-only table with a named warning, writes the rest",
    eq(skipped.report.tables, ["Full"]) &&
      skipped.report.issues.length === 1 &&
      skipped.report.issues[0]!.message === "“Thin” holds no data columns; it was left out.",
    j(skipped.report),
  );
  const sentinel = await writePrism(
    {
      nodes: {
        t2: {
          id: "t2", type: "table", name: "Full", parentId: null, tableType: "column",
          data: { columns: ["Title", "A"], rows: [["r1", "1"]], rowTitleHeader: "Subject" },
        },
      },
      rootOrder: ["t2"],
      childOrder: { t2: [] },
      activeNodeId: "t2",
    } as never,
    "9.9",
  );
  check(
    "A11 writePrism names the sentinel row-title heading it cannot write (main==staging shape)",
    sentinel.report.issues.some(
      (i) => i.message === "“Full” has its row-title heading “Subject” — not written to .prism; every value is written.",
    ),
    j(sentinel.report.issues),
  );
}

// ── B: wsp-reader branches with no existing pin ─────────────────────────
{
  throwsCheck(
    "B1 parseFlowWorkspace refuses a non-Workspace root by name",
    () => parseFlowWorkspace(`<NotWorkspace/>`),
    /root element is <NotWorkspace>, not <Workspace>/,
  );
  const bare = parseFlowWorkspace(`<Workspace version="20.0" flowJoVersion="10.8"><Group/></Workspace>`);
  check(
    "B2 workspace with no SampleList yields no samples, one warning, version attrs kept",
    bare.samples.length === 0 &&
      eq(bare.warnings, ["The workspace lists no samples (no SampleList/Sample)."]) &&
      bare.version === "20.0" &&
      bare.flowJoVersion === "10.8",
    j(bare),
  );
  throwsCheck(
    "B3 unquoted attribute value is refused, not read",
    () => parseFlowWorkspace(`<Workspace version=20.0></Workspace>`),
    /attribute version is not quoted/,
  );
  const par0 = parseFlowWorkspace(
    `<Workspace><SampleList><Sample><DataSet uri="file:///x.fcs"/><SampleNode name="S1"><Subpopulations/></SampleNode><Keywords><Keyword name="$PAR" value="0"/><Keyword name="$P1N" value="CD4"/><Keyword name="$P1S" value="FITC"/></Keywords></Sample></SampleList></Workspace>`,
  );
  check(
    "B4 $PAR=0 warns and still reads the $PnN parameters present",
    eq(par0.warnings, [`Sample "S1": $PAR=0 lists no parameters — reading the $PnN keywords present instead.`]) &&
      eq(par0.samples[0]!.sample.parameters, [{ name: "CD4", stain: "FITC" }]),
    j(par0),
  );
  const dupDep = parseFlowWorkspace(
    `<Workspace><SampleList><Sample><DataSet uri="file:///x.fcs"/><SampleNode name="S1"><Subpopulations><Population name="P1"/><Population name="P2"/><AndNode name="Both"><Dependents><Dependent name="P1"/><Dependent name="P1"/></Dependents></AndNode></Subpopulations></SampleNode><Keywords><Keyword name="$P1N" value="CD4"/></Keywords></Sample></SampleList></Workspace>`,
  );
  const dupPop = dupDep.samples[0]!.sample.gating?.populations.find((p) => p.name === "Both");
  check(
    "B5 duplicate Dependent keeps the boolean population predicate-less with a warning",
    dupPop !== undefined &&
      !("predicate" in dupPop) &&
      eq(dupDep.warnings, [`Sample "S1": boolean gate "Both" lists a Dependent more than once (P1, P1) — kept without a predicate.`]),
    j(dupDep),
  );
  const unkDep = parseFlowWorkspace(
    `<Workspace><SampleList><Sample><DataSet uri="file:///x.fcs"/><SampleNode name="S1"><Subpopulations><Population name="P1"/><AndNode name="Both"><Dependents><Dependent name="Nope"/><Dependent name="P1"/></Dependents></AndNode></Subpopulations></SampleNode><Keywords><Keyword name="$P1N" value="CD4"/></Keywords></Sample></SampleList></Workspace>`,
  );
  const unkPop = unkDep.samples[0]!.sample.gating?.populations.find((p) => p.name === "Both");
  check(
    "B6 unknown Dependent path keeps the boolean predicate-less with a warning",
    unkPop !== undefined &&
      !("predicate" in unkPop) &&
      eq(unkDep.warnings, [`Sample "S1": boolean gate "Both" references unknown populations (Nope, P1) — kept without a predicate.`]),
    j(unkDep),
  );
  const selfCycle = parseFlowWorkspace(
    `<Workspace><SampleList><Sample><DataSet uri="file:///x.fcs"/><SampleNode name="S1"><Subpopulations><NotNode name="Selfish"><Dependents><Dependent name="Selfish"/></Dependents></NotNode></Subpopulations></SampleNode><Keywords><Keyword name="$P1N" value="CD4"/></Keywords></Sample></SampleList></Workspace>`,
  );
  const selfPop = selfCycle.samples[0]!.sample.gating?.populations.find((p) => p.name === "Selfish");
  check(
    "B7 self-referencing boolean gate loses its predicate with a cycle warning",
    selfPop !== undefined &&
      !("predicate" in selfPop) &&
      eq(selfCycle.warnings, [`Sample "S1": boolean gate "Selfish" references itself or a descendant — kept without a predicate.`]),
    j(selfCycle),
  );
  const noPnN = parseFlowWorkspace(
    `<Workspace><SampleList><Sample><DataSet uri="file:///x.fcs"/><SampleNode name="S1"><Subpopulations/></SampleNode><spilloverMatrix prefix="Comp-"><parameters><parameter name="CD4"/></parameters><spillover parameter="CD4"><coefficient parameter="CD4" value="1"/></spillover></spilloverMatrix></Sample></SampleList></Workspace>`,
  );
  check(
    "B8 keyword-less sample infers parameters from compensation and says so",
    eq(noPnN.samples[0]!.sample.parameters, [{ name: "CD4" }]) &&
      eq(noPnN.samples[0]!.sample.compensation, { fluorochromes: ["CD4"], spillover: [[1]], source: "file", applied: false }) &&
      eq(noPnN.warnings, [`Sample "S1": no $PnN keywords — parameters inferred from transforms/compensation.`]),
    j(noPnN),
  );
  const spillEmpty = parseFlowWorkspace(
    `<Workspace><SampleList><Sample><DataSet uri="file:///x.fcs"/><SampleNode name="S1"><Subpopulations/></SampleNode><Keywords><Keyword name="$P1N" value="CD4"/></Keywords><spilloverMatrix prefix="Comp-"><spillover parameter="CD4"><coefficient parameter="CD4" value="1"/></spillover></spilloverMatrix></Sample></SampleList></Workspace>`,
  );
  check(
    "B9 spillover matrix declaring no parameters skips compensation with a warning",
    spillEmpty.samples[0]!.sample.compensation === undefined &&
      eq(spillEmpty.warnings, [`Sample "S1": spillover matrix declares no parameters — compensation skipped.`]),
    j(spillEmpty),
  );
  const spillUnknown = parseFlowWorkspace(
    `<Workspace><SampleList><Sample><DataSet uri="file:///x.fcs"/><SampleNode name="S1"><Subpopulations/></SampleNode><Keywords><Keyword name="$P1N" value="CD4"/><Keyword name="$P2N" value="CD8"/></Keywords><spilloverMatrix prefix="Comp-"><parameters><parameter name="CD4"/><parameter name="CD8"/></parameters><spillover parameter="CD4"><coefficient parameter="CD4" value="1"/><coefficient parameter="ZZZ" value="0.5"/></spillover><spillover parameter="CD8"><coefficient parameter="CD4" value="0"/><coefficient parameter="CD8" value="1"/></spillover></spilloverMatrix></Sample></SampleList></Workspace>`,
  );
  check(
    "B10 coefficient for an unknown parameter skips compensation, naming the gap",
    spillUnknown.samples[0]!.sample.compensation === undefined &&
      eq(spillUnknown.warnings, [
        `Sample "S1": spillover matrix is incomplete or inconsistent (coefficient for unknown parameter "ZZZ" in row "CD4"; 1 coefficient(s) missing (e.g. "CD4" → "CD8")) — compensation skipped rather than zero-filled.`,
      ]),
    j(spillUnknown),
  );
  const spillBad = parseFlowWorkspace(
    `<Workspace><SampleList><Sample><DataSet uri="file:///x.fcs"/><SampleNode name="S1"><Subpopulations/></SampleNode><Keywords><Keyword name="$P1N" value="CD4"/></Keywords><spilloverMatrix prefix="Comp-"><parameters><parameter name="CD4"/></parameters><spillover parameter="CD4"><coefficient parameter="CD4" value="abc"/></spillover></spilloverMatrix></Sample></SampleList></Workspace>`,
  );
  check(
    "B11 non-numeric coefficient skips compensation instead of zero-filling it",
    spillBad.samples[0]!.sample.compensation === undefined &&
      eq(spillBad.warnings, [
        `Sample "S1": spillover matrix is incomplete or inconsistent (missing or non-numeric coefficient "CD4" → "CD4"; 1 coefficient(s) missing (e.g. "CD4" → "CD4")) — compensation skipped rather than zero-filled.`,
      ]),
    j(spillBad),
  );
}

// ── C: prism.ts pure helpers (excludedRowsBySubcolumn/inputDatasetUid/ ──
//    resolveDataFormat had zero direct test files on base) ──────────────
{
  const byReplicate: any = {
    replicates: [
      { cellAttributes: [{ attributes: ["EXCLUDED"], rows: "1~2" }, { attributes: ["OTHER"], rows: "0" }] },
      { cellAttributes: [{ attributes: ["EXCLUDED"], rows: "bogus" }, { attributes: ["EXCLUDED"], rows: "9" }] },
    ],
  };
  const r1 = excludedRowsBySubcolumn(byReplicate, 2, 5);
  check(
    "C1 excludedRowsBySubcolumn replicates form: per-subcolumn sets, bad/past rows warn and stay live",
    eq(r1.excluded.map((s) => [...s]), [[1, 2], []]) &&
      eq(r1.problems, [
        `excluded-cells entry “bogus” (subcolumn 2) doesn't parse as a row or row range; those cells were left live`,
        `excluded-cells entry row 9 (subcolumn 2) is past the table's 5 rows; it was left out`,
      ]),
    j({ sets: r1.excluded.map((s) => [...s]), problems: r1.problems }),
  );
  const byRange: any = {
    "replicate ranges": [
      { range: "1~2", replicate: { cellAttributes: [{ attributes: ["EXCLUDED"], rows: "0" }] } },
      { range: "bogus", replicate: { cellAttributes: [{ attributes: ["EXCLUDED"], rows: "1" }] } },
    ],
  };
  const r2 = excludedRowsBySubcolumn(byRange, 2, 5);
  check(
    "C2 excludedRowsBySubcolumn ranges form: range 1~2 lands on subcolumn 2 only, malformed range skipped",
    eq(r2.excluded.map((s) => [...s]), [[], [0]]) && eq(r2.problems, []),
    j({ sets: r2.excluded.map((s) => [...s]), problems: r2.problems }),
  );
  const r3 = excludedRowsBySubcolumn({} as never, 3, 5);
  check(
    "C3 excludedRowsBySubcolumn with neither replicates nor ranges is empty and quiet",
    eq(r3.excluded.map((s) => [...s]), [[], [], []]) && eq(r3.problems, []),
  );
  check(
    "C4 inputDatasetUid accepts bare-string and object encodings",
    inputDatasetUid("u1") === "u1" &&
      inputDatasetUid({ uid: "u2" }) === "u2" &&
      inputDatasetUid(undefined) === undefined &&
      inputDatasetUid({ title: "t" }) === undefined,
  );
  check(
    "C5 resolveDataFormat: fitting table format wins, else fitting dataset, else table fallback",
    resolveDataFormat("y_cv_n", "y_sd_n", 3) === "y_cv_n" &&
      resolveDataFormat("y_single", "y_sd_n", 3) === "y_sd_n" &&
      resolveDataFormat("y_replicates", "y_single", 2) === "y_replicates" &&
      resolveDataFormat("y_sd_n", "y_single", 1) === "y_sd_n",
  );
  check(
    "C6 replicateCount counts ranges (bad ones skipped), replicates array wins, table count is the fallback",
    replicateCount({ "replicate ranges": [{ range: "1~3" }, { range: "junk" }, { range: "5" }] } as never, {} as never) === 4 &&
      replicateCount({ replicates: [{}, {}], "replicate ranges": [{ range: "1~9" }] } as never, {} as never) === 2 &&
      replicateCount({} as never, { replicatesCount: 7 } as never) === 7 &&
      replicateCount({} as never, {} as never) === 0,
  );
  check(
    "C7 replicateRangeProblems names reversed and unparseable ranges only",
    eq(
      replicateRangeProblems({ "replicate ranges": [{ range: "1~3" }, { range: "3~1" }, { range: "x" }, {}] } as never),
      [`“3~1” is reversed (start after end)`, `“x” isn't a replicate range`, `“” isn't a replicate range`],
    ),
    j(replicateRangeProblems({ "replicate ranges": [{ range: "1~3" }, { range: "3~1" }, { range: "x" }, {}] } as never)),
  );
  check(
    "C8 parsePrismDate rejects 24:00 and Feb 30, pads fraction ms, trims, reads single-digit slash dates",
    parsePrismDate("2024-01-01 24:00:00") === null &&
      parsePrismDate("2024-02-30") === null &&
      parsePrismDate(" 2024-01-02 03:04:05.5 ") === Date.parse("2024-01-02T03:04:05.500Z") &&
      parsePrismDate("1/2/2024") === Date.parse("2024-01-02T00:00:00Z") &&
      parsePrismDate("not-a-date") === null &&
      parsePrismDate(null) === null,
  );
  check(
    "C9 daysBetween keeps fractions trimmed and propagates nulls",
    daysBetween("2024-01-01 00:00:00", "2024-01-02 12:00:00") === "1.5" &&
      daysBetween("2024-01-01", "2024-01-01") === "0" &&
      daysBetween(null, "2024-01-01") === null &&
      daysBetween("2024-01-01", "junk") === null,
  );
  check(
    "C10 subcolumnNames: summary suffixes only at their own width, everything else numbered",
    eq(subcolumnNames("Y", "y_sd_n", 3), ["Y_MEAN", "Y_SD", "Y_N"]) &&
      eq(subcolumnNames("Y", "y_sd_n", 2), ["Y_1", "Y_2"]) &&
      eq(subcolumnNames("", "y_replicates", 2), ["Y_1", "Y_2"]) &&
      eq(subcolumnNames("Y", "nope", 3), ["Y_1", "Y_2", "Y_3"]) &&
      eq(subcolumnNames("Y", "y_single", 1), ["Y"]),
  );
  check(
    "C11 plainTitle unwraps rich text, collapses CR breaks, blanks whitespace-only and non-strings",
    plainTitle("BACE-I \r& DOX") === "BACE-I & DOX" &&
      plainTitle({ string: "WT\r(3 weeks)" }) === "WT (3 weeks)" &&
      plainTitle(" \r ") === "" &&
      plainTitle(42) === "" &&
      plainTitle(null) === "" &&
      plainTitle({}) === "",
  );
  check(
    "C12 archivedPrismFitProblem names only the two unfinished statuses",
    archivedPrismFitProblem("INTERRUPTED") === "was interrupted" &&
      archivedPrismFitProblem("NOT_CONVERGED") === "failed to converge" &&
      archivedPrismFitProblem("CALCULATED") === undefined &&
      archivedPrismFitProblem(undefined) === undefined,
  );
}

// ── D: calcvars direct APIs with zero direct test files on base ─────────
{
  const emptyParse = parseFormula("   ");
  const okParse = parseFormula("A + 1");
  check(
    "D1 parseFormula names the empty-formula error and parses a plain binary",
    "error" in emptyParse &&
      emptyParse.error === "the formula is empty — write values and variable names after the “=”." &&
      "ast" in okParse &&
      okParse.ast.kind === "binary",
    j(emptyParse),
  );
  const depsOf = (f: string): string[] | string => {
    const r = parseFormula(f);
    return "error" in r ? r.error : dependenciesOf(r.ast);
  };
  check(
    "D2 dependenciesOf dedupes in first-read order across binary/call/unary",
    eq(depsOf("A + B * A"), ["A", "B"]) &&
      eq(depsOf("-A + ABS(B)"), ["A", "B"]) &&
      eq(depsOf("MEAN(A) + SUM(B)"), ["A", "B"]),
    j(depsOf("A + B * A")),
  );
  check(
    "D3 dependenciesOf reaches condagg variable+condition and window partition var",
    eq(depsOf("SUMIF(F, C <= 14)"), ["F", "C"]) && eq(depsOf("SUMIF(F, C <= 14) OVER A"), ["F", "C", "A"]),
    j(depsOf("SUMIF(F, C <= 14) OVER A")),
  );
  const hasText = (f: string): boolean | string => {
    const r = parseFormula(f);
    return "error" in r ? r.error : formulaHasText(r.ast);
  };
  check(
    "D4 formulaHasText sees quoted text inside calls, never in plain arithmetic",
    hasText(`CONCATENATE(A, "x")`) === true && hasText("A + B") === false && hasText(`ABS(A) + "x"`) === true,
  );
  const ctx: any = {
    value: (n: string) => (n === "A" ? 3 : n === "B" ? 4 : null),
    values: (n: string) => (n === "A" ? [1, 2, 3] : []),
    valueAt: (n: string) => (n === "A" ? 3 : null),
    rawTextAt: () => null,
    rowCount: 3,
    row: 0,
  };
  const evalOf = (f: string): number | null | string => {
    const r = parseFormula(f);
    return "error" in r ? r.error : evaluateFormula(r.ast, ctx);
  };
  check(
    "D5 evaluateFormula computes row arithmetic; missing var, div-by-zero and bare text read null",
    evalOf("A * 2 + 1") === 7 && evalOf("ABS(0 - 5)") === 5 && evalOf("Missing + 1") === null &&
      evalOf("A / 0") === null && evalOf(`"x" + A`) === null,
    j([evalOf("A * 2 + 1"), evalOf("Missing + 1")]),
  );
  const table: any = { columns: ["Title", "A", "B", "Empty"], rows: [[null, "1", "2", null], [null, "3", "4", null]] };
  check(
    "D6 validateFormula: unknown var, self-reference, text misuse, valid and empty rows",
    validateFormula(table, "A + Missing") === "unknown variable “Missing” — the table has no variable with that name." &&
      validateFormula(table, "Empty + 1", "Empty") === "“Empty” refers to itself — a calculated variable cannot use its own values." &&
      validateFormula(table, `"x" + A`) === "text in quotes can only be used inside CONCATENATE — write CONCATENATE(First, \" \", Last), not text on its own." &&
      validateFormula(table, "A + 1") === null &&
      validateFormula(table, "") === "the formula is empty — write values and variable names after the “=”.",
    j(validateFormula(table, `"x" + A`)),
  );
  const withCalc: any = { ...table, calculated: [{ name: "B", formula: "A + 1" }] };
  check(
    "D7 isCalculatedColumn/calculatedVariable read the table's calculated list, absent-safe",
    isCalculatedColumn(withCalc, "B") === true &&
      isCalculatedColumn(withCalc, "A") === false &&
      calculatedVariable(withCalc, "B")?.formula === "A + 1" &&
      calculatedVariable(table, "B") === undefined &&
      isCalculatedColumn(table, "B") === false,
  );
  const made = makeCalculatedVariable(table, "Empty", "A * 10");
  check(
    "D8 makeCalculatedVariable turns an empty column into computed values",
    "data" in made &&
      eq(made.data.rows, [[null, "1", "2", "10"], [null, "3", "4", "30"]]) &&
      eq(made.data.calculated, [{ name: "Empty", formula: "A * 10" }]),
    j(made),
  );
  check(
    "D9 makeCalculatedVariable refuses a missing column and a column holding values",
    eq(makeCalculatedVariable(table, "Nope", "A + 1"), { error: "the table has no variable named “Nope”." }) &&
      eq(makeCalculatedVariable(table, "A", "B + 1"), { error: "“A” already holds values — a formula starts in an empty variable." }),
    j(makeCalculatedVariable(table, "A", "B + 1")),
  );
  check(
    "D10 renameVariablesInFormula swaps two names in one pass, never half-renaming",
    renameVariablesInFormula("A + B", new Map([["A", "B"], ["B", "A"]])) === "B + A",
  );
  check(
    "D11 renameVariablesInFormula leaves exponents, quoted text and unterminated brackets alone; brackets reserved/spaced names",
    renameVariablesInFormula("1e-5 + e", new Map([["e", "x"]])) === "1e-5 + x" &&
      renameVariablesInFormula("A + 1", new Map([["A", "E"]])) === "[E] + 1" &&
      renameVariablesInFormula("A + 1", new Map([["A", "Dose (mg)"]])) === "[Dose (mg)] + 1" &&
      renameVariablesInFormula("A + [B", new Map([["A", "Z"], ["B", "Q"]])) === "Z + [B" &&
      renameVariablesInFormula(`CONCATENATE(First, "First")`, new Map([["First", "Given"]])) === `CONCATENATE(Given, "First")`,
  );
  const swapData: any = {
    columns: ["Title", "A", "B"],
    rows: [],
    calculated: [
      { name: "A", formula: "B + 1" },
      { name: "B", formula: "Base + 1" },
    ],
  };
  check(
    "D12 renameCalculatedReferencesMany swaps calc entries+formulas atomically; no match is identity",
    eq(renameCalculatedReferencesMany(swapData, new Map([["A", "B"], ["B", "A"]])).calculated, [
      { name: "B", formula: "A + 1" },
      { name: "A", formula: "Base + 1" },
    ]) && renameCalculatedReferencesMany(swapData, new Map([["ZZZ", "Q"]])) === swapData,
    j(renameCalculatedReferencesMany(swapData, new Map([["A", "B"], ["B", "A"]]))),
  );
  check(
    "D13 readCalculated keeps first valid entry per real column, trims formula, drops stored errors",
    eq(
      readCalculated(
        [
          { name: "A", formula: " B + 1 ", error: "stale" },
          { name: "A", formula: "B+2" },
          { name: "ZZZ", formula: "B" },
          { name: "B", formula: "  " },
          "junk",
          null,
          ["x"],
          { name: "B", formula: "A+1" },
        ],
        ["Title", "A", "B"],
      ),
      [
        { name: "A", formula: "B + 1" },
        { name: "B", formula: "A+1" },
      ],
    ) && readCalculated("nope", ["A"]) === undefined && readCalculated([], ["A"]) === undefined,
  );
  check(
    "D14 isFormulaText/formulaOfText: leading = plus content only, slice+trim after",
    isFormulaText("=A+B") === true &&
      isFormulaText("=") === false &&
      isFormulaText("= ") === false &&
      isFormulaText("A+B") === false &&
      isFormulaText(" =A+B") === false &&
      formulaOfText("= A+B ") === "A+B" &&
      formulaOfText("=") === "",
  );
  const rmBase: any = {
    columns: ["Title", "A", "B", "C"],
    rows: [[null, "1", "2", "3"]],
    calculated: [{ name: "B", formula: "A + 1" }],
    excluded: ["0,1", "0,2", "0,3"],
    labelVariable: "B",
    linkedPaste: { col: 3, row: 0 },
  };
  const removed = removeCalculatedVariable(rmBase, "B");
  check(
    "D15 removeCalculatedVariable drops the column, remaps excluded/linkedPaste, clears its labelVariable",
    eq(removed.columns, ["Title", "A", "C"]) &&
      eq(removed.rows, [[null, "1", "3"]]) &&
      eq(removed.excluded, ["0,1", "0,2"]) &&
      removed.calculated === undefined &&
      removed.labelVariable === undefined &&
      eq(removed.linkedPaste, { col: 2, row: 0 }),
    j(removed),
  );
  check(
    "D16 removeCalculatedVariable is identity for non-calculated and for the last data column",
    removeCalculatedVariable(rmBase, "A") === rmBase &&
      eq(
        removeCalculatedVariable(
          { columns: ["Title", "B"], rows: [[null, "2"]], calculated: [{ name: "B", formula: "A" }] } as never,
          "B",
        ).columns,
        ["Title", "B"],
      ),
  );
}

// ── E: mcp-graphs drawing executors (delete/arrange had zero test files) ──
{
  const job = (action: string, args: unknown): McpJob =>
    ({ job_id: "job-x", project_id: "p1", action, args, status: "queued" }) as never;
  const state: GraphJobState = {
    nodes: {
      g1: {
        id: "g1", type: "graph", name: "G", parentId: null, graphType: "xy-scatter",
        drawingObjects: [
          { id: "o1", kind: "rect", x: 0, y: 0, width: 40, height: 40 },
          { id: "o2", kind: "rect", x: 10, y: 10, width: 40, height: 40, locked: true },
          {
            id: "pic", kind: "picture", x: 0, y: 0, width: 40, height: 40,
            src: "data:image/png;base64,AAAA", crop: { left: 0.1, top: 0.1, width: 0.5, height: 0.5 },
          },
        ],
      },
      t1: { id: "t1", type: "table", name: "Data", parentId: null },
    },
    rootOrder: ["t1"],
    childOrder: { t1: ["g1"] },
    activeNodeId: "g1",
  } as never;
  const rig = () => {
    const calls: unknown[][] = [];
    const deps: GraphJobDeps = {
      getState: () => state,
      deleteDrawingObject: (n, o) => void calls.push(["delete", n, o]),
      arrangeDrawingObjects: (n, op, ids) => void calls.push(["arrange", n, op, ids]),
      updateDrawingObject: (n, id, p) => void calls.push(["update", n, id, p]),
      updateFloatingNotes: (n, notes) => void calls.push(["notes", n, notes]),
    };
    return { calls, deps };
  };
  {
    const { calls, deps } = rig();
    const out = executeDeleteDrawingObject(job("delete", { node_id: "g1", object_id: "o1" }), deps);
    check(
      "E1 executeDeleteDrawingObject dispatches and reports deleted",
      eq(out.result, { project_id: "p1", node_id: "g1", object_id: "o1", deleted: true }) &&
        eq(calls, [["delete", "g1", "o1"]]),
      j({ out, calls }),
    );
  }
  {
    const { calls, deps } = rig();
    throwsCheck(
      "E2 delete of an unknown object refuses and never dispatches",
      () => executeDeleteDrawingObject(job("delete", { node_id: "g1", object_id: "zz" }), deps),
      /has no drawing object “zz”/,
    );
    check("E2b refused delete dispatched nothing", calls.length === 0, j(calls));
  }
  throwsCheck(
    "E3 delete on a table node refuses: drawing objects live on graphs/figures",
    () => executeDeleteDrawingObject(job("delete", { node_id: "t1", object_id: "o1" }), rig().deps),
    /not a graph or a figure/,
  );
  throwsCheck(
    "E4 delete without the store action wired refuses plainly",
    () => executeDeleteDrawingObject(job("delete", { node_id: "g1", object_id: "o1" }), { getState: () => state }),
    /can't delete a drawing object/,
  );
  {
    const { calls, deps } = rig();
    const out = executeArrangeDrawingObjects(
      job("arrange", { node_id: "g1", op: "bring-to-front", object_ids: ["o1", "o2"] }),
      deps,
    );
    check(
      "E5 executeArrangeDrawingObjects dispatches op+ids in order",
      eq(out.result, { project_id: "p1", node_id: "g1", op: "bring-to-front", object_ids: ["o1", "o2"] }) &&
        eq(calls, [["arrange", "g1", "bring-to-front", ["o1", "o2"]]]),
      j({ out, calls }),
    );
  }
  throwsCheck(
    "E6 arrange refuses an op outside the whitelist",
    () => executeArrangeDrawingObjects(job("arrange", { node_id: "g1", op: "explode", object_ids: ["o1"] }), rig().deps),
    /“op” must be one of/,
  );
  throwsCheck(
    "E7 arrange refuses an empty object_ids list",
    () => executeArrangeDrawingObjects(job("arrange", { node_id: "g1", op: "delete", object_ids: [] }), rig().deps),
    /non-empty list of drawing object ids/,
  );
  {
    const { calls, deps } = rig();
    throwsCheck(
      "E8 arrange refuses when the second id is unknown",
      () => executeArrangeDrawingObjects(job("arrange", { node_id: "g1", op: "delete", object_ids: ["o1", "zz"] }), deps),
      /has no drawing object “zz”/,
    );
    check("E8b refused arrange dispatched nothing", calls.length === 0, j(calls));
  }
  const upd = (objectId: string, patch: unknown) => {
    const { calls, deps } = rig();
    let threw = "";
    try {
      executeUpdateDrawingObject(job("update", { node_id: "g1", object_id: objectId, patch }), deps);
    } catch (e) {
      threw = e instanceof Error ? e.message : String(e);
    }
    return { calls, threw };
  };
  {
    const r = upd("o1", { crop: { x: 0, y: 0, width: 10, height: 10 } });
    check(
      "FIX E9 malformed crop on a rect refuses loudly instead of dispatching a silent no-op",
      /crop/.test(r.threw) && r.calls.length === 0,
      j(r),
    );
  }
  {
    const r = upd("pic", { crop: { x: 0, y: 0, width: 10, height: 10 } });
    check(
      "FIX E10 malformed crop on a picture refuses instead of silently clearing its crop",
      /crop/.test(r.threw) && r.calls.length === 0,
      j(r),
    );
  }
  {
    const r = upd("o1", { crop: { left: 0, top: 0, width: 1, height: 1 } });
    check(
      "FIX E11 full-frame crop on a rect refuses as only-a-picture",
      /only a picture object can be cropped/.test(r.threw) && r.calls.length === 0,
      j(r),
    );
  }
  {
    const r = upd("pic", { crop: { left: 0.2, top: 0, width: 0.4, height: 1 } });
    check(
      "E12 valid partial crop on a picture dispatches the normalized crop",
      r.threw === "" && eq(r.calls, [["update", "g1", "pic", { crop: { left: 0.2, top: 0, width: 0.4, height: 1 } }]]),
      j(r),
    );
  }
  {
    const r = upd("pic", { crop: { left: 0, top: 0, width: 1, height: 1 } });
    const dispatched = r.calls[0]?.[3] as Record<string, unknown> | undefined;
    check(
      "E13 full-frame crop on a picture still clears (crop key present, value undefined for the store to drop)",
      r.threw === "" && dispatched !== undefined && "crop" in dispatched && dispatched.crop === undefined,
      j(r),
    );
  }
  {
    const r = upd("o2", { x: 5 });
    check("E14 moving a locked object refuses and dispatches nothing", /locked/.test(r.threw) && r.calls.length === 0, j(r));
  }
  {
    const r = upd("o1", { bogus: 1 });
    check("E15 unknown patch field refuses", /unknown drawing field “bogus”/.test(r.threw) && r.calls.length === 0, j(r));
  }
  {
    const r = upd("o1", {});
    check("E16 empty patch refuses as changing nothing", /changes nothing/.test(r.threw) && r.calls.length === 0, j(r));
  }
  {
    const noteState: GraphJobState = {
      nodes: {
        g1: {
          id: "g1", type: "graph", name: "G", parentId: null,
          floatingNotes: [
            { id: "n1", text: "a", color: "yellow", x: 24, y: 24 },
            { id: "n2", text: "b", color: "pink", x: 48, y: 48 },
          ],
        },
      },
      rootOrder: ["g1"],
      childOrder: {},
      activeNodeId: "g1",
    } as never;
    const seen: unknown[][] = [];
    const deps: GraphJobDeps = {
      getState: () => noteState,
      updateFloatingNotes: (n, notes) => void seen.push([n, notes]),
    };
    const out = executeAddFloatingNote(job("add-note", { node_id: "g1", text: "hello" }), deps);
    const note = out.result.note as { id?: string; color?: string; x?: number; y?: number; text?: string };
    const stored = (seen[0]?.[1] as unknown[]) ?? [];
    check(
      "E17 floating note defaults: yellow, cascade position after existing notes, appended last",
      note.color === "yellow" && note.x === 72 && note.y === 72 && note.text === "hello" &&
        stored.length === 3 && (stored[2] as { x?: number }).x === 72 &&
        eq(out.created, { note_id: note.id }),
      j({ out, seen }),
    );
    let negMsg = "";
    try {
      executeAddFloatingNote(job("add-note", { node_id: "g1", text: "hi", x: -1 }), deps);
    } catch (e) {
      negMsg = e instanceof Error ? e.message : String(e);
    }
    let blankMsg = "";
    try {
      executeAddFloatingNote(job("add-note", { node_id: "g1", text: "   " }), deps);
    } catch (e) {
      blankMsg = e instanceof Error ? e.message : String(e);
    }
    check(
      "E18 floating note refuses negative coordinates and blank text",
      /“x” must be a finite number/.test(negMsg) && /must not be empty/.test(blankMsg) && seen.length === 1,
      j([negMsg, blankMsg]),
    );
  }
}

// ── F: use-project-store pure helpers (evictStateTableCaches had none) ───
{
  check(
    "F1 uniqueNodeId returns the base when free, else the first free -2, -3, ... suffix",
    uniqueNodeId("n", {} as never) === "n" &&
      uniqueNodeId("n", { n: {} } as never) === "n-2" &&
      uniqueNodeId("n", { n: {}, "n-2": {}, "n-3": {} } as never) === "n-4" &&
      uniqueNodeId("n", { other: {} } as never) === "n",
  );
  const st = makeInitialState();
  check(
    "F2 tabTitle precedence: script project name, else file base name, else Untitled",
    tabTitle(st) === "Untitled" &&
      tabTitle({ ...st, projectName: "Proj" }) === "Proj" &&
      tabTitle({ ...st, filePath: "/tmp/report.hlx" }) === "report" &&
      tabTitle({ ...st, projectName: "Proj", filePath: "/tmp/report.hlx" }) === "Proj",
    j([tabTitle(st), tabTitle({ ...st, filePath: "/tmp/report.hlx" })]),
  );
  const tabsState: any = {
    tabs: {
      a: { ...st, projectName: "Same", filePath: null, isDirty: false },
      b: { ...st, projectName: "Same", filePath: "/x.hlx", isDirty: true },
      c: { ...st, projectName: null, filePath: null, isDirty: false },
    },
    order: ["a", "b", "c"],
    activeId: "b",
  };
  check(
    "F3 tabInfos numbers duplicate titles, carries dirty flags and the active marker",
    eq(tabInfos(tabsState), [
      { id: "a", title: "Same", filePath: null, isDirty: false, active: false },
      { id: "b", title: "Same (2)", filePath: "/x.hlx", isDirty: true, active: true },
      { id: "c", title: "Untitled", filePath: null, isDirty: false, active: false },
    ]),
    j(tabInfos(tabsState)),
  );
  const infos = tabInfos(tabsState);
  check(
    "F4 adjacentProjectTab wraps both ways, and is undefined with no active tab",
    adjacentProjectTab(infos, "next") === "c" &&
      adjacentProjectTab(infos, "previous") === "a" &&
      adjacentProjectTab([{ id: "a", active: false }], "next") === undefined &&
      adjacentProjectTab([{ id: "a", active: true }], "previous") === "a",
  );
  let evictThrew = "";
  try {
    evictStateTableCaches(st);
    evictStateTableCaches({ ...st, past: [{ label: "x", content: st }], future: [{ label: "y", content: st }] } as never);
  } catch (e) {
    evictThrew = e instanceof Error ? e.message : String(e);
  }
  check(
    "F5 evictStateTableCaches runs clean over empty and past/future-bearing states (memo invalidation only)",
    evictThrew === "" && st.past.length === 0 && st.future.length === 0,
    evictThrew,
  );
}

console.log(`\nplane23/c: ${passed} passed / ${failed} failed / 0 skipped`);
if (failed > 0) {
  console.log("failures:\n" + failures.map((f) => ` - ${f}`).join("\n"));
}
process.exit(failed > 0 ? 1 : 0);
