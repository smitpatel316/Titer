// Fit options (weights, fixed params, bounds), data preparation, and parameter stability diagnostics.
import type {
  Column,
  NonlinearDifficultFitHandling,
  NonlinearFitMethod,
  NonlinearModel,
  RegressionCoefficient,
} from "../types";
import { rVec } from "../column/base";
import { datasetColumns, pairUp, splitXY, xyDataSetAt, xyProblem } from "../../lib/dataset";
import {
  ENZYME_MODELS,
  MODEL_LABEL,
  matchParen,
  modelSpec,
  type DerivedRow,
  type ModelSpec,
} from "./nonlinear-models";

/** The formula's right-hand side: the `EXPR` of `m<-nls(y~EXPR,start=...)`
 *  (lm specs have no nls formula — `undefined`). Plan 26 needs it for the
 *  global fit's stacked formula; the first `,start=` after `y~` delimits it
 *  (no formula contains that sequence; the 5PL's inner nls comes later). */
export function formulaExpr(spec: ModelSpec): string | undefined {
  const fit = spec.fit;
  const yAt = fit.indexOf("y~");
  if (yAt < 0) return undefined;
  const startAt = fit.indexOf(",start=", yAt);
  if (startAt < 0) return undefined;
  return fit.slice(yAt + 2, startAt);
}


/** Split a comma list at depth 0 (parentheses respected). */
function splitTopLevel(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim() !== "") out.push(cur);
  return out;
}

/** The R variable name of each term, in terms order, read off the fit's
 *  start list (`list(Bottom=...,Top=...)` or the 5PL's
 *  `c(as.list(coef(<inner nls>)),S=1)` — the inner fit's start list, then
 *  the plain entries). Usually identical to the terms; the exception is the
 *  allosteric sigmoidal, whose Hill slope is the variable `h`. `undefined`
 *  when the start list cannot be parsed — the caller must refuse to rewrite
 *  the fit rather than guess. */
export function formulaVariables(spec: ModelSpec): string[] | undefined {
  const startAt = spec.fit.indexOf(",start=");
  if (startAt < 0) return undefined;
  const rest = spec.fit.slice(startAt + 7);
  // A bounds-clipped start wraps the list: local({v<-unlist(list(...));...}).
  const wrapped = rest.match(/^local\(\{v<-unlist\(/);
  if (wrapped) return startVariables(rest.slice(wrapped[0].length));
  return startVariables(rest);
}

/** The model's data-driven start expressions (`Name=expr` over `x`/`y`,
 *  in start-list order) — what the single-curve fit starts from. Only a
 *  plain `list(...)` start qualifies: a 5PL's `c(as.list(coef(...)), S=1)`
 *  start needs its inner fit first, so it returns undefined. The global
 *  fit's restart ladder (F5-hom) evaluates these per series to rebuild
 *  stacked starts far from the singles' fitted values. */
export function startExpressions(spec: ModelSpec): { name: string; expr: string }[] | undefined {
  const startAt = spec.fit.indexOf(",start=list(");
  if (startAt < 0) return undefined;
  const s = spec.fit.slice(startAt + 7);
  const close = matchParen(s, 4);
  if (close < 0) return undefined;
  const out: { name: string; expr: string }[] = [];
  for (const e of splitTopLevel(s.slice(5, close))) {
    const m = e.trim().match(/^([A-Za-z][A-Za-z0-9_]*)\s*=\s*(.+)$/s);
    if (!m) return undefined;
    out.push({ name: m[1], expr: m[2].trim() });
  }
  return out.length ? out : undefined;
}

/** Variable names of one start expression (`list(...)` / `c(...)`). */
function startVariables(expr: string): string[] | undefined {
  const s = expr.trim();
  if (s.startsWith("list(")) {
    const close = matchParen(s, 4);
    if (close < 0) return undefined;
    const names: string[] = [];
    for (const e of splitTopLevel(s.slice(5, close))) {
      const m = e.trim().match(/^([A-Za-z][A-Za-z0-9_]*)\s*=/);
      if (!m) return undefined;
      names.push(m[1]);
    }
    return names;
  }
  if (s.startsWith("c(")) {
    const close = matchParen(s, 1);
    if (close < 0) return undefined;
    const out: string[] = [];
    for (const e of splitTopLevel(s.slice(2, close))) {
      const t = e.trim();
      if (t.startsWith("as.list(coef(")) {
        const innerStart = t.indexOf(",start=");
        if (innerStart < 0) return undefined;
        const inner = startVariables(t.slice(innerStart + 7));
        if (!inner) return undefined;
        out.push(...inner);
      } else {
        const m = t.match(/^([A-Za-z][A-Za-z0-9_]*)\s*=/);
        if (!m) return undefined;
        out.push(m[1]);
      }
    }
    return out;
  }
  if (s.startsWith("local(")) {
    // The growth models start from a local block whose last statement is
    // the start list (logistic-growth, gompertz-growth): the names are
    // that list's, in order (Round 2 Issue 37 — without this the rewrite
    // refuses the fit outright).
    const close = matchParen(s, 5);
    if (close < 0) return undefined;
    const inner = s.slice(7, close - 1);
    const listAt = inner.lastIndexOf("list(");
    if (listAt < 0) return undefined;
    const listClose = matchParen(inner, listAt + 4);
    if (listClose < 0) return undefined;
    const names: string[] = [];
    for (const e of splitTopLevel(inner.slice(listAt + 5, listClose))) {
      const m = e.trim().match(/^([A-Za-z][A-Za-z0-9_]*)\s*=/);
      if (!m) return undefined;
      names.push(m[1]);
    }
    return names;
  }
  return undefined;
}

// ── Fit options (plan 26): weighting, fixed parameters, bounds ──────────
// A fixed parameter is substituted as a constant into the formula (and the
// derived expressions, the curve function and the dose expression) and
// dropped from the start list — nls() ERRORS on a start value for a
// parameter the formula no longer has ("singular gradient matrix at initial
// parameter estimates", verified in R), so the drop is not optional, and
// the 5PL's inner nls (which only supplies starts) is rewritten the same
// way. Bounds switch the fit to algorithm="port" with lower/upper vectors
// aligned with the remaining parameters' start order (±Inf where unbounded);
// a start outside its bounds is clipped into them (L1: port otherwise
// fails with "initial par violates constraints" on a feasible problem).
// Weights add `weights=w`
// (the vector is assigned before the fit) and the summary quantities become
// the weighted ones — summary(lm)'s R² is the weighted one, so the weighted
// SS/SST definitions below match it (verified in R: 0.998473 either way).

/** Per-point weights (same order as xs/ys), parameters held constant, and
 *  parameter bounds — all optional; absent means the historical fit. */
export interface FitOptions {
  weights?: number[];
  /** A table of summaries' scatter around its means, [Σ(N−1)·SD², ΣN − #means]:
   *  the fit is weighted by N and its sum of squares / degrees of freedom gain
   *  these (stats/xy/summaries.ts) — the fit on the means then equals the fit
   *  on the values. Only with `weights` (the Ns) and least squares. */
  summaryE?: [number, number];
  fixed?: Record<string, number>;
  bounds?: Record<string, [number, number]>;
  /** The fitting method (seq 200): least squares (default), robust (Tukey
   *  biweight IRLS) or Poisson (weights 1/fitted IRLS). */
  fitMethod?: NonlinearFitMethod;
  /** How a difficult fit is handled (seq 323): identify unstable
   *  parameters (default) or report best-fit values no matter what. */
  difficultFitHandling?: NonlinearDifficultFitHandling;
  /** Seq 705: 95% CI method — Wald (default, asymptotic) or
   *  profile-likelihood (extra-sum-of-squares inversion, Prism's
   *  Confidence-tab default). Least-squares nls only; lm profile
   *  intervals equal Wald's exactly. */
  ciMethod?: "wald" | "profile";
}

export interface AppliedFitOptions {
  /** The spec to fit (terms/derived/curveFn/dose rewritten when parameters
   *  are fixed; fit rewritten for weights/bounds). */
  spec: ModelSpec;
  /** R run before the fit (the weights vector, when weighted). */
  extraAssignments: string;
}

const rNum = (v: number): string => {
  if (!Number.isFinite(v)) throw new Error(`Not a finite number: ${v}`);
  return String(v);
};

/** Substitute fixed parameters as constants in a formula (bare names).
 *  String literals are left alone: the analytic-gradient retry names its
 *  parameters as strings in deriv()'s theta list (c("LogEC50","HillSlope")),
 *  and substituting a fixed value there would corrupt the list. */
function substituteFormula(expr: string, fixedByVar: Record<string, number>): string {
  return expr
    .split(/("[^"]*")/g)
    .map((part, i) => (i % 2 === 0 ? substituteNames(part, fixedByVar) : part))
    .join("");
}

/** Substitute fixed parameters as constants in a bare-name expression. */
function substituteNames(expr: string, fixedByVar: Record<string, number>): string {
  let out = expr;
  for (const [name, value] of Object.entries(fixedByVar))
    out = out.replace(new RegExp(`\\b${name}\\b`, "g"), `(${rNum(value)})`);
  return out;
}

/** Drop fixed parameters from deriv()'s theta list (Round 2 Issue 37):
 *  the analytic-gradient retry names its parameters as strings in
 *  `c("LogEC50","HillSlope")`; substituteFormula leaves string literals
 *  alone, so a fixed parameter would stay in the list while leaving the
 *  start list — nls would then differentiate w.r.t. a parameter it is not
 *  fitting. A call without deriv( passes through unchanged, as does one
 *  whose theta list would empty out (every parameter fixed). */
function filterDerivTheta(expr: string, fixedByVar: Record<string, number>): string {
  if (!Object.keys(fixedByVar).length || !expr.includes("deriv(")) return expr;
  const open = expr.indexOf("deriv(") + 5;
  const close = matchParen(expr, open);
  if (close < 0) return expr;
  const args = splitTopLevel(expr.slice(open + 1, close));
  if (args.length < 2) return expr;
  const theta = args[1]!.trim();
  if (!theta.startsWith("c(")) return expr;
  const tClose = matchParen(theta, 1);
  if (tClose < 0) return expr;
  const names = splitTopLevel(theta.slice(2, tClose)).map((e) => e.trim());
  const kept = names.filter((n) => {
    const m = n.match(/^"([^"]+)"$/);
    return !m || !Object.hasOwn(fixedByVar, m[1]);
  });
  if (kept.length === names.length || kept.length === 0) return expr;
  const rebuilt = `c(${kept.join(",")})${theta.slice(tClose + 1)}`;
  return `${expr.slice(0, open + 1)}${[args[0], rebuilt, ...args.slice(2)].join(",")}${expr.slice(close)}`;
}

/** Substitute fixed parameters in a curve function (`p[["Name"]]`). */
function substituteCurveFn(fn: string, fixedByVar: Record<string, number>): string {
  let out = fn;
  for (const [name, value] of Object.entries(fixedByVar))
    out = out.replaceAll(`p[["${name}"]]`, `(${rNum(value)})`);
  return out;
}

/** Substitute fixed parameters in a derived expression: `cf[["P"]]` becomes
 *  the constant, `pci("P")` its degenerate CI, and any covariance with P
 *  becomes 0 (a fixed parameter has no variance). */
function substituteDerived(expr: string, fixedByVar: Record<string, number>): string {
  let out = expr;
  for (const [name, value] of Object.entries(fixedByVar)) {
    const v = rNum(value);
    out = out.replaceAll(`pci("${name}")`, `c(${v},${v})`);
    out = out.replaceAll(`cf[["${name}"]]`, `(${v})`);
    out = out.replace(new RegExp(`V\\["${name}","[^"]+"\\]`, "g"), "0");
    out = out.replace(new RegExp(`V\\["[^"]+","${name}"\\]`, "g"), "0");
  }
  return out;
}

/** Rewrite one nls call's start list, dropping the fixed variables and
 *  rewriting any inner nls the same way (the 5PL's start supplier). */
function transformStart(start: string, fixedByVar: Record<string, number>): string {
  const s = start.trim();
  if (s.startsWith("list(")) {
    const close = matchParen(s, 4);
    if (close < 0) throw new Error("Cannot parse the fit's start list.");
    const kept = splitTopLevel(s.slice(5, close)).filter((e) => {
      const m = e.trim().match(/^([A-Za-z][A-Za-z0-9_]*)\s*=/);
      return !m || !Object.hasOwn(fixedByVar, m[1]);
    });
    return `list(${kept.join(",")})`;
  }
  if (s.startsWith("c(")) {
    const close = matchParen(s, 1);
    if (close < 0) throw new Error("Cannot parse the fit's start list.");
    const kept = splitTopLevel(s.slice(2, close))
      .map((e) => {
        const t = e.trim();
        if (!t.startsWith("as.list(coef(")) return t;
        // The inner nls supplies starts: rewrite it the same way, so a
        // fixed parameter leaves its coefficient list too. The inner call
        // is the `nls(...)` ending at its own matching paren (the trailing
        // `))` closes coef(/as.list(), not the call).
        const nlsAt = t.indexOf("nls(");
        const callClose = matchParen(t, nlsAt + 3);
        if (callClose < 0) throw new Error("Cannot parse the fit's start list.");
        const inner = transformNlsCall(t.slice(nlsAt, callClose + 1), fixedByVar, {});
        return t.slice(0, nlsAt) + inner + t.slice(callClose + 1);
      })
      .filter((e) => {
        const m = e.trim().match(/^([A-Za-z][A-Za-z0-9_]*)\s*=/);
        return !m || !Object.hasOwn(fixedByVar, m[1]);
      });
    return `c(${kept.join(",")})`;
  }
  if (s.startsWith("local(")) {
    // The growth models' start block (logistic-growth, gompertz-growth):
    // rewrite its final list(...) the same way — drop the fixed entries
    // (substituting their values into the surviving expressions, which
    // name only the block's locals) and keep the setup statements verbatim.
    const close = matchParen(s, 5);
    if (close < 0) throw new Error("Cannot parse the fit's start list.");
    const inner = s.slice(7, close - 1);
    const listAt = inner.lastIndexOf("list(");
    if (listAt < 0) throw new Error("Cannot parse the fit's start list.");
    const listClose = matchParen(inner, listAt + 4);
    if (listClose < 0) throw new Error("Cannot parse the fit's start list.");
    const kept = splitTopLevel(inner.slice(listAt + 5, listClose))
      .filter((e) => {
        const m = e.trim().match(/^([A-Za-z][A-Za-z0-9_]*)\s*=/);
        return !m || !Object.hasOwn(fixedByVar, m[1]);
      })
      .map((e) => substituteNames(e, fixedByVar));
    return `local({${inner.slice(0, listAt)}list(${kept.join(",")})${inner.slice(listClose + 1)}})`;
  }
  throw new Error("Cannot parse the fit's start list.");
}

/** Rewrite one `nls(y~EXPR,start=START,...)` call (with or without an
 *  `m<-` assignment): fixed variables substituted into the formula and
 *  dropped from the start list, bounds (when given, aligned with
 *  `remainingVars`) switching the call to algorithm="port". `bounds` is
 *  keyed by variable name. A model's own built-in lower=/upper= bounds
 *  survive the rewrite — the caller's bounds override them per variable,
 *  the rest carry over (Round 2 Issue 37: the old code dropped the
 *  built-in bounds whenever weights, fixed parameters, bounds or IRLS
 *  rewrote the call, silently unbounding e.g. FractionHi). */
function transformNlsCall(
  call: string,
  fixedByVar: Record<string, number>,
  boundsByVar: Record<string, [number, number]>,
  remainingVars?: string[],
): string {
  const yAt = call.indexOf("y~");
  const startAt = call.indexOf(",start=", yAt);
  if (yAt < 0 || startAt < 0) throw new Error("Cannot parse the fit's formula.");
  const head = call.slice(0, yAt + 2);
  const expr = filterDerivTheta(substituteFormula(call.slice(yAt + 2, startAt), fixedByVar), fixedByVar);
  const rest = call.slice(startAt + 7);
  // The start expression (`list(...)` / `c(...)` / the growth models'
  // `local({...})`) ends at its matching paren; everything after it is
  // the call's trailing arguments plus the closing paren of nls(. They
  // are parsed, not matched against a fixed list: `,algorithm="port"`,
  // `,control=nls.control(maxiter=200)` (or with `,tol=1e-3` — the 4PL
  // retry), `,lower=...`, `,upper=...`. The control call is preserved
  // verbatim — its tolerance is the retry's point, and dropping it would
  // silently re-impose tol=1e-5 on a retried fit. lower/upper are merged
  // with the caller's bounds below; anything else unrecognised still
  // throws rather than guessing.
  if (!rest.startsWith("list(") && !rest.startsWith("c(") && !rest.startsWith("local("))
    throw new Error("Cannot parse the fit's start list.");
  const openAt = rest.indexOf("(");
  const startClose = matchParen(rest, openAt);
  if (startClose < 0) throw new Error("Cannot parse the fit's start list.");
  const trailing = rest.slice(startClose + 1);
  if (!trailing.endsWith(")")) throw new Error("Cannot parse the fit's trailing arguments.");
  const trailingArgs = splitTopLevel(trailing.slice(0, -1).replace(/^,/, ""));
  const hadPort = trailingArgs.some((a) => a.trim() === 'algorithm="port"');
  const control = trailingArgs.find((a) => a.trim().startsWith("control="));
  for (const a of trailingArgs) {
    const t = a.trim();
    if (t !== 'algorithm="port"' && !t.startsWith("control=") && !t.startsWith("lower=") && !t.startsWith("upper="))
      throw new Error("Cannot parse the fit's trailing arguments.");
  }
  // The call's own bounds, as written (`lower=c(-Inf,-Inf,0)`), aligned
  // with the start list's variables — the base the caller's bounds
  // override per variable. They are positional, so the start variables
  // (before fixed parameters are dropped) are the alignment.
  const boundVec = (name: "lower" | "upper"): string[] | undefined => {
    const arg = trailingArgs.find((a) => a.trim().startsWith(`${name}=c(`));
    if (!arg) return undefined;
    return splitTopLevel(arg.trim().slice(name.length + 3, -1)).map((e) => e.trim());
  };
  const builtinLower = boundVec("lower");
  const builtinUpper = boundVec("upper");
  const startVars = builtinLower || builtinUpper ? startVariables(rest.slice(0, startClose + 1)) : undefined;
  if (
    (builtinLower || builtinUpper) &&
    (!startVars ||
      (builtinLower && builtinLower.length !== startVars.length) ||
      (builtinUpper && builtinUpper.length !== startVars.length))
  )
    throw new Error("Cannot parse the fit's bounds.");
  let start = transformStart(rest.slice(0, startClose + 1), fixedByVar);
  const boundNames = Object.keys(boundsByVar);
  const hasBounds = boundNames.length > 0 || builtinLower !== undefined || builtinUpper !== undefined;
  let args = "";
  // The "port" algorithm must survive the rewrite (the exponential/enzyme
  // fits use it even unbounded); bounds switch a Gauss-Newton fit to it.
  if (hasBounds || hadPort) args += `,algorithm="port"`;
  if (hasBounds) {
    if (!remainingVars) throw new Error("Bounds need the parameter order.");
    const lower = remainingVars.map((v) => {
      const value = boundsByVar[v]?.[0];
      if (value !== undefined && Number.isFinite(value)) return rNum(value);
      const i = startVars?.indexOf(v) ?? -1;
      return i >= 0 && builtinLower ? builtinLower[i]! : "-Inf";
    });
    const upper = remainingVars.map((v) => {
      const value = boundsByVar[v]?.[1];
      if (value !== undefined && Number.isFinite(value)) return rNum(value);
      const i = startVars?.indexOf(v) ?? -1;
      return i >= 0 && builtinUpper ? builtinUpper[i]! : "Inf";
    });
    args += `,lower=c(${lower.join(",")}),upper=c(${upper.join(",")})`;
    // L1: always clip the start into the bounds — a data-derived start
    // outside them made port fail with "initial par violates constraints"
    // even when a feasible optimum exists (MM with Km bound [0, 1] and
    // start Km = median(X)). Clipping is a no-op for a feasible start.
    start = `local({v<-unlist(${start});as.list(setNames(pmin(pmax(v,c(${lower.join(",")})),c(${upper.join(",")})),names(v)))})`;
  }
  if (control) args += `,${control.trim()}`;
  return `${head}${expr},start=${start}${args})`;
}

/** Apply weighting / fixed parameters / bounds to a spec, returning the spec
 *  to fit and any R to run before it. Throws when the spec cannot be
 *  rewritten (lm models cannot fix or bound parameters — `lm()` has no such
 *  arguments). The default (no options) returns the spec untouched. */
export function applyFitOptions(spec: ModelSpec, opts: FitOptions): AppliedFitOptions {
  const fixed = opts.fixed ?? {};
  const bounds = opts.bounds ?? {};
  const fixedNames = Object.keys(fixed);
  const boundNames = Object.keys(bounds);
  const extraAssignments = opts.weights ? `w<-${rVec(opts.weights)};` : "";
  if (!fixedNames.length && !boundNames.length && !opts.weights) return { spec, extraAssignments: "" };
  if (spec.kind === "lm") {
    if (fixedNames.length || boundNames.length)
      throw new Error("Fixing or bounding parameters is only supported for nonlinear (nls) curves, not for line/polynomial fits.");
    // Weights only: `lm(y~x)` -> `lm(y~x,weights=w)`.
    if (!spec.fit.endsWith(")")) throw new Error("Cannot parse the fit's formula.");
    return { spec: { ...spec, fit: `${spec.fit.slice(0, -1)},weights=w)` }, extraAssignments };
  }
  const vars = formulaVariables(spec);
  if (!vars || vars.length !== spec.terms.length)
    throw new Error(`Cannot rewrite the "${spec.terms.join(", ")}" fit for fixed/bounded parameters.`);
  const fixedByVar: Record<string, number> = {};
  const boundsByVar: Record<string, [number, number]> = {};
  spec.terms.forEach((term, i) => {
    if (Object.hasOwn(fixed, term)) fixedByVar[vars[i]] = fixed[term]!;
    if (Object.hasOwn(bounds, term)) boundsByVar[vars[i]] = bounds[term]!;
  });
  const remainingTerms = spec.terms.filter((t) => !Object.hasOwn(fixed, t));
  const remainingVars = spec.terms.map((_, i) => vars[i]).filter((_, i) => !Object.hasOwn(fixed, spec.terms[i]));
  let fit = transformNlsCall(spec.fit, fixedByVar, boundsByVar, remainingVars);
  if (opts.weights) fit = `${fit.slice(0, -1)},weights=w)`;
  const out: ModelSpec = {
    ...spec,
    fit,
    terms: remainingTerms,
    derived: spec.derived?.map((d) => ({
      ...d,
      expr: substituteDerived(d.expr, fixedByVar),
      ...(d.low !== undefined ? { low: substituteDerived(d.low, fixedByVar) } : {}),
      ...(d.high !== undefined ? { high: substituteDerived(d.high, fixedByVar) } : {}),
    })),
    ...(spec.curveFn ? { curveFn: substituteCurveFn(spec.curveFn, fixedByVar) } : {}),
    ...(spec.dose ? { dose: { ...spec.dose, expr: substituteFormula(spec.dose.expr, fixedByVar) } } : {}),
    ...(spec.retryFits
      ? {
          retryFits: spec.retryFits.map((r) => ({
            ...r,
            fit: transformNlsCall(r.fit, fixedByVar, boundsByVar, remainingVars),
          })),
        }
      : {}),
  };
  if (opts.weights && out.retryFits)
    out.retryFits = out.retryFits.map((r) => ({ ...r, fit: `${r.fit.slice(0, -1)},weights=w)` }));
  return { spec: out, extraAssignments };
}

/** A model's built-in (intrinsic) parameter bounds, read off its own
 *  `lower=`/`upper=` vectors (Round 2 Issue 37): e.g. the two-site
 *  competition models bound FractionHi to [0, 1], the classic curves bound
 *  widths/SDs at 0. Positioned by the start list's variables, keyed by
 *  term; a side with no vector defaults to ∓Inf, so an unbounded term reads
 *  [-Infinity, Infinity]. Models with no bounds at all read {} — the
 *  growth models' `local({...})` starts included. A bound vector whose
 *  length disagrees with the start list, or with a non-numeric entry,
 *  reads {} rather than guessing an alignment. */
export function builtinBounds(spec: ModelSpec): Record<string, [number, number]> {
  const vars = formulaVariables(spec);
  if (!vars || vars.length !== spec.terms.length) return {};
  const yAt = spec.fit.indexOf("y~");
  const startAt = yAt < 0 ? -1 : spec.fit.indexOf(",start=", yAt);
  if (startAt < 0) return {};
  const rest = spec.fit.slice(startAt + 7);
  const openAt = rest.indexOf("(");
  if (openAt < 0) return {};
  const startClose = matchParen(rest, openAt);
  if (startClose < 0) return {};
  const trailing = rest.slice(startClose + 1);
  if (!trailing.endsWith(")")) return {};
  const trailingArgs = splitTopLevel(trailing.slice(0, -1).replace(/^,/, ""));
  const boundVec = (name: "lower" | "upper"): string[] | undefined => {
    const arg = trailingArgs.find((a) => a.trim().startsWith(`${name}=c(`));
    if (!arg) return undefined;
    return splitTopLevel(arg.trim().slice(name.length + 3, -1)).map((e) => e.trim());
  };
  const lower = boundVec("lower");
  const upper = boundVec("upper");
  if (!lower && !upper) return {};
  if ((lower && lower.length !== vars.length) || (upper && upper.length !== vars.length)) return {};
  const num = (s: string | undefined): number | undefined => {
    if (s === undefined) return undefined;
    if (s === "Inf") return Infinity;
    if (s === "-Inf") return -Infinity;
    const v = Number(s);
    return Number.isFinite(v) ? v : undefined;
  };
  const out: Record<string, [number, number]> = {};
  for (let i = 0; i < spec.terms.length; i++) {
    const lo = num(lower?.[i]);
    const hi = num(upper?.[i]);
    if ((lower?.[i] !== undefined && lo === undefined) || (upper?.[i] !== undefined && hi === undefined)) return {};
    out[spec.terms[i]!] = [lo ?? -Infinity, hi ?? Infinity];
  }
  return out;
}

/** The effective bounds for a fit: the model's built-in bounds
 *  intersected with the caller's, tighter winning per side — so a global
 *  fit that never passes bounds still keeps FractionHi in [0, 1], and a
 *  caller bound can only narrow, never widen, a built-in one. Terms with
 *  neither read absent (unbounded). */
export function globalParamBounds(
  spec: ModelSpec,
  caller: Record<string, [number, number]>,
): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = { ...builtinBounds(spec) };
  for (const [term, [lo, hi]] of Object.entries(caller)) {
    const b = out[term];
    out[term] = [Math.max(b?.[0] ?? -Infinity, lo), Math.min(b?.[1] ?? Infinity, hi)];
  }
  return out;
}

/** Points a model's domain rule omitted, by reason (seq 970). */
export interface OmittedPoints {
  x: number;
  y: number;
  xRule: "positive" | "nonnegative" | null;
}
export const NO_OMITTED: OmittedPoints = { x: 0, y: 0, xRule: null };
export const addOmitted = (a: OmittedPoints, b: OmittedPoints): OmittedPoints => ({
  x: a.x + b.x,
  y: a.y + b.y,
  xRule: a.xRule ?? b.xRule,
});

/** The X/Y columns and the points to fit: the `positiveX` X > 0 drop rule
 *  (log forms), the `nonNegativeX` X ≥ 0 drop rule (raw ratio forms), and
 *  the `nParams + 1` minimum-points rule, shared by both runners. */
export function prepareFit(
  columns: Column[],
  yName: string | undefined,
  model: NonlinearModel,
  /** Parameters held fixed (plan 26): they are not fitted, so they do not
   *  count toward the minimum-points rule. */
  fixedCount = 0,
  /** A spec built already (v2 item 23): the user-defined model's spec comes from its
   *  equation, and `modelSpec(model)` alone cannot build it — pass it here. */
  specOverride?: ModelSpec,
  /** Seq 166 (Prism Range tab): fit only the points with X inside
   *  [`min`, `max`] (either end open when absent). Points outside are
   *  ignored entirely — before the model-specific X filtering below and
   *  before the minimum-points rule — and counted in `rangeExcluded`. */
  range?: { min?: number; max?: number },
  /** The data column the fit's Y series is (0-based among the table's
   *  data columns, X first) — the TITER-588 positional fix, applied to
   *  the nonlinear-regression branch. When set, the Y set holding that
   *  column is the fit's, not the first set named `yName`. */
  yColumn?: number,
  /** Seq 200 (Prism's Method tab): how a Y data set's replicates are
   *  fitted — each replicate as its own point ("each", default), or the
   *  mean of the replicates at each X ("means"). A single-column set is
   *  the same either way. */
  replicates: "each" | "means" = "each",
): {
  xCol: Column;
  yCol: Column;
  xs: number[];
  ys: number[];
  rows: number[];
  columns: string[];
  /** The replicate count behind each fitted point (1 when each replicate
   *  is its own point) — the weighting N-multiplier (Prism multiplies
   *  each weighting factor by N when fitting means). */
  ns: number[];
  rangeExcluded: number;
  /** Seq 970: points the model's own domain rule left out (X ≤ 0 for a
   *  log-X curve, X < 0 for a raw-ratio curve, Y ≤ 0 for a log-Y curve),
   *  counted so the result notes can state how many and why — before,
   *  they vanished silently. Range-excluded points are counted apart. */
  omitted: OmittedPoints;
} | { error: string } {
  const { x: xCol, ys: yCols } = splitXY(columns);
  // A Y data set's replicates pool into one fit (see datasetColumns): a name
  // that is no column but is a data set ("Control" → "Control_1..3") fits
  // every replicate point, as Prism does. A plain column name fits that
  // column alone. The pooled yCol keeps the first replicate's cells (so
  // interpolation still reads a Y per row) under the data set's name.
  // When the fit pins its Y by column index (`yColumn`), the set holding
  // that column is the fit's — a name alone can't tell two same-titled
  // data sets apart (TITER-588 positional fix, nonlinear branch).
  const cols =
    yColumn !== undefined
      ? (xyDataSetAt(columns, yColumn, yName)?.columns ?? [])
      : yName === undefined
        ? (yCols[0] ? yCols[0].columns : [])
        : (yCols.find((s) => s.name === yName)?.columns ?? datasetColumns(yCols.flatMap((s) => s.columns), yName));
  // The pooled column keeps the data set's name (its first replicate's own
  // name would misname it — a set fitted with no `y` names its set, not a column).
  const yCol = cols.length === 1 ? cols[0] : cols.length > 1 ? { ...cols[0], name: yName ?? cols[0].set ?? cols[0].name } : undefined;
  if (!xCol || !yCol) return { error: xyProblem(columns, yName, yColumn)! };

  const complete =
    cols.length <= 1
      ? (() => {
          const p = pairUp(xCol, yCol);
          return { ...p, columns: p.rows.map(() => yCol.name) };
        })()
      : cols.reduce(
          (acc, c) => {
            const p = pairUp(xCol, c);
            return {
              x: [...acc.x, ...p.x],
              y: [...acc.y, ...p.y],
              rows: [...acc.rows, ...p.rows],
              columns: [...acc.columns, ...p.rows.map(() => c.name)],
            };
          },
          { x: [] as number[], y: [] as number[], rows: [] as number[], columns: [] as string[] },
        );
  // Seq 200: fit the means — collapse the replicate columns to one point
  // per row (the row mean over its present values), as Prism does. A row's
  // X is shared by its replicates, so the mean's X is that row's X; `ns`
  // counts the replicates behind each mean. Single-column sets collapse
  // to themselves (one value per row), so the option is a no-op there.
  let ns: number[] = complete.x.map(() => 1);
  if (replicates === "means" && cols.length > 1) {
    const byRow = new Map<number, { x: number; values: number[] }>();
    complete.x.forEach((x, i) => {
      const r = complete.rows[i];
      const slot = byRow.get(r) ?? { x, values: [] };
      slot.values.push(complete.y[i]);
      byRow.set(r, slot);
    });
    const rows = [...byRow.keys()].sort((a, b) => a - b);
    complete.x = rows.map((r) => byRow.get(r)!.x);
    complete.y = rows.map((r) => {
      const v = byRow.get(r)!.values;
      return v.reduce((s, n) => s + n, 0) / v.length;
    });
    complete.rows = rows;
    complete.columns = rows.map(() => yCol.name);
    ns = rows.map((r) => byRow.get(r)!.values.length);
  }
  // Seq 166 (Prism Range tab): drop the out-of-range points first, so the
  // model-specific X filtering, the minimum-points rule and the
  // enzyme/plateau validations below all see only the fitted points.
  let rangeExcluded = 0;
  if (range !== undefined) {
    const { min, max } = range;
    if (min != null && !Number.isFinite(min)) return { error: "The X range's lower bound must be a finite number." };
    if (max != null && !Number.isFinite(max)) return { error: "The X range's upper bound must be a finite number." };
    if (min != null && max != null && min > max)
      return { error: `The X range's lower bound (${min}) is above its upper bound (${max}).` };
    const keep = complete.x.map((x) => (min == null || x >= min) && (max == null || x <= max));
    rangeExcluded = keep.filter((k) => !k).length;
    const kept = (arr: number[]) => arr.filter((_, i) => keep[i]);
    const keptStr = (arr: string[]) => arr.filter((_, i) => keep[i]);
    complete.x = kept(complete.x);
    complete.y = kept(complete.y);
    complete.rows = kept(complete.rows);
    complete.columns = keptStr(complete.columns);
    ns = kept(ns);
  }
  const spec = specOverride ?? modelSpec(model);
  const nParams = spec.terms.length - fixedCount;

  // A log-X curve drops its X = 0 vehicle/control point (log(0) is
  // undefined); a raw-concentration ratio curve keeps it — at X = 0 the
  // curve is its Bottom, so the vehicle point anchors Bottom (Prism fits
  // it too) — and drops only X < 0, where a fractional power is NaN in R.
  // A log-Y curve drops its Y ≤ 0 points the same way (log(Y) is
  // undefined there).
  let xs = complete.x;
  let ys = complete.y;
  const omitted: OmittedPoints = {
    x: 0,
    y: 0,
    xRule: spec.positiveX ? "positive" : spec.nonNegativeX ? "nonnegative" : null,
  };
  if (spec.positiveX || spec.nonNegativeX) {
    const keep = spec.positiveX ? (x: number) => x > 0 : (x: number) => x >= 0;
    const keptNs: number[] = [];
    xs = [];
    ys = [];
    complete.x.forEach((x, i) => {
      if (keep(x)) {
        xs.push(x);
        ys.push(complete.y[i]);
        keptNs.push(ns[i]);
      } else omitted.x++;
    });
    ns = keptNs;
  }
  if (spec.positiveY) {
    omitted.y = ys.filter((y) => y <= 0).length;
    const kept = ys.filter((y) => y > 0);
    const keptXs = xs.filter((_, i) => ys[i] > 0);
    ns = ns.filter((_, i) => ys[i] > 0);
    xs = keptXs;
    ys = kept;
  }
  if (xs.length < nParams + 1) {
    const scope = spec.positiveX ? " with X > 0" : spec.nonNegativeX ? " with X ≥ 0" : "";
    const yScope = spec.positiveY ? " with Y > 0" : "";
    const rangeScope = range !== undefined ? " in the fitted X range" : "";
    return {
      error: `Not enough complete points${scope}${yScope}${rangeScope} (${xs.length}) to fit this curve; need at least ${nParams + 1}.`,
    };
  }
  // L1: an lm curve with a slope-like term cannot be estimated from a
  // single distinct X — R's summary extraction failed cryptically
  // ("subscript out of bounds"). The horizontal line (a mean) is exempt,
  // and so is line-through-origin (Low#109): with no intercept its slope
  // is estimable from one repeated nonzero X (and a fixed slope needs no
  // X variation at all) — but an estimated through-origin slope on an
  // all-zero X column still has no denominator.
  if (spec.kind === "lm" && model !== "horizontal-line" && model !== "line-through-origin" && new Set(xs).size < 2)
    return { error: "All fitted X values are equal — a slope cannot be estimated from a single X value." };
  if (model === "line-through-origin" && fixedCount === 0 && xs.every((x) => x === 0))
    return { error: "All fitted X values are zero — a through-origin slope cannot be estimated from zero X values." };
  if (ENZYME_MODELS.includes(model)) {
    // Substrate concentrations: negative X is a data error, and Km/Khalf
    // is unidentifiable with no positive X or with all X equal — validate
    // before calling R, not after it fails. The X = 0 vehicle point is
    // kept (the formulas are defined at X = 0); only the start values use
    // the positive X values. The negativity test reads the unfiltered
    // points: `nonNegativeX` drops X < 0 from `xs` above, so testing `xs`
    // would never fire (R3-10).
    if (complete.x.some((x) => x < 0)) return { error: "Substrate concentrations cannot be negative." };
    if (!xs.some((x) => x > 0))
      return { error: "No positive substrate concentration — Km cannot be estimated." };
    if (new Set(xs).size === 1)
      return { error: "All substrate concentrations are equal — Km cannot be estimated." };
  }
  if (model === "plateau-decay" || model === "plateau-association") {
    // X0 (the breakpoint) is unidentifiable without data on both sides of
    // it — validate before calling nls(), not after it fails. R's median of
    // an even count is the mean of the two middle values.
    const sorted = [...xs].sort((a, b) => a - b);
    const mid =
      sorted.length % 2 === 1
        ? sorted[(sorted.length - 1) / 2]
        : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
    if (!xs.some((x) => x < mid) || !xs.some((x) => x > mid)) {
      return {
        error: `${MODEL_LABEL[model]} needs data on both sides of the breakpoint.`,
      };
    }
  }
  // The fitted points' rows, in fit order (plan 26: 1/SD² weights need the
  // row's replicate values, not just the fitted pair) — and, per point, the
  // Y column it came from (ROUT's outlier records name it exactly).
  // The row filter mirrors the drops above: X by the X flag, Y by positiveY.
  const rows = complete.rows.filter(
    (_, i) =>
      ((!spec.positiveX && !spec.nonNegativeX) || (spec.positiveX ? complete.x[i] > 0 : complete.x[i] >= 0)) &&
      (!spec.positiveY || complete.y[i] > 0),
  );
  const pointColumns = complete.columns.filter(
    (_, i) =>
      ((!spec.positiveX && !spec.nonNegativeX) || (spec.positiveX ? complete.x[i] > 0 : complete.x[i] >= 0)) &&
      (!spec.positiveY || complete.y[i] > 0),
  );
  return { xCol, yCol, xs, ys, rows, columns: pointColumns, ns, rangeExcluded, omitted };
}

/** Seq 323 — Prism's unstable-parameter check (Prism 8/9 Curve Fitting
 *  Guide, "How Prism identifies unstable parameters"): after the fit,
 *  Prism prepares the Hessian matrix — one row/column per fitted parameter,
 *  the Gauss–Newton Hessian JᵀWJ of the (weighted) sum of squares — and
 *  calls a parameter unstable when the matrix's condition number (2-norm,
 *  λmax/λmin) exceeds 10/√ε, ε = 2.22e-16 ("about 670 million"; the 10 is
 *  not a typo). It then removes the parameter that most reduces the
 *  condition, marks it unstable, and repeats until the condition is low
 *  enough. The unstable parameter's best-fit value shows "Unstable" and its
 *  CI "Very wide". The docs are silent on ties, so this implementation
 *  breaks them toward the parameter loading most on the smallest
 *  eigenvector (the direction the data constrain least), then toward the
 *  first in order. Diagnostic only — it never alters fitted values. */
export const UNSTABLE_CONDITION_THRESHOLD = 10 / Math.sqrt(Number.EPSILON);

/** Eigenvalues + eigenvectors of a symmetric matrix, by cyclic Jacobi
 *  rotations (no dependency, and the matrices here are tiny — one row per
 *  fitted parameter). `vectors` holds the eigenvectors as columns, in the
 *  same order as `values`. */
function jacobiEigh(a: number[][]): { values: number[]; vectors: number[][] } {
  const n = a.length;
  // Only eigenvalue ratios and eigenvectors are used. A common scale
  // keeps the norm and rotations representable even at extreme units.
  const scale = a.reduce((max, row) => row.reduce((m, x) => Math.max(m, Math.abs(x)), max), 0) || 1;
  const d = a.map((row) => row.map((x) => x / scale));
  const v: number[][] = a.map((row, i) => row.map((_, j) => (i === j ? 1 : 0)));
  const frob = Math.sqrt(d.flat().reduce((s, x) => s + x * x, 0));
  if (frob === 0) return { values: d.map(() => 0), vectors: v };
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += d[p][q] ** 2;
    if (Math.sqrt(off) < 1e-14 * frob) break;
    for (let p = 0; p < n; p++) {
      for (let q = p + 1; q < n; q++) {
        const apq = d[p][q];
        if (apq === 0) continue;
        const tau = (d[q][q] - d[p][p]) / (2 * apq);
        // Numerical Recipes' sign: +1 when tau >= 0 (Math.sign(0) is 0,
        // which would skip the rotation exactly when the diagonals are
        // equal — the 45° case — and leave the pair unannihilated).
        const t = (tau >= 0 ? 1 : -1) / (Math.abs(tau) + Math.sqrt(1 + tau * tau));
        const c = 1 / Math.sqrt(1 + t * t);
        const s = t * c;
        for (let k = 0; k < n; k++) {
          const dkp = d[k][p];
          const dkq = d[k][q];
          d[k][p] = c * dkp - s * dkq;
          d[k][q] = s * dkp + c * dkq;
        }
        for (let k = 0; k < n; k++) {
          const dpk = d[p][k];
          const dqk = d[q][k];
          d[p][k] = c * dpk - s * dqk;
          d[q][k] = s * dpk + c * dqk;
        }
        for (let k = 0; k < n; k++) {
          const vkp = v[k][p];
          const vkq = v[k][q];
          v[k][p] = c * vkp - s * vkq;
          v[k][q] = s * vkp + c * vkq;
        }
      }
    }
  }
  return { values: d.map((row, i) => row[i]), vectors: v };
}

/** The 2-norm condition number λmax/λmin of a symmetric Hessian. A
 *  non-positive smallest eigenvalue means the matrix is numerically
 *  singular (a Gauss–Newton Hessian is positive semidefinite, so this is
 *  rounding, not a real negative curvature) — Infinity. A single parameter
 *  is never unstable: its 1×1 condition is 1 by definition. */
export function hessianConditionNumber(hessian: number[][]): number {
  const { values } = jacobiEigh(hessian);
  if (values.length <= 1) return 1;
  const max = Math.max(...values);
  const min = Math.min(...values);
  if (!(min > 0) || !Number.isFinite(max)) return Infinity;
  return max / min;
}

/** Prism's greedy elimination on a Hessian: the parameters the data do not
 *  determine, in the order they are removed, plus the full matrix's
 *  condition number. `hessian` must be finite and square, `names` its
 *  parameters in row/column order. */
export function identifyUnstableParameters(
  hessian: number[][],
  names: string[],
): { unstable: string[]; condition: number } {
  if (hessian.length !== names.length || hessian.some((row) => row.length !== names.length))
    throw new Error("identifyUnstableParameters needs a square Hessian matching its parameter names.");
  const sub = (idx: number[]): number[][] => idx.map((i) => idx.map((j) => hessian[i][j]));
  const condition = hessianConditionNumber(hessian);
  let remaining = names.map((_, i) => i);
  let current = condition;
  const unstable: string[] = [];
  while (current > UNSTABLE_CONDITION_THRESHOLD && remaining.length > 1) {
    const { values, vectors } = jacobiEigh(sub(remaining));
    const minAt = values.indexOf(Math.min(...values));
    const small = remaining.map((_, k) => vectors[k][minAt]);
    let best: { k: number; cond: number; loading: number } | null = null;
    for (let k = 0; k < remaining.length; k++) {
      const rest = remaining.filter((_, j) => j !== k);
      const c = hessianConditionNumber(sub(rest));
      const loading = Math.abs(small[k] ?? 0);
      if (best === null) {
        best = { k, cond: c, loading };
        continue;
      }
      const tol = 1e-9 * Math.max(1, best.cond);
      if (c < best.cond - tol) best = { k, cond: c, loading };
      else if (Math.abs(c - best.cond) <= tol && loading > best.loading + 1e-9) best = { k, cond: c, loading };
    }
    unstable.push(names[remaining[best!.k]]!);
    remaining = remaining.filter((_, j) => j !== best!.k);
    current = best!.cond;
  }
  return { unstable, condition };
}

/** Run the unstable-parameter check on a fit's coefficients: flags the
 *  unstable ones (`unstable: true`) and returns their raw parameter names
 *  plus the fit's Hessian condition number (null when the check is off or
 *  there is no Hessian to check). `terms` are the fitted parameters in
 *  Hessian order; `labelTerm` maps them to the coefficients' display
 *  terms. `derived` (seq 388): a derived quantity whose source parameter
 *  is unstable carries that source's display name (`unstableSources`) —
 *  the results note names it. Prism's docs define no rule for derived
 *  values of unstable parameters, so the value itself stays reported. */
export function applyUnstableFlags(
  coefficients: RegressionCoefficient[],
  hessian: number[][] | null,
  terms: string[],
  labelTerm: (term: string) => string,
  handling: NonlinearDifficultFitHandling = "unstable",
  derived?: DerivedRow[],
): { unstableParameters: string[]; condition: number | null } {
  // The three handlings are exclusive: only "unstable" runs this check
  // ("ambiguous" has its own below, "none" reports plain values).
  if (handling !== "unstable" || hessian === null) return { unstableParameters: [], condition: null };
  const { unstable, condition } = identifyUnstableParameters(hessian, terms);
  const flagged = new Set(unstable.map(labelTerm));
  for (const c of coefficients) if (flagged.has(c.term)) c.unstable = true;
  if (derived) {
    for (const row of derived) {
      const src = (row.sources ?? []).map(labelTerm).filter((s) => flagged.has(s));
      if (src.length) row.unstableSources = src;
      else delete row.unstableSources;
    }
  }
  return { unstableParameters: unstable, condition };
}

/** Prism's ambiguity threshold (FAQ 1462): a dependency above 0.9999
 *  labels the fit ambiguous. */
export const AMBIGUOUS_DEPENDENCY_THRESHOLD = 0.9999;

/** Dependency of each fitted parameter (Prism's dependency method, FAQ 931
 *  "How dependency is calculated"): dep_i = 1 − s²/(V_ii·HH_ii), where V
 *  is the fit's covariance matrix (V_ii = SE_i²), HH the Gauss–Newton
 *  Hessian JᵀWJ, and s² = Sy.x². The FAQ's refit definition — 1 − (SE
 *  with all other parameters fixed, corrected by √(df_fixed/df_full),
 *  over SE in the full fit)² — equals this closed form: the fixed SE is
 *  s/√HH_ii, and the correction converts it to the full fit's df scale
 *  (verified against the refit on the FAQ 931 example values, Nov 23,
 *  2026). `coefficients` and the Hessian rows are in the same
 *  (spec.terms) order. Null per parameter when dependency is undefined
 *  there: no Hessian (lm fits), no Sy.x, a zero standard error
 *  (noiseless data), or a non-positive Hessian diagonal. Values are
 *  clamped to [0, 1] — the formula is exact, so anything outside it is
 *  rounding. */
export function parameterDependencies(
  hessian: number[][] | null,
  coefficients: RegressionCoefficient[],
  syx: number | null,
): (number | null)[] {
  if (hessian === null || syx == null || !Number.isFinite(syx) || syx <= 0) return coefficients.map(() => null);
  const minNormal = 2 ** -1022;
  return coefficients.map((c, i) => {
    const se = c.stdError;
    const hh = hessian[i]?.[i];
    if (se == null || !Number.isFinite(se) || se <= 0 || hh == null || !Number.isFinite(hh) || hh <= 0) return null;
    const residualVariance = syx * syx;
    const parameterVariance = se * se;
    const weightedVariance = parameterVariance * hh;
    if (residualVariance >= minNormal && parameterVariance >= minNormal && weightedVariance >= minNormal &&
        Number.isFinite(residualVariance) && Number.isFinite(weightedVariance)) {
      return Math.min(1, Math.max(0, 1 - residualVariance / weightedVariance));
    }
    // The square can overflow or underflow even when the ratio is finite.
    const scaledError = se * Math.sqrt(hh);
    const ratio = scaledError >= minNormal && Number.isFinite(scaledError)
      ? syx / scaledError
      : Math.exp(Math.log(syx) - Math.log(se) - 0.5 * Math.log(hh));
    return Math.max(0, 1 - ratio ** 2);
  });
}

/** Run the ambiguous-fit check on a fit's coefficients (seq 387): attach
 *  each parameter's dependency (`dependency`, null when undefined) and,
 *  when `handling` is "ambiguous", flag the ones whose dependency exceeds
 *  0.9999 (`ambiguous: true`) and return their raw parameter names. The
 *  other handlings never flag: "unstable" has its own check, "none"
 *  reports plain values. `terms` are the fitted parameters in Hessian
 *  order. Pass `syx` null for a robust/Poisson refit — its IRLS weights
 *  break the V↔HH relation dependency needs (vcov uses the weighted
 *  deviance while Sy.x is recomputed on the raw residuals). */
export function applyAmbiguousFlags(
  coefficients: RegressionCoefficient[],
  hessian: number[][] | null,
  terms: string[],
  syx: number | null,
  handling: NonlinearDifficultFitHandling = "unstable",
): { ambiguousParameters: string[] } {
  const dependencies = parameterDependencies(hessian, coefficients, syx);
  coefficients.forEach((c, i) => {
    c.dependency = dependencies[i] ?? null;
  });
  if (handling !== "ambiguous") return { ambiguousParameters: [] };
  const ambiguousParameters: string[] = [];
  coefficients.forEach((c, i) => {
    const d = dependencies[i];
    if (d != null && d > AMBIGUOUS_DEPENDENCY_THRESHOLD) {
      c.ambiguous = true;
      ambiguousParameters.push(terms[i]!);
    }
  });
  return { ambiguousParameters };
}
