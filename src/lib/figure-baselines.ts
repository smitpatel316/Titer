// Pure plot-area baseline & margin equalizer for multi-panel publication figures (Roadmap G3-2b).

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
  const dpi = opts.dpi ?? 96;
  const gapMm = opts.gapMm ?? 4;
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
    const plotWidthPx = cellWidthPx - marginLeft - marginRight;
    const plotHeightPx = cellHeightPx - marginTop - marginBottom;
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
