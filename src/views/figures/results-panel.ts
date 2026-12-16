// A live-results figure panel (seq 324): a panel bound to an analysis
// node by id, drawing that analysis's results table. Unfrozen, the
// panel reads the analysis node's cached result on every render, so a
// recompute (data edit, re-run) moves the panel in the same dispatch —
// it is a reference, never a snapshot image. Frozen, the figure's own
// snapshot (`frozenResultsByAnalysis`, written by the freeze action)
// stands until unfreeze. The editor table and the export table figure
// below build on the one `resultsPanelTable`, so what the panel shows
// is what a figure export draws. Pure logic (no React): the tests
// drive these functions directly.
import type { FigurePanel, ProjectNode } from "../../store/types";
import type { AnalysisResult, StatRow } from "../../stats/types";
import type { PluginAnalysisResult } from "../../plugins/registry";
import { num, pValue } from "../../lib/format";
import type { GraphFigure } from "../graphs";

/** The results table a panel draws: the analysis's Statistic rows,
 *  formatted exactly as the analysis sheet formats them (`num` for
 *  values, `pValue` for rows flagged as P values). A result with no
 *  stats rows (a plugin result, or one not computed yet) draws the
 *  header alone — its panel body says so separately. */
export function resultsPanelTable(result: { stats?: readonly StatRow[] } | null | undefined): {
  header: string[];
  rows: string[][];
} {
  const rows = (result?.stats ?? []).map((s) => [s.label, s.p ? pValue(s.value) : num(s.value)]);
  return { header: ["Statistic", "Value"], rows };
}

/** The result a results panel draws right now: the figure's frozen
 *  snapshot while the figure is frozen and holds one for this panel's
 *  analysis, else the bound analysis node's live cached result.
 *  Undefined when the panel binds nothing, the analysis is gone, or it
 *  has not computed in this session — the panel then shows a
 *  placeholder naming what is missing. */
export function resultsPanelResult(
  panel: FigurePanel,
  figure: ProjectNode | undefined,
  nodes: Record<string, ProjectNode>,
): AnalysisResult | PluginAnalysisResult | undefined {
  const analysisId = panel.analysisId;
  if (!analysisId) return undefined;
  // Frozen is strict: the snapshot stands, and a panel that held no
  // computed result at freeze time draws its placeholder rather than
  // quietly following the live analysis the freeze was meant to pin.
  if (figure?.frozen) return figure.frozenResultsByAnalysis?.[analysisId];
  const node = nodes[analysisId];
  return node?.type === "analysis" ? node.cachedResult : undefined;
}

/** The export figure of a results panel: one Plotly table trace over
 *  the same cells the editor draws, at the panel's pixel size. */
export function resultsPanelFigure(
  result: { stats?: readonly StatRow[] } | null | undefined,
  size: { width: number; height: number },
): GraphFigure {
  const { header, rows } = resultsPanelTable(result);
  return {
    data: [
      {
        type: "table",
        header: {
          values: header,
          fillcolor: "#E8EAED",
          align: ["left", "right"],
          line: { width: 1, color: "#C9CDD2" },
          font: { size: 13, color: "#111827" },
        },
        cells: {
          values: [
            rows.map((r) => r[0]),
            rows.map((r) => r[1]),
          ],
          align: ["left", "right"],
          fillcolor: rows.map((_, i) => (i % 2 ? "#F4F5F7" : "white")),
          line: { width: 1, color: "#C9CDD2" },
          font: { size: 13, color: "#111827" },
        },
        columnwidth: [2, 1],
      },
    ],
    layout: {
      width: size.width,
      height: size.height,
      margin: { l: 4, r: 4, t: 4, b: 4 },
      paper_bgcolor: "rgba(0,0,0,0)",
    },
  } as GraphFigure;
}
