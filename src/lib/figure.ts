// A multi-panel figure: several existing graphs composed into one labelled
// publication figure. The figure holds references to graph nodes, never copies
// of them — editing a graph updates its panel automatically, and deleting a
// graph leaves a placeholder panel instead of deleting the panel silently.
// Pure logic (no React, no Plotly): the editor and the exporter both build on
// these functions, and the tests drive them directly.

import { largestAt, PX_PER_INCH } from "./image-stamp";
import {
  journalLabelPx,
  journalWidthMm,
  MM_PER_INCH,
  type JournalPreset,
  type JournalSpan,
} from "./journal-presets";
import { defaultFontFamily, loadDefaultFont, loadMeasurementUnit } from "./preferences";
import { graphSeries } from "../views/graphs";
import { paintOf } from "../views/graphs/plot-helpers";
import {
  DEFAULT_GRAPH_OPTIONS,
  type FigureGrid,
  type FigureLabelStyle,
  type FigurePanel,
  type FigureSize,
  type GraphOptions,
  type LabelPosition,
  type ProjectNode,
  type Resolution,
  type SharedLegend,
  type TextStyle,
} from "../store/types";

/** The figure's defaults (see the plan): US Letter landscape usable area,
 *  bold 12 pt labels top-left, no title, no shared legend, 600 DPI. */
export const DEFAULT_FIGURE_SIZE: FigureSize = { widthIn: 10, heightIn: 7.5 };
export const DEFAULT_LABEL_STYLE: FigureLabelStyle = { position: "top-left", fontSizePt: 12, bold: true };
export const DEFAULT_FIGURE_DPI: Resolution = "600";
export const FIGURE_RESOLUTIONS: Resolution[] = ["100", "150", "300", "600", "900", "1200"];
/** A figure's page, in inches: papers are in inches, and beyond this is
 *  almost certainly a typo (also see the 4:1 aspect rule below). */
export const FIGURE_SIZE_LIMITS = { min: 1, max: 20 };
/** The editor wraps a new row after this many columns (the user may raise it to 6). */
export const FIGURE_MAX_COLS_DEFAULT = 4;
export const FIGURE_MAX_COLS = 6;
/** Points per inch (an SVG's unit). */
export const PT_PER_INCH = 72;
/** The most an embedded panel image may take in the file, as a data URL
 *  (~1.5 MB of picture — a figure file stays openable and shareable). */
export const FIGURE_IMAGE_MAX_DATA_URL = 2_000_000;

/** An embedded panel image as a file holds it: a data URL for an image
 *  within the size cap — anything else is not an image Titer can keep
 *  (a hand-edited file's broken image reads as no image, not a failed open). */
export function validFigureImageData(v: unknown): string | undefined {
  return typeof v === "string" && v.startsWith("data:image/") && v.length <= FIGURE_IMAGE_MAX_DATA_URL ? v : undefined;
}

/** Whether a panel shows a graph (the default kind): blank and image panels
 *  hold no graph, so the legend check and the missing check skip them, and
 *  the exporter leaves their cell to the background or the picture. */
export const isGraphPanel = (panel: FigurePanel): boolean => (panel.kind ?? "graph") === "graph";

// ── Labels ───────────────────────────────────────────────────────────────

/** The label of the `n`th panel (0-based) in reading order: A…Z, then AA, AB… */
export function figureLabel(n: number): string {
  let label = "";
  let i = n;
  do {
    label = String.fromCharCode(65 + (i % 26)) + label;
    i = Math.floor(i / 26) - 1;
  } while (i >= 0);
  return label;
}

/** Panels in reading order (row-major, then column). */
export function readingOrder(panels: FigurePanel[]): FigurePanel[] {
  return [...panels].sort((a, b) => a.row - b.row || a.col - b.col || a.graphId.localeCompare(b.graphId));
}

/** Labels (re)assigned in reading order — except a panel whose label was
 *  typed by hand, which keeps its own (it sticks to the panel, not the cell).
 *  Returns new panels; the input is untouched. */
export function assignLabels(panels: FigurePanel[]): FigurePanel[] {
  let n = 0;
  const used = new Set(panels.filter((p) => p.labelManual).map((p) => p.label));
  return readingOrder(panels).map((p) => {
    if (p.labelManual) return p;
    let label = figureLabel(n++);
    while (used.has(label)) label = figureLabel(n++);
    used.add(label);
    return { ...p, label };
  });
}

/** Labels used more than once (after a manual override): rejected at edit time. */
export function duplicateLabels(panels: FigurePanel[]): string[] {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const p of panels) {
    if (seen.has(p.label)) dupes.add(p.label);
    seen.add(p.label);
  }
  return [...dupes];
}

// ── Grid ─────────────────────────────────────────────────────────────────

/** A new figure over `graphIds` (in the order given): 1 row × N columns,
 *  wrapping to a new row after the default max columns. */
export function newFigurePanels(
  graphIds: string[],
  graphNames: Record<string, string> = {},
): { panels: FigurePanel[]; grid: FigureGrid } {
  const cols = Math.max(1, Math.min(graphIds.length || 1, FIGURE_MAX_COLS_DEFAULT));
  const panels = assignLabels(
    graphIds.map((graphId, i) => ({
      graphId,
      graphName: graphNames[graphId],
      label: "",
      title: "",
      row: Math.floor(i / cols),
      col: i % cols,
      rowSpan: 1,
      colSpan: 1,
    })),
  );
  const grid = { rows: Math.max(1, Math.ceil(graphIds.length / cols)), cols };
  return { panels, grid };
}

/** Whether two panels' cells overlap. */
export function panelsOverlap(a: FigurePanel, b: FigurePanel): boolean {
  return a.row < b.row + b.rowSpan && b.row < a.row + a.rowSpan && a.col < b.col + b.colSpan && b.col < a.col + a.colSpan;
}

/** The first empty cell of the grid (row-major), if any — where a new panel goes. */
export function firstFreeCell(panels: FigurePanel[], grid: FigureGrid): { row: number; col: number } | null {
  for (let row = 0; row < grid.rows; row++)
    for (let col = 0; col < grid.cols; col++)
      if (!panels.some((p) => row >= p.row && row < p.row + p.rowSpan && col >= p.col && col < p.col + p.colSpan))
        return { row, col };
  return null;
}

/** Whether any cell of the grid is empty (a panel spans, leaving a gap): the
 *  editor warns about it at export time, but it is allowed. */
export function hasEmptyCell(panels: FigurePanel[], grid: FigureGrid): boolean {
  return firstFreeCell(panels, grid) !== null;
}

/** Where a new panel goes, span and all (seq 724 fix): the requested
 *  cell when the panel's whole rectangle fits there, else the first
 *  free rectangle that fits it, else a grown grid — rows added below
 *  for the full span (and columns widened to the span, within the
 *  column cap) — rather than stacking the panel on a neighbour. The
 *  first free CELL is not enough: a duplicated 2×1 panel in a nearly
 *  full 2×2 took that cell and overlapped the panel below it. The
 *  result always validates: inside the returned grid, overlapping no
 *  existing panel. */
export function placeFigurePanel(
  panels: FigurePanel[],
  grid: FigureGrid,
  panel: FigurePanel,
  at?: { row: number; col: number },
): { panel: FigurePanel; grid: FigureGrid } {
  const colSpan = Math.max(1, Math.min(Math.max(FIGURE_MAX_COLS, grid.cols), Math.floor(panel.colSpan) || 1));
  const rowSpan = Math.max(1, Math.floor(panel.rowSpan) || 1);
  const cols = Math.max(grid.cols, colSpan);
  const fits = (row: number, col: number, rows: number): boolean =>
    row >= 0 &&
    col >= 0 &&
    row + rowSpan <= rows &&
    col + colSpan <= cols &&
    !panels.some((p) => panelsOverlap({ ...panel, row, col, rowSpan, colSpan }, p));
  if (at && fits(at.row, at.col, grid.rows))
    return { panel: { ...panel, row: at.row, col: at.col, rowSpan, colSpan }, grid: { rows: grid.rows, cols } };
  for (let row = 0; row + rowSpan <= grid.rows; row++)
    for (let col = 0; col + colSpan <= cols; col++)
      if (fits(row, col, grid.rows))
        return { panel: { ...panel, row, col, rowSpan, colSpan }, grid: { rows: grid.rows, cols } };
  // Grow below the grid until a rectangle fits — the first grown band
  // is empty in a valid layout, and the loop keeps the guarantee even
  // when an existing panel already strays past the grid's edge.
  for (let rows = grid.rows + rowSpan; ; rows += rowSpan)
    for (let row = grid.rows; row + rowSpan <= rows; row++)
      for (let col = 0; col + colSpan <= cols; col++)
        if (fits(row, col, rows))
          return { panel: { ...panel, row, col, rowSpan, colSpan }, grid: { rows, cols } };
}

/** A panel brought inside the grid: its row/col clamped, its spans at least 1
 *  and never past the grid's edge. */
export function clampPanel(panel: FigurePanel, grid: FigureGrid): FigurePanel {
  const row = Math.max(0, Math.min(grid.rows - 1, Math.floor(panel.row) || 0));
  const col = Math.max(0, Math.min(grid.cols - 1, Math.floor(panel.col) || 0));
  return {
    ...panel,
    row,
    col,
    rowSpan: Math.max(1, Math.min(grid.rows - row, Math.floor(panel.rowSpan) || 1)),
    colSpan: Math.max(1, Math.min(grid.cols - col, Math.floor(panel.colSpan) || 1)),
  };
}

// ── Arrangement presets (seq 308) ────────────────────────────────────────

/** One numbered arrangement preset, as Prism's layout dialog offers them
 *  (1×1, 1×2, 2×1, 2×2, …): a grid shape, nothing more. */
export interface FigurePreset {
  rows: number;
  cols: number;
}

/** The nine presets: every shape from 1×1 through 3×3, in reading order. */
export const FIGURE_ARRANGEMENT_PRESETS: FigurePreset[] = [
  { rows: 1, cols: 1 },
  { rows: 1, cols: 2 },
  { rows: 1, cols: 3 },
  { rows: 2, cols: 1 },
  { rows: 2, cols: 2 },
  { rows: 2, cols: 3 },
  { rows: 3, cols: 1 },
  { rows: 3, cols: 2 },
  { rows: 3, cols: 3 },
];

/** A preset's name, as the picker shows it: "2×2". */
export function presetLabel(preset: FigurePreset): string {
  return `${preset.rows}×${preset.cols}`;
}

/** A preset as typed ("2x2", "2×2") or as { rows, cols } — or undefined
 *  when it is not one of the nine (a 4×4 grid is free-form, not a preset). */
export function parseFigurePreset(value: unknown): FigurePreset | undefined {
  if (typeof value === "string") {
    const m = /^([1-3])[x×]([1-3])$/.exec(value.trim());
    if (m) return { rows: Number(m[1]), cols: Number(m[2]) };
    return undefined;
  }
  if (typeof value === "object" && value !== null) {
    const { rows, cols } = value as { rows?: unknown; cols?: unknown };
    if (
      Number.isInteger(rows) &&
      Number.isInteger(cols) &&
      (rows as number) >= 1 &&
      (rows as number) <= 3 &&
      (cols as number) >= 1 &&
      (cols as number) <= 3
    )
      return { rows: rows as number, cols: cols as number };
  }
  return undefined;
}

/** Re-grid a figure to a preset: panels whose top-left cell is still in the
 *  new grid are kept where they are (spans clamped to the grid's edge); a
 *  panel that would land on an already-kept panel is unplaced instead of
 *  stacked on top of it. Nothing is deleted: `unplaced` lists the panels
 *  that no longer fit — their graphs stay in the project, unassigned, for
 *  the editor (or the MCP caller) to list and place again. Labels are
 *  reassigned in reading order, except ones typed by hand. Returns new
 *  panels; the input is untouched. */
export function applyFigurePreset(
  panels: FigurePanel[],
  preset: FigurePreset,
): { panels: FigurePanel[]; grid: FigureGrid; unplaced: FigurePanel[] } {
  const grid: FigureGrid = { rows: preset.rows, cols: preset.cols };
  const kept: FigurePanel[] = [];
  const unplaced: FigurePanel[] = [];
  for (const panel of readingOrder(panels)) {
    if (panel.row >= grid.rows || panel.col >= grid.cols) {
      unplaced.push(panel);
      continue;
    }
    const clamped = clampPanel(panel, grid);
    if (kept.some((k) => panelsOverlap(clamped, k))) {
      unplaced.push(panel);
      continue;
    }
    kept.push(clamped);
  }
  return { panels: assignLabels(kept), grid, unplaced };
}

// ── Drag and drop (seq 307) ───────────────────────────────────────────────

/** What can be dropped onto a figure cell: a graph dragged from the
 *  Navigator/sidebar, or one of this figure's own panels dragged onto
 *  another cell. */
export type FigureDropSource =
  | { kind: "graph"; graphId: string; graphName: string }
  | { kind: "panel"; panel: FigurePanel };

/** A drop's cell: the panel covering it is the target, or none when the cell is empty. */
export type FigureDropTarget = { row: number; col: number };

/** What a drop would do: the panels to keep, and the confirm to show first
 *  (null when the drop loses nothing). Null: the drop is a no-op. */
export interface FigureDropPlan {
  panels: FigurePanel[];
  needsConfirm: { title: string; detail: string } | null;
}

/** The panel covering a cell, if any. */
function panelAtCell(panels: FigurePanel[], row: number, col: number): FigurePanel | undefined {
  return panels.find(
    (p) => row >= p.row && row < p.row + p.rowSpan && col >= p.col && col < p.col + p.colSpan,
  );
}

/** A blank panel for a cell a panel just left: the cell stays a panel, empty —
 *  unless the moved panel now covers part of it, when the cell is left
 *  genuinely empty instead (a blank must never overlap another panel). */
function blankFor(
  left: FigurePanel,
  placed: FigurePanel,
): FigurePanel | null {
  const blank: FigurePanel = {
    graphId: "",
    kind: "blank",
    label: "",
    title: "",
    row: left.row,
    col: left.col,
    rowSpan: left.rowSpan,
    colSpan: left.colSpan,
  };
  return panelsOverlap(blank, placed) ? null : blank;
}

/** The panels a drag-and-drop onto `target` would leave: a graph from the
 *  sidebar assigns to the cell (a new panel on an empty cell, the blank
 *  panel's cell when it lands on one); a panel dragged onto another cell
 *  moves there, and its old cell becomes blank. Dropping on an occupied
 *  panel replaces what it showed — after a confirm, since the old graph (or
 *  picture) leaves the figure; a panel whose graph is already gone asks for
 *  none, there is nothing to lose. A graph already in the figure can't be
 *  dropped again (one panel per graph), and a drop that would overlap
 *  another panel, or land where it started, is a no-op. `graphIds` is the
 *  project's graph ids — it tells a live panel from a missing-graph one. */
export function planFigureDrop(
  panels: FigurePanel[],
  grid: FigureGrid,
  source: FigureDropSource,
  target: FigureDropTarget,
  graphIds: ReadonlySet<string> = new Set(),
): FigureDropPlan | null {
  const targetPanel = panelAtCell(panels, target.row, target.col);

  if (source.kind === "graph") {
    // A graph appears in a figure only once.
    if (panels.some((p) => isGraphPanel(p) && p.graphId === source.graphId)) return null;
    if (!targetPanel) {
      return {
        panels: assignLabels([
          ...panels,
          {
            graphId: source.graphId,
            graphName: source.graphName,
            label: "",
            title: "",
            row: target.row,
            col: target.col,
            rowSpan: 1,
            colSpan: 1,
          },
        ]),
        needsConfirm: null,
      };
    }
    // Replacing a panel rebuilds it from the fields a graph panel
    // owns (sweep 117): spreading the old panel carried its seq-720
    // compat payload along — a linked image's `image` reference (the
    // confirm says the image will be removed, yet every reopen warned
    // it was kept), a free-placement `graph` naming the OLD graph, an
    // unknown kind and its whole payload riding on the new panel.
    const replaced = (p: FigurePanel): FigurePanel => ({
      graphId: source.graphId,
      graphName: source.graphName,
      label: p.label,
      labelManual: p.labelManual,
      title: p.title,
      titleStyle: p.titleStyle,
      row: p.row,
      col: p.col,
      rowSpan: p.rowSpan,
      colSpan: p.colSpan,
    });
    if (targetPanel.kind === "blank") {
      // The blank becomes the graph's panel, in its cell.
      const next = panels.map((p) => (p === targetPanel ? replaced(p) : p));
      return { panels: assignLabels(next), needsConfirm: null };
    }
    if (targetPanel.kind === "image") {
      // Replacing a picture throws it away: ask first.
      const next = panels.map((p) => (p === targetPanel ? replaced(p) : p));
      return {
        panels: assignLabels(next),
        needsConfirm: {
          title: `Replace the image in panel “${targetPanel.label}”?`,
          detail: `Panel ${targetPanel.label} holds an image${targetPanel.imageName ? ` (“${targetPanel.imageName}”)` : ""}. Replace it with “${source.graphName}”? The image will be removed. You can undo this.`,
        },
      };
    }
    // A graph panel: no confirm when its graph is already gone.
    if (!graphIds.has(targetPanel.graphId)) {
      const next = panels.map((p) => (p === targetPanel ? replaced(p) : p));
      return { panels: assignLabels(next), needsConfirm: null };
    }
    const shown = targetPanel.graphName ?? targetPanel.graphId;
    return {
      panels: assignLabels(panels.map((p) => (p === targetPanel ? replaced(p) : p))),
      needsConfirm: {
        title: `Replace “${shown}” with “${source.graphName}”?`,
        detail: `Panel ${targetPanel.label} already shows “${shown}”. Replace it with “${source.graphName}”? The replaced graph stays in the project — you can add it back. You can undo this.`,
      },
    };
  }

  // A panel of this figure, moved: find it by its cell and graph (the
  // caller's object may be a copy, so identity alone won't do).
  const moved = panels.find(
    (p) =>
      p.row === source.panel.row &&
      p.col === source.panel.col &&
      p.graphId === source.panel.graphId &&
      (p.kind ?? "graph") === (source.panel.kind ?? "graph"),
  );
  if (!moved || targetPanel === moved) return null;
  // The moved panel keeps its span, clamped inside the grid.
  const placed = clampPanel({ ...moved, row: target.row, col: target.col }, grid);
  const others = panels.filter((p) => p !== moved && p !== targetPanel);
  if (others.some((p) => panelsOverlap(placed, p))) return null;
  const rest = [...others, placed];
  const blank = blankFor(moved, placed);
  if (blank) rest.push(blank);
  if (!targetPanel) return { panels: assignLabels(rest), needsConfirm: null };
  const displacedIsImage = targetPanel.kind === "image";
  const displacedIsGone = isGraphPanel(targetPanel) && !graphIds.has(targetPanel.graphId);
  if (targetPanel.kind === "blank" || displacedIsGone)
    return { panels: assignLabels(rest), needsConfirm: null };
  const displaced = displacedIsImage
    ? `the image${targetPanel.imageName ? ` (“${targetPanel.imageName}”)` : ""}`
    : `“${targetPanel.graphName ?? targetPanel.graphId}”`;
  const moving = moved.graphName ?? moved.graphId;
  return {
    panels: assignLabels(rest),
    needsConfirm: {
      title: `Replace ${displaced} with “${moving}”?`,
      detail: `Panel ${targetPanel.label} already shows ${displaced}. Move “${moving}” there? Panel ${moved.label} will become blank. You can undo this.`,
    },
  };
}

// ── Size ─────────────────────────────────────────────────────────────────

/** A figure's size in pixels at `dpi` (the exported image's size). */
export function figurePixelSize(size: FigureSize, dpi: number): { width: number; height: number } {
  return { width: Math.round(size.widthIn * dpi), height: Math.round(size.heightIn * dpi) };
}

/** The size a figure actually exports at: its size, unless that exceeds the
 *  pixel cap — then the largest fitting size in the same proportions (via
 *  `largestAt`, exactly like a single graph), with the reason to show the user.
 *  Never silently downscales: `capped` says so. */
export function figureExportSize(
  size: FigureSize,
  dpi: number,
): { width: number; height: number; capped: boolean; reason?: string } {
  const at96 = { width: size.widthIn * PX_PER_INCH, height: size.heightIn * PX_PER_INCH };
  const most = largestAt(at96, dpi);
  const capped = most.width < at96.width || most.height < at96.height;
  const px = { width: Math.round((most.width * dpi) / PX_PER_INCH), height: Math.round((most.height * dpi) / PX_PER_INCH) };
  return capped
    ? {
        ...px,
        capped: true,
        reason: `At ${dpi} DPI, the largest figure Titer exports is ${px.width} × ${px.height} px. Choose a lower resolution, or make the figure smaller.`,
      }
    : { ...px, capped: false };
}

/** A figure size as typed, within 1–20 in each dimension and an aspect ratio
 *  no more extreme than 4:1 — beyond that is almost certainly a typo. Returns
 *  the size to keep, or the reason it cannot be kept. */
export function validateFigureSize(size: FigureSize): { size?: FigureSize; reason?: string } {
  const { min, max } = FIGURE_SIZE_LIMITS;
  const widthIn = Math.min(max, Math.max(min, size.widthIn || 0));
  const heightIn = Math.min(max, Math.max(min, size.heightIn || 0));
  if (widthIn / heightIn > 4 || heightIn / widthIn > 4)
    return { reason: "A figure's width and height must be within 4× of each other." };
  if (widthIn !== size.widthIn || heightIn !== size.heightIn) {
    // The bounds in the preferred unit (seq 225 remainder L4): inches by
    // default, so this reads exactly as before until the user picks cm.
    const unit = loadMeasurementUnit();
    const shown = (inches: number) => (unit === "cm" ? `${Math.round(inches * 2.54 * 10) / 10}` : `${inches}`);
    return { reason: `Figure size must be between ${shown(min)} and ${shown(max)} ${unit === "cm" ? "cm" : "inches"} in each dimension.` };
  }
  return { size: { widthIn, heightIn } };
}

/** A resolution as saved, or the default when it is not one Titer offers. */
export function figureDpi(dpi: unknown): Resolution {
  return typeof dpi === "string" && FIGURE_RESOLUTIONS.includes(dpi as Resolution) ? (dpi as Resolution) : DEFAULT_FIGURE_DPI;
}

// ── Layout geometry ──────────────────────────────────────────────────────

/** Where a panel sits in the exported image: its cell's rectangle, in pixels
 *  at `dpi`. Same-span panels get the same cell size; panels align on the
 *  grid by cell edge (their axes are independent — the plan promises no shared
 *  axes). */
export function panelRects(
  panels: FigurePanel[],
  grid: FigureGrid,
  size: FigureSize,
  dpi: number,
): { panel: FigurePanel; x: number; y: number; width: number; height: number }[] {
  const { width, height } = figurePixelSize(size, dpi);
  const cellW = width / grid.cols;
  const cellH = height / grid.rows;
  return panels.map((panel) => ({
    panel,
    x: Math.round(panel.col * cellW),
    y: Math.round(panel.row * cellH),
    width: Math.round(panel.colSpan * cellW),
    height: Math.round(panel.rowSpan * cellH),
  }));
}

/** A panel's size as Plotly sees it: the size the exporter hands to
 *  `Plotly.react` and `Plotly.toImage` for that panel. Plotly's `toImage`
 *  multiplies width/height by its `scale` (dpi/96), so this must be the
 *  rectangle in Plotly's own 96-DPI layout units — handing it the rectangle
 *  (already in DPI pixels) scales twice, and at 600 DPI a 3000×4500 panel
 *  becomes a 18750×28125 image, past what WebKit draws. */
export function panelPlotSize(rect: { width: number; height: number }, dpi: number): { width: number; height: number } {
  return {
    width: Math.round((rect.width * PX_PER_INCH) / dpi),
    height: Math.round((rect.height * PX_PER_INCH) / dpi),
  };
}

/** The same rectangles in points (an SVG's units): 1 pt = 1/72 in. */
export function panelRectsPt(
  panels: FigurePanel[],
  grid: FigureGrid,
  size: FigureSize,
): { panel: FigurePanel; x: number; y: number; width: number; height: number }[] {
  const cellW = (size.widthIn * PT_PER_INCH) / grid.cols;
  const cellH = (size.heightIn * PT_PER_INCH) / grid.rows;
  return panels.map((panel) => ({
    panel,
    x: panel.col * cellW,
    y: panel.row * cellH,
    width: panel.colSpan * cellW,
    height: panel.rowSpan * cellH,
  }));
}

// ── Shared legend ────────────────────────────────────────────────────────

/** Whether the figure may draw one shared legend: only when every panel's
 *  graph has the identical set of series, each in the identical colour. Same
 *  names in different colours would make a shared legend wrong, so that is
 *  refused too (edge case 7). `nodes` is the project's nodes, by id. */
export function sharedLegendCheck(
  panels: FigurePanel[],
  nodes: Record<string, ProjectNode>,
): { ok: boolean; reason?: string; entries?: { name: string; color: string }[] } {
  const graphPanels = panels.filter(isGraphPanel);
  if (graphPanels.length < 2) return { ok: false, reason: "A shared legend needs at least two panels." };
  let entries: { name: string; color: string }[] | null = null;
  for (const panel of graphPanels) {
    const graph = nodes[panel.graphId];
    if (!graph || graph.type !== "graph" || !graph.graphType || !graph.graphOptions)
      return { ok: false, reason: `Panel ${panel.label || "“" + (panel.graphName ?? panel.graphId) + "”"} has no graph to read a legend from.` };
    const table = graph.parentId ? nodes[graph.parentId] : undefined;
    if (!table?.data || !table.tableType)
      return { ok: false, reason: `Panel ${panel.label} has no table to read a legend from.` };
    const options = { ...DEFAULT_GRAPH_OPTIONS, ...graph.graphOptions };
    const names = graphSeries(graph.graphType, table.data, table.tableType, options);
    const paint = paintOf(options, names.length);
    const mine = names.map((name, i) => ({ name, color: paint.color(name, i) }));
    if (!entries) {
      entries = mine;
      continue;
    }
    const same =
      mine.length === entries.length &&
      mine.every((m, i) => m.name === entries![i].name && m.color.toLowerCase() === entries![i].color.toLowerCase());
    if (!same)
      return {
        ok: false,
        reason:
          mine.length !== entries.length || mine.some((m, i) => m.name !== entries![i].name)
            ? "Panels have different series — a shared legend would be wrong."
            : "Panels use different colours for the same series — a shared legend would be wrong.",
      };
  }
  return { ok: true, entries: entries ?? [] };
}

// ── Missing graphs ───────────────────────────────────────────────────────

/** Panels whose graph is gone (deleted, or from an older Titer): they stay as
 *  placeholders naming the graph, and export leaves their cell blank.
 *  Blank and image panels hold no graph, so they are never missing. */
export function missingPanels(panels: FigurePanel[], nodes: Record<string, ProjectNode>): FigurePanel[] {
  return panels.filter((p) => isGraphPanel(p) && (!nodes[p.graphId] || nodes[p.graphId].type !== "graph"));
}

// ── SVG composition ──────────────────────────────────────────────────────

/** Drop characters XML 1.0 cannot hold (C0 controls other than tab/LF/CR,
 *  U+FFFE/U+FFFF, lone surrogates): written raw they make the SVG invalid
 *  XML. Mirrors `stripInvalidXmlChars` in store/mcp-export.ts — keep the
 *  two in step. */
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

const escapeXml = (s: string) =>
  stripInvalidXmlChars(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A panel SVG's inner content, with its own outer `<svg …>` wrapper stripped
 *  (so it can sit inside the figure's parent SVG at the panel's offset). */
export function svgInner(svg: string): { inner: string; width: number; height: number } | null {
  const open = svg.match(/<svg[^>]*>/);
  const close = svg.lastIndexOf("</svg>");
  if (!open || close < 0) return null;
  const width = Number(/width="([\d.]+)"/.exec(open[0])?.[1]);
  const height = Number(/height="([\d.]+)"/.exec(open[0])?.[1]);
  if (!width || !height) return null;
  return { inner: svg.slice(open[0].length, close), width, height };
}

export interface ComposedPanelSvg {
  panel: FigurePanel;
  svg: string;
}

/** One parent SVG containing each panel's SVG at its grid offset, with the
 *  labels, per-panel titles, figure title and (when shared) the single legend
 *  drawn as SVG text — so the export stays vector and editable. Width/height
 *  are the figure size in points (10 in = 720 pt). A shared legend takes a
 *  strip below the grid, so the parent grows by 28 pt in that case. Image
 *  panels embed their picture (`<image>`, fitted to the cell without
 *  distortion); blank panels draw nothing but their label. The page is the
 *  figure's background colour (white when none is set). */
export function composeFigureSvg(
  panels: ComposedPanelSvg[],
  figure: {
    panels: FigurePanel[];
    grid: FigureGrid;
    figureSize: FigureSize;
    labelStyle: FigureLabelStyle;
    figureTitle: string;
    /** The figure title's own style (2.0.19 F13): omitted draws it in the
     *  defaults (the label size + 4, bold, default font). */
    figureTitleStyle?: TextStyle;
    sharedLegend: SharedLegend;
    figureBackground?: string;
  },
  sharedEntries?: { name: string; color: string }[],
): { svg: string; missing: number } {
  const widthPt = figure.figureSize.widthIn * PT_PER_INCH;
  const heightPt = figure.figureSize.heightIn * PT_PER_INCH;
  const legendStrip = figure.sharedLegend === "shared" && sharedEntries?.length ? 28 : 0;
  const { position, fontSizePt, bold } = figure.labelStyle;
  // A figure title takes a strip above the grid, so it never overlaps a panel.
  const titleStrip = figure.figureTitle ? fontSizePt + 16 : 0;
  const rects = panelRectsPt(figure.panels, figure.grid, figure.figureSize).map((r) => ({ ...r, y: r.y + titleStrip }));
  const rectOf = new Map(rects.map((r) => [r.panel, r]));
  const entryOf = new Map(panels.map((p) => [p.panel, p.svg]));
  const fontWeight = bold ? "bold" : "normal";
  // The figure's text face is the preferred default font (seq 225
  // remainder L3): Arial until the user picks another.
  const fontFamily = defaultFontFamily(loadDefaultFont());
  // The labels' face, ink, slant and underline (2.0.19 F13): the label
  // style's own, else the defaults above. A panel title takes its own
  // style where it has one, else the label style.
  const labelFamily = figure.labelStyle.fontFamily ?? fontFamily;
  const labelFill = figure.labelStyle.color ? ` fill="${escapeXml(figure.labelStyle.color)}"` : "";
  const labelSlant = figure.labelStyle.italic ? ' font-style="italic"' : "";
  const labelDecoration = figure.labelStyle.underline ? ' text-decoration="underline"' : "";
  const titleStyle = figure.figureTitleStyle;
  const titleFamily = titleStyle?.fontFamily ?? fontFamily;
  const titleSize = titleStyle?.fontSize ?? fontSizePt + 4;
  const titleWeight = titleStyle?.bold === false ? "normal" : "bold";
  const titleSlant = titleStyle?.italic ? ' font-style="italic"' : "";
  const titleDecoration = titleStyle?.underline ? ' text-decoration="underline"' : "";
  const titleFill = titleStyle?.color ? ` fill="${escapeXml(titleStyle.color)}"` : "";
  let missing = 0;
  const parts: string[] = [];
  if (figure.figureTitle)
    parts.push(
      `<text x="${widthPt / 2}" y="${fontSizePt + 6}" text-anchor="middle" font-family="${escapeXml(titleFamily)}" font-size="${titleSize}" font-weight="${titleWeight}"${titleSlant}${titleDecoration}${titleFill}>${escapeXml(figure.figureTitle)}</text>`,
    );
  for (const panel of figure.panels) {
    const rect = rectOf.get(panel);
    if (!rect) continue;
    if (panel.kind === "image" && panel.imageData) {
      parts.push(
        `<image href="${escapeXml(panel.imageData)}" x="${rect.x}" y="${rect.y}" width="${rect.width}" height="${rect.height}" preserveAspectRatio="xMidYMid meet"/>`,
      );
    } else if (isGraphPanel(panel) || panel.kind === "results") {
      const svg = entryOf.get(panel);
      const inner = svg ? svgInner(svg) : null;
      if (!inner) {
        // The graph is gone, or its SVG couldn't be read: the cell stays
        // blank (counted, not failed).
        missing++;
      } else {
        parts.push(
          `<svg x="${rect.x}" y="${rect.y}" width="${rect.width}" height="${rect.height}" viewBox="0 0 ${inner.width} ${inner.height}">${inner.inner}</svg>`,
        );
      }
    }
    // Every panel — graph, image or blank — keeps its label and title, in
    // the label style (2.0.19 F13); a panel title takes its own style
    // where it has one.
    const labelX =
      position === "top-right" ? rect.x + rect.width - 6 : position === "above-panel" ? rect.x + rect.width / 2 : rect.x + 6;
    const anchor = position === "top-right" ? "end" : position === "above-panel" ? "middle" : "start";
    parts.push(
      `<text x="${labelX}" y="${rect.y + fontSizePt + 2}" text-anchor="${anchor}" font-family="${escapeXml(labelFamily)}" font-size="${fontSizePt}" font-weight="${fontWeight}"${labelSlant}${labelDecoration}${labelFill}>${escapeXml(panel.label)}</text>`,
    );
    if (panel.title) {
      const t = panel.titleStyle;
      const pFamily = t?.fontFamily ?? labelFamily;
      const pSize = t?.fontSize ?? fontSizePt;
      const pWeight = t?.bold !== undefined ? (t.bold ? "bold" : "normal") : fontWeight;
      const pSlant = (t?.italic ?? figure.labelStyle.italic) ? ' font-style="italic"' : "";
      const pDecoration = (t?.underline ?? figure.labelStyle.underline) ? ' text-decoration="underline"' : "";
      const pFill = t?.color ? ` fill="${escapeXml(t.color)}"` : labelFill;
      parts.push(
        `<text x="${rect.x + rect.width / 2}" y="${rect.y + fontSizePt * 2 + 8}" text-anchor="middle" font-family="${escapeXml(pFamily)}" font-size="${pSize}" font-weight="${pWeight}"${pSlant}${pDecoration}${pFill}>${escapeXml(panel.title)}</text>`,
      );
    }
  }
  if (legendStrip && sharedEntries) {
    const swatch = 10;
    const gap = 6;
    const widths = sharedEntries.map((e) => swatch + gap + e.name.length * (fontSizePt * 0.6));
    const total = widths.reduce((a, b) => a + b, 0) + gap * (sharedEntries.length - 1);
    let x = (widthPt - total) / 2;
    const y = titleStrip + heightPt + 18;
    sharedEntries.forEach((e, i) => {
      parts.push(
        `<rect x="${x}" y="${y - fontSizePt + 2}" width="${swatch}" height="${swatch}" fill="${escapeXml(e.color)}"/>`,
        `<text x="${x + swatch + gap}" y="${y}" font-family="${escapeXml(fontFamily)}" font-size="${fontSizePt}">${escapeXml(e.name)}</text>`,
      );
      x += widths[i] + gap;
    });
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPt}pt" height="${heightPt + legendStrip + titleStrip}pt" viewBox="0 0 ${widthPt} ${heightPt + legendStrip + titleStrip}">` +
    `<rect x="0" y="0" width="${widthPt}" height="${heightPt + legendStrip + titleStrip}" fill="${escapeXml(figure.figureBackground ?? "#ffffff")}"/>` +
    parts.join("") +
    `</svg>`;
  return { svg, missing };
}

/** A label position's name, as the editor shows it. */
export const LABEL_POSITIONS: { value: LabelPosition; label: string }[] = [
  { value: "top-left", label: "Top left" },
  { value: "top-right", label: "Top right" },
  { value: "above-panel", label: "Above panel" },
];

// ── Context menus (seq 724) ──────────────────────────────────────────────
// A panel is a grid cell, not a free object: there is no z-order, so
// Bring to Front / Send to Back don't apply. What a right-click offers
// is the panel's own actions plus the figure's add actions; an empty
// cell offers the adds. Descriptors only — the view maps ids to actions,
// so the menu's shape is pinned without a native menu.

export type FigureMenuItem =
  | { id: string; label: string; enabled?: boolean }
  | { id: string; label: string; items: FigureMenuItem[] };

/** The Add Graph submenu: every graph not already in the figure. */
const addGraphItem = (available: { id: string; name: string }[]): FigureMenuItem => ({
  id: "add-graph",
  label: "Add Graph",
  items: available.length
    ? available.map((g) => ({ id: `add-graph:${g.id}`, label: g.name }))
    : [{ id: "add-graph:none", label: "All graphs are already in this figure", enabled: false }],
});

/** The Add Results Panel submenu (seq 324): every analysis in the
 *  project. Unlike graphs, an analysis may back several panels — each
 *  is the same live table seen again. */
const addResultsItem = (analyses: { id: string; name: string }[]): FigureMenuItem => ({
  id: "add-results",
  label: "Add Results Panel",
  items: analyses.length
    ? analyses.map((a) => ({ id: `add-results:${a.id}`, label: a.name }))
    : [{ id: "add-results:none", label: "No analyses in this project yet", enabled: false }],
});

/** A panel's right-click menu. `graphName` is set for a graph panel
 *  whose graph still exists (Open Graph); a linked image panel gets
 *  Locate Image…; every panel can be duplicated (a graph panel's copy
 *  duplicates the graph — a graph appears in a figure only once),
 *  retitled, relabeled, and deleted. */
export function figurePanelMenu(
  panel: FigurePanel,
  available: { id: string; name: string }[],
  graphName?: string,
  analyses: { id: string; name: string }[] = [],
): FigureMenuItem[] {
  const items: FigureMenuItem[] = [];
  if (isGraphPanel(panel) && graphName) items.push({ id: "open-graph", label: "Open Graph" });
  if (panel.kind === "results" && panel.analysisId && analyses.some((a) => a.id === panel.analysisId))
    items.push({ id: "open-analysis", label: "Open Analysis" });
  if (panel.kind === "image" && panel.image) items.push({ id: "locate-image", label: "Locate Image…" });
  items.push(
    addGraphItem(available),
    { id: "add-image", label: "Add Image…" },
    { id: "add-linked-image", label: "Link Image…" },
    addResultsItem(analyses),
    { id: "add-blank", label: "Add Blank Panel" },
    { id: "duplicate-panel", label: "Duplicate Panel" },
    { id: "panel-title", label: "Panel Title…" },
    { id: "panel-label", label: "Panel Label…" },
    { id: "delete-panel", label: "Delete Panel" },
  );
  return items;
}

/** An empty cell's right-click menu: the adds, placed in that cell. */
export function figureCellMenu(
  available: { id: string; name: string }[],
  analyses: { id: string; name: string }[] = [],
): FigureMenuItem[] {
  return [
    addGraphItem(available),
    { id: "add-image", label: "Add Image…" },
    { id: "add-linked-image", label: "Link Image…" },
    addResultsItem(analyses),
    { id: "add-blank", label: "Add Blank Panel" },
  ];
}

// ── Journal Sizing & Multi-Panel Typography Harmonization (G3-2) ─────────

/** Compute exact FigureSize (inches) for a journal preset and column span.
 *  A non-finite or non-positive height (or preset width) is rejected
 *  loudly (sweep 173 C7): Math.max/min propagate NaN, so a NaN height
 *  used to sail through as a NaN figure size. */
export function figureSizeForJournal(
  preset: JournalPreset,
  span: JournalSpan,
  heightMm?: number,
): FigureSize {
  if (heightMm !== undefined && (!Number.isFinite(heightMm) || heightMm <= 0)) {
    throw new RangeError(`Figure height must be a positive number of millimetres, not ${heightMm}.`);
  }
  const presetWidthMm = journalWidthMm(preset, span);
  if (!Number.isFinite(presetWidthMm) || presetWidthMm <= 0) {
    throw new RangeError(`Journal preset width must be positive, not ${presetWidthMm} mm.`);
  }
  const widthIn = presetWidthMm / MM_PER_INCH;
  const maxHeightIn = preset.maxHeightMm
    ? Math.min(FIGURE_SIZE_LIMITS.max, preset.maxHeightMm / MM_PER_INCH)
    : FIGURE_SIZE_LIMITS.max;
  const rawHeightIn = heightMm !== undefined ? heightMm / MM_PER_INCH : widthIn * 0.75;
  const heightIn = Math.max(FIGURE_SIZE_LIMITS.min, Math.min(maxHeightIn, rawHeightIn));
  return {
    widthIn: Math.round(widthIn * 10000) / 10000,
    heightIn: Math.round(heightIn * 10000) / 10000,
  };
}

/** Produce per-graph option patches that harmonize fonts, axis/tick sizes, and
 *  line weights across all graph panels in a figure (preserving titles, ranges,
 *  and data). Does not mutate input objects.
 *
 *  The point sizes convert at the nominal 96 DPI draw size
 *  (`journalLabelPx`): the printed size on the composed figure also
 *  depends on each panel's geometry (its cell of the figure vs the
 *  graph's own draw size), which this patch does not know — so the
 *  harmonized sizes are nominal, and `auditFigureJournalCompliance`
 *  on the composed figure is the check that counts (sweep 173 C7).
 *  Non-finite/non-positive sizes and a graph appearing in two panels
 *  (whose second patch would silently overwrite the first) throw. */
export function harmonizeFigurePanels(
  panels: readonly FigurePanel[],
  graphsById: Record<string, GraphOptions>,
  opts: { fontFamily?: string; axisLabelPt: number; tickLabelPt: number; lineWidth?: number },
): Record<string, Partial<GraphOptions>> {
  for (const [label, pt] of [
    ["axisLabelPt", opts.axisLabelPt],
    ["tickLabelPt", opts.tickLabelPt],
  ] as const) {
    if (!Number.isFinite(pt) || pt <= 0) {
      throw new RangeError(`Harmonize ${label} must be a positive point size, not ${pt}.`);
    }
  }
  if (opts.lineWidth !== undefined && (!Number.isFinite(opts.lineWidth) || opts.lineWidth <= 0)) {
    throw new RangeError(`Harmonize lineWidth must be positive, not ${opts.lineWidth}.`);
  }
  const patches: Record<string, Partial<GraphOptions>> = {};
  const tickPx = Math.round(journalLabelPx(opts.tickLabelPt) * 100) / 100;
  const axisPx = Math.round(journalLabelPx(opts.axisLabelPt) * 100) / 100;
  for (const panel of panels) {
    if (!isGraphPanel(panel)) continue;
    const current = graphsById[panel.graphId];
    if (!current) continue;
    const patch: Partial<GraphOptions> = {
      fontSize: tickPx,
      xLabelStyle: {
        ...(current.xLabelStyle ?? {}),
        fontSize: axisPx,
        ...(opts.fontFamily ? { fontFamily: opts.fontFamily } : {}),
      },
      yLabelStyle: {
        ...(current.yLabelStyle ?? {}),
        fontSize: axisPx,
        ...(opts.fontFamily ? { fontFamily: opts.fontFamily } : {}),
      },
    };
    if (opts.fontFamily) patch.fontFamily = opts.fontFamily;
    if (opts.lineWidth !== undefined) patch.lineWidth = opts.lineWidth;
    if (patches[panel.graphId] !== undefined) {
      throw new Error(
        `Graph "${panel.graphId}" appears in more than one panel; harmonizing would overwrite its own patch.`,
      );
    }
    patches[panel.graphId] = patch;
  }
  return patches;
}

/** Audit a figure's printed width and panel font sizes against a journal preset.
 *  `panelFontsPt` are the panels' tick-label sizes; `axisLabelFontsPt`,
 *  when given, are audited against the preset's axis-label size too
 *  (sweep 173 C7 — tick minimum alone let undersized axis labels pass).
 *  Any non-finite input fails the audit: NaN comparisons are all false,
 *  so a NaN width/font used to audit ok:true. */
export function auditFigureJournalCompliance(
  figureSize: FigureSize,
  preset: JournalPreset,
  span: JournalSpan,
  panelFontsPt: readonly number[],
  axisLabelFontsPt?: readonly number[],
): { ok: boolean; widthPt: number; targetWidthPt: number; warnings: string[] } {
  const widthPt = Math.round(figureSize.widthIn * PT_PER_INCH * 100) / 100;
  const targetWidthPt = Math.round(((journalWidthMm(preset, span) / MM_PER_INCH) * PT_PER_INCH) * 100) / 100;
  const warnings: string[] = [];

  if (!Number.isFinite(figureSize.widthIn) || figureSize.widthIn <= 0) {
    warnings.push(`Figure width (${figureSize.widthIn} in) is not a positive size.`);
  }
  if (!Number.isFinite(figureSize.heightIn) || figureSize.heightIn <= 0) {
    warnings.push(`Figure height (${figureSize.heightIn} in) is not a positive size.`);
  }

  if (Math.abs(widthPt - targetWidthPt) > 0.5) {
    warnings.push(
      `Figure width (${widthPt.toFixed(2)} pt) differs from ${preset.label} ${span} target (${targetWidthPt.toFixed(2)} pt).`,
    );
  }
  if (preset.maxHeightMm) {
    const heightMm = figureSize.heightIn * MM_PER_INCH;
    if (heightMm > preset.maxHeightMm + 0.5) {
      warnings.push(
        `Figure height (${heightMm.toFixed(1)} mm) exceeds ${preset.label} max (${preset.maxHeightMm} mm).`,
      );
    }
  }
  for (const pt of panelFontsPt) {
    if (!Number.isFinite(pt) || pt <= 0) {
      warnings.push(`Panel font size (${pt} pt) is not a positive size.`);
    } else if (pt < preset.tickLabelPt) {
      warnings.push(
        `Panel font size (${pt} pt) is below ${preset.label} minimum tick size (${preset.tickLabelPt} pt).`,
      );
    }
  }
  for (const pt of axisLabelFontsPt ?? []) {
    if (!Number.isFinite(pt) || pt <= 0) {
      warnings.push(`Axis label font size (${pt} pt) is not a positive size.`);
    } else if (pt < preset.axisLabelPt) {
      warnings.push(
        `Axis label font size (${pt} pt) is below ${preset.label} axis label size (${preset.axisLabelPt} pt).`,
      );
    }
  }
  return { ok: warnings.length === 0, widthPt, targetWidthPt, warnings };
}
