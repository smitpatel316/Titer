// Pure plot-area baseline & margin equalizer for multi-panel publication figures (Roadmap G3-2b).
// Not yet wired into the figure UI (sweep 175 B1) — tested library only.

export interface PanelMarginSpec {
  panelId: string;
  row: number;
  col: number;
  leftPx: number;
  rightPx: number;
  topPx: number;
  bottomPx: number;
}

export interface EqualizedPanelLayout {
  panelId: string;
  row: number;
  col: number;
  marginLeft: number;
  marginRight: number;
  marginTop: number;
  marginBottom: number;
  plotWidthPx: number;
  plotHeightPx: number;
}

export interface FigureBaselineResult {
  journalId: string | null;
  figureWidthMm: number;
  figureWidthPt: number;
  figureHeightMm: number;
  panels: EqualizedPanelLayout[];
  maxRowBaselineDeltaPx: number;
  warnings: string[];
}

const MM_PER_IN = 25.4;
const PT_PER_IN = 72;

/** Equalize per-column horizontal and per-row vertical margins so adjacent panels share plot-area baselines. */
export function equalizeFigureBaselines(
  specs: readonly PanelMarginSpec[],
  opts: {
    rows: number;
    cols: number;
    widthMm: number;
    heightMm: number;
    dpi?: number;
    gapMm?: number;
    journalId?: string;
  },
): FigureBaselineResult {
  // Validate inputs (sweep 175 B10): NaN/negative margins or a
  // fractional/zero grid used to produce NaN layouts silently.
  if (!Number.isInteger(opts.rows) || opts.rows < 1 || !Number.isInteger(opts.cols) || opts.cols < 1)
    throw new Error("Figure baselines rows/cols must be positive integers.");
  // Uncapped, rows: 1e9 allocated billion-entry margin arrays (E21).
  if (opts.rows > 64 || opts.cols > 64 || opts.rows * opts.cols > 4096)
    throw new Error("Figure baselines grid is too large (max 64x64 / 4096 cells).");
  if (!Number.isFinite(opts.widthMm) || opts.widthMm <= 0 || !Number.isFinite(opts.heightMm) || opts.heightMm <= 0)
    throw new Error("Figure baselines widthMm/heightMm must be positive finite numbers.");
  const dpi = opts.dpi ?? 96;
  const gapMm = opts.gapMm ?? 4;
  if (!Number.isFinite(dpi) || dpi <= 0) throw new Error("Figure baselines dpi must be a positive finite number.");
  if (!Number.isFinite(gapMm) || gapMm < 0) throw new Error("Figure baselines gapMm must be a non-negative finite number.");
  const seenPanelIds = new Set<string>();
  const seenCells = new Set<string>();
  for (const spec of specs) {
    if (seenPanelIds.has(spec.panelId))
      throw new Error(`Figure baselines duplicate panelId "${spec.panelId}".`);
    seenPanelIds.add(spec.panelId);
    const cell = `${spec.row},${spec.col}`;
    if (seenCells.has(cell))
      throw new Error(`Figure baselines two panels share cell ${cell}.`);
    seenCells.add(cell);
    if (!Number.isInteger(spec.row) || spec.row < 0 || spec.row >= opts.rows ||
        !Number.isInteger(spec.col) || spec.col < 0 || spec.col >= opts.cols)
      throw new Error(`Figure baselines panel "${spec.panelId}" row/col is outside the ${opts.rows}x${opts.cols} grid.`);
    for (const [k, v] of [["leftPx", spec.leftPx], ["rightPx", spec.rightPx], ["topPx", spec.topPx], ["bottomPx", spec.bottomPx]] as const)
      if (!Number.isFinite(v) || v < 0)
        throw new Error(`Figure baselines panel "${spec.panelId}" ${k} must be a non-negative finite number.`);
  }
  const mmToPx = (mm: number) => (mm / MM_PER_IN) * dpi;
  const figureWidthPt = Math.round(((opts.widthMm * PT_PER_IN) / MM_PER_IN) * 100) / 100;

  const colLeft = new Array<number>(opts.cols).fill(0);
  const colRight = new Array<number>(opts.cols).fill(0);
  const rowTop = new Array<number>(opts.rows).fill(0);
  const rowBottom = new Array<number>(opts.rows).fill(0);

  for (const s of specs) {
    if (s.col >= 0 && s.col < opts.cols) {
      colLeft[s.col] = Math.max(colLeft[s.col]!, s.leftPx);
      colRight[s.col] = Math.max(colRight[s.col]!, s.rightPx);
    }
    if (s.row >= 0 && s.row < opts.rows) {
      rowTop[s.row] = Math.max(rowTop[s.row]!, s.topPx);
      rowBottom[s.row] = Math.max(rowBottom[s.row]!, s.bottomPx);
    }
  }

  const cellWidthPx = (mmToPx(opts.widthMm) - mmToPx(gapMm) * Math.max(0, opts.cols - 1)) / Math.max(1, opts.cols);
  const cellHeightPx = (mmToPx(opts.heightMm) - mmToPx(gapMm) * Math.max(0, opts.rows - 1)) / Math.max(1, opts.rows);

  const warnings: string[] = [];
  const panels: EqualizedPanelLayout[] = specs.map((s) => {
    const marginLeft = colLeft[s.col] ?? s.leftPx;
    const marginRight = colRight[s.col] ?? s.rightPx;
    const marginTop = rowTop[s.row] ?? s.topPx;
    const marginBottom = rowBottom[s.row] ?? s.bottomPx;
    // Clamp, never return a negative plot area (E21); the cramped
    // warning below still fires on the clamped 0.
    const plotWidthPx = Math.max(0, cellWidthPx - marginLeft - marginRight);
    const plotHeightPx = Math.max(0, cellHeightPx - marginTop - marginBottom);
    if (plotWidthPx < 40 || plotHeightPx < 40) {
      warnings.push(
        `Panel “${s.panelId}” plot area is cramped (${Math.round(plotWidthPx)}×${Math.round(plotHeightPx)} px); reduce margins or widen figure.`,
      );
    }
    return {
      panelId: s.panelId,
      row: s.row,
      col: s.col,
      marginLeft,
      marginRight,
      marginTop,
      marginBottom,
      plotWidthPx,
      plotHeightPx,
    };
  });

  // Compute max baseline delta across panels in the same row (both bottom and top should now be 0).
  let maxRowBaselineDeltaPx = 0;
  for (let r = 0; r < opts.rows; r++) {
    const rowPanels = panels.filter((p) => p.row === r);
    if (rowPanels.length < 2) continue;
    const bottoms = rowPanels.map((p) => p.marginBottom);
    const tops = rowPanels.map((p) => p.marginTop);
    maxRowBaselineDeltaPx = Math.max(
      maxRowBaselineDeltaPx,
      Math.max(...bottoms) - Math.min(...bottoms),
      Math.max(...tops) - Math.min(...tops),
    );
  }

  return {
    journalId: opts.journalId ?? null,
    figureWidthMm: opts.widthMm,
    figureWidthPt,
    figureHeightMm: opts.heightMm,
    panels,
    maxRowBaselineDeltaPx,
    warnings,
  };
}
