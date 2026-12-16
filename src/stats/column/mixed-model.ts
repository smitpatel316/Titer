// The mixed-effects model of matched groups, for subjects that miss some values: each value
// is its group's mean plus its subject's own level (a random intercept, normal) plus an
// error, fitted by REML, so every value counts and none is left out with its subject. It
// assumes compound symmetry. Kenward-Roger is the default for the overall test and post-hoc
// comparisons. Satterthwaite uses the observed REML Hessian, and Legacy uses the design DF.
// With every subject complete, the same F, df and P as repeated-measures ANOVA
// (sphericity assumed). All in base R, subject by subject (each subject's block of
// the covariance has a closed-form inverse), so a large table takes no N × N matrix.
import type {
  AnalysisOutcome,
  Column,
  ComparisonRow,
  MixedEffectsDfMethod,
  RmAnovaParams,
  StatRow,
} from "../types";
import {
  comparedPairs,
  dataGroups,
  describe,
  identical,
  pairIndices,
  posthocOf,
  pRow,
  R_ADJUST,
  R_CRIT,
  R_PTUKEY,
  rVec,
} from "./base";
import { evalNamedVector } from "../webr";
import { PARAM_CHOICES } from "../../lib/param-choices";

/** R: `mx(y, g, s)`, the model of values `y` in groups `g` (1…k) of subjects `s`: its REML
 *  fit (`beta`, the groups' means; `s2`, `sb2`, the residual and subjects' variances), the
 *  means' covariance `Phi` and Kenward-Roger's `PhiA`, and `kr(L)`, the test of `L β = 0`:
 *  its scaled F and denominator df. Per subject i of n_i values, V_i⁻¹ = (I − c_i 11ᵀ) / σ²,
 *  c_i = γ / (1 + γ n_i), γ = σb² / σ², whose powers are (I − d 11ᵀ) / σ^2m, d = (1 − a_i^m) / n_i,
 *  a_i = 1 − c_i n_i: every product Kenward-Roger needs is a sum over subjects. γ is where the
 *  profiled REML likelihood's derivative (`sc`, exact) is 0, found to full precision (a
 *  maximum's place is found to √ε only); 0 when it falls from there. */
const R_MIXED = `mx<-function(y,g,s,method){k<-max(g);N<-length(y);X<-diag(k)[g,,drop=FALSE]
Sx<-rowsum(X,s);Sy<-as.vector(rowsum(y,s));n<-as.vector(rowsum(rep(1,N),s))
XtX<-crossprod(X);Xty<-as.vector(crossprod(X,y));yty<-sum(y^2)
fg<-function(gm){cc<-gm/(1+gm*n);A<-XtX-crossprod(Sx,cc*Sx);b<-Xty-as.vector(crossprod(Sx,cc*Sy));be<-solve(A,b)
list(A=A,be=be,rr=yty-sum(cc*Sy^2)-sum(b*be),ld=sum(log(1+gm*n)))}
sc<-function(gm){f<-fg(gm);dc<-1/(1+gm*n)^2;dA<--crossprod(Sx,dc*Sx);db<--as.vector(crossprod(Sx,dc*Sy))
drr<--sum(dc*Sy^2)-2*sum(db*f$be)+drop(f$be%*%dA%*%f$be);-(N-k)/2*drr/f$rr-sum(n/(1+gm*n))/2-sum(diag(solve(f$A,dA)))/2}
gm<-if(sc(0)<=0)0 else{U<-1;while(sc(U)>0&&U<1e12)U<-U*10;uniroot(sc,c(0,U),tol=1e-15,maxiter=2000)$root}
f<-fg(gm);s2<-f$rr/(N-k);sb2<-gm*s2;beta<-f$be;Phi<-s2*solve(f$A)
a<-1-n*gm/(1+gm*n);SS<-function(w)crossprod(Sx,w*Sx)
P<-list(SS(a^2)/s2^2,(XtX-SS((1-a^2)/n))/s2^2)
if(method=="kenward-roger"){
Q<-list(list(SS(n*a^3)/s2^3,SS(a^3)/s2^3),list(SS(a^3)/s2^3,(XtX-SS((1-a^3)/n))/s2^3))
Tr<-matrix(c(sum((n*a)^2),sum(n*a^2),sum(n*a^2),sum(n-1+a^2)),2)/s2^2
I<-matrix(0,2,2);for(i in 1:2)for(j in 1:2)I[i,j]<-(Tr[i,j]-2*sum(diag(Phi%*%Q[[i]][[j]]))+sum(diag(Phi%*%P[[i]]%*%Phi%*%P[[j]])))/2
W<-solve(I);Lam<-0;for(i in 1:2)for(j in 1:2)Lam<-Lam+W[i,j]*(Q[[i]][[j]]-P[[i]]%*%Phi%*%P[[j]])
PhiA<-Phi+2*Phi%*%Lam%*%Phi
kr<-function(L){L<-rbind(L);l<-nrow(L);b<-L%*%beta;Fv<-drop(t(b)%*%solve(L%*%PhiA%*%t(L),b))/l
Th<-t(L)%*%solve(L%*%Phi%*%t(L),L);M<-lapply(P,function(Pi)Th%*%Phi%*%Pi%*%Phi);A1<-0;A2<-0
for(i in 1:2)for(j in 1:2){A1<-A1+W[i,j]*sum(diag(M[[i]]))*sum(diag(M[[j]]));A2<-A2+W[i,j]*sum(diag(M[[i]]%*%M[[j]]))}
B<-(A1+6*A2)/(2*l);G<-((l+1)*A1-(l+4)*A2)/((l+2)*A2);D<-3*l+2*(1-G);c1<-G/D;c2<-(l-G)/D;c3<-(l+2-G)/D
E<-1/(1-A2/l);V<-2/l*(1+c1*B)/((1-c2*B)^2*(1-c3*B));rho<-V/(2*E^2);m<-4+(l+2)/(l*rho-1);lam<-m/(E*(m-2))
c(F=lam*Fv,df=m,lam=lam)}
}
# Restricted likelihood ratio for subject variance, keeping identical fixed effects.
logDet<-function(A)as.numeric(determinant(A,logarithm=TRUE)$modulus)
f0<-fg(0)
lr<-max(0,(N-k)*log(f0$rr/f$rr)+f0$ld-f$ld+logDet(f0$A)-logDet(f$A))
legacyDf<-N-k-length(n)+1
varianceScale<-c(max(1,gm),1)*s2
observedCov<-NULL
if(method=="satterthwaite"){
  # Differentiate the restricted negative log likelihood in scaled variance coordinates.
  # Near zero, the local extension is valid while each subject covariance is positive.
  nll<-function(v){
    residual<-v[2]*varianceScale[2]; z<-fg(v[1]*varianceScale[1]/residual)
    (z$ld+logDet(z$A)+(N-k)*log(residual)+z$rr/residual)/2
  }
  step<-if(gm>=1e-3)1e-4 else min(1e-4,1/(10*max(n)))
  observedCov<-tryCatch(chol2inv(chol(optimHess(c(sb2,s2)/varianceScale,nll,
    control=list(ndeps=rep(step,2))))),error=function(e)NULL)
  if(is.null(observedCov))method<-"legacy"
}
test<-function(L){
  L<-rbind(L)
  if(method=="kenward-roger"){
    z<-kr(L)
    return(c(z,se=if(nrow(L)==1)sqrt(drop(L%*%PhiA%*%t(L))/z[["lam"]]) else NA_real_))
  }
  v<-L%*%Phi%*%t(L); b<-L%*%beta; q<-nrow(L)
  df<-legacyDf
  if(method=="satterthwaite"){
    # Fai-Cornelius combines the DF of independent one-dimensional contrasts.
    ed<-eigen(v,symmetric=TRUE)
    contrast<-crossprod(ed$vectors,L)%*%Phi
    gradient<-sapply(seq_along(P),function(i)
      rowSums((contrast%*%P[[i]])*contrast)*varianceScale[i])
    nu<-2*ed$values^2/rowSums((gradient%*%observedCov)*gradient)
    df<-if(q==1)nu[1] else if(all(abs(diff(nu))<1e-8))mean(nu) else if(any(nu<=2))2 else 2+q/sum(1/(nu-2))
  }
  c(F=drop(crossprod(b,solve(v,b)))/q,df=df,se=if(q==1)sqrt(v[1,1]) else NA_real_)
}
list(beta=beta,s2=s2,sb2=sb2,test=test,lr=lr,legacy=method=="legacy")}`;

type Method = "tukey" | "bonferroni" | "sidak" | "holm-sidak" | "lsd";

const dfLabels: Record<MixedEffectsDfMethod, string> = {
  "kenward-roger": "Kenward-Roger",
  satterthwaite: "Satterthwaite",
  legacy: "Legacy",
  // Never displayed: Auto runs an explicit method and reports that one.
  auto: "Auto",
};

/** The matched one-way ANOVA's mixed-effects variant. */
export async function runMixedModel(columns: Column[], params: RmAnovaParams | undefined): Promise<AnalysisOutcome> {
  const groups = dataGroups(columns);
  if (groups.length < 3) return { error: "This test needs at least 3 columns containing numeric data." };
  // Every value of the groups, its group and its subject (its table row).
  const rows = [...new Set(groups.flatMap((c) => c.rows))].sort((a, b) => a - b);
  const y: number[] = [];
  const g: number[] = [];
  const s: number[] = [];
  for (const r of rows)
    groups.forEach((c, j) => {
      if (c.byRow[r] != null) {
        y.push(c.byRow[r]!);
        g.push(j + 1);
        s.push(r + 1);
      }
    });
  const k = groups.length;
  const dfMethod = params?.dfMethod ?? "kenward-roger";
  if (!Object.hasOwn(dfLabels, dfMethod))
    return { error: "Choose Kenward-Roger, Satterthwaite, Legacy, or Auto degrees of freedom." };
  const repeated = rows.filter((r) => groups.filter((c) => c.byRow[r] != null).length > 1).length;
  if (repeated === 0)
    return { error: "No subject holds values in two groups: there is nothing matched. Use one-way ANOVA." };
  if (y.length <= k + 1)
    return {
      error: `The mixed-effects model needs more values than its ${k + 1} means and variances: the table holds ${y.length}.`,
    };
  if (dfMethod === "legacy" && y.length - k - rows.length + 1 < 1) {
    return { error: "The Legacy method needs positive denominator degrees of freedom. Choose Kenward-Roger or Satterthwaite." };
  }
  if (groups.every((c) => identical(c.values)))
    return { error: "Each group's values are identical: there is no scatter within the groups to compare them on." };

  // Tukey, Bonferroni, Šídák, Holm–Šídák or LSD, else none — a posthoc this
  // model doesn't offer is refused, never silently run as none (a file may
  // name another family's posthoc; BUG-REPORT #34). Validated against the
  // shared PARAM_CHOICES table (rem34), the same table
  // validateAnalysisParams narrows rm-anova.posthoc against, so the runner
  // and the validator cannot drift apart. Mirrors rm-anova's posthocIn,
  // which refuses the same way.
  const posthoc = params?.posthoc ?? "none";
  const mixedPosthocs = PARAM_CHOICES["rm-anova"]?.posthoc ?? [
    "none",
    "tukey",
    "bonferroni",
    "sidak",
    "holm-sidak",
    "lsd",
  ];
  if (!mixedPosthocs.includes(posthoc)) {
    return {
      error:
        `“${posthoc}” multiple comparisons are not available for the mixed-effects model — ` +
        `choose Tukey, Bonferroni, Šídák, Holm–Šídák or Fisher's LSD.`,
    };
  }
  const method: Method | "none" = posthoc;
  // R's correction calls the uncorrected one `fisher`; Titer's name is `lsd`.
  const how = method === "lsd" ? "fisher" : method;
  const pairs: [number, number][] =
    method === "none" ? [] : method === "tukey" ? pairIndices(k) : comparedPairs(groups, params?.compared);
  // Extreme magnitudes only: mx squares the responses (yty), so at 1e308
  // it overflows and at 1e-308 it underflows to a spurious no-scatter
  // refusal. There — and only there — the fit runs on the centered
  // responses divided by their max magnitude (yScale=1 at ordinary
  // magnitudes); the means, SDs and comparison SEs are multiplied back
  // below, and F/df/P/lr are scale-invariant. A comparison's difference is
  // the scaled difference multiplied back, never a difference of the
  // back-scaled means: at 1e308 each back-scaled mean rounds to a whole
  // ulp (~2e292), so differencing them loses the difference's own digits.
  const yOffset = y[0] ?? 0;
  const yDevs = y.map((v) => v - yOffset);
  // Divide before summing: at 1e308 the raw sum overflows to Inf (and the
  // non-finite guard below would then leave the fit unscaled).
  const yShift = yOffset + yDevs.reduce((a, v) => a + v / yDevs.length, 0);
  // A loop, never Math.max(...): spreading one argument per response
  // throws RangeError past ~150k values (three 50k columns), before any
  // fit — a supported large table must not depend on the engine's
  // argument-count limit. `!(a <= yScale)` keeps NaN propagating, as
  // Math.max did.
  let yScale = 0;
  for (const d of yDevs) {
    const a = Math.abs(d - (yShift - yOffset));
    if (!(a <= yScale)) yScale = a;
  }
  if (!Number.isFinite(yScale) || !(yScale > 1e100 || (yScale > 0 && yScale < 1e-100)) || !Number.isFinite(yShift)) yScale = 1;
  const yRan = yScale === 1 ? y : yDevs.map((d) => (d - (yShift - yOffset)) / yScale);
  const yBack = yScale === 1 ? 0 : yShift;
  // Each comparison: its difference of the model's means, its t and df, its P (Tukey's, or
  // the raw ones corrected together) and its 95% CI (the t at which its P is 0.05, scaled).
  const comparisons = pairs
    .map(([i, j], q) => {
      const l = `replace(numeric(${k}),c(${i + 1},${j + 1}),c(1,-1))`;
      return (
        // Low#118: t and the CI half-width come from the SCALED difference
        // and SE (tse_) — restoring first rounds subnormal-scale values to
        // multiples of Number.MIN_VALUE, collapsing SE to 0 (t = −Inf,
        // P = 0, point CI). The reported d/se below stay restored.
        `{l<-${l};z<-m$test(l);d<-sum(l*m$beta)*${yScale};se<-z[["se"]]*${yScale};t<-sum(l*m$beta)/z[["se"]];` +
        `c(d_${q}=d,t_${q}=t,df_${q}=z[["df"]],se_${q}=se,tse_${q}=z[["se"]])}`
      );
    })
    .join(",");
  // The DF method is `dfm`, never `method`: the template below also reads
  // the posthoc `method` (Tukey vs the adjusted-P paths), and a param of
  // that name would shadow it.
  const runMx = (dfm: string) =>
    evalNamedVector(
      `${R_PTUKEY};${R_CRIT};${R_ADJUST};${R_MIXED}\n` +
        `tryCatch({m<-mx(${rVec(yRan)},${rVec(g)},${rVec(s)},"${dfm}");o<-m$test(cbind(-1,diag(${k - 1})));` +
      `x<-c(F=o[["F"]],dfn=${k - 1},dfd=o[["df"]],p=pf(o[["F"]],${k - 1},o[["df"]],lower.tail=FALSE),` +
      `sb=sqrt(m$sb2)*${yScale},se=sqrt(m$s2)*${yScale},lr=m$lr,lrp=pchisq(m$lr,1,lower.tail=FALSE),legacy=as.numeric(m$legacy),` +
      // Only the reported means are back-scaled (m$beta stays scaled, so
      // the comparisons above difference the scaled means).
      `setNames(m$beta*${yScale}+(${yBack}),paste0("mean_",0:${k - 1}))${comparisons ? "," + comparisons : ""})\n` +
      (pairs.length
        ? // The P values and CIs of the comparisons, from their t and df.
          // SE stays scaled here: (crit*SE)*yScale scales the half-width
          // once, instead of rounding SE to the subnormal grid first.
          `T<-x[paste0("t_",0:${pairs.length - 1})];DF<-x[paste0("df_",0:${pairs.length - 1})];SE<-x[paste0("tse_",0:${pairs.length - 1})];` +
          (method === "tukey"
            ? `ps<-mapply(function(t,df)ptk(abs(t)*sqrt(2),${k},df),T,DF);h<-mapply(function(df)crit(function(x)ptk(x*sqrt(2),${k},df)),DF)*SE*${yScale}`
            : `ps<-adj(2*pt(-abs(T),DF),"${how}");h<-${method === "holm-sidak" ? "NA*SE" : `mapply(function(df)crit(function(x)pa(x,df,"${how}",sum(!is.na(ps)))),DF)*SE*${yScale}`}`) +
          `;D<-x[paste0("d_",0:${pairs.length - 1})];c(x,setNames(ps,paste0("p_",0:${pairs.length - 1})),setNames(D-h,paste0("lo_",0:${pairs.length - 1})),setNames(D+h,paste0("hi_",0:${pairs.length - 1})))`
          : "x") +
        "},error=function(e)c(F=NA))",
    );
  // "auto" (seq 181): Kenward-Roger first, then Satterthwaite, then
  // Legacy — the next method runs only when the last fit produced no
  // F/DF to report, and the notes below name the method that served.
  const attempts: MixedEffectsDfMethod[] = dfMethod === "auto" ? ["kenward-roger", "satterthwaite", "legacy"] : [dfMethod];
  let v = await runMx(attempts[0]);
  let attempted: MixedEffectsDfMethod = attempts[0];
  for (let i = 1; i < attempts.length && (v.F == null || v.dfd == null); i++) {
    v = await runMx(attempts[i]);
    attempted = attempts[i];
  }

  // Subjects' levels and groups' means that leave no scatter at all: nothing to test on.
  if (v.legacy === 1 && (v.dfd ?? 0) < 1) {
    return { error: "The fitted model could not estimate Satterthwaite degrees of freedom, and the Legacy method needs positive degrees of freedom." };
  }
  if (v.F == null || v.dfd == null)
    return {
      error:
        "Every subject's values differ from the others' by the same amounts: there is no scatter left to test the groups on.",
    };
  const { groups: described } = await describe(groups);
  const subjects = rows.length;
  const usedMethod = v.legacy === 1 ? "legacy" : attempted;
  const stats: StatRow[] = [
    { label: "F", value: v.F ?? null },
    { label: "DFn", value: v.dfn ?? null },
    { label: `DFd (${dfLabels[usedMethod]})`, value: v.dfd ?? null },
    pRow("P value", v.p ?? null),
    { label: "Subjects", value: rows.length },
    { label: "Missing values", value: rows.length * k - y.length },
    { label: "SD between subjects", value: v.sb ?? null },
    { label: "SD within subjects (residual)", value: v.se ?? null },
    { label: "Matching likelihood ratio chi-square", value: v.lr ?? null },
    { label: "Matching likelihood ratio df", value: 1 },
    pRow("Matching likelihood ratio P value", v.lrp ?? null),
    ...groups.map((c, i) => ({ label: `Model mean (${c.name})`, value: v[`mean_${i}`] ?? null })),
  ];
  const comparisonRows: ComparisonRow[] = pairs.map(([i, j], q) => ({
    group1: groups[i].name,
    group2: groups[j].name,
    diff: v[`d_${q}`] ?? null,
    p: v[`p_${q}`] ?? null,
    ...(method === "holm-sidak" ? {} : { low: v[`lo_${q}`] ?? null, high: v[`hi_${q}`] ?? null }),
  }));
  const missing = subjects * k - y.length;
  const fallbackNote =
    dfMethod === "auto"
      ? usedMethod === "kenward-roger"
        ? " Auto used Kenward-Roger degrees of freedom."
        : usedMethod === "satterthwaite"
          ? " Auto fell back to Satterthwaite degrees of freedom — Kenward-Roger could not be computed for this fit."
          : " Auto fell back to Legacy degrees of freedom — Kenward-Roger and Satterthwaite could not be computed for this fit."
      : usedMethod !== dfMethod
        ? " Satterthwaite degrees of freedom could not be estimated. The Legacy method was used."
        : "";
  return {
    testType: "rm-anova",
    subtitle: "Mixed-effects model (REML)",
    stats,
    groups: described,
    notes:
      `Compares means across matched groups with a mixed-effects model: each subject's own level is a random ` +
      `effect, fitted by REML, so every value counts (${y.length} values of ${subjects} subjects, ${missing} missing). ` +
      `Assumes normal distributions and compound symmetry. The F test and comparisons use ${dfLabels[usedMethod]} ` +
      `degrees of freedom. The matching test compares the REML fits with and without a subject random intercept.` +
      fallbackNote +
      (usedMethod === "legacy" && missing > 0 ? " Legacy degrees of freedom are exact only for complete, balanced data." : ""),
    ...(pairs.length ? { comparisons: comparisonRows, comparisonsLabel: posthocOf({ posthoc: method }) } : {}),
  };
}
