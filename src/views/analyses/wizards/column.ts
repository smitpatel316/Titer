// Column, distribution, transformation, and Monte Carlo analysis wizards.
import { maxOf, minOf } from "../../../lib/summary";
import {
  CONCENTRATION_UNITS,
  MONTE_CARLO_REPEATS,
  MONTE_CARLO_TARGET_STATISTICS,
  ROUT_Q,
  isFdrPValueMethod,
  pValueAlphaError,
  routQError,
  type ConcentrationUnit,
  type MonteCarloAnovaEffect,
  type MonteCarloParams,
  type MonteCarloSimulationDistribution,
  type MonteCarloStatistic,
  type MonteCarloTarget,
  type NonlinearModel,
  type PValueStackParams,
} from "../../../stats/types";
import type { TransformDataParams } from "../../../stats/types";
import { MODEL_LABEL, termLabel } from "../../../stats/xy/nonlinear-regression";
import { modelSpec } from "../../../stats/xy/nonlinear-fit";
import { isCrossTransform, isKTransform, parseUserFormula } from "../../../stats/column/transform-data";
import {
  defaultNonlinearParameter,
  groupedCells,
  MONTE_CARLO_NONLINEAR_MODELS,
  pairedDifferences,
} from "../../../stats/simulation/monte-carlo";
import { distinctTruthValues } from "../../../stats/column/roc-curve";

import { floorToWidth, niceWidthUp, sturgesCount } from "../../../stats/column/frequency-distribution";
import type {
  AnalysisParams,
  AnalysisPickerValue,
  CompareTwoGroupsParams,
  FrequencyDistributionParams,
  OneSampleTParams,
  OneSampleKsParams,
  ShapiroWilkParams,
  TransformFunction,
  TransformConcentrationsParams,
} from "../../../stats/types";
import { columnFactorName } from "../../../stats/mixed/mixed-effects";
import { parseGroupLevels, splitGroupLevels, type Question, type Wizard } from "./types";
import { bayesPriorScaleForPreset } from "../../../stats/bayes-tost";
import {
  GAUSSIAN,
  bayesPresetSteps,
  PAIRED,
  chosenSets,
  choice,
  dataNames,
  dfMethodChoice,
  dfMethodOf,
  gaps,
  isGroupedTable,
  isLabel,
  isPairCorrection,
  levelsOfName,
  meanSd,
  names,
  pairLabels,
  round6,
  setNames,
  someSets,
  transformXY,
  twoGroupsTail,
  twoLevelNames,
  twoSets,
  withSets,
  yNames,
} from "./shared";
import { CHECKLISTS, type ChecklistKey } from "./checklists";

import { ofSummaries } from "./params-to-answers";

export const COLUMN_WIZARDS: Partial<Record<AnalysisPickerValue, Wizard>> = {
  "descriptive-statistics": {
    questions: (_, table) => someSets(table, 1),
    finish: (a) => ({ type: "descriptive-statistics", params: withSets(a) }),
  },

  "compare-two-groups": {
    questions: (a, table, type) => {
      const [first = "Group 1", second = "Group 2"] = chosenSets(a) ?? setNames(table);
      // A Multiple Variables table assigns its variables: paired, two variables row by
      // row; unpaired, one response variable split by a grouping variable's two levels.
      // The paired question comes first here — it decides which variables are asked.
      if (type === "multiple") {
        const paired = a.paired === "paired";
        const [g1 = "Group 1", g2 = "Group 2"] = levelsOfName(table, a.groupBy as string | undefined);
        return [
          choice("paired", PAIRED, [
            ["unpaired", "Unpaired (independent groups)"],
            ["paired", "Paired (matched samples)"],
          ]),
          ...(paired
            ? [
                choice("set1", "Which is the first variable?", names(dataNames(table))),
                choice("set2", "Which is the second variable?", names(dataNames(table).filter((n) => n !== a.set1))),
              ]
            : [
                choice("response", "Which variable holds the values to compare?", names(dataNames(table))),
                choice(
                  "groupBy",
                  "Which variable defines the two groups?",
                  names(twoLevelNames(table, a.response as string | undefined)),
                  false,
                  "No variable has exactly two levels yet — add a grouping variable with two values (for example “Control” and “Treated”).",
                ),
              ]),
          ...twoGroupsTail(a, paired ? first : g1, paired ? second : g2, false, false),
        ];
      }
      const summaries = ofSummaries(table);
      return [
        ...twoSets(a, table),
        !summaries &&
          choice("paired", PAIRED, [
            ["unpaired", "Unpaired (independent groups)"],
            ["paired", "Paired (matched samples)"],
          ]),
        ...twoGroupsTail(a, first, second, summaries),
      ];
    },
    // An answer left from a question no longer asked (after Back) doesn't count.
    finish: (a, table) => {
      const summaries = ofSummaries(table);
      const [paired, gaussian] = [!summaries && a.paired === "paired", summaries || a.gaussian === "yes"];
      return {
        type: "compare-two-groups",
        params: withSets(a, {
          paired,
          gaussian,
          equalVariance: a.variance !== "unequal",
          ratio: paired && gaussian && a.ratio === "ratio",
          ...(!summaries && !paired && gaussian && a.lognormal === "yes" ? { lognormal: true } : {}),
          tails: a.tails as CompareTwoGroupsParams["tails"],
          // Sweep 139: answers left from a branch no longer taken (Back,
          // then switch paired/Gaussian/variance) must not ride along —
          // a stale response/groupBy made a paired Multiple Variables
          // run refuse itself, and stale Bayes/TOST answers became
          // dormant params the runner silently ignores.
          ...(!paired && a.response !== undefined ? { response: a.response as string } : {}),
          ...(!paired && a.groupBy !== undefined ? { groupBy: a.groupBy as string } : {}),
          ...(gaussian && (paired || a.variance !== "unequal") && a.bayes === "yes" && a.tails === "two-sided"
            ? {
                bayesFactor: true,
                bayesPriorScaleR: bayesPriorScaleForPreset(a.bayesPreset, a.bayesR as number | undefined),
              }
            : {}),
          ...(gaussian && a.tost === "yes"
            ? {
                equivalenceLower: a.eqLower as number,
                equivalenceUpper: a.eqUpper as number,
                equivalenceAlpha: (a.eqAlpha as number | undefined) ?? 0.05,
                ...(a.eqScale === "standardized" ? { equivalenceScale: "standardized" as const } : {}),
              }
            : {}),
        }),
      };
    },
    // The checklist follows the branch: parametric or rank-based, paired or not.
    // Unanswered, the first options (unpaired, Gaussian) give the unpaired t test.
    checklist: (a) => {
      const [paired, gaussian] = [a.paired === "paired", a.gaussian !== "no"];
      return CHECKLISTS[
        gaussian ? (paired ? "paired-t" : "two-sample-t") : paired ? "wilcoxon-paired" : "mann-whitney"
      ];
    },
  },

  "compare-many-groups": {
    questions: (a, table) => {
      const summaries = ofSummaries(table);
      const paired = !summaries && a.paired === "paired";
      const gaussian = summaries || a.gaussian === "yes";
      const lognormal = !summaries && a.lognormal === "yes";
      const nonParametric = paired ? "Friedman test" : "Kruskal-Wallis test";
      // Independent groups sampled from Gaussian distributions: equal SDs or not.
      const anova = !paired && gaussian;
      const hasGaps = paired && gaussian && gaps(table, chosenSets(a));
      const mixed = paired && gaussian && (a.mixed === "yes" || (hasGaps && a.mixed !== "no"));
      const posthocs: [string, string][] =
        !gaussian
          ? [
              ["none", `No — only the overall ${nonParametric}`],
              ["dunn", "Yes — Dunn's multiple comparisons test (Bonferroni-corrected)"],
              ["dunn-sidak", "Yes — Dunn's multiple comparisons test (Šídák-corrected)"],
              ["dunn-holm-sidak", "Yes — Dunn's multiple comparisons test (Holm–Šídák-corrected)"],
            ]
          : anova && a.equalSd === "no"
            ? [
                ["none", "No — only the overall Welch's and Brown-Forsythe ANOVAs"],
                ["games-howell", "Yes, every pair — Games-Howell test"],
                ["t3", "Yes, every pair — Dunnett's T3 test (fewer than 50 values per group)"],
                ["fdr", "Yes — False Discovery Rate (Benjamini-Hochberg)"],
              ]
            : [
                ["none", "No — only the overall ANOVA"],
                ["tukey", "Yes, every pair — Tukey's multiple comparisons test"],
                ...(anova
                  ? [["dunnett", "Yes, each group against a control — Dunnett's test"] as [string, string]]
                  : []),
                ["bonferroni", "Yes, pairs I choose — Bonferroni correction"],
                ["sidak", "Yes, pairs I choose — Šídák correction"],
                ["holm-sidak", "Yes, pairs I choose — Holm–Šídák correction (more powerful)"],
                // False Discovery Rate is a one-way ANOVA post-hoc (seq 191):
                // repeated-measures ANOVA has no FDR path (its CIs come from
                // `pa`, which has no step-up critical value), so it is not
                // offered there.
                ...(anova
                  ? [["fdr", "Yes, pairs I choose — False Discovery Rate (Benjamini-Hochberg) correction"] as [string, string]]
                  : []),
                ["lsd", "Yes, pairs I choose — Fisher's LSD (no correction)"],
              ];
      const pairs = pairLabels(chosenSets(a) ?? setNames(table));
      return [
        ...someSets(table, 3),
        !summaries &&
          choice("paired", PAIRED, [
            ["unpaired", "Unpaired (independent groups)"],
            ["paired", "Paired (matched / repeated-measures)"],
          ]),
        !summaries &&
          choice(
            "gaussian",
            GAUSSIAN,
            [
              ["yes", `Yes — ${paired ? "repeated-measures" : "one-way"} ANOVA (parametric)`],
              ["no", `No — ${nonParametric} (non-parametric)`],
            ],
            true,
          ),
        anova &&
          !summaries &&
          choice("lognormal", "How should the groups be compared?", [
            ["no", "Compare means (one-way ANOVA)"],
            ["yes", "Compare geometric means (lognormal ANOVA) — for log-normal data"],
          ]),
        anova &&
          choice(
            "equalSd",
            lognormal ? "Assume the groups' logarithms have equal SDs?" : "Assume the groups have equal SDs?",
            [
              ["yes", a.lognormal === "yes" ? "Yes — lognormal one-way ANOVA" : "Yes — ordinary one-way ANOVA"],
              [
                "no",
                a.lognormal === "yes"
                  ? "No — lognormal Welch's and Brown-Forsythe ANOVAs"
                  : "No — Welch's and Brown-Forsythe ANOVAs",
              ],
            ],
          ),
        paired &&
          a.gaussian === "yes" &&
          hasGaps &&
          choice("mixed", "Some subjects lack a value in some groups. How should they be handled?", [
            ["yes", "Fit a mixed-effects model, keeping every value (recommended)"],
            ["no", "Leave out those subjects: repeated-measures ANOVA of the complete ones"],
          ]),
        mixed && dfMethodChoice(),
        paired &&
          a.gaussian === "yes" &&
          !mixed &&
          choice("sphericity", "Assume sphericity (equal variability of the differences between groups)?", [
            ["no", "No — Geisser-Greenhouse correction (recommended)"],
            ["yes", "Yes — no correction"],
          ]),
        choice("posthoc", paired ? "Compare the matched groups?" : "Compare the groups?", posthocs),
        a.posthoc === "dunnett" &&
          choice("control", "Which group is the control?", names(chosenSets(a) ?? setNames(table))),
        isPairCorrection(a.posthoc) &&
          pairs.length > 1 && {
            id: "compared",
            ask: "Which pairs should be compared? The fewer, the less each P value is corrected.",
            kind: "names",
            options: pairs.map((p) => p.label),
            min: 1,
          },
        // The test for linear trend is Prism's alternative to multiple comparisons (one
        // comparison, not a family): offered only with the ordinary ANOVA and no post-hoc.
        anova &&
          a.equalSd !== "no" &&
          a.posthoc === "none" &&
          choice("trend", "Test for linear trend between the column means and their left-to-right order?", [
            ["no", "No — only the overall ANOVA"],
            ["yes", "Yes — test for linear trend (columns in a natural order, equally spaced)"],
          ]),
      ];
    },
    finish: (a, table) => {
      const summaries = ofSummaries(table);
      const paired = !summaries && a.paired === "paired";
      const gaussian = summaries || a.gaussian === "yes";
      const type = gaussian ? (paired ? "rm-anova" : "anova") : paired ? "friedman" : "kruskal-wallis";
      const anova = type === "anova" && {
        equalSd: a.equalSd !== "no",
        ...(!summaries && a.lognormal === "yes" ? { lognormal: true } : {}),
        ...(a.posthoc === "dunnett" ? { control: a.control as string } : {}),
        ...(a.trend === "yes" && a.posthoc === "none" ? { trend: true } : {}),
      };
      // A mixed-effects model assumes sphericity: it is asked of complete subjects alone.
      const mixed = type === "rm-anova" && (a.mixed === "yes" || (a.mixed !== "no" && gaps(table, chosenSets(a))));
      // Kenward-Roger is the historical default (`dfMethodOf`'s fallback
      // for a predating answer), so it is omitted rather than stored:
      // restoring a predating analysis then round-trips byte-identical,
      // and an explicit Kenward-Roger pick means the same thing absent.
      const rm = type === "rm-anova" && (mixed
        ? { mixed: true, ...(a.dfMethod !== undefined && dfMethodOf(a) !== "kenward-roger" ? { dfMethod: dfMethodOf(a) } : {}) }
        : { sphericity: a.sphericity === "yes" });
      // The pairs ticked, by their keys, when not every pair.
      const pairs = pairLabels(chosenSets(a) ?? setNames(table));
      const ticked = Array.isArray(a.compared)
        ? pairs.filter((p) => (a.compared as string[]).includes(p.label))
        : pairs;
      const compared = isPairCorrection(a.posthoc) &&
        ticked.length < pairs.length && { compared: ticked.map((p) => p.key) };
      return { type, params: withSets(a, { posthoc: a.posthoc, ...anova, ...rm, ...compared }) as AnalysisParams };
    },
    // The checklist follows the branch: which of the four tests the answers build.
    // Unanswered, the first options (unpaired, Gaussian) give the one-way ANOVA.
    checklist: (a) => {
      const paired = a.paired === "paired";
      const key: ChecklistKey =
        a.gaussian !== "no" ? (paired ? "rm-anova" : "anova") : paired ? "friedman" : "kruskal-wallis";
      const list = CHECKLISTS[key];
      // The trend test adds one assumption of its own: the columns are ordered
      // and equally spaced, so the means read left to right.
      return key === "anova" && a.trend === "yes"
        ? {
            ...list,
            items: [
              ...list.items,
              {
                assumption:
                  "The columns are in a natural order (dose, time, age) and equally spaced — the trend test reads the means left to right, one column at a time.",
                ifNot:
                  "With unordered or unevenly spaced columns the trend test has no meaning; use the pairwise comparisons instead.",
              },
            ],
          }
        : list;
    },
  },

  "mixed-effects": {
    // One wizard serves both layouts (Column and Grouped tables) — the
    // Dataset alone must tell them apart: multi-column sets, or a ":" in a
    // column name (a grouped table with one replicate per group has
    // one-column sets). v1 is random-intercept only: the random structure
    // is stated, never chosen, and the choice arrives in v2. On a Column
    // table the wizard also asks for an optional between-subject factor
    // (one level per row): without it the fit is y ~ T only, with it the
    // two-factor fit the reference test pins (y ~ Treatment + T) — the
    // table layout alone cannot express the factor, so the wizard must ask.
    questions: (a, table) => {
      const grouped = isGroupedTable(table);
      if (grouped) {
        // Matchedness first (F10): the interaction is only meaningful for
        // matched subjects, and asking it first meant a not-matched answer
        // silently discarded a choice the user had just made (the fallback
        // is ordinary two-way ANOVA). Not matched, the interaction is never
        // asked at all — the wizard ends after this question.
        return [
          choice(
            "matched",
            "Subjects are the replicate columns within each group: replicate 1 in group A is the same subject as replicate 1 in group B, measured at every row. The model fits a random intercept per subject, so it uses every observed value even when some are missing.",
            [
              ["matched", "Replicates are the same subjects across groups — continue"],
              ["not-matched", "Replicates are NOT the same subjects — stop and use ordinary two-way ANOVA instead"],
            ],
          ),
          a.matched !== "not-matched" &&
            choice(
              "interaction",
              "Fixed factor A is the column groups, fixed factor B is the rows (time/condition). The interaction A×B is included by default.",
              [
                ["yes", "Include the A×B interaction"],
                ["no", "Main effects only — no interaction"],
              ],
            ),
          a.matched !== "not-matched" && dfMethodChoice(),
        ];
      }
      const rowCount = table.numeric[0]?.byRow.length ?? 0;
      return [
        {
          id: "sets",
          ask: "Which columns are the repeated measurements? Each column is one time point or condition, measured on every subject (row).",
          kind: "names",
          options: dataNames(table),
          min: 3,
        },
        choice(
          "matched",
          "Subjects are the rows: each row is one subject, measured in every column. The model fits a random intercept per subject (one intercept per row), so it uses every observed value even when some are missing.",
          [
            ["matched", "Rows are matched subjects — continue"],
            ["not-matched", "Rows are NOT matched subjects — stop and use one-way ANOVA instead"],
          ],
        ),
        dfMethodChoice(),
        choice(
          "groups",
          "Do the subjects (rows) fall into groups — for example a treatment arm? A between-subject factor adds one fixed effect per group; without one, the model fits the repeated-measure factor only.",
          [
            ["no", "No — all subjects are one group"],
            ["yes", "Yes — subjects fall into groups"],
          ],
        ),
        a.groups === "yes" && {
          id: "groupName",
          ask: "What is the group factor called?",
          kind: "text" as const,
          label: "Group factor name",
          initial: "Treatment",
          placeholder: "Treatment",
          // A text question without `parse` falls back to comma-separated
          // numbers (the standard-curve unknowns) — a factor name needs its
          // own parse, else "Treatment" errors as "not a number".
          parse: (text: string) => (text.trim() === "" ? { error: "Enter a group factor name." } : {}),
        },
        a.groups === "yes" && {
          id: "groupLevels",
          ask: `Enter one group level per row, in row order, separated by commas — e.g. Control, Control, Control, Treated, Treated, Treated (${rowCount} rows).`,
          kind: "text" as const,
          label: "Group level for each row",
          initial: "",
          placeholder: "Control, Control, Control, Treated, Treated, Treated",
          parse: (text: string) => parseGroupLevels(text, rowCount),
        },
      ];
    },
    finish: (a, table) => {
      if (isGroupedTable(table)) {
        if (a.matched === "not-matched") {
          return {
            type: "two-way-anova",
            params: { design: "ordinary", posthoc: "none", posthocTarget: "groups" } as AnalysisParams,
          };
        }
        return {
          type: "mixed-effects",
          params: {
            subjectId: "replicate",
            randomStructure: "intercept",
            fixedFactors: ["Group", "Row"],
            interaction: a.interaction !== "no",
            dfMethod: dfMethodOf(a),
          },
        };
      }
      if (a.matched === "not-matched") {
        return { type: "anova", params: withSets(a, { posthoc: "none" }) as AnalysisParams };
      }
      const chosen = chosenSets(a) ?? dataNames(table);
      const cols = table.numeric.filter((c) => chosen.includes(c.name));
      const timeName = columnFactorName(cols.length ? cols : table.numeric);
      if (a.groups === "yes") {
        const name = String(a.groupName ?? "").trim() || "Treatment";
        const levels = splitGroupLevels(String(a.groupLevels ?? ""));
        return {
          type: "mixed-effects",
          params: withSets(a, {
            subjectId: "row",
            randomStructure: "intercept",
            fixedFactors: [name, timeName],
            subjectFactor: { name, levels },
            dfMethod: dfMethodOf(a),
          }) as AnalysisParams,
        };
      }
      return {
        type: "mixed-effects",
        params: withSets(a, {
          subjectId: "row",
          randomStructure: "intercept",
          fixedFactors: [timeName],
          dfMethod: dfMethodOf(a),
        }) as AnalysisParams,
      };
    },
  },

  "one-sample-t": {
    questions: (a, table) => {
      const center = a.gaussian === "yes" ? (a.lognormal === "yes" ? "geometric mean" : "mean") : "median";
      return [
        ...someSets(table, 1),
        {
          id: "value",
          ask: "Which hypothetical value should each data set be tested against?",
          kind: "number",
          label: "Hypothetical value",
          initial: 0,
        },
        choice(
          "gaussian",
          "Assume the data are sampled from a Gaussian (normal) distribution?",
          [
            ["yes", "Yes — one-sample t test (parametric)"],
            ["no", "No — Wilcoxon signed-rank test (non-parametric)"],
          ],
          true,
        ),
        a.gaussian === "yes" &&
          choice("lognormal", "How should the sample be compared with the hypothetical value?", [
            ["no", "Compare means"],
            ["yes", "Compare geometric means — for log-normal data"],
          ]),
        choice("tails", "One-tailed or two-tailed P value?", [
          ["two-sided", "Two-tailed (recommended)"],
          ["less", `One-tailed: expect ${center} < hypothetical value`],
          ["greater", `One-tailed: expect ${center} > hypothetical value`],
        ]),
        // Seq 938 extras, Gaussian branch only (the runner gates the same way).
        a.gaussian === "yes" &&
          a.tails !== "less" &&
          a.tails !== "greater" &&
          choice("bayes", "Also report a Bayes factor (JZS)?", [
            ["no", "No — P value only (recommended)"],
            ["yes", "Yes — JZS Bayes factor with a prior-robustness curve"],
          ]),
        ...bayesPresetSteps(a, a.gaussian === "yes" && a.tails !== "less" && a.tails !== "greater"),
        a.gaussian === "yes" &&
          choice("tost", "Also test equivalence (TOST) within bounds?", [
            ["no", "No"],
            ["yes", "Yes — two one-sided equivalence tests"],
          ]),
        // Sweep 139: the standardized scale was wired in finish and
        // params-to-answers but never asked, so it was unreachable —
        // and a restored standardized bound was labelled "tested scale".
        a.gaussian === "yes" &&
          a.tost === "yes" &&
          choice("eqScale", "In what units are the equivalence bounds?", [
            ["raw", "Raw units — on the tested scale"],
            ["standardized", "Standardized — Cohen's d (δ) units"],
          ]),
        a.gaussian === "yes" &&
          a.tost === "yes" && {
          id: "eqLower",
          ask:
            a.eqScale === "standardized"
              ? "Lower equivalence bound, in standardized (Cohen's d) units:"
              : "Lower equivalence bound, on the tested scale (the mean difference, or the log difference from the hypothetical value for a lognormal test):",
          kind: "number",
          label: "Lower bound",
          initial: -0.5,
        },
        a.gaussian === "yes" &&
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
        a.gaussian === "yes" &&
          a.tost === "yes" && {
          id: "eqAlpha",
          ask: "Equivalence level alpha for each one-sided test (0.05 is standard; the matching CI is 1 − 2α):",
          kind: "number",
          label: "Alpha",
          initial: 0.05,
          validate: (v: number) => (v > 0 && v < 0.5 ? undefined : "Alpha must be between 0 and 0.5."),
        },
      ];
    },
    finish: (a) => ({
      type: "one-sample-t",
      params: withSets(a, {
        hypotheticalValue: a.value as number,
        gaussian: a.gaussian === "yes",
        ...(a.gaussian === "yes" && a.lognormal === "yes" ? { lognormal: true } : {}),
        tails: a.tails as OneSampleTParams["tails"],
        ...(a.gaussian === "yes" && a.bayes === "yes" && a.tails === "two-sided"
          ? {
              bayesFactor: true,
              bayesPriorScaleR: bayesPriorScaleForPreset(a.bayesPreset, a.bayesR as number | undefined),
            }
          : {}),
        ...(a.gaussian === "yes" && a.tost === "yes"
          ? {
              equivalenceLower: a.eqLower as number,
              equivalenceUpper: a.eqUpper as number,
              equivalenceAlpha: (a.eqAlpha as number | undefined) ?? 0.05,
              ...(a.eqScale === "standardized" ? { equivalenceScale: "standardized" as const } : {}),
            }
          : {}),
      }),
    }),
    checklist: (a) => CHECKLISTS[a.gaussian === "no" ? "wilcoxon-signed-rank" : "one-sample-t"],
  },

  outliers: {
    questions: (a, table) => [
      ...someSets(table, 1),
      choice("method", "Which method should identify the outliers?", [
        ["rout", "ROUT method (recommended — Q = maximum false discovery rate)"],
        ["grubbs", "Grubbs' test (tests the single most extreme value; assumes Gaussian data)"],
      ]),
      // Before the method is answered the ROUT question shows (ROUT is the
      // default — the first option); picking Grubbs swaps it for alpha +
      // iterate on the next step.
      (a.method === "rout" || a.method === undefined) && {
        id: "q",
        ask: "How strict should the search be? ROUT fits each data set to a robust mean and flags a point as an outlier when its false discovery rate is below Q: a smaller Q flags fewer.",
        kind: "number",
        label: "Q (%) =",
        initial: 1,
        ...ROUT_Q,
        // min/max alone are only HTML attributes — the wizard's Next gate
        // reads `validate`, so without this an out-of-range Q sailed through.
        validate: routQError,
        step: 0.5,
      },
      a.method === "grubbs" && {
        id: "alpha",
        ask: "How strict should the test be? A value is an outlier when its Grubbs P value is below alpha.",
        kind: "number",
        label: "Significance level (alpha) =",
        initial: 0.05,
        min: 0.001,
        max: 0.5,
        // min/max alone are only HTML attributes — the wizard's Next gate
        // reads `validate`, so without this an out-of-range alpha sailed through.
        validate: pValueAlphaError,
        step: 0.01,
      },
      a.method === "grubbs" &&
        choice("iterate", "Keep testing after removing each outlier?", [
          ["yes", "Keep testing after removing each outlier (recommended)"],
          ["no", "Test only the single most extreme value"],
        ]),
    ],
    finish: (a) => {
      const method = (a.method as "rout" | "grubbs" | undefined) ?? "rout";
      return {
        type: "outliers",
        params: withSets(
          a,
          // ROUT params carry no alpha/iterate and Grubbs params carry no q,
          // so each method's cached results keep their existing keys.
          method === "grubbs"
            ? { method, alpha: (a.alpha as number | undefined) ?? 0.05, iterate: a.iterate !== "no" }
            : { q: (a.q as number | undefined) ?? 1 },
        ),
      };
    },
  },

  // "Analyze a stack of P values" (seq 190): P values computed elsewhere,
  // entered in a column, adjusted for multiplicity. The method picks the
  // family: the FWER methods ask for alpha, the FDR methods for Q — the
  // other level is never asked, so a cached result keeps only its own key
  // (the outliers ROUT/Grubbs split does the same).
  "p-value-stack": {
    questions: (a, table) => [
      ...someSets(table, 1),
      choice("method", "How should the P values be adjusted for multiple comparisons?", [
        ["holm-sidak", "Holm–Šídák (recommended — step-down, controls the family-wise error rate)"],
        ["holm", "Holm (step-down Bonferroni)"],
        ["bonferroni", "Bonferroni-Dunn (single-step)"],
        ["sidak", "Bonferroni-Šídák (single-step)"],
        ["bh", "Benjamini–Hochberg (false discovery rate)"],
        ["bky", "Benjamini, Krieger and Yekutieli (adaptive two-stage false discovery rate)"],
        ["by", "Benjamini–Yekutieli (false discovery rate, any dependence)"],
      ]),
      // Before the method is answered the alpha question shows (Holm–Šídák
      // is the default — the first option); picking an FDR method swaps it
      // for Q on the next step.
      !isFdrPValueMethod((a.method as string | undefined) ?? "") && {
        id: "alpha",
        ask: "How strict should the family-wise test be? A P value is significant when its adjusted P value is below alpha.",
        kind: "number",
        label: "Significance level (alpha) =",
        initial: 0.05,
        min: 0.001,
        max: 0.5,
        step: 0.01,
        validate: pValueAlphaError,
      },
      isFdrPValueMethod((a.method as string | undefined) ?? "") && {
        id: "q",
        ask: "How strict should the search be? A P value is a discovery when its q value is below Q: a smaller Q finds fewer.",
        kind: "number",
        label: "Q (%) =",
        initial: 5,
        ...ROUT_Q,
        validate: routQError,
        step: 0.5,
      },
    ],
    finish: (a) => {
      const method = (a.method as PValueStackParams["method"] | undefined) ?? "holm-sidak";
      return {
        type: "p-value-stack",
        params: withSets(
          a,
          isFdrPValueMethod(method)
            ? { method, q: (a.q as number | undefined) ?? 5 }
            : { method, alpha: (a.alpha as number | undefined) ?? 0.05 },
        ),
      };
    },
  },

  // Normality tests (plan 23): which of the four tests, and whether to also
  // test the log-transformed values. Shapiro–Wilk is the default; the
  // D'Agostino–Pearson option names its n ≥ 20 floor (the runner still
  // reports per-column when a column is too short, since columns can
  // differ in n).
  "shapiro-wilk": {
    questions: (_, table) => [
      ...someSets(table, 1),
      choice("test", "Which normality test?", [
        ["shapiro-wilk", "Shapiro–Wilk (recommended)"],
        ["dagostino-pearson", "D'Agostino–Pearson omnibus K2 (needs n ≥ 20)"],
        ["anderson-darling", "Anderson–Darling"],
        ["kolmogorov-smirnov", "Kolmogorov–Smirnov"],
      ]),
      choice("lognormal", "Should the test also run on the log-transformed values?", [
        ["no", "Test normality only"],
        ["yes", "Also test lognormality (test log-transformed data)"],
      ]),
    ],
    finish: (a) => ({
      type: "shapiro-wilk",
      params: withSets(a, {
        test: a.test as ShapiroWilkParams["test"],
        lognormal: a.lognormal === "yes",
      }),
    }),
    checklist: () => CHECKLISTS["shapiro-wilk"],
  },

  // One-sample Kolmogorov–Smirnov test (seq 170): which theoretical
  // distribution, and whether its parameters are entered or estimated from
  // the sample. Only the chosen distribution's parameters are asked, and
  // only when they are entered — estimated parameters need no questions.
  // The Uniform limits default to the first data column's range.
  "one-sample-ks": {
    questions: (a, table) => {
      const dist = (a.distribution as string | undefined) ?? "normal";
      const from = (a.paramsFrom as string | undefined) ?? "estimated";
      const values = table.numeric[0]?.values ?? [];
      const lo = values.length ? minOf(values) : 0;
      const hi = values.length ? maxOf(values) : 1;
      return [
        ...someSets(table, 1),
        choice("distribution", "Which theoretical distribution should each data set be compared against?", [
          ["normal", "Normal (Gaussian)"],
          ["lognormal", "Lognormal"],
          ["exponential", "Exponential"],
          ["uniform", "Uniform"],
        ]),
        choice("paramsFrom", "Where do the distribution's parameters come from?", [
          ["estimated", "Estimate them from the data (the P value is then approximate)"],
          ["specified", "Enter them — the reference distribution is fully specified"],
        ]),
        from === "specified" &&
          dist === "normal" && {
            id: "mean",
            ask: "Mean of the Normal distribution?",
            kind: "number",
            label: "Mean",
            initial: 0,
          },
        from === "specified" &&
          dist === "normal" && {
            id: "sd",
            ask: "Standard deviation of the Normal distribution?",
            kind: "number",
            label: "SD",
            initial: 1,
            validate: (v) => (v > 0 ? undefined : "The SD must be greater than 0."),
          },
        from === "specified" &&
          dist === "lognormal" && {
            id: "meanlog",
            ask: "Mean of the logarithms (the Lognormal distribution's meanlog)?",
            kind: "number",
            label: "Mean of the logarithms",
            initial: 0,
          },
        from === "specified" &&
          dist === "lognormal" && {
            id: "sdlog",
            ask: "Standard deviation of the logarithms (the Lognormal distribution's sdlog)?",
            kind: "number",
            label: "SD of the logarithms",
            initial: 1,
            validate: (v) => (v > 0 ? undefined : "The SD of the logarithms must be greater than 0."),
          },
        from === "specified" &&
          dist === "exponential" && {
            id: "rate",
            ask: "Rate of the Exponential distribution (its mean is 1 / rate)?",
            kind: "number",
            label: "Rate",
            initial: 1,
            validate: (v) => (v > 0 ? undefined : "The rate must be greater than 0."),
          },
        from === "specified" &&
          dist === "uniform" && {
            id: "min",
            ask: "Lower limit of the Uniform distribution?",
            kind: "number",
            label: "Minimum",
            initial: lo,
          },
        from === "specified" &&
          dist === "uniform" && {
            id: "max",
            ask: "Upper limit of the Uniform distribution?",
            kind: "number",
            label: "Maximum",
            initial: hi,
            // The runner refuses a maximum at or below the minimum — the
            // wizard must too, before Run. `a.min` is the previous step's
            // answer, so the closure reads it from the answers so far.
            validate: (v) => {
              const min = (a.min as number | undefined) ?? lo;
              return v > min ? undefined : `The maximum (${v}) must be above the minimum (${min}).`;
            },
          },
        choice("tails", "One-tailed or two-tailed P value?", [
          ["two-sided", "Two-tailed (recommended)"],
          ["less", "One-tailed: expect the sample to fall below the distribution"],
          ["greater", "One-tailed: expect the sample to fall above the distribution"],
        ]),
      ];
    },
    finish: (a) => {
      const distribution = (a.distribution as OneSampleKsParams["distribution"] | undefined) ?? "normal";
      const specified = a.paramsFrom === "specified";
      const num = (id: string, fallback: number) => (a[id] as number | undefined) ?? fallback;
      return {
        type: "one-sample-ks",
        params: withSets(a, {
          distribution,
          paramsFrom: specified ? "specified" : "estimated",
          tails: (a.tails as OneSampleKsParams["tails"] | undefined) ?? "two-sided",
          ...(specified && distribution === "normal"
            ? { mean: num("mean", 0), sd: num("sd", 1) }
            : {}),
          ...(specified && distribution === "lognormal"
            ? { meanlog: num("meanlog", 0), sdlog: num("sdlog", 1) }
            : {}),
          ...(specified && distribution === "exponential" ? { rate: num("rate", 1) } : {}),
          ...(specified && distribution === "uniform" ? { min: num("min", 0), max: num("max", 1) } : {}),
        }),
      };
    },
    checklist: () => CHECKLISTS["one-sample-ks"],
  },

  "frequency-distribution": {
    questions: (a, table) => {
      // Defaults from the first data column (the runner bins every column with
      // the same settings, so one column's scale is the honest starting point).
      const values = table.numeric[0]?.values ?? [];
      const min = values.length ? minOf(values) : 0;
      const max = values.length ? maxOf(values) : 0;
      const k = sturgesCount(Math.max(values.length, 2));
      const width = niceWidthUp((max - min) / k);
      const mode = a.binMode as string | undefined;
      return [
        ...someSets(table, 1),
        choice("binMode", "How should the values be grouped into bins?", [
          ["auto", "Automatic (Sturges' rule)"],
          ["width", "Bin width"],
          ["count", "Number of bins"],
        ]),
        mode === "width" && {
          id: "binWidth",
          ask: "Each bin covers this range of values.",
          kind: "number",
          label: "Bin width",
          initial: width,
          // F6 (v1.5.0): no validation at all — 0/negative sailed through
          // to a runner error after Run. The error blocks Next/Run before
          // either, in the runner's own wording.
          validate: (v) => (v > 0 ? undefined : "The bin width must be greater than 0."),
        },
        mode === "count" && {
          id: "binCount",
          ask: "Split the range into this many bins of equal width.",
          kind: "number",
          label: "Number of bins",
          initial: k,
          min: 2,
          max: 100,
          // F5 (v1.5.0): min/max are input hints only — without `validate`,
          // 1 sailed through to a runner error after Run and 101–10000 were
          // silently accepted. The error blocks Next/Run before either.
          validate: (v) =>
            Number.isInteger(v) && v >= 2 && v <= 100
              ? undefined
              : "The number of bins must be a whole number between 2 and 100.",
        },
        (mode === "width" || mode === "count") && {
          id: "startAt",
          ask: "The lower edge of the first bin.",
          kind: "number",
          label: "First bin starts at",
          initial: mode === "width" ? floorToWidth(min, (a.binWidth as number | undefined) ?? width) : min,
        },
      ];
    },
    finish: (a) => ({
      type: "frequency-distribution",
      params: withSets(a, {
        binMode: (a.binMode as FrequencyDistributionParams["binMode"] | undefined) ?? "auto",
        ...(a.binMode === "width"
          ? { binWidth: a.binWidth as number, startAt: a.startAt as number }
          : a.binMode === "count"
            ? { binCount: a.binCount as number, startAt: a.startAt as number }
            : {}),
      }),
    }),
  },

  // Transform data (v2, item 1; extended 1.9, seq 341): one function applied
  // to every value of the chosen columns. Prism's standard set (log10, ln,
  // log2, sqrt, reciprocal, exp, square) plus the arithmetic transforms
  // (seq 205) and the rest of Prism's documented set (seq 341): logit,
  // probit, rank, zscore, trig, ABS, Y+Random, rounding, Y^K, 10^Y, 2^Y,
  // −log10, log-log (seq 385: log10 of both X and Y), the X/Y cross-column functions (XY tables only — there is no X
  // column to pair with on other tables), X transforms + interchange (XY),
  // a K per data set, error-bar handling on summary tables, and
  // user-defined transforms (one formula line per data set, `;`-separated) —
  // plus Lineweaver-Burk (seq 384), the double-reciprocal re-plot: Y
  // through `lineweaver-burk`, X through the `xFn` path with `reciprocal`.
  // Eadie-Hofstee (seq 380) is an X transform — X becomes Y/X, Y unchanged —
  // so it asks no transform-X or interchange question.

  // A value the function is undefined for is left blank in the results
  // sheet, never NaN — the runner states the reason in its notes.
  "transform-data": {
    questions: (a, table, type) => {
      const fn = (a.function as TransformFunction | undefined) ?? "log10";
      const { xName, ySetNames } = transformXY(table, type);
      const chosen = chosenSets(a) ?? ySetNames;
      const setsQ: Question[] =
        ySetNames.length <= 1
          ? []
          : [{ id: "sets", ask: "Choose the data sets to analyze.", kind: "names", options: ySetNames, min: 1 }];
      const kValidate = (f: TransformFunction) => (v: number): string | undefined => {
        if (f === "round-k" && (!Number.isInteger(v) || v < 0 || v > 15))
          return "K must be a whole number from 0 to 15 for rounding.";
        if (f === "y-plus-random" && v <= 0) return "K must be greater than 0 — K is the noise SD.";
        if (f === "y-divided-by-k" && v === 0) return "K must not be 0 for Y/K — dividing by 0 is undefined.";
        return undefined;
      };
      const kQuestion = (id: string, ask: string, f: TransformFunction): Question => ({
        id,
        ask,
        kind: "number",
        label: "Constant K",
        initial: 1,
        validate: kValidate(f),
      });
      // The Y function: the full set, but the cross-column functions only
      // where an X column exists to pair with (an XY table with X values).
      const fnOptions: [string, string][] = [
        ["log10", "log10(Y) — logarithm, base 10"],
        ["ln", "ln(Y) — natural logarithm"],
        ["log2", "log2(Y) — logarithm, base 2"],
        ["sqrt", "sqrt(Y) — square root"],
        ["reciprocal", "1/Y — reciprocal"],
        ["lineweaver-burk", "Lineweaver-Burk — 1/Y, the double-reciprocal re-plot (transform X with 1/X too)"],
        ["exp", "exp(Y) — e to the power of Y"],
        ["square", "Y² — square"],
        ["y-plus-k", "Y+K — add a constant to every value"],
        ["y-minus-k", "Y−K — subtract a constant from every value"],
        ["y-times-k", "Y×K — multiply every value by a constant"],
        ["y-divided-by-k", "Y/K — divide every value by a constant"],
        ["k-minus-y", "K−Y — subtract every value from a constant"],
        ["k-divided-by-y", "K/Y — divide a constant by every value"],
        ["logit", "logit(Y) — ln(Y/(1−Y)), for proportions"],
        ["probit", "probit(Y) — Φ⁻¹(Y)+5, for proportions"],
        ["rank", "rank(Y) — smallest value = 1"],
        ["zscore", "zscore(Y) — standard deviations from the mean"],
        ["sin", "sin(Y) — sine (radians)"],
        ["cos", "cos(Y) — cosine (radians)"],
        ["tan", "tan(Y) — tangent (radians)"],
        ["arcsin", "arcsin(Y) — inverse sine (radians)"],
        ["abs", "|Y| — absolute value"],
        ["y-plus-random", "Y+Random — add Gaussian noise (SD = K)"],
        ["round-k", "round(Y, K) — round to K digits after the decimal"],
        ["y-power-k", "Y^K — raise every value to the power K"],
        ["ten-power-y", "10^Y — 10 to the power of Y"],
        ["two-power-y", "2^Y — 2 to the power of Y"],
        ["neg-log10", "−log10(Y) — negative logarithm, base 10"],
        ["log-log", "log-log — log10 of both X and Y"],
        ["hill-plot", "Hill plot — log10(Y/(Ymax−Y)), for dose-response data"],
        ...(xName
          ? ([
              ["x-divided-by-y", "X/Y — divide X by Y"],
              ["y-divided-by-x", "Y/X — divide Y by X"],
              ["eadie-hofstee", "Eadie-Hofstee — plot Y against Y/X (X becomes Y/X; Y unchanged)"],
              ["y-minus-x", "Y−X — subtract X from Y"],
              ["y-plus-x", "Y+X — add X to Y"],
              ["y-times-x", "Y×X — multiply Y by X"],
              ["x-minus-y", "X−Y — subtract Y from X"],
              ["hanes-woolf", "Hanes-Woolf — X/Y, for enzyme kinetics"],
              ["scatchard", "Scatchard — Y/X vs Y (bound/free vs bound)"],
            ] as [string, string][])
          : []),
        ["user-defined", "User-defined — write your own formula"],
      ];
      // The X function takes any built-in function (a user-defined transform
      // applies to the Y values only — the runner refuses it for X). Log-log
      // is not offered for X: as an X function it is just log10, which the
      // list already has (the runner still accepts it directly).
      const xFnOptions = fnOptions.filter(([v]) => v !== "user-defined" && v !== "log-log");
      const xFn = (a.xFunction as TransformFunction | undefined) ?? "log10";
      return [
        ...setsQ,
        choice("function", "Which function should be applied to the values?", fnOptions),
        isKTransform(fn) &&
          chosen.length > 1 &&
          choice("kMode", "One K for every data set, or a different K per data set?", [
            ["same", "Same K for every data set"],
            ["per-dataset", "A different K for each data set"],
          ]),
        isKTransform(fn) &&
          (chosen.length <= 1 || a.kMode !== "per-dataset") &&
          kQuestion("constant", "What is the constant K to apply?", fn),
        ...(isKTransform(fn) && chosen.length > 1 && a.kMode === "per-dataset"
          ? // One K question per unique data-set name: two columns can share
            // a name ("Control" twice), and two `k:Control` questions would
            // share one answer slot — the second pre-filling from the first.
            // `finish` collapses to one `constants[name]` entry anyway, so
            // asking once per name is the only coherent behaviour.
            [...new Set(chosen)].map((name) => kQuestion(`k:${name}`, `What is K for data set “${name}”?`, fn))
          : []),
        // The Hill plot (seq 383): Ymax is the maximum response — Y becomes
        // log10(Y/(Ymax−Y)). Prefilled 100 (the usual case: Y as a percent
        // of the maximum); change it when Y is not a percent.
        fn === "hill-plot" && {
          id: "ymax",
          ask: "What is Ymax — the maximum response?",
          kind: "number",
          label: "Ymax",
          initial: 100,
          validate: (v: number): string | undefined =>
            !Number.isFinite(v) || v <= 0 ? "Ymax must be a number greater than 0." : undefined,
        },
        fn === "user-defined" && {
          id: "formula",
          ask: "Write the transform as a formula — one line per data set, separated by “;”, with an optional designator such as <B> or <~A> at the start of a line.",
          kind: "text",
          label: "Formula",
          initial: "",
          placeholder: "Y = IF(Y<0, Y, Y*Y)",
          parse: (text: string) => {
            const r = parseUserFormula(text, table.columns);
            return "error" in r ? { error: r.error } : {};
          },
        },
        table.summary !== "replicates" &&
          choice("errorMode", "This table holds pre-calculated means and error bars. How should the error bars be handled?", [
            ["mean-only", "Transform the mean only — the error bars stay as they are"],
            ["erase", "Erase the error bars"],
            ["to-ci", "Convert the error bars to 95% confidence intervals first, then transform both ends"],
          ]),
        // The Hill plot's X units (seq 383): concentrations take log10(X);
        // log(concentration) leaves X as it is. The generic X-function
        // questions below are hidden for the Hill plot — xIsLog governs X.
        // Eadie-Hofstee (seq 380) already transforms X (and an interchange
        // would fight it), so those questions are hidden for it too.
        xName !== undefined &&
          fn === "hill-plot" &&
          choice("xUnits", "Were the X values entered as concentrations or as log(concentration)?", [
            ["concentrations", "Concentrations — take log10(X)"],
            ["log", "log(concentration) — leave X as it is"],
          ]),
        xName !== undefined &&
          fn !== "hill-plot" &&
          fn !== "eadie-hofstee" &&
          // Scatchard rewrites X itself (X becomes Y), so there is no
          // separate X function to ask about (seq 386).
          fn !== "scatchard" &&
          choice("transformX", "Transform the X values too?", [
            ["no", "No — leave the X values as they are"],
            ["yes", "Yes — apply a function to the X values as well"],
          ]),
        xName !== undefined &&
          fn !== "hill-plot" &&
          fn !== "eadie-hofstee" &&
          a.transformX === "yes" &&
          choice("xFunction", "Which function should be applied to the X values?", xFnOptions),
        xName !== undefined &&
          fn !== "hill-plot" &&
          fn !== "eadie-hofstee" &&
          a.transformX === "yes" &&
          isKTransform(xFn) &&
          kQuestion("xConstant", "What is the constant K for the X values?", xFn),
        xName !== undefined &&
          fn !== "hill-plot" &&
          fn !== "eadie-hofstee" &&
          choice("interchange", "Interchange X and Y before transforming?", [
            ["no", "No — transform Y with the chosen function"],
            ["yes", "Yes — swap X and Y first (the Y function applies to the old X values)"],
          ]),
      ];
    },
    finish: (a, table, type) => {
      const fn = (a.function as TransformFunction | undefined) ?? "log10";
      const { xName, ySetNames } = transformXY(table, type);
      // Log-log (seq 385) transforms both axes: unless the user said not to
      // touch X, the X values go through the existing xFn path with log10 —
      // the same function the Y values get. An explicit X choice wins.
      const xFn =
        a.transformX === "yes"
          ? ((a.xFunction as TransformFunction | undefined) ?? "log10")
          : fn === "log-log" && xName !== undefined && a.transformX !== "no"
            ? "log10"
            : undefined;
      const interchange = xName !== undefined && a.interchange === "yes";
      const needsX =
        xName !== undefined &&
        (isCrossTransform(fn) || xFn !== undefined || interchange || fn === "user-defined" || fn === "log-log" || fn === "hill-plot");
      const params: { function: TransformFunction } & Partial<TransformDataParams> = { function: fn };
      // The K: one constant, or one per data set (keyed by data-set name);
      // the X column's K joins the per-set map under the X column's name.
      const constants: Record<string, number> = {};
      if (isKTransform(fn) && a.kMode === "per-dataset") {
        const chosen = chosenSets(a) ?? ySetNames;
        // Dedupe, as for the questions above: a repeated name asks once
        // and yields one `constants[name]` entry.
        [...new Set(chosen)].forEach((name) => {
          const k = a[`k:${name}`] as number | undefined;
          if (k !== undefined) constants[name] = k;
        });
      } else if (isKTransform(fn) && a.constant !== undefined) {
        params.constant = a.constant as number;
      }
      if (xFn !== undefined && isKTransform(xFn) && a.xConstant !== undefined && xName) {
        constants[xName] = a.xConstant as number;
      }
      if (Object.keys(constants).length > 0) params.constants = constants;
      if (fn === "user-defined" && a.formula !== undefined) params.formula = a.formula as string;
      if (fn === "hill-plot") {
        if (a.ymax !== undefined) params.ymax = a.ymax as number;
        if (a.xUnits === "log") params.xIsLog = true;
      }
      if (a.errorMode !== undefined) params.errorMode = a.errorMode as TransformDataParams["errorMode"];
      if (xFn !== undefined) params.xFunction = xFn;
      if (interchange) params.interchange = true;
      if (needsX && xName) params.x = xName;
      const out = withSets(a, params) as typeof params & { sets?: string[] };
      // The X column travels with the run when it is needed: setColumns only
      // keeps the chosen sets, so name it alongside them (unless every set
      // is in play, when it travels anyway).
      if (needsX && xName && out.sets && !out.sets.includes(xName)) {
        return { type: "transform-data", params: { ...out, sets: [...out.sets, xName] } };
      }
      return { type: "transform-data", params: out };
    },
  },
  // Transform concentrations (v2): one numeric column (an XY table's X
  // dose column, or any Y / Column-table column) between molar units.
  // The target list leaves the source unit out — converting a unit to
  // itself is a no-op, not a conversion. Mass units are not offered:
  // they need a molecular weight this operation does not collect.
  "transform-concentrations": {
    questions: (a, table) => {
      const units: [string, string][] = CONCENTRATION_UNITS.map((u) => [u, u]);
      return [
        choice(
          "column",
          "Which column holds the concentrations to convert?",
          names(dataNames(table)),
          false,
          "This table has no numeric column to convert. Enter concentrations in a column first.",
        ),
        choice("fromUnit", "Which unit are the values in now?", units),
        choice(
          "toUnit",
          "Which unit should they be converted to?",
          units.filter(([u]) => u !== a.fromUnit),
        ),
      ];
    },
    finish: (a) => ({
      type: "transform-concentrations",
      params: {
        column: a.column as string,
        fromUnit: a.fromUnit as ConcentrationUnit,
        toUnit: a.toUnit as ConcentrationUnit,
      } as TransformConcentrationsParams,
    }),
  },

  "bland-altman": {
    questions: (a, table, tableType) => {
      // On an XY table the X column is the independent variable (time,
      // dose…) — not a measurement method. Offering it as a "method" let
      // the wizard present an X − Y difference's bias/limits as a method
      // comparison, which is scientifically meaningless, so only the Y
      // columns are methods there. A column table has no X, so every
      // numeric column stays a method.
      const isXY = tableType === "xy";
      const methods = isXY ? yNames(table) : dataNames(table);
      return [
        choice("first", "Which column is the first method?", names(methods)),
        choice(
          "second",
          "Which column is the second method? The difference is computed as first − second.",
          names(methods.filter((n) => n !== a.first)),
          false,
          isXY
            ? "This table has only one Y data set, so there is no second method to choose. Add another Y column first."
            : "This table has only one numeric column, so there is no second method to choose. Add another numeric column first.",
        ),
      ];
    },
    finish: (a) => ({ type: "bland-altman", params: { sets: [a.first as string, a.second as string] } }),
    checklist: () => CHECKLISTS["bland-altman"],
  },

  // Meta-analysis: first chosen column = effect sizes, second = SEs;
  // row titles name the studies.
  "meta-analysis": {
    questions: (_, table) => [
      {
        id: "sets",
        ask: "Which columns hold the studies? Pick the effect-size column first, then its standard-error column. Each row is one study (row titles name them); for ratio measures enter the log ratio.",
        kind: "names",
        options: dataNames(table),
        min: 2,
        max: 2,
        initial: dataNames(table).slice(0, 2),
      },
      choice("method", "Pooling model?", [
        ["reml", "Random-effects (REML) — recommended when studies differ"],
        ["dl", "Random-effects (DerSimonian-Laird)"],
        ["fixed", "Fixed-effects (one true effect)"],
      ]),
    ],
    finish: (a) => ({
      type: "meta-analysis",
      params: { ...withSets(a), method: (a.method as "fixed" | "dl" | "reml" | undefined) ?? "reml" },
    }),
    checklist: () => CHECKLISTS["meta-analysis"],
  },

  // ICC (plane30 lane D): each chosen column is one rater/method/occasion
  // measuring the same subjects (rows). On an XY table the X column is not
  // a rater, so only the Y columns are offered (the Bland-Altman rule).
  icc: {
    questions: (_, table, tableType) => {
      const raters = tableType === "xy" ? yNames(table) : dataNames(table);
      return [
        {
          id: "sets",
          ask: "Which columns are the raters, methods or occasions? Each one measures the same subjects (rows), so at least two columns are needed.",
          kind: "names",
          options: raters,
          min: 2,
        },
      ];
    },
    finish: (a) => ({ type: "icc", params: withSets(a) }),
    checklist: () => CHECKLISTS.icc,
  },

  // Kappa (plane30 lane D): each chosen column is one rater's category
  // ratings (text or numeric codes — every non-label column is offered).
  // Two raters give Cohen's kappa; three or more give Fleiss' kappa.
  kappa: {
    questions: (_, table, tableType) => {
      // On an XY table the X set is not a rater; every Y set is offered
      // — yNames would drop text rating columns (it keeps only sets
      // holding numbers), leaving a text-ratings kappa unaskable.
      const raters =
        tableType === "xy"
          ? table.sets.slice(1).filter((s) => !isLabel(table, s.name)).map((s) => s.name)
          : table.columns.filter((c) => !isLabel(table, c.name)).map((c) => c.name);
      return [
        {
          id: "sets",
          ask: "Which columns hold the raters' category ratings? Two columns give Cohen's kappa; three or more give Fleiss' kappa.",
          kind: "names",
          options: raters,
          min: 2,
        },
      ];
    },
    finish: (a) => ({ type: "kappa", params: withSets(a) }),
    checklist: () => CHECKLISTS.kappa,
  },

  "roc-curve": {
    questions: (a, table) => {
      // The truth column may be text ("Diseased"/"Healthy"), so it is picked
      // among all columns; the score must hold numbers.
      const truthCol = table.columns.find((c) => c.name === a.truth) ?? table.columns[0];
      const distinct = truthCol ? distinctTruthValues(truthCol) : [];
      // The default positive class is the largest value, so it comes first
      // (the wizard pre-selects the first option); the question says so, so
      // a text-outcome user picks deliberately.
      const ordered = [...distinct].sort((x, y) => {
        const nx = Number(x);
        const ny = Number(y);
        if (Number.isFinite(nx) && Number.isFinite(ny)) return ny - nx;
        return y.localeCompare(x);
      });
      return [
        choice(
          "truth",
          "Which column holds the known outcome (e.g. diseased / healthy)?",
          names(table.columns.map((c) => c.name)),
        ),
        choice(
          "score",
          "Which column holds the test score?",
          names(dataNames(table).filter((n) => n !== a.truth)),
          false,
          "The truth column is the table's only numeric column, so no column is left to hold the test score. Go back and choose a text column as the truth, or add another numeric column.",
        ),
        distinct.length > 0 &&
          choice(
            "positive",
            "Which outcome value counts as positive (diseased)? The largest value is the default.",
            names(ordered),
          ),
      ];
    },
    finish: (a, table) => {
      const truthCol = table.columns.find((c) => c.name === a.truth);
      const distinct = truthCol ? distinctTruthValues(truthCol) : [];
      const numeric = distinct.length > 0 && distinct.every((v) => Number.isFinite(Number(v)));
      return {
        type: "roc-curve",
        params: {
          truth: a.truth as string,
          score: a.score as string,
          positive: a.positive === undefined ? undefined : numeric ? Number(a.positive) : (a.positive as string),
        },
      };
    },
    checklist: () => CHECKLISTS["roc-curve"],
  },

  // Monte Carlo (plan 22, sub-task b): repeat a chosen analysis on simulated
  // data. v1 repeats only the five targets below — each one's per-repeat
  // statistic has a one-call in-R `replicate()` form, so 10,000 repeats take
  // seconds, not minutes (a per-repeat round-trip would take ~5 min). The
  // simulation is Gaussian per data set, with each set's mean/SD defaulting
  // to its observed mean/SD (a parametric bootstrap) — set the means to the
  // effect you want to test (e.g. two groups 0 and 0.5 apart, SD 1) and the
  // "% P < 0.05" row reads the power. Tails are two-sided in v1; Grouped
  // tables have no v1 target (two-way ANOVA is a follow-on), so the picker
  // does not offer Monte Carlo there.
  "monte-carlo": {
    questions: (a, table, tableType) => {
      const isXY = tableType === "xy";
      const isGrouped = tableType === "grouped";
      // Seq 204: a grouped table repeats its two-way ANOVA; an XY table
      // also repeats a nonlinear fit, alongside the regression and the
      // correlation. The column targets are unchanged.
      const targets: [string, string][] = isGrouped
        ? [["two-way-anova", "Two-way ANOVA (repeat its F test)"]]
        : isXY
          ? [
              ["linear-regression", "Linear regression (repeat its slope)"],
              ["correlation", "Correlation (repeat its r)"],
              ["nonlinear-regression", "Nonlinear regression (repeat a fitted parameter)"],
            ]
          : [
              ["compare-two-groups", "Compare two groups (repeat its t test)"],
              ["one-sample-t", "Compare one group to a value (repeat its t test)"],
              ["descriptive-statistics", "Descriptive statistics (repeat its mean)"],
              ["paired-t", "Paired t test (repeat its t test on the paired differences)"],
              ["one-way-anova", "One-way ANOVA (repeat its F test)"],
            ];
      const target = (a.target as MonteCarloTarget | undefined) ?? (targets[0][0] as MonteCarloTarget);
      const statistics = MONTE_CARLO_TARGET_STATISTICS[target];
      const statistic = (a.statistic as MonteCarloStatistic | undefined) ?? statistics[0];
      const isTTarget =
        target === "compare-two-groups" || target === "one-sample-t" || target === "paired-t";
      // Seq 204: the nonlinear target's curve (a stale answer naming a
      // model the Monte Carlo cannot refit falls back to the first) and
      // the parameter it summarises; the two-way target's cells.
      const nonlinearModel =
        target === "nonlinear-regression"
          ? (MONTE_CARLO_NONLINEAR_MODELS as readonly string[]).includes(a.nonlinearModel as string)
            ? (a.nonlinearModel as NonlinearModel)
            : MONTE_CARLO_NONLINEAR_MODELS[0]!
          : undefined;
      const nonlinearTerms = nonlinearModel ? modelSpec(nonlinearModel).terms : [];
      const twoWayCells = target === "two-way-anova" ? groupedCells(table.columns, table.titles) : [];
      const twoWaySimCells = twoWayCells.filter((c) => c.values.length > 0);
      // The data sets the repeats simulate: compare-two-groups / paired-t
      // take the two chosen (or first two) columns; one-way ANOVA takes
      // every chosen column; one-sample-t / descriptive-statistics the one
      // chosen column; the XY targets the chosen Y series; two-way ANOVA
      // takes every cell holding data, by its "Group (Row)" label.
      const dataCols = dataNames(table);
      const yCols = yNames(table);
      const groupNames: string[] =
        target === "two-way-anova"
          ? twoWaySimCells.map((c) => c.label)
          : target === "compare-two-groups" || target === "paired-t"
            ? (chosenSets(a) ?? dataCols.slice(0, 2))
            : target === "one-way-anova"
              ? (chosenSets(a) ?? dataCols)
              : target === "one-sample-t" || target === "descriptive-statistics"
                ? [(a.group as string | undefined) ?? dataCols[0]].filter((n): n is string => n !== undefined)
                : [(a.y as string | undefined) ?? yCols[0]].filter((n): n is string => n !== undefined);
      // Paired-t simulates the differences, not the two columns — so it
      // asks for the difference mean/SD (observed values as the start),
      // where the other targets ask per-column. Nonlinear regression
      // simulates around the fitted curve, not from a mean/SD — so it
      // asks for neither.
      const pairedDiff =
        target === "paired-t"
          ? pairedDifferences(
              table.numeric.find((c) => c.name === groupNames[0]) ?? { byRow: [] },
              table.numeric.find((c) => c.name === groupNames[1]) ?? { byRow: [] },
            )
          : [];
      const { mean: diffMean, sd: diffSd } = meanSd(pairedDiff);
      const simGroups: { name: string; values: number[]; showObserved: boolean }[] =
        target === "paired-t" || target === "nonlinear-regression"
          ? []
          : target === "two-way-anova"
            ? twoWaySimCells.map(({ label, values }) => ({ name: label, values, showObserved: true }))
            : groupNames.map((name) => {
                const column = table.numeric.find((c) => c.name === name);
                return { name, values: column?.values ?? [], showObserved: column !== undefined };
              });
      const simQuestions: (Question | false)[] =
        target === "paired-t"
          ? [
              {
                id: "differenceMean",
                ask: `Mean difference to simulate (observed ${round6(diffMean)})? Set it to the effect you want to test.`,
                kind: "number",
                label: "Mean difference",
                initial: round6(diffMean),
              },
              {
                id: "differenceSd",
                ask: `SD of the differences to simulate (observed ${round6(diffSd)})?`,
                kind: "number",
                label: "SD of the differences",
                initial: round6(diffSd),
                validate: (v: number) => (v > 0 ? undefined : "The SD must be greater than 0."),
              },
            ]
          : simGroups.flatMap(({ name, values, showObserved }): (Question | false)[] => {
              const { mean, sd } = meanSd(values);
              const observed = showObserved ? ` (observed ${round6(mean)} ± ${round6(sd)})` : "";
              return [
                {
                  id: `mean:${name}`,
                  ask: `Mean to simulate for “${name}”${observed}? Set it to the effect you want to test.`,
                  kind: "number",
                  label: `Mean for “${name}”`,
                  initial: round6(mean),
                },
                {
                  id: `sd:${name}`,
                  ask: `SD to simulate for “${name}”${observed}?`,
                  kind: "number",
                  label: `SD for “${name}”`,
                  initial: round6(sd),
                  validate: (v) => (v > 0 ? undefined : "The SD must be greater than 0."),
                },
              ];
            });
      return [
        choice(
          "target",
          "Which analysis should be repeated? Each repeat draws new simulated data for the data sets below and runs the analysis on it.",
          targets,
        ),
        choice("simulationDistribution", "What distribution should the simulated values come from?", [
          ["gaussian", "Gaussian — the usual bell curve"],
          ["t", "Student's t — wider scatter, more outliers"],
        ]),
        a.simulationDistribution === "t" && {
          id: "simulationDf",
          ask: "Degrees of freedom for the t simulation? Lower df means wider scatter (5 is a good middle ground).",
          kind: "number",
          label: "Degrees of freedom",
          initial: 5,
          validate: (v: number) =>
            v > 2
              ? undefined
              : "Degrees of freedom must be greater than 2 — at df ≤ 2 the t distribution has no finite SD to simulate from.",
        },
        statistics.length > 1 &&
          choice(
            "statistic",
            "Which result should be summarised across the repeats?",
            statistics.map((s): [string, string] => [s, s]),
          ),
        isTTarget &&
          statistic === "P value" &&
          choice("tails", "One- or two-sided P value?", [
            ["two-sided", "Two-sided"],
            ["less", "One-sided — the first group (or mean) is less"],
            ["greater", "One-sided — the first group (or mean) is greater"],
          ]),
        target === "nonlinear-regression" &&
          choice(
            "nonlinearModel",
            "Which curve should be refitted on each repeat? Each repeat draws fresh Y values around the fitted curve and refits it.",
            MONTE_CARLO_NONLINEAR_MODELS.map((m): [string, string] => [m, MODEL_LABEL[m]]),
          ),
        target === "nonlinear-regression" &&
          nonlinearTerms.length > 1 &&
          choice(
            "nonlinearParameter",
            "Which fitted parameter should be summarised across the repeats?",
            nonlinearTerms.map((t): [string, string] => [t, termLabel(t)]),
          ),
        target === "two-way-anova" &&
          choice("anovaEffect", "Which effect should be summarised across the repeats?", [
            ["group", "Column groups"],
            ["row", "Rows"],
            ["interaction", "Interaction (groups × rows)"],
          ]),
        ...(target === "compare-two-groups"
          ? [
              ...twoSets(a, table),
              choice("equalVariance", "Assume the two groups have equal variances?", [
                ["yes", "Yes — Student's t test"],
                ["no", "No — Welch's t test"],
              ]),
            ]
          : []),
        ...(target === "paired-t" ? [...twoSets(a, table)] : []),
        ...(target === "one-way-anova" ? someSets(table, 2) : []),
        (target === "one-sample-t" || target === "descriptive-statistics") &&
          dataCols.length > 1 &&
          choice("group", "Which data set should be repeated?", names(dataCols)),
        target === "one-sample-t" && {
          id: "hypotheticalValue",
          ask: "Which hypothetical value should each repeat be tested against?",
          kind: "number",
          label: "Hypothetical value",
          initial: 0,
        },
        (target === "linear-regression" || target === "correlation" || target === "nonlinear-regression") &&
          choice("y", "Which Y data set should be simulated?", names(yCols)),
        target === "correlation" &&
          choice("method", "Which correlation coefficient should be repeated?", [
            ["pearson", "Pearson (parametric)"],
            ["spearman", "Spearman (non-parametric)"],
          ]),
        ...simQuestions,
        {
          id: "repeats",
          ask: "How many times should the analysis be repeated? More repeats give a steadier power estimate; 1,000 is usually enough, 10,000 takes ~15–25 seconds.",
          kind: "number",
          label: "Repeats",
          initial: 1000,
          min: MONTE_CARLO_REPEATS.min,
          max: MONTE_CARLO_REPEATS.max,
          validate: (v) =>
            !Number.isInteger(v)
              ? "Repeats must be a whole number."
              : v < MONTE_CARLO_REPEATS.min || v > MONTE_CARLO_REPEATS.max
                ? `Repeats must be from ${MONTE_CARLO_REPEATS.min} to ${MONTE_CARLO_REPEATS.max}.`
                : undefined,
        },
        {
          id: "seed",
          ask: "Seed for the simulation — the same seed + same settings reproduce the same repeats.",
          kind: "number",
          label: "Seed",
          initial: 42,
          validate: (v) => (Number.isInteger(v) ? undefined : "The seed must be a whole number."),
        },
      ];
    },
    finish: (a, table, tableType) => {
      const isXY = tableType === "xy";
      const isGrouped = tableType === "grouped";
      const target = (a.target as MonteCarloTarget | undefined) ??
        (isGrouped ? "two-way-anova" : isXY ? "linear-regression" : "compare-two-groups");
      const statistics = MONTE_CARLO_TARGET_STATISTICS[target];
      const statistic = (a.statistic as MonteCarloStatistic | undefined) ?? statistics[0];
      const isTTarget =
        target === "compare-two-groups" || target === "one-sample-t" || target === "paired-t";
      const dataCols = dataNames(table);
      const yCols = yNames(table);
      const groupNames: string[] =
        target === "two-way-anova"
          ? groupedCells(table.columns, table.titles)
              .filter((c) => c.values.length > 0)
              .map((c) => c.label)
          : target === "compare-two-groups" || target === "paired-t"
            ? (chosenSets(a) ?? dataCols.slice(0, 2))
            : target === "one-way-anova"
              ? (chosenSets(a) ?? dataCols)
              : target === "one-sample-t" || target === "descriptive-statistics"
                ? [(a.group as string | undefined) ?? dataCols[0]]
                : [(a.y as string | undefined) ?? yCols[0]];
      // Seq 204: the nonlinear target's curve and parameter (a stale
      // answer falls back like the questions do), and the two-way
      // target's effect.
      const nonlinearModel =
        target === "nonlinear-regression"
          ? (MONTE_CARLO_NONLINEAR_MODELS as readonly string[]).includes(a.nonlinearModel as string)
            ? (a.nonlinearModel as NonlinearModel)
            : MONTE_CARLO_NONLINEAR_MODELS[0]!
          : undefined;
      const groupMeans: Record<string, number> = {};
      const groupSds: Record<string, number> = {};
      // Paired-t simulates the differences, so its overrides are the
      // difference mean/SD — not per-column groupMeans/groupSds.
      if (target !== "paired-t") {
        for (const name of groupNames) {
          if (typeof a[`mean:${name}`] === "number") groupMeans[name] = a[`mean:${name}`] as number;
          if (typeof a[`sd:${name}`] === "number") groupSds[name] = a[`sd:${name}`] as number;
        }
      }
      const simulationDistribution =
        (a.simulationDistribution as MonteCarloSimulationDistribution | undefined) ?? "gaussian";
      return {
        type: "monte-carlo",
        params: withSets(a, {
          targetAnalysis: target,
          summaryStatistic: statistic,
          repeats: a.repeats as number,
          seed: a.seed as number,
          groupMeans,
          groupSds,
          simulationDistribution,
          ...(simulationDistribution === "t" ? { simulationDf: a.simulationDf as number } : {}),
          ...(isTTarget && statistic === "P value"
            ? { tails: (a.tails as MonteCarloParams["tails"] | undefined) ?? "two-sided" }
            : {}),
          ...(target === "compare-two-groups" ? { equalVariance: a.equalVariance !== "no" } : {}),
          ...(target === "one-sample-t" ? { hypotheticalValue: a.hypotheticalValue as number } : {}),
          ...(target === "paired-t"
            ? {
                differenceMean: a.differenceMean as number,
                differenceSd: a.differenceSd as number,
              }
            : {}),
          ...(target === "one-sample-t" || target === "descriptive-statistics"
            ? { sets: groupNames }
            : {}),
          ...(target === "linear-regression" || target === "correlation" || target === "nonlinear-regression"
            ? { y: groupNames[0] }
            : {}),
          ...(target === "correlation" ? { method: (a.method as "pearson" | "spearman" | undefined) ?? "pearson" } : {}),
          ...(target === "nonlinear-regression"
            ? {
                nonlinearModel,
                nonlinearParameter:
                  (a.nonlinearParameter as string | undefined) ??
                  defaultNonlinearParameter(nonlinearModel!),
              }
            : {}),
          ...(target === "two-way-anova"
            ? { anovaEffect: (a.anovaEffect as MonteCarloAnovaEffect | undefined) ?? "group" }
            : {}),
        }),
      };
    },
  },
};
