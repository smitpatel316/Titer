// The shared standard-curve fit: Prism's "Standard curves to interpolate"
// category, a curated set that fits reliably in WebR. Linear-in-parameters
// models (line, semilog, polynomials) fit with lm(); the sigmoidal and
// hyperbola forms fit with nls(). `runNonlinearRegression` builds on this —
// one fit, one set of numbers — as do the binding (plan 16), enzyme
// inhibition (plan 17) and global-fit runners, through `fitModelSpec`.
// Upstream 1.0.7's runner is merged in here (dedup, Nov 10): the 3PL/5PL
// models, the sign-aware 4PL HillSlope start, the dose-response `dose`
// shape for curve comparison, and derived quantities with their 95% CIs
// (upstream's `fit` block). The exponential (plan 08) and enzyme (plan 09)
// models keep their `algorithm="port"` fits and X = 0 retention — upstream's
// defaults fail or drop points there.
import type { AnalysisOutcome, NonlinearModel, RegressionCoefficient, StatRow } from "../types";
import { rVec } from "../column/base";
import { evalNamedVector, type RVector } from "../webr";
import {
  CLASSIC_MODELS,
  CONCENTRATION_RETRY_FLOOR,
  ENZYME_MODELS,
  EXPONENTIAL_MODELS,
  MODEL_LABEL,
  NLS_CONTROL_TOL,
  POLYNOMIAL_MODELS,
  ecAnything,
  derivedSources,
  isPolynomialModel,
  matchParen,
  modelSpec,
  startExpressionOf,
  withNlsControl,
  type Derived,
  type DerivedRow,
  type ModelSpec,
  type NlsControl,
} from "./nonlinear-models";
import {
  AMBIGUOUS_DEPENDENCY_THRESHOLD,
  UNSTABLE_CONDITION_THRESHOLD,
  applyAmbiguousFlags,
  applyFitOptions,
  applyUnstableFlags,
  builtinBounds,
  formulaExpr,
  formulaVariables,
  globalParamBounds,
  hessianConditionNumber,
  identifyUnstableParameters,
  parameterDependencies,
  prepareFit,
  addOmitted,
  NO_OMITTED,
  startExpressions,
  type AppliedFitOptions,
  type FitOptions,
} from "./nonlinear-options";

export {
  AMBIGUOUS_DEPENDENCY_THRESHOLD,
  CLASSIC_MODELS,
  ENZYME_MODELS,
  EXPONENTIAL_MODELS,
  MODEL_LABEL,
  NLS_CONTROL_TOL,
  POLYNOMIAL_MODELS,
  UNSTABLE_CONDITION_THRESHOLD,
  applyAmbiguousFlags,
  applyFitOptions,
  applyUnstableFlags,
  builtinBounds,
  derivedSources,
  ecAnything,
  formulaExpr,
  formulaVariables,
  globalParamBounds,
  hessianConditionNumber,
  identifyUnstableParameters,
  isPolynomialModel,
  modelSpec,
  parameterDependencies,
  prepareFit,
  addOmitted,
  NO_OMITTED,
  startExpressionOf,
  startExpressions,
  withNlsControl,
  type AppliedFitOptions,
  type Derived,
  type DerivedRow,
  type FitOptions,
  type ModelSpec,
  type NlsControl,
};

/** R statements that, after `m` is fitted, compute the summary quantities
 *  (`s`, `co`, `cf`, `df`, `ss`, `sst`, `r2`, `syx`) plus the covariance
 *  (`V`), the t critical value (`q`) and a coefficient's 95% CI (`pci`) —
 *  everything the fit entries and the derived CIs need. Weighted fits use
 *  the weighted sums of squares (summary(lm)'s R² is the weighted one, so
 *  this matches it — verified in R). `e` is a table of summaries' scatter
 *  around its means, [Σ(N−1)·SD², ΣN − #means]: the fit is weighted by N
 *  and its sum of squares / degrees of freedom gain these, so the fit on
 *  the means equals the fit on the values (upstream 1.1.3) — the covariance
 *  is then the unscaled one times the adjusted SS/df. */
export function fitSummaryStatements(spec: ModelSpec, weighted = false, e?: [number, number]): string {
  // R² for lm comes from summary(); for nls we compute it from residual/total SS.
  // (A weighted lm's R² is 1 − weighted SS / weighted SST, like an nls's.)
  // A log-Y model fits log(y), so its residuals are on the log scale — its
  // total SS must be too (Round 2 Issue 38): dividing log-scale SS by a
  // raw-Y SST gives an absurd negative R² on small-Y data.
  // L1: a zero total sum of squares (constant fitted Y) makes R² undefined —
  // R's summary(lm)$r.squared returns rounding garbage there (0.4667 on
  // constant Y = 5, verified in R), so report NA instead. Exact-identical Y
  // is the test, not sst==0 alone: SST is a floating sum around a computed
  // mean, so constant Y can leave rounding dust instead of 0 (the TS mean of
  // six 0.1s gives SST ≈ 1.2e-33; a weighted or log-scale mean can dust the
  // same way), and garbage divided by dust is a wrong number. Identical
  // means on a table of summaries still carry real variation when the
  // within-group scatter e[0] > 0, so that case stays defined.
  // A no-intercept lm's R² denominator is uncentered (R's summary.lm:
  // sum(w*y²) weighted, sum(y²) unweighted), so constant nonzero Y is
  // defined there — the centered zero-SST guard applies only to
  // intercept models (Low#108). Sweep 132 extends this to weighted and
  // summary-table fits: on summaries w is N and ss already carries the
  // within scatter e[0], so the raw uncentered total is
  // sum(N*mean²)+e[0] — the same e[0] the centered denominator adds.
  const uncentered = spec.kind === "lm" && spec.noIntercept === true;
  const yExpr = spec.logY ? "log(y)" : "y";
  const r2Denom = uncentered
    ? `${weighted ? `sum(w*${yExpr}^2)` : `sum(${yExpr}^2)`}${e ? `+${e[0]}` : ""}`
    : e
      ? `sst+${e[0]}`
      : "sst";
  const r2Base =
    spec.kind === "lm" && !weighted && !e
      ? "s$r.squared"
      : uncentered
        ? `1-ss/(${r2Denom})`
        : e
          ? `1-ss/(sst+${e[0]})`
          : "1-ss/sst";
  const constantY = uncentered ? `(all(y==0)${e ? `&&${e[0]}==0` : ""})` : e ? `(all(y==y[1])&&${e[0]}==0)` : "all(y==y[1])";
  const r2 = `if((${r2Denom})==0||${constantY})NA_real_ else (${r2Base})`;
  const ss = weighted ? `sum(w*residuals(m)^2)${e ? `+${e[0]}` : ""}` : "sum(residuals(m)^2)";
  const dfExpr = e ? `df.residual(m)+${e[1]}` : "df.residual(m)";
  const sst = spec.logY
    ? weighted
      ? "sum(w*(log(y)-sum(w*log(y))/sum(w))^2)"
      : "sum((log(y)-mean(log(y)))^2)"
    : weighted
      ? "sum(w*(y-sum(w*y)/sum(w))^2)"
      : "sum((y-mean(y))^2)";
  // Seq 323 (nls only — lm objects have no $m$gradient): the Gauss–Newton
  // Hessian HGᵀHG for the unstable-parameter check. nls's gradient is
  // already √w-weighted (it is the gradient of the weighted residuals), so
  // the Hessian is the plain product — multiplying by w again would square
  // the weights (verified against an analytic Jacobian in R, Nov 22: a
  // 1/Y²-weighted 4PL's gradient rows are √w × the analytic Jacobian).
  const hessian =
    spec.kind === "nls" ? `HG<-m$m$gradient();HH<-t(HG)%*%HG;` : "";
  return (
    // L1: a fit whose coefficients came back non-finite (NA/Inf — e.g. lm()
    // at Y ~ 1e308, where R returns NA coefficients) is not a result: fail
    // the attempt so the retry ladder or the plain fit error takes over,
    // instead of reporting null estimates as a successful fit.
    `s<-summary(m);co<-s$coefficients;cf<-coef(m);if(any(!is.finite(cf)))stop("the fit produced a non-finite coefficient");` +
    `df<-${dfExpr};ss<-${ss};sst<-${sst};r2<-${r2};syx<-sqrt(ss/df);` +
    `V<-${e ? `summary(m)$cov.unscaled*ss/df` : "vcov(m)"};q<-qt(0.975,df);pci<-function(p)cf[[p]]+c(-1,1)*q*sqrt(V[p,p]);` +
    hessian +
    // A function of the coefficients and its CI by the delta method (central differences).
    `dl<-function(f){e<-f(cf);g<-sapply(names(cf),function(p){h<-1e-6*max(1,abs(cf[[p]]));a<-cf;b<-cf;a[[p]]<-a[[p]]+h;b[[p]]<-b[[p]]-h;(f(a)-f(b))/(2*h)});` +
    `s<-sqrt(drop(t(g)%*%V[names(cf),names(cf)]%*%g));c(e,e-q*s,e+q*s)};`
  );
}


/** Seq 705: profile-likelihood 95% CIs for an nls fit, as R run after
 *  fitSummaryStatements. Each free parameter is fixed at trial values
 *  while the others refit (optim over the model's deviance via
 *  setPars), and the bound is where the profiled SS crosses the
 *  extra-sum-of-squares threshold SS_min·(1 + F(1,df;0.95)/df) — the
 *  criterion Prism's profile intervals use (verified against the
 *  seq701 captures to every printed digit; the chi-square
 *  approximation does not match). A side that never crosses within
 *  the search is NA (unbounded), never a fake finite bound. Bounds
 *  are honoured by penalising out-of-bounds trial parameters.
 *  Overrides `pci()` so derived quantities defined through it (EC50,
 *  half-life, Tau…) inherit profile intervals, as Prism's do;
 *  delta-method derived CIs (`dl`) stay Wald and the notes say so.
 *  lm specs return "" — a linear model's profile interval is its
 *  Wald interval exactly. */
export function profileCiStatements(
  spec: ModelSpec,
  e?: [number, number],
  bounds?: Record<string, [number, number]>,
): string {
  if (spec.kind !== "nls") return "";
  // Bounds arrive keyed by display/term name; the profile trial
  // parameters are formula variables (the allosteric HillSlope is `h`),
  // so translate before building profBounds — keyed by term, a bound
  // never matched a trial parameter and was silently unpenalised.
  // Built-in bounds count too, intersected with the caller's.
  const vars = formulaVariables(spec);
  const effectiveBounds = globalParamBounds(spec, bounds ?? {});
  const boundEntries = spec.terms
    .flatMap((term, i) => {
      const bound = effectiveBounds[term];
      if (!bound || (!Number.isFinite(bound[0]) && !Number.isFinite(bound[1]))) return [];
      const varName = vars?.[i] ?? term;
      const [lo, hi] = bound;
      return [`${JSON.stringify(varName)}=c(${Number.isFinite(lo) ? `(${lo})` : "-Inf"},${Number.isFinite(hi) ? `(${hi})` : "Inf"})`];
    })
    .join(",");
  return (
    `prof<-list();profBounds<-list(${boundEntries});` +
    // The out-of-bounds / overflow penalty must exceed any legitimate
    // profile SS near crit: a fixed 1e100 reads as BELOW threshold once
    // SS itself passes ~1e100 (Y ~1e60), rewarding the refit for leaving
    // the bounds. Scale it to crit, capped finite so Nelder–Mead still
    // sees a (huge) number when crit*100 overflows.
    `if(df>0&&is.finite(ss)&&ss>0){crit<-ss*(1+qf(0.95,1,df)/df);pen<-min(max(1e100,crit*100),.Machine$double.xmax);pars0<-cf;e0<-${e ? e[0] : 0};` +
    `ssAt<-function(p,val){others<-setdiff(names(cf),p);` +
    `obj<-function(v){pp<-pars0;pp[[p]]<-val;if(length(others))pp[others]<-v;` +
    `for(bn in names(profBounds)){bv<-profBounds[[bn]];if(!is.null(pp[[bn]])&&(pp[[bn]]<bv[1]||pp[[bn]]>bv[2]))return(pen)};` +
    // deviance() THROWS (not NA) when trial parameters overflow the
    // model — uncaught, that killed the whole profile search and the
    // bound collapsed to wherever the first overflow happened (the
    // demo 4PL Bottom CI came out [37.3, 47.2] for Prism's profile
    // [30.7, 47.7]). Overflow is just a very bad fit: penalise it.
    `d<-tryCatch({m$m$setPars(pp);m$m$deviance()},error=function(e)NA);` +
    `if(is.finite(d+e0))d+e0 else pen};` +
    `if(!length(others))return(obj(numeric(0)));` +
    `start<-if(!is.null(profWarm[[p]]))profWarm[[p]] else pars0[others];` +
    // Nelder–Mead in SE-scaled units: BFGS's numeric gradient walks
    // into the overflow region above on badly scaled parameters
    // (Top ~122 beside HillSlope ~1) and its error path returned
    // Inf, faking an early threshold crossing. The simplex in
    // scaled units refits the demo profile to Prism's bounds.
    `sc<-sqrt(diag(V))[others];sc[!is.finite(sc)|sc<=0]<-1;` +
    `o<-tryCatch(optim(start/sc,function(u)obj(u*sc),method="Nelder-Mead",` +
    `control=list(maxit=400,reltol=1e-10)),error=function(e)NULL);` +
    `if(is.null(o)||!is.finite(o$value))return(Inf);profWarm[[p]]<<-o$par*sc;o$value};` +
    `profWarm<-list();` +
    `for(p in names(cf)){est<-cf[[p]];se<-sqrt(V[p,p]);` +
    `if(!is.finite(se)||se<=0){prof[[p]]<-c(est,est);next};` +
    // A side whose profile SS never reaches crit (the demo Top: the
    // asymptote is unidentified, Prism reports INCOMPLETE_CI) must
    // terminate as NA quickly — doubling to 1e7·SE with a full refit
    // per step took minutes in webR. 64·SE is far beyond any real
    // 95% profile bound; past it the interval is unbounded in every
    // practical sense. Bisection 18 rounds pins the bound to
    // step/262144, well under printed precision.
    `bound<-function(dir){step<-se;prev<-est;` +
    `for(k in 1:80){cand<-est+dir*step;val<-ssAt(p,cand);` +
    `if(!is.finite(val)||val>=crit){lo<-prev;hi<-cand;` +
    `for(it in 1:18){mid<-(lo+hi)/2;if(ssAt(p,mid)>=crit)hi<-mid else lo<-mid};return((lo+hi)/2)};` +
    `prev<-cand;step<-step*2;if(step>64*se)break};NA};` +
    `prof[[p]]<-c(bound(-1),bound(1))};` +
    `m$m$setPars(pars0)};` +
    `pci<-function(p)if(!is.null(prof[[p]]))prof[[p]] else cf[[p]]+c(-1,1)*q*sqrt(V[p,p]);`
  );
}

/** R statements that assign `x`/`y`, fit `m`, and compute the summary
 *  quantities — everything up to the final `c(...)`. The caller appends its
 *  own result vector, so one eval can cover the fit plus further computation
 *  on it (interpolation, comparison).
 *  `fitOverride` replaces the spec's fit assignment (the substrate-inhibition
 *  retry with its alternate Ki start). `extraAssignments` is R run after the
 *  `x`/`y` assignments and before the fit — a two-series binding fit's group
 *  indicator, or an association-then-dissociation fit's HotNM/Time0 constants. */
/**
 * Canonicalise a variable-slope 4PL fit to Prism's convention:
 * Bottom is the LOWER plateau, Top the upper, and the Hill slope's
 * sign carries the direction (positive rising, negative falling).
 *
 * The raw-concentration 4PL's Gauss-Newton path routinely lands on
 * the swapped parameterisation — Bottom ≈ 2.5, Top ≈ 0.05,
 * HillSlope ≈ −1.1 for a rising ELISA curve whose truth is
 * Bottom 0.05 / Top 2.5 / HillSlope +1.1 (reproduced Dec 25, 2026;
 * the log-X twin lands correctly). The curve is identical, but the
 * reported plateaus and slope sign are backwards against every
 * Prism result a user compares with.
 *
 * (Bottom, Top, HillSlope) → (Top, Bottom, −HillSlope) is the same
 * curve exactly, so when a fit comes back Bottom > Top we refit
 * warm-started from the swapped coefficients: the refit sits at the
 * same optimum and its SEs/CIs/covariance are the correctly
 * transformed ones, with no hand-transformed statistics. Only the
 * exact 4-parameter shape qualifies (a fixed Bottom/Top/HillSlope
 * drops out of `terms`, and the 5PL's asymmetry does not survive
 * the swap). If the refit refuses — user bounds that force the
 * swapped region — the original fit stands.
 */
export function canonicalizeSigmoidFit(spec: ModelSpec, templateFit: string): string {
  const terms = spec.terms;
  const is4pl =
    spec.kind === "nls" &&
    terms.length === 4 &&
    terms[0] === "Bottom" &&
    terms[1] === "Top" &&
    terms[3] === "HillSlope" &&
    ["EC50", "IC50", "LogEC50", "LogIC50"].includes(terms[2]!);
  if (!is4pl || !templateFit.startsWith("m<-nls(")) return "";
  const warm = warmStartFit(templateFit, "as.list(cf0)");
  if (warm === templateFit) return "";
  // Refit with the port optimizer: Gauss-Newton from the exact
  // optimum stalls on noiseless data ("singular gradient" /
  // minFactor — the same stall the retry ladder exists for), which
  // would leave the swapped fit standing. Port converges at once
  // from a zero-residual start. A template already on port (or with
  // user bounds, which imply port) is used as-is.
  const refit = warm.includes('algorithm="port"')
    ? warm
    : warm.replace(/,control=nls\.control\(maxiter=\d+(?:,tol=[^)]+)?\)\)$/, ',algorithm="port",control=nls.control(maxiter=200))');
  return (
    `cf0<-coef(m);if(isTRUE(all(is.finite(cf0)))&&isTRUE(cf0[["Bottom"]]>cf0[["Top"]])){` +
    `tmp<-cf0[["Bottom"]];cf0[["Bottom"]]<-cf0[["Top"]];cf0[["Top"]]<-tmp;` +
    `cf0[["HillSlope"]]<- -cf0[["HillSlope"]];` +
    `tryCatch({${refit}},error=function(e)NULL)};`
  );
}

export function fitStatementsForSpec(
  xs: number[],
  ys: number[],
  spec: ModelSpec,
  fitOverride?: string,
  extraAssignments = "",
  weighted = false,
  e?: [number, number],
): string {
  const fit = fitOverride ?? spec.fit;
  // The rescue (alternate-starts) fit is a loop, not an nls call —
  // canonicalise through the spec's own fit string as the template.
  const template = fit.startsWith("m<-nls(") ? fit : spec.fit;
  return (
    `x<-${rVec(xs)};y<-${rVec(ys)};${extraAssignments}${fit};` +
    canonicalizeSigmoidFit(spec, template) +
    fitSummaryStatements(spec, weighted, e)
  );
}

export function fitStatements(xs: number[], ys: number[], model: NonlinearModel, fitOverride?: string): string {
  return fitStatementsForSpec(xs, ys, modelSpec(model), fitOverride);
}

/** The named entries the fit contributes to the result vector, in order.
 *  `cl`/`ch` are the 95% CIs (estimate ± t(0.975, df)·SE — on noiseless data
 *  the SEs are 0, so the intervals collapse to the estimates; the reference
 *  tests assert that, plus genuinely nonzero widths on a noisy fixture).
 *  A 5PL's asymmetry S is above 0, so its CI is taken on its log and stays
 *  there (upstream 1.0.7). `prefix` names a second set's entries in a
 *  curve comparison (`a_`/`b_`). */
export function fitEntries(spec: ModelSpec, prefix = "", ciMethod?: "wald" | "profile"): string {
  // Positional coefficient extraction (co has one row per term, in fit order).
  const coefAssigns = spec.terms
    .map((term, i) => {
      const est = `co[${i + 1},1]`;
      const se = `co[${i + 1},2]`;
      // Seq 705: profile bounds come from pci() (overridden by
      // profileCiStatements; keyed by the formula variable name).
      const varName = formulaVariables(spec)?.[i] ?? term;
      const [lo, hi] =
        ciMethod === "profile" && spec.kind === "nls"
          ? [`pci("${varName}")[1]`, `pci("${varName}")[2]`]
          : term === "S"
            ? [`${est}*exp(-qt(0.975,df)*${se}/${est})`, `${est}*exp(qt(0.975,df)*${se}/${est})`]
            : [`${est}-qt(0.975,df)*${se}`, `${est}+qt(0.975,df)*${se}`];
      return (
        `${prefix}b${i}=${est},${prefix}se${i}=${se},${prefix}t${i}=co[${i + 1},3],` +
        `${prefix}pv${i}=co[${i + 1},4],${prefix}cl${i}=${lo},${prefix}ch${i}=${hi}`
      );
    })
    .join(",");
  const derived = spec.derived ?? [];
  const derivedAssigns = derived
    .map((d, i) => {
      const parts = [`${prefix}d${i}=${d.expr}`];
      if (d.low !== undefined && d.high !== undefined) parts.push(`${prefix}dl${i}=${d.low}`, `${prefix}dh${i}=${d.high}`);
      return parts.join(",");
    })
    .join(",");
  // Seq 323 (nls only — the Hessian statements run only there): the full
  // Hessian, row-major, so the check can read it back without a second R
  // call. lm fits carry no `hh` entries and parseFit reads `hessian: null`.
  const hessianAssigns =
    spec.kind === "nls"
      ? spec.terms.flatMap((_, i) => spec.terms.map((_, j) => `${prefix}hh${i}_${j}=HH[${i + 1},${j + 1}]`)).join(",")
      : "";
  return `${prefix}r2=r2,${prefix}df=df,${prefix}ss=ss,${prefix}syx=syx,${coefAssigns}${derivedAssigns ? "," + derivedAssigns : ""}${hessianAssigns ? "," + hessianAssigns : ""}`;
}

/** The fit's coefficients, derived quantities and goodness-of-fit rows, read
 *  out of an `evalNamedVector` result that carries `fitEntries(spec)`.
 *  `labelTerm` names the coefficients as results show them (the nonlinear
 *  runner passes `termLabel`: "HillSlope" → "Hill slope", "S" →
 *  "Asymmetry (S)"); the shared-fit consumers keep the raw terms. */
export function parseFit(
  v: RVector,
  spec: ModelSpec,
  n: number,
  labelTerm: (term: string) => string = (t) => t,
  prefix = "",
): {
  coefficients: RegressionCoefficient[];
  derived: DerivedRow[];
  stats: StatRow[];
  /** The fit's Gauss–Newton Hessian (seq 323), when the R vector carries
   *  it (nls fits); null for lm fits or when any entry is missing or
   *  non-finite. */
  hessian: number[][] | null;
} {
  const coefficients: RegressionCoefficient[] = spec.terms.map((term, i) => ({
    term: labelTerm(term),
    estimate: v[`${prefix}b${i}`] ?? null,
    stdError: v[`${prefix}se${i}`] ?? null,
    t: v[`${prefix}t${i}`] ?? null,
    p: v[`${prefix}pv${i}`] ?? null,
    low: v[`${prefix}cl${i}`] ?? null,
    high: v[`${prefix}ch${i}`] ?? null,
  }));
  const derived: DerivedRow[] = (spec.derived ?? []).map((d, i) => {
    const sources = derivedSources(d, spec.terms);
    const row: DerivedRow = {
      label: d.label,
      value: v[`${prefix}d${i}`] ?? null,
      ...(sources.length ? { sources } : {}),
    };
    if (d.low !== undefined && d.high !== undefined) {
      row.low = v[`${prefix}dl${i}`] ?? null;
      row.high = v[`${prefix}dh${i}`] ?? null;
    }
    return row;
  });
  const stats: StatRow[] = [
    { label: "R squared", value: v[`${prefix}r2`] },
    { label: "Sy.x", value: v[`${prefix}syx`] },
    { label: "Sum of squares", value: v[`${prefix}ss`] },
    { label: "Degrees of freedom", value: v[`${prefix}df`] },
    { label: "N", value: n },
  ];
  const hessian: number[][] | null =
    spec.kind === "nls"
      ? (() => {
          const rows: number[][] = [];
          for (let i = 0; i < spec.terms.length; i++) {
            const row: number[] = [];
            for (let j = 0; j < spec.terms.length; j++) {
              const e = v[`${prefix}hh${i}_${j}`];
              if (e == null || !Number.isFinite(e)) return null;
              row.push(e);
            }
            rows.push(row);
          }
          return rows;
        })()
      : null;
  return { coefficients, derived, stats, hessian };
}

export interface NonlinearFit {
  coefficients: RegressionCoefficient[];
  derived: DerivedRow[];
  stats: StatRow[];
  /** The exact R code that was evaluated (for debugging). */
  rCode: string;
  /** True when the primary fit failed and the alternate-start retry
   *  (substrate inhibition's Ki) converged instead — the runner notes it. */
  retried?: boolean;
  /** Which retry converged, when `retried` is true — the `method` of the
   *  winning `retryFits` entry ("port", "relaxed tolerance", …). The
   *  runner names it in the result note. */
  retryMethod?: string;
  /** Seq 323: the fit's Hessian condition number (2-norm), when the fit
   *  is nonlinear and the check ran. */
  hessianCondition?: number;
  /** Seq 323: the parameters the data do not determine (raw term names),
   *  when the check ran and found any. */
  unstableParameters?: string[];
  /** Seq 387: the parameters whose dependency exceeds 0.9999 (raw term
   *  names), when the ambiguous-fit handling ran and found any. */
  ambiguousParameters?: string[];
}

/** Warm-start an nls fit string from the current fit (seq 200): replace
 *  the spec's `start=list(...)` with `start=as.list(coef(m))`, so an IRLS
 *  refit starts from the previous round's coefficients instead of the
 *  data-derived starts. lm strings have no start list and pass through
 *  unchanged. The start list after applyFitOptions holds exactly the free
 *  parameters, in formula order — which is exactly what coef(m) names, in
 *  the same order — so bounds (positional lower/upper vectors) stay
 *  aligned. Without this, the Poisson refit re-runs nls from its cold
 *  starts under the 1/fitted weights and stalls ("false convergence"). */
export function warmStartFit(call: string, startExpr = "as.list(coef(m))"): string {
  const yAt = call.indexOf("y~");
  const startAt = yAt < 0 ? -1 : call.indexOf(",start=", yAt);
  if (startAt < 0) return call;
  const rest = call.slice(startAt + 7);
  if (rest.startsWith("local(")) {
    // The growth models start from a local block (Round 2 Issue 37): the
    // whole block — setup statements and all — is replaced by the previous
    // fit's coefficients, exactly as for a list(...) start. Without this
    // the IRLS refit cold-starts under the weights and stalls.
    const closeAt = matchParen(rest, 5);
    if (closeAt < 0) return call;
    return `${call.slice(0, startAt + 7)}as.list(coef(m))${rest.slice(closeAt + 1)}`;
  }
  if (!rest.startsWith("list(") && !rest.startsWith("c(")) return call;
  const closeAt = matchParen(rest, rest.indexOf("("));
  if (closeAt < 0) return call;
  return `${call.slice(0, startAt + 7)}${startExpr}${rest.slice(closeAt + 1)}`;
}

/** R that refits `m` by iteratively reweighted least squares (seq 200):
 *  robust (Tukey biweight) or Poisson (weights 1/fitted). `weightedFit`
 *  is the fit assignment that reads R variable `w` (the current weights);
 *  `initialFit` the fit as first run (base weights, if any). The base
 *  weights (`wb` — the user's weighting scheme when set, else 1) multiply
 *  the IRLS weights each round, so a weighted robust/Poisson fit composes
 *  with the weighting scheme. A refit that errors keeps the previous `m`
 *  (the assignment never completed); non-finite coefficients restore the
 *  initial fit. At most 25 rounds, stopping when the coefficients move
 *  less than 1e-6 relative. The two methods:
 *  - robust: residuals scaled by 1.4826·MAD, Tukey biweight c = 4.685
 *    (Prism's robust regression; 95% efficient at the Gaussian). Points
 *    further than c·scale get weight 0; a zero scale (an exact fit) keeps
 *    the least-squares fit.
 *  - Poisson: weights 1/fitted (fitted clamped at 1e-6, so a zero or
 *    negative fitted value cannot make an infinite weight). For a direct
 *    mean model the weighted-LS score with weights 1/μ is the Poisson
 *    score, so the fixed point is the Poisson MLE (verified against
 *    scipy's MLE in Python). Not for log-Y models: their fitted values
 *    are log-scale, so 1/fitted would weight by 1/log(y_hat) — refused
 *    before R runs (see fitModelSpec), with a stop() backstop here. */
function irlsLoop(
  weightedFit: string,
  initialFit: string,
  method: "robust" | "poisson",
  baseWeights: string,
  /** A log-Y model fits log(y): its fitted values are log-scale, so a
   *  Poisson 1/fitted weight would be 1/log(y_hat) — meaningless (and
   *  negative when y_hat < 1). fitModelSpec refuses Poisson on log-Y
   *  models before R runs; this stop is the backstop so the generated R
   *  can never silently emit those weights (Round 2 Issue 38). */
  logY = false,
): string {
  const update =
    method === "robust"
      ? `r<-residuals(m);s<-1.4826*median(abs(r-median(r)));if(!is.finite(s)||s==0)break;` +
        `u<-r/(4.685*s);wr<-(1-pmin(u^2,1))^2;`
      : logY
        ? `stop("Poisson fits are not supported for log-Y models")`
        : `mu<-fitted(m);mu[mu<1e-6]<-1e-6;wr<-1/mu;`;
  return (
    `${baseWeights};` +
    `for(it in 1:25){cf0<-coef(m);if(any(!is.finite(cf0)))break;${update}w<-wb*wr;` +
    `ok<-tryCatch({${weightedFit};TRUE},error=function(e)FALSE);if(!ok)break;` +
    // A refit that produced non-finite coefficients is discarded — but
    // the initial fit reads `w` when the user weighted, and `w` is now
    // the last IRLS weights, so restore the base weights first.
    `cf1<-coef(m);if(any(!is.finite(cf1))){w<-wb;${initialFit};break};` +
    `if(max(abs(cf1-cf0)/pmax(1,abs(cf0)))<1e-6)break};`
  );
}

/** Choose the converged sigmoid retry with the smallest residual sum of
 *  squares. A concentration fit stuck at the numerical floor has not found
 *  a midpoint. A user-supplied bound may legitimately constrain it. */
export function residualRetry(spec: ModelSpec, weighted: boolean, ec50Lower?: number, e?: [number, number]) {
  const candidates = spec.retryFits?.filter((attempt) => attempt.compareResiduals);
  if (!candidates?.length) return undefined;
  const fits = candidates.map(({ fit }) => `{${fit}}`).join(",");
  const rejectFloor = spec.terms.includes("EC50") && !Number.isFinite(ec50Lower)
    ? `if(cf[["EC50"]]<=${CONCENTRATION_RETRY_FLOOR}*(1+sqrt(.Machine$double.eps)))stop("the midpoint reached the numerical bound");`
    : "";
  return {
    fit:
      `bestM<-NULL;bestSS<-Inf;` +
      `for(candidate in expression(${fits})){` +
      `ok<-tryCatch({eval(candidate);${fitSummaryStatements(spec, weighted, e)}${rejectFloor}is.finite(ss)},error=function(e)FALSE);` +
      `if(ok&&ss<bestSS){bestM<-m;bestSS<-ss}};` +
      `if(is.null(bestM))stop("no alternate sigmoid start converged to a usable fit");m<-bestM`,
    method: candidates[0].method,
  };
}

/** Fit a model spec (not necessarily one of the curated nonlinear models)
 *  and return its coefficients, derived quantities and goodness-of-fit rows —
 *  one R call per attempt: the primary, then each `retryFits` entry in
 *  order until one converges. The binding runners (plan 16) fit their own
 *  specs through this, so there is exactly one nls call site in the repo.
 *  A robust/Poisson method (seq 200) refits by IRLS inside the same R call
 *  (see irlsLoop); R² and the sum of squares are then computed on the raw
 *  residuals, not the IRLS weights. */
export async function fitModelSpec(
  xs: number[],
  ys: number[],
  spec: ModelSpec,
  extraAssignments = "",
  labelTerm: (term: string) => string = (t) => t,
  options?: FitOptions,
): Promise<NonlinearFit> {
  const problem = spec.fitProblem?.(xs, ys, options ?? {});
  if (problem) throw new Error(problem);
  const method = options?.fitMethod ?? "least-squares";
  // A Poisson fit weights by 1/fitted, but a log-Y model's fitted values
  // are log(y_hat) — 1/log(y_hat) is not a Poisson weight (and goes
  // negative when y_hat < 1). Refuse it plainly instead of fitting
  // nonsense (Round 2 Issue 38); robust IRLS on log-Y models is fine
  // (its weights come from the log-scale residuals).
  if (method === "poisson" && spec.logY)
    throw new Error(
      "Poisson fitting is not supported for log-Y models — the Poisson weights 1/fitted would be 1/log(Y), not 1/Y. Fit the model on the raw Y scale instead.",
    );
  if (options?.ciMethod === "profile" && method !== "least-squares")
    throw new Error(
      "Profile-likelihood confidence intervals assume least-squares fitting — switch the fitting method to least squares, or the CI method to Wald.",
    );
  const applied = applyFitOptions(spec, options ?? {});
  const eff = applied.spec;
  const extra = extraAssignments + applied.extraAssignments;
  const weighted = !!(options?.weights);
  // A table of summaries is fitted by N-weighted least squares only: robust
  // and Poisson refits need the values themselves.
  const summaryE = options?.summaryE;
  if (summaryE && method !== "least-squares")
    throw new Error("Robust and Poisson fitting need the values themselves: a table of summaries holds each data set's mean, SD and N.");
  // The weights-reading variant of the spec: when the user weighted, the
  // effective spec already reads `w`; otherwise it is the same spec with
  // weights appended (the dummy vector's assignment is discarded — the
  // loop assigns `w` itself).
  const appliedW =
    method === "least-squares"
      ? undefined
      : options?.weights
        ? applied
        : applyFitOptions(spec, { ...options, weights: [0] });
  // Robust/Poisson: include the alternate-start (compareResiduals)
  // retries too — for raw-concentration sigmoids with x = 0 they are
  // the only rungs whose formula evaluates (plogis form); excluding
  // them made every robust 4PL-x fit with a zero concentration fail.
  const retries = (eff.retryFits ?? []).filter(
    (attempt) => method !== "least-squares" || !attempt.compareResiduals,
  );
  const rescue = method === "least-squares" ? residualRetry(eff, weighted, options?.bounds?.EC50?.[0], summaryE) : undefined;
  const attempts = [undefined, ...retries, ...(rescue ? [rescue] : [])];
  let lastErr: unknown;
  for (let j = 0; j < attempts.length; j++) {
    const attempt = attempts[j];
    let rCode: string;
    if (method === "least-squares") {
      rCode =
        `${fitStatementsForSpec(xs, ys, eff, attempt?.fit, extra, weighted, summaryE)}` +
        `${options?.ciMethod === "profile" ? profileCiStatements(eff, summaryE, options?.bounds) : ""}` +
        `c(${fitEntries(eff, "", options?.ciMethod)})`;
    } else {
      const wSpec = appliedW!.spec;
      // Warm-start each IRLS refit from the previous round's coefficients
      // (see warmStartFit) — cold starts stall under the IRLS weights.
      const weightedTemplate = j === 0 ? wSpec.fit : wSpec.retryFits![j - 1].fit;
      const weightedFit = warmStartFit(weightedTemplate);
      const initialFit = attempt?.fit ?? eff.fit;
      // R² and the sum of squares are computed on the fitted scale: a
      // log-Y model's residuals are log-scale, so its SST is log-scale
      // too (Round 2 Issue 38 — the old code divided log-scale SS by a
      // raw-Y SST here).
      rCode =
        `x<-${rVec(xs)};y<-${rVec(ys)};${extra}${initialFit};` +
        canonicalizeSigmoidFit(eff, initialFit.startsWith("m<-nls(") ? initialFit : eff.fit) +
        irlsLoop(weightedFit, initialFit, method, options?.weights ? "wb<-w" : "wb<-rep(1,length(x))", eff.logY) +
        // Sweep 173: re-canonicalise after the IRLS refits — they can
        // land on the swapped Bottom > Top parameterisation even when
        // the initial fit was canonical. The template is the weighted
        // fit (reads the final IRLS weights in `w`), so the refit
        // stays on the robust/Poisson optimum, not least squares.
        canonicalizeSigmoidFit(eff, weightedTemplate) +
        fitSummaryStatements(eff, false) +
        // Same R² denominator and constant-Y guard as
        // fitSummaryStatements (uncentered for no-intercept, sweep
        // 133) — this recomputation must not undo either.
        irlsR2Statements(eff) +
        `c(${fitEntries(eff)})`;
    }
    try {
      const v = await evalNamedVector(rCode);
      // N is the values' count: the Ns' sum on a table of summaries, the
      // points' count otherwise.
      const n = summaryE ? options!.weights!.reduce((a, b) => a + b, 0) : xs.length;
      const { coefficients, derived, stats, hessian } = parseFit(v, eff, n, labelTerm);
      // Seq 323: the unstable-parameter check, on by default — the
      // coefficients it flags carry `unstable: true` into the results.
      const { unstableParameters, condition } = applyUnstableFlags(
        coefficients,
        hessian,
        eff.terms,
        labelTerm,
        options?.difficultFitHandling ?? "unstable",
        derived,
      );
      // Dependency is computed on every least-squares fit (the Diagnostics
      // option only controls whether it is shown); a robust/Poisson refit
      // passes null, so its coefficients carry no dependency.
      const syx = stats.find((s) => s.label === "Sy.x")?.value ?? null;
      const { ambiguousParameters } = applyAmbiguousFlags(
        coefficients,
        hessian,
        eff.terms,
        method === "least-squares" ? syx : null,
        options?.difficultFitHandling ?? "unstable",
      );
      return {
        coefficients,
        derived,
        stats,
        rCode,
        ...(attempt ? { retried: true, retryMethod: attempt.method } : {}),
        ...(condition != null ? { hessianCondition: condition } : {}),
        ...(unstableParameters.length ? { unstableParameters } : {}),
        ...(ambiguousParameters.length ? { ambiguousParameters } : {}),
      };
    } catch (err) {
      if (!rescue || attempt !== rescue) lastErr = err;
    }
  }
  throw lastErr;
}

/** R statements recomputing ss/sst/r2/syx after an IRLS (robust /
 *  Poisson) refit, on the fitted scale (log-Y: log scale). Sweep 133:
 *  a no-intercept model keeps the UNCENTERED denominator here too —
 *  the recomputation used to revert to the centered SST, so constant
 *  nonzero Y (y = 2,2,2 through the origin, true uncentered
 *  R² = 0.857143) read NA and every other no-intercept robust fit
 *  reported the wrong R², undoing fitSummaryStatements' Low#108 fix.
 *  The constant guard follows the denominator: all-zero fitted Y. */
export function irlsR2Statements(spec: Pick<ModelSpec, "logY" | "noIntercept">): string {
  const yExpr = spec.logY ? "log(y)" : "y";
  if (spec.noIntercept === true) {
    return (
      `ss<-sum(residuals(m)^2);sst<-sum(${yExpr}^2);` +
      `r2<-if(sst==0||all(${yExpr}==0))NA_real_ else 1-ss/sst;syx<-sqrt(ss/df);`
    );
  }
  return (
    `ss<-sum(residuals(m)^2);sst<-sum((${yExpr}-mean(${yExpr}))^2);` +
    `r2<-if(sst==0||all(y==y[1]))NA_real_ else 1-ss/sst;syx<-sqrt(ss/df);`
  );
}

/** The nls non-convergence message, shared by both runners — it names the
 *  model, so a failure on an exponential curve says which one. */
export function fitError(err: unknown, model?: NonlinearModel): AnalysisOutcome {
  const which = model ? ` ("${MODEL_LABEL[model]}")` : "";
  // Plan 29: a segmental fit fails only on degenerate X (the breakpoint
  // is profiled, not iterated) — say what it needs, and point curved
  // data at the polynomials.
  const hint =
    model === "segmental-linear"
      ? " It needs X values on both sides of a breakpoint; for smoothly curved data, try a polynomial instead."
      : "";
  return {
    error: `This curve${which} could not be fitted to these data (${err instanceof Error ? err.message : String(err)}).${hint} Try another model or Y data set.`,
  };
}

