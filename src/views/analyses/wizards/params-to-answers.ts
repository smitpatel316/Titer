// Stored analysis parameter helpers and inverse mapping back to wizard answers.
import { PAIR_CORRECTIONS, isFdrPValueMethod } from "../../../stats/types";
import { type TableType } from "../../../store/types";
import { isArithmeticTransform } from "../../../stats/column/transform-data";
import { bayesPresetForScale } from "../../../stats/bayes-tost";

import type { AnalysisParams, AnalysisType, TransformFunction } from "../../../stats/types";
import { type Dataset } from "../../../lib/dataset";
import { wizardForAnalysis, type Answers } from "./types";
import {
  gaps,
  isGroupedTable,
  pairLabels,
  replicated,
  setNames,
  yNames,
} from "./shared";

export const ofSummaries = (table: Dataset) => table.columns.some((c) => c.spread);

/** A stored params object read as a plain record. */
export type StoredParams = Record<string, unknown>;
export const storedString = (p: StoredParams, key: string): string | undefined =>
  typeof p[key] === "string" ? (p[key] as string) : undefined;
export const storedNumber = (p: StoredParams, key: string): number | undefined =>
  typeof p[key] === "number" ? (p[key] as number) : undefined;
export const storedStrings = (p: StoredParams, key: string): string[] | undefined =>
  Array.isArray(p[key]) ? (p[key] as string[]) : undefined;
const storedBool = (p: StoredParams, key: string): boolean => p[key] === true;
/** A wizard constant answer (a number, or a `{{Name}}` hook) back to text — the inverse of `constantParam`. */
const constantText = (p: StoredParams, key: string, hookKey: string): string => {
  const hook = storedString(p, hookKey);
  if (hook) return `{{${hook}}}`;
  const n = storedNumber(p, key);
  return n === undefined ? "" : String(n);
};
/** A stored number (or nothing) back to a text answer — blank means "not supplied". */
const numberText = (p: StoredParams, key: string): string => {
  const n = storedNumber(p, key);
  return n === undefined ? "" : String(n);
};
/** The Y data sets a stored `y`/`ys` came from (the inverse of `fittedYs`):
 *  nothing when the table offers no choice — the wizard ticks them all. */
const fittedYsAnswers = (p: StoredParams, table: Dataset): Answers => {
  if (yNames(table).length <= 1) return {};
  const ys = storedStrings(p, "ys");
  if (ys) return { ys };
  const y = storedString(p, "y");
  return y === undefined ? {} : { ys: [y] };
};
/** The data-set answers for stored `sets`: `sets` when the wizard asks for
 *  several, `set1`/`set2` when it asks for two, `set` when it asks for one.
 *  The stored sets are included whenever present — even when the wizard
 *  wouldn't ask the question for this table (too few sets to choose from):
 *  `finish` still reads them (`withSets`/`chosenSets`), so leaving them out
 *  would drop the selection on Apply. Unasked answers ride along in the
 *  dialog's state untouched, so the user never sees a question they didn't. */
const setAnswers = (p: StoredParams, mode: "some" | "two" | "one"): Answers => {
  const sets = storedStrings(p, "sets");
  if (!sets || sets.length === 0) return {};
  if (mode === "one") return { set: sets[0] };
  if (mode === "two") return sets.length > 1 ? { set1: sets[0], set2: sets[1] } : { sets };
  return { sets };
};


/** The wizard answers a stored params object came from — the inverse of the
 *  wizard's `finish`, so reopening the wizard shows the current parameters
 *  and Apply replays them. Null when the type has no wizard (see
 *  `wizardForAnalysis`). Only answers the wizard would ask with these
 *  answers are returned: a branch the stored params never took stays
 *  unanswered, so its question keeps its default — and `finish` reproduces
 *  the stored params exactly (pinned per wizard in tests/checks.ts). */
export function answersFromParams(
  type: AnalysisType,
  params: AnalysisParams,
  table: Dataset,
  tableType?: TableType,
): Answers | null {
  const key = wizardForAnalysis(type, params);
  if (key === null) return null;
  const p = params as unknown as StoredParams;
  switch (key) {
    case "descriptive-statistics":
      return setAnswers(p, "some");
    case "compare-two-groups": {
      const paired = storedBool(p, "paired");
      const gaussian = storedBool(p, "gaussian");
      const out: Answers = {
        paired: paired ? "paired" : "unpaired",
        gaussian: gaussian ? "yes" : "no",
        tails: storedString(p, "tails") ?? "two-sided",
      };
      if (tableType === "multiple") {
        if (paired) {
          const sets = storedStrings(p, "sets");
          if (sets) {
            out.set1 = sets[0];
            out.set2 = sets[1];
          }
        } else {
          const response = storedString(p, "response");
          if (response) out.response = response;
          const groupBy = storedString(p, "groupBy");
          if (groupBy) out.groupBy = groupBy;
        }
      } else {
        Object.assign(out, setAnswers(p, "two"));
      }
      if (gaussian && paired) out.ratio = storedBool(p, "ratio") ? "ratio" : "diff";
      if (gaussian && !paired) {
        out.lognormal = storedBool(p, "lognormal") ? "yes" : "no";
        out.variance = p.equalVariance === false ? "unequal" : "equal";
      }
      // Seq 938 extras (the wizard's tail asks them on the Gaussian branch).
      if (gaussian) {
        if (storedBool(p, "bayesFactor")) {
          out.bayes = "yes";
          out.bayesR = storedNumber(p, "bayesPriorScaleR") ?? Math.SQRT1_2;
          out.bayesPreset = bayesPresetForScale(out.bayesR);
        } else {
          out.bayes = "no";
        }
        const eqLower = storedNumber(p, "equivalenceLower");
        const eqUpper = storedNumber(p, "equivalenceUpper");
        if (eqLower !== undefined && eqUpper !== undefined) {
          out.tost = "yes";
          out.eqLower = eqLower;
          out.eqUpper = eqUpper;
          out.eqAlpha = storedNumber(p, "equivalenceAlpha") ?? 0.05;
          if (storedString(p, "equivalenceScale") === "standardized") out.eqScale = "standardized";
        } else {
          out.tost = "no";
        }
      }
      return out;
    }
    case "compare-many-groups": {
      const paired = type === "rm-anova" || type === "friedman";
      const gaussian = type === "anova" || type === "rm-anova";
      const posthoc = storedString(p, "posthoc") ?? "none";
      const out: Answers = {
        ...setAnswers(p, "some"),
        paired: paired ? "paired" : "unpaired",
        gaussian: gaussian ? "yes" : "no",
        posthoc,
      };
      if (type === "anova") {
        out.lognormal = storedBool(p, "lognormal") ? "yes" : "no";
        out.equalSd = p.equalSd === false ? "no" : "yes";
        if (posthoc === "dunnett") {
          const control = storedString(p, "control");
          if (control) out.control = control;
        }
        if (storedBool(p, "trend")) out.trend = "yes";
      }
      if (type === "rm-anova") {
        if (storedBool(p, "mixed")) {
          out.mixed = "yes";
          // A saved analysis predating the DF question ran with the
          // historical fallback (Kenward-Roger — `dfMethodOf`'s default);
          // restore that, never the wizard's first option (Automatic),
          // which could silently switch the fallback policy on re-run.
          out.dfMethod = storedString(p, "dfMethod") ?? "kenward-roger";
        } else {
          // The mixed question is only asked when the table has gaps; with
          // gaps and "no", or without gaps, sphericity is the question.
          if (gaps(table, storedStrings(p, "sets"))) out.mixed = "no";
          out.sphericity = storedBool(p, "sphericity") ? "yes" : "no";
        }
      }
      if ((PAIR_CORRECTIONS as readonly unknown[]).includes(posthoc)) {
        const compared = storedStrings(p, "compared");
        if (compared) {
          const sets = storedStrings(p, "sets") ?? setNames(table);
          const labels = pairLabels(sets)
            .filter((pair) => compared.includes(pair.key))
            .map((pair) => pair.label);
          if (labels.length) out.compared = labels;
        }
      }
      return out;
    }
    case "mixed-effects": {
      if (isGroupedTable(table)) {
        return {
          matched: "matched",
          interaction: p.interaction === false ? "no" : "yes",
          dfMethod: storedString(p, "dfMethod") ?? "kenward-roger",
        };
      }
      const out: Answers = {
        matched: "matched",
        dfMethod: storedString(p, "dfMethod") ?? "kenward-roger",
        groups: "no",
      };
      const sets = storedStrings(p, "sets");
      if (sets) out.sets = sets;
      const subjectFactor = p.subjectFactor as { name?: unknown; levels?: unknown } | undefined;
      if (subjectFactor && typeof subjectFactor === "object") {
        const name = typeof subjectFactor.name === "string" ? subjectFactor.name : undefined;
        const levels = Array.isArray(subjectFactor.levels) ? (subjectFactor.levels as string[]) : undefined;
        if (name && levels) {
          out.groups = "yes";
          out.groupName = name;
          out.groupLevels = levels.join(", ");
        }
      }
      return out;
    }
    case "one-sample-t": {
      const gaussian = storedBool(p, "gaussian");
      const out: Answers = {
        ...setAnswers(p, "some"),
        value: storedNumber(p, "hypotheticalValue") ?? 0,
        gaussian: gaussian ? "yes" : "no",
        tails: storedString(p, "tails") ?? "two-sided",
      };
      if (gaussian) out.lognormal = storedBool(p, "lognormal") ? "yes" : "no";
      if (gaussian) {
        if (storedBool(p, "bayesFactor")) {
          out.bayes = "yes";
          out.bayesR = storedNumber(p, "bayesPriorScaleR") ?? Math.SQRT1_2;
          out.bayesPreset = bayesPresetForScale(out.bayesR);
        } else {
          out.bayes = "no";
        }
        const eqLower = storedNumber(p, "equivalenceLower");
        const eqUpper = storedNumber(p, "equivalenceUpper");
        if (eqLower !== undefined && eqUpper !== undefined) {
          out.tost = "yes";
          out.eqLower = eqLower;
          out.eqUpper = eqUpper;
          out.eqAlpha = storedNumber(p, "equivalenceAlpha") ?? 0.05;
          if (storedString(p, "equivalenceScale") === "standardized") out.eqScale = "standardized";
        } else {
          out.tost = "no";
        }
      }
      return out;
    }
    case "p-value-stack": {
      const method = storedString(p, "method") ?? "holm-sidak";
      return {
        ...setAnswers(p, "some"),
        method,
        ...(isFdrPValueMethod(method) ? { q: storedNumber(p, "q") ?? 5 } : { alpha: storedNumber(p, "alpha") ?? 0.05 }),
      };
    }
    case "shapiro-wilk":
      return {
        ...setAnswers(p, "some"),
        test: storedString(p, "test") ?? "shapiro-wilk",
        lognormal: storedBool(p, "lognormal") ? "yes" : "no",
      };
    case "one-sample-ks": {
      const distribution = storedString(p, "distribution") ?? "normal";
      const specified = storedString(p, "paramsFrom") === "specified";
      const out: Answers = {
        ...setAnswers(p, "some"),
        distribution,
        paramsFrom: specified ? "specified" : "estimated",
        tails: storedString(p, "tails") ?? "two-sided",
      };
      if (specified && distribution === "normal") {
        out.mean = storedNumber(p, "mean") ?? 0;
        out.sd = storedNumber(p, "sd") ?? 1;
      }
      if (specified && distribution === "lognormal") {
        out.meanlog = storedNumber(p, "meanlog") ?? 0;
        out.sdlog = storedNumber(p, "sdlog") ?? 1;
      }
      if (specified && distribution === "exponential") out.rate = storedNumber(p, "rate") ?? 1;
      if (specified && distribution === "uniform") {
        out.min = storedNumber(p, "min") ?? 0;
        out.max = storedNumber(p, "max") ?? 1;
      }
      return out;
    }
    case "frequency-distribution": {
      const binMode = storedString(p, "binMode") ?? "auto";
      const out: Answers = { ...setAnswers(p, "some"), binMode };
      if (binMode === "width") {
        out.binWidth = storedNumber(p, "binWidth") ?? 0;
        out.startAt = storedNumber(p, "startAt") ?? 0;
      }
      if (binMode === "count") {
        out.binCount = storedNumber(p, "binCount") ?? 0;
        out.startAt = storedNumber(p, "startAt") ?? 0;
      }
      return out;
    }
    case "transform-data": {
      const fn = storedString(p, "function") ?? "log10";
      return {
        ...setAnswers(p, "some"),
        function: fn,
        ...(isArithmeticTransform(fn as TransformFunction) ? { constant: storedNumber(p, "constant") ?? 1 } : {}),
      };
    }
    case "transform-concentrations":
      return {
        column: storedString(p, "column") ?? "",
        fromUnit: storedString(p, "fromUnit") ?? "M",
        toUnit: storedString(p, "toUnit") ?? "M",
      };
    case "bland-altman": {
      const sets = storedStrings(p, "sets") ?? [];
      return { first: sets[0] ?? "", second: sets[1] ?? "" };
    }
    case "icc":
    case "kappa":
      return { sets: storedStrings(p, "sets") ?? [] };
    case "meta-analysis":
      return {
        sets: storedStrings(p, "sets") ?? [],
        method: storedString(p, "method") ?? "reml",
      };
    case "nca-pk":
      return {
        dose: storedNumber(p, "dose") ?? 0,
        route: storedString(p, "route") ?? "extravascular",
        aucMethod: storedString(p, "aucMethod") ?? "linear-up-log-down",
      };
    case "drug-synergy":
      return {
        sets: storedStrings(p, "sets") ?? [],
        responseType: storedString(p, "responseType") ?? "inhibition",
      };
    case "roc-curve": {
      const out: Answers = {
        truth: storedString(p, "truth") ?? "",
        score: storedString(p, "score") ?? "",
      };
      const positive = p.positive;
      if (positive !== undefined) out.positive = String(positive);
      return out;
    }
    case "linear-regression": {
      const multiple = tableType === "multiple";
      const out: Answers = multiple
        ? { x: storedString(p, "x") ?? "", y: storedString(p, "y") ?? "" }
        : { ...fittedYsAnswers(p, table) };
      const compare = !multiple && storedBool(p, "compareSlopes");
      const fixedPoint = p.fixedPoint as { x?: unknown; y?: unknown } | undefined;
      if (fixedPoint && typeof fixedPoint.x === "number" && typeof fixedPoint.y === "number") {
        out.origin = "fixed";
        out.fixedX = fixedPoint.x;
        out.fixedY = fixedPoint.y;
      } else if (storedBool(p, "forceOrigin")) {
        out.origin = "yes";
      } else {
        out.origin = "no";
        if (!multiple) out.compare = compare ? "yes" : "no";
      }
      if (!compare) {
        if (!multiple) {
          out.weights = storedString(p, "weights") ?? "none";
          out.replicates = storedString(p, "replicates") ?? "each";
        }
        out.runsTest = storedBool(p, "runsTest") ? "yes" : "no";
        const ix = storedNumber(p, "interpolateX");
        const iy = storedNumber(p, "interpolateY");
        out.interpolate = ix !== undefined && iy !== undefined ? "both" : ix !== undefined ? "yAtX" : iy !== undefined ? "xAtY" : "none";
        if (ix !== undefined) out.interpolateX = ix;
        if (iy !== undefined) out.interpolateY = iy;
      }
      return out;
    }
    case "compare-slopes": {
      // Its finish stores `ys` always (never `y` — CompareSlopesParams has
      // no `y`), so the inverse is the stored `ys` as-is.
      const ys = storedStrings(p, "ys");
      return ys ? { ys } : {};
    }
    case "deming-regression":
      return { y: storedString(p, "y") ?? "", lambda: storedNumber(p, "lambda") ?? 1 };
    case "simple-logistic-regression": {
      const y = storedString(p, "y");
      const ciMethod = storedString(p, "ciMethod");
      return {
        ...(y === undefined ? {} : { y }),
        ...(ciMethod === "profile" ? { ciMethod } : {}),
      };
    }
    case "area-under-curve": {
      const out: Answers = {
        baseline: storedNumber(p, "baseline") ?? 0,
        peaksAboveBaselineOnly: storedBool(p, "peaksAboveBaselineOnly") ? "yes" : "no",
      };
      const ignore = storedNumber(p, "ignorePeaksBelow");
      if (ignore !== undefined && ignore > 0) out.ignorePeaksBelow = ignore;
      return out;
    }
    case "remove-baseline": {
      const columnMathOperation = storedString(p, "columnMathOperation");
      if (columnMathOperation) {
        return {
          mode: "column-math",
          columnMathA: storedString(p, "columnMathA") ?? "",
          columnMathB: storedString(p, "columnMathB") ?? "",
          columnMathOperation,
        };
      }
      const method = storedString(p, "baselineMethod") ?? "first-value";
      const out: Answers = {
        mode: "remove-baseline",
        ys: storedStrings(p, "ys") ?? [],
        baselineMethod: method,
      };
      if (method === "mean-first-n") out.firstN = storedNumber(p, "firstN") ?? 3;
      if (method === "mean-of-controls") out.controls = storedStrings(p, "controls") ?? [];
      if (method === "constant") out.constant = constantText(p, "constant", "constantHook");
      return out;
    }
    case "prune-rows": {
      const condition = storedString(p, "condition") ?? "empty";
      const out: Answers = { ys: storedStrings(p, "ys") ?? [], condition };
      if (condition === "below" || condition === "above") out.threshold = storedNumber(p, "threshold") ?? 0;
      if (condition === "outside") {
        out.low = storedNumber(p, "low") ?? 0;
        out.high = storedNumber(p, "high") ?? 100;
      }
      return out;
    }
    case "fraction-of-total":
      return {
        ys: storedStrings(p, "ys") ?? [],
        totalBy: storedString(p, "totalBy") ?? "column",
        format: storedString(p, "format") ?? "fraction",
        ci: storedString(p, "ci") ?? "none",
      };
    case "row-means-totals":
      return { ys: storedStrings(p, "ys") ?? [], rowScope: storedString(p, "rowScope") ?? "pooled" };
    case "normalize": {
      const method = storedString(p, "normalizeMethod") ?? "percent-of-largest";
      const out: Answers = { ys: storedStrings(p, "ys") ?? [], normalizeMethod: method };
      if (method !== "zero-to-hundred") out.scale = p.asPercent === false ? "fraction" : "percent";
      if (method === "percent-of-mean-controls") out.controls = storedStrings(p, "controls") ?? [];
      if (method === "percent-of-constant") out.constant = constantText(p, "constant", "constantHook");
      if (method === "zero-to-hundred") {
        out.zeroDef = storedString(p, "zeroDef") ?? "smallest";
        if (storedString(p, "zeroDef") === "constant") {
          out.zeroConstant = constantText(p, "zeroConstant", "zeroConstantHook");
        }
        out.hundredDef = storedString(p, "hundredDef") ?? "largest";
        if (storedString(p, "hundredDef") === "constant") {
          out.hundredConstant = constantText(p, "hundredConstant", "hundredConstantHook");
        }
      }
      return out;
    }
    case "spline-lowess": {
      const method = storedString(p, "method") ?? "lowess";
      const out: Answers = { y: storedString(p, "y") ?? "", method };
      if (method === "lowess") out.f = storedNumber(p, "f") ?? 2 / 3;
      else out.spar = p.spar === null || p.spar === undefined ? "" : String(p.spar);
      return out;
    }
    case "smooth-differentiate-integrate": {
      const operation = storedString(p, "operation") ?? "smooth";
      const smoothResults = storedBool(p, "smoothResults");
      const out: Answers = { ys: storedStrings(p, "ys") ?? [], operation };
      if (operation === "first-derivative" || operation === "second-derivative" || operation === "integral") {
        out.smoothResults = smoothResults ? "yes" : "no";
      }
      if (operation === "smooth" || smoothResults) {
        out.window = String(storedNumber(p, "window") ?? 9);
        out.order = String(storedNumber(p, "order") ?? 3);
      }
      if (operation === "integral") {
        out.baseline = storedNumber(p, "baseline") ?? 0;
        out.startValue = storedNumber(p, "startValue") ?? 0;
      }
      return out;
    }
    case "two-way-anova": {
      const out: Answers = { ...setAnswers(p, "some") };
      // Without replicates the wizard asks no design/post-hoc questions and
      // finish takes its defaults — the stored params are exactly those.
      if (!replicated(table)) return out;
      const design = storedString(p, "design") ?? "ordinary";
      out.design = design;
      if (design === "repeated-measures") out.sphericity = storedBool(p, "sphericity") ? "yes" : "no";
      const posthoc = storedString(p, "posthoc") ?? "none";
      out.posthoc = posthoc;
      if (design !== "nonparametric") {
        out.posthocTarget = storedString(p, "posthocTarget") ?? "groups";
        if (
          posthoc !== "none" &&
          posthoc !== "tukey" &&
          posthoc !== "games-howell" &&
          posthoc !== "dunnett" &&
          (out.posthocTarget === "groups" || out.posthocTarget === "rows")
        )
          out.posthocFamily = storedString(p, "posthocFamily") ?? "split";
        if (posthoc === "dunnett") {
          const control = storedString(p, "control");
          if (control) out.control = control;
        }
        if (posthoc === "fdr") {
          out.fdrMethod = storedString(p, "fdrMethod") ?? "bh";
          out.fdrQ = storedNumber(p, "fdrQ") ?? 5;
        }
      }
      return out;
    }
    case "three-way-anova": {
      const out: Answers = { ...setAnswers(p, "some") };
      const posthoc = storedString(p, "posthoc") ?? "none";
      out.posthoc = posthoc;
      if (posthoc !== "none") {
        out.posthocTerm = storedString(p, "posthocTerm") ?? "A";
        const scope = storedString(p, "posthocScope");
        if (scope) out.posthocScope = scope;
        if (posthoc === "dunnett") {
          const control = storedString(p, "control");
          if (control) out.control = control;
        }
        if (posthoc === "fdr") {
          out.fdrMethod = storedString(p, "fdrMethod") ?? "bh";
          out.fdrQ = storedNumber(p, "fdrQ") ?? 5;
        }
      }
      return out;
    }
    case "nested-t-test":
      return setAnswers(p, "two");
    case "nested-anova": {
      const posthoc = storedString(p, "posthoc") ?? "none";
      const out: Answers = { ...setAnswers(p, "some"), posthoc };
      if (posthoc !== "none" && posthoc !== "tukey") {
        out.comparisonScope = storedString(p, "comparisonScope") ?? "all";
        if (out.comparisonScope === "control") out.control = storedString(p, "control") ?? "";
        if (out.comparisonScope === "selected") {
          const pairs = storedStrings(p, "compared") ?? [];
          out.compared = pairLabels(storedStrings(p, "sets") ?? setNames(table))
            .filter(({ key, reverseKey }) => pairs.includes(key) || pairs.includes(reverseKey))
            .map(({ label }) => label);
        }
      }
      if (posthoc === "fdr") {
        out.fdrMethod = storedString(p, "fdrMethod") ?? "bky";
        out.fdrQ = storedNumber(p, "fdrQ") ?? 5;
      }
      return out;
    }
    case "multiple-t-tests": {
      const gaussian = storedBool(p, "gaussian");
      const correction = storedString(p, "correction") ?? "holm-sidak";
      const out: Answers = {
        ...setAnswers(p, "two"),
        paired: storedBool(p, "paired") ? "paired" : "unpaired",
        gaussian: gaussian ? "yes" : "no",
        ...(gaussian ? { pooled: storedBool(p, "pooledSd") ? "yes" : "no" } : {}),
        correction,
      };
      if (correction === "fdr" || correction === "fdr-bky" || correction === "fdr-by") {
        out.q = storedNumber(p, "q") ?? 5;
      }
      return out;
    }
    case "correlation-matrix":
      return { ...setAnswers(p, "some"), method: storedString(p, "method") ?? "pearson" };
    case "multiple-regression":
      return {
        dependent: storedString(p, "dependent") ?? "",
        predictors: storedStrings(p, "predictors") ?? [],
      };
    case "multifactor-anova": {
      const posthoc = storedString(p, "posthoc") ?? "none";
      const factors = storedStrings(p, "factors") ?? [];
      const out: Answers = {
        response: storedString(p, "response") ?? "",
        factors,
        posthoc,
      };
      if (posthoc !== "none") out.posthocTerm = storedString(p, "posthocTerm") ?? factors[0] ?? "";
      if (posthoc === "dunnett") out.control = storedString(p, "control") ?? "";
      if (posthoc === "fdr") {
        out.fdrMethod = storedString(p, "fdrMethod") ?? "bh";
        out.fdrQ = storedNumber(p, "fdrQ") ?? 5;
      }
      return out;
    }
    case "multiple-logistic-regression": {
      const ciMethod = storedString(p, "ciMethod");
      return {
        dependent: storedString(p, "dependent") ?? "",
        predictors: storedStrings(p, "predictors") ?? [],
        ...(ciMethod === "profile" ? { ciMethod } : {}),
      };
    }
    case "poisson-regression": {
      const ciMethod = storedString(p, "ciMethod");
      return {
        dependent: storedString(p, "dependent") ?? "",
        predictors: storedStrings(p, "predictors") ?? [],
        quasi: storedBool(p, "quasi") ? "yes" : "no",
        ...(ciMethod === "profile" ? { ciMethod } : {}),
      };
    }
    case "principal-component-analysis":
      return { scale: storedString(p, "scale") ?? "correlation", components: storedNumber(p, "components") ?? 0 };
    case "k-means":
      return { clusters: storedNumber(p, "clusters") ?? 2, standardise: p.standardise === false ? "no" : "yes", ...(storedBool(p, "determineClusters")
        ? {
            determineClusters: "yes",
            minClusters: storedNumber(p, "minClusters") ?? 2,
            maxClusters: storedNumber(p, "maxClusters") ?? 10,
          }
        : {}) };
    case "hierarchical-clustering":
      return {
        clusters: storedNumber(p, "clusters") ?? 2,
        linkage: storedString(p, "linkage") ?? "complete",
        distance: storedString(p, "distance") ?? "euclidean",
        standardise: p.standardise === false ? "no" : "yes",
      };
    case "cox-proportional-hazards":
      return {
        time: storedString(p, "time") ?? "",
        status: storedString(p, "status") ?? "",
        covariates: storedStrings(p, "covariates") ?? [],
        stratifyBy: storedString(p, "stratifyBy") ?? "none",
        ties: storedString(p, "ties") ?? "efron",
        // Saved analyses predate the interval choice: they keep Wald.
        interval: storedString(p, "interval") ?? "wald",
      };
    case "chi-square": {
      const out: Answers = { trendOrdered: storedBool(p, "trendOrdered") ? "yes" : "no" };
      const test = storedString(p, "test");
      if (test) out.test = test;
      return out;
    }
    case "chi-square-gof": {
      const mode = storedString(p, "expectedMode") ?? "equal";
      const out: Answers = { ...setAnswers(p, "one"), expectedMode: mode };
      if (mode === "counts" || mode === "percent") {
        const values = p.expectedValues;
        out.expectedValues = Array.isArray(values) ? values.join(", ") : "";
      }
      return out;
    }
    case "binomial-test":
      return { ...setAnswers(p, "one"), expectedProportion: storedNumber(p, "expectedProportion") ?? 0.5 };
    case "mcnemar":
      return { paired: "yes", continuityCorrection: p.continuityCorrection === false ? "no" : "yes" };
    case "outliers": {
      const out: Answers = { ...setAnswers(p, "some") };
      if (storedString(p, "method") === "grubbs") {
        out.method = "grubbs";
        out.alpha = storedNumber(p, "alpha") ?? 0.05;
        out.iterate = p.iterate === false ? "no" : "yes";
      } else {
        out.method = "rout";
        out.q = storedNumber(p, "q") ?? 1;
      }
      return out;
    }
    case "correlation": {
      const mode = storedString(p, "mode") ?? "x-vs-every-y";
      const out: Answers = { method: storedString(p, "method") ?? "pearson", mode };
      if (mode === "two-datasets") {
        const datasets = storedStrings(p, "datasets") ?? [];
        out.first = datasets[0] ?? "";
        out.second = datasets[1] ?? "";
      }
      return out;
    }
    case "interpolate":
      return {
        y: storedString(p, "y") ?? "",
        model: storedString(p, "model") ?? "sigmoidal-4pl-logx",
        ciMethod: storedString(p, "ciMethod") ?? "wald",
      };
    case "survival": {
      const out: Answers = {
        curveTest: storedString(p, "curveTest") ?? "logrank",
        correction: storedString(p, "correction") ?? "holm",
      };
      if (tableType === "multiple") {
        const time = storedString(p, "time");
        if (time) out.time = time;
        const status = storedString(p, "status");
        if (status) out.status = status;
        const groupBy = storedString(p, "groupBy");
        if (groupBy) out.groupBy = groupBy;
      }
      return out;
    }
    case "competing-risks": {
      // The inverse of the wizard's finish: restore groupBy only when
      // stored, so an ungrouped analysis reopens with no grouping
      // selected (the question's first option is now "None — all
      // subjects", which finish omits again).
      const out: Answers = {};
      const time = storedString(p, "time");
      if (time) out.time = time;
      const status = storedString(p, "status");
      if (status) out.status = status;
      const groupBy = storedString(p, "groupBy");
      if (groupBy) out.groupBy = groupBy;
      return out;
    }
    case "cox":
      return { reference: storedString(p, "reference") ?? "" };
    case "binding-saturation": {
      const out: Answers = { y: storedString(p, "y") ?? "", model: storedString(p, "model") ?? "one-site-total" };
      const y2 = storedString(p, "y2");
      if (y2) out.y2 = y2;
      return out;
    }
    case "binding-kinetics": {
      const model = storedString(p, "model") ?? "association-one-phase";
      const out: Answers = { y: storedString(p, "y") ?? "", model };
      if (model === "association-one-phase") {
        out.ligandConcentration = numberText(p, "ligandConcentration");
        out.koff = numberText(p, "koff");
      }
      if (model === "association-then-dissociation") {
        out.hotNM = numberText(p, "hotNM");
        out.time0 = numberText(p, "time0");
      }
      return out;
    }
    case "enzyme-inhibition": {
      const model = storedString(p, "model") ?? "mixed";
      const y = storedStrings(p, "y") ?? [];
      const out: Answers = { model, y };
      if (model !== "morrison") {
        const concs = p.inhibitorConcentrations as Record<string, unknown> | undefined;
        for (const name of y) {
          const v = concs?.[name];
          out[`I:${name}`] = typeof v === "number" ? String(v) : "";
        }
      } else {
        out.enzymeConcentration = numberText(p, "enzymeConcentration");
        out.substrateConcentration = numberText(p, "substrateConcentration");
        out.kmForMorrison = numberText(p, "kmForMorrison");
      }
      return out;
    }
    case "dose-response-special": {
      const model = storedString(p, "model") ?? "schild-slope-1";
      const ys = storedStrings(p, "ys") ?? [];
      const out: Answers = { model, ys, first: ys[0] ?? "" };
      if (model === "schild" || model === "schild-slope-1" || model === "ec50-shift") {
        const concs = p.antagonistConcentrations as Record<string, unknown> | undefined;
        for (const name of ys.slice(1)) {
          const v = concs?.[name];
          out[`B:${name}`] = typeof v === "number" ? String(v) : "";
        }
        out.bUnits = storedString(p, "bUnits") ?? "M";
      }
      if (model === "schild" || model === "schild-slope-1") {
        out.fixHillSlope = storedBool(p, "fixHillSlope") ? "yes" : "no";
      }
      return out;
    }
    default:
      return null;
  }
}
