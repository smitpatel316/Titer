/// <reference types="node" />
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { CheckRegistrar } from "./types";
import {
  groupTablesByFolder,
  parseTableFolders,
  toggleManualFold,
  transitionManualFolds,
  uniqueFolderName,
  type ManualFoldState,
} from "../../src/lib/table-folders";
import { parseNoteFormat, stripNoteFormat, toggleNoteFormat } from "../../src/lib/note-format";
import { graphElementSection } from "../../src/views/graphs/graph-element-target";
import { parseProjectText, serializeProjectFile, type ProjectFilePayload } from "../../src/lib/project-file";
import { mergeProjects } from "../../src/lib/project-merge";
import { collectGraphsLayoutsNotWritten, formatWriteReport } from "../../src/lib/prism-write-report";
import { formatProjectReportMarkdown } from "../../src/lib/project-report";
import { formatFileLossReport, writeLossReport } from "../../src/lib/import-loss-summary";
import type { ProjectNode } from "../../src/store/types";
import { conclusionOf } from "../../src/stats/report/conclusion";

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
    node.notes = "<script>alert(1)</script>\n    indented code\n1. numbered\n***\n___\n| a | b |";
    const md = formatProjectReportMarkdown({
      nodes: { t1: node },
      rootOrder: ["t1"],
      childOrder: {},
    });
    ok(md.includes("\\<script\\>"), md);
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
    strictEqual(cli.split("matches!((fallback_path_identity(out), handle_identity(file))").length - 1, 2);
    const conclusion = readFileSync("src/stats/report/conclusion.ts", "utf8");
    ok(conclusion.includes("table.titles[complete[0] ?? 0] || `Row ${(complete[0] ?? 0) + 1}`"), "transposed trend names first complete row (sweep 159 fallback)");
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
    ok(src.includes("if (currentObject !== snap.object) return false;"), "edited/moved object (new identity) left alone (sweep 159 pre-validate)");
    ok(src.includes("if (index !== snap.index) return false;"), "cut snapshot carries z-order index (sweep 159)");
    ok(src.includes("return JSON.stringify(currentObject) === snap.fingerprint;"), "in-place edit left alone (sweep 159 pre-validate)");
    ok(src.includes("!sel.includes(id)"), "deselected object left alone");
    ok(!src.includes("for (const id of ids) deleteDrawingObject"), "no unconditional delete of cut ids");
    // Writes land in start order: a slow Cut cannot overwrite a later Copy.
    ok(src.includes("clipboardChain.then(() => clipboard.writeText(payload))"), "clipboard writes chained in order (module chain, sweep 159)");
    ok(src.includes("clipboardChain.then(() => clipboard.readText())"), "paste read queues behind pending writes (sweep 159)");
  });


  // ── sweep-158 (report escaping lane) ─────────────────────────────
  check("sweep-158: mdCell names are text, not link/emphasis/HTML", () => {
    const node = table("t1", "[x](https://example.org) **Bold** <b>Y</b> a_b `c`");
    (node as { floatingNotes?: unknown }).floatingNotes = [{ id: "fn1", text: "see note", link: "see [fig] *2*" }];
    const md = formatProjectReportMarkdown({ nodes: { t1: node }, rootOrder: ["t1"], childOrder: {} });
    ok(md.includes("### \\[x\\](https://example.org) \\*\\*Bold\\*\\* \\<b\\>Y\\</b\\> a\\_b \\`c\\`"), md);
    ok(md.includes("(see \\[fig\\] \\*2\\*)"), md);
  });

  check("sweep-159: result notes are escaped text, never headings (supersedes demoteHeadings pin)", () => {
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
    ok(md.includes("\\### Deep"), md);
    ok(md.includes("\\#### Deeper"), md);
    ok(md.includes("\\##### Deepest"), md);
    ok(!md.includes("\n### Deep"), md);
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

  // ── sweep-158 lane 5 (folders/notes/UI) pins ─────────────────────
  check("sweep 158: note bold shortcut is not eaten by the sidebar menu", () => {
    const menu = readFileSync("src/app-menu.ts", "utf8");
    ok(
      menu.includes('...(noteTyping ? {} : { accelerator: "CmdOrCtrl+B" })'),
      "sidebar accelerator dropped only while note-typing (sweep 159)",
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
      lastChange: null,
      tableFolders: [{ id: "f1", name: "Assays", color: "blue", collapsed: true }],
    } as ProjectState;
    const unfolded = reducer(state, {
      type: "setFolderCollapsed",
      folderId: "f1",
      collapsed: false,
      transient: true,
    });
    // Sweep 159: transient unfold is display-only state outside
    // Content — the persisted folder stays collapsed, so save/MCP
    // and undo snapshots never see it open.
    strictEqual(unfolded.tableFolders?.[0]?.collapsed, true, "persisted folder stays collapsed");
    strictEqual(unfolded.transientUnfoldedFolderIds?.includes("f1"), true, "transient unfold recorded");
    strictEqual(unfolded.isDirty, false, "auto-unfold does not dirty");
    strictEqual(unfolded.past.length, 0, "auto-unfold is not undoable");
    strictEqual(unfolded.revision, 0, "auto-unfold does not bump revision");
    const folded = reducer(unfolded, { type: "setFolderCollapsed", folderId: "f1", collapsed: true });
    strictEqual(folded.transientUnfoldedFolderIds?.includes("f1"), false, "manual fold clears transient display state");
    strictEqual(folded.isDirty, false, "folding a transiently-open folder does not dirty");
    strictEqual(folded.past.length, 0, "folding a transiently-open folder is not an undo step");
    const sidebar = readFileSync("src/components/project-sidebar.tsx", "utf8");
    ok(
      sidebar.includes("setFolderCollapsed(autoUnfoldFolderId, false, true)"),
      "auto-unfold dispatches transient (sweep 160 active-folder form)",
    );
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

  check("sweep 159: AppImage squashfs validation + staged hash (CodeRabbit #477)", () => {
    const sh = readFileSync("scripts/build-linux-appimage.sh", "utf8");
    ok(sh.includes("hsqs"), "squashfs magic scanned");
    ok(sh.includes("bytes_used"), "superblock bytes_used validated");
    ok(sh.includes("hashlib.sha256(data).hexdigest()"), "built digest hashes the validated bytes (sweep 160)");
    ok(sh.includes('sha256sum < "$STAGED_TMP"'), "staged digest is filename-independent");
    ok(sh.includes("does not match built AppImage"), "staged copy compared to built hash");
  });

  check("sweep 159: transient folder unfold never persists (source pin)", () => {
    const store = readFileSync("src/store/use-project-store.tsx", "utf8");
    ok(store.includes("transientUnfoldedFolderIds"), "transient unfold state exists");
    const sidebar = readFileSync("src/components/project-sidebar.tsx", "utf8");
    ok(sidebar.includes("liveFocusedFolderId"), "stale folder cursor derived from live folders");
    ok(sidebar.includes("data-focused-folder-id"), "focused folder published for Delete routing");
  });

  // ── sweep-160 (UI delete/paste/fold) pins ────────────────────────
  // Headless specs owed for the menu-click, paste-after-unmount and
  // fold-under-active interactions themselves; these pin the wiring.
  check("sweep 160: Delete Sheet never routes to the folder (source pin)", () => {
    const menu = readFileSync("src/app-menu.ts", "utf8");
    const deleteItem = menu.slice(
      menu.indexOf("const deleteItem"),
      menu.indexOf("const deleteFolderItem"),
    );
    ok(
      !deleteItem.includes("titer:delete-focused-folder"),
      "sheet delete action does not dispatch folder deletion",
    );
    ok(
      deleteItem.includes(
        '...(enabled && !folderCursorId ? { accelerator: "CmdOrCtrl+Backspace" } : {})',
      ),
      "sheet accelerator only while enabled and no folder cursor (sole table carries none)",
    );
    ok(menu.includes('text: "Delete Folder"'), "dedicated Delete Folder item");
    ok(
      menu.includes('...(folderCursorId ? { accelerator: "CmdOrCtrl+Backspace" } : {})'),
      "folder item carries the accelerator only while the cursor is live",
    );
    ok(menu.includes("deleteFolderItem,"), "Delete Folder item is in a menu");
    ok(
      menu.includes('attributeFilter: ["data-focused-folder-id"]'),
      "folder cursor tracked across arrow-key moves within the tree",
    );
  });

  check("sweep 160: drawing paste aborts after unmount like Cut (source pin)", () => {
    const src = readFileSync("src/components/drawing-objects.tsx", "utf8");
    const paste = src.slice(
      src.indexOf("const pasteFromClipboard"),
      src.indexOf("const pasteRef"),
    );
    const guard = paste.indexOf("if (!aliveRef.current || nodeIdRef.current !== node.id) return;");
    ok(guard >= 0, "paste mirrors the cut alive/node guard");
    ok(
      guard < paste.indexOf("addDrawingObjects(node.id, pasted)"),
      "guard runs before the paste lands",
    );
    ok(
      paste.includes("clipboardChain.then(() => clipboard.readText())"),
      "paste read still queues on the shared chain",
    );
  });

  check("sweep 160/163: transient unfold re-applies when the folder folds under the active sheet; fold records transition per folder", () => {
    const sidebar = readFileSync("src/components/project-sidebar.tsx", "utf8");
    ok(
      sidebar.includes("}, [activeNodeId, activeFolderId, activeFolderCollapsed]);"),
      "unfold effect keys on the active folder's collapsed state, not only the sheet",
    );
    ok(sidebar.includes("manuallyFoldedRef"), "manual fold is recorded");
    // Sweep 163: transitions live in the pure helper; the sidebar
    // only wires it (behaviour pinned below, not by source text).
    ok(
      sidebar.includes("transitionManualFolds(") && sidebar.includes("toggleManualFold("),
      "sidebar delegates fold-record transitions to the pure helper",
    );
    ok(
      sidebar.includes("useRef<Map<string, string | null>>(new Map())"),
      "manual folds are recorded per folder",
    );
    // Behavioural sequences (sweep 163): fold two folders, switch
    // sheet, move the table, external unfold/refold.
    const folded = (id: string) => ({ id, collapsed: true });
    const open = (id: string) => ({ id, collapsed: false });
    let state: ManualFoldState = { manual: new Map(), prevActiveFolder: null };
    // Fold f1 then f2 by hand while sheet s1 (in f1) is active.
    state = { ...state, manual: toggleManualFold(state.manual, open("f1"), "s1") };
    state = { ...state, manual: toggleManualFold(state.manual, open("f2"), "s1") };
    deepStrictEqual([...state.manual], [["f1", "s1"], ["f2", "s1"]], "folding a second folder keeps the first record");
    // Auto-unfold evaluation for s1 in folded f1: manual fold stands.
    let step = transitionManualFolds(state, {
      activeNodeId: "s1", activeFolderId: "f1", activeFolderCollapsed: true,
      folders: [folded("f1"), folded("f2")],
    });
    strictEqual(step.autoUnfoldFolderId, null, "a manual fold is not fought by the auto-unfold");
    deepStrictEqual([...step.state.manual], [["f1", "s1"], ["f2", "s1"]]);
    state = step.state;
    // External unfold of f1 clears only f1's record; refolding it
    // externally then auto-unfolds (no standing manual intent).
    step = transitionManualFolds(state, {
      activeNodeId: "s1", activeFolderId: "f1", activeFolderCollapsed: false,
      folders: [open("f1"), folded("f2")],
    });
    strictEqual(step.autoUnfoldFolderId, null);
    deepStrictEqual([...step.state.manual], [["f2", "s1"]], "external unfold clears that folder's record only");
    step = transitionManualFolds(step.state, {
      activeNodeId: "s1", activeFolderId: "f1", activeFolderCollapsed: true,
      folders: [folded("f1"), folded("f2")],
    });
    strictEqual(step.autoUnfoldFolderId, "f1", "external refold of the active folder auto-unfolds");
    // Switch sheet: records made for s1 clear, folded f1 auto-unfolds for s2.
    step = transitionManualFolds(state, {
      activeNodeId: "s2", activeFolderId: "f1", activeFolderCollapsed: true,
      folders: [folded("f1"), folded("f2")],
    });
    strictEqual(step.autoUnfoldFolderId, "f1", "switching sheet ends the manual fold's stand");
    deepStrictEqual([...step.state.manual], [], "sheet change clears every record for the old sheet");
    // Move the table s1 from f1 into folded f2 (same sheet): both
    // the left and entered folders' records clear, f2 auto-unfolds.
    step = transitionManualFolds(state, {
      activeNodeId: "s1", activeFolderId: "f2", activeFolderCollapsed: true,
      folders: [folded("f1"), folded("f2")],
    });
    strictEqual(step.autoUnfoldFolderId, "f2", "moving into a folded folder auto-unfolds it");
    deepStrictEqual([...step.state.manual], [], "move clears left + entered folder records");
    // Move s1 out to ungrouped: f1's record clears, f2's stands.
    step = transitionManualFolds(state, {
      activeNodeId: "s1", activeFolderId: undefined, activeFolderCollapsed: undefined,
      folders: [folded("f1"), folded("f2")],
    });
    strictEqual(step.autoUnfoldFolderId, null);
    deepStrictEqual([...step.state.manual], [["f2", "s1"]], "ungrouping clears only the left folder");
    // Deleted folder's record prunes; hand-unfold clears its own.
    step = transitionManualFolds(state, {
      activeNodeId: "s1", activeFolderId: "f1", activeFolderCollapsed: true,
      folders: [folded("f1")],
    });
    deepStrictEqual([...step.state.manual], [["f1", "s1"]], "deleted folder record prunes");
    deepStrictEqual(
      [...toggleManualFold(state.manual, folded("f1"), "s1")],
      [["f2", "s1"]],
      "hand-unfold clears only that folder",
    );
    // Row click, triangle and arrow keys all record through the helper.
    ok(
      sidebar.split("toggleFolderCollapsed(folder)").length - 1 >= 2,
      "folder row click/triangle record manual folds",
    );
    ok(
      sidebar.includes("toggleFolderCollapsed(focusedFolder)"),
      "arrow-key fold/unfold records manual folds",
    );
  });
}
