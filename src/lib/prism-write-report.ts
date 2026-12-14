/** Lightweight write-report types & formatter shared by save/convert UI and MCP without pulling JSZip into the startup bundle. */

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
}): { graphsNotWritten: string[]; layoutsNotWritten: string[] } {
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
  return { graphsNotWritten, layoutsNotWritten };
}

/** The one graphs/layouts warning, naming every graph and layout not
 *  written — or null when the project has none, so a graphless save does
 *  not warn about graphs it never had (seq 289). `reason` is the writer's
 *  own explanation (the .prism binary blob, the empty .pzfx Template). */
export function graphsLayoutsWarning(
  report: Pick<PrismWriteReport, "graphsNotWritten" | "layoutsNotWritten">,
  reason: string,
): PrismWriteIssue | null {
  const graphs = report.graphsNotWritten ?? [];
  const layouts = report.layoutsNotWritten ?? [];
  if (graphs.length === 0 && layouts.length === 0) return null;
  const quoted = (names: string[]) => names.map((n) => `“${n}”`).join(", ");
  const subject =
    graphs.length && layouts.length
      ? `Graphs and layouts are not written (graphs: ${quoted(graphs)}; layouts: ${quoted(layouts)})`
      : graphs.length
        ? `Graphs are not written (${quoted(graphs)})`
        : `Layouts are not written (${quoted(layouts)})`;
  return {
    severity: "warning",
    message: `${subject} — ${reason} Re-create them in Prism from the tables.`,
  };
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
  for (const issue of report.issues)
    lines.push(`${issue.severity === "error" ? "Error" : "Warning"}: ${issue.message}`);
  return lines.join("\n");
}
