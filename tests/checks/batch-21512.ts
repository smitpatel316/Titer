/// <reference types="node" />
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { CheckRegistrar } from "./types";
import { groupTablesByFolder, parseTableFolders, uniqueFolderName } from "../../src/lib/table-folders";
import { parseNoteFormat, stripNoteFormat, toggleNoteFormat } from "../../src/lib/note-format";
import { graphElementSection } from "../../src/views/graphs/graph-element-target";
import { parseProjectText, serializeProjectFile, type ProjectFilePayload } from "../../src/lib/project-file";
import { mergeProjects } from "../../src/lib/project-merge";
import { collectGraphsLayoutsNotWritten, formatWriteReport } from "../../src/lib/prism-write-report";
import { formatProjectReportMarkdown } from "../../src/lib/project-report";
import { formatFileLossReport, writeLossReport } from "../../src/lib/import-loss-summary";
import type { ProjectNode } from "../../src/store/types";
import { conclusionOf } from "../../src/stats/report/conclusion";

const table = (id: string, name: string, folderId?: string): ProjectNode =>
  ({
    id,
    type: "table",
    name,
    parentId: null,
    tableType: "column",
    data: { columns: ["", "Y1"], rows: [["A", "1"]] },
    ...(folderId ? { folderId } : {}),
  }) as ProjectNode;

export function registerBatch21512Checks(check: CheckRegistrar): void {
  check("seq 954: folder parse validates, dedupes, defaults color", () => {
    const { folders, dropped } = parseTableFolders([
      { id: "f1", name: "Assays", color: "green", collapsed: true },
      { id: "f1", name: "Dupe", color: "red" },
      { id: "f2", name: "  ", color: "red" },
      { id: "f3", name: "Odd", color: "chartreuse" },
      "junk",
    ]);
    deepStrictEqual(folders, [
      { id: "f1", name: "Assays", color: "green", collapsed: true },
      { id: "f3", name: "Odd", color: "blue" },
    ]);
    strictEqual(dropped, 3);
    strictEqual(uniqueFolderName("Assays", folders), "Assays (2)");
    strictEqual(uniqueFolderName("  ", folders), "Folder");
  });

  check("seq 954: grouping keeps order, dangling folderId is ungrouped", () => {
    const folders = [{ id: "f1", name: "Assays", color: "blue" as const }];
    const grouped = groupTablesByFolder(
      [{ id: "a", folderId: "f1" }, { id: "b" }, { id: "c", folderId: "gone" }, { id: "d", folderId: "f1" }],
      folders,
    );
    deepStrictEqual(grouped[0].tables.map((t) => t.id), ["a", "d"]);
    deepStrictEqual(grouped.ungrouped.map((t) => t.id), ["b", "c"]);
  });

  check("seq 954: folders round-trip the project file; dangling links drop", () => {
    const payload = {
      nodes: { t1: table("t1", "Doses", "f1"), t2: table("t2", "Loose", "gone") },
      rootOrder: ["t1", "t2"],
      childOrder: {},
      activeNodeId: "t1",
      tableFolders: [{ id: "f1", name: "Assays", color: "green" as const, collapsed: true }],
    };
    const parsed = parseProjectText(serializeProjectFile(payload));
    ok(!("error" in parsed));
    const back = (parsed as { project: ProjectFilePayload }).project;
    deepStrictEqual(back.tableFolders, payload.tableFolders);
    strictEqual(back.nodes.t1.folderId, "f1");
    strictEqual(back.nodes.t2.folderId, undefined);
  });

  check("seq 954: merge remaps folders with fresh ids and unique names", () => {
    const current = {
      nodes: { t1: table("t1", "Doses", "f1") },
      rootOrder: ["t1"],
      childOrder: {},
      activeNodeId: "t1",
      tableFolders: [{ id: "f1", name: "Assays", color: "blue" as const }],
    };
    const incoming = {
      nodes: { t9: table("t9", "Doses", "f1") },
      rootOrder: ["t9"],
      childOrder: {},
      activeNodeId: "t9",
      tableFolders: [{ id: "f1", name: "Assays", color: "red" as const }],
    };
    const merged = mergeProjects(current, incoming, "other.hlx");
    strictEqual(merged.tableFolders?.length, 2);
    const names = merged.tableFolders!.map((f) => f.name).sort();
    deepStrictEqual(names, ["Assays", "Assays (2)"]);
    const mergedTable = Object.values(merged.nodes).find((n) => n.name.includes("Doses") && n.id !== "t1")!;
    ok(mergedTable.folderId && mergedTable.folderId !== "f1", "incoming folder id remapped");
    ok(merged.tableFolders!.some((f) => f.id === mergedTable.folderId), "grouping survives merge");
  });

  check("seq 954/289: write report names folders not written", () => {
    const collected = collectGraphsLayoutsNotWritten({
      nodes: {},
      rootOrder: [],
      childOrder: {},
      tableFolders: [{ id: "f1", name: "Assays" }],
    });
    deepStrictEqual(collected.foldersNotWritten, ["Assays"]);
    const text = formatWriteReport({
      tables: ["Doses"],
      analyses: [],
      analysesNotWritten: [],
      foldersNotWritten: ["Assays"],
      infoSheets: [],
      issues: [],
    });
    ok(text.includes("Table folders not written: 1 — Assays"), text);
  });

  check("seq 956: double-click classifier maps elements to sections", () => {
    const el = (classes: string) => ({
      closest: (sel: string) =>
        sel.split(",").some((s) => classes.split(" ").includes(s.trim().replace(/^\./, ""))) ||
        (sel === "[data-drawing-object]" && classes.includes("drawing"))
          ? {}
          : null,
    });
    strictEqual(graphElementSection(el("xtitle")), "Axes");
    strictEqual(graphElementSection(el("ytick")), "Axes");
    strictEqual(graphElementSection(el("gtitle")), "Text");
    strictEqual(graphElementSection(el("legend")), "Text");
    strictEqual(graphElementSection(el("scatterlayer")), "Series");
    strictEqual(graphElementSection(el("barlayer")), "Series");
    strictEqual(graphElementSection(el("drawing scatterlayer")), null);
    strictEqual(graphElementSection(el("draglayer")), null);
    strictEqual(graphElementSection(null), null);
  });

  check("seq 961: note format parses, nests, escapes, strips", () => {
    deepStrictEqual(parseNoteFormat("a **bold *both*** c"), [
      { text: "a " },
      { text: "bold ", bold: true },
      { text: "both", bold: true, italic: true },
      { text: " c" },
    ]);
    deepStrictEqual(parseNoteFormat("__under__ and \\*literal\\*"), [
      { text: "under", underline: true },
      { text: " and *literal*" },
    ]);
    deepStrictEqual(parseNoteFormat("**unclosed"), [{ text: "**unclosed" }]);
    strictEqual(stripNoteFormat("**a** *b* __c__"), "a b c");
    deepStrictEqual(toggleNoteFormat("hello world", 6, 11, "bold"), {
      text: "hello **world**",
      start: 8,
      end: 13,
    });
    deepStrictEqual(toggleNoteFormat("hello **world**", 8, 13, "bold"), {
      text: "hello world",
      start: 6,
      end: 11,
    });
    // Italic toggle on bold text wraps, never strips one star.
    strictEqual(toggleNoteFormat("**x**", 0, 5, "italic").text, "***x***");
  });

  check("sweep 158: report escaping covers HTML, indent, backslash links", () => {
    const node = table("t1", "Doses");
    node.notes = "<script>alert(1)</script>\n    indented code\n1. numbered\n***\n___\n| a | b |";
    const md = formatProjectReportMarkdown({
      nodes: { t1: node },
      rootOrder: ["t1"],
      childOrder: {},
    });
    ok(md.includes("\\<script>"), md);
    // Sweep 158: dedented out of the indented code block (the old
    // "    \\indented" pin asserted the defective rendering).
    ok(md.includes("\n   indented code"), md);
    ok(!md.includes("    \\indented"), md);
    ok(md.includes("\\***"), md);
    ok(md.includes("\\___"), md);
    ok(md.includes("\\| a | b |"), md);
    ok(md.includes("1\\. numbered"), md);
  });

  check("sweep 158: source pins for identity and conclusion fixes", () => {
    const cli = readFileSync("src-tauri/src/cli.rs", "utf8");
    ok(!cli.includes("entry_identity(out) == handle_identity(file)"), "None==None never matches");
    strictEqual(cli.split("matches!((entry_identity(out), handle_identity(file))").length - 1, 2);
    const conclusion = readFileSync("src/stats/report/conclusion.ts", "utf8");
    ok(conclusion.includes("const shareOf = acrossCols ? table.titles[complete[0]"), "transposed trend names first complete row");
    ok(conclusion.includes("top && top.count > 0"), "empty frequency bins say no values");
    const rustReport = readFileSync("src-tauri/src/cli_report.rs", "utf8");
    ok(rustReport.includes("to_ascii_lowercase()"), "rust link scheme case-insensitive");
  });

  check("seq 954/956/961: UI wiring pins", () => {
    const sidebar = readFileSync("src/components/project-sidebar.tsx", "utf8");
    ok(sidebar.includes("Move to Folder"), "table menu moves to folder");
    ok(sidebar.includes("New Folder…"), "new folder affordance");
    ok(sidebar.includes("sidebar-row:folder::"), "folder drop target");
    const graph = readFileSync("src/views/graphs/graph-view.tsx", "utf8");
    ok(graph.includes("graphElementSection(e.target)"), "dblclick classifies");
    ok(graph.includes("openFormatSection(section)"), "dblclick opens section");
    const floating = readFileSync("src/components/floating-notes.tsx", "utf8");
    ok(floating.includes("<FormattedNoteText"), "floating notes render runs");
    const inspector = readFileSync("src/components/inspector.tsx", "utf8");
    ok(inspector.includes("Note preview"), "inspector note preview");
  });

  // sweep-158 conclusions lane: behavioral pins for conclusionOf
  // (chi trend, survival, smooth, ANOVA trend, p-value stack,
  // binding/enzyme, dose-response-special, remove-baseline).
  check("sweep 158 conclusions: chi trend uses complete rows, weighted direction", () => {
    const concl = (type: string, params: unknown, result: unknown, analyzed: unknown, table: unknown) =>
      conclusionOf(type as never, params as never, result as never, analyzed as never, table as never);
    const col = (name: string, byRow: (number | null)[]) => ({
      name,
      byRow,
      values: byRow.filter((v) => v != null),
    });
    // Incomplete first row; complete shares .9/.1/.2/.8 with totals
    // 10/1000/1000/10 — unweighted slope falls, Cochran–Armitage rises.
    const text = concl(
      "chi-square",
      {},
      {
        stats: [
          { label: "P value", value: 0.01 },
          { label: "Chi-square for trend", value: 9 },
          { label: "P value (test for trend)", value: 0.003 },
        ],
        groups: [],
        notes: "",
      },
      { sets: [{ name: "Yes", n: 317 }, { name: "No", n: 1703 }] },
      {
        titles: ["Incomplete", "R1", "R2", "R3", "R4"],
        columns: [col("Yes", [null, 9, 100, 200, 8]), col("No", [5, 1, 900, 800, 2])],
        sets: [],
      },
    );
    ok(text?.includes("rises steadily down the rows"), text);
    // Transposed: 2 complete rows x 3 columns plus an incomplete row —
    // orientation and the named row come from the complete matrix.
    const across = concl(
      "chi-square",
      {},
      {
        stats: [
          { label: "P value", value: 0.01 },
          { label: "Chi-square for trend", value: 9 },
          { label: "P value (test for trend)", value: 0.003 },
        ],
        groups: [],
        notes: "",
      },
      { sets: [{ name: "A", n: 30 }, { name: "B", n: 30 }, { name: "C", n: 30 }] },
      {
        titles: ["Incomplete", "Event", "None"],
        columns: [col("A", [null, 1, 9]), col("B", [3, 5, 5]), col("C", [4, 9, 1])],
        sets: [],
      },
    );
    ok(across?.includes("“Event”") && across.includes("across the columns"), across);
  });

  check("sweep 158 conclusions: survival trend with unreached median is neutral", () => {
    const text = conclusionOf(
      "survival" as never,
      {} as never,
      {
        stats: [{ label: "P value", value: 0.01 }],
        groups: [],
        notes: "",
        subtitle: "Log-rank test for trend",
        survivalGroups: [
          { group: "A", median: 100 },
          { group: "B", median: 90 },
          { group: "C", median: null },
        ],
      } as never,
      undefined as never,
      { titles: [], columns: [], sets: [] } as never,
    );
    ok(text?.includes("longer or shorter"), text);
    ok(!text?.includes("gets shorter"), text);
  });

  check("sweep 158 conclusions: smooth/differentiate claims only its operation", () => {
    const text = conclusionOf(
      "smooth-differentiate-integrate" as never,
      {} as never,
      { stats: [{ label: "First derivative(Y) — N", value: 9 }], groups: [], notes: "" } as never,
      undefined as never,
      { titles: [], columns: [], sets: [] } as never,
    );
    ok(text?.includes("The first derivative was computed for “Y”"), text);
    ok(!text?.includes("smoothed curve, its slope and its area"), text);
  });

  check("sweep 158 conclusions: ANOVA trend log scale and null P", () => {
    const base = (trendP: number | null) =>
      conclusionOf(
        "anova" as never,
        { lognormal: true } as never,
        {
          stats: [
            { label: "P value", value: 0.01 },
            { label: "Slope (test for linear trend)", value: 0.2 },
            { label: "P value (linear trend)", value: trendP },
          ],
          groups: [{ name: "A" }, { name: "B" }, { name: "C" }],
          notes: "",
        } as never,
        undefined as never,
        { titles: [], columns: [], sets: [] } as never,
      );
    const logText = base(0.01);
    ok(logText?.includes("on the log scale"), logText);
    const nullText = base(null);
    ok(nullText?.includes("could not be computed"), nullText);
    ok(!nullText?.includes("don't show a linear trend"), nullText);
  });

  check("sweep 158 conclusions: p-value stack discoveries, capped list", () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({
      label: `Row ${i + 1}`,
      rank: i + 1,
      p: 0.001,
      adjusted: 0.01,
      flagged: true,
    }));
    const text = conclusionOf(
      "p-value-stack" as never,
      {} as never,
      { stats: [], groups: [], notes: "", pValueRows: rows, pValueFlagLabel: "Discovery" } as never,
      undefined as never,
      { titles: [], columns: [], sets: [] } as never,
    );
    ok(text?.includes("are discoveries"), text);
    ok(text?.includes("and 2 more"), text);
    ok(!text?.includes("remain significant"), text);
  });

  check("sweep 158 conclusions: binding two-site/kinetics and Morrison Kiapp", () => {
    const coef = (term: string, estimate: number) => ({
      term,
      estimate,
      stdError: null,
      t: null,
      p: null,
      low: estimate / 2,
      high: estimate * 2,
    });
    const twoSite = conclusionOf(
      "binding-saturation" as never,
      {} as never,
      {
        stats: [],
        groups: [],
        notes: "",
        coefficients: [coef("BmaxHi", 60), coef("KdHi", 1), coef("BmaxLo", 40), coef("KdLo", 50)],
      } as never,
      undefined as never,
      { titles: [], columns: [], sets: [] } as never,
    );
    ok(twoSite?.includes("BmaxHi") && twoSite.includes("KdLo"), twoSite);
    const kinetics = conclusionOf(
      "binding-kinetics" as never,
      {} as never,
      {
        stats: [{ label: "Half-life", value: 7 }],
        groups: [],
        notes: "",
        coefficients: [coef("Kobs", 0.1)],
      } as never,
      undefined as never,
      { titles: [], columns: [], sets: [] } as never,
    );
    ok(kinetics?.includes("Kobs") && kinetics.includes("half-life"), kinetics);
    const morrison = conclusionOf(
      "enzyme-inhibition" as never,
      {} as never,
      { stats: [], groups: [], notes: "", coefficients: [coef("Kiapp", 3)] } as never,
      undefined as never,
      { titles: [], columns: [], sets: [] } as never,
    );
    ok(morrison?.includes("Kiapp"), morrison);
  });

  check("sweep 158 conclusions: dose Kb units/series, slope note, baseline wording", () => {
    const dose = (notes: string) =>
      conclusionOf(
        "dose-response-special" as never,
        {} as never,
        {
          stats: [
            { label: "EC50 (control)", value: 10 },
            { label: "Kb (nM)", value: 5 },
            { label: "Dose ratio (B = 10 nM)", value: 3 },
          ],
          groups: [],
          notes,
        } as never,
        undefined as never,
        { titles: [], columns: [], sets: [] } as never,
      );
    const plain = dose("");
    ok(plain?.includes("Kb = 5 nM") && plain.includes("for “B = 10 nM”"), plain);
    const flagged = dose("Schild slope ≠ 1 — antagonism may not be simply competitive; the pA2 is not a pKb.");
    ok(flagged?.includes("not a Kb") && !flagged.includes("giving Kb"), flagged);
    const baseline = conclusionOf(
      "remove-baseline" as never,
      { baselineMethod: "mean-first-n" } as never,
      { stats: [{ label: "Baseline for “Y”", value: 2 }], groups: [], notes: "" } as never,
      undefined as never,
      { titles: [], columns: [], sets: [] } as never,
    );
    ok(baseline && !baseline.includes("starts from zero"), baseline);
  });

  check("sweep 158: drawing Cut deletes only the snapshot it copied", () => {
    const src = readFileSync("src/components/drawing-objects.tsx", "utf8");
    // Snapshot taken at copy time, payload serialized with it.
    ok(src.includes("const payload = serializeDrawingTransfer(current, ids);"), "payload serialized at copy time");
    ok(src.includes("fingerprint: JSON.stringify(o)"), "snapshot fingerprints each object");
    // Delete only untouched, still-selected snapshot objects.
    ok(src.includes("if (currentObject !== snap.object) continue;"), "edited/moved object (new identity) left alone");
    ok(src.includes("JSON.stringify(currentObject) !== snap.fingerprint"), "in-place edit left alone");
    ok(src.includes("!sel.includes(id)"), "deselected object left alone");
    ok(!src.includes("for (const id of ids) deleteDrawingObject"), "no unconditional delete of cut ids");
    // Writes land in start order: a slow Cut cannot overwrite a later Copy.
    ok(src.includes("clipboardWriteChainRef.current.then(() => clipboard.writeText(payload))"), "clipboard writes chained in order");
  });


  // ── sweep-158 (report escaping lane) ─────────────────────────────
  check("sweep-158: mdCell names are text, not link/emphasis/HTML", () => {
    const node = table("t1", "[x](https://example.org) **Bold** <b>Y</b> a_b `c`");
    (node as { floatingNotes?: unknown }).floatingNotes = [{ id: "fn1", text: "see note", link: "see [fig] *2*" }];
    const md = formatProjectReportMarkdown({ nodes: { t1: node }, rootOrder: ["t1"], childOrder: {} });
    ok(md.includes("### \\[x\\](https://example.org) \\*\\*Bold\\*\\* \\<b\\>Y\\</b\\> a\\_b \\`c\\`"), md);
    ok(md.includes("(see \\[fig\\] \\*2\\*)"), md);
  });

  check("sweep-158: demoteHeadings demotes every level, capped at h6", () => {
    const node = {
      id: "a1",
      type: "analysis",
      name: "Fit",
      parentId: null,
      cachedResult: {
        testType: "compare-two-groups",
        subtitle: "",
        summary: "",
        stats: [],
        groups: [],
        notes: "### Deep\n#### Deeper\n##### Deepest",
        analyzed: { sets: [{ name: "[A] *ctrl*", n: 3 }], how: "vs", detail: "", left: [] },
      },
    } as unknown as ProjectNode;
    const md = formatProjectReportMarkdown({ nodes: { a1: node }, rootOrder: ["a1"], childOrder: {} });
    ok(md.includes("\n##### Deep\n"), md);
    ok(md.includes("\n###### Deeper\n"), md);
    ok(md.includes("\n###### Deepest"), md);
    ok(!md.includes("\n#### Deeper"), md);
    ok(md.includes("\\[A\\] \\*ctrl\\* (n = 3)"), md);
  });

  check("sweep-158: table folders named once per human report", () => {
    const folderIssue = {
      severity: "warning" as const,
      message: "Table folders not written (1): Assays — a .prism file carries no Titer table folders; the tables are written, ungrouped.",
    };
    const writeText = formatWriteReport({
      tables: ["Doses"],
      analyses: [],
      analysesNotWritten: [],
      foldersNotWritten: ["Assays"],
      infoSheets: [],
      issues: [folderIssue],
    });
    strictEqual(writeText.split("Assays").length - 1, 1, writeText);
    const loss = writeLossReport(
      {
        tables: ["Doses"],
        analyses: [],
        analysesNotWritten: [],
        foldersNotWritten: ["Assays"],
        infoSheets: [],
        issues: [folderIssue],
      },
      "study.hlx",
      "study.prism",
    );
    strictEqual(loss.warnings.length, 0);
    const lossText = formatFileLossReport(loss);
    strictEqual(lossText.split("Assays").length - 1, 1, lossText);
    // Writers no longer emit the duplicate issue at all.
    for (const writer of ["src/lib/prism-write.ts", "src/lib/pzfx-write.ts"]) {
      const src = readFileSync(writer, "utf8");
      ok(!src.includes("Table folders not written (${"), writer);
    }
  });
}
