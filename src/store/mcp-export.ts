// Headless export jobs for the MCP dispatcher (v1.6.0 L8, GAP-2):
// the six tools `titer_export_graph`, `titer_export_figure`,
// `titer_export_office`, `titer_export_table_data`,
// `titer_export_all_graphs` (seq 179: every graph and figure at once)
// and `titer_copy_graph_image` (seq 296: a graph/figure image to the
// system clipboard instead of a file).
//
// GAP-2 was that every export path rendered through `Plotly.toImage` on
// a live, mounted DOM element, so a graph that was not open on screen
// could not be exported. The offscreen path below reuses the one the
// figure export already proved (`panelImage` in
// `src/views/figures/figure-export.ts`): build the Plotly figure from
// the node with `buildGraphFigure`, `Plotly.react` it into a detached
// div, then `Plotly.toImage` — the same builder and the same `toImage`
// call the GUI's graph export makes on its mounted element, at the same
// size/scale. It runs in the project window's webview (the dispatcher
// already runs there, so a DOM exists) — no hidden render window.
//
// The frontend renders AND writes the file (the existing `write_file`
// Tauri command, same as L2's save job), so image bytes never cross the
// MCP boundary as base64: Rust resolves the path, enqueues the job,
// awaits the outcome, and returns only the metadata.
//
// Overlays (seq 173): the figure comes from the shared `buildGraphFigure`
// (`src/views/graphs/graph-figure.ts`), so a headless export draws the
// same significance brackets, fitted curves and forest / scree / PCA /
// K-means overlays the graph view draws — from the same sibling analyses,
// run live (or their frozen / orphaned stored results). The job reports
// which overlays drew (`overlays_applied`) and which didn't
// (`overlays_missing`, with why), so a caller can tell an overlay-less
// export from an overlay graph whose analysis simply hasn't run yet.
import { buildGraphFigure, type AnalysisRunner, type GraphOverlayStatus } from "../views/graphs/graph-figure";
import { inspectExportPreflight, type PreflightFormat, type PreflightJournal } from "../lib/export-preflight";
import { renderFigureRaster, renderFigureSvg } from "../views/figures/figure-export";
import { loadPlotly, normalizePlotlySvg } from "../views/graphs/plotly";
import { revealDrawingsAfterReact } from "../views/graphs/drawings/drawings";
import { withoutSelection } from "../views/graphs/selection";
import {
  exportShapeCount,
  hasWebglPoints,
  rasterTraces,
  VECTOR_EXPORT_SHAPE_CAP,
  vectorExportTooLarge,
  vectorTraces,
  withoutDenseNote,
} from "../views/graphs/plot-helpers";
import {
  EXPORT_FORMATS,
  EXPORT_PRESETS,
  RESOLUTIONS,
  drawSizeAtWidth,
  exportPreset,
  type ExportFormat,
} from "../views/graphs/graph-export";
import { largestAt, PX_PER_INCH, stamped, svgStamped } from "../lib/image-stamp";
import { graphDrawingObjectsExport, prepareDrawingObjects, withDrawingObjects } from "../lib/drawing-object-export";
import { bmpEncode, decodePng, pdfEncode, renderRasterPdfPage, tiffEncode } from "../lib/raster-export";
import {
  assemblePdf,
  recolorFigure,
  renderVectorPdfPage,
  svgToEps,
  svgToPdf,
  validateExportColorMode,
  VectorExportError,
  type ColorMode,
  type PdfPageFragment,
} from "../lib/vector-export";
import { DEFAULT_FIGURE_SIZE, validateFigureSize } from "../lib/figure";
import {
  buildOfficeDocumentMulti,
  officeDisplayToColorMode,
  officeExtension,
  officeLinkedNames,
  parseOfficeDisplay,
  parseOfficeInsert,
  pngSize,
  type OfficeDisplay,
  type OfficeEmbeddedFile,
  type OfficeImage,
  type OfficeInsert,
  type OfficeTarget,
} from "../lib/office-export";
import { isMacOs } from "../lib/channel";
import { dialogGate } from "../lib/dialog-gate";
import JSZip from "jszip";
import { writePzfx } from "../lib/pzfx-write";
import pkg from "../../package.json" with { type: "json" };
const appVersion = pkg.version;
import { planExportAll, sanitizeExportAllStem, type ExportAllItem, type ExportAllKind } from "../lib/export-all";
import { parentDir } from "../lib/paths";
import { serializeProjectFile } from "../lib/project-file";
import {
  inspectOfficeDocument,
  updateOfficeDocumentGraphs,
  type OfficeGraphUpdate,
} from "../lib/office-relink";
import { argsOf, jobErr } from "./mcp-job-helpers";
export { sanitizeFileStem } from "../lib/paths";
import { missingNodeJobMessage, missingNodeMessage } from "../lib/missing-node";
import {
  DEFAULT_GRAPH_OPTIONS,
  GRAPH_LIMITS,
  type ProjectNode,
  type ProjectScript,
  type Resolution,
  type SavedLayout,
  type TableData,
  type TableFolder,
} from "./types";
import {
  copyPngToClipboard,
  copyTableToClipboard,
  readDataBytes as nativeReadDataBytes,
  readPreflightBytes as nativeReadPreflightBytes,
  createExportDir,
  ensureSaveExtension,
  handoffPngsToKeynote,
  writeFile as nativeWriteFile,
  type McpJob,
} from "../native";
import { loadDecimalSeparator, type DecimalSeparator } from "../lib/decimal-format";
import { recordExport } from "../lib/telemetry-usage";
import { parseCell } from "../lib/numeric";
import { COPY_CELL_LIMIT, rangeCellCount, toHTMLTable, toTSV } from "../views/tables/table-data";

/** The project as an export job sees it: the store state, nothing more. */
export interface ExportJobState {
  nodes: Record<string, ProjectNode>;
  rootOrder: string[];
  childOrder: Record<string, string[]>;
  activeNodeId: string | null;
  /** The project file's path (seq 725: resolves linked figure images). */
  filePath?: string | null;
  /** Full-payload fields (sweep 175 C5): the embedded snapshot must
   *  carry them or a relink overwrites the embedded project with a
   *  lossy copy. Optional: hand-built harness states may omit them. */
  projectName?: string;
  scripts?: ProjectScript[];
  savedLayouts?: SavedLayout[];
  tableFolders?: TableFolder[];
  fileUnknowns?: Record<string, unknown>;
  projectUnknowns?: Record<string, unknown>;
}

/** The native IO an export job needs, injectable so the node test harness
 *  can drive the table-data jobs without a webview (defaults: the real
 *  `write_file` call). The graph/figure renders need a DOM, so only the
 *  table jobs run in node. */
export interface ExportIo {
  writeFile: (path: string, data: string | Uint8Array) => Promise<unknown>;
  /** A .docx/.pptx document's bytes, for inspect/relink. Optional: a
   *  harness stubbing only writes need not model reads. */
  readFileBytes?: (path: string) => Promise<Uint8Array>;
  /** A .pdf/.eps/.tiff export's bytes, for print preflight (sweep
   *  176 D2). Optional: a harness stubbing `readFileBytes` alone
   *  still drives preflight through the fallback. */
  readPreflightBytes?: (path: string) => Promise<Uint8Array>;
  /** Create the batch folder (and parents) before writing into it. The
   *  dialogs default to a `<project-stem> Exports` folder that may not
   *  exist yet, and `write_file` does not create parents — without this
   *  the first bulk export into the default folder failed every write
   *  (sweep 139). Optional: a harness stubbing `writeFile` need not
   *  model directories. */
  ensureDir?: (folder: string) => Promise<unknown>;
}

export const defaultExportIo: ExportIo = { writeFile: nativeWriteFile, ensureDir: createExportDir, readFileBytes: nativeReadDataBytes, readPreflightBytes: nativeReadPreflightBytes };

/** A batch folder as the runners use it: trimmed, trailing slashes gone —
 *  but a folder that is only slashes is the filesystem root the user
 *  explicitly named, not an empty folder (sweep 139: "/" used to trim
 *  to "" and be refused as missing). An actually empty folder is still
 *  refused, so no caller writes a batch to the root by omission. */
function exportBatchFolder(raw: string, label: string): string {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error(`${label} needs a folder to write into.`);
  return trimmed.replace(/\/+$/, "") || "/";
}

/** `folder` + a file name, without doubling the separator at a root
 *  ("/", "C:\\") or a trailing-backslash Windows folder. */
function joinExportPath(folder: string, name: string): string {
  return /[/\\]$/.test(folder) ? `${folder}${name}` : `${folder}/${name}`;
}

/** Create the batch folder before the first write (see `ExportIo.ensureDir`). */
async function ensureExportFolder(io: ExportIo, folder: string): Promise<void> {
  if (!io.ensureDir) return;
  try {
    await io.ensureDir(folder);
  } catch (err) {
    throw new Error(
      `Couldn't create the export folder “${folder}”: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

/** The system clipboard as a PNG writer: the native pasteboard write
 *  (`copyPngToClipboard` in src/native.ts — temp PNG + osascript as
 *  PNGf, macOS only). NOT the webview's `navigator.clipboard.write`:
 *  that refuses without a user gesture (NotAllowedError), and the MCP
 *  path has no gesture — the first implementation used it and the copy
 *  failed headless. Injectable so the node harness can drive the copy
 *  job without a webview. Clipboard images must be raster: always PNG.
 *
 *  `writeTable` is the table form (seq 430, Prism E3.5): the TSV text
 *  plus the HTML-table form, on one pasteboard item
 *  (`copyTableToClipboard` in src/native.ts — temp TSV + HTML files +
 *  osascript, macOS only). Word and Excel paste the HTML form as a
 *  real table; plain-text consumers take the TSV. */
export interface ClipboardIo {
  writePng: (bytes: Uint8Array) => Promise<void>;
  writeTable: (tsv: string, html: string) => Promise<void>;
}

export const defaultClipboardIo: ClipboardIo = {
  writePng: (bytes) => copyPngToClipboard(bytes),
  writeTable: (tsv, html) => copyTableToClipboard(tsv, html),
};

/** What an export job needs from the app. */
export interface ExportJobDeps {
  getState: () => ExportJobState;
  io?: ExportIo;
  /** Run an analysis for an overlay (default: the real `runAnalysis`, via
   *  `buildGraphFigure`). A harness injects a stub; the table-data jobs
   *  never call it. */
  run?: AnalysisRunner;
  /** How one batch item renders (seq 179). Omitted: the real offscreen
   *  renderers below. Injectable so the node test harness can drive the
   *  batch without a webview, exactly like `io` for the table jobs. */
  render?: ExportAllRenderer;
  /** How one batch item renders as one page of a combined PDF (seq 600).
   *  Omitted: the real page renderers below. Injectable for the same
   *  harness reason as `render`. */
  pageRender?: ExportAllPageRenderer;
  /** Write a PNG to the system clipboard (seq 296; default: the real
   *  `navigator.clipboard` write). A harness driving the copy job in
   *  node injects a stub here. */
  clipboard?: ClipboardIo;
  /** How the copy job renders (seq 296). Omitted: the real offscreen
   *  renderers below. Injectable so the node test harness can drive the
   *  copy job without a webview, exactly like `render` for the batch. */
  copyRender?: CopyGraphImageRenderer;
}

/** An overlay report as the tool returns it: which overlays drew, and
 *  which didn't (with why). */
export function overlayReport(overlays: GraphOverlayStatus[]): {
  overlays_applied: string[];
  overlays_missing: { overlay: string; status: string; detail?: string }[];
} {
  return {
    overlays_applied: overlays.filter((o) => o.status === "applied").map((o) => o.overlay),
    overlays_missing: overlays
      .filter((o) => o.status !== "applied")
      .map((o) => ({ overlay: o.overlay, status: o.status, ...(o.detail ? { detail: o.detail } : {}) })),
  };
}

/** One batch item drawn: the image bytes, its pixel size, and the
 *  figure export's `missing` count when the item is a figure. */
export interface ExportAllRenderOut {
  bytes: Uint8Array;
  widthPx: number;
  heightPx: number;
  capped?: boolean;
  reason?: string;
  missing?: number;
}

/** Draw one batch item (a graph, or a whole figure) as image bytes. `run`
 *  is the analysis runner the overlays reuse (the dispatcher's, so a batch
 *  reuses the runs the view already made); `rootOrder` is the project root
 *  order, for the info sheets the build resolves. */
export type ExportAllRenderer = (
  item: ExportAllItem,
  format: ExportFormat,
  dpi: Resolution,
  nodes: Record<string, ProjectNode>,
  run?: AnalysisRunner,
  rootOrder?: string[],
) => Promise<ExportAllRenderOut>;

/** One batch item as one page of a combined PDF (seq 600): its page
 *  fragment, plus whether it drew as vectors. */
export interface ExportAllPageOut {
  fragment: PdfPageFragment;
  vector: boolean;
  widthPx: number;
  heightPx: number;
  capped?: boolean;
  reason?: string;
  missing?: number;
}

/** Draw one batch item as one PDF page. Same `run` / `rootOrder` meaning
 *  as `ExportAllRenderer`. There is no format: a combined batch is PDF
 *  only (the plan enforces it), so every page is a PDF page. */
export type ExportAllPageRenderer = (
  item: ExportAllItem,
  dpi: Resolution,
  nodes: Record<string, ProjectNode>,
  run?: AnalysisRunner,
  rootOrder?: string[],
) => Promise<ExportAllPageOut>;

/** What one export job reports: the tool's output. */
export interface ExportJobOutcome {
  result: Record<string, unknown>;
}

function reqStr(job: McpJob, args: Record<string, unknown>, name: string): string {
  const value = args[name];
  if (typeof value !== "string" || !value) throw jobErr(job, `needs ${name} to be a non-empty string.`);
  return value;
}

function optStr(job: McpJob, args: Record<string, unknown>, name: string): string | undefined {
  const value = args[name];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw jobErr(job, `needs ${name} to be a string.`);
  return value;
}

function optNum(job: McpJob, args: Record<string, unknown>, name: string): number | undefined {
  const value = args[name];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw jobErr(job, `needs ${name} to be a number.`);
  }
  return value;
}

function optBool(job: McpJob, args: Record<string, unknown>, name: string): boolean | undefined {
  const value = args[name];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "boolean") throw jobErr(job, `needs ${name} to be a boolean.`);
  return value;
}

function optStrArray(job: McpJob, args: Record<string, unknown>, name: string): string[] | undefined {
  const value = args[name];
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string")) {
    throw jobErr(job, `needs ${name} to be a list of strings.`);
  }
  return value as string[];
}

/** The file extension for a graph/figure export format. */
export const EXPORT_EXTENSION: Record<ExportFormat, string> = {
  png: "png",
  jpeg: "jpg",
  svg: "svg",
  pdf: "pdf",
  tiff: "tiff",
  eps: "eps",
  bmp: "bmp",
};

/** A node name as a file stem: path separators, Windows-illegal
 *  characters and control characters become `-`, leading/trailing dots
 *  and spaces go, over-long stems are cut. Falls back to `fallback`
 *  when nothing survives. (Rust's default-path builder mirrors this —
 *  keep the two in step.) */
/** A graph node, by id — a missing node, or a node of another kind, is a
 *  plain error. */
function graphNode(job: McpJob, state: ExportJobState, graphId: string): ProjectNode {
  const node = state.nodes[graphId];
  if (!node) throw jobErr(job, `${missingNodeJobMessage("graph", graphId)} Ask titer_list_projects for the ids.`);
  if (node.type !== "graph") {
    throw jobErr(job, `“${graphId}” is not a graph (it is a ${node.type}).`);
  }
  return node;
}

/** A draw size inside the graph limits, or a plain error naming them. */
function checkedSize(width: number, height: number): { width: number; height: number } {
  const { width: wLim, height: hLim } = GRAPH_LIMITS;
  if (width < wLim.min || width > wLim.max || height < hLim.min || height > hLim.max) {
    throw new Error(
      `The graph would be ${width} × ${height} px — graphs export between ${wLim.min}–${wLim.max} px wide and ${hLim.min}–${hLim.max} px tall.`,
    );
  }
  return { width, height };
}

/** The graph's drawn size in 96-DPI px — its saved `GraphOptions`
 *  width/height, exactly as the graph view draws it
 *  (`graph-view.tsx`: `{...DEFAULT_GRAPH_OPTIONS, ...node.graphOptions}`),
 *  overridden by `width_in` / `height_in` (inches → ×96 px; giving only
 *  one derives the other from the saved aspect ratio). Out-of-limits
 *  sizes are a plain error naming the limits. */
export function graphDrawSize(
  graph: ProjectNode,
  widthIn?: number,
  heightIn?: number,
): { width: number; height: number } {
  const saved = { ...DEFAULT_GRAPH_OPTIONS, ...graph.graphOptions };
  if (widthIn !== undefined && !(widthIn > 0)) throw new Error("width_in must be greater than 0.");
  if (heightIn !== undefined && !(heightIn > 0)) throw new Error("height_in must be greater than 0.");
  // A width alone resolves through the dialog's math (`drawSizeAtWidth`):
  // the same width draws the same size from the dialog and from MCP.
  if (widthIn !== undefined && heightIn === undefined) {
    const { width, height } = drawSizeAtWidth({ width: saved.width, height: saved.height }, widthIn);
    return checkedSize(width, height);
  }
  let width = widthIn !== undefined ? Math.round(widthIn * PX_PER_INCH) : saved.width;
  const height = heightIn !== undefined ? Math.round(heightIn * PX_PER_INCH) : saved.height;
  if (heightIn !== undefined && widthIn === undefined) width = Math.round((height * saved.width) / saved.height);
  return checkedSize(width, height);
}

/** The export's pixel size at `dpi`, capped to the largest image Titer
 *  draws (`largestAt`) — the figure export's rule, not the GUI graph
 *  export's refusal (the tool reports the shrink instead). SVG has no
 *  DPI: its size is the 96-DPI layout size, never capped. `draw96` is
 *  the layout size Plotly lays out in (the capped one, when capped). */
export function exportPixelSize(
  size96: { width: number; height: number },
  format: ExportFormat,
  dpi: number,
): { widthPx: number; heightPx: number; capped: boolean; reason?: string; draw96: { width: number; height: number } } {
  // SVG/EPS/vector PDF have no DPI: their size is the 96-DPI layout size,
  // never capped.
  if (format === "svg" || format === "eps" || format === "pdf")
    return { widthPx: size96.width, heightPx: size96.height, capped: false, draw96: size96 };
  const most = largestAt(size96, dpi);
  const capped = most.width < size96.width || most.height < size96.height;
  const widthPx = Math.round((most.width * dpi) / PX_PER_INCH);
  const heightPx = Math.round((most.height * dpi) / PX_PER_INCH);
  return capped
    ? {
        widthPx,
        heightPx,
        capped: true,
        reason: `At ${dpi} DPI, the largest graph Titer exports is ${widthPx} × ${heightPx} px. Choose a lower resolution, or make the graph smaller.`,
        draw96: most,
      }
    : { widthPx, heightPx, capped: false, draw96: size96 };
}

/** The pixel size for a PDF that is drawn as a raster (a WebGL figure past
 *  the vector-size cap, or content the vector converter cannot draw):
 *  the same MCP raster cap as PNG, so a retained 1200 DPI cannot request
 *  a 12000 × 9000 page. A PDF that stays vector keeps the uncapped
 *  `exportPixelSize` "pdf" dimensions above. */
export function pdfRasterExportSize(
  size96: { width: number; height: number },
  dpi: number,
): { widthPx: number; heightPx: number; capped: boolean; reason?: string; draw96: { width: number; height: number } } {
  return exportPixelSize(size96, "png", dpi);
}

const WHITE = { paper_bgcolor: "#ffffff", plot_bgcolor: "#ffffff" };
/** A clear background: the paper and the plot area both transparent. */
const CLEAR = { paper_bgcolor: "rgba(0,0,0,0)", plot_bgcolor: "rgba(0,0,0,0)" };

/** A graph drawn offscreen, handed to `fn` as the Plotly figure — the
 *  offscreen element lives only for the call. `whiteBg` draws the layout
 *  on white (the single-export path sets it for JPEG/BMP only, keeping
 *  the graph's own background otherwise — seq 216 remainder; the
 *  combined-PDF page always draws on white). `transparentBg` draws it
 *  clear instead (seq 216 remainder, round 2: the per-export transparent
 *  background) — it never combines with `whiteBg`. `format` / `dpi`
 *  size the drawing, as the export does. */
async function withDrawnGraphImage<T>(
  graph: ProjectNode,
  nodes: Record<string, ProjectNode>,
  format: ExportFormat,
  dpi: Resolution,
  size96: { width: number; height: number },
  run: AnalysisRunner | undefined,
  colorMode: ColorMode,
  rootOrder: string[] | undefined,
  whiteBg: boolean,
  transparentBg: boolean,
  fn: (
    Plotly: Awaited<ReturnType<typeof loadPlotly>>,
    figure: { data: unknown[]; layout: object },
    draw96: { width: number; height: number },
    dims: { widthPx: number; heightPx: number; capped: boolean; reason?: string },
  ) => Promise<T>,
): Promise<{ value: T; overlays: GraphOverlayStatus[] }> {
  // Busy span (seq 750 round 13): this offscreen MCP/gallery render
  // churned Plotly layer commits with no span registered, so a dialog
  // in any window could present over it. The span covers the react +
  // toImage work below, exactly like the GUI exporter's.
  return dialogGate.withRender("mcp-graph", () =>
    withDrawnGraphImageInner(
      graph,
      nodes,
      format,
      dpi,
      size96,
      run,
      colorMode,
      rootOrder,
      whiteBg,
      transparentBg,
      fn,
    ),
  );
}

async function withDrawnGraphImageInner<T>(
  graph: ProjectNode,
  nodes: Record<string, ProjectNode>,
  format: ExportFormat,
  dpi: Resolution,
  size96: { width: number; height: number },
  run: AnalysisRunner | undefined,
  colorMode: ColorMode,
  rootOrder: string[] | undefined,
  whiteBg: boolean,
  transparentBg: boolean,
  fn: (
    Plotly: Awaited<ReturnType<typeof loadPlotly>>,
    figure: { data: unknown[]; layout: object },
    draw96: { width: number; height: number },
    dims: { widthPx: number; heightPx: number; capped: boolean; reason?: string },
  ) => Promise<T>,
): Promise<{ value: T; overlays: GraphOverlayStatus[] }> {
  const { figure: fig, overlays } = await buildGraphFigure(graph, nodes, { run, rootOrder });
  if (!fig) {
    throw new Error(
      `Graph “${graph.name}” has nothing to draw — its table has no numeric columns, or its graph type is unknown.`,
    );
  }
  const px = exportPixelSize(size96, format, Number(dpi));
  const { draw96, ...dims } = px;
  const el = document.createElement("div");
  el.style.cssText = "position:fixed;left:-10000px;top:0;visibility:hidden;";
  document.body.appendChild(el);
  try {
    const Plotly = await loadPlotly();
    await Plotly.react(el, fig.data, { ...fig.layout, ...draw96 }, { displayModeBar: false, scrollZoom: false, doubleClick: false });
    await revealDrawingsAfterReact(el, Plotly);
    const drawn = el as unknown as { data: unknown[]; layout: object };
    const bgLayout = transparentBg ? { ...drawn.layout, ...CLEAR } : whiteBg ? { ...drawn.layout, ...WHITE } : drawn.layout;
    // The sheet's drawing objects (seq 418) merge into the export layout,
    // as in the GUI export, so headless exports carry them too.
    const layout = withDrawingObjects(bgLayout, await prepareDrawingObjects(graphDrawingObjectsExport(graph)), draw96);
    // The vector-size cap, as in the GUI exporter: past it a vector
    // export refuses loudly naming the count (a PDF over a WebGL figure
    // goes raster instead — the callbacks below see the hybrid traces
    // and draw PNG); a raster format over a WebGL figure draws the
    // hybrid too: WebGL points, every point drawn, with the full error
    // bars restored (`rasterTraces`, sweep 128 #1) and the screen's
    // thinning note stripped. At or under it, unchanged.
    const screenData = withoutSelection(drawn.data);
    const exportedData = vectorTraces(screenData);
    const shapes = exportShapeCount(exportedData);
    const overCap = shapes > VECTOR_EXPORT_SHAPE_CAP;
    const webgl = hasWebglPoints(screenData);
    if (overCap && (format === "svg" || format === "eps"))
      throw new Error(vectorExportTooLarge(shapes, format.toUpperCase()));
    if (overCap && format === "pdf" && !webgl) throw new Error(vectorExportTooLarge(shapes, "PDF"));
    const figure = recolorFigure(
      overCap && webgl
        ? { data: rasterTraces(screenData), layout: withoutDenseNote(layout) }
        : { data: exportedData, layout: withoutDenseNote(layout) },
      colorMode,
    );
    return { value: await fn(Plotly, figure, draw96, dims), overlays };
  } finally {
    // Awaited (seq 750 narrowing): the purge's layer commits must land
    // inside this span, never after it ends and a dialog is granted.
    await loadPlotly()
      .then((Plotly) => Plotly.purge(el))
      .catch(() => {});
    el.remove();
  }
}

/** One graph as one page of a combined PDF (seq 600): the same drawing
 *  the single-PDF path writes — drawn on white, vector when the converter
 *  can draw it, a raster page when it cannot. */
async function renderGraphPage(
  graph: ProjectNode,
  nodes: Record<string, ProjectNode>,
  dpi: Resolution,
  size96: { width: number; height: number },
  run: AnalysisRunner | undefined,
  colorMode: ColorMode,
  rootOrder: string[] | undefined,
): Promise<ExportAllPageOut> {
  const { value } = await withDrawnGraphImage(
    graph,
    nodes,
    "pdf",
    dpi,
    size96,
    run,
    colorMode,
    rootOrder,
    true,
    false,
    async (Plotly, figure, draw96, dims) => {
      // Past the vector-size cap over a WebGL figure the hybrid traces
      // arrive here: raster page directly, as in the single-PDF path.
      if (hasWebglPoints(figure.data)) {
        const { draw96: rasterDraw96, ...rasterDims } = pdfRasterExportSize(draw96, Number(dpi));
        const pngUrl = await Plotly.toImage(figure, { format: "png", ...rasterDraw96, scale: Number(dpi) / PX_PER_INCH });
        const pngBytes = new Uint8Array(await (await (await fetch(pngUrl)).blob()).arrayBuffer());
        return { fragment: renderRasterPdfPage(decodePng(pngBytes), Number(dpi), colorMode), vector: false, ...rasterDims };
      }
      const url = await Plotly.toImage(figure, { format: "svg", ...draw96, scale: 1 });
      const svg = new TextDecoder().decode(new Uint8Array(await (await fetch(url)).arrayBuffer()));
      try {
        return { fragment: renderVectorPdfPage(svg, { colorMode }), vector: true, ...dims };
      } catch (err) {
        if (!(err instanceof VectorExportError)) throw err;
        // Same raster fallback as the single-PDF path: draw it again as
        // PNG and make a raster page of it.
        const { draw96: rasterDraw96, ...rasterDims } = pdfRasterExportSize(draw96, Number(dpi));
        const pngUrl = await Plotly.toImage(figure, { format: "png", ...rasterDraw96, scale: Number(dpi) / PX_PER_INCH });
        const pngBytes = new Uint8Array(await (await (await fetch(pngUrl)).blob()).arrayBuffer());
        return {
          fragment: renderRasterPdfPage(decodePng(pngBytes), Number(dpi), colorMode),
          vector: false,
          ...rasterDims,
        };
      }
    },
  );
  return value;
}

/** One graph as image bytes, drawn offscreen — the GUI's `toImage` path
 *  (`graph-export.ts`) with the mounted element replaced by a detached
 *  div, exactly as the figure export's `panelImage` does. PDF is true
 *  vector (the SVG Plotly draws, converted); when the drawing has
 *  content the converter cannot draw it falls back to the raster PDF
 *  and reports `vector: false`. EPS is true vector, no fallback. BMP is
 *  the PNG re-encoded. Grayscale is drawn gray (the figure is walked
 *  before Plotly draws); CMYK is applied at emit time. The figure
 *  is the shared `buildGraphFigure`, so the graph's overlays draw too. */
export async function renderGraphImage(
  graph: ProjectNode,
  nodes: Record<string, ProjectNode>,
  format: ExportFormat,
  dpi: Resolution,
  size96: { width: number; height: number },
  run?: AnalysisRunner,
  colorMode: ColorMode = "color",
  // The project root order, for the info sheets the build resolves (the
  // node ids otherwise, as the panel builder always did) — forwarded by
  // the export jobs, which have the state. Without it a figure's info
  // constants resolve in node order, not the project's.
  rootOrder?: string[],
  /** A clear background for this export only (seq 216 remainder, round
   *  2) — the dialog's Transparent background, and the MCP
   *  `transparent_background` arg. */
  transparentBackground = false,
): Promise<{
  bytes: Uint8Array;
  widthPx: number;
  heightPx: number;
  capped: boolean;
  reason?: string;
  overlays: GraphOverlayStatus[];
  vector: boolean;
}> {
  // EPS/PDF are drawn as SVG (Plotly has no EPS/PDF output); TIFF/BMP
  // are built from the PNG Plotly draws (it has no TIFF/BMP output).
  // JPEG and BMP are drawn on white; every other format keeps the
  // graph's own background (seq 216 remainder) — unless
  // `transparentBackground` asks for a clear one for this export only.
  const whiteBg = format === "jpeg" || format === "bmp";
  const { value, overlays } = await withDrawnGraphImage(
    graph,
    nodes,
    format,
    dpi,
    size96,
    run,
    colorMode,
    rootOrder,
    whiteBg,
    transparentBackground,
    async (Plotly, figure, draw96, dims) => {
      // A PDF past the vector-size cap over a WebGL figure arrives as the
      // hybrid traces: draw it raster directly (vector:false says so),
      // never through the minutes-long SVG build.
      if (format === "pdf" && hasWebglPoints(figure.data)) {
        const { draw96: rasterDraw96, ...rasterDims } = pdfRasterExportSize(draw96, Number(dpi));
        const pngUrl = await Plotly.toImage(figure, { format: "png", ...rasterDraw96, scale: Number(dpi) / PX_PER_INCH });
        const pngBytes = new Uint8Array(await (await (await fetch(pngUrl)).blob()).arrayBuffer());
        return { bytes: pdfEncode(decodePng(pngBytes), Number(dpi), colorMode, transparentBackground), ...rasterDims, vector: false };
      }
      const drawnFormat = format === "eps" || format === "pdf" ? "svg" : format === "tiff" || format === "bmp" ? "png" : format;
      const vector = format === "svg" || format === "eps" || format === "pdf";
      const scale = vector ? 1 : Number(dpi) / PX_PER_INCH;
      const url = await Plotly.toImage(figure, { format: drawnFormat, ...draw96, scale });
      const image = await (await fetch(url)).blob();
      if (format === "svg") {
        // Plotly draws fresh random ids per render, and its root-tag
        // attribute order flips run to run — normalize both in the exporter
        // so the same graph exported twice is byte-identical
        // (normalizePlotlySvg). Raster bytes carry no ids.
        return { bytes: new TextEncoder().encode(svgStamped(normalizePlotlySvg(await image.text()))), ...dims, vector: true };
      }
      // The blob's body reads once: take the bytes, derive the SVG text
      // (vector formats) and the PNG (raster formats) from them. The
      // vector formats decode this same SVG text — normalize it once here
      // so EPS/PDF inherit the SVG determinism above.
      const bytes = new Uint8Array(await image.arrayBuffer());
      const svgText = drawnFormat === "svg" ? normalizePlotlySvg(new TextDecoder().decode(bytes)) : "";
      if (format === "eps") {
        return { bytes: svgToEps(svgText, { colorMode, transparentBackground }), ...dims, vector: true };
      }
      if (format === "pdf") {
        try {
          return { bytes: svgToPdf(svgText, { colorMode, transparentBackground }), ...dims, vector: true };
        } catch (err) {
          if (!(err instanceof VectorExportError)) throw err;
          // The drawing has raster/gradient content: draw it again as PNG
          // and encode the raster PDF, not a vector file that silently
          // dropped it.
          const { draw96: rasterDraw96, ...rasterDims } = pdfRasterExportSize(draw96, Number(dpi));
          const pngUrl = await Plotly.toImage(figure, { format: "png", ...rasterDraw96, scale: Number(dpi) / PX_PER_INCH });
          const pngBytes = new Uint8Array(await (await (await fetch(pngUrl)).blob()).arrayBuffer());
          return { bytes: pdfEncode(decodePng(pngBytes), Number(dpi), colorMode, transparentBackground), ...rasterDims, vector: false };
        }
      }
      if (format === "bmp") return { bytes: bmpEncode(decodePng(bytes), Number(dpi)), ...dims, vector: false };
      if (format === "tiff") return { bytes: tiffEncode(decodePng(bytes), Number(dpi), colorMode, "24bit", transparentBackground), ...dims, vector: false };
      const bytesStamped = await stamped(bytes, format as "png" | "jpeg", Number(dpi)).arrayBuffer();
      return { bytes: new Uint8Array(bytesStamped), ...dims, vector: false };
    },
  );
  return { ...value, overlays };
}

/** `export-graph`: render one graph offscreen and write the file. The
 *  path is resolved by Rust (the tool's default-path rule) and arrives
 *  here; the extension is ensured defensively. */
export async function executeExportGraph(job: McpJob, deps: ExportJobDeps): Promise<ExportJobOutcome> {
  const args = argsOf(job);
  const graphId = reqStr(job, args, "graph_id");
  const { format, dpi, colorMode } = exportFormatDpi(job, args);
  const transparentBackground = exportTransparentBackground(job, args, format);
  const path = reqStr(job, args, "path");
  const widthIn = optNum(job, args, "width_in");
  const heightIn = optNum(job, args, "height_in");
  const state = deps.getState();
  const graph = graphNode(job, state, graphId);
  const size96 = graphDrawSize(graph, widthIn, heightIn);
  const out = await renderGraphImage(graph, state.nodes, format, dpi, size96, deps.run, colorMode, state.rootOrder, transparentBackground);
  const ext = EXPORT_EXTENSION[format];
  const io = deps.io ?? defaultExportIo;
  await io.writeFile(ensureSaveExtension(path, ext), out.bytes);
  const result: Record<string, unknown> = {
    project_id: job.project_id,
    graph_id: graphId,
    format,
    dpi,
    color_mode: colorMode,
    transparent_background: transparentBackground,
    vector: out.vector,
    path,
    width_px: out.widthPx,
    height_px: out.heightPx,
    capped: out.capped,
    ...overlayReport(out.overlays),
  };
  if (out.reason) result.reason = out.reason;
  return { result };
}

/** A figure node, by id — a missing node, or a node of another kind, is
 *  a plain error. */
function figureNode(job: McpJob, state: ExportJobState, figureId: string): ProjectNode {
  const node = state.nodes[figureId];
  if (!node) throw jobErr(job, `${missingNodeJobMessage("figure", figureId)} Ask titer_list_projects for the ids.`);
  if (node.type !== "figure") {
    throw jobErr(job, `“${figureId}” is not a figure (it is a ${node.type}).`);
  }
  return node;
}

/** A table node, by id — a missing node, or a node of another kind, is a
 *  plain error. */
function tableNode(job: McpJob, state: ExportJobState, tableId: string): ProjectNode {
  const node = state.nodes[tableId];
  if (!node) throw jobErr(job, `${missingNodeJobMessage("table", tableId)} Ask titer_list_tables for the ids.`);
  if (node.type !== "table") {
    throw jobErr(job, `“${tableId}” is not a table (it is a ${node.type}).`);
  }
  return node;
}

/** `format` / `dpi` / `color_mode` args, validated the same way for graph
 *  and figure exports (Rust validates them too; the dispatcher is the
 *  authority). CMYK exists only for EPS, PDF and TIFF — the other
 *  formats have no CMYK form. `preset` picks a format + resolution
 *  together ("publication" = TIFF at 300 DPI); an explicit `format` /
 *  `dpi` wins over the preset. */
export function exportFormatDpi(
  job: McpJob,
  args: Record<string, unknown>,
): { format: ExportFormat; dpi: Resolution; colorMode: ColorMode } {
  const presetRaw = optStr(job, args, "preset");
  const preset = presetRaw === undefined ? null : exportPreset(presetRaw);
  if (presetRaw !== undefined && !preset) {
    throw jobErr(job, `has no export preset “${presetRaw}” — the presets are ${EXPORT_PRESETS.map((p) => p.value).join(", ")}.`);
  }
  const formatRaw = optStr(job, args, "format") ?? preset?.format ?? reqStr(job, args, "format");
  if (!EXPORT_FORMATS.some((f) => f.value === formatRaw)) {
    throw jobErr(job, `has no export format “${formatRaw}” — the formats are ${EXPORT_FORMATS.map((f) => f.value).join(", ")}.`);
  }
  const dpiRaw = optStr(job, args, "dpi") ?? preset?.dpi ?? "300";
  if (!(RESOLUTIONS as readonly string[]).includes(dpiRaw)) {
    throw jobErr(job, `has no resolution “${dpiRaw}” — the resolutions are ${RESOLUTIONS.join(", ")} DPI.`);
  }
  const colorModeRaw = optStr(job, args, "color_mode") ?? "color";
  if (
    colorModeRaw !== "color" &&
    colorModeRaw !== "grayscale" &&
    colorModeRaw !== "cmyk" &&
    colorModeRaw !== "monochrome"
  ) {
    throw jobErr(
      job,
      `has no colour mode “${colorModeRaw}” — the colour modes are color, grayscale, cmyk, monochrome.`,
    );
  }
  try {
    validateExportColorMode(formatRaw, colorModeRaw as ColorMode);
  } catch (err) {
    throw jobErr(job, (err as Error).message);
  }
  return { format: formatRaw as ExportFormat, dpi: dpiRaw as Resolution, colorMode: colorModeRaw as ColorMode };
}

/** `transparent_background` for `export-graph` (seq 216 remainder,
 *  round 2): a clear background for this export only, as the dialog
 *  offers for EPS/PDF/TIFF — the graph's own background is untouched.
 *  JPEG/BMP have no transparency, so the arg is refused there instead
 *  of silently drawing white. */
export function exportTransparentBackground(
  job: McpJob,
  args: Record<string, unknown>,
  format: ExportFormat,
): boolean {
  const raw = optBool(job, args, "transparent_background");
  if (!raw) return false;
  if (format === "jpeg" || format === "bmp")
    throw jobErr(
      job,
      `transparent_background has no meaning for ${format} — ${format} has no transparency. Choose eps, pdf, tiff, png or svg.`,
    );
  return true;
}

/** `export-figure`: render one figure offscreen and write the file —
 *  the figure export's own `renderFigureRaster` / `renderFigureSvg`,
 *  which already render each panel offscreen, so no new render path is
 *  needed here. `missing` counts panels whose graph could not be drawn
 *  (reported, not hidden); a figure with no panels is a plain error.
 *  `width_in` / `height_in` override the figure's size (one derives the
 *  other from the saved aspect ratio). PDF is true vector (the composed
 *  SVG, converted); when a panel has content the converter cannot draw
 *  it falls back to the raster PDF and reports `vector: false`. */
export async function executeExportFigure(job: McpJob, deps: ExportJobDeps): Promise<ExportJobOutcome> {
  const args = argsOf(job);
  const figureId = reqStr(job, args, "figure_id");
  const { format, dpi, colorMode } = exportFormatDpi(job, args);
  const path = reqStr(job, args, "path");
  const widthIn = optNum(job, args, "width_in");
  const heightIn = optNum(job, args, "height_in");
  const state = deps.getState();
  const figure = figureNode(job, state, figureId);
  if (!figure.panels?.length) {
    throw jobErr(job, `cannot export figure “${figure.name}” — add a panel first.`);
  }
  const savedSize = figure.figureSize ?? DEFAULT_FIGURE_SIZE;
  const override = { widthIn: widthIn ?? savedSize.widthIn, heightIn: heightIn ?? savedSize.heightIn };
  if (widthIn !== undefined && heightIn === undefined)
    override.heightIn = (widthIn * savedSize.heightIn) / savedSize.widthIn;
  if (heightIn !== undefined && widthIn === undefined)
    override.widthIn = (heightIn * savedSize.widthIn) / savedSize.heightIn;
  const checked = validateFigureSize(override);
  if (!checked.size) throw jobErr(job, checked.reason ?? "has a figure size outside the limits.");
  const sized = { ...figure, figureSize: checked.size };
  const ext = EXPORT_EXTENSION[format];
  let bytes: Uint8Array;
  let widthPx: number;
  let heightPx: number;
  let missing: number;
  let capped = false;
  let reason: string | undefined;
  let overlays: GraphOverlayStatus[] = [];
  let vector = false;
  if (format === "svg") {
    const out = await renderFigureSvg(sized, state.nodes, dpi, colorMode, {
      run: deps.run,
      rootOrder: state.rootOrder,
      projectPath: state.filePath,
    });
    bytes = new TextEncoder().encode(out.svg);
    widthPx = out.width;
    heightPx = out.height;
    missing = out.missing;
    overlays = out.overlays;
    vector = true;
  } else if (format === "eps") {
    const out = await renderFigureSvg(sized, state.nodes, dpi, colorMode, {
      run: deps.run,
      rootOrder: state.rootOrder,
      projectPath: state.filePath,
    });
    bytes = svgToEps(out.svg, { colorMode });
    widthPx = out.width;
    heightPx = out.height;
    missing = out.missing;
    overlays = out.overlays;
    vector = true;
  } else if (format === "pdf") {
    const svgOut = await renderFigureSvg(sized, state.nodes, dpi, colorMode, {
      run: deps.run,
      rootOrder: state.rootOrder,
      projectPath: state.filePath,
    });
    missing = svgOut.missing;
    widthPx = svgOut.width;
    heightPx = svgOut.height;
    overlays = svgOut.overlays;
    try {
      bytes = svgToPdf(svgOut.svg, { colorMode });
      vector = true;
    } catch (err) {
      if (!(err instanceof VectorExportError)) throw err;
      const out = await renderFigureRaster(sized, state.nodes, "pdf", dpi, colorMode, {
        run: deps.run,
        rootOrder: state.rootOrder,
      projectPath: state.filePath,
      });
      bytes = new Uint8Array(await out.blob.arrayBuffer());
      widthPx = out.width;
      heightPx = out.height;
      missing = out.missing;
      capped = out.capped;
      reason = out.reason;
      overlays = out.overlays;
    }
  } else {
    const out = await renderFigureRaster(sized, state.nodes, format, dpi, colorMode, {
      run: deps.run,
      rootOrder: state.rootOrder,
      projectPath: state.filePath,
    });
    bytes = new Uint8Array(await out.blob.arrayBuffer());
    widthPx = out.width;
    heightPx = out.height;
    missing = out.missing;
    capped = out.capped;
    reason = out.reason;
    overlays = out.overlays;
  }
  const io = deps.io ?? defaultExportIo;
  await io.writeFile(ensureSaveExtension(path, ext), bytes);
  const result: Record<string, unknown> = {
    project_id: job.project_id,
    figure_id: figureId,
    format,
    dpi,
    color_mode: colorMode,
    vector,
    path,
    width_px: widthPx,
    height_px: heightPx,
    missing,
    capped,
    ...overlayReport(overlays),
  };
  if (reason) result.reason = reason;
  return { result };
}

/** What one export-all batch reports, per item: written, skipped, or
 *  failed — a failed render never stops the rest of the batch. */
export interface ExportAllBatchOutcome {
  folder: string;
  format: ExportFormat;
  dpi: Resolution;
  exported: {
    id: string;
    kind: ExportAllKind;
    name: string;
    path: string;
    width_px: number;
    height_px: number;
    capped?: boolean;
    reason?: string;
    missing?: number;
  }[];
  skipped: { id: string; kind: ExportAllKind; name: string; reason: string }[];
  failed: { id: string; kind: ExportAllKind; name: string; error: string }[];
  exported_count: number;
  skipped_count: number;
  failed_count: number;
  /** Seq 600 — the one multipage file, when the batch wrote one file
   *  instead of one per sheet. */
  combined_path?: string;
}

export interface RunExportAllOptions {
  folder: string;
  format: ExportFormat;
  dpi: Resolution;
  includeGraphs?: boolean;
  includeFigures?: boolean;
  graphIds?: string[];
  figureIds?: string[];
  /** Seq 600 — one multipage PDF instead of one file per sheet (PDF
   *  only; `planExportAll` enforces that). */
  singleFile?: boolean;
  /** The single file's name (default "combined.pdf"). */
  combinedFileName?: string;
}

/** The real batch renderer: a graph through the headless graph render,
 *  a figure through its own raster/SVG render — the same paths the
 *  single-item tools use, so a batch file matches its one-at-a-time file.
 *  `run` and `rootOrder` forward into both, so a batch overlay reuses the
 *  view's runs and the info sheets resolve in project order (Round 2
 *  Issue 50: the batch used to render with neither). */
async function defaultExportAllRender(
  item: ExportAllItem,
  format: ExportFormat,
  dpi: Resolution,
  nodes: Record<string, ProjectNode>,
  run?: AnalysisRunner,
  rootOrder?: string[],
): Promise<ExportAllRenderOut> {
  if (item.kind === "graph") {
    const graph = nodes[item.id]!;
    const size96 = graphDrawSize(graph);
    const out = await renderGraphImage(graph, nodes, format, dpi, size96, run, undefined, rootOrder);
    return { bytes: out.bytes, widthPx: out.widthPx, heightPx: out.heightPx, capped: out.capped, reason: out.reason };
  }
  const figure = nodes[item.id]!;
  const figureOpts = { run, rootOrder };
  if (format === "svg") {
    const out = await renderFigureSvg(figure, nodes, dpi, "color", figureOpts);
    return {
      bytes: new TextEncoder().encode(out.svg),
      widthPx: out.width,
      heightPx: out.height,
      missing: out.missing,
    };
  }
  if (format === "eps") {
    // EPS is SVG converted, as the single-item export does — the raster
    // renderer takes no eps.
    const out = await renderFigureSvg(figure, nodes, dpi, "color", figureOpts);
    return {
      bytes: svgToEps(out.svg),
      widthPx: out.width,
      heightPx: out.height,
      missing: out.missing,
    };
  }
  if (format === "pdf") {
    // PDF is true vector (the composed SVG, converted), with a raster
    // fallback when a panel has content the converter cannot draw.
    const svgOut = await renderFigureSvg(figure, nodes, dpi, "color", figureOpts);
    try {
      return {
        bytes: svgToPdf(svgOut.svg),
        widthPx: svgOut.width,
        heightPx: svgOut.height,
        missing: svgOut.missing,
      };
    } catch (err) {
      if (!(err instanceof VectorExportError)) throw err;
      const out = await renderFigureRaster(figure, nodes, "pdf", dpi, "color", figureOpts);
      return {
        bytes: new Uint8Array(await out.blob.arrayBuffer()),
        widthPx: out.width,
        heightPx: out.height,
        capped: out.capped,
        reason: out.reason,
        missing: out.missing,
      };
    }
  }
  const out = await renderFigureRaster(figure, nodes, format, dpi, "color", figureOpts);
  return {
    bytes: new Uint8Array(await out.blob.arrayBuffer()),
    widthPx: out.width,
    heightPx: out.height,
    capped: out.capped,
    reason: out.reason,
    missing: out.missing,
  };
}

/** One batch item as one page of a combined PDF (seq 600): a graph
 *  through the headless graph render, a figure through its SVG render —
 *  the same paths the single-item tools use, so a combined page matches
 *  its one-at-a-time file. A sheet whose drawing the converter cannot
 *  draw becomes a raster page, never a dropped drawing. */
async function defaultExportAllPage(
  item: ExportAllItem,
  dpi: Resolution,
  nodes: Record<string, ProjectNode>,
  run?: AnalysisRunner,
  rootOrder?: string[],
): Promise<ExportAllPageOut> {
  if (item.kind === "graph") {
    const graph = nodes[item.id]!;
    const size96 = graphDrawSize(graph);
    return renderGraphPage(graph, nodes, dpi, size96, run, "color", rootOrder);
  }
  const figure = nodes[item.id]!;
  const figureOpts = { run, rootOrder };
  const svgOut = await renderFigureSvg(figure, nodes, dpi, "color", figureOpts);
  try {
    return {
      fragment: renderVectorPdfPage(svgOut.svg, { colorMode: "color" }),
      vector: true,
      widthPx: svgOut.width,
      heightPx: svgOut.height,
      missing: svgOut.missing,
    };
  } catch (err) {
    if (!(err instanceof VectorExportError)) throw err;
    const out = await renderFigureRaster(figure, nodes, "png", dpi, "color", figureOpts);
    return {
      fragment: renderRasterPdfPage(decodePng(new Uint8Array(await out.blob.arrayBuffer())), Number(dpi), "color"),
      vector: false,
      widthPx: out.width,
      heightPx: out.height,
      capped: out.capped,
      reason: out.reason,
      missing: out.missing,
    };
  }
}

/** Run an export-all batch: plan the files, render and write each one
 *  into `folder`, and report per item. One bad render is recorded in
 *  `failed` and the batch goes on — the point of the batch is that the
 *  user gets the rest. Shared by the MCP tool and the File-menu dialog. */
export async function runExportAllBatch(
  state: ExportJobState,
  options: RunExportAllOptions,
  deps: Pick<ExportJobDeps, "io" | "render" | "pageRender" | "run">,
): Promise<ExportAllBatchOutcome> {
  const folder = exportBatchFolder(options.folder, "Export-all");
  const plan = planExportAll(state, options);
  const io = deps.io ?? defaultExportIo;
  await ensureExportFolder(io, folder);
  const outcome: ExportAllBatchOutcome = {
    folder,
    format: plan.format,
    dpi: plan.dpi,
    exported: [],
    skipped: plan.skipped,
    failed: [],
    exported_count: 0,
    skipped_count: plan.skipped.length,
    failed_count: 0,
  };
  if (plan.singleFile) {
    // One multipage PDF (seq 600): every sheet becomes one page, in
    // order, of a single file. A failed render is recorded per item
    // and the batch goes on — the file just has fewer pages. When
    // nothing rendered at all there is no file to write.
    const pageRender = deps.pageRender ?? defaultExportAllPage;
    const combinedPath = joinExportPath(folder, plan.combinedFileName!);
    const fragments: PdfPageFragment[] = [];
    for (const item of plan.items) {
      try {
        const page = await pageRender(item, plan.dpi, state.nodes, deps.run, state.rootOrder);
        fragments.push(page.fragment);
        const entry: ExportAllBatchOutcome["exported"][number] = {
          id: item.id,
          kind: item.kind,
          name: item.name,
          path: combinedPath,
          width_px: page.widthPx,
          height_px: page.heightPx,
        };
        if (page.capped) entry.capped = true;
        if (page.reason) entry.reason = page.reason;
        if (page.missing) entry.missing = page.missing;
        outcome.exported.push(entry);
      } catch (err) {
        outcome.failed.push({
          id: item.id,
          kind: item.kind,
          name: item.name,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    if (fragments.length) {
      try {
        await io.writeFile(combinedPath, assemblePdf(fragments));
        outcome.combined_path = combinedPath;
      } catch (err) {
        // The one file did not land: every rendered page failed with it,
        // listed per item like a failed render (sweep 139 — this used to
        // throw the whole outcome away after counting the pages).
        const error = err instanceof Error ? err.message : String(err);
        for (const entry of outcome.exported)
          outcome.failed.push({ id: entry.id, kind: entry.kind, name: entry.name, error });
        outcome.exported = [];
      }
    }
    outcome.exported_count = outcome.exported.length;
    outcome.failed_count = outcome.failed.length;
    return outcome;
  }
  const render = deps.render ?? defaultExportAllRender;
  for (const item of plan.items) {
    try {
      const out = await render(item, plan.format, plan.dpi, state.nodes, deps.run, state.rootOrder);
      const path = joinExportPath(folder, item.fileName);
      await io.writeFile(path, out.bytes);
      const entry: ExportAllBatchOutcome["exported"][number] = {
        id: item.id,
        kind: item.kind,
        name: item.name,
        path,
        width_px: out.widthPx,
        height_px: out.heightPx,
      };
      if (out.capped) entry.capped = true;
      if (out.reason) entry.reason = out.reason;
      if (out.missing) entry.missing = out.missing;
      outcome.exported.push(entry);
    } catch (err) {
      outcome.failed.push({
        id: item.id,
        kind: item.kind,
        name: item.name,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  outcome.exported_count = outcome.exported.length;
  outcome.failed_count = outcome.failed.length;
  return outcome;
}

/** `export-all-graphs`: every graph and figure in the project, one file
 *  each, into `folder` (resolved by Rust when omitted) — or one multipage
 *  PDF there when `single_file` is set (seq 600). The plan throws when
 *  there is nothing to export; a render failure is reported per item in
 *  `failed`, never thrown, so the batch finishes. */
export async function executeExportAllGraphs(job: McpJob, deps: ExportJobDeps): Promise<ExportJobOutcome> {
  const args = argsOf(job);
  const folder = reqStr(job, args, "folder");
  const { format, dpi } = exportFormatDpi(job, args);
  const state = deps.getState();
  const out = await runExportAllBatch(
    state,
    {
      folder,
      format,
      dpi,
      includeGraphs: optBool(job, args, "include_graphs"),
      includeFigures: optBool(job, args, "include_figures"),
      graphIds: optStrArray(job, args, "graph_ids"),
      figureIds: optStrArray(job, args, "figure_ids"),
      singleFile: optBool(job, args, "single_file"),
    },
    deps,
  );
  return { result: { project_id: job.project_id, ...out } };
}

/** The source data behind the graphs, as embedded files for an
 *  `insert` `"embed"` send (seq 217): each graph's table — and each
 *  figure panel's graph's table — as CSV, one file per table, named
 *  after the table. A table shared by several graphs is embedded once;
 *  two tables with the same name get `-2`, `-3`, … so no table's data
 *  is silently dropped. */
export function officeEmbedData(
  state: ExportJobState,
  graphIds: string[],
  figureIds: string[],
): OfficeEmbeddedFile[] {
  const files: OfficeEmbeddedFile[] = [];
  const seenTables = new Set<string>();
  const usedNames = new Set<string>();
  const takeTable = (tableId: string | null | undefined) => {
    if (!tableId || seenTables.has(tableId)) return;
    const table = state.nodes[tableId];
    if (!table || table.type !== "table" || !table.data) return;
    seenTables.add(tableId);
    const base = sanitizeExportAllStem(table.name, "Table");
    let name = `${base}.csv`;
    let n = 2;
    while (usedNames.has(name)) name = `${base}-${n++}.csv`;
    usedNames.add(name);
    files.push({
      name,
      bytes: new TextEncoder().encode(tableToCsv(table.data, loadDecimalSeparator())),
    });
  };
  for (const id of graphIds) takeTable(state.nodes[id]?.parentId);
  for (const id of figureIds) {
    const figure = state.nodes[id];
    for (const panel of figure?.panels ?? []) if (panel.graphId) takeTable(state.nodes[panel.graphId]?.parentId);
  }
  return files;
}

/** The current project as embedded `.hlx` bytes for an embed send's
 *  relink manifest (sweep 173 B1) — the snapshot a later
 *  `titer_inspect_office_document` / relink reads back. */
export function officeProjectBytes(state: ExportJobState): Uint8Array {
  return new TextEncoder().encode(
    serializeProjectFile({
      nodes: state.nodes,
      rootOrder: state.rootOrder,
      childOrder: state.childOrder,
      activeNodeId: state.activeNodeId,
      ...(state.projectName ? { projectName: state.projectName } : {}),
      ...(state.scripts?.length ? { scripts: state.scripts } : {}),
      ...(state.savedLayouts?.length ? { savedLayouts: state.savedLayouts } : {}),
      ...(state.tableFolders?.length ? { tableFolders: state.tableFolders } : {}),
      ...(state.fileUnknowns ? { fileUnknowns: state.fileUnknowns } : {}),
      ...(state.projectUnknowns ? { projectUnknowns: state.projectUnknowns } : {}),
    }),
  );
}

/** `export-office`: the GUI's one-click Send to Word / PowerPoint /
 *  Keynote (`sendGraphToOffice` / `sendFigureToOffice`) and the
 *  Gallery's multi-select send, driven headlessly — the same PNG render
 *  at `dpi`, embedded at its physical size in a real .docx / .pptx by
 *  the pure `buildOfficeDocumentMulti`, or handed to Keynote on macOS
 *  for a real .key (seq 217: no file-side .key exists — Keynote itself
 *  makes the presentation, so the target refuses on any machine that
 *  cannot drive Keynote). Exactly one of `graph_id` / `figure_id` /
 *  `graph_ids` / `figure_ids`; several ids send one document with one
 *  page/slide per graph. `insert` picks picture / embed / link
 *  (default picture); `display` picks color / grayscale / bw (default
 *  color). A linked picture's PNG is written next to the document; an
 *  embedded object's source data rides inside it (see
 *  `officeEmbedData`). */
export async function executeExportOffice(job: McpJob, deps: ExportJobDeps): Promise<ExportJobOutcome> {
  const args = argsOf(job);
  const graphId = optStr(job, args, "graph_id");
  const figureId = optStr(job, args, "figure_id");
  const graphIds = (optStrArray(job, args, "graph_ids") ?? []).filter((id) => id.trim() !== "");
  const figureIds = (optStrArray(job, args, "figure_ids") ?? []).filter((id) => id.trim() !== "");
  const given = [graphId !== undefined, figureId !== undefined, graphIds.length > 0, figureIds.length > 0].filter(Boolean)
    .length;
  if (given !== 1) {
    throw jobErr(
      job,
      "needs exactly one of graph_id, figure_id, graph_ids and figure_ids — one graph or figure per send, or several ids for one document with one page or slide each.",
    );
  }
  const targetRaw = reqStr(job, args, "target");
  if (targetRaw !== "word" && targetRaw !== "powerpoint" && targetRaw !== "keynote") {
    throw jobErr(job, `has no office target “${targetRaw}” — the targets are word, powerpoint and keynote.`);
  }
  const target = targetRaw as OfficeTarget;
  let insert: OfficeInsert;
  try {
    insert = parseOfficeInsert(optStr(job, args, "insert") ?? "picture");
  } catch (err) {
    throw jobErr(job, err instanceof Error ? err.message : String(err));
  }
  let display: OfficeDisplay;
  try {
    display = parseOfficeDisplay(optStr(job, args, "display") ?? "color");
  } catch (err) {
    throw jobErr(job, err instanceof Error ? err.message : String(err));
  }
  if (target === "keynote" && insert !== "picture") {
    throw jobErr(
      job,
      `cannot send to Keynote as a ${insert === "link" ? "linked picture" : "embedded object"} — Keynote places the picture and always embeds it. Send it as a picture, or pick word or powerpoint.`,
    );
  }
  const dpiRaw = optStr(job, args, "dpi") ?? "300";
  if (!(RESOLUTIONS as readonly string[]).includes(dpiRaw)) {
    throw jobErr(job, `has no resolution “${dpiRaw}” — the resolutions are ${RESOLUTIONS.join(", ")} DPI.`);
  }
  const dpi = dpiRaw as Resolution;
  const path = reqStr(job, args, "path");
  const out = await runOfficeSendBatch(
    deps.getState(),
    {
      target,
      dpi,
      insert,
      display,
      graphIds: graphId !== undefined ? [graphId] : graphIds,
      figureIds: figureId !== undefined ? [figureId] : figureIds,
      path,
    },
    deps,
  );
  const result: Record<string, unknown> = {
    project_id: job.project_id,
    target,
    insert,
    display,
    path: out.path,
    extension: out.extension,
    images: out.images,
    capped: out.capped,
    ...overlayReport(out.overlays),
  };
  if (graphId !== undefined) result.graph_id = graphId;
  else if (figureId !== undefined) result.figure_id = figureId;
  else {
    if (graphIds.length > 0) result.graph_ids = graphIds;
    if (figureIds.length > 0) result.figure_ids = figureIds;
  }
  if (out.images.length === 1) {
    result.width_px = out.images[0]!.widthPx;
    result.height_px = out.images[0]!.heightPx;
  }
  if (out.missing) result.missing = out.missing;
  if (out.reason) result.reason = out.reason;
  if (out.linkedFiles.length > 0) result.linked_files = out.linkedFiles;
  if (out.embeddedFiles.length > 0) result.embedded_files = out.embeddedFiles;
  return { result };
}

/** `inspect-office`: what Titer graphs a .docx/.pptx carries (its
 *  relink manifest), without touching the file — the read half of the
 *  relink pair (sweep 173 B1). */
export async function executeInspectOffice(job: McpJob, deps: ExportJobDeps): Promise<ExportJobOutcome> {
  const args = argsOf(job);
  const path = reqStr(job, args, "path");
  const io = deps.io ?? defaultExportIo;
  if (!io.readFileBytes) throw jobErr(job, "cannot read files in this window (no readFileBytes).");
  const info = await inspectOfficeDocument(await io.readFileBytes(path));
  return {
    result: {
      project_id: job.project_id,
      path,
      format: info.format,
      has_manifest: info.manifest !== null,
      has_embedded_project: info.hasEmbeddedProject,
      graphs: info.graphs.map((g) => ({
        image_index: g.imageIndex,
        media_path: g.mediaPath,
        ...(g.graphId ? { graph_id: g.graphId } : {}),
        title: g.title,
      })),
      hash_mismatches: info.hashMismatches,
      ...(info.manifestError ? { manifest_error: info.manifestError } : {}),
    },
  };
}

/** `export-preflight`: inspect an exported PDF/EPS/TIFF for journal
 *  print readiness (G3-1) — read-only, the file is untouched. */
export async function executeExportPreflight(job: McpJob, deps: ExportJobDeps): Promise<ExportJobOutcome> {
  const args = argsOf(job);
  const path = reqStr(job, args, "path");
  const ext = path.toLowerCase().split(".").pop();
  const format: PreflightFormat | null =
    ext === "pdf" ? "pdf" : ext === "eps" ? "eps" : ext === "tif" || ext === "tiff" ? "tiff" : null;
  if (!format) throw jobErr(job, `Export preflight needs a .pdf, .eps or .tiff file — "${path}" is none of those.`);
  const journal = typeof args.journal === "string" ? (args.journal as PreflightJournal) : undefined;
  if (journal && !["nature", "science", "cell", "pnas", "plos"].includes(journal))
    throw jobErr(job, `Unknown journal "${journal}" — use nature, science, cell, pnas or plos.`);
  const io = deps.io ?? defaultExportIo;
  // Sweep 176 D2: preflight formats (.pdf/.eps/.tiff) go through the
  // dedicated native reader — `read_data_bytes` refuses them, so
  // routing preflight through `readFileBytes` failed every native
  // call. Stub IO that only models `readFileBytes` still works.
  const readPreflight = io.readPreflightBytes ?? io.readFileBytes;
  if (!readPreflight) throw jobErr(job, "cannot read files in this window (no readPreflightBytes).");
  const report = inspectExportPreflight(await readPreflight(path), format, {
    journal,
    requireOutlinedText: args.require_outlined_text === true,
  });
  return { result: { project_id: job.project_id, path, ...report } };
}

/** Render fresh PNGs for every manifest entry whose graph/figure is in
 *  this project. Entries with no graphId, or naming a node this project
 *  doesn't hold, come back unmatched — never guessed at. */
export async function renderOfficeRelinkUpdates(
  state: ExportJobState,
  graphs: {
    graphId?: string;
    title: string;
    /** Manifest slot to replace when it differs from the local graph
     *  id (title-matched legacy slots carry no graphId): the update is
     *  keyed by slotGraphId/imageIndex, never by the local id, which
     *  matches no manifest slot (sweep 183 E). Defaults to graphId. */
    slotGraphId?: string;
    imageIndex?: number;
  }[],
  dpi: Resolution,
  deps: Pick<ExportJobDeps, "run">,
): Promise<{ updates: OfficeGraphUpdate[]; unmatched: string[] }> {
  const updates: OfficeGraphUpdate[] = [];
  const unmatched: string[] = [];
  for (const entry of graphs) {
    const node = entry.graphId ? state.nodes[entry.graphId] : undefined;
    if (!entry.graphId || !node || (node.type !== "graph" && node.type !== "figure")) {
      unmatched.push(entry.graphId ?? entry.title);
      continue;
    }
    if (node.type === "graph") {
      const out = await renderGraphImage(
        node, state.nodes, "png", dpi, graphDrawSize(node), deps.run, "color", state.rootOrder,
      );
      updates.push({
        graphId:
          entry.imageIndex !== undefined
            ? entry.slotGraphId
            : (entry.slotGraphId ?? entry.graphId),
        ...(entry.imageIndex !== undefined ? { imageIndex: entry.imageIndex } : {}),
        png: out.bytes,
        title: node.name,
      });
    } else {
      if (!node.panels?.length) {
        unmatched.push(entry.graphId);
        continue;
      }
      const out = await renderFigureRaster(node, state.nodes, "png", dpi, "color", {
        run: deps.run,
        rootOrder: state.rootOrder,
        projectPath: state.filePath,
      });
      updates.push({
        graphId:
          entry.imageIndex !== undefined
            ? entry.slotGraphId
            : (entry.slotGraphId ?? entry.graphId),
        ...(entry.imageIndex !== undefined ? { imageIndex: entry.imageIndex } : {}),
        png: new Uint8Array(await out.blob.arrayBuffer()),
        title: node.name,
      });
    }
  }
  return { updates, unmatched };
}

/** `relink-office`: update a .docx/.pptx's Titer graph pictures in
 *  place from this project — only the matching media parts (and the
 *  embedded project snapshot, when the document carries one) change;
 *  user prose, styles and slides are untouched. Destructive-group MCP
 *  tool: it overwrites the document at `path` (or writes `out_path`). */
export async function executeRelinkOffice(job: McpJob, deps: ExportJobDeps): Promise<ExportJobOutcome> {
  const args = argsOf(job);
  const path = reqStr(job, args, "path");
  const outPath = optStr(job, args, "out_path") ?? path;
  const dpiRaw = optStr(job, args, "dpi") ?? "300";
  if (!(RESOLUTIONS as readonly string[]).includes(dpiRaw)) {
    throw jobErr(job, `has no resolution “${dpiRaw}” — the resolutions are ${RESOLUTIONS.join(", ")} DPI.`);
  }
  const io = deps.io ?? defaultExportIo;
  if (!io.readFileBytes) throw jobErr(job, "cannot read files in this window (no readFileBytes).");
  const bytes = await io.readFileBytes(path);
  const info = await inspectOfficeDocument(bytes);
  // Sweep 175 C15: out_path must keep the document's format — writing
  // .docx bytes to a .pptx name (or vice versa) produced a file no
  // Office app would open, reported as success.
  if (!outPath.toLowerCase().endsWith(`.${info.format}`)) {
    throw jobErr(
      job,
      `out_path must end in .${info.format} to match the document at path — relinking never changes the format.`,
    );
  }
  if (!info.manifest)
    throw jobErr(
      job,
      info.manifestError
        ? `the document's Titer manifest is invalid (${info.manifestError}) — refusing to relink it.`
        : "the document carries no Titer manifest, so its pictures can't be matched to graphs — send it from Titer first (Send to Word/PowerPoint), then relink.",
    );
  const state = deps.getState();
  const { updates, unmatched } = await renderOfficeRelinkUpdates(state, info.manifest.graphs, dpiRaw as Resolution, deps);
  if (updates.length === 0)
    throw jobErr(
      job,
      `none of the document's ${info.manifest.graphs.length} Titer graph(s) are in this project (${unmatched.join(", ")}) — open the project they came from.`,
    );
  const updated = await updateOfficeDocumentGraphs(
    bytes,
    updates,
    info.hasEmbeddedProject ? officeProjectBytes(state) : undefined,
  );
  await io.writeFile(outPath, updated.bytes);
  return {
    result: {
      project_id: job.project_id,
      path: outPath,
      format: info.format,
      updated_count: updated.updatedCount,
      unmatched: [...unmatched, ...updated.unmatchedIds],
    },
  };
}

/** One image a send carries, as the result reports it. */
export interface OfficeSendImage {
  title: string;
  widthPx: number;
  heightPx: number;
}

/** What a send wrote, as the MCP job and the GUI share it. */
export interface OfficeSendOutcome {
  path: string;
  extension: string;
  images: OfficeSendImage[];
  linkedFiles: string[];
  embeddedFiles: string[];
  missing: number;
  capped: boolean;
  reason?: string;
  overlays: GraphOverlayStatus[];
}

/** The options a send takes: the target, the render, the insert and
 *  display choices, the graphs/figures to send, and where the document
 *  goes. Exactly one of `graphIds` / `figureIds` must be non-empty. */
export interface RunOfficeSendOptions {
  target: OfficeTarget;
  dpi: Resolution;
  insert?: OfficeInsert;
  display?: OfficeDisplay;
  graphIds?: string[];
  figureIds?: string[];
  path: string;
}

/** Send graphs/figures to Word / PowerPoint / Keynote (seq 217) — the
 *  shared core behind `executeExportOffice` (MCP) and the Gallery's
 *  multi-select send (GUI): render every graph/figure at `dpi` in the
 *  `display` mode, build one document (one page/slide per image), and
 *  write it — or hand the PNGs to Keynote on macOS. A linked
 *  picture's PNG is written next to the document; an embedded object's
 *  source data rides inside it. */
export async function runOfficeSendBatch(
  state: ExportJobState,
  options: RunOfficeSendOptions,
  deps: Pick<ExportJobDeps, "io" | "run">,
): Promise<OfficeSendOutcome> {
  const target = options.target;
  const dpi = options.dpi;
  const insert = options.insert ?? "picture";
  const display = options.display ?? "color";
  const graphIds = (options.graphIds ?? []).filter((id) => id.trim() !== "");
  const figureIds = (options.figureIds ?? []).filter((id) => id.trim() !== "");
  if ((graphIds.length > 0) === (figureIds.length > 0)) {
    throw new Error("Office send needs graphs or figures — pass graphIds or figureIds, not both and not neither.");
  }
  if (target === "keynote" && insert !== "picture") {
    throw new Error(
      `Send to Keynote cannot send a ${insert === "link" ? "linked picture" : "embedded object"} — Keynote places the picture and always embeds it.`,
    );
  }
  const images: OfficeImage[] = [];
  let missing = 0;
  let capped = false;
  let reason: string | undefined;
  const overlays: GraphOverlayStatus[] = [];
  for (const graphId of graphIds) {
    const graph = state.nodes[graphId];
    if (!graph) throw new Error(missingNodeMessage("graph", graphId));
    if (graph.type !== "graph") throw new Error(`“${graphId}” is not a graph (it is a ${graph.type}).`);
    const size96 = graphDrawSize(graph);
    const out = await renderGraphImage(graph, state.nodes, "png", dpi, size96, deps.run, officeDisplayToColorMode(display), state.rootOrder);
    images.push({
      png: out.bytes,
      title: graph.name,
      graphId,
      widthPx: out.widthPx,
      heightPx: out.heightPx,
      dpi: Number(dpi),
      insert,
    });
    capped = capped || out.capped;
    reason = reason ?? out.reason;
    overlays.push(...out.overlays);
  }
  for (const figureId of figureIds) {
    const figure = state.nodes[figureId];
    if (!figure) throw new Error(missingNodeMessage("figure", figureId));
    if (figure.type !== "figure") throw new Error(`“${figureId}” is not a figure (it is a ${figure.type}).`);
    if (!figure.panels?.length) {
      throw new Error(`Cannot send figure “${figure.name}” — add a panel first.`);
    }
    const out = await renderFigureRaster(figure, state.nodes, "png", dpi, officeDisplayToColorMode(display), {
      run: deps.run,
      rootOrder: state.rootOrder,
      projectPath: state.filePath,
    });
    images.push({
      png: new Uint8Array(await out.blob.arrayBuffer()),
      title: figure.name,
      graphId: figureId,
      widthPx: out.width,
      heightPx: out.height,
      dpi: Number(dpi),
      insert,
    });
    missing += out.missing;
    capped = capped || out.capped;
    reason = reason ?? out.reason;
    overlays.push(...out.overlays);
  }
  for (const image of images) {
    const dims = pngSize(image.png);
    if (!dims) throw new Error("Could not draw the image as a PNG image.");
  }
  const embeddedData = insert === "embed" ? officeEmbedData(state, graphIds, figureIds) : undefined;
  for (const image of images) {
    image.embeddedData = embeddedData;
    // Embed carries the project snapshot so the document can round-trip
    // (extract, edit, relink); picture sends carry the manifest alone.
    if (insert === "embed") image.projectBytes = officeProjectBytes(state);
  }
  const ext = officeExtension(target);
  let savedPath = options.path;
  const linkedFiles: string[] = [];
  if (target === "keynote") {
    if (!isMacOs()) throw new Error("Send to Keynote needs macOS with Keynote installed — this machine cannot drive Keynote.");
    const outPath = ensureSaveExtension(options.path, "key");
    savedPath = await handoffPngsToKeynote(
      images.map((image) => ({ png: image.png, title: image.title, widthPx: image.widthPx, heightPx: image.heightPx, dpi: image.dpi })),
      outPath,
    );
  } else {
    const doc = await buildOfficeDocumentMulti(target, images);
    const io = deps.io ?? defaultExportIo;
    const docPath = ensureSaveExtension(options.path, ext);
    await io.writeFile(docPath, doc);
    savedPath = docPath;
    if (insert === "link") {
      // The folder the document sits in, on either separator: docPath is
      // OS-native (the Rust export_office resolves it with PathBuf), so a
      // Windows "C:\...\Report.docx" has no "/" — slicing on "/" only
      // returned the path minus its last character and the linked PNGs
      // went to a "Report.doc" folder that doesn't exist. A bare file
      // name has no folder, so the PNG writes beside it (the `folder ?`
      // fallback below).
      const folder = parentDir(docPath);
      const names = officeLinkedNames(images);
      for (let i = 0; i < images.length; i++) {
        const name = names[i];
        if (!name) continue;
        const filePath = folder ? `${folder}/${name}` : name;
        await io.writeFile(filePath, images[i]!.png);
        linkedFiles.push(filePath);
      }
    }
  }
  return {
    path: savedPath,
    extension: ext,
    images: images.map((image) => ({ title: image.title, widthPx: image.widthPx, heightPx: image.heightPx })),
    linkedFiles,
    embeddedFiles: embeddedData ? embeddedData.map((f) => f.name) : [],
    missing,
    capped,
    reason,
    overlays,
  };
}

// ── Copy graph/figure image to clipboard (seq 296) ────────────────────
// The UI copy (`copyGraphImage` / `copyFigureImage`) has no MCP path: a
// headless/agent caller could not put a graph image on the system
// clipboard. This job is that path — the same offscreen PNG render at
// `dpi` (the export tools' renderers, same overlays, same grayscale
// walk), written to the clipboard natively (seq 296 fix: the webview's
// `navigator.clipboard.write` refuses without a user gesture, and the
// MCP path has none — so `defaultClipboardIo` goes through the
// `copy_png_to_clipboard` Tauri command: temp PNG + osascript PNGf).
// The render and the write are both injectable (see `ExportJobDeps`), so the node
// harness can drive the job without a webview.
//
// Ordering is the guarantee: every validation and the whole render run
// BEFORE the clipboard write, so an error (unknown id, nothing plotted,
// a bad dpi, a failed render) returns an MCP error and leaves the
// clipboard untouched. Vector-PDF clipboard is NOT here: Prism offers
// copy-as-vector, but OS clipboards vary — PNG is the guaranteed format
// for v1; PDF on the clipboard is best-effort on Mac only, documented
// in the tool description, not a gate item.

/** One graph/figure drawn as PNG bytes for the clipboard. */
export interface CopyRenderOut {
  bytes: Uint8Array;
  widthPx: number;
  heightPx: number;
  capped: boolean;
  reason?: string;
  /** Panels that could not be drawn (figures only). */
  missing?: number;
  overlays: GraphOverlayStatus[];
}

/** Draw one copy target (a graph, or a whole figure) as PNG bytes. `run`
 *  is the analysis runner the overlays reuse; `rootOrder` is the project
 *  root order, for the info sheets the build resolves. */
export type CopyGraphImageRenderer = (
  target: { kind: "graph"; node: ProjectNode } | { kind: "figure"; node: ProjectNode },
  dpi: Resolution,
  colorMode: ColorMode,
  nodes: Record<string, ProjectNode>,
  run?: AnalysisRunner,
  rootOrder?: string[],
  projectPath?: string | null,
) => Promise<CopyRenderOut>;

/** The real copy renderer: a graph through the headless graph render, a
 *  figure through its own raster render — the same paths the single-item
 *  export tools use, so a pasted image matches its exported file. */
async function defaultCopyRender(
  target: { kind: "graph"; node: ProjectNode } | { kind: "figure"; node: ProjectNode },
  dpi: Resolution,
  colorMode: ColorMode,
  nodes: Record<string, ProjectNode>,
  run?: AnalysisRunner,
  rootOrder?: string[],
  projectPath?: string | null,
): Promise<CopyRenderOut> {
  if (target.kind === "graph") {
    const size96 = graphDrawSize(target.node);
    const out = await renderGraphImage(target.node, nodes, "png", dpi, size96, run, colorMode, rootOrder);
    return {
      bytes: out.bytes,
      widthPx: out.widthPx,
      heightPx: out.heightPx,
      capped: out.capped,
      reason: out.reason,
      overlays: out.overlays,
    };
  }
  const out = await renderFigureRaster(target.node, nodes, "png", dpi, colorMode, { run, rootOrder, projectPath });
  return {
    bytes: new Uint8Array(await out.blob.arrayBuffer()),
    widthPx: out.width,
    heightPx: out.height,
    capped: out.capped,
    reason: out.reason,
    missing: out.missing,
    overlays: out.overlays,
  };
}

/** `copy-graph-image`: render one graph (or a whole figure) offscreen as
 *  PNG at `dpi` and write it to the system clipboard. Exactly one of
 *  `graph_id` / `figure_id`; with neither, the active graph/figure is
 *  copied. `dpi` 100/150/300/600/900/1200 (default 300);
 *  `color_mode` color/grayscale (default color; cmyk and monochrome fall
 *  back to colour, as the UI copy does — the clipboard has neither form). */
export async function executeCopyGraphImage(job: McpJob, deps: ExportJobDeps): Promise<ExportJobOutcome> {
  const args = argsOf(job);
  const graphId = optStr(job, args, "graph_id");
  const figureId = optStr(job, args, "figure_id");
  if (graphId !== undefined && figureId !== undefined) {
    throw jobErr(job, "needs exactly one of graph_id and figure_id — one image per clipboard write, as the UI's one-click copy.");
  }
  const dpiRaw = optStr(job, args, "dpi") ?? "300";
  if (!(RESOLUTIONS as readonly string[]).includes(dpiRaw)) {
    throw jobErr(job, `has no resolution “${dpiRaw}” — the resolutions are ${RESOLUTIONS.join(", ")} DPI.`);
  }
  const dpi = dpiRaw as Resolution;
  const colorModeRaw = optStr(job, args, "color_mode") ?? "color";
  if (
    colorModeRaw !== "color" &&
    colorModeRaw !== "grayscale" &&
    colorModeRaw !== "cmyk" &&
    colorModeRaw !== "monochrome"
  ) {
    throw jobErr(
      job,
      `has no colour mode “${colorModeRaw}” — the colour modes are color, grayscale, cmyk, monochrome.`,
    );
  }
  // CMYK and monochrome fall back to colour, as the UI copy does (the clipboard has neither form).
  const colorMode = (colorModeRaw === "cmyk" || colorModeRaw === "monochrome" ? "color" : colorModeRaw) as ColorMode;
  const state = deps.getState();
  let target: { kind: "graph"; node: ProjectNode } | { kind: "figure"; node: ProjectNode };
  if (figureId !== undefined) {
    const figure = figureNode(job, state, figureId);
    if (!figure.panels?.length) {
      throw jobErr(job, `cannot copy figure “${figure.name}” — add a panel first.`);
    }
    target = { kind: "figure", node: figure };
  } else if (graphId !== undefined) {
    target = { kind: "graph", node: graphNode(job, state, graphId) };
  } else {
    const active = state.activeNodeId ? state.nodes[state.activeNodeId] : undefined;
    if (!active) {
      throw jobErr(job, "needs graph_id or figure_id — no graph or figure is active in this project.");
    }
    if (active.type === "graph") {
      target = { kind: "graph", node: active };
    } else if (active.type === "figure") {
      if (!active.panels?.length) {
        throw jobErr(job, `cannot copy figure “${active.name}” — add a panel first.`);
      }
      target = { kind: "figure", node: active };
    } else {
      throw jobErr(job, `needs graph_id or figure_id — the active node “${active.name}” is a ${active.type}, not a graph or figure.`);
    }
  }
  // The render runs first and throws before any clipboard write, so a
  // graph with nothing plotted (or a figure that cannot draw) leaves the
  // clipboard exactly as it was.
  const render = deps.copyRender ?? defaultCopyRender;
  const out = await render(target, dpi, colorMode, state.nodes, deps.run, state.rootOrder, state.filePath);
  const clipboard = deps.clipboard ?? defaultClipboardIo;
  await clipboard.writePng(out.bytes);
  const result: Record<string, unknown> = {
    project_id: job.project_id,
    format: "png",
    dpi,
    color_mode: colorMode,
    width_px: out.widthPx,
    height_px: out.heightPx,
    capped: out.capped,
    ...overlayReport(out.overlays),
  };
  if (target.kind === "graph") result.graph_id = target.node.id;
  else {
    result.figure_id = target.node.id;
    if (out.missing) result.missing = out.missing;
  }
  if (out.reason) result.reason = out.reason;
  return { result };
}

// ── Copy table to clipboard as a real table (seq 430, Prism E3.5) ─────
// The grid's Cmd+C already writes TSV + an HTML table (seq 430, Nov 24),
// so a UI copy pastes into Word as a real table — but an MCP caller had
// no path at all: no tool could put a table on the system clipboard.
// This job is that path — the same two forms the grid writes, from the
// same serializers (`toTSV` / `toHTMLTable`, same decimal separator,
// same clipboard options), written to the clipboard natively (seq 296
// fix: the webview's `navigator.clipboard.write` refuses without a
// user gesture, and the MCP path has none — so `defaultClipboardIo`
// goes through the `copy_table_to_clipboard` Tauri command: temp TSV +
// HTML files + osascript, one pasteboard item carrying both flavours).
// The serializations are injectable-free (pure functions), and the
// clipboard write is injectable (see `ClipboardIo`), so the node
// harness can drive the job without a webview.
//
// Ordering is the guarantee: the table resolution and both serializations
// run BEFORE the clipboard write, so an error (unknown id, active node
// not a table) returns an MCP error and leaves the clipboard untouched.
// Whole table only for v1, as the UI's one-click copy of a table is the
// whole selection — a sub-range is a later addition, not a silent
// default.
/** `copy-table`: write one table to the system clipboard as TSV text
 *  plus a real HTML table. `table_id` omitted = the active table. */
export async function executeCopyTable(job: McpJob, deps: ExportJobDeps): Promise<ExportJobOutcome> {
  const args = argsOf(job);
  const tableId = optStr(job, args, "table_id");
  const state = deps.getState();
  let table: ProjectNode;
  if (tableId !== undefined) {
    table = tableNode(job, state, tableId);
  } else {
    const active = state.activeNodeId ? state.nodes[state.activeNodeId] : undefined;
    if (!active) {
      throw jobErr(job, "needs table_id — no table is active in this project.");
    }
    if (active.type !== "table") {
      throw jobErr(
        job,
        `needs table_id — the active node “${active.name}” is a ${active.type}, not a table.`,
      );
    }
    table = active;
  }
  const data = table.data ?? { columns: ["Title"], rows: [] };
  const range = { r0: 0, r1: data.rows.length - 1, c0: 0, c1: data.columns.length - 1 };
  // The grid's copy ceiling applies here too: both forms are built
  // synchronously for the whole table, so past COPY_CELL_LIMIT cells
  // that build freezes the UI and pins hundreds of MB of strings (plus
  // the clipboard temp files). Refuse before serializing, with the
  // grid's wording, leaving the clipboard untouched.
  const copyCells = rangeCellCount(data, range);
  if (copyCells > COPY_CELL_LIMIT) {
    throw jobErr(
      job,
      `That selection holds ${copyCells.toLocaleString()} cells — over the ${COPY_CELL_LIMIT.toLocaleString()}-cell ` +
        "copy limit. Select a smaller range and copy again. (This action always copies the whole table, so retrying it hits the same limit — copy the smaller range in the grid instead.)",
    );
  }
  // The same forms the grid copy writes: TSV primary, HTML table
  // alongside, same separator and clipboard options.
  const separator = loadDecimalSeparator();
  const tsv = toTSV(data, range, separator);
  const html = toHTMLTable(data, range, separator);
  const clipboard = deps.clipboard ?? defaultClipboardIo;
  await clipboard.writeTable(tsv, html);
  return {
    result: {
      project_id: job.project_id,
      table_id: table.id,
      format: "tsv+html",
      rows: data.rows.length,
      columns: data.columns.length,
    },
  };
}

// ── Table data (CSV / XLSX / TXT / Prism XML) ─────────────────────────
// No UI CSV writer exists to reuse: the serializers below are new, but
// they follow the snapshot's rule — excluded cells are written blank by
// default, matching what analyses see. Cell values are the grid's stored
// strings; nothing is coerced to a number (an XLSX cell stays text, so
// an ID like "0123" never becomes 123). The Export dialog (seq 164
// remainder) can change that default: see `TableDataExportOptions`.

/** How an excluded value is written to a plain-text export (seq 164
 *  remainder, Prism's Export dialog — the same three choices as the
 *  copy preference): blank (as if missing), the stored value, or the
 *  value followed by an asterisk. Prism XML always keeps the marker
 *  (`Excluded="1"`), whatever this says. */
export type ExcludedValuesExport = "blank" | "value" | "asterisk";
export const EXCLUDED_VALUES_EXPORTS = ["blank", "value", "asterisk"] as const;

/** The table-data Export dialog's options (seq 164 remainder): how
 *  excluded values are written, which decimal separator the numbers
 *  take, and whether the column titles are written as a first row.
 *  They apply to CSV, TXT and XLSX; Prism XML ignores them (a machine
 *  format — it always keeps the excluded marker and the titles). */
export interface TableDataExportOptions {
  excludedValues?: ExcludedValuesExport;
  decimalSeparator?: DecimalSeparator;
  includeColumnTitles?: boolean;
}

/** The dialog's options with every field filled: excluded values blank,
 *  titles on, the stored separator — the pre-dialog behaviour. */
export function resolveTableDataExportOptions(
  options: TableDataExportOptions = {},
): Required<TableDataExportOptions> {
  return {
    excludedValues: options.excludedValues ?? "blank",
    decimalSeparator: options.decimalSeparator ?? loadDecimalSeparator(),
    includeColumnTitles: options.includeColumnTitles ?? true,
  };
}

/** The table's grid as text rows: every column (column 0 is the row
 *  titles), every stored row (short rows padded). Values keep full
 *  precision — a decimal-places setting never rounds them — and numeric
 *  cells take the decimal separator. Excluded cells (data columns only)
 *  follow `excludedValues`: blank, the stored value, or the value with
 *  an asterisk. */
/** `cell` (a numeric cell) rendered with a decimal comma. A bare
 *  thousands-shaped result ("1,234" from 1.234) would be read back as
 *  the text "1,234" — the decimal-comma guard in decimal-format.ts
 *  refuses a bare `\d{1,3},\d{3}` as ambiguous — so it takes the
 *  exponent spelling the guard accepts as a decimal comma ("1,234e0"
 *  reads back as the number 1.234). A trailing bare point ("5.")
 *  likewise takes a trailing zero ("5,0"), which the guard reads as
 *  a decimal comma. Only those exact shapes change; every other
 *  numeric cell is the plain comma rendering. */
const commaDecimalText = (cell: string, disambiguate = true): string => {
  const trimmed = cell.replace(".", ",").trim();
  if (disambiguate && /^[+-]?\d{1,3},\d{3}$/.test(trimmed)) return `${trimmed}e0`;
  if (/^[+-]?\d+,$/.test(trimmed)) return `${trimmed}0`;
  return cell.replace(".", ",");
};

export function tableTextRows(
  data: TableData,
  separator: DecimalSeparator = ".",
  excludedValues: ExcludedValuesExport = "blank",
  options?: { xlsx?: boolean },
): string[][] {
  const columns = data.columns.length ? data.columns : ["Title"];
  const excluded = new Set(data.excluded ?? []);
  // The row-title column keeps its text untouched: a numeric-looking title
  // ("1.234") rendered "1,234e0" reimports as a number, the title column
  // collapses into data, and the rows gain a phantom data column. Titles
  // are labels, not measurements — the separator is for data cells. Column
  // 0 holds the titles whatever its heading (a renamed "Title" included):
  // guarding on the name "Title" alone rewrote a renamed column's titles
  // ("Subject" · "1.234" → "1,234e0"). The `e0` disambiguation is likewise
  // text-format only: in XLSX a numeric cell is written as a number (or
  // stays text behind the leading-zero guard), and the suffix would show
  // inside the text cell ("01,234e0").
  return data.rows.map((row, r) =>
    columns.map((_, c) => {
      const cell = row[c];
      if (cell === null || cell === undefined) return "";
      const text =
        separator === "," && parseCell(cell) !== null && c !== 0
          ? commaDecimalText(cell, !options?.xlsx)
          : cell;
      if (c >= 1 && excluded.has(`${r},${c}`)) {
        if (excludedValues === "blank") return "";
        if (excludedValues === "asterisk") return `${text}*`;
        return text;
      }
      return text;
    }),
  );
}

/** A cell that a spreadsheet would run as a formula when the export is
 *  opened: after any leading spaces/tabs it starts with `=`, `@`, or a
 *  `+`/`-` that does not make it a plain number (`-1.5` stays a number;
 *  `=2+5`, `@SUM(…)`, `+cmd`, `-2+5` do not). Such cells get a leading
 *  apostrophe, which Excel/Sheets read as a text marker — the value shows
 *  without it and never executes. Mirrored in prism-script.ts's csvField. */
const neutralizeFormula = (cell: string): string => {
  const trimmed = cell.replace(/^[ \t]+/, "");
  if (trimmed === "") return cell;
  const first = trimmed[0];
  if (first === "=" || first === "@") return `'${cell}`;
  if (first === "+" || first === "-") {
    const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed.replace(",", "."));
    if (!numeric) return `'${cell}`;
  }
  return cell;
};

/** One CSV field: quoted (with doubled quotes) when it holds a comma,
 *  a quote, or a line break. Formula-leading values are neutralized
 *  first (see neutralizeFormula). */
export function csvField(cell: string): string {
  const safe = neutralizeFormula(cell);
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** One TXT field (tab-separated): quoted when it holds a tab, a quote,
 *  or a line break. Formula-leading values are neutralized first. */
export function txtField(cell: string): string {
  const safe = neutralizeFormula(cell);
  return /[\t"\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

// Keep the internal row-title sentinel out of round trips when the source
// supplied its own heading. An explicit rename in Titer takes precedence.
function exportColumnTitles(data: TableData): string[] {
  const { columns, rowTitleHeader } = data;
  if (columns[0] === "Title" && typeof rowTitleHeader === "string" && rowTitleHeader.trim()) {
    return [rowTitleHeader, ...columns.slice(1)];
  }
  return columns.length ? columns : ["Title"];
}

/** The table as CSV text (one row per line, CRLF-free). Numeric cells take
 *  the decimal separator; values keep full precision. With
 *  `includeColumnTitles: false` the header row is omitted. */
export function tableToCsv(
  data: TableData,
  separator: DecimalSeparator = ".",
  options: TableDataExportOptions = {},
): string {
  const header = exportColumnTitles(data);
  const rows = tableTextRows(data, separator, options.excludedValues ?? "blank");
  const out = options.includeColumnTitles === false ? rows : [header, ...rows];
  return out.map((row) => row.map(csvField).join(",")).join("\n");
}

/** The table as TXT text (tab-separated, same grid as CSV). */
export function tableToTxt(
  data: TableData,
  separator: DecimalSeparator = ".",
  options: TableDataExportOptions = {},
): string {
  const header = exportColumnTitles(data);
  const rows = tableTextRows(data, separator, options.excludedValues ?? "blank");
  const out = options.includeColumnTitles === false ? rows : [header, ...rows];
  return out.map((row) => row.map(txtField).join("\t")).join("\n");
}

/** Drop characters XML 1.0 cannot hold at all (C0 controls other than
 *  tab/LF/CR, U+FFFE/U+FFFF, lone surrogates): written raw they make the
 *  sheet invalid XML and Excel/LibreOffice refuse or repair the file.
 *  Decision (explicit, fuzz/xlsx-roundtrip): strip them — do not
 *  `_xHHHH_`-encode or substitute U+FFFD. The loss is deliberate and
 *  bounded to characters no XML 1.0 reader can hold; encoding would
 *  surface as literal `_x0001_` text in readers that don't decode the
 *  OOXML escape (this app's own reader included), trading an invisible
 *  control for visible junk in the data. The file stays openable and
 *  valid cell text is
 *  untouched. */
const stripInvalidXmlChars = (text: string): string => {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdfff) {
      const next = text.charCodeAt(i + 1);
      if (code <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
        out += text[i] + text[i + 1];
        i++;
      }
      continue;
    }
    if (code === 0xfffe || code === 0xffff) continue;
    if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) continue;
    out += text[i];
  }
  return out;
};

const escapeXml = (text: string) =>
  stripInvalidXmlChars(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Attribute-context escaping: quotes too, so a value placed inside
 *  `attr="..."` in generated XML cannot break out of the attribute. */
const escapeXmlAttr = (text: string) =>
  escapeXml(text).replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/** A spreadsheet column letter: 0 → A, 25 → Z, 26 → AA. */
export function colLetter(n: number): string {
  let out = "";
  let i = n;
  do {
    out = String.fromCharCode(65 + (i % 26)) + out;
    i = Math.floor(i / 26) - 1;
  } while (i >= 0);
  return out;
}

/** A sheet name Excel accepts: the table name without `[]:*?/\`,
 *  at most 31 UTF-16 code units. */
export function sheetName(name: string): string {
  // Invalid XML chars strip BEFORE the 31-unit cut (Low #90): truncating
  // first can leave only control chars, which escapeXmlAttr then empties
  // into name=""; the "Table" fallback judges the sanitized name.
  // Excel also refuses a sheet name beginning or ending with an
  // apostrophe, and the reserved name "History" (sweep 139: a table
  // called History, or 'Dose', wrote a workbook Excel would not open).
  const clean = stripInvalidXmlChars(name.replace(/[[\]:*?/\\]/g, ""))
    .trim()
    .replace(/^['\s]+|['\s]+$/g, "");
  if (!clean) return "Table";
  // Excel's 31-character limit counts UTF-16 code units (its native
  // string), not code points: 31 astral characters are 62 units and
  // Excel refuses/repairs the workbook. Walk whole code points and stop
  // before one that would cross the limit, so a surrogate pair is never
  // split either — an astral character straddling unit 31 is dropped
  // whole and the name comes out at 30 units.
  let out = "";
  for (const ch of clean) {
    // A lone surrogate is one code unit, so the loop yields it whole
    // (an astral character yields a 2-unit string whose first unit is
    // also a high surrogate — length distinguishes them); drop the
    // lone one, no reader can hold it.
    const code = ch.charCodeAt(0);
    if (ch.length === 1 && code >= 0xd800 && code <= 0xdfff) continue;
    if (out.length + ch.length > 31) break;
    out += ch;
  }
  // The 31-unit cut can itself land on an apostrophe ("…a'bc" cut after
  // the quote), which Excel refuses as an ending just the same.
  out = out.replace(/['\s]+$/, "");
  if (!out) return "Table";
  if (/^history$/i.test(out)) return `${out}_`;
  return out;
}

/** Excel's hard sheet limits (ECMA-376): rows on a worksheet, columns
 *  on a worksheet, and characters in one cell's text. A workbook past
 *  any of them is invalid — Excel refuses it or silently drops/repairs
 *  the excess on open, so the loss would happen downstream with no word
 *  from Titer. `tableToXlsx` refuses loudly instead (L5: at base it
 *  wrote 1,048,577-row, 20,000-column and 40,000-character-cell files
 *  without a murmur). */
export const XLSX_MAX_ROWS = 1_048_576;
export const XLSX_MAX_COLUMNS = 16_384;
export const XLSX_MAX_CELL_CHARS = 32_767;

/** The table as a minimal .xlsx workbook (JSZip + inline strings, the
 *  same hand-built pattern as `office-export.ts`): one sheet, numeric
 *  cells written as numbers (`<v>`, so Excel SUM/charts/statistics see
 *  them) and the rest as inline strings, empty cells omitted (sparse).
 *  Opens in Excel, LibreOffice and Sheets. Refuses (throws) a table
 *  Excel cannot hold — more than XLSX_MAX_ROWS sheet rows (titles row
 *  included), more than XLSX_MAX_COLUMNS columns, or a cell longer
 *  than XLSX_MAX_CELL_CHARS — instead of writing an invalid workbook. */
/** One worksheet's `<row>` XML — the sheet body `tableToXlsx` writes:
 *  numeric cells as numbers (`<v>`, so Excel SUM/charts/statistics see
 *  them), the rest inline strings, empty cells omitted (sparse). Excel's
 *  limits are checked first (row/column counts need nothing else, so a
 *  refusal throws in milliseconds, before the text rows are built) and an
 *  over-long cell after them. `label` names the sheet in a refusal (the
 *  bulk workbook, seq 946); the single-table writer passes none and keeps
 *  its original wording. */
function xlsxSheetRowsXml(
  data: TableData,
  separator: DecimalSeparator,
  options: TableDataExportOptions,
  label?: string,
): string {
  const header = exportColumnTitles(data);
  const subject = label ? `“${label}”` : "This table";
  const sheetRowCount = data.rows.length + (options.includeColumnTitles === false ? 0 : 1);
  if (sheetRowCount > XLSX_MAX_ROWS)
    throw new Error(
      `${subject} has ${sheetRowCount.toLocaleString()} rows — an Excel sheet holds at most ${XLSX_MAX_ROWS.toLocaleString()} (column titles included), so it can't be saved as .xlsx without losing rows. Export CSV or TXT instead, or split the table.`,
    );
  if (header.length > XLSX_MAX_COLUMNS)
    throw new Error(
      `${subject} has ${header.length.toLocaleString()} columns — an Excel sheet holds at most ${XLSX_MAX_COLUMNS.toLocaleString()}, so it can't be saved as .xlsx without losing columns. Export CSV or TXT instead, or split the table.`,
    );
  // XLSX writes numbers as numbers: no `e0` disambiguation in its text rows.
  const rows = tableTextRows(data, separator, options.excludedValues ?? "blank", { xlsx: true });
  const out = options.includeColumnTitles === false ? rows : [header, ...rows];
  // One cell past Excel's text limit invalidates the whole workbook;
  // name the limit instead of writing the file.
  for (const row of out)
    for (const cell of row)
      if (cell.length > XLSX_MAX_CELL_CHARS)
        throw new Error(
          `${label ? `“${label}”: ` : ""}One cell has ${cell.length.toLocaleString()} characters — an Excel cell holds at most ${XLSX_MAX_CELL_CHARS.toLocaleString()}, so the table can't be saved as .xlsx without truncating that cell. Shorten the cell, or export CSV or TXT instead.`,
        );
  // A numeric cell is written as a number, not text, so spreadsheets can
  // sum and chart it. The text rows carry the requested decimal separator;
  // OOXML numbers always use a point, so a comma-decimal row ("1,5") is
  // normalized back here. A leading-zero integer ("0123", an ID) stays
  // text — as a number it would lose its leading zero (export-164).
  const numericText = (cell: string): string | null => {
    const t = cell.trim();
    // F7 (B-65 follow-up): with a comma decimal separator, "1,234" is
    // ambiguous — the import side (`decimalCommaToPoint` in
    // tabular-import.ts) reads it as a thousands group (1234), not the
    // fraction 1.234. Do not coerce it to a number here either: the
    // comma-to-point replace below would write the text cell as the
    // number 1.234 in the .xlsx. A genuine decimal comma ("1,5" → 1.5)
    // still converts — only a thousands-grouped form stays text.
    if (separator === "," && /^[+-]?\d{1,3}(,\d{3})+$/.test(t)) return null;
    const dot = separator === "," ? t.replace(",", ".") : t;
    if (parseCell(dot) === null) return null;
    if (/^[+-]?0\d/.test(dot)) return null;
    // Sweep 105: Excel keeps at most 15 significant digits — an integer
    // with more digits (a long ID, an account number) would lose its
    // exact digits as a double, so it stays text.
    if (/^[+-]?\d+$/.test(dot) && dot.replace(/^[+-]?/, "").length > 15) return null;
    return dot;
  };
  return out
    .map((row, r) => {
      // Column 0 holds row titles and the first row (when written) the
      // column titles: labels, never numbers. A numeric-looking title
      // ("1.230", "5.") written as a number cell loses its exact text
      // and collides with a genuine "1.23" title on reimport — the
      // comma-separator title fix made this reachable by no longer
      // comma-converting the title into the thousands-group guard
      // above (sweep 136).
      const isHeaderRow = options.includeColumnTitles !== false && r === 0;
      const cells = row
        .map((cell, c) => {
          if (cell === "") return "";
          const ref = `${colLetter(c)}${r + 1}`;
          const num = c === 0 || isHeaderRow ? null : numericText(cell);
          if (num !== null) return `<c r="${ref}"><v>${num}</v></c>`;
          return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(cell)}</t></is></c>`;
        })
        .join("");
      return `<row r="${r + 1}">${cells}</row>`;
    })
    .join("");
}

/** Assemble worksheet bodies into a minimal .xlsx workbook (JSZip + inline
 *  strings, the same hand-built pattern as `office-export.ts`): one
 *  worksheet part per sheet, in order, names as given — callers sanitize
 *  (`sheetName`) and dedupe. Opens in Excel, LibreOffice and Sheets. */
async function xlsxWorkbook(sheets: { name: string; rowsXml: string }[]): Promise<Uint8Array> {
  const overrides = sheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join("");
  const sheetTags = sheets
    .map((s, i) => `<sheet name="${escapeXmlAttr(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join("");
  const sheetRels = sheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
    )
    .join("");
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${overrides}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  );
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheetTags}</sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheetRels}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  );
  sheets.forEach((s, i) => {
    zip.file(
      `xl/worksheets/sheet${i + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${s.rowsXml}</sheetData></worksheet>`,
    );
  });
  zip.file(
    "xl/styles.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts><font><sz val="11"/><name val="Calibri"/></font></fonts><fills><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellXfs><cellStyles><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  );
  return zip.generateAsync({ type: "uint8array" });
}

export async function tableToXlsx(
  data: TableData,
  name: string,
  separator: DecimalSeparator = ".",
  options: TableDataExportOptions = {},
): Promise<Uint8Array> {
  return xlsxWorkbook([{ name: sheetName(name), rowsXml: xlsxSheetRowsXml(data, separator, options) }]);
}

/** Several tables as ONE minimal .xlsx workbook (seq 946, bulk data export):
 *  one sheet per table, in the order given. Each sheet name is sanitized
 *  with `sheetName` and deduped here (`dedupedSheetName` — Excel rejects a
 *  workbook with colliding sheet names, and sanitizing can collide names
 *  that differed before it, "A/B" and "AB"); the planner dedupes the same
 *  way, so the preview's names are the file's. The per-sheet rules are
 *  `tableToXlsx`'s — Excel's limits refuse loudly, naming the sheet — and
 *  an empty list is refused: there is no workbook with no sheets to write. */
export async function tablesToXlsx(
  tables: { sheetName: string; data: TableData }[],
  separator: DecimalSeparator = ".",
  options: TableDataExportOptions = {},
): Promise<Uint8Array> {
  if (!tables.length)
    throw new Error("The bulk export has no tables to write into a workbook — add a data table first.");
  const used = new Set<string>();
  return xlsxWorkbook(
    tables.map((t) => {
      const name = dedupedSheetName(sheetName(t.sheetName), used);
      return { name, rowsXml: xlsxSheetRowsXml(t.data, separator, options, name) };
    }),
  );
}

/** The table as a Prism XML document (.xml) — the same Prism-XML dialect
 *  the `.pzfx` writer writes (`GraphPadPrismFile`, Prism's ExportTable XML
 *  format: it keeps subcolumns, excluded values and row titles, which the
 *  plain-text formats drop or flatten). One table only, so the document
 *  holds that table and an empty `<Template>` (the `.pzfx` writer's BUG-21
 *  rule: Prism shows its XML-compliance dialog for a file not created by
 *  GraphPad Prism unless a `<Template>` element is present). Verified by
 *  round-trip: the repo's own `parsePzfx` reads it back as the same table.
 *
 *  What it cannot express it refuses, plainly, instead of silently
 *  rewriting: a Nested or Multiple-variables table (Prism has no matching
 *  type) and a grouped table mixing Y formats. The type refusal is made
 *  here, not in `writePzfx`: the whole-project writer deliberately
 *  rewrites a nested/MV table as OneWay with a warning, so one such table
 *  cannot sink a whole project save — but a single-table Prism XML export
 *  must not silently change the table's kind. An empty table is refused
 *  here: the writer skips rowless tables (a re-import would drop them), so
 *  there would be nothing to write. */
export function tableToXml(data: TableData, name: string, tableType: ProjectNode["tableType"] = "column"): Uint8Array {
  if (tableType === "nested" || tableType === "multiple") {
    throw new Error(
      `“${name}” is a ${tableType === "nested" ? "Nested" : "Multiple variables"} table — Prism XML has no matching table type for it, so it can't be written as Prism XML.`,
    );
  }
  if (!data || data.columns.length < 2) {
    throw new Error(`“${name}” holds no data columns to write as Prism XML — add a data column first.`);
  }
  if (data.rows.length === 0) {
    throw new Error(`“${name}” holds no rows to write as Prism XML — add a row first.`);
  }
  if ((tableType === "xy" || tableType === "survival") && data.columns.length < 3) {
    throw new Error(`“${name}” holds an X column but no Y values to write as Prism XML — add a Y column first.`);
  }
  const table: ProjectNode = { id: "table", type: "table", name, parentId: null, tableType, data };
  const payload = {
    nodes: { table },
    rootOrder: ["table"],
    childOrder: { table: [] as string[] },
    activeNodeId: "table",
  };
  return writePzfx(payload, appVersion).bytes;
}

/** The table-data export formats. */
export const TABLE_DATA_FORMATS = ["csv", "xlsx", "txt", "xml"] as const;
export type TableDataFormat = (typeof TABLE_DATA_FORMATS)[number];

/** `export-table-data`: serialize one table (CSV / XLSX / TXT / Prism XML) and
 *  write the file. No render is involved, so this runs in node too
 *  (the verify script drives it via `executeJob` with stub IO). */
export async function executeExportTableData(job: McpJob, deps: ExportJobDeps): Promise<ExportJobOutcome> {
  const args = argsOf(job);
  const tableId = reqStr(job, args, "table_id");
  const formatRaw = optStr(job, args, "format") ?? "csv";
  if (!(TABLE_DATA_FORMATS as readonly string[]).includes(formatRaw)) {
    throw jobErr(job, `has no table format “${formatRaw}” — the formats are csv, xlsx, txt, xml.`);
  }
  const format = formatRaw as TableDataFormat;
  const path = reqStr(job, args, "path");
  // The Export dialog's options (seq 164 remainder): same three, same
  // defaults as the UI — a bad value is a plain error, not a silent
  // default. Prism XML ignores them (see tableToXml).
  const excludedRaw = optStr(job, args, "excluded_values");
  if (excludedRaw !== undefined && !(EXCLUDED_VALUES_EXPORTS as readonly string[]).includes(excludedRaw)) {
    throw jobErr(job, `has no excluded_values “${excludedRaw}” — the choices are blank, value, asterisk.`);
  }
  const separatorRaw = optStr(job, args, "decimal_separator");
  if (separatorRaw !== undefined && separatorRaw !== "." && separatorRaw !== ",") {
    throw jobErr(job, `has no decimal_separator “${separatorRaw}” — the choices are "." and ",".`);
  }
  const options = resolveTableDataExportOptions({
    excludedValues: excludedRaw as ExcludedValuesExport | undefined,
    decimalSeparator: separatorRaw as DecimalSeparator | undefined,
    includeColumnTitles: optBool(job, args, "include_column_titles"),
  });
  const state = deps.getState();
  const table = tableNode(job, state, tableId);
  const data = table.data ?? { columns: ["Title"], rows: [] };
  // Text exports render the decimal separator; Prism XML keeps the period
  // (a machine format for Prism — see tableToXml).
  let bytes: string | Uint8Array;
  if (format === "csv") bytes = tableToCsv(data, options.decimalSeparator, options);
  else if (format === "txt") bytes = tableToTxt(data, options.decimalSeparator, options);
  else if (format === "xlsx") bytes = await tableToXlsx(data, table.name, options.decimalSeparator, options);
  else bytes = tableToXml(data, table.name, table.tableType ?? "column");
  const io = deps.io ?? defaultExportIo;
  await io.writeFile(ensureSaveExtension(path, format), bytes);
  // Anonymous usage telemetry (Plane 10, Lane B): a successful
  // table-data export, by format enum only (txt/xml count as other).
  recordExport(format);
  return {
    result: {
      project_id: job.project_id,
      table_id: tableId,
      format,
      path,
      rows: data.rows.length,
      excluded_values: options.excludedValues,
      decimal_separator: options.decimalSeparator,
      include_column_titles: options.includeColumnTitles,
    },
  };
}

// ── Bulk table-data export (seq 946) ──────────────────────────────────────
// Every data table in the project at once: one Excel workbook with a sheet
// per table, or one CSV/TXT file per table in a folder. The plan is pure
// (no IO) so the node harness can pin it; the batch runner below writes
// through the same serializers (and, for xlsx, the same worksheet builder)
// as the one-table export, so a bulk file matches its one-at-a-time file.
// A table Excel cannot hold (too many rows/columns for a sheet, or a cell
// past Excel's text limit) is skipped by name with the reason — never
// silently dropped, and never allowed to sink the rest of the batch.

/** The bulk data export's formats: one workbook, or one text file per table. */
export type ExportAllDataFormat = "xlsx" | "csv" | "txt";

/** One table the batch will write. */
export interface ExportAllDataItem {
  id: string;
  name: string;
  /** The Excel sheet name: sanitized with `sheetName`, deduped
   *  case-insensitively, at most 31 UTF-16 units (Excel's limit). */
  sheetName: string;
  /** The per-table file name (csv/txt); filled for xlsx too, unused there. */
  fileName: string;
}

/** One table the batch leaves out, with the reason shown to the user. */
export interface ExportAllDataSkipped {
  id: string;
  name: string;
  reason: string;
}

/** The bulk plan: the tables to write, in sidebar order, and the skips.
 *  With `singleFile` (xlsx) the items are the workbook's sheets and
 *  `combinedFileName` is that one file's name. */
export interface ExportAllDataPlan {
  items: ExportAllDataItem[];
  skipped: ExportAllDataSkipped[];
  format: ExportAllDataFormat;
  singleFile: boolean;
  combinedFileName: string | null;
}

/** The project as the bulk plan sees it: the store state, nothing more. */
export interface ExportAllDataState {
  nodes: Record<string, ProjectNode>;
  rootOrder: string[];
  childOrder: Record<string, string[]>;
}

export interface PlanExportAllDataOptions {
  format: ExportAllDataFormat;
  /** Whether column titles take a sheet row (xlsx row-limit accounting;
   *  the serializers read the same flag). Default true. */
  includeColumnTitles?: boolean;
  /** The one workbook's name (default "All tables"); ".xlsx" is added
   *  when missing. Only used with format "xlsx". */
  combinedFileName?: string;
}

/** Table nodes in sidebar order (mirrors `exportableNodesInOrder` in
 *  `src/lib/export-all.ts`, for tables): each root item, then its children;
 *  a table the orders never mention is appended at the end. */
function tablesInOrder(state: ExportAllDataState): ProjectNode[] {
  const seen = new Set<string>();
  const ordered: ProjectNode[] = [];
  const take = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    const node = state.nodes[id];
    if (node?.type === "table") ordered.push(node);
  };
  for (const id of state.rootOrder) {
    take(id);
    for (const childId of state.childOrder[id] ?? []) take(childId);
  }
  for (const node of Object.values(state.nodes)) take(node.id);
  return ordered;
}

/** Cut `s` to at most `maxUnits` UTF-16 code units without splitting a
 *  surrogate pair (Excel's 31-unit sheet limit counts units, not points —
 *  see `sheetName`). */
function cutToUnits(s: string, maxUnits: number): string {
  let out = "";
  for (const ch of s) {
    if (out.length + ch.length > maxUnits) break;
    out += ch;
  }
  return out;
}

/** `base`, or `base (n)` for the first suffix whose folded key is unused —
 *  folded NFC + lowercase, so names a case-insensitive disk or Excel would
 *  collide still get distinct entries (mirrors `planExportAll`). The
 *  result (suffix included) stays within `maxUnits`. */
function dedupedSheetName(base: string, used: Set<string>): string {
  const key = (v: string) => v.normalize("NFC").toLowerCase();
  if (!used.has(key(base))) {
    used.add(key(base));
    return base;
  }
  for (let n = 2; ; n++) {
    const suffix = ` (${n})`;
    const candidate = `${cutToUnits(base, 31 - suffix.length)}${suffix}`;
    if (!used.has(key(candidate))) {
      used.add(key(candidate));
      return candidate;
    }
  }
}

/** A bulk file's stem: `sanitizeExportAllStem`, then cut to a byte
 *  budget a real filesystem accepts, and a Windows device stem prefixed.
 *  The sanitizer cuts at 200 UTF-16 units — 200 CJK characters are 600
 *  UTF-8 bytes, past the 255-byte component limit on macOS/Linux, and
 *  the cut can split a surrogate pair; and "CON.csv" is a reserved
 *  device name on Windows, extension and all (sweep 139, mirroring
 *  `fcsExportFileName`). 180 bytes leaves room for the dedupe suffix
 *  and the extension inside the limit. */
function bulkExportStem(name: string, fallback: string): string {
  const stem = sanitizeExportAllStem(name, fallback);
  const encoder = new TextEncoder();
  let cut = "";
  let bytes = 0;
  for (const ch of stem) {
    const n = encoder.encode(ch).length;
    if (bytes + n > 180) break;
    cut += ch;
    bytes += n;
  }
  const trimmed = cut.replace(/[. ]+$/, "") || fallback;
  const device = trimmed.split(".")[0]!.replace(/[. ]+$/, "");
  return /^(con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³])$/i.test(device)
    ? `_${trimmed}`
    : trimmed;
}

/** The bulk plan for a project: which tables export, to which sheet/file
 *  names, and which an Excel sheet cannot hold. Same-named tables get
 *  " (2)", " (3)", … — a batch never overwrites its own earlier entry.
 *  Throws when there is nothing to export. */
export function planExportAllData(state: ExportAllDataState, options: PlanExportAllDataOptions): ExportAllDataPlan {
  if (options.format !== "xlsx" && options.format !== "csv" && options.format !== "txt") {
    throw new Error(`Unknown export format “${options.format}” — the formats are xlsx, csv, txt.`);
  }
  const format = options.format;
  const singleFile = format === "xlsx";
  const withTitles = options.includeColumnTitles !== false;
  const usedSheets = new Set<string>();
  const usedFiles = new Set<string>();
  const items: ExportAllDataItem[] = [];
  const skipped: ExportAllDataSkipped[] = [];
  for (const node of tablesInOrder(state)) {
    if (singleFile && node.data) {
      const rowCount = node.data.rows.length + (withTitles ? 1 : 0);
      if (rowCount > XLSX_MAX_ROWS) {
        skipped.push({
          id: node.id,
          name: node.name,
          reason: `“${node.name}” has ${rowCount.toLocaleString()} rows — an Excel sheet holds at most ${XLSX_MAX_ROWS.toLocaleString()} (column titles included), so it is left out of the workbook. Export CSV or TXT instead, or split the table.`,
        });
        continue;
      }
      const colCount = Math.max(1, node.data.columns.length);
      if (colCount > XLSX_MAX_COLUMNS) {
        skipped.push({
          id: node.id,
          name: node.name,
          reason: `“${node.name}” has ${colCount.toLocaleString()} columns — an Excel sheet holds at most ${XLSX_MAX_COLUMNS.toLocaleString()}, so it is left out of the workbook. Export CSV or TXT instead, or split the table.`,
        });
        continue;
      }
    }
    const stem = bulkExportStem(node.name, "table");
    let fileName = `${stem}.${format}`;
    let n = 2;
    while (usedFiles.has(fileName.normalize("NFC").toLowerCase())) {
      fileName = `${stem} (${n}).${format}`;
      n++;
    }
    usedFiles.add(fileName.normalize("NFC").toLowerCase());
    items.push({ id: node.id, name: node.name, sheetName: dedupedSheetName(sheetName(node.name), usedSheets), fileName });
  }
  if (!items.length && !skipped.length) {
    throw new Error("Nothing to export — this project has no data tables yet. Add a data table first.");
  }
  if (!items.length) {
    throw new Error(
      "Nothing to export — every data table is too large for an Excel sheet. Export CSV or TXT instead, or split a table.",
    );
  }
  const combinedFileName = singleFile
    ? `${bulkExportStem((options.combinedFileName ?? "All tables").replace(/\.xlsx$/i, ""), "All tables")}.xlsx`
    : null;
  return { items, skipped, format, singleFile, combinedFileName };
}

/** What one bulk data batch reports, per table: written, skipped (named,
 *  with the reason), or failed — a failed write never stops the rest. */
export interface ExportAllDataBatchOutcome {
  folder: string;
  format: ExportAllDataFormat;
  exported: { id: string; name: string; path: string }[];
  skipped: ExportAllDataSkipped[];
  failed: { id: string; name: string; error: string }[];
  exported_count: number;
  skipped_count: number;
  failed_count: number;
  /** The one workbook, when the batch wrote it (xlsx). */
  combined_path?: string;
}

export interface RunExportAllDataOptions {
  folder: string;
  format: ExportAllDataFormat;
  /** The one workbook's name (xlsx; default "All tables"). */
  combinedFileName?: string;
  /** The one-table Export dialog's options, applied per table: excluded
   *  values, decimal separator, column titles. */
  excludedValues?: ExcludedValuesExport;
  decimalSeparator?: DecimalSeparator;
  includeColumnTitles?: boolean;
}

/** Run a bulk data batch: plan the tables, then write the workbook (xlsx —
 *  a table with a cell past Excel's limit is skipped by name here, its
 *  siblings still export) or one file per table (csv/txt — a failed write
 *  is listed per item and the batch goes on). Shared by the File-menu
 *  dialog; the serializers are the one-table export's, so a bulk file
 *  matches its one-at-a-time file. */
export async function runExportAllDataBatch(
  state: ExportAllDataState,
  options: RunExportAllDataOptions,
  deps: Pick<ExportJobDeps, "io">,
): Promise<ExportAllDataBatchOutcome> {
  const folder = exportBatchFolder(options.folder, "Export-all-data");
  const plan = planExportAllData(state, {
    format: options.format,
    includeColumnTitles: options.includeColumnTitles,
    combinedFileName: options.combinedFileName,
  });
  const resolved = resolveTableDataExportOptions({
    excludedValues: options.excludedValues,
    decimalSeparator: options.decimalSeparator,
    includeColumnTitles: options.includeColumnTitles,
  });
  const io = deps.io ?? defaultExportIo;
  await ensureExportFolder(io, folder);
  const outcome: ExportAllDataBatchOutcome = {
    folder,
    format: plan.format,
    exported: [],
    skipped: [...plan.skipped],
    failed: [],
    exported_count: 0,
    skipped_count: 0,
    failed_count: 0,
  };
  const dataOf = (id: string): TableData => state.nodes[id]?.data ?? { columns: ["Title"], rows: [] };
  if (plan.singleFile) {
    const included: { sheetName: string; data: TableData }[] = [];
    const includedItems: ExportAllDataItem[] = [];
    for (const item of plan.items) {
      const data = dataOf(item.id);
      // The over-long-cell check `xlsxSheetRowsXml` makes, per table, so
      // one such table is skipped by name instead of refusing the workbook.
      const rows = tableTextRows(data, resolved.decimalSeparator, resolved.excludedValues, { xlsx: true });
      const out = resolved.includeColumnTitles === false ? rows : [exportColumnTitles(data), ...rows];
      let longest = 0;
      for (const row of out) for (const cell of row) if (cell.length > longest) longest = cell.length;
      if (longest > XLSX_MAX_CELL_CHARS) {
        outcome.skipped.push({
          id: item.id,
          name: item.name,
          reason: `“${item.name}” has a cell with ${longest.toLocaleString()} characters — an Excel cell holds at most ${XLSX_MAX_CELL_CHARS.toLocaleString()}, so it is left out of the workbook. Shorten the cell, or export CSV or TXT instead.`,
        });
        continue;
      }
      included.push({ sheetName: item.sheetName, data });
      includedItems.push(item);
    }
    if (included.length) {
      const combinedPath = joinExportPath(folder, plan.combinedFileName!);
      try {
        await io.writeFile(combinedPath, await tablesToXlsx(included, resolved.decimalSeparator, resolved));
        outcome.combined_path = combinedPath;
        outcome.exported = includedItems.map((item) => ({ id: item.id, name: item.name, path: combinedPath }));
      } catch (err) {
        // The workbook did not land: list every included table as failed
        // with the reason, as the csv/txt path lists a failed write —
        // never throw the skips away with it (sweep 139).
        const error = err instanceof Error ? err.message : String(err);
        for (const item of includedItems) outcome.failed.push({ id: item.id, name: item.name, error });
      }
    }
  } else {
    for (const item of plan.items) {
      try {
        const data = dataOf(item.id);
        const text =
          plan.format === "csv"
            ? tableToCsv(data, resolved.decimalSeparator, resolved)
            : tableToTxt(data, resolved.decimalSeparator, resolved);
        const path = joinExportPath(folder, item.fileName);
        await io.writeFile(path, text);
        outcome.exported.push({ id: item.id, name: item.name, path });
      } catch (err) {
        outcome.failed.push({
          id: item.id,
          name: item.name,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }
  outcome.exported_count = outcome.exported.length;
  outcome.skipped_count = outcome.skipped.length;
  outcome.failed_count = outcome.failed.length;
  return outcome;
}
