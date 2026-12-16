// One-way ANOVA — compares the means of three or more groups: the ordinary ANOVA (equal SDs:
// F, and R² as eta squared), Welch's (unequal SDs: `oneway.test`) together with the
// Brown-Forsythe ANOVA (unequal SDs: F*, Brown and Forsythe 1974 — Prism reports both),
// or the lognormal ANOVA (on the logarithms). Optionally followed by comparisons of every
// pair (Tukey, Bonferroni; with unequal SDs Games-Howell or Dunnett's T3), of chosen pairs
// (Bonferroni, Šídák, Holm–Šídák, Fisher's LSD, or the False Discovery Rate), or of each
// group with a control (Dunnett) — or by the test for linear trend between the column
// means and their left-to-right order. Dunnett's and T3's P values are exact: the
// distribution of the largest of the t statistics compared, integrated in R.
import { PAIR_CORRECTIONS, type AnovaParams } from "../types";
import {
  ciAt,
  ciOf,
  comparedPairs,
  dataGroups,
  effectSizeRow,
  groupsSetup,
  identical,
  pairIndices,
  posthocOf,
  pRow,
  R_ADJUST,
  R_CRIT,
  R_EFFECT_CI,
  R_PTUKEY,
  tukeyPosthocStatements,
  type ColumnTestSpec,
  type Group,
} from "./base";

/** Whether `v` is one of `list`. */
const isIn = <T extends string>(list: readonly T[], v: unknown): v is T => list.includes(v as T);

const DEFAULTS: AnovaParams = { posthoc: "none", effectSizes: true };

const welch = (p: AnovaParams | undefined) => p?.equalSd === false;
const lognormal = (p: AnovaParams | undefined) => p?.lognormal === true;
const trend = (p: AnovaParams | undefined) => p?.trend === true;

/** R: where √(χ²/df) has its mass (`lims`), and its density (`ds`); `smm`, the P of a t
 *  statistic at `df` as the largest of `mc` independent ones (the studentized maximum
 *  modulus: Dunnett's T3); `dun`, its P as the largest of the comparisons with a control,
 *  each group's weight `l` = √(n / (n + n of the control)) (Dunnett, 1955), integrated on
 *  fixed nodes (`GL`: Gauss-Legendre over the SD, `GH`: Gauss-Hermite over the normal, by
 *  Golub-Welsch), all at once: 1 ms where nested adaptive integrals took 150, the same P to
 *  1e-10, so a CI's search for its critical value costs nothing. */
export const R_MAXIMUM_T = `
lims<-function(df)sqrt(qchisq(c(1e-12,1-1e-12),df)/df)
ds<-function(s,df)dchisq(df*s^2,df)*2*df*s
smm<-function(t,mc,df){r<-lims(df);pmin(1,pmax(0,1-integrate(function(s)(2*pnorm(abs(t)*s)-1)^mc*ds(s,df),r[1],r[2],rel.tol=1e-10)$value))}
gw<-function(n,off){m<-matrix(0,n,n);m[cbind(1:(n-1),2:n)]<-off;m[cbind(2:n,1:(n-1))]<-off;e<-eigen(m,symmetric=TRUE);list(x=e$values,w=e$vectors[1,]^2)}
GL<-gw(96,(1:95)/sqrt(4*(1:95)^2-1));GH<-gw(64,sqrt(1:63))
dun<-function(t,l,df){r<-lims(df);s<-(r[2]-r[1])/2*GL$x+(r[1]+r[2])/2;ws<-(r[2]-r[1])*GL$w*ds(s,df);q<-sqrt(1-l^2)
w<-Reduce("*",lapply(seq_along(l),function(i)pnorm(outer(abs(t)*s,l[i]*GH$x,"-")/q[i])-pnorm(outer(-abs(t)*s,l[i]*GH$x,"-")/q[i])))
pmin(1,pmax(0,1-sum(ws*(w%*%GH$w))))}`;

/** Dunnett's control is gone, or holds no data. */
const noControl = (p: AnovaParams) =>
  `The control group${p.control ? ` “${p.control}”` : ""} holds no data. Create this analysis again to choose another.`;

/** Welch's ANOVA, Games-Howell and T3 weigh each group by its own variance. */
const ownVariances = (p: AnovaParams) => welch(p) || p.posthoc === "games-howell" || p.posthoc === "t3";

/** The control group's index among `groups`, if the params name one there. */
const controlOf = (groups: Group[], p: AnovaParams | undefined) => groups.findIndex((g) => g.name === p?.control);

/** The comparisons the params ask: R statements (`setup`), then each pair's P value as
 *  `p_i_j` (`values`, for the result's `c(…)`). `hsd`: TukeyHSD on the centered response
 *  (values); false, the studentized range directly (summaries, no values to run it on). */
function comparisons(
  groups: Group[],
  p: AnovaParams,
  hsd = true,
  diffFn?: string,
): { setup: string; values: string } {
  const k = groups.length;
  const at = (i: number) => i + 1;
  // Each pair's 95% CI: its difference ± the statistic at which its method's P is 0.05
  // (`ciOf`), on the ANOVA's pooled SD or, after Welch's, the pair's own (Welch's t).
  const pairs = pairIndices(k);
  const pooled = (i: number, j: number) => `sqrt(mse*(1/n[${at(i)}]+1/n[${at(j)}]))`;
  // From summaries the setup shifts `m` by the pooled weighted mean, which
  // can erase a small contrast beside a huge mean ([1,2,1e20] at sc=1 read
  // diff 0, t 0, P 1) — there `diffFn` reads the contrasts preserved before
  // the shift instead (summaryCode's `dfm`); the values path differences
  // the centered means directly, where the shift is exact.
  const diff = (i: number, j: number) => (diffFn ? `${diffFn}(${at(i)},${at(j)})` : `m[${at(i)}]-m[${at(j)}]`);
  const wtDiff = diffFn ? `${diffFn}(i,j)` : "m[i]-m[j]";
  const pooledSetup = `${R_CRIT};mse<-a$"Mean Sq"[2];dfe<-a$Df[2]`;
  if (p.posthoc === "tukey") {
    // TukeyHSD on the centered response (v0, defined in the setup): on the
    // raw values its P values disagreed with the centered CIs — the same
    // 13-digit loss the main aov was centered for. The shift cancels in
    // every pairwise contrast, so the P values are unchanged, only precise.
    // From summaries there are no values to run TukeyHSD on: the
    // studentized range directly (`ptk`), as TukeyHSD computes it.
    if (!hsd) {
      return {
        setup: `${pooledSetup};${R_PTUKEY};cv<-crit(function(x)ptk(x*sqrt(2),${k},dfe))`,
        values: pairs
          .flatMap(([i, j]) => [
            `p_${i}_${j}=ptk(abs(${diff(i, j)})/${pooled(i, j)}*sqrt(2),${k},dfe)`,
            ciAt(`${i}_${j}`, diff(i, j), pooled(i, j), "cv"),
          ])
          .join(","),
      };
    }
    // TukeyHSD on the centered response (v0, defined in the setup): on the
    // raw values its P values disagreed with the centered CIs — the same
    // 13-digit loss the main aov was centered for. The shift cancels in
    // every pairwise contrast, so the P values are unchanged, only precise.
    const ph = tukeyPosthocStatements(k, "aov(v0~gr)");
    return {
      // `ptk` is defined here, not left to an earlier eval in the session:
      // upstream's branch reads it without defining it.
      setup: `${R_PTUKEY};${pooledSetup};${ph.setup};cv<-crit(function(x)ptk(x*sqrt(2),${k},dfe))`,
      values: [ph.assign, ...pairs.map(([i, j]) => ciAt(`${i}_${j}`, diff(i, j), pooled(i, j), "cv"))].join(","),
    };
  }
  if (isIn(PAIR_CORRECTIONS, p.posthoc) && !(welch(p) && p.posthoc === "fdr")) {
    // The pairs compared (all, or those chosen), each t on the pooled SD, its P corrected
    // for them alone (`adj`), its CI from the same correction (`pa`).
    // (The False Discovery Rate after Welch's ANOVA is the branch below, on
    // Welch t tests — it must not fall through to this pooled-SD one.)
    const chosen = comparedPairs(groups, p.compared);
    // R's correction calls the uncorrected one `fisher`; Titer's name is `lsd`.
    const how = p.posthoc === "lsd" ? "fisher" : p.posthoc;
    return {
      setup:
        `${pooledSetup};${R_ADJUST};` +
        `ps<-adj(c(${chosen.map(([i, j]) => `2*pt(-abs(${diff(i, j)})/${pooled(i, j)},dfe)`).join(",")}),"${how}");` +
        `cv<-crit(function(x)pa(x,dfe,"${how}",sum(!is.na(ps))))`,
      values: chosen
        .flatMap(([i, j], q) => [
          `p_${i}_${j}=ps[${q + 1}]`,
          // Holm–Šídák's step-down and the FDR's step-up give no single
          // critical value, so no multiplicity-adjusted CI (`pa` is NA).
          ...(how === "holm-sidak" || how === "fdr" ? [] : [ciAt(`${i}_${j}`, diff(i, j), pooled(i, j), "cv")]),
        ])
        .join(","),
    };
  }
  if (p.posthoc === "dunnett") {
    // Each group against the control, on the ANOVA's residual mean square.
    const c = controlOf(groups, p);
    const others = groups.map((_, i) => i).filter((i) => i !== c);
    const t = (i: number) => `(${diff(i, c)})/sqrt(mse*(1/n[${at(i)}]+1/n[${at(c)}]))`;
    return {
      setup:
        `${R_MAXIMUM_T}\n${pooledSetup};l<-sqrt(n[-${at(c)}]/(n[-${at(c)}]+n[${at(c)}]));` +
        // Between the uncorrected t's and Bonferroni's: a few integrals, not dozens.
        `cv<-crit(function(x)dun(x,l,dfe),qt(1-0.025/c(1,${others.length}),dfe))`,
      values: others
        .flatMap((i) => [`p_${i}_${c}=dun(${t(i)},l,dfe)`, ciAt(`${i}_${c}`, diff(i, c), pooled(i, c), "cv")])
        .join(","),
    };
  }
  // The False Discovery Rate after Welch's ANOVA (Prism: the raw P of each pair is the
  // Welch t test's, then Benjamini-Hochberg across the chosen family — no CI, as with
  // the ordinary ANOVA's FDR above).
  if (p.posthoc === "fdr") {
    const chosen = comparedPairs(groups, p.compared);
    const raw = ([i, j]: [number, number]) => `{w<-wt(${at(i)},${at(j)});2*pt(-abs(w[1]),w[2])}`;
    return {
      setup:
        `${R_ADJUST};` +
        `wt<-function(i,j){u<-s2[i]/n[i];e<-u+s2[j]/n[j];r<-u/e;c((${wtDiff})/sqrt(e),1/(r^2/(n[i]-1)+(1-r)^2/(n[j]-1)),sqrt(e))};` +
        `ps<-adj(c(${chosen.map(raw).join(",")}),"fdr")`,
      values: chosen.map(([i, j], q) => `p_${i}_${j}=ps[${q + 1}]`).join(","),
    };
  }
  // Games-Howell and Dunnett's T3: each pair's Welch t and df (the df in
  // scale-invariant ratio form, sweep 129 — squared variances overflow/
  // underflow at extreme magnitudes and blanked the P as NaN); the first
  // against the studentized range, the second against the largest of all
  // the pairs' t, on the exact
  // fractional Welch df — Prism 6+ computes the P value on the fractional df (GraphPad
  // FAQ 1883: "Prism 6 can compute the P value using a df that is fractional"), as R
  // does; rounding to whole df is Prism 5-era only.
  const test = (t: string, df: string) =>
    p.posthoc === "games-howell" ? `ptk(abs(${t})*sqrt(2),${k},${df})` : `smm(${t},${pairs.length},${df})`;
  return {
    setup:
      `${p.posthoc === "t3" ? R_MAXIMUM_T : R_PTUKEY}\n${R_CRIT};` +
      `wt<-function(i,j){u<-s2[i]/n[i];e<-u+s2[j]/n[j];r<-u/e;c((${wtDiff})/sqrt(e),1/(r^2/(n[i]-1)+(1-r)^2/(n[j]-1)),sqrt(e))}`,
    values: pairs
      .flatMap(([i, j]) => [
        `p_${i}_${j}={w<-wt(${at(i)},${at(j)});${test("w[1]", "w[2]")}}`,
        `{w<-wt(${at(i)},${at(j)});${ciOf(`${i}_${j}`, diff(i, j), "w[3]", test("x", "w[2]"))}}`,
      ])
      .join(","),
  };
}

/** R: the one-way ANOVA after `setup`, which gives each group's N, mean and variance (`n`,
 *  `m`, `s2`; of the logarithms for a lognormal ANOVA), the ANOVA's table (`a`, as aov's
 *  summary) and, for Welch's, its test (`w`, as oneway.test's): from values or from summaries.
 *  `centered`: the value path centers first (see rCode), so its `m` is centered, its
 *  geometric means add the shift back, and Tukey runs as TukeyHSD; a summary setup gives
 *  raw means, so its geometric means are exp(m) and Tukey is the studentized range. */
function anovaFrom(
  setup: string,
  groups: Group[],
  params: AnovaParams | undefined,
  centered: boolean,
  diffFn?: string,
): string {
  const p = { ...DEFAULTS, ...params };
  const k = groups.length;
  // Brown-Forsythe's F* (Brown and Forsythe, 1974): the between-group sum of squares
  // over Σ(1 − n_i/N)·s_i², its denominator df from the weights c_i =
  // (1 − n_i/N)·s_i² / Σ(1 − n_j/N)·s_j² — the second unequal-variance ANOVA Prism
  // reports beside Welch's. (Not the Brown-Forsythe test of equal variances, which
  // is an ANOVA of absolute deviations from the median.)
  const bf = welch(p)
    ? `;bfw<-(1-n/sum(n))*s2;bfF<-sum(n*(m-sum(n*m)/sum(n))^2)/sum(bfw);` +
      `bfc<-bfw/sum(bfw);bfDf2<-1/sum(bfc^2/(n-1));bfP<-pf(bfF,${k - 1},bfDf2,lower.tail=FALSE)`
    : "";
  const main = welch(p)
    ? `r<-c(F=unname(w$statistic),dfn=unname(w$parameter[1]),dfd=unname(w$parameter[2]),p=w$p.value,bfF=bfF,bfDfn=${k - 1},bfDfd=bfDf2,bfP=bfP)`
    : // Partial eta squared (seq 161) equals eta squared here — one factor, so
      // R² = η² = partial η² (Prism's ANOVA guide) — with its 95% CI from
      // the F statistic's noncentrality (`etaCI`, N = total observations).
      // Welch's has no sums-of-squares decomposition, so it reports none.
      `ec<-etaCI(a$"F value"[1],a$Df[1],a$Df[2],sum(n));r<-c(F=a$"F value"[1],dfn=a$Df[1],dfd=a$Df[2],p=a$"Pr(>F)"[1],eta2=a$"Sum Sq"[1]/sum(a$"Sum Sq"),pLo=ec[1],pHi=ec[2],ssB=a$"Sum Sq"[1],ssE=a$"Sum Sq"[2]);r["f"]<-sqrt(r["eta2"]/(1-r["eta2"]))`;
  // The test for linear trend (Prism's post test for trend; Sheskin, Altman): the
  // columns are X = 1…k, equally spaced, and only the group means are fitted — a
  // column with more values gets no more weight. Its linear component is the
  // 1-df contrast SS_lin = (Σc_i·m_i)²/Σ(c_i²/n_i) on c_i = X_i − X̄, tested
  // against the ordinary ANOVA's residual mean square; the slope is the
  // unweighted least-squares slope of the means on X. The effect-size R² is
  // SS_lin over the total sum of squares, the alerting R² over the between-group
  // one; with four or more groups the rest of the between-group sum of squares
  // tests the nonlinear trend.
  const tr = trend(p)
    ? `;cc<-(1:${k})-mean(1:${k});ssl<-(sum(cc*m))^2/sum(cc^2/n);mse<-a$"Sum Sq"[2]/a$Df[2];` +
      `ssb<-a$"Sum Sq"[1];sst<-sum(a$"Sum Sq");` +
      `tr<-c(trSlope=sum(cc*(m-mean(m)))/sum(cc^2),trR2eff=ssl/sst,` +
      `trR2alert=if(ssb>0)ssl/ssb else NA,` +
      `trPlin=pf(ssl/mse,1,a$Df[2],lower.tail=FALSE),` +
      `trPnonlin=${k >= 4 ? `pf((max(0,ssb-ssl)/${k - 2})/mse,${k - 2},a$Df[2],lower.tail=FALSE)` : "NA"})`
    : "";
  // The group means above are centered on the value path (m + mean(v) is the raw mean, so
  // the geometric means add the shift back); on summaries they are raw already.
  const geometric = lognormal(p)
    ? centered
      ? `;r<-c(r,setNames(exp(m+mean(v)),paste0("gm",0:${groups.length - 1})))`
      : `;r<-c(r,setNames(exp(m),paste0("gm",0:${groups.length - 1})))`
    : "";
  // At extreme magnitudes the setups run the fits on the centered response
  // divided by `sc` (see rCode), so sums of squares come back divided by
  // sc² and comparison intervals by sc (F, P and eta² are scale-invariant).
  // `rs` puts the reported quantities back on the raw scale; when sc²
  // itself overflows/underflows the raw SS are unrepresentable and come
  // back NA (blank) — never left at the scaled magnitude — with the scaled
  // copies (`ssBSc`/`ssESc`) kept for the eta² ratios. The lognormal path
  // never scales (its logs are O(100) at any magnitude), so sc is 1 there
  // and no wrap is needed.
  const rsDef = lognormal(p)
    ? ""
    : `;rs<-function(o){if(sc!=1){q<-if(is.finite(sc^2)&&sc^2>0)sc^2 else NA;k<-names(o);i<-k%in%c("ssB","ssE");if(any(i))o[paste0(k[i],"Sc")]<-o[i];o[i]<-o[i]*q;j<-grepl("^(lo|hi)_",k);o[j]<-o[j]*sc;if("trSlope"%in%k)o["trSlope"]<-o["trSlope"]*sc};o}`;
  const wrap = (expr: string) => (lognormal(p) ? expr : `rs(${expr})`);
  if (p.posthoc === "none") return `${setup}${rsDef}${bf};${main}${tr}${geometric};${wrap(trend(p) ? "c(r,tr)" : "r")}`;
  const ph = comparisons(groups, p, centered, diffFn);
  if (!lognormal(p)) return `${setup}${rsDef}${bf};${main}${tr}\n${ph.setup}\n${wrap(`c(r,${ph.values}${trend(p) ? ",tr" : ""})`)}`;
  const ratios = anovaSpec.pairs!(groups, p).map(([i, j]) => `r_${i}_${j}=exp(m[${i + 1}]-m[${j + 1}])`);
  return (
    `${setup}${bf};${main}${tr}${geometric}\n${ph.setup}\nout<-c(r,${ph.values},${ratios.join(",")}${trend(p) ? ",tr" : ""});` +
    `ci<-grep("^(lo|hi)_",names(out));out[ci]<-exp(out[ci]);out`
  );
}

export const anovaSpec: ColumnTestSpec<AnovaParams> = {
  testType: "anova",
  minGroups: 3,
  check: (columns, params) => {
    const p = { ...DEFAULTS, ...params };
    const groups = dataGroups(columns);
    if (p.posthoc === "dunnett" && !groups.some((g) => g.name === p.control)) return noControl(p);
    if (lognormal(p))
      for (const g of groups) {
        const v = g.values.find((v) => v <= 0);
        if (v !== undefined) return `The lognormal ANOVA needs values above 0; “${g.name}” holds ${v}.`;
      }
    // Games-Howell and Dunnett's T3 assume unequal SDs: a saved analysis
    // forcing them onto the ordinary ANOVA must error, not silently run.
    if (!welch(p) && (p.posthoc === "games-howell" || p.posthoc === "t3")) {
      return `${p.posthoc === "games-howell" ? "Games-Howell" : "Dunnett's T3"} assumes unequal SDs (Welch's ANOVA). Create this analysis again to choose another.`;
    }
    // The test for linear trend is Prism's alternative to multiple comparisons,
    // on the ordinary ANOVA alone: the wizard never offers it with Welch's or
    // with a post-hoc, but a saved analysis could still ask for the combination.
    if (trend(p) && welch(p)) {
      return "The test for linear trend runs on the ordinary ANOVA; with unequal SDs (Welch's ANOVA) it is not offered. Create this analysis again to choose another.";
    }
    if (trend(p) && p.posthoc !== "none") {
      return "The test for linear trend is an alternative to multiple comparisons, not an addition to them. Create this analysis again to choose one or the other.";
    }
    if (!welch(p)) {
      // With one value in every group there is no within-group variation:
      // residual df = N − k = 0, so R's F and P are NaN (nulls) while eta
      // squared misleadingly reads 1. Name it instead of silent nulls.
      // (Welch's ANOVA is checked below — it already needs ≥ 2 values in
      // each group, so this case can't reach it.)
      const total = groups.reduce((s, g) => s + g.values.length, 0);
      if (groups.length >= 3 && total === groups.length)
        return "Each group holds only one value, so there is no within-group variation to compare against — one-way ANOVA needs at least one group with two or more values.";
      return undefined;
    }
    for (const g of groups) {
      if (g.values.length < 2)
        return `“${g.name}” holds ${g.values.length} value; this test needs at least 2 in each group.`;
      if (g.values.every((v) => v === g.values[0]))
        return `“${g.name}”'s values are all identical: this test needs some scatter in each group.`;
    }
  },
  // The groups are compared on the scatter within them.
  checkGroups: (groups) => {
    const n = groups.reduce((a, g) => a + g.values.length, 0);
    if (n <= groups.length)
      return `One-way ANOVA needs more values than groups: the ${groups.length} groups hold ${n}.`;
    if (groups.every((g) => identical(g.values)))
      return "Each group's values are identical: there is no scatter within the groups to compare them on.";
  },
  // Lognormal: everything runs on the logarithms (taken in R); each group's geometric mean,
  // and each comparison's ratio of geometric means, its CI's bounds made ratios too.
  rCode: (groups, params) => {
    const p = { ...DEFAULTS, ...params };
    const g = groups.map((_, i) => `g${i}`);
    const logs = lognormal(p) ? `;${g.map((x) => `${x}<-log(${x})`).join(";")};v<-log(v)` : "";
    const setup =
      `${R_EFFECT_CI};${groupsSetup(groups)}${logs};G<-list(${g.join(",")});` +
      // Centered first: the group means and variances are taken on the values
      // shifted by the grand mean, so the differences between groups — which
      // Welch's F, Brown-Forsythe's F*, and every post-hoc comparison are
      // built from — are computed on O(1) numbers, not on values alike in
      // their first digits (1000000000000.4…: the raw means differ from each
      // other only past the 13th digit, so m[i]−m[j] loses the differences
      // and the post-hoc P values read up to 48% off, some Games-Howell P
      // values exactly 0). The shift cancels in every contrast (and in var),
      // so the statistics are unchanged — only precise. The lognormal
      // geometric means below add the shift back (m + mean(v)). v0 is the
      // centered response itself, for TukeyHSD below: its QR on the raw
      // values loses the group differences exactly as aov's did.
      // At extreme magnitudes (centered values past 1e100, or below
      // 1e-100) aov's sums of squares overflow to Inf / underflow to 0 and
      // F comes back blank where the scaled fit is exact — so the centered
      // response is divided by its own max magnitude there (sc=1, the
      // ordinary path, everywhere else; the lognormal logs never overflow,
      // so that path keeps sc=1). F, P and eta² are unchanged by the
      // scaling; `rs` in anovaFrom rescales the reported SS and intervals.
      (lognormal(p)
        ? `gm<-mean(v);sc<-1;v0<-v-gm;G<-lapply(G,function(x)x-gm);`
        : `gm<-mean(v);sc<-max(abs(v-gm));if(!(sc>1e100||(sc>0&&sc<1e-100)))sc<-1;v0<-(v-gm)/sc;G<-lapply(G,function(x)(x-gm)/sc);`) +
      `n<-lengths(G);m<-sapply(G,mean);s2<-sapply(G,var);a<-summary(aov(v0~gr))[[1]]` +
      (welch(p) ? ";w<-oneway.test(v0~gr,var.equal=FALSE)" : "");
    return anovaFrom(setup, groups, p, true);
  },
  // From summaries: every ANOVA but the lognormal one, which needs each value's logarithm.
  summaryCode: (groups, params) =>
    lognormal(params)
      ? undefined
      : // The same extreme-magnitude scaling as the values path: a typed SD
        // or mean past 1e100 (or below 1e-100) squares to Inf/0 in `sa`, so
        // at extremes the mean deviations and SDs are divided by sc first
        // (`rs` in anovaFrom rescales the reported SS and intervals back).
        anovaFrom(
          // wm via deviations from m[1]: sum(n*m) overflows at 1e308.
          // The pairwise contrasts are preserved BEFORE the pooled shift
          // (each mean divided by sc first, then differenced — sweep 131:
          // referencing mr[1] erased small contrasts when the FIRST mean
          // was huge, e.g. [1e20,1,2] read the 1-vs-2 diff as 0):
          // shifting first erases a small contrast beside a huge mean even
          // at sc=1 — [1,2,1e20] read diff 0, t 0, P 1 for the first pair
          // while the displayed difference stayed -1. `dfm` is that matrix
          // read by index, for every comparison branch (GH, T3, Welch FDR).
          `${R_EFFECT_CI};wm<-m[1]+sum((n/sum(n))*(m-m[1]));sc<-max(c(abs(m-wm),s));if(!(sc>1e100||(sc>0&&sc<1e-100)))sc<-1;mr<-m;dm<-outer(mr/sc,mr/sc,"-");dfm<-function(i,j)dm[i,j];m<-(m-wm)/sc;s<-s/sc;s2<-s^2;a<-sa()${welch(params) ? ";w<-wsum()" : ""}`,
          groups,
          params,
          false,
          "dfm",
        ),
  summaryCheck: (groups, params) => {
    const p = { ...DEFAULTS, ...params };
    if (p.posthoc === "dunnett" && !groups.some((g) => g.name === p.control)) return noControl(p);
    const flat = ownVariances(p) && groups.find((g) => g.sd === 0);
    if (flat) return `“${flat.name}”'s SD is 0: this test needs some scatter in each group.`;
  },
  rows: (v, groups, params) => [
    ...(welch(params)
      ? [
          { label: "F (Welch)", value: v.F },
          { label: "DFn", value: v.dfn },
          { label: "DFd", value: v.dfd },
          pRow("P value", v.p),
          // The Brown-Forsythe ANOVA beside Welch's: same null, another F
          // and denominator df for unequal variances (Prism reports both).
          { label: "F (Brown-Forsythe)", value: v.bfF },
          { label: "DFn (Brown-Forsythe)", value: v.bfDfn },
          { label: "DFd (Brown-Forsythe)", value: v.bfDfd },
          pRow("P value (Brown-Forsythe)", v.bfP),
        ]
      : [
          { label: "F", value: v.F },
          { label: "DFn", value: v.dfn },
          { label: "DFd", value: v.dfd },
          pRow("P value", v.p),
          { label: "R squared (eta squared)", value: v.eta2 },
          { label: "Cohen's f", value: v.f },
        ]),
    ...(lognormal(params) ? groups.map((g, i) => ({ label: `Geometric mean (${g.name})`, value: v[`gm${i}`] })) : []),
    ...(trend(params)
      ? [
          { label: "Slope (test for linear trend)", value: v.trSlope },
          { label: "R squared (linear trend, effect size)", value: v.trR2eff },
          { label: "R squared (linear trend, alerting)", value: v.trR2alert },
          pRow("P value (linear trend)", v.trPlin),
          ...(groups.length >= 4 ? [pRow("P value (nonlinear trend)", v.trPnonlin)] : []),
        ]
      : []),
  ],
  // One factor, so the single effect's partial eta squared is its eta
  // squared (Prism: R² = η² = partial η² in one-way ANOVA). Welch's has no
  // sums of squares, so it reports no effect-size table.
  effectSizes: (v, _groups, params) =>
    params?.effectSizes === false || welch(params)
      ? undefined
      : [
          // Ratios from the scaled SS when the fit was scaled (the raw SS
          // are NA where sc² overflowed/underflowed; see `rs`).
          effectSizeRow(
            "Between groups",
            v.ssBSc ?? v.ssB,
            v.ssESc ?? v.ssE,
            (v.ssBSc ?? v.ssB ?? 0) + (v.ssESc ?? v.ssE ?? 0),
            v.pLo,
            v.pHi,
            { dfEffect: v.dfn, dfError: v.dfd, totalEqualsPartial: true },
          ),
        ],
  ratios: lognormal,
  posthoc: posthocOf,
  pairs: (groups, params) => {
    if (isIn(PAIR_CORRECTIONS, params?.posthoc)) return comparedPairs(groups, params?.compared);
    if (params?.posthoc !== "dunnett") return pairIndices(groups.length);
    const c = controlOf(groups, params);
    return groups.flatMap((_, i): [number, number][] => (i === c ? [] : [[i, c]]));
  },
  notes: (params) =>
    (lognormal(params)
      ? `Compares the groups' geometric means: the ANOVA${welch(params) ? " (Welch's and Brown-Forsythe, without assuming equal SDs)" : ""} runs on the logarithms, which it assumes normal${welch(params) ? "" : " with equal variances"}; its comparisons are ratios of geometric means.`
      : welch(params)
        ? "Compares means across groups without assuming equal SDs: Welch's ANOVA and the Brown-Forsythe ANOVA are both reported; each assumes normal distributions."
        : "Compares means across groups; assumes normal distributions with equal variances. Partial eta squared equals eta squared here (one factor).") +
    (params?.posthoc === "lsd"
      ? " Fisher's LSD is uncorrected — only interpretable when the overall ANOVA was significant."
      : "") +
    (params?.posthoc === "fdr"
      ? " The False Discovery Rate (Benjamini-Hochberg) controls the expected share of false discoveries among the comparisons called significant, rather than the chance of any false positive; no confidence intervals are reported for it."
      : "") +
    (trend(params)
      ? " The test for linear trend fits the group means against column order (1, 2, 3, …) — the columns must be in a natural order and equally spaced — and tests the linear trend against the ordinary ANOVA's residual mean square; the nonlinear trend is the rest of the between-group variation."
      : ""),
  subtitle: (params) =>
    `${lognormal(params) ? "Lognormal " : ""}${welch(params) ? "Welch's and Brown-Forsythe ANOVAs" : `${lognormal(params) ? "o" : "O"}ne-way ANOVA`}`,
};
