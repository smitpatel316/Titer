// FAIR RO-Crate 1.1 reproducible archive builder & verifier (Roadmap D4-5).
//
// Bundles project.hlx, provenance.json, report.md, canonical table CSVs, and
// optional figures/scripts into a ZIP archive with `ro-crate-metadata.json`
// carrying SHA-256 checksums for every bundled file. Works identically in Node
// and Chromium via JSZip + Web Crypto.
import JSZip from "jszip";
import { formatProjectReportMarkdown } from "./project-report";
import {
  buildProjectProvenance,
  orderNodesDeterministic,
  sha256HexBytes,
  tableDataToCanonicalCsv,
  TITER_DOI,
  TITER_LICENSE,
  type ProvenanceProjectInput,
} from "./provenance";

export const RO_CRATE_CONTEXT = "https://w3id.org/ro/crate/1.1/context" as const;
export const RO_CRATE_SPEC = "https://w3id.org/ro/crate/1.1" as const;
export const RO_CRATE_METADATA_FILE = "ro-crate-metadata.json" as const;

export interface RoCrateExtraFile {
  /** Path inside archive, e.g. "figures/plot.svg" or "scripts/fit.R". */
  path: string;
  content: string | Uint8Array;
  encodingFormat: string;
  description?: string;
}

export interface RoCrateEntity {
  "@id": string;
  "@type": string | string[];
  [key: string]: unknown;
}

export interface RoCrateMetadata {
  "@context": typeof RO_CRATE_CONTEXT;
  "@graph": RoCrateEntity[];
}

export interface RoCrateBuildResult {
  bytes: Uint8Array;
  manifest: RoCrateMetadata;
  files: string[];
}

export interface RoCrateInspectionResult {
  valid: boolean;
  metadataFound: boolean;
  contextOk: boolean;
  checkedFiles: string[];
  missingFiles: string[];
  mismatchedFiles: { path: string; expected: string; actual: string }[];
  errors: string[];
}

/** Sanitize a table/file name into a safe single path segment (no traversal). */
export function safeArchiveSegment(name: string, fallback = "item"): string {
  const cleaned = name
    .replace(/\0/g, "")
    .replace(/[/\\]+/g, "_")
    .replace(/\.\.+/g, "_")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^[_.-]+|[_.-]+$/g, "")
    .slice(0, 80);
  return cleaned || fallback;
}

/** Validate an extra archive path stays strictly relative with no `..` segments. */
function sanitizeExtraPath(rawPath: string): string {
  const parts = rawPath
    .replace(/\\/g, "/")
    .split("/")
    .filter((p) => p.length > 0 && p !== ".");
  if (parts.length === 0 || parts.some((p) => p === "..")) {
    throw new Error(`Unsafe archive path rejected: ${rawPath}`);
  }
  return parts.map((p, idx) => safeArchiveSegment(p, `part${idx}`)).join("/");
}

function uniquePath(base: string, ext: string, used: Set<string>): string {
  let candidate = `${base}${ext}`;
  let n = 2;
  while (used.has(candidate)) {
    candidate = `${base}_${n++}${ext}`;
  }
  used.add(candidate);
  return candidate;
}

function toBytes(content: string | Uint8Array): Uint8Array {
  return typeof content === "string" ? new TextEncoder().encode(content) : content;
}

/** Build a FAIR RO-Crate 1.1 reproducible ZIP archive for a Titer project. */
export async function buildRoCrateArchive(
  project: ProvenanceProjectInput,
  opts?: {
    title?: string;
    description?: string;
    generatedAt?: string;
    appVersion?: string;
    extraFiles?: RoCrateExtraFile[];
  },
): Promise<RoCrateBuildResult> {
  const encoder = new TextEncoder();
  const generatedAt = opts?.generatedAt ?? new Date().toISOString();
  const provenance = await buildProjectProvenance(project, {
    generatedAt,
    appVersion: opts?.appVersion,
  });
  const title = opts?.title?.trim() || "Titer Reproducible Archive";
  const report = formatProjectReportMarkdown(project, { title });
  const projectJson = JSON.stringify(
    {
      filePath: project.filePath ?? null,
      nodes: project.nodes,
      rootOrder: project.rootOrder,
      childOrder: project.childOrder,
    },
    null,
    2,
  );

  const zip = new JSZip();
  const usedPaths = new Set<string>([RO_CRATE_METADATA_FILE]);
  const fileEntities: RoCrateEntity[] = [];
  const files: string[] = [];

  const addBundledFile = async (
    path: string,
    bytes: Uint8Array,
    encodingFormat: string,
    description?: string,
  ) => {
    const sha256 = await sha256HexBytes(bytes);
    zip.file(path, bytes);
    files.push(path);
    fileEntities.push({
      "@id": path,
      "@type": "File",
      name: path.split("/").pop() ?? path,
      encodingFormat,
      contentSize: bytes.byteLength,
      sha256,
      ...(description ? { description } : {}),
    });
  };

  usedPaths.add("project.hlx");
  await addBundledFile(
    "project.hlx",
    encoder.encode(projectJson),
    "application/json",
    "Titer project snapshot",
  );

  usedPaths.add("provenance.json");
  await addBundledFile(
    "provenance.json",
    encoder.encode(JSON.stringify(provenance, null, 2)),
    "application/json",
    "Engine versions and table SHA-256 provenance manifest",
  );

  usedPaths.add("report.md");
  await addBundledFile(
    "report.md",
    encoder.encode(report),
    "text/markdown",
    "Human-readable project analysis report",
  );

  for (const node of orderNodesDeterministic(project)) {
    if (node.type === "table" && node.data) {
      const safe = safeArchiveSegment(node.name, node.id);
      const path = uniquePath(`tables/${safe}`, ".csv", usedPaths);
      await addBundledFile(
        path,
        encoder.encode(tableDataToCanonicalCsv(node.data)),
        "text/csv",
        `Canonical CSV export for table "${node.name}"`,
      );
    }
  }

  for (const extra of opts?.extraFiles ?? []) {
    const safePath = sanitizeExtraPath(extra.path);
    if (usedPaths.has(safePath)) {
      throw new Error(`Duplicate archive path: ${safePath}`);
    }
    usedPaths.add(safePath);
    await addBundledFile(safePath, toBytes(extra.content), extra.encodingFormat, extra.description);
  }

  const manifest: RoCrateMetadata = {
    "@context": RO_CRATE_CONTEXT,
    "@graph": [
      {
        "@id": RO_CRATE_METADATA_FILE,
        "@type": "CreativeWork",
        conformsTo: { "@id": RO_CRATE_SPEC },
        about: { "@id": "./" },
      },
      {
        "@id": "./",
        "@type": "Dataset",
        name: title,
        ...(opts?.description ? { description: opts.description } : {}),
        datePublished: generatedAt,
        license: TITER_LICENSE,
        hasPart: fileEntities.map((e) => ({ "@id": e["@id"] })),
        mentions: [{ "@id": "#titer" }],
      },
      {
        "@id": "#titer",
        "@type": "SoftwareApplication",
        name: provenance.app.name,
        version: provenance.app.version,
        license: provenance.app.license,
        identifier: `https://doi.org/${TITER_DOI}`,
        softwareRequirements: `R ${provenance.engine.rVersion} (webR ${provenance.engine.webrVersion})`,
      },
      ...fileEntities,
    ],
  };

  zip.file(RO_CRATE_METADATA_FILE, JSON.stringify(manifest, null, 2));
  const bytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  return { bytes, manifest, files: [RO_CRATE_METADATA_FILE, ...files] };
}

/** Open and verify an RO-Crate 1.1 archive's metadata and SHA-256 digests. */
export async function inspectRoCrateArchive(bytes: Uint8Array): Promise<RoCrateInspectionResult> {
  const errors: string[] = [];
  const checkedFiles: string[] = [];
  const missingFiles: string[] = [];
  const mismatchedFiles: { path: string; expected: string; actual: string }[] = [];

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch (err) {
    return {
      valid: false,
      metadataFound: false,
      contextOk: false,
      checkedFiles,
      missingFiles,
      mismatchedFiles,
      errors: [`Invalid ZIP archive: ${String(err)}`],
    };
  }

  const metaFile = zip.file(RO_CRATE_METADATA_FILE);
  if (!metaFile) {
    return {
      valid: false,
      metadataFound: false,
      contextOk: false,
      checkedFiles,
      missingFiles,
      mismatchedFiles,
      errors: [`Missing ${RO_CRATE_METADATA_FILE}.`],
    };
  }

  let manifest: Record<string, unknown>;
  try {
    manifest = JSON.parse(await metaFile.async("string")) as Record<string, unknown>;
  } catch {
    return {
      valid: false,
      metadataFound: true,
      contextOk: false,
      checkedFiles,
      missingFiles,
      mismatchedFiles,
      errors: [`${RO_CRATE_METADATA_FILE} is not valid JSON.`],
    };
  }

  const contextOk = manifest["@context"] === RO_CRATE_CONTEXT;
  if (!contextOk) errors.push(`Unexpected @context: ${String(manifest["@context"])}`);

  const graph = Array.isArray(manifest["@graph"]) ? (manifest["@graph"] as RoCrateEntity[]) : [];
  if (!graph.some((e) => e["@id"] === "./" && e["@type"] === "Dataset")) {
    errors.push("Missing root Dataset entity './' in @graph.");
  }

  for (const entity of graph) {
    if (entity["@type"] !== "File") continue;
    const path = String(entity["@id"]);
    if (path.includes("..") || path.startsWith("/")) {
      errors.push(`Unsafe File @id in manifest: ${path}`);
      continue;
    }
    const entry = zip.file(path);
    if (!entry) {
      missingFiles.push(path);
      continue;
    }
    const actualBytes = await entry.async("uint8array");
    const actualHash = await sha256HexBytes(actualBytes);
    checkedFiles.push(path);
    const expectedHash = typeof entity.sha256 === "string" ? entity.sha256 : "";
    if (!expectedHash || actualHash !== expectedHash) {
      mismatchedFiles.push({ path, expected: expectedHash, actual: actualHash });
    }
  }

  return {
    valid: errors.length === 0 && missingFiles.length === 0 && mismatchedFiles.length === 0,
    metadataFound: true,
    contextOk,
    checkedFiles,
    missingFiles,
    mismatchedFiles,
    errors,
  };
}
