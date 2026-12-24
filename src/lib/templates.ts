// The template gallery + Welcome dialog (seq 167) — the built-in
// new-project templates. Prism's Welcome dialog lists templates and its
// Graph Portfolio; Titer had the files (.pzt, plan 38) but no in-app
// gallery, so a new project always started as one blank Column table.
//
// A built-in template is a table type plus, for the examples, sample data
// and the graphs it opens with. Pure: no React, no native calls, so
// checks.ts pins it without a window — and the MCP `titer_create_project`
// `template` param rides the same list, not a second one.

import { TABLES } from "../views/tables";
import { GRAPHS, newGraphOptions } from "../views/graphs";
import {
  DEFAULT_GRAPH_OPTIONS,
  type GraphOptions,
  type GraphType,
  type ProjectNode,
  type TableData,
  type TableType,
} from "../store/types";
import type { ProjectFilePayload } from "./project-file";

/** One gallery entry: a blank table of a type, or a worked example. */
export interface BuiltInTemplate {
  /** Stable id — the MCP `template` param and the gallery both use it. */
  id: string;
  name: string;
  description: string;
  tableType: TableType;
  kind: "blank" | "example";
  /** Example templates only: the sample data the table opens with. A blank
   *  template uses its table type's defaults instead. */
  data?: TableData;
  /** Example templates only: the graphs the template opens with, in order. */
  graphs?: { graphType: GraphType; options?: GraphOptions }[];
}

/** The blank template for a table type: one empty table, nothing else. */
const blank = (tableType: TableType, description: string): BuiltInTemplate => ({
  id: `blank-${tableType}`,
  name: `Blank ${TABLES[tableType].label} table`,
  description,
  tableType,
  kind: "blank",
});

/** The gallery: eight blanks (one per table type — Parts of Whole included,
 *  seq 786: its Welcome row existed but resolved to no template) + seven
 *  worked examples (the Magic-match and graph-font pair included, seq
 *  353/352). */
export const TEMPLATES: BuiltInTemplate[] = [
  blank("column", "An empty Column table — one group per column, one row per replicate."),
  blank("xy", "An empty XY table — X values in the first column, Y series after it."),
  blank("grouped", "An empty Grouped table — groups of replicate sub-columns."),
  blank("nested", "An empty Nested table — groups of subgroups of replicates."),
  blank("multiple", "An empty Multiple Variables table — one variable per column, one subject per row."),
  blank("contingency", "An empty Contingency table — row categories by outcome counts."),
  blank("survival", "An empty Survival table — one subject per row: its time, then 1 (event) or 0 (censored)."),
  blank(
    "parts-of-whole",
    "An empty Parts of Whole table — one row per part, one column per data set; a pie shows one data set's shares of its total.",
  ),
  {
    id: "example-dose-response",
    name: "Dose–response",
    description: "An XY table with a dose–response curve — response against X, rising to a plateau — and its scatter graph.",
    tableType: "xy",
    kind: "example",
    data: {
      columns: ["Title", "X", "Response"],
      rows: [
        [null, "-9", "4"],
        [null, "-8", "9"],
        [null, "-7", "20"],
        [null, "-6", "42"],
        [null, "-5", "68"],
        [null, "-4", "86"],
        [null, "-3", "95"],
        [null, "-2", "98"],
      ],
    },
    graphs: [{ graphType: "xy-scatter" }],
  },
  {
    id: "example-two-group",
    name: "Two-group comparison",
    description: "A Column table with Control and Treated measurements, and a mean-with-error-bars graph.",
    tableType: "column",
    kind: "example",
    data: {
      columns: ["Title", "Control", "Treated"],
      rows: [
        [null, "12", "18"],
        [null, "14", "21"],
        [null, "13", "19"],
        [null, "15", "22"],
        [null, "11", "20"],
        [null, "13", "19"],
      ],
    },
    graphs: [{ graphType: "mean-error" }],
  },
  {
    id: "example-survival",
    name: "Survival (two groups)",
    description: "A Survival table with two groups' times and event codes, and its Kaplan–Meier curve.",
    tableType: "survival",
    kind: "example",
    data: {
      columns: ["Title", "Time", "Group A", "Group B"],
      rows: [
        [null, "4", "1", null],
        [null, "7", "1", null],
        [null, "9", "0", null],
        [null, "12", "1", null],
        [null, "15", "1", null],
        [null, "18", "0", null],
        [null, "6", null, "1"],
        [null, "10", null, "1"],
        [null, "14", null, "1"],
        [null, "19", null, "0"],
        [null, "22", null, "1"],
        [null, "26", null, "0"],
      ],
    },
    graphs: [{ graphType: "survival" }],
  },
  {
    // Seq 786: rows are the parts, columns the data sets. The stacked bar
    // (percent of total by default) is the opening graph — it draws from
    // every data set at once; the pie/donut graphs pick one data set, as
    // the table type offers them in the New Graph picker.
    id: "example-parts-of-whole",
    name: "Parts of a whole",
    description:
      "A Parts of Whole table of monthly spending shares — one row per part, stacked to 100% — and its stacked-bar graph.",
    tableType: "parts-of-whole",
    kind: "example",
    data: {
      columns: ["Title", "January", "February"],
      rows: [
        ["Housing", "950", "950"],
        ["Food", "420", "455"],
        ["Transport", "180", "165"],
        ["Utilities", "210", "230"],
        ["Savings", "300", "340"],
        ["Other", "140", "120"],
      ],
    },
    graphs: [{ graphType: "pow-stacked" }],
  },
  {
    id: "example-contingency",
    name: "Treatment outcome (2×2)",
    description: "A Contingency table of responders by treatment arm, and its grouped-bars graph.",
    tableType: "contingency",
    kind: "example",
    data: {
      columns: ["Title", "Improved", "Not improved"],
      rows: [
        ["Drug", "42", "18"],
        ["Placebo", "25", "35"],
      ],
    },
    graphs: [{ graphType: "grouped-bars" }],
  },
  {
    // The Prism Magic example (seq 353): two graphs over one table — a
    // styled mean-with-error-bars and a plain individual-values graph.
    // Open the plain one and use Format ▸ Match (Prism's Magic) with the
    // styled one as the example to copy its look across.
    id: "example-magic-match",
    name: "Magic match (two graphs)",
    description:
      "A Column table with a styled mean-with-error-bars graph and a plain individual-values graph — open the plain one and use Format ▸ Match to copy the styled one's look (Prism's Magic).",
    tableType: "column",
    kind: "example",
    data: {
      columns: ["Title", "Control", "Treated"],
      rows: [
        [null, "9", "15"],
        [null, "11", "19"],
        [null, "10", "17"],
        [null, "12", "21"],
        [null, "10", "18"],
        [null, "11", "20"],
      ],
    },
    graphs: [
      { graphType: "mean-error", options: { ...DEFAULT_GRAPH_OPTIONS, fontSize: 16, pointSize: 9, title: "Styled example" } },
      { graphType: "individual" },
    ],
  },
  {
    // The graph-font example (seq 352): an XY scatter set in Times New
    // Roman — the graph's own font face, changed in Format ▸ Text ▸ Font.
    id: "example-graph-font",
    name: "Graph font (Times New Roman)",
    description:
      "An XY table with a scatter graph set in Times New Roman — the graph's own font face (Format ▸ Text ▸ Font); SVG exports name the face.",
    tableType: "xy",
    kind: "example",
    data: {
      columns: ["Title", "X", "Response"],
      rows: [
        [null, "1", "22"],
        [null, "2", "35"],
        [null, "3", "41"],
        [null, "4", "58"],
        [null, "5", "63"],
        [null, "6", "79"],
      ],
    },
    graphs: [
      {
        graphType: "xy-scatter",
        options: { ...DEFAULT_GRAPH_OPTIONS, fontFamily: "'Times New Roman', Times, serif", title: "Times New Roman graph font" },
      },
    ],
  },
];

/** A template by id, or undefined when no built-in template has it. */
export const templateById = (id: string): BuiltInTemplate | undefined =>
  TEMPLATES.find((t) => t.id === id);

/** The blank template for a table type — always one (the gallery holds all
 *  eight); the fallback builds one rather than returning undefined. */
export function blankTemplateFor(tableType: TableType): BuiltInTemplate {
  return (
    TEMPLATES.find((t) => t.kind === "blank" && t.tableType === tableType) ?? blank(tableType, "")
  );
}

// ── Graph Portfolio ──────────────────────────────────────────────────────
// Prism's Graph Portfolio is its set of example graphs; here each entry is
// the graph type and the example template that showcases it.

/** One portfolio entry: the graph type, and the template that shows it. */
export interface GraphPortfolioEntry {
  graphType: GraphType;
  templateId: string;
  label: string;
}

export const graphPortfolio: GraphPortfolioEntry[] = [
  { graphType: "xy-scatter", templateId: "example-dose-response", label: "Scatter — dose–response" },
  { graphType: "mean-error", templateId: "example-two-group", label: "Mean with error bars — two groups" },
  { graphType: "survival", templateId: "example-survival", label: "Survival curve — two groups" },
  { graphType: "grouped-bars", templateId: "example-contingency", label: "Grouped bars — treatment outcome" },
  { graphType: "pow-stacked", templateId: "example-parts-of-whole", label: "Stacked bar — parts of a whole" },
  { graphType: "individual", templateId: "example-magic-match", label: "Individual values — the Magic (Match) example" },
];

/** The example template that showcases a graph type, or undefined when the
 *  portfolio has no entry for it (only the showcased graphs are listed). */
export function templateForGraph(graphType: GraphType): BuiltInTemplate | undefined {
  const entry = graphPortfolio.find((e) => e.graphType === graphType);
  return entry ? templateById(entry.templateId) : undefined;
}

const defaultTemplateNextId = (type: "table" | "graph") => `${type}_${Math.random().toString(36).slice(2, 10)}`;

/** Materializes a built-in template as a standalone project (seq 167 M4):
 *  one table with the template's data, and the template's graphs under it,
 *  named as the store names new graphs. The Welcome Clone tab lists the
 *  graphs of this project and clones from it — the template itself never
 *  becomes the open project. Pure, so checks.ts pins it without a window. */
export function projectFromTemplate(
  template: BuiltInTemplate,
  nextId: (type: "table" | "graph") => string = defaultTemplateNextId,
): ProjectFilePayload {
  const tableId = nextId("table");
  const table: ProjectNode = {
    id: tableId,
    type: "table",
    // An example keeps its name in the sidebar, as `planTemplateApply` does.
    name: template.kind === "example" ? template.name : "Table",
    parentId: null,
    tableType: template.tableType,
    data: template.data ?? TABLES[template.tableType].defaultData(),
  };
  const nodes: Record<string, ProjectNode> = { [tableId]: table };
  const childIds: string[] = [];
  for (const g of template.graphs ?? []) {
    const graphId = nextId("graph");
    nodes[graphId] = {
      id: graphId,
      type: "graph",
      name: GRAPHS[g.graphType].label,
      parentId: tableId,
      graphType: g.graphType,
      graphOptions: { ...newGraphOptions(g.graphType), ...g.options },
    };
    childIds.push(graphId);
  }
  return {
    nodes,
    rootOrder: [tableId],
    childOrder: { [tableId]: childIds },
    activeNodeId: childIds[0] ?? null,
  };
}

// ── Welcome dialog setting ───────────────────────────────────────────────

/** The localStorage key for "show the Welcome dialog on startup". Stored
 *  as "true" / "false"; absent reads as show (a new user sees it). */
export const WELCOME_KEY = "titer.show-welcome";

/** The stored setting, forgivingly: only an explicit "false" (or false)
 *  hides the dialog — anything absent, garbled or otherwise reads as show,
 *  so a bad value never silently takes the Welcome dialog away. */
export function parseWelcomeSetting(value: unknown): boolean {
  return value !== "false" && value !== false;
}

/** Whether the Welcome dialog shows: only on a fresh window (never when a
 *  file was opened into it), and only while the setting says to show it. */
export function shouldShowWelcome(storedValue: unknown, openedWithFile: boolean): boolean {
  return !openedWithFile && parseWelcomeSetting(storedValue);
}

/** Whether a fresh window shows the Welcome dialog (seq 167 B1): the
 *  setting says show, no file came in, and the window is the first one —
 *  or it was made by Cmd+N / New Window, which routes through Welcome
 *  exactly like a first window. Any other fresh window (MCP, a second
 *  window, a session restore) carries no stamp and never pops Welcome
 *  over work. */
export function shouldShowWelcomeOnNewWindow(
  storedValue: unknown,
  openedWithFile: boolean,
  firstWindow: boolean,
  newProjectWindow: boolean,
): boolean {
  return (firstWindow || newProjectWindow) && shouldShowWelcome(storedValue, openedWithFile);
}

// ── Managed / shared template folders (seq 167 remainder, M6) ───────────
// Prism's template folders: a team keeps its .pzt templates in a shared
// folder, and the Welcome dialog lists them alongside the built-ins. The
// registry lives in localStorage as JSON: a folder is a path plus whether
// it is a shared (team) folder or a managed (own) one. Forgiving throughout
// — a garbled value reads as no folders, never as a broken gallery.

/** The localStorage key for the registered template folders (JSON). */
export const TEMPLATE_FOLDERS_KEY = "titer.template-folders";

/** How many folders the registry holds: one bad value can't grow it. */
export const MAX_TEMPLATE_FOLDERS = 10;

/** One registered folder: its path, and whether it is a shared (team)
 *  folder — a missing flag is a managed (own) folder, not a shared one. */
export interface TemplateFolder {
  path: string;
  shared: boolean;
}

/** A folder path, trimmed with trailing separators dropped ("/" stays
 *  "/", and an empty path stays empty). Windows separators normalize
 *  to "/" and repeated separators collapse (sweep 167), so
 *  `C:\Team`, `C:/Team` and `C://Team` are one folder for dedupe,
 *  labels and file matching; a UNC path keeps its leading "//" so
 *  its root stays recognisable. */
function normalizeTemplateFolderPath(path: string): string {
  const trimmed = path.trim().replace(/\\/g, "/");
  if (trimmed === "") return "";
  if (trimmed.startsWith("//")) {
    const rest = trimmed.slice(2).replace(/\/{2,}/g, "/").replace(/\/+$/, "");
    return rest === "" ? "//" : `//${rest}`;
  }
  const stripped = trimmed.replace(/\/{2,}/g, "/").replace(/\/+$/, "");
  return stripped === "" ? "/" : stripped;
}

/** Whether a normalized path is a whole root — "/", a drive root
 *  (`C:` after trailing-separator stripping, from `C:\` or `C:/`), or
 *  a UNC root (`//server/share` or shallower) — never a template
 *  folder: it would list every .pzt under it (sweep 167; the old
 *  check knew only "/", so `C:\` registered as a folder). */
function isTemplateFolderRoot(normalized: string): boolean {
  if (normalized === "/" || /^[A-Za-z]:$/.test(normalized)) return true;
  return normalized.startsWith("//") && normalized.split("/").filter(Boolean).length <= 2;
}

/** The dedupe/match key for a folder path: normalized, case-folded. */
function templateFolderKey(path: string): string {
  return normalizeTemplateFolderPath(path).toLowerCase();
}

/** The registry, forgivingly: garbage reads as no folders, rows without a
 *  usable path drop out, duplicates (after trimming, trailing-slash and
 *  case) keep the first entry, and the list caps at MAX_TEMPLATE_FOLDERS. */
export function parseTemplateFolders(value: unknown): TemplateFolder[] {
  if (typeof value !== "string" || value.trim() === "") return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  const folders: TemplateFolder[] = [];
  for (const row of parsed) {
    if (folders.length >= MAX_TEMPLATE_FOLDERS) break;
    if (typeof row !== "object" || row === null) continue;
    const rawPath = (row as { path?: unknown }).path;
    if (typeof rawPath !== "string") continue;
    const path = normalizeTemplateFolderPath(rawPath);
    // Empty, or a whole root ("/", a drive root, a UNC share root) —
    // never a template folder (it would list every .pzt under it).
    if (path === "" || isTemplateFolderRoot(path)) continue;
    const key = path.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    folders.push({ path, shared: (row as { shared?: unknown }).shared === true });
  }
  return folders;
}

/** The registry, as stored. */
export function serializeTemplateFolders(folders: TemplateFolder[]): string {
  return JSON.stringify(folders);
}

/** The registered folders, as stored — none when nothing (or nothing
 *  usable) is stored. Never throws. One home for the registry read:
 *  the Welcome dialog and the MCP template tools share it. */
export function loadTemplateFolders(): TemplateFolder[] {
  try {
    if (typeof localStorage === "undefined") return [];
    return parseTemplateFolders(localStorage.getItem(TEMPLATE_FOLDERS_KEY));
  } catch {
    return [];
  }
}

/** Persist the registered folders. Never throws — a registry that
 *  can't be stored simply isn't there next launch. */
export function saveTemplateFolders(folders: TemplateFolder[]): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(TEMPLATE_FOLDERS_KEY, serializeTemplateFolders(folders));
    }
  } catch {
    // Not kept: see above.
  }
}

/** Register a folder: a duplicate (after normalizing) is a no-op, and a
 *  full registry stays full — the new folder is not added past the cap. */
export function addTemplateFolder(folders: TemplateFolder[], folder: TemplateFolder): TemplateFolder[] {
  const path = normalizeTemplateFolderPath(folder.path);
  if (path === "" || isTemplateFolderRoot(path)) return folders;
  if (folders.some((f) => templateFolderKey(f.path) === path.toLowerCase())) return folders;
  if (folders.length >= MAX_TEMPLATE_FOLDERS) return folders;
  return [...folders, { path, shared: folder.shared === true }];
}

/** Unregister a folder, by path (after normalizing). Unknown paths are a no-op. */
export function removeTemplateFolder(folders: TemplateFolder[], path: string): TemplateFolder[] {
  const key = templateFolderKey(path);
  return folders.filter((f) => templateFolderKey(f.path) !== key);
}

/** A folder's display label: its last segment, splitting on either
 *  separator (`C:\Team` labels "Team", sweep 167; "/" and "" stay
 *  as they are). */
export function templateFolderLabel(path: string): string {
  if (path === "") return "";
  const stripped = path.replace(/[\\/]+$/, "");
  if (stripped === "") return "/";
  const base = stripped.split(/[\\/]/).pop() ?? stripped;
  return base === "" ? stripped : base;
}

/** A shared template's gallery id: its path, namespaced so it can never
 *  collide with a built-in template id. */
export function sharedTemplateId(path: string): string {
  return `shared:${path}`;
}

/** A shared template's display name: the .pzt file's recorded name when
 *  there is one, else its filename without the extension. */
export function sharedTemplateName(path: string, metadata?: { name?: string }): string {
  const named = metadata?.name?.trim();
  if (named) return named;
  const base = path.split(/[\\/]/).pop() ?? path;
  return base.replace(/\.pzt$/i, "");
}

/** One shared template as the gallery lists it: the file, its folder, and
 *  whether that folder is a shared one. */
export interface SharedTemplateEntry {
  id: string;
  name: string;
  description?: string;
  path: string;
  folderPath: string;
  shared: boolean;
}

/** A folder's .pzt files as gallery entries, in name order: non-templates
 *  never list, and a file without recorded metadata takes its name from
 *  its filename. Only files directly in the folder belong to it. */
export function sharedTemplatesForFolder(
  folder: TemplateFolder,
  filePaths: string[],
  metadata: Record<string, { name?: string; description?: string } | undefined>,
): SharedTemplateEntry[] {
  const folderPath = normalizeTemplateFolderPath(folder.path);
  // Windows paths match case-insensitively; POSIX paths stay exact.
  const windowsPath = /^[A-Za-z]:/.test(folderPath) || folderPath.startsWith("//");
  const folderKey = windowsPath ? folderPath.toLowerCase() : folderPath;
  const entries: SharedTemplateEntry[] = [];
  for (const path of filePaths) {
    if (!/\.pzt$/i.test(path)) continue;
    // Split on either separator (sweep 167): a `C:\Shared\a.pzt`
    // file belongs to the `C:\Shared` (or `C:/Shared`) folder.
    const sep = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
    const dir = sep > 0 ? path.slice(0, sep) : sep === 0 ? "/" : "";
    const dirPath = normalizeTemplateFolderPath(dir);
    if ((windowsPath ? dirPath.toLowerCase() : dirPath) !== folderKey) continue;
    const meta = metadata[path];
    const entry: SharedTemplateEntry = {
      id: sharedTemplateId(path),
      name: sharedTemplateName(path, meta),
      path,
      folderPath: folder.path,
      shared: folder.shared,
    };
    const description = meta?.description?.trim();
    if (description) entry.description = description;
    entries.push(entry);
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  return entries;
}

// ── Applying a template ─────────────────────────────────────────────────

/** The project shape a template apply reads: its nodes and their order. */
export interface TemplateProject {
  nodes: Record<string, ProjectNode>;
  rootOrder: string[];
  childOrder: Record<string, string[]>;
}

/** The id of the fresh window's untouched table — the single Column table
 *  named "Table 1" with its default data and no children — or null when
 *  the project has been touched at all. Applying a template to a pristine
 *  project replaces that table (a new project holds one table, not two);
 *  anywhere else the template adds a table and nothing is lost. */
export function pristineBlankTableId(project: TemplateProject): string | null {
  if (project.rootOrder.length !== 1) return null;
  const id = project.rootOrder[0];
  const node = project.nodes[id];
  if (!node || node.type !== "table" || node.tableType !== "column" || node.name !== "Table 1") return null;
  if ((project.childOrder[id] ?? []).length !== 0) return null;
  const pristine = JSON.stringify(TABLES.column.defaultData());
  return JSON.stringify(node.data ?? null) === pristine ? id : null;
}

/** What applying a template does: the table to create (type, data, name)
 *  and the graphs to open under it — plus the pristine table it replaces,
 *  if any. The caller creates the nodes (store / MCP dispatch), so the plan
 *  stays pure and both paths apply a template the same way. */
export interface TemplateApplyPlan {
  replaceTableId: string | null;
  table: { tableType: TableType; data: TableData; name: string };
  graphs: { graphType: GraphType; options?: GraphOptions }[];
}

export function planTemplateApply(template: BuiltInTemplate, project: TemplateProject): TemplateApplyPlan {
  return {
    replaceTableId: pristineBlankTableId(project),
    table: {
      tableType: template.tableType,
      data: template.data ?? TABLES[template.tableType].defaultData(),
      // An example keeps its name in the sidebar; a blank takes the
      // store's own "Table" (numbered among the tables, as New Table does).
      name: template.kind === "example" ? template.name : "Table",
    },
    graphs: template.graphs ?? [],
  };
}
