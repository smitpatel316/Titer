/** Lightweight write-report types & formatter shared by save/convert UI and MCP without pulling JSZip into the startup bundle. */

import type { ProjectFilePayload } from "./project-file";

export interface PrismWriteIssue {
  severity: "error" | "warning";
  message: string;
}

export interface PrismWriteReport {
  /** Tables written, in project order. */
  tables: string[];
  /** Analysis nodes written, in project order. */
  analyses: string[];
  /** Analyses present in the project that weren't written (named, not dropped). */
  analysesNotWritten: string[];
  /** Graph nodes present that weren't written (named, not dropped) — seq 289:
   *  Prism stores graphs in an undocumented binary blob, so neither writer
   *  emits them; the report names every one instead of one generic warning. */
  graphsNotWritten?: string[];
  /** Figure nodes (Prism layouts) present that weren't written, named. */
  layoutsNotWritten?: string[];
  /** Saved layout style presets present that weren't written, named —
   *  neither format carries Titer's presets (parity2 workflow-fidelity). */
  savedLayoutsNotWritten?: string[];
  /** Table folders present that weren't written, named (seq 954/289):
   *  neither format carries Titer's sidebar grouping; the tables
   *  themselves are written, ungrouped. */
  foldersNotWritten?: string[];
  /** Info sheets written, in project order. */
  infoSheets: string[];
  issues: PrismWriteIssue[];
}

export interface PrismWriteResult {
  bytes: Uint8Array;
  report: PrismWriteReport;
}

/** The graphs and layouts (figures) a .prism/.pzfx write cannot emit, by
 *  name, in project order: root figures and each root item's graph children
 *  first (sidebar order), then any graph/figure node no root item reaches
 *  (an orphan is still named, never silently dropped). Structural input so
 *  both writers share it without a project-file import cycle. */
export function collectGraphsLayoutsNotWritten(project: {
  nodes: Record<string, { id: string; type: string; name: string } | undefined>;
  rootOrder: string[];
  childOrder: Record<string, string[] | undefined>;
  savedLayouts?: { id: string; name: string }[];
  tableFolders?: { id: string; name: string }[];
}): {
  graphsNotWritten: string[];
  layoutsNotWritten: string[];
  savedLayoutsNotWritten: string[];
  foldersNotWritten: string[];
} {
  const graphsNotWritten: string[] = [];
  const layoutsNotWritten: string[] = [];
  const seen = new Set<string>();
  const take = (id: string) => {
    const node = project.nodes[id];
    if (!node || seen.has(id)) return;
    if (node.type === "graph") {
      seen.add(id);
      graphsNotWritten.push(node.name);
    } else if (node.type === "figure") {
      seen.add(id);
      layoutsNotWritten.push(node.name);
    }
  };
  for (const rootId of project.rootOrder) {
    take(rootId);
    for (const childId of project.childOrder[rootId] ?? []) take(childId);
  }
  for (const node of Object.values(project.nodes)) {
    if (node) take(node.id);
  }
  return {
    graphsNotWritten,
    layoutsNotWritten,
    savedLayoutsNotWritten: (project.savedLayouts ?? []).map((l) => l.name),
    foldersNotWritten: (project.tableFolders ?? []).map((f) => f.name),
  };
}

/** The one graphs/layouts warning, naming every graph and layout not
 *  written — or null when the project has none, so a graphless save does
 *  not warn about graphs it never had (seq 289). `reason` is the writer's
 *  own explanation (the .prism binary blob, the empty .pzfx Template).
 *  Each dropped item is named once: when the labelled `detail` list is
 *  present it carries the names and the subject stays bare; without a
 *  detail the subject names them itself. (Naming in both, plus the
 *  writers' old per-kind issues, named every graph/layout two to
 *  three times in one report.) */
export function graphsLayoutsWarning(
  report: Pick<PrismWriteReport, "graphsNotWritten" | "layoutsNotWritten">,
  reason: string,
  detail?: string[],
): PrismWriteIssue | null {
  const graphs = report.graphsNotWritten ?? [];
  const layouts = report.layoutsNotWritten ?? [];
  if (graphs.length === 0 && layouts.length === 0) return null;
  const quoted = (names: string[]) => names.map((n) => `“${n}”`).join(", ");
  const bare =
    graphs.length && layouts.length
      ? "Graphs and layouts are not written"
      : graphs.length
        ? "Graphs are not written"
        : "Layouts are not written";
  const subject = detail?.length
    ? bare
    : graphs.length && layouts.length
      ? `${bare} (graphs: ${quoted(graphs)}; layouts: ${quoted(layouts)})`
      : `${bare} (${quoted(graphs.length ? graphs : layouts)})`;
  return {
    severity: "warning",
    message: `${subject} — ${reason}${detail?.length ? ` Not written: ${detail.join("; ")}.` : ""} Re-create them in Prism from the tables.`,
  };
}

/** Every graph and figure in the project, named with where it lives —
 *  the list a `.prism`/`.pzfx` export cannot write. Sidebar order first
 *  (figures at the root, graphs under their table), then any graph whose
 *  parent table is gone, so nothing is missed silently. Saved layout
 *  style presets are deliberately absent: both writers warn those
 *  separately (they are Titer presets, not something to "re-create in
 *  Prism from the tables"), and listing them here named each preset
 *  twice. Their report field (`savedLayoutsNotWritten`) is unchanged. */
export function unwrittenGraphNames(project: ProjectFilePayload): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  const push = (id: string, label: string): void => {
    if (seen.has(id)) return;
    seen.add(id);
    names.push(label);
  };
  for (const id of project.rootOrder) {
    const node = project.nodes[id];
    if (!node) continue;
    if (node.type === "figure") push(node.id, `“${node.name}” (figure/layout)`);
    if (node.type === "table") {
      for (const childId of project.childOrder[id] ?? []) {
        const child = project.nodes[childId];
        if (child?.type === "graph") push(child.id, `“${child.name}” (graph on “${node.name}”)`);
      }
    }
  }
  for (const node of Object.values(project.nodes)) {
    if (seen.has(node.id)) continue;
    if (node.type === "figure") push(node.id, `“${node.name}” (figure/layout)`);
    else if (node.type === "graph") {
      const parent = node.parentId ? project.nodes[node.parentId] : undefined;
      push(node.id, parent ? `“${node.name}” (graph on “${parent.name}”)` : `“${node.name}” (graph)`);
    }
  }
  return names;
}

/** The transfer report as plain text, for the save dialog and the log. */
export function formatWriteReport(report: PrismWriteReport): string {
  const lines: string[] = [
    `Tables written: ${report.tables.length}${report.tables.length ? " — " + report.tables.join(", ") : ""}`,
    `Analyses written: ${report.analyses.length}${report.analyses.length ? " — " + report.analyses.join(", ") : ""}`,
    ...(report.infoSheets.length
      ? [`Info sheets written: ${report.infoSheets.length} — ${report.infoSheets.join(", ")}`]
      : []),
  ];
  if (report.analysesNotWritten.length) {
    lines.push(`Analyses not written (not yet supported in Prism): ${report.analysesNotWritten.join("; ")}`);
  }
  if (report.graphsNotWritten?.length) {
    lines.push(`Graphs not written: ${report.graphsNotWritten.length} — ${report.graphsNotWritten.join(", ")}`);
  }
  if (report.layoutsNotWritten?.length) {
    lines.push(`Layouts not written: ${report.layoutsNotWritten.length} — ${report.layoutsNotWritten.join(", ")}`);
  }
  if (report.savedLayoutsNotWritten?.length) {
    lines.push(
      `Saved layout style presets not written: ${report.savedLayoutsNotWritten.length} — ${report.savedLayoutsNotWritten.join(", ")}`,
    );
  }
  if (report.foldersNotWritten?.length) {
    lines.push(
      `Table folders not written: ${report.foldersNotWritten.length} — ${report.foldersNotWritten.join(", ")} (the tables are written, ungrouped)`,
    );
  }
  for (const issue of report.issues) {
    // Sweep 158/159: folders and saved-layout presets are named by the
    // structured lines above; a legacy writer issue restating them
    // names each twice.
    if (report.foldersNotWritten?.length && issue.message.startsWith("Table folders not written")) continue;
    if (
      report.savedLayoutsNotWritten?.length &&
      issue.message.startsWith("Saved layout style presets not written")
    )
      continue;
    lines.push(`${issue.severity === "error" ? "Error" : "Warning"}: ${issue.message}`);
  }
  return lines.join("\n");
}
