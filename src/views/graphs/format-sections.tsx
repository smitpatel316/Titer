// What the Statistics, Data and Style sections of the Format panel hold for each
// graph (the other sections are the same for every graph, see format-panel.tsx).
// Each returns null when it has nothing for this graph, and the section is left out.
import * as React from "react";
import { Button, Checkbox, Input, Select, cn } from "../../ui/controls";
import { Row, Stepper } from "../../components/inspector";
import type { AnalysisPickerValue, AnalysisType, LinearRegressionParams, NonlinearRegressionParams, DoseResponseSpecialParams } from "../../stats/types";
import { analysisLabel } from "../analyses";
import { toggled } from "../analyses/wizards";
import {
  clamp,
  GRAPH_LIMITS,
  SAME_AS_FILL,
  type GraphOptions,
  type GraphType,
  type ProjectNode,
  type TableType,
} from "../../store/types";
import { isSignificant, pStars } from "../../lib/format";
import type { SummaryFormat } from "../../lib/summary-format";
import { GRAPHS, variablePair } from ".";
import { expandSigPairs, GROUPED_STARS, labelSize, lettersAutoSize, lettersComparisons, lettersFit, lettersMemberCount, ranOn, sigAnalysisIdsOf, sigPairKey, sigPairSelected, starsFit, type SigComparison } from "./significance-overlay";
import { cutoffAsP, cutoffOfP, volcanoAxes, volcanoPair } from "./volcano";
import { paletteOf } from "../../lib/palettes";
import { MAX_BINS } from "../../lib/histogram";
import {
  Choice,
  ColorRow,
  ColumnSelectRow,
  DashRow,
  Group,
  NumRow,
  OutlineRows,
  PercentRow,
  ShapeRow,
  ThicknessRow,
  Toggle,
  type SetOptions,
} from "./panel-controls";

export interface SectionContext {
  graphType: GraphType;
  tableType?: TableType;
  options: GraphOptions;
  set: SetOptions;
  /** The analyses of the graph's table: sources for significance stars and fitted lines. */
  analyses: ProjectNode[];
  /** Every analysis in the project: a grouped-scatter's significance can
   *  come from copy tables, not just its own. */
  allAnalyses?: ProjectNode[];
  /** Each analysis's parent table name, for the multi-source picker. */
  analysisTables?: Record<string, string>;
  /** The chosen analysis's pairs; null while it runs. */
  comparisons: SigComparison[] | null;
  seriesNames: string[];
  /** The data sets it can show or leave out (`choosableSets`). */
  sets: string[];
  /** The tables this graph plots (#48): the primary first, then the
   *  extra sources — with the tables that could still be added, and the
   *  add/remove handlers. Omitted outside the graph view. */
  sourceTables?: { id: string; name: string; primary: boolean }[];
  availableSourceTables?: { id: string; name: string }[];
  onAddSourceTable?: (id: string) => void;
  onRemoveSourceTable?: (id: string) => void;
  /** Volcano on a grouped table: the groups it can compare (Titer computes the DEGs). */
  volcanoGroups?: string[];
  /** FlowJo (seq 450): the samples / parameters / populations the Data
   *  section's flow pickers offer, for a flow graph. Absent otherwise. */
  flow?: {
    /** The project's samples, in outline order. */
    samples: { id: string; name: string }[];
    /** Parameters of the chosen sample. */
    params: string[];
    /** Populations of the chosen sample's gating tree. */
    populations: { id: string; name: string }[];
    /** Whether the chosen sample's events are loaded in the viewer store. */
    loaded: boolean;
  };
  /** Its rows holding values of the two groups compared that gave no gene. */
  volcanoLeftOut: number;
  /** A volcano's P values under 0, which it can't draw. */
  volcanoBelowZero: number;
  /** The values at or under 0 a log axis can't show, on X, on Y, and on the right Y. */
  logLeftOut: { x: number; y: number; y2: number };
  /** Each axis's title as drawn, so Text shows a title given by default. */
  drawnTitles?: Partial<Record<"x" | "y" | "y2", string>>;
  /** Every row holding data is titled by a number: connected lines can stand at them. */
  atValues: boolean;
  /** A histogram's typed bin width makes too many bins (its automatic ones are drawn). */
  binsTooMany: boolean;
  /** An XY table whose data sets hold replicates. */
  replicates: boolean;
  /** The table's sub-column format ("replicates", or the summaries its
   *  sub-columns hold) — only the summary-conditional Data choices read it. */
  summary?: SummaryFormat;
  numericNames: string[];
  allNames: string[];
  /** The chosen regression's failure, when it couldn't be fitted. */
  fitError: string | null;
  /** Starts `test` (its wizard), or with none opens the New Analysis picker; on `sets`
   *  (their wizard question answered) when given. */
  onNewAnalysis: (test?: AnalysisPickerValue, sets?: string[]) => void;
  /** Volcano: selects the genes named (comma-separated); returns the names no gene has. */
  onFindGenes: (query: string) => string[];
}

// The analyses whose results name pairs of columns with a P value.
const SIGNIFICANCE_SOURCES = new Set<AnalysisType | undefined>([
  "compare-two-groups",
  "anova",
  "kruskal-wallis",
  "rm-anova",
  "friedman",
]);

/** A grouped graph's: comparisons between its cells. */
export const GROUPED_SOURCES = new Set<AnalysisType | undefined>(["two-way-anova", "multiple-t-tests"]);

const CENTER_ITEMS = [
  { value: "mean" as const, label: "Mean" },
  { value: "median" as const, label: "Median" },
  { value: "geomean" as const, label: "Geometric mean" },
];
// The graphs that draw a center with error bars; Individual values and Interleaved
// scatter draw it as a short line, styled with them.
const WITH_ERROR_BARS = new Set<GraphType>([
  "individual",
  "mean-error",
  "grouped-bars",
  "grouped-hbars",
  "grouped-scatter",
  "grouped-lines",
]);
const WITH_CENTER_LINE = new Set<GraphType>(["individual", "grouped-scatter"]);

const ERROR_ITEMS = [
  { value: "none" as const, label: "None" },
  { value: "sd" as const, label: "SD" },
  { value: "sem" as const, label: "SEM" },
  { value: "ci" as const, label: "95% CI" },
  { value: "range" as const, label: "Range" },
  { value: "iqr" as const, label: "Interquartile range" },
  { value: "geosd" as const, label: "Geometric SD" },
  { value: "geoci" as const, label: "Geometric 95% CI" },
];

// ── Statistics: what's computed and drawn on the graph ──────────────────

export function statisticsControls(c: SectionContext): React.ReactNode {
  const { graphType, options, set } = c;
  if (graphType === "monte-carlo-histogram") {
    const sources = c.analyses.filter((a) => a.analysisType === "monte-carlo");
    if (!sources.length) {
      return (
        <NoAnalysis test="monte-carlo" onNewAnalysis={c.onNewAnalysis}>
          Draw the simulated distribution of a Monte Carlo simulation of this table.
        </NoAnalysis>
      );
    }
    return <MonteCarloControls analyses={sources} options={options} set={set} />;
  }
  // Before the column-family catch-all below: estimation-plot's family is
  // "column", so this branch would be unreachable after it.
  if (graphType === "estimation-plot") {
    const sources = c.analyses.filter((a) => a.analysisType === "compare-two-groups");
    if (!sources.length) {
      return (
        <NoAnalysis test="compare-two-groups" onNewAnalysis={c.onNewAnalysis}>
          Draw the difference between means with its 95% CI from a Compare two groups analysis of this table.
        </NoAnalysis>
      );
    }
    return <TtestControls analyses={sources} options={options} set={set} />;
  }
  const grouped = GROUPED_STARS.has(graphType);
  if (GRAPHS[graphType].family === "column" || grouped) {
    // Its stars come from an analysis of exactly the data sets it shows (`starsFit`): one of
    // more data sets has P values corrected for comparisons the graph doesn't show.
    const shown = options.sets?.filter((n) => c.sets.includes(n)) ?? c.sets;
    const fits = (a: ProjectNode) => starsFit(a, c.sets, shown);
    const sources = c.analyses.filter((a) => (grouped ? GROUPED_SOURCES : SIGNIFICANCE_SOURCES).has(a.analysisType));
    const fitting = sources.filter(fits);
    const chosen = sources.find((a) => a.id === options.sigAnalysisId);
    const partial = shown.length < c.sets.length;
    const newAnalysis = () => c.onNewAnalysis(undefined, shown);
    // A grouped-scatter's significance can come from several analyses — its
    // multiple t tests, one per copy table — so it picks them, not one.
    if (graphType === "grouped-scatter")
      return (
        <MultiSignificanceControls
          all={c.allAnalyses ?? c.analyses}
          tables={c.analysisTables ?? {}}
          comparisons={c.comparisons}
          options={options}
          set={set}
          shown={shown}
          sets={c.sets}
          onNewAnalysis={newAnalysis}
        />
      );
    if (!fitting.length && !chosen) {
      return (
        <NoAnalysis onNewAnalysis={newAnalysis}>
          {partial
            ? `Show significance stars from an analysis of the data sets this graph shows (${listOf(shown)}).`
            : grouped
              ? "Show significance stars from a two-way ANOVA of this table with multiple comparisons, or from multiple t tests."
              : "Show significance stars from a test of two groups of this table, or of more groups with multiple comparisons."}
        </NoAnalysis>
      );
    }
    if (chosen && !fits(chosen)) {
      return (
        <>
          <AnalysisRow
            analyses={[chosen, ...fitting]}
            value={chosen.id}
            onChange={(sigAnalysisId) => set({ sigAnalysisId, sigPairs: [] })}
          />
          <NoAnalysis onNewAnalysis={newAnalysis}>
            This analysis ran on {listOf(ranOn(chosen, c.sets))}, not on the data sets this graph shows ({listOf(shown)}
            ): its stars aren't drawn. Choose an analysis of these data sets, or make one.
          </NoAnalysis>
        </>
      );
    }
    return <SignificanceControls analyses={fitting} comparisons={c.comparisons} options={options} set={set} />;
  }
  if (graphType === "xy-scatter" && c.tableType === "xy") {
    // A linear regression, a Deming regression, or a nonlinear one of one data set (not two curves compared).
    const regSources = c.analyses.filter((a) => a.analysisType === "linear-regression");
    const demingSources = c.analyses.filter((a) => a.analysisType === "deming-regression");
    const nonlinearSources = c.analyses.filter(
      (a) =>
        a.analysisType === "nonlinear-regression" &&
        (a.analysisParams as NonlinearRegressionParams | undefined)?.compareWith === undefined,
    );
    const logisticSources = c.analyses.filter((a) => a.analysisType === "simple-logistic-regression");
    if (!regSources.length && !demingSources.length && !nonlinearSources.length && !logisticSources.length) {
      return (
        <NoAnalysis onNewAnalysis={c.onNewAnalysis}>
          Draw the fitted line or curve of a linear, Deming, nonlinear or logistic regression of this table.
        </NoAnalysis>
      );
    }
    return (
      <>
        {regSources.length ? (
          <Group title="Linear regression">
            <RegressionControls analyses={regSources} options={options} set={set} />
          </Group>
        ) : (
          <NoAnalysis test="linear-regression" onNewAnalysis={c.onNewAnalysis}>
            Draw the fitted line of a linear regression of this table.
          </NoAnalysis>
        )}
        {demingSources.length ? (
          <Group title="Deming regression">
            <DemingControls analyses={demingSources} options={options} set={set} />
          </Group>
        ) : (
          <NoAnalysis test="deming-regression" onNewAnalysis={c.onNewAnalysis}>
            Draw the Deming and OLS lines of a Deming regression of this table.
          </NoAnalysis>
        )}
        {nonlinearSources.length ? (
          <Group title="Nonlinear regression">
            <RegressionControls analyses={nonlinearSources} options={options} set={set} />
            {c.fitError && <p className="text-small text-secondary">{c.fitError}</p>}
          </Group>
        ) : null}
        {logisticSources.length ? (
          <Group title="Logistic regression">
            <RegressionControls analyses={logisticSources} options={options} set={set} />
          </Group>
        ) : null}
      </>
    );
  }
  if (graphType === "smooth-curve") {
    const sources = c.analyses.filter((a) => a.analysisType === "spline-lowess");
    if (!sources.length) {
      return (
        <NoAnalysis test="spline-lowess" onNewAnalysis={c.onNewAnalysis}>
          Draw the smooth curve of a Spline and Lowess analysis of this table.
        </NoAnalysis>
      );
    }
    return <SmoothControls analyses={sources} options={options} set={set} />;
  }
  if (graphType === "forest-plot") {
    const sources = c.analyses.filter((a) => a.analysisType === "cox-proportional-hazards");
    if (!sources.length) {
      return (
        <NoAnalysis test="cox-proportional-hazards" onNewAnalysis={c.onNewAnalysis}>
          Draw the hazard ratios of a Cox proportional-hazards regression of this table.
        </NoAnalysis>
      );
    }
    return <CoxControls analyses={sources} options={options} set={set} />;
  }
  if (graphType === "observed-fitted") {
    const sources = c.analyses.filter((a) => a.analysisType === "poisson-regression");
    if (!sources.length) {
      return (
        <NoAnalysis test="poisson-regression" onNewAnalysis={c.onNewAnalysis}>
          Plot the observed counts against the fitted counts of a Poisson regression of this table.
        </NoAnalysis>
      );
    }
    return <PoissonControls analyses={sources} options={options} set={set} />;
  }
  if (graphType === "covariance-heatmap") {
    const sources = c.analyses.filter((a) => a.analysisType === "multiple-regression");
    if (!sources.length) {
      return (
        <NoAnalysis test="multiple-regression" onNewAnalysis={c.onNewAnalysis}>
          Draw the coefficients' covariance matrix of a Multiple regression of this table as a heatmap.
        </NoAnalysis>
      );
    }
    return <MlrControls analyses={sources} options={options} set={set} />;
  }
  if (graphType === "scree-plot" || graphType === "pca-biplot") {
    const sources = c.analyses.filter((a) => a.analysisType === "principal-component-analysis");
    if (!sources.length) {
      return (
        <NoAnalysis test="principal-component-analysis" onNewAnalysis={c.onNewAnalysis}>
          Draw the components of a Principal component analysis of this table.
        </NoAnalysis>
      );
    }
    return <PcaControls analyses={sources} options={options} set={set} components={graphType === "pca-biplot"} />;
  }
  if (graphType === "kmeans-scatter") {
    const sources = c.analyses.filter((a) => a.analysisType === "k-means");
    if (!sources.length) {
      return (
        <NoAnalysis test="k-means" onNewAnalysis={c.onNewAnalysis}>
          Plot the rows of a K-means clustering of this table, coloured by cluster, with the centres marked.
        </NoAnalysis>
      );
    }
    return <KmeansControls analyses={sources} options={options} set={set} />;
  }
  if (
    graphType === "dendrogram" ||
    graphType === "elbow-plot" ||
    graphType === "silhouette-plot" ||
    graphType === "gap-plot"
  ) {
    const sources = c.analyses.filter((a) => a.analysisType === "hierarchical-clustering");
    if (!sources.length) {
      return (
        <NoAnalysis test="hierarchical-clustering" onNewAnalysis={c.onNewAnalysis}>
          {graphType === "dendrogram"
            ? "Draw the merge tree of a Hierarchical clustering of this table, cut into its clusters."
            : graphType === "elbow-plot"
              ? "Draw within-cluster sum of squares against k from a Hierarchical clustering of this table."
              : graphType === "silhouette-plot"
                ? "Draw average silhouette width against k from a Hierarchical clustering of this table."
                : "Draw the Gap statistic against k from a Hierarchical clustering of this table."}
        </NoAnalysis>
      );
    }
    return <HclustControls analyses={sources} options={options} set={set} />;
  }
  if (graphType === "schild-plot") {
    // The plot draws from a sibling Gaddum/Schild analysis — nothing to
    // configure on the graph itself; without one, offer to start it.
    const sources = c.analyses.filter(
      (a) =>
        a.analysisType === "dose-response-special" &&
        ((a.analysisParams as DoseResponseSpecialParams | undefined)?.model === "schild" ||
          (a.analysisParams as DoseResponseSpecialParams | undefined)?.model === "schild-slope-1"),
    );
    if (!sources.length) {
      return (
        <NoAnalysis test="dose-response-special" onNewAnalysis={c.onNewAnalysis}>
          Draw log(DR − 1) against log[B] from a Gaddum/Schild analysis of this table.
        </NoAnalysis>
      );
    }
    return null;
  }
  if (graphType === "xy-scatter" && c.tableType === "multiple") {
    // The linear regressions of the two variables plotted, X and Y as on the graph.
    const [x, y] = variablePair(
      c.numericNames.map((name) => ({ name })),
      options,
    );
    const sources = c.analyses.filter((a) => {
      const p = a.analysisParams as LinearRegressionParams | undefined;
      return a.analysisType === "linear-regression" && p?.x !== undefined && p.x === x?.name && p.y === y?.name;
    });
    if (!sources.length) {
      return (
        <NoAnalysis test="linear-regression" onNewAnalysis={c.onNewAnalysis}>
          Draw the fitted line of a linear regression of these two variables.
        </NoAnalysis>
      );
    }
    return <RegressionControls analyses={sources} options={options} set={set} />;
  }
  if (graphType === "volcano") {
    // Cutoffs are typed in the columns' own units: the effect on X's scale; the
    // significance as a P value (0.05) when Y holds P values, as −log10 (1.3) when it
    // holds that. Kept on the plotted scale, so the line stays put either way.
    const asP = Boolean(c.volcanoGroups) || options.volcanoYIsPValue;
    return (
      <>
        <div className="grid grid-cols-2 gap-2">
          <NumRow
            label="X cutoff"
            value={options.volcanoFcThreshold}
            onChange={(v) => set({ volcanoFcThreshold: Math.abs(v ?? 0) })}
          />
          <NumRow
            label="Y cutoff"
            value={asP ? cutoffAsP(options.volcanoPThreshold) : options.volcanoPThreshold}
            onChange={(v) => {
              if (v === undefined || v < 0 || (asP && (v === 0 || v > 1))) return; // no such P value
              set({ volcanoPThreshold: asP ? cutoffOfP(v) : v });
            }}
          />
        </div>
        <Toggle
          label="Show threshold lines"
          checked={options.volcanoShowThresholds}
          onChange={(volcanoShowThresholds) => set({ volcanoShowThresholds })}
        />
      </>
    );
  }
  return null;
}

/** Names in a sentence: “A”, “B” and “C”. */
const listOf = (names: string[]) => {
  const quoted = names.map((n) => `“${n}”`);
  return quoted.length > 1 ? `${quoted.slice(0, -1).join(", ")} and ${quoted.at(-1)}` : (quoted[0] ?? "");
};

/** A graph whose statistics come from an analysis the table doesn't have yet: `test`
 *  when only one can give them, else any from the picker. */
function NoAnalysis({
  test,
  onNewAnalysis,
  children,
}: {
  test?: AnalysisPickerValue;
  onNewAnalysis: (test?: AnalysisPickerValue) => void;
  children: React.ReactNode;
}) {
  return (
    <>
      <p className="text-small text-secondary">{children}</p>
      <Button className="self-start" onClick={() => onNewAnalysis(test)}>
        New {test ? analysisLabel(test) : "Analysis"}…
      </Button>
    </>
  );
}

/** The analysis of the table whose result the graph draws, or none. */
function AnalysisRow({
  analyses,
  value,
  onChange,
}: {
  analyses: ProjectNode[];
  value: string | undefined;
  onChange: (id: string | undefined) => void;
}) {
  return (
    <Row label="Analysis">
      <Select
        value={value ?? ""}
        onChange={(v) => onChange(v || undefined)}
        placeholder="None"
        options={analyses.map((a) => ({ value: a.id, label: a.name }))}
      />
    </Row>
  );
}

/** Pick a Cox proportional-hazards regression: the forest plot draws its
 *  hazard ratios, and a survival curve on a Multiple Variables table
 *  stratifies by its binary covariate. */
function CoxControls({ analyses, options, set }: { analyses: ProjectNode[]; options: GraphOptions; set: SetOptions }) {
  return (
    <AnalysisRow
      analyses={analyses}
      value={options.coxAnalysisId}
      onChange={(coxAnalysisId) => set({ coxAnalysisId })}
    />
  );
}

/** Pick a Compare two groups analysis: the estimation plot draws its
 *  difference between means (or mean of the paired differences) with its
 *  95% CI as the third dataset. */
function TtestControls({
  analyses,
  options,
  set,
}: {
  analyses: ProjectNode[];
  options: GraphOptions;
  set: SetOptions;
}) {
  return (
    <AnalysisRow
      analyses={analyses}
      value={options.ttestAnalysisId}
      onChange={(ttestAnalysisId) => set({ ttestAnalysisId })}
    />
  );
}

/** Pick a Poisson regression: the observed-vs-fitted graph draws its fitted
 *  counts against the observed ones. */
function PoissonControls({
  analyses,
  options,
  set,
}: {
  analyses: ProjectNode[];
  options: GraphOptions;
  set: SetOptions;
}) {
  return (
    <AnalysisRow
      analyses={analyses}
      value={options.poissonAnalysisId}
      onChange={(poissonAnalysisId) => set({ poissonAnalysisId })}
    />
  );
}

/** Pick a Multiple linear regression: the covariance heatmap draws its
 *  coefficients' covariance matrix. */
function MlrControls({
  analyses,
  options,
  set,
}: {
  analyses: ProjectNode[];
  options: GraphOptions;
  set: SetOptions;
}) {
  return (
    <AnalysisRow
      analyses={analyses}
      value={options.mlrAnalysisId}
      onChange={(mlrAnalysisId) => set({ mlrAnalysisId })}
    />
  );
}

/** Pick a Monte Carlo simulation: the histogram draws its simulated-statistic
 *  distribution, with the observed value marked. */
function MonteCarloControls({
  analyses,
  options,
  set,
}: {
  analyses: ProjectNode[];
  options: GraphOptions;
  set: SetOptions;
}) {
  return (
    <AnalysisRow
      analyses={analyses}
      value={options.monteCarloAnalysisId}
      onChange={(monteCarloAnalysisId) => set({ monteCarloAnalysisId })}
    />
  );
}

/** Pick a K-means clustering: the cluster scatter draws its assignments and centres. */
function KmeansControls({
  analyses,
  options,
  set,
}: {
  analyses: ProjectNode[];
  options: GraphOptions;
  set: SetOptions;
}) {
  return (
    <AnalysisRow
      analyses={analyses}
      value={options.kmeansAnalysisId}
      onChange={(kmeansAnalysisId) => set({ kmeansAnalysisId })}
    />
  );
}

/** Pick a Hierarchical clustering: the dendrogram draws its tree, the
 *  choosing-k plots its diagnostics. */
function HclustControls({
  analyses,
  options,
  set,
}: {
  analyses: ProjectNode[];
  options: GraphOptions;
  set: SetOptions;
}) {
  return (
    <AnalysisRow
      analyses={analyses}
      value={options.hclustAnalysisId}
      onChange={(hclustAnalysisId) => set({ hclustAnalysisId })}
    />
  );
}

/** Pick a Principal component analysis: the scree plot draws its variance
 *  explained, the biplot its scores and loadings — and the biplot also picks
 *  which two components to plot (PC1 vs PC2 by default). */
function PcaControls({
  analyses,
  options,
  set,
  components,
}: {
  analyses: ProjectNode[];
  options: GraphOptions;
  set: SetOptions;
  components: boolean;
}) {
  return (
    <>
      <AnalysisRow
        analyses={analyses}
        value={options.pcaAnalysisId}
        onChange={(pcaAnalysisId) => set({ pcaAnalysisId })}
      />
      {components && (
        <>
          <Stepper
            label="X component"
            value={options.pcaX}
            {...GRAPH_LIMITS.pcaX}
            step={1}
            onChange={(pcaX) => set({ pcaX })}
          />
          <Stepper
            label="Y component"
            value={options.pcaY}
            {...GRAPH_LIMITS.pcaY}
            step={1}
            onChange={(pcaY) => set({ pcaY })}
          />
        </>
      )}
    </>
  );
}

/** The Compact Letter Display format controls (Prism's Format CLD dialog):
 *  where the letters sit, their direction, their identifiers, and their
 *  font — shared by the single- and multi-analysis significance controls.
 *  Outside the graph only allows stacked letters (Prism's rule), so the
 *  direction choice gives way to a note there. */
export function LettersFormatControls({ options, set }: { options: GraphOptions; set: SetOptions }) {
  const outside = options.lettersLocation === "outside";
  const color = /^#[0-9a-fA-F]{6}$/.test(options.lettersColor ?? "") ? options.lettersColor! : "#111827";
  return (
    <>
      <Choice
        label="Location"
        value={options.lettersLocation}
        onChange={(lettersLocation) => set({ lettersLocation })}
        items={[
          { value: "above", label: "Above the data" },
          { value: "outside", label: "Outside the graph" },
        ]}
      />
      {outside ? (
        <p className="text-small text-secondary">Outside the graph, the letters stack in one row per letter.</p>
      ) : (
        <Choice
          label="Direction"
          value={options.lettersDirection}
          onChange={(lettersDirection) => set({ lettersDirection })}
          items={[
            { value: "auto", label: "Automatic" },
            { value: "horizontal", label: "Horizontal" },
            { value: "vertical-up", label: "Vertical (up)" },
            { value: "vertical-down", label: "Vertical (down)" },
            { value: "stacked", label: "Stacked" },
          ]}
        />
      )}
      <Choice
        label="Labels"
        value={options.lettersIdentifier}
        onChange={(lettersIdentifier) => set({ lettersIdentifier })}
        items={[
          { value: "upper", label: "Upper case" },
          { value: "lower", label: "Lower case" },
          { value: "numbers", label: "Numbers" },
        ]}
      />
      <Choice
        label="Font"
        value={options.lettersFont}
        onChange={(lettersFont) => set({ lettersFont })}
        wrap
        items={[
          { value: "default", label: "Default" },
          { value: "arial", label: "Arial" },
          { value: "helvetica", label: "Helvetica" },
          { value: "times", label: "Times" },
          { value: "georgia", label: "Georgia" },
          { value: "courier", label: "Courier" },
          { value: "verdana", label: "Verdana" },
        ]}
      />
      <Toggle
        label="Automatically determine the font size"
        checked={options.lettersFontAuto}
        onChange={(lettersFontAuto) => set({ lettersFontAuto })}
      />
      {options.lettersFontAuto ? null : (
        <Stepper label="Font size (px)" value={options.lettersSize} min={6} max={36} step={1} onChange={(lettersSize) => set({ lettersSize })} />
      )}
      <Row label="Font color">
        <input
          type="color"
          aria-label="Letters color"
          value={color}
          onChange={(e) => set({ lettersColor: e.target.value })}
          className="size-6 cursor-pointer appearance-none rounded-full bg-transparent p-0 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-edge [&::-webkit-color-swatch-wrapper]:p-0"
        />
      </Row>
    </>
  );
}

/** Pick several analyses, then which of each one's pairwise comparisons get a bracket —
 *  a grouped-scatter's multiple t tests, one per copy table. An analysis of another
 *  table is listed with its table's name; one that ran on other data sets than the
 *  graph shows can't annotate it. A comparison's tick is scoped to its analysis, so
 *  the same row from two copy tables is ticked apart. */
function MultiSignificanceControls({
  all,
  tables,
  comparisons,
  options,
  set,
  shown,
  sets,
  onNewAnalysis,
}: {
  all: ProjectNode[];
  tables: Record<string, string>;
  comparisons: SigComparison[] | null;
  options: GraphOptions;
  set: SetOptions;
  shown: string[];
  sets: string[];
  onNewAnalysis: () => void;
}) {
  const ids = sigAnalysisIdsOf(options);
  const fits = (a: ProjectNode) => starsFit(a, sets, shown);
  const sources = all.filter((a) => GROUPED_SOURCES.has(a.analysisType));
  const fitting = sources.filter(fits);
  // Chosen from every analysis, not just this kind's: a legacy single source
  // of another kind keeps drawing (graph-view merges it), and stays ticked here.
  const chosen = ids.map((id) => all.find((a) => a.id === id)).filter((a): a is ProjectNode => !!a);
  const listed = [...fitting, ...chosen.filter((a) => !fitting.includes(a))];
  const unfit = chosen.filter((a) => !fits(a));
  const partial = shown.length < sets.length;
  const toggleAnalysis = (id: string, on: boolean) => {
    const next = on ? [...new Set([...ids, id])] : ids.filter((x) => x !== id);
    set({
      sigAnalysisIds: next,
      sigAnalysisId: next[0],
      // Unchecking drops its pairs (a scoped key matches nothing left);
      // checking keeps the others' ticks.
      sigPairs: on
        ? options.sigPairs ?? []
        : (options.sigPairs ?? []).filter((k) => !k.startsWith(`${id}\u0001`)),
    });
  };
  if (!fitting.length && !chosen.length) {
    return (
      <NoAnalysis onNewAnalysis={onNewAnalysis}>
        {partial
          ? `Show significance brackets from multiple t tests of the data sets this graph shows (${listOf(shown)}), one per copy table.`
          : "Show significance brackets from multiple t tests — one per copy table — or a two-way ANOVA of this table with multiple comparisons."}
      </NoAnalysis>
    );
  }
  const selected = options.sigPairs ?? [];
  const togglePair = (c: SigComparison, on: boolean) => {
    const key = sigPairKey(c);
    set({ sigPairs: on ? [...selected, key] : selected.filter((k) => k !== key && k !== c.key) });
  };
  const lettered = comparisons === null ? [] : lettersComparisons(comparisons);
  return (
    <>
      <Row label="Analyses">
        <div className="flex flex-col gap-1.5">
          {listed.map((a) => (
            <label key={a.id} className="flex items-center gap-2">
              <Checkbox checked={ids.includes(a.id)} onChange={(checked) => toggleAnalysis(a.id, checked)} />
              <span className="flex-1 truncate text-small">
                {a.name}
                {tables[a.id] ? ` — ${tables[a.id]}` : ""}
              </span>
            </label>
          ))}
        </div>
      </Row>
      {unfit.length ? (
        <p className="text-small text-secondary">
          {unfit
            .map(
              (a) =>
                `“${a.name}” ran on ${listOf(ranOn(a, sets))}, not on the data sets this graph shows (${listOf(shown)}): its brackets aren't drawn.`,
            )
            .join(" ")}
        </p>
      ) : null}

      {ids.length ? (
        <>
          <Choice
            label="Show"
            value={options.sigDisplay}
            onChange={(sigDisplay) => set({ sigDisplay })}
            items={[
              { value: "stars", label: "Stars" },
              { value: "pvalue", label: "P value" },
              { value: "letters", label: "Letters" },
            ]}
          />
          {options.sigDisplay !== "letters" && (
            <Toggle label="Bracket ends" checked={options.sigEnds ?? true} onChange={(sigEnds) => set({ sigEnds })} />
          )}
          <Stepper
            label="Label size (px)"
            help="The size of the stars, P values or letters."
            value={
              options.sigSize ??
              (options.sigDisplay === "letters"
                ? options.lettersFontAuto
                  ? lettersAutoSize(lettersMemberCount(lettered))
                  : (options.lettersSize ?? 14)
                : labelSize(options.fontSize, options.sigDisplay === "stars"))
            }
            {...GRAPH_LIMITS.sigSize}
            step={1}
            onChange={(sigSize) => set({ sigSize })}
          />
          <Stepper
            label="Label gap (px)"
            help="How far the stars, P values or letters stand above their bracket (or their group); below 0, closer."
            value={options.sigGap ?? 0}
            {...GRAPH_LIMITS.sigGap}
            step={1}
            onChange={(sigGap) => set({ sigGap })}
          />
          {comparisons === null ? (
            <p className="text-small text-secondary">Running the analyses…</p>
          ) : options.sigDisplay === "letters" ? (
            <>
              <p className="text-small text-secondary">
                {lettersFit(lettered)
                  ? "Groups that share a letter don't differ significantly (P ≥ 0.05); “a” goes to the highest."
                  : "Letters need every pair compared (Tukey's test, say): this analysis compares only some pairs."}
                {chosen.length > 1 ? " Letters come from the first analysis only." : ""}
              </p>
              <LettersFormatControls options={options} set={set} />
            </>
          ) : (
            chosen.map((a) => {
              const pairs = comparisons.filter((c) => c.analysisId === a.id);
              if (!pairs.length) return null;
              return (
                <Row key={a.id} label={`${a.name}${tables[a.id] ? ` — ${tables[a.id]}` : ""}`}>
                  <div className="flex flex-col gap-1.5">
                    {pairs.map((c) => (
                      <label key={sigPairKey(c)} className="flex items-center gap-2">
                        <Checkbox checked={sigPairSelected(selected, c)} onChange={(checked) => togglePair(c, checked)} />
                        <span className="flex-1 truncate text-small">
                          {c.group2 ? `${c.group1} vs. ${c.group2}` : c.group1}
                        </span>
                        <span
                          className={cn(
                            "text-small tabular-nums",
                            isSignificant(c.p) ? "text-support-green" : "text-secondary",
                          )}
                        >
                          {pStars(c.p)}
                        </span>
                      </label>
                    ))}
                  </div>
                </Row>
              );
            })
          )}
          {comparisons !== null && !comparisons.length && options.sigDisplay !== "letters" ? (
            <p className="text-small text-secondary">
              These analyses have no pairwise comparisons. Use multiple t tests, or a test of more groups with multiple
              comparisons.
            </p>
          ) : null}
        </>
      ) : null}
    </>
  );
}

/** Pick an analysis, then which of its pairwise comparisons get a bracket. */
function SignificanceControls({
  analyses,
  comparisons,
  options,
  set,
}: {
  analyses: ProjectNode[];
  comparisons: SigComparison[] | null;
  options: GraphOptions;
  set: SetOptions;
}) {
  const selected = options.sigPairs ?? [];
  const togglePair = (key: string, on: boolean) => {
    // A group-pair spelling can't lose one row: expand it to per-row keys
    // first, then add or drop this row's key.
    const expanded = expandSigPairs(comparisons ?? [], selected);
    set({ sigPairs: on ? [...expanded, key] : expanded.filter((k) => k !== key) });
  };

  return (
    <>
      <AnalysisRow
        analyses={analyses}
        value={options.sigAnalysisId}
        onChange={(sigAnalysisId) => set({ sigAnalysisId, sigPairs: [] })}
      />

      {options.sigAnalysisId ? (
        <>
          <Choice
            label="Show"
            value={options.sigDisplay}
            onChange={(sigDisplay) => set({ sigDisplay })}
            items={[
              { value: "stars", label: "Stars" },
              { value: "pvalue", label: "P value" },
              { value: "pvalue-eq", label: "P value (p=)" },
              { value: "letters", label: "Letters" },
            ]}
          />
          {options.sigDisplay !== "letters" && (
            <Toggle label="Bracket ends" checked={options.sigEnds ?? true} onChange={(sigEnds) => set({ sigEnds })} />
          )}
          <Stepper
            label="Label size (px)"
            help="The size of the stars, P values or letters."
            value={
              options.sigSize ??
              (options.sigDisplay === "letters"
                ? options.lettersFontAuto
                  ? lettersAutoSize(lettersMemberCount(lettersComparisons(comparisons ?? [])))
                  : (options.lettersSize ?? 14)
                : labelSize(options.fontSize, options.sigDisplay === "stars"))
            }
            {...GRAPH_LIMITS.sigSize}
            step={1}
            onChange={(sigSize) => set({ sigSize })}
          />
          <Stepper
            label="Label gap (px)"
            help="How far the stars, P values or letters stand above their bracket (or their group); below 0, closer."
            value={options.sigGap ?? 0}
            {...GRAPH_LIMITS.sigGap}
            step={1}
            onChange={(sigGap) => set({ sigGap })}
          />
          {comparisons === null ? (
            <p className="text-small text-secondary">Running the analysis…</p>
          ) : options.sigDisplay === "letters" ? (
            <>
              <p className="text-small text-secondary">
                {lettersFit(comparisons)
                  ? "Groups that share a letter don't differ significantly (P ≥ 0.05); “a” goes to the highest."
                  : "Letters need every pair compared (Tukey's test, say): this analysis compares only some pairs."}
              </p>
              <LettersFormatControls options={options} set={set} />
            </>
          ) : comparisons.length ? (
            <Row label="Comparisons">
              <div className="flex flex-col gap-1.5">
                {comparisons.map((c) => (
                  <label key={c.key} className="flex items-center gap-2">
                    <Checkbox checked={sigPairSelected(c, selected)} onChange={(checked) => togglePair(c.key, checked)} />
                    <span className="flex-1 truncate text-small">
                      {c.group2 ? `${c.group1} vs. ${c.group2}` : c.group1}
                    </span>
                    <span
                      className={cn(
                        "text-small tabular-nums",
                        isSignificant(c.p) ? "text-support-green" : "text-secondary",
                      )}
                    >
                      {pStars(c.p)}
                    </span>
                  </label>
                ))}
              </div>
            </Row>
          ) : (
            <p className="text-small text-secondary">
              This analysis has no pairwise comparisons. Use a test of two groups, or of more groups with multiple
              comparisons.
            </p>
          )}
        </>
      ) : null}
    </>
  );
}

/** Pick a Spline and Lowess analysis, then whether to draw its curve. */
function SmoothControls({
  analyses,
  options,
  set,
}: {
  analyses: ProjectNode[];
  options: GraphOptions;
  set: SetOptions;
}) {
  return (
    <>
      <AnalysisRow
        analyses={analyses}
        value={options.smoothAnalysisId}
        onChange={(smoothAnalysisId) => set({ smoothAnalysisId })}
      />
      {options.smoothAnalysisId ? (
        <Toggle
          label="Smooth curve"
          checked={options.smoothShowCurve}
          onChange={(smoothShowCurve) => set({ smoothShowCurve })}
        />
      ) : null}
    </>
  );
}

/** Pick a Deming regression, then which of its lines to draw. */
function DemingControls({
  analyses,
  options,
  set,
}: {
  analyses: ProjectNode[];
  options: GraphOptions;
  set: SetOptions;
}) {
  return (
    <>
      <AnalysisRow
        analyses={analyses}
        value={options.demingAnalysisId}
        onChange={(demingAnalysisId) => set({ demingAnalysisId })}
      />
      {options.demingAnalysisId ? (
        <>
          <Toggle
            label="Deming line"
            checked={options.demingShowLine}
            onChange={(demingShowLine) => set({ demingShowLine })}
          />
          <Toggle
            label="OLS line"
            checked={options.demingShowOls}
            onChange={(demingShowOls) => set({ demingShowOls })}
          />
          <Toggle
            label="Equations"
            checked={options.demingShowEquation}
            onChange={(demingShowEquation) => set({ demingShowEquation })}
          />
        </>
      ) : null}
    </>
  );
}

/** Pick a regression, then which parts of its fit to draw (a nonlinear one has no band). */
function RegressionControls({
  analyses,
  options,
  set,
}: {
  analyses: ProjectNode[];
  options: GraphOptions;
  set: SetOptions;
}) {
  const chosen = analyses.find((a) => a.id === options.regAnalysisId);
  // A linear regression's line has a band; a nonlinear or logistic curve doesn't.
  const curve = chosen?.analysisType !== "linear-regression";
  return (
    <>
      <AnalysisRow
        analyses={analyses}
        value={options.regAnalysisId}
        onChange={(regAnalysisId) => set({ regAnalysisId })}
      />
      {chosen ? (
        <>
          <Toggle
            label="Show fitted curve"
            checked={options.regShowLine}
            onChange={(regShowLine) => set({ regShowLine })}
          />
          {!curve && (
            <Toggle
              label="Show 95% band"
              checked={options.regShowBand}
              onChange={(regShowBand) => set({ regShowBand })}
            />
          )}
          {!curve && options.regShowBand && (
            <Choice
              label="Band"
              value={options.regBand}
              onChange={(regBand) => set({ regBand })}
              items={[
                { value: "confidence", label: "Confidence" },
                { value: "prediction", label: "Prediction" },
              ]}
            />
          )}
          <Toggle
            label="Show fit results"
            checked={options.regShowEquation}
            onChange={(regShowEquation) => set({ regShowEquation })}
          />
        </>
      ) : null}
    </>
  );
}

// ── Data: what the graph shows of the table ─────────────────────────────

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
  return (
    <>
      <ColumnSelectRow label="X variable" value={x} names={numericNames} onChange={(xVariable) => set({ xVariable })} />
      <ColumnSelectRow
        label="Y variable"
        value={options.yVariable ?? numericNames.find((n) => n !== x)}
        names={numericNames}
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
  const y = options.yVariable ?? numericNames.find((n) => n !== x);
  return (
    <>
      <ColumnSelectRow label="X variable" value={x} names={numericNames} onChange={(xVariable) => set({ xVariable })} />
      <ColumnSelectRow
        label="Y variable"
        value={y}
        names={numericNames}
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

// ── Style: how the marks look ───────────────────────────────────────────
// One group per thing drawn (Bars, Box, Points…, Lines, Error bars), each only while
// it is drawn, after the choice of how the graph is drawn (Draw as, Groups). Inside a
// group: whether it is shown, then its size or gap, fill, outline and outline color.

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
                { value: "above", label: graphType === "grouped-hbars" ? "Right" : "Above" },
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
      return shapes("Bars");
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
