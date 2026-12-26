// Pure drug-combination synergy heatmap geometry & Plotly figure builder (Roadmap S2-4b).
//
// Zero React/Plotly runtime dependencies (mirrors src/views/graphs/funnel-plot.ts).
// Transforms SynergyInput + DrugSynergyResult into centered diverging heatmap
// coordinates, formatted cell annotations, peak synergy/antagonism markers,
// Sweep 173 unidentifiability warnings, and ready-to-render Plotly traces/layout.
// Not yet wired into a graph view (sweep 175 B1) — tested library only.
import type { DrugSynergyResult, SynergyInput } from "../../stats/grouped/drug-synergy";

export type SynergyModel = "bliss" | "hsa" | "loewe" | "zip";
export type SynergyPalette = "rdbu-diverging" | "okabe-diverging";

export interface SynergyHeatmapOptions {
  model?: SynergyModel;
  palette?: SynergyPalette;
  drugAName?: string;
  drugBName?: string;
  unitA?: string;
  unitB?: string;
  title?: string;
  showAnnotations?: boolean;
}

export interface SynergyPeakCell {
  row: number;
  col: number;
  doseA: number;
  doseB: number;
  labelA: string;
  labelB: string;
  score: number;
}

export interface SynergyPlotlyAnnotation {
  x: string;
  y: string;
  text: string;
  showarrow: false;
  font: { color: string; size: number };
}

export interface SynergyHeatmapData {
  model: SynergyModel;
  palette: SynergyPalette;
  classification: "synergistic" | "additive" | "antagonistic";
  meanScore: number;
  maxScore: number;
  minScore: number;
  zMin: number;
  zMax: number;
  xLabels: string[];
  yLabels: string[];
  /** null = non-finite/missing delta: a gap, never plotted as 0/additive (B5). */
  zMatrix: (number | null)[][];
  textMatrix: string[][];
  peakSynergy: SynergyPeakCell | null;
  peakAntagonism: SynergyPeakCell | null;
  unidentifiable: boolean;
  warning: string | null;
  colorscale: [number, string][];
  plotlyData: Record<string, unknown>[];
  plotlyLayout: Record<string, unknown>;
}

const MODEL_LABELS: Record<SynergyModel, string> = {
  bliss: "Bliss Independence",
  hsa: "Highest Single Agent (HSA)",
  loewe: "Loewe Additivity",
  zip: "Zero Interaction Potency (ZIP)",
};

const PALETTES: Record<SynergyPalette, [number, string][]> = {
  "rdbu-diverging": [
    [0, "#2166ac"],
    [0.25, "#67a9cf"],
    [0.5, "#f7f7f7"],
    [0.75, "#ef8a62"],
    [1, "#b2182b"],
  ],
  "okabe-diverging": [
    [0, "#0072b2"],
    [0.25, "#56b4e9"],
    [0.5, "#f5f5f5"],
    [0.75, "#f0a254"],
    [1, "#d55e00"],
  ],
};

function fmtDose(v: number, sigFigs = 4): string {
  if (!Number.isFinite(v)) return String(v);
  if (v === 0) return "0";
  if (Math.abs(v) >= 1000 || Math.abs(v) < 0.01) return v.toExponential(Math.max(1, sigFigs - 3));
  return String(Number(v.toPrecision(sigFigs)));
}

/** Dose labels that never collide (sweep 175 B6): 4 sig figs merged
 *  e.g. 1.0001/1.0002 into one category; raise precision until the
 *  labels are unique, falling back to the exact value. */
function uniqueDoseLabels(doses: readonly number[]): string[] {
  for (const sig of [4, 6, 8, 10, 12, 15]) {
    const labels = doses.map((v) => fmtDose(v, sig));
    if (new Set(labels).size === labels.length) return labels;
  }
  return doses.map((v) => String(v));
}

function fmtSigned(v: number): string {
  if (!Number.isFinite(v)) return "—";
  const rounded = Math.abs(v) < 0.05 ? 0 : v;
  const fixed = rounded.toFixed(1);
  return rounded > 0 ? `+${fixed}` : fixed;
}

/** Build centered diverging synergy heatmap geometry and Plotly config. */
export function buildSynergyHeatmapData(
  input: SynergyInput,
  result: DrugSynergyResult,
  opts?: SynergyHeatmapOptions,
): SynergyHeatmapData {
  const model: SynergyModel = opts?.model ?? "bliss";
  const palette: SynergyPalette = opts?.palette ?? "rdbu-diverging";
  const drugAName = opts?.drugAName ?? "Drug A";
  const drugBName = opts?.drugBName ?? "Drug B";
  const unitA = opts?.unitA ? ` (${opts.unitA})` : "";
  const unitB = opts?.unitB ? ` (${opts.unitB})` : "";
  const showAnnotations = opts?.showAnnotations ?? true;

  const summary = result[model];
  // Dimension check (sweep 175 B6): a delta matrix that does not match
  // the dose grid used to read doses/labels out of bounds silently.
  if (
    summary.deltaMatrix.length !== input.dosesA.length ||
    summary.deltaMatrix.some((row) => !Array.isArray(row) || row.length !== input.dosesB.length)
  )
    throw new Error(
      `Synergy delta matrix dimensions (${summary.deltaMatrix.length}x${summary.deltaMatrix[0]?.length ?? 0}) ` +
        `do not match the dose grid (${input.dosesA.length}x${input.dosesB.length}).`,
    );
  const zMatrix = summary.deltaMatrix.map((row) => row.map((v) => (Number.isFinite(v) ? v : null)));
  const xLabels = uniqueDoseLabels(input.dosesB);
  const yLabels = uniqueDoseLabels(input.dosesA);
  const textMatrix = summary.deltaMatrix.map((row) => row.map(fmtSigned));

  let maxAbs = 0;
  let peakSynergy: SynergyPeakCell | null = null;
  let peakAntagonism: SynergyPeakCell | null = null;

  for (let r = 0; r < zMatrix.length; r++) {
    for (let c = 0; c < (zMatrix[r]?.length ?? 0); c++) {
      const raw = summary.deltaMatrix[r]?.[c];
      if (raw == null || !Number.isFinite(raw)) continue;
      const absVal = Math.abs(raw);
      if (absVal > maxAbs) maxAbs = absVal;
      const cell: SynergyPeakCell = {
        row: r,
        col: c,
        doseA: input.dosesA[r]!,
        doseB: input.dosesB[c]!,
        labelA: yLabels[r]!,
        labelB: xLabels[c]!,
        score: raw,
      };
      if (!peakSynergy || raw > peakSynergy.score) peakSynergy = cell;
      if (!peakAntagonism || raw < peakAntagonism.score) peakAntagonism = cell;
    }
  }

  const zBound = Math.max(10, Math.ceil(maxAbs / 5) * 5);
  const zMin = -zBound;
  const zMax = zBound;
  // Copy: callers mutating the returned scale must not corrupt the shared constant (B6).
  const colorscale: [number, string][] = PALETTES[palette].map(([stop, color]) => [stop, color]);
  const unidentifiable = summary.unidentifiable === true;
  const warning = unidentifiable
    ? `${MODEL_LABELS[model]} is unidentifiable on this dose grid (requires >= 3 positive doses per drug to fit Hill curves). Scores should not be interpreted.`
    : null;

  const annotations: SynergyPlotlyAnnotation[] = [];
  if (showAnnotations) {
    for (let r = 0; r < zMatrix.length; r++) {
      for (let c = 0; c < (zMatrix[r]?.length ?? 0); c++) {
        const val = zMatrix[r]![c]!;
        if (val === null) continue; // gap cell: no score annotation (B5)
        const dark = Math.abs(val) / zBound > 0.62;
        annotations.push({
          x: xLabels[c]!,
          y: yLabels[r]!,
          text: textMatrix[r]![c]!,
          showarrow: false,
          font: { color: dark ? "#ffffff" : "#111827", size: 11 },
        });
      }
    }
  }

  const heatmapTrace: Record<string, unknown> = {
    type: "heatmap",
    x: xLabels,
    y: yLabels,
    z: zMatrix,
    zmin: zMin,
    zmax: zMax,
    zmid: 0,
    colorscale,
    colorbar: { title: { text: `${MODEL_LABELS[model]} Δ` } },
    hovertemplate: `${drugBName}: %{x}${unitB}<br>${drugAName}: %{y}${unitA}<br>Score: %{z:.2f}<extra></extra>`,
  };

  const plotlyData: Record<string, unknown>[] = [heatmapTrace];
  if (peakSynergy && !unidentifiable && peakSynergy.score > 0) {
    plotlyData.push({
      type: "scatter",
      mode: "markers",
      name: "Peak synergy",
      x: [peakSynergy.labelB],
      y: [peakSynergy.labelA],
      marker: { symbol: "star-open", size: 18, color: "#111827", line: { width: 2 } },
      hovertemplate: `Peak synergy: ${fmtSigned(peakSynergy.score)}<br>${drugAName}: %{y}${unitA}, ${drugBName}: %{x}${unitB}<extra></extra>`,
    });
  }

  if (peakAntagonism && !unidentifiable && peakAntagonism.score < 0) {
    plotlyData.push({
      type: "scatter",
      mode: "markers",
      name: "Peak antagonism",
      x: [peakAntagonism.labelB],
      y: [peakAntagonism.labelA],
      marker: { symbol: "diamond-open", size: 16, color: "#111827", line: { width: 2 } },
      hovertemplate: `Peak antagonism: ${fmtSigned(peakAntagonism.score)}<br>${drugAName}: %{y}${unitA}, ${drugBName}: %{x}${unitB}<extra></extra>`,
    });
  }
  if (warning) {
    // The warning must reach the rendered figure, not just the data
    // object (sweep 175 B5): a paper-space annotation above the plot,
    // plus the title suffix below.
    (annotations as unknown[]).push({
      xref: "paper",
      yref: "paper",
      x: 0,
      y: 1.06,
      xanchor: "left",
      text: `⚠ ${warning}`,
      showarrow: false,
      font: { color: "#b2182b", size: 11 },
    });
  }

  const plotlyLayout: Record<string, unknown> = {
    title: {
      text:
        (opts?.title ??
          `${drugAName} × ${drugBName} — ${MODEL_LABELS[model]} (${summary.classification}, mean ${fmtSigned(summary.meanScore)})`) +
        (unidentifiable ? " — ⚠ unidentifiable, do not interpret" : ""),
    },
    xaxis: { title: { text: `${drugBName}${unitB}` }, type: "category" },
    yaxis: { title: { text: `${drugAName}${unitA}` }, type: "category" },
    annotations,
    margin: { t: 60, r: 90, b: 60, l: 70 },
  };

  return {
    model,
    palette,
    classification: summary.classification,
    meanScore: summary.meanScore,
    maxScore: summary.maxScore,
    minScore: summary.minScore,
    zMin,
    zMax,
    xLabels,
    yLabels,
    zMatrix,
    textMatrix,
    peakSynergy,
    peakAntagonism,
    unidentifiable,
    warning,
    colorscale,
    plotlyData,
    plotlyLayout,
  };
}

// Batch 7 wiring: the synergy heatmap as a first-class graph type on a
// Grouped dose-matrix table (row titles = drug A doses, group titles =
// drug B doses). Bliss delta by default; an unparseable matrix draws
// empty axes rather than throwing (the analysis names the bad title).
import { computeDrugSynergy } from "../../stats/grouped/drug-synergy";
import { synergyInputFromColumns } from "../../stats/grouped/drug-synergy-run";
import type { GraphFigure, GraphModule } from ".";

function errorFigure(message: string): GraphFigure {
  // Sweep 176 C20: an unparseable dose matrix says why on the graph
  // itself, instead of blank axes.
  return {
    data: [],
    layout: {
      xaxis: { title: { text: "Drug B dose" } },
      yaxis: { title: { text: "Drug A dose" } },
      annotations: [
        {
          text: message,
          xref: "paper",
          yref: "paper",
          x: 0.5,
          y: 0.5,
          showarrow: false,
        },
      ],
    },
  };
}

function build(columns: Parameters<GraphModule["build"]>[0], _options: Parameters<GraphModule["build"]>[1], _paint: Parameters<GraphModule["build"]>[2], titles?: (string | null)[]): GraphFigure {
  const input = synergyInputFromColumns(columns, titles ?? []);
  if ("error" in input) return errorFigure(input.error);
  const result = computeDrugSynergy(input);
  if ("error" in result) return errorFigure(result.error);
  const heat = buildSynergyHeatmapData(input, result, { model: "bliss" });
  return { data: heat.plotlyData, layout: heat.plotlyLayout };
}

export const synergyHeatmap: GraphModule = {
  // Bliss-only for now, and the picker says so (sweep 176 C20); the
  // drug-synergy analysis offers Bliss/HSA/Loewe/ZIP.
  label: "Synergy heatmap (Bliss)",
  family: "grouped",
  axes: () => ({ x: "labels", y: "labels" }),
  points: () => false,
  build,
};
