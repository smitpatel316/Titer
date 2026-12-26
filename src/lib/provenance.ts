// Deterministic project provenance manifest (Roadmap D4-4b).
//
// Captures Titer version, pinned R/webR/package versions, table SHA-256 digests
// over the full canonical TableData, excluded-cell counts, analysis parameters,
// and graph metadata. Uses Web Crypto `crypto.subtle` so it runs identically in
// Node and Chromium. (21 CFR Part 11 e-signatures are explicitly out of scope.)
import pkg from "../../package.json" with { type: "json" };
const APP_VERSION = pkg.version;
import { PACKAGE_REGISTRY, R_VERSION, WEBR_VERSION } from "../stats/webr";
import type { ProjectNode, ProjectScript, SavedLayout, TableData, TableFolder } from "../store/types";

// v2: otherNodes joined the manifest and the canonical array encoding
// gained length/hole markers (E20) — strict consumers can now tell.
export const PROVENANCE_SCHEMA_VERSION = 2 as const;
export const TITER_DOI = "10.5281/zenodo.24569160";
export const TITER_LICENSE = "GPL-3.0-or-later";

export interface ProvenanceProjectInput {
  filePath?: string | null;
  nodes: Record<string, ProjectNode>;
  rootOrder: string[];
  childOrder: Record<string, string[]>;
  /** Full-payload fields (sweep 176 D6): the RO-Crate's project.hlx
   *  must carry them or the archive silently loses the project's
   *  scripts, layouts, folders, name and unknown keys. The
   *  provenance manifest itself ignores them. */
  activeNodeId?: string | null;
  projectName?: string;
  scripts?: ProjectScript[];
  savedLayouts?: SavedLayout[];
  tableFolders?: TableFolder[];
  fileUnknowns?: Record<string, unknown>;
  projectUnknowns?: Record<string, unknown>;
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

export interface OtherNodeProvenanceEntry {
  id: string;
  name: string;
  type: string;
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
  /** Every other node (figures, info sheets, samples, tables with no
   *  data) — they were silently omitted before (sweep 175 D13). */
  otherNodes: OtherNodeProvenanceEntry[];
}

/** Escape one cell per RFC 4180, defusing spreadsheet formula
 *  injection: a cell starting with = + - @ (or whitespace then one)
 *  is prefixed with a single quote unless it is a plain number —
 *  opening the canonical CSV in a spreadsheet must not execute it
 *  (sweep 175 D14). */
export function csvEscape(value: string | null | undefined): string {
  if (value == null) return "";
  let s = value;
  if (/^\s*[=+\-@|%]/.test(s) && !/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s.trim()))
    s = `'${s}`;
  if (s === "") return '""';
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** Serialize TableData to deterministic RFC 4180 CSV (`\n` line endings).
 *  Ragged rows keep their exact field count (wider rows are not
 *  truncated, shorter rows are not padded), and "" (quoted empty) is
 *  distinct from null (bare empty) (sweep 175 D14). */
export function tableDataToCanonicalCsv(data: TableData): string {
  const header = data.columns.map(csvEscape).join(",");
  const rows = data.rows.map((row) => row.map((cell) => csvEscape(cell)).join(","));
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
  return new Set(node.data?.excluded ?? []).size;
}

/** Canonical encoding for hashing: every value is type-tagged, so no
 *  string can collide with a tagged non-string (the old "\0NaN" style
 *  relied on JSON escaping), -0 differs from 0, and Date/RegExp/Set/Map/
 *  BigInt/typed arrays encode by value instead of collapsing to {}
 *  or throwing. Circular structures throw a clear error instead of
 *  overflowing the stack (sweep 175 D13). */
export function canonicalJson(value: unknown): string {
  return encodeCanonical(value, new Set());
}

function encodeCanonical(value: unknown, seen: Set<object>): string {
  if (value === undefined) return "u";
  if (value === null) return "z";
  switch (typeof value) {
    case "number":
      if (Number.isNaN(value)) return "n:NaN";
      if (!Number.isFinite(value)) return value > 0 ? "n:Inf" : "n:-Inf";
      if (Object.is(value, -0)) return "n:-0";
      return `n:${value}`;
    case "string":
      return `s:${JSON.stringify(value)}`;
    case "boolean":
      return value ? "b:1" : "b:0";
    case "bigint":
      return `i:${value}`;
    case "symbol":
    case "function":
      return `f:${JSON.stringify(String(value))}`;
  }
  const obj = value as object;
  if (seen.has(obj)) throw new Error("Cannot hash a circular structure for provenance.");
  seen.add(obj);
  try {
    if (value instanceof Date) return `d:${value.getTime()}`;
    if (value instanceof RegExp) return `r:${JSON.stringify(value.source)}/${value.flags}`;
    if (Array.isArray(value)) {
      // Length + hole markers: value.map skips holes, so [,] and []
      // both encoded a:[] and distinct data shared a hash (E20).
      const items: string[] = [];
      for (let i = 0; i < value.length; i++)
        items.push(i in value ? encodeCanonical(value[i], seen) : "h");
      return `a:${value.length}:[${items.join(",")}]`;
    }
    if (value instanceof Set)
      return `e:{${[...value].map((v) => encodeCanonical(v, seen)).sort().join(",")}}`;
    if (value instanceof Map)
      return `m:{${[...value.entries()]
        .map(([k, v]) => `${encodeCanonical(k, seen)}=>${encodeCanonical(v, seen)}`)
        .sort()
        .join(",")}}`;
    if (ArrayBuffer.isView(value)) {
      const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
      return `y:${value.constructor.name}:[${[...bytes].join(",")}]`;
    }
    const rec = value as Record<string, unknown>;
    const keys = Object.keys(rec).sort();
    return `o:{${keys.map((k) => `${JSON.stringify(k)}:${encodeCanonical(rec[k], seen)}`).join(",")}}`;
  } finally {
    seen.delete(obj);
  }
}

/** SHA-256 over the FULL canonical TableData — columns, ragged rows as
 *  stored, groups/replicates/subgroups, exclusions, cell formulas — not
 *  just the rectangular CSV projection, which was blind to all of those
 *  (sweep 173 B15). */
export async function tableDataSha256(data: TableData): Promise<string> {
  return sha256HexText(canonicalJson(data));
}

/** Order project nodes deterministically in outline order (depth-first,
 *  so grandchildren sit under their parent instead of falling into the
 *  sorted leftover pile — sweep 175 D13), then leftover IDs sorted. */
export function orderNodesDeterministic(project: ProvenanceProjectInput): ProjectNode[] {
  const ordered: ProjectNode[] = [];
  const seen = new Set<string>();
  const push = (id: string) => {
    if (seen.has(id)) return;
    const node = project.nodes[id];
    if (!node) return;
    seen.add(id);
    ordered.push(node);
    for (const childId of project.childOrder[id] ?? []) push(childId);
  };
  for (const rootId of project.rootOrder) push(rootId);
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
  const otherNodes: OtherNodeProvenanceEntry[] = [];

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
    } else {
      otherNodes.push({
        id: node.id,
        name: node.name,
        type: node.type,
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
    otherNodes,
  };
}
