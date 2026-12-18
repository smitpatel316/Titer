// Rendering a graph or figure for a Prism script's export commands — the
// same offscreen Plotly render the figure exporter uses (`buildPanelFigure`
// + `Plotly.react` + `toImage`), then the file's bytes: PNG/JPEG/SVG
// directly, TIF/BMP encoded from the RGBA pixels a canvas reads back
// (see lib/tiff.ts), PDF/EPS as true vector through the seq 216 writers
// (svgToPdf / svgToEps). A PDF whose drawing the vector converter cannot
// draw falls back to the raster `pdfEncode` (as the graph exporter does)
// and reports `vector: false`, so the script log can warn; EPS has no
// fallback — a conversion failure is an error naming the cause. The engine
// already checked the resolution and the export cap, so a too-large image
// is a script error there, never a silent shrink here — the cap is
// re-checked anyway, as a safety net.
import { DEFAULT_GRAPH_OPTIONS, type ProjectNode, type Resolution } from "../../store/types";
import { largestAt, PX_PER_INCH, stamped, svgStamped } from "../../lib/image-stamp";
import { graphDrawingObjectsExport, prepareDrawingObjects, withDrawingObjects } from "../../lib/drawing-object-export";
import { encodeBmp, encodeTiff } from "../../lib/tiff";
import { decodePng, pdfEncode, renderRasterPdfPage } from "../../lib/raster-export";
import { renderVectorPdfPage, svgToEps, svgToPdf, VectorExportError, type PdfPageFragment } from "../../lib/vector-export";
import { buildGraphFigure } from "./graph-figure";
import { renderFigureRaster, renderFigureSvg } from "../figures/figure-export";
import { loadPlotly, normalizePlotlySvg } from "./plotly";
import { revealDrawingsAfterReact } from "./drawings/drawings";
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
import type { ExportFormat } from "../../lib/prism-script";
import { dialogGate } from "../../lib/dialog-gate";

const WHITE = { paper_bgcolor: "#ffffff", plot_bgcolor: "#ffffff" };
const CLEAR_BG = { paper_bgcolor: "rgba(0,0,0,0)", plot_bgcolor: "rgba(0,0,0,0)" };

/** The largest a raster image of `size` at `dpi` may be, or why it isn't made. */
function tooLarge(size: { width: number; height: number }, dpi: number): string | null {
  const most = largestAt(size, dpi);
  if (most.width < size.width)
    return `At ${dpi} DPI, the largest graph Titer exports is ${most.width} × ${most.height} px. Choose a lower resolution, or make the graph smaller.`;
  return null;
}

/** PNG bytes as RGBA pixels (for the TIFF/BMP encoders). The bitmap's size
 *  is read BEFORE close(): a closed ImageBitmap reports 0×0, so reading it
 *  after close() silently encoded an empty image (Mac proof #2: a valid
 *  0×0 TIFF / header-only BMP, run log reporting success). An empty decode
 *  throws instead of writing a silent 0×0 file. */
async function pngToRgba(bytes: Uint8Array): Promise<{ rgba: Uint8Array; width: number; height: number }> {
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: "image/png" }));
  const width = bitmap.width;
  const height = bitmap.height;
  if (width <= 0 || height <= 0)
    throw new Error("The graph image decoded to an empty picture — nothing was exported.");
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0);
  const data = ctx.getImageData(0, 0, width, height).data;
  bitmap.close();
  const rgba = new Uint8Array(data);
  if (rgba.length !== width * height * 4)
    throw new Error("The graph image read back the wrong number of pixels — nothing was exported.");
  return { rgba, width, height };
}

/** A graph drawn offscreen, handed to `fn` as the Plotly figure — the
 *  offscreen element lives only for the call. `layout` picks the
 *  background the drawing is made on: "white" draws on white (JPEG,
 *  which has no transparency), "clear" keeps transparency (a CLEAR
 *  export — PDF/EPS honour it, seq 216 remainder), and "plain" keeps
 *  the graph's own background. */
async function withDrawnGraph<T>(
  graph: ProjectNode,
  nodes: Record<string, ProjectNode>,
  layout: "white" | "clear" | "plain",
  kind: "svg" | "eps" | "pdf" | "raster",
  fn: (
    Plotly: Awaited<ReturnType<typeof loadPlotly>>,
    figure: { data: unknown[]; layout: object },
    size: { width: number; height: number },
  ) => Promise<T>,
): Promise<T> {
  const size = {
    width: graph.graphOptions?.width ?? DEFAULT_GRAPH_OPTIONS.width,
    height: graph.graphOptions?.height ?? DEFAULT_GRAPH_OPTIONS.height,
  };
  const { figure: fig } = await buildGraphFigure(graph, nodes);
  if (!fig) throw new Error(`Graph “${graph.name}” has nothing to draw.`);
  const el = document.createElement("div");
  el.style.cssText = "position:fixed;left:-10000px;top:0;visibility:hidden;";
  document.body.appendChild(el);
  try {
    const Plotly = await loadPlotly();
    await Plotly.react(
      el,
      fig.data,
      { ...fig.layout, ...size },
      { displayModeBar: false, scrollZoom: false, doubleClick: false },
    );
    await revealDrawingsAfterReact(el, Plotly);
    const drawn = el as unknown as { data: unknown[]; layout: object };
    const drawnLayout =
      layout === "white"
        ? { ...drawn.layout, ...WHITE }
        : layout === "clear"
          ? { ...drawn.layout, ...CLEAR_BG }
          : drawn.layout;
    // The sheet's drawing objects (seq 418) merge into the export layout,
    // as in the GUI export, so a script export carries them too.
    const mergedLayout = withDrawingObjects(drawnLayout, await prepareDrawingObjects(graphDrawingObjectsExport(graph)), size);
    // The vector-size cap, as in the GUI exporter: past it a vector
    // export refuses loudly naming the count (a PDF over a WebGL figure
    // goes raster — the callbacks below see the hybrid traces); a raster
    // format over a WebGL figure draws the hybrid too: WebGL points with
    // the full error bars restored (`rasterTraces`, sweep 128 #1), and
    // the screen's thinning note stripped like any export's.
    const screenData = withoutSelection(drawn.data);
    const exportedData = vectorTraces(screenData);
    const shapes = exportShapeCount(exportedData);
    const overCap = shapes > VECTOR_EXPORT_SHAPE_CAP;
    const webgl = hasWebglPoints(screenData);
    if (overCap && (kind === "svg" || kind === "eps")) throw new Error(vectorExportTooLarge(shapes, kind.toUpperCase()));
    if (overCap && kind === "pdf" && !webgl) throw new Error(vectorExportTooLarge(shapes, "PDF"));
    const figure =
      overCap && webgl
        ? { data: rasterTraces(screenData), layout: withoutDenseNote(mergedLayout) }
        : { data: exportedData, layout: withoutDenseNote(mergedLayout) };
    return await fn(Plotly, figure, size);
  } finally {
    // Awaited (seq 750 narrowing): the purge's layer commits must land
    // inside this span, never after it ends and a dialog is granted.
    await loadPlotly()
      .then((Plotly) => Plotly.purge(el))
      .catch(() => {});
    el.remove();
  }
}

/** One graph, drawn offscreen, as an image of `format` at `dpi`.
 *  `vector` says whether the bytes are vector output — true for SVG/EPS
 *  and a vector PDF, false for raster formats and a PDF that fell back to
 *  raster (the caller warns about that one). */
async function renderGraph(
  graph: ProjectNode,
  nodes: Record<string, ProjectNode>,
  format: ExportFormat,
  dpi: number,
  clear: boolean,
  mode: "rgbhi" | "rgblow" | "gray" | "mono" | undefined,
): Promise<{ bytes: Uint8Array; vector: boolean }> {
  const size = {
    width: graph.graphOptions?.width ?? DEFAULT_GRAPH_OPTIONS.width,
    height: graph.graphOptions?.height ?? DEFAULT_GRAPH_OPTIONS.height,
  };
  // Vector formats are DPI-less: no size cap up front (a PDF that falls
  // back to raster re-checks the cap there, before drawing the raster).
  const why = format === "svg" || format === "pdf" || format === "eps" ? null : tooLarge(size, dpi);
  if (why) throw new Error(why);
  // JPEG has no transparency, so it is drawn on white; PDF/EPS honour
  // CLEAR (seq 216 remainder — Prism Mac offers a clear background for
  // them), otherwise they keep the page's white background; the rest
  // honour CLEAR or keep the graph's own background.
  const layout = format === "jpeg" ? "white" : format === "pdf" || format === "eps" ? (clear ? "clear" : "white") : clear ? "clear" : "plain";
  const kind = format === "svg" || format === "eps" || format === "pdf" ? format : "raster";
  return withDrawnGraph(graph, nodes, layout, kind, async (Plotly, figure, size) => {
    if (format === "svg") {
      const url = await Plotly.toImage(figure, { format, ...size, scale: 1 });
      // Plotly draws fresh random ids per render, and its root-tag
      // attribute order flips run to run — normalize both in the exporter
      // so the same graph exported twice is byte-identical
      // (normalizePlotlySvg). Raster bytes carry no ids.
      return { bytes: new TextEncoder().encode(svgStamped(normalizePlotlySvg(await (await fetch(url)).text()))), vector: true };
    }
    if (format === "pdf" || format === "eps") {
      // A PDF past the vector-size cap over a WebGL figure arrives as the
      // hybrid traces: raster PDF directly (vector:false, caller warns).
      if (format === "pdf" && hasWebglPoints(figure.data)) {
        const capWhy = tooLarge(size, dpi);
        if (capWhy) throw new Error(capWhy);
        const pngUrl = await Plotly.toImage(figure, { format: "png", ...size, scale: dpi / PX_PER_INCH });
        const png = new Uint8Array(await (await fetch(pngUrl)).arrayBuffer());
        return { bytes: pdfEncode(decodePng(png), dpi, "color", clear), vector: false };
      }
      const url = await Plotly.toImage(figure, { format: "svg", ...size, scale: 1 });
      const svg = normalizePlotlySvg(new TextDecoder().decode(new Uint8Array(await (await fetch(url)).arrayBuffer())));
      if (format === "eps") return { bytes: svgToEps(svg), vector: true };
      try {
        return { bytes: svgToPdf(svg), vector: true };
      } catch (err) {
        if (!(err instanceof VectorExportError)) throw err;
        // The drawing has raster/gradient content: draw it again as PNG
        // and encode the raster PDF, not a vector file that silently
        // dropped it.
        const capWhy = tooLarge(size, dpi);
        if (capWhy) throw new Error(capWhy);
        const pngUrl = await Plotly.toImage(figure, { format: "png", ...size, scale: dpi / PX_PER_INCH });
        const png = new Uint8Array(await (await fetch(pngUrl)).arrayBuffer());
        return { bytes: pdfEncode(decodePng(png), dpi, "color", clear), vector: false };
      }
    }
    const scale = dpi / PX_PER_INCH;
    const url = await Plotly.toImage(figure, {
      format: format === "tif" || format === "bmp" ? "png" : format,
      ...size,
      scale,
    });
    const png = new Uint8Array(await (await fetch(url)).arrayBuffer());
    if (format === "png" || format === "jpeg")
      return { bytes: new Uint8Array(await stamped(png, format, dpi).arrayBuffer()), vector: false };
    const { rgba, width, height } = await pngToRgba(png);
    return {
      bytes:
        format === "tif"
          ? encodeTiff(rgba, width, height, { mode: mode ?? "rgbhi", dpi, clear })
          : encodeBmp(rgba, width, height, { dpi, clear }),
      vector: false,
    };
  });
}

/** One figure, as an image of `format` at `dpi`. A figure's own export
 *  resolutions are 150/300/600; a script may also ask for 100 or 1200 —
 *  the raster math takes any DPI, so the cast is safe. `vector` is true
 *  for SVG/EPS and a vector PDF, false for raster formats and a PDF that
 *  fell back to raster. */
async function renderFigure(
  figure: ProjectNode,
  nodes: Record<string, ProjectNode>,
  format: ExportFormat,
  dpi: number,
  clear: boolean,
  mode: "rgbhi" | "rgblow" | "gray" | "mono" | undefined,
  projectPath?: string | null,
): Promise<{ bytes: Uint8Array; vector: boolean }> {
  const resolution = String(dpi) as Resolution;
  if (format === "svg") {
    const out = await renderFigureSvg(figure, nodes, resolution, "color", { projectPath });
    return { bytes: new TextEncoder().encode(out.svg), vector: true };
  }
  if (format === "eps") {
    const out = await renderFigureSvg(figure, nodes, resolution, "color", { projectPath });
    return { bytes: svgToEps(out.svg), vector: true };
  }
  if (format === "pdf") {
    // True vector when the composed SVG converts; the raster PDF when a
    // panel has content the converter cannot draw — or past the
    // vector-size cap, where the SVG build itself refuses (inside the
    // try, so the fallback covers it).
    try {
      const svgOut = await renderFigureSvg(figure, nodes, resolution, "color", { projectPath });
      return { bytes: svgToPdf(svgOut.svg), vector: true };
    } catch (err) {
      if (!(err instanceof VectorExportError)) throw err;
      const out = await renderFigureRaster(figure, nodes, "pdf", resolution, "color", { projectPath });
      if (out.capped) throw new Error(out.reason ?? "This figure is too large to export at this resolution.");
      return { bytes: new Uint8Array(await out.blob.arrayBuffer()), vector: false };
    }
  }
  const out = await renderFigureRaster(
    figure,
    nodes,
    format === "tif" || format === "bmp" ? "png" : format,
    resolution,
    "color",
    { projectPath },
  );
  if (out.capped) throw new Error(out.reason ?? "This figure is too large to export at this resolution.");
  const png = new Uint8Array(await out.blob.arrayBuffer());
  if (format === "png" || format === "jpeg") return { bytes: png, vector: false };
  const { rgba, width, height } = await pngToRgba(png);
  return {
    bytes:
      format === "tif"
        ? encodeTiff(rgba, width, height, { mode: mode ?? "rgbhi", dpi, clear })
        : encodeBmp(rgba, width, height, { dpi, clear }),
    vector: false,
  };
}

/** A graph or figure node as the file bytes of `format` at `dpi`, plus
 *  whether the bytes are vector output. */
export async function renderScriptGraph(
  node: ProjectNode,
  nodes: Record<string, ProjectNode>,
  format: ExportFormat,
  dpi: number,
  clear: boolean,
  mode: "rgbhi" | "rgblow" | "gray" | "mono" | undefined,
  projectPath?: string | null,
): Promise<{ bytes: Uint8Array; vector: boolean }> {
  // Busy span (seq 750 round 13): the graph path below drew with
  // react/toImage and no span (the figure path already nested inside
  // figure-export's spans), so a native dialog could present over it.
  return dialogGate.withRender("script-graph", () =>
    renderScriptGraphInner(node, nodes, format, dpi, clear, mode, projectPath),
  );
}

async function renderScriptGraphInner(
  node: ProjectNode,
  nodes: Record<string, ProjectNode>,
  format: ExportFormat,
  dpi: number,
  clear: boolean,
  mode: "rgbhi" | "rgblow" | "gray" | "mono" | undefined,
  projectPath?: string | null,
): Promise<{ bytes: Uint8Array; vector: boolean }> {
  if (node.type === "figure") return renderFigure(node, nodes, format, dpi, clear, mode, projectPath);
  return renderGraph(node, nodes, format, dpi, clear, mode);
}

/** One graph or figure node as one page of a combined PDF (seq 600):
 *  its page fragment, plus whether it drew as vectors. The page is the
 *  same drawing the single-PDF path writes — drawn on white, vector when
 *  the converter can draw it, a raster page when it cannot (an image or
 *  gradient fill), never a silently dropped drawing. */
export async function renderScriptGraphPage(
  node: ProjectNode,
  nodes: Record<string, ProjectNode>,
  dpi: number,
  projectPath?: string | null,
): Promise<{ fragment: PdfPageFragment; vector: boolean }> {
  // Busy span (seq 750 round 13), as renderScriptGraph.
  return dialogGate.withRender("script-graph-page", () =>
    renderScriptGraphPageInner(node, nodes, dpi, projectPath),
  );
}

async function renderScriptGraphPageInner(
  node: ProjectNode,
  nodes: Record<string, ProjectNode>,
  dpi: number,
  projectPath?: string | null,
): Promise<{ fragment: PdfPageFragment; vector: boolean }> {
  if (node.type === "figure") {
    const resolution = String(dpi) as Resolution;
    try {
      const svgOut = await renderFigureSvg(node, nodes, resolution, "color", { projectPath });
      return { fragment: renderVectorPdfPage(svgOut.svg), vector: true };
    } catch (err) {
      if (!(err instanceof VectorExportError)) throw err;
      const out = await renderFigureRaster(node, nodes, "png", resolution, "color", { projectPath });
      if (out.capped) throw new Error(out.reason ?? "This figure is too large to export at this resolution.");
      const png = new Uint8Array(await out.blob.arrayBuffer());
      return { fragment: renderRasterPdfPage(decodePng(png), dpi), vector: false };
    }
  }
  return withDrawnGraph(node, nodes, "white", "pdf", async (Plotly, figure, size) => {
    // Past the vector-size cap over a WebGL figure: raster page directly.
    if (hasWebglPoints(figure.data)) {
      const capWhy = tooLarge(size, dpi);
      if (capWhy) throw new Error(capWhy);
      const pngUrl = await Plotly.toImage(figure, { format: "png", ...size, scale: dpi / PX_PER_INCH });
      const png = new Uint8Array(await (await fetch(pngUrl)).arrayBuffer());
      return { fragment: renderRasterPdfPage(decodePng(png), dpi), vector: false };
    }
    const url = await Plotly.toImage(figure, { format: "svg", ...size, scale: 1 });
    // Same Plotly-id normalization as the single-export path above: the
    // page's vector drawing must be deterministic per export.
    const svg = normalizePlotlySvg(new TextDecoder().decode(new Uint8Array(await (await fetch(url)).arrayBuffer())));
    try {
      return { fragment: renderVectorPdfPage(svg), vector: true };
    } catch (err) {
      if (!(err instanceof VectorExportError)) throw err;
      // Same raster fallback as the single-PDF path: draw it again as
      // PNG and make a raster page of it.
      const capWhy = tooLarge(size, dpi);
      if (capWhy) throw new Error(capWhy);
      const pngUrl = await Plotly.toImage(figure, { format: "png", ...size, scale: dpi / PX_PER_INCH });
      const png = new Uint8Array(await (await fetch(pngUrl)).arrayBuffer());
      return { fragment: renderRasterPdfPage(decodePng(png), dpi), vector: false };
    }
  });
}
