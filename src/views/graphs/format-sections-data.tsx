// Data section controls for the Format panel.
import * as React from "react";
import { Button, Checkbox, Input, Select } from "../../ui/controls";
import { Row, Stepper } from "../../components/inspector";
import { toggled } from "../analyses/wizards";
import { clamp, GRAPH_LIMITS, type GraphOptions } from "../../store/types";
import { volcanoAxes, volcanoPair } from "./volcano";
import { defaultPositive } from "../../stats/column/roc-curve";
import { MAX_BINS } from "../../lib/histogram";
import { Choice, ColumnSelectRow, NumRow, type SetOptions } from "./panel-controls";
import {
  CENTER_ITEMS,
  CoxControls,
  ERROR_ITEMS,
  NoAnalysis,
  WITH_ERROR_BARS,
  type SectionContext,
} from "./format-sections-shared";

export function dataControls(c: SectionContext): React.ReactNode {
  const options = dataOptions(c);
  const sources = c.sourceTables ? (
    <SourceTablesRow
      tables={c.sourceTables}
      available={c.availableSourceTables ?? []}
      onAdd={c.onAddSourceTable}
      onRemove={c.onRemoveSourceTable}
    />
  ) : null;
  if (c.sets.length < 2)
    return (
      <>
        {sources}
        {options}
      </>
    );
  return (
    <>
      {sources}
      <SetsRow sets={c.sets} chosen={c.options.sets} onChange={(sets) => c.set({ sets })} />
      {options}
    </>
  );
}

/** The tables a graph plots (#48): the primary (fixed), the extra
 *  sources (each removable), and a picker to add another table of the
 *  same type. Prism's "New Graph of Existing Data", as a row in the
 *  Data section: a graph is made on one table, then tables are added
 *  here. */
function SourceTablesRow({
  tables,
  available,
  onAdd,
  onRemove,
}: {
  tables: { id: string; name: string; primary: boolean }[];
  available: { id: string; name: string }[];
  onAdd?: (id: string) => void;
  onRemove?: (id: string) => void;
}) {
  return (
    <Row label="Source tables">
      <div className="flex flex-col gap-1.5">
        {tables.map((t) => (
          <div key={t.id} className="flex items-center gap-2">
            <span className="flex-1 truncate text-small">{t.name}</span>
            {t.primary ? (
              <span className="text-small text-secondary">primary</span>
            ) : (
              <Button variant="ghost" size="small" onClick={() => onRemove?.(t.id)}>
                Remove
              </Button>
            )}
          </div>
        ))}
        {available.length > 0 && onAdd && (
          <Select
            value=""
            onChange={(id) => {
              if (id) onAdd(id);
            }}
            placeholder="Add a table…"
            options={available.map((t) => ({ value: t.id, label: t.name }))}
          />
        )}
      </div>
    </Row>
  );
}

/** The data sets the graph shows, ticked in table order (one at least); all: none saved. */
function SetsRow({
  sets,
  chosen,
  onChange,
}: {
  sets: string[];
  chosen: string[] | undefined;
  onChange: (sets: string[] | undefined) => void;
}) {
  const ticked = chosen?.filter((n) => sets.includes(n)) ?? sets;
  return (
    <Row label="Data sets">
      <div className="flex flex-col gap-1.5">
        {sets.map((name) => {
          const on = ticked.includes(name);
          return (
            <label key={name} className="flex items-center gap-2">
              <Checkbox
                checked={on}
                onChange={(checked) => {
                  // One at least: unchecking the last ticked set does nothing.
                  if (on && ticked.length === 1 && !checked) return;
                  const next = toggled(sets, ticked, name, checked);
                  onChange(next.length === sets.length ? undefined : next);
                }}
              />
              <span className="flex-1 truncate text-small">{name}</span>
            </label>
          );
        })}
      </div>
    </Row>
  );
}

/** A flow graph's Data section (seq 450): the sample, the parameters and
 *  the population it plots. Changing the sample clears the parameter and
 *  population picks — they belong to the old sample. Bins and the dot cap
 *  clamp to their limits; blank is the default. */
function flowDataControls(c: SectionContext): React.ReactNode {
  const { graphType, options, set } = c;
  const flow = c.flow;
  if (!flow) return null;
  const isHistogram = graphType === "flow-histogram";
  const isScatter = graphType === "flow-dot-plot" || graphType === "flow-pseudocolor-plot";
  const sample = flow.samples.find((s) => s.id === options.flowSampleId) ?? flow.samples[0];
  const overlayIds = options.flowPopulationIds ?? [];
  return (
    <>
      {flow.samples.length === 0 ? (
        <p className="text-small text-secondary">
          No flow sample in this project yet — import an FCS file to plot it.
        </p>
      ) : (
        <>
          <Row label="Sample">
            <Select
              value={sample?.id ?? ""}
              onChange={(id) => {
                if (id) {
                  set({
                    flowSampleId: id,
                    flowXParam: undefined,
                    flowYParam: undefined,
                    flowPopulationId: undefined,
                    flowPopulationIds: undefined,
                  });
                }
              }}
              placeholder="Choose…"
              options={flow.samples.map((s) => ({ value: s.id, label: s.name }))}
            />
          </Row>
          {sample && !flow.loaded && (
            <p className="text-small text-secondary">
              This sample&rsquo;s events aren&rsquo;t loaded — import its FCS file again to draw it.
            </p>
          )}
          <ColumnSelectRow
            label={isHistogram ? "Parameter" : "X parameter"}
            value={options.flowXParam}
            names={flow.params}
            onChange={(flowXParam) => set({ flowXParam })}
          />
          {!isHistogram && (
            <ColumnSelectRow
              label="Y parameter"
              value={options.flowYParam}
              names={flow.params}
              onChange={(flowYParam) => set({ flowYParam })}
            />
          )}
          <Row label="Population">
            <Select
              value={options.flowPopulationId ?? ""}
              onChange={(id) => set({ flowPopulationId: id || undefined })}
              placeholder="All events"
              options={flow.populations.map((p) => ({ value: p.id, label: p.name }))}
            />
          </Row>
          {isHistogram &&
            (flow.populations.length ? (
              <>
                <Row label="Overlay populations">
                  <div className="flex flex-col gap-1.5">
                    {flow.populations.map((p) => {
                      const on = overlayIds.includes(p.id);
                      return (
                        <label key={p.id} className="flex items-center gap-2">
                          <Checkbox
                            checked={on}
                            onChange={(checked) => {
                              const next = checked
                                ? [...new Set([...overlayIds, p.id])]
                                : overlayIds.filter((id) => id !== p.id);
                              set({ flowPopulationIds: next.length ? next : undefined });
                            }}
                          />
                          <span className="flex-1 truncate text-small">{p.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </Row>
                {overlayIds.length > 0 && options.flowPopulationId && (
                  <p className="text-small text-secondary">
                    The overlays are on — the single population above is ignored.
                  </p>
                )}
              </>
            ) : (
              <p className="text-small text-secondary">
                No gated populations yet — gate the sample to overlay them.
              </p>
            ))}
          <NumRow
            label="Bins"
            value={options.flowBins}
            onChange={(v) =>
              set({ flowBins: v === undefined ? undefined : clamp(Math.round(v), GRAPH_LIMITS.flowBins) })
            }
          />
          {isScatter && (
            <NumRow
              label="Dot cap"
              value={options.flowDownsampleCap}
              onChange={(v) =>
                set({
                  flowDownsampleCap:
                    v === undefined ? undefined : clamp(Math.round(v), GRAPH_LIMITS.flowDownsampleCap),
                })
              }
            />
          )}
        </>
      )}
    </>
  );
}

/** What the graph summarizes of its data: center and error bars, values or percents… */
function dataOptions(c: SectionContext): React.ReactNode {
  const { graphType, options, set } = c;
  // A flow graph reads its events from the event store, not a table: its
  // Data section picks the sample, the parameters and the population.
  if (graphType.startsWith("flow-")) return flowDataControls(c);
  // Stacked bars and a histogram show values (counts) or percents.
  const showAs = (values: string) => (
    <Choice
      label="Show as"
      value={options.stackAs}
      // A title typed for values would name a percent axis wrongly: it goes (Undo brings it back).
      onChange={(stackAs) => set(stackAs === "percent" ? { stackAs, yLabel: "" } : { stackAs })}
      items={[
        { value: "values", label: values },
        { value: "percent", label: "Percent of total" },
      ]}
    />
  );
  const stackAs = showAs("Values");
  // A contingency table holds one count per cell: nothing to summarize, but its stack
  // can show shares.
  if (c.tableType === "contingency") return graphType === "grouped-stacked" ? stackAs : null;
  const center = (
    <Choice label="Center" value={options.center} onChange={(center) => set({ center })} items={CENTER_ITEMS} />
  );
  const error = (
    <Choice label="Error bars" value={options.error} onChange={(error) => set({ error })} items={ERROR_ITEMS} />
  );
  // The geometric kinds need all-positive values: a set with a zero or
  // negative value plots without a point or error bar, never a wrong one.
  const geoNote =
    (options.center === "geomean" || options.error === "geosd" || options.error === "geoci") &&
    (
      <p className="text-small text-secondary">
        Geometric mean needs all-positive values — a data set with a zero or negative value plots without a point
        or error bar.
      </p>
    );
  if (WITH_ERROR_BARS.has(graphType)) {
    return (
      <>
        {center}
        {error}
        {geoNote}
      </>
    );
  }
  switch (graphType) {
    case "grouped-stacked":
      return (
        <>
          {center}
          {stackAs}
        </>
      ); // stacked bars have no error bars
    case "pow-stacked":
      return stackAs; // one bar per data set, segments are its categories — nothing to center
    case "floating-bars":
      // The span's error kind matters only on a summary table (Mean ± error);
      // on replicates the bars are the cell's min to max whatever it says.
      return c.summary !== undefined && c.summary !== "replicates" ? (
        <Choice label="Span" value={options.error} onChange={(error) => set({ error })} items={ERROR_ITEMS} />
      ) : null;
    case "heatmap":
      return c.tableType === "grouped" ? center : null; // a cell sums up a group's replicates
    case "histogram":
      return (
        <>
          {c.tableType === "multiple" && (
            <ColumnSelectRow
              label="Variable"
              value={options.xVariable ?? c.numericNames[0]}
              names={c.numericNames}
              onChange={(xVariable) => set({ xVariable })}
            />
          )}
          <NumRow label="Bin width" value={options.binWidth} onChange={(binWidth) => set({ binWidth })} />
          {c.binsTooMany && (
            <p className="text-small text-secondary">
              A width this small makes more than {MAX_BINS} bins: Auto is drawn.
            </p>
          )}
          {showAs("Count")}
        </>
      );
    case "density-plot":
    case "ridgeline-plot":
      return (
        <>
          {c.tableType === "multiple" && (
            <ColumnSelectRow
              label="Variable"
              value={options.xVariable ?? c.numericNames[0]}
              names={c.numericNames}
              onChange={(xVariable) => set({ xVariable })}
            />
          )}
          <NumRow
            label="Bandwidth ×"
            value={options.densityBandwidth}
            onChange={(v) =>
              set({ densityBandwidth: v === undefined ? undefined : clamp(v, GRAPH_LIMITS.densityBandwidth) })
            }
          />
          {graphType === "ridgeline-plot" && (
            <NumRow
              label="Ridge height"
              value={options.ridgelineOverlap}
              onChange={(v) =>
                set({ ridgelineOverlap: v === undefined ? undefined : clamp(v, GRAPH_LIMITS.ridgelineOverlap) })
              }
            />
          )}
          <p className="text-small text-secondary">
            Gaussian kernel density. The bandwidth is Silverman's rule of thumb (as in R's bw.nrd0) times the
            factor above — 1 is the rule itself. The curve is drawn on a fixed grid ({graphType === "ridgeline-plot" ? "256" : "128"} points),
            with every value contributing (large sets are binned for speed); nothing is sampled or thinned.
          </p>
        </>
      );
    case "raincloud-plot":
      return (
        <>
          <NumRow
            label="Bandwidth ×"
            value={options.densityBandwidth}
            onChange={(v) =>
              set({ densityBandwidth: v === undefined ? undefined : clamp(v, GRAPH_LIMITS.densityBandwidth) })
            }
          />
          <p className="text-small text-secondary">
            A half-violin (one side of the Gaussian kernel density, drawn on a fixed 128-point grid with every
            value contributing), its box, and every individual value jittered over the box. The bandwidth is
            Silverman's rule of thumb (as in R's bw.nrd0) times the factor above — 1 is the rule itself.
          </p>
        </>
      );
    case "slopegraph":
      return (
        <p className="text-small text-secondary">
          The first two data sets are the two conditions (left and right); each row is one item, joined by a
          line and labelled at both ends. Further data sets are named on the figure, not drawn. Past 500 items
          the endpoint labels are left off (the figure says so) so they stay readable.
        </p>
      );
    case "pie":
    case "donut":
      // A Parts-of-Whole pie's slices are its rows, not its columns: there is
      // no column total or mean to choose — the slice value choice is left out.
      if (c.tableType === "parts-of-whole") return null;
      return (
        <Choice
          label="Slice value"
          value={options.pieValue}
          onChange={(pieValue) => set({ pieValue })}
          items={[
            { value: "sum", label: "Sum" },
            { value: "mean", label: "Mean" },
          ]}
        />
      );
    case "venn":
      return (
        <p className="text-small text-secondary">
          Each set is a group (or column); a row is in a set when its value is over 0. Circle areas are the set
          sizes and overlaps the pairwise counts. More than three sets: the first three draw — use an UpSet plot for
          the rest.
        </p>
      );
    case "upset":
      return (
        <Choice
          label="Intersection order"
          value={options.upsetSort ?? "size-desc"}
          onChange={(upsetSort) => set({ upsetSort })}
          items={[
            { value: "size-desc", label: "Size, largest first" },
            { value: "size-asc", label: "Size, smallest first" },
            { value: "degree-desc", label: "Sets per intersection, most first" },
            { value: "degree-asc", label: "Sets per intersection, fewest first" },
            { value: "input", label: "Table order" },
          ]}
        />
      );
    case "roc-curve": {
      // Which truth value counts as positive — the graph's own choice, so
      // it can match the ROC analysis's wizard answer instead of always
      // taking the largest value. The choices are the truth column's two
      // distinct values (the graph view supplies them); with anything
      // else the curve has no positive class to draw.
      const values = c.rocTruthValues ?? [];
      if (values.length !== 2) return null;
      const effective =
        options.rocPositive !== undefined && values.includes(options.rocPositive)
          ? options.rocPositive
          : defaultPositive(values);
      return (
        <Choice
          label="Positive class"
          value={effective}
          onChange={(rocPositive) => set({ rocPositive })}
          items={values.map((v) => ({ value: v, label: v }))}
          help="The outcome value counted as positive (diseased). The largest value is the default, as in the ROC analysis."
        />
      );
    }
    case "survival":
      // A Survival table holds event codes; survivor counts are an XY table's.
      // On a Multiple Variables table the curves come from a Cox analysis
      // (its time/status columns, stratified by its binary covariate); the
      // codes/counts format only applies to XY survival tables.
      if (c.tableType === "multiple") {
        const sources = c.analyses.filter((a) => a.analysisType === "cox-proportional-hazards");
        if (!sources.length) {
          return (
            <NoAnalysis test="cox-proportional-hazards" onNewAnalysis={c.onNewAnalysis}>
              Stratify the survival curves by a Cox proportional-hazards regression of this table.
            </NoAnalysis>
          );
        }
        return <CoxControls analyses={sources} options={options} set={set} />;
      }
      return (
        c.tableType === "xy" && (
          <Choice
            label="Data format"
            value={options.survivalMode}
            onChange={(survivalMode) => set({ survivalMode })}
            items={[
              { value: "codes", label: "Event codes" },
              { value: "counts", label: "Survivor counts" },
            ]}
          />
        )
      );
    case "competing-risks-cif": {
      // Time, status (0 censored, 1/2/… causes) and an optional grouping
      // variable — the picks the deriver builds the curves from.
      const time = options.crTimeVariable ?? c.numericNames[0];
      return (
        <>
          <ColumnSelectRow
            label="Time variable"
            value={time}
            names={c.numericNames}
            onChange={(crTimeVariable) => set({ crTimeVariable })}
          />
          <ColumnSelectRow
            label="Status variable"
            value={options.crStatusVariable ?? c.numericNames.find((n) => n !== time)}
            names={c.numericNames}
            onChange={(crStatusVariable) => set({ crStatusVariable })}
          />
          <ColumnSelectRow
            label="Group variable"
            value={options.crGroupVariable}
            names={c.allNames}
            allowNone
            onChange={(crGroupVariable) => set({ crGroupVariable: crGroupVariable || undefined })}
          />
        </>
      );
    }
    case "xy-scatter":
    case "xy-spikes":
    case "xy-bar-scatter":
      if (c.tableType === "multiple") return <VariablePair numericNames={c.numericNames} options={options} set={set} />;
      return (
        c.replicates && (
          <>
            <Choice
              label="Plot"
              value={options.xyReplicates}
              onChange={(xyReplicates) => set({ xyReplicates })}
              items={[
                { value: "mean", label: "Center and error" },
                { value: "each", label: "Each replicate" },
              ]}
            />
            {options.xyReplicates === "mean" && (
              <>
                {center}
                {error}
              </>
            )}
          </>
        )
      );
    case "bubble-plot":
      return (
        <BubbleData numericNames={c.numericNames} allNames={c.allNames} options={options} set={set} />
      );
    case "xy-bar":
    case "xy-area":
      return (
        c.replicates && (
          <>
            {center}
            {error}
          </>
        )
      );
    case "mv-strip-plot":
    case "mv-summary-symbol":
    case "mv-bar-strip":
    case "mv-before-after-bar-strip":
    case "mv-bar-chart":
      // The MV error-bar kinds reuse the column builders (individual /
      // mean-error / before-after bar-and-strip), so they take the same
      // center and error choices — the box and violin MV kinds draw no
      // center or error bars and keep the default (no controls).
      return (
        <>
          {center}
          {error}
          {geoNote}
        </>
      );
    case "volcano":
      return (
        <>
          {c.volcanoGroups ? (
            <GroupedVolcanoData groups={c.volcanoGroups} leftOut={c.volcanoLeftOut} options={options} set={set} />
          ) : (
            <FlatVolcanoData
              belowZero={c.volcanoBelowZero}
              numericNames={c.numericNames}
              allNames={c.allNames}
              xy={c.tableType === "xy"}
              options={options}
              set={set}
            />
          )}
          <FindGenes find={c.onFindGenes} />
        </>
      );
    default:
      return null;
  }
}

/** A scatter of a Multiple Variables table plots one variable against another. */
function VariablePair({
  numericNames,
  options,
  set,
}: {
  numericNames: string[];
  options: GraphOptions;
  set: SetOptions;
}) {
  const x = options.xVariable ?? numericNames[0];
  // The Y the graph plots: a stored Y naming X itself is substituted by
  // the builder, so the control shows (and offers) that effective Y,
  // never the unplottable same-variable choice.
  const y =
    options.yVariable && options.yVariable !== x
      ? options.yVariable
      : numericNames.find((n) => n !== x);
  return (
    <>
      <ColumnSelectRow label="X variable" value={x} names={numericNames} onChange={(xVariable) => set({ xVariable })} />
      <ColumnSelectRow
        label="Y variable"
        value={y}
        names={numericNames.filter((n) => n !== x)}
        onChange={(yVariable) => set({ yVariable })}
      />
    </>
  );
}

/** A bubble plot of a Multiple Variables table: X and Y set the location, a third
 *  variable the symbol's size, a fourth (any column, or none) its color. */
function BubbleData({
  numericNames,
  allNames,
  options,
  set,
}: {
  numericNames: string[];
  allNames: string[];
  options: GraphOptions;
  set: SetOptions;
}) {
  const x = options.xVariable ?? numericNames[0];
  const y =
    options.yVariable && options.yVariable !== x
      ? options.yVariable
      : numericNames.find((n) => n !== x);
  return (
    <>
      <ColumnSelectRow label="X variable" value={x} names={numericNames} onChange={(xVariable) => set({ xVariable })} />
      <ColumnSelectRow
        label="Y variable"
        value={y}
        names={numericNames.filter((n) => n !== x)}
        onChange={(yVariable) => set({ yVariable })}
      />
      <ColumnSelectRow
        label="Size variable"
        value={options.bubbleSizeVariable ?? numericNames.find((n) => n !== x && n !== y)}
        names={numericNames}
        onChange={(bubbleSizeVariable) => set({ bubbleSizeVariable })}
      />
      <ColumnSelectRow
        label="Color variable"
        value={options.bubbleColorVariable}
        names={allNames}
        allowNone
        onChange={(bubbleColorVariable) => set({ bubbleColorVariable })}
      />
      <Stepper
        label="Max bubble size"
        value={options.bubbleMaxSize}
        {...GRAPH_LIMITS.bubbleMaxSize}
        step={2}
        onChange={(bubbleMaxSize) => set({ bubbleMaxSize })}
      />
    </>
  );
}

/** A volcano of a Multiple Variables or XY table plots the columns the user already has:
 *  X = effect size (log2 fold change), Y = a P value, adjusted P or FDR. On an XY table
 *  X is its X column and the row titles name the genes, so only Y is chosen. */
function FlatVolcanoData({
  belowZero,
  numericNames,
  allNames,
  xy,
  options,
  set,
}: {
  belowZero: number;
  numericNames: string[];
  allNames: string[];
  xy: boolean;
  options: GraphOptions;
  set: SetOptions;
}) {
  const ys = xy ? allNames.slice(1) : numericNames;
  // What the graph plots until a column is chosen (an XY table's X is its X column).
  const named = (names: string[]) => names.map((name) => ({ name }));
  const { x, y } = volcanoAxes(
    named(numericNames),
    named(allNames),
    xy ? { ...options, volcanoX: allNames[0] } : options,
  );
  return (
    <>
      {!xy && (
        <ColumnSelectRow
          label="X — effect size"
          value={x?.name}
          names={numericNames}
          onChange={(volcanoX) => set({ volcanoX })}
        />
      )}
      <ColumnSelectRow label="Y — significance" value={y?.name} names={ys} onChange={(volcanoY) => set({ volcanoY })} />
      <Choice
        label="Y values"
        value={options.volcanoYIsPValue ? "p" : "log"}
        onChange={(held) => set({ volcanoYIsPValue: held === "p" })}
        items={[
          { value: "p", label: "P values" },
          { value: "log", label: "−log10" },
        ]}
      />
      {options.volcanoYIsPValue && belowZero > 0 && (
        <p className="text-small text-secondary">
          {belowZero} {belowZero === 1 ? "row has a P value" : "rows have a P value"} under 0, which can't be drawn.
        </p>
      )}
      {!xy && (
        <ColumnSelectRow
          label="Gene labels from"
          value={options.volcanoLabel}
          names={allNames}
          allowNone
          onChange={(volcanoLabel) => set({ volcanoLabel })}
        />
      )}
    </>
  );
}

/** A volcano of a grouped table compares two of its groups row by row (Welch t test
 *  and BH FDR, see lib/deg.ts); gene labels are the row titles. */
function GroupedVolcanoData({
  groups,
  leftOut,
  options,
  set,
}: {
  groups: string[];
  leftOut: number;
  options: GraphOptions;
  set: SetOptions;
}) {
  const [groupA, groupB] = volcanoPair(groups, options);
  return (
    <>
      {groups.length < 2 && (
        <p className="text-small text-secondary">This table needs at least two groups to compute a volcano.</p>
      )}
      <ColumnSelectRow
        label="Group A (control)"
        value={groupA}
        names={groups}
        onChange={(volcanoGroupA) => set({ volcanoGroupA })}
      />
      <ColumnSelectRow
        label="Group B (treated)"
        value={groupB}
        names={groups}
        onChange={(volcanoGroupB) => set({ volcanoGroupB })}
      />
      <Choice
        label="X — effect size"
        value={options.volcanoEffect}
        onChange={(volcanoEffect) => set({ volcanoEffect })}
        items={[
          { value: "log2ratio", label: "log2 ratio" },
          { value: "difference", label: "Difference" },
        ]}
      />
      <Choice
        label="Y — significance"
        value={options.volcanoSignificance}
        onChange={(volcanoSignificance) => set({ volcanoSignificance })}
        items={[
          { value: "pvalue", label: "P value" },
          { value: "fdr", label: "FDR" },
        ]}
      />
      {leftOut > 0 && (
        <p className="text-small text-secondary">
          {leftOut} {leftOut === 1 ? "row" : "rows"} left out: fewer than 2 values in a group
          {options.volcanoEffect === "log2ratio" && ", or a mean at or under 0"}.
        </p>
      )}
    </>
  );
}

/** Selects the genes typed (names separated by commas, whole and in any case) when
 *  Return is pressed, and says which names no gene has. */
function FindGenes({ find }: { find: (query: string) => string[] }) {
  const [missing, setMissing] = React.useState<string[]>([]);
  return (
    <>
      <Row label="Find gene">
        <Input
          placeholder="Names, separated by commas"
          onKeyDown={(e) => e.key === "Enter" && setMissing(find(e.currentTarget.value))}
          onChange={() => setMissing([])}
        />
      </Row>
      {missing.length > 0 && <p className="text-small text-secondary">No gene named {missing.join(", ")}.</p>}
    </>
  );
}
