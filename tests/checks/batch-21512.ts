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
import type { ProjectNode } from "../../src/store/types";
import { reducer, type ProjectState } from "../../src/store/use-project-store";
import { SHORTCUT_GROUPS } from "../../src/lib/shortcuts-catalog";
import { SMALL_INPUT_PARSERS } from "../../src/lib/cap-registry";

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
    node.notes = "<script>alert(1)</script>\n    indented code\n1. numbered";
    const md = formatProjectReportMarkdown({
      nodes: { t1: node },
      rootOrder: ["t1"],
      childOrder: {},
    });
    ok(md.includes("\\<script>"), md);
    ok(md.includes("    \\indented code"), md);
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

  // ── sweep-158 lane 5 (folders/notes/UI) pins ─────────────────────
  check("sweep 158: note bold shortcut is not eaten by the sidebar menu", () => {
    const menu = readFileSync("src/app-menu.ts", "utf8");
    ok(
      menu.includes('...(typing ? {} : { accelerator: "CmdOrCtrl+B" })'),
      "sidebar accelerator dropped while typing",
    );
    const toolbar = readFileSync("src/components/note-format.tsx", "utf8");
    ok(toolbar.includes("formatShortcut(`CmdOrCtrl+${label}`, isMac)"), "toolbar title is platform-formatted");
    ok(!toolbar.includes("(⌘${label})"), "no hardcoded ⌘ in toolbar title");
    const items = SHORTCUT_GROUPS.flatMap((g) => g.items);
    for (const [label, accelerator] of [
      ["Bold (in a note)", "CmdOrCtrl+B"],
      ["Italic (in a note)", "CmdOrCtrl+I"],
      ["Underline (in a note)", "CmdOrCtrl+U"],
    ] as const)
      ok(items.some((i) => i.label === label && i.accelerator === accelerator), `${label} in catalog`);
  });

  check("sweep 158: transient folder unfold leaves dirty/undo/revision untouched", () => {
    const state = {
      nodes: {},
      rootOrder: [],
      childOrder: {},
      activeNodeId: null,
      recentNodeIds: [],
      selector: null,
      filePath: null,
      isDirty: false,
      revision: 0,
      openError: null,
      past: [],
      future: [],
      tableFolders: [{ id: "f1", name: "Assays", color: "blue", collapsed: true }],
    } as ProjectState;
    const unfolded = reducer(state, {
      type: "setFolderCollapsed",
      folderId: "f1",
      collapsed: false,
      transient: true,
    });
    strictEqual(unfolded.tableFolders?.[0]?.collapsed, undefined);
    strictEqual(unfolded.isDirty, false, "auto-unfold does not dirty");
    strictEqual(unfolded.past.length, 0, "auto-unfold is not undoable");
    strictEqual(unfolded.revision, 0, "auto-unfold does not bump revision");
    const folded = reducer(unfolded, { type: "setFolderCollapsed", folderId: "f1", collapsed: true });
    strictEqual(folded.isDirty, true, "manual fold stays persisted/dirtying");
    strictEqual(folded.past.length, 1, "manual fold is one undo step");
    const sidebar = readFileSync("src/components/project-sidebar.tsx", "utf8");
    ok(sidebar.includes("setFolderCollapsed(folder.id, false, true)"), "auto-unfold dispatches transient");
  });

  check("sweep 158: bold inside italic parses and round-trips", () => {
    deepStrictEqual(parseNoteFormat("*italic **both***"), [
      { text: "italic ", italic: true },
      { text: "both", bold: true, italic: true },
    ]);
    strictEqual(stripNoteFormat("*italic **both***"), "italic both");
    const toggled = toggleNoteFormat("*italic both*", 8, 12, "bold");
    strictEqual(toggled.text, "*italic **both***");
    deepStrictEqual(parseNoteFormat(toggled.text), [
      { text: "italic ", italic: true },
      { text: "both", bold: true, italic: true },
    ]);
    // The mirror nesting still parses as before.
    deepStrictEqual(parseNoteFormat("**bold *both***"), [
      { text: "bold ", bold: true },
      { text: "both", bold: true, italic: true },
    ]);
  });

  check("sweep 158: italic toggle on bold+italic strips one star", () => {
    strictEqual(toggleNoteFormat("***x***", 0, 7, "italic").text, "**x**");
    strictEqual(toggleNoteFormat("***x***", 3, 4, "italic").text, "**x**");
    strictEqual(toggleNoteFormat("***x***", 0, 7, "bold").text, "*x*");
    strictEqual(toggleNoteFormat("***x***", 3, 4, "bold").text, "*x*");
    // Bold alone still wraps as italic, never strips.
    strictEqual(toggleNoteFormat("**x**", 0, 5, "italic").text, "***x***");
    strictEqual(toggleNoteFormat("**x**", 2, 3, "italic").text, "***x***");
  });

  check("sweep 158: format focus request is cleared once handled (source pin)", () => {
    // Headless spec owed: no DOM harness here, so pin the wiring —
    // the panel clears after the frame, the layout owns the clear.
    const panel = readFileSync("src/views/graphs/format-panel.tsx", "utf8");
    ok(panel.includes("clearFocusSection();"), "panel clears handled focus request");
    const layout = readFileSync("src/store/use-layout.tsx", "utf8");
    ok(layout.includes("clearFocusSection"), "layout exposes clearFocusSection");
  });

  check("sweep 158: Alt+Arrow reorder and folder keyboard walk (source pins)", () => {
    // Headless spec owed for the walk/reorder interaction itself.
    const sidebar = readFileSync("src/components/project-sidebar.tsx", "utf8");
    ok(
      sidebar.includes("grouped.find((g) => g.folder.id === tableNode.folderId)"),
      "Alt+Arrow section is the table's own folder",
    );
    ok(sidebar.includes("focusedFolderId"), "folder rows hold a keyboard cursor");
    ok(sidebar.includes("`folder:${folder.id}`"), "folder rows are in the walk");
    ok(sidebar.includes("setRenaming(`folder:${focusedFolder.id}`)"), "Enter renames the folder");
    ok(sidebar.includes("if (folder) return folderMenu(folder);"), "Menu key opens the folder menu");
    ok(
      sidebar.split("input?.select();").length - 1 >= 2,
      "duplicate folder rename refocuses+selects like a sheet rename",
    );
  });

  check("sweep 158: column-resize pointercancel commits nothing (source pin)", () => {
    const grid = readFileSync("src/views/tables/grid.tsx", "utf8");
    const resize = grid.slice(grid.indexOf("const resizeHandle"), grid.indexOf("onDoubleClick", grid.indexOf("const resizeHandle")));
    ok(resize.includes('window.addEventListener("pointercancel", onCancel)'), "cancel has its own handler");
    ok(!resize.includes('window.addEventListener("pointercancel", onUp)'), "cancel never commits widths");
  });

  check("sweep 158: note-format cap declaration names file-loaded, depth-bounded parse", () => {
    const declared = SMALL_INPUT_PARSERS["src/lib/note-format.ts:parseNoteFormat"];
    ok(declared?.includes("loaded from a capped project file"), declared);
    ok(declared?.includes("depth-bounded"), declared);
    // One level per marker kind, all three nested:
    deepStrictEqual(parseNoteFormat("**a *b __c__ d* e**"), [
      { text: "a ", bold: true },
      { text: "b ", bold: true, italic: true },
      { text: "c", bold: true, italic: true, underline: true },
      { text: " d", bold: true, italic: true },
      { text: " e", bold: true },
    ]);
  });
}
