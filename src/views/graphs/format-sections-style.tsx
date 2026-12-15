// Style section controls for the Format panel.
import * as React from "react";
import { Stepper } from "../../components/inspector";
import { GRAPH_LIMITS, SAME_AS_FILL } from "../../store/types";
import { GRAPHS } from ".";
import { paletteOf } from "../../lib/palettes";
import {
  Choice,
  ColorRow,
  DashRow,
  Group,
  OutlineRows,
  PercentRow,
  ShapeRow,
  ThicknessRow,
  Toggle,
} from "./panel-controls";
import { WITH_CENTER_LINE, WITH_ERROR_BARS, type SectionContext } from "./format-sections-shared";

/** How the graph is drawn: what it alone draws, then its lines and error bars. */
export function styleControls(context: SectionContext): React.ReactNode {
  const own = ownStyle(context);
  const lines = linesGroup(context);
  const errors = errorsGroup(context);
  return own || lines || errors ? (
    <>
      {own}
      {lines}
      {errors}
    </>
  ) : null;
}

/** The fill and outline of a graph's shapes: bars, boxes, violins, areas, slices. */
function shapeRows({ options, set }: SectionContext) {
  return (
    <>
      <PercentRow label="Fill" value={options.fill} limits={GRAPH_LIMITS.fill} onChange={(fill) => set({ fill })} />
      <OutlineRows
        palette={paletteOf(options)}
        width={options.outline}
        limits={GRAPH_LIMITS.outline}
        color={options.outlineColor}
        onWidth={(outline) => set({ outline })}
        onColor={(color, outline = options.outline) =>
          set({ outlineColor: color === SAME_AS_FILL ? undefined : color, outline })
        }
      />
    </>
  );
}

/** The Points group: whether they are shown (`toggle`), then every point's shape,
 *  size, fill and outline. */
function pointsGroup({ graphType, options, set }: SectionContext, toggle?: React.ReactNode) {
  return (
    <Group title="Points">
      {toggle}
      {GRAPHS[graphType].points?.(options) && (
        <>
          <ShapeRow value={options.pointShape} onChange={(pointShape) => set({ pointShape })} />
          <Stepper
            label="Size (px)"
            value={options.pointSize}
            {...GRAPH_LIMITS.pointSize}
            step={1}
            onChange={(pointSize) => set({ pointSize })}
          />
          <PercentRow
            label="Fill"
            value={options.pointFill}
            limits={GRAPH_LIMITS.pointFill}
            onChange={(pointFill) => set({ pointFill })}
          />
          <OutlineRows
            palette={paletteOf(options)}
            width={options.pointOutline}
            limits={GRAPH_LIMITS.pointOutline}
            color={options.pointOutlineColor}
            onWidth={(pointOutline) => set({ pointOutline })}
            onColor={(color, pointOutline = options.pointOutline) =>
              set({ pointOutlineColor: color === SAME_AS_FILL ? undefined : color, pointOutline })
            }
          />
        </>
      )}
    </Group>
  );
}

/** Every series line's thickness and dashes (a survival curve's censored subjects with them). */
function linesGroup({ graphType, options, set }: SectionContext) {
  if (!GRAPHS[graphType].lines?.(options)) return null;
  return (
    <Group title="Lines">
      <ThicknessRow
        label="Thickness"
        value={options.lineWidth}
        limits={GRAPH_LIMITS.lineWidth}
        onChange={(lineWidth) => set({ lineWidth })}
      />
      <DashRow value={options.lineDash} onChange={(lineDash) => set({ lineDash })} />
      {(graphType === "before-after" || graphType === "grouped-before-after") && (
        <Toggle
          label="Show arrows on lines"
          checked={options.beforeAfterArrows}
          onChange={(beforeAfterArrows) => set({ beforeAfterArrows })}
        />
      )}
      {graphType === "survival" && (
        <Toggle
          label="Show number at risk table"
          checked={options.survivalShowAtRisk}
          onChange={(survivalShowAtRisk) => set({ survivalShowAtRisk })}
        />
      )}
      {graphType === "survival" && options.survivalMode === "codes" && (
        <>
          <Toggle
            label="Show censored ticks"
            checked={options.survivalShowCensors}
            onChange={(survivalShowCensors) => set({ survivalShowCensors })}
          />
          <Toggle
            label="Show 95% CI band"
            checked={options.survivalShowBand}
            onChange={(survivalShowBand) => set({ survivalShowBand })}
          />
        </>
      )}
    </Group>
  );
}

/** Error bars (and the center line drawn with them): thickness, caps, color, and
 *  which way they go. */
function errorsGroup({ graphType, options, set, replicates, allNames }: SectionContext) {
  // An XY graph draws error bars around its replicates' centers.
  const xyErrors =
    replicates &&
    (graphType === "xy-bar" ||
      graphType === "xy-area" ||
      (graphType === "xy-scatter" && options.xyReplicates === "mean"));
  const bars = (WITH_ERROR_BARS.has(graphType) || xyErrors) && options.error !== "none";
  const line = WITH_CENTER_LINE.has(graphType);
  // An XY table holding an "<X> error" column (Prism's X-error subcolumn, see
  // pzfx.ts) can draw X error bars too — independently of the Y bars, so an
  // X-only error display is possible. The toggle shows only while the column
  // exists; while it is on, the column is the bars, not a series.
  const xErrorName =
    GRAPHS[graphType].family === "xy" && allNames.length > 0 ? `${allNames[0]} error` : undefined;
  const hasXError = xErrorName !== undefined && allNames.includes(xErrorName);
  if (!bars && !line && !hasXError) return null;
  return (
    <Group title={line && bars ? "Center line and error bars" : line ? "Center line" : "Error bars"}>
      {hasXError && (
        <Toggle
          label={`X error bars (${xErrorName})`}
          checked={options.xError}
          onChange={(xError) => set({ xError })}
        />
      )}
      {(bars || line) && (
        <>
          <ThicknessRow
            label="Thickness"
            value={options.errorWidth}
            limits={GRAPH_LIMITS.errorWidth}
            onChange={(errorWidth) => set({ errorWidth })}
          />
          {bars && (
            <Stepper
              label="Caps (px)"
              value={options.errorCaps}
              {...GRAPH_LIMITS.errorCaps}
              step={1}
              onChange={(errorCaps) => set({ errorCaps })}
            />
          )}
          <ColorRow
            label="Color"
            palette={paletteOf(options)}
            color={options.errorColor}
            same="Same as Series"
            onChange={(color) => set({ errorColor: color === SAME_AS_FILL ? undefined : color })}
          />
          {bars && (
            <Choice
              label="Direction"
              value={options.errorDirection}
              onChange={(errorDirection) => set({ errorDirection })}
              items={[
                { value: "both", label: "Both" },
                { value: "above", label: graphType === "grouped-hbars" || graphType === "column-hbars" ? "Right" : "Above" },
              ]}
            />
          )}
        </>
      )}
    </Group>
  );
}

/** What this graph alone draws. */
function ownStyle(context: SectionContext): React.ReactNode {
  const { graphType, options, set } = context;
  const shapes = (title: string, first?: React.ReactNode) => (
    <Group title={title}>
      {first}
      {shapeRows(context)}
    </Group>
  );
  // A row's bars apart, while several stand side by side.
  const gap = (
    <PercentRow
      label="Gap"
      value={options.barGap}
      limits={GRAPH_LIMITS.barGap}
      onChange={(barGap) => set({ barGap })}
    />
  );
  const points = GRAPHS[graphType].points?.(options) && pointsGroup(context);
  // Each row's groups side by side, each group's rows in a block of its own,
  // or every group's bar from the axis at the same x (Superimposed — a
  // taller bar hides a shorter one behind it unless the fill is
  // semi-transparent, so the Fill slider matters there).
  const groups = (
    <Choice
      label="Groups"
      value={options.groupLayout}
      onChange={(groupLayout) => set({ groupLayout })}
      items={[
        { value: "interleaved", label: "Interleaved" },
        { value: "separated", label: "Separated" },
        { value: "superimposed", label: "Superimposed" },
      ]}
    />
  );
  // How scatter points spread sideways (Standard / Classic / Expanded /
  // Aligned dot plot) — offered wherever points are drawn.
  const scatterStyle = (
    <Choice
      label="Scatter"
      value={options.scatterStyle}
      onChange={(scatterStyle) => set({ scatterStyle })}
      items={[
        { value: "standard", label: "Standard" },
        { value: "classic", label: "Classic" },
        { value: "expanded", label: "Expanded" },
        { value: "aligned", label: "Aligned dot plot" },
      ]}
    />
  );
  const boxOrViolin = (
    <>
      <Choice
        label="Draw as"
        value={options.kind}
        onChange={(kind) => set({ kind })}
        items={[
          { value: "box", label: "Box" },
          { value: "violin", label: "Violin" },
        ]}
      />
      {options.kind === "box" ? (
        <Choice
          label="Whiskers"
          value={options.whisker}
          onChange={(whisker) => set({ whisker })}
          items={[
            { value: "min-max", label: "Min to max" },
            { value: "tukey", label: "Tukey (1.5× IQR)" },
            { value: "p10-90", label: "10–90 percentiles" },
            { value: "p5-95", label: "5–95 percentiles" },
            { value: "p2.5-97.5", label: "2.5–97.5 percentiles" },
            { value: "p1-99", label: "1–99 percentiles" },
            { value: "min-max-all", label: "Min to max, all points" },
          ]}
        />
      ) : (
        <Choice
          label="Violin"
          value={options.violinVariant}
          onChange={(violinVariant) => set({ violinVariant })}
          items={[
            { value: "full", label: "Full" },
            { value: "truncated", label: "Truncated at data" },
            { value: "half", label: "Half" },
          ]}
        />
      )}
      {shapes(options.kind === "violin" ? "Violin" : "Box")}
      {pointsGroup(
        context,
        <Toggle label="Show points" checked={options.showPoints} onChange={(showPoints) => set({ showPoints })} />,
      )}
      {(options.showPoints || options.whisker === "min-max-all") && scatterStyle}
    </>
  );
  switch (graphType) {
    case "individual":
      return (
        <>
          <Group title="Bars">
            <Toggle label="Show bars" checked={options.bars} onChange={(bars) => set({ bars })} />
            {options.bars && shapeRows(context)}
          </Group>
          {scatterStyle}
          {points}
        </>
      );
    case "mean-error":
      return (
        <>
          <Choice
            label="Draw as"
            value={options.shape}
            onChange={(shape) => set({ shape })}
            items={[
              { value: "bar", label: "Bars" },
              { value: "point", label: "Points" },
              { value: "line", label: "Line" },
            ]}
          />
          {options.shape === "bar" ? shapes("Bars") : points}
        </>
      );
    case "column-hbars":
      return (
        <>
          {shapes("Bars")}
          {pointsGroup(
            context,
            <Toggle label="Show points" checked={options.showPoints} onChange={(showPoints) => set({ showPoints })} />,
          )}
        </>
      );
    case "box-violin":
      return boxOrViolin;
    case "estimation-plot":
      return (
        <>
          <Group title="Raw data">
            <Toggle
              label="Show violins"
              checked={options.estimationViolin}
              onChange={(estimationViolin) => set({ estimationViolin })}
            />
          </Group>
          {scatterStyle}
          {points}
        </>
      );
    case "grouped-box":
      return (
        <>
          {groups}
          {boxOrViolin}
        </>
      );
    case "xy-scatter":
      return (
        <>
          <Choice
            label="Draw as"
            value={options.xyStyle}
            onChange={(xyStyle) => set({ xyStyle })}
            items={[
              { value: "points", label: "Points" },
              { value: "line", label: "Line" },
              { value: "points+line", label: "Both" },
            ]}
          />
          {points}
        </>
      );
    case "xy-spikes":
      // Spikes are always stems from the baseline with a marker at each tip:
      // no Draw-as choice, just the points' style (the stems take the Lines
      // section, which `styleControls` adds for any graph with lines).
      return points;
    case "xy-bar-scatter":
      return (
        <>
          <Choice
            label="Draw as"
            value={options.xyStyle}
            onChange={(xyStyle) => set({ xyStyle })}
            items={[
              { value: "points", label: "Points" },
              { value: "line", label: "Line" },
              { value: "points+line", label: "Both" },
            ]}
          />
          {points}
          {shapes("Bars", context.seriesNames.length > 1 && gap)}
        </>
      );
    case "xy-bar":
      return shapes("Bars", context.seriesNames.length > 1 && gap);
    case "residuals":
      return (
        <>
          <Choice
            label="Plot"
            value={options.residualsAs}
            onChange={(residualsAs) => set({ residualsAs })}
            items={[
              { value: "predicted", label: "Residual plot" },
              { value: "homoscedasticity", label: "Homoscedasticity plot" },
              { value: "qq", label: "QQ plot" },
              { value: "row", label: "Residual vs. row number" },
            ]}
          />
          <Choice
            label="Weighting"
            value={options.residualsWeights ?? "none"}
            onChange={(residualsWeights) => set({ residualsWeights })}
            items={[
              { value: "none", label: "None" },
              { value: "1/y", label: "1/Y" },
              { value: "1/y2", label: "1/Y²" },
              { value: "1/x", label: "1/X" },
              { value: "1/x2", label: "1/X²" },
            ]}
          />
          {points}
        </>
      );
    case "qq-plot":
      return points;
    case "grouped-stacked":
    case "histogram":
    case "waterfall":
      return shapes("Bars");
    case "density-plot":
    case "ridgeline-plot":
      return shapes("Area");
    case "floating-bars":
      return shapes("Bars", gap);
    case "xy-area":
      return shapes("Area");
    case "grouped-bars":
    case "grouped-hbars":
    case "grouped-scatter":
      return (
        <>
          {groups}
          {graphType === "grouped-scatter" ? (
            <>
              {scatterStyle}
              {points}
            </>
          ) : (
            shapes("Bars", options.groupLayout === "interleaved" && gap)
          )}
          {(graphType === "grouped-bars" || graphType === "grouped-hbars") &&
            pointsGroup(
              context,
              <Toggle label="Show points" checked={options.showPoints} onChange={(showPoints) => set({ showPoints })} />,
            )}
        </>
      );
    case "grouped-bars-scatter":
      return (
        <>
          {groups}
          {shapes("Bars", options.groupLayout === "interleaved" && gap)}
          {points}
        </>
      );
    case "grouped-lines":
    case "volcano":
      return (
        <>
          {points}
          {graphType === "volcano" && (
            <Group title="Labels">
              <Stepper
                label="Labeled genes"
                value={options.volcanoLabelCount}
                {...GRAPH_LIMITS.volcanoLabelCount}
                step={5}
                onChange={(volcanoLabelCount) => set({ volcanoLabelCount })}
              />
            </Group>
          )}
        </>
      );
    case "pie":
    case "donut":
      return shapes(
        "Slices",
        <Toggle
          label="Show percentages"
          checked={options.pieShowPercent}
          onChange={(pieShowPercent) => set({ pieShowPercent })}
        />,
      );
    case "heatmap":
      return (
        <Group title="Cells">
          <Toggle
            label="Show values"
            checked={options.heatmapShowValues}
            onChange={(heatmapShowValues) => set({ heatmapShowValues })}
          />
          <Toggle
            label="Show color legend"
            checked={options.heatmapShowScale}
            onChange={(heatmapShowScale) => set({ heatmapShowScale })}
          />
        </Group>
      );
    default:
      return null;
  }
}
