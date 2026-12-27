// A graph's Format panel. Every graph has the same sections in the same order:
// Statistics · Data · Style · Series · Selected points · Drawings · Text · Axes · Export. A
// section with nothing for this graph (or no point selected) is left out, the others
// never move. Which sections are open is one
// app-wide preference, kept across graphs and launches; Statistics starts open.
import * as React from "react";
import {
  ChartBarIcon,
  CursorClickIcon,
  ExportIcon,
  PaintBrushIcon,
  PaletteIcon,
  RulerIcon,
  SigmaIcon,
  TextTIcon,
} from "@phosphor-icons/react";
import { Button, Select } from "../../ui/controls";
import { titleCase } from "../../lib/format";
import { scaledGraphOptions } from "../../lib/graph-resize";
import { Row, Section, Stepper } from "../../components/inspector";
import { useProjectStore } from "../../store/use-project-store";
import { allConstantNames } from "../../lib/info-sheets";
import { paletteColor, paletteOf, reversedPalette, savedPalette, withoutColors } from "../../lib/palettes";
import { applyStylePresetToOptions, BUILTIN_STYLE_PRESETS } from "../../lib/graph-style-presets";
import {
  clamp,
  GRAPH_LIMITS,
  MAX_REF_LINES,
  REF_BAND_KINDS,
  REF_LABEL_PLACES,
  SAME_AS_FILL,
  type AxisBreak,
  type AxisNumberFormat,
  type AxisSegmentRange,
  type GraphOptions,
  type GraphPalette,
  type PointStyle,
  type RefBand,
  type RefLine,
  type SeriesStyle,
} from "../../store/types";
import { readTable } from "../../lib/dataset";
import { bandGroupNames, nextRefBand, refBandKindOptions, refBandSets } from "../../lib/reference-band";
import { axisKind, GRAPHS, graphHasGrandStat, graphHasValueAxis, newGraphOptions } from ".";
import {
  EXPORT_FORMATS,
  EXPORT_PRESETS,
  EXPORT_SIZE_PRESETS,
  RESOLUTIONS,
  exportFinalWidthIn,
  exportPreset,
  journalSizeOptions,
  parseJournalSizeValue,
  type ExportFormat,
  type ExportPreset,
  type ExportSizePreset,
  type ExportSizeUnit,
  type Resolution,
} from "./graph-export";
import { COLOR_MODES, colorModesFor, type ColorMode } from "../../lib/vector-export";
import { COLOR_DEPTHS, type ColorDepth } from "../../lib/raster-export";
import {
  OFFICE_DISPLAYS,
  OFFICE_INSERTS,
  readOfficeSendOptions,
  rememberOfficeSendOptions,
  type OfficeDisplay,
  type OfficeInsert,
  type OfficeSendOptions,
  type OfficeTarget,
} from "../../lib/office-export";
import { isMacOs } from "../../lib/channel";
import {
  Choice,
  ColorRow,
  ColumnSelectRow,
  DashRow,
  Group,
  NumRow,
  OutlineRows,
  PercentRow,
  PaletteRow,
  SeriesHeader,
  SeriesRow,
  SizeRow,
  TextRow,
  ThicknessRow,
  TicksRow,
  Toggle,
} from "./panel-controls";
import { TEXT_FONT_FAMILIES } from "./selected-text";
import { axesRangeInputs, hasTableXAxis, logScaleOffered, rightYDataset, withTitle } from "./plot-helpers";

/** The Text section's Font choices (seq 352): the Default font preference,
 *  or a named face — the same faces the Selected Text dialog offers. */
const GRAPH_FONT_CHOICES = TEXT_FONT_FAMILIES.map((f) => ({ value: f.family ?? "default", label: f.label }));
import { AXIS_BREAK_STYLES, axisBreakOffered, DEFAULT_AXIS_BREAK_GAP, MAX_AXIS_BREAK_GAP } from "./axis-breaks";
import { dataControls, statisticsControls, styleControls, type SectionContext } from "./format-sections";
import {
  DATE_DISPLAY_FORMAT_LABELS,
  DATE_DISPLAY_FORMATS,
  ELAPSED_DISPLAY_FORMAT_LABELS,
  ELAPSED_DISPLAY_FORMATS,
} from "../../lib/axis-dates";
import { VOLCANO_SERIES } from "./volcano";
import { MatchSection } from "./match-graph";
import type { InspectorGroup } from "./graph-inspector";
import { DrawingsSection } from "./drawings-section";
import { useLayout } from "../../store/use-layout";

/** The points selected on the graph: how many, the first one's style (shown), whether
 *  any has its own, and how to set, resize (each from its own size) or reset theirs. */
interface Selection {
  count: number;
  style: Required<Omit<PointStyle, "labelOffset">>;
  styled: boolean;
  set: (style: PointStyle) => void;
  resize: (by: number) => void;
  reset: () => void;
  /** Hand nudge (seq 365): the first selected point's offset in data units and
   *  how to write one to every selected point. Absent where nudging isn't
   *  offered (non-XY-scatter graphs). */
  nudge?: { dx: number; dy: number; set: (dx: number, dy: number) => void };
}

interface Props extends SectionContext {
  graphId: string;
  setSeriesStyle: (key: string, style: SeriesStyle) => void;
  selection?: Selection;
  /** The Graph Inspector's read-only rows (seq 413), resolved in the graph
   *  view from its selection and drawn figure. Absent: no inspector. */
  inspector?: InspectorGroup[];
  /** The graph's drawings, the one picked, and what the Drawings section does with them. */
  drawings: Omit<React.ComponentProps<typeof DrawingsSection>, "collapsed" | "onToggle">;
  canExport: boolean;
  /** Save / copy at the export's final width (`widthIn` undefined = the
   *  graph's own size). `depth` is the TIFF colour depth (seq 216).
   *  `transparentBackground` is the per-export clear background (seq 216
   *  remainder, round 2): the graph's own background is untouched. */
  onSave: (format: ExportFormat, dpi: Resolution, colorMode: ColorMode, widthIn?: number, depth?: ColorDepth, transparentBackground?: boolean) => void;
  onCopy: (dpi: Resolution, colorMode: ColorMode, widthIn?: number, transparentBackground?: boolean) => void;
  /** Copy as SVG / as a paste-ready PNG at 300 DPI (parity/clipboard-svg-png300), at the export's final width, each taking the transparent-background choice above. */
  onCopySvg?: (widthIn?: number, transparentBackground?: boolean) => void;
  /** Hybrid dense-scatter SVG export dialog (2.30.0). */
  onHybridExport?: () => void;
  onCopyPng?: (widthIn?: number, transparentBackground?: boolean) => void;
  /** The table's series, in order: each shown one takes its place's color. */
  allSeries: string[];
  /** Where a new reference line goes: the middle of the value axis as drawn. */
  newLineAt: number;
  /** One-click Send to Word / PowerPoint (v2 item 19). The options ride
   *  along: how the picture goes in, and how it looks (seq 217). */
  onSendToOffice?: (target: OfficeTarget, dpi: Resolution, options: OfficeSendOptions) => void;
}

// What the Style section sets, put back by its Reset.
const STYLE_OPTIONS: (keyof GraphOptions)[] = [
  "shape",
  "kind",
  "whisker",
  "xyStyle",
  "residualsAs",
  "groupLayout",
  "bars",
  "showPoints",
  "barLabels",
  "barBaseline",
  "plotOrder",
  "fill",
  "pointShape",
  "pointSize",
  "pointOutline",
  "pointOutlineColor",
  "pointFill",
  "outline",
  "outlineColor",
  "barGap",
  "lineWidth",
  "lineDash",
  "errorWidth",
  "errorCaps",
  "errorColor",
  "errorDirection",
  "survivalShowCensors",
  "survivalShowBand",
  "survivalShowAtRisk",
  "pieShowPercent",
  "heatmapShowValues",
  "heatmapShowScale",
  "heatmapGap",
  "heatmapZMin",
  "heatmapZMax",
  "heatmapCellSize",
  "heatmapDecimals",
  "heatmapColorbarTitle",
  "volcanoLabelCount",
];

// This Mac's preferences, never the project's: the format and resolution of the last export.
const EXPORT_KEY = "titer.graph.export";

/** Graph types whose builders draw each series' line through
 *  `paint.line`, so a series' own line width reaches the trace. The
 *  other line-offering builders draw fixed widths (before-after subject
 *  lines, ROC/Bland-Altman/logistic curves, slopegraph, mean-error). */
const SERIES_LINE_WIDTH_TYPES = new Set([
  "competing-risks-cif",
  "grouped-lines",
  "survival",
  "xy-bar-scatter",
  "xy-scatter",
  "xy-spikes",
]);

/** The sections, in their one order (each shown only when it has something for the graph). */
export const SECTIONS = [
  "Statistics",
  "Data",
  "Style",
  "Series",
  "Selected points",
  "Drawings",
  "Text",
  "Axes",
  "Match",
  "Export",
  // In the folding list (Alt-click and Expand All Sections) though it
  // leads the panel visually, outside this order.
  "Graph Inspector",
];
type ExportChoice = {
  format: ExportFormat;
  dpi: Resolution;
  colorMode: ColorMode;
  /** The TIFF colour depth (seq 216 remainder): 24-bit RGB, or 8-bit
   *  indexed. Only a colour TIFF has a depth choice. */
  depth: ColorDepth;
  /** A clear background for this export only (seq 216 remainder, round
   *  2): Prism offers it for EPS/PDF/TIFF at export time, without
   *  changing the graph's own background. */
  transparentBackground: boolean;
  preset: "custom" | ExportPreset;
  /** The export's final width (seq 294): the graph's own size, a preset,
   *  or a custom value in inches or cm. */
  size: ExportSizePreset;
  customWidth?: number;
  customUnit: ExportSizeUnit;
};
function readExport(): ExportChoice {
  try {
    const saved = JSON.parse(localStorage.getItem(EXPORT_KEY) ?? "{}");
    return {
      format: EXPORT_FORMATS.some((f) => f.value === saved.format) ? saved.format : "png",
      dpi: RESOLUTIONS.includes(saved.dpi) ? saved.dpi : "300",
      colorMode: COLOR_MODES.some((m) => m.value === saved.colorMode) ? saved.colorMode : "color",
      depth: COLOR_DEPTHS.some((d) => d.value === saved.depth) ? saved.depth : "24bit",
      transparentBackground: saved.transparentBackground === true,
      preset: EXPORT_PRESETS.some((p) => p.value === saved.preset) ? saved.preset : "custom",
      size: [...EXPORT_SIZE_PRESETS, ...journalSizeOptions()].some((p) => p.value === saved.size) ? saved.size : "graph",
      customWidth:
        typeof saved.customWidth === "number" && saved.customWidth > 0 ? saved.customWidth : undefined,
      customUnit: saved.customUnit === "cm" ? "cm" : "in",
    };
  } catch {
    return {
      format: "png",
      dpi: "300",
      colorMode: "color",
      depth: "24bit",
      transparentBackground: false,
      preset: "custom",
      size: "graph",
      customUnit: "in",
    };
  }
}

function remember(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // not remembered; still works
  }
}

export function FormatPanel(props: Props) {
  const { graphType, options, set, seriesNames, setSeriesStyle, selection } = props;
  const { family, horizontal, placesRows } = GRAPHS[graphType];
  // BUG-REPORT #100 (seq 572): the axis controls follow what the graph
  // actually draws — axisKind resolves each axis from the module's axes()
  // declaration (connected lines' X is a scale only at rowsAt "values", a
  // stacked bar's Y is a range, never a scale) — instead of the legacy
  // family gates, which hid the X scale from grouped lines at values and
  // showed dead Log rows where the builder forces linear.
  const xKind = axisKind(graphType, options, "x", props.atValues);
  const yKind = axisKind(graphType, options, "y", props.atValues);
  // The keys of an axis as shown: horizontal bars keep their value axis's in y, their rows' in x.
  const keyOf = (shown: "X" | "Y") => ((shown === "X") === !horizontal ? "x" : "y");
  // The project's info constants, for the axis-limit hook pickers below.
  const { nodes, rootOrder } = useProjectStore();
  const constants = React.useMemo(() => allConstantNames(nodes, rootOrder), [nodes, rootOrder]);
  const constantItems = constants.map((name) => ({ value: name, label: name }));
  const hasAxes = family !== "pie";
  // The primary table's X format (seq 332): a date/elapsed X turns the X
  // axis into a date/elapsed scale — no log scale, no number format, and
  // the display format picker below (only where the graph's X is the
  // table's X column at all).
  const xFormat = React.useMemo(() => {
    const graph = nodes[props.graphId];
    const parent = graph?.parentId ? nodes[graph.parentId] : undefined;
    return parent?.data?.xFormat;
  }, [nodes, props.graphId]);
  const isDateX = xFormat === "date" || xFormat === "elapsed";
  // The groups a reference-line band can be taken from (seq 947): the
  // parent table's data sets holding at least two numbers.
  const bandGroups = React.useMemo(() => {
    const graph = nodes[props.graphId];
    const parent = graph?.parentId ? nodes[graph.parentId] : undefined;
    // The graph's effective dataset, as GraphView draws it: a frozen
    // graph's snapshot, else the live parent table.
    const data = graph?.frozen && graph.frozenData ? graph.frozenData : parent?.data;
    if (!data) return [];
    const dataset = readTable(data);
    // An XY/Survival table's X column is no group of the value axis
    // (sweep 139) — the draw paths exclude it the same way.
    return bandGroupNames(refBandSets(dataset.sets, parent?.tableType), dataset.summary);
  }, [nodes, props.graphId]);
  // The data set on the right Y axis, if the pick is still a series (a stale or
  // renamed name silently falls back to the left axis — see rightYDataset).
  const right = family === "xy" ? rightYDataset(options, seriesNames) : undefined;
  const [exported, setExported] = React.useState(readExport);
  // How a Send to Office goes in, and how it looks (seq 217): the
  // picture itself, a linked picture, or an embedded object with the
  // source data inside — in color, grayscale, or black and white.
  // Keynote takes the picture only; link and embed refuse there.
  // Remembered (seq 217 remainder): one send's choice is the next send's.
  const [officeInsert, setOfficeInsert] = React.useState<OfficeInsert>(
    () => readOfficeSendOptions().insert ?? "picture",
  );
  const [officeDisplay, setOfficeDisplay] = React.useState<OfficeDisplay>(
    () => readOfficeSendOptions().display ?? "color",
  );
  const chooseOfficeSend = (next: { insert: OfficeInsert; display: OfficeDisplay }) => {
    setOfficeInsert(next.insert);
    setOfficeDisplay(next.display);
    rememberOfficeSendOptions(next);
  };
  const chooseExport = (choice: Partial<ExportChoice>) => {
    // Picking a format or resolution by hand leaves the preset behind.
    const next = {
      ...exported,
      ...choice,
      preset:
        choice.preset ?? (choice.format !== undefined || choice.dpi !== undefined ? "custom" : exported.preset),
    };
    setExported(next);
    remember(EXPORT_KEY, next);
  };

  // A section folds or unfolds by its title; with ⌥, every section does the same.
  const { openSections: open, setOpenSections, focusSection, clearFocusSection } = useLayout();
  // Seq 956: a double-clicked graph element lands here — scroll its
  // section into view, ring it briefly, focus its first control.
  // Sweep 159: keyed by the request nonce, not just the title — a
  // repeat request for the same section must restart the ring's
  // timer, which a same-string state set never did.
  const [highlighted, setHighlighted] = React.useState<{ title: string; nonce: number } | null>(
    null,
  );
  // The ring's own timer, decoupled from the focus request: clearing
  // the request (below) must not cancel the ring early.
  React.useEffect(() => {
    if (!highlighted) return;
    const timer = setTimeout(() => setHighlighted(null), 2400);
    return () => clearTimeout(timer);
  }, [highlighted]);
  React.useEffect(() => {
    if (!focusSection) return;
    setHighlighted({ title: focusSection.title, nonce: focusSection.nonce });
    const raf = requestAnimationFrame(() => {
      const el = document.querySelector(`[data-format-section="${focusSection.title}"]`);
      el?.scrollIntoView({ block: "start", behavior: "smooth" });
      el?.querySelector<HTMLElement>("input, select, textarea, button:not([aria-expanded])")?.focus({
        preventScroll: true,
      });
      // Sweep 158: handled — clear the request so a FormatPanel
      // remount (panel/graph switch) does not re-scroll, re-ring and
      // steal focus again. Clearing only after the frame runs keeps
      // an unmount-before-handling request alive for the next mount.
      clearFocusSection();
    });
    return () => cancelAnimationFrame(raf);
  }, [focusSection, clearFocusSection]);
  const fold = (title: string) => ({
    collapsed: !open.has(title),
    onToggle: (all: boolean) => {
      const opening = !open.has(title);
      const next = new Set(open);
      for (const t of all ? SECTIONS : [title]) {
        if (opening) next.add(t);
        else next.delete(t);
      }
      setOpenSections(next);
    },
  });

  // A section's Reset, shown once one of its settings differs from what a new graph
  // of this type starts with.
  const fresh = newGraphOptions(graphType);
  const reset = (keys: (keyof GraphOptions)[]) =>
    keys.some((k) => options[k] !== fresh[k]) && (
      <Button variant="ghost" size="small" onClick={() => set(Object.fromEntries(keys.map((k) => [k, fresh[k]])))}>
        Reset
      </Button>
    );

  const palette = paletteOf(options);
  // What each series offers besides its color, while the graph draws it: its points'
  // shape, its line's dashes (a Mean & error line is one gray connector, not a series'),
  // the pattern over its fill — and, where the graph summarizes (seq 375), its own
  // center and error bars (Default = the graph's choice).
  const module = GRAPHS[graphType];
  const offer = {
    shape: module.points?.(options),
    dash: module.lines?.(options) && family !== "column",
    pattern: module.patterns?.(options),
    center: module.summarizes?.(options),
    error: module.summarizes?.(options),
    // A series' own line width wherever the builder reads it through
    // `paint.line` (seq 367) — offering it to a fixed-width builder
    // (before-after subject lines, ROC/Bland-Altman/logistic curves)
    // would store a setting nothing draws. Its XY draw mode on the XY
    // scatter (seq 368).
    lineWidth:
      module.lines?.(options) &&
      family !== "column" &&
      SERIES_LINE_WIDTH_TYPES.has(graphType),
    xyStyle: graphType === "xy-scatter",
  };
  const statistics = statisticsControls(props);
  const data = dataControls(props);
  const style = styleControls(props);

  return (
    <>
      {/* Seq 413: the Graph Inspector — what is picked, as drawn. Read-only;
          the sections below own the editing. It leads the panel and is not
          part of SECTIONS, so the established section order is unchanged. */}
      {props.inspector && (
        <Section title="Graph Inspector" icon={<CursorClickIcon />} {...fold("Graph Inspector")}>
          {props.inspector.map((group) => (
            <div key={group.title} className="flex flex-col gap-1">
              <span className="text-small-strong text-primary">{group.title}</span>
              {group.rows.map((r) => (
                <div key={r.label} className="flex items-baseline justify-between gap-2">
                  <span className="text-small text-secondary">{r.label}</span>
                  <span className="min-w-0 truncate text-right text-small text-primary" title={r.value}>
                    {r.value}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </Section>
      )}

      {statistics && (
        <Section title="Statistics" icon={<SigmaIcon />} {...fold("Statistics")}>
          {statistics}
        </Section>
      )}

      {data && (
        <Section title="Data" icon={<ChartBarIcon />} {...fold("Data")}>
          {data}
        </Section>
      )}

      {style && (
        <Section title="Style" icon={<PaintBrushIcon />} {...fold("Style")} action={reset(STYLE_OPTIONS)}>
          {/* Builtin style presets (wired 2.22.0): appearance only —
              titles, ranges and data-bound fields are preserved. */}
          <Choice
            label="Style preset"
            value=""
            onChange={(id) => {
              const preset = BUILTIN_STYLE_PRESETS.find((p) => p.id === id);
              // A new palette drops hand-picked series colors (as
              // PaletteRow does) or the preset palette never shows
              // on customized series (sweep 174).
              if (preset)
                set({ ...applyStylePresetToOptions(options, preset), series: withoutColors(options.series) });
            }}
            items={[
              { value: "", label: "Choose a preset…" },
              ...BUILTIN_STYLE_PRESETS.map((p) => ({ value: p.id, label: p.name })),
            ]}
          />
          {style}
        </Section>
      )}

      {(seriesNames.length > 0 || family === "heatmap") && (
        <Section title="Series" icon={<PaletteIcon />} {...fold("Series")} action={reset(["series"])} highlighted={highlighted?.title === "Series"}>
          {/* A new palette drops the colors picked by hand, not the rest of their style. */}
          <PaletteRow
            value={palette}
            gradients={family === "heatmap"}
            onChange={(p) => set({ palette: savedPalette(p), series: withoutColors(options.series) })}
            onReverse={() => set({ palette: reversedPalette(palette), series: withoutColors(options.series) })}
          />
          {seriesNames.length > 0 && <SeriesHeader offer={offer} />}
          {seriesNames.map((name) => {
            const own = options.series?.[name];
            return (
              <SeriesRow
                key={name}
                label={family === "volcano" ? VOLCANO_SERIES[name] : name}
                palette={palette}
                style={{
                  // Its color is its place's among the table's series (`allSeries`).
                  color:
                    own?.color ??
                    paletteColor(palette, Math.max(0, props.allSeries.indexOf(name)), props.allSeries.length),
                  shape: own?.shape ?? options.pointShape,
                  dash: own?.dash ?? options.lineDash,
                  pattern: own?.pattern,
                }}
                offer={offer}
                center={options.center}
                error={options.error}
                lineWidth={options.lineWidth}
                xyStyle={options.xyStyle}
                own={own}
                onChange={(style) => setSeriesStyle(name, style)}
              />
            );
          })}
        </Section>
      )}

      {selection && (
        <Section
          title={`Selected points (${selection.count})`}
          icon={<CursorClickIcon />}
          {...fold("Selected points")}
          action={
            selection.styled && (
              <Button variant="ghost" size="small" onClick={selection.reset}>
                Reset
              </Button>
            )
          }
        >
          {/* The same controls as for every point (Style) and each series (Series). */}
          <SeriesHeader offer={{ shape: true }} />
          <SeriesRow
            label="Mark"
            palette={palette}
            style={{ ...selection.style, dash: options.lineDash }}
            offer={{ shape: true }}
            center={options.center}
            error={options.error}
            onChange={({ color, shape }) => selection.set(color ? { color } : { shape })}
          />
          <Stepper
            label="Size (px)"
            value={selection.style.size}
            {...GRAPH_LIMITS.pointSize}
            step={1}
            onChange={(size) => selection.resize(size - selection.style.size)}
          />
          <PercentRow
            label="Fill"
            value={selection.style.fill}
            limits={GRAPH_LIMITS.pointFill}
            onChange={(fill) => selection.set({ fill })}
          />
          <OutlineRows
            palette={palette}
            width={selection.style.outline}
            limits={GRAPH_LIMITS.pointOutline}
            color={selection.style.outlineColor}
            onWidth={(outline) => selection.set({ outline })}
            onColor={(outlineColor, outline) => selection.set({ outlineColor, ...(outline && { outline }) })}
          />
          <Toggle
            label="Show label"
            checked={selection.style.label}
            onChange={(label) => selection.set({ label: label || undefined })}
          />
          {selection.nudge && (
            <>
              <NumRow
                label="Nudge X"
                value={selection.nudge.dx}
                onChange={(dx) => selection.nudge!.set(dx ?? 0, selection.nudge!.dy)}
              />
              <NumRow
                label="Nudge Y"
                value={selection.nudge.dy}
                onChange={(dy) => selection.nudge!.set(selection.nudge!.dx, dy ?? 0)}
              />
            </>
          )}
        </Section>
      )}

      <DrawingsSection {...props.drawings} {...fold("Drawings")} />

      <Section
        title="Text"
        highlighted={highlighted?.title === "Text"}
        icon={<TextTIcon />}
        {...fold("Text")}
        action={reset(["fontSize", "fontFamily", "legend", "note", "sigShifts"])}
      >
        <TextRow label="Title" value={options.title} onChange={(title) => set({ title })} />
        {constants.length > 0 && (
          <p className="text-small text-secondary">
            {"{{Constant name}}"} in a title or axis title pulls that info constant&rsquo;s value, live.
          </p>
        )}
        <Stepper
          label="Font size (px)"
          value={options.fontSize}
          {...GRAPH_LIMITS.fontSize}
          step={1}
          onChange={(fontSize) => set({ fontSize })}
        />
        <Choice
          label="Font"
          value={options.fontFamily ?? "default"}
          onChange={(fontFamily) => set({ fontFamily: fontFamily === "default" ? undefined : fontFamily })}
          items={GRAPH_FONT_CHOICES}
        />
        <p className="text-small text-secondary">
          The graph&rsquo;s font for every text; one text&rsquo;s own style (Change &gt; Selected Text…) still
          wins for that text. SVG exports name this face; PDF and EPS draw its closest standard substitute.
        </p>
      </Section>

      {hasAxes && (
        <Section
          title="Axes"
          highlighted={highlighted?.title === "Axes"}
          icon={<RulerIcon />}
          {...fold("Axes")}
          action={reset([
            "yMin",
            "yMax",
            "yStep",
            "xMin",
            "xMax",
            "xStep",
            "yMinConstant",
            "yMaxConstant",
            "xMinConstant",
            "xMaxConstant",
            "xBreak",
            "yBreak",
            "y2Break",
            "xScale",
            "yScale",
            "xDateFormat",
            "xElapsedFormat",
            "xNumberFormat",
            "yNumberFormat",
            "y2NumberFormat",
            "axisWidth",
            "refLines",
            "grandMean",
            "grandMedian",
            "rightYDataset",
            "y2Label",
            "y2Scale",
            "y2Min",
            "y2Max",
            "y2Step",
            "gridX",
            "gridY",
            "tickDirection",
            "tickLength",
            "xHidden",
            "yHidden",
            "y2Hidden",
            "xTicks",
            "yTicks",
            "y2Ticks",
            "xMinorTicks",
            "yMinorTicks",
            "y2MinorTicks",
            "xScaleBar",
            "yScaleBar",
            "y2ScaleBar",
            "xRowTitleLabels",
            "frameStyle",
            "xOrigin",
            "yOrigin",
            "xSpineColor",
            "ySpineColor",
            "y2SpineColor",
            "xSpineWidth",
            "ySpineWidth",
            "y2SpineWidth",
            "yTitleLocation",
            "yTitleRotation",
            "catTickSkip",
            "catTickRotate",
            "xReversed",
            "yReversed",
            "y2Reversed",
            "xShowMinorTicks",
            "yShowMinorTicks",
            "y2ShowMinorTicks",
            "xTickPrefix",
            "xTickSuffix",
            "yTickPrefix",
            "yTickSuffix",
            "y2TickPrefix",
            "y2TickSuffix",
            "xTickAngle",
            "yTickAngle",
            "y2TickAngle",
            "xLabel",
            "yLabel",
            "xTitleGap",
            "yTitleGap",
          ])}
        >
          {/* BUG-REPORT #131 (seq 616): the Y rows follow yKind, as the X
              rows follow xKind — a flow density / contour plot is family
              "heatmap" yet draws values on Y, so the legacy heatmap-family
              gate hid controls its builder honours. The volcano exclusion
              stays: its Y is already -log10(p), so a Log Y row would be
              meaningless there. */}
          {/* Seq 959: each axis title sits with its axis controls. */}
          <TextRow
            label="Y axis title"
            value={options.noTitles?.includes("y") ? "" : options.yLabel || (props.drawnTitles?.y ?? "")}
            onChange={(label) => set(withTitle(options, "y", label))}
          />
          <Stepper
            label="Y title spacing (px)"
            value={options.yTitleGap}
            {...GRAPH_LIMITS.yTitleGap}
            step={2}
            onChange={(gap) => set({ yTitleGap: gap })}
          />
          {family !== "volcano" && yKind === "scale" && logScaleOffered(graphType).y && (
            <Scale
              axis="Y"
              value={options.yScale}
              leftOut={props.logLeftOut.y}
              onChange={(yScale) => set({ yScale })}
            />
          )}
          {(yKind === "scale" || yKind === "range") && axesRangeInputs(graphType).y && (
            <AxisRange
              axis="Y"
              min={options.yMin}
              max={options.yMax}
              step={options.yStep}
              log={family !== "volcano" && options.yScale !== "linear"}
              minHook={options.yMinConstant}
              maxHook={options.yMaxConstant}
              constants={constantItems}
              onChange={(yMin, yMax, yStep) => set({ yMin, yMax, yStep })}
              onHookChange={(yMinConstant, yMaxConstant) => set({ yMinConstant, yMaxConstant })}
            />
          )}
          {(yKind === "scale" || yKind === "range") && axesRangeInputs(graphType).y && (
            <NumberFormat
              axis="Y"
              value={options.yNumberFormat}
              onChange={(yNumberFormat) => set({ yNumberFormat })}
            />
          )}
          {axisBreakOffered(yKind) && (
            <AxisBreakRows
              axis="Y"
              brk={options.yBreak}
              log={family !== "volcano" && options.yScale !== "linear"}
              onChange={(yBreak) => set({ yBreak })}
            />
          )}
          <TextRow
            label="X axis title"
            value={options.noTitles?.includes("x") ? "" : options.xLabel || (props.drawnTitles?.x ?? "")}
            onChange={(label) => set(withTitle(options, "x", label))}
          />
          <Stepper
            label="X title spacing (px)"
            value={options.xTitleGap}
            {...GRAPH_LIMITS.xTitleGap}
            step={2}
            onChange={(gap) => set({ xTitleGap: gap })}
          />
          {placesRows && props.atValues && (
            <Choice
              label="X axis"
              value={options.rowsAt}
              onChange={(rowsAt) => set({ rowsAt })}
              items={[
                { value: "order", label: "Categories" },
                { value: "values", label: "Numbers" },
              ]}
            />
          )}
          {xKind === "scale" && !isDateX && logScaleOffered(graphType).x && (
            <Scale
              axis="X"
              value={options.xScale}
              leftOut={props.logLeftOut.x}
              onChange={(xScale) => set({ xScale })}
            />
          )}
          {(xKind === "scale" || xKind === "range") && axesRangeInputs(graphType).x && (
              <>
                <AxisRange
                  axis="X"
                  min={options.xMin}
                  max={options.xMax}
                  step={options.xStep}
                  log={xKind === "scale" && options.xScale !== "linear"}
                  minHook={options.xMinConstant}
                  maxHook={options.xMaxConstant}
                  constants={constantItems}
                  onChange={(xMin, xMax, xStep) => set({ xMin, xMax, xStep })}
                  onHookChange={(xMinConstant, xMaxConstant) => set({ xMinConstant, xMaxConstant })}
                />
                {!isDateX && (
                  <NumberFormat
                    axis="X"
                    value={options.xNumberFormat}
                    onChange={(xNumberFormat) => set({ xNumberFormat })}
                  />
                )}
                {axisBreakOffered(xKind, { dateAxis: isDateX }) && (
                  <AxisBreakRows
                    axis="X"
                    brk={options.xBreak}
                    log={xKind === "scale" && options.xScale !== "linear"}
                    onChange={(xBreak) => set({ xBreak })}
                  />
                )}
                {hasTableXAxis(graphType, options) && xFormat === "date" && (
                  <>
                    <Choice
                      label="X date format"
                      value={options.xDateFormat}
                      onChange={(xDateFormat) => set({ xDateFormat })}
                      items={DATE_DISPLAY_FORMATS.map((value) => ({ value, label: DATE_DISPLAY_FORMAT_LABELS[value] }))}
                      wrap
                    />
                    <p className="text-small text-secondary">
                      Ticks are spaced automatically on a date axis; the step setting above is ignored.
                    </p>
                  </>
                )}
                {hasTableXAxis(graphType, options) && xFormat === "elapsed" && (
                  <>
                    <Choice
                      label="X elapsed format"
                      value={options.xElapsedFormat}
                      onChange={(xElapsedFormat) => set({ xElapsedFormat })}
                      items={ELAPSED_DISPLAY_FORMATS.map((value) => ({ value, label: ELAPSED_DISPLAY_FORMAT_LABELS[value] }))}
                    />
                    <p className="text-small text-secondary">
                      Ticks are spaced automatically on an elapsed-time axis; the step setting above is ignored.
                    </p>
                  </>
                )}
              </>
            )}
          {family === "xy" && seriesNames.length >= 2 && (
            <ColumnSelectRow
              label="Right Y axis"
              value={right}
              names={seriesNames}
              allowNone
              onChange={(rightYDataset) => set({ rightYDataset })}
            />
          )}
          {family === "xy" && right && (
            <>
              <TextRow
                label="Right Y axis title"
                value={options.noTitles?.includes("y2") ? "" : options.y2Label || (props.drawnTitles?.y2 ?? "")}
                onChange={(y2Label) => set(withTitle(options, "y2", y2Label))}
              />
              <Scale
                axis="Right"
                value={options.y2Scale}
                leftOut={props.logLeftOut.y2}
                onChange={(y2Scale) => set({ y2Scale })}
              />
              <AxisRange
                axis="Right"
                min={options.y2Min}
                max={options.y2Max}
                step={options.y2Step}
                log={options.y2Scale !== "linear"}
                constants={[]}
                onChange={(y2Min, y2Max, y2Step) => set({ y2Min, y2Max, y2Step })}
                // The right axis has no hook fields (no y2MinConstant /
                // y2MaxConstant in GraphOptions), so it offers no hooks:
                // an empty list hides the hook rows, and this never fires.
                onHookChange={() => {}}
              />
              <NumberFormat
                axis="Right"
                value={options.y2NumberFormat}
                onChange={(y2NumberFormat) => set({ y2NumberFormat })}
              />
              <AxisBreakRows
                axis="Right"
                brk={options.y2Break}
                log={options.y2Scale !== "linear"}
                onChange={(y2Break) => set({ y2Break })}
              />
            </>
          )}
          <ThicknessRow
            label="Axis thickness"
            value={options.axisWidth}
            limits={GRAPH_LIMITS.axisWidth}
            onChange={(axisWidth) => set({ axisWidth })}
          />
          {graphHasValueAxis(graphType, options, props.atValues) && (
            <RefLines
              lines={options.refLines ?? []}
              axis={horizontal ? "X" : "Y"}
              at={props.newLineAt}
              palette={paletteOf(options)}
              bandGroups={bandGroups}
              onChange={(lines) => set({ refLines: lines.length ? lines : undefined })}
            />
          )}
          {graphHasGrandStat(graphType) && (
            <>
              <Toggle
                label="Grand mean line"
                checked={!!options.grandMean}
                onChange={(grandMean) => set({ grandMean: grandMean || undefined })}
              />
              <Toggle
                label="Grand median line"
                checked={!!options.grandMedian}
                onChange={(grandMedian) => set({ grandMedian: grandMedian || undefined })}
              />
            </>
          )}
          <Choice
            label="X gridlines"
            value={options.gridX}
            onChange={(gridX) => set({ gridX })}
            items={[
              { value: "none", label: "None" },
              { value: "major", label: "Major" },
              { value: "major-minor", label: "Major + minor" },
            ]}
          />
          <Choice
            label="Y gridlines"
            value={options.gridY}
            onChange={(gridY) => set({ gridY })}
            items={[
              { value: "none", label: "None" },
              { value: "major", label: "Major" },
              { value: "major-minor", label: "Major + minor" },
            ]}
          />
          <Choice
            label="Tick direction"
            value={options.tickDirection}
            onChange={(tickDirection) => set({ tickDirection })}
            items={[
              { value: "outside", label: "Outside" },
              { value: "inside", label: "Inside" },
              { value: "none", label: "None" },
            ]}
          />
          <Stepper
            label="Tick length"
            value={options.tickLength}
            {...GRAPH_LIMITS.tickLength}
            step={1}
            onChange={(tickLength) => set({ tickLength })}
          />
          {/* Seq 401/402: hidden axes, user-added ticks and scale bars.
              The rows follow the axis kinds, as the blocks above do:
              ticks and scale bars only where the axis is numeric, and
              no X ticks on a date axis (neither set draws there, or on
              a broken axis — the note below says so). */}
          <Group title="Ticks, hidden axes & scale bars">
            <Toggle
              label="Hide X axis"
              checked={options[`${keyOf("X")}Hidden`] ?? false}
              onChange={(v) => set({ [`${keyOf("X")}Hidden`]: v })}
            />
            <Toggle
              label="Hide Y axis"
              checked={options[`${keyOf("Y")}Hidden`] ?? false}
              onChange={(v) => set({ [`${keyOf("Y")}Hidden`]: v })}
            />
            {right && (
              <Toggle
                label="Hide right Y axis"
                checked={options.y2Hidden ?? false}
                onChange={(y2Hidden) => set({ y2Hidden })}
              />
            )}
            {/* Seq 406/407: reversed axes and tick-label rotation. */}
            {xKind && (
              <Toggle
                label="Reverse X axis"
                checked={options[`${keyOf("X")}Reversed`] ?? false}
                onChange={(v) => set({ [`${keyOf("X")}Reversed`]: v })}
              />
            )}
            {yKind && (
              <Toggle
                label="Reverse Y axis"
                checked={options[`${keyOf("Y")}Reversed`] ?? false}
                onChange={(v) => set({ [`${keyOf("Y")}Reversed`]: v })}
              />
            )}
            {right && (
              <Toggle
                label="Reverse right Y axis"
                checked={options.y2Reversed ?? false}
                onChange={(y2Reversed) => set({ y2Reversed })}
              />
            )}
            {xKind && (
              <NumRow
                label="X tick label angle (°)"
                value={options.xTickAngle}
                onChange={(xTickAngle) => set({ xTickAngle })}
              />
            )}
            {yKind && (
              <NumRow
                label="Y tick label angle (°)"
                value={options.yTickAngle}
                onChange={(yTickAngle) => set({ yTickAngle })}
              />
            )}
            {xKind === "scale" && !isDateX && (
              <>
                <TicksRow label="X major ticks" value={options.xTicks} onChange={(xTicks) => set({ xTicks })} />
                <TicksRow
                  label="X minor ticks"
                  value={options.xMinorTicks}
                  onChange={(xMinorTicks) => set({ xMinorTicks })}
                />
                <MinorTicksRow axis="X" value={options.xShowMinorTicks} onChange={(xShowMinorTicks) => set({ xShowMinorTicks })} />
                <TextRow
                  label="X tick label prefix"
                  value={options.xTickPrefix ?? ""}
                  onChange={(xTickPrefix) => set({ xTickPrefix: xTickPrefix ? xTickPrefix : undefined })}
                />
                <TextRow
                  label="X tick label suffix"
                  value={options.xTickSuffix ?? ""}
                  onChange={(xTickSuffix) => set({ xTickSuffix: xTickSuffix ? xTickSuffix : undefined })}
                />
              </>
            )}
            {yKind === "scale" && (
              <>
                <TicksRow label="Y major ticks" value={options.yTicks} onChange={(yTicks) => set({ yTicks })} />
                <TicksRow
                  label="Y minor ticks"
                  value={options.yMinorTicks}
                  onChange={(yMinorTicks) => set({ yMinorTicks })}
                />
                <MinorTicksRow axis="Y" value={options.yShowMinorTicks} onChange={(yShowMinorTicks) => set({ yShowMinorTicks })} />
                <TextRow
                  label="Y tick label prefix"
                  value={options.yTickPrefix ?? ""}
                  onChange={(yTickPrefix) => set({ yTickPrefix: yTickPrefix ? yTickPrefix : undefined })}
                />
                <TextRow
                  label="Y tick label suffix"
                  value={options.yTickSuffix ?? ""}
                  onChange={(yTickSuffix) => set({ yTickSuffix: yTickSuffix ? yTickSuffix : undefined })}
                />
              </>
            )}
            {right && (
              <>
                <TicksRow
                  label="Right Y major ticks"
                  value={options.y2Ticks}
                  onChange={(y2Ticks) => set({ y2Ticks })}
                />
                <TicksRow
                  label="Right Y minor ticks"
                  value={options.y2MinorTicks}
                  onChange={(y2MinorTicks) => set({ y2MinorTicks })}
                />
                <MinorTicksRow
                  axis="Right"
                  value={options.y2ShowMinorTicks}
                  onChange={(y2ShowMinorTicks) => set({ y2ShowMinorTicks })}
                />
                <TextRow
                  label="Right Y tick label prefix"
                  value={options.y2TickPrefix ?? ""}
                  onChange={(y2TickPrefix) => set({ y2TickPrefix: y2TickPrefix ? y2TickPrefix : undefined })}
                />
                <TextRow
                  label="Right Y tick label suffix"
                  value={options.y2TickSuffix ?? ""}
                  onChange={(y2TickSuffix) => set({ y2TickSuffix: y2TickSuffix ? y2TickSuffix : undefined })}
                />
                <NumRow
                  label="Right Y tick label angle (°)"
                  value={options.y2TickAngle}
                  onChange={(y2TickAngle) => set({ y2TickAngle })}
                />
              </>
            )}
            {xKind === "scale" && (
              <>
                <NumRow
                  label="X scale bar length"
                  value={options.xScaleBar?.length}
                  onChange={(length) =>
                    set({ xScaleBar: length === undefined ? undefined : { length, label: options.xScaleBar?.label, color: options.xScaleBar?.color } })
                  }
                />
                {options.xScaleBar && (
                  <TextRow
                    label="X scale bar label"
                    value={options.xScaleBar.label ?? ""}
                    onChange={(text) =>
                      set({
                        xScaleBar: {
                          length: options.xScaleBar!.length,
                          color: options.xScaleBar!.color,
                          label: text.trim() ? text : undefined,
                        },
                      })
                    }
                  />
                )}
              </>
            )}
            {yKind === "scale" && (
              <>
                <NumRow
                  label="Y scale bar length"
                  value={options.yScaleBar?.length}
                  onChange={(length) =>
                    set({ yScaleBar: length === undefined ? undefined : { length, label: options.yScaleBar?.label, color: options.yScaleBar?.color } })
                  }
                />
                {options.yScaleBar && (
                  <TextRow
                    label="Y scale bar label"
                    value={options.yScaleBar.label ?? ""}
                    onChange={(text) =>
                      set({
                        yScaleBar: {
                          length: options.yScaleBar!.length,
                          color: options.yScaleBar!.color,
                          label: text.trim() ? text : undefined,
                        },
                      })
                    }
                  />
                )}
                {options.yScaleBar?.length !== undefined && options.yScaleBar.length <= 0 && (
                  <p className="text-small text-secondary">A scale bar needs a positive length — it is not drawn.</p>
                )}
              </>
            )}
            {right && (
              <>
                <NumRow
                  label="Right Y scale bar length"
                  value={options.y2ScaleBar?.length}
                  onChange={(length) =>
                    set({ y2ScaleBar: length === undefined ? undefined : { length, label: options.y2ScaleBar?.label, color: options.y2ScaleBar?.color } })
                  }
                />
                {options.y2ScaleBar && (
                  <TextRow
                    label="Right Y scale bar label"
                    value={options.y2ScaleBar.label ?? ""}
                    onChange={(text) =>
                      set({
                        y2ScaleBar: {
                          length: options.y2ScaleBar!.length,
                          color: options.y2ScaleBar!.color,
                          label: text.trim() ? text : undefined,
                        },
                      })
                    }
                  />
                )}
              </>
            )}
            <p className="text-small text-secondary">
              Major ticks replace automatic spacing on an automatic axis; they add to a log axis&rsquo;s powers. Minor
              ticks always add. No added ticks draw on a category, date or broken axis. A scale bar draws inside the
              plot when its length fits the axis span, in the axis&rsquo;s units — on a log axis measured in data
              units from near its low end; blank its label to write the length itself. Computed minor ticks (seq 405) subdivide each scale&rsquo;s own steps — hand-listed ones draw
              either way. Reversing an axis (seq 406) flips its direction; on a broken axis the segments draw
              reversed. Prefix/suffix (seq 407) wrap numeric tick labels only; the angle rotates tick labels,
              category axes included.
            </p>
          </Group>
          {/* Seq 408–412, 414: frame, spines, origins, the Y title's
              placement, row-title labels and category tick controls.
              Each row follows its axis kind, as the groups above. */}
          <Group title="Frame, spines & titles">
            <Choice
              label="Frame"
              value={options.frameStyle ?? "open"}
              onChange={(frameStyle) => set({ frameStyle })}
              items={[
                { value: "box", label: "Box (all four sides)" },
                { value: "open", label: "Open (left & bottom)" },
                { value: "none", label: "None (no spines)" },
              ]}
            />
            {xKind && (
              <ColorRow
                label="X spine colour"
                palette={palette}
                color={options.xSpineColor}
                same="Axis ink"
                onChange={(color) => set({ xSpineColor: color === SAME_AS_FILL ? undefined : color })}
              />
            )}
            {yKind && (
              <ColorRow
                label="Y spine colour"
                palette={palette}
                color={options.ySpineColor}
                same="Axis ink"
                onChange={(color) => set({ ySpineColor: color === SAME_AS_FILL ? undefined : color })}
              />
            )}
            {right && (
              <ColorRow
                label="Right Y spine colour"
                palette={palette}
                color={options.y2SpineColor}
                same="Axis ink"
                onChange={(color) => set({ y2SpineColor: color === SAME_AS_FILL ? undefined : color })}
              />
            )}
            {xKind && (
              <NumRow
                label="X spine thickness (px)"
                value={options.xSpineWidth}
                onChange={(xSpineWidth) =>
                  set({ xSpineWidth: xSpineWidth === undefined ? undefined : clamp(xSpineWidth, GRAPH_LIMITS.xSpineWidth) })
                }
              />
            )}
            {yKind && (
              <NumRow
                label="Y spine thickness (px)"
                value={options.ySpineWidth}
                onChange={(ySpineWidth) =>
                  set({ ySpineWidth: ySpineWidth === undefined ? undefined : clamp(ySpineWidth, GRAPH_LIMITS.ySpineWidth) })
                }
              />
            )}
            {right && (
              <NumRow
                label="Right Y spine thickness (px)"
                value={options.y2SpineWidth}
                onChange={(y2SpineWidth) =>
                  set({
                    y2SpineWidth:
                      y2SpineWidth === undefined ? undefined : clamp(y2SpineWidth, GRAPH_LIMITS.y2SpineWidth),
                  })
                }
              />
            )}
            {xKind === "scale" && !isDateX && (
              <>
                <NumRow label="Axes cross at X = " value={options.xOrigin} onChange={(xOrigin) => set({ xOrigin })} />
                {hasTableXAxis(graphType, options) && (
                  <Toggle
                    label="Use row titles as X tick labels"
                    checked={options.xRowTitleLabels ?? false}
                    onChange={(xRowTitleLabels) => set({ xRowTitleLabels })}
                  />
                )}
              </>
            )}
            {yKind === "scale" && (
              <NumRow label="Axes cross at Y = " value={options.yOrigin} onChange={(yOrigin) => set({ yOrigin })} />
            )}
            {yKind && (
              <>
                <Stepper
                  label="Y title along axis (0 bottom – 1 top)"
                  value={options.yTitleLocation ?? 0.5}
                  {...GRAPH_LIMITS.yTitleLocation}
                  step={0.25}
                  onChange={(yTitleLocation) => set({ yTitleLocation })}
                />
                <Stepper
                  label="Y title rotation (°)"
                  value={options.yTitleRotation ?? -90}
                  {...GRAPH_LIMITS.yTitleRotation}
                  step={15}
                  onChange={(yTitleRotation) => set({ yTitleRotation })}
                />
              </>
            )}
            {(xKind === "labels" || yKind === "labels") && (
              <>
                <NumRow
                  label="Show every Nth category label"
                  value={options.catTickSkip}
                  onChange={(catTickSkip) =>
                    set({
                      catTickSkip:
                        catTickSkip === undefined
                          ? undefined
                          : Math.max(1, Math.floor(clamp(catTickSkip, GRAPH_LIMITS.catTickSkip))),
                    })
                  }
                />
                <Stepper
                  label="Category label angle (°)"
                  value={options.catTickRotate ?? 0}
                  {...GRAPH_LIMITS.catTickRotate}
                  step={15}
                  onChange={(catTickRotate) => set({ catTickRotate })}
                />
              </>
            )}
            <p className="text-small text-secondary">
              A spine&rsquo;s own colour and thickness replace the shared axis look for that spine alone. Origin
              lines draw across the plot at the crossing values, in the crossed spine&rsquo;s look — numeric linear
              axes only, never log, category or date. Moving or turning the Y title redraws it in place; it can no
              longer be dragged, and it is kept inside the sheet — near either end it shifts in along the axis as
              far as its own length needs. Row titles label a numeric X axis by its rows&rsquo; titles (untitled rows keep
              their number); a broken X axis keeps its break ticks. Category controls thin and turn listed category
              labels; crowded labels may still be thinned automatically as the graph is drawn.
            </p>
          </Group>
        </Section>
      )}

      <MatchSection key={props.graphId} graphId={props.graphId} set={set} {...fold("Match")} />

      <Section
        title="Export"
        icon={<ExportIcon />}
        {...fold("Export")}
        action={reset(["width", "height", "background", "paperColor", "plotColor"])}
      >
        <SizeRow width={options.width} height={options.height} onChange={set} />
        <Row label="Resize graph + fonts">
          <span className="flex gap-1">
            <Button onClick={() => set(scaledGraphOptions(options, 0.8))}>80%</Button>
            <Button onClick={() => set(scaledGraphOptions(options, 1.25))}>125%</Button>
          </span>
        </Row>
        <Choice
          label="Background"
          value={options.background}
          onChange={(background) => set({ background })}
          items={[
            { value: "white", label: "White" },
            { value: "transparent", label: "Transparent" },
          ]}
        />
        <ColorRow
          label="Page (paper) colour"
          palette={palette}
          color={options.paperColor}
          same="Background choice"
          onChange={(color) => set({ paperColor: color === SAME_AS_FILL ? undefined : color })}
        />
        <ColorRow
          label="Plot area colour"
          palette={palette}
          color={options.plotColor}
          same="Background choice"
          onChange={(color) => set({ plotColor: color === SAME_AS_FILL ? undefined : color })}
        />
        {(options.paperColor || options.plotColor) && (
          <p className="text-small text-secondary">
            A page or plot colour replaces the background choice on screen and in exports that carry a background;
            an export&rsquo;s own transparent-background choice still wins for that export. JPEG stays on white.
          </p>
        )}
        {options.background === "transparent" && options.paperColor && (
          <p className="text-small text-secondary">
            Background is Transparent, but the paper colour above wins — the graph draws opaque in that colour.
            Clear the paper colour to draw transparent.
          </p>
        )}
        <Choice
          label="Preset"
          value={exported.preset}
          onChange={(preset) =>
            preset === "custom"
              ? chooseExport({ preset: "custom" })
              : chooseExport({ preset, ...exportPreset(preset)! })
          }
          items={[
            { value: "custom" as const, label: "Custom" },
            ...EXPORT_PRESETS.map((p) => ({ value: p.value, label: p.label })),
          ]}
        />
        <Choice
          label="Format"
          value={exported.format}
          onChange={(format) =>
            chooseExport({
              format,
              // CMYK has no form for PNG/JPEG/SVG/BMP: picking one of
              // those drops the colour back to Color. Monochrome has no
              // form outside TIFF: leaving TIFF drops it back too.
              ...(exported.colorMode === "cmyk" && format !== "eps" && format !== "pdf" && format !== "tiff"
                ? { colorMode: "color" as const }
                : exported.colorMode === "monochrome" && format !== "tiff"
                  ? { colorMode: "color" as const }
                  : {}),
            })
          }
          items={EXPORT_FORMATS}
        />
        <Choice
          label="Colour"
          value={exported.colorMode}
          onChange={(colorMode) => chooseExport({ colorMode })}
          // The modes offered depend on the format (seq 216): TIFF takes
          // all four, EPS/PDF take colour/grayscale/CMYK, the rest take
          // colour/grayscale.
          items={colorModesFor(exported.format)}
        />
        {exported.format === "tiff" && exported.colorMode === "color" && (
          <Choice
            label="Colour depth"
            value={exported.depth}
            onChange={(depth) => chooseExport({ depth })}
            items={COLOR_DEPTHS}
          />
        )}
        {(exported.format === "eps" ||
          exported.format === "pdf" ||
          exported.format === "tiff" ||
          props.onCopySvg ||
          props.onCopyPng) && (
          <>
            <Toggle
              label="Transparent background"
              checked={exported.transparentBackground}
              onChange={(transparentBackground) => chooseExport({ transparentBackground })}
            />
            {exported.transparentBackground && exported.format === "eps" && (
              <p className="text-small text-secondary">
                PostScript has no transparency: semi-transparent fills are flattened onto white in EPS — only the
                background is transparent.
              </p>
            )}
          </>
        )}
        {exported.format !== "svg" && exported.format !== "eps" && exported.format !== "pdf" && (
          <Choice
            label="Resolution (DPI)"
            value={exported.dpi}
            onChange={(dpi) => chooseExport({ dpi })}
            items={RESOLUTIONS.map((dpi) => ({ value: dpi, label: dpi }))}
          />
        )}
        <Choice
          label="Size (final width)"
          value={exported.size}
          onChange={(size) => chooseExport({ size })}
          items={[...EXPORT_SIZE_PRESETS, ...journalSizeOptions()]}
          wrap
        />
        {parseJournalSizeValue(exported.size) ? (
          <p className="text-small text-secondary">
            {parseJournalSizeValue(exported.size)!.preset.label} label guidance at final size:{" "}
            {parseJournalSizeValue(exported.size)!.preset.tickLabelPt}–{parseJournalSizeValue(exported.size)!.preset.axisLabelPt}{" "}
            pt; raster at {parseJournalSizeValue(exported.size)!.preset.recommendedDpi} DPI.
          </p>
        ) : null}
        {exported.size === "custom" && (
          <>
            <NumRow
              label="Custom width"
              value={exported.customWidth}
              onChange={(customWidth) => chooseExport({ customWidth })}
            />
            <Choice
              label="Unit"
              value={exported.customUnit}
              onChange={(customUnit) => chooseExport({ customUnit })}
              items={[
                { value: "in" as const, label: "inches" },
                { value: "cm" as const, label: "cm" },
              ]}
            />
          </>
        )}
        <div className="flex gap-2">
          <Button
            variant="accent"
            className="flex-1"
            disabled={!props.canExport}
            onClick={() =>
              props.onSave(
                exported.format,
                exported.dpi,
                exported.colorMode,
                exportFinalWidthIn(exported.size, exported.customWidth, exported.customUnit),
                exported.depth,
                exported.transparentBackground,
              )
            }
          >
            Save…
          </Button>
          <Button
            className="flex-1"
            disabled={!props.canExport}
            onClick={() =>
              props.onCopy(
                exported.dpi,
                exported.colorMode,
                exportFinalWidthIn(exported.size, exported.customWidth, exported.customUnit),
                exported.transparentBackground,
              )
            }
          >
            Copy as PDF
          </Button>
        </div>
        {props.onHybridExport && (
          <Button
            className="w-full"
            disabled={!props.canExport}
            onClick={() => props.onHybridExport!()}
          >
            Hybrid SVG (dense points)…
          </Button>
        )}
        {(props.onCopySvg || props.onCopyPng) && (
          <div className="flex gap-2">
            {props.onCopySvg && (
              <Button
                className="flex-1"
                disabled={!props.canExport}
                onClick={() =>
                  props.onCopySvg!(exportFinalWidthIn(exported.size, exported.customWidth, exported.customUnit), exported.transparentBackground)
                }
              >
                Copy SVG
              </Button>
            )}
            {props.onCopyPng && (
              <Button
                className="flex-1"
                disabled={!props.canExport}
                onClick={() =>
                  props.onCopyPng!(exportFinalWidthIn(exported.size, exported.customWidth, exported.customUnit), exported.transparentBackground)
                }
              >
                Copy PNG (300 DPI)
              </Button>
            )}
          </div>
        )}
        {props.onSendToOffice && (
          <>
            <Choice
              label="Insert as"
              value={officeInsert}
              onChange={(insert) => chooseOfficeSend({ insert, display: officeDisplay })}
              items={OFFICE_INSERTS}
            />
            <Choice
              label="Display"
              value={officeDisplay}
              onChange={(display) => chooseOfficeSend({ insert: officeInsert, display })}
              items={OFFICE_DISPLAYS}
            />
            <div className="flex gap-2">
              <Button
                className="flex-1"
                disabled={!props.canExport}
                onClick={() =>
                  props.onSendToOffice!("word", exported.dpi, { insert: officeInsert, display: officeDisplay })
                }
              >
                Send to Word…
              </Button>
              <Button
                className="flex-1"
                disabled={!props.canExport}
                onClick={() =>
                  props.onSendToOffice!("powerpoint", exported.dpi, { insert: officeInsert, display: officeDisplay })
                }
              >
                Send to PowerPoint…
              </Button>
              {isMacOs() && (
                <Button
                  className="flex-1"
                  disabled={!props.canExport}
                  onClick={() =>
                    props.onSendToOffice!("keynote", exported.dpi, { insert: officeInsert, display: officeDisplay })
                  }
                >
                  Send to Keynote…
                </Button>
              )}
            </div>
          </>
        )}
        <p className="text-small text-secondary">
          Send to Word / PowerPoint saves a Word or PowerPoint file with the graph in it — open it in Word or
          PowerPoint. As a picture it goes in as an image; as a link the picture is saved next to the document and
          referenced; as an embedded object the graph&apos;s data travels inside the file. Keynote places the
          picture and always embeds it, so linked and embedded objects are for Word and PowerPoint only.
          {isMacOs() &&
            " Send to Keynote creates the presentation in Keynote instead (macOS only) — Keynote saves the .key file."}
        </p>
      </Section>
    </>
  );
}

/** One axis's Min / Max / Step; a blank field is Auto. With info constants
 *  in the project, each limit can instead be hooked to a constant — the
 *  axis follows the constant's value, live. */
function AxisRange({
  axis,
  min,
  max,
  step,
  log,
  minHook,
  maxHook,
  constants,
  onChange,
  onHookChange,
}: {
  axis: "X" | "Y" | "Right";
  min?: number;
  max?: number;
  step?: number;
  log: boolean;
  minHook?: string;
  maxHook?: string;
  constants: { value: string; label: string }[];
  onChange: (min?: number, max?: number, step?: number) => void;
  onHookChange: (minHook?: string, maxHook?: string) => void;
}) {
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <NumRow label={`${axis} min`} value={min} onChange={(v) => onChange(v, max, step)} />
        <NumRow label={`${axis} max`} value={max} onChange={(v) => onChange(min, v, step)} />
        {!log && <NumRow label={`${axis} step`} value={step} onChange={(v) => onChange(min, max, v)} />}
      </div>
      {constants.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          <HookRow
            label={`${axis} min from`}
            value={minHook ?? ""}
            constants={constants}
            onChange={(v) => onHookChange(v || undefined, maxHook)}
          />
          <HookRow
            label={`${axis} max from`}
            value={maxHook ?? ""}
            constants={constants}
            onChange={(v) => onHookChange(minHook, v || undefined)}
          />
        </div>
      )}
    </>
  );
}

/** One axis's break (B17, Prism's Format Axes "Gaps and Direction"):
 *  Standard, or Two/Three segments in a break style, with the gap's
 *  length (% of the axis) and each segment's own range. A blank segment
 *  end resolves from the axis's limits or the plotted data. A log axis
 *  keeps the break stored but doesn't draw it. */
function AxisBreakRows({
  axis,
  brk,
  log,
  onChange,
}: {
  axis: "X" | "Y" | "Right";
  brk: AxisBreak | undefined;
  log: boolean;
  onChange: (brk: AxisBreak | undefined) => void;
}) {
  const changeRange = (i: number, range: Partial<AxisSegmentRange>) =>
    brk &&
    onChange({
      ...brk,
      ranges: brk.ranges.map((r, k) => (k === i ? { ...r, ...range } : r)),
    });
  return (
    <>
      <Choice
        label={`${axis} axis break`}
        value={brk ? String(brk.segments) : "standard"}
        onChange={(v) => {
          if (v === "standard") return onChange(undefined);
          const segments = Number(v) as 2 | 3;
          onChange({
            segments,
            style: brk?.style ?? "|",
            gapPercent: brk?.gapPercent ?? DEFAULT_AXIS_BREAK_GAP,
            ranges: Array.from({ length: segments }, (_, i) => ({ ...(brk?.ranges[i] ?? {}) })),
          });
        }}
        items={[
          { value: "standard", label: "Standard" },
          { value: "2", label: "Two segments" },
          { value: "3", label: "Three segments" },
        ]}
      />
      {brk && (
        <>
          <Choice
            label="Break style"
            value={brk.style}
            onChange={(style) => onChange({ ...brk, style })}
            items={AXIS_BREAK_STYLES.map((value) => ({
              value,
              label: value === "|" ? "Vertical lines (|)" : value === "/" ? "Diagonal slashes (/)" : "Backslashes (\\)",
            }))}
          />
          <Stepper
            label="Gap length (% of axis)"
            value={brk.gapPercent}
            min={0}
            max={MAX_AXIS_BREAK_GAP}
            step={1}
            onChange={(gapPercent) => onChange({ ...brk, gapPercent })}
          />
          {brk.ranges.map((range, i) => (
            <div key={i} className="grid grid-cols-3 gap-2">
              <NumRow
                label={`Segment ${i + 1} min`}
                value={range.min}
                onChange={(min) => changeRange(i, { min })}
              />
              <NumRow
                label={`Segment ${i + 1} max`}
                value={range.max}
                onChange={(max) => changeRange(i, { max })}
              />
              <NumRow
                label={`Segment ${i + 1} step`}
                value={range.step}
                onChange={(step) => changeRange(i, { step })}
              />
            </div>
          ))}
          {log && (
            <p className="text-small text-secondary">
              Axis breaks draw on a linear axis — switch the scale to Linear to see this break.
            </p>
          )}
        </>
      )}
    </>
  );
}

/** One limit's info-constant hook: a constant's value, or "None" for the typed number. */
function HookRow({
  label,
  value,
  constants,
  onChange,
}: {
  label: string;
  value: string;
  constants: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-small text-secondary">{label}</span>
      <div className="min-w-0 flex-1">
        <Select value={value} onChange={onChange} options={constants} placeholder="None" />
      </div>
    </div>
  );
}

/** The reference lines across the plot: for each, where (on the value axis, `axis`), its
 *  text, dashes, thickness, color (none: the axes') and band (seq 947: a typed ± amount or
 *  a group spread, with its fill); added at `at`, removed one by one. */
const REF_BAND_LABELS: Record<RefBand["kind"], string> = {
  sd: "± SD of group",
  sem: "± SEM of group",
  ci95: "± 95% CI of group",
  plusminus: "± Typed amount",
};
const REF_BAND_OPTIONS: { value: RefBand["kind"] | "none"; label: string }[] = [
  { value: "none", label: "No band" },
  ...REF_BAND_KINDS.map((kind) => ({ value: kind, label: REF_BAND_LABELS[kind] })),
];

function RefLines({
  lines,
  axis,
  at,
  palette,
  bandGroups,
  onChange,
}: {
  lines: RefLine[];
  axis: "X" | "Y";
  at: number;
  palette: GraphPalette;
  /** The parent table's group names a band can be taken from (seq 947). */
  bandGroups: string[];
  onChange: (lines: RefLine[]) => void;
}) {
  const change = (i: number, line: Partial<RefLine>) =>
    onChange(lines.map((l, k) => (k === i ? { ...l, ...line } : l)));
  return (
    <>
      {lines.map((l, i) => (
        <Group key={i} title={lines.length > 1 ? `Reference line ${i + 1}` : "Reference line"}>
          <NumRow
            label={`At ${axis}`}
            value={l.value}
            required
            onChange={(value) => value !== undefined && change(i, { value })}
          />
          <TextRow label="Text" value={l.label ?? ""} onChange={(label) => change(i, { label: label || undefined })} />
          {l.label && (
            <Row label="Text place">
              <Select
                value={l.labelPlace ?? "top-right"}
                onChange={(labelPlace) => change(i, { labelPlace })}
                options={REF_LABEL_PLACES.map((p) => ({ value: p, label: titleCase(p.replace("-", " ")) }))}
              />
            </Row>
          )}
          <DashRow value={l.dash} onChange={(dash) => change(i, { dash })} />
          <ThicknessRow
            label="Thickness"
            value={l.width}
            limits={GRAPH_LIMITS.lineWidth}
            onChange={(width) => change(i, { width })}
          />
          <ColorRow
            label="Color"
            palette={palette}
            color={l.color}
            same="Same as Axes"
            onChange={(color) => change(i, { color: color === SAME_AS_FILL ? undefined : color })}
          />
          <Row label="Band">
            <Select
              ariaLabel="Band"
              value={l.band?.kind ?? "none"}
              onChange={(kind) => {
                if (kind === "none") {
                  change(i, { band: undefined });
                  return;
                }
                // The old band's amount, group, fill and opacity ride
                // along (nextRefBand) — a kind change never resets
                // the amount or reassigns a stale group (sweep 139).
                change(i, { band: nextRefBand(l.band, kind as RefBand["kind"], bandGroups) });
              }}
              options={REF_BAND_OPTIONS.filter((o) => refBandKindOptions(l.band, bandGroups).includes(o.value))}
            />
          </Row>
          {l.band?.kind === "plusminus" && (
            <NumRow
              label="Band ±"
              value={l.band.amount}
              required
              accept={(v) => v > 0}
              onChange={(amount) =>
                amount !== undefined && amount > 0 && l.band && change(i, { band: { ...l.band, amount } })
              }
            />
          )}
          {l.band && l.band.kind !== "plusminus" && (
            <Row label="Band from group">
              <Select
                ariaLabel="Band from group"
                value={l.band.group ?? ""}
                onChange={(group) => l.band && change(i, { band: { ...l.band, group: group || undefined } })}
                options={[
                  ...(l.band.group && !bandGroups.includes(l.band.group)
                    ? [{ value: l.band.group, label: l.band.group }]
                    : []),
                  ...bandGroups.map((g) => ({ value: g, label: g })),
                ]}
              />
            </Row>
          )}
          {l.band && (
            <>
              <ColorRow
                label="Band fill"
                palette={palette}
                color={l.band.fill}
                same="Same as Line"
                onChange={(fill) =>
                  l.band && change(i, { band: { ...l.band, fill: fill === SAME_AS_FILL ? undefined : fill } })
                }
              />
              <PercentRow
                label="Band opacity"
                value={l.band.opacity ?? 0.25}
                limits={GRAPH_LIMITS.bandFill}
                onChange={(opacity) => l.band && change(i, { band: { ...l.band, opacity } })}
              />
            </>
          )}
          <Button onClick={() => onChange(lines.filter((_, k) => k !== i))}>Remove Line</Button>
        </Group>
      ))}
      {lines.length < MAX_REF_LINES && (
        <Button onClick={() => onChange([...lines, { value: at, dash: "dash", width: 1 }])}>Add Reference Line</Button>
      )}
    </>
  );
}

/** An axis's number format: automatic, a fixed number of decimal places,
 *  scientific notation, powers of 10 (10⁶), or E notation (1E+6) — seq 946.
 *  Back to Automatic clears the format (the file stays lean — an absent
 *  format reads as automatic). The decimal-places stepper counts places for
 *  Decimal/Scientific only; the power/E formats are written by Plotly's
 *  exponent format, which takes no places count. */
function NumberFormat({
  axis,
  value,
  onChange,
}: {
  axis: "X" | "Y" | "Right";
  value: AxisNumberFormat | undefined;
  onChange: (v: AxisNumberFormat | undefined) => void;
}) {
  const format = value?.format ?? "auto";
  return (
    <>
      <Choice
        label={`${axis} number format`}
        value={format}
        onChange={(f) => onChange(f === "auto" ? undefined : { format: f, decimals: value?.decimals ?? 2 })}
        items={[
          { value: "auto", label: "Automatic" },
          { value: "decimal", label: "Decimal places" },
          { value: "scientific", label: "Scientific" },
          { value: "power", label: "Powers of 10" },
          { value: "scientificE", label: "Scientific (E)" },
        ]}
      />
      {(format === "decimal" || format === "scientific") && (
        <Stepper
          label="Decimal places"
          value={value?.decimals ?? 2}
          min={0}
          max={15}
          step={1}
          onChange={(decimals) => onChange({ format, decimals })}
        />
      )}
    </>
  );
}

/** An axis's computed minor ticks (seq 405): Automatic keeps the scale's
 *  own (log10/ln minors drawn, log2/linear none beyond minor gridlines),
 *  On draws the computed subdivisions, Off suppresses them. Hand-listed
 *  minor ticks (seq 402) draw either way. */
function MinorTicksRow({
  axis,
  value,
  onChange,
}: {
  axis: "X" | "Y" | "Right";
  value: boolean | undefined;
  onChange: (v: boolean | undefined) => void;
}) {
  return (
    <Choice
      label={`${axis} minor ticks`}
      value={value === undefined ? "auto" : value ? "on" : "off"}
      onChange={(v) => onChange(v === "auto" ? undefined : v === "on")}
      items={[
        { value: "auto", label: "Automatic" },
        { value: "on", label: "On (computed)" },
        { value: "off", label: "Off" },
      ]}
    />
  );
}

/** An axis's scale, and how many values a log scale can't show. */
function Scale({
  axis,
  value,
  leftOut,
  onChange,
}: {
  axis: "X" | "Y" | "Right";
  value: GraphOptions["xScale"];
  leftOut: number;
  onChange: (scale: GraphOptions["xScale"]) => void;
}) {
  return (
    <>
      <Choice
        label={`${axis} scale`}
        value={value}
        onChange={onChange}
        items={[
          { value: "linear", label: "Linear" },
          { value: "log10", label: "Log10" },
          { value: "log2", label: "Log2" },
          { value: "ln", label: "Ln (natural log)" },
        ]}
      />
      {value !== "linear" && leftOut > 0 && (
        <p className="text-small text-secondary">
          {leftOut} {leftOut === 1 ? "value" : "values"} at or under 0 can't be drawn on a log axis.
        </p>
      )}
    </>
  );
}
