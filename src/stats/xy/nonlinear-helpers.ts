// Shared nonlinear-regression model helpers, closed-form inverses, weighting, ROUT, and result formatting.
import type {
  AnalysisOutcome,
  AnalysisResult,
  Column,
  FitRow,
  InterpolatedRow,
  NonlinearConvergence,
  NonlinearModel,
  NonlinearRegressionParams,
  NonlinearWeightScheme,
  RegressionCoefficient,
  StatRow,
} from "../types";
import type { TableData } from "../../store/types";
import { describe, missingColumn, pRow, rVec } from "../column/base";
import { NONLINEAR_WEIGHT_SCHEMES } from "../types";
import { num } from "../../lib/format";
import { maxOf, minOf } from "../../lib/summary";
import { pointKeyOf } from "../../lib/columns";
import { type DataSet } from "../../lib/dataset";
import { evalNamedVector, type RVector } from "../webr";
import { describeXY, weightsOf, type Weights } from "./summaries";
import { rowName } from "../grouped/base";
import {
  ENZYME_MODELS,
  EXPONENTIAL_MODELS,
  CLASSIC_MODELS,
  NLS_CONTROL_TOL,
  derivedSources,
  canonicalizeSigmoidFit,
  fitSummaryStatements,
  residualRetry,
  MODEL_LABEL,
  modelSpec,
  startExpressionOf,
  type DerivedRow,
  type ModelSpec,
  type NlsControl,
} from "./nonlinear-fit";
// The overlay's closed-form evaluator, reused for a global fit's per-series
// R² (the fit and the overlay can never disagree). This closes an import
// cycle with fitted-curve.ts (it imports termLabel/positiveXOnly from here),
// which is safe: both sides only call across it inside function bodies,
// never at module top level.
import { evaluate as evaluateCurve } from "../../views/graphs/fitted-curve";
import { parseUserEquation, type ExprNode } from "./user-defined";

// Re-exported for upstream importers (wizards.ts, fitted-curve.ts): the labels
// live in nonlinear-fit.ts now; positiveXOnly matches upstream's helper.
export { MODEL_LABEL };
export const positiveXOnly = (model: NonlinearModel) =>
  // v2 item 23: a user equation has no X restriction, and its spec cannot be built
  // without the equation — never call modelSpec on it bare.
  model === "user-defined" ? false : modelSpec(model).positiveX === true;
export const logYOnly = (model: NonlinearModel) =>
  // The fit is on log(Y) (semilog-y-log, log-log-line,
  // exponential-growth-log): R's Sum of squares is on the log scale, so
  // the graph check below must compare log residuals, not raw ones.
  model === "user-defined" ? false : modelSpec(model).logY === true;
export const nonNegativeXOnly = (model: NonlinearModel) =>
  // The fit drops X < 0 points (pade-11, power-series, the LQ family):
  // the graph check must skip them too, or it compares the drawn curve
  // against R's Sum of squares over a different point set.
  model === "user-defined" ? false : modelSpec(model).nonNegativeX === true;
export const positiveYOnly = (model: NonlinearModel) =>
  // The fit drops Y <= 0 points (the log-Y models): same skip, and it
  // keeps Math.log(y) off non-positive values in the log-Y branch.
  model === "user-defined" ? false : modelSpec(model).positiveY === true;

/** A parameter as results name it (its name in the equations otherwise). */
const TERM_LABEL: Record<string, string> = { HillSlope: "Hill slope", S: "Asymmetry (S)" };
export const termLabel = (term: string) => TERM_LABEL[term] ?? term;

/** The label function for a fit's coefficients: built-in models rename
 *  parameters for display, but a user-defined fit's parameters keep their
 *  own names — renaming "HillSlope" to "Hill slope" would make the
 *  fitted-curve overlay (which looks coefficients up by the equation's
 *  parameter names) find nothing, and draw no curve. */
export const labelFor = (model: NonlinearModel): ((term: string) => string) =>
  model === "user-defined" ? (t: string) => t : termLabel;

// ── Plan 26: closed-form inverses ────────────────────────────────────────
// The per-model invertibility table + closed-form inverse functions, exported
// for plan 02's standard-curve-interpolation runner (the contract this plan
// defines — plan 02 does not exist yet). `invertModel` solves the fitted
// curve for X at a given Y from its coefficients (display terms, as results
// store them); `null` means the model has no closed-form inverse (quadratic,
// cubic, two-phase decay, plateau-decay, substrate inhibition — invert those
// numerically, e.g. with the R `uniroot` search the interpolation path
// already uses) or the Y is outside the curve's range. The CI of an
// interpolated X is plan 02's band inversion, not a delta method on the
// inverse — this module owns only the point estimate.
export type InvertMethod = "closed-form" | "numeric";
export const invertMethod = (model: NonlinearModel): InvertMethod =>
  model === "quadratic" ||
  model === "cubic" ||
  // Plan 29: the higher polynomials and the segmental line have no
  // closed-form inverse either (the breakpoint is profiled, not fitted
  // as a coefficient) — invert numerically.
  model === "quartic" ||
  model === "quintic" ||
  model === "segmental-linear" ||
  // 1.8 classic-curves completion (B6 §Lines, §Polynomial): the
  // horizontal line has no inverse at all, and the sixth-order /
  // centered polynomials have none in closed form.
  model === "horizontal-line" ||
  model === "sextic" ||
  model === "centered-first" ||
  model === "centered-second" ||
  model === "centered-third" ||
  model === "centered-fourth" ||
  model === "centered-fifth" ||
  model === "centered-sixth" ||
  // 1.8 classic-curves completion (B6 §Dose-response Special, §Classic,
  // §Growth, §Linear quadratic): two midpoints / no closed form — invert
  // numerically (uniroot on the fitted curve).
  model === "biphasic-logx" ||
  model === "biphasic-x" ||
  model === "bell-shaped-logx" ||
  model === "bell-shaped-x" ||
  model === "power-series" ||
  model === "beta-growth-decay" ||
  model === "lq-fraction-surviving" ||
  model === "lq-percent-surviving" ||
  model === "lq-fraction-dead" ||
  model === "lq-percent-dead" ||
  model === "lq-count-alive" ||
  model === "lq-count-dead" ||
  // v2 item 23: a user equation has no closed-form inverse — the interpolation path
  // inverts it numerically (uniroot on the fitted curve), as for the polynomials.
  model === "user-defined" ||
  model === "two-phase-decay" ||
  model === "three-phase-decay" ||
  model === "plateau-decay" ||
  model === "plateau-association" ||
  model === "two-phase-association" ||
  model === "substrate-inhibition" ||
  // Other classic curves (v2): the Gaussian and Lorentzian have two X
  // roots each (either side of the peak) and the sine wave infinitely many,
  // so no single closed-form inverse — invert numerically.
  model === "gaussian" ||
  model === "lorentzian" ||
  model === "sine-wave" ||
  // 1.8 classic-curves completion: the two-component / cumulative /
  // lognormal / damped / sinc shapes have no closed-form inverse either.
  model === "sum-of-two-gaussians" ||
  model === "lognormal" ||
  model === "cumulative-gaussian-percent" ||
  model === "cumulative-gaussian-fraction" ||
  model === "cumulative-gaussian-counts" ||
  model === "sum-of-two-lorentzians" ||
  model === "standard-sine-wave" ||
  model === "damped-sine-wave" ||
  model === "sinc"
    ? "numeric"
    : "closed-form";

/** The fitted curve's X at Y, from its coefficients (display terms) — the
 *  closed form where one exists, `null` otherwise. All forms assume the
 *  fitted coefficients; a Y outside the curve's range (between the
 *  asymptotes, below the plateau, above the maximum…) returns `null`. */
export function invertModel(
  model: NonlinearModel,
  coefficients: RegressionCoefficient[],
  y: number,
): number | null {
  const c = (term: string) => coefOf(coefficients, term);
  // The sigmoidal ratio (Top − Y)/(Y − Bottom), positive exactly when Y
  // lies strictly between the asymptotes.
  const ratio = () => {
    const bottom = c("Bottom");
    const top = c("Top");
    if (bottom == null || top == null || top === bottom) return null;
    const r = (top - y) / (y - bottom);
    return r > 0 ? r : null;
  };
  // A normalized curve's ratio (100 − Y)/Y — Bottom=0, Top=100 by
  // construction, so no Bottom/Top coefficients exist to read.
  const normRatio = () => {
    const r = (100 - y) / y;
    return r > 0 ? r : null;
  };
  switch (model) {
    case "line": {
      const b = c("Intercept");
      const s = c("Slope");
      if (b == null || s == null || s === 0) return null;
      return (y - b) / s;
    }
    case "line-through-origin": {
      // B6 §Lines #3: Y = Slope·X, so X = Y/Slope.
      const s = c("Slope");
      if (s == null || s === 0) return null;
      return y / s;
    }
    case "semilog-line": {
      const b = c("Intercept");
      const s = c("Slope");
      if (b == null || s == null || s === 0) return null;
      const x = Math.exp((y - b) / s);
      return x > 0 ? x : null;
    }
    case "semilog-y-log":
    case "exponential-growth-log": {
      // B6 §Lines #6 / §Growth #2: Y = exp(Intercept + Slope·X), so
      // X = (ln Y − Intercept)/Slope (Y must be > 0).
      const b = c("Intercept");
      const s = c("Slope");
      if (b == null || s == null || s === 0 || y <= 0) return null;
      return (Math.log(y) - b) / s;
    }
    case "log-log-line": {
      // B6 §Lines #7: Y = exp(Intercept)·X^Slope, so
      // X = exp((ln Y − Intercept)/Slope) (Y must be > 0).
      const b = c("Intercept");
      const s = c("Slope");
      if (b == null || s == null || s === 0 || y <= 0) return null;
      const x = Math.exp((Math.log(y) - b) / s);
      return x > 0 ? x : null;
    }
    case "sigmoidal-4pl-logx": {
      const r = ratio();
      const mid = c("LogEC50");
      const h = c("HillSlope");
      if (r == null || mid == null || h == null || h === 0) return null;
      return mid - Math.log10(r) / h;
    }
    case "sigmoidal-4pl-x": {
      const r = ratio();
      const ec50 = c("EC50");
      const h = c("HillSlope");
      if (r == null || ec50 == null || h == null || h === 0) return null;
      const x = ec50 / r ** (1 / h);
      return x > 0 ? x : null;
    }
    case "agonist-3pl-logx": {
      const r = ratio();
      const mid = c("LogEC50");
      if (r == null || mid == null) return null;
      return mid - Math.log10(r);
    }
    case "agonist-3pl-x": {
      // B6 Stim #5: Y=Bottom+(Top-Bottom)/(1+EC50/X), so X = EC50/r.
      const r = ratio();
      const ec50 = c("EC50");
      if (r == null || ec50 == null) return null;
      const x = ec50 / r;
      return x > 0 ? x : null;
    }
    case "inhibitor-3pl-logx": {
      const r = ratio();
      const mid = c("LogIC50");
      if (r == null || mid == null) return null;
      return mid + Math.log10(r);
    }
    case "inhibitor-3pl-x": {
      // B6 Inhib #5: Y=Bottom+(Top-Bottom)/(1+X/IC50), so X = IC50·r.
      const r = ratio();
      const ic50 = c("IC50");
      if (r == null || ic50 == null) return null;
      const x = ic50 * r;
      return x > 0 ? x : null;
    }
    case "agonist-3pl-normalized-logx": {
      // B6 Stim #3: Bottom=0, Top=100, so r = (100−Y)/Y and X = LogEC50 − log10(r).
      const r = normRatio();
      const mid = c("LogEC50");
      if (r == null || mid == null) return null;
      return mid - Math.log10(r);
    }
    case "agonist-4pl-normalized-logx": {
      // B6 Stim #4: X = LogEC50 − log10(r)/HillSlope.
      const r = normRatio();
      const mid = c("LogEC50");
      const h = c("HillSlope");
      if (r == null || mid == null || h == null || h === 0) return null;
      return mid - Math.log10(r) / h;
    }
    case "agonist-3pl-normalized-x": {
      // B6 Stim #7: X = EC50/r.
      const r = normRatio();
      const ec50 = c("EC50");
      if (r == null || ec50 == null) return null;
      const x = ec50 / r;
      return x > 0 ? x : null;
    }
    case "agonist-4pl-normalized-x": {
      // B6 Stim #8: X = EC50/r^(1/HillSlope).
      const r = normRatio();
      const ec50 = c("EC50");
      const h = c("HillSlope");
      if (r == null || ec50 == null || h == null || h === 0) return null;
      const x = ec50 / r ** (1 / h);
      return x > 0 ? x : null;
    }
    case "inhibitor-3pl-normalized-logx": {
      // B6 Inhib #3: X = LogIC50 + log10(r).
      const r = normRatio();
      const mid = c("LogIC50");
      if (r == null || mid == null) return null;
      return mid + Math.log10(r);
    }
    case "inhibitor-4pl-normalized-logx": {
      // B6 Inhib #4: X = LogIC50 + log10(r)/HillSlope.
      const r = normRatio();
      const mid = c("LogIC50");
      const h = c("HillSlope");
      if (r == null || mid == null || h == null || h === 0) return null;
      return mid + Math.log10(r) / h;
    }
    case "inhibitor-3pl-normalized-x": {
      // B6 Inhib #7: X = IC50·r.
      const r = normRatio();
      const ic50 = c("IC50");
      if (r == null || ic50 == null) return null;
      const x = ic50 * r;
      return x > 0 ? x : null;
    }
    case "inhibitor-4pl-normalized-x": {
      // B6 Inhib #8: X = IC50·r^(1/HillSlope).
      const r = normRatio();
      const ic50 = c("IC50");
      const h = c("HillSlope");
      if (r == null || ic50 == null || h == null || h === 0) return null;
      const x = ic50 * r ** (1 / h);
      return x > 0 ? x : null;
    }
    case "absolute-ic50-logx": {
      // B6 Special logx #11: the 4PL inverse (same as sigmoidal-4pl-logx).
      const r = ratio();
      const mid = c("LogEC50");
      const h = c("HillSlope");
      if (r == null || mid == null || h == null || h === 0) return null;
      return mid - Math.log10(r) / h;
    }
    case "absolute-ic50-x": {
      // B6 Special X #11: the 4PL inverse (same as sigmoidal-4pl-x).
      const r = ratio();
      const ec50 = c("EC50");
      const h = c("HillSlope");
      if (r == null || ec50 == null || h == null || h === 0) return null;
      const x = ec50 / r ** (1 / h);
      return x > 0 ? x : null;
    }
    case "pade-11": {
      // B6 Standard #10: Y=(A0+A1·X)/(1+B1·X), so X = (A0−Y)/(Y·B1−A1).
      const a0 = c("A0");
      const a1 = c("A1");
      const b1 = c("B1");
      if (a0 == null || a1 == null || b1 == null) return null;
      const denom = y * b1 - a1;
      if (denom === 0) return null;
      const x = (a0 - y) / denom;
      return x >= 0 ? x : null;
    }
    case "exponential-plateau": {
      // B6 Growth #3: Y=YM−(YM−Y0)·exp(−K·X), so
      // X = −ln((YM−Y)/(YM−Y0))/K.
      const y0 = c("Y0");
      const ym = c("YM");
      const k = c("K");
      if (y0 == null || ym == null || k == null || k === 0 || ym === y0) return null;
      const q = (ym - y) / (ym - y0);
      if (q <= 0) return null;
      return -Math.log(q) / k;
    }
    case "asymmetric-5pl-logx": {
      const r = ratio();
      const mid = c("LogEC50");
      const h = c("HillSlope");
      const s = c("S");
      if (r == null || mid == null || h == null || h === 0 || s == null || s === 0) return null;
      const u = (1 + r) ** (1 / s) - 1;
      if (u <= 0) return null;
      return mid + Math.log10(2 ** (1 / s) - 1) / h - Math.log10(u) / h;
    }
    case "asymmetric-5pl-x": {
      const r = ratio();
      const ec50 = c("EC50");
      const h = c("HillSlope");
      const s = c("S");
      if (r == null || ec50 == null || h == null || h === 0 || s == null || s === 0) return null;
      const u = (1 + r) ** (1 / s) - 1;
      if (u <= 0) return null;
      const x = (ec50 * (2 ** (1 / s) - 1) ** (1 / h)) / u ** (1 / h);
      return x > 0 ? x : null;
    }
    case "hyperbola": {
      const bmax = c("Bmax");
      const kd = c("Kd");
      if (bmax == null || kd == null || bmax === y) return null;
      const x = (y * kd) / (bmax - y);
      return x > 0 ? x : null;
    }
    case "one-phase-decay": {
      const y0 = c("Y0");
      const p = c("Plateau");
      const k = c("K");
      if (y0 == null || p == null || k == null || k === 0 || y0 === p) return null;
      const q = (y - p) / (y0 - p);
      if (q <= 0) return null;
      return -Math.log(q) / k;
    }
    case "one-phase-association": {
      const y0 = c("Y0");
      const p = c("Plateau");
      const k = c("K");
      if (y0 == null || p == null || k == null || k === 0 || p === y0) return null;
      const q = (y - y0) / (p - y0);
      if (q <= 0 || q >= 1) return null;
      return -Math.log(1 - q) / k;
    }
    case "boltzmann-sigmoid": {
      // Y = Bottom + (Top−Bottom)/(1+exp((V50−X)/Slope)):
      // X = V50 − Slope·ln((Top−Y)/(Y−Bottom)).
      const r = ratio();
      const v50 = c("V50");
      const slope = c("Slope");
      if (r == null || v50 == null || slope == null || slope === 0) return null;
      return v50 - slope * Math.log(r);
    }
    case "exponential-growth": {
      const y0 = c("Y0");
      const k = c("K");
      if (y0 == null || k == null || k === 0) return null;
      const q = y / y0;
      if (q <= 0) return null;
      return Math.log(q) / k;
    }
    case "logistic-growth": {
      const y0 = c("Y0");
      const ym = c("YM");
      const k = c("K");
      if (y0 == null || ym == null || k == null || k === 0 || ym === y0) return null;
      const q = (y0 * (ym / y - 1)) / (ym - y0);
      if (q <= 0) return null;
      return -Math.log(q) / k;
    }
    case "gompertz-growth": {
      const y0 = c("Y0");
      const ym = c("YM");
      const k = c("K");
      if (y0 == null || ym == null || k == null || k === 0 || y0 === ym) return null;
      const q = Math.log(y / ym) / Math.log(y0 / ym);
      if (q <= 0) return null;
      return -Math.log(q) / k;
    }
    case "michaelis-menten": {
      const vmax = c("Vmax");
      const km = c("Km");
      if (vmax == null || km == null || vmax === y) return null;
      const x = (y * km) / (vmax - y);
      return x > 0 ? x : null;
    }
    case "allosteric-sigmoidal": {
      const vmax = c("Vmax");
      const khalf = c("Khalf");
      const h = c("HillSlope");
      if (vmax == null || khalf == null || h == null || h === 0 || vmax === y) return null;
      const q = y / (vmax - y);
      if (q <= 0) return null;
      const x = khalf * q ** (1 / h);
      return x > 0 ? x : null;
    }
    default:
      return null;
  }
}

// ── Plan 26: comparing models ────────────────────────────────────────────
/** Nested model pairs (the simpler model is the complex one with parameters
 *  fixed): line ⊂ quadratic ⊂ cubic; the 3PLs ⊂ 4PL (HillSlope = ±1);
 *  4PL ⊂ 5PL (S = 1); 3PL ⊂ 5PL. The normalized 3PL/4PLs ⊂ the full
 *  4PL/5PL (Bottom = 0, Top = 100 fixed; HillSlope = ±1 for the 3PLs;
 *  S = 1 for the 5PLs), and Michaelis-Menten ⊂ allosteric sigmoidal
 *  (h = 1). Anything else (line vs hyperbola, 4PL vs hyperbola, cross
 *  x/logx pairs — different functions of X…) is not nested — the
 *  extra-sum-of-squares F test is invalid there, and only the AICc
 *  comparison is reported. */
const NESTED_PAIRS: [NonlinearModel, NonlinearModel][] = [
  ["line", "quadratic"],
  ["line", "cubic"],
  ["quadratic", "cubic"],
  // Plan 29: the polynomial ladder continues — each higher order is the
  // lower one with its top coefficients fixed at zero. The segmental
  // line is NOT nested with the line for an F test: at B2 = 0 the
  // breakpoint X0 is unidentified (the Davies problem), so the test's
  // degrees of freedom are undefined — AICc only.
  ["line", "quartic"],
  ["line", "quintic"],
  ["quadratic", "quartic"],
  ["quadratic", "quintic"],
  ["cubic", "quartic"],
  ["cubic", "quintic"],
  ["quartic", "quintic"],
  // Seq 201: the ladder continues to the 6th order polynomial.
  ["line", "sextic"],
  ["quadratic", "sextic"],
  ["cubic", "sextic"],
  ["quartic", "sextic"],
  ["quintic", "sextic"],
  ["agonist-3pl-logx", "sigmoidal-4pl-logx"],
  ["inhibitor-3pl-logx", "sigmoidal-4pl-logx"],
  ["sigmoidal-4pl-logx", "asymmetric-5pl-logx"],
  ["agonist-3pl-logx", "asymmetric-5pl-logx"],
  ["inhibitor-3pl-logx", "asymmetric-5pl-logx"],
  ["sigmoidal-4pl-x", "asymmetric-5pl-x"],
  // The −x 3PLs are the 4PL-x with HillSlope fixed (±1) and the 5PL-x
  // with HillSlope fixed (±1) and S = 1 — same nesting as their logx
  // twins above; without these the F test was withheld for −x pairs.
  ["agonist-3pl-x", "sigmoidal-4pl-x"],
  ["inhibitor-3pl-x", "sigmoidal-4pl-x"],
  ["agonist-3pl-x", "asymmetric-5pl-x"],
  ["inhibitor-3pl-x", "asymmetric-5pl-x"],
  // The normalized 3PLs are the normalized 4PLs with HillSlope fixed at
  // 1 — same nesting as their −x twins above; without these the F test
  // was withheld for normalized pairs. There is no normalized 5PL, so
  // no 5PL pairs belong here.
  ["agonist-3pl-normalized-x", "agonist-4pl-normalized-x"],
  ["inhibitor-3pl-normalized-x", "inhibitor-4pl-normalized-x"],
  ["agonist-3pl-normalized-logx", "agonist-4pl-normalized-logx"],
  ["inhibitor-3pl-normalized-logx", "inhibitor-4pl-normalized-logx"],
  // Sweep 76: the normalized 3PL/4PLs are nested in the FULL 4PL/5PLs
  // (Bottom = 0, Top = 100 fixed; HillSlope = ±1 for the 3PLs; S = 1 for
  // the 5PLs — at S = 1 the 5PL collapses to the 4PL). Same-curve family
  // only: cross x/logx pairs are different functions of X and are NOT
  // nested. There is no normalized 5PL, so no normalized-5PL pairs exist.
  // The inhibitor x-models use the (x/IC50) form with HillSlope > 0 while
  // FOUR_X uses (EC50/x) with HillSlope < 0 — the same curve, different
  // parameterisation; the F test fits each model separately, so the
  // parameter names need not match.
  ["agonist-3pl-normalized-logx", "sigmoidal-4pl-logx"],
  ["inhibitor-3pl-normalized-logx", "sigmoidal-4pl-logx"],
  ["agonist-4pl-normalized-logx", "sigmoidal-4pl-logx"],
  ["inhibitor-4pl-normalized-logx", "sigmoidal-4pl-logx"],
  ["agonist-3pl-normalized-x", "sigmoidal-4pl-x"],
  ["inhibitor-3pl-normalized-x", "sigmoidal-4pl-x"],
  ["agonist-4pl-normalized-x", "sigmoidal-4pl-x"],
  ["inhibitor-4pl-normalized-x", "sigmoidal-4pl-x"],
  ["agonist-3pl-normalized-logx", "asymmetric-5pl-logx"],
  ["inhibitor-3pl-normalized-logx", "asymmetric-5pl-logx"],
  ["agonist-4pl-normalized-logx", "asymmetric-5pl-logx"],
  ["inhibitor-4pl-normalized-logx", "asymmetric-5pl-logx"],
  ["agonist-3pl-normalized-x", "asymmetric-5pl-x"],
  ["inhibitor-3pl-normalized-x", "asymmetric-5pl-x"],
  ["agonist-4pl-normalized-x", "asymmetric-5pl-x"],
  ["inhibitor-4pl-normalized-x", "asymmetric-5pl-x"],
  // Sweep 76: Michaelis-Menten ⊂ allosteric sigmoidal at h = 1
  // (Vmax·x/(Km+x) vs Vmax·x^h/(Khalf^h+x^h); 2 vs 3 terms, dfn = 1).
  ["michaelis-menten", "allosteric-sigmoidal"],
];
export function nestedPair(
  a: NonlinearModel,
  b: NonlinearModel,
): { simpler: NonlinearModel; complex: NonlinearModel } | null {
  for (const [s, c] of NESTED_PAIRS) {
    if ((a === s && b === c) || (a === c && b === s)) return { simpler: s, complex: c };
  }
  return null;
}

/** AICc (the small-sample-corrected AIC) from a fit's residual sum of
 *  squares, point count and parameter count; `null` when n − k − 1 ≤ 0. */
export function aicc(ss: number, n: number, k: number): number | null {
  if (!Number.isFinite(ss) || n - k - 1 <= 0) return null;
  return n * Math.log(ss / n) + 2 * k + (2 * k * (k + 1)) / (n - k - 1);
}

// ── Plan 26: weighting ───────────────────────────────────────────────────
/** The display label of a weighting scheme (seq 200): 1/Y^K names its
 *  exponent (`1/Y^1.5`); the others are the fixed plan-26 labels. */
export function weightLabel(scheme: Exclude<NonlinearWeightScheme, "none">, exponent?: number): string {
  switch (scheme) {
    case "1/y":
      return "1/Y";
    case "1/y2":
      return "1/Y²";
    case "1/x":
      return "1/X";
    case "1/x2":
      return "1/X²";
    case "1/sd2":
      return "1/SD²";
    case "1/yk":
      return `1/Y^${exponent ?? "K"}`;
  }
}

/** The per-point weights for a scheme, from the fitted points. 1/SD² takes
 *  each fitted row's replicate SD — the SD across the table's Y columns on
 *  that row (so the table needs ≥ 2 Y columns, and every fitted row needs ≥
 *  2 values with a nonzero SD). 1/Y needs Y > 0; 1/X needs X > 0; 1/Y² and
 *  1/X² need Y ≠ 0 / X ≠ 0 (they are fine for negative values arithmetically
 *  but, as a variance model, assume scatter grows with |Y| / |X|). 1/Y^K
 *  (seq 200, Prism's general weighting) needs the exponent K > 0 and weights
 *  1/|Y|^K, so K = 2 is 1/Y² and K = 1 is 1/Y on positive Y. When fitting
 *  means, each weight is multiplied by the replicate count N behind the
 *  point (Prism's rule) — `first.ns`; the 1/SD² spread is then taken across
 *  the fitted set's own columns (`sdCols`), not the whole table. */
export function computeWeights(
  scheme: NonlinearWeightScheme,
  first: { xs: number[]; ys: number[]; rows: number[]; ns?: number[] },
  yCols: Column[],
  /** The exponent K for 1/Y^K (seq 200): required with scheme "1/yk". */
  exponent?: number,
  /** The columns the 1/SD² spread is taken across (seq 200): the fitted
   *  set's columns when fitting means, else the table's Y columns (the
   *  plan-26 behaviour — unchanged). */
  sdCols?: Column[],
): { weights?: number[] } | { error: string } {
  // Seq 200: an unknown scheme is refused here, before the switch — a
  // computeWeights that falls off the end returns undefined and the runner
  // crashes on `"error" in undefined` instead of refusing.
  if (!NONLINEAR_WEIGHT_SCHEMES.includes(scheme))
    return { error: "Choose a weighting scheme: none, 1/Y, 1/Y², 1/X, 1/X², 1/SD², or 1/Y^K." };
  let weights: number[] | undefined;
  switch (scheme) {
    case "none":
      return {};
    case "1/y":
      if (first.ys.some((y) => y <= 0))
        return { error: "Weighting by 1/Y needs all Y > 0 — some fitted Y are ≤ 0." };
      weights = first.ys.map((y) => 1 / y);
      break;
    case "1/y2":
      if (first.ys.some((y) => y === 0))
        return { error: "Weighting by 1/Y² needs Y ≠ 0 — some fitted Y are 0." };
      weights = first.ys.map((y) => 1 / (y * y));
      break;
    case "1/x":
      if (first.xs.some((x) => x <= 0))
        return { error: "Weighting by 1/X needs all X > 0 — some fitted X are ≤ 0." };
      weights = first.xs.map((x) => 1 / x);
      break;
    case "1/x2":
      if (first.xs.some((x) => x === 0))
        return { error: "Weighting by 1/X² needs X ≠ 0 — some fitted X are 0." };
      weights = first.xs.map((x) => 1 / (x * x));
      break;
    case "1/yk": {
      const k = exponent;
      if (k == null || !Number.isFinite(k) || k <= 0)
        return { error: "Weighting by 1/Y^K needs the exponent K (greater than 0)." };
      if (first.ys.some((y) => y === 0))
        return { error: "Weighting by 1/Y^K needs Y ≠ 0 — some fitted Y are 0." };
      // |Y|^K, so negative Y still gives a positive weight (the scatter
      // grows with |Y|); K = 2 is exactly 1/Y², K = 1 is exactly 1/Y.
      weights = first.ys.map((y) => 1 / Math.abs(y) ** k);
      break;
    }
    case "1/sd2": {
      const cols = sdCols ?? yCols;
      if (cols.length < 2)
        return { error: "Weighting by 1/SD² needs replicates — at least two Y data sets measuring the same thing." };
      weights = [];
      for (const r of first.rows) {
        const values = cols.map((c) => c.byRow[r]).filter((v): v is number => v != null);
        if (values.length < 2)
          return { error: "Weighting by 1/SD² needs at least two Y values on every fitted row — some rows have fewer." };
        const mean = values.reduce((s, v) => s + v, 0) / values.length;
        const sd = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / (values.length - 1));
        if (sd === 0) return { error: "Weighting by 1/SD² needs a nonzero replicate SD — some rows' replicates agree exactly." };
        weights.push(1 / (sd * sd));
      }
      break;
    }
  }
  // Prism multiplies each weighting factor by N when fitting means.
  const ns = first.ns;
  if (ns && ns.some((n) => n !== 1)) weights = weights!.map((w, i) => w * ns[i]);
  // L1: an extreme fitted value can overflow a weight to Infinity (1/Y at
  // Y = 1e-320) or underflow it to 0 (1/Y² at Y = 1e200) — spelled into R
  // that leaked as "object 'Infinity' not found". Refuse plainly instead.
  if (weights!.some((w) => !Number.isFinite(w) || w <= 0))
    return {
      error:
        "These weights overflow or underflow — a weight is infinite or zero, so a fitted value is too close to 0 (or too large) for this weighting. Fit without weighting, or check the extreme values.",
    };
  return { weights };
}

/** The nls convergence control a run's params ask for (seq 200), or
 *  undefined when the run takes the defaults (maxiter 200, medium) — so a
 *  default run's spec keeps byte-identical R. Callers validate first. */
export function nlsControlOf(params: NonlinearRegressionParams | undefined): NlsControl | undefined {
  const maxIterations = params?.maxIterations ?? 200;
  const convergence: NonlinearConvergence = params?.convergence ?? "medium";
  if (maxIterations === 200 && convergence === "medium") return undefined;
  return { maxiter: maxIterations, tol: NLS_CONTROL_TOL[convergence] };
}


//
// Plan 08 adds Prism's "Exponential" family (one/two-phase decay, plateau
// followed by decay, one-phase association, exponential growth) to the same
// runner: same result shape, plus a fitted equation and a note naming the
// data-driven starting values. A fitted K ≤ 0 leaves its half-life /
// doubling time null (see the derived expressions) and is noted, not hidden.
export const isExponential = (model: NonlinearModel) => EXPONENTIAL_MODELS.includes(model);
export const isEnzyme = (model: NonlinearModel) => ENZYME_MODELS.includes(model);
/** v2 item 23: the user types their own equation. */
export const isUserDefined = (model: NonlinearModel) => model === "user-defined";
/** Other classic curves (v2): Gaussian, Boltzmann sigmoid, Lorentzian,
 *  sine wave — same result shape as the exponential family (fitted
 *  equation + starting-values note). */
export const isClassic = (model: NonlinearModel) => CLASSIC_MODELS.includes(model);
/** Binding competition (plan 28): the one-site Fit logIC50 (inhibitor 3PL)
 *  and the two-site models, which the Fit-Ki toggle applies to. */
export const isTwoSiteCompetition = (model: NonlinearModel) =>
  model === "two-site-competition-logx" || model === "two-site-competition-x";
export const isCompetition = (model: NonlinearModel) =>
  model === "inhibitor-3pl-logx" || isTwoSiteCompetition(model) || model === "homologous-competition-logx";

/** A coefficient's estimate, looked up by its equation name ("HillSlope",
 *  "S") — results store the display name ("Hill slope", "Asymmetry (S)"),
 *  except a user-defined fit's parameters, which keep their own names. */
export const coefOf = (coefficients: RegressionCoefficient[], term: string) =>
  coefficients.find((c) => c.term === term)?.estimate ??
  coefficients.find((c) => c.term === termLabel(term))?.estimate ??
  null;

/** The fitted equation, from the fitted coefficients (4 significant figures,
 *  like the rest of Titer's display). Only the exponential models carry one —
 *  the older models keep their pinned result shape. */
export function equation(
  model: NonlinearModel,
  coefficients: RegressionCoefficient[],
  ligandConcentration?: number,
  customEquation?: string,
): string | undefined {
  const y0 = coefOf(coefficients, "Y0");
  const plateau = coefOf(coefficients, "Plateau");
  const k = coefOf(coefficients, "K");
  switch (model) {
    case "user-defined": {
      // The user's equation with the fitted values in place of the parameters.
      if (!customEquation) return undefined;
      const parsed = parseUserEquation(customEquation);
      if ("error" in parsed) return undefined;
      const values: Record<string, number> = {};
      for (const p of parsed.params) {
        const v = coefOf(coefficients, p);
        if (v == null) return undefined;
        values[p] = v;
      }
      const render = (node: ExprNode): string => {
        switch (node.kind) {
          case "num":
            return num(node.value);
          case "var":
            return node.name.toLowerCase() === "x" ? "X" : num(values[node.name]!);
          case "const":
            return "π";
          case "neg":
            return `(-${render(node.arg)})`;
          case "bin":
            return `(${render(node.left)} ${node.op === "*" ? "·" : node.op} ${render(node.right)})`;
          case "call":
            return `${node.fn}(${render(node.arg)})`;
        }
      };
      return `Y = ${render(parsed.ast)}`;
    }
    case "one-phase-decay":
      if (y0 == null || plateau == null || k == null) return undefined;
      return `Y = (${num(y0)} − ${num(plateau)})·exp(−${num(k)}·X) + ${num(plateau)}`;
    case "two-phase-decay": {
      const span1 = coefOf(coefficients, "Span1");
      const k1 = coefOf(coefficients, "K1");
      const span2 = coefOf(coefficients, "Span2");
      const k2 = coefOf(coefficients, "K2");
      if (plateau == null || span1 == null || k1 == null || span2 == null || k2 == null) return undefined;
      return `Y = ${num(plateau)} + ${num(span1)}·exp(−${num(k1)}·X) + ${num(span2)}·exp(−${num(k2)}·X)`;
    }
    case "three-phase-decay": {
      const span1 = coefOf(coefficients, "Span1");
      const k1 = coefOf(coefficients, "K1");
      const span2 = coefOf(coefficients, "Span2");
      const k2 = coefOf(coefficients, "K2");
      const span3 = coefOf(coefficients, "Span3");
      const k3 = coefOf(coefficients, "K3");
      if (plateau == null || span1 == null || k1 == null || span2 == null || k2 == null || span3 == null || k3 == null)
        return undefined;
      return `Y = ${num(plateau)} + ${num(span1)}·exp(−${num(k1)}·X) + ${num(span2)}·exp(−${num(k2)}·X) + ${num(span3)}·exp(−${num(k3)}·X)`;
    }
    case "plateau-decay": {
      const x0 = coefOf(coefficients, "X0");
      if (x0 == null || y0 == null || plateau == null || k == null) return undefined;
      return `Y = ${num(y0)} for X < ${num(x0)}; Y = ${num(plateau)} + (${num(y0)} − ${num(plateau)})·exp(−${num(k)}·(X − ${num(x0)})) for X ≥ ${num(x0)}`;
    }
    case "one-phase-association":
      if (y0 == null || plateau == null || k == null) return undefined;
      return `Y = ${num(y0)} + (${num(plateau)} − ${num(y0)})·(1 − exp(−${num(k)}·X))`;
    case "two-phase-association": {
      const span1 = coefOf(coefficients, "Span1");
      const k1 = coefOf(coefficients, "K1");
      const span2 = coefOf(coefficients, "Span2");
      const k2 = coefOf(coefficients, "K2");
      if (y0 == null || span1 == null || k1 == null || span2 == null || k2 == null) return undefined;
      return `Y = ${num(y0)} + ${num(span1)}·(1 − exp(−${num(k1)}·X)) + ${num(span2)}·(1 − exp(−${num(k2)}·X))`;
    }
    case "plateau-association": {
      const x0 = coefOf(coefficients, "X0");
      if (x0 == null || y0 == null || plateau == null || k == null) return undefined;
      return `Y = ${num(y0)} for X < ${num(x0)}; Y = ${num(y0)} + (${num(plateau)} − ${num(y0)})·(1 − exp(−${num(k)}·(X − ${num(x0)}))) for X ≥ ${num(x0)}`;
    }
    case "exponential-growth":
      if (y0 == null || k == null) return undefined;
      return `Y = ${num(y0)}·exp(${num(k)}·X)`;
    case "logistic-growth": {
      const ym = coefOf(coefficients, "YM");
      if (y0 == null || ym == null || k == null) return undefined;
      return `Y = ${num(ym)}·${num(y0)}/((${num(ym)} − ${num(y0)})·exp(−${num(k)}·X) + ${num(y0)})`;
    }
    case "gompertz-growth": {
      const ym = coefOf(coefficients, "YM");
      if (y0 == null || ym == null || k == null) return undefined;
      return `Y = ${num(ym)}·(${num(y0)}/${num(ym)})^exp(−${num(k)}·X)`;
    }
    case "gaussian": {
      const amp = coefOf(coefficients, "Amplitude");
      const mean = coefOf(coefficients, "Mean");
      const sd = coefOf(coefficients, "SD");
      if (amp == null || mean == null || sd == null) return undefined;
      return `Y = ${num(amp)}·exp(−0.5·((X − ${num(mean)})/${num(sd)})²)`;
    }
    case "boltzmann-sigmoid": {
      const bottom = coefOf(coefficients, "Bottom");
      const top = coefOf(coefficients, "Top");
      const v50 = coefOf(coefficients, "V50");
      const slope = coefOf(coefficients, "Slope");
      if (bottom == null || top == null || v50 == null || slope == null) return undefined;
      return `Y = ${num(bottom)} + (${num(top)} − ${num(bottom)})/(1 + exp((${num(v50)} − X)/${num(slope)}))`;
    }
    case "lorentzian": {
      const amp = coefOf(coefficients, "Amplitude");
      const center = coefOf(coefficients, "Center");
      const width = coefOf(coefficients, "Width");
      if (amp == null || center == null || width == null) return undefined;
      return `Y = ${num(amp)}/(1 + ((X − ${num(center)})/${num(width)})²)`;
    }
    case "sine-wave": {
      const amp = coefOf(coefficients, "Amplitude");
      const wl = coefOf(coefficients, "Wavelength");
      const phase = coefOf(coefficients, "PhaseShift");
      const base = coefOf(coefficients, "Baseline");
      if (amp == null || wl == null || phase == null || base == null) return undefined;
      return `Y = ${num(amp)}·sin((2π·X/${num(wl)}) + ${num(phase)}) + ${num(base)}`;
    }
    case "sum-of-two-gaussians": {
      const amp1 = coefOf(coefficients, "Amplitude1");
      const mean1 = coefOf(coefficients, "Mean1");
      const sd1 = coefOf(coefficients, "SD1");
      const amp2 = coefOf(coefficients, "Amplitude2");
      const mean2 = coefOf(coefficients, "Mean2");
      const sd2 = coefOf(coefficients, "SD2");
      if (amp1 == null || mean1 == null || sd1 == null || amp2 == null || mean2 == null || sd2 == null)
        return undefined;
      return `Y = ${num(amp1)}·exp(−0.5·((X − ${num(mean1)})/${num(sd1)})²) + ${num(amp2)}·exp(−0.5·((X − ${num(mean2)})/${num(sd2)})²)`;
    }
    case "lognormal": {
      const a = coefOf(coefficients, "A");
      const gm = coefOf(coefficients, "GeoMean");
      const gsd = coefOf(coefficients, "GeoSD");
      if (a == null || gm == null || gsd == null) return undefined;
      return `Y = (${num(a)}/X)·exp(−0.5·(ln(X/${num(gm)})/ln(${num(gsd)}))²)`;
    }
    case "cumulative-gaussian-percent": {
      const mean = coefOf(coefficients, "Mean");
      const sd = coefOf(coefficients, "SD");
      if (mean == null || sd == null) return undefined;
      return `Y = 100·Φ((X − ${num(mean)})/${num(sd)})`;
    }
    case "cumulative-gaussian-fraction": {
      const mean = coefOf(coefficients, "Mean");
      const sd = coefOf(coefficients, "SD");
      if (mean == null || sd == null) return undefined;
      return `Y = Φ((X − ${num(mean)})/${num(sd)})`;
    }
    case "cumulative-gaussian-counts": {
      const mean = coefOf(coefficients, "Mean");
      const sd = coefOf(coefficients, "SD");
      const total = coefOf(coefficients, "Total");
      if (mean == null || sd == null || total == null) return undefined;
      return `Y = ${num(total)}·Φ((X − ${num(mean)})/${num(sd)})`;
    }
    case "sum-of-two-lorentzians": {
      const amp1 = coefOf(coefficients, "Amplitude1");
      const c1 = coefOf(coefficients, "Center1");
      const w1 = coefOf(coefficients, "Width1");
      const amp2 = coefOf(coefficients, "Amplitude2");
      const c2 = coefOf(coefficients, "Center2");
      const w2 = coefOf(coefficients, "Width2");
      if (amp1 == null || c1 == null || w1 == null || amp2 == null || c2 == null || w2 == null)
        return undefined;
      return `Y = ${num(amp1)}/(1 + ((X − ${num(c1)})/${num(w1)})²) + ${num(amp2)}/(1 + ((X − ${num(c2)})/${num(w2)})²)`;
    }
    case "standard-sine-wave": {
      const amp = coefOf(coefficients, "Amplitude");
      const wl = coefOf(coefficients, "Wavelength");
      const phase = coefOf(coefficients, "PhaseShift");
      if (amp == null || wl == null || phase == null) return undefined;
      return `Y = ${num(amp)}·sin((2π·X/${num(wl)}) + ${num(phase)})`;
    }
    case "damped-sine-wave": {
      const amp = coefOf(coefficients, "Amplitude");
      const wl = coefOf(coefficients, "Wavelength");
      const phase = coefOf(coefficients, "PhaseShift");
      const kk = coefOf(coefficients, "K");
      if (amp == null || wl == null || phase == null || kk == null) return undefined;
      return `Y = ${num(amp)}·exp(−${num(kk)}·X)·sin((2π·X/${num(wl)}) + ${num(phase)})`;
    }
    case "sinc": {
      const amp = coefOf(coefficients, "Amplitude");
      const wl = coefOf(coefficients, "Wavelength");
      if (amp == null || wl == null) return undefined;
      return `Y = ${num(amp)}·sin(2π·X/${num(wl)})/(2π·X/${num(wl)})`;
    }
    case "michaelis-menten": {
      const vmax = coefOf(coefficients, "Vmax");
      const km = coefOf(coefficients, "Km");
      if (vmax == null || km == null) return undefined;
      return `Y = ${num(vmax)}·X / (${num(km)} + X)`;
    }
    case "allosteric-sigmoidal": {
      const vmax = coefOf(coefficients, "Vmax");
      const khalf = coefOf(coefficients, "Khalf");
      const h = coefOf(coefficients, "HillSlope");
      if (vmax == null || khalf == null || h == null) return undefined;
      return `Y = ${num(vmax)}·X^${num(h)} / (${num(khalf)}^${num(h)} + X^${num(h)})`;
    }
    case "substrate-inhibition": {
      const vmax = coefOf(coefficients, "Vmax");
      const km = coefOf(coefficients, "Km");
      const ki = coefOf(coefficients, "Ki");
      if (vmax == null || km == null || ki == null) return undefined;
      return `Y = ${num(vmax)}·X / (${num(km)} + X + X²/${num(ki)})`;
    }
    // Binding competition (plan 28).
    case "two-site-competition-logx": {
      const bottom = coefOf(coefficients, "Bottom");
      const top = coefOf(coefficients, "Top");
      const lo1 = coefOf(coefficients, "LogIC50Hi");
      const lo2 = coefOf(coefficients, "LogIC50Lo");
      const frac = coefOf(coefficients, "FractionHi");
      if (bottom == null || top == null || lo1 == null || lo2 == null || frac == null) return undefined;
      // A negative LogIC50 would render as "X − -2"; fold the sign in.
      const sub = (v: number) => (v < 0 ? `X + ${num(-v)}` : `X − ${num(v)}`);
      return (
        `Y = ${num(bottom)} + (${num(top)} − ${num(bottom)})·(${num(frac)}/(1 + 10^(${sub(lo1)})) + ` +
        `${num(1 - frac)}/(1 + 10^(${sub(lo2)})))`
      );
    }
    case "two-site-competition-x": {
      const bottom = coefOf(coefficients, "Bottom");
      const top = coefOf(coefficients, "Top");
      const ic1 = coefOf(coefficients, "IC50Hi");
      const ic2 = coefOf(coefficients, "IC50Lo");
      const frac = coefOf(coefficients, "FractionHi");
      if (bottom == null || top == null || ic1 == null || ic2 == null || frac == null) return undefined;
      return (
        `Y = ${num(bottom)} + (${num(top)} − ${num(bottom)})·(${num(frac)}/(1 + X/${num(ic1)}) + ` +
        `${num(1 - frac)}/(1 + X/${num(ic2)}))`
      );
    }
    case "homologous-competition-logx": {
      const bmax = coefOf(coefficients, "Bmax");
      const logKd = coefOf(coefficients, "LogKd");
      const bottom = coefOf(coefficients, "Bottom");
      if (bmax == null || logKd == null || bottom == null || ligandConcentration == null) return undefined;
      return `Y = ${num(bmax)}·${num(ligandConcentration)}/(${num(ligandConcentration)} + 10^X + 10^${num(logKd)}) + ${num(bottom)}`;
    }
    default:
      return undefined;
  }
}

/** The sine-family Wavelength start: the mean-crossing count of the
 *  demeaned data (each crossing half a cycle), so Wavelength ≈
 *  2·range/crossings — the same count the R starts use. */
function sineWavelength(xs: number[], ys: number[]): number {
  const meanY = ys.reduce((s, v) => s + v, 0) / ys.length;
  const signs = ys.map((v) => Math.sign(v - meanY));
  let crossings = 0;
  for (let i = 1; i < signs.length; i++) if (signs[i] !== signs[i - 1]) crossings++;
  return (2 * (maxOf(xs) - minOf(xs))) / Math.max(1, crossings);
}

/** The data-driven starting values the R fit used, in the same terms as
 *  modelSpec's `start` list — recomputed here from the fitted points, so the
 *  note always names what nls() actually started from. */
export function startingValues(
  model: NonlinearModel,
  xs: number[],
  ys: number[],
  ligandConcentration?: number,
  customParameters?: Record<string, number>,
): string {
  const minY = minOf(ys);
  const maxY = maxOf(ys);
  const yAtMinX = ys[xs.indexOf(minOf(xs))];
  const median = (v: number[]) => {
    const s = [...v].sort((a, b) => a - b);
    return s.length % 2 === 1 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  };
  switch (model) {
    case "user-defined":
      if (!customParameters) return "";
      return `Starting values: ${Object.entries(customParameters)
        .map(([p, v]) => `${p} = ${num(v)}`)
        .join(", ")}.`;
    case "one-phase-decay":
      return `Starting values: Y0 = ${num(yAtMinX)}, Plateau = ${num(minY)}, K = 0.5.`;
    case "two-phase-decay":
      return `Starting values: Plateau = ${num(minY)}, Span1 = ${num(0.6 * (maxY - minY))}, K1 = 1, Span2 = ${num(0.4 * (maxY - minY))}, K2 = 0.1.`;
    case "three-phase-decay":
      return `Starting values: Plateau = ${num(minY)}, Span1 = ${num(0.5 * (maxY - minY))}, K1 = 1, Span2 = ${num(0.3 * (maxY - minY))}, K2 = 0.1, Span3 = ${num(0.2 * (maxY - minY))}, K3 = 0.01.`;
    case "plateau-decay": {
      const x0 = median(xs);
      const below = ys.filter((_, i) => xs[i] < x0);
      const y0 = below.reduce((s, v) => s + v, 0) / below.length;
      return `Starting values: X0 = ${num(x0)}, Y0 = ${num(y0)}, Plateau = ${num(minY)}, K = 0.5.`;
    }
    case "one-phase-association":
      return `Starting values: Y0 = ${num(yAtMinX)}, Plateau = ${num(maxY)}, K = 0.5.`;
    case "two-phase-association":
      return `Starting values: Y0 = ${num(yAtMinX)}, Span1 = ${num(0.6 * (maxY - minY))}, K1 = 1, Span2 = ${num(0.4 * (maxY - minY))}, K2 = 0.1.`;
    case "plateau-association": {
      const x0 = median(xs);
      const below = ys.filter((_, i) => xs[i] < x0);
      const y0 = below.reduce((s, v) => s + v, 0) / below.length;
      return `Starting values: X0 = ${num(x0)}, Y0 = ${num(y0)}, Plateau = ${num(maxY)}, K = 0.5.`;
    }
    case "exponential-growth":
      return `Starting values: Y0 = ${num(yAtMinX)}, K = 0.1.`;
    case "gaussian": {
      const xAtMaxY = xs[ys.indexOf(maxY)];
      return `Starting values: Amplitude = ${num(maxY)}, Mean = ${num(xAtMaxY)}, SD = ${num((maxOf(xs) - minOf(xs)) / 4)}.`;
    }
    case "boltzmann-sigmoid":
      return `Starting values: Bottom = ${num(minY)}, Top = ${num(maxY)}, V50 = ${num(median(xs))}, Slope = ${num((maxOf(xs) - minOf(xs)) / 4)}.`;
    case "lorentzian": {
      const xAtMaxY = xs[ys.indexOf(maxY)];
      return `Starting values: Amplitude = ${num(maxY)}, Center = ${num(xAtMaxY)}, Width = ${num((maxOf(xs) - minOf(xs)) / 4)}.`;
    }
    case "sine-wave": {
      // The R start counts the mean-crossings of the demeaned data (each
      // crossing half a cycle) — same count here, so the note names what
      // nls() actually started from.
      const meanY = ys.reduce((s, v) => s + v, 0) / ys.length;
      const signs = ys.map((v) => Math.sign(v - meanY));
      let crossings = 0;
      for (let i = 1; i < signs.length; i++) if (signs[i] !== signs[i - 1]) crossings++;
      const wl = (2 * (maxOf(xs) - minOf(xs))) / Math.max(1, crossings);
      return `Starting values: Amplitude = ${num((maxY - minY) / 2)}, Wavelength = ${num(wl)}, PhaseShift = 0, Baseline = ${num(meanY)}.`;
    }
    case "sum-of-two-gaussians": {
      const xAtMaxY = xs[ys.indexOf(maxY)];
      return `Starting values: Amplitude1 = ${num(maxY)}, Mean1 = ${num(xAtMaxY)}, SD1 = ${num((maxOf(xs) - minOf(xs)) / 6)}, Amplitude2 = ${num(maxY / 2)}, Mean2 = ${num(median(xs))}, SD2 = ${num((maxOf(xs) - minOf(xs)) / 6)}.`;
    }
    case "lognormal": {
      const xAtMaxY = xs[ys.indexOf(maxY)];
      return `Starting values: A = ${num(maxY * xAtMaxY)}, GeoMean = ${num(xAtMaxY)}, GeoSD = 2.`;
    }
    case "cumulative-gaussian-percent":
    case "cumulative-gaussian-fraction":
      return `Starting values: Mean = ${num(median(xs))}, SD = ${num((maxOf(xs) - minOf(xs)) / 4)}.`;
    case "cumulative-gaussian-counts":
      return `Starting values: Mean = ${num(median(xs))}, SD = ${num((maxOf(xs) - minOf(xs)) / 4)}, Total = ${num(maxY)}.`;
    case "sum-of-two-lorentzians": {
      const xAtMaxY = xs[ys.indexOf(maxY)];
      return `Starting values: Amplitude1 = ${num(maxY)}, Center1 = ${num(xAtMaxY)}, Width1 = ${num((maxOf(xs) - minOf(xs)) / 6)}, Amplitude2 = ${num(maxY / 2)}, Center2 = ${num(median(xs))}, Width2 = ${num((maxOf(xs) - minOf(xs)) / 6)}.`;
    }
    case "standard-sine-wave": {
      const wl = sineWavelength(xs, ys);
      return `Starting values: Amplitude = ${num((maxY - minY) / 2)}, Wavelength = ${num(wl)}, PhaseShift = 0.`;
    }
    case "damped-sine-wave": {
      const wl = sineWavelength(xs, ys);
      return `Starting values: Amplitude = ${num((maxY - minY) / 2)}, Wavelength = ${num(wl)}, PhaseShift = 0, K = 0.1.`;
    }
    case "sinc": {
      // The R start counts the sign changes of the raw Y (see modelSpec) —
      // the demeaned count collapses on a sinc, whose mean sits above most
      // of its lobes.
      const signs = ys.map((v) => Math.sign(v));
      let changes = 0;
      for (let i = 1; i < signs.length; i++) if (signs[i] !== signs[i - 1]) changes++;
      const wl = (2 * (maxOf(xs) - minOf(xs))) / Math.max(1, changes);
      return `Starting values: Amplitude = ${num(maxY)}, Wavelength = ${num(wl)}.`;
    }
    case "michaelis-menten":
      return `Starting values: Vmax = ${num(maxY * 1.1)}, Km = ${num(median(xs.filter((x) => x > 0)))}.`;
    case "allosteric-sigmoidal":
      return `Starting values: Vmax = ${num(maxY * 1.1)}, Khalf = ${num(median(xs.filter((x) => x > 0)))}, Hill slope = 1.`;
    case "substrate-inhibition":
      return `Starting values: Vmax = ${num(maxY * 1.5)}, Km = ${num(median(xs.filter((x) => x > 0)))}, Ki = ${num(maxOf(xs))}.`;
    // Binding competition (plan 28): the two-site starts are the half-medians
    // (high-affinity from the low-concentration half, low-affinity from the
    // high half, fraction 0.5); the homologous Bmax start rescales the span
    // by ([L] + Kd₀)/[L], since Bmax is the binding at infinite [L].
    case "two-site-competition-logx": {
      const mid = median(xs);
      return (
        `Starting values: Bottom = ${num(minY)}, Top = ${num(maxY)}, ` +
        `LogIC50 (high affinity) = ${num(median(xs.filter((x) => x <= mid)))}, ` +
        `LogIC50 (low affinity) = ${num(median(xs.filter((x) => x > mid)))}, Fraction (high affinity) = 0.5.`
      );
    }
    case "two-site-competition-x": {
      const mid = median(xs);
      // The R start is the geometric mean of each half (see modelSpec) —
      // concentrations are log-spaced in practice, so the geometric mean is
      // the half's centre on the scale the curve lives on.
      const geo = (v: number[]) => 10 ** (v.reduce((s, x) => s + Math.log10(x), 0) / v.length);
      return (
        `Starting values: Bottom = ${num(minY)}, Top = ${num(maxY)}, ` +
        `IC50 (high affinity) = ${num(geo(xs.filter((x) => x <= mid)))}, ` +
        `IC50 (low affinity) = ${num(geo(xs.filter((x) => x > mid)))}, Fraction (high affinity) = 0.5.`
      );
    }
    case "homologous-competition-logx": {
      if (ligandConcentration == null) return "";
      const logKd = median(xs);
      const bmax = ((maxY - minY) * (ligandConcentration + 10 ** logKd)) / ligandConcentration;
      return `Starting values: Bmax = ${num(bmax)}, LogKd = ${num(logKd)}, Bottom = ${num(minY)}.`;
    }
    default:
      return "";
  }
}

/** Warnings the fit itself cannot express: a fitted K ≤ 0 makes its
 *  half-life / doubling time undefined (the derived row is null), and
 *  K1 ≈ K2 leaves a two-phase fit unidentifiable. Enzyme models (plan 09):
 *  a fitted Km/Ki ≤ 0 or Hill slope ≤ 0 is reported, not hidden (Vmax/Km
 *  is null when Km ≤ 0), and a substrate range that does not bracket Km /
 *  Khalf warns that the constant is imprecisely estimated. `xs` is the
 *  fitted X values (the bracketing check needs them). */
export function fitWarnings(model: NonlinearModel, coefficients: RegressionCoefficient[], xs?: number[]): string[] {
  const out: string[] = [];
  const k = coefOf(coefficients, "K");
  if (model === "one-phase-decay" || model === "plateau-decay" || model === "one-phase-association") {
    if (k != null && k <= 0) out.push("Fitted K ≤ 0 — half-life not defined.");
  }
  if (model === "exponential-growth" && k != null && k <= 0) out.push("Fitted K ≤ 0 — doubling time not defined.");
  if (model === "two-phase-decay") {
    const k1 = coefOf(coefficients, "K1");
    const k2 = coefOf(coefficients, "K2");
    if (k1 != null && k1 <= 0) out.push("Fitted K1 ≤ 0 — half-life (fast) not defined.");
    if (k2 != null && k2 <= 0) out.push("Fitted K2 ≤ 0 — half-life (slow) not defined.");
    if (k1 != null && k2 != null && Math.abs(k1 - k2) / Math.max(Math.abs(k1), Math.abs(k2), 1e-12) < 0.01)
      out.push("K1 ≈ K2 — the two phases are nearly identical, so the separate phase parameters are poorly identified.");
  }
  if (isEnzyme(model)) {
    const km = coefOf(coefficients, "Km");
    const ki = coefOf(coefficients, "Ki");
    const vmax = coefOf(coefficients, "Vmax");
    if (km != null && km <= 0)
      out.push("Fitted Km ≤ 0 — the data do not constrain Km; check the concentration range.");
    if (ki != null && ki <= 0)
      out.push("Fitted Ki ≤ 0 — the data do not constrain Ki; check the concentration range.");
    if (model === "michaelis-menten" && km != null && km <= 0 && vmax != null)
      out.push("Vmax/Km is not defined when Km ≤ 0.");
    if (model === "allosteric-sigmoidal") {
      const h = coefOf(coefficients, "HillSlope");
      const khalf = coefOf(coefficients, "Khalf");
      if (h != null && h <= 0)
        out.push("Fitted Hill slope ≤ 0 — the curve decreases, which contradicts the allosteric model.");
      if (xs && khalf != null && khalf > 0) {
        const positive = xs.filter((x) => x > 0);
        if (maxOf(xs) < khalf || minOf(positive) > khalf)
          out.push("The substrate range does not bracket Khalf — Khalf is imprecisely estimated.");
      }
    } else if (xs && km != null && km > 0) {
      const positive = xs.filter((x) => x > 0);
      if (maxOf(xs) < km || minOf(positive) > km)
        out.push("The substrate range does not bracket Km — Km is imprecisely estimated.");
    }
  }
  if (isClassic(model)) {
    // The width parameters are bounded below at 0 in the fit, so a
    // non-positive value can only arrive via a fixed parameter — the
    // derived width quantities are null then, and the note says why.
    if (model === "gaussian") {
      const sd = coefOf(coefficients, "SD");
      if (sd != null && sd <= 0) out.push("Fitted SD ≤ 0 — the width (and area) is not defined.");
    }
    if (model === "lorentzian") {
      const w = coefOf(coefficients, "Width");
      if (w != null && w <= 0) out.push("Fitted Width ≤ 0 — the width (and area) is not defined.");
    }
    if (model === "sine-wave") {
      const wl = coefOf(coefficients, "Wavelength");
      if (wl != null && wl <= 0) out.push("Fitted Wavelength ≤ 0 — frequency not defined.");
    }
  }
  if (isTwoSiteCompetition(model)) {
    // A fraction at either edge means one site explains the data — the
    // second LogIC50 is unidentifiable, so the one-site fit is preferred.
    const frac = coefOf(coefficients, "FractionHi");
    if (frac != null && (frac <= 0.02 || frac >= 0.98))
      out.push(
        "The high-affinity fraction is near 0 or 1 — the data are consistent with one site; prefer the one-site fit.",
      );
  }
  if (model === "homologous-competition-logx") {
    const bmax = coefOf(coefficients, "Bmax");
    if (bmax != null && bmax <= 0)
      out.push("Fitted Bmax ≤ 0 — the data do not support this binding model.");
  }
  return out;
}

/** The fit block's rows from each set's derived quantities and goodness of
 *  fit: each derived value, then its 95% CI row when the spec defines one,
 *  then R², Sy.x, sum of squares, df and N (one value per set). */
export function fitRows(derivedSets: DerivedRow[][], statsSets: StatRow[][]): FitRow[] {
  const rows: FitRow[] = [];
  (derivedSets[0] ?? []).forEach((d, j) => {
    rows.push({ label: d.label, values: derivedSets.map((ds) => ds[j]?.value ?? null) });
    if (d.low !== undefined && d.high !== undefined)
      rows.push({
        label: "95% CI",
        ranges: derivedSets.map((ds) => [ds[j]?.low ?? null, ds[j]?.high ?? null] as [number | null, number | null]),
      });
  });
  for (const s of statsSets[0] ?? []) {
    rows.push({
      label: s.label,
      values: statsSets.map((ss) => ss.find((t) => t.label === s.label)?.value ?? null),
    });
  }
  return rows;
}

/** R: `routOf(x, y, K, q)`, the ROUT method (Motulsky & Brown, BMC Bioinformatics 2006):
 *  a robust fit of the curve, minimizing the sum of ln(1 + (residual / RSDR)²) (residuals
 *  taken as Lorentzian), RSDR = P68 × N / (N − K), P68 the 68.27th percentile of the absolute
 *  residuals (interpolated linearly, R's default: what gives Prism's outliers), recomputed at each step (as reweighted least squares, weights 1 / (1 + (r /
 *  RSDR)²)); then, the points ranked by their distance to it, from the 70th percentile on:
 *  the first whose P (t = |residual| / RSDR, N − K df, two-sided) is under Q(N − (i − 1)) / N
 *  is an outlier, and every point farther. `out`: the outliers; `rsdr`, `m`: the robust fit.
 *  Seq 970: a mostly-identical column drives RSDR to 0 (over 68% of the
 *  residuals are 0) — that is not "all alike": the robust fit stands, and
 *  any point in the farthest-30% window whose residual is nonzero beyond
 *  rounding (1e-9 relative) is infinitely many RSDR away, so it flags.
 *  Before, such a column was skipped whole and its far point missed.
 *  (Upstream 1.0.9, verbatim — wired by `detectRoutOutliers` below: the runner's
 *  effective spec (fixed/bounded parameters, weights) is rewired as the `fit`
 *  function ROUT calls, each fitted set's outliers are found and left out of
 *  its fit, and the result reports `curveOutliers` and the "Outliers (ROUT)"
 *  fit row. The `rout`/`q` params are already in types.) */
export const R_ROUT_CURVE =
  `routOf<-function(x,y,K,q){n<-length(y);none<-list(out=rep(FALSE,n),rsdr=NA)\n` +
  `rsdr<-function(m)quantile(abs(y-fitted(m)),0.6827,names=FALSE)*n/(n-K)\n` +
  `m<-tryCatch(fit(x,y),error=function(e)NULL);if(is.null(m)||n<=K+1)return(none)\n` +
  `for(it in 1:100){s<-rsdr(m);if(!is.finite(s)||s<=0)break;b<-coef(m)\n` +
  `m2<-tryCatch(fit(x,y,1/(1+((y-fitted(m))/s)^2)),error=function(e)NULL);if(is.null(m2))break\n` +
  `m<-m2;if(max(abs(coef(m)-b)/pmax(abs(b),1e-12))<1e-10)break}\n` +
  `s<-rsdr(m);if(!is.finite(s))return(none);r<-abs(y-fitted(m));o<-order(r);out<-rep(FALSE,n)\n` +
  `if(s<=0){tol<-1e-9*pmax(1,abs(fitted(m)));idx<-o[max(1,floor(0.7*n)):n];out[idx[r[idx]>tol[idx]]]<-TRUE;return(list(out=out,rsdr=s,m=m))}\n` +
  `for(i in max(1,floor(0.7*n)):n)if(2*pt(-r[o[i]]/s,n-K)<q*(n-(i-1))/n){out[o[i:n]]<-TRUE;break}\n` +
  `list(out=out,rsdr=s,m=m)}`;

/** One point ROUT left out, as the result reports it (`curveOutliers`). */
export type CurveOutlier = NonNullable<AnalysisResult["curveOutliers"]>[number];

/** R defining `fit(x, y, rw)` — the spec's fit as a function `routOf` can
 *  call with its robust weights (`rw`, the reweighting pass's weights).
 *  Upstream 1.0.9's spec fits already carry `weights=w`, so its `fit` is
 *  the fit statement as-is; ours do not (weights are added by
 *  `applyFitOptions`), so the weights go on here: appended to the fit's
 *  final call (its outer nls/lm — the 5PL's inner start-fit needs none, it
 *  only supplies starts). With user weights the fit is weighted by them
 *  alone on the first pass, by their product with the robust weights after
 *  (`w` is in scope from `extraAssignments`); without them, by `rw` alone
 *  (`rw = NULL` is unweighted). The segmental line's breakpoint is
 *  profiled unweighted (its `optimize` call takes no weights) while its
 *  final lm takes `rw` — an approximation, confined to ROUT detection. */
export function routFitFunction(spec: ModelSpec, userWeighted: boolean): string {
  const fit = spec.fit;
  if (!fit.endsWith(")")) throw new Error("Cannot wire ROUT into this fit.");
  if (userWeighted) {
    if (!fit.endsWith(",weights=w)")) throw new Error("Cannot wire ROUT into a weighted fit.");
    const body = fit.slice(0, -",weights=w)".length) + ",weights=ww)";
    return `fit<-function(x,y,rw=NULL){ww<-if(is.null(rw))w else w*rw;${body};m}`;
  }
  return `fit<-function(x,y,rw=NULL){${fit.slice(0, -1)},weights=rw);m}`;
}

/** Run upstream 1.0.9's ROUT (`R_ROUT_CURVE`) on one fitted series: a
 *  robust fit of `spec` (its effective spec — fixed/bounded parameters and
 *  weights already applied, `extraAssignments` assigning the user's weights
 *  `w` when weighted), then the FDR-ranked outlier test at Q `qPercent`
 *  (in %). Returns which points are outliers, in fit order. A series
 *  ROUT cannot fit (too few points, or the robust fit fails) has none —
 *  `routOf` says so itself — while an R error in the detection is a
 *  failure, not a silent pass: the fit must not proceed as if ROUT ran. */
export async function detectRoutOutliers(
  xs: number[],
  ys: number[],
  spec: ModelSpec,
  extraAssignments: string,
  qPercent: number,
): Promise<{ out: boolean[] }> {
  const k = spec.terms.length;
  const q = qPercent / 100;
  const code =
    `x<-${rVec(xs)};y<-${rVec(ys)};${extraAssignments}${R_ROUT_CURVE}\n` +
    `${routFitFunction(spec, extraAssignments.includes("w<-"))}\n` +
    `o<-routOf(x,y,${k},${q});c(rsdr=o$rsdr,idx=which(o$out))`;
  let v: RVector;
  try {
    v = await evalNamedVector(code);
  } catch (err) {
    throw new Error(
      `ROUT outlier detection failed (${err instanceof Error ? err.message : String(err)}). Turn ROUT off or try another model.`,
    );
  }
  const flagged = new Set(
    Object.entries(v)
      .filter(([name]) => /^idx\d*$/.test(name))
      .map(([, value]) => value)
      .filter((n): n is number => n != null),
  );
  return { out: xs.map((_, i) => flagged.has(i + 1)) };
}

/** Drop a prepared fit's ROUT-flagged points (xs/ys/rows/columns together)
 *  and the outlier records for the result (`curveOutliers`): the data set,
 *  the row's label, X/Y, and the point's key (its exact Y column + row). */
export function excludeRoutOutliers(
  prep: { xs: number[]; ys: number[]; rows: number[]; columns: string[] },
  out: boolean[],
  setName: string,
  titles: (string | null)[],
): {
  kept: { xs: number[]; ys: number[]; rows: number[]; columns: string[] };
  outliers: CurveOutlier[];
} {
  const kept = { xs: [] as number[], ys: [] as number[], rows: [] as number[], columns: [] as string[] };
  const outliers: CurveOutlier[] = [];
  prep.xs.forEach((x, i) => {
    if (out[i])
      outliers.push({
        set: setName,
        label: rowName(titles, prep.rows[i]),
        x,
        y: prep.ys[i],
        key: pointKeyOf(prep.columns[i], prep.rows[i]),
      });
    else {
      kept.xs.push(x);
      kept.ys.push(prep.ys[i]);
      kept.rows.push(prep.rows[i]);
      kept.columns.push(prep.columns[i]);
    }
  });
  return { kept, outliers };
}

/** The cleaned-data table (seq 200, Prism 8+ Method tab → Outliers): the
 *  fitted data with ROUT's outliers removed — one row per fitted row, the
 *  outlier cells blank. `preps` are the fitted sets BEFORE ROUT (their
 *  rows, columns and values name the fitted points); `outlierKeys` are the
 *  outliers' point keys (`pointKeyOf`). One table column per fitted column
 *  (a replicate set's sub-columns stay separate; a means fit's points all
 *  share the set's name, so they collapse to one column holding the means),
 *  so the table is a real XY table the results view can offer as "Create
 *  table". Values come from the preps themselves — the fitted values, which
 *  for a means fit are the means, not any one replicate. */
export function cleanedDataTable(
  xCol: Column,
  preps: { yCol: Column; xs: number[]; ys: number[]; rows: number[]; columns: string[] }[],
  outlierKeys: Set<string>,
  titles: (string | null)[],
): TableData {
  const colNames: string[] = [];
  for (const p of preps) for (const c of p.columns) if (!colNames.includes(c)) colNames.push(c);
  const rows = [...new Set(preps.flatMap((p) => p.rows))].sort((a, b) => a - b);
  return {
    columns: ["Title", xCol.name, ...colNames],
    rows: rows.map((r) => {
      const cells: (string | null)[] = [titles[r] ?? null, null];
      for (const name of colNames) {
        let cell: string | null = null;
        for (const p of preps) {
          const i = p.columns.findIndex((c, j) => c === name && p.rows[j] === r);
          if (i >= 0) {
            if (cells[1] == null) cells[1] = String(p.xs[i]);
            if (!outlierKeys.has(pointKeyOf(name, r))) cell = String(p.ys[i]);
            break;
          }
        }
        cells.push(cell);
      }
      return cells;
    }),
  };
}

/** The notes' ROUT sentence (upstream 1.0.9's wording): what Q was, and
 *  that the flagged points were left out — or that none were found. */
export function routNotes(q: number, outliers: CurveOutlier[], setNames: string[]): string {
  if (!outliers.length)
    return ` ROUT (Q = ${q}%; Motulsky & Brown, 2006) found no outliers — every point is in the fit.`;
  const per = setNames
    .map((n) => ({ name: n, n: outliers.filter((o) => o.set === n).length }))
    .filter((p) => p.n > 0);
  const where =
    per.length === 1 ? ` from the “${per[0].name}” fit` : `: ${per.map((p) => `${p.n} from “${p.name}”`).join(", ")}`;
  return ` Outliers found by ROUT (Q = ${q}%; Motulsky & Brown, 2006), each left out of its data set's fit${where}.`;
}

/** R: `interp(m, yu, lo, hi, pos)`, the X the fitted curve `m` gives each Y of `yu` (`ix_i`):
 *  the lowest one within the standards' X (`lo` to `hi`), else below them, else above them, as
 *  far again as their width (for a curve of X > 0, `pos`, a tenth of `lo` and ten times `hi`);
 *  NA when the curve never reaches that Y there. (Upstream 1.0.7, verbatim — its tight
 *  uniroot tolerance is what pins the interpolated values.) */
export const R_INTERP =
  `interp<-function(m,yu,lo,hi,pos){fx<-function(x)as.numeric(predict(m,newdata=data.frame(x=x)))\n` +
  `root<-function(v,a,b){g<-seq(a,b,length.out=401);d<-fx(g)-v;left<-d[-length(d)];right<-d[-1];\n` +
  `i<-which((left<=0&right>=0)|(left>=0&right<=0))[1];\n` +
  `if(is.na(i))NA else if(left[i]==0)g[i] else if(right[i]==0)g[i+1] else uniroot(function(x)fx(x)-v,g[c(i,i+1)],tol=(b-a)*1e-12)$root}\n` +
  `w<-hi-lo;x<-sapply(yu,function(v){r<-root(v,lo,hi)\n` +
  `if(is.na(r))r<-root(v,if(pos)lo/10 else lo-w,lo);if(is.na(r))r<-root(v,hi,if(pos)hi*10 else hi+w);r})\n` +
  `setNames(x,paste0("ix_",seq_along(x)-1))}`;

/** R that, after `fitStatements`, evaluates the fitted curve and its 95%
 *  confidence band on a grid (`fg`, `lo`, `up`), defines the scalar
 *  curve/band functions (`f`, `fu`, `fl`), and inverts them for every unknown
 *  in `u` — `xi` the interpolated X, `li`/`hi` its 95% CI (NA when the curve
 *  or band never reaches the unknown). The grid covers the same extended
 *  range the point-estimate search covers, so extrapolated unknowns get a CI
 *  too. (Plan 02's band inversion, kept from our fork: upstream has no CIs.)
 *  The root search runs the standards' own range [`slo`, `shi`] first, then
 *  the extrapolated ranges below and above it — the same order R_INTERP
 *  searches, so the CI inverts the same crossing the point estimate found.
 *  `inc` is read off the finite curve values on [`slo`, `shi`]: a NaN at a
 *  grid end (a curve undefined there) used to make `inc` NA and crash R on
 *  `if (inc)` (R3-10). */
export function interpolationCode(spec: ModelSpec, unknowns: number[], lo: number, hi: number, e?: [number, number]): string {
  const u = `u<-c(${unknowns.join(",")});slo<-${lo};shi<-${hi};`;
  const w = hi - lo;
  const [gLo, gHi] = spec.positiveX || spec.nonNegativeX ? [lo / 10, hi * 10] : [lo - w, hi + w];
  // Three sub-grids — below, inside, and above the standards' range —
  // instead of one 200-point grid over the whole span: on a tight
  // positive-X range ((hi−lo)/hi < 0.05) the single grid puts zero
  // points inside [slo, shi] and the 95% CIs come back NA (Round 2
  // Issue 62). Each sub-grid shares its boundary point with its
  // neighbour, so a crossing straddling a boundary is not missed.
  const grid = `xg<-c(seq(${gLo},slo,length.out=100),seq(slo,shi,length.out=100),seq(shi,${gHi},length.out=100));`;
  // Curve + band, per fitter kind.
  const band =
    spec.kind === "lm"
      ? `f<-function(xv) as.numeric(predict(m,newdata=data.frame(x=xv)));` +
        `pr<-predict(m,newdata=data.frame(x=xg),interval="confidence");fg<-pr[,"fit"];lo<-pr[,"lwr"];up<-pr[,"upr"];` +
        `fu<-function(xv) as.numeric(predict(m,newdata=data.frame(x=xv),interval="confidence")[,"upr"]);` +
        `fl<-function(xv) as.numeric(predict(m,newdata=data.frame(x=xv),interval="confidence")[,"lwr"]);`
      : `${spec.curveFn};` +
        `f<-function(xv) g(xv,cf);` +
        // On a table of summaries V already holds the scatter-adjusted
        // covariance (the fit's summary statements assigned it); vcov(m)
        // would overwrite it with the unadjusted one.
        `${e ? "" : "V<-vcov(m);"}tc<-qt(0.975,df);np<-length(cf);` +
        // Numeric gradient of the curve w.r.t. its parameters (central
        // differences), then the delta-method standard error of the fit.
        `gr<-function(xv){h<-1e-6*pmax(1,abs(cf));sapply(seq_along(cf),function(j){e<-numeric(np);e[j]<-h[j];(g(xv,cf+e)-g(xv,cf-e))/(2*h[j])})};` +
        `se<-function(xv){gg<-gr(xv);sqrt(sum((gg%*%V)*gg))};` +
        `fg<-g(xg,cf);se_g<-sapply(xg,se);lo<-fg-tc*se_g;up<-fg+tc*se_g;` +
        `fu<-function(xv) f(xv)+tc*se(xv);` +
        `fl<-function(xv) f(xv)-tc*se(xv);`;
  // Compare signs directly so tiny differences cannot underflow when multiplied.
  // Refine inside brackets narrower than uniroot’s default absolute tolerance.
  // First root of h on the grid indices `idx`, scanning from the lowest X
  // upward and refined by uniroot — so a non-monotonic curve reports its
  // first crossing. NA when the curve (or band edge) never reaches the value
  // on those indices. `rootIn` searches the standards' range first, then
  // below it, then above it (R_INTERP's order); each extrapolated range
  // shares its boundary grid point with the middle range, so a crossing
  // straddling a boundary is not missed.
  const root =
    `firstRoot<-function(vals,fn,idx){if(length(idx)<2)return(NA_real_);for(j in seq_len(length(idx)-1)){` +
    `i<-idx[j];k<-idx[j+1];a<-vals[i];b<-vals[k];if(is.na(a)||is.na(b))next;` +
    `if(a==0)return(xg[i]);if(b==0)return(xg[k]);if(sign(a)!=sign(b)){` +
    `bracket<-c(xg[i],xg[k]);width<-diff(bracket);tol<-.Machine$double.eps^0.25;` +
    `if(width<=tol)tol<-width*1e-8;return(uniroot(fn,bracket,tol=tol)$root)}};NA_real_};` +
    `rootIn<-function(vals,fn){im<-which(xg>=slo&xg<=shi);r<-firstRoot(vals,fn,im);if(is.na(r))r<-firstRoot(vals,fn,c(which(xg<slo),im[1]));if(is.na(r))r<-firstRoot(vals,fn,c(im[length(im)],which(xg>shi)));r};`;
  const loop =
    `xi<-rep(NA_real_,length(u));li<-rep(NA_real_,length(u));hi<-rep(NA_real_,length(u));` +
    `fin<-which(is.finite(fg)&xg>=slo&xg<=shi);if(length(fin)<2)fin<-which(is.finite(fg));inc<-if(length(fin)>=2) fg[fin[length(fin)]]>fg[fin[1]] else TRUE;` +
    `for(k in seq_along(u)){y0<-u[k];` +
    `xi[k]<-rootIn(fg-y0,function(xv) f(xv)-y0);` +
    // A band edge can cross a Y the curve itself never reaches — only invert
    // the band when the point estimate exists. On a rising curve the upper
    // band reaches Y first (the CI's lower bound); on a falling curve the
    // reverse. A bound the band never reaches stays NA (unbounded in range).
    // (The trailing `;`: R needs a separator after a `}`-closed loop before
    // the next expression — `}c(...)` is a parse error.)
    `if(!is.na(xi[k])){rUp<-rootIn(up-y0,function(xv) fu(xv)-y0);rLo<-rootIn(lo-y0,function(xv) fl(xv)-y0);` +
    `if(inc){li[k]<-rUp;hi[k]<-rLo}else{li[k]<-rLo;hi[k]<-rUp}}};`;
  return u + grid + band + root + loop;
}


/** fitModelSpec's retry ladder, as R: try each `m<-nls(...)` fit string in
 *  turn (primary, then the retries), keeping the first that converges and
 *  throwing the last error. The comparison's per-set fits used to run only
 *  the primary, so a model whose primary stalls on a noiseless curve but
 *  whose retry converges (agonist-3pl-normalized-logx) failed the whole
 *  comparison. A succeeding primary is untouched — the chain returns its
 *  result and the retries never run. */
/** fitModelSpec's retry ladder, as R: try each `m<-nls(...)` fit string in
 *  turn (primary, then the retries), keeping the first whose fit AND
 *  summary both succeed, and throwing the last error if every attempt
 *  fails. Each attempt is `{fit; summary}` — a summary/vcov failure on
 *  a converged fit falls through to the next retry too (agonist-3pl-
 *  normalized-logx: port converges but vcov fails with "element (1,1)
 *  is zero"; tol then succeeds). A `for` loop (unlike a tryCatch
 *  handler, which is a function whose assignments are local) does not
 *  scope, so the assignments (m, s, co, cf, V, ...) persist; the fits
 *  are held as unevaluated expressions so no text escaping is needed.
 *  A succeeding primary is untouched — the loop breaks after it. */
export function retryChain(spec: ModelSpec, weighted = false, ec50Lower?: number, e?: [number, number]): string {
  const fits = [spec.fit, ...(spec.retryFits ?? []).filter((r) => !r.compareResiduals).map((r) => r.fit)];
  const rescue = residualRetry(spec, weighted, ec50Lower, e);
  const summary = fitSummaryStatements(spec, weighted, e);
  // Each fit is braced inside expression(...): a fit that assigns a
  // helper first (a centered polynomial's `xm<-mean(x)`, a segmental
  // fit's `brk<-optimize(...)`) holds two statements, and a bare `;`
  // inside expression() is a parse error ("unexpected ';'") — the
  // seq-201 centered-sextic interpolation failed exactly this way.
  // Braces change nothing for single-statement fits.
  const braced = fits.map((f) => `{${f}}`).join(",");
  // Canonicalise a swapped 4PL (Bottom > Top) before the summary, as
  // fitStatementsForSpec does — comparison/interpolation fits report
  // the same plateaus the single fit does.
  const canonical = canonicalizeSigmoidFit(spec, spec.fit);
  return (
    `retryOk<-FALSE;retryErr<-NULL;` +
    `for(retryFit in expression(${braced})){retryOk<-tryCatch({eval(retryFit);${canonical}${summary}TRUE},error=function(e){retryErr<<-e;FALSE});if(retryOk)break};` +
    (rescue ? `if(!retryOk)retryOk<-tryCatch({${rescue.fit};${canonical}${summary}TRUE},error=function(e)FALSE);` : "") +
    `if(!retryOk)stop(retryErr)`
  );
}

/** The default shared parameters for a global fit (plan 26): the dose
 *  midpoint + HillSlope when the model has them (Prism's typical 4PL
 *  default: share LogEC50 + HillSlope, fit Bottom/Top per curve); models
 *  without a midpoint share nothing by default. */
export function defaultSharedParams(spec: ModelSpec): string[] {
  const out: string[] = [];
  if (spec.dose) out.push(spec.dose.midpoint);
  if (spec.terms.includes("HillSlope")) out.push("HillSlope");
  return out;
}

/** Seq 166 (Prism Range tab): the fitted X range from the params, when
 *  either bound is set — `prepareFit`'s `range`, in its shape. */
export const fitRange = (params: NonlinearRegressionParams | undefined) =>
  params?.fitXMin != null || params?.fitXMax != null
    ? { min: params?.fitXMin, max: params?.fitXMax }
    : undefined;

export const numericBounds = (bounds: NonlinearRegressionParams["bounds"]): Record<string, [number, number]> =>
  Object.fromEntries(
    Object.entries(bounds ?? {}).map(([name, [lo, hi]]) => [name, [lo ?? -Infinity, hi ?? Infinity]]),
  );

/** Seq 166: the Range-tab sentence for the notes — which X the fit kept,
 *  and how many points outside it were not fitted. */
/** Seq 970: the omitted-points sentence — how many points the model's
 *  domain rule left out, and why (X = 0 vehicle points on raw-ratio
 *  curves are kept, never counted here). "" when nothing was omitted. */
export function omittedNotes(omitted: { x: number; y: number; xRule: "positive" | "nonnegative" | null } | undefined): string {
  if (!omitted || (omitted.x === 0 && omitted.y === 0)) return "";
  const parts: string[] = [];
  if (omitted.x > 0)
    parts.push(
      omitted.xRule === "positive"
        ? `${omitted.x} with X ≤ 0 (this curve is fitted against log X, so it needs X > 0)`
        : `${omitted.x} with X < 0 (this curve needs X ≥ 0)`,
    );
  if (omitted.y > 0) parts.push(`${omitted.y} with Y ≤ 0 (this curve is fitted on log Y, so it needs Y > 0)`);
  const total = omitted.x + omitted.y;
  return ` ${total} point${total === 1 ? "" : "s"} ${total === 1 ? "was" : "were"} not fitted: ${parts.join(" and ")}.`;
}

export function rangeNotes(params: NonlinearRegressionParams | undefined, rangeExcluded: number): string {
  if (params?.fitXMin == null && params?.fitXMax == null) return "";
  const bounds = [
    params.fitXMin != null ? `X ≥ ${num(params.fitXMin)}` : null,
    params.fitXMax != null ? `X ≤ ${num(params.fitXMax)}` : null,
  ]
    .filter((b): b is string => b !== null)
    .join(" and ");
  return (
    ` Only points with ${bounds} were fitted` +
    (rangeExcluded
      ? ` — ${rangeExcluded} point${rangeExcluded === 1 ? "" : "s"} outside the range ${rangeExcluded === 1 ? "was" : "were"} not fitted`
      : "") +
    "."
  );
}

/** The label for a shared dose midpoint in a global fit's rows: the
 *  midpoint's own name, not a blanket "EC50" — a shared IC50Hi is an
 *  IC50 (high affinity) and a shared LogKd is a Kd (Round 2 Issue 39:
 *  the old code labelled every shared midpoint "EC50"). */
export const midpointLabel = (midpoint: string): string => {
  switch (midpoint) {
    case "LogIC50":
    case "IC50":
      return "IC50";
    case "LogIC50Hi":
    case "IC50Hi":
      return "IC50 (high affinity)";
    case "LogIC50Lo":
    case "IC50Lo":
      return "IC50 (low affinity)";
    case "LogKd":
    case "Kd":
      return "Kd";
    default:
      return "EC50";
  }
};


/** A Multiple Variables fit's two columns: the named X and Y variables, in that order —
 *  so splitXY below reads them as an XY table's X and first Y. */
export function narrowToXY(
  columns: Column[],
  params: NonlinearRegressionParams,
): [Column, Column] | { error: string } {
  const xCol = columns.find((c) => c.name === params.x);
  if (!xCol) return { error: missingColumn(params.x!) };
  if (!xCol.values.length) return { error: `“${params.x}” holds no numbers yet.` };
  if (params.y === undefined)
    return { error: "Pick a Y variable — run the analysis again and choose the variables." };
  const yCol = columns.find((c) => c.name === params.y);
  if (!yCol) return { error: missingColumn(params.y) };
  if (!yCol.values.length) return { error: `“${params.y}” holds no numbers yet.` };
  if (params.ys !== undefined && params.ys.length > 1)
    return {
      error: "Fitting several Y variables cannot be combined with naming an X variable — fit one Y variable at a time.",
    };
  if (params.compareWith !== undefined)
    return {
      error:
        "Comparing two data sets' curves cannot be combined with naming an X variable yet — fit each Y variable on its own first.",
    };
  if (params.globalY !== undefined && params.globalY.length > 0)
    return {
      error:
        "A global fit cannot be combined with naming an X variable yet — fit each Y variable on its own first.",
    };
  return [xCol, yCol];
}

/** "Don't fit" (seq 200, Prism's Diagnostics tab): the curve plotted from
 *  the initial values, not fitted — the coefficients ARE the data-derived
 *  starts, with no standard errors, and R² / Sy.x come from the curve
 *  evaluated at those starts (the TS evaluator, so the result and the
 *  overlay can never disagree). The starts and the derived values are
 *  evaluated in R (one call): the start list, then each derived quantity's
 *  plain expression with `cf` the start vector (`b` too — the ECx builder
 *  writes `b[[...]]`, though ECx itself is refused with don't-fit). A
 *  derived expression that errors (a start outside its domain) reports NA,
 *  not a failure, and there are no CIs (nothing was fitted). The log-Y
 *  R²/SST mirror fitSummaryStatements (log-scale residuals and total SS).
 *  Single- and several-Y paths only; the runner refuses the combinations
 *  that need a real fit. */
export async function dontFitParsed(
  model: NonlinearModel,
  spec: ModelSpec,
  xs: number[],
  ys: number[],
  params: NonlinearRegressionParams | undefined,
): Promise<
  { coefficients: RegressionCoefficient[]; derived: DerivedRow[]; stats: StatRow[] } | { error: string }
> {
  const start = startExpressionOf(spec);
  if (start == null)
    return {
      error: `“${MODEL_LABEL[model]}” has no initial values to plot — it is fitted directly, so there is no initial-values curve.`,
    };
  // A 5PL's starts come from a 4PL fit (its start list nests an nls call),
  // so there is no plain initial-values curve to plot.
  if (start.includes("nls("))
    return {
      error: `“${MODEL_LABEL[model]}” has no plain initial-values curve to plot — its starting values come from a 4PL fit. Fit the curve instead.`,
    };
  const derived = spec.derived ?? [];
  const derivedAssigns = derived
    .map((d, i) => `d${i}=tryCatch(${d.expr},error=function(e)NA_real_)`)
    .join(",");
  let v: RVector;
  try {
    v = await evalNamedVector(
      `x<-${rVec(xs)};y<-${rVec(ys)};st<-${start};cf<-unlist(st);b<-cf;` +
        `c(cf${derivedAssigns ? `,${derivedAssigns}` : ""})`,
    );
  } catch (err) {
    return {
      error: `The initial values could not be calculated (${err instanceof Error ? err.message : String(err)}).`,
    };
  }
  const coefficients: RegressionCoefficient[] = spec.terms.map((t) => ({
    term: termLabel(t),
    estimate: typeof v[t] === "number" && Number.isFinite(v[t]) ? v[t] : null,
    stdError: null,
    t: null,
    p: null,
    low: null,
    high: null,
  }));
  if (coefficients.some((c) => c.estimate == null))
    return {
      error: `“${MODEL_LABEL[model]}” has no initial values to plot — some starting values could not be calculated from these data.`,
    };
  const derivedRows: DerivedRow[] = derived.map((d, i) => {
    const sources = derivedSources(d, spec.terms);
    const value = v[`d${i}`];
    return {
      label: d.label,
      value: typeof value === "number" && Number.isFinite(value) ? value : null,
      ...(sources.length ? { sources } : {}),
    };
  });
  // The curve at the starts, via the same evaluator the overlays use.
  const fitted = xs.map((x) =>
    evaluateCurve(model, coefficients, x, params?.ligandConcentration, params?.customEquation),
  );
  const n = xs.length;
  const k = spec.terms.length;
  const res = ys.map((y, i) => (spec.logY ? Math.log(y) - fitted[i] : y - fitted[i]));
  const ss = res.reduce((s, r) => s + r * r, 0);
  const scaled = spec.logY ? ys.map((y) => Math.log(y)) : ys;
  const mean = scaled.reduce((s, y) => s + y, 0) / n;
  const sst = scaled.reduce((s, y) => s + (y - mean) ** 2, 0);
  const df = n - k;
  const stats: StatRow[] = [
    // Exact-identical Y, not sst === 0 alone: the TS mean of six 0.1s is not
    // exactly 0.1, so constant Y leaves SST ≈ 1.2e-33 of dust (L1).
    { label: "R squared", value: sst === 0 || ys.every((y) => y === ys[0]) ? null : 1 - ss / sst },
    { label: "Sy.x", value: df > 0 ? Math.sqrt(ss / df) : null },
    { label: "Sum of squares", value: ss },
    { label: "Degrees of freedom", value: df },
    { label: "N", value: n },
  ];
  return { coefficients, derived: derivedRows, stats };
}

/** A fitted set's summary weights (its means' Ns + scatter), else what it
 *  lacks; none for a data set of values (the caller only asks on a table of
 *  summaries, so none is a plain error there, not a silent unweighted fit). */
export function summaryWeights(set: DataSet, x: Column, rows: number[]): Weights | { error: string } {
  const w = weightsOf(set, x, rows);
  if (typeof w === "string") return { error: w };
  if (!w) return { error: `“${set.name}” holds summaries but no usable mean, SD and N at every fitted X — a fit needs them.` };
  return w;
}


/** The notes' weighting / fixed-parameter / bounds sentences (plan 26): a
 *  weighted or constrained fit is uninterpretable without them. A parameter
 *  fitted at its bound is named — `nls(port)` converges onto the bound
 *  there, which is a property of the fit, not of the data. */
export function frameworkNotes(
  params: NonlinearRegressionParams | undefined,
  coefficients: RegressionCoefficient[],
  first: { xs: number[]; ys: number[]; rangeExcluded?: number; omitted?: { x: number; y: number; xRule: "positive" | "nonnegative" | null } },
): string {
  const parts: string[] = [];
  // Seq 200: a robust/Poisson fit is uninterpretable without naming the
  // method — and its R² and sum of squares are computed on the raw
  // residuals, not the IRLS weights (see fitModelSpec).
  const method = params?.fitMethod ?? "least-squares";
  if (method === "robust")
    parts.push(
      "Fitted by robust regression (Tukey biweight): points far from the curve are down-weighted, so outliers barely move the fit. R² and the sum of squares are computed on the raw residuals.",
    );
  else if (method === "poisson")
    parts.push(
      "Fitted by Poisson maximum likelihood (iteratively reweighted least squares, weights 1/fitted): for count data, where the scatter grows with the mean. R² and the sum of squares are computed on the raw residuals.",
    );
  const scheme = params?.weights;
  if (scheme && scheme !== "none") {
    parts.push(
      method === "least-squares"
        ? `Weighted by ${weightLabel(scheme, params?.weightExponent)}; R² and the sum of squares are weighted.`
        : `Weighted by ${weightLabel(scheme, params?.weightExponent)} (combined with the fitting method's weights).`,
    );
    if (scheme === "1/y2" && first.ys.some((y) => y <= 0))
      parts.push("Some Y are ≤ 0; 1/Y² weights still apply arithmetically but, as a variance model, assume scatter grows with |Y|.");
    if (scheme === "1/x2" && first.xs.some((x) => x <= 0))
      parts.push("Some X are ≤ 0; 1/X² weights still apply arithmetically but, as a variance model, assume scatter grows with |X|.");
  }
  // Seq 200: the Method-tab choices that change the fit — named only when
  // they differ from the defaults, so a plain run's notes stay unchanged.
  const maxIterations = params?.maxIterations;
  if (maxIterations != null && maxIterations !== 200) parts.push(`Maximum iterations: ${maxIterations}.`);
  const convergence = params?.convergence;
  if (convergence != null && convergence !== "medium")
    parts.push(`Convergence: ${convergence} (R's nls tolerance ${NLS_CONTROL_TOL[convergence]}).`);
  if (params?.replicates === "means")
    parts.push("Fitted the mean of the replicates at each X (each weight multiplied by the replicate count).");
  if (params?.dontFit === true) {
    // The coefficients ARE the starts on a don't-fit run, so name them
    // (the true evaluated starts, not a re-derivation — every model,
    // including the ones whose starts need a fit or lm, is covered).
    parts.push("This curve was not fitted — it is plotted from the initial values of the parameters.");
    parts.push(
      `Starting values: ${coefficients.map((c) => `${c.term} = ${num(c.estimate)}`).join(", ")}.`,
    );
  }
  if (params?.cleanedData === true)
    parts.push("A table of the cleaned data (the fitted data with ROUT's outliers removed) is included below.");
  const fixed = params?.fixed ?? {};
  if (Object.keys(fixed).length)
    parts.push(
      `Fixed parameters: ${Object.entries(fixed)
        .map(([n, v]) => `${termLabel(n)} = ${num(v)}`)
        .join(", ")}.`,
    );
  const bounds = params?.bounds ?? {};
  if (Object.keys(bounds).length)
    parts.push(
      `Bounded parameters: ${Object.entries(bounds)
        .map(([n, [lo, hi]]) => {
          const est = coefOf(coefficients, n);
          const atBound =
            est != null &&
            ((lo !== null && Math.abs(est - lo) <= 1e-6 * Math.max(1, Math.abs(lo))) ||
              (hi !== null && Math.abs(est - hi) <= 1e-6 * Math.max(1, Math.abs(hi))));
          return `${termLabel(n)} in [${lo === null ? "−∞" : num(lo)}, ${hi === null ? "∞" : num(hi)}]${atBound ? " (fitted at its bound)" : ""}`;
        })
        .join(", ")}.`,
    );
  // Seq 166: the Range-tab sentence — which X was fitted, and how many
  // points outside it were not fitted.
  const range = rangeNotes(params, first.rangeExcluded ?? 0);
  if (range) parts.push(range.trim());
  const omitted = omittedNotes(first.omitted);
  if (omitted) parts.push(omitted.trim());
  return parts.length ? ` ${parts.join(" ")}` : "";
}

/** The unstable-parameter warning for the results notes (seq 323): which
 *  parameters the data do not determine, and — for a single fit — how bad
 *  the conditioning is. Terms are the coefficients' display terms (they
 *  already name their set when several were fitted). Seq 388: a derived
 *  quantity whose source parameter is unstable is named too — Prism's
 *  docs define no rule for derived values of unstable parameters, so its
 *  value stays reported and the note warns it is not reliable. */
export function unstableNote(
  parsed: { coefficients: RegressionCoefficient[]; derived?: DerivedRow[]; hessianCondition?: number }[],
): string {
  const clauses: string[] = [];
  for (const p of parsed) {
    const terms = p.coefficients.filter((c) => c.unstable).map((c) => c.term);
    // Seq 388: derived quantities whose source parameters are unstable.
    const derivedClauses = (p.derived ?? []).flatMap((d) => {
      const src = d.unstableSources ?? [];
      if (!src.length) return [];
      const list =
        src.length === 1
          ? `“${src[0]}”`
          : `${src.slice(0, -1).map((t) => `“${t}”`).join(", ")} and “${src[src.length - 1]}”`;
      return [
        `“${d.label}” is derived from ${list}, which ${src.length === 1 ? "is" : "are"} unstable — the data do not determine ${src.length === 1 ? "it" : "them"}, so “${d.label}”’s value and 95% CI are not reliable.`,
      ];
    });
    if (!terms.length && !derivedClauses.length) continue;
    const parts: string[] = [];
    if (terms.length) {
      const list =
        terms.length === 1
          ? `“${terms[0]}”`
          : `${terms.slice(0, -1).map((t) => `“${t}”`).join(", ")} and “${terms[terms.length - 1]}”`;
      const cond =
        p.hessianCondition != null && Number.isFinite(p.hessianCondition)
          ? ` (Hessian condition ${p.hessianCondition.toExponential(1)})`
          : "";
      parts.push(
        `${list} ${terms.length === 1 ? "is" : "are"} unstable${cond} — the data do not determine ${terms.length === 1 ? "it" : "them"}, so ${terms.length === 1 ? "its" : "their"} best-fit value and 95% CI are not reported (Prism's unstable-parameter check: the Hessian condition number exceeds 10/√ε, about 6.7×10⁸).`,
      );
    }
    parts.push(...derivedClauses);
    clauses.push(parts.join(" "));
  }
  return clauses.length ? ` ${clauses.join(" ")}` : "";
}

/** The ambiguous-fit warning for the results notes (seq 387, Prism's older
 *  method — FAQ 1462): which parameters' dependency exceeds 0.9999, so
 *  their best-fit values are preceded by ~ and their 95% CIs are "very
 *  wide". Terms are the coefficients' display terms (they already name
 *  their set when several were fitted). */
export function ambiguousNote(parsed: { coefficients: RegressionCoefficient[] }[]): string {
  const clauses: string[] = [];
  for (const p of parsed) {
    const terms = p.coefficients.filter((c) => c.ambiguous).map((c) => c.term);
    if (!terms.length) continue;
    const list =
      terms.length === 1
        ? `“${terms[0]}”`
        : `${terms.slice(0, -1).map((t) => `“${t}”`).join(", ")} and “${terms[terms.length - 1]}”`;
    clauses.push(
      `This fit is ambiguous: ${list} ${terms.length === 1 ? "has" : "have"} a dependency above 0.9999 — the data do not determine ${terms.length === 1 ? "it" : "them"}, so ${terms.length === 1 ? "its" : "their"} best-fit value and standard error are preceded by ~ and ${terms.length === 1 ? "its" : "their"} 95% CI is reported as "very wide" (Prism's ambiguous-fit check: dependency above 0.9999).`,
    );
  }
  return clauses.length ? ` ${clauses.join(" ")}` : "";
}

/** The result all three paths share: fit block + coefficients + notes, with
 *  the exponential/enzyme extras (equation, starting values, warnings) and
 *  the comparison F test / interpolation sentences when they apply.
 *  `parsed` is one parsed fit per set; `v` the raw vector (comparison F/p).
 *  `extraStats`/`comparisonNotes` carry a model comparison's rows and verdict.
 *  `invertedCI` says a band-inversion CI came back inverted (low > high) and
 *  was dropped — the notes say so instead of showing a bogus interval. */
export async function assembleResult(
  model: NonlinearModel,
  spec: ModelSpec,
  xCol: Column,
  yCol: Column,
  otherCol: Column | undefined,
  sets: { name: string; xs: number[]; ys: number[] }[],
  parsed: { coefficients: RegressionCoefficient[]; derived: DerivedRow[]; stats: StatRow[]; hessianCondition?: number }[],
  interpolated: InterpolatedRow[],
  v: RVector | [],
  _titles: (string | null)[],
  first: { xs: number[]; ys: number[]; rangeExcluded?: number; omitted?: { x: number; y: number; xRule: "positive" | "nonnegative" | null } },
  retried: boolean | undefined,
  retryMethod: string | undefined,
  params: NonlinearRegressionParams | undefined,
  extraStats: StatRow[] = [],
  comparisonNotes = "",
  invertedCI = false,
  /** ROUT's result, when the fit ran with it: the flagged points and Q. */
  rout?: { outliers: CurveOutlier[]; q: number },
  /** A comparison (extra-sum-of-squares F test) between the sets, rather
   *  than several sets fitted on their own: defaults to sets.length > 1. */
  comparison = sets.length > 1,
  /** The cleaned-data table (seq 200, ROUT + cleanedData): the fitted data
   *  with ROUT's outliers removed — attached to the result as-is. */
  cleanedData?: { table: TableData },
  /** The fitted data sets, on a table of summaries: the groups' descriptives
   *  are then the values', pooled over each set's means, SDs and Ns. */
  summarySets?: DataSet[],
): Promise<AnalysisOutcome> {
  const other = comparison;
  // Seq 201: a centered polynomial's center is the mean of the fitted X's
  // (post-ROUT — `first` is the fitted set); the overlays need it to
  // evaluate powers of (X − centeredX).
  const centeredX =
    params?.centered === true && first.xs.length
      ? first.xs.reduce((s, v) => s + v, 0) / first.xs.length
      : undefined;
  // Round 2 Issue 62: one center per set, not one scalar from the first
  // set — each set is centred on its own fitted X's (their missing rows
  // differ), so the first set's mean miscentres the rest.
  const centeredXs =
    params?.centered === true
      ? sets.map((s) => (s.xs.length ? s.xs.reduce((a, v) => a + v, 0) / s.xs.length : (centeredX ?? 0)))
      : undefined;
  // Plan 29: the segmental breakpoint is a derived value, not a fitted
  // coefficient — report it as a coefficient row with no standard error
  // (the fixed-parameter precedent in runNonlinearRegression), so the
  // overlay can draw the hinge from the coefficients alone. The prefix
  // matches the set-prefixed coefficient names on comparison paths.
  if (model === "segmental-linear") {
    parsed.forEach((p, i) => {
      const x0 = p.derived.find((d) => d.label === "Breakpoint (X0)")?.value ?? null;
      const prefix = p.coefficients[0]?.term.startsWith(`${sets[i].name} — `) ? `${sets[i].name} — ` : "";
      p.coefficients.push({
        term: `${prefix}X0`,
        estimate: x0,
        stdError: null,
        t: null,
        p: null,
        low: null,
        high: null,
      });
    });
  }
  // 1.8 (B6 §Polynomial): a centered polynomial's X center is a derived
  // value, not a fitted coefficient — report it as a coefficient row with
  // no standard error (the segmental precedent above), so the overlay can
  // draw the curve from the coefficients alone.
  if (
    model === "centered-first" ||
    model === "centered-second" ||
    model === "centered-third" ||
    model === "centered-fourth" ||
    model === "centered-fifth" ||
    model === "centered-sixth"
  ) {
    parsed.forEach((p, i) => {
      const xc = p.derived.find((d) => d.label === "X center")?.value ?? null;
      const prefix = p.coefficients[0]?.term.startsWith(`${sets[i].name} — `) ? `${sets[i].name} — ` : "";
      p.coefficients.push({
        term: `${prefix}XCenter`,
        estimate: xc,
        stdError: null,
        t: null,
        p: null,
        low: null,
        high: null,
      });
    });
  }
  const coefficients = parsed.flatMap((p) => p.coefficients);
  const fit = { sets: sets.map((s) => s.name), rows: fitRows(parsed.map((p) => p.derived), parsed.map((p) => p.stats)) };
  // ROUT's row (upstream 1.0.9): one count per data set, 0 when it found
  // none — the row says ROUT ran, even when it left nothing out.
  if (rout)
    fit.rows.push({
      label: "Outliers (ROUT)",
      values: sets.map((s) => rout.outliers.filter((o) => o.set === s.name).length),
    });
  const stats: StatRow[] = [
    ...(other
      ? [
          { label: "F", value: (v as RVector).F ?? null },
          { label: "DFn", value: (v as RVector).dfn ?? null },
          { label: "DFd", value: (v as RVector).dfd ?? null },
          pRow("P value", (v as RVector).p ?? null),
        ]
      : []),
    ...extraStats,
  ];
  const midpoint = spec.dose?.midpoint.replace(/^Log/, "") ?? "EC50";
  const question =
    params?.compare === "all" ? "Does one curve fit both data sets?" : `Is the ${midpoint} different between them?`;
  const differ = (v as RVector).p != null && (v as RVector).p! < 0.05;
  const answer =
    params?.compare === "all"
      ? differ
        ? "The curves differ: one curve doesn't fit both."
        : "The data don't show that the curves differ: one curve may fit both."
      : differ
        ? `The ${midpoint}s differ.`
        : `The data don't show a difference between the ${midpoint}s.`;
  const interpolation = !params?.interpolate
    ? ""
    : interpolated.length === 0
      ? " No unknowns to interpolate: enter their Y with X left blank."
      : ` Each unknown's X is read off the curve (the lowest, if the curve reaches its Y twice); “extrapolated”: beyond the standards' X.` +
        (interpolated.some((u) => u.x == null) ? " “—”: the curve never reaches that Y." : "") +
        (interpolated.some((u) => u.low != null || u.high != null)
          ? " Interpolated X 95% CIs invert the curve's 95% confidence band."
          : "") +
        (invertedCI
          ? " No 95% CI is shown for an unknown whose band inversion comes back inverted (lower bound above the upper bound): on a non-monotonic curve the band can cross its Y in the wrong order, so no valid interval exists for it."
          : "");
  const methodLabel =
    params?.fitMethod === "robust" ? "Robust fit" : params?.fitMethod === "poisson" ? "Poisson fit" : "Least-squares fit";
  const notes =
    `${methodLabel} ("${MODEL_LABEL[model]}") of ${sets.map((s) => `“${s.name}”`).join(" and ")} on “${xCol.name}”. ` +
    (params?.ciMethod === "profile"
      ? spec.kind === "lm"
        ? "95% CIs are profile-likelihood intervals (for a linear model they equal the Wald intervals exactly)."
        : "95% CIs are profile-likelihood intervals (extra-sum-of-squares inversion, as Prism's Confidence tab); derived quantities that are transforms of a parameter inherit them, other derived CIs remain asymptotic."
      : `95% CIs are asymptotic (from each parameter's standard error${spec.terms.includes("S") ? "; the asymmetry S's, on its log" : ""}).`) +
    frameworkNotes(params, coefficients, first) +
    unstableNote(parsed) +
    ambiguousNote(parsed) +
    (centeredX != null
      ? centeredXs && sets.length > 1 && centeredXs.some((c) => c !== centeredX)
        ? ` Centered per data set at the mean of its X (${sets.map((s, i) => `“${s.name}”: ${num(centeredXs[i])}`).join(", ")}): B0 is the fitted Y there, and the higher terms are powers of (X − center).`
        : ` Centered at the mean of X (${num(centeredX)}): B0 is the fitted Y there, and the higher terms are powers of (X − ${num(centeredX)}).`
      : "") +
    (other ? ` Extra sum-of-squares F test: ${question} ${answer}` : "") +
    (sets.length > 1 && !other ? " Each data set is fitted on its own." : "") +
    (comparisonNotes ? ` ${comparisonNotes}` : "") +
    interpolation +
    (rout ? routNotes(rout.q, rout.outliers, sets.map((s) => s.name)) : "");
  const eq =
    isExponential(model) || isEnzyme(model) || isCompetition(model) || isClassic(model) || isUserDefined(model)
      ? equation(model, coefficients, params?.ligandConcentration, params?.customEquation)
      : undefined;
  const extraNotes: string[] = [];
  if (isUserDefined(model)) {
    const starts = startingValues(model, first.xs, first.ys, undefined, params?.customParameters);
    if (starts) extraNotes.push(starts);
  }
  if (isCompetition(model)) {
    const starts = startingValues(model, first.xs, first.ys, params?.ligandConcentration);
    if (starts) extraNotes.push(starts);
    // A Ki without its [L] and Kd is uninterpretable — name both, and that
    // the divisor is constant (so log Ki's SE is logIC50's SE).
    if (params?.fitKi === true && (model === "inhibitor-3pl-logx" || isTwoSiteCompetition(model)))
      extraNotes.push(
        `Ki = IC50 / (1 + [L]/Kd), with [L] = ${num(params.ligandConcentration)} and Kd = ${num(params.ligandKd)} ` +
          `(same units as X); the divisor is a constant, so each Ki's 95% CI comes from its logIC50's.`,
      );
    if (model === "homologous-competition-logx")
      extraNotes.push(
        `Homologous competition: [L] = ${num(params?.ligandConcentration)} (same units as X); ` +
          `Kd = Ki, since the competitor and radioligand are the same compound.`,
      );
    extraNotes.push(...fitWarnings(model, coefficients, first.xs));
  }
  // The 4PL retries: a near-perfect sigmoid stalls the default
  // Gauss-Newton fit at the optimum, so the runner retried — with the port
  // optimizer first, then a relaxed convergence tolerance — say which one
  // converged, or the converged numbers look like they came from the
  // first attempt.
  if (retried && (model === "sigmoidal-4pl-logx" || model === "sigmoidal-4pl-x")) {
    extraNotes.push(
      retryMethod === "relaxed tolerance"
        ? "The first fit did not converge; retried with a relaxed convergence tolerance (tol = 1e-3) and converged."
        : retryMethod === "port"
          ? "The first fit did not converge; retried with the port optimizer and converged."
          : "The first fit did not converge; retried and converged.",
    );
  }
  // v2 item 23: the user fit's primary is the port optimizer; a retry means Gauss–Newton won.
  if (retried && model === "user-defined") {
    extraNotes.push(
      retryMethod === "Gauss-Newton"
        ? "The first fit did not converge; retried with the Gauss–Newton algorithm and converged."
        : "The first fit did not converge; retried and converged.",
    );
  }
  // Plan 29: the segmental note states the fitted breakpoint and both
  // slopes in plain language (and warns when the breakpoint sits at the
  // edge of the data, where the fit is effectively a single line); the
  // quartic/quintic note carries Prism's overfitting caution.
  if (model === "segmental-linear") {
    const derived = parsed[0]?.derived ?? [];
    const value = (label: string) => derived.find((d) => d.label === label)?.value ?? null;
    const x0 = value("Breakpoint (X0)");
    const below = value("Slope below X0");
    const above = value("Slope above X0");
    const sentence =
      `Breakpoint X0 = ${num(x0)} (fitted by profiling over X: the breakpoint minimising the residual sum of squares); ` +
      `slope below X0 = ${num(below)}, slope above X0 = ${num(above)}.`;
    extraNotes.push(sentence);
    if (x0 != null) {
      const sorted = [...new Set(first.xs)].sort((a, b) => a - b);
      const spacing = minOf(sorted.slice(1).map((v, i) => v - sorted[i]));
      if (x0 - sorted[0] <= spacing || sorted[sorted.length - 1] - x0 <= spacing)
        extraNotes.push("The breakpoint is at the edge of the data — the fit is effectively a single line.");
    }
  }
  if (model === "quartic" || model === "quintic" || model === "sextic")
    extraNotes.push(
      `A ${model === "quartic" ? "fourth" : model === "quintic" ? "fifth" : "sixth"} order polynomial can overfit — it follows the noise as well as the trend, so prefer a lower order unless the extra terms are justified.`,
    );
  if (model === "centered-fourth" || model === "centered-fifth" || model === "centered-sixth")
    extraNotes.push(
      `A ${model === "centered-fourth" ? "fourth" : model === "centered-fifth" ? "fifth" : "sixth"} order polynomial can overfit — it follows the noise as well as the trend, so prefer a lower order unless the extra terms are justified.`,
    );
  if (isExponential(model) || isEnzyme(model) || isClassic(model)) {
    extraNotes.push(startingValues(model, first.xs, first.ys));
    if (isEnzyme(model)) {
      if (first.xs.includes(0))
        extraNotes.push("The X = 0 (vehicle) point is included in the fit; the fitted curve is Y = 0 at X = 0.");
      if (first.ys.some((y) => y < 0))
        extraNotes.push("Some velocities are negative — measurement noise around zero; the fit allows negative Y.");
      if (retried) {
        const median = (vv: number[]) => {
          const s = [...vv].sort((a, b) => a - b);
          return s.length % 2 === 1 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
        };
        extraNotes.push(
          `The first substrate-inhibition fit failed; retried with Ki = ${num(median(first.xs.filter((x) => x > 0)) * 5)} (5 × median substrate concentration) and converged.`,
        );
      }
    }
    extraNotes.push(...fitWarnings(model, coefficients, first.xs));
  }
  // The groups describe the fitted columns (the Y column's descriptives
  // include the unknown rows, as upstream's do) — on a table of summaries,
  // the values' descriptives, pooled over each set's means, SDs and Ns.
  const groups = summarySets
    ? await describeXY(xCol, summarySets)
    : (await describe([xCol, yCol, ...(otherCol ? [otherCol] : [])])).groups;
  return {
    testType: "nonlinear-regression",
    subtitle: MODEL_LABEL[model],
    ...(eq ? { equation: eq } : {}),
    stats,
    fit,
    groups,
    notes: notes + (extraNotes.length ? ` ${extraNotes.join(" ")}` : ""),
    coefficients,
    ...(params?.interpolate ? { interpolated } : {}),
    // Seq 387: the results sheet shows a Dependency column when the run
    // asked for it (the values are on the coefficients either way).
    ...(params?.reportDependency === true ? { showDependency: true } : {}),
    ...(rout?.outliers.length ? { curveOutliers: rout.outliers } : {}),
    // Seq 200: the cleaned-data table (ROUT + cleanedData) — the results
    // view renders it with a "Create table" button.
    ...(cleanedData ? { cleanedData } : {}),
    // The overlays need [L] to evaluate a homologous curve (plan 28).
    ...(params?.ligandConcentration != null ? { ligandConcentration: params.ligandConcentration } : {}),
    // The overlays need the equation to evaluate a user-defined curve (v2 item 23).
    ...(params?.customEquation != null ? { customEquation: params.customEquation } : {}),
    // The overlays need the center to evaluate a centered polynomial (seq 201).
    ...(centeredX != null ? { centeredX } : {}),
    // ... and the per-set centers for a multi-Y centered polynomial (Round 2 Issue 62).
    ...(centeredXs != null ? { centeredXs } : {}),
  };
}
