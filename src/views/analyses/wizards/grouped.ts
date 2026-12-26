// Grouped, nested, multiple t-tests, and contingency table analysis wizards.
import { FACTOR_LIST_CAP } from "../../../lib/factor-names";
import { andList } from "../../../lib/format";
import { GOF_EXPECTED_MODES, ROUT_Q, routQError } from "../../../stats/types";
import { dataGroups, pairedGroups } from "../../../stats/column/base";

import type {
  AnalysisPickerValue,
  ChiSquareGofParams,
  ChiSquareParams,
  MultipleTTestsParams,
  NestedAnovaParams,
  ThreeWayAnovaParams,
  TwoWayAnovaParams,
} from "../../../stats/types";
import { parseExpectedValues, type Wizard } from "./types";
import {
  PAIRED,
  cellNames,
  chosenSets,
  choice,
  contingencyShape,
  dataRows,
  fdrParams,
  fdrQuestions,
  names,
  oneSet,
  pairLabels,
  replicated,
  setNames,
  someSets,
  threeWayControlOptions,
  twoSets,
  withOneSet,
  withSets,
} from "./shared";
import { CHECKLISTS } from "./checklists";

import { ofSummaries } from "./params-to-answers";

export const GROUPED_WIZARDS: Partial<Record<AnalysisPickerValue, Wizard>> = {
  "two-way-anova": {
    // One value per cell: only the ordinary ANOVA, without comparisons (see two-way-anova.ts).
    questions: (a, table) => {
      const summaries = ofSummaries(table);
      const repl = summaries || replicated(table);
      const design = summaries ? "ordinary" : a.design;
      return [
      ...someSets(table, 2),
      repl &&
        !summaries &&
        choice("design", "Which two-way ANOVA? Each compares the groups, the rows and their interaction.", [
          ["ordinary", "Ordinary two-way ANOVA (parametric)"],
          ["repeated-measures", "Repeated-measures (matched by row, parametric)"],
          ["nonparametric", "Scheirer-Ray-Hare test (non-parametric)"],
        ]),
      repl &&
          design === "repeated-measures" &&
        choice("sphericity", "Assume sphericity (equal variability of the differences between rows)?", [
          ["no", "No — Geisser-Greenhouse correction (recommended)"],
          ["yes", "Yes — no correction"],
        ]),
      repl &&
          design !== "nonparametric" &&
        choice("posthoc", "Run multiple comparisons? Only meaningful if the ANOVA is significant.", [
          ["none", "No — just the ANOVA table"],
          ["tukey", "Yes — Tukey's"],
          ...(design === "repeated-measures"
            ? []
            : ([["dunnett", "Yes, each against a control — Dunnett's test"]] as [string, string][])),
          ["bonferroni", "Yes — Bonferroni"],
          ["sidak", "Yes — Šídák"],
          ["holm-sidak", "Yes — Holm–Šídák"],
          ["lsd", "Yes — Fisher's LSD (uncorrected)"],
          ...(design === "repeated-measures"
            ? []
            : ([["games-howell", "Yes — Games-Howell test (without assuming equal SDs)"]] as [string, string][])),
          ["fdr", "Yes — False discovery rate (Benjamini-Hochberg)"],
        ]),
      repl &&
          design !== "nonparametric" &&
        a.posthoc !== undefined &&
        a.posthoc !== "none" &&
        choice("posthocTarget", "Compare which?", [
          ["groups", "Groups within each row"],
          ["rows", "Rows within each group"],
          // Cell and marginal-mean comparisons need the ordinary design's
          // pooled residual — a repeated-measures comparison has no single
          // error term for them (see two-way-anova.ts).
          ...(design === "repeated-measures"
            ? []
            : ([
                ["cells", "Every cell mean against every other"],
                ["group-means", "Group means, averaged over rows"],
                ["row-means", "Row means, averaged over groups"],
              ] as [string, string][])),
        ]),
      repl &&
        design !== "nonparametric" &&
        a.posthoc !== undefined &&
        a.posthoc !== "none" &&
        a.posthoc !== "tukey" &&
        a.posthoc !== "games-howell" &&
        a.posthoc !== "dunnett" &&
        (a.posthocTarget === "groups" || a.posthocTarget === "rows") &&
        choice("posthocFamily", "Correct the comparisons as one family, or a family per row/group?", [
          ["split", a.posthocTarget === "groups" ? "A family per row (each row corrected on its own)" : "A family per group (each group corrected on its own)"],
          ["single", "One family — every comparison corrected together (Prism's single family)"],
        ]),
      a.posthoc === "dunnett" &&
        (a.posthocTarget === "rows" || a.posthocTarget === "row-means"
          ? choice("control", "Which row is the control?", names(dataRows(table)))
          : a.posthocTarget === "cells"
            ? choice(
                "control",
                "Which cell is the control?",
                names(cellNames(table, chosenSets(a) ?? setNames(table))),
              )
            : choice("control", "Which group is the control?", names(chosenSets(a) ?? setNames(table)))),
      ...fdrQuestions(a),
      ];
    },
    finish: (a, table) => {
      const design = (ofSummaries(table) ? "ordinary" : a.design) ?? "ordinary";
      const posthoc =
        design === "nonparametric" ? "none" : ((a.posthoc as TwoWayAnovaParams["posthoc"] | undefined) ?? "none");
      const posthocTarget = (a.posthocTarget as TwoWayAnovaParams["posthocTarget"] | undefined) ?? "groups";
      const familyEligible =
        posthoc !== "none" &&
        posthoc !== "tukey" &&
        posthoc !== "games-howell" &&
        posthoc !== "dunnett" &&
        (posthocTarget === "groups" || posthocTarget === "rows");
      return {
        type: "two-way-anova",
        params: withSets(a, {
          design: design as TwoWayAnovaParams["design"],
          posthoc,
          posthocTarget,
          ...(familyEligible && a.posthocFamily === "single" ? { posthocFamily: "single" as const } : {}),
          ...(design === "repeated-measures" ? { sphericity: a.sphericity === "yes" } : {}),
          ...(posthoc === "dunnett" ? { control: a.control as string } : {}),
          ...fdrParams(a),
        }),
      };
    },
    // The checklist follows the design: ordinary, repeated-measures, or rank-based.
    checklist: (a) =>
      CHECKLISTS[
        a.design === "repeated-measures"
          ? "two-way-anova-rm"
          : a.design === "nonparametric"
            ? "two-way-anova-srh"
            : "two-way-anova"
      ],
  },

  "three-way-anova": {
    questions: (a, table, _type, rowGroups) => {
      const controlOptions = a.posthoc === "dunnett" ? threeWayControlOptions(a, table, rowGroups) : undefined;
      const termIsInteraction = ((a.posthocTerm as string | undefined) ?? "").includes(":");
      return [
        ...someSets(table, 2),
        choice("posthoc", "Run multiple comparisons? Only meaningful if the ANOVA is significant.", [
          ["none", "No — just the ANOVA table"],
          ["tukey", "Yes — Tukey's"],
          ["bonferroni", "Yes — Bonferroni-corrected"],
          ["sidak", "Yes — Šídák-corrected"],
          ["holm-sidak", "Yes — Holm–Šídák"],
          ["lsd", "Yes — Fisher's LSD (uncorrected)"],
          ["dunnett", "Yes, each against a control — Dunnett's test"],
          ["games-howell", "Yes — Games-Howell test (without assuming equal SDs)"],
          ["fdr", "Yes — False discovery rate (Benjamini-Hochberg)"],
        ]),
        a.posthoc !== "none" &&
          choice(
            "posthocTerm",
            "Which term should the comparisons follow up? The wizard cannot know yet which terms will be significant — pick the one you most want to follow up.",
            (() => {
              // Seq 948: name each factor's levels from the table where it has
              // them (capped like the narration), so "Factor A" is the user's
              // own groups, not a letter. Values unchanged; the interaction
              // choices keep their letter labels.
              const quoted = (list: string[]) =>
                andList([
                  ...list.slice(0, FACTOR_LIST_CAP).map((n) => `“${n}”`),
                  // andList supplies the "and" — prefixing it here read
                  // "… and and 2 more" past the cap.
                  ...(list.length > FACTOR_LIST_CAP ? [`${list.length - FACTOR_LIST_CAP} more`] : []),
                ]);
              const aNames = chosenSets(a) ?? setNames(table);
              const bNames = dataRows(table);
              const bShow = table.titles.some((t) => t?.trim()) && bNames.length ? ` ${quoted(bNames)}` : "";
              const cNames = rowGroups?.map((g) => g.name) ?? [];
              return [
                ["A", `Factor A (column groups${aNames.length ? ` ${quoted(aNames)}` : ""})`],
                ["B", `Factor B (rows${bShow})`],
                ["C", `Factor C (row groups${cNames.length ? ` ${quoted(cNames)}` : ""})`],
                ["A:B", "Interaction A:B"],
                ["A:C", "Interaction A:C"],
                ["B:C", "Interaction B:C"],
                ["A:B:C", "Interaction A:B:C"],
              ];
            })(),
          ),
        a.posthoc !== "none" &&
          termIsInteraction &&
          choice("posthocScope", "Compare the whole term, or its simple effects?", [
            ["term", "The whole term — every level combination against every other"],
            ["simple", "Simple effects — the first factor's levels within each level of the last factor"],
          ]),
        a.posthoc === "dunnett" &&
          controlOptions !== undefined &&
          choice(
            "control",
            a.posthocScope === "simple" && termIsInteraction
              ? "Which level is the control (compared within each level of the last factor)?"
              : termIsInteraction
                ? "Which cell is the control?"
                : "Which level is the control?",
            names(controlOptions),
          ),
        ...fdrQuestions(a),
      ];
    },
    finish: (a) => ({
      type: "three-way-anova",
      params: withSets(a, {
        posthoc: (a.posthoc as ThreeWayAnovaParams["posthoc"] | undefined) ?? "none",
        ...(a.posthoc !== undefined && a.posthoc !== "none"
          ? {
              posthocTerm: (a.posthocTerm as ThreeWayAnovaParams["posthocTerm"] | undefined) ?? "A",
              ...(a.posthocScope !== undefined
                ? { posthocScope: a.posthocScope as ThreeWayAnovaParams["posthocScope"] }
                : {}),
              ...(a.posthoc === "dunnett" && a.control !== undefined ? { control: a.control as string } : {}),
              ...fdrParams(a),
            }
          : {}),
      }),
    }),
    checklist: () => CHECKLISTS["three-way-anova"],
  },

  "nested-t-test": {
    // Which two groups to compare: asked only when the table has more than
    // two data sets (seq 246) — on a two-group table it runs at once.
    questions: (a, table) => [...twoSets(a, table)],
    finish: (a) => ({ type: "nested-t-test", params: withSets(a) }),
    checklist: () => CHECKLISTS["nested-t-test"],
  },

  "nested-anova": {
    questions: (a, table) => {
      const groups = chosenSets(a) ?? setNames(table);
      return [
        ...someSets(table, 3),
        choice("posthoc", "Which multiple comparisons method?", [
          ["none", "No — only the overall ANOVA"],
          ["tukey", "Tukey's multiple comparisons test"],
          ["bonferroni", "Bonferroni"],
          ["sidak", "Šídák"],
          ["holm-sidak", "Holm–Šídák"],
          ["lsd", "Fisher's LSD (uncorrected)"],
          ["fdr", "False discovery rate"],
        ]),
        Boolean(a.posthoc && a.posthoc !== "none" && a.posthoc !== "tukey") &&
          choice("comparisonScope", "Which groups should be compared?", [
            ["all", "All pairs of groups"],
            ["control", "Each group vs. a control"],
            ["selected", "Preselected pairs of groups"],
          ]),
        a.comparisonScope === "control" && choice("control", "Which group is the control?", names(groups)),
        a.comparisonScope === "selected" && {
          id: "compared",
          ask: "Which pairs should be compared?",
          kind: "names",
          options: pairLabels(groups).map(({ label }) => label),
          min: 1,
        },
        ...fdrQuestions(a, "bky"),
      ];
    },
    finish: (a, table) => ({
      type: "nested-anova",
      params: withSets(a, {
        posthoc: (a.posthoc as NestedAnovaParams["posthoc"] | undefined) ?? "none",
        ...(a.comparisonScope === "control" ? { comparisonScope: "control", control: a.control as string } : {}),
        ...(a.comparisonScope === "selected" && Array.isArray(a.compared) ? {
          comparisonScope: "selected",
          compared: pairLabels(chosenSets(a) ?? setNames(table))
            .filter(({ label }) => (a.compared as string[]).includes(label)).map(({ key }) => key),
        } : {}),
        ...fdrParams(a, "bky"),
      }),
    }),
    checklist: () => CHECKLISTS["nested-anova"],
  },

  "multiple-t-tests": {
    // A table of summaries: unpaired t tests alone.
    questions: (a, table) => {
      const summaries = ofSummaries(table);
      return [
      ...twoSets(a, table),
      !summaries &&
        choice("paired", PAIRED, [
          ["unpaired", "Unpaired (independent groups)"],
          ["paired", "Paired (matched samples)"],
        ]),
      !summaries &&
        choice("gaussian", "Assume the data are sampled from a Gaussian (normal) distribution?", [
          ["yes", "Yes — t test at each row (parametric)"],
          [
            "no",
            `No — ${a.paired === "paired" ? "Wilcoxon signed-rank" : "Mann-Whitney"} test at each row (non-parametric)`,
          ],
        ]),
      (summaries || a.gaussian === "yes") &&
        choice("pooled", "Assume every row has the same amount of scatter (SD)?", [
          ["no", "No — fit each row's SD independently (recommended)"],
          ["yes", "Yes — pool one shared SD across all rows"],
        ]),
      choice("correction", "Correct for running many comparisons at once?", [
        ["holm-sidak", "Holm–Šídák (recommended)"],
        ["holm", "Holm (step-down Bonferroni)"],
        ["sidak", "Šídák–Bonferroni (single-step Šídák)"],
        ["bonferroni", "Bonferroni–Dunn"],
        ["fdr", "False discovery rate — Benjamini-Hochberg (BH)"],
        ["fdr-bky", "False discovery rate — Benjamini-Krieger-Yekutieli two-stage (BKY)"],
        ["fdr-by", "False discovery rate — Benjamini-Yekutieli (BY)"],
        ["none", "None — treat each row independently"],
      ]),
      // The FDR methods need a Q: the desired false discovery rate. Only
      // asked for those methods (the family-wise ones flag at P < 0.05).
      (a.correction === "fdr" || a.correction === "fdr-bky" || a.correction === "fdr-by") && {
        id: "q",
        ask: "What false discovery rate do you want? A row counts as a discovery when its FDR-adjusted P value is below Q: a smaller Q flags fewer rows.",
        kind: "number",
        label: "Q (%) =",
        initial: 5,
        ...ROUT_Q,
        // min/max alone are only HTML attributes — the wizard's Next gate
        // reads `validate`, so without this an out-of-range Q sailed through.
        validate: routQError,
        step: 0.5,
      },
      ];
    },
    finish: (a, table) => {
      const summaries = ofSummaries(table);
      const gaussian = summaries || a.gaussian === "yes";
      return {
      type: "multiple-t-tests",
      params: withSets(a, {
        paired: !summaries && a.paired === "paired",
        gaussian,
        pooledSd: gaussian && a.pooled === "yes",
        correction: (a.correction as MultipleTTestsParams["correction"] | undefined) ?? "holm-sidak",
        // FDR params carry a q and the others don't, so each method's cached
        // results keep their existing keys (as outliers does for q/alpha).
        ...(a.correction === "fdr" || a.correction === "fdr-bky" || a.correction === "fdr-by"
          ? { q: (a.q as number | undefined) ?? 5 }
          : {}),
      }),
      };
    },
    // The per-row test's assumptions are the two-group ones (the multiple-comparison
    // correction is already a wizard question, not a checklist item).
    // Unanswered, the first options (unpaired, Gaussian) give the unpaired t test.
    checklist: (a) => {
      const [paired, gaussian] = [a.paired === "paired", a.gaussian !== "no"];
      return CHECKLISTS[
        gaussian ? (paired ? "paired-t" : "two-sample-t") : paired ? "wilcoxon-paired" : "mann-whitney"
      ];
    },
  },

  // Drug synergy: groups are drug B doses, row titles drug A doses.
  "drug-synergy": {
    questions: (_, table) => [
      ...someSets(table, 2),
      choice("responseType", "Response scale in the cells?", [
        ["inhibition", "Percent inhibition (0 = no effect, 100 = full)"],
        ["viability", "Percent viability (100 = no effect, 0 = full kill)"],
      ]),
    ],
    finish: (a) => ({
      type: "drug-synergy",
      params: {
        ...withSets(a),
        responseType: (a.responseType as "inhibition" | "viability" | undefined) ?? "inhibition",
      },
    }),
    checklist: () => CHECKLISTS["drug-synergy"],
  },
  "chi-square": {
    questions: (_, table) => {
      // The trend test only has a direction on a 2×k / k×2 table (k ≥ 3):
      // a 2×2 has no trend and a 3×3 has no single trend direction.
      const cols = dataGroups(table.columns).length;
      const rows = pairedGroups(table.columns)[0]?.values.length ?? 0;
      const qualifies = (cols === 2 && rows >= 3) || (rows === 2 && cols >= 3);
      const [shapeCols, shapeRows] = contingencyShape(table);
      return [
        // On a 2×2, which test: Fisher's, Yates' or the plain chi-square.
        // (On larger tables the chi-square is the test; the trend question
        // below adds the trend test for Titer's ordered tables.)
        shapeCols === 2 &&
          shapeRows === 2 &&
          choice("test", "Which test should be run on this 2×2 table?", [
            ["fisher", "Fisher's exact test — small expected counts (recommended)"],
            ["yates", "Chi-square test with Yates' continuity correction"],
            ["chi-square", "Chi-square test, uncorrected"],
          ]),
        // On a 2×2, how the odds-ratio 95% CI is computed: Fisher's
        // conditional interval (the saved-analysis default) or the
        // Baptista–Pike interval Prism reports.
        shapeCols === 2 &&
          shapeRows === 2 &&
          choice("oddsRatio", "How should the odds-ratio 95% confidence interval be computed?", [
            ["fisher", "Fisher's conditional interval (default)"],
            ["baptista-pike", "Baptista–Pike interval (Prism's recommended method)"],
          ]),
        qualifies &&
          choice("trendOrdered", "Are the rows (or columns) in a natural order (age, dose, time) and equally spaced?", [
            ["no", "No — do not run the test for trend"],
            ["yes", "Yes — ordered and equally spaced, run the test for trend"],
          ]),
      ];
    },
    finish: (a) => ({
      type: "chi-square",
      params: {
        ...(a.test !== undefined ? { test: a.test as ChiSquareParams["test"] } : {}),
        ...(a.oddsRatio !== undefined ? { oddsRatio: a.oddsRatio as ChiSquareParams["oddsRatio"] } : {}),
        trendOrdered: a.trendOrdered === "yes",
      },
    }),
    checklist: () => CHECKLISTS["chi-square"],
  },

  "chi-square-gof": {
    questions: (a, table) => {
      const mode = a.expectedMode as string | undefined;
      return [
        oneSet(table),
        // "Equal" comes first: the wizard pre-selects the first option, so
        // the equal-proportions run is the default, as in Prism. The options
        // come from GOF_EXPECTED_MODES, so the wizard can never offer a mode
        // the runner refuses.
        choice(
          "expectedMode",
          "What distribution should the observed counts be compared with?",
          GOF_EXPECTED_MODES.map(
            (m): [string, string] => [
              m,
              {
                equal: "Equal proportions — every category expected equally often",
                counts: "Expected counts — enter one per category",
                percent: "Expected percentages — enter one per category (they must add up to 100)",
              }[m],
            ],
          ),
        ),
        (mode === "counts" || mode === "percent") && {
          id: "expectedValues",
          ask:
            mode === "counts"
              ? "Enter the expected counts, one per category in row order, separated by commas."
              : "Enter the expected percentages, one per category in row order, separated by commas (they must add up to 100).",
          kind: "text",
          label: mode === "counts" ? "Expected counts" : "Expected percentages",
          initial: "",
          placeholder: "25, 25, 25, 25",
          parse: (text: string) => parseExpectedValues(text),
        },
      ];
    },
    finish: (a) => ({
      type: "chi-square-gof",
      params: withOneSet(a, {
        expectedMode: (a.expectedMode as ChiSquareGofParams["expectedMode"] | undefined) ?? "equal",
        ...(a.expectedMode === "counts" || a.expectedMode === "percent"
          ? { expectedValues: parseExpectedValues((a.expectedValues as string | undefined) ?? "").values }
          : {}),
      }),
    }),
    checklist: () => CHECKLISTS["chi-square-gof"],
  },

  "binomial-test": {
    questions: (_, table) => [
      oneSet(table),
      {
        id: "expectedProportion",
        ask: "What proportion do you expect in the first category (the first row)?",
        kind: "number",
        label: "Expected proportion (0–1)",
        initial: 0.5,
        min: 0,
        max: 1,
        validate: (v) =>
          v >= 0 && v <= 1 ? undefined : "Enter a proportion between 0 and 1.",
      },
    ],
    finish: (a) => ({
      type: "binomial-test",
      params: withOneSet(a, { expectedProportion: a.expectedProportion as number }),
    }),
    checklist: () => CHECKLISTS["binomial-test"],
  },

  mcnemar: {
    questions: () => [
      // A single-option choice: the dialog's own Cancel is the
      // "use Chi-square instead" path — the framework has no per-question
      // cancel, and a checkbox kind that must be ticked does not exist
      // either. Prism does not offer this test at all; the statement says
      // so in the result's notes as well.
      choice(
        "paired",
        "These counts are paired outcomes (same subjects measured twice, or matched pairs) — b and c are the pairs that changed. Do NOT use this for two independent groups (use Chi-square instead).",
        [["yes", "Yes — paired data"]],
      ),
      choice("continuityCorrection", "Apply the continuity correction?", [
        ["yes", "Yes (recommended, R default)"],
        ["no", "No"],
      ]),
    ],
    finish: (a) => ({
      type: "mcnemar",
      params: { continuityCorrection: a.continuityCorrection !== "no" },
    }),
    checklist: () => CHECKLISTS.mcnemar,
  },
};
