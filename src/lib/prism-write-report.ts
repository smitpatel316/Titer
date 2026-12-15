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
  /** Graphs and figures present in the project that weren't written, each
   *  named with where it lives (named, not dropped). Optional so reports
   *  built by hand before this field existed stay valid; the writers set
   *  it only when the project actually holds graphs or figures. */
  graphsNotWritten?: string[];
  /** Info sheets written, in project order. */
  infoSheets: string[];
  issues: PrismWriteIssue[];
}

export interface PrismWriteResult {
  bytes: Uint8Array;
  report: PrismWriteReport;
}

/** Every graph and figure in the project, named with where it lives —
 *  the list a `.prism`/`.pzfx` export cannot write. Sidebar order first
 *  (figures at the root, graphs under their table), then any graph whose
 *  parent table is gone, so nothing is missed silently. */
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
    if (node.type !== "graph" || seen.has(node.id)) continue;
    const parent = node.parentId ? project.nodes[node.parentId] : undefined;
    push(node.id, parent ? `“${node.name}” (graph on “${parent.name}”)` : `“${node.name}” (graph)`);
  }
  // Saved layout presets live outside the node tree and are just as
  // unwritable — name them too, under their own label.
  for (const layout of project.savedLayouts ?? []) {
    push(`saved-layout:${layout.id}`, `“${layout.name}” (saved layout)`);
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
    lines.push(`Graphs not written: ${report.graphsNotWritten.join("; ")}`);
  }
  for (const issue of report.issues)
    lines.push(`${issue.severity === "error" ? "Error" : "Warning"}: ${issue.message}`);
  return lines.join("\n");
}
