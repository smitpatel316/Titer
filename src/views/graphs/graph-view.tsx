// Host for a graph node: reads the parent table (lib/dataset.ts), draws the chart
// with Plotly on a sheet (exactly the exported image), and shows the Format panel.
// The graph is resized by grabbing an axis (X = width, Y = height) or by typing its
// size under Export: during a drag only a light axis outline follows, and the plot
// redraws once on release. Ctrl+scroll or a pinch zooms the view only, round the pointer.
import * as React from "react";
import { Button, cn } from "../../ui/controls";
import { WithInspector } from "../../components/inspector";
import {
  clamp,
  DEFAULT_GRAPH_OPTIONS,
  GRAPH_LIMITS,
  hasXColumn,
  SAME_AS_FILL,
  type Drawing,
  type GraphOptions,
  type GraphType,
  type PointStyle,
  type ProjectNode,
  type SeriesStyle,
} from "../../store/types";
import type { BindingKineticsParams, BindingSaturationParams, DoseResponseSpecialParams, EnzymeInhibitionParams, LinearRegressionParams, SimpleLogisticRegressionParams, NonlinearRegressionParams, CoxPHParams, PoissonRegressionParams, MultipleLogisticRegressionParams, MultipleRegressionParams, DemingRegressionParams } from "../../stats/types";
import { rocPairs } from "../../stats/column/roc-curve";
import { useProjectStore } from "../../store/use-project-store";
import { useFound } from "../../store/use-search";
import { useZoom, ZOOM_LIMITS, zoomInStep, zoomOutStep } from "../../store/use-zoom";
import { graphSourceDropDecision, zoomKeyAction } from "../../lib/navigator-zoom";
import { registerGraphSourceDropHandler, useGraphSourceDrag } from "../../lib/graph-source-drag";
import { groupsOf, isGrouped, readTable, splitXY, variableObjectsOf, xyDataSetAt, xyProblem, type Column } from "../../lib/dataset";
import { refBandSets, refLineBandHalfWidth } from "../../lib/reference-band";
import { xZeroMs } from "../../lib/date-time";
import { mergedGraphData, overlayAnalysisData } from "../../lib/multi-table";
import { summaryTableProblem } from "../../lib/summary-format";
import { paletteOf } from "../../lib/palettes";
import { computeGroupedDEG } from "../../lib/deg";
import { useAnalysis, useAnalyses } from "../analyses/use-analysis";
import { isPluginAnalysisResult } from "../analyses";
import { infoSheetsOf, resolveGraphOptions } from "../../lib/info-sheets";
import { addToLayout, axisKind, choosableSets, GRAPHS, grandStatValues, graphHasValueAxis, graphSeriesDataset, plotColumns, settingsAxis } from ".";
import { effectiveFlowParams, isFlowGraphType, withFlowPopulations } from "./flow-plots";
import { FlowPlotBar } from "./flow-plot-bar";
import { GraphA11ySummary } from "./graph-a11y-summary";
import { drawnGraphSets } from "./graph-a11y";
import { useFlowGateEdit } from "./flow-gate-edit";
import {
  appendGatePopulation,
  gateBounds,
  gateDragMode,
  gatePredicateFromShape,
  predicateFromDrawnShape,
  type FlowGateTool,
} from "../../flow/gate-draw";
import { setPopulationPredicate, validateGatingTree } from "../../flow/gating";
import { computePopulationStats, resolvePopulationIndices } from "../../flow/stats";
import { flowStoreVersion, getColumn, listSamples, subscribeFlowStore } from "../../flow/store";
import { readFlowSample, type FlowSampleRef } from "../../flow/sample";
import { addFittedCurve } from "./fitted-curve";
import { addBindingCurve, addDoseResponseSpecialCurve, addEnzymeInhibitionCurve } from "./binding-curve";
import { addGeneratedCurves } from "./generated-curves";
import { addSchildPlot } from "./schild-plot";
import { addSmoothCurve } from "./smooth-curve";
import { addLogisticCurve, logisticCurveNote } from "./logistic-curve";
import { addForestPlot } from "./forest-plot";
import { addEstimationPlot } from "./estimation-plot";
import { coxSurvivalColumns } from "./survival";
import { FormatPanel } from "./format-panel";
import { copyGraphImage, copyGraphPng, copyGraphSvg, drawSizeAtWidth, renderHybridExportInputs, saveGraphImage, sendGraphToOffice } from "./graph-export";
const HybridExportDialog = React.lazy(() =>
  import("../../components/hybrid-export-dialog").then((m) => ({ default: m.HybridExportDialog })),
);
import { officeEmbedData, officeProjectBytes } from "../../store/mcp-export";
import { alert, pickSavePath, writeFile } from "../../native";
import { addNote, applyAdditionalTicks, applyAxisLabelExtras, applyAxisReversal, applyAxisVisibility, applyBarHover, applyMinorTicks, applyPlotOrder, applyScaleBars, applyShowLegend, DENSE_NOTE_NAME, applyDateAxis, applyNumberFormats, fitLabels, grandStatParts, hasTableXAxis, INK, labelOnAxes, MOVABLE, marginsFor, movedText, paintOf, pointsOverAxes, refLineParts, resizeBoth, rightYDataset, rowValues, unlinkedAnalysisNote, withCaps, withTitle } from "./plot-helpers";
import { renameDataSetByName } from "../../lib/dataset-manager";
import { applyAxisBreaks, type AxisBreakDisplays } from "./axis-breaks";
import { applyAxisFrame } from "./axis-frame";
import { graphInspectorGroups } from "./graph-inspector";
import { withInset } from "./graph-inset";
import { addLogisticCurve as addAnalysisLogisticCurve } from "./fitted-curve";
import { useStartAnalysis } from "../analyses/use-analysis-launcher";
import {
  aroundAxes,
  drawnLayout,
  loadPlotly,
  selectedTextUnder,
  textElementNode,
  titleUnder,
  valuesAt,
  type DrawnAxis,
  type PlotElement,
  type PlotMove,
} from "./plotly";
import {
  clearSelectedText,
  closeSelectedTextDialog,
  getSelectedText,
  setSelectedText,
  useSelectedText,
} from "../../store/selected-text";
import {
  clearUnifiedSelection,
  getUnifiedSelection,
  keysInRows,
  selectionAppliesTo,
  setUnifiedFromGraph,
  useUnifiedSelection,
} from "../../store/unified-selection";
import {
  applyTextStyle,
  GRAPH_TEXT_ELEMENT_LABELS,
  graphTextStyle,
  pressSelectsText,
} from "./selected-text";
import { SelectedTextDialog } from "./selected-text-dialog";
import {
  addDrawings,
  drawingIndex,
  drawingOf,
  drawingsShown,
  drawMode,
  newText,
  NEW_SHAPE,
  type DrawTool,
} from "./drawings/drawings";
import { DrawingBar, DrawingStyle } from "./drawings/drawing-bar";
import { textSizes, useDrawingEdit } from "./drawings/drawing-edit";
import { dragTitleGap } from "./title-drag";
import { TitleField, type TitleTyping } from "./title-field";
import { bracketAt, dragBracket } from "./bracket-drag";
import { fitZoom, useLayout } from "../../store/use-layout";
import { graphElementSection } from "./graph-element-target";
import {
  DEFAULT_FONT_CHANGED_EVENT,
  GRAPH_ALERTS_CHANGED_EVENT,
  loadDefaultFont,
  loadGraphAlerts,
  P_VALUE_DIGITS_CHANGED_EVENT,
  P_VALUE_FORMAT_CHANGED_EVENT,
  type DefaultFont,
} from "../../lib/preferences";
import { graphAlertsFor } from "../../lib/graph-alerts";
import { AddFloatingNoteButton, FloatingNotesLayer } from "../../components/floating-notes";
import { DrawingObjectsLayer } from "../../components/drawing-objects";
import { graphDrawingObjectsExport } from "../../lib/drawing-object-export";
import { addRegression } from "./regression-overlay";
import { addDeming } from "./deming-overlay";
import { addObservedFitted, addObservedFittedLinear, addObservedFittedLogistic } from "./observed-fitted";
import { addMlrResiduals } from "./residuals";
import { addCovarianceHeatmap } from "./covariance-heatmap";
import { addScreePlot } from "./scree-plot";
import { addPcaBiplot } from "./pca-biplot";
import { addKmeansScatter } from "./kmeans-scatter";
import { addDendrogram } from "./dendrogram";
import { addElbowPlot, addGapPlot, addSilhouettePlot } from "./choosing-k";
import { addMonteCarloHistogram } from "./monte-carlo-histogram";
import { addSignificance, deriveComparisons, GROUPED_STARS, sigAnalysisIdsOf, starsFit } from "./significance-overlay";
import {
  drawnKeys,
  drawnStyle,
  keysOf,
  labelPlotGeometry,
  picked,
  pointLabels,
  resizePoints,
  selectionRing,
  stylePoints,
} from "./selection";
import { chooseSelectionStyle } from "./style-menus";
import { genesNamed, volcanoAxes, volcanoPair } from "./volcano";
import { placed, titleCase } from "../../lib/format";
import { formatFigureLabels } from "../../lib/label-format";
import { tooManyBins } from "../../lib/histogram";

// WebGL's resolution, which Plotly takes up to 4. The zoom range lives in
// the shared zoom store (src/store/use-zoom.tsx), 25 % to 800 % as in Pages.
const GL_RATIO = { min: 1, max: 4 };

type Size = { width: number; height: number };
type Margins = { l: number; r: number; t: number; b: number };

export function GraphView({ node }: { node: ProjectNode }) {
  const { openFormatSection } = useLayout();
  const { nodes, rootOrder, childOrder, updateGraph, updateTable, setGraphSources, setActiveNode, openSelector, activeTabId, updateFlowSampleGating } =
    useProjectStore();
  const type = node.graphType!;
  const family = GRAPHS[type].family;
  // A flow graph reads its events from the event store, not a table.
  const isFlowGraph = isFlowGraphType(type);
  const parent = node.parentId ? nodes[node.parentId] : undefined;
  // A frozen graph (seq 237) draws its snapshot, not the live table.
  const data = node.frozen && node.frozenData ? node.frozenData : parent?.data;
  // Merged over the defaults, so options added after a file was saved have a value.
  const options = { ...DEFAULT_GRAPH_OPTIONS, ...node.graphOptions };
  // Whether the canvas warns when a graph has nothing to draw (seq 225
  // remainder L6): re-reads when the Preferences dialog changes it.
  const [graphAlerts, setGraphAlerts] = React.useState(loadGraphAlerts);
  React.useEffect(() => {
    const onChange = () => setGraphAlerts(loadGraphAlerts());
    window.addEventListener(GRAPH_ALERTS_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(GRAPH_ALERTS_CHANGED_EVENT, onChange);
  }, []);
  // The default font (Preferences ▸ Appearance, bug 140): the chart's
  // text is set in it — re-read at once, and the draw below re-runs.
  const [defaultFont, setDefaultFont] = React.useState<DefaultFont>(loadDefaultFont);
  React.useEffect(() => {
    const onFont = () => setDefaultFont(loadDefaultFont());
    window.addEventListener(DEFAULT_FONT_CHANGED_EVENT, onFont);
    return () => window.removeEventListener(DEFAULT_FONT_CHANGED_EVENT, onFont);
  }, []);
  // The P-value format (Preferences ▸ Results, bug 140): bracket labels
  // and regression notes write P values in it — re-read at once, and the
  // draw below re-runs.
  const [pValueTick, setPValueTick] = React.useState(0);
  React.useEffect(() => {
    const onPValue = () => setPValueTick((t) => t + 1);
    window.addEventListener(P_VALUE_FORMAT_CHANGED_EVENT, onPValue);
    window.addEventListener(P_VALUE_DIGITS_CHANGED_EVENT, onPValue);
    return () => {
      window.removeEventListener(P_VALUE_FORMAT_CHANGED_EVENT, onPValue);
      window.removeEventListener(P_VALUE_DIGITS_CHANGED_EVENT, onPValue);
    };
  }, []);
  // The project's info sheets, for the live `{{Constant}}` hooks below.
  const sheets = React.useMemo(() => infoSheetsOf(nodes, rootOrder), [nodes, rootOrder]);
  // A setting chosen again (a choice already on) changes nothing, and leaves no Undo step.
  const set = (patch: Partial<GraphOptions>) => {
    const same = (Object.keys(patch) as (keyof GraphOptions)[]).every(
      (k) => JSON.stringify(patch[k]) === JSON.stringify(options[k]),
    );
    if (!same) updateGraph(node.id, { ...options, ...patch });
  };
  // A series styled by hand (the Series section's Reset puts them all back).
  // Picking Default for a style clears that key (seq 375: an override set to
  // `undefined` must not linger in the stored record as a dead key).
  const setSeriesStyle = (key: string, style: SeriesStyle) => {
    const next = { ...options.series?.[key], ...style };
    for (const k of Object.keys(next)) if (next[k as keyof SeriesStyle] === undefined) delete next[k as keyof SeriesStyle];
    set({ series: { ...options.series, [key]: next } });
  };

  // The points picked on the graph, by key: a click picks one, ⌘- or ⇧-click adds or
  // removes one, a click elsewhere or Escape clears them. Never saved, never undone;
  // another graph starts with none (the view is rebuilt per graph).
  const [selected, setSelected] = React.useState<ReadonlySet<string>>(new Set());
  // The drawing bar's tool in hand: the pointer, or a kind to draw; the drawing chosen, by
  // its place in the list (never saved, as the points picked).
  const [tool, setTool] = React.useState<DrawTool>("select");
  // The gate tool in hand on a flow graph (Dec 18 QA): distinct from the
  // annotation drawing tools — a gate drag creates a population. The two
  // are mutually exclusive; picking one puts the other down.
  const [gateTool, setGateTool] = React.useState<FlowGateTool | null>(null);
  const [chosen, setChosen] = React.useState<number | null>(null);
  // A search result found here: its drawing picked.
  useFound(node.id, (target) => {
    if (!("drawing" in target)) return;
    setTool("select");
    setChosen(target.drawing);
  });
  // Asks the style bar for the picked drawing's words (a text just placed, a double-click).
  const [typing, setTyping] = React.useState(0);
  // The settings of an axis title as drawn: horizontal bars keep their value axis's in y.
  const titleKey = (of: "x" | "y" | "y2") => (of === "y2" ? "y2" : settingsAxis(type, of));
  // The title being typed in place, if one is.
  const [titleTyping, setTitleTyping] = React.useState<TitleTyping | null>(null);
  // The legend entry being renamed in place (seq 355), if one is: its words
  // are the data set's name, typed over where the entry lies.
  const [legendTyping, setLegendTyping] = React.useState<TitleTyping | null>(null);
  // Selected Text (2.0.20 F13): the text element picked on this graph, if
  // any — the Graph menu's Selected Text… item and the dialog read it.
  const selectedText = useSelectedText();
  const textSelection =
    selectedText.selection?.nodeId === node.id && selectedText.selection.kind === "graph"
      ? selectedText.selection
      : null;
  // Switching sheets clears the text selection: it belongs to one graph.
  React.useEffect(() => {
    clearSelectedText();
  }, [node.id]);
  // The picked text's outline, in px of the sheet (unzoomed), like the
  // title field's — measured off the SVG node Plotly drew, after the draw
  // (the measurement effect sits below, past `box` and `zoom`).
  const [textSelBox, setTextSelBox] = React.useState<{ x: number; y: number; w: number; h: number } | null>(null);
  // Each axis's title as drawn (by its settings key), so Text shows a title given by default.
  const [drawnTitles, setDrawnTitles] = React.useState<Partial<Record<"x" | "y" | "y2", string>>>({});
  // The element Plotly last drew the graph into, once it has.
  const [plotEl, setPlotEl] = React.useState<PlotElement | null>(null);
  // The drawings' texts as Plotly last drew them: their outline's size.
  const [sizes, setSizes] = React.useState<ReturnType<typeof textSizes>>({});
  const drawings = options.drawings ?? [];
  const chosenDrawing = chosen === null ? undefined : drawings[chosen];
  const changeDrawing = (k: number, patch: Partial<Drawing>) =>
    set({ drawings: drawings.map((d, i) => (i === k ? { ...d, ...patch } : d)) });
  const deleteChosen = () => {
    if (chosen === null || !drawings[chosen]) return;
    set({ drawings: drawings.filter((_, i) => i !== chosen) });
    setChosen(null);
  };
  const clearSelection = () => setSelected((s) => (s.size ? new Set() : s));
  const styleSelected = (keys: ReadonlySet<string>, style: PointStyle | null) =>
    set({ points: stylePoints(options.points, keys, style) });
  // Hand nudges (seq 365): every selected point takes the same offset, in data
  // units; a zero offset clears the point's entry (and the record when empty).
  const nudgeSelected = (keys: ReadonlySet<string>, dx: number, dy: number) => {
    const next = { ...options.pointOffsets };
    for (const k of keys) {
      if (dx === 0 && dy === 0) delete next[k];
      else next[k] = { x: dx, y: dy };
    }
    set({ pointOffsets: Object.keys(next).length ? next : undefined });
  };
  const containerRef = React.useRef<HTMLDivElement>(null);
  const plottedRef = React.useRef<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLDivElement>(null);
  const startAnalysis = useStartAnalysis();
  // The saved size, and a live preview while dragging an axis.
  const size: Size = { width: options.width, height: options.height };
  const [drag, setDrag] = React.useState<Size | null>(null);
  // The view-only zoom, shared with the View ▸ Zoom menu (seq 239): the
  // sheet is scaled to the visible pane until the user zooms by hand
  // (Ctrl+scroll/pinch), which sets an explicit zoom; Reset returns to the
  // fit. The saved size never changes — fitting only scales the view.
  const { zoom, explicit: explicitZoom, fit, setFit, setExplicit: setExplicitZoom } = useZoom(node.id);
  const zoomRef = React.useRef(zoom);
  zoomRef.current = zoom;
  // A table dragged from the sidebar (seq 316) can land here as a source
  // table: this view registers the drop handler (apply + announce), and
  // rings its canvas while the drag hovers it.
  const sourceDrag = useGraphSourceDrag();
  React.useEffect(() => {
    registerGraphSourceDropHandler((source, graphId) => {
      if (graphId !== node.id) return "";
      const decision = graphSourceDropDecision({
        dragged: source,
        graphId: node.id,
        graphName: node.name,
        primaryTableId: parent?.id ?? null,
        primaryTableType: parent?.tableType,
        currentSourceIds: node.sourceTableIds ?? [],
      });
      if (!decision.ok) return decision.reason;
      setGraphSources(node.id, [...(node.sourceTableIds ?? []), source.tableId]);
      return `${source.tableName} added as a source table of ${node.name}.`;
    });
    return () => registerGraphSourceDropHandler(null);
  }, [node, parent, setGraphSources]);
  // The margins Plotly drew, which grow for long labels and place the resize grab
  // zones on the real axes.
  const [margins, setMargins] = React.useState<Margins | null>(null);
  const [hybridInputs, setHybridInputs] = React.useState<{
    vectorSvg: string;
    rasterPngBase64: string;
    plotBox: { x: number; y: number; width: number; height: number };
    rasterBox: { x: number; y: number; width: number; height: number };
    pointCount: number;
  } | null>(null);
  const [newLineAt, setNewLineAt] = React.useState(0);

  // ── Data ─────────────────────────────────────────────────────────────

  const dataset = data ? readTable(data) : null;
  const optionsRef = React.useRef(options);
  optionsRef.current = options;
  const optSetsKey = options.sets?.join("\n");
  const optCenter = options.center;
  const optXVariable = options.xVariable;
  const optYVariable = options.yVariable;
  const optBubbleSizeVariable = options.bubbleSizeVariable;
  const optBubbleColorVariable = options.bubbleColorVariable;
  const columns = React.useMemo(() => {
    if (!dataset || !parent?.tableType) return [];
    const curOptions = {
      ...optionsRef.current,
      center: optCenter,
      xVariable: optXVariable,
      yVariable: optYVariable,
      bubbleSizeVariable: optBubbleSizeVariable,
      bubbleColorVariable: optBubbleColorVariable,
      sets: optSetsKey !== undefined ? optionsRef.current.sets : undefined,
    };
    return plotColumns(dataset, type, curOptions, parent.tableType);
  }, [
    dataset,
    type,
    optCenter,
    optXVariable,
    optYVariable,
    optBubbleSizeVariable,
    optBubbleColorVariable,
    optSetsKey,
    parent?.tableType,
  ]);
  // ── Multi-table (#48) ──────────────────────────────────────────────
  // The graph's merged dataset: its primary table plus `sourceTableIds`.
  // The builders, the Data section and the series all read the merged
  // columns below (`drawColumns`); the analysis overlays keep reading
  // the primary table's columns, since analyses run on one table.
  const merged = React.useMemo(
    () => mergedGraphData(node, nodes),
    [node, nodes],
  );
  // `mergedGraphData` is frozen-aware (seq 237): a frozen graph's merged
  // dataset reads its snapshots for the primary table and its extra
  // tables, so the merged dataset never pulls live data into a frozen graph.
  const drawDataset = merged ? merged.dataset : dataset;
  const drawColumns = React.useMemo(() => {
    if (!drawDataset || !parent?.tableType) return [];
    const curOptions = {
      ...optionsRef.current,
      center: optCenter,
      xVariable: optXVariable,
      yVariable: optYVariable,
      bubbleSizeVariable: optBubbleSizeVariable,
      bubbleColorVariable: optBubbleColorVariable,
      sets: optSetsKey !== undefined ? optionsRef.current.sets : undefined,
    };
    return plotColumns(drawDataset, type, curOptions, parent.tableType);
  }, [
    drawDataset,
    type,
    optCenter,
    optXVariable,
    optYVariable,
    optBubbleSizeVariable,
    optBubbleColorVariable,
    optSetsKey,
    parent?.tableType,
  ]);
  // An XY scatter also draws a sibling "Plot a function" analysis's generated
  // curves — the curves come from an equation + parameters, not the table, so
  // the scatter draws even when the parent table is empty. The exemption is
  // on the analysis node (not its outcome, which lands after the run): the
  // graph draws its empty axes meanwhile, then the curves when they arrive.
  const plotFunctionAnalysis =
    type === "xy-scatter"
      ? Object.values(nodes).find(
          (n) => n.type === "analysis" && n.parentId === node.parentId && n.analysisType === "plot-function",
        )
      : undefined;
  // A graph of a table with an X needs numbers in X and in a Y column, and says which it lacks —
  // except the ROC curve, whose truth (X) may be text ("Diseased"/"Healthy"):
  // its build draws nothing when the truth has other than two classes.
  // An XY graph needs numbers in X and in a Y column, and says which it lacks — except the
  // ROC curve (its truth may be text), the forest plot (its points come from a Cox analysis,
  // not the table's columns), and a survival curve on a Multiple Variables table (its
  // columns are derived from the Cox analysis below, not the table's own X/Y shape).
  // A survival curve, one column per group (each row a subject, or a count), never replicates.
  const xyLack =
    type === "survival" && data && isGrouped(data)
      ? "Each group needs one column of event codes or survivor counts, not replicates."
      : family === "xy" &&
        type !== "roc-curve" &&
        type !== "forest-plot" &&
        !(type === "xy-scatter" && plotFunctionAnalysis) &&
        !(type === "survival" && parent?.tableType === "multiple") &&
        parent?.tableType &&
        hasXColumn(parent.tableType) &&
        drawDataset
        ? xyProblem(drawDataset.columns)
        : undefined;

  // A volcano on a grouped table: Titer computes the DEGs between two of its groups
  // (per-row Welch t test + BH FDR) and plots them, read like any other table.
  // Not on a summary table: a Welch test on stored Means is silently wrong.
  const volcanoGroups = React.useMemo(
    () =>
      family === "volcano" && parent?.tableType === "grouped" && dataset && dataset.summary === "replicates"
        ? groupsOf(dataset.numeric).map((g) => g.name)
        : undefined,
    [family, parent?.tableType, dataset],
  );
  const optVolcanoGroupA = options.volcanoGroupA;
  const optVolcanoGroupB = options.volcanoGroupB;
  const optVolcanoEffect = options.volcanoEffect;
  const volcanoColumns = React.useMemo(() => {
    if (!volcanoGroups || !data) return drawColumns;
    const [a, b] = volcanoPair(volcanoGroups, {
      ...optionsRef.current,
      volcanoGroupA: optVolcanoGroupA,
      volcanoGroupB: optVolcanoGroupB,
    });
    const deg = a && b && a !== b ? computeGroupedDEG(data, a, b, optVolcanoEffect) : [];
    // One row per table row, so a gene keeps its row's number (its key, see volcano.ts).
    const rows: (string | null)[][] = data.rows.map(() => []);
    for (const d of deg) rows[d.row] = [null, d.label, String(d.log2FC), String(d.p), String(d.padj)];
    return readTable({ columns: ["Title", "Gene", "Log2 FC", "P", "FDR"], rows }).columns;
  }, [drawColumns, data, volcanoGroups, optVolcanoGroupA, optVolcanoGroupB, optVolcanoEffect]);
  // The rows of a grouped table holding values of the two groups that gave no gene.
  const volcanoLeftOut = React.useMemo(() => {
    if (!volcanoGroups || !dataset) return 0;
    const pair = volcanoPair(volcanoGroups, {
      ...optionsRef.current,
      volcanoGroupA: optVolcanoGroupA,
      volcanoGroupB: optVolcanoGroupB,
    });
    const held = groupsOf(dataset.numeric)
      .filter((g) => pair.includes(g.name))
      .flatMap((g) => g.columns);
    const rows = new Set(held.flatMap((c) => c.rows));
    return rows.size - (volcanoColumns.find((c) => c.name === "Log2 FC")?.values.length ?? 0);
  }, [dataset, volcanoColumns, volcanoGroups, optVolcanoGroupA, optVolcanoGroupB]);

  // The tables' series, whose places give their colors, and those shown (the data sets the
  // graph chose), one row each in the Series section — from the merged
  // dataset (#48), so an extra table's series are listed too.
  const choosable = drawDataset && parent?.tableType ? choosableSets(type, drawDataset, parent.tableType) : [];
  const shownSets = choosable.length ? options.sets : undefined;
  const allSeries =
    drawDataset && parent?.tableType ? graphSeriesDataset(type, drawDataset, parent.tableType, options) : [];
  const seriesNames = shownSets ? allSeries.filter((n) => shownSets.includes(n)) : allSeries;
  // The data sets it shows that are left in the table: none, and it says so.
  const setsGone = shownSets && !shownSets.some((n) => choosable.includes(n));

  // The grouped volcano maps the computed DEG columns (P values) onto its axes; an XY
  // table's X is its X column. The options the builders draw from resolve the
  // info-constant hooks live — `{{Name}}` in the title and axis titles, and
  // the hooked axis limits — so editing a constant moves the graph.
  const buildOptions = resolveGraphOptions(
    volcanoGroups
      ? {
          ...options,
          volcanoLabel: "Gene",
          volcanoX: "Log2 FC",
          volcanoY: options.volcanoSignificance === "fdr" ? "FDR" : "P",
          volcanoYIsPValue: true,
        }
      : family === "volcano" && parent?.tableType === "xy"
        ? { ...options, volcanoX: drawDataset?.columns[0]?.name }
        : options,
    sheets,
  );
  // A flow graph plots the live gating tree of its sample (seq 450): the
  // tree is attached here, at render time, so a gate edit moves the plot
  // without re-saving the graph.
  const flowBuildOptionsRaw = isFlowGraph ? withFlowPopulations(buildOptions, nodes) : buildOptions;
  // FlowJo (seq 450): the Data section's flow pickers — the project's
  // samples, the chosen sample's parameters + populations, and whether
  // its events are loaded in the viewer store.
  const flowContext = React.useMemo(() => {
    if (!isFlowGraph) return undefined;
    const samples = rootOrder
      .map((id) => nodes[id])
      .filter((n): n is ProjectNode => !!n && n.type === "sample")
      .map((n) => ({ id: n.id, name: n.name, ref: readFlowSample(n.flowSample) }))
      .filter((s): s is { id: string; name: string; ref: FlowSampleRef } => s.ref !== null);
    const chosenId =
      options.flowSampleId ?? (parent?.type === "sample" ? parent.id : undefined) ?? samples[0]?.id;
    const chosen = samples.find((s) => s.id === chosenId);
    return {
      samples: samples.map(({ id, name }) => ({ id, name })),
      sampleId: chosen?.id,
      params: chosen?.ref.parameters.map((p) => p.name) ?? [],
      populations: chosen?.ref.gating?.populations.map((p) => ({ id: p.id, name: p.name, parentId: p.parentId })) ?? [],
      populationRefs: chosen?.ref.gating?.populations ?? [],
      loaded: chosen ? listSamples().includes(chosen.id) : false,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFlowGraph, nodes, rootOrder, options.flowSampleId, parent?.id]);
  // The sample node a gate drawn here belongs to, and the parameters the
  // graph actually plots (picks, else FSC-A × SSC-A defaults) — the
  // on-graph selectors show these, and a gate predicates on them.
  const flowSampleNodeId = isFlowGraph
    ? (options.flowSampleId ?? (parent?.type === "sample" ? parent.id : undefined) ?? flowContext?.samples[0]?.id)
    : undefined;
  const flowParams = isFlowGraph
    ? effectiveFlowParams({ ...options, flowSampleId: flowSampleNodeId })
    : { x: undefined, y: undefined };
  // Picks first (sample + FSC-A x SSC-A defaults when unpicked), then the
  // live gating tree of the picked sample, so a new dot plot draws dots
  // with titled axes instead of bare axes awaiting a Format-panel pick.
  const flowPicks =
    isFlowGraph && flowSampleNodeId
      ? { flowSampleId: flowSampleNodeId, flowXParam: flowParams.x, flowYParam: flowParams.y }
      : undefined;
  const flowBuildOptions = flowPicks
    ? withFlowPopulations({ ...buildOptions, ...flowPicks }, nodes)
    : flowBuildOptionsRaw;
  // Per-population count / % of parent / % of total for the plot bar,
  // evaluated over the loaded events; unloaded, the bar shows the
  // pickers and gate tools without invented numbers.
  const flowStoreTick = React.useSyncExternalStore(subscribeFlowStore, flowStoreVersion, flowStoreVersion);
  const flowStats = React.useMemo(() => {
    if (!isFlowGraph || !flowContext?.loaded || !flowContext.sampleId || !flowContext.populationRefs.length)
      return undefined;
    try {
      const cols = flowContext.params.map((name) => getColumn(flowContext.sampleId!, name));
      const indices = resolvePopulationIndices(cols, flowContext.params, flowContext.populationRefs);
      return computePopulationStats(cols, flowContext.params, flowContext.populationRefs, indices).map((s) => ({
        id: s.id,
        name: s.name,
        count: s.count,
        pctParent: s.pctParent,
        pctTotal: s.pctTotal,
      }));
    } catch {
      return undefined;
    }
    // flowStoreTick: stats appear when the import mirror lands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFlowGraph, flowContext, flowStoreTick]);
  // Its axes: connected lines' rows can stand at their titles' values when all are numbers.
  const rowsAt = GRAPHS[type].placesRows ? rowValues(columns, dataset?.titles) : undefined;
  const atValues = !!rowsAt;
  const { horizontal } = GRAPHS[type];
  const scaled = {
    x: axisKind(type, options, "x", atValues) === "scale",
    y: axisKind(type, options, "y", atValues) === "scale",
  };
  const axes = GRAPHS[type].axes(options, atValues);
  // Which axes, as drawn, are on a log scale (horizontal bars draw their y keys across).
  const logKeys = { x: scaled.x && options.xScale !== "linear", y: scaled.y && options.yScale !== "linear" };
  const logDrawn = horizontal ? { x: logKeys.y, y: logKeys.x } : logKeys;
  // The broken axes' display maps, as the plot last drew them: the plot
  // effect fills this as it applies the breaks, and the pointer handlers
  // (text placement, drawing edits, bracket drags, draw tools) read it
  // to convert display places back to data. Empty while no break drew.
  const breaksRef = React.useRef<AxisBreakDisplays>({});
  // Drawings picked, moved and resized with the pointer in hand.
  const edit = useDrawingEdit({
    el: plotEl,
    drawings,
    chosen,
    setChosen,
    commit: (moved) => set({ drawings: moved }),
    editText: () => setTyping((n) => n + 1),
    log: logDrawn,
    fontSize: options.fontSize,
    sizes,
    scale: 1 / zoom,
    breaks: breaksRef,
  });
  // Drag-to-edit existing gates (Dec 20 QA): pointer in hand only —
  // a gate tool draws a NEW gate, a drawing tool annotates; neither
  // fights the gate drag. Commit writes the predicate back through
  // setPopulationPredicate (one Undo step), stats recompute live.
  // Only gates actually drawn are drag targets (sweep 157 B2): the
  // sample must be loaded and its stats evaluated (the drawn
  // overlay is empty otherwise), and the gate must sit on the
  // plotted pair. An invisible gate must not grab a press.
  const drawnGateIds = new Set((flowStats ?? []).map((s) => s.id));
  const editableGates =
    flowContext?.loaded && flowStats && flowParams.x && flowParams.y
      ? (flowContext.populationRefs ?? [])
          .filter(
            (p) =>
              drawnGateIds.has(p.id) &&
              p.predicate &&
              (p.predicate.kind === "rect" || p.predicate.kind === "ellipse" || p.predicate.kind === "polygon") &&
              gateBounds(p.predicate, flowParams.x!, flowParams.y!),
          )
          .map((p) => ({ id: p.id, predicate: p.predicate! }))
      : [];
  const gateEdit = useFlowGateEdit({
    el: plotEl,
    gates: editableGates,
    xParam: flowParams.x,
    yParam: flowParams.y,
    enabled: isFlowGraph && !!flowContext?.loaded && tool === "select" && !gateTool && type !== "flow-histogram",
    commit: (id, predicate) => {
      if (!flowSampleNodeId) return;
      const sampleNode = nodes[flowSampleNodeId];
      const ref = sampleNode?.type === "sample" ? readFlowSample(sampleNode.flowSample) : null;
      if (!ref?.gating) return;
      try {
        const populations = setPopulationPredicate(ref.gating.populations, id, predicate);
        validateGatingTree(populations);
        updateFlowSampleGating(flowSampleNodeId, { populations });
      } catch {
        // A refused tree leaves the gate as it was.
      }
    },
    scale: 1 / zoom,
    breaks: breaksRef,
  });
  // What a graph can't draw, said in its Format panel: values at or under 0 on a log axis
  // (X: only a numeric one, an XY table's first column or the rows' values), a volcano's P
  // values under 0.
  const atOrUnder0 = (cols: Column[]) => cols.reduce((n, c) => n + c.values.filter((v) => v <= 0).length, 0);
  // The data set on the right Y axis, if the pick is still a series — its
  // values live on the right axis, so they count under y2, not under y.
  const right = family === "xy" ? rightYDataset(options, seriesNames) : undefined;
  const rightCols = right ? drawColumns.slice(1).filter((c) => c.name === right) : [];
  const logLeftOut = {
    x:
      scaled.x && options.xScale !== "linear"
        ? rowsAt
          ? rowsAt.filter((v) => v != null && v <= 0).length
          : atOrUnder0(drawColumns.slice(0, 1))
        : 0,
    // A histogram's Y counts values: an empty bin is simply not drawn. A bubble
    // plot's size and color columns are not Y data: only its Y column counts.
    y:
      scaled.y && options.yScale !== "linear" && family !== "histogram"
        ? atOrUnder0((family === "xy" ? drawColumns.slice(1, type === "bubble-plot" ? 2 : undefined) : drawColumns).filter((c) => c.name !== right))
        : 0,
    y2: right && options.y2Scale !== "linear" ? atOrUnder0(rightCols) : 0,
  };
  const binsTooMany =
    family === "histogram" &&
    tooManyBins(
      drawColumns.flatMap((c) => c.values),
      options.binWidth,
    );
  const volcanoY =
    family === "volcano" && !volcanoGroups
      ? volcanoAxes(
          volcanoColumns.filter((c) => c.values.length > 0),
          volcanoColumns,
          buildOptions,
        ).y
      : undefined;
  const volcanoBelowZero = volcanoY?.values.filter((p) => p < 0).length ?? 0;
  // A volcano whose chosen column is gone says so, and draws no other in its place.
  const gone = family === "volcano" ? volcanoAxes([], volcanoColumns, buildOptions).gone : undefined;
  // Box and violin need raw replicates (a box from Mean/SD/N would be silently
  // wrong), as does a grouped volcano (a Welch test on stored Means) — a
  // summary table says so here instead of drawing. Grouped-box is offered on
  // grouped, nested, xy and contingency tables, so the box block is not
  // scoped to grouped tables (it says nothing on a non-summary table).
  const summaryLack =
    data && (type === "grouped-box" || (parent?.tableType === "grouped" && family === "volcano"))
      ? summaryTableProblem(data, GRAPHS[type].label)
      : undefined;
  const lack =
    merged?.problem ??
    xyLack ??
    summaryLack ??
    (gone === undefined
      ? undefined
      : `The column “${gone}” is no longer in the table.`) ??
    (setsGone ? "None of the data sets this graph shows is left in the table: choose some in its Data section." : undefined);
  const hasData =
    !lack &&
    (drawColumns.some((c) => c.values.length > 0) ||
      plotFunctionAnalysis !== undefined ||
      // A flow graph's data is its sample's events, not table columns: it
      // has something to draw whenever it is a flow graph — with no sample
      // named yet the builder draws its axes only, never crashes.
      isFlowGraph);

  // The canvas's text for keyboard and screen-reader users (L5 a11y): its
  // accessible name carries the graph's name, type, series names (the
  // legend's text) and row count; the description it points to adds each
  // series' value count, the axis titles as drawn, and where the values
  // live. Derived each render, so a regeneration after a data edit is
  // legible without the pointer; the polite live region below announces it
  // once per changed summary, never per redraw (a selection redraw with
  // the same summary announces nothing).
  // Data rows by row identity (the union of the columns' source rows),
  // not the longest column: alternating columns each holding half the
  // rows still represent every row.
  const rowCount = new Set(drawColumns.flatMap((c) => c.rows)).size;
  const summaryNames = seriesNames.length ? seriesNames : drawColumns.map((c) => c.name).filter(Boolean);
  const graphTitle = buildOptions.title?.trim();
  // A merged graph's values live in every contributing table, primary
  // first; naming only the parent would send the reader to a table that
  // does not hold the extra series. Single-source graphs keep the
  // parent-table wording.
  const sourceTableNames =
    merged && merged.tables.length > 1 ? merged.tables.map((t) => t.name) : [parent?.name ?? "the source table"];
  const graphSummary = `${node.name}, ${GRAPHS[type].label} graph${graphTitle ? ` titled ${graphTitle}` : ""}. Series: ${summaryNames.join(", ") || "none"}. ${rowCount} data rows from ${sourceTableNames.join(", ")}.`;
  const graphDescId = React.useId();
  const seriesCounts = summaryNames
    .map((n) => {
      const c = drawColumns.find((col) => col.name === n);
      return c ? `${n} (${c.values.length} values)` : n;
    })
    .join(", ");
  const graphDescription = `Graph “${node.name}” (${GRAPHS[type].label}). Series: ${seriesCounts || "none"}. ${rowCount} data rows. X axis title: ${drawnTitles[titleKey("x")] || "none"}. Y axis title: ${drawnTitles[titleKey("y")] || "none"}. The values are in the source table${sourceTableNames.length > 1 ? "s" : ""} ${sourceTableNames.map((n) => `“${n}”`).join(", ")} — open ${sourceTableNames.length > 1 ? "those tables" : "that table"} to inspect or edit each value.`;
  const [liveText, setLiveText] = React.useState("");
  const liveKeyRef = React.useRef<string | null>(null);
  const liveKey = hasData ? `data:${graphSummary}` : `empty:${node.name}:${lack ?? ""}`;
  // A data announcement publishes from the draw effect once that draw
  // has completed (Low#130): a stale plot element from a prior draw
  // must not announce a summary that has not drawn yet. The ref always
  // carries the latest render's key/summary, so the completed draw
  // publishes the state it actually drew; dedup by completed key keeps
  // selection-only redraws silent.
  const livePublishRef = React.useRef<() => void>(() => undefined);
  livePublishRef.current = () => {
    if (!hasData || liveKeyRef.current === liveKey) return;
    liveKeyRef.current = liveKey;
    setLiveText(`Graph updated: ${graphSummary}`);
  };
  React.useEffect(() => {
    if (hasData) return; // data states announce at draw completion, above
    if (liveKeyRef.current === liveKey) return;
    liveKeyRef.current = liveKey;
    setLiveText(`${node.name} has no data to draw${lack ? `: ${lack}` : "."}`);
  }, [liveKey, hasData, lack, node.name]);

  // The figure's traces as last drawn, without the selection ring.
  const [drawn, setDrawn] = React.useState<unknown[]>([]);
  // Unified selection (seq 953): points picked here publish their keys
  // and rows; rows picked in the table (or on a sibling graph of the
  // same table) ring here as every drawn point in those rows. The
  // reflection runs once per published row set (the signature), so a
  // local clear the user makes afterwards is not resurrected by the
  // redraw that follows it. A selection scoped to another tab/table
  // never applies (stale-selection guard in the store).
  const uni = useUnifiedSelection();
  const reflectedSig = React.useRef<string | null>(null);
  // A reflected selection must not be republished as this graph's own
  // pick (sweep 140): the ring holds only the drawn points in the
  // published rows, so republishing shrank the shared rows to those
  // with a drawn point here and flipped the origin to this graph —
  // merely opening the graph ate the table's selection. The flag is
  // set by the reflection below and cleared by every hand pick; a
  // redraw pruning a reflected point keeps it, so the rows stand.
  const reflectedSelection = React.useRef(false);
  React.useEffect(() => {
    if (selected.size) {
      if (!reflectedSelection.current)
        setUnifiedFromGraph({ tabId: activeTabId, tableId: parent?.id ?? null, graphId: node.id }, selected);
    } else if (getUnifiedSelection().scope?.graphId === node.id) {
      clearUnifiedSelection();
    }
  }, [selected, activeTabId, node.id, parent?.id]);
  React.useEffect(() => {
    if (!selectionAppliesTo(uni, activeTabId, parent?.id ?? null)) return;
    if (uni.scope?.graphId === node.id) return;
    const sig = `${uni.origin}:${[...uni.rows].sort((a, b) => a - b).join(",")}`;
    if (reflectedSig.current === sig || drawn.length === 0) return;
    reflectedSig.current = sig;
    reflectedSelection.current = true;
    const derived = keysInRows(drawnKeys(drawn), uni.rows);
    setSelected((s) =>
      s.size === derived.size && [...derived].every((k) => s.has(k)) ? s : derived,
    );
  }, [uni, drawn, activeTabId, node.id, parent?.id]);
  // Each point made bigger or smaller from the size it is drawn at.
  const resizeSelected = (keys: ReadonlySet<string>, by: number) =>
    set({ points: resizePoints(options.points, drawn, keys, by) });
  // A point's style as the figure draws it, its outline color as chosen, and its name shown or not.
  const styleOf = (key: string) => {
    const style = drawnStyle(drawn, key);
    const own = options.points?.[key];
    return (
      style && {
        ...style,
        outlineColor: own?.outlineColor ?? options.pointOutlineColor ?? SAME_AS_FILL,
        label: own?.label ?? false,
      }
    );
  };
  const firstSelected = selected.values().next().value;
  const firstStyle = firstSelected === undefined ? undefined : styleOf(firstSelected);

  // The genes named in the Find by name field become the selection; returns the names no gene has.
  const findGenes = (query: string) => {
    const { keys, missing } = genesNamed(volcanoColumns, buildOptions, query, dataset?.titles);
    reflectedSelection.current = false;
    setSelected(new Set(keys));
    return missing;
  };

  // The right-click menu of the selected points; a point clicked outside them is picked first.
  const openSelectionMenu = (key: string | null) => {
    const keys = key && !selected.has(key) ? new Set([key]) : selected;
    if (keys !== selected) {
      reflectedSelection.current = false;
      setSelected(keys);
    }
    const first = keys.values().next().value;
    const style = first && styleOf(first);
    if (!style) return;
    void chooseSelectionStyle(paletteOf(options), style, {
      style: (style) => styleSelected(keys, style),
      resize: (by) => resizeSelected(keys, by),
      reset: () => styleSelected(keys, null),
    });
  };

  // Plotly reports clicks, hovers and dragged-over points on the plot; the handlers it
  // calls read the latest state through these refs (they are set once, when the plot is
  // first drawn). A drag over the plot picks the points in its rectangle; ⌘ or ⇧, held
  // as it starts, adds them to the selection.
  const hovered = React.useRef<string | null>(null);
  const pointClicked = React.useRef(false);
  const dragAdds = React.useRef(false);
  // A press a drawing, bracket or title took: its click picks nothing else.
  const taken = React.useRef(false);
  // Pressed on the plot and not yet a click: only then is Plotly's report of dragged-over
  // points the user's. It reports an empty one too when a redraw clears its rectangle.
  const pressed = React.useRef(false);
  const onPlotClick = React.useRef((_key: string, _add: boolean) => {});
  const onPlotSelect = React.useRef((_keys: string[]) => {});
  const onPlotMove = React.useRef((_moved: PlotMove, _names: (string | undefined)[]) => {});
  React.useEffect(() => {
    // A shape Plotly just drew with a drawing tool becomes a drawing, and the pointer is
    // in hand again. A text dropped where it now stays: the legend (or color legend), the
    // note, or a point's name, kept with its style — never a drawing's (Plotly moves its
    // own texts, and a drawing's move is the drawing's own drag).
    onPlotMove.current = (moved, names) => {
      if (Array.isArray(moved.shapes)) {
        const shape = moved.shapes.at(-1) as { type?: string; x0?: number; y0?: number; x1?: number; y1?: number; path?: string } | undefined;
        // A gate tool's shape is a population, not an annotation
        // (Dec 18 QA): predicate on the plotted pair, appended to the
        // sample's gating tree under the population this graph plots
        // (or the root). The redraw overlays it with its % label.
        if (gateTool && shape && flowSampleNodeId && flowParams.x && flowParams.y) {
          const predicate =
            gateTool === "ellipse"
              ? predicateFromDrawnShape(gateTool, shape, flowParams.x, flowParams.y)
              : (gatePredicateFromShape(shape, flowParams.x, flowParams.y) ?? undefined);
          const sampleNode = nodes[flowSampleNodeId];
          const ref = sampleNode?.type === "sample" ? readFlowSample(sampleNode.flowSample) : null;
          if (predicate && ref) {
            try {
              const { populations } = appendGatePopulation(
                ref.gating?.populations ?? [],
                predicate,
                options.flowPopulationId,
              );
              validateGatingTree(populations);
              updateFlowSampleGating(flowSampleNodeId, { populations });
            } catch {
              // A refused tree leaves the plot as it was; the gate
              // editor on the sample sheet is where it can be fixed.
            }
          }
          setGateTool(null);
          return;
        }
        const drawing = shape && drawingOf(tool, shape, breaksRef.current);
        if (drawing) set({ drawings: [...drawings, drawing] });
        setTool("select");
        return;
      }
      const text = movedText(moved as Record<string, number | undefined>, names);
      if (text) pressed.current = false; // the press moved a text: no points were dragged over
      if (text?.name === "legend") set({ legend: text.at });
      else if (text?.name === "note" || text?.name === DENSE_NOTE_NAME) set({ note: text.at });
      else if (text && drawingIndex(text.name) === undefined)
        set({ points: stylePoints(options.points, [text.name], { labelOffset: text.at }) });
    };
    // A point is picked with the pointer in hand only.
    onPlotClick.current = (key, add) => {
      if (tool !== "select") return;
      pointClicked.current = true;
      reflectedSelection.current = false;
      setSelected((s) => {
        if (!add) return new Set([key]);
        const next = new Set(s);
        if (!next.delete(key)) next.add(key);
        return next;
      });
    };
    onPlotSelect.current = (keys) => {
      if (!pressed.current) return;
      pressed.current = false;
      reflectedSelection.current = false;
      setSelected((s) => picked(s, keys, dragAdds.current));
    };
  });
  // Escape clears the tool, the drawing picked and the selection; ⌫ or Delete deletes the
  // drawing picked — unless it's for a field being typed in.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "Escape") {
        setTool("select");
        setGateTool(null);
        setChosen(null);
        gateEdit.clearPicked();
        clearSelection();
        // Seq 953: Escape clears the shared selection too, so a table's
        // rows reflected here do not ring again on the next redraw.
        clearUnifiedSelection();
        clearSelectedText();
      } else if ((e.key === "Backspace" || e.key === "Delete") && !e.metaKey && !e.ctrlKey) deleteChosen();
      else if (e.key.startsWith("Arrow") && !e.defaultPrevented && !e.metaKey && !e.ctrlKey && !e.altKey) {
        // The arrow keys move the drawing picked by a px (⇧: 10); an arrow the sidebar
        // took (it moves its selection) is its own.
        const by = e.shiftKey ? 10 : 1;
        const step = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] }[e.key]!;
        if (edit.nudge(step[0], step[1])) e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ── Overlays from the table's analyses ───────────────────────────────

  const analyses = Object.values(nodes).filter((n) => n.type === "analysis" && n.parentId === node.parentId);
  // Significance brackets read the chosen analyses' own results (the ones their views
  // show). One id is the legacy single source; `sigAnalysisIds` names several — a
  // grouped-scatter's multiple t tests, one per copy table. Each runs on its own
  // parent table's data (a copy's test reads the copy's numbers, not the graph's
  // table's), and its brackets land on the graph's rows, which a copy shares with
  // the original.
  const stars = (family === "column" && type !== "column-hbars") || GROUPED_STARS.has(type); // brackets stand over vertical bars; horizontal bars take none, as grouped-hbars
  const sigIdKey = sigAnalysisIdsOf(options).join("\n");
  const sigAnalyses = sigIdKey
    .split("\n")
    .filter(Boolean)
    .map((id) => nodes[id])
    .filter((n): n is ProjectNode => n !== undefined && n.type === "analysis");
  const sigOutcomes = useAnalyses(
    stars
      ? sigAnalyses.map((a) => ({
          id: a.id,
          type: a.analysisType,
          // A frozen graph's brackets come from its snapshot when the
          // analysis ran on the graph's own table (Issue #17 remainder);
          // a copy-table analysis still reads its own table's live data.
          data: overlayAnalysisData(node, a, nodes),
          params: a.analysisParams,
        }))
      : [],
  );
  // None while its analyses run (their stars come once R answers); none from an analysis
  // of other data sets than those the graph shows (`starsFit`). The memo reads the
  // current nodes but keys on the stable pieces, so an unrelated store change doesn't
  // rebuild the list and redraw the plot.
  const comparisons = React.useMemo(() => {
    if (!stars || !sigAnalyses.length) return [];
    const fitting = sigAnalyses.filter((a) => starsFit(a, choosable, shownSets ?? choosable));
    if (!fitting.length) return [];
    if (!sigOutcomes) return null;
    return fitting.flatMap((a) => deriveComparisons(sigOutcomes[sigAnalyses.indexOf(a)] ?? null, a.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stars, sigIdKey, sigOutcomes, choosable.join("\n"), (shownSets ?? choosable).join("\n")]);
  // An XY scatter draws a regression of its table: a linear one's line and band it computes
  // itself; a nonlinear or logistic one's curve, from its result.
  const regNode = options.regAnalysisId ? nodes[options.regAnalysisId] : undefined;
  const regParams = regNode?.analysisParams as LinearRegressionParams | undefined;
  const curveParams =
    regNode?.analysisType === "nonlinear-regression"
      ? (regNode.analysisParams as NonlinearRegressionParams)
      : undefined;
  const logistic = regNode?.analysisType === "simple-logistic-regression";
  // Frozen/orphaned primary fit: stored result stands (sweep 174 —
  // the second fit and MLR got this in 2.22.0, the primary did not,
  // so screen re-ran it while export read the frozen result).
  const curveFrozen = Boolean(regNode?.frozen || regNode?.orphaned);
  const curveStored =
    curveFrozen && regNode?.cachedResult && !isPluginAnalysisResult(regNode.cachedResult)
      ? regNode.cachedResult
      : null;
  const curveOutcome = useAnalysis(
    type === "xy-scatter" && (curveParams || logistic) ? regNode!.analysisType : undefined,
    curveFrozen ? undefined : data,
    regNode?.analysisParams,
  );
  const curveFit = curveStored ?? (curveOutcome && !("error" in curveOutcome) ? curveOutcome : null);
  // A second fitted curve on the same scatter (regAnalysisId2 — Prism
  // plots two fits on one data graph): same cached run, dashed.
  const regNode2 = options.regAnalysisId2 ? nodes[options.regAnalysisId2] : undefined;
  const curveParams2 =
    regNode2?.analysisType === "nonlinear-regression"
      ? (regNode2.analysisParams as NonlinearRegressionParams)
      : undefined;
  // Frozen/orphaned second fit: stored result stands, no live re-run
  // (same handling as Poisson/multiple-logistic below; the export
  // resolver already read the frozen cachedResult, so screen and
  // export disagreed after a table edit).
  const curve2Frozen = Boolean(regNode2?.frozen || regNode2?.orphaned);
  const curve2Stored =
    curve2Frozen && regNode2?.cachedResult && !isPluginAnalysisResult(regNode2.cachedResult)
      ? regNode2.cachedResult
      : null;
  const curveOutcome2 = useAnalysis(
    type === "xy-scatter" && curveParams2 ? regNode2!.analysisType : undefined,
    curve2Frozen ? undefined : data,
    regNode2?.analysisParams,
  );
  const curveFit2 = curve2Stored ?? (curveOutcome2 && !("error" in curveOutcome2) ? curveOutcome2 : null);
  const demingParams = (options.demingAnalysisId ? nodes[options.demingAnalysisId]?.analysisParams : undefined) as
    DemingRegressionParams | undefined;
  // An XY scatter also draws a sibling binding analysis's fitted curve
  // (saturation or kinetics) — the same cached run (no extra R call).
  // Without one it draws only its own regression curve.
  const bindingAnalysis =
    type === "xy-scatter"
      ? analyses.find((n) => n.analysisType === "binding-saturation" || n.analysisType === "binding-kinetics")
      : undefined;
  const bindingOutcome = useAnalysis(bindingAnalysis?.analysisType, data, bindingAnalysis?.analysisParams);
  const bindingFit = bindingOutcome && !("error" in bindingOutcome) ? bindingOutcome : null;
  const bindingParams = (bindingAnalysis?.analysisParams ?? undefined) as
    BindingSaturationParams | BindingKineticsParams | undefined;
  // An XY scatter also draws a sibling enzyme-inhibition analysis's
  // fitted curves — one per inhibitor concentration — from the same cached
  // run (no extra R call), as the binding overlay above.
  const inhibitionAnalysis =
    type === "xy-scatter" ? analyses.find((n) => n.analysisType === "enzyme-inhibition") : undefined;
  const inhibitionOutcome = useAnalysis(inhibitionAnalysis?.analysisType, data, inhibitionAnalysis?.analysisParams);
  const inhibitionFit = inhibitionOutcome && !("error" in inhibitionOutcome) ? inhibitionOutcome : null;
  const inhibitionParams = (inhibitionAnalysis?.analysisParams ?? undefined) as EnzymeInhibitionParams | undefined;
  // An XY scatter also draws a sibling dose-response — Special
  // analysis's fitted curves — one per Y series — from the same cached
  // run (no extra R call), as the binding overlay above. A Schild plot
  // draws its computed points from a sibling Gaddum/Schild analysis.
  const specialAnalysis =
    type === "xy-scatter" || type === "schild-plot"
      ? analyses.find((n) => n.analysisType === "dose-response-special")
      : undefined;
  const specialOutcome = useAnalysis(specialAnalysis?.analysisType, data, specialAnalysis?.analysisParams);
  const specialFit = specialOutcome && !("error" in specialOutcome) ? specialOutcome : null;
  const specialParams = (specialAnalysis?.analysisParams ?? undefined) as DoseResponseSpecialParams | undefined;
  // An XY scatter also draws a sibling "Plot a function" analysis's generated
  // curves — from the same cached run (no extra work), as the overlays above.
  // The node itself is found before the data checks (above), so an empty
  // parent table still draws; the outcome lands here when the run finishes.
  const plotFunctionOutcome = useAnalysis(
    plotFunctionAnalysis?.analysisType,
    data,
    plotFunctionAnalysis?.analysisParams,
  );
  const plotFunctionResult =
    plotFunctionOutcome && !("error" in plotFunctionOutcome) ? plotFunctionOutcome : null;
  // A logistic-curve graph fits its own curve (no analysis node needed): the
  // first Y series is the binary outcome, as in the analysis's default.
  const logisticY = columns[1]?.name;
  const logisticOutcome = useAnalysis(
    type === "logistic-curve" && logisticY ? "simple-logistic-regression" : undefined,
    data,
    { y: logisticY },
  );
  const logisticFit = logisticOutcome && !("error" in logisticOutcome) ? logisticOutcome : null;
  // A forest plot draws a sibling Cox regression's hazard ratios, and a
  // survival curve on a Multiple Variables table stratifies by its binary
  // covariate — both from the same cached runAnalysis result (no extra R call).
  const coxAnalysis = options.coxAnalysisId ? nodes[options.coxAnalysisId] : undefined;
  const coxOutcome = useAnalysis(
    (type === "forest-plot" || (type === "survival" && parent?.tableType === "multiple")) &&
      coxAnalysis?.analysisType === "cox-proportional-hazards"
      ? "cox-proportional-hazards"
      : undefined,
    data,
    coxAnalysis?.analysisParams,
  );
  const coxResult = coxOutcome && !("error" in coxOutcome) ? coxOutcome : null;
  const coxParams = (coxAnalysis?.analysisParams ?? undefined) as CoxPHParams | undefined;
  // An observed-vs-fitted graph draws a sibling Poisson regression's fitted
  // counts (closed-form in TS from its coefficients) — the same cached
  // runAnalysis result, no extra R call. Without one it draws only its axes.
  const poissonAnalysis = options.poissonAnalysisId ? nodes[options.poissonAnalysisId] : undefined;
  // A frozen or orphaned analysis never re-runs (as its sheet and the
  // export resolver treat it): the stored result stands, and the live
  // hook gets no data to run on.
  const poissonFrozen = Boolean(poissonAnalysis?.frozen || poissonAnalysis?.orphaned);
  const poissonStored =
    poissonFrozen && poissonAnalysis?.cachedResult && !isPluginAnalysisResult(poissonAnalysis.cachedResult)
      ? poissonAnalysis.cachedResult
      : null;
  const poissonOutcome = useAnalysis(
    type === "observed-fitted" && poissonAnalysis?.analysisType === "poisson-regression"
      ? "poisson-regression"
      : undefined,
    poissonFrozen ? undefined : data,
    poissonAnalysis?.analysisParams,
  );
  const poissonResult = poissonStored ?? (poissonOutcome && !("error" in poissonOutcome) ? poissonOutcome : null);
  const poissonParams = (poissonAnalysis?.analysisParams ?? undefined) as PoissonRegressionParams | undefined;
  // The same observed-vs-fitted graph alternatively draws a sibling
  // "Multiple logistic regression" analysis's fitted probabilities (seq 342) —
  // the same cached run, no extra R call. A linked Poisson result wins when
  // both are set, so existing graphs draw exactly as before.
  const multiLogisticAnalysis = options.multiLogisticAnalysisId
    ? nodes[options.multiLogisticAnalysisId]
    : undefined;
  const multiLogisticFrozen = Boolean(multiLogisticAnalysis?.frozen || multiLogisticAnalysis?.orphaned);
  const multiLogisticStored =
    multiLogisticFrozen &&
    multiLogisticAnalysis?.cachedResult &&
    !isPluginAnalysisResult(multiLogisticAnalysis.cachedResult)
      ? multiLogisticAnalysis.cachedResult
      : null;
  const multiLogisticOutcome = useAnalysis(
    type === "observed-fitted" && multiLogisticAnalysis?.analysisType === "multiple-logistic-regression"
      ? "multiple-logistic-regression"
      : undefined,
    multiLogisticFrozen ? undefined : data,
    multiLogisticAnalysis?.analysisParams,
  );
  const multiLogisticResult =
    multiLogisticStored ??
    (multiLogisticOutcome && !("error" in multiLogisticOutcome) ? multiLogisticOutcome : null);
  const multiLogisticParams = (multiLogisticAnalysis?.analysisParams ?? undefined) as
    | MultipleLogisticRegressionParams
    | undefined;
  // A covariance heatmap draws a sibling Multiple regression's
  // coefficients' covariance matrix — the same cached runAnalysis result
  // (no extra R call). Without one it draws only its axes, and the Format
  // panel says to run the analysis first — exactly like the forest plot.
  const mlrAnalysis = options.mlrAnalysisId ? nodes[options.mlrAnalysisId] : undefined;
  // Frozen/orphaned handling mirrors Poisson/logistic above (sweep 173
  // C2): a frozen or orphaned MLR never re-runs; its stored result
  // stands for the covariance heatmap, actual-vs-predicted and
  // residuals alike.
  const mlrFrozen = Boolean(mlrAnalysis?.frozen || mlrAnalysis?.orphaned);
  const mlrStored =
    mlrFrozen && mlrAnalysis?.cachedResult && !isPluginAnalysisResult(mlrAnalysis.cachedResult)
      ? mlrAnalysis.cachedResult
      : null;
  const mlrOutcome = useAnalysis(
    (type === "covariance-heatmap" || type === "observed-fitted" || type === "residuals") &&
      mlrAnalysis?.analysisType === "multiple-regression"
      ? "multiple-regression"
      : undefined,
    mlrFrozen ? undefined : data,
    mlrAnalysis?.analysisParams,
  );
  const mlrResult = mlrStored ?? (mlrOutcome && !("error" in mlrOutcome) ? mlrOutcome : null);
  const mlrParams = (mlrAnalysis?.analysisParams ?? undefined) as
    | MultipleRegressionParams
    | undefined;
  // A scree plot or scores biplot draws a sibling Principal component
  // analysis's variance/loadings/scores — the same cached runAnalysis result
  // (no extra R call). Without one it draws only its axes, and the Format
  // panel says to run the analysis first — exactly like the forest plot.
  const pcaAnalysis = options.pcaAnalysisId ? nodes[options.pcaAnalysisId] : undefined;
  const pcaOutcome = useAnalysis(
    (type === "scree-plot" || type === "pca-biplot") &&
      pcaAnalysis?.analysisType === "principal-component-analysis"
      ? "principal-component-analysis"
      : undefined,
    data,
    pcaAnalysis?.analysisParams,
  );
  const pcaResult = pcaOutcome && !("error" in pcaOutcome) ? pcaOutcome : null;
  // A cluster scatter draws a sibling K-means clustering's assignments and
  // centres — the same cached runAnalysis result (no extra R call). Without
  // one it draws only its axes, and the Format panel says to run the
  // analysis first — exactly like the scree plot.
  const kmeansAnalysis = options.kmeansAnalysisId ? nodes[options.kmeansAnalysisId] : undefined;
  const kmeansOutcome = useAnalysis(
    type === "kmeans-scatter" && kmeansAnalysis?.analysisType === "k-means" ? "k-means" : undefined,
    data,
    kmeansAnalysis?.analysisParams,
  );
  const kmeansResult = kmeansOutcome && !("error" in kmeansOutcome) ? kmeansOutcome : null;
  // A dendrogram or a choosing-k plot draws a sibling Hierarchical
  // clustering's tree and diagnostics — the same cached runAnalysis result
  // (no extra R call). Without one it draws only its axes, and the Format
  // panel says to run the analysis first — exactly like the scree plot.
  const hclustAnalysis = options.hclustAnalysisId ? nodes[options.hclustAnalysisId] : undefined;
  const hclustOutcome = useAnalysis(
    (type === "dendrogram" || type === "elbow-plot" || type === "silhouette-plot" || type === "gap-plot") &&
      hclustAnalysis?.analysisType === "hierarchical-clustering"
      ? "hierarchical-clustering"
      : undefined,
    data,
    hclustAnalysis?.analysisParams,
  );
  const hclustResult = hclustOutcome && !("error" in hclustOutcome) ? hclustOutcome : null;
  // An estimation plot draws a sibling Compare two groups analysis's
  // difference between means with its 95% CI — the same cached runAnalysis
  // result (no extra R call). Without one it draws only the raw data, and
  // the Format panel says to run the analysis first — exactly like the
  // forest plot.
  const ttestAnalysis = options.ttestAnalysisId ? nodes[options.ttestAnalysisId] : undefined;
  const ttestOutcome = useAnalysis(
    type === "estimation-plot" && ttestAnalysis?.analysisType === "compare-two-groups"
      ? "compare-two-groups"
      : undefined,
    data,
    ttestAnalysis?.analysisParams,
  );
  const ttestResult = ttestOutcome && !("error" in ttestOutcome) ? ttestOutcome : null;
  // A smooth-curve graph draws a sibling Spline and Lowess analysis's fitted
  // curve — the same cached runAnalysis result (no extra R call). Without one
  // it draws only the points, and the Format panel prompts for one.
  const smoothAnalysis = options.smoothAnalysisId ? nodes[options.smoothAnalysisId] : undefined;
  const smoothOutcome = useAnalysis(
    type === "smooth-curve" && smoothAnalysis?.analysisType === "spline-lowess" ? "spline-lowess" : undefined,
    data,
    smoothAnalysis?.analysisParams,
  );
  const smoothResult = smoothOutcome && !("error" in smoothOutcome) ? smoothOutcome : null;
  // A Monte Carlo histogram draws a sibling Monte Carlo simulation's
  // statistic distribution — the same cached runAnalysis result (no extra R
  // call). Without one it draws only its axes, and the Format panel says to
  // run the analysis first — exactly like the scree plot.
  const mcAnalysis = options.monteCarloAnalysisId ? nodes[options.monteCarloAnalysisId] : undefined;
  const mcOutcome = useAnalysis(
    type === "monte-carlo-histogram" && mcAnalysis?.analysisType === "monte-carlo" ? "monte-carlo" : undefined,
    data,
    mcAnalysis?.analysisParams,
  );
  const mcResult = mcOutcome && !("error" in mcOutcome) ? mcOutcome : null;
  // A survival curve on a Multiple Variables table plots the Cox analysis's
  // time/status columns, stratified by its binary covariate (or one curve for
  // all subjects); without a Cox analysis it draws nothing — the Format panel
  // says to pick one.
  const coxSurvivalCols = React.useMemo(
    () =>
      type === "survival" && parent?.tableType === "multiple"
        ? coxResult && coxParams && data
          ? (coxSurvivalColumns(data, coxParams) ?? [])
          : []
        : undefined,
    [type, parent?.tableType, coxResult, coxParams, data],
  );

  // ── Drawing ──────────────────────────────────────────────────────────

  // Ctrl+scroll or a pinch zooms the view round the pointer: the spot of the sheet under
  // it (`anchor`, a fraction of the sheet) stays there, the view scrolling once the sheet
  // has its new size. A non-passive listener, so the page itself doesn't zoom.
  const sheetRef = React.useRef<HTMLDivElement>(null);
  const anchor = React.useRef<{ x: number; y: number; fx: number; fy: number } | null>(null);
  // Reset (below) also re-centres the desk: the zoom gesture's leftover scroll
  // would otherwise leave the sheet off-centre at the fit.
  const resetScroll = React.useRef(false);
  // One reset operation for the keyboard and button paths: when the zoom
  // already equals the fit, resetting changes nothing numeric, so the
  // layout effect below never runs — consume the re-centre synchronously
  // instead of leaving a stale flag for the next zoom gesture to eat.
  const resetZoomFit = () => {
    if (zoomRef.current === fit) {
      resetScroll.current = false;
      anchor.current = null;
      if (canvasRef.current) {
        canvasRef.current.scrollLeft = 0;
        canvasRef.current.scrollTop = 0;
      }
    } else resetScroll.current = true;
    setExplicitZoom(null);
  };
  React.useEffect(() => {
    const el = canvasRef.current!;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const r = sheetRef.current?.getBoundingClientRect();
      if (r)
        anchor.current = {
          x: e.clientX,
          y: e.clientY,
          fx: (e.clientX - r.left) / r.width,
          fy: (e.clientY - r.top) / r.height,
        };
      setExplicitZoom(clamp(zoomRef.current * (1 - e.deltaY * 0.01), ZOOM_LIMITS));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [setExplicitZoom]);
  React.useLayoutEffect(() => {
    const view = canvasRef.current;
    // Resetting the zoom returns to the fit — and to the fit's centred scroll:
    // the sheet fits the pane at the fit, so 0,0 is its centred position.
    if (resetScroll.current) {
      resetScroll.current = false;
      if (view) {
        view.scrollLeft = 0;
        view.scrollTop = 0;
      }
      return;
    }
    const a = anchor.current;
    const r = sheetRef.current?.getBoundingClientRect();
    anchor.current = null;
    if (!a || !r || !view) return;
    view.scrollLeft += r.left + a.fx * r.width - a.x;
    view.scrollTop += r.top + a.fy * r.height - a.y;
  }, [zoom]);

  // The volcano's points are WebGL pixels, not shapes: once a zoom gesture ends, they are
  // redrawn at the screen's resolution times the zoom (Plotly allows up to 4), so they stay sharp.
  const [settledZoom, setSettledZoom] = React.useState(1);
  React.useEffect(() => {
    const t = setTimeout(() => setSettledZoom(zoom), 200);
    return () => clearTimeout(t);
  }, [zoom]);
  const glRatio = family === "volcano" ? clamp(Math.ceil(devicePixelRatio * settledZoom * 2) / 2, GL_RATIO) : 2;

  /** Follows the plot's clicks, hovers and dragged-over points (once per drawn element). */
  const listen = (el: PlotElement) => {
    el.on("plotly_click", (e) => {
      const [key] = keysOf(e.points);
      if (key) onPlotClick.current(key, e.event.metaKey || e.event.shiftKey);
    });
    el.on("plotly_hover", (e) => (hovered.current = keysOf(e.points)[0] ?? null));
    el.on("plotly_unhover", () => (hovered.current = null));
    // Without an event: the drag was undone (Plotly's own double-click), nothing picked.
    el.on("plotly_selected", (e) => e && onPlotSelect.current(keysOf(e.points)));
    // A text moved by hand; a color legend's move comes as a restyle of its trace.
    const names = () => (el.layout.annotations ?? []).map((a) => a.name);
    el.on("plotly_relayout", (moved) => onPlotMove.current(moved, names()));
    el.on("plotly_restyle", ([moved]) => onPlotMove.current(moved, names()));
  };

  // Draws at the committed size. `Plotly.react` updates the chart in place, and an
  // explicit width and height make every draw a full, deterministic layout.
  const allSeriesKey = allSeries.join("\n");
  const drawSnapRef = React.useRef({
    allSeries,
    atValues,
    axesX: axes.x,
    axesY: axes.y,
    buildOptions,
    columns,
    data,
    dataset,
    demingParams,
    drawColumns,
    drawDataset,
    drawings,
    family,
    flowBuildOptions,
    horizontal,
    logDrawn,
    logistic,
    mlrResult,
    options,
    parent,
    plotFunctionAnalysis,
    regNode,
    scaled,
    seriesNamesCount: seriesNames.length,
    size,
    stars,
    titleKey,
  });
  drawSnapRef.current = {
    allSeries,
    atValues,
    axesX: axes.x,
    axesY: axes.y,
    buildOptions,
    columns,
    data,
    dataset,
    demingParams,
    drawColumns,
    drawDataset,
    drawings,
    family,
    flowBuildOptions,
    horizontal,
    logDrawn,
    logistic,
    mlrResult,
    options,
    parent,
    plotFunctionAnalysis,
    regNode,
    scaled,
    seriesNamesCount: seriesNames.length,
    size,
    stars,
    titleKey,
  };
  React.useEffect(() => {
    const el = containerRef.current;
    if (!el || !hasData) return;
    let current = true;
    const {
      allSeries: curAllSeries,
      atValues: curAtValues,
      axesX: curAxesX,
      axesY: curAxesY,
      buildOptions: curBuildOptions,
      columns: curColumns,
      data: curData,
      dataset: curDataset,
      demingParams: curDemingParams,
      drawColumns: curDrawColumns,
      drawDataset: curDrawDataset,
      drawings: curDrawings,
      family: curFamily,
      flowBuildOptions: curFlowBuildOptions,
      horizontal: curHorizontal,
      logDrawn: curLogDrawn,
      logistic: curLogistic,
      mlrResult: curMlrResult,
      options: curOptions,
      parent: curParent,
      plotFunctionAnalysis: curPlotFunctionAnalysis,
      regNode: curRegNode,
      scaled: curScaled,
      seriesNamesCount: curSeriesNamesCount,
      size: curSize,
      stars: curStars,
      titleKey: curTitleKey,
    } = drawSnapRef.current;
    void loadPlotly().then(async (Plotly) => {
      if (!current) return;
      // The cluster scatter's series are its clusters (graphSeries has no
      // fixed list for them), so the paint is sized by the linked result's
      // cluster count — otherwise a gradient palette would colour every
      // cluster the same.
      const paint = paintOf(
        curOptions,
        type === "kmeans-scatter" && kmeansResult?.kmeansClusters
          ? kmeansResult.kmeansClusters.length
          : curAllSeries.length,
        curAllSeries,
      );
      const fig = GRAPHS[type].build(coxSurvivalCols ?? volcanoColumns, curFlowBuildOptions, paint, curDrawDataset?.titles, curDrawDataset?.summary, curParent?.tableType);
      applyNumberFormats(fig, curBuildOptions, GRAPHS[type].horizontal);
      // A date/elapsed X column (seq 332 part D): the X axis draws date
      // labels (or elapsed labels) instead of plain numbers — on the graphs
      // whose X is the table's X column, from the primary table's format
      // (an extra source table's own format does not move the shared axis).
      if (hasTableXAxis(type, curBuildOptions) && curData && (curData.xFormat === "date" || curData.xFormat === "elapsed")) {
        const conversion = curData.xConversion ?? { units: "days" };
        applyDateAxis(fig, curBuildOptions, {
          format: curData.xFormat,
          conversion,
          zeroMs: curData.xFormat === "date" ? xZeroMs(curDataset?.columns[0]?.cells ?? [], conversion) : null,
        });
      }
      // Hidden axes, user-added ticks and scale bars (seq 401/402), after
      // the number/date passes they compose with; the scale-bar shapes
      // land before the axis breaks further below, so a broken axis
      // remaps them with the data.
      applyAxisVisibility(fig, curBuildOptions, GRAPHS[type].horizontal);
      applyAdditionalTicks(fig, curBuildOptions, GRAPHS[type].horizontal, {
        dateX:
          hasTableXAxis(type, curBuildOptions) &&
          !!curData &&
          (curData.xFormat === "date" || curData.xFormat === "elapsed"),
      });
      applyScaleBars(fig, curBuildOptions, GRAPHS[type].horizontal);
      // Seq 403-407 axis passes, as the export pipeline draws them: minor
      // ticks compose over seq 402's, reversal flips the axis (a break
      // composes its own below), label extras wrap the final labels.
      applyMinorTicks(fig, curBuildOptions, GRAPHS[type].horizontal, {
        dateX: hasTableXAxis(type, curBuildOptions) && !!curData && (curData.xFormat === "date" || curData.xFormat === "elapsed"),
      });
      applyAxisReversal(fig, curBuildOptions, GRAPHS[type].horizontal);
      // Label extras run below, after the overlays and breaks that
      // replace the axis labels/angles they decorate.
      fig.data = withCaps(fig.data, curOptions);
      // Plotting order (seq 363) over the base chart's traces, as the export
      // builder applies it; overlays appended below stay on top.
      applyPlotOrder(fig, curOptions);
      // The graph alerts (seq 225 remainder L6): error bars asked for with
      // no error values to draw, and points outside the axes the user set —
      // as notes on the canvas, unless alerts are off in Preferences.
      if (graphAlerts) {
        for (const alert of graphAlertsFor(fig.data, curOptions, type)) addNote(fig, alert, curOptions);
      }
      // A graph whose sibling analysis isn't linked draws only its axes or
      // points: say so on the canvas (G-F7), instead of leaving bare axes —
      // unless graph alerts are off in Preferences (seq 225 remainder L6).
      const unlinked = (t: GraphType) => {
        if (!graphAlerts) return;
        const note = unlinkedAnalysisNote(t);
        if (note) addNote(fig, note, curOptions);
      };
      // Each axis's title as drawn, so Text shows a title given by default.
      const titles = Object.fromEntries(
        (["x", "y", "y2"] as const).map((of) => {
          const axis = fig.layout[`${of === "y2" ? "yaxis2" : `${of}axis`}`] as
            { title?: { text?: string } } | undefined;
          return [curTitleKey(of), axis?.title?.text ?? ""];
        }),
      );
      setDrawnTitles((was) => (JSON.stringify(was) === JSON.stringify(titles) ? was : titles));
      if (curStars && (comparisons?.length ?? 0) > 0)
        addSignificance(fig, curColumns, type, curOptions, comparisons ?? [], curDataset?.titles, curDataset?.summary);
      if (type === "xy-scatter" && curveParams) {
        const { x, ys } = splitXY(curColumns);
        const fitted = curveParams.ys ?? [curveParams.y ?? ys[0]?.name ?? ""];
        // Honor the pinned yColumn on screen too (sweep 174: export
        // did, screen picked the first same-titled dataset).
        const y0 =
          (curveParams.yColumn !== undefined
            ? xyDataSetAt(curColumns, curveParams.yColumn, curveParams.y ?? fitted[0])
            : undefined) ??
          ys.find((s) => s.name === (curveParams.y ?? fitted[0])) ??
          ys[0];
        if (curveFit && x && y0 && curOptions.regShowLine)
          addFittedCurve(fig, x, y0, ys, curveParams.model, curveFit, curOptions.regShowEquation, curOptions, paint);
      } else if (type === "xy-scatter" && curLogistic) {
        const { x, ys } = splitXY(curColumns);
        const y = ys.find((s) => s.name === (curRegNode?.analysisParams as SimpleLogisticRegressionParams)?.y) ?? ys[0];
        if (curveFit && x && y && curOptions.regShowLine)
          addAnalysisLogisticCurve(fig, x, y, ys, curveFit, curOptions.regShowEquation, curOptions, paint);
      } else if (type === "xy-scatter" && curRegNode) addRegression(fig, curColumns, curOptions, regParams, paint);
      if (type === "xy-scatter" && curveParams2 && curveFit2 && curOptions.regShowLine) {
        const { x, ys } = splitXY(curColumns);
        const fitted2 = curveParams2.ys ?? [curveParams2.y ?? ys[0]?.name ?? ""];
        const y2 =
          (curveParams2.yColumn !== undefined
            ? xyDataSetAt(curColumns, curveParams2.yColumn, curveParams2.y ?? fitted2[0])
            : undefined) ??
          ys.find((s) => s.name === (curveParams2.y ?? fitted2[0])) ??
          ys[0];
        if (x && y2)
          // The second curve is dashed by default so the two fits read apart;
          // an explicitly chosen non-solid dash is honoured, but a solid
          // fitDash (the first curve's style) must not defeat the
          // distinction (sweep 173 C1).
          addFittedCurve(fig, x, y2, ys, curveParams2.model, curveFit2, false, { ...curOptions, fitDash: curOptions.fitDash && curOptions.fitDash !== "solid" ? curOptions.fitDash : "dash" }, paint);
      }
      if (type === "xy-scatter" && curOptions.demingAnalysisId) addDeming(fig, curColumns, curOptions, curDemingParams, paint);
      if (bindingFit && bindingParams) addBindingCurve(fig, curColumns, curOptions, bindingFit, bindingParams, paint);
      if (inhibitionFit && inhibitionParams)
        addEnzymeInhibitionCurve(fig, curColumns, curOptions, inhibitionFit, inhibitionParams, paint);
      if (specialFit && specialParams && type === "xy-scatter")
        addDoseResponseSpecialCurve(fig, curColumns, curOptions, specialFit, specialParams, paint);
      if (type === "xy-scatter" && plotFunctionResult?.generatedCurves)
        addGeneratedCurves(fig, plotFunctionResult, paint, curSeriesNamesCount, curOptions);
      else if (
        type === "xy-scatter" &&
        curPlotFunctionAnalysis &&
        plotFunctionOutcome &&
        "error" in plotFunctionOutcome
      )
        addNote(fig, plotFunctionOutcome.error, curOptions);
      if (type === "schild-plot") {
        if (
          specialFit &&
          specialParams &&
          (specialParams.model === "schild" || specialParams.model === "schild-slope-1")
        )
          addSchildPlot(fig, specialFit, specialParams, paint, curOptions);
        else unlinked("schild-plot");
      }
      if (type === "smooth-curve") {
        if (smoothResult) addSmoothCurve(fig, curColumns, curOptions, smoothResult, paint);
        else unlinked("smooth-curve");
      }
      if (type === "logistic-curve") {
        // A non-binary Y has no fit to draw: the build already leaves the
        // points on their own scale, and the runner's error is shown as a
        // note (F-02) instead of a silent empty 0–1 plot.
        if (logisticFit) addLogisticCurve(fig, curColumns, logisticFit, paint);
        else {
          const note = logisticCurveNote(logisticOutcome);
          if (graphAlerts && note) addNote(fig, note, curOptions);
        }
      }
      if (type === "forest-plot") {
        if (coxResult) addForestPlot(fig, coxResult, paint, curOptions);
        else unlinked("forest-plot");
      }
      if (type === "estimation-plot") {
        if (ttestResult) addEstimationPlot(fig, curColumns, ttestResult, paint, curOptions);
        else unlinked("estimation-plot");
      }
      if (type === "observed-fitted") {
        // The overlays read the analysis's source table by column name (a
        // categorical predictor resolves through its cells), so they get
        // the primary dataset's full columns, not the numeric-only ones.
        const sourceColumns = curDataset ? curDataset.columns : curColumns;
        if (poissonResult) addObservedFitted(fig, sourceColumns, poissonResult, poissonParams, paint, curOptions);
        else if (multiLogisticResult)
          addObservedFittedLogistic(fig, sourceColumns, multiLogisticResult, multiLogisticParams, paint, curOptions);
        else if (curMlrResult)
          addObservedFittedLinear(fig, sourceColumns, curMlrResult, mlrParams, paint, curOptions);
        else unlinked("observed-fitted");
      }
      if (type === "covariance-heatmap") {
        if (curMlrResult) addCovarianceHeatmap(fig, curMlrResult, curOptions);
        else unlinked("covariance-heatmap");
      }
      if (type === "residuals" && curParent?.tableType === "multiple") {
        const sourceColumns = curDataset ? curDataset.columns : curColumns;
        if (curMlrResult) addMlrResiduals(fig, sourceColumns, curMlrResult, mlrParams, paint, curOptions);
        else unlinked("residuals");
      }
      if (type === "scree-plot") {
        if (pcaResult) addScreePlot(fig, pcaResult, paint, curOptions);
        else unlinked("scree-plot");
      }
      if (type === "monte-carlo-histogram") {
        if (mcResult) addMonteCarloHistogram(fig, mcResult, paint);
        else unlinked("monte-carlo-histogram");
      }
      if (type === "pca-biplot") {
        if (pcaResult) addPcaBiplot(fig, pcaResult, curOptions, paint);
        else unlinked("pca-biplot");
      }
      if (type === "kmeans-scatter") {
        if (kmeansResult)
          addKmeansScatter(fig, curColumns, kmeansResult, curOptions, paint, curDrawDataset?.titles);
        else unlinked("kmeans-scatter");
      }
      if (type === "dendrogram") {
        if (hclustResult) addDendrogram(fig, hclustResult, paint, curOptions);
        else unlinked("dendrogram");
      }
      if (type === "elbow-plot") {
        if (hclustResult) addElbowPlot(fig, hclustResult, paint);
        else unlinked("elbow-plot");
      }
      if (type === "silhouette-plot") {
        if (hclustResult) addSilhouettePlot(fig, hclustResult, paint, curOptions);
        else unlinked("silhouette-plot");
      }
      if (type === "gap-plot") {
        if (hclustResult) addGapPlot(fig, hclustResult, paint);
        else unlinked("gap-plot");
      }
      // Bar hover before the capture below, so the inset copies built
      // from preMaskData carry it too (sweep 132 L8; sweep 134: the
      // sweep-133 deletion called this dead, but unlike the export
      // builder the view never hovered the base bars before here, so
      // inset bars lost their value hover). The pass after
      // pointsOverAxes is idempotent and covers anything added since.
      applyBarHover(fig);
      // Kept for the inset copies below: pointsOverAxes nulls the main
      // panel's out-of-range points, but an inset window may contain them.
      const preMaskData = fig.data;
      pointsOverAxes(fig);
      // Bar hover names the bar's value, not its size over a moved
      // baseline (sweep 131).
      applyBarHover(fig);
      // The points' names are part of the figure (the volcano places its own, among the
      // genes it names); the selection ring only of the view. Labels clamp to the plot
      // edge (G-F4): the geometry comes from the figure's own ranges and size.
      const labels =
        curFamily === "volcano"
          ? []
          : pointLabels(
              fig.data,
              curOptions.points,
              curDataset?.rowLabels ?? curDataset?.titles,
              curOptions.fontSize,
              labelPlotGeometry(fig.data, fig.layout, curOptions),
            ).map((label) => labelOnAxes(label, curScaled, curOptions, !!curHorizontal));
      addToLayout(fig, { annotations: labels });
      if (graphHasValueAxis(type, curOptions, curAtValues) && curOptions.refLines?.length)
        addToLayout(
          fig,
          refLineParts(curOptions, !!curHorizontal, type, (line) =>
            refLineBandHalfWidth(line, refBandSets(curDataset?.sets ?? [], curParent?.tableType), curDataset?.summary),
          ),
        );
      // Grand mean/median lines (seq 369) over the drawn data values
      // on the left value axis (`grandStatValues` — sweep 129 M6), as
      // the export builder draws them.
      if (curOptions.grandMean || curOptions.grandMedian) {
        addToLayout(
          fig,
          grandStatParts(
            curOptions,
            grandStatValues(type, curColumns, curOptions, curDrawDataset?.summary, curParent?.tableType),
            !!curHorizontal,
            type,
          ),
        );
      }
      // What was drawn by hand, over everything else, on a graph with axes.
      if (curAxesX || curAxesY) addDrawings(fig, curOptions, curLogDrawn);
      // Seq 408–414: frame, page colours, spines, origins, Y-title
      // placement, category ticks and row-title labels — after the
      // overlays above, before the inset copies and the breaks (a broken
      // axis remaps the origin lines and owns its ticks).
      applyAxisFrame(fig, curBuildOptions, {
        horizontal: !!curHorizontal,
        rowTitles: curDrawDataset?.titles,
        rowXs: hasTableXAxis(type, curBuildOptions) ? splitXY(curDrawColumns).x?.byRow : undefined,
        dateX:
          hasTableXAxis(type, curBuildOptions) &&
          !!curData &&
          (curData.xFormat === "date" || curData.xFormat === "elapsed"),
      });
      // Axis hiding reapplies to the final layout (an overlay replacing
      // fig.layout would otherwise resurrect hidden axes).
      applyAxisVisibility(fig, curBuildOptions, GRAPHS[type].horizontal);
      // The inset panel (parity/graph-inset-zoom): copies of the built
      // traces (base chart and overlays alike) inside the zoom window,
      // added after the point labels (so they label the main panel only)
      // and before the breaks, whose remap leaves the inset axes alone.
      // Built from the pre-mask traces so a point the main panel's typed
      // range hid still reaches an inset window containing it.
      {
        const maskedData = fig.data;
        fig.data = preMaskData;
        withInset(fig, curBuildOptions);
        const copies = fig.data.slice(preMaskData.length);
        fig.data = [...maskedData, ...copies];
      }
      // B17: the breaks draw last, over the base chart and every overlay, so
      // the traces, brackets, curves, reference lines and drawings all
      // remap together (the selection ring below reads the remapped data).
      // `buildOptions` carries the info-constant hooks resolved, as the
      // number formats above do. The returned display maps are kept for
      // the pointer handlers: without them a click would store a display
      // coordinate as data. Keyed by physical axis — a horizontal graph's
      // swap is already in them (physical X carries the logical Y break).
      breaksRef.current = applyAxisBreaks(fig, curBuildOptions, !!curHorizontal).displays;
      // Label extras last: they decorate the final tick labels and
      // angles (breaks install their own ticktext, overlays their own
      // angles — either would overwrite an earlier decoration).
      applyAxisLabelExtras(fig, curBuildOptions, GRAPHS[type].horizontal, {
        dateX:
          hasTableXAxis(type, curBuildOptions) &&
          !!curData &&
          (curData.xFormat === "date" || curData.xFormat === "elapsed"),
      });
      applyShowLegend(fig, curBuildOptions);
      const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent");
      const ring = selectionRing(fig.data, selected, accent);
      // A graph of individual points picks them by dragging a rectangle, always: Plotly's
      // default turns a nearly vertical or horizontal drag into a band across the plot.
      // The others stay still.
      const keys = drawnKeys(fig.data);
      if (keys.size) Object.assign(fig.layout, { dragmode: "select", selectdirection: "d" });
      // A drawing tool in hand: Plotly draws its shape (a text is placed by a click).
      // A gate tool in hand draws its gate instead, in the gate colour.
      const mode = drawMode(tool);
      if (mode !== undefined) Object.assign(fig.layout, { dragmode: mode, newshape: NEW_SHAPE });
      if (gateTool) {
        Object.assign(fig.layout, {
          dragmode: gateDragMode(gateTool),
          newshape: { line: { color: "#ef4444", width: 2 }, fillcolor: "rgba(239,68,68,0.08)", opacity: 1 },
        });
      }
      // Labels render with super/subscripts (seq 548): the drawn figure is
      // formatted, while `fig` itself stays raw — the selection keys and
      // `setDrawn` below read the raw series, and every export re-draws
      // this same formatted figure from the live div.
      const formatted = formatFigureLabels(fig);
      // A dense figure's WebGL points (dense-points.ts) redraw far faster
      // at pixel ratio 1 once they number in the tens of thousands
      // (measured ~4x at 100k under software GL), and at that density a
      // point's own sharpness is invisible in the crowd. The volcano's
      // zoom-settled ratio above is untouched.
      const glPoints = (fig.data as { type?: string; x?: unknown[] }[]).reduce(
        (sum, t) => sum + (t.type === "scattergl" ? (t.x?.length ?? 0) : 0),
        0,
      );
      await Plotly.react(
        el,
        ring ? [...formatted.data, ring] : formatted.data,
        { ...formatted.layout, ...curSize },
        {
          displayModeBar: false,
          scrollZoom: false,
          doubleClick: false,
          plotGlPixelRatio: glPoints > 20_000 ? 1 : glRatio,
          edits: MOVABLE,
        },
      );
      if (!current) return;
      // Labels that would overlap, on any axis, are spaced; the drawings, drawn hidden so
      // they never widen an axis, are shown, the axes kept as Plotly ranged them. One more
      // relayout, before the screen is painted.
      const drawnNow = drawnLayout(el) ?? {};
      const after = {
        ...fitLabels(fig.layout, { xaxis: drawnNow.xaxis, yaxis: drawnNow.yaxis }, curOptions.fontSize),
        ...drawingsShown((el as PlotElement).layout, { x: drawnNow.xaxis?.range, y: drawnNow.yaxis?.range }),
      };
      if (Object.keys(after).length) await Plotly.relayout(el, after);
      if (plottedRef.current !== el) listen(el as PlotElement);
      plottedRef.current = el;
      setDrawn(fig.data);
      if (current) livePublishRef.current();
      setPlotEl(el as PlotElement);
      setSizes(textSizes(el as PlotElement, curDrawings));
      // A selected point that's no longer drawn (its row deleted…) leaves the selection.
      if ([...selected].some((key) => !keys.has(key)))
        setSelected(new Set([...selected].filter((key) => keys.has(key))));
      const resolved = drawnLayout(el);
      const around = aroundAxes(el);
      if (around) setMargins(around);
      else if (resolved?._size) setMargins(resolved._size);
      setNewLineAt(middleOf(curHorizontal ? resolved?.xaxis : resolved?.yaxis) ?? 0);
    });
    return () => {
      current = false;
    };
  }, [
    type,
    hasData,
    volcanoColumns,
    coxSurvivalCols,
    node.graphOptions,
    comparisons,
    regParams,
    curveParams,
    curveFit,
    curveParams2,
    curveFit2,
    mlrParams,
    mlrResult,
    bindingFit,
    bindingParams,
    inhibitionFit,
    inhibitionParams,
    specialFit,
    specialParams,
    plotFunctionResult,
    plotFunctionOutcome,
    smoothResult,
    logisticFit,
    logisticOutcome,
    coxResult,
    ttestResult,
    poissonResult,
    poissonParams,
    multiLogisticResult,
    multiLogisticParams,
    pcaResult,
    kmeansResult,
    hclustResult,
    mcResult,
    allSeriesKey,
    selected,
    glRatio,
    graphAlerts,
    defaultFont,
    pValueTick,
    tool,
    gateTool,
    // A gate edit on the sample redraws the flow plot (overlay shapes);
    // the import mirror landing redraws it with its events.
    flowContext,
    flowStoreTick,
  ]);

  // Frees Plotly's resources when the chart disappears (no data, or leaving the view).
  React.useEffect(() => {
    if (hasData) return;
    const el = plottedRef.current;
    plottedRef.current = null;
    // No plot drawn: no break maps either, so a later plot never inherits a stale one.
    breaksRef.current = {};
    if (el) void loadPlotly().then((Plotly) => Plotly.purge(el));
  }, [hasData]);
  React.useEffect(
    () => () => {
      const el = plottedRef.current;
      if (el) void loadPlotly().then((Plotly) => Plotly.purge(el));
    },
    [],
  );

  // Dragging an axis: X changes the width, Y the height. Only the outline follows
  // the pointer; the size is committed (and saved) on release.
  const onResize = (e: React.PointerEvent, axis: "x" | "y") => {
    e.preventDefault();
    const start = { x: e.clientX, y: e.clientY, ...size };
    let next = size;
    const onMove = (ev: PointerEvent) => {
      // Screen pixels are divided by the view zoom.
      next = {
        width:
          axis === "x"
            ? clamp(Math.round(start.width + (ev.clientX - start.x) / zoom), GRAPH_LIMITS.width)
            : start.width,
        height:
          axis === "y"
            ? clamp(Math.round(start.height + (start.y - ev.clientY) / zoom), GRAPH_LIMITS.height)
            : start.height,
      };
      setDrag(next);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      set(next);
      setDrag(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  // The same resize from the keyboard, for the focusable slider zones below:
  // arrows step the size (Shift for 1 px), clamped to the same limits a drag
  // keeps — so the zones earn their `slider` role instead of only inviting a pointer.
  const onResizeKey = (axis: "x" | "y") => (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 1 : 10;
    const delta =
      axis === "x"
        ? e.key === "ArrowRight"
          ? step
          : e.key === "ArrowLeft"
            ? -step
            : 0
        : e.key === "ArrowUp"
          ? step
          : e.key === "ArrowDown"
            ? -step
            : 0;
    if (!delta) return;
    e.preventDefault();
    set(
      axis === "x"
        ? { width: clamp(size.width + delta, GRAPH_LIMITS.width) }
        : { height: clamp(size.height + delta, GRAPH_LIMITS.height) },
    );
  };

  // The corner zone (seq 356): one drag resizes both sides — the bottom-left
  // corner where the two axis zones meet, dragged out to grow, in to shrink.
  const onResizeBoth = (e: React.PointerEvent) => {
    e.preventDefault();
    const start = { x: e.clientX, y: e.clientY, ...size };
    let next = size;
    const onMove = (ev: PointerEvent) => {
      next = resizeBoth(start, ev.clientX - start.x, ev.clientY - start.y, zoom);
      setDrag(next);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      set(next);
      setDrag(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  // The corner from the keyboard: ←/→ the width, ↑/↓ the height, as the
  // axis zones step theirs (Shift for 1 px).
  const onResizeBothKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 1 : 10;
    const dw = e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0;
    const dh = e.key === "ArrowUp" ? step : e.key === "ArrowDown" ? -step : 0;
    if (!dw && !dh) return;
    e.preventDefault();
    set({
      width: clamp(size.width + dw, GRAPH_LIMITS.width),
      height: clamp(size.height + dh, GRAPH_LIMITS.height),
    });
  };

  const box = drag ?? size;
  const m = margins ?? marginsFor(options); // until Plotly reports the real ones

  // Selected Text (2.0.20 F13): the picked text's outline, measured off the
  // SVG node Plotly drew, after the draw (the draw is async, so measure
  // again on the next frame and once more after it lands).
  React.useEffect(() => {
    if (!textSelection || !plotEl) {
      setTextSelBox(null);
      return;
    }
    let live = true;
    const measure = () => {
      if (!live) return;
      const el = textElementNode(plotEl, textSelection.element);
      if (!el) return;
      const r = el.getBoundingClientRect();
      const c = plotEl.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      const next = {
        x: (r.left - c.left) / zoom,
        y: (r.top - c.top) / zoom,
        w: r.width / zoom,
        h: r.height / zoom,
      };
      setTextSelBox((prev) =>
        prev &&
        Math.abs(prev.x - next.x) < 0.5 &&
        Math.abs(prev.y - next.y) < 0.5 &&
        Math.abs(prev.w - next.w) < 0.5 &&
        Math.abs(prev.h - next.h) < 0.5
          ? prev
          : next,
      );
    };
    measure();
    const raf = requestAnimationFrame(measure);
    const timer = window.setTimeout(measure, 300);
    return () => {
      live = false;
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [textSelection, plotEl, zoom, box, node.graphOptions]);

  // The fit follows the visible pane: the inspector opening or closing, the window
  // resizing, or the sheet itself changing size all refit it. The observer reads
  // the live sheet size through a ref, so it never goes stale.
  const boxRef = React.useRef(box);
  boxRef.current = box;
  React.useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const update = () => setFit(fitZoom(el.clientWidth, el.clientHeight, boxRef.current.width, boxRef.current.height));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [setFit]);

  return (
    <WithInspector
      title={node.name}
      tags={[titleCase(GRAPHS[type].label)]}
      node={node}
      actions={
        <>
          {/* The source table (seq 318): what this graph derives from,
              named on the button and in its tooltip (extra source
              tables listed), opening the table on click. */}
          {parent && (
            <Button
              size="small"
              title={`Source table: ${parent.name}${
                (node.sourceTableIds ?? []).length
                  ? ` (also: ${(node.sourceTableIds ?? []).map((id) => nodes[id]?.name ?? id).join(", ")})`
                  : ""
              } — click to open`}
              aria-label={`Source table ${parent.name}. Open it.`}
              onClick={() => setActiveNode(parent.id)}
            >
              {parent.name}
            </Button>
          )}
          {/* Saved layouts (seq 634): the project's named style presets
              (seq 459) for this graph — apply one, or save this graph's
              style as a new one. The sidebar's graph menu offers the same. */}
          <Button
            size="small"
            title="Saved layouts for this graph — apply one, or save this graph's style as a new layout"
            aria-label="Saved layouts"
            onClick={() => openSelector({ kind: "saved-layouts", graphId: node.id })}
          >
            Layouts
          </Button>
          <AddFloatingNoteButton node={node} />
        </>
      }
      settings={
        <FormatPanel
          graphId={node.id}
          drawnTitles={drawnTitles}
          newLineAt={newLineAt}
          allSeries={allSeries}
          sets={choosable}
          graphType={type}
          tableType={parent?.tableType}
          sourceTables={[
            ...(parent ? [{ id: parent.id, name: parent.name, primary: true }] : []),
            ...(node.sourceTableIds ?? []).map((id) => ({
              id,
              name: nodes[id]?.name ?? id,
              primary: false,
            })),
          ]}
          availableSourceTables={rootOrder
            .filter(
              (id) =>
                nodes[id]?.type === "table" &&
                nodes[id]?.tableType === parent?.tableType &&
                id !== parent?.id &&
                !(node.sourceTableIds ?? []).includes(id),
            )
            .map((id) => ({ id, name: nodes[id]!.name }))}
          onAddSourceTable={(id) => setGraphSources(node.id, [...(node.sourceTableIds ?? []), id])}
          onRemoveSourceTable={(id) =>
            setGraphSources(
              node.id,
              (node.sourceTableIds ?? []).filter((s) => s !== id),
            )
          }
          options={options}
          set={set}
          flow={flowContext}
          analyses={analyses}
          allAnalyses={Object.values(nodes).filter((n) => n.type === "analysis")}
          analysisTables={Object.fromEntries(
            Object.values(nodes)
              .filter((n) => n.type === "analysis")
              .map((a) => [a.id, a.parentId ? nodes[a.parentId]?.name ?? "" : ""]),
          )}
          comparisons={comparisons}
          seriesNames={seriesNames}
          setSeriesStyle={setSeriesStyle}
          inspector={graphInspectorGroups({
            options,
            selectedKeys: [...selected],
            drawnStyleOf: (key) => drawnStyle(drawn, key),
            pickedDrawing: chosen !== null ? drawings[chosen] : undefined,
            dateX:
              hasTableXAxis(type, options) &&
              !!data &&
              (data.xFormat === "date" || data.xFormat === "elapsed"),
            horizontal: !!GRAPHS[type].horizontal,
          })}
          selection={
            firstStyle && {
              count: selected.size,
              style: firstStyle,
              styled: [...selected].some((key) => options.points?.[key]),
              set: (style) => styleSelected(selected, style),
              resize: (by) => resizeSelected(selected, by),
              reset: () => {
                // Both cleared maps in one store update: two patches over
                // the same render's options would let the second replace
                // the first wholesale, resurrecting the cleared styles.
                const patch: Partial<GraphOptions> = {
                  points: stylePoints(options.points, selected, null),
                };
                if (options.pointOffsets) {
                  const next = { ...options.pointOffsets };
                  for (const k of selected) delete next[k];
                  patch.pointOffsets = Object.keys(next).length ? next : undefined;
                }
                set(patch);
              },
              // Nudging (seq 365) is offered where the drawn points carry
              // keys: the XY scatter family on a numeric axis, and the
              // grouped points (interleaved scatter, bars incl. horizontal with points on).
              // Summarized points carry no keys, so the rows are refused
              // there (XY replicates shown as their mean; a summary grouped
              // table, which draws no individual points at all) instead of
              // accepting an entry nothing would move. The first selected
              // point's offset is shown, editing writes it to all selected.
              nudge:
                type === "xy-scatter" && options.xyReplicates === "mean" && options.xyStyle !== "spaghetti"
                  ? undefined
                  : type === "grouped-scatter" && dataset?.summary !== "replicates"
                    ? undefined
                    : (type === "grouped-bars" || type === "grouped-hbars") && !(options.showPoints && dataset?.summary === "replicates")
                      ? undefined
                      : type === "xy-scatter" ||
                          type === "xy-bar-scatter" ||
                          type === "grouped-scatter" ||
                          type === "grouped-bars-scatter" ||
                          type === "grouped-bars" ||
                          type === "grouped-hbars"
                        ? {
                            dx: options.pointOffsets?.[[...selected][0]]?.x ?? 0,
                            dy: options.pointOffsets?.[[...selected][0]]?.y ?? 0,
                            set: (dx, dy) => nudgeSelected(selected, dx, dy),
                          }
                        : undefined,
            }
          }
          drawings={{
            drawings,
            chosen,
            choose: (k) => {
              setTool("select");
              setChosen(k);
            },
            editText: (k) => {
              setTool("select");
              setChosen(k);
              setTyping((n) => n + 1);
            },
            remove: (ks) => {
              set({ drawings: drawings.filter((_, i) => !ks.includes(i)) });
              setChosen(null);
            },
            restack: (k, front) => {
              const rest = drawings.filter((_, i) => i !== k);
              set({ drawings: front ? [...rest, drawings[k]] : [drawings[k], ...rest] });
              setChosen(front ? rest.length : 0);
            },
            setBehind: (k, on) => changeDrawing(k, { behind: on ? true : undefined }),
          }}
          rocTruthValues={
            // The builder's own pairs: a truth value seen only on an
            // incomplete row (no score) never reaches the curve, so it
            // must not be offered as a positive class either.
            type === "roc-curve" && columns[0] && columns[1]
              ? [...new Set(rocPairs(columns[0], columns[1]).pairs.map((p) => p.label))]
              : undefined
          }
          volcanoGroups={volcanoGroups}
          volcanoLeftOut={volcanoLeftOut}
          volcanoBelowZero={volcanoBelowZero}
          logLeftOut={logLeftOut}
          atValues={atValues}
          binsTooMany={binsTooMany}
          replicates={parent?.tableType === "xy" && Boolean(data && isGrouped(data))}
          summary={dataset?.summary}
          onFindGenes={findGenes}
          numericNames={
            dataset
              ? variableObjectsOf(dataset, { withLevels: false })
                  .filter((v) => v.type !== "label" && v.column.values.length > 0)
                  .map((v) => v.name)
              : []
          }
          allNames={dataset?.columns.map((c) => c.name) ?? []}
          fitError={curveOutcome && "error" in curveOutcome ? curveOutcome.error : null}
          onNewAnalysis={(test, sets) => {
            if (!node.parentId) return;
            // The new analysis is made for this graph: pre-answered with the
            // data sets the graph shows, and linked as its stars source.
            const forGraph = { id: node.id, sets: sets ?? [] };
            if (test) startAnalysis(node.parentId, test, forGraph);
            else openSelector({ kind: "new-analysis", tableId: node.parentId, forGraph });
          }}
          canExport={hasData}
          onSave={(format, dpi, colorMode, widthIn, depth, transparentBackground) => {
            // The export's final width (seq 294): the chosen width redraws
            // at that size, aspect preserved; unset, the graph's own size.
            const draw = widthIn === undefined ? size : drawSizeAtWidth(size, widthIn);
            if (plottedRef.current) {
              saveGraphImage(plottedRef.current, draw, format, dpi, node.name, colorMode, depth, transparentBackground, graphDrawingObjectsExport(node));
            }
          }}
          onCopy={(dpi, colorMode, widthIn, transparentBackground) => {
            const draw = widthIn === undefined ? size : drawSizeAtWidth(size, widthIn);
            if (plottedRef.current) {
              copyGraphImage(plottedRef.current, draw, dpi, colorMode, transparentBackground, graphDrawingObjectsExport(node));
            }
          }}
          onCopySvg={(widthIn, transparentBackground) => {
            const draw = widthIn === undefined ? size : drawSizeAtWidth(size, widthIn);
            if (plottedRef.current) {
              copyGraphSvg(plottedRef.current, draw, transparentBackground ?? false, graphDrawingObjectsExport(node));
            }
          }}
          onCopyPng={(widthIn, transparentBackground) => {
            const draw = widthIn === undefined ? size : drawSizeAtWidth(size, widthIn);
            if (plottedRef.current) {
              copyGraphPng(plottedRef.current, draw, transparentBackground ?? false, graphDrawingObjectsExport(node));
            }
          }}
          onHybridExport={() => {
            if (!plottedRef.current) return;
            const mm = margins ?? marginsFor(options);
            void renderHybridExportInputs(
              plottedRef.current,
              size,
              {
                x: mm.l,
                y: mm.t,
                width: Math.max(1, size.width - mm.l - mm.r),
                height: Math.max(1, size.height - mm.t - mm.b),
              },
              graphDrawingObjectsExport(node),
            )
              .then(setHybridInputs)
              .catch((err: unknown) =>
                void alert(
                  "Couldn't Prepare Hybrid Export",
                  err instanceof Error ? err.message : String(err),
                  "error",
                ),
              );
          }}
          onSendToOffice={(target, dpi, options) =>
            plottedRef.current &&
            sendGraphToOffice(plottedRef.current, size, target, dpi, node.name, {
              ...options,
              // An embedded object carries the graph's source table with
              // it (seq 217) — the helper reads it off the project state.
              embeddedData:
                options.insert === "embed"
                  ? officeEmbedData({ nodes, rootOrder, childOrder, activeNodeId: node.id }, [node.id], [])
                  : undefined,
              graphId: node.id,
              projectBytes:
                options.insert === "embed"
                  ? officeProjectBytes({ nodes, rootOrder, childOrder, activeNodeId: node.id })
                  : undefined,
            }, graphDrawingObjectsExport(node))
          }
        />
      }
    >
      {/* The desk scrolls; the zoom level stays in its corner, over it. */}
      <div className="relative min-h-0 flex-1">
        <div
          ref={canvasRef}
          data-graph-source-drop="1"
          data-graph-id={node.id}
          className={cn(
            "absolute inset-0 overflow-auto bg-desk",
            sourceDrag.targetGraphId === node.id && "shadow-[inset_0_0_0_2px_var(--color-accent)]",
          )}
        >
          {hasData ? (
            <div className="flex min-h-full w-max min-w-full items-center p-12">
              {/* The sheet: exactly the exported image, white or checked (transparent). Zoomed, it
                  takes its zoomed size, so the view scrolls to every edge of it. `m-auto` (not
                  `justify-center`) centers it with room to spare and keeps its left edge
                  reachable when it overflows — centered flex content otherwise pushes the
                  left edge past where the scroll container can reach. */}
              <div
                ref={sheetRef}
                className="relative m-auto shrink-0"
                style={{ width: box.width * zoom, height: box.height * zoom }}
              >
                <div
                  className={cn(
                    "absolute top-0 left-0 shadow-sheet",
                    options.background === "transparent" ? "checkerboard" : "bg-white",
                  )}
                  style={{ ...box, transform: `scale(${zoom})`, transformOrigin: "0 0" }}
                >
                  {/* The plot, at the committed size; hidden while an axis is dragged. A click
                      that hit no point clears the selection; a right-click opens its menu. A
                      right press (or Control-click) never reaches Plotly: it would start a drag
                      and cover the window, a cover macOS never lifts after a context menu.
                      No className: Plotly keeps its own on this element (js-plotly-plot), which
                      React would wipe; hidden by its style. The wrapper around it carries the
                      canvas's semantics (L5 a11y): a focusable image named for the graph, its
                      type, series and rows, pointing at the description below — Plotly's own
                      element stays untouched for the pointer handlers. */}
                  {/* eslint-disable jsx-a11y/no-noninteractive-tabindex, jsx-a11y/no-noninteractive-element-interactions -- a chart's summary image is deliberately focusable so keyboard users land on it, hear its name, and zoom it by keyboard */}
                  <div
                    role="img"
                    tabIndex={0}
                    aria-label={`${graphSummary} Press + to zoom in, - to zoom out, 0 to reset the zoom.`}
                    aria-describedby={graphDescId}
                    className="focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                    style={{ width: size.width, height: size.height }}
                    onDoubleClick={(e) => {
                      // Seq 956: double-click an axis, legend, title or
                      // series to open its Format-panel settings. Title
                      // and legend entries keep their in-place typing
                      // when that gesture already claimed the press;
                      // drawings classify to null and keep text editing.
                      if (titleTyping || legendTyping) return;
                      const section = graphElementSection(e.target);
                      if (section) openFormatSection(section);
                    }}
                    onKeyDown={(e) => {
                      // Keyboard zoom (seq 319): the gesture's equivalent
                      // on the plot itself, ignored inside fields.
                      const action = zoomKeyAction(e.key);
                      if (!action) return;
                      if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable]"))
                        return;
                      e.preventDefault();
                      if (action === "in") setExplicitZoom(zoomInStep(zoomRef.current));
                      // The zoom-out button's minimum guard: at a fit below
                      // the minimum, zoomOutStep's fallback would jump UP to
                      // the minimum instead of stepping down.
                      else if (action === "out" && zoomRef.current > ZOOM_LIMITS.min) setExplicitZoom(zoomOutStep(zoomRef.current));
                      // At/below the minimum, zooming out is a no-op like
                      // the disabled button (sweep 132 M1) — it must not
                      // fall through to the reset branch and jump up to fit.
                      else if (action === "out") return;
                      else resetZoomFit();
                    }}
                  >
                  <div
                    ref={containerRef}
                    role="presentation"
                    style={{ ...size, visibility: drag ? "hidden" : undefined }}
                    onMouseDownCapture={(e) => {
                      if (e.button === 2 || e.ctrlKey) return e.stopPropagation();
                      if (tool === "select") {
                        // With the pointer in hand, a press on a drawing is its own
                        // (drawing-edit.tsx); a drag of a significance bracket moves it up or
                        // down; a click on a title types it in place, a drag of an axis title
                        // moves it from its axis or to it.
                        if (gateEdit.press(e) || edit.press(e)) {
                          taken.current = true;
                          // Kept from Plotly, the press would leave the focus in a field being
                          // typed in (a drawing's words): ⌫ would then type there, not delete
                          // what was picked.
                          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
                          e.preventDefault();
                          return e.stopPropagation();
                        }
                        const bracket = plotEl && bracketAt(plotEl, e.clientX, e.clientY);
                        if (bracket) {
                          const shifts = options.sigShifts ?? {};
                          dragBracket(
                            plotEl,
                            e,
                            bracket,
                            (d) => set({ sigShifts: { ...shifts, [bracket]: placed((shifts[bracket] ?? 0) + d) } }),
                            breaksRef.current.y?.inverse,
                          );
                          taken.current = true;
                          e.preventDefault();
                          return e.stopPropagation();
                        }
                        // Selected Text (2.0.20 F13): a press on a title, the
                        // legend or the fit note picks that text element — a
                        // press on the one already picked keeps its old
                        // meaning (type the title in place, drag an axis
                        // title's gap), so the title branch below still runs
                        // for it.
                        const textHit = plotEl && selectedTextUnder(plotEl, e.target);
                        // A press that picks (or types in) a legend entry must not
                        // also toggle its series: Plotly toggles on the click that
                        // follows this pointerdown, so swallow that one click.
                        const swallowNextClick = () => {
                          // Plotly toggles a legend entry on mouseup, so
                          // swallow that too; and reset the interaction
                          // flags here, since the swallowed click never
                          // reaches onClick to clear them (a stale `taken`
                          // would eat the next blank click's clear).
                          const swallowUp = (ev: Event) => {
                            ev.stopPropagation();
                            window.removeEventListener("mouseup", swallowUp, true);
                          };
                          const swallow = (ev: Event) => {
                            ev.stopPropagation();
                            window.removeEventListener("click", swallow, true);
                            window.removeEventListener("mouseup", swallowUp, true);
                            pointClicked.current = false;
                            taken.current = false;
                            pressed.current = false;
                          };
                          window.addEventListener("mouseup", swallowUp, true);
                          window.addEventListener("click", swallow, true);
                        };
                        if (textHit && pressSelectsText(getSelectedText().selection, node.id, textHit.element)) {
                          setSelectedText({ nodeId: node.id, kind: "graph", element: textHit.element });
                          if (textHit.element === "legend") swallowNextClick();
                          taken.current = true;
                          e.preventDefault();
                          return e.stopPropagation();
                        }
                        // Legend direct edit (seq 355): a second press on a legend
                        // entry — the legend already picked — types its words in
                        // place, renaming the data set it names. An entry that
                        // names no single data set (a color legend, a fitted
                        // curve) keeps its old meaning: the press falls through.
                        if (textHit?.element === "legend" && plotEl && parent?.data && parent.tableType && !node.frozen && !parent.frozen) {
                          const entryEl = e.target instanceof Element ? e.target.closest(".legendtext") : null;
                          const entryText = entryEl?.textContent?.trim();
                          if (entryEl && entryText && renameDataSetByName(parent.data, parent.tableType, entryText, "\u0000probe")) {
                            const r = entryEl.getBoundingClientRect();
                            const c = plotEl.getBoundingClientRect();
                            setLegendTyping({
                              of: "x",
                              x: (r.left + r.width / 2 - c.left) / zoom,
                              y: (r.top + r.height / 2 - c.top) / zoom,
                              width: Math.max(Math.max(r.width, r.height) / zoom + 40, 180),
                              text: entryText,
                            });
                            swallowNextClick();
                            taken.current = true;
                            e.preventDefault();
                            return e.stopPropagation();
                          }
                        }
                        const title = plotEl && titleUnder(e.target);
                        if (title) {
                          taken.current = true;
                          const typeIn = () => {
                            const r = title.el.getBoundingClientRect();
                            const c = plotEl.getBoundingClientRect();
                            setTitleTyping({
                              of: title.of,
                              x: (r.left + r.width / 2 - c.left) / zoom,
                              y: (r.top + r.height / 2 - c.top) / zoom,
                              width: Math.max(Math.max(r.width, r.height) / zoom + 40, 240), // room to type more
                              text: title.el.textContent ?? "",
                            });
                          };
                          if (title.of === "plot") typeIn();
                          else {
                            // The right Y title drags the Y title gap (it shares the Y settings).
                            const gap = settingsAxis(type, title.of === "y2" ? "y" : title.of) === "x" ? "xTitleGap" : "yTitleGap";
                            dragTitleGap(
                              plotEl,
                              e,
                              title.of === "y2" ? "y" : title.of,
                              options[gap],
                              GRAPH_LIMITS[gap],
                              zoom,
                              (g) => set({ [gap]: g }),
                              typeIn,
                            );
                          }
                          e.preventDefault();
                          return e.stopPropagation();
                        }
                      }
                      pressed.current = true;
                      dragAdds.current = e.metaKey || e.shiftKey;
                    }}
                    onClick={(e) => {
                      if (!pointClicked.current && !taken.current) {
                        // With the text tool, a click places a text there, picked, its words to
                        // be typed; with the pointer, a click on nothing clears the points and
                        // the drawing picked.
                        const at = tool === "text" && plotEl && valuesAt(plotEl, e.clientX, e.clientY, breaksRef.current);
                        if (at) {
                          set({ drawings: [...drawings, newText(at.x, at.y)] });
                          setChosen(drawings.length);
                          setTyping((n) => n + 1);
                          setTool("select");
                        } else if (tool === "select") {
                          clearSelection();
                          setChosen(null);
                          // Selected Text (2.0.20 F13): a click on nothing
                          // clears the picked text too — a click on a text
                          // element keeps it (its press already picked it,
                          // or re-confirmed it for typing/dragging).
                          if (!(plotEl && selectedTextUnder(plotEl, e.target))) clearSelectedText();
                        }
                      }
                      pointClicked.current = false;
                      taken.current = false;
                      pressed.current = false;
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      openSelectionMenu(hovered.current);
                    }}
                  />
                  </div>
                  {/* The canvas's text alternative (L5 a11y): the description its
                      accessible name points to, and the polite live region that
                      announces each regenerated or emptied graph once. */}
                  {/* eslint-enable jsx-a11y/no-noninteractive-tabindex */}
                  <p id={graphDescId} className="sr-only">
                    {graphDescription}
                  </p>
                  <div role="status" aria-live="polite" className="sr-only">
                    {liveText}
                  </div>
                  {/* The title clicked, typed in place. */}
                  {titleTyping && (
                    <TitleField
                      // Remount per target: the uncontrolled field would
                      // otherwise keep the previous title's typed words.
                      key={`${titleTyping.of}:${titleTyping.text}@${titleTyping.x},${titleTyping.y}`}
                      typing={titleTyping}
                      fontSize={options.fontSize + (titleTyping.of === "plot" ? 3 : 0)}
                      done={(text) => {
                        setTitleTyping(null);
                        if (text === null || text === titleTyping.text) return;
                        const of = titleTyping.of;
                        set(of === "plot" ? { title: text } : withTitle(options, titleKey(of), text));
                      }}
                    />
                  )}
                  {/* A legend entry typed in place (seq 355): keeps its words on
                      commit as the data set's new name, through the store's
                      rename funnel so graphs naming the set follow it. */}
                  {legendTyping && (
                    <TitleField
                      // Remount per entry (discarding any half-typed edit
                      // of the previous one): the uncontrolled field
                      // would otherwise commit the first entry's words
                      // as the second entry's new name.
                      key={`${legendTyping.text}@${legendTyping.x},${legendTyping.y}`}
                      typing={legendTyping}
                      label="Legend entry"
                      fontSize={options.fontSize}
                      done={(text) => {
                        setLegendTyping(null);
                        if (text === null || !parent?.data || !parent.tableType) return;
                        const renamed = renameDataSetByName(parent.data, parent.tableType, legendTyping.text, text);
                        if (renamed) updateTable(parent.id, renamed.data, "Rename Data Set", { renamed: renamed.renamed });
                      }}
                    />
                  )}
                  {/* Selected Text (2.0.20 F13): the picked text's outline, over the plot area. */}
                  {textSelection && textSelBox && (
                    <div
                      role="img"
                      aria-label={`Selected text: ${GRAPH_TEXT_ELEMENT_LABELS[textSelection.element]}`}
                      className="pointer-events-none absolute z-10 rounded-sm border-2 border-dashed border-accent"
                      style={{
                        left: textSelBox.x - 4,
                        top: textSelBox.y - 4,
                        width: textSelBox.w + 8,
                        height: textSelBox.h + 8,
                      }}
                    />
                  )}
                  {/* The drawing picked: its outline and handles, over the plot area. */}
                  {!drag && (edit.overlay || gateEdit.overlay) && (
                    <svg className="pointer-events-none absolute overflow-visible" style={{ left: m.l, top: m.t }}>
                      {edit.overlay}
                      {gateEdit.overlay}
                    </svg>
                  )}
                  {drag && (
                    <svg className="pointer-events-none absolute inset-0" width={drag.width} height={drag.height}>
                      <path
                        d={`M${m.l} ${m.t}V${drag.height - m.b}H${drag.width - m.r}`}
                        fill="none"
                        stroke={INK}
                        strokeWidth={1.5}
                      />
                    </svg>
                  )}
                  {/* Invisible grab zones on the axes: the cursor is the only hint. */}
                  <div
                    onPointerDown={(e) => onResize(e, "x")}
                    onKeyDown={onResizeKey("x")}
                    tabIndex={0}
                    role="slider"
                    aria-label="Resize width"
                    aria-orientation="horizontal"
                    aria-valuemin={GRAPH_LIMITS.width.min}
                    aria-valuemax={GRAPH_LIMITS.width.max}
                    aria-valuenow={Math.round(box.width)}
                    aria-valuetext={`${Math.round(box.width)} pixels`}
                    title="Drag the X axis to resize, or use the arrow keys"
                    className="absolute z-10 cursor-ew-resize rounded-full hover:bg-accent/10 focus-visible:bg-accent/20 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-accent"
                    style={{ left: m.l, right: m.r, bottom: m.b - 7, height: 14 }}
                  />
                  <div
                    onPointerDown={(e) => onResize(e, "y")}
                    onKeyDown={onResizeKey("y")}
                    tabIndex={0}
                    role="slider"
                    aria-label="Resize height"
                    aria-orientation="vertical"
                    aria-valuemin={GRAPH_LIMITS.height.min}
                    aria-valuemax={GRAPH_LIMITS.height.max}
                    aria-valuenow={Math.round(box.height)}
                    aria-valuetext={`${Math.round(box.height)} pixels`}
                    title="Drag the Y axis to resize, or use the arrow keys"
                    className="absolute z-10 cursor-ns-resize rounded-full hover:bg-accent/10 focus-visible:bg-accent/20 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-accent"
                    style={{ left: m.l - 7, width: 14, top: m.t, bottom: m.b }}
                  />
                  <div
                    onPointerDown={onResizeBoth}
                    onKeyDown={onResizeBothKey}
                    tabIndex={0}
                    role="slider"
                    aria-label="Resize width and height"
                    aria-valuemin={GRAPH_LIMITS.width.min}
                    aria-valuemax={GRAPH_LIMITS.width.max}
                    aria-valuenow={Math.round(box.width)}
                    aria-valuetext={`${Math.round(box.width)} × ${Math.round(box.height)} pixels`}
                    title="Drag the corner to resize both sides, or use the arrow keys"
                    className="absolute z-10 cursor-nesw-resize rounded-full hover:bg-accent/10 focus-visible:bg-accent/20 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-accent"
                    style={{ left: m.l - 7, bottom: m.b - 7, width: 14, height: 14 }}
                  />
                  {/* Its size, under it and unscaled, live while an axis is dragged. */}
                  <p
                    className="absolute top-full right-0 left-0 mt-2 text-center text-small text-secondary tabular-nums"
                    style={{ transform: `scale(${1 / zoom})`, transformOrigin: "top" }}
                  >
                    {Math.round(box.width)} × {Math.round(box.height)} px
                  </p>
                  {/* Floating notes, pinned to the sheet in its own px: inside the
                      scaled sheet they zoom with it, and the exporters render the
                      Plotly figure only, so they never reach an exported image. */}
                  <FloatingNotesLayer node={node} />
                  {/* Drawing objects (seq 238), pinned to the sheet the same way;
                      unlike floating notes they export with the graph (seq 418). */}
                  <DrawingObjectsLayer node={node} zoom={zoom} />
                </div>
              </div>
            </div>
          ) : (
            <div className="flex h-full items-center justify-center">
              <p className="text-regular text-secondary">
                {lack ?? "Enter numeric data in the source table to draw this graph."}
              </p>
              <div role="status" aria-live="polite" className="sr-only">
                {liveText}
              </div>
            </div>
          )}
        </div>
        {/* Screen-reader summary (post-2.23.0 wiring): visually hidden
            per-series numeric table, zero tab stops. */}
        {data && (
          <GraphA11ySummary
            title={node.name}
            graphType={type}
            data={data}
            tableType={parent?.tableType}
            xLabel={drawnTitles[titleKey("x")] || undefined}
            yLabel={drawnTitles[titleKey("y")] || undefined}
            rowCount={rowCount}
            drawnSets={
              drawDataset && parent?.tableType
                ? drawnGraphSets(
                    drawDataset,
                    parent.tableType,
                    shownSets,
                    volcanoGroups
                      ? volcanoColumns
                      : type === "waterfall"
                        ? // A waterfall draws one set; the other shown sets
                          // ride along only for the builder's note.
                          drawColumns.filter((c) => (c.set ?? c.name) === seriesNames[0])
                        : drawColumns,
                  )
                : undefined
            }
          />
        )}
        {/* The drawing bar, over the desk above the graph, on a graph with axes. */}
        {hasData && (axes.x || axes.y) && (
          <div className="absolute top-3 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-2">
            {isFlowGraph && flowContext && flowContext.params.length > 0 && (
              <FlowPlotBar
                params={flowContext.params}
                xParam={flowParams.x}
                yParam={flowParams.y}
                isHistogram={type === "flow-histogram"}
                populations={flowContext.populations}
                populationId={options.flowPopulationId}
                stats={flowStats}
                gateTool={gateTool}
                canDragGate={editableGates.length > 0 && tool === "select"}
                onXParam={(flowXParam) => set({ flowSampleId: flowSampleNodeId, flowXParam })}
                onYParam={(flowYParam) => set({ flowSampleId: flowSampleNodeId, flowYParam })}
                onPopulation={(flowPopulationId) => set({ flowSampleId: flowSampleNodeId, flowPopulationId })}
                onGateTool={(next) => {
                  setGateTool(next);
                  if (next) setTool("select");
                }}
              />
            )}
            <DrawingBar
              tool={tool}
              onTool={(next) => {
                setTool(next);
                if (next !== "select") setGateTool(null);
              }}
            />
            {chosenDrawing && (
              <DrawingStyle
                drawing={chosenDrawing}
                palette={paletteOf(options)}
                fontSize={options.fontSize}
                onChange={(patch) => changeDrawing(chosen!, patch)}
                typing={typing}
                onDelete={deleteChosen}
              />
            )}
          </div>
        )}
        {/* The zoom cluster (seq 319): − and + beside the level, which
            resets to the fit once the user has zoomed by hand. Always
            shown, so the keyboard and pointer equivalents of the pinch
            are visible, not only discoverable. */}
        <div className="absolute right-3 bottom-3 z-20 flex items-center gap-1">
          <button
            type="button"
            onClick={() => setExplicitZoom(zoomOutStep(zoomRef.current))}
            disabled={zoom <= ZOOM_LIMITS.min}
            title="Zoom out (-)"
            aria-label={`Zoom out, current zoom ${Math.round(zoom * 100)} percent`}
            className="rounded-full bg-black/70 px-2 py-1 text-small text-white hover:bg-black/80 disabled:opacity-40"
          >
            −
          </button>
          {explicitZoom !== null ? (
            <button
              type="button"
              onClick={resetZoomFit}
              title="Reset zoom to fit"
              aria-label={`Reset zoom to fit, current zoom ${Math.round(zoom * 100)} percent`}
              className="rounded-full bg-black/70 px-2.5 py-1 text-small text-white hover:bg-black/80"
            >
              {Math.round(zoom * 100)}%
            </button>
          ) : (
            <span aria-hidden="true" className="rounded-full bg-black/70 px-2.5 py-1 text-small text-white">
              {Math.round(zoom * 100)}%
            </span>
          )}
          <button
            type="button"
            onClick={() => setExplicitZoom(zoomInStep(zoomRef.current))}
            disabled={zoom >= ZOOM_LIMITS.max}
            title="Zoom in (+)"
            aria-label={`Zoom in, current zoom ${Math.round(zoom * 100)} percent`}
            className="rounded-full bg-black/70 px-2 py-1 text-small text-white hover:bg-black/80 disabled:opacity-40"
          >
            +
          </button>
        </div>
        {/* Selected Text (2.0.20 F13): the dialog for the text element picked
            on this graph — one store update, one Undo step, via `set`. */}
        {hybridInputs && (
          <React.Suspense fallback={null}>
            <HybridExportDialog
              open
              onClose={() => setHybridInputs(null)}
              pointCount={hybridInputs.pointCount}
              vectorSvg={hybridInputs.vectorSvg}
              rasterPngBase64={hybridInputs.rasterPngBase64}
              plotBox={hybridInputs.plotBox}
              rasterBox={hybridInputs.rasterBox}
              onExportHybrid={(result, dpi, stripVectorPoints) => {
                void (async () => {
                  try {
                    // The dialog preview renders at 600 DPI; a 300-DPI
                    // pick re-renders + recomposes so the file matches
                    // the label (sweep 183 E: the choice was ignored).
                    let svg = result.svg;
                    if (dpi !== 600) {
                      if (!plottedRef.current) return;
                      const inputs = await renderHybridExportInputs(
                        plottedRef.current,
                        size,
                        hybridInputs.plotBox,
                        graphDrawingObjectsExport(node),
                        String(dpi) as "300" | "600",
                      );
                      const { composeHybridVectorSvg } = await import(
                        "../../lib/hybrid-svg-export"
                      );
                      svg = composeHybridVectorSvg({
                        vectorSvg: inputs.vectorSvg,
                        rasterPngBase64: inputs.rasterPngBase64,
                        plotBox: inputs.plotBox,
                        rasterBox: inputs.rasterBox,
                        pointCount: inputs.pointCount,
                        stripVectorPoints,
                      }).svg;
                    }
                    const path = await pickSavePath(
                      "Export Hybrid SVG",
                      `${node.name.replace(/[/:]/g, "-")}-hybrid.svg`,
                      "SVG",
                      "svg",
                    );
                    if (!path) return;
                    await writeFile(path, svg);
                    setHybridInputs(null);
                  } catch (err) {
                    await alert(
                      "Couldn't Export Hybrid SVG",
                      err instanceof Error ? err.message : String(err),
                      "error",
                    );
                  }
                })();
              }}
            />
          </React.Suspense>
        )}
        {textSelection && selectedText.dialogOpen && (
          <SelectedTextDialog
            label={GRAPH_TEXT_ELEMENT_LABELS[textSelection.element]}
            style={graphTextStyle(options, textSelection.element)}
            sizeUnit="px"
            allowEmphasis={textSelection.element !== "legend"}
            onClose={closeSelectedTextDialog}
            onDone={(style) => set(applyTextStyle(options, textSelection.element, style))}
          />
        )}
      </div>
    </WithInspector>
  );
}

/** The middle of an axis as drawn, rounded to 2 significant digits (its range is in log10
 *  on a log axis): where a new reference line goes. */
function middleOf(axis: DrawnAxis | undefined): number | undefined {
  const [a, b] = axis?.range ?? [];
  if (!Number.isFinite(a) || !Number.isFinite(b)) return undefined;
  const mid = axis!.type === "log" ? 10 ** ((a + b) / 2) : (a + b) / 2;
  return mid === 0 ? 0 : Number(mid.toPrecision(2));
}
