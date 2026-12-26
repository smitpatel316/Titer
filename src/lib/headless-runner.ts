// Pure headless workflow & script batch runner (Roadmap A5-4).
//
// Zero DOM, zero X11, zero Tauri runtime dependencies: parses a `.hlx` project,
// optionally injects fresh CSV data into a target table, optionally runs a
// Titer/Prism automation script (`runScript`), and emits the serialized `.hlx`,
// Markdown report, and node/effect summary.
import { parseCsv } from "./prism-csv";
import { runScript, type ScriptDoc, type ScriptEffect } from "./prism-script";
import { parseProjectFile, serializeProjectFile } from "./project-file";
import { formatProjectReportMarkdown } from "./project-report";
import type { TableData } from "../store/types";

export interface HeadlessRunInput {
  projectJson: string;
  dataCsv?: string;
  targetTableId?: string;
  scriptText?: string;
  files?: Record<string, string>;
  reportTitle?: string;
}

export interface HeadlessRunSummary {
  tables: number;
  analyses: number;
  graphs: number;
  figures: number;
  effectsCount: number;
}

export type HeadlessRunResult =
  | {
      ok: true;
      projectJson: string;
      reportMarkdown: string;
      summary: HeadlessRunSummary;
      effects: ScriptEffect[];
      /** Script effects the headless runner did NOT execute (exports,
       *  saves, print…), named loudly — never silently dropped. */
      warnings: string[];
      log: string[];
    }
  | {
      ok: false;
      error: string;
      log: string[];
    };

function csvToTableData(csv: string): TableData | null {
  const parsed = parseCsv(csv);
  const isBlank = (r: string[]) => r.every((cell) => cell.trim() === "");
  const first = parsed.findIndex((r) => !isBlank(r));
  if (first < 0) return null;
  let last = parsed.length - 1;
  while (last > first && isBlank(parsed[last]!)) last--;
  // Interior blank rows keep their position as all-null rows
  // (sweep 176 D13): filtering them shifted every later row up.
  const rows = parsed.slice(first, last + 1);
  // Rows wider than the header keep their extra cells under
  // generated headers instead of being truncated (sweep 176 D13,
  // the linked-refresh D9 pattern).
  const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const header = Array.from({ length: width }, (_, i) => (rows[0]![i] ?? "").trim() || `Column ${i + 1}`);
  const dataRows = rows
    .slice(1)
    .map((r) => Array.from({ length: width }, (_, i) => ((r[i] ?? "") === "" ? null : r[i]!)));
  return { columns: header, rows: dataRows };
}

/** Run a headless Titer project workflow (CSV inject -> script -> .hlx + report). */
export function runHeadlessWorkflow(input: HeadlessRunInput): HeadlessRunResult {
  let raw: unknown;
  try {
    raw = JSON.parse(input.projectJson);
  } catch (err) {
    return {
      ok: false,
      error: `Invalid project JSON: ${err instanceof Error ? err.message : String(err)}`,
      log: [],
    };
  }

  const parsed = parseProjectFile(raw);
  if ("error" in parsed) {
    return { ok: false, error: parsed.error, log: [] };
  }

  let doc: ScriptDoc = {
    nodes: parsed.project.nodes,
    rootOrder: parsed.project.rootOrder,
    childOrder: parsed.project.childOrder,
    activeNodeId: parsed.project.activeNodeId,
    ...(parsed.project.projectName ? { projectName: parsed.project.projectName } : {}),
  };

  if (input.dataCsv !== undefined) {
    const tableData = csvToTableData(input.dataCsv);
    if (!tableData) {
      return { ok: false, error: "Input CSV is empty or contains no usable header row.", log: [] };
    }
    const targetId =
      input.targetTableId ??
      doc.rootOrder.find((id) => doc.nodes[id]?.type === "table") ??
      Object.values(doc.nodes).find((n) => n.type === "table")?.id;
    const target = targetId ? doc.nodes[targetId] : undefined;
    if (!target || target.type !== "table") {
      return {
        ok: false,
        error: input.targetTableId
          ? `Target table “${input.targetTableId}” was not found in the project.`
          : "Project contains no table to receive CSV data.",
        log: [],
      };
    }
    doc = {
      ...doc,
      nodes: {
        ...doc.nodes,
        [target.id]: { ...target, data: tableData },
      },
    };
  }

  let effects: ScriptEffect[] = [];
  let log: string[] = [];
  if (input.scriptText !== undefined && input.scriptText.trim() !== "") {
    const res = runScript(doc, input.scriptText, input.files ?? {});
    if (res.stopped) {
      const errMsg = [...res.log].reverse().find((l) => /^Line \d+:/.test(l)) ?? res.log.at(-1) ?? "Script stopped.";
      return { ok: false, error: errMsg, log: res.log };
    }
    doc = res.doc;
    effects = res.effects;
    log = res.log;
  }

  // Sweep 175 C4: carry the FULL parsed payload through — scripts,
  // saved layouts, table folders, template block and unknown keys
  // used to be dropped on every headless run, silently shrinking the
  // project. The script doc only owns nodes/order/active/projectName.
  const carried = parsed.project;
  const outJson = serializeProjectFile({
    nodes: doc.nodes,
    rootOrder: doc.rootOrder,
    childOrder: doc.childOrder,
    activeNodeId: doc.activeNodeId,
    ...(doc.projectName ? { projectName: doc.projectName } : {}),
    ...(carried.template ? { template: carried.template } : {}),
    ...(carried.scripts?.length ? { scripts: carried.scripts } : {}),
    ...(carried.savedLayouts?.length ? { savedLayouts: carried.savedLayouts } : {}),
    ...(carried.tableFolders?.length ? { tableFolders: carried.tableFolders } : {}),
    ...(carried.fileUnknowns ? { fileUnknowns: carried.fileUnknowns } : {}),
    ...(carried.projectUnknowns ? { projectUnknowns: carried.projectUnknowns } : {}),
  });
  // Sweep 175 C4: script effects (exports, file writes, save, print,
  // send-to-office) are NOT executed headlessly — say so per effect
  // in warnings and the log instead of reporting silent success.
  const warnings = effects.map((effect) => {
    const target = "path" in effect && effect.path ? ` (${effect.path})` : "";
    return `Script effect not executed in headless mode: ${effect.type}${target}. Run the script in Titer to perform it.`;
  });
  log = [...log, ...warnings.map((w) => `WARNING: ${w}`)];

  const reportMarkdown = formatProjectReportMarkdown(
    {
      nodes: doc.nodes,
      rootOrder: doc.rootOrder,
      childOrder: doc.childOrder,
    },
    input.reportTitle
      ? { title: input.reportTitle }
      : doc.projectName
        ? { title: doc.projectName }
        : {},
  );

  const allNodes = Object.values(doc.nodes);
  return {
    ok: true,
    projectJson: outJson,
    reportMarkdown,
    summary: {
      tables: allNodes.filter((n) => n.type === "table").length,
      analyses: allNodes.filter((n) => n.type === "analysis").length,
      graphs: allNodes.filter((n) => n.type === "graph").length,
      figures: allNodes.filter((n) => n.type === "figure").length,
      effectsCount: effects.length,
    },
    effects,
    warnings,
    log,
  };
}
