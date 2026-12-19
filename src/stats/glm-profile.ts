// Profile-likelihood 95% confidence bounds for glm coefficients, as R
// statements for the GLM runners (plane30 lane D). Wald intervals
// (estimate ± 1.96·SE) are symmetric on the link scale and misbehave
// when the likelihood is skewed or nearly flat (small samples, sparse
// outcomes); the profile interval inverts the likelihood-ratio test
// instead: each bound is where the model's deviance, refitted with that
// coefficient held fixed, has risen by qchisq(0.95, 1) ≈ 3.84 — the
// same extra-sum-of-squares inversion the nonlinear runner's
// profile-likelihood intervals use (nonlinear-fit.ts), here for glm
// fits. Hand-rolled on glm.fit + uniroot (base R only — no MASS
// dependency): fix coefficient j at a candidate value, refit the rest
// with that term as an offset, and walk outward from the estimate
// (doubling steps from one SE) until the deviance crosses the
// threshold, then bisect. A bound the walk never reaches is NA — the
// interval is unbounded on that side (monotone likelihood) — and the
// runner reports it blank with a note, never as a made-up number.
//
// The statements assume the caller's R session already holds `m` (the
// glm fit), `X` (the model matrix including the intercept column, in
// coefficient order) and `y` (the outcome), and assign `plo{j}` /
// `phi{j}` for each requested coefficient index j (1-based in coef(m)).

/** R statements assigning `plo{j}`/`phi{j}` for each coefficient index in
 *  `coefIndexes`, for a fit with the given glm family ("binomial()" /
 *  "poisson()"). Warm-starts each constrained refit at the unconstrained
 *  coefficients, so the walk stays on the fitted ridge. */
export function glmProfileStatements(family: "binomial()" | "poisson()", coefIndexes: number[]): string {
  const assigns = coefIndexes
    .map((j) => `plo${j}<-pbound(${j},-1);phi${j}<-pbound(${j},1)`)
    .join(";");
  return (
    `pf<-function(b,j){f<-tryCatch(glm.fit(X[,-j,drop=FALSE],y,offset=b*X[,j],start=unname(coef(m)[-j]),family=${family}),error=function(e) NULL);` +
    `if(is.null(f)||!isTRUE(f$converged)) Inf else f$deviance};` +
    `pbound<-function(j,sgn){bj<-unname(coef(m)[j]);sj<-unname(sqrt(diag(vcov(m)))[j]);` +
    `if(!is.finite(sj)||sj<=0) return(NA_real_);g<-function(b)pf(b,j)-(m$deviance+qchisq(0.95,1));` +
    // pf answers Inf when a constrained refit fails or does not
    // converge — at a candidate far past the bound that is the
    // deviance having blown up, i.e. the crossing itself, not a
    // reason to walk further out and report the bound unbounded.
    // Bisect the bracket treating a non-finite g as the crossed
    // side; first check g at the estimate itself is finite, so a
    // refit that fails everywhere (an aliased start) stays NA.
    `g0<-tryCatch(g(bj),error=function(e) Inf);if(!is.finite(g0)) return(NA_real_);` +
    `step<-sj;for(it in 1:80){cand<-bj+sgn*step;gv<-tryCatch(g(cand),error=function(e) Inf);` +
    `if(is.na(gv)||gv>=0){lo<-bj;hi<-cand;for(it2 in 1:100){mid<-(lo+hi)/2;gm<-tryCatch(g(mid),error=function(e) Inf);` +
    `if(is.finite(gm)&&gm<0) lo<-mid else hi<-mid};return((lo+hi)/2)};` +
    `step<-step*2;if(step>1e7*max(1,abs(bj))) break};NA_real_};` +
    `${assigns}`
  );
}

/** `exp(x)` for a profile bound, or null when the bound is missing
 *  (unbounded side) or the exponent overflows — a blank CI bound the
 *  runner's note explains, never Infinity in the results. */
export function expBound(x: number | null | undefined): number | null {
  if (x == null || !Number.isFinite(x)) return null;
  const e = Math.exp(x);
  return Number.isFinite(e) ? e : null;
}
