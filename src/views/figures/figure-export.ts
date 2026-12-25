// Exporting a figure as one image: each panel is rendered through the
// existing graph machinery (`loadPlotly`, `toImage` via Plotly, `stamped`),
// then composited onto one canvas (PNG/JPEG) or embedded in one parent SVG
// (SVG, staying vector). The figure is never rebuilt as a single Plotly
// subplot figure — the per-graph renderers are not subplot-compatible.
import { joinFilePath, parentDir } from "../../lib/paths";
import { alert, handoffPngToKeynote, pickSavePath, writeFile } from "../../native";
import { dialogGate } from "../../lib/dialog-gate";
import {
  DEFAULT_LOCATIONS_CHANGED_EVENT,
  defaultFontFamily,
  defaultSaveFolder,
  loadDefaultFont,
} from "../../lib/preferences";
import { loadPlotly, normalizePlotlySvg } from "../graphs/plotly";
import { revealDrawingsAfterReact } from "../graphs/drawings/drawings";
import { withoutSelection } from "../graphs/selection";
import {
  exportShapeCount,
  hasWebglPoints,
  rasterTraces,
  VECTOR_EXPORT_SHAPE_CAP,
  vectorExportTooLarge,
  vectorTraces,
  withoutDenseNote,
} from "../graphs/plot-helpers";
import { PX_PER_INCH, stamped, svgStamped } from "../../lib/image-stamp";
import { drawDrawingObjects, drawingObjectsSvg } from "../../lib/drawing-object-export";
import { bmpEncode, decodePng, pdfEncode, tiffEncode, type ColorDepth } from "../../lib/raster-export";
import { recolorFigure, svgToEps, svgToPdf, VectorExportError, type ColorMode } from "../../lib/vector-export";
import {
  composeFigureSvg,
  figureExportSize,
  hasEmptyCell,
  missingPanels,
  panelPlotSize,
  panelRects,
  PT_PER_INCH,
  sharedLegendCheck,
} from "../../lib/figure";
import { buildGraphFigure, type AnalysisRunner, type GraphOverlayStatus } from "../graphs/graph-figure";
import { frozenFigureNodes } from "./panel-figure";
import { resultsPanelFigure, resultsPanelResult, resultsPanelTable } from "./results-panel";
import type { GraphFigure } from "../graphs";
import { withLinkedImagesEmbedded } from "./linked-panel-image";
import type { ExportFormat, Resolution } from "../graphs/graph-export";
import { clipboardSupportsPdf, vectorClipboardItem, writeVectorToClipboard } from "../graphs/graph-export";
import { buildOfficeDocument, officeDialogTitle, officeDisplayToColorMode, officeExtension, officeLinkName, type OfficeSendOptions, type OfficeTarget } from "../../lib/office-export";
import { sanitizeExportAllStem } from "../../lib/export-all";
import type { FigurePanel, ProjectNode } from "../../store/types";

const EXTENSION: Record<ExportFormat, string> = { png: "png", jpeg: "jpg", svg: "svg", pdf: "pdf", tiff: "tiff", eps: "eps", bmp: "bmp" };
let lastFolder: string | null = null;
// A changed Exports folder (bug 140) is honoured by the next export: the
// folder of the previous export stops overriding it.
if (typeof window !== "undefined")
  window.addEventListener(DEFAULT_LOCATIONS_CHANGED_EVENT, () => {
    lastFolder = null;
  });
const reason = (err: unknown) => (err instanceof Error ? err.message : String(err));

type Size = { width: number; height: number };

/** What a figure render forwards into `buildGraphFigure`: the analysis
 *  runner the caller already runs overlays with (the view's runs, so an
 *  export reuses them instead of re-running) and the project root order
 *  (the info sheets' order). Both optional — omitted, the builder runs
 *  analyses itself and orders sheets by node id. */
export interface FigureRenderOptions {
  run?: AnalysisRunner;
  rootOrder?: string[];
  /** The project file's path, to resolve linked image panels (seq 725)
   *  against its folder; they are embedded into the export. */
  projectPath?: string | null;
}

/** One overlay list per panel, merged: an overlay counts as applied when
 *  any panel applied it, else the first panel's report for it stands. */
export function mergePanelOverlays(panels: GraphOverlayStatus[][]): GraphOverlayStatus[] {
  const byName = new Map<string, GraphOverlayStatus>();
  for (const list of panels) {
    for (const status of list) {
      const seen = byName.get(status.overlay);
      if (!seen) byName.set(status.overlay, status);
      else if (seen.status !== "applied" && status.status === "applied") byName.set(status.overlay, status);
    }
  }
  return [...byName.values()];
}

/** The layout a figure panel draws with (seq 216 remainder): a JPEG
 *  panel is drawn on white — a JPEG has no transparency. Every other
 *  format keeps the graph's own background: PDF/TIFF/BMP panels are
 *  drawn as PNG (Plotly has no PDF/TIFF/BMP output), and the figure's
 *  canvas + the final encoders resolve the opacity, so a transparent
 *  graph in a figure keeps its background exactly as it does on its
 *  own. Pure, so the checks pin it without a DOM. */
export function figurePanelLayout(
  layout: object,
  format: "svg" | "png" | "jpeg" | "pdf" | "tiff" | "bmp",
): object {
  return format === "jpeg" ? { ...layout, paper_bgcolor: "#ffffff", plot_bgcolor: "#ffffff" } : layout;
}

/** A panel drawn at `size`, as an image blob (raster at `dpi`, or SVG),
 *  with the overlay report for its graph. With `hideLegend`, the panel
 *  draws no legend of its own — the figure's one shared legend (drawn
 *  below the grid by the caller) replaces it. The figure is the shared
 *  `buildGraphFigure`, so the panel draws the graph's overlays too.
 *  Grayscale / black-and-white walk the panel's figure before Plotly
 *  draws it (the one colour-mode mechanism — it covers the raster path
 *  and the SVG path). */
async function panelImage(
  graph: ProjectNode,
  nodes: Record<string, ProjectNode>,
  size: Size,
  // Never "eps": the figure's EPS path draws panels as SVG (renderFigureSvg).
  format: "svg" | "png" | "jpeg" | "pdf" | "tiff" | "bmp",
  dpi: Resolution,
  hideLegend: boolean,
  colorMode: ColorMode = "color",
  opts: FigureRenderOptions = {},
): Promise<{ image: Blob | null; overlays: GraphOverlayStatus[]; shapes: number }> {
  const { figure: rawFig, overlays } = await buildGraphFigure(graph, nodes, {
    hideLegend,
    run: opts.run,
    rootOrder: opts.rootOrder,
  });
  if (!rawFig) return { image: null, overlays, shapes: 0 };
  return drawFigureImage(rawFig, size, format, dpi, colorMode, overlays);
}

/** One already-built Plotly figure drawn to an image blob at `size`:
 *  the shared tail of `panelImage` (graphs) and the results-panel path
 *  (seq 324), so both draw through the one colour-mode walk, size cap
 *  and stamp. */
async function drawFigureImage(
  rawFig: GraphFigure,
  size: Size,
  format: "svg" | "png" | "jpeg" | "pdf" | "tiff" | "bmp",
  dpi: Resolution,
  colorMode: ColorMode,
  overlays: GraphOverlayStatus[],
): Promise<{ image: Blob | null; overlays: GraphOverlayStatus[]; shapes: number }> {
  const fig = recolorFigure(rawFig, colorMode);
  const el = document.createElement("div");
  el.style.cssText = "position:fixed;left:-10000px;top:0;visibility:hidden;";
  document.body.appendChild(el);
  try {
    const Plotly = await loadPlotly();
    // `size` is the panel's rectangle in DPI pixels; Plotly lays out in its
    // own 96-DPI units and `toImage` scales by dpi/96 on top, so the panel
    // is drawn at the 96-DPI size and the image lands exactly on the
    // rectangle (F-#7: handing Plotly the rectangle scaled twice, and at
    // 600 DPI the 18750×28125 canvas is past what WebKit draws).
    const plotSize = panelPlotSize(size, Number(dpi));
    await Plotly.react(
      el,
      fig.data,
      { ...fig.layout, ...plotSize },
      { displayModeBar: false, scrollZoom: false, doubleClick: false },
    );
    // Drawings were added hidden (so they cannot widen the axes);
    // reveal them now that the ranges are resolved, before capture.
    await revealDrawingsAfterReact(el, Plotly);
    const drawn = el as unknown as { data: unknown[]; layout: object };
    // PDF/TIFF/BMP panels are drawn as PNG (Plotly has no PDF/TIFF/BMP output); the
    // figure's raster path encodes the composited canvas, not the panel.
    const drawnFormat = format === "pdf" || format === "tiff" || format === "bmp" ? "png" : format;
    const layout = figurePanelLayout(drawn.layout, format);
    // The vector-size cap, as in the graph exporter: an SVG panel past
    // it refuses loudly (the figure PDF path turns that refusal into
    // its raster fallback); a raster panel over a WebGL figure draws
    // the hybrid — WebGL points, every point drawn fast, with the full
    // error bars restored (`rasterTraces`, sweep 128 #1) and the
    // screen's thinning note stripped. At or under the cap, unchanged.
    const screenData = withoutSelection(drawn.data);
    const exportedData = vectorTraces(screenData);
    const shapes = exportShapeCount(exportedData);
    const overCap = shapes > VECTOR_EXPORT_SHAPE_CAP;
    if (overCap && format === "svg") throw new VectorExportError(vectorExportTooLarge(shapes, "SVG"));
    const figure =
      overCap && hasWebglPoints(screenData)
        ? { data: rasterTraces(screenData), layout: withoutDenseNote(layout) }
        : { data: exportedData, layout: withoutDenseNote(layout) };
    const scale = format === "svg" ? 1 : Number(dpi) / PX_PER_INCH;
    const url = await Plotly.toImage(figure, { format: drawnFormat, ...plotSize, scale });
    const image = await (await fetch(url)).blob();
    // In the non-SVG branch `drawnFormat` is png|jpeg (pdf/tiff panels were
    // drawn as PNG); name that so `stamped`'s "png"|"jpeg" parameter accepts it.
    const rasterFormat: "png" | "jpeg" = drawnFormat === "jpeg" ? "jpeg" : "png";
    return {
      image:
        format === "svg"
          ? new Blob([svgStamped(await image.text())], { type: "image/svg+xml" })
          : stamped(new Uint8Array(await image.arrayBuffer()), rasterFormat, Number(dpi)),
      overlays,
      shapes,
    };
  } finally {
    // Awaited (seq 750 narrowing): the purge's layer commits must land
    // inside this span, never after it ends and a dialog is granted.
    await loadPlotly()
      .then((Plotly) => Plotly.purge(el))
      .catch(() => {});
    el.remove();
  }
}

/** The figure's export geometry at `dpi`: its pixel size (capped like a
 *  single graph, never silently), each panel's rectangle, and the strips a
 *  figure title / shared legend take above / below the grid. */
function geometry(figure: ProjectNode, dpi: Resolution) {
  const size = figure.figureSize ?? { widthIn: 10, heightIn: 7.5 };
  const grid = figure.grid ?? { rows: 1, cols: 1 };
  const panels = figure.panels ?? [];
  const exported = figureExportSize(size, Number(dpi));
  // Rects are computed from the size that actually exports (the capped one).
  const rects = panelRects(panels, grid, { widthIn: exported.width / Number(dpi), heightIn: exported.height / Number(dpi) }, Number(dpi));
  const style = figure.labelStyle ?? { position: "top-left" as const, fontSizePt: 12, bold: true };
  const titleStrip = figure.figureTitle ? Math.round(((style.fontSizePt + 16) * Number(dpi)) / PT_PER_INCH) : 0;
  return { size, grid, panels, exported, rects, style, titleStrip };
}

function figureOf(figure: ProjectNode) {
  return {
    panels: figure.panels ?? [],
    grid: figure.grid ?? { rows: 1, cols: 1 },
    figureSize: figure.figureSize ?? { widthIn: 10, heightIn: 7.5 },
    labelStyle: figure.labelStyle ?? { position: "top-left" as const, fontSizePt: 12, bold: true },
    figureTitle: figure.figureTitle ?? "",
    sharedLegend: figure.sharedLegend ?? ("none" as const),
    figureBackground: figure.figureBackground,
  };
}

/** The whole figure as a PNG/JPEG blob, composited on canvas: panel images
 *  in grid order, labels and titles as text, the figure title above the grid,
 *  and the shared legend (when valid) centred below it. PDF/TIFF/BMP are
 *  encoded from the composited canvas PNG. */
export async function renderFigureRaster(
  figure: ProjectNode,
  nodes: Record<string, ProjectNode>,
  format: "png" | "jpeg" | "pdf" | "tiff" | "bmp",
  dpi: Resolution,
  colorMode: ColorMode = "color",
  opts: FigureRenderOptions = {},
  depth: ColorDepth = "24bit",
) {
  // Busy span (seq 750): no native dialog presents over this render's
  // layer commits. The span covers the render only — the caller's
  // alerts and save panel run after it ends.
  return dialogGate.withRender("figure-raster", () =>
    renderFigureRasterInner(figure, nodes, format, dpi, colorMode, opts, depth),
  );
}

async function renderFigureRasterInner(
  figure: ProjectNode,
  nodes: Record<string, ProjectNode>,
  format: "png" | "jpeg" | "pdf" | "tiff" | "bmp",
  dpi: Resolution,
  colorMode: ColorMode = "color",
  opts: FigureRenderOptions = {},
  depth: ColorDepth = "24bit",
): Promise<{
  blob: Blob;
  missing: number;
  capped: boolean;
  reason?: string;
  width: number;
  height: number;
  overlays: GraphOverlayStatus[];
}> {
  figure = await withLinkedImagesEmbedded(figure, opts.projectPath);
  const g = geometry(figure, dpi);
  // A frozen figure renders from its snapshots, not the live tables —
  // the same nodes its view draws from (Issues #50 / #73). The legend
  // check, the missing-panel count and every panel all read these.
  const exportNodes = frozenFigureNodes(figure, nodes);
  const legend =
    figure.sharedLegend === "shared" ? sharedLegendCheck(g.panels, exportNodes) : { ok: false as const };
  const legendEntries = legend.ok ? legend.entries! : undefined;
  const legendStripPx = legendEntries ? Math.round((28 * Number(dpi)) / PT_PER_INCH) : 0;
  const width = g.exported.width;
  const height = g.exported.height + g.titleStrip + legendStripPx;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = figure.figureBackground ?? "#ffffff";
  ctx.fillRect(0, 0, width, height);
  const missing = missingPanels(g.panels, exportNodes);
  // Results panels (seq 324) with no result to draw count as missing
  // too — their cell stays blank, counted not failed, like a lost graph.
  const missingResults = g.panels.filter(
    (p) => p.kind === "results" && !resultsPanelResult(p, figure, exportNodes),
  ).length;
  const panelOverlays: GraphOverlayStatus[][] = [];
  const scale = Number(dpi) / PT_PER_INCH; // points → pixels at this DPI
  const fontPx = (pt: number) => pt * scale;
  // The figure's text is set in the Default font preference (bug 140),
  // re-read on every export — not the hardcoded Arial it used to be.
  const fontFamily = defaultFontFamily(loadDefaultFont());
  // The figure title, centred in its strip above the grid.
  if (figure.figureTitle) {
    ctx.fillStyle = "#111827";
    ctx.font = `bold ${fontPx(g.style.fontSizePt + 4)}px ${fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(figure.figureTitle, width / 2, fontPx(g.style.fontSizePt + 6));
  }
  for (const rect of g.rects) {
    const graph = exportNodes[rect.panel.graphId];
    const y = rect.y + g.titleStrip;
    if (graph) {
      const { image, overlays } = await panelImage(graph, exportNodes, { width: rect.width, height: rect.height }, format, dpi, legend.ok, colorMode, opts);
      panelOverlays.push(overlays);
      if (image) {
        const bitmap = await createImageBitmap(image);
        ctx.drawImage(bitmap, rect.x, y, rect.width, rect.height);
        bitmap.close();
      }
    } else if (rect.panel.kind === "image" && rect.panel.imageData) {
      // An image panel's picture, fitted to the cell without distortion
      // (contain, centred — the same fit the SVG export's preserveAspectRatio
      // gives). An embedded picture that can't be read leaves its cell
      // blank, like a graph that couldn't be drawn; a LINKED picture
      // (seq 725 fix) fails the export loudly instead — its file was
      // validated on load, so a decode failure here is still the
      // linked file's fault, never a silently blank cell.
      try {
        const blob = await (await fetch(rect.panel.imageData)).blob();
        const bitmap = await createImageBitmap(blob);
        const scale = Math.min(rect.width / bitmap.width, rect.height / bitmap.height);
        const w = Math.round(bitmap.width * scale);
        const h = Math.round(bitmap.height * scale);
        ctx.drawImage(bitmap, rect.x + Math.round((rect.width - w) / 2), y + Math.round((rect.height - h) / 2), w, h);
        bitmap.close();
      } catch (err) {
        if (rect.panel.image)
          throw new Error(
            `“${rect.panel.imageName ?? rect.panel.image.path}” couldn't be drawn — the linked image file is unreadable or damaged. Locate the image again, or replace the file.`,
            { cause: err },
          );
        // A broken embedded picture leaves its cell blank.
      }
    } else if (rect.panel.kind === "results") {
      // A live-results panel (seq 324): the same table the editor draws,
      // through the shared Plotly tail. No result (analysis gone or not
      // computed) leaves the cell blank — counted in `missingResults`.
      const result = resultsPanelResult(rect.panel, figure, exportNodes);
      if (result && resultsPanelTable(result).rows.length) {
        const { image } = await drawFigureImage(
          resultsPanelFigure(result, { width: rect.width, height: rect.height }),
          { width: rect.width, height: rect.height },
          format,
          dpi,
          colorMode,
          [],
        );
        if (image) {
          const bitmap = await createImageBitmap(image);
          ctx.drawImage(bitmap, rect.x, y, rect.width, rect.height);
          bitmap.close();
        }
      }
    }
    // The label, in the cell's margin (top-left by default), over the panel.
    ctx.fillStyle = "#111827";
    ctx.font = `${g.style.bold ? "bold " : ""}${fontPx(g.style.fontSizePt)}px ${fontFamily}`;
    ctx.textBaseline = "alphabetic";
    const labelY = y + fontPx(g.style.fontSizePt + 2);
    if (g.style.position === "top-right") {
      ctx.textAlign = "right";
      ctx.fillText(rect.panel.label, rect.x + rect.width - fontPx(6), labelY);
    } else if (g.style.position === "above-panel") {
      ctx.textAlign = "center";
      ctx.fillText(rect.panel.label, rect.x + rect.width / 2, labelY);
    } else {
      ctx.textAlign = "left";
      ctx.fillText(rect.panel.label, rect.x + fontPx(6), labelY);
    }
    if (rect.panel.title) {
      ctx.textAlign = "center";
      ctx.fillText(rect.panel.title, rect.x + rect.width / 2, y + fontPx(g.style.fontSizePt * 2 + 8));
    }
  }
  // One shared legend, centred below the grid.
  if (legendEntries) {
    const swatch = Math.round(10 * scale);
    const gap = Math.round(6 * scale);
    ctx.font = `${fontPx(g.style.fontSizePt)}px ${fontFamily}`;
    ctx.textAlign = "left";
    const widths = legendEntries.map((e) => swatch + gap + ctx.measureText(e.name).width);
    const total = widths.reduce((a, b) => a + b, 0) + gap * (legendEntries.length - 1);
    let x = (width - total) / 2;
    const y = g.titleStrip + g.exported.height + Math.round(18 * scale);
    legendEntries.forEach((e, i) => {
      ctx.fillStyle = e.color;
      ctx.fillRect(x, y - fontPx(g.style.fontSizePt) + 2, swatch, swatch);
      ctx.fillStyle = "#111827";
      ctx.fillText(e.name, x + swatch + gap, y);
      x += widths[i] + gap;
    });
  }
  // The figure's drawing objects (seq 418), over the panels where the
  // DOM layer sits: their sheet px are points (inches × 72), scaled to
  // the canvas and shifted under the title strip. Grayscale grays the
  // inks (the panels were recolored before drawing); the encoders below
  // apply CMYK/monochrome to the whole canvas.
  if (figure.drawingObjects?.length)
    await drawDrawingObjects(ctx, figure.drawingObjects, {
      scale: width / (g.size.widthIn * PT_PER_INCH),
      offsetX: 0,
      offsetY: g.titleStrip,
      fontFamily,
      grayscale: colorMode === "grayscale",
    });
  // PDF/TIFF/BMP are encoded from the composited canvas PNG (canvas has no
  // PDF/TIFF/BMP output); PNG/JPEG keep their existing paths unchanged.
  const rasterFormat = format === "pdf" || format === "tiff" || format === "bmp" ? "png" : format;
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't draw the figure."))), `image/${rasterFormat}`),
  );
  const png = new Uint8Array(await blob.arrayBuffer());
  const encoded =
    format === "pdf"
      ? new Blob([pdfEncode(decodePng(png), Number(dpi), colorMode) as BlobPart], { type: "application/pdf" })
      : format === "tiff"
        ? new Blob([tiffEncode(decodePng(png), Number(dpi), colorMode, depth) as BlobPart], { type: "image/tiff" })
        : format === "bmp"
          ? new Blob([bmpEncode(decodePng(png), Number(dpi)) as BlobPart], { type: "image/bmp" })
          : stamped(png, rasterFormat, Number(dpi));
  return {
    blob: encoded,
    missing: missing.length + missingResults,
    capped: g.exported.capped,
    reason: g.exported.reason,
    width,
    height,
    overlays: mergePanelOverlays(panelOverlays),
  };
}

/** The whole figure as one SVG (vector, editable): each panel's SVG embedded
 *  at its grid offset, labels/titles/legend as SVG text. `width`/`height`
 *  are the composed SVG's size in 96-DPI px (its points × 96/72) — the
 *  size an app places it at. */
export async function renderFigureSvg(
  figure: ProjectNode,
  nodes: Record<string, ProjectNode>,
  dpi: Resolution,
  colorMode: ColorMode = "color",
  opts: FigureRenderOptions = {},
) {
  // Busy span (seq 750), as renderFigureRaster.
  return dialogGate.withRender("figure-svg", () => renderFigureSvgInner(figure, nodes, dpi, colorMode, opts));
}

async function renderFigureSvgInner(
  figure: ProjectNode,
  nodes: Record<string, ProjectNode>,
  dpi: Resolution,
  colorMode: ColorMode = "color",
  opts: FigureRenderOptions = {},
): Promise<{ svg: string; missing: number; width: number; height: number; overlays: GraphOverlayStatus[] }> {
  figure = await withLinkedImagesEmbedded(figure, opts.projectPath);
  const g = geometry(figure, dpi);
  // A frozen figure renders from its snapshots, not the live tables —
  // the same nodes its view draws from (Issues #50 / #73).
  const exportNodes = frozenFigureNodes(figure, nodes);
  const legend =
    figure.sharedLegend === "shared" ? sharedLegendCheck(g.panels, exportNodes) : { ok: false as const };
  const composed: { panel: FigurePanel; svg: string }[] = [];
  const panelOverlays: GraphOverlayStatus[][] = [];
  // The cap counts the composed figure, not each panel alone: every panel
  // writes into one SVG, so two under-cap panels can still compose an
  // over-cap file. Refuse as soon as the running total crosses it (the
  // figure PDF path turns this refusal into its raster fallback).
  let totalShapes = 0;
  const addShapes = (shapes: number) => {
    totalShapes += shapes;
    if (totalShapes > VECTOR_EXPORT_SHAPE_CAP)
      throw new VectorExportError(vectorExportTooLarge(totalShapes, "SVG"));
  };
  for (const [i, rect] of g.rects.entries()) {
    const graph = exportNodes[rect.panel.graphId];
    if (!graph && rect.panel.kind !== "results") continue;
    if (!graph) {
      // A live-results panel (seq 324): its table figure as SVG, composed
      // like a graph panel's; no result counts missing in the compose.
      const result = resultsPanelResult(rect.panel, figure, exportNodes);
      if (!result || !resultsPanelTable(result).rows.length) continue;
      const { image, shapes } = await drawFigureImage(
        resultsPanelFigure(result, { width: rect.width, height: rect.height }),
        { width: rect.width, height: rect.height },
        "svg",
        dpi,
        colorMode,
        [],
      );
      addShapes(shapes);
      if (image) composed.push({ panel: rect.panel, svg: normalizePlotlySvg(await image.text(), `p${i}`) });
      continue;
    }
    const { image, overlays, shapes } = await panelImage(graph, exportNodes, { width: rect.width, height: rect.height }, "svg", dpi, legend.ok, colorMode, opts);
    addShapes(shapes);
    panelOverlays.push(overlays);
    // Each panel gets its own id scope (`p0`, `p1`, …): the panels are
    // composed into ONE svg, so normalizing every panel to the same token
    // would make `url(#clip…)` resolve to the first panel's clip. The
    // scope is the panel's grid position — deterministic for the figure.
    if (image) composed.push({ panel: rect.panel, svg: normalizePlotlySvg(await image.text(), `p${i}`) });
  }
  if (totalShapes > VECTOR_EXPORT_SHAPE_CAP)
    throw new VectorExportError(vectorExportTooLarge(totalShapes, "SVG"));
  const composedSvg = composeFigureSvg(composed, figureOf(figure), legend.ok ? legend.entries : undefined);
  const { missing } = composedSvg;
  let { svg } = composedSvg;
  // The composed SVG's own size, in points (see composeFigureSvg): the
  // figure size, plus the title strip above and the shared-legend strip
  // below when they are drawn.
  const titleStripPt = figure.figureTitle ? g.style.fontSizePt + 16 : 0;
  const legendStripPt = legend.ok ? 28 : 0;
  const width = Math.round(g.size.widthIn * PX_PER_INCH);
  const height = Math.round(((g.size.heightIn * PT_PER_INCH + titleStripPt + legendStripPt) * PX_PER_INCH) / PT_PER_INCH);
  // The figure's drawing objects (seq 418), over the panels where the
  // DOM layer sits: their sheet px are points, the composed SVG's own
  // units, shifted under the title strip. A picture object is an
  // <image>: svgToPdf falls back to the raster (which draws it) and
  // svgToEps refuses — surfaced, never silently dropped.
  if (figure.drawingObjects?.length)
    svg = svg.replace(
      /<\/svg>$/,
      drawingObjectsSvg(figure.drawingObjects, {
        scale: 1,
        offsetX: 0,
        offsetY: titleStripPt,
        fontFamily: defaultFontFamily(loadDefaultFont()),
        grayscale: colorMode === "grayscale",
      }) + "</svg>",
    );
  return { svg, missing, width, height, overlays: mergePanelOverlays(panelOverlays) };
}

/** The figure as a PDF blob: true vector when the composed SVG converts,
 *  the raster PDF when a panel has content the converter cannot draw —
 *  the same bytes the PDF export writes. `capped`/`reason` report the
 *  raster fallback's size cap (the vector path never caps). Seq 431
 *  reuses this for the clipboard, so a copied figure is the same PDF an
 *  exported file is. */
export async function renderFigurePdf(
  figure: ProjectNode,
  nodes: Record<string, ProjectNode>,
  dpi: Resolution,
  colorMode: ColorMode = "color",
  opts: FigureRenderOptions = {},
) {
  // Busy span (seq 750), as renderFigureRaster. The inner SVG/raster
  // renders open their own nested spans; the counter handles both.
  return dialogGate.withRender("figure-pdf", () => renderFigurePdfInner(figure, nodes, dpi, colorMode, opts));
}

async function renderFigurePdfInner(
  figure: ProjectNode,
  nodes: Record<string, ProjectNode>,
  dpi: Resolution,
  colorMode: ColorMode = "color",
  opts: FigureRenderOptions = {},
): Promise<{ blob: Blob; vector: boolean; missing: number; capped: boolean; reason?: string }> {
  try {
    // The SVG build sits inside the try: a panel past the vector-size
    // cap refuses there (VectorExportError), and the figure falls back
    // to its raster PDF below instead of failing outright.
    const svgOut = await renderFigureSvg(figure, nodes, dpi, colorMode, opts);
    return {
      blob: new Blob([svgToPdf(svgOut.svg, { colorMode }) as BlobPart], { type: "application/pdf" }),
      vector: true,
      missing: svgOut.missing,
      capped: false,
    };
  } catch (err) {
    if (!(err instanceof VectorExportError)) throw err;
    const out = await renderFigureRaster(figure, nodes, "pdf", dpi, colorMode, opts);
    return { blob: out.blob, vector: false, missing: out.missing, capped: out.capped, reason: out.reason };
  }
}

export async function saveFigureImage(
  figure: ProjectNode,
  nodes: Record<string, ProjectNode>,
  format: ExportFormat,
  dpi: Resolution,
  name: string,
  colorMode: ColorMode = "color",
  opts: FigureRenderOptions = {},
  depth: ColorDepth = "24bit",
) {
  if (!figure.panels?.length) return alert("Couldn't Export the Figure", "Add a panel first.", "error");
  const g = geometry(figure, dpi);
  if (hasEmptyCell(g.panels, g.grid))
    await alert("Empty Cell", "The figure has an empty cell — it exports blank.", "warning");
  try {
    let bytes: Uint8Array;
    let missing = 0;
    let capped = false;
    let capReason: string | undefined;
    let vector = false;
    if (format === "svg") {
      const out = await renderFigureSvg(figure, nodes, dpi, colorMode, opts);
      bytes = new TextEncoder().encode(out.svg);
      missing = out.missing;
      vector = true;
    } else if (format === "eps") {
      const out = await renderFigureSvg(figure, nodes, dpi, colorMode, opts);
      bytes = svgToEps(out.svg, { colorMode });
      missing = out.missing;
      vector = true;
    } else if (format === "pdf") {
      const out = await renderFigurePdf(figure, nodes, dpi, colorMode, opts);
      bytes = new Uint8Array(await out.blob.arrayBuffer());
      missing = out.missing;
      vector = out.vector;
      capped = out.capped;
      capReason = out.reason;
    } else {
      const out = await renderFigureRaster(figure, nodes, format, dpi, colorMode, opts, depth);
      bytes = new Uint8Array(await out.blob.arrayBuffer());
      missing = out.missing;
      capped = out.capped;
      capReason = out.reason;
    }
    if (capped && capReason) await alert("Figure Too Large", `${capReason} Exporting at the largest fitting size.`, "warning");
    const ext = EXTENSION[format];
    // A file's name can't hold "/" (nor the Finder's ":"): a figure named
    // "A / B" proposes "A - B" — the same stem sanitiser the graph export
    // and Export All use, so one name proposes one file everywhere.
    const fileName = `${sanitizeExportAllStem(name, "Figure")}.${ext}`;
    const path = await pickSavePath(
      "Export Figure",
      joinFilePath(lastFolder ?? "", fileName),
      ext.toUpperCase(),
      ext,
      defaultSaveFolder("exports", ""),
    );
    if (!path) return;
    lastFolder = parentDir(path);
    await writeFile(path, bytes);
    if (format === "pdf" && !vector)
      await alert(
        "Exported as a Raster PDF",
        "A panel has content that can't be drawn as vectors (an image or gradient fill), so the figure was exported as a raster PDF instead of a vector one.",
        "warning",
      );
    if (missing)
      await alert(
        "Figure Exported",
        `${missing} panel${missing === 1 ? "" : "s"} couldn't be drawn — ${missing === 1 ? "its" : "their"} graph is missing. The ${missing === 1 ? "cell was left" : "cells were left"} blank.`,
        "warning",
      );
  } catch (err) {
    alert("Couldn't Export the Figure", reason(err), "error");
  }
}

/** Starts the clipboard write inside the click, with promised images, as
 *  WebKit requires. Vector PDF first (seq 431 — Prism copies a layout as
 *  vector PDF on Mac), PNG as the fallback for apps that take no PDF.
 *  Native first on macOS (seq 446): the shell writes the PDF + PNG to
 *  the pasteboard directly, because this webview reports no PDF support
 *  and the web path would silently fall back to PNG-only. The PDF render
 *  always runs now. When the native write is unavailable or fails, the
 *  webview write runs instead (PDF item where supports() says so, else
 *  PNG-only, the old behaviour); a rejected vector write falls back to a
 *  PNG-only write, so a platform that takes the PDF type but refuses the
 *  write still leaves the PNG on the clipboard. Grayscale applies; CMYK
 *  and monochrome fall back to colour (the clipboard has neither form). */
export async function copyFigureImage(
  figure: ProjectNode,
  nodes: Record<string, ProjectNode>,
  dpi: Resolution,
  colorMode: ColorMode = "color",
  opts: FigureRenderOptions = {},
) {
  if (!figure.panels?.length) return void alert("Couldn't Copy the Figure", "Add a panel first.", "error");
  const mode = colorMode === "cmyk" || colorMode === "monochrome" ? "color" : colorMode;
  // The PDF render always runs (seq 446): the native write takes it on
  // macOS, the webview write where supports() says so.
  const pdf = renderFigurePdf(figure, nodes, dpi, mode, opts).then((out) => out.blob);
  const png = renderFigureRaster(figure, nodes, "png", dpi, mode, opts).then((out) => out.blob);
  if (await writeVectorToClipboard(pdf, png)) return;
  navigator.clipboard
    .write([new ClipboardItem(clipboardSupportsPdf() ? vectorClipboardItem(pdf, png) : { "image/png": png })])
    .catch(() =>
      navigator.clipboard
        .write([new ClipboardItem({ "image/png": png })])
        .catch((err) => alert("Couldn't Copy the Figure", reason(err), "error")),
    );
}

/** One-click Send to Word / PowerPoint / Keynote for a whole layout
 *  (v2 item 19, seq 217): the figure's composited PNG at `dpi`, embedded
 *  at its physical size in a real .docx / .pptx file — the cross-platform
 *  form of Prism's one-click export (no COM automation on Mac/Linux; the
 *  user opens the file in Word/PowerPoint). Keynote takes Prism's own
 *  route instead: the PNG is handed to Keynote on macOS, which makes the
 *  presentation and saves the real .key (see office-export.ts — no
 *  file-side .key exists). `sendOpts` is the seq 217 remainder (insert
 *  / display choice); linked and embedded objects are for Word and
 *  PowerPoint — Keynote places the picture and always embeds it. */
export async function sendFigureToOffice(
  figure: ProjectNode,
  nodes: Record<string, ProjectNode>,
  target: OfficeTarget,
  dpi: Resolution,
  name: string,
  opts: FigureRenderOptions = {},
  sendOpts: OfficeSendOptions = {},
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
  if (!figure.panels?.length) return alert(title, "Add a panel first.", "error");
  const g = geometry(figure, dpi);
  if (hasEmptyCell(g.panels, g.grid))
    await alert("Empty Cell", "The figure has an empty cell — it exports blank.", "warning");
  try {
    const out = await renderFigureRaster(figure, nodes, "png", dpi, officeDisplayToColorMode(display), opts);
    if (out.capped && out.reason) await alert("Figure Too Large", `${out.reason} Exporting at the largest fitting size.`, "warning");
    const png = new Uint8Array(await out.blob.arrayBuffer());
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
      await handoffPngToKeynote(png, name, path, out.width, out.height, Number(dpi));
    } else {
      const officeImage = {
        png,
        title: name,
        widthPx: out.width,
        heightPx: out.height,
        dpi: Number(dpi),
        insert,
        embeddedData: sendOpts.embeddedData,
        graphId: sendOpts.graphId,
        projectBytes: insert === "embed" ? sendOpts.projectBytes : undefined,
      };
      const doc = await buildOfficeDocument(target, officeImage);
      const ext = officeExtension(target);
      // Same stem sanitiser as the image export above: a figure named
      // "A / B" proposes "A - B", not an invalid save path.
      const fileName = `${sanitizeExportAllStem(name, "Figure")}.${ext}`;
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
        const folder = parentDir(path);
        await writeFile(joinFilePath(folder, officeLinkName(officeImage)), png);
      }
    }
    if (out.missing)
      await alert(
        "Figure Exported",
        `${out.missing} panel${out.missing === 1 ? "" : "s"} couldn't be drawn — ${out.missing === 1 ? "its" : "their"} graph is missing. The ${out.missing === 1 ? "cell was left" : "cells were left"} blank.`,
        "warning",
      );
  } catch (err) {
    alert(title, reason(err), "error");
  }
}
