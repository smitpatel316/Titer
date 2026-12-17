// Loading a linked figure image (seq 725) for display and export: the
// native shell reads the file, a TIFF is decoded to a PNG data URL
// here, every other kind rides as its own data URL. The export embeds
// the result — an exported figure never references the file.
//
// Contents are validated, never the extension (seq 725 fix): a file
// that isn't a readable picture throws here, in the one loader every
// surface shares, so the placeholder names the reason and raster,
// SVG, office and MCP exports all fail loudly instead of embedding a
// blank cell.
import {
  decodeTiff,
  isTiffBytes,
  linkedImageMimeForBytes,
  pathBasename,
  resolveLinkedPath,
} from "../../lib/linked-image";
import { isNative, readImageBytes } from "../../native";
import type { FigurePanel, ProjectNode } from "../../store/types";

const fromBase64 = (b64: string): Uint8Array => {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
};

/** Prove a raster picture actually decodes in this webview before it
 *  is shown or embedded: structural validation catches a renamed or
 *  truncated file, this catches corrupt pixel data the structure
 *  checks can't see. SVG rides on its structural check — an SVG with
 *  no intrinsic size is still a picture the export can place. */
async function assertDecodes(name: string, url: string): Promise<void> {
  if (typeof Image === "undefined") return;
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch {
    throw new Error(
      `“${name}” isn't a readable image — the file is damaged or isn't the picture its name claims. Locate the image again, or replace the file.`,
    );
  }
  if (!img.naturalWidth || !img.naturalHeight)
    throw new Error(
      `“${name}” isn't a readable image — the file is damaged or isn't the picture its name claims. Locate the image again, or replace the file.`,
    );
}

/** A linked panel's picture as a data URL. Throws a sentence naming the
 *  file when it can't be read — the placeholder and the export both
 *  show it rather than a blank cell. */
export async function loadLinkedImageDataUrl(
  panel: FigurePanel,
  projectPath: string | null | undefined,
): Promise<string> {
  const name = panel.imageName ?? (panel.image ? pathBasename(panel.image.path) : "image");
  if (!panel.image) throw new Error(`“${name}” has no linked file.`);
  const path = resolveLinkedPath(projectPath, panel.image);
  if (!path)
    throw new Error(
      `“${name}” is linked by a relative path, and this project hasn't been saved yet — save it beside the image, or locate the image again.`,
    );
  if (!isNative) throw new Error(`“${name}” is linked to a file, which only the desktop app can read.`);
  let b64: string;
  try {
    // The containment boundary is enforced in the shell: the read is
    // allowed inside the project folder, or for an absolute ref the
    // user approved at Link/Locate time (`approvedAbsolute`).
    b64 = await readImageBytes(path, {
      projectPath: projectPath ?? null,
      approvedAbsolute: panel.image.approvedAbsolute === true,
    });
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    throw new Error(
      why.startsWith("not found:")
        ? `“${name}” couldn't be found at ${path} — locate it again.`
        : `“${name}” couldn't be read: ${why}`,
    );
  }
  const bytes = fromBase64(b64);
  if (isTiffBytes(bytes)) {
    const decoded = decodeTiff(bytes);
    const canvas = document.createElement("canvas");
    canvas.width = decoded.width;
    canvas.height = decoded.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error(`“${name}” couldn't be converted from TIFF — locate it again, or replace the file.`);
    ctx.putImageData(new ImageData(decoded.rgba as Uint8ClampedArray<ArrayBuffer>, decoded.width, decoded.height), 0, 0);
    // An encoder that cannot serialize the bitmap returns "data:,"
    // instead of throwing (Low#54): an empty resource embedded as a
    // successful image is worse than the named refusal above.
    const png = canvas.toDataURL("image/png");
    if (!png.startsWith("data:image/png")) throw new Error(`“${name}” couldn't be converted from TIFF — locate it again, or replace the file.`);
    return png;
  }
  const mime = linkedImageMimeForBytes(name, bytes);
  const url = `data:${mime};base64,${b64}`;
  if (mime !== "image/svg+xml") await assertDecodes(name, url);
  return url;
}

/** The figure with every linked panel's picture embedded for export
 *  (seq 725): the same figure, panels carrying `imageData`. A linked
 *  image that can't be read fails the export with its sentence —
 *  never a silently blank cell. */
export async function withLinkedImagesEmbedded(
  figure: ProjectNode,
  projectPath: string | null | undefined,
): Promise<ProjectNode> {
  const panels = figure.panels ?? [];
  if (!panels.some((p) => p.kind === "image" && !p.imageData && p.image)) return figure;
  const next = await Promise.all(
    panels.map(async (p) =>
      p.kind === "image" && !p.imageData && p.image
        ? { ...p, imageData: await loadLinkedImageDataUrl(p, projectPath) }
        : p,
    ),
  );
  return { ...figure, panels: next };
}
