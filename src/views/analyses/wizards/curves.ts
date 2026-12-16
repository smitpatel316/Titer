// Nonlinear regression, interpolation, binding, enzyme inhibition, and dose-response wizards.
import { DOSE_MODELS, NONLINEAR_MODELS, type NonlinearModel } from "../../../stats/types";
import { MODEL_LABEL, termLabel } from "../../../stats/xy/nonlinear-regression";
import { isPolynomialModel, modelSpec } from "../../../stats/xy/nonlinear-fit";
import { parseCustomParameters, parseUserEquation } from "../../../stats/xy/user-defined";

import type {
  AnalysisPickerValue,
  BindingKineticsParams,
  BindingSaturationParams,
  DoseResponseSpecialParams,
  EnzymeInhibitionParams,
  NonlinearRegressionParams,
} from "../../../stats/types";
import { parseInhibitorConcentration } from "../../../stats/xy/enzyme-inhibition";
import { splitXY } from "../../../lib/dataset";
import { constantRefName } from "../../../lib/info-sheets";
import {
  parseHookableBounds,
  parseHookableNumber,
  parseHookableRequiredPositive,
  parseOptionalNumber,
  parseOptionalPositive,
  parseOptionalPositiveInteger,
  parseRequiredNonNegative,
  parseRequiredPositive,
  type Question,
  type Wizard,
} from "./types";
import { choice, dataNames, fittedYs, isDoseModel, names, yNames, ysQuestion } from "./shared";
import { CHECKLISTS } from "./checklists";

import { ofSummaries } from "./params-to-answers";

export const CURVE_WIZARDS: Partial<Record<AnalysisPickerValue, Wizard>> = {
  "nonlinear-regression": {
    questions: (a, table, type) => {
      const isMV = type === "multiple";
      const dose = a.kind !== "other";
      const models = (dose ? DOSE_MODELS : NONLINEAR_MODELS.filter((m) => !isDoseModel(m))).map(
        (m): [string, string] => [m, MODEL_LABEL[m]],
      );
      // One data set fitted can be compared with another's curve; several are each fitted.
      // A Multiple Variables table names its X and Y variables instead, so there are no
      // other Y data sets to compare with or fit globally — `others` stays empty and those
      // questions hide, as they do on an XY table with one Y.
      const ys = isMV
        ? ((a.y as string | undefined) === undefined ? [] : [a.y as string])
        : ((a.ys as string[] | undefined) ?? yNames(table).slice(0, 1));
      const others = isMV ? [] : ys.length === 1 ? yNames(table).filter((n) => n !== ys[0]) : [];
      const modelName = String(a.model ?? "");
      const midpoint = modelName.startsWith("inhibitor")
        ? "IC50"
        : modelName.startsWith("two-site")
          ? "IC50 (high affinity)"
          : modelName === "homologous-competition-logx"
            ? "Kd"
            : "EC50";
      // Seq 200: the fitted data set's replicate columns — the replicates
      // question only shows when the fitted set has more than one (a
      // Multiple Variables fit has no replicates, so it never shows there).
      // 1/SD² is gated on the same count: the SD is taken over the fitted
      // set's own replicates, so two distinct single-column Y sets are not
      // replicates of each other and do not qualify.
      const fittedSet = isMV
        ? undefined
        : splitXY(table.columns).ys.find((s) => s.name === ys[0]);
      const fittedSetColumns = fittedSet?.columns.length ?? 0;
      // Plan 26: the weighting options (1/SD² only when the fitted set has
      // replicates to take an SD over), the model comparison, the global
      // fit, and the parameter constraints. A Multiple Variables fit has no
      // replicates, so 1/SD² is not offered there.
      const weightOptions: [string, string][] = [
        ["none", "No weighting (recommended unless scatter grows with Y)"],
        ["1/y", "Weight by 1/Y"],
        ["1/y2", "Weight by 1/Y²"],
        // Seq 200: Prism's general weighting — 1/Y^K, with K chosen below.
        ["1/yk", "Weight by 1/Y^K (general weighting — choose the exponent K)"],
        ["1/x", "Weight by 1/X"],
        ["1/x2", "Weight by 1/X²"],
        ...(!isMV && fittedSetColumns > 1 ? [["1/sd2", "Weight by 1/SD² (needs replicates)"] as [string, string]] : []),
      ];
      const terms = a.model
        ? a.model === "user-defined"
          ? (() => {
              const parsed = parseUserEquation(String(a.customEquation ?? ""));
              return "error" in parsed ? [] : parsed.params;
            })()
          : modelSpec(a.model as NonlinearModel).terms
        : [];
      return [
        ...(isMV
          ? [
              choice("x", "Which variable is X?", names(dataNames(table))),
              choice("y", "Which variable is Y?", names(dataNames(table).filter((n) => n !== a.x))),
            ]
          : [ysQuestion(table, "Which Y data sets should be fitted? Each is fitted on its own.")]),
        choice("kind", "Which kind of curve?", [
          ["dose", "Dose-response (sigmoidal)"],
          ["other", "Another curve (line, polynomial, exponential, Michaelis-Menten…)"],
        ]),
        choice("model", "Which curve should be fitted to X and Y?", models),
        // Seq 201: a polynomial can be centered at the mean of X — B0
        // becomes the fitted Y there, and the higher terms are far less
        // collinear. The fitted values and R² are unchanged.
        (a.model !== undefined && isPolynomialModel(a.model as NonlinearModel)) &&
          choice("centered", "Center the polynomial at the mean of X?", [
            ["no", "No — fit powers of X itself"],
            ["yes", "Yes — fit powers of (X − mean X); B0 is the fitted Y at the mean X"],
          ]),
        // v2 item 23: a user-defined equation — the equation first, then one starting
        // value per parameter it names. The comparison and global-fit questions below
        // are hidden for it (the runner cannot build those from an equation yet).
        a.model === "user-defined" && {
          id: "customEquation",
          ask: "Type your equation, with X as the independent variable and named parameters — for example “Y = A*exp(-k*X) + C”. Functions: exp, log (natural), log10, log2, sqrt, abs, sin, cos, tan, asin, acos, atan, sinh, cosh, tanh, expm1, log1p; pi is the constant.",
          kind: "text",
          label: "Equation =",
          initial: "",
          placeholder: "Y = A*exp(-k*X) + C",
          parse: (text: string) => {
            const parsed = parseUserEquation(text);
            return "error" in parsed ? parsed : {};
          },
        },
        a.model === "user-defined" &&
          a.customEquation !== undefined && {
            id: "customParameters",
            ask: "Starting value for each parameter, as “name=value” separated by commas — the fit searches from these, so values read off the data work best.",
            kind: "text",
            label: "Starting values =",
            initial: "",
            placeholder: "A=8, k=0.3, C=1",
            parse: (text: string) => {
              const parsed = parseUserEquation(String(a.customEquation ?? ""));
              if ("error" in parsed) return { error: parsed.error };
              return parseCustomParameters(text, parsed.params);
            },
          },
        choice("weights", "Weight the points?", weightOptions),
        // Seq 200 (Prism's general weighting): 1/Y^K needs its exponent K.
        a.weights === "1/yk" && {
          id: "weightExponent",
          ask: "Weight by 1/Y^K — what is K? (K = 2 is 1/Y², K = 1 is 1/Y; the scatter grows with Y^K.)",
          kind: "text",
          label: "Weighting exponent K =",
          initial: "",
          placeholder: "e.g. 1.5",
          parse: (text: string) => parseRequiredPositive(text, "weighting exponent K"),
        },
        // Seq 200: the fitting method — least squares, robust (outliers
        // barely move the fit), or Poisson (counts).
        choice("fitMethod", "How should the curve be fitted?", [
          ["least-squares", "Least squares (recommended — every point counts equally)"],
          ["robust", "Robust regression (Tukey biweight — outliers barely move the fit)"],
          ["poisson", "Poisson (for counts — maximum Poisson likelihood)"],
        ]),
        // Seq 200 (Prism's Method tab): the convergence criteria — how
        // small the sum-of-squares change must be before the fit stops —
        // and the maximum iterations (Prism's default is 1000; Titer's
        // 200). R's nls() judges convergence on the relative offset, not
        // Prism's consecutive-change rule, so quick/medium/strict map
        // onto its tol (1e-3 / 1e-5 / 1e-8).
        choice("convergence", "How strictly should the fit converge?", [
          ["quick", "Quick — stop when the sum of squares changes by less than 0.01% twice in a row"],
          ["medium", "Medium — less than 0.0001% five times in a row (recommended)"],
          ["strict", "Strict — less than 0.00000001% five times in a row"],
        ]),
        {
          id: "maxIterations",
          ask: "Maximum iterations — the most steps the fit may take before it stops (leave blank for 200; Prism's default is 1000).",
          kind: "text",
          label: "Maximum iterations =",
          initial: "",
          placeholder: "e.g. 500",
          parse: (text: string) => parseOptionalPositiveInteger(text, "maximum iterations"),
        },
        // Seq 200 (Prism's Method tab): fit each replicate as its own
        // point, or the mean of the replicates at each X — only when the
        // fitted data set has replicates.
        fittedSetColumns > 1 &&
          choice("replicates", "How should the replicates be fitted?", [
            ["each", "Fit each replicate as its own point"],
            ["means", "Fit the mean of the replicates at each X"],
          ]),
        // Seq 323 (Prism's Confidence tab): what happens when a parameter
        // is unstable — the data don't determine it (the fit's Hessian
        // condition number exceeds 10/√ε, about 6.7×10⁸). Seq 387: a
        // third mode, identify ambiguous fits (Prism's older method —
        // a parameter whose dependency exceeds 0.9999 is flagged, with
        // ~ values and very wide CIs).
        choice("difficultFitHandling", "How should difficult fits be handled (parameters the data don't determine)?", [
          ["unstable", "Identify unstable parameters (recommended — Prism's default)"],
          ["ambiguous", "Identify ambiguous fits (Prism's older method — dependency above 0.9999)"],
          ["none", "Neither — report best-fit values no matter what"],
        ]),
        // Seq 705 (Prism's Confidence tab): Wald (asymptotic) or
        // profile-likelihood CIs — Prism's default is profile.
        choice("ciMethod", "How should parameter 95% confidence intervals be computed?", [
          ["wald", "Wald — asymptotic, estimate ± t·SE (faster)"],
          ["profile", "Profile-likelihood — asymmetric where the data determine a parameter unevenly (Prism's default)"],
        ]),
        // Seq 387 (Prism's Diagnostics tab): report each parameter's
        // dependency — how much the other parameters can compensate for
        // a change in it. The values are computed on every fit; this
        // only controls whether the results sheet shows them.
        choice("reportDependency", "Report each parameter's dependency?", [
          ["no", "No"],
          ["yes", "Yes — show dependency for each parameter"],
        ]),
        // Seq 200 (Prism's Diagnostics tab): don't fit — plot the curve
        // defined by the initial values of the parameters instead. A line
        // or polynomial has no initial values to plot, so it is not
        // offered there (the runner refuses it too).
        a.model !== undefined &&
          (() => {
            // modelSpec throws for a user-defined equation with no
            // equation/starts yet — the wizard asks for those next, so
            // treat an unbuildable spec as fittable and let the runner
            // refuse don't-fit for line models.
            try {
              return modelSpec(a.model as NonlinearModel).kind !== "lm";
            } catch {
              return true;
            }
          })() &&
          choice("dontFit", "Don't fit the curve — plot the initial-values curve instead?", [
            ["no", "No — fit the curve"],
            ["yes", "Yes — plot the curve defined by the initial values (not fitted)"],
          ]),
        // Seq 166 (Prism 11 Range tab): "Don't fit points when X is less
        // than / greater than …" — points outside the range are ignored
        // entirely. Either bound alone is enough; both blank fits all.
        choice("fitRange", "Only fit points within an X range?", [
          ["no", "No — fit every point"],
          ["yes", "Yes — ignore points outside an X range"],
        ]),
        a.fitRange === "yes" && {
          id: "fitXMin",
          ask: "Don't fit points when X is less than… (leave blank for no lower limit)",
          kind: "text",
          label: "Don't fit points when X <",
          initial: "",
          placeholder: "e.g. 0",
          parse: (text: string) => parseOptionalNumber(text, "lower X limit"),
        },
        a.fitRange === "yes" && {
          id: "fitXMax",
          ask: "Don't fit points when X is greater than… (leave blank for no upper limit)",
          kind: "text",
          label: "Don't fit points when X >",
          initial: "",
          placeholder: "e.g. 10",
          parse: (text: string) => parseOptionalNumber(text, "upper X limit"),
        },
        dose &&
          others.length > 0 &&
          choice("compareWith", "Compare this curve with another data set's?", [
            ["none", "No"],
            ...others.map((n): [string, string] => [n, `Yes, with “${n}”`]),
          ]),
        dose &&
          a.compareWith !== undefined &&
          a.compareWith !== "none" &&
          choice("compare", "What should be compared?", [
            ["ec50", `Is the ${midpoint} different between the two data sets?`],
            ["all", "Does one curve fit both data sets?"],
          ]),
        dose &&
          (ys.length > 1 || others.length === 0 || a.compareWith === "none") &&
          choice("ecx", `Also report the dose giving a chosen % of the response (${midpoint} is 50%)?`, [
            ["none", "No — the midpoint is enough"],
            ["ec10", "EC10 (10% of the response)"],
            ["ec20", "EC20 (20%)"],
            ["ec80", "EC80 (80%)"],
            ["ec90", "EC90 (90%)"],
          ]),
        // Outliers are looked for among values, in a curve fitted on its own, not in two compared.
        !ofSummaries(table) &&
          (!dose || ys.length > 1 || others.length === 0 || a.compareWith === "none") &&
          choice("rout", "Identify outliers, points too far from the curve, and leave them out of the fit?", [
            ["no", "No — fit every point"],
            ["yes", "Yes — ROUT method (Q = 1%)"],
          ]),
        // Seq 200 (Prism 8+ Method tab → Outliers): also create a table of
        // the cleaned data — the fitted data with ROUT's outliers removed.
        a.rout === "yes" &&
          choice("cleanedData", "Also create a table of the cleaned data (the fitted data with ROUT's outliers removed)?", [
            ["no", "No"],
            ["yes", "Yes — create a cleaned-data table"],
          ]),
        // A global fit picked hides the model comparison (the mirror
        // of the global question hiding once a model comparison is
        // picked, below) — the runner refuses the combination.
        a.model !== "user-defined" &&
          (a.global === undefined || a.global === "no") &&
          choice("compareModel", "Also fit another model to the same data and compare (F test + AICc)?", [
            ["none", "No comparison — fit this model only"],
            ...models
              .filter(([m]) => m !== a.model && m !== "user-defined")
              .map(([m, label]): [string, string] => [m, `Also fit ${label}`]),
          ]),
        // Parity2 curve-fitting: after picking one comparison model, offer
        // more — the run then compares every picked model (primary first)
        // in one AICc table (ΔAICc + Akaike weights). Optional (min 0):
        // ticking none keeps the single-model comparison.
        a.model !== "user-defined" &&
          a.compareModel !== undefined &&
          a.compareModel !== "none" &&
          (a.global === undefined || a.global === "no") && {
            id: "compareModels",
            ask: "Also compare more models in one AICc table (ΔAICc and Akaike weights for every model)? Leave all unticked to compare just the one model above.",
            kind: "names",
            options: models
              .filter(([m]) => m !== a.model && m !== a.compareModel && m !== "user-defined")
              .map(([m]) => m),
            min: 0,
            initial: [],
          },
        // A global fit and a comparison cannot both be selected: the
        // runner refuses that combination, so the global-fit questions
        // hide once a data set is picked to compare with, or a model
        // is picked to compare against (an unanswered comparison —
        // e.g. compareWith on an "other" curve, which never offers
        // it — still shows them). finish drops a stale globalY the
        // same way, and a stale compareModel when a global fit wins.
        others.length > 0 &&
          a.model !== "user-defined" &&
          (a.compareWith === undefined || a.compareWith === "none") &&
          (a.compareModel === undefined || a.compareModel === "none") &&
          ((a.compareModels as string[] | undefined)?.length ?? 0) === 0 &&
          choice("global", "Fit additional Y data sets together with shared parameters (a global fit)?", [
            ["no", "No — fit this data set alone"],
            ["yes", "Yes — fit them together"],
          ]),
        a.global === "yes" &&
          others.length > 0 &&
          (a.compareWith === undefined || a.compareWith === "none") &&
          (a.compareModel === undefined || a.compareModel === "none") &&
          ((a.compareModels as string[] | undefined)?.length ?? 0) === 0 && {
            id: "globalY",
            ask: "Which additional Y data sets should be fitted together?",
            kind: "names",
            options: others,
            min: 1,
          },
        a.global === "yes" &&
          (a.compareWith === undefined || a.compareWith === "none") &&
          (a.compareModel === undefined || a.compareModel === "none") &&
          ((a.compareModels as string[] | undefined)?.length ?? 0) === 0 &&
          ((a.globalY as string[] | undefined)?.length ?? 0) > 0 &&
          choice("shared", "Which parameters should be shared across the data sets?", [
            ["default", `The usual ones — the curve's midpoint and Hill slope (recommended)`],
            ["all", "Every parameter (one curve for all data sets)"],
            ["custom", "Choose…"],
          ]),
        a.global === "yes" &&
          (a.compareWith === undefined || a.compareWith === "none") &&
          (a.compareModel === undefined || a.compareModel === "none") &&
          ((a.compareModels as string[] | undefined)?.length ?? 0) === 0 &&
          a.shared === "custom" && {
            id: "sharedParams",
            ask: "Which parameters should be shared across the data sets?",
            kind: "names",
            options: terms,
            min: 1,
          },
        choice("constrain", "Fix or bound any parameters? (Advanced — leave the fit free unless you have a reason.)", [
          ["no", "No — fit every parameter freely"],
          ["yes", "Yes — fix parameters to constants or bound them"],
        ]),
        ...(a.constrain === "yes"
          ? terms.flatMap((term): Question[] => [
              {
                id: `fix_${term}`,
                ask: `Fix ${termLabel(term)} to a constant? Leave blank to fit it. (A fixed parameter is held at the value you enter, not fitted — or enter {{Constant name}} to hook it to an info sheet.)`,
                kind: "text",
                label: `Fix ${termLabel(term)} =`,
                initial: "",
                parse: (text: string) => parseHookableNumber(text, termLabel(term)),
              },
              {
                id: `bound_${term}`,
                ask: `Bound ${termLabel(term)}? Enter “lower, upper”. Leave either endpoint empty for a one-sided bound. Either side can use a {{Constant name}} from an info sheet.`,
                kind: "text",
                label: `${termLabel(term)} bounds [lower, upper] =`,
                initial: "",
                parse: (text: string) => parseHookableBounds(text, termLabel(term)),
              },
            ])
          : []),
        // Binding competition (plan 28): Fit Ki on the one-site (inhibitor
        // 3PL) and two-site competition fits — Ki = IC50 / (1 + [L]/Kd).
        dose &&
          (modelName === "inhibitor-3pl-logx" || modelName.startsWith("two-site-competition")) &&
          choice("fitKi", "Also report Ki (Cheng–Prusoff)?", [
            ["no", "Report IC50 only"],
            ["yes", "Also report Ki (Cheng–Prusoff)"],
          ]),
        // Fit Ki — or the homologous model, whose equation needs [L] — both
        // values required, in the same units as X; the wizard must not
        // proceed without them (the runner re-checks, so a bad value passed
        // straight to runAnalysis still fails clearly).
        dose &&
          (a.fitKi === "yes" || modelName === "homologous-competition-logx") &&
          {
            id: "ligandConcentration",
            ask: "Radioligand concentration [L], in the same units as X. (Or {{Constant name}} to hook it to an info sheet.)",
            kind: "text",
            label: "Radioligand concentration [L] =",
            initial: "",
            placeholder: "e.g. 1",
            parse: (text: string) => parseHookableRequiredPositive(text, "radioligand concentration [L]"),
          },
        dose &&
          a.fitKi === "yes" &&
          {
            id: "ligandKd",
            ask: "Radioligand Kd, in the same units as [L] — Ki = IC50 / (1 + [L]/Kd). (Or {{Constant name}} to hook it to an info sheet.)",
            kind: "text",
            label: "Radioligand Kd =",
            initial: "",
            placeholder: "e.g. 0.5",
            parse: (text: string) => parseHookableRequiredPositive(text, "radioligand Kd"),
          },
      ];
    },
    finish: (a) => {
      const compare =
        a.kind !== "other" && a.compareWith !== undefined && a.compareWith !== "none" && fittedYs(a).ys === undefined
          ? { compareWith: a.compareWith as string, compare: a.compare as NonlinearRegressionParams["compare"] }
          : {};
      const weights =
        a.weights !== undefined && a.weights !== "none"
          ? { weights: a.weights as NonlinearRegressionParams["weights"] }
          : {};
      // Seq 166 (Prism Range tab): the X-range bounds, when the wizard
      // asked for them — blank is no bound on that side, and both blank
      // fits every point (the runner refuses an inverted range plainly).
      const range =
        a.fitRange === "yes"
          ? (() => {
              const lo = parseOptionalNumber(String(a.fitXMin ?? ""), "lower X limit");
              const hi = parseOptionalNumber(String(a.fitXMax ?? ""), "upper X limit");
              return {
                ...(lo.value !== undefined ? { fitXMin: lo.value } : {}),
                ...(hi.value !== undefined ? { fitXMax: hi.value } : {}),
              };
            })()
          : {};
      // Seq 200: the new Method/Diagnostics answers — an invalid value is
      // omitted here and the runner refuses it plainly (the `custom`
      // precedent above). A default (medium, 200, each) is omitted too,
      // so a plain run's params stay unchanged.
      const weightExponent =
        a.weights === "1/yk"
          ? parseRequiredPositive(String(a.weightExponent ?? ""), "weighting exponent K")
          : { value: undefined };
      const maxIterations = parseOptionalPositiveInteger(String(a.maxIterations ?? ""), "maximum iterations");
      const globalY =
        a.global === "yes" && !compare.compareWith ? ((a.globalY as string[] | undefined) ?? []) : [];
      // Sweep 75: the mirror of the stale-globalY drop above — a model
      // comparison picked before a global fit was answered is dropped
      // once the global fit is emitted (a global fit and a model
      // comparison cannot both be selected).
      // Parity2 curve-fitting: the single-model comparison plus any extra
      // models ticked in the AICc-table question becomes one compareModels
      // list (the runner refuses compareModel + compareModels together).
      const extraCompareModels =
        a.compareModel !== undefined && a.compareModel !== "none"
          ? ((a.compareModels as string[] | undefined) ?? []).filter(
              (m) => m !== a.model && m !== a.compareModel,
            )
          : [];
      const compareModel =
        a.compareModel !== undefined && a.compareModel !== "none" && !globalY.length && !extraCompareModels.length
          ? { compareModel: a.compareModel as NonlinearModel }
          : {};
      const compareModels =
        extraCompareModels.length && !globalY.length
          ? { compareModels: [a.compareModel as NonlinearModel, ...(extraCompareModels as NonlinearModel[])] }
          : {};
      const global = globalY.length ? { globalY } : {};
      // v2 item 23: a user equation's terms are its parameters, not a curated model's.
      const terms =
        a.model === "user-defined"
          ? (() => {
              const parsed = parseUserEquation(String(a.customEquation ?? ""));
              return "error" in parsed ? [] : parsed.params;
            })()
          : modelSpec(a.model as NonlinearModel).terms;
      // The equation and its starting values (the wizard's parse gates already checked
      // both; an invalid value here is omitted and the runner refuses it plainly).
      const custom =
        a.model === "user-defined"
          ? (() => {
              const parsed = parseUserEquation(String(a.customEquation ?? ""));
              if ("error" in parsed) return {};
              const initials = parseCustomParameters(String(a.customParameters ?? ""), parsed.params);
              if (initials.error) return {};
              return { customEquation: String(a.customEquation), customParameters: initials.values };
            })()
          : {};
      const sharedParams =
        globalY.length && a.shared === "all"
          ? { sharedParams: terms }
          : globalY.length && a.shared === "custom"
            ? { sharedParams: (a.sharedParams as string[] | undefined) ?? [] }
            : {};
      // Fixed/bounded parameters from the advanced section (blank = fit it /
      // unbounded). A hook — `{{Constant name}}` — goes in the `*Constants`
      // field instead, and resolves live at run time; a bound with a hook on
      // either side goes there whole (its numeric side rides along as text).
      // A parameter fixed AND bounded is refused by the runner — the wizard
      // has no cross-question validation to refuse it here.
      const fixed: Record<string, number> = {};
      const fixedConstants: Record<string, string> = {};
      const bounds: Record<string, [number | null, number | null]> = {};
      const boundsConstants: Record<string, [string, string]> = {};
      for (const term of terms) {
        const fixText = String(a[`fix_${term}`] ?? "").trim();
        const fixHook = constantRefName(fixText);
        if (fixHook) fixedConstants[term] = fixHook;
        else {
          const f = parseOptionalNumber(fixText, termLabel(term));
          if (f.value !== undefined) fixed[term] = f.value;
        }
        const boundText = String(a[`bound_${term}`] ?? "").trim();
        if (boundText !== "") {
          const parts = boundText.split(",").map((p) => p.trim());
          if (parts.length === 2) {
            const numeric = parts.map((p) => (constantRefName(p) ? undefined : p === "" ? null : Number(p)));
            if (
              numeric[0] !== undefined &&
              numeric[1] !== undefined &&
              (numeric[0] === null || Number.isFinite(numeric[0])) &&
              (numeric[1] === null || Number.isFinite(numeric[1]))
            ) {
              if (numeric[0] !== null || numeric[1] !== null) bounds[term] = [numeric[0], numeric[1]];
            } else {
              boundsConstants[term] = [constantRefName(parts[0]) ?? parts[0], constantRefName(parts[1]) ?? parts[1]];
            }
          }
        }
      }
      const ligandText = String(a.ligandConcentration ?? "").trim();
      const ligandHook = constantRefName(ligandText);
      const ligand = ligandHook
        ? { value: undefined }
        : parseRequiredPositive(ligandText, "radioligand concentration [L]");
      const kdText = String(a.ligandKd ?? "").trim();
      const kdHook = constantRefName(kdText);
      const kd = kdHook ? { value: undefined } : parseRequiredPositive(kdText, "radioligand Kd");
      const wantsKi = a.fitKi === "yes";
      const isHomologous = a.model === "homologous-competition-logx";
      return {
        type: "nonlinear-regression",
        params: {
          ...fittedYs(a),
          ...(a.x !== undefined ? { x: a.x as string } : {}),
          model: a.model as NonlinearModel,
          ...custom,
          ...compare,
          ...(a.rout === "yes" && !compare.compareWith ? { rout: true } : {}),
          ...(a.kind !== "other" &&
          a.ecx !== undefined &&
          a.ecx !== "none" &&
          !compare.compareWith
            ? { ecx: { ec10: 10, ec20: 20, ec80: 80, ec90: 90 }[a.ecx as string] as number }
            : {}),
          ...weights,
          // Seq 200: 1/Y^K's exponent, the convergence criteria, the
          // maximum iterations, the replicates choice, the cleaned-data
          // table and don't-fit — each omitted at its default.
          ...(a.weights === "1/yk" && weightExponent.value !== undefined
            ? { weightExponent: weightExponent.value }
            : {}),
          ...(a.convergence !== undefined && a.convergence !== "medium"
            ? { convergence: a.convergence as NonlinearRegressionParams["convergence"] }
            : {}),
          ...(maxIterations.value !== undefined && maxIterations.value !== 200
            ? { maxIterations: maxIterations.value }
            : {}),
          ...(a.replicates !== undefined && a.replicates !== "each"
            ? { replicates: a.replicates as "each" | "means" }
            : {}),
          ...(a.cleanedData === "yes" ? { cleanedData: true } : {}),
          ...(a.dontFit === "yes" ? { dontFit: true } : {}),
          ...range,
          ...(a.centered === "yes" ? { centered: true } : {}),
          ...(a.fitMethod !== undefined && a.fitMethod !== "least-squares"
            ? { fitMethod: a.fitMethod as NonlinearRegressionParams["fitMethod"] }
            : {}),
          ...(a.difficultFitHandling !== undefined && a.difficultFitHandling !== "unstable"
            ? { difficultFitHandling: a.difficultFitHandling as NonlinearRegressionParams["difficultFitHandling"] }
            : {}),
          ...(a.ciMethod === "profile" ? { ciMethod: "profile" as const } : {}),
          // Seq 387: the dependency report is opt-in (Prism's Diagnostics tab).
          ...(a.reportDependency === "yes" ? { reportDependency: true } : {}),
          ...compareModel,
          ...compareModels,
          ...global,
          ...sharedParams,
          ...(Object.keys(fixed).length ? { fixed } : {}),
          ...(Object.keys(fixedConstants).length ? { fixedConstants } : {}),
          ...(Object.keys(bounds).length ? { bounds } : {}),
          ...(Object.keys(boundsConstants).length ? { boundsConstants } : {}),
          ...(wantsKi ? { fitKi: true } : {}),
          ...((wantsKi || isHomologous) && ligandHook
            ? { ligandConcentrationConstant: ligandHook }
            : (wantsKi || isHomologous) && ligand.value !== undefined
              ? { ligandConcentration: ligand.value }
              : {}),
          ...(wantsKi && kdHook
            ? { ligandKdConstant: kdHook }
            : wantsKi && kd.value !== undefined
              ? { ligandKd: kd.value }
              : {}),
        },
      };
    },
    checklist: () => CHECKLISTS["nonlinear-regression"],
  },

  // A nonlinear regression whose unknowns (a Y, no X) are read off the curve; the 3PLs,
  // whose slope is fixed, aren't standard curves. Curves of X as entered first (an ELISA's
  // concentrations), those of log X after.
  interpolate: {
    questions: (_, table) => [
      choice("y", "Which Y data set should be fitted?", names(yNames(table))),
      // Prism's "Standard curves to interpolate": the ones that fit reliably in WebR.
      // (PATCH's list from Plan 08, plus the 5PLs from HEAD's dynamic filter —
      // HEAD's filter excludes the kinetic models, so one-phase-decay and
      // exponential-growth come from PATCH's list.)
      choice("model", "Which standard curve should be fitted to X and Y?", [
        ["sigmoidal-4pl-logx", "Sigmoidal, 4PL, X is log(concentration)"],
        ["sigmoidal-4pl-x", "Sigmoidal, 4PL, X is concentration"],
        ["asymmetric-5pl-logx", "Asymmetric sigmoidal, 5PL, X is log(concentration)"],
        ["asymmetric-5pl-x", "Asymmetric sigmoidal, 5PL, X is concentration"],
        ["line", "Line"],
        ["semilog-line", "Semilog line"],
        ["hyperbola", "Hyperbola (X is concentration)"],
        ["quadratic", "Second order polynomial (quadratic)"],
        ["cubic", "Third order polynomial (cubic)"],
        // Prism's "Exponential" family (plan 08, 1/2: decay first).
        ["one-phase-decay", "One-phase decay"],
        ["two-phase-decay", "Two-phase decay"],
        ["plateau-decay", "Plateau followed by one-phase decay"],
        // Prism's "Exponential" family (plan 08, 2/2: association + growth).
        ["one-phase-association", "One-phase association"],
        ["exponential-growth", "Exponential growth"],
        // Prism's "Enzyme kinetics" family (plan 09).
        ["michaelis-menten", "Michaelis-Menten"],
        ["allosteric-sigmoidal", "Allosteric sigmoidal"],
        ["substrate-inhibition", "Substrate inhibition"],
        // Prism's "Other classic curves" family (v2).
        ["gaussian", "Gaussian"],
        ["boltzmann-sigmoid", "Boltzmann sigmoid"],
        ["lorentzian", "Lorentzian"],
        ["sine-wave", "Sine wave"],
        // 1.8 classic-curves completion (B6 §Standard #10): the Pade
        // approximant is Prism's tenth standard curve to interpolate.
        ["pade-11", "Pade (1,1) approximant"],
      ]),
    ],
    finish: (a) => ({
      type: "nonlinear-regression",
      params: { y: a.y as string, model: a.model as NonlinearRegressionParams["model"], interpolate: true },
    }),
  },

  "binding-saturation": {
    questions: (a, table) => {
      const ys = yNames(table);
      // The two-series models fit a second Y series jointly (M18): with one
      // Y there is no nonspecific-binding series to choose, so they are not offered.
      const models: [string, string][] = [
        ["one-site-total", "One site — Total binding"],
        ["two-site-specific", "Two sites — Specific binding"],
      ];
      if (ys.length >= 2)
        models.push(
          ["one-site-total-and-ns", "One site — Total and nonspecific"],
          ["two-site-total-and-ns", "Two sites — Total and nonspecific"],
        );
      return [
        choice("y", "Which Y data set is the total binding?", names(ys)),
        choice("model", "Which saturation model should be fitted?", models),
        // Two-series models fit a second Y series jointly, with NS and
        // Background shared — the first option after the total series is the
        // second Y column, so it defaults to the second Y data set.
        (a.model === "one-site-total-and-ns" || a.model === "two-site-total-and-ns") &&
          choice(
            "y2",
            "Which Y data set is the nonspecific binding?",
            names(ys.filter((n) => n !== a.y)),
            false,
            "This table has only one Y data set, so there is no nonspecific-binding series to choose. Go back and choose a one-site model, or add another Y column.",
          ),
      ];
    },
    finish: (a) => ({
      type: "binding-saturation",
      params: {
        y: a.y as string,
        model: a.model as BindingSaturationParams["model"],
        ...(a.y2 ? { y2: a.y2 as string } : {}),
      },
    }),
  },

  "binding-kinetics": {
    questions: (a, table) => [
      choice("y", "Which Y data set should be fitted?", names(yNames(table))),
      choice("model", "Which kinetics model should be fitted?", [
        ["association-one-phase", "Association — One phase"],
        ["dissociation-one-phase", "Dissociation — One phase"],
        ["association-two-phase", "Association — Two phases"],
        ["dissociation-two-phase", "Dissociation — Two phases"],
        ["association-then-dissociation", "Association then dissociation"],
      ]),
      // Derived kon / kinetic Kd need the radioligand concentration and a
      // Koff from a dissociation experiment — both optional, blank = not reported.
      a.model === "association-one-phase" && {
        id: "ligandConcentration",
        ask: "Radioligand concentration (for kon — same units as in the experiment; leave blank if unknown).",
        kind: "text",
        label: "Radioligand concentration (for kon)",
        initial: "",
        placeholder: "Blank = unknown",
        parse: (text) => parseOptionalPositive(text, "radioligand concentration"),
      },
      a.model === "association-one-phase" && {
        id: "koff",
        ask: "Koff from a dissociation experiment, in the same time units as X (leave blank if unknown). Needed with the radioligand concentration to derive kon and the kinetic Kd.",
        kind: "text",
        label: "Koff from a dissociation experiment",
        initial: "",
        placeholder: "Blank = unknown",
        parse: (text) => parseOptionalPositive(text, "Koff"),
      },
      // Association-then-dissociation's constrained constants: no defaults,
      // the wizard must not proceed without them.
      a.model === "association-then-dissociation" && {
        id: "hotNM",
        ask: "Radioligand concentration in nM during association (HotNM).",
        kind: "text",
        label: "HotNM (nM)",
        initial: "",
        placeholder: "e.g. 1",
        parse: (text) => parseRequiredPositive(text, "HotNM"),
      },
      a.model === "association-then-dissociation" && {
        id: "time0",
        ask: "Time at which dissociation starts (Time0), in the same time units as X.",
        kind: "text",
        label: "Time0",
        initial: "",
        placeholder: "e.g. 10",
        parse: (text) => parseRequiredPositive(text, "Time0"),
      },
    ],
    finish: (a) => {
      const ligand = parseOptionalPositive(String(a.ligandConcentration ?? ""), "radioligand concentration");
      const koff = parseOptionalPositive(String(a.koff ?? ""), "Koff");
      const hotNM = parseRequiredPositive(String(a.hotNM ?? ""), "HotNM");
      const time0 = parseRequiredPositive(String(a.time0 ?? ""), "Time0");
      return {
        type: "binding-kinetics",
        params: {
          y: a.y as string,
          model: a.model as BindingKineticsParams["model"],
          ...(ligand.value !== undefined ? { ligandConcentration: ligand.value } : {}),
          ...(koff.value !== undefined ? { koff: koff.value } : {}),
          ...(hotNM.value !== undefined ? { hotNM: hotNM.value } : {}),
          ...(time0.value !== undefined ? { time0: time0.value } : {}),
        },
      };
    },
  },

  // Enzyme kinetics — Inhibition (plan 17): the model picker defaults to
  // the Mixed model — it nests the others and its Alpha diagnoses the
  // mechanism — so it is listed first (a choice question defaults to its
  // first option). Y is a multi-select (default: all series); each included
  // series then gets its own inhibitor-concentration field, pre-filled from
  // the number in the column title and required when the title has none.
  // Per-series number fields are a new wizard pattern — one "text" question
  // per series, keyed `I:<series>` — noted here for reuse by later plans
  // (plan 18's global fits will want the same shape).
  "enzyme-inhibition": {
    questions: (a, table) => [
      // A global fit needs at least two Y series (the runner errors with
      // one), so with a single Y data set only Morrison — a single-curve
      // fit — is offered, and the question says why: otherwise the Y
      // question's min: 2 can never be met and Next stays disabled with
      // no message.
      choice(
        "model",
        yNames(table).length >= 2
          ? "Which inhibition model should be fitted?"
          : "Which inhibition model should be fitted? Global models need at least two Y data sets — with one Y data set, only Morrison Ki (tight binding) can be fitted.",
        [
          ...(yNames(table).length >= 2
            ? ([
                ["mixed", "Mixed model"],
                ["competitive", "Competitive"],
                ["noncompetitive", "Noncompetitive"],
                ["uncompetitive", "Uncompetitive"],
              ] as [string, string][])
            : []),
          ["morrison", "Morrison Ki (tight binding)"],
        ],
      ),
      {
        id: "y",
        ask:
          a.model === "morrison"
            ? "Which Y data sets should be fitted? Each is one inhibitor concentration."
            : "Which Y data sets should be fitted? Each is one inhibitor concentration — at least two for a global fit.",
        kind: "names",
        options: yNames(table),
        min: a.model === "morrison" ? 1 : 2,
      },
      // Global models only: one inhibitor-concentration field per included
      // series, pre-filled from the column title ("10 nM" → 10, "I=5" → 5);
      // a blank field blocks Next — the fit needs [I] for every series.
      ...(a.model !== "morrison"
        ? (Array.isArray(a.y) ? (a.y as string[]) : []).map((name) => ({
            id: `I:${name}`,
            ask: `Inhibitor concentration for “${name}” (same units for every series; Ki is reported in these units).`,
            kind: "text" as const,
            label: `[I] for “${name}”`,
            initial: parseInhibitorConcentration(name)?.toString() ?? "",
            placeholder: "e.g. 5",
            parse: (text: string) => parseRequiredNonNegative(text, "inhibitor concentration"),
          }))
        : []),
      // Morrison only: Et is required; [S] + Km are an optional pair (both
      // or neither) that converts Kiapp to Ki.
      a.model === "morrison" && {
        id: "enzymeConcentration",
        ask: "Total enzyme concentration (Et), in the same units as [I].",
        kind: "text",
        label: "Total enzyme concentration (Et)",
        initial: "",
        placeholder: "e.g. 5",
        parse: (text: string) => parseRequiredPositive(text, "total enzyme concentration"),
      },
      a.model === "morrison" && {
        id: "substrateConcentration",
        ask: "Substrate concentration used ([S]) — with Km, converts Kiapp to Ki; leave blank to report Kiapp only.",
        kind: "text",
        label: "Substrate concentration [S]",
        initial: "",
        placeholder: "Blank = Kiapp only",
        parse: (text: string) => parseOptionalPositive(text, "substrate concentration"),
      },
      a.model === "morrison" && {
        id: "kmForMorrison",
        ask: "Michaelis constant (Km) — with [S], converts Kiapp to Ki; leave blank to report Kiapp only.",
        kind: "text",
        label: "Michaelis constant (Km)",
        initial: "",
        placeholder: "Blank = Kiapp only",
        parse: (text: string) => parseOptionalPositive(text, "Michaelis constant"),
      },
    ],
    finish: (a, table) => {
      const model = (a.model as EnzymeInhibitionParams["model"] | undefined) ?? "mixed";
      const y = (Array.isArray(a.y) ? (a.y as string[]) : undefined) ?? yNames(table);
      const params: EnzymeInhibitionParams = { model, y };
      if (model !== "morrison") {
        const inhibitorConcentrations: Record<string, number> = {};
        for (const name of y) {
          const parsed = parseRequiredNonNegative(String(a[`I:${name}`] ?? ""), "inhibitor concentration");
          if (parsed.value !== undefined) inhibitorConcentrations[name] = parsed.value;
        }
        params.inhibitorConcentrations = inhibitorConcentrations;
      } else {
        const et = parseRequiredPositive(String(a.enzymeConcentration ?? ""), "total enzyme concentration");
        const s = parseOptionalPositive(String(a.substrateConcentration ?? ""), "substrate concentration");
        const km = parseOptionalPositive(String(a.kmForMorrison ?? ""), "Michaelis constant");
        if (et.value !== undefined) params.enzymeConcentration = et.value;
        if (s.value !== undefined) params.substrateConcentration = s.value;
        if (km.value !== undefined) params.kmForMorrison = km.value;
      }
      return { type: "enzyme-inhibition", params };
    },
  },

  // Dose-response — Special (plan 18): the model picker defaults to the
  // SchildSlope = 1 variant (Prism's guide presents it first), so it is
  // listed first (a choice question defaults to its first option). Y is a
  // multi-select (default: all series, in table order); the next question
  // names the assumed first series — the control (no antagonist) for
  // Schild/EC50 shift, the full agonist for the operational model — and
  // the user picks it explicitly, so a wrong first series is fixed by
  // picking another one instead of re-ticking. Each included series
  // except the control then gets its own antagonist-concentration field
  // (the plan-17 per-series-number pattern), pre-filled from the column
  // title and required when the title has none; B's units are one choice
  // for all series (pA2 is the negative log of B in these units). Schild
  // only: a HillSlope = 1.0 constraint choice, default free.
  "dose-response-special": {
    questions: (a, table) => {
      const model = (a.model as DoseResponseSpecialParams["model"] | undefined) ?? "schild-slope-1";
      const ys = (Array.isArray(a.ys) ? (a.ys as string[]) : undefined) ?? yNames(table);
      const first = (a.first as string | undefined) ?? ys[0];
      const isSchild = model === "schild" || model === "schild-slope-1";
      const needsB = isSchild || model === "ec50-shift";
      // One Y (or none) can never satisfy the two-series minimum, so the
      // step used to strand the wizard on a permanently disabled Next with
      // no message (R2-B4): relax the minimum to 1 and name the shortfall
      // in the question itself. The wizard then reaches Run and the runner
      // reports it too ("add at least a control and one shifted curve").
      const yCount = yNames(table).length;
      const shortfall =
        yCount === 0
          ? "This table has no Y data sets — this fit needs a control and at least one shifted curve. Add Y columns to the table first."
          : yCount === 1
            ? model === "operational-partial"
              ? "Only one Y data set exists — this fit needs a full agonist and at least one partial agonist. Add another Y column to the table, then run it again."
              : "Only one Y data set exists — this fit needs a control and at least one shifted curve. Add another Y column to the table, then run it again."
            : null;
      return [
        choice("model", "Which dose-response — Special model should be fitted?", [
          ["schild-slope-1", "Gaddum/Schild EC50 shift (SchildSlope = 1)"],
          ["schild", "Gaddum/Schild EC50 shift (SchildSlope free)"],
          ["ec50-shift", "EC50 shift"],
          ["operational-partial", "Operational model — Partial agonist"],
        ]),
        {
          id: "ys",
          ask:
            shortfall ??
            (model === "operational-partial"
              ? "Which Y data sets should be fitted? The first is the full agonist; the rest are partial agonists."
              : "Which Y data sets should be fitted? Each is one antagonist concentration; the first is the control (no antagonist)."),
          kind: "names",
          options: yNames(table),
          min: yCount < 2 ? 1 : 2,
        },
        // The assumed first series, named — proceeding picks it (or
        // another series) explicitly, so the fit never silently takes
        // the wrong series as the control / full agonist.
        choice(
          "first",
          model === "operational-partial"
            ? "The first series is the full agonist. Which series is it?"
            : "The first series is the control (no antagonist). Which series is it?",
          names(ys),
        ),
        // Schild / EC50 shift only: the units first (F9 — the B values are
        // meaningless until the units are known; pA2 is the negative log of
        // B in these units), then one B field per included series except
        // the control, pre-filled from the column title ("10 nM" → 10);
        // a blank field blocks Next.
        ...(needsB
          ? [
              choice(
                "bUnits",
                "Which units is B entered in? pA2 is the negative log of B in these units — a nanomolar antagonist has pA2 ≈ 8–9 in M, ≈ −1 in nM.",
                [
                  ["M", "M (molar)"],
                  ["nM", "nM (nanomolar)"],
                  ["µM", "µM (micromolar)"],
                ],
              ),
            ]
          : []),
        ...(needsB
          ? ys
              .filter((name) => name !== first)
              .map((name) => ({
                id: `B:${name}`,
                ask: `Antagonist concentration B for “${name}” in ${(a.bUnits as string | undefined) ?? "M"} (pA2 is reported in these units).`,
                kind: "text" as const,
                label: `B for “${name}”`,
                initial: parseInhibitorConcentration(name)?.toString() ?? "",
                placeholder: "e.g. 1e-8",
                parse: (text: string) => parseRequiredNonNegative(text, "antagonist concentration"),
              }))
          : []),
        isSchild &&
          choice(
            "fixHillSlope",
            "Constrain HillSlope to 1.0? Prism's guide suggests considering it — the fit is unconstrained by default.",
            [
              ["no", "No — fit HillSlope freely"],
              ["yes", "Yes — constrain HillSlope to 1.0"],
            ],
          ),
      ];
    },
    finish: (a, table) => {
      const model = (a.model as DoseResponseSpecialParams["model"] | undefined) ?? "schild-slope-1";
      const picked = (Array.isArray(a.ys) ? (a.ys as string[]) : undefined) ?? yNames(table);
      const first = (a.first as string | undefined) ?? picked[0];
      const ys = [first, ...picked.filter((n) => n !== first)];
      const params: DoseResponseSpecialParams = { model, ys };
      if (model === "schild" || model === "schild-slope-1" || model === "ec50-shift") {
        const antagonistConcentrations: Record<string, number> = { [first]: 0 };
        for (const name of ys.slice(1)) {
          const parsed = parseRequiredNonNegative(String(a[`B:${name}`] ?? ""), "antagonist concentration");
          if (parsed.value !== undefined) antagonistConcentrations[name] = parsed.value;
        }
        params.antagonistConcentrations = antagonistConcentrations;
        params.bUnits = (a.bUnits as string | undefined) ?? "M";
      }
      if (model === "schild" || model === "schild-slope-1") params.fixHillSlope = a.fixHillSlope === "yes";
      return { type: "dose-response-special", params };
    },
  },
};
