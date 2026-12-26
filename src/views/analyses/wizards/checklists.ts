// Assumptions checklists shown alongside wizard setup questions.
import type { AnalysisChecklist } from "./types";

/** The key of a checklist in CHECKLISTS. */
export type ChecklistKey =
  | "one-sample-t"
  | "one-sample-ks"
  | "wilcoxon-signed-rank"
  | "two-sample-t"
  | "paired-t"
  | "mann-whitney"
  | "wilcoxon-paired"
  | "anova"
  | "kruskal-wallis"
  | "rm-anova"
  | "friedman"
  | "two-way-anova"
  | "two-way-anova-rm"
  | "two-way-anova-srh"
  | "three-way-anova"
  | "multifactor-anova"
  | "linear-regression"
  | "compare-slopes"
  | "nonlinear-regression"
  | "survival"
  | "cox-ph"
  | "correlation-pearson"
  | "correlation-spearman"
  | "correlation-kendall"
  | "chi-square"
  | "chi-square-gof"
  | "binomial-test"
  | "mcnemar"
  | "nested-t-test"
  | "nested-anova"
  | "multiple-regression"
  | "multiple-logistic-regression"
  | "poisson-regression"
  | "deming-regression"
  | "simple-logistic-regression"
  | "bland-altman"
  | "meta-analysis"
  | "nca-pk"
  | "drug-synergy"
  | "icc"
  | "kappa"
  | "roc-curve"
  | "shapiro-wilk";

/** The assumption checklists: one per analysis (or per branch of one — a
 *  t test and its rank-based alternative check different things). Content is
 *  factual assumption lists written in our own words from the statistical
 *  definitions; each item says what to do when the assumption does not hold,
 *  so the checklist is advice, not just a warning. */
export const CHECKLISTS: Record<ChecklistKey, AnalysisChecklist> = {
  "one-sample-t": {
    title: "One-sample t test — checklist",
    whenToUse:
      "Use this when you have one group of numbers and want to test whether its mean differs from a value you chose before seeing the data.",
    items: [
      {
        assumption: "The values are numbers on a continuous scale — measurements, not counts or categories.",
        ifNot: "For counts or categories a t test does not apply; use a test built for that kind of data.",
      },
      {
        assumption:
          "Each value is independent — no value is a repeat measurement of another, and no two values come from the same subject.",
        ifNot: "Repeated or matched values need a paired test instead.",
      },
      {
        assumption:
          "The values are roughly symmetric around their mean (no strong skew), or the sample is large enough that the mean still behaves well.",
        ifNot:
          "With skewed data or a small sample, use the Wilcoxon signed-rank test (answer “No” to the Gaussian question) or transform the data first.",
      },
      {
        assumption: "No single value dominates the result — check for extreme outliers before trusting the mean.",
        ifNot: "Investigate outliers first; one extreme value can move the mean and the P value a lot.",
      },
      {
        assumption:
          "The hypothetical value was picked before looking at the data, not chosen to match the observed mean.",
        ifNot: "Testing against a value picked from the same data makes the P value meaningless.",
      },
    ],
  },
  "one-sample-ks": {
    title: "One-sample Kolmogorov–Smirnov test — checklist",
    whenToUse:
      "Use this when you have one group of numbers and want to test whether they could have come from a particular theoretical distribution (Normal, Lognormal, Exponential or Uniform).",
    items: [
      {
        assumption: "The values are numbers on a continuous scale — measurements, not counts or categories.",
        ifNot: "For counts or categories this test does not apply; a chi-square goodness-of-fit test is built for that kind of data.",
      },
      {
        assumption: "Each value is independent — no value is a repeat measurement of another, and no two values come from the same subject.",
        ifNot: "Repeated or matched values need a test that accounts for the matching.",
      },
      {
        assumption:
          "The reference distribution and its parameters were picked before looking at the data — or, if the parameters were estimated from the same sample, the P value is only approximate (anti-conservative).",
        ifNot:
          "A distribution fitted to the same data and then tested against it will look like a better fit than it is; enter the parameters in advance when you can.",
      },
      {
        assumption:
          "The values are not heavily rounded or tied — the test compares cumulative distributions, and many tied values blunt it.",
        ifNot: "With many ties the P value is asymptotic, not exact, and the test loses power.",
      },
      {
        assumption:
          "The sample is big enough to notice a mismatch — the test is most sensitive near the centre of the distribution and weak in the tails.",
        ifNot: "A non-significant result on a small sample is weak evidence that the data follow the distribution.",
      },
    ],
  },
  "wilcoxon-signed-rank": {
    title: "Wilcoxon signed-rank test — checklist",
    whenToUse:
      "Use this when you have one group of numbers and want to test whether its median differs from a chosen value, without assuming the values follow a normal distribution.",
    items: [
      {
        assumption:
          "The values are numbers on a continuous scale, or at least ordered — the test ranks the distances from the hypothetical value.",
        ifNot: "For unordered categories this test does not apply.",
      },
      {
        assumption: "Each value is independent — no value is a repeat measurement of another.",
        ifNot: "Repeated or matched values need a paired test instead.",
      },
      {
        assumption: "The values are roughly symmetric around their median, so the median is a fair centre to test.",
        ifNot:
          "With a strongly lopsided distribution, consider the sign test, which only asks whether values fall above or below the hypothetical value.",
      },
      {
        assumption:
          "The hypothetical value was picked before looking at the data, not chosen to match the observed median.",
        ifNot: "Testing against a value picked from the same data makes the P value meaningless.",
      },
    ],
  },
  "two-sample-t": {
    title: "Unpaired t test — checklist",
    whenToUse: "Use this when you have two independent groups of numbers and want to test whether their means differ.",
    items: [
      {
        assumption:
          "The two groups are independent — no subject appears in both groups, and no value in one group is matched to a value in the other.",
        ifNot: "Matched or repeated measurements need a paired t test instead.",
      },
      {
        assumption: "The outcome is a number on a continuous scale in both groups.",
        ifNot: "For counts or categories a t test does not apply; use a test built for that kind of data.",
      },
      {
        assumption:
          "Each group is roughly symmetric around its mean (no strong skew), or each group is large enough that its mean still behaves well.",
        ifNot:
          "With skewed data or small groups, use the Mann-Whitney test (answer “No” to the Gaussian question) or transform the data first.",
      },
      {
        assumption: "The two groups have similar spread — the t test pools their variances.",
        ifNot:
          "When the spreads clearly differ, use Welch's t test (answer “No” to the equal-variances question); it does not pool the variances.",
      },
      {
        assumption: "No single value dominates either group — check for extreme outliers before trusting the means.",
        ifNot: "Investigate outliers first; one extreme value can move a mean and the P value a lot.",
      },
    ],
  },
  "paired-t": {
    title: "Paired t test — checklist",
    whenToUse:
      "Use this when each value in one group is matched to one value in the other — the same subject measured twice, or matched pairs — and you want to test whether the mean difference is zero.",
    items: [
      {
        assumption:
          "The pairing is real: each pair belongs together (same subject, or a deliberate match), and the difference within a pair is what matters.",
        ifNot:
          "If the groups are actually independent, use an unpaired t test — pairing unrelated values throws away information.",
      },
      {
        assumption:
          "The differences between pairs are roughly symmetric around their mean (no strong skew), or there are enough pairs that the mean difference still behaves well.",
        ifNot:
          "With skewed differences or few pairs, use the Wilcoxon signed-rank test (answer “No” to the Gaussian question) or transform the data first.",
      },
      {
        assumption:
          "The pairs are independent of each other — no subject appears in two pairs, and no pair shares a subject with another.",
        ifNot: "Overlapping pairs need a model that accounts for the sharing, such as a mixed-effects analysis.",
      },
      {
        assumption:
          "No single pair dominates the result — check the largest differences before trusting the mean difference.",
        ifNot:
          "Investigate extreme pairs first; one wild difference can move the mean difference and the P value a lot.",
      },
    ],
  },
  "mann-whitney": {
    title: "Mann-Whitney test — checklist",
    whenToUse:
      "Use this when you have two independent groups and want to test whether one tends to give larger values than the other, without assuming either group follows a normal distribution.",
    items: [
      {
        assumption:
          "The two groups are independent — no subject appears in both groups, and no value in one group is matched to a value in the other.",
        ifNot: "Matched or repeated measurements need a paired rank test instead.",
      },
      {
        assumption:
          "The outcome is at least ordered — numbers, or ranks such as scores — so that values from the two groups can be ranked together.",
        ifNot: "For unordered categories this test does not apply.",
      },
      {
        assumption: "Each group's values are independent of each other within the group.",
        ifNot: "Repeated measurements within a group need a model that accounts for the repeats.",
      },
      {
        assumption:
          "If you want to read the result as a difference in medians, the two distributions have similar shapes and differ mainly in where they sit.",
        ifNot:
          "When the shapes differ a lot, the test still works, but report it as one group tending to larger values — not as a median difference.",
      },
    ],
  },
  "wilcoxon-paired": {
    title: "Wilcoxon signed-rank test (paired) — checklist",
    whenToUse:
      "Use this when each value in one group is matched to one value in the other and you want to test whether the median difference is zero, without assuming the differences follow a normal distribution.",
    items: [
      {
        assumption:
          "The pairing is real: each pair belongs together (same subject, or a deliberate match), and the difference within a pair is what matters.",
        ifNot:
          "If the groups are actually independent, use the Mann-Whitney test — pairing unrelated values throws away information.",
      },
      {
        assumption:
          "The differences are roughly symmetric around their median, so the median is a fair centre to test.",
        ifNot:
          "With a strongly lopsided set of differences, consider the sign test, which only asks whether differences fall above or below zero.",
      },
      {
        assumption: "The pairs are independent of each other — no subject appears in two pairs.",
        ifNot: "Overlapping pairs need a model that accounts for the sharing.",
      },
    ],
  },
  anova: {
    title: "One-way ANOVA — checklist",
    whenToUse:
      "Use this when you have three or more independent groups of numbers and want to test whether any group's mean differs from the others.",
    items: [
      {
        assumption: "The groups are independent — no subject appears in more than one group.",
        ifNot: "Matched or repeated measurements need a repeated-measures ANOVA instead.",
      },
      {
        assumption: "The outcome is a number on a continuous scale in every group.",
        ifNot: "For counts or categories an ANOVA does not apply; use a test built for that kind of data.",
      },
      {
        assumption:
          "Each group is roughly symmetric around its mean (no strong skew), or each group is large enough that its mean still behaves well.",
        ifNot:
          "With skewed data or small groups, use the Kruskal-Wallis test (answer “No” to the Gaussian question) or transform the data first.",
      },
      {
        assumption: "The groups have similar spread — the ANOVA pools their variances.",
        ifNot:
          "When the spreads clearly differ, answer “No” to the equal-SDs question: Welch's and Brown-Forsythe ANOVAs are reported instead, and they do not pool the variances.",
      },
      {
        assumption: "No single value dominates any group — check for extreme outliers before trusting the means.",
        ifNot: "Investigate outliers first; one extreme value can move a group mean and the P value a lot.",
      },
      {
        assumption:
          "The comparisons you will run afterwards were planned before seeing the results — the ANOVA only says that some difference exists, not where it is.",
        ifNot:
          "Comparisons picked because the data looked interesting need a stricter correction for multiple testing.",
      },
    ],
  },
  "kruskal-wallis": {
    title: "Kruskal-Wallis test — checklist",
    whenToUse:
      "Use this when you have three or more independent groups and want to test whether one tends to give larger values than the others, without assuming any group follows a normal distribution.",
    items: [
      {
        assumption: "The groups are independent — no subject appears in more than one group.",
        ifNot: "Matched or repeated measurements need the Friedman test instead.",
      },
      {
        assumption:
          "The outcome is at least ordered — numbers, or ranks such as scores — so that values from all groups can be ranked together.",
        ifNot: "For unordered categories this test does not apply.",
      },
      {
        assumption: "Each group's values are independent of each other within the group.",
        ifNot: "Repeated measurements within a group need a model that accounts for the repeats.",
      },
      {
        assumption:
          "If you want to read the result as a difference in medians, the distributions have similar shapes and differ mainly in where they sit.",
        ifNot:
          "When the shapes differ a lot, the test still works, but report it as one group tending to larger values — not as a median difference.",
      },
    ],
  },
  "rm-anova": {
    title: "Repeated-measures ANOVA — checklist",
    whenToUse:
      "Use this when the same subjects are measured under three or more conditions and you want to test whether any condition's mean differs from the others.",
    items: [
      {
        assumption: "Every subject was measured in every condition — the matching is what gives this test its power.",
        ifNot:
          "A subject missing a condition drops out of the analysis entirely; with patchy data, consider a mixed-effects model instead.",
      },
      {
        assumption: "The outcome is a number on a continuous scale in every condition.",
        ifNot: "For counts or categories this test does not apply.",
      },
      {
        assumption:
          "Each condition is roughly symmetric around its mean (no strong skew), or there are enough subjects that the means still behave well.",
        ifNot:
          "With skewed data or few subjects, use the Friedman test (answer “No” to the Gaussian question) or transform the data first.",
      },
      {
        assumption: "Sphericity holds: the differences between every pair of conditions vary by similar amounts.",
        ifNot:
          "When sphericity is doubtful, apply the Geisser-Greenhouse correction (answer “No” to the sphericity question); it widens the P value to allow for the uneven differences.",
      },
      {
        assumption: "The subjects are independent of each other — no subject's values influence another's.",
        ifNot:
          "Subjects measured in clusters (for example, animals from the same litter) need a model that accounts for the clustering.",
      },
    ],
  },
  friedman: {
    title: "Friedman test — checklist",
    whenToUse:
      "Use this when the same subjects are measured under three or more conditions and you want to test whether one condition tends to give larger values than the others, without assuming any condition follows a normal distribution.",
    items: [
      {
        assumption: "Every subject was measured in every condition — the matching is what gives this test its power.",
        ifNot: "A subject missing a condition drops out; with patchy data, consider a mixed-effects model instead.",
      },
      {
        assumption:
          "The outcome is at least ordered — numbers, or ranks such as scores — so that each subject's values can be ranked across conditions.",
        ifNot: "For unordered categories this test does not apply.",
      },
      {
        assumption: "The blocks (subjects) are independent of each other.",
        ifNot: "Subjects measured in clusters need a model that accounts for the clustering.",
      },
    ],
  },
  "two-way-anova": {
    title: "Two-way ANOVA — checklist",
    whenToUse:
      "Use this when two factors (for example, treatment and time) may each affect a numeric outcome, and you want to test both factors and whether they interact.",
    items: [
      {
        assumption:
          "The observations are independent — no subject appears in more than one cell, unless the design is repeated-measures.",
        ifNot: "Repeated measurements need the repeated-measures design (choose it in the wizard).",
      },
      {
        assumption: "The outcome is a number on a continuous scale.",
        ifNot: "For counts or categories an ANOVA does not apply.",
      },
      {
        assumption:
          "The residuals — what is left after the factors explain what they can — are roughly symmetric, with similar spread in every cell.",
        ifNot:
          "With skewed residuals or very uneven spread between cells, use the Scheirer-Ray-Hare test (answer “non-parametric” to the design question) or transform the data first.",
      },
      {
        assumption:
          "You read the interaction first: if the factors interact, the effect of one factor depends on the other, so a single main-effect summary misleads.",
        ifNot:
          "With a significant interaction, compare the groups within each level of the other factor instead of reporting the main effects alone.",
      },
      {
        assumption:
          "Each cell holds enough replicates to estimate its mean and spread — one value per cell can test the factors but cannot test the interaction.",
        ifNot:
          "Without replicates, the interaction cannot be separated from noise; replicate within cells if the interaction matters.",
      },
    ],
  },
  "two-way-anova-rm": {
    title: "Repeated-measures two-way ANOVA — checklist",
    whenToUse:
      "Use this when two factors may affect a numeric outcome and one of them is repeated within each subject (for example, every subject measured at several times, under several treatments).",
    items: [
      {
        assumption:
          "Every subject was measured at every level of the repeated factor — the matching is what gives this test its power.",
        ifNot:
          "A subject missing a level drops out of that comparison; with patchy data, consider a mixed-effects model instead.",
      },
      {
        assumption: "The outcome is a number on a continuous scale.",
        ifNot: "For counts or categories this test does not apply.",
      },
      {
        assumption: "The residuals are roughly symmetric, with similar spread in every cell.",
        ifNot:
          "With skewed residuals or very uneven spread, use the Scheirer-Ray-Hare test or transform the data first.",
      },
      {
        assumption:
          "Sphericity holds for the repeated factor: the differences between every pair of its levels vary by similar amounts.",
        ifNot:
          "When sphericity is doubtful, apply the Geisser-Greenhouse correction (answer “No” to the sphericity question).",
      },
      {
        assumption:
          "You read the interaction first: if the factors interact, the effect of one factor depends on the other, so a single main-effect summary misleads.",
        ifNot:
          "With a significant interaction, compare the groups within each level of the other factor instead of reporting the main effects alone.",
      },
    ],
  },
  "two-way-anova-srh": {
    title: "Scheirer-Ray-Hare test — checklist",
    whenToUse:
      "Use this when two factors may affect an outcome and you want to test both factors and their interaction, without assuming the outcome follows a normal distribution.",
    items: [
      {
        assumption: "The observations are independent — no subject appears in more than one cell.",
        ifNot: "Repeated measurements need a repeated-measures or mixed-effects design instead.",
      },
      {
        assumption: "The outcome is at least ordered, so that all values can be ranked together.",
        ifNot: "For unordered categories this test does not apply.",
      },
      {
        assumption:
          "The cells have similar distribution shapes if you want to read the result as a difference in medians.",
        ifNot:
          "When the shapes differ a lot, report the result as one cell tending to larger values — not as a median difference.",
      },
      {
        assumption:
          "The interaction result is treated as approximate: ranking the data first makes the interaction test less exact than the main-effect tests.",
        ifNot:
          "If the interaction is the question that matters most, consider transforming the data and running a parametric two-way ANOVA instead.",
      },
    ],
  },
  "three-way-anova": {
    title: "Three-way ANOVA — checklist",
    whenToUse:
      "Use this when three factors may each affect a numeric outcome, and you want to test all three factors and how they interact.",
    items: [
      {
        assumption: "The observations are independent — no subject appears in more than one cell.",
        ifNot: "Repeated measurements need a repeated-measures or mixed-effects design instead.",
      },
      {
        assumption: "The outcome is a number on a continuous scale.",
        ifNot: "For counts or categories an ANOVA does not apply.",
      },
      {
        assumption: "The residuals are roughly symmetric, with similar spread in every cell.",
        ifNot: "With skewed residuals or very uneven spread, transform the data first or use a rank-based test.",
      },
      {
        assumption:
          "Each cell holds enough replicates to estimate the three-way interaction — the number of cells grows fast with three factors.",
        ifNot: "Without replicates in every cell, the higher-order interactions cannot be separated from noise.",
      },
      {
        assumption:
          "You decided before running which comparisons matter: with three factors, the list of possible interactions is long and most of them will be hard to interpret.",
        ifNot:
          "Comparisons picked because the data looked interesting need a stricter correction for multiple testing.",
      },
      {
        assumption:
          "You read the interactions before the main effects: a significant interaction means the effect of one factor depends on the others.",
        ifNot:
          "With a significant interaction, compare the groups within each level of the other factors instead of reporting the main effects alone.",
      },
    ],
  },
  "multifactor-anova": {
    title: "Multifactor ANOVA — checklist",
    whenToUse:
      "Use this when one or more factors may each affect a numeric outcome, and you want to test all of them — and how they interact — in one analysis, without reorganising the table for each factor count. It tests the main effects and every two- and three-way interaction; with four or more factors, no four-way interaction is tested.",
    items: [
      {
        assumption: "The observations are independent — no subject appears in more than one cell.",
        ifNot: "Repeated measurements need a repeated-measures or mixed-effects design instead.",
      },
      {
        assumption: "The outcome is a number on a continuous scale.",
        ifNot: "For counts or categories an ANOVA does not apply.",
      },
      {
        assumption: "The residuals are roughly symmetric, with similar spread in every cell.",
        ifNot: "With skewed residuals or very uneven spread, transform the data first or use a rank-based test.",
      },
      {
        assumption:
          "Each combination holds enough replicates to estimate the interactions — the number of cells grows fast with each factor (four 3-level factors already make 81 combinations).",
        ifNot: "Without replicates in every combination, the higher-order interactions cannot be separated from noise.",
      },
      {
        assumption:
          "You decided before running which comparisons matter: with several factors, the list of possible interactions is long and most of them will be hard to interpret.",
        ifNot:
          "Comparisons picked because the data looked interesting need a stricter correction for multiple testing.",
      },
      {
        assumption:
          "You read the interactions before the main effects: a significant interaction means the effect of one factor depends on the others.",
        ifNot:
          "With a significant interaction, compare the groups within each level of the other factors instead of reporting the main effects alone.",
      },
    ],
  },
  "linear-regression": {
    title: "Linear regression — checklist",
    whenToUse:
      "Use this when you want to describe how a numeric Y changes with X, or predict Y from X, and the relationship looks like a straight line.",
    items: [
      {
        assumption: "The relationship is straight — check a scatter plot of Y against X before fitting, not after.",
        ifNot:
          "A curved relationship needs a curve fit (nonlinear regression) or a transformation, not a straight line through a curve.",
      },
      {
        assumption:
          "Each point is independent — no point is a repeat measurement of another, and no two points share a subject.",
        ifNot: "Repeated measurements need a model that accounts for the repeats, such as a mixed-effects analysis.",
      },
      {
        assumption: "The scatter around the line is similar all along X — no funnel shape that widens or narrows.",
        ifNot:
          "When the scatter grows with Y, weight the points (the wizard offers 1/Y or 1/Y² weighting) or transform Y first.",
      },
      {
        assumption:
          "The residuals — the distances from the line — are roughly symmetric, which matters most for small samples and for confidence intervals.",
        ifNot: "With skewed residuals, transform Y first or use a robust fit.",
      },
      {
        assumption:
          "No single point drags the line: check points with extreme X (high leverage) and points far from the line.",
        ifNot: "Investigate influential points first; one point can move the slope and the P value a lot.",
      },
      {
        assumption: "X is measured precisely, or nearly so — the fit assumes the scatter is all in Y.",
        ifNot: "When both X and Y carry similar measurement error, use Deming regression instead.",
      },
      {
        assumption:
          "Forcing the line through the origin is only justified when Y really is zero at X = 0 — the wizard asks, and “No” is the safe default.",
        ifNot: "Forcing through the origin when it does not hold bends the whole line and biases the slope.",
      },
    ],
  },
  "compare-slopes": {
    title: "Compare slopes and intercepts — checklist",
    whenToUse:
      "Use this when you fitted a line to each of two or more Y data sets on the same X and want to know whether the lines really differ — whether their slopes differ, and (when they don't) whether the lines are identical or parallel with different intercepts.",
    items: [
      {
        assumption: "Each data set's relationship is straight — check a scatter plot of Y against X before comparing, not after.",
        ifNot:
          "A curved relationship needs a curve fit (nonlinear regression) or a transformation, not a comparison of straight lines through a curve.",
      },
      {
        assumption: "Each point is independent — no point is a repeat measurement of another, and no two points share a subject.",
        ifNot: "Repeated measurements need a model that accounts for the repeats, such as a mixed-effects analysis.",
      },
      {
        assumption:
          "The scatter around the line is similar in every data set — the comparison pools one residual variance across them.",
        ifNot:
          "When one data set scatters much more than another, the pooled variance misleads both tests; compare the lines another way (for example, fit each on its own and compare the slopes with their standard errors).",
      },
      {
        assumption:
          "The residuals — the distances from each line — are roughly symmetric, which matters most for small samples and for confidence intervals.",
        ifNot: "With skewed residuals, transform Y first or use a robust fit.",
      },
      {
        assumption: "No single point drags a line: check points with extreme X (high leverage) and points far from the line.",
        ifNot: "Investigate influential points first; one point can move a slope and the P value a lot.",
      },
      {
        assumption:
          "The lines are compared where the data are: the X ranges should overlap, and the intercepts are compared at X = 0.",
        ifNot:
          "Lines fitted on disjoint X ranges, or intercepts at an X far outside the data, are extrapolations — the comparison still runs, but say so when you report it.",
      },
    ],
  },
  "nonlinear-regression": {
    title: "Nonlinear regression — checklist",
    whenToUse:
      "Use this when Y follows a curve with X — a dose-response, a growth or decay, a binding curve — and you want the curve's parameters (such as EC50 or a rate constant) rather than just a line.",
    items: [
      {
        assumption:
          "The curve's shape comes from the mechanism or prior knowledge — a dose-response, a decay, a binding model — not from trying shapes until one happens to fit.",
        ifNot:
          "A shape picked because it fits this data set will flatter the data and its parameters will not generalise.",
      },
      {
        assumption:
          "Every parameter means something and the data can pin it down: enough points spread across the curve, including near its bends and plateaus.",
        ifNot:
          "Parameters the data cannot see (for example, a top plateau with no points near it) come back with absurd values and wide intervals — fix them or collect the missing points.",
      },
      {
        assumption: "The residuals are independent, with similar spread all along X.",
        ifNot: "When the scatter grows with Y, weight the points or transform Y first.",
      },
      {
        assumption: "The starting values are sensible — the fit searches from them and can stall on a bad start.",
        ifNot:
          "If the fit fails or looks wrong, start from values read off the data (for example, the half-maximal X) rather than the defaults.",
      },
      {
        assumption:
          "Replicates at each X help judge lack of fit: without them, a curve can look good while missing the true shape.",
        ifNot:
          "With no replicates, check the residuals for a pattern (runs of points above, then below, the curve) — a pattern means the shape is wrong.",
      },
      {
        assumption:
          "The fitted parameters, not the R² alone, are what you report — a flexible curve can hug the points while its parameters stay meaningless.",
        ifNot:
          "Compare candidate shapes by whether their parameters are stable and interpretable, not only by which fits tightest.",
      },
    ],
  },
  survival: {
    title: "Survival analysis (log-rank) — checklist",
    whenToUse:
      "Use this when you compare how long subjects survive (or stay event-free) in two or more groups, with some subjects still event-free when follow-up ends.",
    items: [
      {
        assumption: "The groups were defined before follow-up started — not picked after seeing who lived longest.",
        ifNot: "Groups defined from the outcome make the comparison circular.",
      },
      {
        assumption:
          "Censoring is unrelated to the chance of the event: a subject who leaves follow-up early is no sicker or healthier than one who stays.",
        ifNot:
          "When sicker subjects drop out first, the curves are biased — the comparison no longer measures the groups, it measures who stayed.",
      },
      {
        assumption:
          "Follow-up ran long enough to see events in each group — a comparison with almost no events has almost no power.",
        ifNot:
          "With too few events, report the curves and the follow-up time, and treat the P value as the weak evidence it is.",
      },
      {
        assumption:
          "The log-rank test compares the whole curves, giving each event time similar weight — it does not assume the curves keep a fixed ratio.",
        ifNot:
          "When the curves cross, a single summary such as a hazard ratio misleads; describe where the curves differ instead.",
      },
      {
        assumption:
          "The test is about events, not subjects: what matters is how many events happened, not only how many subjects were enrolled.",
        ifNot: "A large study with few events is still a small study for this test.",
      },
      {
        assumption:
          "When three or more groups are compared pair by pair, the P values are corrected for multiple testing.",
        ifNot:
          "Uncorrected pairwise P values overstate the evidence; the wizard offers Holm or false-discovery-rate correction.",
      },
    ],
  },
  "cox-ph": {
    title: "Cox proportional-hazards regression — checklist",
    whenToUse:
      "Use this when you want to estimate how variables change the hazard (the event rate) over follow-up time, while allowing for subjects who are still event-free when follow-up ends.",
    items: [
      {
        assumption:
          "The hazards stay proportional: the ratio between two subjects' hazards does not drift over follow-up time.",
        ifNot:
          "When the ratio changes with time, a single hazard ratio misleads — stratify, or let the effect vary with time.",
      },
      {
        assumption:
          "Censoring is unrelated to the chance of the event: a subject who leaves follow-up early is no sicker or healthier than one who stays.",
        ifNot: "When sicker subjects drop out first, the hazard ratios are biased.",
      },
      {
        assumption:
          "There are enough events for the variables fitted — roughly ten events per variable is a common rule of thumb.",
        ifNot:
          "With too few events per variable, the estimates swing wildly; fit fewer variables or collect more follow-up.",
      },
      {
        assumption:
          "The covariates are measured before follow-up (or handled as time-varying with care) — a variable measured after the event cannot explain it.",
        ifNot:
          "Variables recorded after the event, or changed by the treatment, do not belong in the model as ordinary covariates.",
      },
      {
        assumption:
          "No two covariates are near-duplicates of each other — strongly correlated variables split one effect between them and inflate the uncertainty.",
        ifNot: "Drop or combine near-duplicate variables before fitting.",
      },
      {
        assumption:
          "Tied event times are handled by the method the wizard asks about — Efron is the usual default; with many ties the choice matters.",
        ifNot: "With heavy ties, check that the hazard ratios do not hinge on the tie method.",
      },
    ],
  },
  "correlation-pearson": {
    title: "Pearson correlation — checklist",
    whenToUse:
      "Use this when you want one number for how closely two numeric variables move together in a straight line.",
    items: [
      {
        assumption: "Both variables are numbers on a continuous scale.",
        ifNot: "For ordered ranks or categories, use Spearman correlation instead.",
      },
      {
        assumption:
          "The relationship is a straight line — check a scatter plot first; a strong curve can still give a weak r.",
        ifNot:
          "A curved but consistent relationship needs Spearman correlation (monotonic, not necessarily straight) or a curve fit.",
      },
      {
        assumption: "No single point dominates the result — one extreme pair can create a correlation, or hide one.",
        ifNot: "Investigate outlying pairs first; report r with and without them if they matter.",
      },
      {
        assumption:
          "The pairs are independent — no subject contributes two pairs, and no pair shares a subject with another.",
        ifNot: "Repeated measurements need a method that accounts for the repeats.",
      },
      {
        assumption:
          "A strong correlation does not mean one variable causes the other — a third variable, or the study design, may explain both.",
        ifNot: "Treat r as a measure of association, and look for the cause elsewhere.",
      },
    ],
  },
  "correlation-spearman": {
    title: "Spearman correlation — checklist",
    whenToUse:
      "Use this when you want one number for how consistently two variables rise (or fall) together, without assuming the relationship is a straight line or the values follow a normal distribution.",
    items: [
      {
        assumption:
          "Both variables are at least ordered — numbers, or ranks such as scores — so that their values can be ranked.",
        ifNot: "For unordered categories this test does not apply.",
      },
      {
        assumption:
          "The relationship is monotonic: as one rises, the other consistently rises (or consistently falls), even if not in a straight line.",
        ifNot:
          "A U-shaped or other non-monotonic relationship gives a Spearman r near zero even when the variables are strongly related — plot the data first.",
      },
      {
        assumption: "The pairs are independent — no subject contributes two pairs.",
        ifNot: "Repeated measurements need a method that accounts for the repeats.",
      },
      {
        assumption:
          "A strong correlation does not mean one variable causes the other — a third variable, or the study design, may explain both.",
        ifNot: "Treat r as a measure of association, and look for the cause elsewhere.",
      },
    ],
  },
  "correlation-kendall": {
    title: "Kendall's tau correlation — checklist",
    whenToUse:
      "Use this when you want one number for how consistently two variables rise (or fall) together, based on whether pairs of observations agree in order — without assuming a straight line or a normal distribution. Prefer it for small samples or many tied values.",
    items: [
      {
        assumption:
          "Both variables are at least ordered — numbers, or ranks such as scores — so that pairs of observations can be compared in order.",
        ifNot: "For unordered categories this test does not apply.",
      },
      {
        assumption:
          "The relationship is monotonic: as one rises, the other consistently rises (or consistently falls), even if not in a straight line.",
        ifNot:
          "A U-shaped or other non-monotonic relationship gives a tau near zero even when the variables are strongly related — plot the data first.",
      },
      {
        assumption: "The pairs are independent — no subject contributes two pairs.",
        ifNot: "Repeated measurements need a method that accounts for the repeats.",
      },
      {
        assumption:
          "A strong correlation does not mean one variable causes the other — a third variable, or the study design, may explain both.",
        ifNot: "Treat tau as a measure of association, and look for the cause elsewhere.",
      },
    ],
  },
  "chi-square": {
    title: "Chi-square test (contingency table) — checklist",
    whenToUse:
      "Use this when each observation falls in one category of each of two variables (or one variable and one expected distribution), and you want to know whether the two classifications are associated — or whether the counts match what you expected.",
    items: [
      {
        assumption:
          "The values are counts of independent observations — each observation counted once, in exactly one cell.",
        ifNot:
          "Percentages, means or repeated counts of the same subject do not qualify; re-count the independent observations, or use a test that accounts for the repeats (McNemar or Cochran's Q for paired categories).",
      },
      {
        assumption:
          "Expected counts under the null are not tiny — the chi-square approximation needs most expected counts at least about 5. On a 2×2 table with small expected counts, Fisher's exact test (offered in the wizard) is the safe choice.",
        ifNot: "With small expected counts the P value can be far off; use Fisher's exact test on a 2×2, or combine sparse categories before testing.",
      },
      {
        assumption:
          "The categories are fixed in advance — rows and columns were not chosen after seeing which split looked biggest.",
        ifNot: "Categories carved around the data make the P value meaningless; define them from the study design instead.",
      },
      {
        assumption:
          "A significant result says the variables are associated — it does not say one causes the other, nor which cells drive it.",
        ifNot: "Look at the observed-versus-expected counts (and the pattern of residuals) before claiming where the association sits; causation needs a design that supports it.",
      },
    ],
  },
  "chi-square-gof": {
    title: "Chi-square goodness-of-fit test — checklist",
    whenToUse:
      "Use this when you have counts in several categories and a distribution you expected before collecting them — equal shares, given counts, or given percentages — and want to know whether the observed counts are compatible with it.",
    items: [
      {
        assumption:
          "The values are counts — each observation in exactly one category, counted once.",
        ifNot: "Fractions, percentages of different totals, or repeated tallies of the same subjects cannot be tested this way; go back to the raw counts.",
      },
      {
        assumption:
          "The expected distribution was written down before the data were collected — equal proportions, or counts and percentages chosen independently of what you observed.",
        ifNot:
          "Expected values fitted to the same counts will always look compatible; the test then measures nothing. Enter the expectation you had in advance.",
      },
      {
        assumption:
          "Every expected count is reasonably large (about 5 or more); rare categories blunt the approximation.",
        ifNot: "Merge rare categories with their neighbours — with the merged expectation summed too — or collect more data.",
      },
      {
        assumption:
          "Categories are mutually exclusive and exhaustive — no observation falls in two categories, and none falls outside all of them.",
        ifNot: "Overlap or leftovers break the counts the test assumes; fix the category definitions first.",
      },
    ],
  },
  "binomial-test": {
    title: "Binomial test — checklist",
    whenToUse:
      "Use this when each trial lands in one of two categories (success or failure) and you want to know whether the success rate differs from a proportion you chose in advance — classically, whether it differs from one half.",
    items: [
      {
        assumption:
          "Each trial is independent — one trial's outcome does not change another's chance, and no subject is counted twice.",
        ifNot:
          "Clustered or repeated trials (several attempts per subject) need a model that accounts for the grouping; counting them as independent overstates the evidence.",
      },
      {
        assumption:
          "Every trial had the same chance of success under the null — the expected proportion applies to all of them alike.",
        ifNot:
          "If the chance genuinely differed between trials (different doses, days or sites), a single proportion is the wrong summary; analyse the groups separately or model the difference.",
      },
      {
        assumption:
          "The expected proportion was chosen before seeing the results — not set to the observed rate or to a value the data suggested.",
        ifNot: "Testing against a proportion picked from the same data makes the P value meaningless.",
      },
      {
        assumption:
          "The two categories are exhaustive — every trial is a success or a failure, with no third outcome quietly dropped.",
        ifNot: "Dropped outcomes (indeterminate, missing) can bias the rate; account for every trial or state explicitly which were excluded and why.",
      },
    ],
  },
  mcnemar: {
    title: "McNemar's test — checklist",
    whenToUse:
      "Use this when the same subjects (or matched pairs) were measured twice on a yes/no outcome, and you want to know whether the two measurements disagree systematically — whether people tend to move one way rather than the other.",
    items: [
      {
        assumption:
          "The data really are paired — the same subjects, or deliberately matched pairs, measured twice. Independent groups need the chi-square test instead.",
        ifNot: "Running McNemar on two independent groups counts the wrong pairs and answers the wrong question.",
      },
      {
        assumption:
          "Only the pairs that changed (yes→no and no→yes) carry information about the shift; pairs that stayed put do not enter the statistic.",
        ifNot:
          "If very few pairs changed, the test has almost no data however large the table looks — report how many changed each way alongside it.",
      },
      {
        assumption:
          "The outcome is genuinely binary at both times — borderline cases were classified by a rule fixed in advance.",
        ifNot: "A fuzzy threshold applied after seeing the pairs can manufacture or erase changes; fix the classification rule first.",
      },
      {
        assumption:
          "Pairs are independent of one another.",
        ifNot: "If pairs share subjects, clinics or households, the counts are not independent and the P value is too optimistic.",
      },
    ],
  },
  "nested-t-test": {
    title: "Nested t test — checklist",
    whenToUse:
      "Use this when observations are grouped inside subjects (for example several cells per animal), the groups you compare sit at the subject level, and you want a t test that counts subjects — not their repeated measurements — as the replication.",
    items: [
      {
        assumption:
          "The nesting is real: each measurement belongs to exactly one subject, and subjects belong to one group.",
        ifNot:
          "If the same subjects appear in both groups, the design is paired or repeated-measures rather than nested; an ordinary t test there counts the wrong units.",
      },
      {
        assumption:
          "There are at least two subjects per group — the test's degrees of freedom come from subjects, so one subject per group leaves nothing to test with.",
        ifNot: "Add subjects; more measurements per subject cannot substitute for more subjects.",
      },
      {
        assumption:
          "Subject means are roughly symmetric (no strong skew or single dominant subject), or there are enough subjects that the mean behaves well.",
        ifNot:
          "With few, skewed subject means, treat the result cautiously and consider transforming the measurement or collecting more subjects.",
      },
      {
        assumption:
          "Unequal numbers of measurements per subject are fine for the fit, but a subject measured many more times does not count as several subjects.",
        ifNot:
          "If one subject dominates a group's measurement count, check that subject's values before trusting the comparison.",
      },
    ],
  },
  "nested-anova": {
    title: "Nested ANOVA — checklist",
    whenToUse:
      "Use this when observations are grouped inside subjects and you are comparing several groups that sit at the subject level — the nested analogue of one-way ANOVA, counting subjects as the replication.",
    items: [
      {
        assumption:
          "Each observation belongs to exactly one subject, and each subject to exactly one group — the nesting structure matches the design.",
        ifNot:
          "Subjects appearing in several groups make this a crossed or repeated-measures design, which nested ANOVA does not model.",
      },
      {
        assumption:
          "There are at least two subjects per group; degrees of freedom come from subjects.",
        ifNot: "One subject per group leaves no error degrees of freedom at the group level; collect more subjects.",
      },
      {
        assumption:
          "Within-group scatter is comparable across groups, and subject means are not dominated by one extreme subject.",
        ifNot: "Check for outlying subjects first; one extreme subject can move both the group mean and the error estimate.",
      },
      {
        assumption:
          "The overall test comes first: follow-up comparisons only mean much if the groups differ overall, and the correction you pick controls the extra error from looking at many pairs.",
        ifNot: "Hunting through pairs after a non-significant overall test manufactures false positives; keep the correction on.",
      },
    ],
  },
  "multiple-regression": {
    title: "Multiple regression — checklist",
    whenToUse:
      "Use this when one numeric outcome should be explained by several predictors at once, and you want each predictor's association with the outcome holding the others fixed.",
    items: [
      {
        assumption:
          "Each predictor relates to the outcome roughly linearly (possibly after transforming a variable); the model adds straight-line effects.",
        ifNot: "Curved relationships need a transformed variable, an added squared term, or a different model — plot outcome against each predictor first.",
      },
      {
        assumption:
          "Rows are independent — no row is a repeat measurement of another, and no two rows come from the same subject unless that is modelled.",
        ifNot: "Repeated rows need a mixed model or per-subject summaries; treating repeats as independent shrinks the standard errors unfairly.",
      },
      {
        assumption:
          "The predictors are not near-duplicates of one another — two columns carrying almost the same information make the individual coefficients unstable, even when the fit looks good.",
        ifNot: "Drop one of the duplicates or combine them; check the multicollinearity (VIF) table in the results.",
      },
      {
        assumption:
          "There are comfortably more rows than predictors, and no single row has extreme leverage on the fit.",
        ifNot: "With few rows per predictor the coefficients chase noise; collect more rows or fit fewer predictors.",
      },
      {
        assumption:
          "A predictor's coefficient is an association holding the other included predictors fixed — not proof that changing it would change the outcome.",
        ifNot: "Causal claims need a design (randomization) or assumptions the regression alone cannot supply.",
      },
    ],
  },
  "multiple-logistic-regression": {
    title: "Multiple logistic regression — checklist",
    whenToUse:
      "Use this when the outcome is yes/no (1/0) and several predictors at once should explain its probability — the model estimates how each predictor shifts the odds, holding the others fixed.",
    items: [
      {
        assumption:
          "The outcome is one binary event per row, coded 1 for the event and 0 otherwise — every row is an independent trial.",
        ifNot: "Counts, proportions over several trials, or repeated rows per subject need a different model (binomial, Poisson or mixed logistic).",
      },
      {
        assumption:
          "Each predictor's effect is straight on the log-odds of the event — increasing a numeric predictor by one unit adds a constant to the log-odds, wherever it starts.",
        ifNot: "Strongly curved effects need a transformed predictor or categories; plot the event rate across each predictor's range to check.",
      },
      {
        assumption:
          "Both outcomes occur across the data — there are enough events (and non-events) for the number of predictors. A common rule of thumb is at least about ten events per predictor.",
        ifNot: "With very few events the coefficients blow up or separate perfectly; fit fewer predictors or collect more events.",
      },
      {
        assumption:
          "No predictor (or combination) already separates the outcomes perfectly — if every event has X above every non-event, the fit has no finite answer.",
        ifNot: "Perfect separation shows up as huge coefficients; remove the separating predictor or use a penalized fit, and say so in the report.",
      },
    ],
  },
  "poisson-regression": {
    title: "Poisson regression — checklist",
    whenToUse:
      "Use this when the outcome is a count (how many events per row) and predictors should explain the rate — the model estimates how each predictor multiplies the expected count.",
    items: [
      {
        assumption:
          "The outcome is a genuine count of events — non-negative integers with a meaningful zero — not a percentage, a mean, or a score.",
        ifNot: "Rates over unequal exposures need an offset for each row's exposure; percentages need a binomial-style model instead.",
      },
      {
        assumption:
          "Rows are independent, each row's count arising from its own trial or subject.",
        ifNot: "Repeated counts per subject need a mixed model; treating them as independent understates the uncertainty.",
      },
      {
        assumption:
          "The scatter matches the Poisson rule — variance about equal to the mean once the predictors are accounted for. Much larger scatter (overdispersion) makes the standard errors too small.",
        ifNot: "Re-run with the overdispersion (quasi-Poisson) adjustment the wizard offers, or check for a missing predictor that explains the extra scatter.",
      },
      {
        assumption:
          "Each predictor affects the log of the expected count steadily — a straight line on that scale across its range.",
        ifNot: "Curved effects need transformed predictors or categories; plot the counts against each predictor first.",
      },
    ],
  },
  "deming-regression": {
    title: "Deming regression — checklist",
    whenToUse:
      "Use this when both variables are measured with error — two methods measuring the same thing, for example — and you want the line relating the underlying true values, rather than the line ordinary regression gives.",
    items: [
      {
        assumption:
          "Both X and Y carry measurement error. If X is error-free (a set dose), ordinary linear regression is the right tool and Deming answers a different question.",
        ifNot: "Match the method to which variable is error-free: plain X → linear regression; both noisy → Deming.",
      },
      {
        assumption:
          "The error variance ratio λ (error in Y ÷ error in X) is known from replicate measurements, instrument specifications, or prior work — the slope depends on it directly.",
        ifNot: "Guessing λ = 1 when the errors really differ tilts the slope; estimate it from repeats, or report how the answer moves across plausible λ values.",
      },
      {
        assumption:
          "The underlying relationship is a straight line, and the errors are roughly proportional to nothing in particular — similar size across the range, or at least not growing steeply with the value.",
        ifNot: "Curved relationships or error that grows with the value need transformation (often a log) before Deming applies.",
      },
      {
        assumption:
          "The pairs span a wide range of true values — a narrow range lets measurement error dominate and the slope wobbles.",
        ifNot: "Widen the range of values compared, or accept a wide confidence interval on the slope.",
      },
    ],
  },
  "simple-logistic-regression": {
    title: "Simple logistic regression — checklist",
    whenToUse:
      "Use this when the outcome is yes/no (1/0) and one numeric predictor should explain its probability — the curve rises or falls smoothly from 0 toward 1 as the predictor grows.",
    items: [
      {
        assumption:
          "The outcome is one binary event per row, coded 1 and 0 — each row an independent trial.",
        ifNot: "Counts over several trials or repeated rows per subject need a different model; collapse to one row per trial or subject first.",
      },
      {
        assumption:
          "The log-odds of the event change steadily with the predictor — a straight line on the logit scale, which is what makes the fitted curve an S shape.",
        ifNot: "If the event rate rises then falls (or plateaus oddly), the single-predictor curve is the wrong shape; consider categories or a different model.",
      },
      {
        assumption:
          "Both outcomes occur across the predictor's range — enough events and non-events to locate the curve.",
        ifNot: "With only a handful of events the curve is mostly guesswork; collect more data before interpreting its steepness.",
      },
      {
        assumption:
          "The predictor does not separate the outcomes perfectly — if every event sits above every non-event, no finite curve fits.",
        ifNot: "Perfect separation shows up as an exploding slope; report the threshold instead of a fitted curve, or widen the sample so the groups overlap.",
      },
    ],
  },
  "bland-altman": {
    title: "Bland–Altman method comparison — checklist",
    whenToUse:
      "Use this when the same samples were measured by two methods and the question is whether the methods agree — the average bias and the limits within which most differences fall — not whether they correlate.",
    items: [
      {
        assumption:
          "Both columns measure the same samples (paired rows) — each difference is one sample measured twice, once by each method.",
        ifNot: "Unpaired columns (different samples per method) have no per-sample differences; this analysis does not apply.",
      },
      {
        assumption:
          "The differences are roughly constant across the measurement range — no trend of difference against mean, and scatter of differences similar at low and high values.",
        ifNot:
          "A slope or funnel shape means agreement depends on workload; transform (often log) both methods, or report agreement within ranges of the mean.",
      },
      {
        assumption:
          "A high correlation does NOT show agreement — two methods can track each other perfectly while one reads systematically higher, or by a factor.",
        ifNot: "Judge agreement by the bias and limits of agreement against a pre-set clinically acceptable width, not by r or by a t test of the means.",
      },
      {
        assumption:
          "Each sample contributes one pair — repeats of the same sample need averaging (or a repeated-measures variant) first.",
        ifNot: "Counting repeat pairs as independent samples makes the limits look tighter than the method agreement really is.",
      },
    ],
  },
  "meta-analysis": {
    title: "Meta-analysis — checklist",
    whenToUse:
      "Use this to pool one effect size per study (each row a study, with its standard error) into a single estimate, and to measure how much the studies disagree beyond sampling error.",
    items: [
      {
        assumption:
          "Each row is one independent study: the first chosen column holds its effect size, the second its standard error. Ratio measures (OR, RR, HR) are entered as log ratios.",
        ifNot: "Overlapping cohorts or ratio measures entered unlogged pool into a number with no meaning; derive log effect + SE from each study's reported CI first.",
      },
      {
        assumption:
          "The pooling model matches the question: random-effects (REML/DL) when true effects plausibly vary between studies, fixed-effects only when one true effect is credible.",
        ifNot: "A fixed-effects interval under real heterogeneity (high I²) is far too narrow; report tau² and the prediction interval alongside the pooled effect.",
      },
      {
        assumption:
          "Small-study effects are checked: Egger's test and the per-study weights show whether small, imprecise studies drive the result.",
        ifNot: "A significant Egger intercept can mean publication bias; the pooled effect then overstates the benefit and needs a sensitivity analysis.",
      },
    ],
  },
  "nca-pk": {
    title: "NCA pharmacokinetics — checklist",
    whenToUse:
      "Use this for a time–concentration profile (X = time, each Y = one profile) when you need exposure and disposition summaries — Cmax, Tmax, AUC, half-life, clearance — without a compartmental model.",
    items: [
      {
        assumption:
          "Times are strictly increasing in one unit, concentrations are non-negative in one unit, and sampling covers absorption and a log-linear terminal phase (at least 3 terminal points).",
        ifNot: "Without a terminal phase lambda_z, half-life and AUC0-inf are extrapolations of noise; report AUC0-last and say so.",
      },
      {
        assumption:
          "The extrapolated share of AUC0-inf is small (a common rule: under ~20%).",
        ifNot: "A large extrapolated share means clearance and Vz/F rest on the extrapolation; sample longer or report AUC0-last.",
      },
      {
        assumption:
          "Dose and route are right: extravascular gives CL/F and Vz/F (bioavailability unknown), IV bolus gives CL, Vz, Vss with C0 back-extrapolated.",
        ifNot: "Calling an oral CL/F 'clearance' without the /F overstates what is known when F is unknown.",
      },
    ],
  },
  "drug-synergy": {
    title: "Drug combination synergy — checklist",
    whenToUse:
      "Use this for a two-drug dose matrix: row titles are drug A doses, group titles drug B doses (first of each 0, the single-agent edges), cells the response at each dose pair.",
    items: [
      {
        assumption:
          "Responses are percent inhibition (0-100), or percent viability with that scale chosen — one scale throughout, replicates averaged per dose pair.",
        ifNot: "Mixing scales or entering raw absorbance makes every delta score meaningless; normalize to percent first.",
      },
      {
        assumption:
          "Loewe and ZIP need at least 3 positive doses of each drug to fit single-agent Hill curves; Bliss and HSA work on sparser grids.",
        ifNot: "On a sparse grid Loewe/ZIP are flagged unidentifiable — read Bliss/HSA, or widen the dose range.",
      },
      {
        assumption:
          "Mean delta above 10 is synergistic, below -10 antagonistic; check the synergy heatmap for where in the matrix the effect lives.",
        ifNot: "A mean near zero can hide strong synergy at low doses cancelled by antagonism at high doses.",
      },
    ],
  },
  icc: {
    title: "Intraclass correlation — checklist",
    whenToUse:
      "Use this when the same subjects were each measured by two or more raters, methods or occasions and the question is how reliably the measurements agree — how much of the variation is real subject-to-subject signal rather than rater noise.",
    items: [
      {
        assumption:
          "Each row is one subject and each column is one rater, method or occasion measuring that subject — the layout is a subjects × raters grid, complete (every rater rated every subject kept).",
        ifNot: "Rows rated by only some raters are left out; if the missingness is systematic (e.g. one rater skipped hard cases), the ICC describes only the completely rated subjects.",
      },
      {
        assumption:
          "The ratings are numeric on an interval scale, and subjects were sampled from the population the reliability claim covers.",
        ifNot: "For category ratings use kappa instead; for a convenience sample of subjects the ICC does not transport to other subject mixes (it depends on how much subjects differ).",
      },
      {
        assumption:
          "Which form you report matches the design: ICC(2,1) for raters sampled from a pool with absolute agreement, ICC(3,1) for these fixed raters with consistency, ICC(1,1) when each subject had different raters.",
        ifNot: "Reporting a consistency form when a systematic rater offset matters (different labs, different scorers next year) overstates the reliability that will be seen in practice.",
      },
      {
        assumption:
          "A high ICC needs subjects who truly differ: with near-identical subjects even perfect raters produce a low or undefined ICC.",
        ifNot: "If subjects barely differ, report the rater standard error / limits of agreement alongside, or widen the subject range — the ICC alone cannot show reliability there.",
      },
    ],
  },
  kappa: {
    title: "Kappa (categorical agreement) — checklist",
    whenToUse:
      "Use this when two or more raters each classified the same subjects into categories and the question is how much they agree beyond the agreement their own category totals would produce by chance.",
    items: [
      {
        assumption:
          "Each row is one subject and each column is one rater's category for that subject; the same categories (same labels) are available to every rater.",
        ifNot: "Ratios of labels that mean different things to different raters, or rows rated by only one rater, do not form pairs — fix the coding sheet first.",
      },
      {
        assumption:
          "Categories are nominal here: every kind of disagreement counts the same. Ordered categories (mild/moderate/severe) usually deserve a weighted kappa, which this analysis does not yet offer.",
        ifNot: "If a one-step disagreement is much less serious than a two-step one, treat this kappa as a lower bound on agreement and say so.",
      },
      {
        assumption:
          "Read kappa together with the observed agreement: when one category dominates, chance agreement is high and kappa runs low even for careful raters (the prevalence paradox).",
        ifNot: "A low kappa with 95% observed agreement usually means prevalence, not careless rating — report both numbers and the category totals.",
      },
      {
        assumption:
          "The subjects are independent — one row per subject, not repeated ratings of the same subject counted as new subjects.",
        ifNot: "Repeated rows per subject inflate N and shrink the standard error; average or pick one rating per subject per rater first.",
      },
    ],
  },
  "roc-curve": {
    title: "ROC curve — checklist",
    whenToUse:
      "Use this when a numeric score should distinguish two known classes (for example diseased vs healthy): the curve shows, for every possible cutoff, how many of the positives it catches against how many of the negatives it falsely flags.",
    items: [
      {
        assumption:
          "The truth column is the known class for every row, and each row appears once — the labels are the reference standard, not a guess from the same score.",
        ifNot: "Labels derived from the score itself (or from an imperfect reference) bend the curve; fix the reference standard first.",
      },
      {
        assumption:
          "Higher scores mean more likely positive (or the positive class was chosen so that this holds); a score running the other way flips the curve below the diagonal.",
        ifNot: "An AUC below 0.5 usually means the direction is reversed — swap which class counts as positive rather than reporting it as a useless test.",
      },
      {
        assumption:
          "Both classes are present in reasonable numbers — the curve's ends are only as solid as the smaller class.",
        ifNot: "With a handful of positives, one row moves a step a long way; report the class counts beside every AUC.",
      },
      {
        assumption:
          "The area under the curve summarizes ranking quality across all cutoffs — it does not by itself pick the cutoff you should use.",
        ifNot: "Choose the operating cutoff from the costs of the two error kinds (the Youden point is only a starting suggestion), not from the AUC alone.",
      },
    ],
  },
  "shapiro-wilk": {
    title: "Normality tests — checklist",
    whenToUse:
      "Use this to ask whether a data set is compatible with a normal (Gaussian) distribution — or, with the log option, with a lognormal one — before a procedure that assumes normality.",
    items: [
      {
        assumption:
          "Values are independent — no repeats of the same subject among them.",
        ifNot: "Repeated measurements need the normality of the paired differences or residuals checked instead, not of the pooled values.",
      },
      {
        assumption:
          "A non-significant result does not prove normality — with few values the test simply cannot see the mismatch.",
        ifNot: "With small samples, look at the values (a plot beats a P value) and lean on methods that do not hinge on normality.",
      },
      {
        assumption:
          "With very large samples the test flags deviations too small to matter for the procedure you had in mind.",
        ifNot: "Judge by the size of the departure (skew, outliers) rather than the P value alone when n is large.",
      },
      {
        assumption:
          "The test answers about the distribution you actually feed it — raw values, log-transformed values, differences or residuals are four different questions.",
        ifNot: "Test the quantity your analysis assumes is normal (usually residuals or differences), not whatever column is nearest.",
      },
    ],
  },
};

/** The checklist for `key`, or undefined for an unknown key. */
export function checklistFor(key: string): AnalysisChecklist | undefined {
  return (CHECKLISTS as Record<string, AnalysisChecklist | undefined>)[key];
}

/** The checklist keys, in the order they are defined — so a caller can check
 *  that every key a wizard can resolve is a real checklist. */
export const CHECKLIST_KEYS = Object.keys(CHECKLISTS) as ChecklistKey[];
