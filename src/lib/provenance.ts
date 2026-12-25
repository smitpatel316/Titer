// Deterministic project provenance manifest (Roadmap D4-4b).
//
// Captures Titer version, pinned R/webR/package versions, table SHA-256 digests
// over canonical RFC 4180 CSV text, excluded-cell counts, analysis parameters,
// and graph metadata. Uses Web Crypto `crypto.subtle` so it runs identically in
// Node and Chromium. (21 CFR Part 11 e-signatures are explicitly out of scope.)
import { version as APP_VERSION } from "../../package.json";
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
  const ex = (node as { excluded?: unknown }).excluded;
  if (!ex) return 0;
  if (Array.isArray(ex)) return ex.length;
  if (ex instanceof Set) return ex.size;
  if (typeof ex === "object") return Object.keys(ex as Record<string, unknown>).length;
  return 0;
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
      const csv = tableDataToCanonicalCsv(node.data);
      tables.push({
        id: node.id,
        name: node.name,
        tableType: node.tableType ?? "column",
        rows: node.data.rows.length,
        columns: node.data.columns.length,
        excludedCells: excludedCellCount(node),
        sha256: await sha256HexText(csv),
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

  return {
    schemaVersion: PROVENANCE_SCHEMA_VERSION,
    generatedAt: opts?.generatedAt ?? new Date().toISOString(),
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
