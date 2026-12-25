// XY correlation, linear/logistic/Deming regression, curve prep, and smoothing wizards.
import { type LinearRegressionParams } from "../../../stats/types";
import type { PlotFunctionExtra, PlotFunctionModel } from "../../../stats/types";
import {
  PLOT_FUNCTION_DEFAULTS,
  PLOT_FUNCTION_LABEL,
  PLOT_FUNCTION_MAX_CURVES,
  PLOT_FUNCTION_MODELS,
  PLOT_FUNCTION_SEGMENTS,
  plotFunctionParams,
  plotFunctionXRange,
} from "../../../stats/xy/plot-function";
import { parseUserEquation } from "../../../stats/xy/user-defined";

import type {
  AnalysisPickerValue,
  NormalizeParams,
  RemoveBaselineParams,
  PruneRowsParams,
  FractionOfTotalParams,
  PlotFunctionParams,
  RowMeansTotalsParams,
  SplineLowessParams,
  SmoothDifferentiateIntegrateParams,
  XYCorrelationParams,
} from "../../../stats/types";
import {
  parseHookableRequiredNumber,
  parseRequiredPositive,
  parseSpar,
  constantParam,
  hundredConstantParam,
  zeroConstantParam,
  type Question,
  type Wizard,
} from "./types";
import { choice, dataNames, fittedYs, names, yNames, ysQuestion } from "./shared";
import { CHECKLISTS } from "./checklists";

import { ofSummaries } from "./params-to-answers";

export const XY_WIZARDS: Partial<Record<AnalysisPickerValue, Wizard>> = {
  correlation: {
    // A table of summaries: Pearson's r of X and each Y data set, the one it allows.
    questions: (a, table) => {
      const ys = yNames(table);
      if (ofSummaries(table)) return [];
      // "Two chosen data sets" needs two Y series to choose from (M18):
      // with one Y it would ask for a second data set that does not exist.
      const modes: [string, string][] = [["x-vs-every-y", "X against every Y data set"]];
      if (ys.length >= 2) modes.push(["two-datasets", "Two chosen data sets"]);
      modes.push(["matrix", "Correlation matrix among the Y data sets"]);
      return [
        choice("method", "Which correlation coefficient should be computed?", [
          ["pearson", "Pearson (parametric)"],
          ["spearman", "Spearman (non-parametric)"],
          ["kendall", "Kendall's tau (non-parametric)"],
        ]),
        choice("mode", "What do you want to correlate?", modes),
        a.mode === "two-datasets" && choice("first", "Which is the first data set?", names(ys)),
        a.mode === "two-datasets" &&
          choice(
            "second",
            "Which is the second data set?",
            names(ys.filter((n) => n !== a.first)),
            false,
            "This table has only one Y data set, so there is no second data set to choose. Go back and choose “X against every Y data set” instead.",
          ),
      ];
    },
    finish: (a) => ({
      type: "correlation",
      params: {
        method: (a.method ?? "pearson") as XYCorrelationParams["method"],
        mode: (a.mode ?? "x-vs-every-y") as XYCorrelationParams["mode"],
        ...(a.mode === "two-datasets" ? { datasets: [a.first as string, a.second as string] as [string, string] } : {}),
      },
    }),
    checklist: (a) =>
      CHECKLISTS[
        a.method === "spearman" ? "correlation-spearman" : a.method === "kendall" ? "correlation-kendall" : "correlation-pearson"
      ],
  },

  "linear-regression": {
    // A Multiple Variables table has no X column: both variables are asked.
    questions: (a, table, type) => {
      // A stale compare answer (picked, then origin changed to yes/fixed)
      // must not win: comparing is only live for an XY table with at
      // least two Y data sets and a free intercept.
      const compare =
        type !== "multiple" && a.x === undefined && yNames(table).length >= 2 && a.origin !== "yes" && a.origin !== "fixed" && a.compare === "yes";
      const singleFit = type === "multiple" || !Array.isArray(a.ys) || a.ys.length <= 1;
      const counts = new Map<string, number>();
      for (const c of table.columns.slice(1)) {
        if (c.spread) continue;
        const key = c.set ?? c.name;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      const hasReplicates = [...counts.values()].some((n) => n > 1);
      return [
        type === "multiple" && choice("x", "Which variable is X?", names(dataNames(table))),
        type === "multiple"
          ? choice("y", "Which variable is Y?", names(dataNames(table).filter((n) => n !== a.x)))
          : ysQuestion(table, "Which Y data sets should be regressed on X? Each is regressed on its own."),
        choice("origin", "Force the line through the origin (0,0)?", [
          ["no", "No — fit both slope and Y-intercept (recommended)"],
          ["yes", "Yes — assume Y = 0 when X = 0"],
          ["fixed", "Constrain the line through a fixed point instead"],
        ]),
        ...(a.origin === "fixed"
          ? [
              {
                id: "fixedX",
                ask: "The fixed point's X value?",
                kind: "number" as const,
                label: "Fixed point X =",
                initial: 0,
              },
              {
                id: "fixedY",
                ask: "The fixed point's Y value?",
                kind: "number" as const,
                label: "Fixed point Y =",
                initial: 0,
              },
            ]
          : []),
        // Prism's "Test whether the slopes and intercepts are significantly
        // different" (#46): only when ≥ 2 Y data sets are fitted and the line
        // is not forced through the origin (Prism disables it then).
        ...(type === "xy" && yNames(table).length >= 2 && a.origin === "no"
          ? [
              choice("compare", "Test whether the slopes and intercepts are significantly different?", [
                ["no", "No — fit each line on its own"],
                ["yes", "Yes — compare the lines (are the slopes different? are the lines identical?)"],
              ]),
            ]
          : []),
        // Seq 706: replicates pooled (each its own point) or averaged at
        // each X (Prism's AVERAGE) — only when a Y data set actually has
        // replicates, and never for the comparison (its F tests fit each
        // replicate; the runner refuses the combination).
        ...(type === "xy" && hasReplicates && !compare
          ? [
              choice("replicates", "How should the replicates be fitted?", [
                ["each", "Fit each replicate as its own point"],
                ["means", "Fit the mean of the replicates at each X"],
              ]),
            ]
          : []),
        // Plan 26: weighting (1/SD² needs the replicate columns this runner
        // never sees, and 1/Y^K needs the exponent K this runner never fits,
        // so neither is offered here). Only an XY table's regression
        // on X is weighted — a Multiple Variables table regresses two named
        // columns, and asks no weighting question. No weighting with the
        // comparison: its F tests pool one residual variance, so the runner
        // refuses a weighting scheme rather than ignoring it.
        // Seq 706: Prism's departure-from-linearity runs test, and
        // interpolation CIs — single-fit results, so not with a comparison
        // and not when several Y data sets are fitted at once.
        ...(!compare && singleFit
          ? [
              choice("runsTest", "Test for departure from linearity (runs test on the residuals)?", [
                ["no", "No"],
                ["yes", "Yes — points above/below the line, number of runs, exact P value"],
              ]),
              choice("interpolate", "Report an interpolated value with its 95% CI?", [
                ["none", "No"],
                ["yAtX", "Y value (with SE and CI) at a chosen X"],
                ["xAtY", "X value (with CI) at a chosen Y"],
                ["both", "Both"],
              ]),
              ...(a.interpolate === "yAtX" || a.interpolate === "both"
                ? [{ id: "interpolateX", ask: "Report Y when X = ?", kind: "number" as const, label: "X =", initial: 0 }]
                : []),
              ...(a.interpolate === "xAtY" || a.interpolate === "both"
                ? [{ id: "interpolateY", ask: "Report X when Y = ?", kind: "number" as const, label: "Y =", initial: 0 }]
                : []),
            ]
          : []),
        ...(type === "xy" && !compare
          ? [
              choice("weights", "Weight the points?", [
                ["none", "No weighting (recommended unless scatter grows with Y)"],
                ["1/y", "Weight by 1/Y"],
                ["1/y2", "Weight by 1/Y²"],
                ["1/x", "Weight by 1/X"],
                ["1/x2", "Weight by 1/X²"],
              ]),
            ]
          : []),
      ];
    },
    finish: (a, table, type) => {
      const compare =
        type !== "multiple" && a.x === undefined && yNames(table).length >= 2 && a.origin !== "yes" && a.origin !== "fixed" && a.compare === "yes";
      const singleFit = type === "multiple" || !Array.isArray(a.ys) || a.ys.length <= 1;
      return {
        type: "linear-regression",
        params: {
          ...(a.x === undefined ? { ...fittedYs(a) } : { x: a.x as string, y: a.y as string }),
          forceOrigin: a.origin === "yes" && !compare,
          ...(a.origin === "fixed" && !compare
            ? { fixedPoint: { x: (a.fixedX as number) ?? 0, y: (a.fixedY as number) ?? 0 } }
            : {}),
          ...(a.runsTest === "yes" && !compare && singleFit ? { runsTest: true } : {}),
          ...((a.interpolate === "yAtX" || a.interpolate === "both") && !compare && singleFit
            ? { interpolateX: (a.interpolateX as number) ?? 0 }
            : {}),
          ...((a.interpolate === "xAtY" || a.interpolate === "both") && !compare && singleFit
            ? { interpolateY: (a.interpolateY as number) ?? 0 }
            : {}),
          ...(compare ? { compareSlopes: true } : {}),
          ...(a.replicates === "means" && !compare ? { replicates: "means" as const } : {}),
          ...(a.weights !== undefined && a.weights !== "none" && !compare
            ? { weights: a.weights as LinearRegressionParams["weights"] }
            : {}),
        },
      };
    },
    checklist: (a, table, type) =>
      CHECKLISTS[
        type !== "multiple" && a.x === undefined && yNames(table).length >= 2 && a.origin !== "yes" && a.origin !== "fixed" && a.compare === "yes"
          ? "compare-slopes"
          : "linear-regression"
      ],
  },

  "compare-slopes": {
    // Prism's "Test whether the slopes and intercepts are significantly
    // different": an XY table's Y data sets, each needing at least 3 points
    // (the runner says so when one is short). No origin question — Prism
    // disables the comparison when the lines are forced through the origin —
    // and no weighting: the F tests pool one residual variance.
    questions: (_a, table) => [
      ysQuestion(table, "Which Y data sets' lines should be compared? Each is fitted on its own first, then the lines are compared."),
    ],
    finish: (a) => ({
      type: "compare-slopes",
      params: a.ys === undefined ? {} : { ys: a.ys as string[] },
    }),
    checklist: () => CHECKLISTS["compare-slopes"],
  },

  "deming-regression": {
    questions: (_, table) => [
      choice("y", "Which Y data set should be compared with X?", names(yNames(table))),
      {
        id: "lambda",
        ask: "What is the error variance ratio (λ = error in Y ÷ error in X)? 1 = both methods have equal error. Use the ratio of the squared standard deviations if you know them.",
        kind: "number",
        label: "Error variance ratio (λ = error in Y ÷ error in X).",
        initial: 1,
        validate: (v) => (v > 0 ? undefined : "The error variance ratio must be greater than 0."),
      },
    ],
    finish: (a) => ({ type: "deming-regression", params: { y: a.y as string, lambda: a.lambda as number } }),
    checklist: () => CHECKLISTS["deming-regression"],
  },

  "simple-logistic-regression": {
    questions: (_, table) => [
      yNames(table).length > 1 && choice("y", "Which Y data set holds the outcome, 1 or 0?", names(yNames(table))),
      choice("ciMethod", "95% confidence intervals by…", [
        ["wald", "Wald (normal approximation — recommended)"],
        ["profile", "Profile likelihood (asymmetric; refits the model at each candidate value)"],
      ]),
    ],
    finish: (a) => ({
      type: "simple-logistic-regression",
      params: {
        ...(a.y === undefined ? {} : { y: a.y as string }),
        ...(a.ciMethod === "profile" ? { ciMethod: "profile" as const } : {}),
      },
    }),
    checklist: () => CHECKLISTS["simple-logistic-regression"],
  },

  "area-under-curve": {
    questions: () => [
      {
        id: "baseline",
        ask: "From which baseline should each data set's area be measured? Area below it counts as negative.",
        kind: "number",
        label: "Baseline Y =",
        initial: 0,
      },
      {
        id: "ignorePeaksBelow",
        ask: "Ignore peaks whose height is less than this percentage of the distance from the series' minimum to maximum Y? A peak smaller than that is left out of the area (0 keeps every peak).",
        kind: "number",
        label: "Ignore peaks smaller than ___% of the Y range =",
        initial: 0,
        // The runner refuses anything outside 0–100 — the wizard must too,
        // before Run, instead of leaving it to a runner error after Run.
        validate: (v) =>
          v >= 0 && v <= 100 ? undefined : "The percentage must be between 0 and 100.",
      },
      choice("peaksAboveBaselineOnly", "Only count peaks above the baseline?", [
        ["no", "No — area below the baseline counts as negative"],
        ["yes", "Yes — only peaks above the baseline count; area below it is ignored"],
      ]),
    ],
    finish: (a) => ({
      type: "area-under-curve",
      params: {
        baseline: a.baseline as number,
        ...((a.ignorePeaksBelow as number) > 0 ? { ignorePeaksBelow: a.ignorePeaksBelow as number } : {}),
        ...(a.peaksAboveBaselineOnly === "yes" ? { peaksAboveBaselineOnly: true } : {}),
      },
    }),
  },

  // NCA pharmacokinetics: X = time, each Y = a concentration profile.
  "nca-pk": {
    questions: () => [
      {
        id: "dose",
        ask: "Administered dose (same mass unit as concentration × volume)? 0 = no dose, so no CL/F or Vz/F.",
        kind: "number",
        label: "Dose =",
        initial: 0,
        validate: (v) => (v >= 0 ? undefined : "The dose cannot be negative (0 means no dose given)."),
      },
      choice("route", "Route of administration?", [
        ["extravascular", "Extravascular (oral, SC, IM…) — CL/F, Vz/F"],
        ["iv-bolus", "IV bolus — CL, Vz and Vss, with C0 back-extrapolated"],
      ]),
      choice("aucMethod", "Trapezoidal rule?", [
        ["linear-up-log-down", "Linear up / log down (recommended)"],
        ["linear", "Linear everywhere"],
      ]),
    ],
    finish: (a) => ({
      type: "nca-pk",
      params: {
        ...((a.dose as number) > 0 ? { dose: a.dose as number } : {}),
        route: (a.route as "extravascular" | "iv-bolus" | undefined) ?? "extravascular",
        aucMethod: (a.aucMethod as "linear-up-log-down" | "linear" | undefined) ?? "linear-up-log-down",
      },
    }),
    checklist: () => CHECKLISTS["nca-pk"],
  },

  // Remove baseline (v2): subtract a baseline from a curve — Prism's Analyze >
  // Remove Baseline. The X column (XY tables) is carried into the result
  // rows; on a Column table every chosen column is its own data set.
  "remove-baseline": {
    questions: (a, table, tableType) => {
      const targets = tableType === "xy" ? yNames(table) : dataNames(table);
      if (!targets.length) return [];
      const mode = (a.mode as string | undefined) ?? "remove-baseline";
      const modeQuestion = choice("mode", "What should this analysis do?", [
        ["remove-baseline", "Remove a baseline — subtract a baseline from each value"],
        ["column-math", "Combine two columns — add, subtract, multiply or divide two data sets row by row"],
      ]);
      // Column math (seq 206, Prism's "Remove baseline and column math"):
      // two columns combined row by row, instead of a baseline removed.
      if (mode === "column-math") {
        return [
          modeQuestion,
          choice("columnMathA", "Which is the first column?", names(targets)),
          choice("columnMathB", "Which is the second column?", names(targets)),
          choice("columnMathOperation", "How should the two columns be combined?", [
            ["subtract", "Subtract — first minus second"],
            ["divide", "Divide — first divided by second"],
            ["multiply", "Multiply — first times second"],
            ["add", "Add — first plus second"],
          ]),
        ];
      }
      const method = a.baselineMethod as string | undefined;
      return [
        modeQuestion,
        {
          id: "ys",
          ask: "Which data sets should have the baseline removed?",
          kind: "names",
          options: targets,
          min: 1,
        },
        choice("baselineMethod", "What should be subtracted from each value?", [
          ["first-value", "First value — each data set's first value"],
          ["mean-first-n", "Mean of the first N values"],
          ["mean-of-controls", "Mean of control column(s)"],
          ["constant", "A constant value"],
        ]),
        method === "mean-first-n" && {
          id: "firstN",
          ask: "How many first values should be averaged for the baseline?",
          kind: "number",
          label: "Number of first values (N)",
          initial: 3,
          min: 1,
          validate: (v) =>
            Number.isInteger(v) && v >= 1 ? undefined : "Enter a whole number of 1 or more.",
        },
        method === "mean-of-controls" && {
          id: "controls",
          ask: "Which column(s) are the controls? Their values are averaged for the baseline.",
          kind: "names",
          options: dataNames(table),
          min: 1,
        },
        method === "constant" && {
          id: "constant",
          ask: "What constant value should be subtracted from each value? (Or {{Constant name}} to hook it to an info sheet.)",
          kind: "text",
          label: "Constant baseline value",
          initial: "0",
          parse: (text: string) => parseHookableRequiredNumber(text, "constant baseline value"),
        },
      ];
    },
    finish: (a, table, tableType) => {
      if (a.mode === "column-math") {
        return {
          type: "remove-baseline",
          params: {
            columnMathOperation: a.columnMathOperation as RemoveBaselineParams["columnMathOperation"],
            columnMathA: a.columnMathA as string,
            columnMathB: a.columnMathB as string,
            ...(tableType === "xy" ? { x: table.columns[0]?.name } : {}),
          },
        };
      }
      return {
        type: "remove-baseline",
        params: {
          ys: a.ys as string[],
          ...(tableType === "xy" ? { x: table.columns[0]?.name } : {}),
          baselineMethod: a.baselineMethod as RemoveBaselineParams["baselineMethod"],
          ...(a.baselineMethod === "mean-first-n" ? { firstN: a.firstN as number } : {}),
          ...(a.baselineMethod === "mean-of-controls" ? { controls: a.controls as string[] } : {}),
          ...(a.baselineMethod === "constant" ? constantParam(a.constant) : {}),
        },
      };
    },
  },

  "prune-rows": {
    questions: (a, table, tableType) => {
      const targets = tableType === "xy" ? yNames(table) : dataNames(table);
      if (!targets.length) return [];
      const condition = a.condition as string | undefined;
      return [
        {
          id: "ys",
          ask: "Which data sets should rows be pruned from?",
          kind: "names",
          options: targets,
          min: 1,
        },
        choice("condition", "Which rows should be dropped?", [
          ["empty", "Empty rows — the row holds no value in any chosen data set"],
          ["below", "Rows below a threshold — every value in the row is below it"],
          ["above", "Rows above a threshold — every value in the row is above it"],
          ["outside", "Rows outside a range — every value in the row is outside it"],
        ]),
        (condition === "below" || condition === "above") && {
          id: "threshold",
          ask:
            condition === "below"
              ? "Drop rows whose every value is below what threshold?"
              : "Drop rows whose every value is above what threshold?",
          kind: "number",
          label: "Threshold value",
          initial: 0,
        },
        condition === "outside" && {
          id: "low",
          ask: "What is the low end of the range? Rows whose every value is below it (or above the high end) are dropped.",
          kind: "number",
          label: "Low end of the range",
          initial: 0,
        },
        condition === "outside" && {
          id: "high",
          ask: "What is the high end of the range? Rows whose every value is above it (or below the low end) are dropped.",
          kind: "number",
          label: "High end of the range",
          initial: 100,
          // The runner refuses a high end at or below the low end — the
          // wizard must too, before Run. `a.low` is the previous step's
          // answer, so the closure reads it from the answers so far.
          validate: (v) => {
            const low = (a.low as number | undefined) ?? 0;
            return v > low ? undefined : `The high end (${v}) must be above the low end (${low}).`;
          },
        },
      ];
    },
    finish: (a, table, tableType) => ({
      type: "prune-rows",
      params: {
        ys: a.ys as string[],
        ...(tableType === "xy" ? { x: table.columns[0]?.name } : {}),
        condition: a.condition as PruneRowsParams["condition"],
        ...(a.condition === "below" || a.condition === "above" ? { threshold: a.threshold as number } : {}),
        ...(a.condition === "outside" ? { low: a.low as number, high: a.high as number } : {}),
      },
    }),
  },

  "fraction-of-total": {
    questions: (_, table, tableType) => {
      const targets = tableType === "xy" ? yNames(table) : dataNames(table);
      if (!targets.length) return [];
      return [
        {
          id: "ys",
          ask: "Which data sets should be expressed as a fraction of their total?",
          kind: "names",
          options: targets,
          min: 1,
        },
        choice("totalBy", "Divide each value by…", [
          ["column", "Its column total — each value as a share of its data set"],
          ["row", "Its row total — each value as a share of its row"],
          ["grand", "The grand total — each value as a share of all the chosen values"],
          ["all", "All three totals — each value as a share of its column total, its row total, and the grand total, side by side"],
        ]),
        choice("format", "Show the result as…", [
          ["fraction", "Fractions (0 to 1)"],
          ["percent", "Percentages (0 to 100)"],
        ]),
        choice("ci", "Confidence interval of each proportion…", [
          ["none", "No confidence interval"],
          ["wilson", "Wilson/Brown (recommended) — 95% CI"],
          ["clopper-pearson", "Clopper–Pearson (exact) — 95% CI"],
        ]),
      ];
    },
    finish: (a, table, tableType) => ({
      type: "fraction-of-total",
      params: {
        ys: a.ys as string[],
        ...(tableType === "xy" ? { x: table.columns[0]?.name } : {}),
        totalBy: a.totalBy as FractionOfTotalParams["totalBy"],
        format: a.format as FractionOfTotalParams["format"],
        ...(a.ci ? { ci: a.ci as FractionOfTotalParams["ci"] } : {}),
      },
    }),
  },

  "row-means-totals": {
    questions: (_, table, tableType) => {
      // XY: the Y data sets; Grouped: the groups (each spanning its
      // replicate columns), so a row is summarised across the data-set
      // means (the mean of means), not the pooled replicates.
      const targets =
        tableType === "xy"
          ? yNames(table)
          : tableType === "grouped"
            ? table.sets.filter((s) => s.columns.some((c) => c.values.length > 0)).map((s) => s.name)
            : dataNames(table);
      if (!targets.length) return [];
      return [
        {
          id: "ys",
          ask: "Which data sets should each row be summarised across?",
          kind: "names",
          options: targets,
          min: 1,
        },
        choice("rowScope", "Should each row be summarised across all the data sets together, or separately within each one?", [
          ["pooled", "Across all data sets together — one summary per row"],
          ["per-column", "Within each data set separately — one summary per row per data set"],
        ]),
      ];
    },
    finish: (a, table, tableType) => ({
      type: "row-means-totals",
      params: {
        ys: a.ys as string[],
        ...(tableType === "xy" ? { x: table.columns[0]?.name } : {}),
        rowScope: (a.rowScope as RowMeansTotalsParams["rowScope"]) ?? "pooled",
      } satisfies RowMeansTotalsParams,
    }),
  },

  // "Plot a function" (Prism's Generate Curve): no data is analysed — the
  // curves come from an equation + parameters. The equation is asked first
  // (the X range and the per-curve questions follow it), then the range, the
  // line segments, the extra series, and how many curves the family holds;
  // each curve then gets a name and one question per parameter. The
  // homologous model also needs its [L] constant, as the fitter does.
  "plot-function": {
    questions: (a) => {
      const model = a.equation as PlotFunctionModel | undefined;
      const count = (a.curves as number | undefined) ?? 1;
      const [defMin, defMax] = plotFunctionXRange(model ?? "line");
      // A user-defined equation's parameters are the names its equation
      // uses — none until the equation is entered and parses, so no
      // per-curve questions are asked before then.
      const paramNames = model ? plotFunctionParams(model, a.customEquation as string | undefined) : [];
      return [
        choice(
          "equation",
          "Which equation should the curve come from?",
          PLOT_FUNCTION_MODELS.map((m): [string, string] => [m, PLOT_FUNCTION_LABEL[m]]),
        ),
        model === "user-defined" && {
          id: "customEquation",
          ask: "What is the equation? Write it as “Y = …”, with X and named parameters — for example “Y = A*exp(-k*X) + C”.",
          kind: "text",
          label: "Equation",
          initial: "",
          placeholder: "e.g. Y = A*exp(-k*X) + C",
          // H24: a `text` question without `parse` falls back to the
          // comma-separated-numbers validator (parseUnknowns), which
          // rejects every equation — validate with the equation parser.
          parse: (text: string) => {
            const parsed = parseUserEquation(text, { allowNoParams: true });
            return "error" in parsed ? { error: parsed.error } : {};
          },
        },
        {
          id: "xMin",
          ask: "Where should the X axis start?",
          kind: "number",
          label: "Starting X",
          initial: defMin,
          validate: (v) => (Number.isFinite(v) ? undefined : "Enter a starting X value."),
        },
        {
          id: "xMax",
          ask: "Where should the X axis end?",
          kind: "number",
          label: "Ending X",
          initial: defMax,
          // The runner refuses a starting X at or above the ending X — the
          // wizard must too, before Run. `a.xMin` is the previous step's
          // answer, so the closure reads it from the answers so far.
          validate: (v) => {
            if (!Number.isFinite(v)) return "Enter an ending X value.";
            const xMin = (a.xMin as number | undefined) ?? defMin;
            return v > xMin ? undefined : `The ending X (${v}) must be above the starting X (${xMin}).`;
          },
        },
        {
          id: "segments",
          ask: "How many line segments should draw each curve? (Prism's default is 150 — more segments draw a smoother curve.)",
          kind: "number",
          label: "Line segments",
          initial: PLOT_FUNCTION_SEGMENTS.default,
          min: PLOT_FUNCTION_SEGMENTS.min,
          max: PLOT_FUNCTION_SEGMENTS.max,
          // min/max alone are only HTML attributes — the wizard's Next gate
          // reads `validate`, so without this a fractional or out-of-range
          // count sailed through to a runner error after Run.
          validate: (v) =>
            Number.isInteger(v) && v >= PLOT_FUNCTION_SEGMENTS.min && v <= PLOT_FUNCTION_SEGMENTS.max
              ? undefined
              : `The number of line segments must be a whole number from ${PLOT_FUNCTION_SEGMENTS.min} to ${PLOT_FUNCTION_SEGMENTS.max}.`,
        },
        choice("extra", "Plot anything alongside the function?", [
          ["none", "No — the function only"],
          ["first-derivative", "Its first derivative"],
          ["second-derivative", "Its second derivative"],
          ["integral", "Its integral"],
        ]),
        {
          id: "curves",
          ask: "How many curves should this family hold? (Each gets its own parameter values.)",
          kind: "number",
          label: "Curves",
          initial: 1,
          min: 1,
          max: PLOT_FUNCTION_MAX_CURVES,
          // min/max alone are only HTML attributes — the wizard's Next gate
          // reads `validate`, so without this a fractional count silently
          // floored via Array.from({ length: count }) in finish.
          validate: (v) =>
            Number.isInteger(v) && v >= 1 && v <= PLOT_FUNCTION_MAX_CURVES
              ? undefined
              : `The number of curves must be a whole number from 1 to ${PLOT_FUNCTION_MAX_CURVES}.`,
        },
        model === "homologous-competition-logx" && {
          id: "ligandConcentration",
          ask: "Radioligand concentration [L], in the same units as X.",
          kind: "text",
          label: "Radioligand concentration [L] =",
          initial: "",
          placeholder: "e.g. 1",
          parse: (text: string) => parseRequiredPositive(text, "radioligand concentration [L]"),
        },
        ...(model && paramNames.length
          ? Array.from({ length: count }, (_, i) => i).flatMap((i): Question[] => [
              {
                id: `curve${i + 1}_label`,
                ask: `What should curve ${i + 1} be called? (Leave blank for “Curve ${i + 1}”.)`,
                kind: "text",
                label: `Curve ${i + 1} name`,
                initial: "",
                parse: () => ({}),
              },
              ...paramNames.map(
                (name): Question => ({
                  id: `curve${i + 1}_${name}`,
                  ask: `Curve ${i + 1}: what is ${name}?`,
                  kind: "number",
                  label: name,
                  // A user-defined parameter starts at 1, not 0 — a 0 start
                  // silences most equations (A = 0 flattens the curve,
                  // k = 0 kills the decay).
                  initial: model === "user-defined" ? 1 : (PLOT_FUNCTION_DEFAULTS[model][name] ?? 0),
                }),
              ),
            ])
          : []),
      ];
    },
    finish: (a) => {
      const model = a.equation as PlotFunctionModel;
      const count = (a.curves as number | undefined) ?? 1;
      const paramNames = plotFunctionParams(model, a.customEquation as string | undefined);
      const ligand = parseRequiredPositive(String(a.ligandConcentration ?? ""), "radioligand concentration [L]");
      return {
        type: "plot-function",
        params: {
          equation: model,
          ...(model === "user-defined" ? { customEquation: a.customEquation as string } : {}),
          xMin: a.xMin as number,
          xMax: a.xMax as number,
          segments: a.segments as number,
          curves: Array.from({ length: count }, (_, i) => ({
            label: String(a[`curve${i + 1}_label`] ?? "").trim() || `Curve ${i + 1}`,
            params: Object.fromEntries(paramNames.map((name) => [name, a[`curve${i + 1}_${name}`] as number])),
          })),
          extra: (a.extra as PlotFunctionExtra | "none" | undefined) ?? "none",
          ...(model === "homologous-competition-logx" && ligand.value !== undefined
            ? { ligandConcentration: ligand.value }
            : {}),
        } satisfies PlotFunctionParams,
      };
    },
  },

  "normalize": {
    questions: (a, table, tableType) => {
      const targets = tableType === "xy" ? yNames(table) : dataNames(table);
      if (!targets.length) return [];
      const method = a.normalizeMethod as string | undefined;
      return [
        {
          id: "ys",
          ask: "Which data sets should be normalized?",
          kind: "names",
          options: targets,
          min: 1,
        },
        choice("normalizeMethod", "How should each value be rescaled?", [
          ["percent-of-largest", "Percent of the largest value in each data set (100% = largest)"],
          ["percent-of-smallest", "Percent of the smallest value in each data set (100% = smallest)"],
          ["percent-of-first", "Percent of the first value in each data set (100% = first)"],
          ["percent-of-mean-controls", "Percent of the mean of control column(s) (100% = control mean)"],
          ["percent-of-constant", "Percent of a constant value you enter (100% = constant)"],
          ["zero-to-hundred", "0–100% — define 0% and 100% separately"],
        ]),
        method !== undefined &&
          method !== "zero-to-hundred" &&
          choice("scale", "Express the results as a percent or a fraction?", [
            ["percent", "Percent — multiply by 100"],
            ["fraction", "Fraction — 1 = 100%"],
          ]),
        method === "percent-of-mean-controls" && {
          id: "controls",
          ask: "Which column(s) are the controls? Their values are averaged for the 100% reference.",
          kind: "names",
          options: dataNames(table),
          min: 1,
        },
        method === "percent-of-constant" && {
          id: "constant",
          ask: "What value is 100%? (Or {{Constant name}} to hook it to an info sheet.)",
          kind: "text",
          label: "100% reference value",
          initial: "100",
          parse: (text: string) => parseHookableRequiredNumber(text, "100% reference value"),
        },
        method === "zero-to-hundred" &&
          choice("zeroDef", "What is 0%?", [
            ["smallest", "Smallest value in each data set"],
            ["first", "Value in the first row of each data set"],
            ["constant", "A value you enter"],
          ]),
        method === "zero-to-hundred" &&
          a.zeroDef === "constant" && {
            id: "zeroConstant",
            ask: "What value is 0%? (Or {{Constant name}} to hook it to an info sheet.)",
            kind: "text",
            label: "0% value",
            initial: "0",
            parse: (text: string) => parseHookableRequiredNumber(text, "0% value"),
          },
        method === "zero-to-hundred" &&
          choice("hundredDef", "What is 100%?", [
            ["largest", "Largest value in each data set"],
            ["last", "Value in the last row of each data set"],
            ["constant", "A value you enter"],
            ["sum", "Sum of all values in the column"],
          ]),
        method === "zero-to-hundred" &&
          a.hundredDef === "constant" && {
            id: "hundredConstant",
            ask: "What value is 100%? (Or {{Constant name}} to hook it to an info sheet.)",
            kind: "text",
            label: "100% value",
            initial: "100",
            parse: (text: string) => parseHookableRequiredNumber(text, "100% value"),
          },
      ];
    },
    finish: (a, table, tableType) => ({
      type: "normalize",
      params: {
        ys: a.ys as string[],
        ...(tableType === "xy" ? { x: table.columns[0]?.name } : {}),
        normalizeMethod: a.normalizeMethod as NormalizeParams["normalizeMethod"],
        ...((a.normalizeMethod as string) !== "zero-to-hundred" ? { asPercent: a.scale !== "fraction" } : {}),
        ...(a.normalizeMethod === "percent-of-mean-controls" ? { controls: a.controls as string[] } : {}),
        ...(a.normalizeMethod === "percent-of-constant" ? constantParam(a.constant) : {}),
        ...(a.normalizeMethod === "zero-to-hundred"
          ? {
              zeroDef: a.zeroDef as NormalizeParams["zeroDef"],
              hundredDef: a.hundredDef as NormalizeParams["hundredDef"],
              ...(a.zeroDef === "constant" ? zeroConstantParam(a.zeroConstant) : {}),
              ...(a.hundredDef === "constant" ? hundredConstantParam(a.hundredConstant) : {}),
            }
          : {}),
      },
    }),
  },

  "spline-lowess": {
    questions: (a, table) => [
      choice("method", "Which smoother should be fitted?", [
        ["lowess", "Lowess (locally weighted smoothing)"],
        ["spline", "Spline (smoothing spline)"],
      ]),
      choice("y", "Which Y data set should be smoothed?", names(yNames(table))),
      a.method === "lowess" && {
        id: "f",
        ask: "Larger = smoother. 2/3 is the usual default; try 0.3–0.5 for wiggly data you want to follow closely.",
        kind: "number",
        label: "Span (fraction of points in each local fit)",
        initial: 2 / 3,
        step: 0.05,
        validate: (v) => (v > 0 && v <= 1 ? undefined : "The span must be between 0 and 1."),
      },
      a.method === "spline" && {
        id: "spar",
        ask: "Larger = smoother. Leave blank to let the fit choose; if the curve follows every point, set spar to 0.5–1.0.",
        kind: "text",
        label: "Smoothing parameter (spar). Blank = choose automatically.",
        initial: "",
        placeholder: "Blank = automatic (GCV)",
        parse: (text) => parseSpar(text),
      },
    ],
    finish: (a) => {
      const method = (a.method as SplineLowessParams["method"] | undefined) ?? "lowess";
      const spar = parseSpar(String(a.spar ?? ""));
      return {
        type: "spline-lowess",
        params: {
          y: a.y as string,
          method,
          ...(method === "lowess"
            ? { f: (a.f as number | undefined) ?? 2 / 3 }
            // A bad spar never becomes NaN: the wizard's parse blocks Next
            // while it errors, but finish() itself must not emit invalid
            // params — an error falls back to automatic (null), as blank does.
            : { spar: spar.error ? null : spar.value }),
        },
      };
    },
  },

  // Smooth, differentiate or integrate a curve (v2): Savitzky–Golay
  // smoothing, a first or second numerical derivative, or a cumulative
  // integral — each producing a NEW curve table per Y data set (Prism's
  // Analyse → Smooth, Differentiate or Integrate a Curve). The derivative
  // or integral runs first, then the smoothing, as Prism does.
  "smooth-differentiate-integrate": {
    questions: (a, table) => {
      const operation = a.operation as string | undefined;
      const needsSmooth = operation === "smooth" || a.smoothResults === "yes";
      return [
        {
          id: "ys",
          ask: "Which data sets should be smoothed, differentiated or integrated?",
          kind: "names",
          options: yNames(table),
          min: 1,
        },
        choice("operation", "What should be done with each data set?", [
          ["smooth", "Smooth the curve (Savitzky–Golay)"],
          ["first-derivative", "First derivative — the slope at each point"],
          ["second-derivative", "Second derivative — the rate of change of the slope"],
          ["integral", "Cumulative integral — the area under the curve so far"],
        ]),
        (operation === "first-derivative" || operation === "second-derivative" || operation === "integral") &&
          choice("smoothResults", "Smooth the result afterwards (Savitzky–Golay)?", [
            ["yes", "Yes — smooth the derived curve"],
            ["no", "No — keep the derived curve as calculated"],
          ]),
        needsSmooth &&
          choice("window", "How many neighbouring points should each smoothed value use?", [
            ["5", "5 neighbours"],
            ["9", "9 neighbours"],
            ["13", "13 neighbours"],
          ]),
        needsSmooth &&
          choice("order", "What order should the smoothing polynomial be?", [
            ["2", "Quadratic (order 2)"],
            ["3", "Cubic (order 3)"],
          ]),
        operation === "integral" && {
          id: "baseline",
          ask: "From which baseline should the area be measured? Area below it counts as negative.",
          kind: "number",
          label: "Baseline Y =",
          initial: 0,
        },
        operation === "integral" && {
          id: "startValue",
          ask: "What should the integral's first value be? Usually 0.",
          kind: "number",
          label: "Starting value =",
          initial: 0,
        },
      ];
    },
    finish: (a, table) => ({
      type: "smooth-differentiate-integrate",
      params: {
        ys: a.ys as string[],
        x: table.columns[0]?.name,
        operation:
          (a.operation as SmoothDifferentiateIntegrateParams["operation"] | undefined) ?? "smooth",
        window: Number(a.window ?? 9),
        order: Number(a.order ?? 3),
        smoothResults: a.smoothResults === "yes",
        ...(a.operation === "integral"
          ? {
              baseline: (a.baseline as number | undefined) ?? 0,
              startValue: (a.startValue as number | undefined) ?? 0,
            }
          : {}),
      },
    }),
  },
};
