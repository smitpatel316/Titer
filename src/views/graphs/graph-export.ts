// Saving a graph as an image file, or copying it to the clipboard.
import { joinFilePath, parentDir } from "../../lib/paths";
import { alert, copyPdfToClipboard, copyPngToClipboard, handoffPngToKeynote, isNative, pickSavePath, writeFile } from "../../native";
import { dialogGate } from "../../lib/dialog-gate";
import { DEFAULT_LOCATIONS_CHANGED_EVENT, defaultSaveFolder } from "../../lib/preferences";
import { isMacOs } from "../../lib/channel";
import { buildOfficeDocument, officeDialogTitle, officeDisplayToColorMode, officeExtension, officeLinkName, pngSize, type OfficeSendOptions, type OfficeTarget } from "../../lib/office-export";
import { loadPlotly, normalizePlotlySvg } from "./plotly";
import { withoutSelection } from "./selection";
import {
  exportShapeCount,
  hasWebglPoints,
  rasterTraces,
  VECTOR_EXPORT_SHAPE_CAP,
  vectorExportTooLarge,
  vectorTraces,
  withoutDenseNote,
} from "./plot-helpers";
import { largestAt, PX_PER_INCH, stamped, svgStamped } from "../../lib/image-stamp";
import { bmpEncode, decodePng, pdfEncode, tiffEncode, type ColorDepth } from "../../lib/raster-export";
import { prepareDrawingObjects, withDrawingObjects, type DrawingObjectsExport } from "../../lib/drawing-object-export";
import {
  inspectExportPreflight,
  recolorFigure,
  svgToEps,
  svgToPdf,
  validateExportColorMode,
  VectorExportError,
  type ColorMode,
  type PreflightJournal,
  type PreflightReport,
} from "../../lib/vector-export";
import { journalFinalWidthIn as journalWidthIn, parseJournalSizeValue } from "../../lib/journal-presets";
import type { JournalId, JournalSpan } from "../../lib/journal-presets";

export {
  JOURNAL_PRESETS,
  journalDrawSize,
  journalEffectiveLabelPt,
  journalFinalWidthIn,
  journalLabelFits,
  journalLabelPx,
  journalPresetById,
  journalSizeOptions,
  journalSizeValue,
  journalWidthMm,
  parseJournalSizeValue,
  type JournalId,
  type JournalPreset,
  type JournalSpan,
} from "../../lib/journal-presets";

export type ExportFormat = "png" | "jpeg" | "svg" | "pdf" | "tiff" | "eps" | "bmp";
export const EXPORT_FORMATS: { value: ExportFormat; label: string }[] = [
  { value: "png", label: "PNG" },
  { value: "jpeg", label: "JPG" },
  { value: "svg", label: "SVG" },
  { value: "pdf", label: "PDF" },
  { value: "tiff", label: "TIFF" },
  { value: "eps", label: "EPS" },
  { value: "bmp", label: "BMP" },
];
const EXTENSION: Record<ExportFormat, string> = { png: "png", jpeg: "jpg", svg: "svg", pdf: "pdf", tiff: "tiff", eps: "eps", bmp: "bmp" };
/** A raster image's resolution, in dots per inch (SVG/EPS/vector PDF have none). */
export const RESOLUTIONS = ["100", "150", "300", "600", "900", "1200"] as const;
export type Resolution = (typeof RESOLUTIONS)[number];

/** One-click export presets: a preset picks a format and a resolution
 *  together, so a publication-ready file is one tap instead of two
 *  separate choices. "Publication" is the journal figure: a TIFF at
 *  300 DPI — the resolution journals ask for colour figures, and the
 *  TIFF Titer already writes at true resolution with correct DPI tags
 *  (seq 290). */
export const EXPORT_PRESETS = [
  { value: "publication", label: "Publication (TIFF, 300 DPI)", format: "tiff", dpi: "300" },
] as const;
export type ExportPreset = (typeof EXPORT_PRESETS)[number]["value"];

/** The format + resolution a preset picks, or null for an unknown preset. */
export function exportPreset(preset: string): { format: ExportFormat; dpi: Resolution } | null {
  const found = EXPORT_PRESETS.find((p) => p.value === preset);
  return found ? { format: found.format, dpi: found.dpi } : null;
}

/** The export's final width (seq 294): Prism's export-size choice — the
 *  size given is the final size (width) of the exported graph, aspect
 *  ratio preserved — as a preset, the graph's own size, or a custom value
 *  in inches or cm. The list itself is unchanged by seq 942 (the shared
 *  checks pin it exactly): the journal presets (`journalSizeOptions` in
 *  journal-presets.ts) are composed into the picker beside it and
 *  resolved in `exportFinalWidthIn` below. */
export const EXPORT_SIZE_PRESETS = [
  { value: "graph", label: "Graph's own size" },
  { value: "3.25", label: "Single column (3.25 in)" },
  { value: "5", label: "5 in" },
  { value: "7", label: "Full page (7 in)" },
  { value: "custom", label: "Custom…" },
] as const;
export type ExportSizePreset =
  | (typeof EXPORT_SIZE_PRESETS)[number]["value"]
  | `journal-${JournalId}-${JournalSpan}`;
export type ExportSizeUnit = "in" | "cm";

/** The final width in inches a size choice resolves to, or undefined for
 *  the graph's own size. A custom value in cm converts at 2.54 cm/in. A
 *  blank, zero or negative custom value resolves to undefined — the
 *  export falls back to the graph's own size rather than failing (a blank
 *  field is Auto, as the axis limits are). */
export function exportFinalWidthIn(
  size: string,
  customWidth: number | undefined,
  customUnit: ExportSizeUnit,
): number | undefined {
  const journal = parseJournalSizeValue(size);
  if (journal) return journalWidthIn(journal.preset, journal.span);
  if (size === "graph") return undefined;
  if (size === "custom") {
    if (customWidth === undefined || !(customWidth > 0)) return undefined;
    return customUnit === "cm" ? customWidth / 2.54 : customWidth;
  }
  const preset = Number(size);
  return Number.isFinite(preset) && preset > 0 ? preset : undefined;
}

/** The draw size, in 96-DPI px, of a graph exported at `widthIn` final
 *  width: the width in px, the height derived from the graph's own aspect
 *  ratio. The MCP graph export's `width_in` resolves through the same
 *  math (`graphDrawSize` in `src/store/mcp-export.ts`), so a dialog
 *  export and an MCP export at the same width are the same size — and a
 *  vector export drawn at this size declares the width in points (its px
 *  size × 72/96), so 3.25 in draws at 312 px and declares 234 pt. */
export function drawSizeAtWidth(own: Size, widthIn: number): Size {
  const width = Math.round(widthIn * PX_PER_INCH);
  return { width, height: Math.round((width * own.height) / own.width) };
}

// The folder of the last export, offered again for the next one this session.
let lastFolder: string | null = null;
// A changed Exports folder (bug 140) is honoured by the next export: the
// folder of the previous export stops overriding it.
if (typeof window !== "undefined")
  window.addEventListener(DEFAULT_LOCATIONS_CHANGED_EVENT, () => {
    lastFolder = null;
  });

type Size = { width: number; height: number };

// JPEG and BMP have no transparency: a transparent graph is drawn on
// white for them (a transparent TIFF keeps its alpha channel instead —
// see `tiffEncode`'s `transparent` flag — and a transparent raster PDF
// keeps it as an SMask).
// Every other format keeps the graph's own background, so a transparent
// graph exports transparent — seq 216 remainder: on Prism Mac a clear
// background is offered for EPS, PDF and TIFF as well as PNG/SVG, and
// the vector writers skip a transparent background instead of painting
// white (see `paintOf` in vector-export.ts).
const WHITE = { paper_bgcolor: "#ffffff", plot_bgcolor: "#ffffff" };
/** A clear background: the paper and the plot area both transparent. */
const CLEAR = { paper_bgcolor: "rgba(0,0,0,0)", plot_bgcolor: "rgba(0,0,0,0)" };

/** The layout an export draws with: JPEG/BMP are drawn on white, every
 *  other format keeps the graph's own background (transparent when the
 *  graph is transparent) — unless `transparentBackground` asks for a
 *  clear background for this export only (seq 216 remainder, round 2:
 *  Prism offers it for EPS/PDF/TIFF at export time; the graph's own
 *  background is untouched, and JPEG/BMP stay white — they have no
 *  transparency). Pure, so the checks pin it without a DOM. */
export function exportLayout(layout: object, format: ExportFormat, transparentBackground = false): object {
  if (format === "jpeg" || format === "bmp") return { ...layout, ...WHITE };
  return transparentBackground ? { ...layout, ...CLEAR } : layout;
}

const reason = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Why a raster image of the graph at `dpi` isn't made, if it isn't: told before drawing,
 *  as too large an image would hold up the whole Mac, or fail. */
export function tooLarge(size: Size, dpi: Resolution) {
  const most = largestAt(size, Number(dpi));
  if (most.width < size.width) {
    return `At ${dpi} DPI, the largest graph Titer exports is ${most.width} × ${most.height} px. Choose a lower resolution, or make the graph smaller.`;
  }
}

/** The drawn graph as an image, without the selection ring, its points as sharp shapes;
 *  a raster one at `dpi`. PDF is true vector (the SVG Plotly draws, converted);
 *  when the drawing has content the converter cannot draw (raster image,
 *  gradient fill) it falls back to the raster PDF and says so in the
 *  returned `vector` flag. EPS is true vector, no fallback. BMP is the PNG
 *  re-encoded. Grayscale is drawn gray (the figure is walked before Plotly
 *  draws); CMYK is applied at emit time by the vector/raster encoders. */
async function toImage(
  el: HTMLElement,
  size: Size,
  format: ExportFormat,
  dpi: Resolution,
  colorMode: ColorMode = "color",
  depth: ColorDepth = "24bit",
  transparentBackground = false,
  objects?: DrawingObjectsExport,
  backgrounds?: { paper_bgcolor: string; plot_bgcolor: string },
  textAsPaths = false,
  // Sweep 179 A8: unmapped text-as-paths glyphs must reach the
  // caller on the live path too, not only exportAndPreflightSvg.
  onUnmappedGlyphs?: (chars: string[]) => void,
) {
  // Busy span (seq 750): no native dialog presents over this draw's
  // layer commits. The span covers the draw only — the caller's
  // alerts and save panel run after it ends.
  return dialogGate.withRender("graph-toImage", () =>
    toImageInner(el, size, format, dpi, colorMode, depth, transparentBackground, objects, backgrounds, textAsPaths, onUnmappedGlyphs),
  );
}

async function toImageInner(
  el: HTMLElement,
  size: Size,
  format: ExportFormat,
  dpi: Resolution,
  colorMode: ColorMode = "color",
  depth: ColorDepth = "24bit",
  transparentBackground = false,
  // The sheet's drawing objects (seq 418): merged into the export
  // layout, so every format derived from the figure carries them.
  objects?: DrawingObjectsExport,
  // Forced paper/plot backgrounds over the layout (the paste-ready PNG
  // copy's opaque-white default): undefined keeps exportLayout's choice.
  backgrounds?: { paper_bgcolor: string; plot_bgcolor: string },
  textAsPaths = false,
  onUnmappedGlyphs?: (chars: string[]) => void,
) {
  validateExportColorMode(format, colorMode);
  const drawn = el as HTMLElement & { data: unknown[]; layout: object };
  // EPS/PDF are drawn as SVG (Plotly has no EPS/PDF output); TIFF/BMP are
  // built from the PNG Plotly draws (it has no TIFF/BMP output).
  const drawnFormat =
    format === "eps" || format === "pdf" ? "svg" : format === "tiff" || format === "bmp" ? "png" : format;
  const baseLayout = exportLayout(drawn.layout, format, transparentBackground);
  const layout = withDrawingObjects(
    backgrounds ? { ...baseLayout, ...backgrounds } : baseLayout,
    await prepareDrawingObjects(objects),
    size,
  );
  // The vector-size cap (sweep L4 graphs ceiling): past it, building one
  // SVG shape per point takes minutes (500k points measured ~87 s and
  // 148 MB) with no progress to show. Vector formats refuse loudly,
  // naming the count; a raster format (and a PDF over a WebGL figure)
  // draws the hybrid instead — WebGL points, every point fast, with the
  // full error bars restored beside them (`rasterTraces`, sweep 128 #1)
  // — so the screen's thinning note is stripped like any export's. At
  // or under the cap nothing changes.
  const screenData = withoutSelection(drawn.data);
  const exportedData = vectorTraces(screenData);
  const shapes = exportShapeCount(exportedData);
  const overCap = shapes > VECTOR_EXPORT_SHAPE_CAP;
  const webgl = hasWebglPoints(screenData);
  const isVector = format === "svg" || format === "eps" || format === "pdf";
  if (overCap && isVector && format !== "pdf")
    throw new VectorExportError(vectorExportTooLarge(shapes, format.toUpperCase()));
  if (overCap && isVector && format === "pdf" && !webgl)
    throw new VectorExportError(vectorExportTooLarge(shapes, "PDF"));
  const figure = recolorFigure(
    overCap && webgl
      ? { data: rasterTraces(screenData), layout: withoutDenseNote(layout) }
      : { data: exportedData, layout: withoutDenseNote(layout) },
    colorMode,
  );
  if (overCap && isVector && format === "pdf") {
    // Vector PDF over the cap on a WebGL figure: the raster PDF from the
    // hybrid traces (the caller warns it came out raster). The raster
    // render takes the same pixel limit as any raster export — a DPI
    // retained from a raster format must not request an over-cap PNG
    // just because the format switched to PDF.
    const rasterWhy = tooLarge(size, dpi);
    if (rasterWhy) throw new Error(rasterWhy);
    const Plotly = await loadPlotly();
    const pngUrl = await Plotly.toImage(figure, { format: "png", ...size, scale: Number(dpi) / PX_PER_INCH });
    const pngBytes = new Uint8Array(await (await (await fetch(pngUrl)).blob()).arrayBuffer());
    return {
      blob: new Blob([pdfEncode(decodePng(pngBytes), Number(dpi), colorMode, transparentBackground) as BlobPart], {
        type: "application/pdf",
      }),
      vector: false,
    };
  }
  const vector = format === "svg" || format === "eps" || format === "pdf";
  const scale = vector ? 1 : Number(dpi) / PX_PER_INCH;
  const Plotly = await loadPlotly();
  const url = await Plotly.toImage(figure, { format: drawnFormat, ...size, scale });
  const image = await (await fetch(url)).blob();
  // SVG only: Plotly draws fresh random ids per render, and its root-tag
  // attribute order flips run to run — normalize both in the exporter so
  // the same graph exported twice is byte-identical (normalizePlotlySvg).
  // Raster bytes carry no ids, so PNG/JPEG pass through untouched.
  if (format === "svg")
    return { blob: new Blob([svgStamped(normalizePlotlySvg(await image.text()))], { type: image.type }), vector: true };
  // The blob's body reads once: take the bytes, derive the SVG text (vector
  // formats) and the PNG (raster formats) from them.
  const bytes = new Uint8Array(await image.arrayBuffer());
  if (format === "eps")
    return {
      blob: new Blob([svgToEps(normalizePlotlySvg(new TextDecoder().decode(bytes)), { colorMode, transparentBackground, textAsPaths, onUnmappedGlyphs }) as BlobPart], {
        type: "application/postscript",
      }),
      vector: true,
    };
  if (format === "pdf") {
    try {
      return {
        blob: new Blob([svgToPdf(normalizePlotlySvg(new TextDecoder().decode(bytes)), { colorMode, transparentBackground, textAsPaths, onUnmappedGlyphs }) as BlobPart], { type: "application/pdf" }),
        vector: true,
      };
    } catch (err) {
      if (!(err instanceof VectorExportError)) throw err;
      // The drawing has raster/gradient content: draw it again as PNG and
      // encode the raster PDF, not a vector file that silently dropped it.
      // Same raster pixel limit as the over-cap branch above.
      const rasterWhy = tooLarge(size, dpi);
      if (rasterWhy) throw new Error(rasterWhy);
      const pngUrl = await Plotly.toImage(figure, { format: "png", ...size, scale: Number(dpi) / PX_PER_INCH });
      const pngBytes = new Uint8Array(await (await (await fetch(pngUrl)).blob()).arrayBuffer());
      return {
        blob: new Blob([pdfEncode(decodePng(pngBytes), Number(dpi), colorMode, transparentBackground) as BlobPart], { type: "application/pdf" }),
        vector: false,
      };
    }
  }
  if (format === "tiff")
    return {
      blob: new Blob([tiffEncode(decodePng(bytes), Number(dpi), colorMode, depth, transparentBackground) as BlobPart], { type: "image/tiff" }),
      vector: false,
    };
  if (format === "bmp")
    return {
      blob: new Blob([bmpEncode(decodePng(bytes), Number(dpi)) as BlobPart], { type: "image/bmp" }),
      vector: false,
    };
  return { blob: await stamped(bytes, format as "png" | "jpeg", Number(dpi)), vector: false };
}

/** Export a normalized SVG to PDF/EPS (optionally outlining text) and run print preflight.
 *  Not yet called from the export UI, and no UI path enables textAsPaths
 *  yet (sweep 175 B1) — wiring owed, do not claim it shipped. */
export function exportAndPreflightSvg(
  svg: string,
  format: "pdf" | "eps",
  opts?: {
    colorMode?: ColorMode;
    transparentBackground?: boolean;
    textAsPaths?: boolean;
    journal?: PreflightJournal;
    requireOutlinedText?: boolean;
  },
): { bytes: Uint8Array; preflight: PreflightReport } {
  const normalized = normalizePlotlySvg(svg);
  // Unmapped text-as-paths glyphs box silently in the file; surface
  // them in the preflight result instead of console.warn only (E19).
  const unmappedGlyphs: string[] = [];
  const renderOpts = {
    colorMode: opts?.colorMode ?? "color",
    transparentBackground: opts?.transparentBackground ?? false,
    textAsPaths: opts?.textAsPaths ?? false,
    onUnmappedGlyphs: (chars: string[]) => unmappedGlyphs.push(...chars),
  };
  const bytes = format === "pdf" ? svgToPdf(normalized, renderOpts) : svgToEps(normalized, renderOpts);
  const preflight = inspectExportPreflight(bytes, format, {
    journal: opts?.journal,
    requireOutlinedText: opts?.requireOutlinedText,
  });
  if (unmappedGlyphs.length) {
    preflight.warnings.push(
      `Text-as-paths has no glyph for ${[...new Set(unmappedGlyphs)].map((c) => JSON.stringify(c)).join(", ")} — rendered as a box.`,
    );
    preflight.ok = false;
  }
  return { bytes, preflight };
}

/** Hybrid dense-scatter export inputs (2.30.0): the graph as vector SVG
 *  plus a 600-DPI raster PNG of the same draw, for the hybrid dialog to
 *  compose (vector axes/text, raster points). Over the vector shape cap
 *  the SVG leg refuses loudly (VectorExportError) — the raster PDF/PNG
 *  paths remain the dense-graph export there. */
export async function renderHybridExportInputs(
  el: HTMLElement,
  size: Size,
  plotBox: { x: number; y: number; width: number; height: number },
  objects?: DrawingObjectsExport,
  dpi: Resolution = "600",
): Promise<{
  vectorSvg: string;
  rasterPngBase64: string;
  plotBox: { x: number; y: number; width: number; height: number };
  rasterBox: { x: number; y: number; width: number; height: number };
  pointCount: number;
}> {
  const drawn = el as HTMLElement & { data: unknown[] };
  const pointCount = exportShapeCount(vectorTraces(withoutSelection(drawn.data)));
  const svg = await toImage(el, size, "svg", dpi, "color", "24bit", false, objects);
  // The raster is a FULL-graph render: it spans the whole frame and is
  // clipped to the plot box at compose time (sweep 183 E) — placing it
  // inside plotBox squished axes/text/points into the plot area.
  const png = await toImage(el, size, "png", dpi, "color", "24bit", false, objects);
  const bytes = new Uint8Array(await png.blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return {
    vectorSvg: await svg.blob.text(),
    rasterPngBase64: btoa(binary),
    plotBox,
    rasterBox: { x: 0, y: 0, width: size.width, height: size.height },
    pointCount,
  };
}

export async function saveGraphImage(
  el: HTMLElement,
  size: Size,
  format: ExportFormat,
  dpi: Resolution,
  name: string,
  colorMode: ColorMode = "color",
  depth: ColorDepth = "24bit",
  transparentBackground = false,
  objects?: DrawingObjectsExport,
  textAsPaths = false,
  onUnmappedGlyphs?: (chars: string[]) => void,
) {
  // Vector formats are DPI-less (drawn at 96 DPI): no size cap.
  const vector = format === "svg" || format === "eps" || format === "pdf";
  const why = !vector && tooLarge(size, dpi);
  if (why) return alert("Couldn't Export the Graph", why, "error");
  try {
    // Sweep 179 A8: collect boxed-glyph characters even when the
    // caller passes no callback, and surface them after the write.
    const unmappedGlyphs: string[] = [];
    const { blob: image, vector: isVector } = await toImage(
      el, size, format, dpi, colorMode, depth, transparentBackground, objects, undefined, textAsPaths,
      (chars) => {
        unmappedGlyphs.push(...chars);
        onUnmappedGlyphs?.(chars);
      },
    );
    const ext = EXTENSION[format];
    // A file's name can't hold "/" (nor the Finder's ":"): a graph named "A / B" proposes "A - B".
    const fileName = `${name.replace(/[/:]/g, "-")}.${ext}`;
    const path = await pickSavePath(
      "Export Graph",
      joinFilePath(lastFolder ?? "", fileName),
      ext.toUpperCase(),
      ext,
      defaultSaveFolder("exports", ""),
    );
    if (!path) return;
    lastFolder = parentDir(path);
    await writeFile(path, new Uint8Array(await image.arrayBuffer()));
    if (format === "pdf" && !isVector)
      await alert(
        "Exported as a Raster PDF",
        "The graph has content that can't be drawn as vectors (an image or gradient fill), so it was exported as a raster PDF instead of a vector one.",
        "warning",
      );
    if (unmappedGlyphs.length > 0)
      await alert(
        "Some Characters Were Drawn as Boxes",
        `Text-as-paths has no glyph for ${[...new Set(unmappedGlyphs)].map((c) => JSON.stringify(c)).join(", ")}, so ${unmappedGlyphs.length === 1 ? "it was" : "they were"} rendered as a box in the exported file.`,
        "warning",
      );
  } catch (err) {
    alert("Couldn't Export the Graph", reason(err), "error");
  }
}

/** Whether this webview's clipboard takes a PDF item (seq 431 — Prism
 *  copies a graph as vector PDF on Mac). Safari / WKWebView report it
 *  through `ClipboardItem.supports` where present; a webview without
 *  that API is treated as PDF-less, so the copy falls back to PNG-only —
 *  the old behaviour, never a failed write. Safe to call in node (no
 *  ClipboardItem there): returns false. */
export function clipboardSupportsPdf(): boolean {
  if (typeof ClipboardItem === "undefined") return false;
  const supports = (ClipboardItem as unknown as { supports?: (type: string) => boolean }).supports;
  return typeof supports === "function" ? supports("application/pdf") : false;
}

/** Whether this webview's clipboard takes an SVG item, where it says so
 *  through `ClipboardItem.supports` (Safari refuses the type there even
 *  though the item carries a text twin). A webview without that API is
 *  assumed SVG-capable and the write is attempted — unlike the PDF probe
 *  above, whose absence falls back to PNG-only, the SVG copy has a text
 *  item to fall back to, so attempting first loses nothing. Safe in
 *  node: returns false. */
export function clipboardSupportsSvg(): boolean {
  if (typeof ClipboardItem === "undefined") return false;
  const supports = (ClipboardItem as unknown as { supports?: (type: string) => boolean }).supports;
  return typeof supports === "function" ? supports("image/svg+xml") : true;
}

/** The clipboard payload for a graph/figure copy (seq 431): the vector
 *  PDF first, with the PNG bitmap as the fallback for apps that take no
 *  PDF. When `pdf` is undefined the item is PNG-only — the copy a
 *  platform without PDF support gets, exactly the old behaviour. */
export function vectorClipboardItem(
  pdf: Promise<Blob> | undefined,
  png: Promise<Blob>,
): Record<string, Promise<Blob>> {
  return pdf ? { "application/pdf": pdf, "image/png": png } : { "image/png": png };
}

/** The paste-ready PNG copy's resolution (parity/clipboard-svg-png300):
 *  fixed at 300 DPI whatever the Export section's resolution choice says,
 *  so a pasted graph lands at print size in Word / PowerPoint / Keynote. */
export const COPY_PNG_DPI: Resolution = "300";

/** The Plotly scale a paste-ready PNG copy at `dpi` draws at: the handed
 *  size is CSS px at 96 DPI (PX_PER_INCH), so 300 DPI scales by
 *  300/96 = 3.125. The stamped PNG's pHYs chunk then declares 300 DPI,
 *  and the pasted image sits at its true inches (CSS px / 96). */
export function clipboardPngScale(dpi: Resolution = COPY_PNG_DPI): number {
  return Number(dpi) / PX_PER_INCH;
}

/** The pixel size a paste-ready PNG copy of `size` comes out at: the
 *  handed size times the copy scale, rounded to whole pixels as Plotly
 *  draws it. A 5 x 3.75 in graph (480 x 360 CSS px) at 300 DPI is
 *  1500 x 1125 px. Pure, like the other export helpers. */
export function clipboardPngPixelSize(size: Size, dpi: Resolution = COPY_PNG_DPI): Size {
  const scale = clipboardPngScale(dpi);
  return { width: Math.round(size.width * scale), height: Math.round(size.height * scale) };
}

/** The backgrounds a paste-ready PNG copy draws on: opaque white by
 *  default — a transparent PNG pasted onto a white slide or page looks
 *  broken (invisible-on-white) — and fully clear (paper and plot area
 *  alike) when the Export section's transparent-background choice is on.
 *  The graph's own background is untouched either way. */
export function clipboardPngBackgrounds(transparentBackground = false): { paper_bgcolor: string; plot_bgcolor: string } {
  return transparentBackground ? { ...CLEAR } : { ...WHITE };
}

/** `layout` with a paste-ready PNG copy's backgrounds over it: both
 *  colours forced (see `clipboardPngBackgrounds`), every other key kept. */
export function clipboardPngLayout(layout: object, transparentBackground = false): object {
  return { ...layout, ...clipboardPngBackgrounds(transparentBackground) };
}

/** The clipboard payload for a Copy SVG: the SVG itself as
 *  `image/svg+xml`, with the same SVG source as `text/plain` alongside —
 *  apps that take no SVG image (and webviews whose ClipboardItem refuses
 *  the type) still paste the markup into an editor. Both entries read
 *  the one promised blob. */
export function svgClipboardItem(svg: Promise<Blob>): Record<string, Promise<Blob>> {
  return {
    "image/svg+xml": svg,
    "text/plain": svg.then(async (b) => new Blob([await b.text()], { type: "text/plain" })),
  };
}

/** The clipboard payload for a Copy PNG: the bitmap alone, as
 *  `image/png`. */
export function pngClipboardItem(png: Promise<Blob>): Record<string, Promise<Blob>> {
  return { "image/png": png };
}

/** Starts the clipboard write inside the click, with promised images, as
 *  WebKit requires. Vector PDF first (seq 431 — Prism copies a graph as
 *  vector PDF on Mac), PNG as the fallback for apps that take no PDF.
 *  Native first on macOS (seq 446): the shell writes the PDF + PNG to
 *  the pasteboard directly, because this webview reports no PDF support
 *  (`ClipboardItem.supports("application/pdf")` is false on Mac WebKit)
 *  and the web path would silently fall back to PNG-only. The PDF render
 *  always runs now — the old `clipboardSupportsPdf()` gate on it is gone.
 *  When the native write is unavailable or fails, the webview write runs
 *  instead (PDF item where supports() says so, else PNG-only, the old
 *  behaviour); a rejected vector write falls back to a PNG-only write,
 *  so a platform that takes the PDF type but refuses the write still
 *  leaves the PNG on the clipboard. Grayscale applies; CMYK and
 *  monochrome fall back to colour (the clipboard has neither form). */
export async function copyGraphImage(el: HTMLElement, size: Size, dpi: Resolution, colorMode: ColorMode = "color", transparentBackground = false, objects?: DrawingObjectsExport) {
  const why = tooLarge(size, dpi);
  if (why) return void alert("Couldn't Copy the Graph", why, "error");
  const mode = colorMode === "cmyk" || colorMode === "monochrome" ? "color" : colorMode;
  // The PDF render always runs (seq 446): the native write takes it on
  // macOS, the webview write where supports() says so — the raster
  // fallback's size cap above still applies, the PNG is always drawn.
  const pdf = toImage(el, size, "pdf", dpi, mode, "24bit", transparentBackground, objects).then((out) => out.blob);
  const png = toImage(el, size, "png", dpi, mode, "24bit", transparentBackground, objects).then((out) => out.blob);
  if (await writeVectorToClipboard(pdf, png)) return;
  navigator.clipboard
    .write([new ClipboardItem(clipboardSupportsPdf() ? vectorClipboardItem(pdf, png) : { "image/png": png })])
    .catch(() =>
      navigator.clipboard
        .write([new ClipboardItem({ "image/png": png })])
        .catch((err) => alert("Couldn't Copy the Graph", reason(err), "error")),
    );
}

/** The native-first vector copy (seq 446), shared by the graph and
 *  figure copy paths: on the macOS app the shell writes the PDF + PNG
 *  to the pasteboard directly (`copyPdfToClipboard` in native.ts), which
 *  is the only path that puts a PDF on the clipboard there — the webview
 *  reports no PDF support. Returns true when the native write took it.
 *  False anywhere else (plain browser, tests, non-macOS) and when the
 *  native write fails, so the caller falls through to the webview write;
 *  the promised blobs are reusable after the await either way. */
export async function writeVectorToClipboard(pdf: Promise<Blob>, png: Promise<Blob>): Promise<boolean> {
  if (!isNative || !isMacOs()) return false;
  try {
    const [pdfBlob, pngBlob] = await Promise.all([pdf, png]);
    await copyPdfToClipboard(new Uint8Array(await pdfBlob.arrayBuffer()), new Uint8Array(await pngBlob.arrayBuffer()));
    return true;
  } catch {
    return false;
  }
}

/** Copy the graph as SVG (parity/clipboard-svg-png300): the same SVG the
 *  SVG export writes (normalized, stamped), offered to the clipboard as
 *  `image/svg+xml` with a `text/plain` twin. The write starts inside the
 *  click, with the promised blob, as WebKit requires. Safari rejects a
 *  `writeText` begun after an awaited rejection (NotAllowedError once the
 *  click's activation is spent), so the text write is never deferred
 *  behind the SVG write's failure: a webview that reports no SVG flavour
 *  gets the text item in the same click dispatch, and a refused SVG write
 *  falls back to a text `ClipboardItem` carrying the already-started text
 *  promise — `writeText` remains only for webviews with no
 *  `ClipboardItem.write` at all. The Export section's
 *  transparent-background choice applies, as it does to an SVG file export. */
export async function copyGraphSvg(el: HTMLElement, size: Size, transparentBackground = false, objects?: DrawingObjectsExport) {
  const svg = toImage(el, size, "svg", COPY_PNG_DPI, "color", "24bit", transparentBackground, objects).then((out) => out.blob);
  const svgText = svg.then((b) => b.text());
  const fail = (err: unknown) => alert("Couldn't Copy the Graph", reason(err), "error");
  const textItem = () => new ClipboardItem({ "text/plain": svgText.then((t) => new Blob([t], { type: "text/plain" })) });
  if (typeof ClipboardItem === "undefined" || typeof navigator === "undefined" || !navigator.clipboard?.write) {
    void svgText.then((text) => navigator.clipboard.writeText(text)).catch(fail);
    return;
  }
  if (!clipboardSupportsSvg()) {
    navigator.clipboard.write([textItem()]).catch(fail);
    return;
  }
  navigator.clipboard
    .write([new ClipboardItem(svgClipboardItem(svg))])
    .catch(() => navigator.clipboard.write([textItem()]).catch(fail));
}

/** Copy the graph as a paste-ready PNG at 300 DPI
 *  (parity/clipboard-svg-png300): the existing PNG render at
 *  `COPY_PNG_DPI` (scale 300/96 over the CSS-px size, pHYs-stamped at
 *  300 DPI so Word / PowerPoint / Keynote place it at its true inches),
 *  on the `clipboardPngBackgrounds` background — opaque white unless the
 *  Export section's transparent-background choice is on. Native-first on
 *  macOS (`writePngToClipboard`, as the vector copy is), then the
 *  webview's ClipboardItem. Always colour: the clipboard has no CMYK or
 *  monochrome PNG form the app writes (as with `copyGraphImage`). */
export async function copyGraphPng(el: HTMLElement, size: Size, transparentBackground = false, objects?: DrawingObjectsExport) {
  const why = tooLarge(size, COPY_PNG_DPI);
  if (why) return void alert("Couldn't Copy the Graph", why, "error");
  const png = toImage(el, size, "png", COPY_PNG_DPI, "color", "24bit", transparentBackground, objects, clipboardPngBackgrounds(transparentBackground)).then(
    (out) => out.blob,
  );
  if (await writePngToClipboard(png)) return;
  if (typeof ClipboardItem === "undefined")
    return void alert("Couldn't Copy the Graph", "This webview cannot copy images to the clipboard.", "error");
  navigator.clipboard
    .write([new ClipboardItem(pngClipboardItem(png))])
    .catch((err) => alert("Couldn't Copy the Graph", reason(err), "error"));
}

/** The native-first PNG copy (seq 296's `copyPngToClipboard`), shared by
 *  the paste-ready PNG copy above: on the macOS app the shell writes the
 *  PNG to the pasteboard directly, which needs no webview clipboard
 *  permission — the Tauri webview's `navigator.clipboard.write` can
 *  refuse without one. Returns true when the native write took it;
 *  false anywhere else (plain browser, tests, non-macOS) and when it
 *  fails, so the caller falls through to the webview write with the
 *  promised blob still usable. */
export async function writePngToClipboard(png: Promise<Blob>): Promise<boolean> {
  if (!isNative || !isMacOs()) return false;
  try {
    const blob = await png;
    await copyPngToClipboard(new Uint8Array(await blob.arrayBuffer()));
    return true;
  } catch {
    return false;
  }
}

/** One-click Send to Word / PowerPoint / Keynote (v2 item 19, seq 217):
 *  the graph as a PNG at `dpi`, embedded at its physical size in a real
 *  .docx / .pptx file. There is no COM automation on Mac/Linux, so the
 *  file — not a live app handoff — is the cross-platform form of Prism's
 *  one-click export; the user opens it in Word/PowerPoint. Keynote is
 *  the exception: no file-side .key exists (see office-export.ts), so
 *  Keynote takes Prism's own route — the PNG is handed to Keynote on
 *  macOS, which makes the presentation and saves the real .key.
 *  `sendOpts` is the seq 217 remainder: the insert choice (picture /
 *  embed / link) and the display choice (color / grayscale / black and
 *  white). Linked and embedded objects are for Word and PowerPoint —
 *  Keynote places the picture from the file and always embeds it, so
 *  those choices refuse there with a plain message, while the display
 *  choice still applies to the PNG Keynote receives. */
export async function sendGraphToOffice(
  el: HTMLElement,
  size: Size,
  target: OfficeTarget,
  dpi: Resolution,
  name: string,
  sendOpts: OfficeSendOptions = {},
  objects?: DrawingObjectsExport,
) {
  const title = officeDialogTitle(target);
  const insert = sendOpts.insert ?? "picture";
  const display = sendOpts.display ?? "color";
  if (target === "keynote" && insert !== "picture")
    return alert(
      title,
      `Send to Keynote places the picture in Keynote — linked and embedded objects are for Word and PowerPoint. Send it as a picture, or pick Word or PowerPoint for a ${insert === "link" ? "linked picture" : "embedded object"}.`,
      "error",
    );
  const why = tooLarge(size, dpi);
  if (why) return alert(title, why, "error");
  try {
    const { blob: image } = await toImage(el, size, "png", dpi, officeDisplayToColorMode(display), "24bit", false, objects);
    const bytes = new Uint8Array(await image.arrayBuffer());
    const dims = pngSize(bytes);
    if (!dims) throw new Error("Couldn't draw the graph as a PNG image.");
    if (target === "keynote") {
      const path = await pickSavePath(
        title,
        joinFilePath(lastFolder ?? "", `${name}.key`),
        "Keynote Presentation",
        "key",
        defaultSaveFolder("exports", ""),
      );
      if (!path) return;
      lastFolder = parentDir(path);
      await handoffPngToKeynote(bytes, name, path, dims.widthPx, dims.heightPx, Number(dpi));
      return;
    }
    const officeImage = {
      png: bytes,
      title: name,
      widthPx: dims.widthPx,
      heightPx: dims.heightPx,
      dpi: Number(dpi),
      insert,
      embeddedData: sendOpts.embeddedData,
      graphId: sendOpts.graphId,
      projectBytes: insert === "embed" ? sendOpts.projectBytes : undefined,
    };
    const doc = await buildOfficeDocument(target, officeImage);
    const ext = officeExtension(target);
    // A file's name can't hold "/" (nor the Finder's ":"): a graph named "A / B" proposes "A - B".
    const fileName = `${name.replace(/[/:]/g, "-")}.${ext}`;
    const path = await pickSavePath(
      title,
      joinFilePath(lastFolder ?? "", fileName),
      target === "word" ? "Word Document" : "PowerPoint Presentation",
      ext,
      defaultSaveFolder("exports", ""),
    );
    if (!path) return;
    lastFolder = parentDir(path);
    await writeFile(path, doc);
    if (insert === "link") {
      // The document references the picture by file name — write the PNG
      // next to it, under the name the document expects.
      const folder = parentDir(path);
      await writeFile(joinFilePath(folder, officeLinkName(officeImage)), bytes);
    }
  } catch (err) {
    alert(title, reason(err), "error");
  }
}
