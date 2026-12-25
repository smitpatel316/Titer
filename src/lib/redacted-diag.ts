// Privacy-guaranteed redacted diagnostic bundle builder (Roadmap M7-3).
//
// Produces an anonymized structural snapshot + scrubbed error log suitable for
// bug reports and GitHub issues. Strips home directory paths, email addresses,
// API keys/tokens, node/column names, floating notes, and ALL table cell values.
// Never auto-uploads anywhere.
import pkg from "../../package.json" with { type: "json" };
const APP_VERSION = pkg.version;
import { R_VERSION, WEBR_VERSION } from "../stats/webr";
import type { ProjectNode } from "../store/types";

export const DIAG_BUNDLE_SCHEMA_VERSION = 1 as const;
const MAX_ERROR_LINES = 200;

export interface RedactedTableSummary {
  id: string;
  tableType: string;
  rowCount: number;
  colCount: number;
  excludedCount: number;
}

export interface RedactedAnalysisSummary {
  id: string;
  analysisType: string;
  hasCachedResult: boolean;
  hasError: boolean;
}

export interface RedactedGraphSummary {
  id: string;
  graphType: string;
}

export interface RedactedDiagnosticBundle {
  schemaVersion: typeof DIAG_BUNDLE_SCHEMA_VERSION;
  generatedAt: string;
  appVersion: string;
  platform: string;
  arch: string;
  engine: {
    rVersion: string;
    webrVersion: string;
  };
  projectSummary: {
    hasProject: boolean;
    nodeCounts: Record<string, number>;
    tables: RedactedTableSummary[];
    analyses: RedactedAnalysisSummary[];
    graphs: RedactedGraphSummary[];
  };
  errorLog: string[];
}

export interface RedactedDiagnosticInput {
  appVersion?: string;
  platform?: string;
  arch?: string;
  rVersion?: string;
  webrVersion?: string;
  errorLog?: readonly string[];
  project?: {
    filePath?: string | null;
    nodes: Record<string, ProjectNode>;
    rootOrder: string[];
    childOrder: Record<string, string[]>;
  };
  generatedAt?: string;
}

/** Scrub filesystem paths, emails, and common credential patterns from free text. */
export function scrubSensitiveText(text: string): string {
  return text
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer <REDACTED_SECRET>")
    .replace(/\b(?:sk|pk|ghp|gho|xoxb|xoxp|AKIA)[-_A-Za-z0-9]{12,}\b/g, "<REDACTED_SECRET>")
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, "<REDACTED_SECRET>")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "<REDACTED_EMAIL>")
    .replace(/\/Users\/[^/\s"')]+(?:\/[^\s"')]+)*/g, "<REDACTED_PATH>")
    .replace(/\/home\/[^/\s"')]+(?:\/[^\s"')]+)*/g, "<REDACTED_PATH>")
    .replace(/[A-Za-z]:\\Users\\[^\\\s"')]+(?:\\[^\s"')]+)*/gi, "<REDACTED_PATH>");
}

function excludedCountOf(node: ProjectNode): number {
  const ex = (node as { excluded?: unknown }).excluded;
  if (!ex) return 0;
  if (Array.isArray(ex)) return ex.length;
  if (ex instanceof Set) return ex.size;
  if (typeof ex === "object") return Object.keys(ex as Record<string, unknown>).length;
  return 0;
}

/** Build an anonymized, cell-free diagnostic bundle for voluntary bug reporting. */
export function buildRedactedDiagnosticBundle(
  input: RedactedDiagnosticInput = {},
): RedactedDiagnosticBundle {
  const nodeCounts: Record<string, number> = {};
  const tables: RedactedTableSummary[] = [];
  const analyses: RedactedAnalysisSummary[] = [];
  const graphs: RedactedGraphSummary[] = [];

  if (input.project) {
    const ids = Object.keys(input.project.nodes).sort();
    let tIdx = 1;
    let aIdx = 1;
    let gIdx = 1;
    for (const id of ids) {
      const node = input.project.nodes[id];
      if (!node) continue;
      nodeCounts[node.type] = (nodeCounts[node.type] ?? 0) + 1;
      if (node.type === "table") {
        tables.push({
          id: `table_${tIdx++}`,
          tableType: node.tableType ?? "column",
          rowCount: node.data?.rows.length ?? 0,
          colCount: node.data?.columns.length ?? 0,
          excludedCount: excludedCountOf(node),
        });
      } else if (node.type === "analysis") {
        const cached = node.cachedResult as { error?: unknown } | undefined;
        analyses.push({
          id: `analysis_${aIdx++}`,
          analysisType: node.analysisType ?? node.pluginAnalysisId ?? "unknown",
          hasCachedResult: Boolean(cached),
          hasError: Boolean(cached && "error" in cached && cached.error),
        });
      } else if (node.type === "graph") {
        graphs.push({
          id: `graph_${gIdx++}`,
          graphType: node.graphType ?? "unknown",
        });
      }
    }
  }

  const rawLines = input.errorLog ?? [];
  const errorLog = rawLines
    .slice(-MAX_ERROR_LINES)
    .map((line) => scrubSensitiveText(line).slice(0, 500));

  return {
    schemaVersion: DIAG_BUNDLE_SCHEMA_VERSION,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    appVersion: input.appVersion ?? APP_VERSION,
    platform: input.platform ?? "unknown",
    arch: input.arch ?? "unknown",
    engine: {
      rVersion: input.rVersion ?? R_VERSION,
      webrVersion: input.webrVersion ?? WEBR_VERSION,
    },
    projectSummary: {
      hasProject: Boolean(input.project),
      nodeCounts,
      tables,
      analyses,
      graphs,
    },
    errorLog,
  };
}

/** Verify none of the forbidden sensitive substrings appear inside the serialized bundle. */
export function verifyBundleRedaction(
  bundleJson: string,
  forbiddenTokens: readonly string[],
): { clean: boolean; leaks: string[] } {
  const leaks: string[] = [];
  for (const token of forbiddenTokens) {
    if (!token) continue;
    if (bundleJson.includes(token)) leaks.push(token);
  }
  return { clean: leaks.length === 0, leaks };
}
