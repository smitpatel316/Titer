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
  /** Info sheets written, in project order. */
  infoSheets: string[];
  issues: PrismWriteIssue[];
}

export interface PrismWriteResult {
  bytes: Uint8Array;
  report: PrismWriteReport;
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
  for (const issue of report.issues)
    lines.push(`${issue.severity === "error" ? "Error" : "Warning"}: ${issue.message}`);
  return lines.join("\n");
}
