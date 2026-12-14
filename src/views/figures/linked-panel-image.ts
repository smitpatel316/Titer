// Loading a linked figure image (seq 725) for display and export: the
// native shell reads the file, a TIFF is decoded to a PNG data URL
// here, every other kind rides as its own data URL. The export embeds
// the result — an exported figure never references the file.
import { decodeTiff, imageMime, isTiffName, pathBasename, resolveLinkedPath } from "../../lib/linked-image";
import { isNative, readImageBytes } from "../../native";
import type { FigurePanel, ProjectNode } from "../../store/types";

const fromBase64 = (b64: string): Uint8Array => {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
};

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
    b64 = await readImageBytes(path);
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    throw new Error(
      why.startsWith("not found:")
        ? `“${name}” couldn't be found at ${path} — locate it again.`
        : `“${name}” couldn't be read: ${why}`,
    );
  }
  if (isTiffName(name) || isTiffName(path)) {
    const decoded = decodeTiff(fromBase64(b64));
    const canvas = document.createElement("canvas");
    canvas.width = decoded.width;
    canvas.height = decoded.height;
    const ctx = canvas.getContext("2d")!;
    ctx.putImageData(new ImageData(decoded.rgba as Uint8ClampedArray<ArrayBuffer>, decoded.width, decoded.height), 0, 0);
    return canvas.toDataURL("image/png");
  }
  const mime = imageMime(name) ?? imageMime(path);
  if (!mime) throw new Error(`“${name}” isn't an image kind Titer can show.`);
  return `data:${mime};base64,${b64}`;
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
