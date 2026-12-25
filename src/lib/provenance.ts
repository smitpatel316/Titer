// Deterministic project provenance manifest (Roadmap D4-4b).
//
// Captures Titer version, pinned R/webR/package versions, table SHA-256 digests
// over the full canonical TableData, excluded-cell counts, analysis parameters,
// and graph metadata. Uses Web Crypto `crypto.subtle` so it runs identically in
// Node and Chromium. (21 CFR Part 11 e-signatures are explicitly out of scope.)
import pkg from "../../package.json" with { type: "json" };
const APP_VERSION = pkg.version;
import { PACKAGE_REGISTRY, R_VERSION, WEBR_VERSION } from "../stats/webr";
import type { ProjectNode, TableData } from "../store/types";

export const PROVENANCE_SCHEMA_VERSION = 1 as const;
export const TITER_DOI = "10.5281/zenodo.24569160";
export const TITER_LICENSE = "GPL-3.0-or-later";

export interface ProvenanceProjectInput {
  filePath?: string | null;
  nodes: Record<string, ProjectNode>;
  rootOrder: string[];
  childOrder: Record<string, string[]>;
}

export interface TableProvenanceEntry {
  id: string;
  name: string;
  tableType: string;
  rows: number;
  columns: number;
  excludedCells: number;
  sha256: string;
}

export interface AnalysisProvenanceEntry {
  id: string;
  name: string;
  analysisType: string;
  parentId: string | null;
  params: unknown;
  hasCachedResult: boolean;
}

export interface GraphProvenanceEntry {
  id: string;
  name: string;
  graphType: string;
  parentId: string | null;
}

export interface ProjectProvenance {
  schemaVersion: typeof PROVENANCE_SCHEMA_VERSION;
  generatedAt: string;
  app: {
    name: "Titer";
    version: string;
    license: typeof TITER_LICENSE;
    doi: typeof TITER_DOI;
  };
  engine: {
    rVersion: string;
    webrVersion: string;
    packages: { name: string; version: string }[];
  };
  tables: TableProvenanceEntry[];
  analyses: AnalysisProvenanceEntry[];
  graphs: GraphProvenanceEntry[];
}

/** Escape one cell per RFC 4180. */
export function csvEscape(value: string | null | undefined): string {
  const s = value ?? "";
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** Serialize TableData to deterministic RFC 4180 CSV (`\n` line endings). */
export function tableDataToCanonicalCsv(data: TableData): string {
  const header = data.columns.map(csvEscape).join(",");
  const rows = data.rows.map((row) =>
    data.columns.map((_, i) => csvEscape(row[i] ?? "")).join(","),
  );
  return [header, ...rows].join("\n") + "\n";
}

/** Lowercase hex SHA-256 using Web Crypto (Node 20+ and Chromium). */
export async function sha256HexBytes(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", copy);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function sha256HexText(text: string): Promise<string> {
  return sha256HexBytes(new TextEncoder().encode(text));
}

function excludedCellCount(node: ProjectNode): number {
  // Exclusions live on the table data (`data.excluded`, "row,col" keys) —
  // reading `node.excluded` always counted 0 (sweep 173 B15).
  return node.data?.excluded?.length ?? 0;
}

/** Canonical JSON for hashing: sorted keys, undefined-valued keys kept
 *  distinct from absent ones, NaN/Infinity tagged instead of collapsing
 *  to null the way JSON.stringify does. */
export function canonicalJson(value: unknown): string {
  if (value === undefined) return '"\u0000undefined"';
  if (typeof value === "number") {
    if (Number.isNaN(value)) return '"\u0000NaN"';
    if (!Number.isFinite(value)) return value > 0 ? '"\u0000Infinity"' : '"\u0000-Infinity"';
    return JSON.stringify(value);
  }
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? '""';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const rec = value as Record<string, unknown>;
  const keys = Object.keys(rec).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(rec[k])}`).join(",")}}`;
}

/** SHA-256 over the FULL canonical TableData — columns, ragged rows as
 *  stored, groups/replicates/subgroups, exclusions, cell formulas — not
 *  just the rectangular CSV projection, which was blind to all of those
 *  (sweep 173 B15). */
export async function tableDataSha256(data: TableData): Promise<string> {
  return sha256HexText(canonicalJson(data));
}

/** Order project nodes deterministically in outline order, then leftover IDs sorted. */
export function orderNodesDeterministic(project: ProvenanceProjectInput): ProjectNode[] {
  const ordered: ProjectNode[] = [];
  const seen = new Set<string>();
  const push = (id: string) => {
    if (seen.has(id)) return;
    const node = project.nodes[id];
    if (!node) return;
    seen.add(id);
    ordered.push(node);
  };
  for (const rootId of project.rootOrder) {
    push(rootId);
    for (const childId of project.childOrder[rootId] ?? []) push(childId);
  }
  for (const id of Object.keys(project.nodes).filter((k) => !seen.has(k)).sort()) {
    push(id);
  }
  return ordered;
}

/** Build a deterministic provenance manifest for a project. */
export async function buildProjectProvenance(
  project: ProvenanceProjectInput,
  opts?: { generatedAt?: string; appVersion?: string },
): Promise<ProjectProvenance> {
  const nodes = orderNodesDeterministic(project);
  const tables: TableProvenanceEntry[] = [];
  const analyses: AnalysisProvenanceEntry[] = [];
  const graphs: GraphProvenanceEntry[] = [];

  for (const node of nodes) {
    if (node.type === "table" && node.data) {
      tables.push({
        id: node.id,
        name: node.name,
        tableType: node.tableType ?? "column",
        rows: node.data.rows.length,
        columns: node.data.columns.length,
        excludedCells: excludedCellCount(node),
        sha256: await tableDataSha256(node.data),
      });
    } else if (node.type === "analysis") {
      analyses.push({
        id: node.id,
        name: node.name,
        analysisType: node.analysisType ?? node.pluginAnalysisId ?? "unknown",
        parentId: node.parentId ?? null,
        params: node.analysisParams ?? null,
        hasCachedResult: Boolean(node.cachedResult),
      });
    } else if (node.type === "graph") {
      graphs.push({
        id: node.id,
        name: node.name,
        graphType: node.graphType ?? "unknown",
        parentId: node.parentId ?? null,
      });
    }
  }

  const generatedAt = opts?.generatedAt ?? new Date().toISOString();
  if (Number.isNaN(Date.parse(generatedAt))) {
    throw new Error(`Invalid generatedAt timestamp: ${generatedAt}`);
  }
  return {
    schemaVersion: PROVENANCE_SCHEMA_VERSION,
    generatedAt,
    app: {
      name: "Titer",
      version: opts?.appVersion ?? APP_VERSION,
      license: TITER_LICENSE,
      doi: TITER_DOI,
    },
    engine: {
      rVersion: R_VERSION,
      webrVersion: WEBR_VERSION,
      packages: PACKAGE_REGISTRY.map((p) => ({ name: p.name, version: p.version })),
    },
    tables,
    analyses,
    graphs,
  };
}
