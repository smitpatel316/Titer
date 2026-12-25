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
  if (bytes.length < 24 || !PNG_MAGIC.every((b, i) => bytes[i] === b)) {
    throw new Error(`Replacement image for “${label}” is not a valid PNG file.`);
  }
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
  if (manifestFile) {
    try {
      const parsed = JSON.parse(await manifestFile.async("string")) as OfficeManifest;
      if (parsed && parsed.schema === 1 && Array.isArray(parsed.graphs)) {
        manifest = parsed;
      }
    } catch {
      manifest = null;
    }
  }
  const projectName = manifest?.projectFile ?? TITER_PROJECT_FILE;
  const projectZipEntry = zip.file(`${root}/embeddings/${projectName}`);
  const projectBytes = projectZipEntry ? await projectZipEntry.async("uint8array") : undefined;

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
    try {
      const parsed = JSON.parse(await existingManifestFile.async("string")) as OfficeManifest;
      if (parsed && parsed.schema === 1 && Array.isArray(parsed.graphs)) {
        manifest = { ...parsed, graphs: parsed.graphs.map((g) => ({ ...g })) };
      } else {
        throw new Error("invalid manifest");
      }
    } catch {
      manifest = { schema: 1, format, graphs: [] };
    }
  } else {
    manifest = { schema: 1, format, graphs: [] };
  }

  let updatedCount = 0;
  const unmatchedIds: string[] = [];

  for (const upd of updates) {
    const label = upd.graphId ?? (upd.imageIndex !== undefined ? `image${upd.imageIndex}` : "unknown");
    assertPng(upd.png, label);

    let slot =
      upd.graphId !== undefined ? manifest.graphs.find((g) => g.graphId === upd.graphId) : undefined;
    if (!slot && upd.imageIndex !== undefined) {
      slot = manifest.graphs.find((g) => g.imageIndex === upd.imageIndex);
      if (!slot) {
        const mediaPath = `${root}/media/image${upd.imageIndex}.png`;
        if (zip.file(mediaPath)) {
          slot = { imageIndex: upd.imageIndex, mediaPath, title: upd.title ?? `Image ${upd.imageIndex}`, graphId: upd.graphId };
          manifest.graphs.push(slot);
        }
      }
    }
    if (!slot || !zip.file(slot.mediaPath)) {
      unmatchedIds.push(label);
      continue;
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
