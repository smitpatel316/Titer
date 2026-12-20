// Style section controls for the Format panel.
import * as React from "react";
import { Stepper } from "../../components/inspector";
import { GRAPH_LIMITS, SAME_AS_FILL, type GraphType } from "../../store/types";
import { GRAPHS } from ".";
import { paletteOf } from "../../lib/palettes";
import { legendLabelFor, withLegendLabel } from "../../lib/legend-labels";
import {
  Choice,
  ColorRow,
  DashRow,
  Group,
  NumRow,
  OutlineRows,
  PercentRow,
  ShapeRow,
  TextRow,
  ThicknessRow,
  Toggle,
} from "./panel-controls";
import { WITH_CENTER_LINE, WITH_ERROR_BARS, type SectionContext } from "./format-sections-shared";

/** How the graph is drawn: what it alone draws, then its lines and error bars. */
export function styleControls(context: SectionContext): React.ReactNode {
  const own = ownStyle(context);
  const lines = linesGroup(context);
  const errors = errorsGroup(context);
  return (
    <>
      {own}
      {fitGroup(context)}
      {lines}
      {errors}
      {plotOrderGroup(context)}
      {screenGroup(context)}
      {legendGroup(context)}
    </>
  );
}

/** A fit line's and its band's style (seq 399): the thickness, dashes and
 *  color every fit overlay on an XY scatter draws with (a linear
 *  regression, a nonlinear or logistic fitted curve, a smoother, a Deming
 *  fit), and the regression band's fill and color. Each unset piece keeps
 *  its own default — a regression dashed, other fits solid, the band the
 *  series color — so the group changes nothing until touched. */
function fitGroup({ graphType, options, set }: SectionContext) {
  if (graphType !== "xy-scatter") return null;
  return (
    <Group title="Fit line">
      <ThicknessRow
        label="Thickness"
        value={options.fitWidth}
        limits={GRAPH_LIMITS.fitWidth}
        onChange={(fitWidth) => set({ fitWidth })}
      />
      <DashRow value={options.fitDash ?? "solid"} onChange={(fitDash) => set({ fitDash })} />
      <ColorRow
        label="Color"
        palette={paletteOf(options)}
        color={options.fitColor}
        same="Same as Series"
        onChange={(color) => set({ fitColor: color === SAME_AS_FILL ? undefined : color })}
      />
      <PercentRow
        label="Band fill"
        value={options.bandFill}
        limits={GRAPH_LIMITS.bandFill}
        onChange={(bandFill) => set({ bandFill })}
      />
      <ColorRow
        label="Band color"
        palette={paletteOf(options)}
        color={options.bandColor}
        same="Same as Series"
        onChange={(color) => set({ bandColor: color === SAME_AS_FILL ? undefined : color })}
      />
      <p className="text-small text-secondary">
        The dash applies to every fit line; until chosen, a linear regression draws dashed and other fits solid.
      </p>
    </Group>
  );
}

/** Plotting order (seq 363): which trace kind draws last, on top. Default
 *  keeps the order the graph builds its traces in. */
function plotOrderGroup({ options, set }: SectionContext) {
  return (
    <Group title="Plotting order">
      <Choice
        label="Draw last (on top)"
        value={options.plotOrder ?? "default"}
        onChange={(plotOrder) => set({ plotOrder: plotOrder === "default" ? undefined : plotOrder })}
        items={[
          { value: "default", label: "As drawn" },
          { value: "points-on-top", label: "Points" },
          { value: "bars-on-top", label: "Bars and boxes" },
          { value: "lines-on-top", label: "Lines" },
        ]}
      />
    </Group>
  );
}

/** The screen-only point cap (seq 371): past it the screen stride-thins
 *  points and says so on the figure; every export draws all of them.
 *  0 (the default reading) draws every point on screen too. */
function screenGroup({ graphType, options, set }: SectionContext) {
  if (!GRAPHS[graphType].points?.(options)) return null;
  return (
    <Group title="Screen rendering">
      <Stepper
        label="Point cap on screen (0 = all)"
        value={options.screenPointCap ?? 0}
        {...GRAPH_LIMITS.screenPointCap}
        step={250}
        onChange={(screenPointCap) => set({ screenPointCap: screenPointCap > 0 ? screenPointCap : undefined })}
      />
    </Group>
  );
}

/** The legend on every graph (seq 723): Automatic keeps the graph's own
 *  rule (shown when there is more than one series, and the heatmap's
 *  color legend); Show/Hide override it. Absent in the file is Automatic,
 *  so old files render as they always did. */
function legendGroup({ graphType, options, set, seriesNames }: SectionContext) {
  const heatmap = graphType === "heatmap" || graphType === "covariance-heatmap";
  return (
    <Group title="Legend">
      <Choice
        label={heatmap ? "Color legend" : "Legend"}
        value={options.showLegend === undefined ? "auto" : options.showLegend ? "show" : "hide"}
        onChange={(v) => set({ showLegend: v === "auto" ? undefined : v === "show" })}
        items={[
          { value: "auto", label: "Automatic" },
          { value: "show", label: "Show" },
          { value: "hide", label: "Hide" },
        ]}
      />
      {!heatmap && seriesNames.length > 1 && (
        <>
          {seriesNames.map((name) => (
            <TextRow
              key={name}
              label={`Legend text: ${name}`}
              value={legendLabelFor(options, name)}
              onChange={(v) => set({ legendLabels: withLegendLabel(options, name, v) })}
            />
          ))}
          {options.legendLabels && (
            <button
              type="button"
              className="text-small text-secondary underline"
              onClick={() => set({ legendLabels: undefined })}
            >
              Revert legend to column titles
            </button>
          )}
          <Choice
            label="Legend key"
            value={options.legendKeyShape ?? "square"}
            onChange={(v) => set({ legendKeyShape: v === "square" ? undefined : v })}
            items={[
              { value: "square", label: "Square" },
              { value: "rectangular", label: "Rectangular" },
            ]}
          />
        </>
      )}
    </Group>
  );
}

/** A fixed-look guide line's style (seq 726): volcano cutoffs, the
 *  residual zero line, the QQ identity line. */
function guideGroup({ options, set }: SectionContext, dash: "dash" | "dot", width: number) {
  return (
    <Group title="Guide line">
      <ColorRow
        label="Color"
        palette={paletteOf(options)}
        color={options.guideColor}
        same="Default"
        onChange={(color) => set({ guideColor: color === SAME_AS_FILL ? undefined : color })}
      />
      <ThicknessRow
        label="Thickness"
        value={options.guideWidth ?? width}
        limits={GRAPH_LIMITS.guideWidth}
        onChange={(guideWidth) => set({ guideWidth })}
      />
      <DashRow value={options.guideDash ?? dash} onChange={(guideDash) => set({ guideDash })} />
    </Group>
  );
}

/** The fill and outline of a graph's shapes: bars, boxes, violins, areas, slices.
 *  `outline` is offered only where a builder strokes with it (`paint.edge`);
 *  density/ridgeline areas stroke with `paint.line`, so their outline
 *  controls would store a setting nothing draws. */
function shapeRows({ options, set }: SectionContext, showOutline = true) {
  return (
    <>
      <PercentRow label="Fill" value={options.fill} limits={GRAPH_LIMITS.fill} onChange={(fill) => set({ fill })} />
      {showOutline && (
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
      )}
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
      {graphType === "xy-scatter" && (
        <Toggle
          label="Connect lines across gaps"
          checked={options.connectGaps ?? false}
          onChange={(connectGaps) => set({ connectGaps })}
        />
      )}
      {(graphType === "before-after" || graphType === "grouped-before-after") && (
        <Toggle
          label="Show arrows on lines"
          checked={options.beforeAfterArrows}
          onChange={(beforeAfterArrows) => set({ beforeAfterArrows })}
        />
      )}
      {graphType === "survival" && (
        <>
          <Toggle
            label="Show number at risk table"
            checked={options.survivalShowAtRisk}
            onChange={(survivalShowAtRisk) => set({ survivalShowAtRisk })}
          />
          {options.survivalShowAtRisk && (
            <Stepper
              label="Number at risk text size (px)"
              help="The size of the Number at Risk table's text; the axis keeps the graph's text size."
              value={options.survivalAtRiskSize ?? options.fontSize}
              {...GRAPH_LIMITS.survivalAtRiskSize}
              step={1}
              onChange={(survivalAtRiskSize) => set({ survivalAtRiskSize })}
            />
          )}
        </>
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
          {options.survivalShowBand && (
            <>
              <PercentRow
                label="Band fill"
                value={options.survivalBandFill ?? 0.2}
                limits={GRAPH_LIMITS.survivalBandFill}
                onChange={(survivalBandFill) => set({ survivalBandFill })}
              />
              <ColorRow
                label="Band color"
                palette={paletteOf(options)}
                color={options.survivalBandColor}
                same="Same as Series"
                onChange={(color) => set({ survivalBandColor: color === SAME_AS_FILL ? undefined : color })}
              />
            </>
          )}
          {options.survivalShowCensors && (
            <>
              <Stepper
                label="Censor tick size (px)"
                value={options.censorSize ?? 9}
                {...GRAPH_LIMITS.censorSize}
                step={1}
                onChange={(censorSize) => set({ censorSize })}
              />
              <ThicknessRow
                label="Censor tick thickness"
                value={options.censorWidth ?? 1.5}
                limits={GRAPH_LIMITS.censorWidth}
                onChange={(censorWidth) => set({ censorWidth })}
              />
              <Choice
                label="Censor mark"
                value={options.censorSymbol ?? "tick"}
                onChange={(censorSymbol) => set({ censorSymbol })}
                items={[
                  { value: "tick", label: "Tick" },
                  { value: "plus", label: "Plus (+)" },
                  { value: "x", label: "X (×)" },
                ]}
              />
            </>
          )}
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
  // A shaded band instead of whiskers (seq 721) rides a line: XY centers,
  // grouped connected lines, the mean-and-error line.
  const bandCapable =
    bars &&
    ((graphType === "xy-scatter" && replicates && options.xyReplicates === "mean") ||
      graphType === "xy-area" ||
      graphType === "grouped-lines" ||
      (graphType === "mean-error" && options.shape === "line"));
  const band = bandCapable && options.errorStyle === "band";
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
          {bandCapable && (
            <Choice
              label="Error style"
              value={band ? "band" : "bars"}
              onChange={(v) => set({ errorStyle: v === "band" ? "band" : undefined })}
              items={[
                { value: "bars", label: "Bars" },
                { value: "band", label: "Shaded band" },
              ]}
            />
          )}
          {band && (
            <>
              <PercentRow
                label="Band fill"
                value={options.errorBandOpacity ?? 0.25}
                limits={GRAPH_LIMITS.errorBandOpacity}
                onChange={(errorBandOpacity) => set({ errorBandOpacity })}
              />
              <ColorRow
                label="Band color"
                palette={paletteOf(options)}
                color={options.errorFill}
                same="Same as Series"
                onChange={(color) => set({ errorFill: color === SAME_AS_FILL ? undefined : color })}
              />
            </>
          )}
          {bars && !band && (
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

/** The bar-chart graphs whose bars take value labels and a moved baseline
 *  (seq 360/364): the builders that draw them (`barLabelParts`/`barBaseOf`).
 *  Stacked and floating bars, histograms and the faint mean bars behind
 *  individual points are not bar charts in this sense and take neither. */
const BAR_LABEL_TYPES: ReadonlySet<GraphType> = new Set([
  "xy-bar",
  "xy-bar-scatter",
  "grouped-bars",
  "grouped-bars-scatter",
  "grouped-hbars",
  "column-hbars",
  "mean-error",
]);

/** A bar chart's value labels (outside/inside/none) and baseline, in the
 *  value axis's units (blank/0: from zero, as before). */
function barControls({ options, set }: SectionContext) {
  return (
    <>
      <Choice
        label="Bar labels"
        value={options.barLabels ?? "none"}
        onChange={(barLabels) => set({ barLabels: barLabels === "none" ? undefined : barLabels })}
        items={[
          { value: "none", label: "None" },
          { value: "outside", label: "Outside" },
          { value: "inside", label: "Inside" },
        ]}
      />
      <NumRow label="Baseline" value={options.barBaseline} onChange={(barBaseline) => set({ barBaseline })} />
    </>
  );
}

/** What this graph alone draws. */
function ownStyle(context: SectionContext): React.ReactNode {
  const { graphType, options, set } = context;
  const shapes = (title: string, first?: React.ReactNode, showOutline = true) => (
    <Group title={title}>
      {first}
      {shapeRows(context, showOutline)}
      {BAR_LABEL_TYPES.has(graphType) && barControls(context)}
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
    <>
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
      {options.groupLayout === "separated" && graphType !== "grouped-hbars" && (
        <Toggle
          label="Group labels on X axis"
          checked={options.groupBands ?? false}
          onChange={(groupBands) => set({ groupBands })}
        />
      )}
    </>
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
      {options.kind === "box" && (
        <PercentRow
          label="Whisker cap width"
          value={options.whiskerWidth ?? 0.5}
          limits={GRAPH_LIMITS.whiskerWidth}
          onChange={(whiskerWidth) => set({ whiskerWidth })}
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
          {options.shape === "line" && (
            <Group title="Connector">
              <ColorRow
                label="Color"
                palette={paletteOf(options)}
                color={options.lineColor}
                same="Default gray"
                onChange={(color) => set({ lineColor: color === SAME_AS_FILL ? undefined : color })}
              />
            </Group>
          )}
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
          <Group title="Difference">
            <Choice
              label="Interval"
              value={options.estimationMethod ?? "t"}
              onChange={(estimationMethod) => set({ estimationMethod })}
              items={[
                { value: "t", label: "t test" },
                { value: "percentile", label: "Bootstrap percentile" },
                { value: "bca", label: "Bootstrap BCa" },
              ]}
            />
            {(options.estimationMethod ?? "t") !== "t" && (
              <>
                <Choice
                  label="Difference of"
                  value={options.estimationEffect ?? "mean"}
                  onChange={(estimationEffect) => set({ estimationEffect })}
                  items={[
                    { value: "mean", label: "Means" },
                    { value: "median", label: "Medians" },
                  ]}
                />
                <Choice
                  label="Multi-group panels"
                  value={options.estimationLayout ?? "shared-control"}
                  onChange={(estimationLayout) => set({ estimationLayout })}
                  items={[
                    { value: "shared-control", label: "Each vs first (shared control)" },
                    { value: "adjacent", label: "Adjacent groups" },
                  ]}
                />
                <Stepper
                  label="Seed"
                  value={options.estimationSeed ?? 940}
                  {...GRAPH_LIMITS.estimationSeed}
                  step={1}
                  onChange={(estimationSeed) => set({ estimationSeed })}
                />
                <Stepper
                  label="Resamples"
                  value={options.estimationReps ?? 2000}
                  {...GRAPH_LIMITS.estimationReps}
                  step={500}
                  onChange={(estimationReps) => set({ estimationReps })}
                />
              </>
            )}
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
              { value: "spaghetti", label: "Spaghetti (line per replicate)" },
            ]}
          />
          {points}
        </>
      );
    case "xy-box":
      return (
        <>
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
          <PercentRow
            label="Whisker cap width"
            value={options.whiskerWidth ?? 0.5}
            limits={GRAPH_LIMITS.whiskerWidth}
            onChange={(whiskerWidth) => set({ whiskerWidth })}
          />
          {shapes("Box")}
          {pointsGroup(
            context,
            <Toggle label="Show points" checked={options.showPoints} onChange={(showPoints) => set({ showPoints })} />,
          )}
          {(options.showPoints || options.whisker === "min-max-all") && scatterStyle}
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
          {guideGroup(context, options.residualsAs === "qq" ? "dash" : "dot", options.residualsAs === "qq" ? options.lineWidth : 1)}
        </>
      );
    case "qq-plot":
      return (
        <>
          {points}
          {guideGroup(context, "dash", options.lineWidth)}
        </>
      );
    case "grouped-stacked":
    case "histogram":
    case "waterfall":
      return shapes("Bars");
    case "density-plot":
    case "ridgeline-plot":
      // Their area strokes with paint.line, not the outline look.
      return shapes("Area", undefined, false);
    case "raincloud-plot":
      // Always box + points (the composed type's shape); the whisker and
      // scatter choices are the box-and-violin plot's, without its
      // box/violin kind choice or show-points toggle.
      return (
        <>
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
          <PercentRow
            label="Whisker cap width"
            value={options.whiskerWidth ?? 0.5}
            limits={GRAPH_LIMITS.whiskerWidth}
            onChange={(whiskerWidth) => set({ whiskerWidth })}
          />
          {shapes("Box")}
          {scatterStyle}
          {points}
        </>
      );
    case "slopegraph":
      return points;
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
          {graphType === "volcano" && guideGroup(context, "dash", 1)}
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
    case "venn":
      return shapes(
        "Circles",
        <Toggle
          label="Show counts"
          checked={options.setShowCounts ?? true}
          onChange={(setShowCounts) => set({ setShowCounts })}
        />,
      );
    case "upset":
      return shapes(
        "Bars",
        <Toggle
          label="Show counts"
          checked={options.setShowCounts ?? true}
          onChange={(setShowCounts) => set({ setShowCounts })}
        />,
      );
    case "heatmap":
    case "covariance-heatmap":
      // Seq 357: the heatmap family's Cells group, completed — gap,
      // colour limits, value size/decimals and the colour legend's
      // title (the palette itself is the Series section's). The
      // covariance heatmap always shows its values, so it has no
      // Show-values toggle; the rest applies to both.
      return (
        <Group title="Cells">
          {graphType === "heatmap" && (
            <Toggle
              label="Show values"
              checked={options.heatmapShowValues}
              onChange={(heatmapShowValues) => set({ heatmapShowValues })}
            />
          )}
          <NumRow
            label="Cell gap (px)"
            value={options.heatmapGap}
            onChange={(heatmapGap) => set({ heatmapGap })}
          />
          <NumRow
            label="Colour scale min"
            value={options.heatmapZMin}
            onChange={(heatmapZMin) => set({ heatmapZMin })}
          />
          <NumRow
            label="Colour scale max"
            value={options.heatmapZMax}
            onChange={(heatmapZMax) => set({ heatmapZMax })}
          />
          <NumRow
            label="Value font size"
            value={options.heatmapCellSize}
            onChange={(heatmapCellSize) => set({ heatmapCellSize })}
          />
          <NumRow
            label="Value decimals"
            value={options.heatmapDecimals}
            onChange={(heatmapDecimals) => set({ heatmapDecimals })}
          />
          <TextRow
            label="Colour legend title"
            value={options.heatmapColorbarTitle ?? ""}
            onChange={(heatmapColorbarTitle) =>
              set({ heatmapColorbarTitle: heatmapColorbarTitle.trim() ? heatmapColorbarTitle : undefined })
            }
          />
          <p className="text-small text-secondary">
            Blank colour limits use the data&rsquo;s own range
            {graphType === "covariance-heatmap" ? " (symmetric about 0)" : ""}; blank decimals write values as on
            the axes.
          </p>
        </Group>
      );
    default:
      return null;
  }
}
