// Import/export loss summary (seq 945 CLI buckets; plane31 in-app UX).
//
// Every conversion lands in one of four buckets per file:
//   transferred — items present as nodes in the output file;
//   regenerated — items Titer recomputes from the transferred data
//                 (analysis results are never carried over: they are
//                 rebuilt from the tables, so they always match);
//   dropped     — items named with the reason they were not transferred;
//   warnings    — import notes needing review (losses Prism only hints
//                 at, values one importer read differently, …).
//
// The bucket scheme follows the reporting idea of public MIT-licensed
// Prism importers' loss notes; this is an independent reimplementation
// in Titer's idiom over Titer's own report shapes (`ConvertReport` from
// the `.prism` importer, `PzfxImport` from the `.pzfx` importer, and the
// writers' write report) — no code was carried over. The builders take
// structural views of those reports so this module stays dependency-free
// and runs under plain `node --import tsx` with the CLI.
//
// Reports are deterministic: no timestamps, no absolute paths (basenames
// only), entries in file order. That is what lets tests pin them exactly.
//
// Plane 31: this module is the canonical home of the seq 945 buckets.
// `converter/src/loss-report.ts` re-exports it so the CLI and the app
// share one bucket implementation; the in-app builders
// (`prismImportSummary` & friends) return just the buckets for the
// converter dialog and the "Prism File Imported" dialog.

export interface LossIssue {
  severity: "error" | "warning";
  message: string;
}

/** ".prism" | ".pzfx" | ".hlx" for converted/failed files; the entry's actual
 *  extension (or "directory" / "file" when it has none) for skipped ones. */
export type LossFormat = string;

/** The four buckets of one conversion, without file/format/status — the
 *  shape the in-app summary UI renders. */
export interface LossBuckets {
  transferred: string[];
  regenerated: string[];
  dropped: string[];
  warnings: LossIssue[];
}

export interface FileLossReport extends LossBuckets {
  source: string;
  format: LossFormat;
  status: "converted" | "failed" | "skipped";
  /** Output basename, present only when converted. */
  output?: string;
  /** Why the file failed, present only when failed. */
  error?: string;
  /** Why the file was skipped, present only when skipped. */
  skipReason?: string;
}

export interface BatchTotals {
  /** Prism files attempted (converted + failed). */
  discovered: number;
  converted: number;
  failed: number;
  skipped: number;
  transferred: number;
  regenerated: number;
  dropped: number;
  warnings: number;
}

export interface BatchLossReport {
  kind: "titer-import-loss-report";
  version: 1;
  files: FileLossReport[];
  totals: BatchTotals;
}

/** The slice of the `.prism` importer's `ConvertReport` this module reads. */
export interface PrismReportLike {
  tables: string[];
  analyses: string[];
  analysesUnsupported: string[];
  graphsNotTransferred: number;
  layoutsNotTransferred: number;
  graphNamesNotTransferred?: string[];
  layoutNamesNotTransferred?: string[];
  infoSheetNames: string[];
  orphanSheetsIgnored: number;
  unreferencedTablesIgnored: number;
  regenerableGraphs?: number;
  issues: LossIssue[];
}

/** The slice of the `.pzfx` importer's `PzfxImport` this module reads. */
export interface PzfxImportLike {
  tables: string[];
  infoSheets: string[];
  issues: LossIssue[];
}

/** The slice of a writer's write report this module reads (`.hlx` → Prism). */
export interface WriteReportLike {
  tables: string[];
  analyses: string[];
  analysesNotWritten: string[];
  graphsNotWritten?: string[];
  layoutsNotWritten?: string[];
  savedLayoutsNotWritten?: string[];
  foldersNotWritten?: string[];
  infoSheets: string[];
  issues: LossIssue[];
}

const tableEntry = (name: string) => `table “${name}”`;
const analysisEntry = (name: string) => `analysis “${name}”`;
const infoEntry = (name: string) => `info sheet “${name}”`;

/** Bucket contents of a `FileLossReport` (the in-app summary view). */
export function lossBuckets(file: FileLossReport): LossBuckets {
  return {
    transferred: file.transferred,
    regenerated: file.regenerated,
    dropped: file.dropped,
    warnings: file.warnings,
  };
}

/** Loss report for a `.prism` → `.hlx` import, from the importer's report. */
export function prismLossReport(report: PrismReportLike, source: string, output?: string): FileLossReport {
  const transferred = [
    ...report.tables.map(tableEntry),
    ...report.analyses.map(analysisEntry),
    ...report.infoSheetNames.map(infoEntry),
  ];
  const regenerated = report.analyses.map((name) => `${analysisEntry(name)} results recomputed from its table on open`);
  const dropped: string[] = [];
  const graphNames = report.graphNamesNotTransferred ?? [];
  if (graphNames.length > 0) {
    for (const name of graphNames) {
      dropped.push(
        `graph “${name}” not transferred — Prism stores graphs in an undocumented binary blob; re-create in Titer`,
      );
    }
  } else if (report.graphsNotTransferred > 0) {
    dropped.push(
      `${report.graphsNotTransferred} graph sheet(s) not transferred — Prism stores graphs in an undocumented binary blob; re-create in Titer`,
    );
  }
  const layoutNames = report.layoutNamesNotTransferred ?? [];
  if (layoutNames.length > 0) {
    for (const name of layoutNames) {
      dropped.push(
        `layout “${name}” not transferred — Regenerate graphs… can rebuild it as a figure when its graphs regenerate`,
      );
    }
  } else if (report.layoutsNotTransferred > 0) {
    dropped.push(
      `${report.layoutsNotTransferred} layout sheet(s) not transferred — Regenerate graphs… can rebuild each as a figure when its graphs regenerate`,
    );
  }
  for (const unsupported of report.analysesUnsupported) {
    dropped.push(`not transferred: ${unsupported}`);
  }
  if (report.regenerableGraphs) {
    regenerated.push(
      `${report.regenerableGraphs} graph(s) can be rebuilt by “Regenerate graphs…” from the transferred tables`,
    );
  }
  if (report.orphanSheetsIgnored > 0) {
    dropped.push(
      `${report.orphanSheetsIgnored} orphan sheet(s) ignored — present in the file but not listed in document.json`,
    );
  }
  if (report.unreferencedTablesIgnored > 0) {
    dropped.push(
      `${report.unreferencedTablesIgnored} unreferenced table(s) ignored — present in the file but not listed in document.json`,
    );
  }
  return {
    source,
    format: ".prism",
    status: "converted",
    ...(output ? { output } : {}),
    transferred,
    regenerated,
    dropped,
    warnings: report.issues,
  };
}

/** Loss report for a `.pzfx` → `.hlx` import, from the importer's result.
 *  `regenerableGraphs` (in-app only: the heuristic “Regenerate graphs…”
 *  plans) names the graphs Titer can rebuild from the transferred
 *  tables; the CLI passes none, so its regenerated bucket stays empty. */
export function pzfxLossReport(
  imported: PzfxImportLike,
  source: string,
  output?: string,
  regenerableGraphs = 0,
): FileLossReport {
  const transferred = [...imported.tables.map(tableEntry), ...imported.infoSheets.map(infoEntry)];
  const dropped: string[] = [];
  // The one file-level loss a `.pzfx` can carry: analyses, graphs and
  // layouts live in the compressed <Template> blob, which no reader here
  // opens. The importer names it in a warning with the blob's character
  // count; the loss report promotes that warning to a dropped entry so it
  // is counted, not just noted.
  const templateIssue = imported.issues.find((issue) => issue.message.includes("<Template>"));
  if (templateIssue) {
    const count = /<Template> \((\d+) characters\)/.exec(templateIssue.message)?.[1];
    dropped.push(
      count
        ? `analyses, graphs and layouts in the compressed <Template> (${count} characters) not transferred — re-create them from the tables`
        : `analyses, graphs and layouts in the compressed <Template> not transferred — re-create them from the tables`,
    );
  }
  const regenerated: string[] = [];
  if (regenerableGraphs > 0) {
    regenerated.push(
      regenerableGraphs === 1
        ? `1 graph can be built by “Regenerate graphs…” from the transferred table (guessed from the table — Prism's graph type isn't in a .pzfx file)`
        : `${regenerableGraphs} graphs can be built by “Regenerate graphs…” from the transferred tables (guessed from the tables — Prism's graph types aren't in a .pzfx file)`,
    );
  }
  return {
    source,
    format: ".pzfx",
    status: "converted",
    ...(output ? { output } : {}),
    transferred,
    regenerated,
    dropped,
    warnings: imported.issues,
  };
}

/** Which Prism file a write report describes — only the dropped-wording
 *  for analyses and saved layout presets differs (a `.pzfx` never
 *  contains analyses; a `.prism` carries the analyses Titer offers). */
export type WriteTargetFormat = "prism" | "pzfx";

/** Loss report for a `.hlx` → Prism write, from the writer's report. */
export function writeLossReport(
  report: WriteReportLike,
  source: string,
  output?: string,
  readIssues: LossIssue[] = [],
  targetFormat: WriteTargetFormat = "prism",
): FileLossReport {
  const transferred = [
    ...report.tables.map(tableEntry),
    ...report.analyses.map(analysisEntry),
    ...report.infoSheets.map(infoEntry),
  ];
  const dropped: string[] = [];
  for (const name of report.analysesNotWritten) {
    dropped.push(
      targetFormat === "pzfx"
        ? `${analysisEntry(name)} not written — a .pzfx file never contains analyses`
        : `${analysisEntry(name)} not written — Prism does not carry this analysis`,
    );
  }
  for (const name of report.graphsNotWritten ?? []) {
    dropped.push(`graph “${name}” not written — Prism stores graphs in an undocumented binary blob`);
  }
  for (const name of report.layoutsNotWritten ?? []) {
    dropped.push(`layout “${name}” not written — Prism does not carry Titer figures`);
  }
  for (const name of report.foldersNotWritten ?? []) {
    dropped.push(
      targetFormat === "pzfx"
        ? `table folder “${name}” not written — a .pzfx file carries no Titer table folders; its tables are written, ungrouped`
        : `table folder “${name}” not written — a .prism file carries no Titer table folders; its tables are written, ungrouped`,
    );
  }
  for (const name of report.savedLayoutsNotWritten ?? []) {
    dropped.push(
      targetFormat === "pzfx"
        ? `saved layout preset “${name}” not written — a .pzfx file carries no Titer style presets`
        : `saved layout preset “${name}” not written — a .prism file carries no Titer style presets`,
    );
  }
  return {
    source,
    format: ".hlx",
    status: "converted",
    ...(output ? { output } : {}),
    transferred,
    regenerated: [],
    dropped,
    // Read-side issues (migrations, dropped hand-edited fields) are part
    // of the loss picture too — the human text already names them.
    // Sweep 158/159: folders and saved-layout presets are named by the
    // dropped entries above; a legacy writer issue restating them
    // double-counts the batch.
    warnings: [...readIssues, ...report.issues].filter(
      (issue) =>
        !(report.foldersNotWritten?.length && issue.message.startsWith("Table folders not written")) &&
        !(
          report.savedLayoutsNotWritten?.length &&
          issue.message.startsWith("Saved layout style presets not written")
        ),
    ),
  };
}

/** The per-file entry for a file that could not be converted. */
export function failedLossReport(source: string, format: LossFormat, error: string): FileLossReport {
  return {
    source,
    format,
    status: "failed",
    error,
    transferred: [],
    regenerated: [],
    dropped: [],
    warnings: [],
  };
}

/** The per-file entry for a folder entry that is not a Prism file. */
export function skippedLossReport(source: string, format: LossFormat, skipReason: string): FileLossReport {
  return {
    source,
    format,
    status: "skipped",
    skipReason,
    transferred: [],
    regenerated: [],
    dropped: [],
    warnings: [],
  };
}

/** Totals for a batch, from its per-file entries. */
export function summarizeBatch(files: FileLossReport[]): BatchLossReport {
  const count = (status: FileLossReport["status"]) => files.filter((file) => file.status === status).length;
  const sum = (pick: (file: FileLossReport) => number) => files.reduce((total, file) => total + pick(file), 0);
  const converted = count("converted");
  const failed = count("failed");
  return {
    kind: "titer-import-loss-report",
    version: 1,
    files,
    totals: {
      discovered: converted + failed,
      converted,
      failed,
      skipped: count("skipped"),
      transferred: sum((file) => file.transferred.length),
      regenerated: sum((file) => file.regenerated.length),
      dropped: sum((file) => file.dropped.length),
      warnings: sum((file) => file.warnings.length),
    },
  };
}

/** One file's loss report as plain text, for the terminal and the `.txt` summary. */
export function formatFileLossReport(file: FileLossReport): string {
  const lines: string[] = [];
  if (file.status === "converted") {
    lines.push(`“${file.source}” (${file.format})${file.output ? ` → “${file.output}”` : ""}: converted`);
  } else if (file.status === "failed") {
    lines.push(`“${file.source}” (${file.format}): FAILED — ${file.error ?? "conversion failed"}`);
  } else {
    lines.push(`“${file.source}” (${file.format}): skipped — ${file.skipReason ?? "not a Prism file"}`);
  }
  if (file.transferred.length) lines.push(`  transferred: ${file.transferred.join("; ")}`);
  if (file.regenerated.length) lines.push(`  regenerated: ${file.regenerated.join("; ")}`);
  if (file.dropped.length) lines.push(`  dropped: ${file.dropped.join("; ")}`);
  for (const issue of file.warnings) {
    lines.push(`  ${issue.severity === "error" ? "Error" : "Warning"}: ${issue.message}`);
  }
  return lines.join("\n");
}

/** A whole batch as plain text: every file accounted for, then the totals. */
export function formatBatchReportText(report: BatchLossReport): string {
  const { totals } = report;
  const lines: string[] = [
    `Import loss report: ${totals.converted} converted, ${totals.failed} failed, ${totals.skipped} skipped (${totals.discovered} Prism file(s) found).`,
  ];
  for (const file of report.files) lines.push(formatFileLossReport(file));
  lines.push(
    `Totals: ${totals.transferred} transferred, ${totals.regenerated} regenerated, ${totals.dropped} dropped, ${totals.warnings} warning(s).`,
  );
  return lines.join("\n");
}

// ── In-app summary builders (plane31) ──────────────────────────────────────
// The same buckets the CLI writes to `import-loss-report.json`, as the
// bare bucket shape the import/convert dialogs render. Each delegates to
// the file builder above so app and CLI can never disagree on wording.

/** Transferred/regenerated/dropped buckets for a `.prism` import. */
export function prismImportSummary(report: PrismReportLike): LossBuckets {
  return lossBuckets(prismLossReport(report, ""));
}

/** Buckets for a `.pzfx`/`.pzf` import; `regenerableGraphs` carries the
 *  in-app heuristic graph plans (the CLI plans none). */
export function pzfxImportSummary(imported: PzfxImportLike, regenerableGraphs = 0): LossBuckets {
  return lossBuckets(pzfxLossReport(imported, "", undefined, regenerableGraphs));
}

/** Buckets for a Titer → Prism write (`.prism` or `.pzfx` target). */
export function prismWriteSummary(
  report: WriteReportLike,
  targetFormat: WriteTargetFormat,
  readIssues: LossIssue[] = [],
): LossBuckets {
  return lossBuckets(writeLossReport(report, "", undefined, readIssues, targetFormat));
}

/** One-line counts headline for the import dialogs, e.g.
 *  “Import summary: 3 transferred · 1 regenerated · 2 dropped.” */
export function formatImportSummaryHeadline(summary: LossBuckets): string {
  return `Import summary: ${summary.transferred.length} transferred · ${summary.regenerated.length} regenerated · ${summary.dropped.length} dropped.`;
}
