// Honest Word/PowerPoint embedded-.hlx & in-place graph relink (Roadmap P1-4).
//
// Answers the common request for Prism-style "edit graph in Word/PowerPoint"
// WITHOUT brittle Windows-only COM/ActiveX OLE servers:
// - `office-export.ts` embeds `titer-project.hlx` + `titer-manifest.json` inside
//   the OOXML package (`word/embeddings/` or `ppt/embeddings/`).
// - This module inspects such documents, extracts the embedded `.hlx` project
//   for editing in Titer, and updates ONLY the matching `media/imageN.png`
//   parts (plus refreshed `.hlx`/manifest) in place — leaving every byte of
//   user-edited prose, comments, styles, headers, and slides untouched.
import JSZip from "jszip";

export const TITER_MANIFEST_FILE = "titer-manifest.json";
export const TITER_PROJECT_FILE = "titer-project.hlx";

export interface OfficeManifestEntry {
  /** 1-based media slot (`media/imageN.png`). */
  imageIndex: number;
  /** OOXML media part path (`word/media/image1.png` or `ppt/media/image1.png`). */
  mediaPath: string;
  /** Stable Titer graph/figure node ID, when recorded. */
  graphId?: string;
  title: string;
  /** Embedded project filename relative to `embeddings/`. */
  projectFile?: string;
  /** Optional lowercase hex SHA-256 of the image bytes when written. */
  imageSha256?: string;
}

export interface OfficeManifest {
  schema: 1;
  titerVersion?: string;
  format: "docx" | "pptx";
  projectFile?: string;
  projectSha256?: string;
  graphs: OfficeManifestEntry[];
}

export interface OfficeDocumentInspection {
  format: "docx" | "pptx";
  manifest: OfficeManifest | null;
  graphs: OfficeManifestEntry[];
  hasEmbeddedProject: boolean;
  projectBytes?: Uint8Array;
  /** Why a present manifest was rejected (schema/path/format), when it was. */
  manifestError?: string;
  /** Recorded SHA-256 values that do not match the bytes in the document. */
  hashMismatches: string[];
}

export interface OfficeGraphUpdate {
  /** Match by manifest `graphId` (preferred). */
  graphId?: string;
  /** Or match by 1-based `media/imageN.png` index. */
  imageIndex?: number;
  /** Replacement PNG bytes (validated against PNG signature). */
  png: Uint8Array;
  /** Optional updated graph title written to manifest metadata. */
  title?: string;
}

const PNG_MAGIC = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function assertPng(bytes: Uint8Array, label: string): void {
  // Signature + a well-formed IHDR chunk (length 13, positive dimensions):
  // a truncated file that merely starts with the PNG magic is refused
  // (sweep 173 B7).
  const ihdrOk =
    bytes.length >= 24 &&
    PNG_MAGIC.every((b, i) => bytes[i] === b) &&
    new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(8) === 13 &&
    bytes[12] === 0x49 && bytes[13] === 0x48 && bytes[14] === 0x44 && bytes[15] === 0x52 && // "IHDR"
    new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(16) > 0 &&
    new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(20) > 0;
  if (!ihdrOk) {
    throw new Error(`Replacement image for “${label}” is not a valid PNG file.`);
  }
}

/** A bare embeddings filename — never a path (sweep 173 B6: a manifest
 *  `projectFile`/`mediaPath` was used verbatim as a ZIP entry name, so
 *  `word/document.xml` as a mediaPath overwrote the prose). */
const BARE_FILENAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const isBareFilename = (v: unknown): v is string =>
  typeof v === "string" && BARE_FILENAME.test(v) && !v.includes("..");
const isSha256 = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);

/** Schema-validate a parsed manifest against the document it rode in on.
 *  Returns the manifest, or the reason it was rejected. Every path a
 *  manifest can name is allowlisted here, before any ZIP write. */
function validateManifest(
  parsed: unknown,
  format: "docx" | "pptx",
  root: "word" | "ppt",
): { manifest: OfficeManifest } | { error: string } {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    return { error: "manifest is not an object" };
  const m = parsed as Record<string, unknown>;
  if (m.schema !== 1) return { error: `unsupported manifest schema ${String(m.schema)}` };
  if (m.format !== format)
    return { error: `manifest format ${String(m.format)} does not match this ${format} document` };
  if (m.titerVersion !== undefined && typeof m.titerVersion !== "string")
    return { error: "manifest titerVersion is not a string" };
  if (m.projectFile !== undefined && !isBareFilename(m.projectFile))
    return { error: `manifest projectFile ${String(m.projectFile)} is not a bare filename` };
  if (m.projectSha256 !== undefined && !isSha256(m.projectSha256))
    return { error: "manifest projectSha256 is not a SHA-256 hex digest" };
  if (!Array.isArray(m.graphs)) return { error: "manifest graphs is not an array" };
  const mediaRe = new RegExp(`^${root}/media/image(\\d+)\\.png$`);
  const seenIndex = new Set<number>();
  const seenPath = new Set<string>();
  const seenGraph = new Set<string>();
  const graphs: OfficeManifestEntry[] = [];
  for (const [i, raw] of m.graphs.entries()) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
      return { error: `manifest graphs[${i}] is not an object` };
    const g = raw as Record<string, unknown>;
    if (!Number.isInteger(g.imageIndex) || (g.imageIndex as number) < 1)
      return { error: `manifest graphs[${i}].imageIndex is not a positive integer` };
    const media = typeof g.mediaPath === "string" ? mediaRe.exec(g.mediaPath) : null;
    if (!media || Number(media[1]) !== g.imageIndex)
      return {
        error: `manifest graphs[${i}].mediaPath ${String(g.mediaPath)} is not ${root}/media/image${String(g.imageIndex)}.png`,
      };
    if (typeof g.title !== "string") return { error: `manifest graphs[${i}].title is not a string` };
    if (g.graphId !== undefined && typeof g.graphId !== "string")
      return { error: `manifest graphs[${i}].graphId is not a string` };
    if (g.projectFile !== undefined && !isBareFilename(g.projectFile))
      return { error: `manifest graphs[${i}].projectFile is not a bare filename` };
    if (g.imageSha256 !== undefined && !isSha256(g.imageSha256))
      return { error: `manifest graphs[${i}].imageSha256 is not a SHA-256 hex digest` };
    if (seenIndex.has(g.imageIndex as number) || seenPath.has(g.mediaPath as string))
      return { error: `manifest graphs[${i}] duplicates an earlier media slot` };
    if (typeof g.graphId === "string" && seenGraph.has(g.graphId))
      return { error: `manifest graphs[${i}] duplicates graphId ${g.graphId}` };
    seenIndex.add(g.imageIndex as number);
    seenPath.add(g.mediaPath as string);
    if (typeof g.graphId === "string") seenGraph.add(g.graphId);
    graphs.push({
      imageIndex: g.imageIndex as number,
      mediaPath: g.mediaPath as string,
      title: g.title,
      ...(typeof g.graphId === "string" ? { graphId: g.graphId } : {}),
      ...(typeof g.projectFile === "string" ? { projectFile: g.projectFile } : {}),
      ...(typeof g.imageSha256 === "string" ? { imageSha256: g.imageSha256 } : {}),
    });
  }
  return {
    manifest: {
      schema: 1,
      format,
      ...(typeof m.titerVersion === "string" ? { titerVersion: m.titerVersion } : {}),
      ...(typeof m.projectFile === "string" ? { projectFile: m.projectFile } : {}),
      ...(typeof m.projectSha256 === "string" ? { projectSha256: m.projectSha256 } : {}),
      graphs,
    },
  };
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const digest = await globalThis.crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function detectFormat(zip: JSZip): "docx" | "pptx" {
  if (zip.file("word/document.xml")) return "docx";
  if (zip.file("ppt/presentation.xml")) return "pptx";
  throw new Error("File is not a valid Word (.docx) or PowerPoint (.pptx) OOXML document.");
}

function rootOf(format: "docx" | "pptx"): "word" | "ppt" {
  return format === "docx" ? "word" : "ppt";
}

async function openOfficeZip(bytes: Uint8Array): Promise<{ zip: JSZip; format: "docx" | "pptx"; root: "word" | "ppt" }> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new Error("Could not open file as a ZIP/OOXML document — it may be corrupt or not a .docx/.pptx file.");
  }
  const format = detectFormat(zip);
  return { zip, format, root: rootOf(format) };
}

/** Inspect a `.docx` or `.pptx` document for Titer-embedded graphs and project snapshot. */
export async function inspectOfficeDocument(bytes: Uint8Array): Promise<OfficeDocumentInspection> {
  const { zip, format, root } = await openOfficeZip(bytes);
  const manifestFile = zip.file(`${root}/embeddings/${TITER_MANIFEST_FILE}`);
  let manifest: OfficeManifest | null = null;
  let manifestError: string | undefined;
  if (manifestFile) {
    try {
      const checked = validateManifest(JSON.parse(await manifestFile.async("string")), format, root);
      if ("manifest" in checked) manifest = checked.manifest;
      else manifestError = checked.error;
    } catch {
      manifestError = "manifest is not valid JSON";
    }
  }
  const projectName = manifest?.projectFile ?? TITER_PROJECT_FILE;
  const projectZipEntry = zip.file(`${root}/embeddings/${projectName}`);
  const projectBytes = projectZipEntry ? await projectZipEntry.async("uint8array") : undefined;

  // Verify recorded hashes against the bytes actually in the document.
  const hashMismatches: string[] = [];
  if (manifest?.projectSha256) {
    if (!projectBytes || (await sha256Hex(projectBytes)) !== manifest.projectSha256)
      hashMismatches.push(`embedded project ${projectName}`);
  }
  for (const g of manifest?.graphs ?? []) {
    if (!g.imageSha256) continue;
    const entry = zip.file(g.mediaPath);
    if (!entry || (await sha256Hex(await entry.async("uint8array"))) !== g.imageSha256)
      hashMismatches.push(g.mediaPath);
  }

  let graphs: OfficeManifestEntry[];
  if (manifest) {
    graphs = manifest.graphs;
  } else {
    // Fallback: list media/imageN.png slots even on legacy Titer or plain OOXML docs.
    const mediaRe = new RegExp(`^${root}/media/image(\\d+)\\.png$`);
    graphs = Object.keys(zip.files)
      .map((path) => {
        const m = mediaRe.exec(path);
        return m ? { imageIndex: parseInt(m[1], 10), mediaPath: path, title: `Image ${m[1]}` } : null;
      })
      .filter((x): x is OfficeManifestEntry => x !== null)
      .sort((a, b) => a.imageIndex - b.imageIndex);
  }

  return {
    format,
    manifest,
    graphs,
    hasEmbeddedProject: projectBytes !== undefined,
    projectBytes,
    ...(manifestError ? { manifestError } : {}),
    hashMismatches,
  };
}

/** Extract the embedded `.hlx` project snapshot from a `.docx` or `.pptx` file. */
export async function extractTiterProjectFromOffice(
  bytes: Uint8Array,
): Promise<{ format: "docx" | "pptx"; projectBytes: Uint8Array; manifest: OfficeManifest | null }> {
  const info = await inspectOfficeDocument(bytes);
  if (!info.projectBytes) {
    throw new Error(
      `This ${info.format.toUpperCase()} document does not contain an embedded Titer project (${TITER_PROJECT_FILE}). Export with “Embedded object” to enable round-trip editing.`,
    );
  }
  return { format: info.format, projectBytes: info.projectBytes, manifest: info.manifest };
}

/** Replace matching embedded graph PNGs inside an existing `.docx` or `.pptx`
 *  document in place without altering any user-edited XML prose, styles,
 *  comments, headers, or unrelated slides. */
export async function updateOfficeDocumentGraphs(
  officeBytes: Uint8Array,
  updates: OfficeGraphUpdate[],
  updatedProjectBytes?: Uint8Array,
): Promise<{ bytes: Uint8Array; updatedCount: number; unmatchedIds: string[]; manifest: OfficeManifest }> {
  if (updates.length === 0) {
    throw new Error("No graph updates were provided.");
  }
  const { zip, format, root } = await openOfficeZip(officeBytes);
  const manifestPath = `${root}/embeddings/${TITER_MANIFEST_FILE}`;
  let manifest: OfficeManifest;
  const existingManifestFile = zip.file(manifestPath);
  if (existingManifestFile) {
    // A present-but-invalid manifest is refused, never silently replaced:
    // replacing it would orphan the recorded graph slots (sweep 173 B7).
    let parsed: unknown;
    try {
      parsed = JSON.parse(await existingManifestFile.async("string"));
    } catch {
      throw new Error("The document's Titer manifest is not valid JSON; refusing to overwrite it.");
    }
    const checked = validateManifest(parsed, format, root);
    if (!("manifest" in checked)) {
      throw new Error(`The document's Titer manifest is invalid (${checked.error}); refusing to overwrite it.`);
    }
    manifest = checked.manifest;
  } else {
    manifest = { schema: 1, format, graphs: [] };
  }

  let updatedCount = 0;
  const unmatchedIds: string[] = [];
  const targetedSlots = new Set<string>();

  for (const upd of updates) {
    const label = upd.graphId ?? (upd.imageIndex !== undefined ? `image${upd.imageIndex}` : "unknown");
    assertPng(upd.png, label);
    if (upd.imageIndex !== undefined && (!Number.isInteger(upd.imageIndex) || upd.imageIndex < 1)) {
      unmatchedIds.push(label);
      continue;
    }

    // No cross-key fallback (sweep 173 B7): a graphId that misses must not
    // land on whatever imageIndex happens to name — that overwrote a
    // different graph's slot.
    let slot: OfficeManifestEntry | undefined;
    if (upd.graphId !== undefined) {
      slot = manifest.graphs.find((g) => g.graphId === upd.graphId);
      if (slot && upd.imageIndex !== undefined && slot.imageIndex !== upd.imageIndex) slot = undefined;
    } else if (upd.imageIndex !== undefined) {
      slot = manifest.graphs.find((g) => g.imageIndex === upd.imageIndex);
      if (!slot) {
        const mediaPath = `${root}/media/image${upd.imageIndex}.png`;
        if (zip.file(mediaPath)) {
          slot = { imageIndex: upd.imageIndex, mediaPath, title: upd.title ?? `Image ${upd.imageIndex}` };
          manifest.graphs.push(slot);
        }
      }
    }
    if (!slot || !zip.file(slot.mediaPath)) {
      unmatchedIds.push(label);
      continue;
    }
    if (targetedSlots.has(slot.mediaPath)) {
      throw new Error(`Two updates target the same media slot ${slot.mediaPath}; refusing to guess which wins.`);
    }
    targetedSlots.add(slot.mediaPath);
    // A recorded hash that no longer matches means the image in the
    // document changed since export — overwriting it silently would lose
    // that edit (or hit the wrong graph).
    if (slot.imageSha256) {
      const current = await zip.file(slot.mediaPath)!.async("uint8array");
      if ((await sha256Hex(current)) !== slot.imageSha256) {
        throw new Error(
          `${slot.mediaPath} no longer matches the hash recorded at export; refusing to overwrite a changed image.`,
        );
      }
    }
    zip.file(slot.mediaPath, upd.png);
    slot.imageSha256 = await sha256Hex(upd.png);
    if (upd.title !== undefined) slot.title = upd.title;
    updatedCount++;
  }

  if (updatedProjectBytes !== undefined) {
    const projectFile = manifest.projectFile ?? TITER_PROJECT_FILE;
    manifest.projectFile = projectFile;
    manifest.projectSha256 = await sha256Hex(updatedProjectBytes);
    zip.file(`${root}/embeddings/${projectFile}`, updatedProjectBytes);
  }

  // Only write/update the manifest if it already existed or we recorded graph/project metadata.
  if (existingManifestFile || updatedProjectBytes !== undefined || manifest.graphs.length > 0) {
    zip.file(manifestPath, JSON.stringify(manifest, null, 2));
  }

  const outBytes = await zip.generateAsync({ type: "uint8array" });
  return { bytes: outBytes, updatedCount, unmatchedIds, manifest };
}
