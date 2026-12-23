// Multiple linear regression on a Multiple Variables table: one chosen dependent
// variable regressed on every other data-bearing variable, fit on complete cases.
// Bespoke runner (not ColumnTestSpec) — needs a chosen response + a coefficients table.
import type {
  AnalysisOutcome,
  AnovaRow,
  Column,
  CovarianceMatrix,
  MultipleRegressionParams,
  MultipleRegressionResidualRow,
  RegressionCoefficient,
  ResidualDiagnostics,
  VifRow,
} from "../types";
import { dagostinoPearson } from "../column/shapiro-wilk";
import { describe, extremeScale, identical, pRow, rVec } from "../column/base";
import {
  alignedGroups,
  categoricalPredictorsNote,
  droppedNoCompleteNote,
  droppedPredictorsNote,
  selectPredictors,
  aliasedPredictorsError,
} from "./predictors";
import { evalNamedVector } from "../webr";

export async function runMultipleRegression(
  columns: Column[],
  params: MultipleRegressionParams | undefined,
): Promise<AnalysisOutcome> {
  const sel = selectPredictors(columns, params);
  if (sel.error) return { error: sel.error };
  const { dep, design, dropped } = sel;
  if (!dep || design.length < 1) {
    return { error: "Multiple regression needs a dependent variable and at least one other variable with data." };
  }

  // Complete cases: the rows where every variable used has a value — a
  // text predictor's rows are its non-blank cells, so the design carries the
  // aligned values (selectPredictors) instead of pairedGroups, which drops
  // text columns outright.
  const aligned = [sel.depValues, ...design.map((d) => d.values)];
  const n = aligned[0].length;
  const p = design.length;
  if (n <= p + 1) {
    return { error: `Not enough complete rows (${n}) to fit ${p} predictor(s). Enter more data and try again.` };
  }

  // A constant dependent has no variation to explain: R fits it (intercept
  // only, slopes 0) but summary() returns NULL R² / adjusted R² / F / P, so
  // the fit presents as a row of nulls with no message (#150). Checked on
  // the complete-case values, like the R3-23 predictor check. Exact
  // equality, not SD = 0: at 1e-308 magnitudes the SD underflows to 0 for
  // varying values, which refused real fits as "constant".
  if (identical(aligned[0])) {
    return {
      error:
        `“${dep.name}” is constant — Multiple linear regression cannot fit a model when the dependent ` +
        `variable has no variation. Enter values that vary and try again.`,
    };
  }

  // Extreme magnitudes (1e308 / 1e-308): the centered fit's sums of squares
  // overflow/underflow in R and summary() returns NA for every SE/P/R²,
  // while the QR slopes stay right — a table of estimates over blanks.
  // Dividing dependent and each design column by its own power-of-two
  // `extremeScale` (exact, and 1 for ordinary magnitudes, so well-behaved
  // fits are untouched) makes it the same fit at O(1); the results are
  // rescaled back below (slopes by sy/sx, sums of squares by sy², AIC by
  // 2n·log(sy); R²/F/P/t/VIF are scale-invariant).
  const syScale = extremeScale(aligned[0]);
  const sxScales = design.map((d) => extremeScale(d.values));
  const scaled = syScale !== 1 || sxScales.some((s) => s !== 1);
  const yFit = scaled ? aligned[0].map((v) => v / syScale) : aligned[0];
  const xFit = scaled ? design.map((d, j) => d.values.map((v) => v / sxScales[j])) : design.map((d) => d.values);
  const resc = (x: number | null | undefined, f: number): number | null => {
    if (x == null || Number.isNaN(x)) return null;
    const r = x * f;
    return Number.isFinite(r) ? r : null;
  };
  // Range-safe coefficient rescaling (Low#105): the precomputed ratio
  // syScale/sxScale can underflow to 0 (or overflow) though coef·sy/sx is
  // representable — apply multiply-then-divide per coefficient instead
  // (exact for the 1 / power-of-two scales, so ordinary fits are untouched).
  const applyCoef = (x: number | null | undefined, t: number): number | null => {
    if (x == null || Number.isNaN(x)) return null;
    if (t === 0) return resc(x, syScale);
    const sx = sxScales[t - 1]!;
    const pre = x * syScale;
    const r = Number.isFinite(pre) && pre !== 0 ? pre / sx : (x / sx) * syScale;
    return Number.isFinite(r) ? r : null;
  };

  // Each coefficient row t (0 = intercept) pulled from summary()'s coefficient
  // matrix by explicit index → keyed names, so extraction never depends on order.
  // A constant or collinear predictor is aliased: coef(m) holds NA for it and
  // summary()'s matrix DROPS its row, so co[t + 1, ] would read the wrong row
  // — or crash with "subscript out of bounds" past the last row. The
  // coefficient pulls are therefore guarded on nal (any NA in coef(m)), and
  // the aliased predictors are reported by index (al0…), so the runner can
  // name them instead of indexing the matrix. The F statistic is NULL when
  // every predictor is aliased (an intercept-only fit), so it is guarded too.
  const coefAssigns = Array.from(
    { length: p + 1 },
    (_, t) =>
      `b${t}=if(nal) NA else co[${t + 1},1],se${t}=if(nal) NA else co[${t + 1},2],` +
      `t${t}=if(nal) NA else co[${t + 1},3],pv${t}=if(nal) NA else co[${t + 1},4]`,
  );
  const aliasAssigns = Array.from({ length: p }, (_, i) => `al${i}=as.numeric(na[${i + 2}])`);
  // Diagnostics (seq 198): the ANOVA table's sums of squares, AIC/AICc
  // (k = coefficients + residual variance; AICc undefined when n − k − 1 ≤
  // 0), one VIF per design column (1/(1 − R²ⱼ), design column j regressed on
  // the others — R² is translation-invariant, so the auxiliary regression is
  // centered the same way as the main fit; uncentered it returns R² = 0 at
  // 1e13 scale and every VIF reads 1 — a single design column has VIF 1 by
  // definition), and the coefficients' covariance matrix on the uncentered
  // scale (J·vcov(m)·J′, J the centering back-transform — the same transform
  // the intercept's SE above uses, extended to the whole matrix; verified
  // against the direct uncentered vcov in Python). The VIFs iterate over
  // `design`, not `predictors`: a text predictor expands to several dummy
  // columns, so iterating the (numeric-only) predictors leaves vifAssigns
  // empty when only categorical predictors are present (an R syntax error,
  // "argument 7 is empty") and indexes the wrong X columns — a dummy —
  // when a text predictor precedes a numeric one (R2-41).
  const vifAssigns =
    p === 1
      ? "vf0=1"
      : design
          .map(
            (_, j) =>
              `vf${j}=1/(1-summary(lm(I(X[,${j + 1}]-mean(X[,${j + 1}]))~sweep(X[,-${j + 1},drop=FALSE],2,colMeans(X[,-${j + 1},drop=FALSE]))))$r.squared)`,
          )
          .join(",");
  const cvAssigns = Array.from({ length: p + 1 }, (_, i) =>
    Array.from({ length: p + 1 }, (_, j) => `cv${i}_${j}=V0[${i + 1},${j + 1}]`).join(","),
  ).join(",");
  const diagCode =
    // On the centered fit the fitted values already sit about 0 (their mean is
    // the centered Y's mean), so the regression sum of squares is the sum of
    // their squares — the old (fitted − mean(y))² reads 8e26 garbage here,
    // fitted ~0 against mean(y) ~1e13.
    `nn<-length(y);k<-length(coef(m))+1;ssr<-sum(fitted(m)^2);sse<-sum(residuals(m)^2);` +
    `aic<-AIC(m);aicc<-if(nn-k-1>0)aic+2*k*(k+1)/(nn-k-1) else NA;` +
    `Vcf<-vcov(m);J<-rbind(c(1,-mx),cbind(0,diag(${p})));V0<-J%*%Vcf%*%t(J);` +
    // Residual diagnostics (seq 198 remainder): the per-row fitted values
    // on the uncentered scale (fitted(m)+my — the centered fit's sit
    // about 0), the residuals (identical on either scale), standardized
    // residuals, leverage and Cook's distance (all invariant to
    // centering), plus the assumption tests on the residuals:
    // Durbin–Watson for autocorrelation in row order, Prism's four
    // normality tests — Shapiro–Wilk, D'Agostino–Pearson (its moments
    // only, the K2/P computed by the shared TS implementation; n ≥ 20
    // like the standalone normality analysis), Anderson–Darling via
    // nortest, Kolmogorov–Smirnov against a fitted normal — and
    // Spearman's rank correlation between |residual| and fitted for
    // heteroscedasticity (Prism's Residuals tab test). Each test guards
    // its own floor and returns NA rather than erroring on a constant or
    // tiny residual set (a perfect fit's 0/0 Durbin–Watson reads NA).
    // The per-row vectors are unname()d: fitted()/residuals()/rstandard()/
    // hatvalues()/cooks.distance() name their entries by row, and c()
    // mangles a named element's name (c(ft0=fv[1]) comes back "ft0.1",
    // not "ft0"), so the keys below would never match. The tryCatch
    // bodies use fresh names (w/t/u), never `s` (summary(m)) or `k`
    // (the parameter count) — overwriting those drops R² from the
    // returned vector (c() drops NULLs) and corrupts the fit.
    `er<-unname(residuals(m));fv<-unname(fitted(m)+my);rs<-unname(rstandard(m));hv<-unname(hatvalues(m));cd<-unname(cooks.distance(m));` +
    `dw<-if(nn>1)sum(diff(er)^2)/sum(er^2) else NA;` +
    `sw<-tryCatch({w<-shapiro.test(er);c(unname(w$statistic),w$p.value)},error=function(e)c(NA,NA));` +
    `dpm<-if(nn>=20){d<-er-mean(er);c(nn,mean(d^2),mean(d^3),mean(d^4))}else c(NA,NA,NA,NA);` +
    `ad<-tryCatch({a<-nortest::ad.test(er);c(unname(a$statistic),a$p.value)},error=function(e)c(NA,NA));` +
    `ks<-tryCatch({t<-suppressWarnings(ks.test(er,"pnorm",mean(er),sd(er)));c(unname(t$statistic),t$p.value)},error=function(e)c(NA,NA));` +
    `sp<-tryCatch({u<-suppressWarnings(cor.test(abs(er),fv,method="spearman"));c(unname(u$estimate),u$p.value)},error=function(e)c(NA,NA));`;
  // One named key per per-row value (the flat-map rule — no vectors cross
  // the WebR boundary, only a named vector does): observed, fitted,
  // residual, standardized residual, leverage, Cook's distance.
  const residAssigns = Array.from({ length: n }, (_, i) =>
    `ob${i}=y[${i + 1}],ft${i}=fv[${i + 1}],re${i}=er[${i + 1}],rs${i}=rs[${i + 1}],hv${i}=hv[${i + 1}],cd${i}=cd[${i + 1}]`,
  ).join(",");
  // The predictors and Y centered (upstream 1.1.1: the same fit, more precise in
  // lm's QR for values far from 0 for their spread); the intercept is taken back
  // to 0 with its exact SE (the centered intercept is uncorrelated with the
  // slopes). Centering via `sweep` keeps coef(m)'s NA positions, so Titer's
  // `nal`-based alias indexing below composes with it — the back-transformation
  // only runs when no coefficient is NA (when one is, the aliased-predictor
  // error fires first). Dummy columns centre like any other column (0/1 → mean
  // = level share).
  const code =
    `y<-${rVec(yFit)};X<-cbind(${xFit.map((vals) => rVec(vals)).join(",")});` +
    `mx<-colMeans(X);my<-mean(y);m<-lm(I(y-my)~sweep(X,2,mx));s<-summary(m);co<-s$coefficients;na<-is.na(coef(m));nal<-any(na);f<-s$fstatistic;` +
    `if(!nal){V<-vcov(m)[-1,-1,drop=FALSE];b0<-co[1,1]+my-sum(co[-1,1]*mx);se0<-sqrt(co[1,2]^2+drop(mx%*%V%*%mx));` +
    `t0<-b0/se0;co[1,]<-c(b0,se0,t0,2*pt(-abs(t0),df.residual(m)))};` +
    diagCode +
    `c(r2=s$r.squared,adjr2=s$adj.r.squared,aic=aic,aicc=aicc,ssr=ssr,sse=sse,` +
    `${vifAssigns},${cvAssigns},` +
    // A perfect fit (R² = 1 exactly) makes summary()'s F infinite — and
    // an infinite F never reaches a consumer: the webR boundary maps every
    // non-finite value to null (`evalNamedVector`), and JSON has no
    // Infinity, so the MCP layer would serialize it as null too (the Q65
    // E2E case then sees F null, not F > 1e25). Cap an infinite F at the
    // largest finite double instead: the value stays a JSON number, and
    // "astronomically large" is the honest reading of a perfect fit's F
    // (its finite magnitude is float noise — 9.17e30 on one run, 4.03e31
    // on another). A NULL f (intercept-only fit) still reads NA, and a
    // NaN F still reads NA via the boundary — only infinity is capped.
    `fstat=if(is.null(f)) NA else if(is.infinite(unname(f[1]))) .Machine$double.xmax else unname(f[1]),n=length(y),` +
    `fp=if(is.null(f)) NA else unname(pf(f[1],f[2],f[3],lower.tail=FALSE)),` +
    `dw=dw,sw0=sw[1],sw1=sw[2],dpn=dpm[1],dpm2=dpm[2],dpm3=dpm[3],dpm4=dpm[4],` +
    `ad0=ad[1],ad1=ad[2],ks0=ks[1],ks1=ks[2],sp0=sp[1],sp1=sp[2],${residAssigns},` +
    // Seq 965: the residual df and its two-sided 95% t critical value,
    // for each coefficient's 95% CI (estimate ± tcrit·SE, R confint's
    // interval) — computed in R so the quantile is R's own.
    `aliased=as.numeric(nal),rdf=df.residual(m),tcrit=qt(0.975,df.residual(m)),${aliasAssigns.join(",")},${coefAssigns.join(",")})`;

  const v = await evalNamedVector(code);
  if (v.aliased === 1) {
    return {
      error:
        aliasedPredictorsError(
          design,
          design.map((_, i) => v[`al${i}`]),
          "Multiple linear regression",
        ) ??
        "The fit could not estimate a separate coefficient for every predictor — two or more predictors carry the same information. Drop one of the collinear predictors and try again.",
    };
  }
  const terms = ["Intercept", ...design.map((d) => d.term)];
  // Seq 965: each coefficient's 95% CI, estimate ± t(0.975, residual
  // df)·SE (the results view's existing "95% CI" column renders
  // low/high). Sweep 163: form the bound on the SCALED fit and
  // rescale it through applyCoef, range-safe like the estimate —
  // on the rescaled values tcrit·SE can overflow to Infinity
  // though estimate + tcrit·SE is representable (estimate
  // −1.2e308, SE 8e307, tcrit 2.57: product overflows, bound
  // 8.6e307 does not), and the old form read that bound null. A
  // bound that is itself unrepresentable still reads null, never
  // Infinity; a perfect fit's SE of 0 gives the estimate itself.
  const ciBound = (t: number, sign: 1 | -1): number | null => {
    const b = v[`b${t}`];
    const se = v[`se${t}`];
    if (b == null || se == null || v.tcrit == null) return null;
    return applyCoef(b + sign * v.tcrit * se, t);
  };
  const coefficients: RegressionCoefficient[] = terms.map((term, t) => {
    const estimate = applyCoef(v[`b${t}`], t);
    const stdError = applyCoef(v[`se${t}`], t);
    return {
      term,
      estimate,
      stdError,
      t: v[`t${t}`] ?? null,
      p: v[`pv${t}`] ?? null,
      low: ciBound(t, -1),
      high: ciBound(t, 1),
    };
  });
  const vif: VifRow[] = design.map((d, j) => ({ term: d.term, vif: v[`vf${j}`] ?? null }));
  const ssrO = resc(resc(v.ssr, syScale), syScale);
  const sseO = resc(resc(v.sse, syScale), syScale);
  const anovaTable: AnovaRow[] = [
    { source: "Regression", df: p, ss: ssrO, ms: ssrO != null ? ssrO / p : null, f: v.fstat ?? null, p: v.fp ?? null },
    {
      source: "Residual",
      df: n - p - 1,
      ss: sseO,
      ms: sseO != null ? sseO / (n - p - 1) : null,
      f: null,
      p: null,
    },
  ];
  // Factors applied sequentially (Low#106): coefFactor[i]*coefFactor[j]
  // can overflow to Infinity before reaching a small scaled covariance
  // whose rescaled variance is representable. Sweep 132: one order can
  // still overflow/underflow to null/0 where the other lands finite,
  // leaving an asymmetric matrix — try both, take the finite nonzero.
  const applyCov = (x: number | null | undefined, i: number, j: number): number | null => {
    const a = applyCoef(applyCoef(x, i), j);
    if (a !== null && a !== 0) return a;
    const b = applyCoef(applyCoef(x, j), i);
    return b !== null && b !== 0 ? b : a;
  };
  const covariance: CovarianceMatrix = {
    variables: terms,
    values: terms.map((_, i) => terms.map((_, j) => applyCov(v[`cv${i}_${j}`], i, j))),
  };
  // Per-row residuals, in complete-case order, keyed to their table rows
  // (sel.rows) so a flagged row can be found in the table.
  const residuals: MultipleRegressionResidualRow[] = sel.rows.map((tableRow, i) => ({
    row: tableRow + 1,
    observed: resc(v[`ob${i}`], syScale),
    fitted: resc(v[`ft${i}`], syScale),
    residual: resc(v[`re${i}`], syScale),
    standardized: v[`rs${i}`] ?? null,
    leverage: v[`hv${i}`] ?? null,
    cooks: v[`cd${i}`] ?? null,
  }));
  const dp =
    v.dpn != null && v.dpm2 != null && v.dpm3 != null && v.dpm4 != null
      ? dagostinoPearson(v.dpn, v.dpm2, v.dpm3, v.dpm4)
      : null;
  const residualDiagnostics: ResidualDiagnostics = {
    durbinWatson: v.dw ?? null,
    shapiroWilk: { statistic: v.sw0 ?? null, p: v.sw1 ?? null },
    dagostinoPearson: { statistic: dp?.k2 ?? null, p: dp?.p ?? null },
    andersonDarling: { statistic: v.ad0 ?? null, p: v.ad1 ?? null },
    kolmogorovSmirnov: { statistic: v.ks0 ?? null, p: v.ks1 ?? null },
    heteroscedasticity: { rho: v.sp0 ?? null, p: v.sp1 ?? null },
  };
  const highVif = vif.filter((row) => (row.vif ?? 0) > 10).map((row) => `“${row.term}”`);
  // What the diagnostics flag, in the notes: rows with a large
  // standardized residual (|r| > 3), high leverage (above 2p/n, p =
  // parameters including the intercept), or a Cook's distance above 1;
  // a Durbin–Watson far from 2 (autocorrelation in row order — only
  // meaningful when the row order is); a normality test that rejects;
  // a Spearman test that says the residuals' size varies with fitted.
  const levThreshold = (2 * (p + 1)) / n;
  const rowFlags = residuals.flatMap((r) => {
    const flags: string[] = [];
    if (r.standardized != null && Math.abs(r.standardized) > 3)
      flags.push(`a standardized residual of ${r.standardized.toPrecision(3)} (above 3 in magnitude)`);
    if (r.leverage != null && r.leverage > levThreshold)
      flags.push(`high leverage (${r.leverage.toPrecision(3)}, above 2p/n = ${levThreshold.toPrecision(3)})`);
    if (r.cooks != null && r.cooks > 1) flags.push(`a Cook's distance of ${r.cooks.toPrecision(3)} (above 1)`);
    return flags.length ? [`Row ${r.row} has ${flags.join(" and ")}.`] : [];
  });
  const dwNote =
    residualDiagnostics.durbinWatson == null
      ? ""
      : residualDiagnostics.durbinWatson < 1.5
        ? ` Durbin–Watson ${residualDiagnostics.durbinWatson.toPrecision(3)} — below 1.5, so the residuals may be positively autocorrelated in row order.`
        : residualDiagnostics.durbinWatson > 2.5
          ? ` Durbin–Watson ${residualDiagnostics.durbinWatson.toPrecision(3)} — above 2.5, so the residuals may be negatively autocorrelated in row order.`
          : "";
  const failedNormality = (
    [
      ["Shapiro–Wilk", residualDiagnostics.shapiroWilk.p],
      ["D'Agostino–Pearson", residualDiagnostics.dagostinoPearson.p],
      ["Anderson–Darling", residualDiagnostics.andersonDarling.p],
      ["Kolmogorov–Smirnov", residualDiagnostics.kolmogorovSmirnov.p],
    ] as const
  )
    .filter(([, testP]) => testP != null && testP < 0.05)
    .map(([name]) => name);
  const normalityNote = failedNormality.length
    ? ` The residuals depart from a normal distribution (${failedNormality.join(", ")} P < 0.05).`
    : "";
  const heteroNote =
    residualDiagnostics.heteroscedasticity.p != null && residualDiagnostics.heteroscedasticity.p < 0.05
      ? " The residuals' size varies with the fitted values (Spearman P < 0.05) — the scatter may not be constant."
      : "";
  const diagnosticsNote =
    (rowFlags.length ? ` ${rowFlags.join(" ")}` : "") + dwNote + normalityNote + heteroNote;
  // Descriptives on the aligned complete-case values (the dependent plus
  // the numeric design columns), not the raw columns: a raw column still
  // holds rows the fit dropped, so its n/mean would describe rows the
  // regression never saw (R2-41). Same shape as the logistic/Poisson
  // runners (alignedGroups in ./predictors).
  const { groups: described } = await describe(alignedGroups(dep, sel.depValues, design));
  return {
    testType: "multiple-regression",
    subtitle: "Multiple linear regression",
    stats: [
      { label: "R squared", value: v.r2 },
      { label: "Adjusted R squared", value: v.adjr2 },
      { label: "AIC", value: v.aic == null ? null : scaled ? v.aic + 2 * n * Math.log(syScale) : v.aic },
      { label: "AICc", value: v.aicc == null ? null : scaled ? v.aicc + 2 * n * Math.log(syScale) : v.aicc },
      { label: "F", value: v.fstat },
      pRow("P value (model)", v.fp ?? null),
      { label: "Complete rows (n)", value: v.n },
      { label: "Predictors", value: p },
    ],
    groups: described,
    notes:
      `Ordinary least-squares regression of “${dep.name}” on ${p} predictor(s), fit on ${n} complete rows. ` +
      "Each coefficient's P value tests whether that predictor's slope differs from zero, holding the others fixed; " +
      "its 95% CI is the estimate ± t(0.975, residual df)·SE." +
      categoricalPredictorsNote(sel.categorical, sel.singleLevel) +
      (highVif.length
        ? ` ${highVif.join(" and ")} ${highVif.length > 1 ? "are" : "is"} strongly collinear with the other predictor(s) (VIF above 10) — ${highVif.length > 1 ? "their" : "its"} coefficient is imprecise.`
        : "") +
      diagnosticsNote +
      droppedPredictorsNote(dropped) +
      droppedNoCompleteNote(sel.droppedNoComplete),
    coefficients,
    vif,
    anovaTable,
    covariance,
    residuals,
    residualDiagnostics,
  };
}
