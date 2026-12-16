// Cox proportional-hazards regression on a Multiple Variables table: survival
// times + censoring codes + covariates, fit with survival::coxph() (plan 00
// provisions the package) for Efron/Breslow ties, and with a bespoke
// Kalbfleisch–Prentice exact marginal likelihood (seq 591) for Exact ties —
// NOT R's ties="exact", which is the exact conditional likelihood and gives
// a different coefficient (0.9605 vs Prism's 0.9542 on the seq 591 fixture).
// Reports hazard ratios with 95% CIs per covariate (Wald by default — the
// saved default — or true profile-likelihood intervals by likelihood-ratio
// inversion; R's confint(coxph) is NOT the profile interval, it returns
// Wald-like values), the likelihood-ratio / Wald / score tests,
// concordance, and the proportional-hazards assumption test on scaled
// Schoenfeld residuals (cox.zph — per covariate as well as global; the
// Survival-table Cox reports the global test only). No centring:
// centring does not change a Cox slope, and the model has no intercept
// (stated in notes).
import type {
  AnalysisOutcome,
  Column,
  CoxPHParams,
  GroupDescriptives,
  RegressionCoefficient,
  StatRow,
} from "../types";
import { describe, pRow, rVec } from "../column/base";
import {
  anyValueRows,
  categoricalPredictorsNote,
  completeRowsDroppingEmptyText,
  droppedNoCompleteNote,
  expandDesign,
  labelPredictorError,
  type DesignColumn,
} from "../multiple/predictors";
import { levelsOf } from "../../lib/dataset";
import { evalNamedVector } from "../webr";
import { num } from "../../lib/format";

/** The user-facing error when the `survival` package cannot be loaded — never
 *  a raw R error (plan 00). */
export const SURVIVAL_PACKAGE_ERROR =
  "The survival R package is not available in this build — see plan 00.";

/** A column's rows holding a non-numeric cell while the row is a subject row
 *  (it has a value in another used column): the value that cannot be a time
 *  or a code. */
function nonNumericCell(column: Column, subjectRows: ReadonlySet<number>): string | null {
  for (let i = 0; i < column.cells.length; i++) {
    if (column.cells[i] != null && column.byRow[i] == null && subjectRows.has(i)) return column.cells[i];
  }
  return null;
}

export async function runCoxPH(
  columns: Column[],
  params: CoxPHParams | undefined,
): Promise<AnalysisOutcome> {
  // Usable columns: numeric, or text with levels — a text column is a
  // categorical covariate, dummy-coded (seq 224). A label variable is never
  // usable: not as time, status or covariate (seq 331 half B).
  const usable = columns.filter(
    (c) => c.variableType !== "label" && (c.values.length > 0 || levelsOf(c).length > 0),
  );
  const vars = usable.filter((c) => c.values.length > 0);
  if (usable.length < 3) {
    return { error: "Cox regression needs a time column, a status column and at least one covariate." };
  }
  const resolve = (name: string | undefined, fallback: Column | undefined, role: string): Column | { error: string } => {
    if (name === undefined) return fallback ?? { error: `Cox regression needs a ${role} column.` };
    const found = columns.find((c) => c.name === name);
    if (!found) return { error: `The column “${name}” is no longer in the table. Create this analysis again to choose another.` };
    if (found.variableType === "label")
      return { error: `“${name}” is a label variable — it cannot be the ${role} column.` };
    if (!found.values.length) return { error: `The column “${name}” holds no numbers — it cannot be the ${role} column.` };
    return found;
  };
  const timeCol = resolve(params?.time, vars[0], "time");
  if ("error" in timeCol) return timeCol;
  const statusCol = resolve(params?.status, vars[1], "status");
  if ("error" in statusCol) return statusCol;
  if (timeCol === statusCol) {
    return { error: "The time and status columns must be different columns." };
  }
  const chosen = params?.covariates;
  if (chosen !== undefined && chosen.length === 0) {
    return { error: "Cox regression needs at least one covariate — choose one or more columns." };
  }
  const explicit = chosen !== undefined && chosen.length > 0;
  const covariateCols = (explicit
    ? chosen.map((name) => columns.find((c) => c.name === name))
    : usable.filter((c) => c !== timeCol && c !== statusCol)
  ).filter((c): c is Column => c !== undefined);
  if (explicit && covariateCols.length < chosen.length) {
    const missing = chosen.find((name) => !covariateCols.some((c) => c.name === name));
    return { error: `The column “${missing}” is no longer in the table. Create this analysis again to choose another.` };
  }
  const labelCovariate = covariateCols.find((c) => c.variableType === "label");
  if (labelCovariate) {
    return { error: labelPredictorError(labelCovariate.name, "covariate") };
  }
  const emptyCovariate = covariateCols.find((c) => c.values.length === 0 && levelsOf(c).length === 0);
  if (emptyCovariate) {
    return {
      error: `“${emptyCovariate.name}” holds no numbers or text — it cannot be a covariate.`,
    };
  }
  if (covariateCols.length === 0) {
    return { error: "Cox regression needs at least one covariate — choose one or more columns." };
  }
  if (covariateCols.some((c) => c === timeCol || c === statusCol)) {
    return { error: "The time, status and covariate columns must all be different columns." };
  }

  // Complete cases: the rows where every variable used has a value — a
  // text covariate's rows are its non-blank cells. Text covariates expand
  // to dummy columns (one per non-reference level, first level the
  // reference — Prism's dummy coding, seq 224).
  const used = [timeCol, statusCol, ...covariateCols];
  const subjectRows = new Set(anyValueRows(used));
  const total = subjectRows.size;
  const badTime = nonNumericCell(timeCol, subjectRows);
  if (badTime !== null) {
    return { error: `Survival times must be numbers — “${timeCol.name}” holds “${badTime}”.` };
  }
  const badStatus = nonNumericCell(statusCol, subjectRows);
  if (badStatus !== null) {
    return {
      error: `“${statusCol.name}” holds “${badStatus}”, but survival codes must be 1 (event) or 0 (censored).`,
    };
  }
  const { rows, kept, droppedNoComplete } = completeRowsDroppingEmptyText([timeCol, statusCol], covariateCols);
  const expanded = expandDesign(kept, rows, explicit, "covariate");
  if (expanded.error) return { error: expanded.error };
  const droppedNoCompleteAll = [...droppedNoComplete, ...expanded.droppedNoComplete];
  const design: DesignColumn[] = expanded.design;
  if (design.length === 0) {
    return { error: "Cox regression needs at least one covariate — choose one or more columns." };
  }
  const times = rows.map((r) => timeCol.byRow[r]!);
  const status = rows.map((r) => statusCol.byRow[r]!);
  const n = rows.length;
  const p = design.length;
  // A covariate with no variation cannot be fit (coxph would return NA).
  // The check runs on the complete cases, not the raw columns — a covariate
  // can vary only on rows another used column leaves blank, and be constant
  // once those rows are dropped.
  if (n > 0) {
    const constantIdx = design.findIndex((d) => d.values.every((v) => v === d.values[0]));
    if (constantIdx >= 0) {
      return { error: `Covariate “${design[constantIdx].source}” has no variation.` };
    }
  }
  const badTimeValue = times.find((t) => t <= 0);
  if (badTimeValue !== undefined) {
    return { error: `Survival times must be positive — “${timeCol.name}” holds ${num(badTimeValue)}.` };
  }
  const badCode = status.find((c) => c !== 0 && c !== 1);
  if (badCode !== undefined) {
    return {
      error: `“${statusCol.name}” holds ${num(badCode)}, but survival codes must be 1 (event) or 0 (censored).`,
    };
  }
  const events = status.filter((c) => c === 1).length;
  if (events < 2) {
    return { error: "Cox regression needs at least 2 events." };
  }
  if (events < p + 1) {
    return {
      error: `Too few events (${events}) to fit ${p} covariate(s) — Cox regression needs at least ${p + 1} events.`,
    };
  }
  const censored = n - events;

  const ties = params?.ties ?? "efron";
  const interval = params?.interval ?? "wald";
  if (ties !== "efron" && ties !== "breslow" && ties !== "exact") {
    return {
      error: `“${ties}” is not a tied-event method — choose Efron, Breslow or Exact.`,
    };
  }
  if (interval !== "wald" && interval !== "profile") {
    return {
      error: `“${interval}” is not a confidence-interval method — choose Wald or profile-likelihood.`,
    };
  }
  // coxph groups times within an absolute tolerance (~1.49e-8), so at a
  // tiny time scale it reads distinct event times as tied and returns
  // the null fit (HR 1, chi-squares 0), while rescaling changes which
  // gaps fall under that tolerance — a threshold rule (< 1e-4) made the
  // fit depend on the time unit alone: [1e-9,2e-9,3e-9,1e-4] stayed raw
  // (merged) but ×0.1 rescaled (distinct), with different hazard ratios.
  // The partial likelihood depends only on time orderings and tie
  // groups, so feed coxph the times divided by their max at every scale
  // (`timeS`, max 1): the scaled times then depend only on the ratios
  // between times, the tie groups are the same in any unit, and at
  // ordinary scales (gaps ≫ 1.49e-8 × max) nothing changes. The raw
  // `time` stays for the exact-comparison likelihood helpers below.
  const timeMax = times.reduce((m, t) => Math.max(m, t), 0);
  const timeScale = timeMax > 0 ? timeMax : 1;
  const decls = [
    `time<-${rVec(times)}`,
    `timeS<-${rVec(times.map((t) => t / timeScale))}`,
    `status<-${rVec(status)}`,
    ...design.map((d, i) => `x${i}<-${rVec(d.values)}`),
  ];
  const formula = `survival::Surv(timeS,status)~${design.map((_, i) => `x${i}`).join("+")}`;
  // Partial-likelihood helpers (seq 591) — the fit's own likelihoods, in R.
  // Breslow and Efron as coxph computes them; Exact is the
  // Kalbfleisch–Prentice marginal likelihood (the average over every
  // ordering of the tied events), computed by a subset DP over the events
  // already placed — NOT R's ties="exact" (exact conditional likelihood).
  // cox_prof_ci inverts the likelihood-ratio test on the same likelihood,
  // which is what a profile-likelihood interval is: R's confint(coxph)
  // returns Wald-like values instead (0.966–6.836 on the seq 591 fixture,
  // where the profile interval is 1.045–7.913). A bound the likelihood
  // never closes comes back NA — the TS side reports it unbounded, never
  // a fabricated number. A likelihood that cannot be evaluated at some
  // beta (a zero denominator) is -1e10 inside cox_ll, a large finite
  // penalty that keeps optim on finite values — but cox_prof_ci never
  // lets the penalty escape as a likelihood: a failed evaluation is NA
  // there, and a bound that is missing because the evaluation failed is
  // reported as "could not be computed", not as unbounded.
  const rHelpers = `
X<-cbind(${design.map((_, i) => `x${i}`).join(",")})
et<-sort(unique(time[status==1]))
grpD<-lapply(et,function(tt) which(time==tt & status==1))
grpR<-lapply(et,function(tt) which(time>=tt))
cox_ll<-function(b,method){
  # Log-sum-exp denominators (round 3 P1): the Breslow/Efron
  # denominators are sums of exponentials, and exp(xb) overflows past
  # xb ~ 709 — a covariate shifted by 1,000 puts xb near 950, so
  # sum(exp(xbR)) is Inf and the Efron subtraction sR-(k/d)*sD is
  # Inf-Inf = NaN, which crashes the if(den<=0) test with "missing
  # value where TRUE/FALSE needed"; the Breslow total goes -Inf and
  # both bounds come back null. A log-sum-exp never forms the
  # exponentials, so the denominators stay finite for any location
  # shift and the fit is invariant to it. The Efron denominator at
  # step k is a weighted sum over the risk set — tied events weigh
  # (1-k/d), everyone else 1 — evaluated as m + log(sOut + (1-k/d)*sIn)
  # with sOut/sIn the shifted exponential sums outside/inside the tied
  # group, never as a subtraction of exponentials.
  lse<-function(v){ m<-max(v); m+log(sum(exp(v-m))) }
  tot<-0
  for(g in seq_along(et)){
    D<-grpD[[g]]; R<-grpR[[g]]; d<-length(D)
    xbR<-as.numeric(X[R,,drop=FALSE]%*%b); xbD<-as.numeric(X[D,,drop=FALSE]%*%b)
    if(method=="breslow"){
      tot<-tot+sum(xbD)-d*lse(xbR)
    } else if(method=="efron"){
      posD<-match(D,R)
      isD<-rep(FALSE,length(R)); isD[posD]<-TRUE
      m<-max(xbR)
      sOut<-sum(exp(xbR[!isD]-m)); sIn<-sum(exp(xbR[isD]-m))
      for(k in 0:(d-1)){
        tot<-tot-(m+log(sOut+(1-k/d)*sIn))
      }
      tot<-tot+sum(xbD)
    } else {
      # Stable risk-set log denominators throughout: the log of the
      # risk-set total excluding the placed events is a log-sum-exp over
      # the members still at risk — never a subtraction of exponentials.
      # A covariate shift is a pure location change: the fit must be
      # invariant to it.
      if(d==1){ tot<-tot+xbD-lse(xbR) } else {
        nst<-2^d; cache<-rep(NA_real_,nst)
        posD<-match(D,R)
        rec<-function(mask){
          if(mask==nst-1) return(0)
          if(!is.na(cache[mask+1])) return(cache[mask+1])
          placed<-as.logical(intToBits(mask)[1:d])
          keep<-rep(TRUE,length(R))
          if(any(placed)) keep[posD[placed]]<-FALSE
          if(!any(keep)) return(-1e10)
          logden<-lse(xbR[keep])
          vals<-sapply(which(!placed),function(i) xbD[i]-logden+rec(bitwOr(mask,bitwShiftL(1L,i-1))))
          v<-lse(vals); cache[mask+1]<<-v; v
        }
        tot<-tot+rec(0)-lfactorial(d)
      }
    }
  }
  if(!is.finite(tot)) -1e10 else tot
}
cox_prof_ci<-function(bhat,se,i,method){
  p<-length(bhat)
  ll0<-cox_ll(bhat,method)
  # A profile log-likelihood is a real number or unknown (NA) — never
  # the -1e10 penalty cox_ll returns when a likelihood cannot be
  # evaluated, and never the value of a nuisance fit that did not
  # converge. Either failure used to read as a likelihood, which made
  # 2*(ll0-prof_ll) huge and the inversion below reported a finite
  # endpoint where the likelihood never crossed the 95% level (or never
  # got evaluated at all). A failed evaluation is NA here, and the
  # bound search treats NA as "unknown", never as a crossing — so a
  # failure can only leave a bound missing, never fabricate one. The
  # caller records which missing bounds are failures, so the note can
  # say the interval could not be computed instead of calling it
  # unbounded.
  prof_ll<-function(b0){
    v<-if(p==1) cox_ll(b0,method) else {
      f<-function(others){ bv<-numeric(p); bv[i]<-b0; bv[-i]<-others; cox_ll(bv,method) }
      opt<-tryCatch(optim(bhat[-i],f,control=list(fnscale=-1,maxit=200),method="BFGS"),error=function(e) NULL)
      # A thrown or non-finite nuisance fit is a failure, not a
      # likelihood — and so is a finite result the optimizer reports as
      # not converged (convergence != 0): its value understates the
      # profile maximum and inflates the LR statistic the same way.
      if(is.null(opt) || !is.finite(opt$value) || opt$convergence!=0) return(NA_real_)
      # optim returns $value on the original scale even with fnscale=-1
      # (verified in webR: a maximum of -5 comes back as -5), so the
      # profile log-likelihood IS opt$value — negating it flips the sign,
      # and the bounds blow up or go missing with two or more covariates.
      opt$value
    }
    if(!is.finite(v) || v<=-1e10) NA_real_ else v
  }
  # Returns c(value, failed): a missing bound is failed=1 when the
  # search hit an evaluation failure, failed=0 when the likelihood
  # genuinely never fell to the 95% level (unbounded). A failed
  # evaluation is not a crossing and not evidence the interval is
  # unbounded — it is unknown, so the bound stays missing either way,
  # but the two cases are reported differently.
  bound<-function(dir){
    # A failed evaluation THROWS here: R's uniroot swallows NA at
    # interior points and can still return a finite root (verified in
    # webR: a function that is -1, then NA, then +1 returns 0.29999
    # instead of erroring), so NA cannot be the failure signal inside
    # uniroot — a throw propagates out of it into the tryCatch below
    # and the bound comes back failed, never fabricated. The expansion
    # search uses feval, which converts the throw to NA so a failure
    # there fails the bound instead of crashing the fit.
    f<-function(b0){ v<-prof_ll(b0); if(!is.finite(v)) stop("profile likelihood could not be evaluated") else 2*(ll0-v)-3.841459 }
    feval<-function(b0) tryCatch(f(b0),error=function(e) NA_real_)
    step<-max(1,2*abs(se[i]))
    a<-bhat[i]; b<-bhat[i]+dir*step
    fb<-feval(b)
    # Scale-relative expansion (round 4): a bounded NUMBER of doublings,
    # independent of coefficient units. The old absolute cutoff (step<64)
    # skipped expansion entirely when the initial two-SE step exceeded
    # 64 — e.g. after multiplying X by 0.01, beta and se grow ~100x, so
    # the search stopped at the first probe and a finite upper bound was
    # reported missing as "unbounded" in all three tie modes. The count
    # is in doublings, so the search range is the same in SEs whatever
    # the units (12 doublings reach ~8000 SEs out).
    nExpand<-0; prevFb<-NA_real_
    while(is.finite(fb) && fb<0 && nExpand<12){
      prevFb<-fb; step<-step*2; b<-bhat[i]+dir*step; fb<-feval(b); nExpand<-nExpand+1
      # A flat step means the likelihood has settled onto an asymptote:
      # no finite bound exists however far the search goes, so stop
      # here as unbounded instead of expanding into numerically
      # unreliable territory — at extreme coefficients a nuisance fit
      # can understate the profile maximum and read as a crossing,
      # fabricating a bound (the tiny-scale nuisance came back with a
      # finite endpoint of 0 after the search ran to ~8000 SEs out).
      # fb<0 is required: a step that barely crosses the threshold is
      # a real crossing for uniroot, not a flat asymptote.
      if(is.finite(fb) && fb<0 && abs(fb-prevFb)<0.01) return(c(NA_real_,0))
    }
    if(!is.finite(fb)) return(c(NA_real_,1))
    if(fb<0){
      # Search exhausted without a crossing: that is unresolved, not
      # evidence of an unbounded interval — unless the likelihood has
      # flattened onto an asymptote, so no finite bound exists however
      # far the search goes (the LR statistic barely moved over the
      # last doubling). Only then is the bound genuinely unbounded.
      if(is.finite(prevFb) && abs(fb-prevFb)<0.01) return(c(NA_real_,0))
      return(c(NA_real_,1))
    }
    r<-tryCatch(uniroot(f,c(a,b))$root,error=function(e) NA_real_)
    if(!is.finite(r)) c(NA_real_,1) else c(r,0)
  }
  lo<-bound(-1); hi<-bound(1)
  c(lo[1],hi[1],lo[2],hi[2])
}
`;
  // Each coefficient row pulled by explicit index → keyed names, so
  // extraction never depends on order. coxph warnings (e.g. separation /
  // monotone likelihood) are collected, not muffled away: the fit reports
  // them in notes. The Exact path fits from the Efron coxph coefficients
  // (a good start, and the fallback when the exact calculation is
  // infeasible — a tied group above the DP cap of 12 events). Note the
  // Hessian sign: optim's hessian is the Hessian of the log-likelihood as
  // supplied (negative at the maximum), so the covariance is solve(-hess),
  // not solve(hess) — the latter inverts to a negative variance and trips
  // the positive-diagonal guard below.
  const coxphTies = ties === "exact" ? "efron" : ties;
  const coefAssigns = Array.from(
    { length: p },
    (_, i) =>
      `b${i}=bh[${i + 1}],hr${i}=exp(bh[${i + 1}]),se${i}=seh[${i + 1}],` +
      `z${i}=bh[${i + 1}]/seh[${i + 1}],pv${i}=2*pnorm(-abs(bh[${i + 1}]/seh[${i + 1}])),` +
      `lo${i}=lo[${i + 1}],hi${i}=hi[${i + 1}],pfl${i}=pfl[${i + 1}],pfh${i}=pfh[${i + 1}]`,
  );
  const code =
    `${decls.join(";")};warns<-c();` +
    rHelpers +
    `m<-withCallingHandlers(survival::coxph(${formula},ties=${JSON.stringify(coxphTies)}),` +
    `warning=function(w){warns<<-c(warns,conditionMessage(w));invokeRestart("muffleWarning")});` +
    `s<-summary(m);co<-s$coefficients;` +
    `maxD<-max(lengths(grpD));useExact<-${JSON.stringify(ties)}=="exact" && maxD<=12 && !any(is.na(coef(m)));` +
    `if(useExact){` +
    `b0<-as.numeric(coef(m));` +
    `opt<-optim(b0,function(b) cox_ll(b,"exact"),control=list(fnscale=-1,maxit=500,reltol=1e-10),method="BFGS",hessian=TRUE);` +
    `bh<-opt$par;V<-tryCatch(solve(-opt$hessian),error=function(e) NULL);` +
    `if(is.null(V) || any(!is.finite(V)) || any(diag(V)<=0)) stop("the Exact fit could not estimate standard errors — the likelihood is flat (the data may separate the outcome)");` +
    `seh<-sqrt(diag(V));` +
    `ll1<-cox_ll(bh,"exact");ll0<-cox_ll(rep(0,length(bh)),"exact");` +
    `lr<-2*(ll1-ll0);lrdf<-length(bh);lrp<-pchisq(lr,lrdf,lower.tail=FALSE);` +
    `wald<-as.numeric(t(bh)%*%solve(V,bh));walddf<-length(bh);waldp<-pchisq(wald,walddf,lower.tail=FALSE);` +
    `hh<-1e-4;U<-sapply(seq_along(bh),function(i){e<-numeric(length(bh));e[i]<-hh;(cox_ll(e,"exact")-cox_ll(-e,"exact"))/(2*hh)});` +
    `H0<-matrix(0,length(bh),length(bh));` +
    `for(i in seq_along(bh)) for(j in seq_along(bh)){ei<-numeric(length(bh));ei[i]<-hh;ej<-numeric(length(bh));ej[j]<-hh;H0[i,j]<-(cox_ll(ei+ej,"exact")-cox_ll(ei-ej,"exact")-cox_ll(-ei+ej,"exact")+cox_ll(-ei-ej,"exact"))/(4*hh*hh)};` +
    `sc<-tryCatch(as.numeric(t(U)%*%solve(-H0,U)),error=function(e) NA_real_);scdf<-length(bh);scp<-pchisq(sc,scdf,lower.tail=FALSE);` +
    // Higher Cox scores predict shorter survival, so concordance must
    // count a higher score with a shorter time as concordant
    // (reverse=TRUE). Without it the value comes back as 1 minus the
    // true concordance (0.2553 where Efron reports 0.7447 on the seq
    // 591 fixture, same ordering).
    `lp<-as.numeric(X%*%bh);cc<-survival::concordance(survival::Surv(timeS,status)~lp,reverse=TRUE);` +
    `conc<-unname(cc$concordance);concse<-sqrt(unname(cc$var));` +
    `warned<-as.numeric(length(warns)>0 || opt$convergence!=0);exactFallback<-0` +
    `} else {` +
    `bh<-as.numeric(co[,1]);seh<-as.numeric(co[,3]);` +
    `lt<-s$logtest;wt<-s$waldtest;st<-s$sctest;cc<-s$concordance;` +
    `lr<-unname(lt[1]);lrdf<-unname(lt[2]);lrp<-unname(lt[3]);` +
    `wald<-unname(wt[1]);walddf<-unname(wt[2]);waldp<-unname(wt[3]);` +
    `sc<-unname(st[1]);scdf<-unname(st[2]);scp<-unname(st[3]);` +
    `conc<-unname(cc[1]);concse<-unname(cc[2]);` +
    `ll1<-m$loglik[2];ll0<-m$loglik[1];` +
    `warned<-as.numeric(length(warns)>0);exactFallback<-as.numeric(${JSON.stringify(ties)}=="exact")` +
    `};` +
    // Proportional-hazards test on scaled Schoenfeld residuals (cox.zph,
    // KM time transform — the survival-table Cox's test, here per
    // covariate too): the P column in table order, GLOBAL last. A fit
    // cox.zph cannot use (an NA coefficient) or any error leaves NA —
    // never a fabricated P — and the TS side says the test could not be
    // computed. `m` is the coxph fit in both branches (the Efron start
    // fit when ties="exact"), so the test is on that fit; the notes say
    // so when Exact ties were requested.
    `phv<-tryCatch(unname(survival::cox.zph(m)$table[,"p"]),error=function(e) NULL);` +
    `phOk<-!is.null(phv)&&length(phv)==${p + 1};phg<-if(phOk)phv[${p + 1}] else NA_real_;` +
    `${design.map((_, i) => `ph${i}<-if(phOk)phv[${i + 1}] else NA_real_`).join(";")};` +
    `if(all(is.finite(bh)) && any(!is.finite(seh))) stop("Cox regression could not estimate a standard error — the likelihood is flat (the data may separate the outcome)");` +
    `if(${JSON.stringify(interval)}=="wald"){lo<-exp(bh-1.959964*seh);hi<-exp(bh+1.959964*seh);pfl<-rep(0,length(bh));pfh<-rep(0,length(bh))} else {` +
    `pm<-if(useExact) "exact" else ${JSON.stringify(coxphTies)};` +
    // cox_prof_ci returns c(log-lo, log-hi, fail-lo, fail-hi) per
    // coefficient: the bounds are exponentiated here, the failure flags
    // are not (exp(0)=1 would mark every bound failed).
    `ci<-sapply(seq_along(bh),function(i) cox_prof_ci(bh,seh,i,pm));` +
    `if(is.null(dim(ci))){lo<-exp(ci[1]);hi<-exp(ci[2]);pfl<-ci[3];pfh<-ci[4]} else {lo<-exp(ci[1,]);hi<-exp(ci[2,]);pfl<-ci[3,];pfh<-ci[4,]}};` +
    `c(${coefAssigns.join(",")},` +
    `lr=lr,lrdf=lrdf,lrp=lrp,` +
    `wald=wald,walddf=walddf,waldp=waldp,` +
    `score=sc,scoredf=scdf,scorep=scp,` +
    `conc=conc,concse=concse,ll1=ll1,ll0=ll0,` +
    `phg=phg,${design.map((_, i) => `ph${i}=ph${i}`).join(",")},` +
    `warned=warned,exactFallback=exactFallback)`;

  let v: Awaited<ReturnType<typeof evalNamedVector>>;
  try {
    v = await evalNamedVector(code);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    if (/there is no package called|package.*survival|survival.*package/i.test(detail)) {
      return { error: SURVIVAL_PACKAGE_ERROR };
    }
    // A coxph failure (e.g. singular fit) surfaces verbatim, not wrapped in
    // another layer — the runner returns it, runAnalysis does not re-wrap it.
    return { error: detail };
  }
  // A coefficient coxph could not estimate (NA — perfectly collinear
  // covariates, or separation / monotone likelihood) is an error, not a
  // fabricated hazard ratio.
  const unestimable = design.find((_, i) => v[`b${i}`] == null);
  if (unestimable) {
    return {
      error:
        `Cox regression could not estimate a coefficient for “${unestimable.term}” — ` +
        "it is collinear with another covariate, or the data separate the outcome (all events in one group). " +
        "Drop or recode the covariate and try again.",
    };
  }
  const coefficients: RegressionCoefficient[] = design.map((d, i) => ({
    term: d.term,
    estimate: v[`b${i}`] ?? null,
    stdError: v[`se${i}`] ?? null,
    // The Wald z goes in the `t` field (the results view labels the column
    // from statisticLabel, "z" here) — never silently relabelled as a t.
    t: v[`z${i}`] ?? null,
    p: v[`pv${i}`] ?? null,
    hazardRatio: v[`hr${i}`] ?? null,
    low: v[`lo${i}`] ?? null,
    high: v[`hi${i}`] ?? null,
  }));
  // Descriptives on the complete cases, as pairedGroups(used) gave them for
  // numeric-only fits — time, status, and the numeric covariates.
  const described: GroupDescriptives[] = (
    await describe([
      { name: timeCol.name, values: times },
      { name: statusCol.name, values: status },
      ...design.filter((d) => d.kind === "numeric").map((d) => ({ name: d.source, values: d.values })),
    ])
  ).groups;
  const stats: StatRow[] = [
    { label: "Concordance", value: v.conc ?? null },
    { label: "Concordance SE", value: v.concse ?? null },
    { label: "Likelihood ratio chi-square", value: v.lr ?? null },
    { label: "Likelihood ratio df", value: v.lrdf ?? null },
    pRow("Likelihood ratio P value", v.lrp ?? null),
    { label: "Wald chi-square", value: v.wald ?? null },
    { label: "Wald df", value: v.walddf ?? null },
    pRow("Wald P value", v.waldp ?? null),
    { label: "Score (log-rank) chi-square", value: v.score ?? null },
    { label: "Score (log-rank) df", value: v.scoredf ?? null },
    pRow("Score (log-rank) P value", v.scorep ?? null),
    { label: "Proportional hazards test P (global)", value: v.phg ?? null, p: true },
    ...design.map((d, i) => ({
      label: `Proportional hazards test P, ${d.term}`,
      value: v[`ph${i}`] ?? null,
      p: true,
    })),
    { label: "Number of events", value: events },
    { label: "Number censored", value: censored },
    { label: "N (complete cases)", value: n },
  ];
  const dropped = total - n;
  const eventsPerCovariate = events / p;
  const tieNote =
    ties === "exact"
      ? "Exact (Kalbfleisch–Prentice marginal likelihood — the average over every ordering of the tied events)"
      : ties === "efron"
        ? "Efron"
        : "Breslow";
  // A profile bound the likelihood never closes is null, never a
  // fabricated number — name the covariate and the side. A bound that
  // is null because the profile likelihood could not be evaluated
  // there (the R side flags it pfl/pfh = 1) is NOT unbounded: it is
  // unknown, and the note says so instead of claiming the likelihood
  // never fell to the 95% level.
  const profileSides = (failed: boolean) =>
    interval === "profile"
      ? coefficients
          .map((c, i) => {
            const isFailed = (flag: number | null | undefined) => flag === 1;
            const sides = [
              c.low == null && isFailed(v[`pfl${i}`]) === failed ? "lower" : "",
              c.high == null && isFailed(v[`pfh${i}`]) === failed ? "upper" : "",
            ]
              .filter(Boolean)
              .join(" and ");
            return sides ? { term: c.term, sides } : null;
          })
          .filter((x): x is { term: string; sides: string } => x !== null)
      : [];
  const unboundedNote = profileSides(false)
    .map(
      ({ term, sides }) =>
        `The profile-likelihood interval for “${term}” is unbounded on the ${sides} side — the likelihood never falls to the 95% level, so no bound is reported.`,
    )
    .join(" ");
  const failedNote = profileSides(true)
    .map(
      ({ term, sides }) =>
        `The profile-likelihood interval for “${term}” could not be computed on the ${sides} side — the profile likelihood could not be evaluated there, so no bound is reported.`,
    )
    .join(" ");
  // The proportional-hazards test's own verdict, in words: open when
  // cox.zph could not be computed (its P values are null, never invented);
  // otherwise the global P, the covariates whose own P is small, and —
  // when Exact ties were requested — that the test ran on the Efron fit
  // the Exact search starts from (there is no exact-ties coxph object to
  // test; the coefficients and intervals are the Exact ones).
  const phTerms = design
    .map((d, i) => ({ term: d.term, ph: v[`ph${i}`] ?? null }))
    .filter((x) => x.ph != null && x.ph < 0.05)
    .map((x) => `“${x.term}”`);
  const phNote =
    v.phg == null
      ? "The proportional-hazards assumption (scaled Schoenfeld residuals, cox.zph) could not be tested — its P values above are open."
      : `Proportional-hazards assumption tested on scaled Schoenfeld residuals (cox.zph, KM time transform; global P = ${num(v.phg)}` +
        (ties === "exact" ? ", on the Efron fit the Exact search starts from" : "") +
        `): a small P warns that a hazard ratio changes over time.` +
        (phTerms.length
          ? ` ${phTerms.join(", ")} ${phTerms.length === 1 ? "shows" : "show"} a time-varying effect (P < 0.05) — its hazard ratio is a time average.`
          : "");
  const notes =
    `Cox proportional-hazards regression of survival in “${timeCol.name}” (status “${statusCol.name}”: ` +
    `1 = event, 0 = censored) on ${p} covariate(s): ${covariateCols.map((c) => c.name).join(", ")}. ` +
    `Ties handled by the ${tieNote} method. ` +
    `Hazard ratios show 95% ${interval === "profile" ? "profile-likelihood" : "Wald"} confidence intervals. ` +
    `Covariates were entered as recorded (no centring — centring does not change a Cox slope, and the model has no intercept). ` +
    `Log partial likelihood ${num(v.ll1)} (vs ${num(v.ll0)} at β = 0). ` +
    phNote +
    categoricalPredictorsNote(expanded.categorical, expanded.singleLevel, "covariate") +
    droppedNoCompleteNote(droppedNoCompleteAll) +
    (dropped > 0 ? ` ${dropped} row${dropped === 1 ? "" : "s"} left out for missing data (${n} complete of ${total}).` : "") +
    (eventsPerCovariate < 10
      ? ` Only ${events} event${events === 1 ? "" : "s"} for ${p} covariate(s) (${num(eventsPerCovariate)} per covariate) — fewer than 10 per covariate, so hazard ratios are imprecise.`
      : "") +
    (v.exactFallback === 1
      ? " Exact was requested, but a tied group has more than 12 events, so the exact marginal likelihood (2^d orderings) is infeasible — the fit fell back to Efron for the coefficients and the profile intervals."
      : "") +
    (unboundedNote ? ` ${unboundedNote}` : "") +
    (failedNote ? ` ${failedNote}` : "") +
    (v.warned === 1
      ? ties === "exact"
        ? " The exact fit issued a warning while fitting (often separation / monotone likelihood) — hazard ratios and standard errors may be unreliable."
        : " coxph() issued a warning while fitting (often separation / monotone likelihood) — hazard ratios and standard errors may be unreliable."
      : "");
  return {
    testType: "cox-proportional-hazards",
    subtitle: "Cox proportional-hazards regression",
    statisticLabel: "z",
    stats,
    groups: described,
    notes,
    coefficients,
  };
}
