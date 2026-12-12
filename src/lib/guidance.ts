// Guidance v1 (seq 94) — "Which test should I run?"
//
// A pure decision function over the answers to a short question flow: it
// names the analyses that fit the user's data and question, in rank order,
// each with why it fits and what to watch out for. It never recommends a
// test its answers contradict (a categorical outcome never gets a means
// test; a paired design never gets an independent-groups test), and when
// the distribution is unknown it points at the normality check first
// instead of guessing.
//
// This module is the engine only: it returns analysis ids (AnalysisType),
// and the caller resolves the display label from ANALYSES. A future
// dialog renders GUIDANCE_QUESTIONS; the MCP layer can call
// recommendTests directly. It reads no data and runs no statistics —
// the tests themselves stay in stats/.
import type { AnalysisType } from "../stats/types";
import { hasXColumn, type TableData, type TableType } from "../store/types";

/** What the user wants to find out. */
export type GuidanceGoal = "compare" | "associate" | "predict" | "survival" | "distribution" | "curve" | "reduce";

/** What kind of values the outcome holds. */
export type GuidanceOutcome = "continuous" | "categorical" | "time-to-event" | "count";

/** How the observations relate. "nested" is subgroups within each group
 *  (several wells per animal, say): it is inferred from a Nested table
 *  rather than offered in the ordinary flow, and routes to the nested
 *  tests, the only ones that table type offers. */
export type GuidanceDesign = "independent" | "paired" | "repeated" | "nested";

/** The answers to the guidance question flow. Every field but `goal` is
 *  optional: an unanswered question leaves the recommendation general
 *  rather than wrong (see the `unknown` distribution handling below). */
export interface GuidanceAnswers {
  goal: GuidanceGoal;
  outcome?: GuidanceOutcome;
  /** How many groups or conditions are compared (compare goal). */
  groups?: 1 | 2 | "many";
  design?: GuidanceDesign;
  /** How many grouping factors (compare + many groups). */
  factors?: 1 | 2 | 3;
  /** What is known about the distribution (continuous outcomes). */
  distribution?: "gaussian" | "not-gaussian" | "unknown";
  /** How many predictors (predict goal). */
  predictors?: 1 | "many";
  /** Whether the outcome is yes/no (predict / associate goals). */
  binaryOutcome?: boolean;
  /** How many categories the outcome has (compare + categorical, one group). */
  categories?: 2 | "many";
  /** What kind of curve is fitted (curve goal). */
  curveKind?: "dose-response" | "binding" | "enzyme" | "general";
  /** Whether the question compares two measurement methods on the same subjects. */
  methodComparison?: boolean;
}

/** One recommended analysis, ranked: the first is the primary pick. */
export interface GuidanceRecommendation {
  analysis: AnalysisType;
  /** Why this test fits, in plain words. */
  why: string;
  /** What to watch out for (assumptions, the alternative if they fail). */
  caveats: string[];
  /** A check to run first before trusting this recommendation. */
  checkFirst?: AnalysisType;
}

/** One question of the flow a dialog renders (or the MCP layer asks). */
export interface GuidanceQuestion {
  id: string;
  prompt: string;
  options: { value: string | number | boolean; label: string; hint?: string }[];
}

export const GUIDANCE_QUESTIONS: GuidanceQuestion[] = [
  {
    id: "goal",
    prompt: "What do you want to find out?",
    options: [
      { value: "compare", label: "Compare groups", hint: "Do these groups differ?" },
      { value: "associate", label: "Look for an association", hint: "Do these variables move together?" },
      { value: "predict", label: "Predict an outcome", hint: "What predicts this value?" },
      { value: "survival", label: "Compare survival", hint: "Do these groups survive differently?" },
      { value: "distribution", label: "Check a distribution", hint: "Are these values Gaussian?" },
      { value: "curve", label: "Fit a curve", hint: "Dose-response, binding, enzyme kinetics" },
      { value: "reduce", label: "Find patterns", hint: "Reduce dimensions or cluster the data" },
    ],
  },
  {
    id: "outcome",
    prompt: "What kind of values are you measuring?",
    options: [
      { value: "continuous", label: "Continuous", hint: "Measurements: heights, concentrations, times" },
      { value: "categorical", label: "Categorical", hint: "Counts in groups: yes/no, treatment arms" },
      { value: "time-to-event", label: "Time to an event", hint: "Survival times, some censored" },
      { value: "count", label: "Counts", hint: "Numbers of events per sample" },
    ],
  },
  {
    id: "groups",
    prompt: "How many groups or conditions are you comparing?",
    options: [
      { value: 1, label: "One group", hint: "Against a known value or expected proportion" },
      { value: 2, label: "Two groups" },
      { value: "many", label: "More than two groups" },
    ],
  },
  {
    id: "design",
    prompt: "How do the observations relate?",
    options: [
      { value: "independent", label: "Independent groups", hint: "Different subjects in each group" },
      { value: "paired", label: "Paired", hint: "The same subjects measured twice, or matched pairs" },
      { value: "repeated", label: "Repeated measures", hint: "The same subjects measured three or more times" },
      { value: "nested", label: "Nested", hint: "Subgroups nested within each group, e.g. several wells per animal" },
    ],
  },
  {
    id: "factors",
    prompt: "How many grouping factors are there?",
    options: [
      { value: 1, label: "One factor" },
      { value: 2, label: "Two factors", hint: "e.g. treatment × time" },
      { value: 3, label: "Three factors" },
    ],
  },
  {
    id: "distribution",
    prompt: "What do you know about the distribution?",
    options: [
      { value: "gaussian", label: "Roughly Gaussian", hint: "Bell-shaped, no strong skew" },
      { value: "not-gaussian", label: "Not Gaussian", hint: "Skewed, or ordinal / ranks" },
      { value: "unknown", label: "I don't know" },
    ],
  },
  {
    id: "predictors",
    prompt: "How many predictors?",
    options: [
      { value: 1, label: "One predictor" },
      { value: "many", label: "More than one" },
    ],
  },
  {
    id: "categories",
    prompt: "How many categories does the outcome have?",
    options: [
      { value: 2, label: "Two", hint: "Yes/no, success/failure" },
      { value: "many", label: "More than two" },
    ],
  },
  {
    id: "binaryOutcome",
    prompt: "Is the outcome yes or no?",
    options: [
      { value: true, label: "Yes", hint: "Diseased/healthy, responder/non-responder" },
      { value: false, label: "No" },
    ],
  },
  {
    id: "methodComparison",
    prompt: "Are two methods measuring the same thing on the same subjects?",
    options: [
      { value: true, label: "Yes" },
      { value: false, label: "No" },
    ],
  },
  {
    id: "curveKind",
    prompt: "What kind of curve is it?",
    options: [
      { value: "dose-response", label: "Dose-response", hint: "Response vs. concentration, EC50/IC50" },
      { value: "binding", label: "Binding", hint: "Saturation or kinetics" },
      { value: "enzyme", label: "Enzyme inhibition", hint: "Km, Vmax, Ki" },
      { value: "general", label: "Another curve", hint: "Any other equation" },
    ],
  },
];

const GAUSSIAN = "The t test and ANOVA assume the values are roughly Gaussian within each group";
const NORMALITY_CHECK: AnalysisType = "shapiro-wilk";

/** The normality caveat for an unknown distribution: check first, and the
 *  rank-based alternative is named so the user is never stranded. */
const unknownDistribution = (rankAlternative: string): { checkFirst: AnalysisType; caveat: string } => ({
  checkFirst: NORMALITY_CHECK,
  caveat:
    `Distribution unknown — run the normality check first. If it fails, use the rank-based ` +
    `${rankAlternative} option in the wizard instead of the parametric test.`,
});

/** Attach the unknown-distribution handling to a recommendation: the
 *  normality check first, and the rank alternative added to its caveats. */
const withUnknown = (
  rec: GuidanceRecommendation,
  rankAlternative: string,
  distribution: "gaussian" | "not-gaussian" | "unknown",
): GuidanceRecommendation => {
  if (distribution !== "unknown") return rec;
  const u = unknownDistribution(rankAlternative);
  return { ...rec, checkFirst: u.checkFirst, caveats: [...rec.caveats, u.caveat] };
};

/** The group-wise Cox recommendation for a survival comparison: "cox" is
 *  the Survival table's hazard-ratio-per-group test. The covariate model
 *  ("cox-proportional-hazards", Multiple Variables table) is the predict
 *  goal's pick — recommending it here named a test a Survival table
 *  cannot run. */
const coxGroupRecommendation = (): GuidanceRecommendation => ({
  analysis: "cox",
  why: "Cox regression gives each group's hazard ratio relative to a reference group — how much higher or lower its risk is, not just whether the curves differ.",
  caveats: [
    "Assumes each hazard ratio stays roughly constant over time (proportional hazards), and needs enough events per group for stable estimates.",
  ],
});

export function recommendTests(a: GuidanceAnswers): GuidanceRecommendation[] {
  const distribution = a.distribution ?? "unknown";
  const groups = a.groups ?? 2;
  const design = a.design ?? "independent";
  const factors = a.factors ?? 1;
  const predictors = a.predictors ?? 1;

  if (a.goal === "compare") {
    // Two methods on the same subjects is a method comparison, not a
    // difference test — however the question was phrased.
    if (a.methodComparison)
      return [
        {
          analysis: "bland-altman",
          why: "Two methods measured the same subjects, so the question is how well they agree — not whether their means differ. Bland-Altman plots the difference against the mean and gives the bias and the limits of agreement.",
          caveats: ["Needs the two methods' readings paired by row, three pairs or more."],
        },
      ];
    if (a.outcome === "time-to-event")
      return [
        {
          analysis: "survival",
          why: "The outcome is a time to an event, with some subjects censored — the survival curves are compared with the log-rank test, not a t test.",
          caveats: ["Censoring must be marked; a t test on the times would ignore it."],
        },
        coxGroupRecommendation(),
      ];
    if (a.outcome === "categorical") {
      if (groups === 1) {
        if (a.categories === 2)
          return [
            {
              analysis: "binomial-test",
              why: "One group with two categories, tested against an expected proportion — the exact binomial test.",
              caveats: ["Counts must be whole numbers."],
            },
            {
              analysis: "chi-square-gof",
              why: "The chi-square goodness-of-fit test is the same question in approximate form.",
              caveats: ["Needs expected counts of 5 or more per category to be reliable."],
            },
          ];
        return [
          {
            analysis: "chi-square-gof",
            why: "One group of counts tested against the proportions you expect — the chi-square goodness-of-fit test.",
            caveats: [
              "Needs expected counts of 5 or more per category to be reliable.",
              "With exactly two categories, the binomial test is the exact alternative.",
            ],
          },
        ];
      }
      if (groups === 2 && design !== "independent")
        return [
          {
            analysis: "mcnemar",
            why: "The same subjects are classified twice (paired proportions), so the test uses only the pairs that changed — McNemar's test.",
            caveats: ["Needs paired yes/no data; the discordant pairs carry the whole test."],
          },
        ];
      return [
        {
          analysis: "chi-square",
          why:
            groups === "many"
              ? "Counts across several groups are compared with the chi-square test (Fisher's exact test when the counts are small). It asks whether the proportions differ, not by how much."
              : "Counts in two independent groups are compared with the chi-square test (Fisher's exact test when the counts are small). It asks whether the proportions differ, not by how much.",
          caveats: [
            "Needs expected counts of 5 or more per cell for the chi-square approximation; otherwise use Fisher's exact test.",
          ],
        },
      ];
    }
    if (a.outcome === "count") {
      // Counts per sample are not continuous measurements: a t test or
      // ANOVA on them assumes Gaussian values with a mean-independent
      // spread, which counts violate (small counts especially). The
      // count model Titer has is Poisson regression (the predict goal's
      // pick), with group as the predictor. One group against an
      // expected rate has no test here, so — like predict + a
      // non-binary categorical outcome — no recommendation is returned
      // rather than a wrong one.
      if (groups === 1) return [];
      return [
        {
          analysis: "poisson-regression",
          why:
            groups === "many"
              ? "Counts per sample are compared across several groups — Poisson regression with group as the predictor models each group's rate and gives a rate ratio per group, instead of treating the counts as Gaussian measurements."
              : "Counts per sample are compared between two groups — Poisson regression with group as the predictor models each group's rate and gives the rate ratio, instead of treating the counts as Gaussian measurements.",
          caveats: [
            "Counts must be whole numbers, and each sample must represent comparable exposure (the same duration or amount) — there is no exposure offset.",
            "If the counts vary more than Poisson allows (overdispersion), re-run with the quasi-Poisson option so the standard errors are scaled up.",
          ],
        },
      ];
    }
    if (design === "nested") {
      // Subgroups within each group: the nested tests are the only ones
      // a Nested table offers, and they keep the subgroup variation from
      // inflating the group comparison the way a plain t test or ANOVA
      // on the pooled values would. One group has no nested test.
      if (groups === 1) return [];
      if (groups === "many")
        return [
          {
            analysis: "nested-anova",
            why: "Several groups, each with its own subgroups — nested one-way ANOVA compares the groups while accounting for the variation between subgroups within each group.",
            caveats: [
              "Every group needs subgroups holding values; the values should be roughly Gaussian within subgroups.",
            ],
          },
        ];
      return [
        {
          analysis: "nested-t-test",
          why: "Two groups, each with its own subgroups — the nested t test compares the groups while accounting for the variation between subgroups within each group.",
          caveats: [
            "Both groups need subgroups holding values; the values should be roughly Gaussian within subgroups.",
          ],
        },
      ];
    }
    // Continuous outcome (the default when unanswered).
    if (groups === 1)
      return [
        withUnknown(
          {
            analysis: "one-sample-t",
            why: "One group's mean is compared with a known value — the one-sample t test.",
            caveats: [GAUSSIAN + "."],
          },
          "one-sample Wilcoxon",
          distribution,
        ),
      ];
    if (groups === 2) {
      const paired = design !== "independent";
      const base: GuidanceRecommendation = withUnknown(
        {
          analysis: "compare-two-groups",
          why: paired
            ? "The same subjects are measured twice (paired), so the test compares within each pair — the paired t test. Pairing removes the between-subject variation, which is why it is more powerful than two independent groups here."
            : "Two independent groups' means are compared — the unpaired t test (Welch's version when the SDs differ).",
          caveats: paired
            ? ["The pairs must be matched by row; the differences, not the raw values, must be roughly Gaussian."]
            : [GAUSSIAN + "; with unequal SDs use Welch's version."],
        },
        "Mann-Whitney",
        distribution,
      );
      if (distribution === "not-gaussian")
        base.caveats = [
          "The values aren't Gaussian — use the rank (Mann-Whitney / Wilcoxon) option in the wizard instead of the t test.",
        ];
      return [base];
    }
    // Many groups.
    if (factors === 2)
      return [
        withUnknown(
          {
            analysis: "two-way-anova",
            why: "Two factors act at once, so a two-way ANOVA separates each factor's effect from their interaction — the interaction is the interesting question here.",
            caveats:
              design === "repeated"
                ? [
                    "The same subjects are measured under every combination — choose the repeated-measures design in the two-way ANOVA wizard; sphericity is assumed.",
                  ]
                : [GAUSSIAN + " within each cell, with similar SDs across cells."],
          },
          "rank-based",
          distribution,
        ),
      ];
    if (factors === 3)
      return [
        withUnknown(
          {
            analysis: "three-way-anova",
            why: "Three factors act at once, so a three-way ANOVA separates each factor's effect and all their interactions.",
            caveats:
              design === "repeated"
                ? [
                    "The same subjects are measured under every combination, so this is a repeated-measures design — sphericity is assumed rather than independent cells with similar SDs.",
                  ]
                : [
                    GAUSSIAN + " within each cell, with similar SDs across cells; every combination needs replicates.",
                  ],
          },
          "rank-based",
          distribution,
        ),
      ];
    if (design === "repeated")
      return distribution === "not-gaussian"
        ? [
            {
              analysis: "friedman",
              why: "The same subjects are measured three or more times and the values aren't Gaussian — the Friedman test compares the matched conditions by rank.",
              caveats: [
                "A significant result only says at least one condition differs; the post-hoc comparisons name which.",
              ],
            },
          ]
        : [
            withUnknown(
              {
                analysis: "rm-anova",
                why: "The same subjects are measured three or more times — repeated-measures ANOVA compares the conditions within each subject.",
                caveats: [
                  "Needs complete data per subject unless the mixed-effects option is chosen; sphericity is assumed.",
                ],
              },
              "Friedman",
              distribution,
            ),
            {
              analysis: "friedman",
              why: "The rank-based alternative if the values aren't Gaussian.",
              caveats: [],
            },
          ];
    return distribution === "not-gaussian"
      ? [
          {
            analysis: "kruskal-wallis",
            why: "Several independent groups are compared and the values aren't Gaussian — the Kruskal-Wallis test compares the groups by rank.",
            caveats: [
              "A significant result only says at least one group differs; Dunn's post-hoc comparisons name which.",
            ],
          },
        ]
      : [
          withUnknown(
            {
              analysis: "anova",
              why: "Several independent groups' means are compared at once — one-way ANOVA. It asks whether any group differs, and the post-hoc comparisons name which.",
              caveats: [GAUSSIAN + " within each group, with similar SDs across groups."],
            },
            "Kruskal-Wallis",
            distribution,
          ),
          {
            analysis: "kruskal-wallis",
            why: "The rank-based alternative if the values aren't Gaussian.",
            caveats: [],
          },
        ];
  }

  if (a.goal === "associate") {
    if (a.methodComparison)
      return [
        {
          analysis: "bland-altman",
          why: "Two methods measured the same subjects, so the question is how well they agree — not whether they correlate. Bland-Altman gives the bias and the limits of agreement.",
          caveats: ["Needs the two methods' readings paired by row, three pairs or more."],
        },
      ];
    if (a.binaryOutcome)
      return [
        {
          analysis: "roc-curve",
          why: "A score separates two classes (yes/no), so the ROC curve shows how well it discriminates, and the Youden cutpoint is the best threshold.",
          caveats: ["Needs a known truth column; an AUC near 0.5 means the score barely beats chance."],
        },
        {
          analysis: "correlation",
          why: "Correlation is the fallback if the question is really whether two continuous variables move together.",
          caveats: [],
        },
      ];
    return [
      {
        analysis: "correlation",
        why: "Two continuous variables are asked whether they move together — correlation (Pearson for linear, Spearman for ranks).",
        caveats: [
          "Correlation is not causation, and it only sees straight-line (Pearson) or monotone (Spearman) links.",
        ],
      },
      {
        analysis: "linear-regression",
        why: "If you want to predict one variable from the other rather than just measure the link, linear regression fits the line.",
        caveats: [],
      },
    ];
  }

  if (a.goal === "predict") {
    if (a.outcome === "time-to-event")
      return [
        {
          analysis: "cox-proportional-hazards",
          why: "The outcome is a time to an event with censoring, predicted from covariates — Cox regression gives a hazard ratio per predictor.",
          caveats: ["Needs enough events per covariate (roughly 10) for stable estimates."],
        },
      ];
    if (a.outcome === "count")
      return [
        {
          analysis: "poisson-regression",
          why: "The outcome is a count, predicted from one or more variables — Poisson regression models the rate.",
          caveats: ["Counts must be whole numbers; overdispersion (variance above the mean) needs a different model."],
        },
      ];
    if (a.binaryOutcome)
      return [
        {
          analysis: predictors === "many" ? "multiple-logistic-regression" : "simple-logistic-regression",
          why:
            predictors === "many"
              ? "A yes/no outcome predicted from several variables — multiple logistic regression gives an odds ratio per predictor."
              : "A yes/no outcome predicted from one variable — simple logistic regression gives the odds ratio.",
          caveats: [
            "Needs both outcomes represented; complete separation (a predictor that perfectly predicts) breaks the fit.",
          ],
        },
      ];
    // A categorical outcome with more than two categories has no
    // regression in Titer (no multinomial logistic) — returning linear
    // regression would fit OLS to category codes, which is meaningless,
    // so no recommendation is returned at all rather than a wrong one.
    if (a.outcome === "categorical") return [];
    return [
      withUnknown(
        {
          analysis: predictors === "many" ? "multiple-regression" : "linear-regression",
          why:
            predictors === "many"
              ? "A continuous outcome predicted from several variables — multiple regression gives a coefficient per predictor."
              : "A continuous outcome predicted from one variable — linear regression fits the line.",
          caveats: ["The relationship must be roughly linear, and the residuals roughly Gaussian with steady spread."],
        },
        "rank-based",
        distribution,
      ),
    ];
  }

  if (a.goal === "survival")
    return [
      {
        analysis: "survival",
        why: "The survival curves are compared with the log-rank test — the standard first question for time-to-event data.",
        caveats: ["Censoring must be marked; the test compares whole curves, not median survival."],
      },
      coxGroupRecommendation(),
    ];

  if (a.goal === "distribution") {
    // One sample vs two is the whole question here, so an unanswered
    // groups question gets no recommendation yet — defaulting to two
    // presented the KS test as the settled best match before the user
    // had answered. (The dialog's empty state asks for the answer.)
    if (a.groups !== 1 && a.groups !== 2) return [];
    return a.groups === 2
      ? [
          {
            analysis: "kolmogorov-smirnov",
            why: "Two samples are asked whether they come from the same distribution — the two-sample Kolmogorov-Smirnov test compares their whole shapes.",
            caveats: [
              "Sensitive to any difference in shape, not just the mean; tied values make the P value approximate.",
            ],
          },
          {
            analysis: "shapiro-wilk",
            why: "If the question is really whether each sample is Gaussian, run the normality test per group.",
            caveats: [],
          },
        ]
      : [
          {
            analysis: "shapiro-wilk",
            why: "The sample is asked whether it looks Gaussian — the Shapiro-Wilk normality test. A non-significant result doesn't prove normality, only that the data don't show otherwise.",
            caveats: ["With very large samples even trivial departures look significant; look at the QQ plot too."],
          },
          {
            analysis: "one-sample-ks",
            why: "If the comparison is against a named distribution (Normal, Lognormal, Exponential, Uniform), the one-sample KS test is the direct question.",
            caveats: [],
          },
        ];
  }

  if (a.goal === "curve") {
    if (a.curveKind === "binding")
      return [
        {
          analysis: "binding-saturation",
          why: "A binding curve is fitted for Bmax and Kd — saturation binding.",
          caveats: ["Needs X as the free ligand concentration and Y as specific binding."],
        },
        {
          analysis: "binding-kinetics",
          why: "If the data are binding over time rather than at equilibrium, kinetics is the fit.",
          caveats: [],
        },
      ];
    if (a.curveKind === "enzyme")
      return [
        {
          analysis: "enzyme-inhibition",
          why: "An inhibitor's effect on enzyme activity is fitted — Km, Vmax and Ki from the inhibition model.",
          caveats: ["Needs the inhibitor concentration as X and the rate as Y."],
        },
      ];
    return [
      {
        analysis: "nonlinear-regression",
        why:
          a.curveKind === "dose-response"
            ? "A dose-response curve is fitted — the four-parameter logistic gives the EC50/IC50 and the plateaus."
            : "A curve is fitted to the data — nonlinear regression fits the chosen equation and reports the best-fit values with confidence intervals.",
        caveats: ["Needs sensible starting values; a bad fit is usually a bad model, not bad data."],
      },
    ];
  }

  // reduce
  return [
    {
      analysis: "principal-component-analysis",
      why: "Many variables are reduced to a few components that carry most of the variation — PCA shows which variables move together.",
      caveats: ["Scale matters: variables on different scales should be standardized first."],
    },
    {
      analysis: "k-means",
      why: "If the question is grouping similar observations rather than reducing variables, k-means clustering is the direct tool.",
      caveats: ["You must choose the number of clusters first."],
    },
    {
      analysis: "hierarchical-clustering",
      why: "Hierarchical clustering shows the same groupings as a tree, so the number of clusters can be read off afterwards.",
      caveats: [],
    },
  ];
}

const QUESTION_BY_ID: Record<string, GuidanceQuestion> = Object.fromEntries(
  GUIDANCE_QUESTIONS.map((q) => [q.id, q]),
);

const questionWithOptions = (
  id: string,
  allowedValues?: ReadonlyArray<string | number | boolean>,
): GuidanceQuestion => {
  const base = QUESTION_BY_ID[id];
  if (!allowedValues) return base;
  return { ...base, options: base.options.filter((o) => allowedValues.includes(o.value)) };
};

/** Ordered question IDs relevant to the user's current branch. */
export function visibleGuidanceQuestions(answers: Partial<GuidanceAnswers>): GuidanceQuestion[] {
  const out: GuidanceQuestion[] = [questionWithOptions("goal")];
  const { goal } = answers;
  if (!goal) return out;

  if (goal === "compare") {
    out.push(questionWithOptions("outcome"));
    const outcome = answers.outcome ?? "continuous";
    if (outcome === "continuous") {
      out.push(questionWithOptions("groups"));
      const groups = answers.groups ?? 2;
      // A nested design (inferred from a Nested table) stays among the
      // design options so it survives pruning and can be switched away
      // from, but it is not offered cold; while it stands, the factors
      // and distribution questions don't apply to the nested tests.
      const nested = answers.design === "nested";
      if (groups === 2) {
        out.push(questionWithOptions("methodComparison"));
        if (!answers.methodComparison) {
          out.push(
            questionWithOptions("design", nested ? ["independent", "paired", "nested"] : ["independent", "paired"]),
          );
          if (!nested) out.push(questionWithOptions("distribution"));
        }
      } else if (groups === "many") {
        if (!nested) out.push(questionWithOptions("factors"));
        out.push(
          questionWithOptions("design", nested ? ["independent", "repeated", "nested"] : ["independent", "repeated"]),
        );
        if (!nested) out.push(questionWithOptions("distribution"));
      } else {
        out.push(questionWithOptions("distribution"));
      }
    } else if (outcome === "categorical") {
      out.push(questionWithOptions("groups"));
      const groups = answers.groups ?? 2;
      if (groups === 1) {
        out.push(questionWithOptions("categories"));
      } else if (groups === 2) {
        out.push(questionWithOptions("design", ["independent", "paired"]));
      }
    } else if (outcome === "count") {
      out.push(questionWithOptions("groups"));
    }
    return out;
  }

  if (goal === "associate") {
    out.push(questionWithOptions("methodComparison"));
    if (!answers.methodComparison) {
      out.push(questionWithOptions("binaryOutcome"));
    }
    return out;
  }

  if (goal === "predict") {
    out.push(questionWithOptions("outcome"));
    const outcome = answers.outcome ?? "continuous";
    if (outcome === "categorical") {
      out.push(questionWithOptions("binaryOutcome"));
      // Predictors only once the outcome is known to be yes/no: showing
      // them while binaryOutcome is unanswered (when recommendTests
      // returns nothing yet) presented a model as settled before the
      // question that decides whether one exists was answered.
      if (answers.binaryOutcome === true) {
        out.push(questionWithOptions("predictors"));
      }
    } else if (outcome === "continuous") {
      out.push(questionWithOptions("predictors"));
      out.push(questionWithOptions("distribution"));
    } else if (outcome === "count") {
      out.push(questionWithOptions("predictors"));
    }
    return out;
  }

  if (goal === "distribution") {
    out.push(questionWithOptions("groups", [1, 2]));
    return out;
  }

  if (goal === "curve") {
    out.push(questionWithOptions("curveKind"));
    return out;
  }

  return out;
}

/** Drop answers belonging to questions that are no longer visible in the
 *  active branch — and answers whose value the visible question no longer
 *  offers. Checking the question id alone kept e.g. design "repeated"
 *  when groups changed many → 2 (where it then read as paired), "paired"
 *  on 2 → many, and groups "many" into the distribution branch, whose
 *  question only offers 1 or 2. Option values are strings, numbers and
 *  booleans, so the Set membership check is exact for each. */
export function pruneGuidanceAnswers(next: Partial<GuidanceAnswers>): Partial<GuidanceAnswers> {
  const allowed = new Map(
    visibleGuidanceQuestions(next).map((q) => [
      q.id,
      new Set<string | number | boolean>(q.options.map((o) => o.value)),
    ]),
  );
  const out: Partial<GuidanceAnswers> = {};
  for (const [key, value] of Object.entries(next) as [keyof GuidanceAnswers, unknown][]) {
    if (value !== undefined && allowed.get(key)?.has(value as string | number | boolean)) {
      (out as Record<string, unknown>)[key] = value;
    }
  }
  return out;
}

const VALID_GOALS: GuidanceGoal[] = ["compare", "associate", "predict", "survival", "distribution", "curve", "reduce"];
const VALID_OUTCOMES: GuidanceOutcome[] = ["continuous", "categorical", "time-to-event", "count"];
const VALID_DESIGNS: GuidanceDesign[] = ["independent", "paired", "repeated", "nested"];
const VALID_DISTRIBUTIONS: NonNullable<GuidanceAnswers["distribution"]>[] = ["gaussian", "not-gaussian", "unknown"];
const VALID_CURVE_KINDS: NonNullable<GuidanceAnswers["curveKind"]>[] = [
  "dose-response",
  "binding",
  "enzyme",
  "general",
];

/** Count how many data sets (groups for Grouped/Nested, Y/data columns otherwise) hold at least one value. */
export function countPopulatedDatasets(tableType: TableType, data: TableData): number {
  const titleOffset = data.columns[0] === "Title" ? 1 : 0;
  const lead = titleOffset + (hasXColumn(tableType) ? 1 : 0);
  const populatedCols: number[] = [];
  for (let c = lead; c < data.columns.length; c++) {
    const hasValue = data.rows.some((row) => {
      const cell = row[c];
      return cell !== null && cell !== undefined && String(cell).trim() !== "";
    });
    if (hasValue) populatedCols.push(c);
  }
  if (tableType === "grouped" || tableType === "nested") {
    const groups = new Set(populatedCols.map((c) => data.columns[c].split(":")[0]));
    return groups.size;
  }
  return populatedCols.length;
}

/** Infer starting guidance answers from a table's type and populated dataset count. */
export function inferGuidanceFromTable(tableType: TableType, data: TableData): Partial<GuidanceAnswers> {
  const count = countPopulatedDatasets(tableType, data);
  const groupsFromCount = (): GuidanceAnswers["groups"] | undefined =>
    count <= 0 ? undefined : count === 1 ? 1 : count === 2 ? 2 : "many";

  switch (tableType) {
    case "survival":
      return { goal: "survival", outcome: "time-to-event" };
    case "contingency": {
      // A contingency table offers chi-square / McNemar only, so a single
      // populated column must not infer the one-group branch — that
      // recommends the goodness-of-fit / binomial tests, which live on
      // Column and Parts-of-Whole tables and cannot run here. Inferring
      // two groups lands on chi-square, the test this table offers.
      const groups = count === 1 ? 2 : groupsFromCount();
      return { goal: "compare", outcome: "categorical", ...(groups ? { groups } : {}) };
    }
    case "parts-of-whole":
      return { goal: "compare", outcome: "categorical", groups: 1 };
    case "xy":
      return { goal: "curve", outcome: "continuous" };
    case "multiple":
      return count > 0
        ? { goal: "predict", outcome: "continuous", predictors: count > 2 ? "many" : 1 }
        : { goal: "predict", outcome: "continuous" };
    case "grouped":
      return { goal: "compare", outcome: "continuous", groups: "many", factors: 2 };
    case "nested": {
      // A Nested table offers only the nested tests, so the design must
      // say so — inferring it like a Column table recommended the plain
      // t test / ANOVA / Kruskal-Wallis, none of which can run here.
      const groups = groupsFromCount();
      return { goal: "compare", outcome: "continuous", design: "nested", ...(groups ? { groups } : {}) };
    }
    case "column": {
      const groups = groupsFromCount();
      return { goal: "compare", outcome: "continuous", ...(groups ? { groups } : {}) };
    }
  }
}

function parseCountChoice<N extends number>(
  raw: unknown,
  field: string,
  allowedNumber: N,
): N | "many" | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (raw === "many") return "many";
  if (raw === allowedNumber || raw === String(allowedNumber)) return allowedNumber;
  throw new Error(`Invalid guidance ${field} “${String(raw)}”: expected ${allowedNumber} or "many".`);
}

function parseEnumChoice<T extends string>(raw: unknown, field: string, allowed: readonly T[]): T | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw === "string" && (allowed as readonly string[]).includes(raw)) {
    return raw as T;
  }
  throw new Error(`Invalid guidance ${field} “${String(raw)}”: expected one of ${allowed.join(", ")}.`);
}

/** Validate raw JSON / MCP arguments into normalized `GuidanceAnswers`. */
export function parseGuidanceAnswers(raw: Record<string, unknown>): GuidanceAnswers {
  const goal = parseEnumChoice(raw.goal, "goal", VALID_GOALS);
  if (!goal) {
    throw new Error(`Missing or invalid guidance goal: expected one of ${VALID_GOALS.join(", ")}.`);
  }
  const outcome = parseEnumChoice(raw.outcome, "outcome", VALID_OUTCOMES);
  const design = parseEnumChoice(raw.design, "design", VALID_DESIGNS);
  const distribution = parseEnumChoice(raw.distribution, "distribution", VALID_DISTRIBUTIONS);
  const curveKind = parseEnumChoice(raw.curveKind ?? raw.curve_kind, "curve_kind", VALID_CURVE_KINDS);

  let groups: GuidanceAnswers["groups"];
  if (raw.groups !== undefined && raw.groups !== null) {
    if (raw.groups === "many") groups = "many";
    else if (raw.groups === 1 || raw.groups === "1") groups = 1;
    else if (raw.groups === 2 || raw.groups === "2") groups = 2;
    else throw new Error(`Invalid guidance groups “${String(raw.groups)}”: expected 1, 2, or "many".`);
  }

  let factors: GuidanceAnswers["factors"];
  if (raw.factors !== undefined && raw.factors !== null) {
    if (raw.factors === 1 || raw.factors === 2 || raw.factors === 3) {
      factors = raw.factors;
    } else {
      throw new Error(`Invalid guidance factors “${String(raw.factors)}”: expected 1, 2, or 3.`);
    }
  }

  const predictors = parseCountChoice(raw.predictors, "predictors", 1);
  const categories = parseCountChoice(raw.categories, "categories", 2);

  const rawBinary = raw.binaryOutcome ?? raw.binary_outcome;
  if (rawBinary !== undefined && rawBinary !== null && typeof rawBinary !== "boolean") {
    throw new Error(`Invalid guidance binary_outcome: expected boolean.`);
  }
  const rawMethod = raw.methodComparison ?? raw.method_comparison;
  if (rawMethod !== undefined && rawMethod !== null && typeof rawMethod !== "boolean") {
    throw new Error(`Invalid guidance method_comparison: expected boolean.`);
  }

  const assembled: Partial<GuidanceAnswers> = {
    goal,
    ...(outcome !== undefined ? { outcome } : {}),
    ...(groups !== undefined ? { groups } : {}),
    ...(design !== undefined ? { design } : {}),
    ...(factors !== undefined ? { factors } : {}),
    ...(distribution !== undefined ? { distribution } : {}),
    ...(predictors !== undefined ? { predictors } : {}),
    ...(rawBinary !== undefined && rawBinary !== null ? { binaryOutcome: rawBinary } : {}),
    ...(categories !== undefined ? { categories } : {}),
    ...(curveKind !== undefined ? { curveKind } : {}),
    ...(rawMethod !== undefined && rawMethod !== null ? { methodComparison: rawMethod } : {}),
  };
  return { ...pruneGuidanceAnswers(assembled), goal } as GuidanceAnswers;
}
