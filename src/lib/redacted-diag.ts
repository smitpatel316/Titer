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
  let out = text;
  // Credentials first, before path rules can mangle their context.
  out = out
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer <REDACTED_SECRET>")
    // JWTs (header.payload.signature, base64url).
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\b/g, "<REDACTED_SECRET>")
    .replace(/\b(?:github_pat_|glpat-|ghp_|gho_|ghu_|ghs_|ghr_|sk-|pk-|xox[bpar]-|AKIA)[A-Za-z0-9_-]{8,}\b/g, "<REDACTED_SECRET>")
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, "<REDACTED_SECRET>")
    // key=value / key: value credential assignments (quoted or bare).
    .replace(
      /\b(api[_-]?key|access[_-]?token|auth[_-]?token|refresh[_-]?token|password|passwd|secret|token|authorization)\b(\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s"',;)\]]+)/gi,
      "$1$2<REDACTED_SECRET>",
    )
    // URL userinfo and credential query parameters.
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/)[^/\s@]+@/gi, "$1<REDACTED_SECRET>@")
    .replace(
      /([?&](?:api[_-]?key|access[_-]?token|auth|password|secret|signature|sig|token|x-amz-signature|x-amz-credential)=)[^&\s"')]+/gi,
      "$1<REDACTED_SECRET>",
    )
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "<REDACTED_EMAIL>");
  // Paths. A path ending in a file extension may contain spaces in its
  // segments ("My Documents/Secret Patient.hlx") — consume through the
  // extension; then the no-space form for extensionless paths. Roots
  // cover /Volumes, /private, ~/ and ~user/, any Windows drive (D:\…),
  // and UNC shares — all leaked before (sweep 175 D7).
  const roots = String.raw`(?:/(?:Users|home|Volumes|private|var|tmp|etc|opt|mnt|media|srv|root|usr/local)/|~[A-Za-z0-9._-]*/)`;
  out = out
    .replace(new RegExp(String.raw`${roots}[^"'\n;)\]]*?\.[A-Za-z0-9]{1,10}(?=$|[\s"'),;\]])`, "g"), "<REDACTED_PATH>")
    .replace(new RegExp(String.raw`${roots}[^\s"')\]]*`, "g"), "<REDACTED_PATH>")
    .replace(/[A-Za-z]:\\[^"'\n;)\]]*?\.[A-Za-z0-9]{1,10}(?=$|[\s"'),;\]])/g, "<REDACTED_PATH>")
    .replace(/[A-Za-z]:\\[^\s"')\]]*/g, "<REDACTED_PATH>")
    .replace(/\\\\[^"'\n;)\]]*?\.[A-Za-z0-9]{1,10}(?=$|[\s"'),;\]])/g, "<REDACTED_PATH>")
    .replace(/\\\\[^\s"')\]]+/g, "<REDACTED_PATH>");
  return out;
}

function excludedCountOf(node: ProjectNode): number {
  // Exclusions live on the table data (`data.excluded`, "row,col" keys);
  // reading node.excluded always counted 0 (sweep 175 D7). Unique keys.
  const ex: unknown = node.data?.excluded;
  if (!ex) return 0;
  if (Array.isArray(ex)) return new Set(ex).size;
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
