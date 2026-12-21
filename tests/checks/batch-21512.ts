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
    ok(conclusion.includes("const shareOf = acrossCols ? table.titles[0]"), "transposed trend names first row");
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
