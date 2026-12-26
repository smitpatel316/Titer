// FAIR RO-Crate 1.1 reproducible archive builder & verifier (Roadmap D4-5).
//
// Bundles project.hlx, provenance.json, report.md, canonical table CSVs, and
// optional figures/scripts into a ZIP archive with `ro-crate-metadata.json`
// carrying a SHA-256 checksum for every bundled file except the metadata
// file itself (a file cannot checksum itself). Works identically in Node
// and Chromium via JSZip + Web Crypto.
import JSZip from "jszip";
import { serializeProjectFile } from "./project-file";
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
const LICENSE_ID = "https://spdx.org/licenses/GPL-3.0-or-later.html";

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

const cleanSegment = (name: string): string =>
  name
    .replace(/\0/g, "")
    .replace(/[/\\]+/g, "_")
    .replace(/\.\.+/g, "_")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^[_.-]+|[_.-]+$/g, "")
    .slice(0, 80);

/** Windows reserved device names: a segment that is one of these cannot be
 *  extracted on Windows, so it is prefixed. */
const RESERVED_SEGMENT = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

/** Sanitize a table/file name into a safe single path segment (no traversal).
 *  The fallback is sanitized too — an unsanitized node.id fallback was a
 *  traversal vector ("../../evil", sweep 173 B16). */
export function safeArchiveSegment(name: string, fallback = "item"): string {
  const cleaned = cleanSegment(name) || cleanSegment(fallback) || "item";
  return RESERVED_SEGMENT.test(cleaned) ? `_${cleaned}` : cleaned;
}

/** Validate an extra archive path stays strictly relative with no `..` segments. */
function sanitizeExtraPath(rawPath: string): string {
  // Absolute paths are rejected, not silently relativized (sweep 173 B16).
  if (/^(\/|\\|[A-Za-z]:)/.test(rawPath)) {
    throw new Error(`Unsafe archive path rejected: ${rawPath}`);
  }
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
  // Case-insensitive: "Tables/A.csv" and "tables/a.csv" collide on
  // case-insensitive filesystems (sweep 173 B16).
  const taken = new Set([...used].map((u) => u.toLowerCase()));
  let candidate = `${base}${ext}`;
  let n = 2;
  while (taken.has(candidate.toLowerCase())) {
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
  if (Number.isNaN(Date.parse(generatedAt))) {
    throw new Error(`Invalid generatedAt timestamp: ${generatedAt}`);
  }
  // Fixed ZIP entry dates from generatedAt: with a fixed generatedAt the
  // archive is byte-reproducible (sweep 173 B17).
  const zipDate = new Date(generatedAt);
  const provenance = await buildProjectProvenance(project, {
    generatedAt,
    appVersion: opts?.appVersion,
  });
  const title = opts?.title?.trim() || "Titer Reproducible Archive";
  const report = formatProjectReportMarkdown(project, { title });
  // A real .hlx (the {app, schemaVersion, project} envelope
  // parseProjectFile reads), never a bespoke snapshot — and never the
  // absolute source filePath, which leaked the author's filesystem layout
  // into a shareable archive (sweep 173 B14).
  const projectJson = serializeProjectFile({
    nodes: project.nodes,
    rootOrder: project.rootOrder,
    childOrder: project.childOrder,
    activeNodeId: project.activeNodeId ?? null,
    // Sweep 176 D6: thread the full payload (minus filePath) —
    // scripts/layouts/folders/projectName/unknowns used to be
    // dropped, dangling node folderIds in the archive.
    ...(project.projectName ? { projectName: project.projectName } : {}),
    ...(project.scripts?.length ? { scripts: project.scripts } : {}),
    ...(project.savedLayouts?.length ? { savedLayouts: project.savedLayouts } : {}),
    ...(project.tableFolders?.length ? { tableFolders: project.tableFolders } : {}),
    ...(project.fileUnknowns ? { fileUnknowns: project.fileUnknowns } : {}),
    ...(project.projectUnknowns ? { projectUnknowns: project.projectUnknowns } : {}),
  });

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
    zip.file(path, bytes, { date: zipDate });
    files.push(path);
    fileEntities.push({
      "@id": path,
      "@type": "File",
      name: path.split("/").pop() ?? path,
      encodingFormat,
      contentSize: String(bytes.byteLength),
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
    if ([...usedPaths].some((u) => u.toLowerCase() === safePath.toLowerCase())) {
      throw new Error(`Duplicate archive path: ${safePath}`);
    }
    // File/dir conflicts: an extra "a" beside "a/b", or "tables/x.csv"
    // beside the generated tables/ — extraction cannot hold both
    // (sweep 175 D14).
    for (const used of usedPaths) {
      const u = used.toLowerCase();
      const n = safePath.toLowerCase();
      if (u.startsWith(`${n}/`) || n.startsWith(`${u}/`))
        throw new Error(`Archive path "${safePath}" conflicts with "${used}" (file vs directory).`);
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
        license: { "@id": LICENSE_ID },
        hasPart: fileEntities.map((e) => ({ "@id": e["@id"] })),
        mentions: [{ "@id": "#titer" }],
      },
      {
        "@id": "#titer",
        "@type": "SoftwareApplication",
        name: provenance.app.name,
        version: provenance.app.version,
        license: { "@id": LICENSE_ID },
        identifier: `https://doi.org/${TITER_DOI}`,
        softwareRequirements: `R ${provenance.engine.rVersion} (webR ${provenance.engine.webrVersion})`,
      },
      {
        "@id": LICENSE_ID,
        "@type": "CreativeWork",
        name: TITER_LICENSE,
      },
      ...fileEntities,
    ],
  };

  zip.file(RO_CRATE_METADATA_FILE, JSON.stringify(manifest, null, 2), { date: zipDate });
  const bytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  return { bytes, manifest, files: [RO_CRATE_METADATA_FILE, ...files] };
}

/** Entry names from the ZIP central directory, or null when it cannot
 *  be located (JSZip already validated the archive by then). */
function centralDirectoryNames(bytes: Uint8Array): string[] | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // End of central directory record: scan back over the max comment.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65536); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const count = view.getUint16(eocd + 10, true);
  let off = view.getUint32(eocd + 16, true);
  const names: string[] = [];
  const decoder = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (off + 46 > bytes.length || view.getUint32(off, true) !== 0x02014b50) return null;
    const nameLen = view.getUint16(off + 28, true);
    const extraLen = view.getUint16(off + 30, true);
    const commentLen = view.getUint16(off + 32, true);
    if (off + 46 + nameLen > bytes.length) return null;
    names.push(decoder.decode(bytes.subarray(off + 46, off + 46 + nameLen)));
    off += 46 + nameLen + extraLen + commentLen;
  }
  return names;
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

  // Duplicate ZIP entries: JSZip collapses them on load, so scan the
  // central directory in the raw bytes (sweep 175 D14). Also collect
  // normalized entry names ("./x" === "x").
  const normalizePath = (raw: string): string | null => {
    let decoded: string;
    try {
      decoded = decodeURIComponent(raw);
    } catch {
      return null;
    }
    const parts = decoded.replace(/\\/g, "/").split("/");
    const out: string[] = [];
    for (const part of parts) {
      if (part === "" || part === ".") continue;
      if (part === "..") return null;
      out.push(part);
    }
    return out.join("/");
  };
  const rawNames = centralDirectoryNames(bytes);
  if (rawNames) {
    const seenRaw = new Map<string, number>();
    for (const name of rawNames) {
      const key = name.toLowerCase();
      seenRaw.set(key, (seenRaw.get(key) ?? 0) + 1);
    }
    for (const [name, count] of seenRaw) {
      if (count > 1) errors.push(`Duplicate entry in archive: ${name}`);
    }
  }
  const entryByNormalized = new Map<string, JSZip.JSZipObject>();
  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue;
    const normalized = normalizePath(entry.name);
    if (normalized === null) {
      errors.push(`Unsafe entry path in archive: ${entry.name}`);
      continue;
    }
    const prior = entryByNormalized.get(normalized.toLowerCase());
    if (prior && prior.name !== entry.name)
      errors.push(`Archive entries collide after normalization: ${prior.name} / ${entry.name}`);
    else entryByNormalized.set(normalized.toLowerCase(), entry);
  }
  const metaEntry = entryByNormalized.get(RO_CRATE_METADATA_FILE);
  const metaFile = metaEntry ?? zip.file(RO_CRATE_METADATA_FILE);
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

  // @context may be the string, an array containing it, or an object
  // mapping terms (JSON-LD forms) — only the bare string was accepted
  // before (sweep 173 B16).
  const rawContext = manifest["@context"];
  const contextOk =
    rawContext === RO_CRATE_CONTEXT ||
    (Array.isArray(rawContext) && rawContext.includes(RO_CRATE_CONTEXT)) ||
    (rawContext !== null &&
      typeof rawContext === "object" &&
      Object.values(rawContext as Record<string, unknown>).includes(RO_CRATE_CONTEXT));
  if (!contextOk) errors.push(`Unexpected @context: ${JSON.stringify(rawContext)}`);

  const rawGraph = Array.isArray(manifest["@graph"]) ? manifest["@graph"] : [];
  const graph: RoCrateEntity[] = [];
  for (const [i, entity] of rawGraph.entries()) {
    if (!entity || typeof entity !== "object" || Array.isArray(entity)) {
      errors.push(`@graph[${i}] is not an entity object.`);
      continue;
    }
    graph.push(entity as RoCrateEntity);
  }
  const typesOf = (e: RoCrateEntity): string[] =>
    Array.isArray(e["@type"]) ? e["@type"].map(String) : [String(e["@type"])];
  const rootDataset = graph.find((e) => e["@id"] === "./" && typesOf(e).includes("Dataset"));
  if (!rootDataset) {
    errors.push("Missing root Dataset entity './' in @graph.");
  }

  const fileEntities = graph.filter((e) => typesOf(e).includes("File"));
  const declaredPaths = new Set<string>();
  const declaredLower = new Set<string>();
  for (const entity of fileEntities) {
    const rawPath = String(entity["@id"]);
    // "./x" and %-encoded ids name the same file as "x" (false
    // invalid before); %-encoded traversal is still traversal (false
    // valid before) — normalize, then judge (sweep 175 D14).
    const path = normalizePath(rawPath);
    if (path === null || path === "" || rawPath.startsWith("/") || rawPath.startsWith("\\")) {
      errors.push(`Unsafe File @id in manifest: ${rawPath}`);
      continue;
    }
    if (declaredPaths.has(path)) errors.push(`Duplicate File @id in manifest: ${path}`);
    if (declaredLower.has(path.toLowerCase()) && !declaredPaths.has(path))
      errors.push(`File @ids collide case-insensitively: ${path}`);
    declaredPaths.add(path);
    declaredLower.add(path.toLowerCase());
    const entry = entryByNormalized.get(path.toLowerCase());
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
    if (entity.contentSize !== undefined && Number(entity.contentSize) !== actualBytes.byteLength) {
      errors.push(
        `contentSize mismatch for ${path}: manifest ${String(entity.contentSize)}, actual ${actualBytes.byteLength}.`,
      );
    }
  }

  // hasPart must name exactly the declared files, and the ZIP must hold
  // nothing undeclared (besides the metadata file itself).
  if (rootDataset) {
    const hasPart = Array.isArray(rootDataset.hasPart) ? rootDataset.hasPart : [];
    const partIds = new Set(
      hasPart
        .map((part) =>
          part && typeof part === "object" ? String((part as Record<string, unknown>)["@id"]) : String(part),
        )
        .map((id) => normalizePath(id) ?? id)
        .filter(Boolean),
    );
    for (const id of partIds) {
      if (!declaredPaths.has(id)) errors.push(`hasPart names undeclared file: ${id}`);
    }
    for (const path of declaredPaths) {
      if (!partIds.has(path)) errors.push(`File entity missing from hasPart: ${path}`);
    }
  }
  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue;
    const normalized = normalizePath(entry.name);
    if (normalized !== RO_CRATE_METADATA_FILE && !(normalized && declaredLower.has(normalized.toLowerCase()))) {
      errors.push(`Undeclared file in archive: ${entry.name}`);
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
