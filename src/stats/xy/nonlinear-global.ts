// Multi-curve global fitting, curve comparison (extra sum-of-squares F test), and model comparison.
import type {
  AnalysisOutcome,
  Column,
  FitRow,
  NonlinearModel,
  NonlinearRegressionParams,
  RegressionCoefficient,
  StatRow,
} from "../types";
import { describe, pRow, rVec } from "../column/base";
import { num } from "../../lib/format";
import { evalNamedVector, type RVector } from "../webr";
import { type Weights } from "./summaries";
import {
  applyFitOptions,
  applyAmbiguousFlags,
  applyUnstableFlags,
  fitEntries,
  fitError,
  fitModelSpec,
  fitStatementsForSpec,
  formulaExpr,
  formulaVariables,
  globalParamBounds,
  MODEL_LABEL,
  modelSpec,
  parseFit,
  prepareFit,
  addOmitted,
  NO_OMITTED,
  residualRetry,
  startExpressions,
  withNlsControl,
  type DerivedRow,
  type ModelSpec,
} from "./nonlinear-fit";
import {
  runGlobalFit,
  type GlobalFitResult,
  type GlobalFitSeries,
  type GlobalModelDef,
  type GlobalParamDef,
} from "./global-fit";
// The overlay's closed-form evaluator, reused for a global fit's per-series
// R² (the fit and the overlay can never disagree). This closes an import
// cycle with fitted-curve.ts (it imports termLabel/positiveXOnly from here),
// which is safe: both sides only call across it inside function bodies,
// never at module top level.
import { evaluate as evaluateCurve } from "../../views/graphs/fitted-curve";

import {
  aicc,
  assembleResult,
  defaultSharedParams,
  detectRoutOutliers,
  excludeRoutOutliers,
  fitRange,
  isTwoSiteCompetition,
  midpointLabel,
  nestedPair,
  nlsControlOf,
  numericBounds,
  rangeNotes,
  omittedNotes,
  retryChain,
  routNotes,
  termLabel,
  unstableNote,
  ambiguousNote,
  type CurveOutlier,
} from "./nonlinear-helpers";

/** A global fit's coefficients for one series: shared parameters as fitted,
 *  per-series parameters with their ` (Series)` suffix stripped, other
 *  series' parameters dropped. Multi-Y and curve-comparison fits name
 *  per-series terms with a `Series — ` prefix instead ("Control — Top"):
 *  the prefix is stripped the same way, and other series' prefixed terms
 *  are dropped. The overlays draw one curve per series from these. `sets`
 *  is the fit's series list (a display term like "Asymmetry (S)" ends in a
 *  parenthesis too, so only a suffix naming a series counts). */
export function coefficientsForSet(
  coefficients: RegressionCoefficient[],
  setName: string,
  sets: string[],
): RegressionCoefficient[] {
  const out: RegressionCoefficient[] = [];
  for (const c of coefficients) {
    const prefix = `${setName} — `;
    if (c.term.startsWith(prefix)) {
      out.push({ ...c, term: c.term.slice(prefix.length) });
      continue;
    }
    if (sets.some((s) => s !== setName && c.term.startsWith(`${s} — `))) continue;
    const own = ` (${setName})`;
    if (c.term.endsWith(own)) {
      out.push({ ...c, term: c.term.slice(0, -own.length) });
      continue;
    }
    if (sets.some((s) => s !== setName && c.term.endsWith(` (${s})`))) continue;
    out.push(c);
  }
  return out;
}

/** R comparing two data sets' curves (`x0`, `y0` and `x1`, `y1`): each fitted on its own
 *  (the full model), then the reduced one — the midpoint shared, or one curve for both —
 *  and the extra sum-of-squares F test between them. (Upstream 1.0.7's comparison,
 *  re-pointed onto the shared fit layer: each set is fitted with the spec's own fit
 *  string, and its entries are captured with its prefix before the next fit.) */
export function comparisonRCode(
  spec: ModelSpec,
  s0: { xs: number[]; ys: number[] },
  s1: { xs: number[]; ys: number[] },
  compare: "ec50" | "all",
  w0?: Weights,
  w1?: Weights,
): string {
  const { expr, midpoint } = spec.dose!;
  // On a table of summaries each set is fitted on its means, weighted by
  // its N, with its scatter added to the sums of squares and degrees of
  // freedom (upstream 1.1.3) — the reduced fit pools both sets' weights.
  const weighted = !!(w0 && w1);
  const effSpec = weighted ? applyFitOptions(spec, { weights: [0] }).spec : spec;
  // Every parameter but the shared midpoint, one per data set (`g`).
  const own = spec.terms.filter((t) => t !== midpoint);
  const indexed = own.reduce((e, t) => e.replace(new RegExp(`\\b${t}\\b`, "g"), `${t}[g]`), expr);
  // 1.8: a normalized 3PL has no own parameter at all (its only term is
  // the midpoint) — the start list is just the midpoint, with no leading
  // comma (`list(,LogEC50=s)` is invalid R).
  const startParts = [
    ...own.map((t) => `${t}=c(c0[["${t}"]],c1[["${t}"]])`),
    `${midpoint}=s`,
  ];
  const start = startParts.join(",");
  // The shared midpoint starts between the two, else at either one's (curves far apart
  // may converge only from there); the best of the fits that converge is kept.
  const reduced =
    compare === "all"
      ? `x<-c(x0,x1);y<-c(y0,y1);${weighted ? "w<-c(w0,w1);" : ""}${effSpec.fit}`
      : `x<-c(x0,x1);y<-c(y0,y1);${weighted ? "w<-c(w0,w1);" : ""}g<-rep(1:2,c(length(x0),length(x1)));c0<-coef(m0);c1<-coef(m1)\n` +
        `ms<-lapply(c(mean(c(c0[["${midpoint}"]],c1[["${midpoint}"]])),c0[["${midpoint}"]],c1[["${midpoint}"]]),` +
        `function(s)tryCatch(nls(y~${indexed},${weighted ? "weights=w," : ""}start=list(${start}),control=nls.control(maxiter=200)),error=function(e)tryCatch(nls(y~${indexed},${weighted ? "weights=w," : ""}start=list(${start}),control=nls.control(maxiter=200,tol=1e-3)),error=function(e2)NULL)))\n` +
        `ms<-Filter(Negate(is.null),ms);if(!length(ms))stop("no fit with a shared midpoint")\n` +
        `m<-ms[[which.min(sapply(ms,function(f)${weighted ? "sum(w*residuals(f)^2)" : "sum(residuals(f)^2)"}))]]`;
  // One set's fit, captured with its prefix (`a`/`b`) before the next fit overwrites `m`.
  // Each set runs the spec's retry ladder (retryChain), not just the
  // primary — a model whose primary stalls on a noiseless curve but whose
  // retry converges (agonist-3pl-normalized-logx) used to fail the whole
  // comparison here.
  const setBlock = (xVar: string, yVar: string, prefix: string, w?: Weights) =>
    `x<-${xVar};y<-${yVar};${w ? `w<-${rVec(w.w)};` : ""}${retryChain(effSpec, weighted, undefined, w?.e)};` +
    `${prefix.replace(/_$/, "")}<-c(${fitEntries(effSpec, prefix)});`;
  // The F test's sums of squares and degrees of freedom carry each set's
  // scatter (a weighted residual sum plus its e, per set).
  const ssf = weighted
    ? `ssf<-sum(w0*residuals(m0)^2)+${w0!.e[0]}+sum(w1*residuals(m1)^2)+${w1!.e[0]};dff<-df.residual(m0)+${w0!.e[1]}+df.residual(m1)+${w1!.e[1]}`
    : `ssf<-sum(residuals(m0)^2)+sum(residuals(m1)^2);dff<-df.residual(m0)+df.residual(m1)`;
  const ssr = weighted
    ? `ssr<-sum(w*residuals(m)^2)+${w0!.e[0] + w1!.e[0]};dfr<-df.residual(m)+${w0!.e[1] + w1!.e[1]}`
    : `ssr<-sum(residuals(m)^2);dfr<-df.residual(m)`;
  return (
    `x0<-${rVec(s0.xs)};y0<-${rVec(s0.ys)};x1<-${rVec(s1.xs)};y1<-${rVec(s1.ys)};` +
    `${weighted ? `w0<-${rVec(w0!.w)};w1<-${rVec(w1!.w)};` : ""}` +
    `${setBlock("x0", "y0", "a_", w0)}m0<-m;${setBlock("x1", "y1", "b_", w1)}m1<-m;${reduced}\n` +
    `${ssf}\n${ssr};Fc<-((ssr-ssf)/(dfr-dff))/(ssf/dff)\n` +
    `c(a,b,F=Fc,dfn=dfr-dff,dfd=dff,p=pf(Fc,dfr-dff,dff,lower.tail=FALSE))`
  );
}

/** Low#195: the single-fit retry sequence (primary, each `retryFits` entry,
 *  then the residual rescue) inside one R call, so a comparison cannot fail
 *  on a model the single fit succeeds on. `capture` (R assigning the fit's
 *  entries) runs inside the try, after the fit statements. A spec with no
 *  retries keeps the bare statements — byte-identical R, same errors. On
 *  total failure the LAST attempt's error message is re-raised. */
function fitAttemptChain(
  xs: number[],
  ys: number[],
  spec: ModelSpec,
  wAssign: string,
  weighted: boolean,
  capture: string,
): string {
  const rescue = residualRetry(spec, weighted);
  const fits: (string | undefined)[] = [
    undefined,
    ...(spec.retryFits ?? []).filter((a) => !a.compareResiduals).map((a) => a.fit),
    ...(rescue ? [rescue.fit] : []),
  ];
  if (fits.length < 2) return `${fitStatementsForSpec(xs, ys, spec, undefined, wAssign, weighted)}${capture}`;
  const blocks = fits
    .map(
      (fit, j) =>
        `${j === 0 ? "okI<-FALSE;emI<-\"\";" : "if(!okI)"}tryCatch({${fitStatementsForSpec(xs, ys, spec, fit, wAssign, weighted)}${capture}okI<-TRUE},error=function(e){emI<<-conditionMessage(e);NULL});`,
    )
    .join("");
  return `${blocks}if(!okI)stop(emI);`;
}

/** R fitting two models to the same points and comparing them: each fit's
 *  entries (prefixed `a_`/`b_`), then the extra-sum-of-squares F test (only
 *  when the pair is nested — `nested` says which fit is simpler and by how
 *  many parameters) and both AICc values. */
export function compareModelsRCode(
  xs: number[],
  ys: number[],
  specA: ModelSpec,
  specB: ModelSpec,
  weights: number[] | undefined,
  nested: { simplerIsA: boolean; dfn: number } | null,
): string {
  const wAssign = weights ? `w<-${rVec(weights)};` : "";
  const weighted = !!weights;
  const codeA = fitAttemptChain(xs, ys, specA, wAssign, weighted, "ssA<-ss;dfA<-df;vA<-c(" + fitEntries(specA, "a_") + ");");
  const codeB = fitAttemptChain(xs, ys, specB, wAssign, weighted, "ssB<-ss;dfB<-df;vB<-c(" + fitEntries(specB, "b_") + ");");
  const fTest = nested
    ? `ssS<-ss${nested.simplerIsA ? "A" : "B"};ssC<-ss${nested.simplerIsA ? "B" : "A"};dfC<-df${nested.simplerIsA ? "B" : "A"};` +
      `Fc<-((ssS-ssC)/${nested.dfn})/(ssC/dfC);p<-pf(Fc,${nested.dfn},dfC,lower.tail=FALSE);`
    : `Fc<-NA_real_;p<-NA_real_;dfC<-NA_real_;`;
  return (
    `${codeA}` +
    `${codeB}` +
    `n<-length(x);` +
    // AICc counts the residual variance (k = p + 1, matching AIC(m) —
    // Round 2 Issue 62), and a log-Y model fits log(y), so its AICc is
    // on the log scale: the Jacobian of the log transform, 2·Σ ln y,
    // puts it on the raw-Y scale before comparing (Burnham & Anderson) —
    // without it ΔAICc is biased by ≈2Σln y (Round 2 Issue 38).
    `aicc<-function(ss,n,k) if(n-k-1>0) n*log(ss/n)+2*k+2*k*(k+1)/(n-k-1) else NA_real_;` +
    `aiccA<-aicc(ssA,n,${specA.terms.length + (specA.profiled ?? 0) + 1})${specA.logY ? "+2*sum(log(y))" : ""};aiccB<-aicc(ssB,n,${specB.terms.length + (specB.profiled ?? 0) + 1})${specB.logY ? "+2*sum(log(y))" : ""};` +
    fTest +
    `c(vA,vB,F=Fc,dfn=${nested ? nested.dfn : 0},dfd=dfC,p=p,aiccA=aiccA,aiccB=aiccB,ssA=ssA,ssB=ssB)`
  );
}

/** Two models fitted to the same data and compared (plan 26): the
 *  coefficients table reports the primary model; the comparison model's
 *  sum of squares, the F test (nested pairs only) and both AICc values are
 *  stats rows. */
export async function compareModels(
  params: NonlinearRegressionParams,
  model: NonlinearModel,
  spec: ModelSpec,
  first: { xCol: Column; yCol: Column; xs: number[]; ys: number[]; rows: number[]; rangeExcluded?: number; omitted?: { x: number; y: number; xRule: "positive" | "nonnegative" | null } },
  xCol: Column,
  weights: number[] | undefined,
  titles: (string | null)[],
  columns: Column[],
): Promise<AnalysisOutcome> {
  const otherModel = params.compareModel!;
  // Validate the comparison model before R sees it: it needs its own
  // points (positive X, enough of them) — otherwise R fails cryptically
  // ("subscript out of bounds", "NA/NaN/Inf in 'x'"). And both models
  // must fit the SAME points, or the F test / AICc compare different data.
  const preparedB = prepareFit(columns, params.y, otherModel, 0, undefined, fitRange(params), params?.yColumn, params?.replicates ?? "each");
  if ("error" in preparedB) return preparedB;
  if (
    preparedB.xs.length !== first.xs.length ||
    preparedB.xs.some((x, i) => x !== first.xs[i])
  )
    return {
      error:
        `“${MODEL_LABEL[otherModel]}” cannot be compared with “${MODEL_LABEL[model]}” — they need different ` +
        `points (one drops X the other keeps), so the comparison would not be on the same points.`,
    };
  // The comparison model gets the same spec options as a primary fit: [L]
  // for homologous competition (its equation leaves R variable L unbound
  // without it) and the Cheng–Prusoff divisor for a Fit-Ki comparison.
  const ligand = params.ligandConcentration;
  const ligandKd = params.ligandKd;
  const validPositive = (v: number | undefined) => v != null && Number.isFinite(v) && v > 0;
  if (otherModel === "homologous-competition-logx" && !validPositive(ligand))
    return {
      error:
        "Enter the radioligand concentration [L] (greater than 0, in the same units as X) to fit the homologous competition model.",
    };
  const wantsKiB =
    params.fitKi === true && (otherModel === "inhibitor-3pl-logx" || isTwoSiteCompetition(otherModel));
  const kiDivisorB =
    wantsKiB && validPositive(ligand) && validPositive(ligandKd) ? 1 + ligand! / ligandKd! : undefined;
  const specB = modelSpec(otherModel, {
    ...(kiDivisorB != null ? { kiDivisor: kiDivisorB } : {}),
    ...(otherModel === "homologous-competition-logx" ? { ligandConcentration: ligand } : {}),
    // A centered comparison centers both models the same way.
    ...(params.centered === true ? { centered: true } : {}),
  });
  // Seq 200: the comparison model takes the same convergence control as
  // the primary (the primary's spec was rewritten by the runner).
  for (const fitSpec of [spec, specB]) {
    const problem = fitSpec.fitProblem?.(first.xs, first.ys, { weights });
    if (problem) return { error: problem };
  }
  const controlB = nlsControlOf(params);
  const specBEff = controlB ? withNlsControl(specB, controlB) : specB;
  // Both fits take the weights (R3-12): the summary code already weighted
  // the sums of squares, but the lm()/nls() calls themselves were
  // unweighted — wrong estimates and invalid F-test / AICc values.
  const effA = applyFitOptions(spec, { weights }).spec;
  const effB = applyFitOptions(specBEff, { weights }).spec;
  const nested = nestedPair(model, otherModel);
  const dfn = nested
    ? Math.abs(effA.terms.length + (effA.profiled ?? 0) - (effB.terms.length + (effB.profiled ?? 0)))
    : 0;
  const nestedValid = nested !== null && dfn > 0;
  let v: RVector;
  try {
    v = await evalNamedVector(
      compareModelsRCode(
        first.xs,
        first.ys,
        effA,
        effB,
        weights,
        nestedValid ? { simplerIsA: nested!.simpler === model, dfn } : null,
      ),
    );
  } catch (err) {
    return fitError(err, model);
  }
  const parsedA = parseFit(v, effA, first.xs.length, termLabel, "a_");
  // Seq 323: the primary model's fit carries the unstable-parameter check.
  const { condition: conditionA } = applyUnstableFlags(
    parsedA.coefficients,
    parsedA.hessian,
    effA.terms,
    termLabel,
    params?.difficultFitHandling ?? "unstable",
    parsedA.derived,
  );
  // Seq 387: and the ambiguous-fit check — dependency needs Sy.x, and a
  // robust/Poisson refit passes null (its IRLS weights break the V↔HH
  // relation), so its coefficients carry no dependency.
  applyAmbiguousFlags(
    parsedA.coefficients,
    parsedA.hessian,
    effA.terms,
    (params?.fitMethod ?? "least-squares") === "least-squares"
      ? (parsedA.stats.find((s) => s.label === "Sy.x")?.value ?? null)
      : null,
    params?.difficultFitHandling ?? "unstable",
  );
  const aiccA = v.aiccA ?? null;
  const aiccB = v.aiccB ?? null;
  const delta = aiccA != null && aiccB != null ? aiccA - aiccB : null;
  const stats: StatRow[] = [
    ...(nestedValid
      ? [
          { label: "F", value: v.F ?? null },
          { label: "DFn", value: v.dfn ?? null },
          { label: "DFd", value: v.dfd ?? null },
          pRow("P value", v.p ?? null),
        ]
      : []),
    { label: "AICc", value: aiccA },
    { label: "ΔAICc (primary − comparison)", value: delta },
    { label: "Sum of squares (comparison model)", value: v.ssB ?? null },
  ];
  const complex = nestedValid ? nested!.complex : null;
  const fSentence =
    nestedValid && v.p != null
      ? v.p < 0.05
        ? `the extra parameters of the “${MODEL_LABEL[complex!]}” model are justified (F = ${num(v.F)}, P = ${num(v.p)}).`
        : `the extra parameters of the “${MODEL_LABEL[complex!]}” model are not justified (F = ${num(v.F)}, P = ${num(v.p)}).`
      : "";
  const preferred = delta == null ? null : delta < 0 ? model : delta > 0 ? otherModel : null;
  const extraNotes =
    `Compared with “${MODEL_LABEL[otherModel]}”. ` +
    (nestedValid
      ? `Extra sum-of-squares F test: ${fSentence} `
      : `The models are not nested, so no F test applies — the AICc comparison is the valid one. `) +
    (preferred
      ? `AICc prefers “${MODEL_LABEL[preferred]}” (ΔAICc = ${num(delta)}).`
      : delta === 0
        ? "AICc ties the two models."
        : "AICc could not be computed (too few points for the correction).");
  const sets = [{ name: first.yCol.name, xs: first.xs, ys: first.ys }];
  return assembleResult(model, spec, xCol, first.yCol, undefined, sets, [{ ...parsedA, ...(conditionA != null ? { hessianCondition: conditionA } : {}) }], [], [], titles, first, undefined, undefined, params, stats, extraNotes);
}


/** One candidate model's AICc comparison arithmetic (parity2 curve-fitting):
 *  AICc = n·ln(SS/n) + 2K + 2K(K+1)/(n−K−1) with K = p + 1 counting the
 *  residual variance (Hurvich & Tsai 1989; Burnham & Anderson 2002),
 *  Δᵢ = AICcᵢ − min AICc, and Akaike weights wᵢ = exp(−Δᵢ/2)/Σexp(−Δⱼ/2)
 *  (Burnham & Anderson 2002, Model Selection and Multimodel Inference,
 *  §2.9). `aiccAdjust` carries the log-Y Jacobian 2Σln y onto the raw-Y
 *  scale (the pairwise path's correction). A model whose AICc is undefined
 *  (n − K − 1 ≤ 0) gets nulls and no weight. A perfect fit (SS = 0, sweep
 *  128) has AICc = −∞ — n·ln(0/n) — and wins outright: Δ = 0 for every
 *  perfect model (the weight split equally among them), Δ = ∞ and weight
 *  0 for every imperfect one. It must not be mapped to null, which dropped
 *  the exactly-fitting candidate from the table it should have won. */
export function aiccComparisonTable(
  entries: { ss: number | null; n: number; p: number; aiccAdjust?: number }[],
): { aicc: number | null; delta: number | null; weight: number | null }[] {
  const values = entries.map((e) => {
    const base = e.ss != null ? aicc(e.ss, e.n, e.p + 1) : null;
    if (base == null) return null;
    // SS = 0: −∞ stays −∞ (a finite log-Y adjustment cannot move it);
    // any other non-finite base is not a usable AICc.
    if (base === -Infinity) return -Infinity;
    return Number.isFinite(base) ? base + (e.aiccAdjust ?? 0) : null;
  });
  const best = values.reduce<number | null>((m, v) => (v != null && (m == null || v < m) ? v : m), null);
  const rel = values.map((v) => {
    if (v == null || best == null) return null;
    // −∞ − −∞ is NaN, not 0: perfect models tie at Δ = 0, the rest are
    // infinitely behind.
    if (best === -Infinity) return v === -Infinity ? 0 : Infinity;
    return v - best;
  });
  const denom = rel.reduce<number>((s, d) => (d != null ? s + Math.exp(-d / 2) : s), 0);
  return values.map((v, i) => ({
    aicc: v,
    delta: rel[i],
    weight: rel[i] != null && denom > 0 ? Math.exp(-rel[i]! / 2) / denom : null,
  }));
}

/** R fitting N models to the same points: each spec's fit statements in
 *  turn (each reassigns x/y/m and captures its entries under prefix
 *  `p<i>_`), then its residual sum of squares `ss<i>`. */
export function compareManyModelsRCode(
  xs: number[],
  ys: number[],
  specs: ModelSpec[],
  weights: number[] | undefined,
): string {
  const wAssign = weights ? `w<-${rVec(weights)};` : "";
  const weighted = !!weights;
  const blocks = specs.map((s, i) =>
    fitAttemptChain(xs, ys, s, wAssign, weighted, `ss${i}<-ss;v${i}<-c(${fitEntries(s, `p${i}_`)});`),
  );
  return (
    blocks.join("") +
    `c(${specs.map((_, i) => `v${i}`).join(",")},${specs.map((_, i) => `ss${i}=ss${i}`).join(",")})`
  );
}

/** Several candidate models fitted to the same data and compared in one
 *  AICc table (parity2 curve-fitting): the primary model's coefficients
 *  are reported as the fit, and every candidate (primary first) gets its
 *  AICc, ΔAICc from the best and Akaike weight. No F tests here — a nested
 *  pair's extra-sum-of-squares test stays with the single `compareModel`
 *  path. */
export async function compareManyModels(
  params: NonlinearRegressionParams,
  model: NonlinearModel,
  spec: ModelSpec,
  first: { xCol: Column; yCol: Column; xs: number[]; ys: number[]; rows: number[]; rangeExcluded?: number; omitted?: { x: number; y: number; xRule: "positive" | "nonnegative" | null } },
  xCol: Column,
  weights: number[] | undefined,
  titles: (string | null)[],
  columns: Column[],
): Promise<AnalysisOutcome> {
  const candidates = params.compareModels!;
  const models: NonlinearModel[] = [model, ...candidates];
  const ligand = params.ligandConcentration;
  const ligandKd = params.ligandKd;
  const validPositive = (v: number | undefined) => v != null && Number.isFinite(v) && v > 0;
  const control = nlsControlOf(params);
  const buildSpec = (m: NonlinearModel): ModelSpec => {
    const wantsKi =
      params.fitKi === true && (m === "inhibitor-3pl-logx" || isTwoSiteCompetition(m));
    const kiDivisor =
      wantsKi && validPositive(ligand) && validPositive(ligandKd) ? 1 + ligand! / ligandKd! : undefined;
    const candidate = modelSpec(m, {
      ...(kiDivisor != null ? { kiDivisor } : {}),
      ...(m === "homologous-competition-logx" ? { ligandConcentration: ligand } : {}),
      ...(params.centered === true ? { centered: true } : {}),
    });
    const withControl = control ? withNlsControl(candidate, control) : candidate;
    return applyFitOptions(withControl, { weights }).spec;
  };
  const effSpecs: ModelSpec[] = [applyFitOptions(spec, { weights }).spec];
  for (const otherModel of candidates) {
    const prepared = prepareFit(columns, params.y, otherModel, 0, undefined, fitRange(params), params?.yColumn, params?.replicates ?? "each");
    if ("error" in prepared) return prepared;
    if (
      prepared.xs.length !== first.xs.length ||
      prepared.xs.some((x, i) => x !== first.xs[i])
    )
      return {
        error:
          `“${MODEL_LABEL[otherModel]}” cannot be compared with “${MODEL_LABEL[model]}” — they need different ` +
          `points (one drops X the other keeps), so the comparison would not be on the same points.`,
      };
    if (otherModel === "homologous-competition-logx" && !validPositive(ligand))
      return {
        error:
          "Enter the radioligand concentration [L] (greater than 0, in the same units as X) to fit the homologous competition model.",
      };
    const eff = buildSpec(otherModel);
    const problem = eff.fitProblem?.(first.xs, first.ys, { weights });
    if (problem) return { error: problem };
    effSpecs.push(eff);
  }
  const primaryProblem = effSpecs[0].fitProblem?.(first.xs, first.ys, { weights });
  if (primaryProblem) return { error: primaryProblem };
  let v: RVector;
  try {
    v = await evalNamedVector(compareManyModelsRCode(first.xs, first.ys, effSpecs, weights));
  } catch (err) {
    return fitError(err, model);
  }
  const parsedA = parseFit(v, effSpecs[0], first.xs.length, termLabel, "p0_");
  const { condition: conditionA } = applyUnstableFlags(
    parsedA.coefficients,
    parsedA.hessian,
    effSpecs[0].terms,
    termLabel,
    params?.difficultFitHandling ?? "unstable",
    parsedA.derived,
  );
  applyAmbiguousFlags(
    parsedA.coefficients,
    parsedA.hessian,
    effSpecs[0].terms,
    (params?.fitMethod ?? "least-squares") === "least-squares"
      ? (parsedA.stats.find((s) => s.label === "Sy.x")?.value ?? null)
      : null,
    params?.difficultFitHandling ?? "unstable",
  );
  const logAdjust = 2 * first.ys.reduce((s, y) => s + Math.log(y), 0);
  const table = aiccComparisonTable(
    effSpecs.map((s, i) => ({
      ss: v[`ss${i}`] ?? null,
      n: first.xs.length,
      p: s.terms.length + (s.profiled ?? 0),
      ...(s.logY ? { aiccAdjust: logAdjust } : {}),
    })),
  );
  const stats: StatRow[] = [];
  models.forEach((m, i) => {
    const row = table[i];
    stats.push(
      { label: `AICc (${MODEL_LABEL[m]})`, value: row.aicc },
      { label: `ΔAICc (${MODEL_LABEL[m]})`, value: row.delta },
      { label: `Akaike weight (${MODEL_LABEL[m]})`, value: row.weight },
      { label: `Sum of squares (${MODEL_LABEL[m]})`, value: v[`ss${i}`] ?? null },
    );
  });
  const bestIdx = table.findIndex((r) => r.delta === 0);
  // A perfect fit (SS = 0) takes AICc = −∞ and all the weight (split
  // among perfect fits); say so plainly rather than letting −∞/∞ rows
  // speak for themselves.
  const perfectIdx = table.flatMap((r, i) => (r.aicc === -Infinity ? [i] : []));
  const perfectNote =
    perfectIdx.length === 0
      ? ""
      : perfectIdx.length === 1
        ? ` “${MODEL_LABEL[models[perfectIdx[0]]]}” fits the points exactly (sum of squares 0), so its AICc is −∞ and it takes all the Akaike weight; every imperfect model is infinitely behind (ΔAICc = ∞, weight 0).`
        : ` ${perfectIdx.map((i) => `“${MODEL_LABEL[models[i]]}”`).join(" and ")} each fit the points exactly (sum of squares 0), so their AICc is −∞ and they split the Akaike weight equally; every imperfect model is infinitely behind (ΔAICc = ∞, weight 0).`;
  const extraNotes =
    `Compared ${models.length} models on the same ${first.xs.length} points by AICc (K = fitted parameters + 1 for the residual variance). ` +
    (bestIdx >= 0
      ? `AICc prefers “${MODEL_LABEL[models[bestIdx]]}” (ΔAICc = 0; weight ${num(table[bestIdx].weight)}). ΔAICc under 2 means substantial support; the Akaike weights sum to 1 across the compared models.`
      : "AICc could not be computed for any model (too few points for the correction).") +
    perfectNote +
    " No F tests are reported in this table — compare a nested pair on its own for the extra-sum-of-squares test.";
  const sets = [{ name: first.yCol.name, xs: first.xs, ys: first.ys }];
  return assembleResult(model, spec, xCol, first.yCol, undefined, sets, [{ ...parsedA, ...(conditionA != null ? { hessianCondition: conditionA } : {}) }], [], [], titles, first, undefined, undefined, params, stats, extraNotes);
}

/** A global (shared-parameter) fit (plan 26): several Y series fitted in one
 *  stacked nls() call through runGlobalFit. Single-series fits supply the
 *  starts (a shared start is their mean); the stacked formula shares the
 *  chosen parameters, indexes the rest by `g`, and substitutes fixed ones. */
export async function runGlobalNonlinear(
  columns: Column[],
  params: NonlinearRegressionParams | undefined,
  model: NonlinearModel,
  spec: ModelSpec,
  first: { xCol: Column; yCol: Column; xs: number[]; ys: number[]; rows: number[]; columns: string[]; rangeExcluded: number; omitted?: { x: number; y: number; xRule: "positive" | "nonnegative" | null } },
  xCol: Column,
  rout?: { q: number; titles: (string | null)[] },
): Promise<AnalysisOutcome> {
  const fixed = params?.fixed ?? {};
  const bounds = numericBounds(params?.bounds);
  // Seq 323: the stacked global fit honors the difficult-fit control
  // (validated in runNonlinearRegression before this branch is reached).
  const difficultFitHandling = params?.difficultFitHandling ?? "unstable";
  const extraNames = params!.globalY!;
  const series: {
    name: string;
    xs: number[];
    ys: number[];
    rows: number[];
    columns: string[];
    rangeExcluded: number;
    omitted: { x: number; y: number; xRule: "positive" | "nonnegative" | null };
  }[] = [
    {
      name: first.yCol.name,
      xs: first.xs,
      ys: first.ys,
      rows: first.rows,
      columns: first.columns,
      rangeExcluded: first.rangeExcluded ?? 0,
      omitted: first.omitted ?? NO_OMITTED,
    },
  ];
  const yCols: Column[] = [first.yCol];
  for (const name of extraNames) {
    const p = prepareFit(columns, name, model, Object.keys(fixed).length, undefined, fitRange(params), undefined, params?.replicates ?? "each");
    if ("error" in p) return p;
    series.push({ name, xs: p.xs, ys: p.ys, rows: p.rows, columns: p.columns, rangeExcluded: p.rangeExcluded, omitted: p.omitted });
    yCols.push(p.yCol);
  }
  // ROUT (upstream 1.0.9): each series' outliers found on its own
  // constrained fit, then left out of the stacked fit — the singles below
  // and the global fit both run on the kept points. A global fit refuses
  // weighting, so the detection spec carries fixed/bounds only.
  const routOutliers: CurveOutlier[] = [];
  if (rout) {
    let effSpec: ModelSpec;
    try {
      effSpec = applyFitOptions(spec, { fixed, bounds }).spec;
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) };
    }
    for (const s of series) {
      let det: { out: boolean[] };
      try {
        det = await detectRoutOutliers(s.xs, s.ys, effSpec, "", rout.q);
      } catch (err) {
        return { error: err instanceof Error ? err.message : String(err) };
      }
      const { kept, outliers } = excludeRoutOutliers(s, det.out, s.name, rout.titles);
      if (kept.xs.length < effSpec.terms.length + 1)
        return {
          error:
            `ROUT (Q = ${rout.q}%) left only ${kept.xs.length} points in “${s.name}” — too few to fit this curve; try a larger Q, or fit every point.`,
        };
      s.xs = kept.xs;
      s.ys = kept.ys;
      s.rows = kept.rows;
      s.columns = kept.columns;
      routOutliers.push(...outliers);
    }
  }
  // A series that will not fit alone will not fit globally either. The
  // starts come from the same constrained fits (fixed/bounded parameters
  // applied), so a held parameter's value shapes the other starts too.
  const singles: { coefficients: RegressionCoefficient[] }[] = [];
  for (const s of series) {
    try {
      singles.push(await fitModelSpec(s.xs, s.ys, spec, "", termLabel, { fixed, bounds }));
    } catch (err) {
      return {
        error: `The “${s.name}” curve could not be fitted on its own (${err instanceof Error ? err.message : String(err)}). Fit each data set separately first.`,
      };
    }
  }
  const vars = formulaVariables(spec);
  const expr = formulaExpr(spec);
  if (!vars || vars.length !== spec.terms.length || expr === undefined)
    return { error: `Global fitting isn't supported for “${MODEL_LABEL[model]}” yet.` };
  const shared = params!.sharedParams ?? defaultSharedParams(spec);
  const varOfTerm = new Map(spec.terms.map((t, i) => [t, vars[i]!]));
  const termOfVar = new Map(vars.map((v, i) => [v, spec.terms[i]!]));
  // One regex pass (longest names first), so a replacement never matches
  // inside another (`K` inside `K1`, a shared name inside `Name[g]`).
  const replacement = new Map<string, string>();
  for (const term of spec.terms) {
    const v = varOfTerm.get(term)!;
    if (Object.hasOwn(fixed, term)) replacement.set(v, `(${fixed[term]})`);
    else if (shared.includes(term)) replacement.set(v, v);
    else replacement.set(v, `${v}[g]`);
  }
  const alt = [...replacement.keys()].sort((a, b) => b.length - a.length).join("|");
  const formula = expr.replace(new RegExp(`\\b(${alt})\\b`, "g"), (m) => replacement.get(m)!);
  const estOf = (seriesIdx: number, term: string) =>
    singles[seriesIdx].coefficients.find((c) => c.term === termLabel(term))?.estimate ?? null;
  // The stacked fit inherits the model's built-in bounds, intersected
  // with the caller's (Round 2 Issue 37): without this a global two-site
  // fit let FractionHi leave [0, 1] even though every single-curve fit
  // kept it bounded. runGlobalFit always emits lower=/upper=, so a bound
  // here is enforced, not merely suggested.
  const effBounds = globalParamBounds(spec, bounds);
  const defs: GlobalParamDef[] = spec.terms
    .filter((t) => !Object.hasOwn(fixed, t))
    .map((term) => {
      const v = varOfTerm.get(term)!;
      const isShared = shared.includes(term);
      return {
        name: v,
        shared: isShared,
        start: () => {
          const ests = series.map((_, i) => estOf(i, term));
          if (ests.some((e) => e == null || !Number.isFinite(e)))
            throw new Error(`Parameter “${term}” has no fitted start value.`);
          const nums = ests as number[];
          return isShared ? nums.reduce((s, e) => s + e, 0) / nums.length : nums;
        },
        ...(Object.hasOwn(effBounds, term) ? { lower: effBounds[term]![0], upper: effBounds[term]![1] } : {}),
      } satisfies GlobalParamDef;
    });
  const def: GlobalModelDef = {
    formula,
    params: defs,
    // Seq 200: the user's max-iterations cap applies to the stacked fit too.
    maxiter: params?.maxIterations ?? 200,
    evaluate: (coefficients, series, _seriesIndex, x) => {
      // The raw coefficients name variables (`Top[Control]`, `h`); rename
      // them to this series' display terms before evaluating.
      const perSeries: RegressionCoefficient[] = [];
      for (const c of coefficients) {
        const m = c.term.match(/^([^[]+)\[(.*)\]$/);
        if (m) {
          if (m[2] === series.name)
            perSeries.push({ ...c, term: termLabel(termOfVar.get(m[1]) ?? m[1]) });
        } else perSeries.push({ ...c, term: termLabel(termOfVar.get(c.term) ?? c.term) });
      }
      // Fixed parameters are not fitted, so they are absent from the
      // coefficients — but the curve still needs their values: without
      // them every point evaluates NaN and the per-series R² is NaN.
      for (const [name, value] of Object.entries(fixed))
        perSeries.push({
          term: termLabel(name),
          estimate: value,
          stdError: null,
          t: null,
          p: null,
          low: null,
          high: null,
        });
      // The homologous curve needs [L] (a constant of its equation).
      return evaluateCurve(model, perSeries, x, params?.ligandConcentration);
    },
  };
  const fitSeries = series.map((s) => ({ name: s.name, x: s.xs, y: s.ys, covariate: 0 }));
  let result: GlobalFitResult | undefined;
  try {
    result = await runGlobalFit(fitSeries, def, { difficultFitHandling });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // R3-11x: a shared start is the mean of the single-curve fits, so when
    // the data determine a parameter exactly — homologous data with Kd =
    // [L] give LogKd = 0 in both series — the stacked start sits exactly
    // on the optimum and port misfires with "false convergence (8)": it
    // cannot take a first step from the optimum.
    //
    // F5-hom: the R3-11x single +0.01 nudge does not rescue the general
    // case. Port's convergence here is a knife-edge on the stacked start:
    // on the verifier's global homologous fixture, moving the LogKd start
    // by +0.0002, or the Y values by 1e-9, flips the primary between
    // converging and "false convergence (8)" — and the +0.01 retry fails
    // there too (it lands on "singular convergence (7)" for the 6dp-rounded
    // fixture, and on (8) again for a +0.001 start offset). A single
    // restart in one direction at one magnitude can itself land on a
    // failing point, so a convergence failure now tries a ladder of
    // restarts, first success wins: nudge the starts down 1%, nudge them
    // up 10%, then rebuild them from the model's own data-driven start
    // expressions, stacked per series (far from the optimum by
    // construction — LogKd starts at median(X), Bmax from the span — so
    // port has a gradient to follow). The ladder only runs when the
    // primary already failed this way, so passing fits never touch it
    // (the single-curve runner's retryFits precedent).
    if (!message.includes("Convergence failure")) {
      return {
        error: `The global fit could not be fitted (${message}). A shared parameter may be unidentifiable from one data set — try sharing fewer parameters, or fit each data set separately.`,
      };
    }
    const clamp = (p: GlobalParamDef, x: number) =>
      Math.min(Math.max(x, p.lower ?? -Infinity), p.upper ?? Infinity);
    const nudged = (dir: number, mag: number): GlobalModelDef => ({
      ...def,
      params: def.params.map((p) => ({
        ...p,
        start: (s: GlobalFitSeries[]) => {
          const v = p.start(s);
          const off = (x: number) => clamp(p, x + dir * mag * (1 + Math.abs(x)));
          return Array.isArray(v) ? v.map(off) : off(v);
        },
      })),
    });
    // The data-driven restart: the model's own start expressions
    // (startExpressions — what the single-curve fit starts from),
    // evaluated on each series' points, shared as their mean, per-series
    // as their vector, clamped into bounds. Unavailable when the spec has
    // no plain list( start (a 5PL's inner-fit start), or when an
    // expression does not evaluate — the nudge restarts still stand.
    const dataDriven = async (): Promise<GlobalModelDef | undefined> => {
      const exprs = startExpressions(spec);
      if (!exprs) return undefined;
      const byName = new Map<string, number[]>();
      for (const s of series) {
        let v: RVector;
        try {
          v = await evalNamedVector(
            `x<-${rVec(s.xs)};y<-${rVec(s.ys)};c(${exprs.map((e) => `${e.name}=${e.expr}`).join(",")})`,
          );
        } catch {
          return undefined;
        }
        for (const e of exprs) {
          const val = v[e.name];
          if (val == null || !Number.isFinite(val)) return undefined;
          const arr = byName.get(e.name) ?? [];
          arr.push(val);
          byName.set(e.name, arr);
        }
      }
      const params: GlobalParamDef[] = [];
      for (const p of def.params) {
        const vals = byName.get(p.name);
        if (!vals || vals.length !== series.length) return undefined;
        const start = p.shared
          ? clamp(p, vals.reduce((a, b) => a + b, 0) / vals.length)
          : vals.map((x) => clamp(p, x));
        params.push({ ...p, start: () => start });
      }
      return { ...def, params };
    };
    const restarts: GlobalModelDef[] = [nudged(-1, 0.01), nudged(1, 0.1)];
    const driven = await dataDriven();
    if (driven) restarts.push(driven);
    for (const restart of restarts) {
      try {
        result = await runGlobalFit(fitSeries, restart, { difficultFitHandling });
        break;
      } catch {
        // Try the next restart; the original error is reported below.
      }
    }
    if (result === undefined) {
      return {
        error: `The global fit could not be fitted (${message}). A shared parameter may be unidentifiable from one data set — try sharing fewer parameters, or fit each data set separately.`,
      };
    }
  }
  // Rename the coefficients to display terms: shared plain, per-series as
  // "Top (Treated)".
  const coefficients = result.coefficients.map((c) => {
    const m = c.term.match(/^([^[]+)\[(.*)\]$/);
    if (m) return { ...c, term: `${termLabel(termOfVar.get(m[1]) ?? m[1])} (${m[2]})` };
    return { ...c, term: termLabel(termOfVar.get(c.term) ?? c.term) };
  });
  // Fixed parameters are not in the fit — report them as coefficient rows
  // with no standard error (the single-curve paths' precedent), so Span,
  // the notes and the overlay all see what was held.
  for (const name of Object.keys(fixed))
    coefficients.push({
      term: termLabel(name),
      estimate: fixed[name]!,
      stdError: null,
      t: null,
      p: null,
      low: null,
      high: null,
    });
  const sets = series.map((s) => s.name);
  const coefFor = (term: string, setName: string): number | null => {
    const suffixed = coefficients.find((c) => c.term === `${termLabel(term)} (${setName})`)?.estimate ?? null;
    if (suffixed != null) return suffixed;
    return coefficients.find((c) => c.term === termLabel(term))?.estimate ?? null;
  };
  const rows: FitRow[] = [];
  // A shared midpoint gives one EC50/IC50 for all series (from the shared
  // coefficient, its CI on the log when fitted as one).
  const midpoint = spec.dose?.midpoint;
  if (midpoint && shared.includes(midpoint)) {
    const mid = coefficients.find((c) => c.term === termLabel(midpoint));
    if (mid?.estimate != null) {
      const isLog = midpoint.startsWith("Log");
      const label = midpointLabel(midpoint);
      const value = isLog ? 10 ** mid.estimate : mid.estimate;
      rows.push({ label, values: sets.map(() => value) });
      if (mid.low != null && mid.high != null) {
        const lo = isLog ? 10 ** mid.low : mid.low;
        const hi = isLog ? 10 ** mid.high : mid.high;
        rows.push({ label: "95% CI", ranges: sets.map(() => [lo, hi] as [number | null, number | null]) });
      }
    }
  }
  // Span per series (Top − Bottom), value-only.
  if (spec.terms.includes("Top") && spec.terms.includes("Bottom")) {
    const spans = sets.map((s) => {
      const top = coefFor("Top", s);
      const bottom = coefFor("Bottom", s);
      return top != null && bottom != null ? top - bottom : null;
    });
    if (spans.some((v) => v != null)) rows.push({ label: "Span", values: spans });
  }
  rows.push({ label: "R squared", values: result.perSeries.map((p) => p.rSquared) });
  rows.push({ label: "N", values: result.perSeries.map((p) => p.n) });
  if (rout)
    rows.push({
      label: "Outliers (ROUT)",
      values: sets.map((s) => routOutliers.filter((o) => o.set === s).length),
    });
  const statOf = (label: string) => result.stats.find((s) => s.label === label)?.value ?? null;
  const stats: StatRow[] = [
    { label: "R squared (all series)", value: statOf("R squared") },
    { label: "Sum of squares", value: statOf("Sum of squares") },
    { label: "Sy.x", value: statOf("Sy.x") },
    { label: "Degrees of freedom", value: statOf("Degrees of freedom") },
  ];
  const perSeriesParams = spec.terms.filter((t) => !shared.includes(t) && !Object.hasOwn(fixed, t));
  // Seq 388 (global-derived-note38): the derived rows this fit reports
  // — a shared EC50/IC50, a per-series Span — need their unstable
  // sources named in the notes, but the stacked def carries no `derived`
  // (runGlobalFit can only return what the def declares), so build them
  // here from the renamed coefficients: same labels as the fit rows,
  // sources naming their set ("Top (Y2)"), like the comparison path's
  // set-prefixed sources. A fixed parameter is never a source (the
  // single-curve path substitutes fixed parameters out of the derived
  // expressions too); a stable source earns no clause.
  const unstableTerms = new Set(coefficients.filter((c) => c.unstable).map((c) => c.term));
  const sourceTerm = (term: string, setName: string): string | null => {
    if (Object.hasOwn(fixed, term)) return null;
    return shared.includes(term) ? termLabel(term) : `${termLabel(term)} (${setName})`;
  };
  const derivedRow = (label: string, value: number | null, sources: (string | null)[]): DerivedRow => {
    const named = sources.filter((s): s is string => s != null);
    const unstableSources = named.filter((s) => unstableTerms.has(s));
    return {
      label,
      value,
      ...(named.length ? { sources: named } : {}),
      ...(unstableSources.length ? { unstableSources } : {}),
    };
  };
  const derivedRows: DerivedRow[] = [];
  if (midpoint && shared.includes(midpoint)) {
    const mid = coefficients.find((c) => c.term === termLabel(midpoint));
    if (mid?.estimate != null) {
      const label = midpointLabel(midpoint);
      const value = midpoint.startsWith("Log") ? 10 ** mid.estimate : mid.estimate;
      derivedRows.push(derivedRow(label, value, [sourceTerm(midpoint, sets[0]!)]));
    }
  }
  if (spec.terms.includes("Top") && spec.terms.includes("Bottom")) {
    const spanRow = rows.find((r) => r.label === "Span");
    sets.forEach((s, i) => {
      const value = spanRow?.values?.[i] ?? null;
      if (value != null)
        derivedRows.push(derivedRow("Span", value, [sourceTerm("Top", s), sourceTerm("Bottom", s)]));
    });
  }
  const groups = (await describe([xCol, ...yCols])).groups;
  const notes =
    `Global (shared-parameter) fit (“${MODEL_LABEL[model]}”) of ${sets.map((s) => `“${s}”`).join(", ")} on “${xCol.name}”. ` +
    `Shared across data sets: ${shared.length ? shared.map(termLabel).join(", ") : "none"}; ` +
    `fitted separately per data set: ${perSeriesParams.length ? perSeriesParams.map(termLabel).join(", ") : "none"}. ` +
    `95% CIs are asymptotic (from each parameter's standard error). ` +
    `R² is per data set; the sum of squares, Sy.x and degrees of freedom are for all series together.` +
    unstableNote([
      {
        coefficients,
        ...(derivedRows.length ? { derived: derivedRows } : {}),
        ...(result.hessianCondition != null ? { hessianCondition: result.hessianCondition } : {}),
      },
    ]) +
    ambiguousNote([{ coefficients }]) +
    rangeNotes(params, series.reduce((s, x) => s + x.rangeExcluded, 0)) +
    omittedNotes(series.reduce((a, x) => addOmitted(a, x.omitted), NO_OMITTED)) +
    (Object.keys(fixed).length
      ? ` Fixed: ${Object.entries(fixed)
          .map(([n, v]) => `${termLabel(n)} = ${num(v)}`)
          .join(", ")}.`
      : "") +
    (Object.keys(bounds).length
      ? ` Bounded: ${Object.entries(bounds)
          .map(([n, [lo, hi]]) => `${termLabel(n)} in [${num(lo)}, ${num(hi)}]`)
          .join(", ")}.`
      : "") +
    (rout ? routNotes(rout.q, routOutliers, sets) : "");
  return {
    testType: "nonlinear-regression",
    subtitle: MODEL_LABEL[model],
    stats,
    fit: { sets, rows },
    groups,
    notes,
    coefficients,
    // Seq 387: the results sheet shows a Dependency column when the run
    // asked for it (the values are on the coefficients either way).
    ...(params?.reportDependency === true ? { showDependency: true } : {}),
    ...(routOutliers.length ? { curveOutliers: routOutliers } : {}),
    // The homologous curve needs [L] to draw (the overlay reads it off
    // the result) — without it the curve is undefined.
    ...(params?.ligandConcentration != null ? { ligandConcentration: params.ligandConcentration } : {}),
  };
}

