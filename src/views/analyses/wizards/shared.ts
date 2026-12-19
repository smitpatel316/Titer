// Shared question builders, dataset predicates, and reusable wizard fragments.
import { minOf } from "../../../lib/summary";
import { DOSE_MODELS, PAIR_CORRECTIONS, fdrQError } from "../../../stats/types";
import { hasXColumn, type RowGroup, type TableType, type Transform } from "../../../store/types";
import { incompleteRows, pairIndices } from "../../../stats/column/base";
import { JZS_PRIOR_PRESETS } from "../../../stats/bayes-tost";
import { flattenThreeWay, groupRows, rowGroupBands, rowName, threeWayTermCells } from "../../../stats/grouped/base";

import type { MixedEffectsDfMethod } from "../../../stats/types";
import { levelsOf, splitXY, type Dataset } from "../../../lib/dataset";
import { pairKey } from "../../../lib/columns";
import { type Answers, type Question, type Wizard } from "./types";

export const isDoseModel = (m: string) => (DOSE_MODELS as readonly string[]).includes(m);

export const choice = (
  id: string,
  ask: string,
  options: [string, string][],
  normality = false,
  emptyMessage?: string,
): Question => ({
  id,
  ask,
  kind: "choice",
  options: options.map(([value, label]) => ({ value, label })),
  normality,
  ...(emptyMessage ? { emptyMessage } : {}),
});

/**
 * The seq-938 Bayes-factor follow-ups (plane 31 lane F presets): asked
 * exactly where the bayes choice stands — a named Cauchy-r preset
 * (medium first, the wizard default), and the free-number question only
 * under "custom" (or a legacy answer set with no preset), so a named
 * preset never asks twice.
 */
export const bayesPresetSteps = (a: Answers, asked: boolean): (Question | false)[] => [
  asked &&
    a.bayes === "yes" &&
    choice(
      "bayesPreset",
      "Cauchy prior scale r preset (√2/2 ≈ 0.7071 is the usual medium default):",
      JZS_PRIOR_PRESETS.map((p) => [p.id, p.label] as [string, string]),
    ),
  asked &&
    a.bayes === "yes" &&
    // A preset answer always stands by the time the real wizard reaches
    // here (first option is its default); an absent one is a legacy/API
    // answer set carrying only bayesR, which keeps its number question.
    (a.bayesPreset === "custom" || a.bayesPreset === undefined) && {
      id: "bayesR",
      ask: "Cauchy prior scale r on the standardized effect (any number above 0):",
      kind: "number",
      label: "Prior scale r",
      initial: Math.SQRT1_2,
      validate: (v: number) => (v > 0 ? undefined : "The prior scale r must be above 0."),
    },
];

/** The denominator-DF choice for the mixed-effects wizard (seq 181):
 *  Automatic first — a choice's first option is the wizard's default, and
 *  Auto (Kenward-Roger when computable, else Satterthwaite, else Legacy;
 *  the result notes name the method used) is the safe default. Kenward-
 *  Roger follows: still Prism's own default when named explicitly. */
export const dfMethodChoice = () =>
  choice(
    "dfMethod",
    "How should the denominator degrees of freedom be calculated? Automatic uses Kenward-Roger when it can be computed, otherwise Satterthwaite. Kenward-Roger also adjusts standard errors for small samples. Legacy is exact only for complete, balanced data.",
    [
      ["auto", "Automatic (recommended)"],
      ["kenward-roger", "Kenward-Roger"],
      ["satterthwaite", "Satterthwaite"],
      ["legacy", "Legacy — complete, balanced data only"],
    ],
  );

/** The wizard's DF answer as a MixedEffectsDfMethod — anything unrecognised
 *  (including an answer predating the choice) falls back to Kenward-Roger.
 *  Every listed method, "auto" included, is preserved rather than silently
 *  rewritten when a saved analysis is re-run from the wizard. */
export const dfMethodOf = (a: Answers): MixedEffectsDfMethod =>
  a.dfMethod === "legacy" || a.dfMethod === "satterthwaite" || a.dfMethod === "auto"
    ? a.dfMethod
    : "kenward-roger";

export const names = (list: string[]) => list.map((n): [string, string] => [n, n]);

/** The Y data sets to fit, all ticked at first (asked when there is a choice); one answered
 *  is the regression's `y`, several its `ys`. A lone `y` answer (the pre-1.0.9 shape, and
 *  what a caller passing one data set writes) counts as that one set. */
export const ysQuestion = (table: Dataset, ask: string): Question | false =>
  yNames(table).length > 1 && { id: "ys", ask, kind: "names", options: yNames(table), min: 1 };
export const fittedYs = (a: Answers) => {
  const ys = (a.ys as string[] | undefined) ?? (a.y !== undefined ? [a.y as string] : undefined);
  return ys === undefined ? {} : ys.length === 1 ? { y: ys[0] } : { ys };
};
export const yNames = (table: Dataset) => splitXY(table.columns).ys.map((c) => c.name);
export const dataNames = (table: Dataset) =>
  table.numeric.filter((c) => !isLabel(table, c.name)).map((c) => c.name);

/** Whether the named column is a label variable on this table — never
 *  offered to an analysis (seq 331 half B). Untyped tables have no labels,
 *  so every offering reads exactly as before on them. */
export const isLabel = (table: Dataset, name: string) => table.variableTypes?.[name]?.type === "label";

/** The variables usable as regression predictors / Cox covariates: numeric
 *  columns, plus text columns with at least two levels — a text column is
 *  dummy-coded (seq 224), so a single-level text column cannot be a
 *  predictor and is not offered. A label variable is never offered. */
export const predictorNames = (table: Dataset, exclude?: string) =>
  table.columns
    .filter((c) => c.name !== exclude && !isLabel(table, c.name) && (c.values.length > 0 || levelsOf(c).length >= 2))
    .map((c) => c.name);

/** The levels of the named column (distinct non-blank cell texts, first-appearance
 *  order) — a grouping variable's levels, or [] when the column is not there. */
export const levelsOfName = (table: Dataset, name: string | undefined): string[] => {
  const column = name === undefined ? undefined : table.columns.find((c) => c.name === name);
  return column ? levelsOf(column) : [];
};

/** The variables with exactly two levels — a t test's grouping-variable candidates. */
export const twoLevelNames = (table: Dataset, exclude?: string) =>
  table.columns
    .filter((c) => c.name !== exclude && !isLabel(table, c.name) && levelsOf(c).length === 2)
    .map((c) => c.name);

/** The variables with at least two levels — a survival analysis's grouping candidates. */
export const groupingNames = (table: Dataset, exclude?: (string | undefined)[]) =>
  table.columns
    .filter((c) => !(exclude ?? []).includes(c.name) && !isLabel(table, c.name) && levelsOf(c).length >= 2)
    .map((c) => c.name);

/** The numeric variables holding only 0/1 — a survival analysis's event-code candidates
 *  (or every numeric variable, when none is binary: the runner then says so). */
export const binaryNames = (table: Dataset, exclude?: string) => {
  const binary = table.numeric
    .filter(
      (c) => c.name !== exclude && !isLabel(table, c.name) && c.values.length > 0 && c.values.every((v) => v === 0 || v === 1),
    )
    .map((c) => c.name);
  return binary.length > 0 ? binary : dataNames(table).filter((n) => n !== exclude);
};

// Which data sets a test runs on (`sets`), asked first as in Prism, and only when there
// is a choice: columns, or a grouped table's groups, holding numbers.
export const setNames = (table: Dataset) =>
  table.sets.filter((s) => s.columns.some((c) => c.values.length > 0)).map((s) => s.name);

/** The two data sets to compare, in order. */
export const twoSets = (a: Answers, table: Dataset): Question[] => {
  const sets = setNames(table);
  if (sets.length <= 2) return [];
  return [
    choice("set1", "Which is the first data set?", names(sets)),
    choice("set2", "Which is the second data set?", names(sets.filter((n) => n !== a.set1))),
  ];
};

/** The data sets to analyze, at least `min`, all ticked at first. */
export const someSets = (table: Dataset, min: number): Question[] => {
  const sets = setNames(table);
  if (sets.length <= min) return [];
  const ask = min > 1 ? `Choose the data sets to analyze (at least ${min}).` : "Choose the data sets to analyze.";
  return [{ id: "sets", ask, kind: "names", options: sets, min }];
};

/** The transform-data wizard's X column and Y data sets: on an XY table the
 *  X column is the pairing column, not a data set to transform — so the sets
 *  question offers the Y sets only, and the finish can name the X column. */
export const transformXY = (table: Dataset, type?: TableType) => {
  const xName = type === "xy" ? splitXY(table.columns).x?.name : undefined;
  const ySetNames = xName ? setNames(table).filter((n) => n !== xName) : setNames(table);
  return { xName, ySetNames };
};

/** The one data set a test reads, asked as a single choice only when there
 *  is a choice: the observed-vs-expected tests (chi-square goodness of fit,
 *  the binomial test) read exactly one data set — `someSets` would let the
 *  user tick two and the runner would have to refuse them. */
export const oneSet = (table: Dataset): Question | false => {
  const sets = setNames(table);
  return sets.length > 1 && choice("set", "Which data set holds the observed counts?", names(sets));
};

/** `params` with the one data set answered (`oneSet` above). */
export const withOneSet = <P extends object>(a: Answers, params?: P) => {
  const set = a.set as string | undefined;
  return set !== undefined ? { ...params, sets: [set] } : params;
};

/** The answers of the data set questions `wizard` asks first, given the data sets to analyze
 *  (a graph's): them all to tick, or the first two as the two compared. */
export function answersFor(wizard: Wizard, table: Dataset, tableType: TableType | undefined, sets?: string[]): Answers {
  if (!sets) return {};
  const asked = new Set(wizard.questions({}, table, tableType).flatMap((q) => (q ? [q.id] : [])));
  if (asked.has("sets")) return { sets };
  if (asked.has("set1") && sets.length >= 2) return { set1: sets[0], set2: sets[1] };
  return {};
}

/** How a table computed from this one transforms its values (lib/transform.ts): a percent
 *  asks of which data set, a z-score within what. An XY table's X is never one. */
export const TRANSFORM_WIZARD = {
  questions: (a: Answers, table: Dataset, type?: TableType): (Question | false)[] => [
    choice("kind", "How should the values be transformed?", [
      ["log10", "Logarithm, base 10"],
      ["log2", "Logarithm, base 2"],
      ["ln", "Natural logarithm (ln)"],
      ["sqrt", "Square root"],
      ["reciprocal", "Reciprocal (1 / value)"],
      ["exp", "Exponential (e raised to the value)"],
      ["square", "Square (value squared)"],
      ["normalize", "Normalize each data set: its smallest value 0 %, its largest 100 %"],
      ["percent-of-control", "Percent of a control data set's mean"],
      ["z-score", "Z-scores: how many SDs each value lies from the mean"],
    ]),
    a.kind === "percent-of-control" &&
      choice(
        "control",
        type === "grouped" || type === "xy"
          ? "Which data set is the control? Each value is a percent of its mean in the same row."
          : "Which data set is the control?",
        names(setNames(table).filter((n) => !(type && hasXColumn(type) && n === table.sets[0]?.name))),
      ),
    a.kind === "z-score" &&
      choice("within", "Z-scores within what?", [
        ["set", "Each data set: its own mean and SD"],
        ["row", "Each row: its own mean and SD (genes on a heatmap, say)"],
      ]),
  ],
  finish: (a: Answers): Omit<Transform, "from"> => {
    const kind = a.kind as Transform["kind"];
    if (kind === "percent-of-control") return { kind, control: a.control as string };
    if (kind === "z-score") return { kind, within: a.within === "row" ? "row" : "set" };
    return { kind };
  },
};

/** The names ticked once `name` is ticked (`on`) or not: always in `options`' order,
 *  the table's, whatever order they were clicked in. */
export const toggled = (options: string[], ticked: string[], name: string, on: boolean) =>
  options.filter((n) => (n === name ? on : ticked.includes(n)));

/** Every pair of `sets`, as a wizard lists it ("A vs. B") and as params keep it (`pairKey`). */
export const pairLabels = (sets: string[]) =>
  pairIndices(sets.length).map(([i, j]) => ({
    label: `${sets[i]} vs. ${sets[j]}`,
    key: pairKey(sets[i], sets[j]),
    reverseKey: pairKey(sets[j], sets[i]),
  }));

/** Whether a post-hoc compares chosen pairs (Bonferroni, Šídák, Holm–Šídák, Fisher's LSD). */
export const isPairCorrection = (posthoc: unknown) => (PAIR_CORRECTIONS as readonly unknown[]).includes(posthoc);

/** Whether some subjects (rows) hold values in some of the data sets but not all. */
export const gaps = (table: Dataset, sets?: string[]) =>
  incompleteRows(table.numeric.filter((c) => !sets || sets.includes(c.set ?? c.name))) > 0;

/** A contingency table's shape: columns, and the fewest complete rows among them. */
export const contingencyShape = (table: Dataset) => {
  const columns = table.numeric.filter((c) => c.values.some((v) => v !== null));
  return [columns.length, minOf(columns.map((c) => c.byRow.filter((v) => v !== null).length))];
};

/** A column's observed mean and (sample, n − 1) SD — a Monte Carlo wizard's
 *  starting values for the simulated mean/SD. */
export const meanSd = (values: number[]) => {
  const mean = values.length ? values.reduce((s, v) => s + v, 0) / values.length : 0;
  const sd =
    values.length > 1
      ? Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / (values.length - 1))
      : 0;
  return { mean, sd };
};

/** 6 significant digits — a readable starting value for a simulated mean/SD. */
export const round6 = (v: number) => Number(v.toPrecision(6));

/** A grouped table's rows holding data, by the names results give them. */
export const dataRows = (table: Dataset) =>
  table.titles.flatMap((_, r) => (table.numeric.some((c) => c.byRow[r] != null) ? [rowName(table.titles, r)] : []));

/** A grouped table's cells holding data, by the names results give them ("Group (Row)"). */
export const cellNames = (table: Dataset, groups: string[]) => {
  const rows = groupRows(table.columns);
  return groups.flatMap((group) =>
    table.titles.flatMap((_, r) => (rows.get(group)?.[r]?.length ? [`${group} (${rowName(table.titles, r)})`] : [])),
  );
};

/** A three-way term's Dunnett-control options, from the same cells the runner
 *  compares: the whole term's cell labels, or — for simple effects — the first
 *  factor's levels within each level of the term's last factor. Undefined when
 *  the table has no row bands (the wizard cannot know factor C's levels). */
export const threeWayControlOptions = (a: Answers, table: Dataset, rowGroups?: RowGroup[]): string[] | undefined => {
  const bands = rowGroupBands(rowGroups);
  if (!bands) return undefined;
  const term = (a.posthocTerm as string | undefined) ?? "A";
  const cells = threeWayTermCells(term, flattenThreeWay(table.columns, bands), table.titles);
  const simple = a.posthocScope === "simple" && term.includes(":");
  return simple ? [...new Set(cells.map((c) => c.within))] : cells.map((c) => c.label);
};

/** Whether a grouped table holds replicates: a group with 2 values or more at a row. */
export const replicated = (table: Dataset) =>
  table.sets.some((s) => s.columns[0]?.byRow.some((_, r) => s.columns.filter((c) => c.byRow[r] != null).length > 1));

/** The data sets answered, if they were asked. */
export const chosenSets = (a: Answers): string[] | undefined =>
  a.set1 && a.set2 ? [a.set1 as string, a.set2 as string] : (a.sets as string[] | undefined);

/** `params` with the data sets answered. */
export const withSets = <P extends object>(a: Answers, params?: P) => {
  const sets = chosenSets(a);
  return sets ? { ...params, sets } : params;
};

/** The FDR approach's follow-ups, asked when a post-hoc is the FDR approach:
 *  which method, and at which Q (%) a comparison counts as a discovery. */
export const fdrQuestions = (a: Answers, defaultMethod: "bh" | "bky" = "bh"): (Question | false)[] => [
  a.posthoc === "fdr" &&
    choice("fdrMethod", "Which false-discovery-rate method?", [
      ...(defaultMethod === "bky"
        ? [["bky", "Benjamini-Krieger-Yekutieli (two-stage, recommended)"], ["bh", "Benjamini-Hochberg"]]
        : [["bh", "Benjamini-Hochberg (recommended)"], ["bky", "Benjamini-Krieger-Yekutieli (two-stage — more power)"]]) as [string, string][],
      ["by", "Benjamini-Yekutieli (valid under any dependence)"],
    ]),
  a.posthoc === "fdr" && {
    id: "fdrQ",
    ask: "At which false-discovery rate (Q) does a comparison count as a discovery?",
    kind: "number",
    label: "Q (%)",
    initial: 5,
    min: 0.01,
    max: 50,
    validate: fdrQError,
  },
];

/** The FDR approach's params, from its answers (the runner's defaults when unanswered). */
export const fdrParams = (a: Answers, defaultMethod: "bh" | "bky" = "bh") =>
  a.posthoc === "fdr"
    ? {
        fdrMethod: (a.fdrMethod as "bh" | "bky" | "by" | undefined) ?? defaultMethod,
        fdrQ: (a.fdrQ as number | undefined) ?? 5,
      }
    : {};

/** The questions a two-group test asks after its groups are chosen: Gaussian or not,
 *  how the groups are compared, and the tails — shared by the Column-table wizard and
 *  the Multiple Variables wizard, whose group questions differ. */
/** The t-test tail questions (Gaussian, ratio/lognormal, variance, tails).
 *  `summaries`: a table of summaries — Gaussian and paired questions are
 *  skipped (a summary is Gaussian by construction, and has no pairs), but
 *  the variance question still stands (Student's vs Welch's). */
export const twoGroupsTail = (
  a: Answers,
  first = "Group 1",
  second = "Group 2",
  summaries = false,
  /** Seq 938 extras (Bayes factor + TOST): asked on Column tables; the Multiple
   *  Variables cascade keeps its shorter seq-158 question list (the runner
   *  still honours the params there when set by API/MCP). */
  withExtras = true,
): (Question | false)[] => {
  const gaussian = summaries || a.gaussian === "yes";
  // The extras' follow-up questions stand exactly where their parent
  // choice stands: a stale `bayes: "yes"` / `tost: "yes"` left by Back
  // (or restored from API-set params on the Multiple Variables cascade,
  // which never asks the choices) must not surface orphan r/bounds
  // questions with no way to turn the extra off (sweep 138).
  const bayesAsked =
    withExtras && gaussian && (a.paired === "paired" || a.variance !== "unequal") && a.tails !== "less" && a.tails !== "greater";
  const tostAsked = withExtras && gaussian;
  return [
    !summaries &&
      choice(
        "gaussian",
        GAUSSIAN,
        [
          ["yes", "Yes — use a parametric test"],
          ["no", "No — use a non-parametric test"],
        ],
        true,
      ),
    gaussian &&
      !summaries &&
      (a.paired === "paired"
        ? choice("ratio", "How should the paired values be compared?", [
            ["diff", "Compute differences (paired t test)"],
            ["ratio", "Compute ratios (ratio t test) — for log-normal data"],
          ])
        : choice("lognormal", "How should the two groups be compared?", [
            ["no", "Compare means (t test)"],
            ["yes", "Compare geometric means (lognormal t test) — for log-normal data"],
          ])),
    gaussian &&
      a.paired !== "paired" &&
      choice("variance", "Assume the two groups have equal variances?", [
        ["equal", a.lognormal === "yes" ? "Yes — lognormal t test" : "Yes — Student's t test"],
        ["unequal", a.lognormal === "yes" ? "No — lognormal Welch's t test" : "No — Welch's t test"],
      ]),
    choice("tails", "One-tailed or two-tailed P value?", [
      ["two-sided", "Two-tailed (recommended)"],
      ["less", `One-tailed: expect ${first} < ${second}`],
      ["greater", `One-tailed: expect ${first} > ${second}`],
    ]),
    // Seq 938 extras: a JZS Bayes factor (pooled Student variants only — the
    // question stands exactly where the runner will honour it) and a TOST
    // equivalence test in bounds on the tested scale.
    bayesAsked &&
      choice("bayes", "Also report a Bayes factor (JZS)?", [
        ["no", "No — P value only (recommended)"],
        ["yes", "Yes — JZS Bayes factor with a prior-robustness curve"],
      ]),
    ...bayesPresetSteps(a, bayesAsked),
    tostAsked &&
      choice("tost", "Also test equivalence (TOST) within bounds?", [
        ["no", "No"],
        ["yes", "Yes — two one-sided equivalence tests"],
      ]),
    // Sweep 139: ask the bound scale — finish/params-to-answers already
    // carried eqScale, but no question ever set it.
    tostAsked &&
      a.tost === "yes" &&
      choice("eqScale", "In what units are the equivalence bounds?", [
        ["raw", "Raw units — on the tested scale"],
        ["standardized", "Standardized — Cohen's d (δ) units"],
      ]),
    tostAsked &&
      a.tost === "yes" && {
      id: "eqLower",
      ask:
        a.eqScale === "standardized"
          ? "Lower equivalence bound, in standardized (Cohen's d) units:"
          : "Lower equivalence bound, on the tested scale (the difference, or the log-ratio for ratio/lognormal tests):",
      kind: "number",
      label: "Lower bound",
      initial: -0.5,
    },
    tostAsked &&
      a.tost === "yes" && {
      id: "eqUpper",
      ask:
        a.eqScale === "standardized"
          ? "Upper equivalence bound, in standardized (Cohen's d) units:"
          : "Upper equivalence bound, on the tested scale:",
      kind: "number",
      label: "Upper bound",
      initial: 0.5,
    },
    tostAsked &&
      a.tost === "yes" && {
      id: "eqAlpha",
      ask: "Equivalence level alpha for each one-sided test (0.05 is standard; the matching CI is 1 − 2α):",
      kind: "number",
      label: "Alpha",
      initial: 0.05,
      validate: (v: number) => (v > 0 && v < 0.5 ? undefined : "Alpha must be between 0 and 0.5."),
    },
  ];
};

/** Whether the table is a Grouped one (column groups with replicate columns),
 *  for the wizards that serve both layouts (mixed-effects): multi-column
 *  sets, or a ":" in a column name (a grouped table with one replicate per
 *  group has one-column sets). */
export const isGroupedTable = (table: Dataset) =>
  table.sets.some((s) => s.columns.length > 1) || table.columns.some((c) => c.name.includes(":"));

export const GAUSSIAN = "Assume the data are sampled from Gaussian (normal) distributions?";
export const PAIRED = "How were the data collected?";

