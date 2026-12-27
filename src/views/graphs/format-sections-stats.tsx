// Statistics section controls for the Format panel.
import { Checkbox, cn } from "../../ui/controls";
import { Row, Stepper } from "../../components/inspector";
import type { LinearRegressionParams, NonlinearRegressionParams, DoseResponseSpecialParams } from "../../stats/types";
import { GRAPH_LIMITS, SAME_AS_FILL, type GraphOptions, type ProjectNode } from "../../store/types";
import { paletteOf } from "../../lib/palettes";
import { isSignificant, pStars } from "../../lib/format";
import { GRAPHS, variablePair } from ".";
import { expandSigPairs, GROUPED_STARS, labelSize, lettersAutoSize, lettersComparisons, lettersFit, lettersMemberCount, ranOn, sigAnalysisIdsOf, sigPairKey, SIG_PAIR_SCOPE_SEPARATOR, sigPairSelected, starsFit, type SigComparison } from "./significance-overlay";
import { cutoffAsP, cutoffOfP } from "./volcano";
import { Choice, ColorRow, Group, NumRow, ThicknessRow, Toggle, type SetOptions } from "./panel-controls";
import {
  AnalysisRow,
  CoxControls,
  GROUPED_SOURCES,
  listOf,
  NoAnalysis,
  SIGNIFICANCE_SOURCES,
  type SectionContext,
} from "./format-sections-shared";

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
  if ((GRAPHS[graphType].family === "column" && graphType !== "column-hbars") || grouped) {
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
        {/* The second fitted curve, once (sweep 173 C1): it used to ride
            inside every family's RegressionControls, so it appeared per
            family — empty for linear/logistic — and could pick the same
            analysis as the first curve. It is a nonlinear curve, drawn
            dashed beside whichever first fit is chosen. */}
        {nonlinearSources.length ? (
          <Group title="Second fitted curve">
            <AnalysisRow
              label="Second fitted curve"
              analyses={nonlinearSources.filter((a) => a.id !== options.regAnalysisId)}
              value={options.regAnalysisId2}
              onChange={(regAnalysisId2) => set({ regAnalysisId2 })}
            />
            {options.regAnalysisId2 && !options.regAnalysisId ? (
              <Toggle
                label="Show fitted curve"
                checked={options.regShowLine}
                onChange={(regShowLine) => set({ regShowLine })}
              />
            ) : null}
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
    // Any sibling analysis can drive the points (seq 342 added the logistic
    // probabilities beside the Poisson counts; a multiple linear regression
    // draws actual vs predicted); a linked Poisson result wins when several
    // are picked, matching the graph view. The MLR picker was missing here
    // (sweep 173 C2), so mlrAnalysisId could never be set from the UI.
    const poissonSources = c.analyses.filter((a) => a.analysisType === "poisson-regression");
    const logisticSources = c.analyses.filter((a) => a.analysisType === "multiple-logistic-regression");
    const mlrSources = c.analyses.filter((a) => a.analysisType === "multiple-regression");
    if (!poissonSources.length && !logisticSources.length && !mlrSources.length) {
      return (
        <NoAnalysis test="poisson-regression" onNewAnalysis={c.onNewAnalysis}>
          Plot the observed counts against the fitted counts of a Poisson regression of this table, the
          observed outcomes against the fitted probabilities of a multiple logistic regression, or the actual
          values against the predicted values of a multiple linear regression.
        </NoAnalysis>
      );
    }
    return (
      <>
        {poissonSources.length ? (
          <Group title="Poisson regression">
            <PoissonControls analyses={poissonSources} options={options} set={set} />
          </Group>
        ) : null}
        {logisticSources.length ? (
          <Group title="Multiple logistic regression">
            <MultiLogisticControls analyses={logisticSources} options={options} set={set} />
          </Group>
        ) : null}
        {mlrSources.length ? (
          <Group title="Multiple linear regression">
            <MlrControls analyses={mlrSources} options={options} set={set} />
          </Group>
        ) : null}
      </>
    );
  }
  if (graphType === "residuals" && c.tableType === "multiple") {
    // A Multiple Variables residual plot draws the linked multiple
    // regression's residuals; without this picker mlrAnalysisId was
    // unsettable and the graph drew blank axes (sweep 173 C2).
    const sources = c.analyses.filter((a) => a.analysisType === "multiple-regression");
    if (!sources.length) {
      return (
        <NoAnalysis test="multiple-regression" onNewAnalysis={c.onNewAnalysis}>
          Plot the residuals of a Multiple linear regression of this table against its predicted values.
        </NoAnalysis>
      );
    }
    return (
      <Group title="Multiple linear regression">
        <MlrControls analyses={sources} options={options} set={set} />
      </Group>
    );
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
            onChange={(v) => {
              // Blank keeps the prior cutoff (sweep 176 C20) — clearing
              // the field must not silently broaden it to 0.
              if (v === undefined) return;
              set({ volcanoFcThreshold: Math.abs(v) });
            }}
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

/** Pick a Multiple logistic regression: the observed-vs-fitted graph draws
 *  its fitted probabilities against the observed outcomes. */
function MultiLogisticControls({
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
      value={options.multiLogisticAnalysisId}
      onChange={(multiLogisticAnalysisId) => set({ multiLogisticAnalysisId })}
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
        : (options.sigPairs ?? []).filter(
            (k) => !k.startsWith(`${id}${SIG_PAIR_SCOPE_SEPARATOR}`),
          ),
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
          {options.sigDisplay !== "letters" && (
            <>
              <ThicknessRow
                label="Bracket thickness"
                value={options.sigWidth ?? 1.2}
                limits={GRAPH_LIMITS.sigWidth}
                onChange={(sigWidth) => set({ sigWidth })}
              />
              <ColorRow
                label="Bracket color"
                palette={paletteOf(options)}
                color={options.sigColor}
                same="Default"
                onChange={(color) => set({ sigColor: color === SAME_AS_FILL ? undefined : color })}
              />
              {(options.sigEnds ?? true) && (
                <Stepper
                  label="Bracket end length"
                  help="How far a bracket's ends drop toward its groups, in bracket spacings; 0 draws the bar alone."
                  value={options.sigEndLength ?? 0.35}
                  {...GRAPH_LIMITS.sigEndLength}
                  step={0.05}
                  onChange={(sigEndLength) => set({ sigEndLength })}
                />
              )}
            </>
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
            help="How far the stars, P values or letters stand from their bracket (or their group); below 0, closer."
            value={options.sigGap ?? 0}
            {...GRAPH_LIMITS.sigGap}
            step={1}
            onChange={(sigGap) => set({ sigGap })}
          />
          {options.sigDisplay !== "letters" && (
            <>
              <Choice
                label="Label position"
                value={options.sigLabelPosition ?? "above"}
                onChange={(sigLabelPosition) => set({ sigLabelPosition })}
                items={[
                  { value: "above", label: "Above bracket" },
                  { value: "below", label: "Below bracket" },
                ]}
              />
              <ColorRow
                label="Label color"
                palette={paletteOf(options)}
                color={options.sigLabelColor}
                same="Default"
                onChange={(color) => set({ sigLabelColor: color === SAME_AS_FILL ? undefined : color })}
              />
            </>
          )}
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
          {options.sigDisplay !== "letters" && (
            <>
              <ThicknessRow
                label="Bracket thickness"
                value={options.sigWidth ?? 1.2}
                limits={GRAPH_LIMITS.sigWidth}
                onChange={(sigWidth) => set({ sigWidth })}
              />
              <ColorRow
                label="Bracket color"
                palette={paletteOf(options)}
                color={options.sigColor}
                same="Default"
                onChange={(color) => set({ sigColor: color === SAME_AS_FILL ? undefined : color })}
              />
              {(options.sigEnds ?? true) && (
                <Stepper
                  label="Bracket end length"
                  help="How far a bracket's ends drop toward its groups, in bracket spacings; 0 draws the bar alone."
                  value={options.sigEndLength ?? 0.35}
                  {...GRAPH_LIMITS.sigEndLength}
                  step={0.05}
                  onChange={(sigEndLength) => set({ sigEndLength })}
                />
              )}
            </>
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
            help="How far the stars, P values or letters stand from their bracket (or their group); below 0, closer."
            value={options.sigGap ?? 0}
            {...GRAPH_LIMITS.sigGap}
            step={1}
            onChange={(sigGap) => set({ sigGap })}
          />
          {options.sigDisplay !== "letters" && (
            <>
              <Choice
                label="Label position"
                value={options.sigLabelPosition ?? "above"}
                onChange={(sigLabelPosition) => set({ sigLabelPosition })}
                items={[
                  { value: "above", label: "Above bracket" },
                  { value: "below", label: "Below bracket" },
                ]}
              />
              <ColorRow
                label="Label color"
                palette={paletteOf(options)}
                color={options.sigLabelColor}
                same="Default"
                onChange={(color) => set({ sigLabelColor: color === SAME_AS_FILL ? undefined : color })}
              />
            </>
          )}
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
  const chosen2 = analyses.find((a) => a.id === options.regAnalysisId2);
  // A linear regression's line has a band; a nonlinear or logistic curve doesn't.
  const curve = chosen?.analysisType !== "linear-regression";
  return (
    <>
      <AnalysisRow
        analyses={analyses}
        value={options.regAnalysisId}
        onChange={(regAnalysisId) =>
          // The second curve is never the same analysis as the first.
          set({
            regAnalysisId,
            ...(regAnalysisId !== undefined && regAnalysisId === options.regAnalysisId2
              ? { regAnalysisId2: undefined }
              : {}),
          })
        }
      />
      {/* No second-curve picker here (sweep 175 B2): the single outer
          picker in statisticsControls owns regAnalysisId2 and excludes
          the first curve; an inner copy per family could pick the same
          analysis as the first. */}
      {chosen || chosen2 ? (
        <>
          <Toggle
            label="Show fitted curve"
            checked={options.regShowLine}
            onChange={(regShowLine) => set({ regShowLine })}
          />
          {chosen && !curve && (
            <Toggle
              label="Show 95% band"
              checked={options.regShowBand}
              onChange={(regShowBand) => set({ regShowBand })}
            />
          )}
          {chosen && !curve && options.regShowBand && (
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
          {chosen ? (
            <Toggle
              label="Show fit results"
              checked={options.regShowEquation}
              onChange={(regShowEquation) => set({ regShowEquation })}
            />
          ) : null}
        </>
      ) : null}
    </>
  );
}
