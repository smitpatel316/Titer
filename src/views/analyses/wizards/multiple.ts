// Multiple-variables, survival, clustering, PCA, and Cox regression analysis wizards.
import {
  MULTIFACTOR_MAX_FACTORS,
  SELECT_TRANSFORM_KINDS,
  SELECT_TRANSFORM_NEEDS_K,
  type KMeansParams,
  type SelectTransformOperator,
} from "../../../stats/types";

import type {
  AnalysisPickerValue,
  CorrelationParams,
  CoxPHParams,
  ExtractRearrangeParams,
  MultifactorAnovaParams,
  SelectTransformParams,
  SelectTransformSpec,
  SurvivalParams,
  CoxParams,
  HclustParams,
  PrincipalComponentAnalysisParams,
} from "../../../stats/types";
import { multifactorCellLabel, multifactorTerms } from "../../../stats/multiple/multifactor-anova";
import { levelsOf, splitXY } from "../../../lib/dataset";
import {
  parseSelectTransformEquation,
  selectTransformKindLabel,
  splitSelectTransformEquation,
  type Question,
  type Wizard,
} from "./types";
import {
  binaryNames,
  choice,
  dataNames,
  fdrParams,
  fdrQuestions,
  groupingNames,
  isLabel,
  levelsOfName,
  names,
  predictorNames,
  someSets,
  withSets,
} from "./shared";
import { CHECKLISTS } from "./checklists";

export const MULTIPLE_WIZARDS: Partial<Record<AnalysisPickerValue, Wizard>> = {
  "correlation-matrix": {
    questions: (_, table) => [
      ...someSets(table, 2),
      choice("method", "Which correlation coefficient should be computed for every pair of variables?", [
        ["pearson", "Pearson (parametric)"],
        ["spearman", "Spearman (non-parametric)"],
        ["kendall", "Kendall's tau (non-parametric)"],
      ]),
    ],
    finish: (a) => ({
      type: "correlation-matrix",
      params: withSets(a, { method: a.method as CorrelationParams["method"] }),
    }),
    checklist: (a) =>
      CHECKLISTS[
        a.method === "spearman" ? "correlation-spearman" : a.method === "kendall" ? "correlation-kendall" : "correlation-pearson"
      ],
  },

  "multiple-regression": {
    questions: (a, table) => [
      choice("dependent", "Which variable is the dependent one (Y)?", names(dataNames(table))),
      {
        id: "predictors",
        ask: "Which variables are the predictors?",
        kind: "names",
        options: predictorNames(table, a.dependent as string | undefined),
      },
    ],
    finish: (a) => ({
      type: "multiple-regression",
      params: { dependent: a.dependent as string, predictors: a.predictors as string[] },
    }),
    checklist: () => CHECKLISTS["multiple-regression"],
  },

  "multifactor-anova": {
    questions: (a, table) => {
      const response = a.response as string | undefined;
      const byName = new Map(table.columns.map((c) => [c.name, c]));
      const all = table.columns.map((c) => c.name);
      // Only columns with ≥ 2 levels can be a factor (a numeric-coded factor
      // counts — its codes are its levels). A label variable is never a
      // factor. When none qualifies, offer every column but the response and
      // let the runner say so.
      const factorable = all.filter(
        (n) => n !== response && !isLabel(table, n) && levelsOf(byName.get(n)!).length >= 2,
      );
      const factorOptions = factorable.length > 0 ? factorable : all.filter((n) => n !== response);
      const terms = multifactorTerms((a.factors as string[] | undefined) ?? []);
      // Dunnett's control choices: the followed-up term's level combinations,
      // labelled as the comparisons table labels them.
      const termName = (a.posthocTerm as string | undefined) ?? (a.factors as string[] | undefined)?.[0];
      // Resolve the term to its factors by subset (the runner's term
      // order), never by splitting its label: a factor named
      // "Treatment:Type" would split into two columns that do not exist
      // and the control question would vanish.
      const termFactors = (() => {
        const factors = (a.factors as string[] | undefined) ?? [];
        if (!termName || factors.length === 0) return termName ? termName.split(":") : [];
        const subsets: string[][] = [];
        const pick = (start: number, chosen: string[], order: number) => {
          if (chosen.length === order) {
            subsets.push([...chosen]);
            return;
          }
          for (let i = start; i < factors.length; i++) {
            chosen.push(factors[i]!);
            pick(i + 1, chosen, order);
            chosen.pop();
          }
        };
        for (let order = 1; order <= Math.min(3, factors.length); order++) pick(0, [], order);
        return subsets.find((s) => s.join(":") === termName) ?? termName.split(":");
      })();
      const controlOptions =
        a.posthoc === "dunnett" && termFactors.length > 0 && termFactors.every((f) => byName.has(f))
          ? termFactors.map((f) => levelsOf(byName.get(f)!)).reduce<string[][]>(
              (acc, ls) => acc.flatMap((combo) => ls.map((l) => [...combo, l])),
              [[]],
            )
          : undefined;
      return [
        choice("response", "Which variable is the response (the outcome you measured)?", names(dataNames(table))),
        {
          id: "factors",
          ask: `Which variables are the factors? Each must have at least two levels (at most ${MULTIFACTOR_MAX_FACTORS}).`,
          kind: "names",
          options: factorOptions,
          min: 1,
        },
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
          terms.length > 0 &&
          choice(
            "posthocTerm",
            "Which term should the comparisons follow up? The wizard cannot know yet which terms will be significant — pick the one you most want to follow up.",
            terms.map((t): [string, string] => [t, t.includes(":") ? `Interaction ${t}` : t]),
          ),
        a.posthoc === "dunnett" &&
          controlOptions !== undefined &&
          choice(
            "control",
            "Which level (or combination) is the control?",
            controlOptions.map((combo): [string, string] => {
              const label = multifactorCellLabel(combo);
              return [label, label];
            }),
          ),
        ...fdrQuestions(a),
      ];
    },
    finish: (a) => ({
      type: "multifactor-anova",
      params: {
        response: a.response as string,
        factors: a.factors as string[],
        posthoc: (a.posthoc as MultifactorAnovaParams["posthoc"] | undefined) ?? "none",
        ...(a.posthoc !== undefined && a.posthoc !== "none"
          ? { posthocTerm: (a.posthocTerm as string | undefined) ?? (a.factors as string[])[0] }
          : {}),
        ...(a.posthoc === "dunnett" && a.control !== undefined ? { control: a.control as string } : {}),
        ...fdrParams(a),
      },
    }),
    checklist: () => CHECKLISTS["multifactor-anova"],
  },

  "extract-rearrange": {
    questions: (a, table) => {
      const target = a.target as string | undefined;
      const all = table.columns.map((c) => c.name);
      const numeric = dataNames(table);
      /** An optional pick: "None" first, so the wizard defaults to leaving it out. */
      const optional = (id: string, ask: string, options: string[], noneLabel: string): Question =>
        choice(id, ask, [["none", noneLabel], ...options.map((n): [string, string] => [n, n])]);
      const notPicked = (...ids: string[]) => all.filter((n) => !ids.some((id) => a[id] === n));
      return [
        choice("target", "What kind of table should the extracted data become?", [
          ["xy", "XY — X values against Y values, one data set per group"],
          ["column", "Column — one column per group"],
          ["grouped", "Grouped — rows and columns from two factors"],
          ["contingency", "Contingency — counts of one variable against another"],
        ]),
        choice("prefixNames", "Include variable names as prefixes for the new titles?", [
          ["no", "No — titles are the levels alone (“F”, “Low”)"],
          ["yes", "Yes — titles name their variable (“Sex = F”, “Dose = Low”)"],
        ]),
        choice("completeRows", "Only include complete rows?", [
          ["yes", "Yes — condense to the distinct values (XY and Column tables)"],
          ["no", "No — keep one row per source row, in source order"],
        ]),
        target === "xy" && choice("x", "Which variable is X?", names(numeric)),
        (target === "xy" || target === "column" || target === "grouped") &&
          choice(
            "response",
            "Which variable is the response?",
            names(numeric.filter((n) => n !== a.x)),
          ),
        (target === "xy" || target === "column") &&
          optional(
            "grouping",
            "Which variable groups the data into data sets (XY) or columns (Column)?",
            notPicked("x", "response"),
            target === "xy" ? "None — one data set" : "None — one column",
          ),
        (target === "xy" || target === "column" || target === "grouped") &&
          optional(
            "subject",
            "Which variable identifies the subject? Its levels become the replicate sub-columns (XY, Grouped) or the rows (Column).",
            notPicked("x", "response", "grouping"),
            "None",
          ),
        (target === "xy" || target === "column") &&
          optional(
            "rowTitles",
            "Which variable holds the new table's row titles?",
            notPicked("x", "response", "grouping", "subject"),
            "None — blank row titles",
          ),
        target === "grouped" &&
          choice("rowFactor", "Which variable is the row factor?", names(all.filter((n) => n !== a.response))),
        target === "grouped" &&
          choice(
            "columnFactor",
            "Which variable is the column factor?",
            names(all.filter((n) => n !== a.response && n !== a.rowFactor)),
          ),
        target === "contingency" &&
          choice("rowVariable", "Which variable's levels become the rows?", names(all)),
        target === "contingency" &&
          choice(
            "outcome",
            "Which variable's levels become the columns?",
            names(all.filter((n) => n !== a.rowVariable)),
          ),
        target === "contingency" &&
          optional(
            "count",
            "Which variable holds each row's count?",
            numeric.filter((n) => n !== a.rowVariable && n !== a.outcome),
            "None — every row counts as 1",
          ),
      ];
    },
    finish: (a) => {
      const target = a.target as ExtractRearrangeParams["target"];
      /** An optional answer: blank, or "None", counts as not picked. */
      const opt = (id: string): string | undefined => {
        const v = a[id] as string | undefined;
        return v === undefined || v === "" || v === "none" ? undefined : v;
      };
      const grouping = opt("grouping");
      const subject = opt("subject");
      const rowTitles = opt("rowTitles");
      const count = opt("count");
      const prefixNames = a.prefixNames === "yes";
      const completeRows = a.completeRows !== "no";
      switch (target) {
        case "xy":
          return {
            type: "extract-rearrange",
            params: {
              target,
              x: a.x as string,
              response: a.response as string,
              ...(grouping ? { grouping } : {}),
              ...(subject ? { subject } : {}),
              ...(rowTitles ? { rowTitles } : {}),
              prefixNames,
              completeRows,
            },
          };
        case "column":
          return {
            type: "extract-rearrange",
            params: {
              target,
              response: a.response as string,
              ...(grouping ? { grouping } : {}),
              ...(subject ? { subject } : {}),
              ...(rowTitles ? { rowTitles } : {}),
              prefixNames,
              completeRows,
            },
          };
        case "grouped":
          return {
            type: "extract-rearrange",
            params: {
              target,
              response: a.response as string,
              rowFactor: a.rowFactor as string,
              columnFactor: a.columnFactor as string,
              ...(subject ? { subject } : {}),
              prefixNames,
              completeRows,
            },
          };
        case "contingency":
          return {
            type: "extract-rearrange",
            params: {
              target,
              rowVariable: a.rowVariable as string,
              outcome: a.outcome as string,
              ...(count ? { count } : {}),
              prefixNames,
              completeRows,
            },
          };
      }
    },
  },

  "select-transform": {
    questions: (a, table) => {
      const all = table.columns.map((c) => c.name);
      const numeric = dataNames(table);
      const rowCount = Math.max(1, table.titles.length);
      /** An optional pick: "None" first, so the wizard defaults to leaving it out. */
      const optional = (id: string, ask: string, options: string[], noneLabel: string): Question =>
        choice(id, ask, [["none", noneLabel], ...options.map((n): [string, string] => [n, n])]);
      /** An optional answer: blank, or "None", counts as not picked. */
      const picked = (id: string): string | undefined => {
        const v = a[id] as string | undefined;
        return v === undefined || v === "" || v === "none" ? undefined : v;
      };
      const operatorChoices: [string, string][] = [
        [">", "Greater than"],
        ["<", "Less than"],
        ["=", "Equal to"],
        [">=", "Greater than or equal to"],
        ["<=", "Less than or equal to"],
        ["!=", "Not equal to"],
        ["is-not-missing", "Is not missing — the variable has a value"],
      ];
      const valueVariable = picked("valueFilterVariable");
      const valueOperator = a.valueFilterOperator as string | undefined;
      const columnVariable = picked("columnFilterVariable");
      // One transform block per "yes" to the previous block's "another?"
      // question; the first block is always asked. A transform needs numbers,
      // so only the numeric variables are offered as its source.
      const transformBlocks: (Question | false)[] = [];
      for (let i = 0; ; i++) {
        if (i > 0 && a[`transform${i - 1}Another`] !== "yes") break;
        const variable = picked(`transform${i}Variable`);
        const kind = a[`transform${i}Kind`] as string | undefined;
        transformBlocks.push(
          optional(
            `transform${i}Variable`,
            i === 0 ? "Transform a variable into a new one?" : "Transform another variable into a new one?",
            numeric,
            "None — no transforms",
          ),
          variable !== undefined &&
            choice(
              `transform${i}Kind`,
              `How should “${variable}” be transformed?`,
              SELECT_TRANSFORM_KINDS.map((k): [string, string] => [k, selectTransformKindLabel(k)]),
            ),
          variable !== undefined &&
            kind !== undefined &&
            (SELECT_TRANSFORM_NEEDS_K as readonly string[]).includes(kind) && {
              id: `transform${i}K`,
              ask: `What constant K does the “${kind}” transform use?`,
              kind: "number",
              label: "K =",
              initial: 1,
            },
          variable !== undefined && {
            id: `transform${i}Title`,
            ask: `What should the new variable be called? Leave it blank for the transform's own name (“${kind ?? "log10"}(${variable})”).`,
            kind: "text",
            label: "New variable name",
            initial: "",
            parse: () => ({}),
          },
          variable !== undefined &&
            choice(`transform${i}Another`, "Transform another variable?", [
              ["no", "No — that's all the transforms"],
              ["yes", "Yes — transform another variable"],
            ]),
        );
      }
      // One equation block per "yes" to the previous block's "another?"
      // question; the first block is always asked. An equation is "Name =
      // formula" over the table's variables (and transformed columns).
      const equationBlocks: (Question | false)[] = [];
      for (let i = 0; ; i++) {
        if (i > 0 && a[`equation${i - 1}Another`] !== "yes") break;
        const text = (a[`equation${i}`] as string | undefined) ?? "";
        equationBlocks.push(
          {
            id: `equation${i}`,
            ask:
              i === 0
                ? "Add a new variable from an equation? Write it as “Name = formula”, e.g. “BMI = Weight / Height^2” — or leave it blank for none."
                : "Add another new variable from an equation? Write it as “Name = formula” — or leave it blank for none.",
            kind: "text",
            label: "Name = formula",
            initial: "",
            placeholder: "BMI = Weight / Height^2",
            parse: parseSelectTransformEquation,
          },
          text.trim() !== "" &&
            choice(`equation${i}Another`, "Add another equation?", [
              ["no", "No — that's all the equations"],
              ["yes", "Yes — add another equation"],
            ]),
        );
      }
      return [
        { id: "columns", ask: "Which variables go in the new table?", kind: "names", options: all, min: 1 },
        choice("rowScope", "Which rows go in the new table?", [
          ["all", "All rows"],
          ["range", "Only rows … to …"],
        ]),
        a.rowScope === "range" && {
          id: "firstRow",
          ask: "Which is the first row to keep?",
          kind: "number",
          label: "First row",
          initial: 1,
          min: 1,
          max: rowCount,
          // min/max alone are only HTML attributes — the wizard's Create
          // gate reads `validate`, so without this a fractional or
          // out-of-range row sailed through to a runner error after Create.
          validate: (v) =>
            Number.isInteger(v) && v >= 1 && v <= rowCount
              ? undefined
              : `The first row must be a whole number between 1 and ${rowCount}.`,
        },
        a.rowScope === "range" && {
          id: "lastRow",
          ask: "Which is the last row to keep?",
          kind: "number",
          label: "Last row",
          initial: rowCount,
          min: 1,
          max: rowCount,
          // The runner refuses a first row after the last row — the wizard
          // must too, before Create. `a.firstRow` is the previous step's
          // answer, so the closure reads it from the answers so far.
          validate: (v) => {
            const first = (a.firstRow as number | undefined) ?? 1;
            return Number.isInteger(v) && v >= first && v <= rowCount
              ? undefined
              : `The last row must be a whole number from the first row (${first}) to ${rowCount}.`;
          },
        },
        optional(
          "valueFilterVariable",
          "Keep only rows where a variable compares to a value?",
          all,
          "None — keep every row",
        ),
        valueVariable !== undefined &&
          choice("valueFilterOperator", `How should “${valueVariable}” compare to the value?`, operatorChoices),
        valueVariable !== undefined &&
          (valueOperator === undefined || valueOperator !== "is-not-missing") && {
            id: "valueFilterValue",
            ask: `Keep rows where “${valueVariable}” is ${valueOperator ?? ">"} what value?`,
            kind: "number",
            label: "Value",
            initial: 0,
          },
        optional(
          "columnFilterVariable",
          "Keep only rows where one variable compares to another?",
          all,
          "None — no comparison",
        ),
        columnVariable !== undefined &&
          choice(
            "columnFilterOperator",
            `How should “${columnVariable}” compare to the other variable?`,
            operatorChoices.filter(([v]) => v !== "is-not-missing"),
          ),
        columnVariable !== undefined &&
          choice(
            "columnFilterOther",
            `Which variable should “${columnVariable}” be compared to?`,
            names(all.filter((n) => n !== columnVariable)),
          ),
        ...transformBlocks,
        ...equationBlocks,
      ];
    },
    finish: (a) => {
      /** An optional answer: blank, or "None", counts as not picked. */
      const picked = (id: string): string | undefined => {
        const v = a[id] as string | undefined;
        return v === undefined || v === "" || v === "none" ? undefined : v;
      };
      const transforms: SelectTransformParams["transforms"] = [];
      for (let i = 0; ; i++) {
        if (i > 0 && a[`transform${i - 1}Another`] !== "yes") break;
        const variable = picked(`transform${i}Variable`);
        if (variable === undefined) break;
        const kind = a[`transform${i}Kind`] as SelectTransformSpec["kind"];
        const title = (a[`transform${i}Title`] as string | undefined)?.trim();
        const needsK = (SELECT_TRANSFORM_NEEDS_K as readonly string[]).includes(kind);
        transforms.push({
          variable,
          kind,
          ...(needsK ? { k: a[`transform${i}K`] as number } : {}),
          ...(title ? { title } : {}),
        });
      }
      const equations: SelectTransformParams["equations"] = [];
      for (let i = 0; ; i++) {
        if (i > 0 && a[`equation${i - 1}Another`] !== "yes") break;
        const text = (a[`equation${i}`] as string | undefined)?.trim() ?? "";
        if (text === "") break;
        equations.push(splitSelectTransformEquation(text));
      }
      const valueVariable = picked("valueFilterVariable");
      const valueOperator = a.valueFilterOperator as SelectTransformOperator | undefined;
      const columnVariable = picked("columnFilterVariable");
      const params: SelectTransformParams = {
        columns: (a.columns as string[] | undefined) ?? [],
        ...(a.rowScope === "range"
          ? { rowRange: { first: a.firstRow as number, last: a.lastRow as number } }
          : {}),
        ...(valueVariable !== undefined && valueOperator !== undefined
          ? {
              rowFilter: {
                variable: valueVariable,
                operator: valueOperator,
                ...(valueOperator === "is-not-missing" ? {} : { value: a.valueFilterValue as number }),
              },
            }
          : {}),
        ...(columnVariable !== undefined
          ? {
              columnFilter: {
                variable: columnVariable,
                operator: a.columnFilterOperator as SelectTransformOperator,
                otherVariable: a.columnFilterOther as string,
              },
            }
          : {}),
        ...(transforms.length ? { transforms } : {}),
        ...(equations.length ? { equations } : {}),
      };
      return { type: "select-transform", params };
    },
  },

  survival: {
    questions: (a, table, type) => {
      const isMV = type === "multiple";
      // A Multiple Variables table assigns its variables: the time variable, the event-code
      // variable and the grouping variable. The trend test and the correction only apply
      // with more than two groups — the grouping variable's levels, once it is chosen.
      const groups = isMV
        ? levelsOfName(table, a.groupBy as string | undefined).length
        : splitXY(table.columns).ys.length;
      return [
        ...(isMV
          ? [
              choice("time", "Which variable holds the survival (follow-up) times?", names(dataNames(table))),
              choice(
                "status",
                "Which variable holds the event codes? 1 = event occurred, 0 = censored.",
                names(binaryNames(table, a.time as string | undefined)),
              ),
              choice(
                "groupBy",
                "Which variable defines the groups to compare?",
                names(
                  groupingNames(table, [a.time as string | undefined, a.status as string | undefined]),
                ),
                false,
                "No variable has two or more levels yet — add a grouping variable (for example “Control” and “Treated”).",
              ),
            ]
          : []),
        choice("curveTest", "Which test should compare the survival curves?", [
          ["logrank", "Log-rank (Mantel-Cox) test (recommended)"],
          ...(groups > 2
            ? [["trend", "Log-rank test for trend — the groups are in a meaningful order"] as [string, string]]
            : []),
          ["gehan", "Gehan-Breslow-Wilcoxon test — more weight on early events"],
        ]),
        groups > 2 &&
          choice("correction", "Correct the comparisons of each pair of groups for multiple testing?", [
            ["holm", "Holm correction (recommended)"],
            ["fdr", "False discovery rate (Benjamini-Hochberg)"],
            ["none", "None — treat each pair independently"],
          ]),
      ];
    },
    finish: (a) => ({
      type: "survival",
      params: {
        curveTest: a.curveTest as SurvivalParams["curveTest"],
        correction: (a.correction ?? "holm") as SurvivalParams["correction"],
        ...(a.time !== undefined ? { time: a.time as string } : {}),
        ...(a.status !== undefined ? { status: a.status as string } : {}),
        ...(a.groupBy !== undefined ? { groupBy: a.groupBy as string } : {}),
      },
    }),
    checklist: () => CHECKLISTS["survival"],
  },

  // Competing risks (plane2 lane G): the same variable picks as survival,
  // minus the curve test — the answer is the Aalen–Johansen cumulative
  // incidences themselves. Status is NOT binary-filtered: 0 censored plus
  // whole-number cause codes, validated loudly by the engine.
  "competing-risks": {
    questions: (a, table) => [
      choice("time", "Which variable holds the follow-up times?", names(dataNames(table))),
      choice(
        "status",
        "Which variable holds the status codes? 0 = censored; 1, 2, … = the cause that subject failed from.",
        names(dataNames(table).filter((n) => n !== (a.time as string | undefined))),
      ),
      choice(
        "groupBy",
        "Which variable defines the groups (optional)?",
        // "None" first (the file's optional-pick pattern): with no grouping
        // variable the question still has an answer, so Next is never
        // locked out, and an ungrouped analysis reopens on None.
        // The sentinel carries a NUL (sweep 131): a variable actually
        // named "none" collided with the plain string and could never
        // be chosen as the grouping variable.
        [["\u0000none", "None — all subjects"], ...names(groupingNames(table, [a.time as string | undefined, a.status as string | undefined]))],
        false,
        "No variable has two or more levels yet — omit the grouping to compute one set of incidences for all subjects.",
      ),
    ],
    finish: (a) => ({
      type: "competing-risks",
      params: {
        ...(a.time !== undefined ? { time: a.time as string } : {}),
        ...(a.status !== undefined ? { status: a.status as string } : {}),
        ...(a.groupBy !== undefined && a.groupBy !== "\u0000none" ? { groupBy: a.groupBy as string } : {}),
      },
    }),
  },

  cox: {
    questions: (_, table) => [
      choice(
        "reference",
        "Which group's hazard should the others be compared to?",
        names(splitXY(table.columns).ys.map((s) => s.name)),
      ),
    ],
    finish: (a) => ({ type: "cox", params: { reference: a.reference as CoxParams["reference"] } }),
  },
  "multiple-logistic-regression": {
    questions: (a, table) => {
      // Only 0/1 columns can be the outcome — offer those, so a non-binary
      // dependent is rejected at selection time. When no column is binary,
      // offer every data column and let the runner say so.
      const binary = table.numeric
        .filter((c) => c.values.length > 0 && c.values.every((v) => v === 0 || v === 1))
        .map((c) => c.name);
      const dependents = binary.length > 0 ? binary : dataNames(table);
      return [
        choice("dependent", "Choose the dependent variable (Y).", names(dependents)),
        {
          id: "predictors",
          ask: "Choose which variables to include as predictors.",
          kind: "names",
          options: predictorNames(table, a.dependent as string | undefined),
        },
      choice("ciMethod", "95% confidence intervals by…", [
        ["wald", "Wald (normal approximation — recommended)"],
        ["profile", "Profile likelihood (asymmetric; refits the model at each candidate value)"],
      ]),
      ];
    },
    finish: (a) => ({
      type: "multiple-logistic-regression",
      params: {
        dependent: a.dependent as string,
        predictors: a.predictors as string[],
        ...(a.ciMethod === "profile" ? { ciMethod: "profile" as const } : {}),
      },
    }),
    checklist: () => CHECKLISTS["multiple-logistic-regression"],
  },

  "poisson-regression": {
    questions: (a, table) => [
      choice("dependent", "Choose the dependent variable (Y) — the counts.", names(dataNames(table))),
      {
        id: "predictors",
        ask: "Choose which variables to include as predictors.",
        kind: "names",
        options: predictorNames(table, a.dependent as string | undefined),
      },
      choice(
        "quasi",
        "Adjust for overdispersion (quasi-Poisson)? Run standard Poisson first; if the result warns about overdispersion, re-run with this on.",
        [
          ["no", "No — standard Poisson (recommended unless the dispersion warning appears)"],
          ["yes", "Yes — scale standard errors for overdispersion"],
        ],
      ),
      choice("ciMethod", "95% confidence intervals by…", [
        ["wald", "Wald (normal approximation — recommended)"],
        ["profile", "Profile likelihood (asymmetric; refits the model at each candidate value)"],
      ]),
    ],
    finish: (a) => ({
      type: "poisson-regression",
      params: {
        dependent: a.dependent as string,
        predictors: a.predictors as string[],
        quasi: a.quasi === "yes",
        // Profile intervals assume the Poisson likelihood, so the
        // runner refuses them under quasi-Poisson: a stale profile
        // answer left after switching quasi on must not ride along
        // and make the run refuse itself.
        ...(a.quasi !== "yes" && a.ciMethod === "profile" ? { ciMethod: "profile" as const } : {}),
      },
    }),
    checklist: () => CHECKLISTS["poisson-regression"],
  },

  "principal-component-analysis": {
    questions: () => [
      choice("scale", "Standardise variables before PCA?", [
        [
          "correlation",
          "Use the correlation matrix — standardise each variable (recommended when variables are on different scales)",
        ],
        ["covariance", "Use the covariance matrix — keep original units"],
      ]),
      {
        id: "components",
        ask: "Components to report (0 = all).",
        kind: "number",
        label: "Components to report (0 = all)",
        initial: 0,
        min: 0,
        validate: (v) =>
          Number.isInteger(v) && v >= 0 ? undefined : "Enter a whole number of components (0 = all).",
      },
    ],
    finish: (a) => ({
      type: "principal-component-analysis",
      params: {
        scale: (a.scale as PrincipalComponentAnalysisParams["scale"] | undefined) ?? "correlation",
        components: a.components as number,
      },
    }),
  },

  "k-means": {
    questions: (a) => [
      {
        id: "clusters",
        ask: "Number of clusters (k).",
        kind: "number",
        label: "Number of clusters (k)",
        initial: 2,
        min: 2,
        validate: (v) =>
          Number.isInteger(v) && v >= 2 ? undefined : "Enter a whole number of clusters (at least 2).",
      },
      choice("standardise", "Standardise variables first? — z-score each variable (recommended when variables are on different scales)", [
        ["yes", "Yes — standardise each variable (recommended when variables are on different scales)"],
        ["no", "No — cluster on the original units"],
      ]),
      choice(
        "determineClusters",
        "Determine the optimal number of clusters automatically? — evaluates a k range with 17 indices (Prism's consensus) and reports the most frequently recommended k; the analysis still uses the k above",
        [
          ["no", "No — use the number of clusters above"],
          [
            "yes",
            "Yes — evaluate a k range with 17 indices and report the consensus k (the analysis still uses the k above)",
          ],
        ],
      ),
      // The range only appears once the option is on; the runner enforces
      // maxClusters ≥ minClusters + 2 (the difference-based indices need
      // k−1 / k / k+1), so the max question enforces it too — `a.minClusters`
      // is the previous step's answer, so the closure reads it from the
      // answers so far.
      ...(a.determineClusters === "yes"
        ? [
            {
              id: "minClusters",
              ask: "Smallest k to try.",
              kind: "number" as const,
              label: "Smallest k to try",
              initial: 2,
              min: 2,
              validate: (v: number) =>
                Number.isInteger(v) && v >= 2 ? undefined : "Enter a whole number of clusters (at least 2).",
            },
            {
              id: "maxClusters",
              ask: "Largest k to try (at least 2 more than the smallest).",
              kind: "number" as const,
              label: "Largest k to try",
              initial: 10,
              min: 4,
              validate: (v: number) => {
                const min = (a.minClusters as number | undefined) ?? 2;
                return Number.isInteger(v) && v >= min + 2
                  ? undefined
                  : `Enter a whole number of clusters (at least ${min + 2} — 2 more than the smallest k).`;
              },
            },
          ]
        : []),
    ],
    finish: (a) => {
      const params: KMeansParams = {
        clusters: a.clusters as number,
        standardise: (a.standardise as string | undefined) !== "no",
      };
      if ((a.determineClusters as string | undefined) === "yes") {
        params.determineClusters = true;
        params.minClusters = a.minClusters as number;
        params.maxClusters = a.maxClusters as number;
      }
      return { type: "k-means", params };
    },
  },

  "hierarchical-clustering": {
    questions: () => [
      {
        id: "clusters",
        ask: "Number of clusters (k) — the tree is cut into this many clusters.",
        kind: "number",
        label: "Number of clusters (k)",
        initial: 2,
        min: 2,
        validate: (v) =>
          Number.isInteger(v) && v >= 2 ? undefined : "Enter a whole number of clusters (at least 2).",
      },
      choice("linkage", "Linkage — how clusters merge as the tree grows", [
        ["complete", "Complete — farthest pair (compact clusters; the default)"],
        ["average", "Average — mean pair distance"],
        ["single", "Single — nearest pair (can chain)"],
        ["ward.D2", "Ward's — smallest increase in within-cluster variance (Euclidean distances only)"],
      ]),
      choice("distance", "Distance — how rows are measured apart", [
        ["euclidean", "Euclidean — straight-line distance"],
        ["manhattan", "Manhattan — city-block distance"],
      ]),
      choice("standardise", "Standardise variables first? — z-score each variable (recommended when variables are on different scales)", [
        ["yes", "Yes — standardise each variable (recommended when variables are on different scales)"],
        ["no", "No — cluster on the original units"],
      ]),
    ],
    finish: (a) => ({
      type: "hierarchical-clustering",
      params: {
        clusters: a.clusters as number,
        linkage: (a.linkage as HclustParams["linkage"] | undefined) ?? "complete",
        distance: (a.distance as HclustParams["distance"] | undefined) ?? "euclidean",
        standardise: (a.standardise as string | undefined) !== "no",
      },
    }),
  },

  "cox-proportional-hazards": {
    questions: (a, table) => {
      const all = dataNames(table);
      const time = (a.time as string | undefined) ?? all[0];
      const status = (a.status as string | undefined) ?? all.filter((n) => n !== time)[0];
      const remaining = predictorNames(table).filter((n) => n !== time && n !== status);
      // Only binary (exactly two distinct values) covariates can stratify
      // the survival curves — among the covariates chosen so far.
      const chosenCovariates = (a.covariates as string[] | undefined) ?? remaining;
      const binary = chosenCovariates.filter((n) => {
        const col = table.numeric.find((c) => c.name === n);
        return col !== undefined && new Set(col.values).size === 2;
      });
      return [
        choice("time", "Which column holds the survival (follow-up) times?", names(all)),
        choice(
          "status",
          "Which column holds the event codes? 1 = event occurred, 0 = censored.",
          names(all.filter((n) => n !== time)),
        ),
        {
          id: "covariates",
          ask: "Choose which variables to include as covariates.",
          kind: "names",
          options: remaining,
        },
        choice(
          "stratifyBy",
          "Stratify the survival curves by which covariate? Only 0/1 (binary) covariates are offered.",
          [...binary.map((n): [string, string] => [n, n]), ["none", "None — one curve for all subjects"]],
        ),
        choice("ties", "How should tied event times be handled?", [
          ["efron", "Efron (recommended)"],
          ["breslow", "Breslow"],
          ["exact", "Exact (Kalbfleisch–Prentice)"],
        ]),
        // Profile first: the wizard pre-selects the first option, so a new
        // analysis gets profile-likelihood intervals unless the user picks
        // Wald. Saved analyses without an interval keep Wald (the runner
        // defaults an absent interval to "wald").
        choice("interval", "Which confidence interval for the hazard ratios?", [
          ["profile", "Profile-likelihood (recommended)"],
          ["wald", "Wald"],
        ]),
      ];
    },
    finish: (a) => {
      // Re-validate stratifyBy against the final covariates (F12): the
      // stored answer can go stale when the user goes back and changes the
      // covariates, and the runner ignores it while the graph stratifies by
      // whatever column it names — so a stratifier that is no longer a
      // covariate is dropped instead of reaching the params.
      const covariates = (a.covariates as string[] | undefined) ?? [];
      const stratifyBy = (a.stratifyBy as string | undefined) ?? "none";
      return {
        type: "cox-proportional-hazards",
        params: {
          time: a.time as string,
          status: a.status as string,
          covariates: a.covariates as string[],
          ties: (a.ties as CoxPHParams["ties"] | undefined) ?? "efron",
          // Wald is the saved default (the stored-answers reader injects
          // it for analyses saved without an interval, so reopening one
          // shows Wald selected): only a non-default interval is stored,
          // so stored params round-trip exactly (seq 373).
          ...(a.interval !== undefined && a.interval !== "wald"
            ? { interval: a.interval as CoxPHParams["interval"] }
            : {}),
          ...(stratifyBy !== "none" && covariates.includes(stratifyBy)
            ? { stratifyBy }
            : {}),
        },
      };
    },
    checklist: () => CHECKLISTS["cox-ph"],
  },
};
