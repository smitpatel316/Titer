// Nested one-way ANOVA — compares three or more groups using a nested
// mixed-effects model fitted by REML (`y ~ group + (1 | subcolumn)` via
// lme4::lmer), matching GraphPad Prism 11.2. Denominator df is
// `total_subcolumns - k`. On balanced designs with positive between-subcolumn
// variance, this matches one-way ANOVA on subcolumn means exactly; when
// within-subcolumn variance dominates (singular fit), REML clamps
// σ²_subcolumn = 0 and pools variance instead of discarding it. When every
// subcolumn has only a single observation, it falls back cleanly to one-way
// ANOVA on those values.
import { FDR_METHODS, NESTED_ANOVA_POSTHOCS, fdrQError } from "../types";
import type { AnalysisOutcome, Column, ComparisonRow, NestedAnovaParams, StatRow } from "../types";
import {
  adjustBkyQValues,
  adjustComparisonRows,
  adjustFdrComparisonRows,
  comparedPairs,
  describe,
  effectSizeRow,
  extremeScale,
  groupsSetup,
  pairIndices,
  pairwisePosthocStatements,
  posthocOf,
  pRow,
  R_EFFECT_CI,
  rVec,
  tukeyPosthocStatements,
} from "../column/base";
import { evalNamedVector } from "../webr";
import { droppedStatement, nestedObservations, remlStatement } from "./base";

const DEFAULTS: NestedAnovaParams = { posthoc: "none" };

const restoreLinear = (x: number | null | undefined, factor: number): number | null => {
  if (x == null || !Number.isFinite(x)) return null;
  const out = x * factor;
  return Number.isFinite(out) ? out : null;
};

/** The nested ANOVA's BKY q-values: the shared two-stage inversion
 *  (`adjustBkyQValues` in `../column/base`) — null P values pass through,
 *  the rest come back in row order. */
function adjustNestedBky(rows: ComparisonRow[]): ComparisonRow[] {
  const adjusted = adjustBkyQValues(rows.map((row) => row.p));
  return rows.map((row, i) => ({ ...row, p: adjusted[i] }));
}

export async function runNestedAnova(
  columns: Column[],
  params: NestedAnovaParams | undefined,
): Promise<AnalysisOutcome> {
  const method = params?.posthoc ?? DEFAULTS.posthoc;
  if (!NESTED_ANOVA_POSTHOCS.includes(method)) {
    return { error: `“${method}” multiple comparisons are not available for nested one-way ANOVA.` };
  }
  const scope = params?.comparisonScope ?? "all";
  if (!["all", "control", "selected"].includes(scope)) return { error: "Unknown comparison scope." };
  if (method === "tukey" && scope !== "all") return { error: "Tukey requires all pairs of groups." };
  const fdrMethod = params?.fdrMethod ?? "bky";
  const fdrQ = params?.fdrQ ?? 5;
  if (method === "fdr") {
    if (!FDR_METHODS.includes(fdrMethod)) return { error: "Unknown false-discovery-rate method." };
    const error = fdrQError(fdrQ);
    if (error) return { error };
  }
  const { obs, groups, dropped, subCount, allSingle, equalSubSizes, subSize } = nestedObservations(columns);
  if (groups.length < 3) {
    return {
      error: `Nested one-way ANOVA needs three or more groups — this table has ${groups.length}.`,
    };
  }
  const empty = groups.filter((g) => g.means.length === 0);
  if (empty.length) {
    return {
      error: `Group “${empty[0].name}” has no subcolumns with values. Enter data into at least one subcolumn and try again.`,
    };
  }
  const total = subCount;
  if (total <= groups.length) {
    return {
      error:
        `Nested one-way ANOVA needs at least one group with two or more subcolumns with values — with one ` +
        `subcolumn per group there is no variation within groups to compare against.`,
    };
  }
  const asGroups = groups.map((g) => ({ name: g.name, values: g.means }));
  let pairs = pairIndices(groups.length);
  if (method !== "none" && scope === "control") {
    const control = groups.findIndex((group) => group.name === params?.control);
    if (control < 0) return { error: "Choose a control group included in the analysis." };
    pairs = pairs.filter(([i, j]) => i === control || j === control);
  }
  if (method !== "none" && scope === "selected") {
    if (!params?.compared?.length) return { error: "Choose at least one pair to compare." };
    pairs = comparedPairs(groups, params.compared);
    if (pairs.length !== new Set(params.compared).size) {
      return { error: "Each selected comparison must identify a distinct pair of included groups." };
    }
  }
  const k = groups.length;
  const dfn = k - 1;
  const dfd = total - k;

  const fdrNames = {
    bh: "Benjamini-Hochberg",
    bky: "Benjamini-Krieger-Yekutieli (two-stage)",
    by: "Benjamini-Yekutieli",
  };
  const label = method === "fdr" ? `FDR approach (${fdrNames[fdrMethod]}, Q = ${fdrQ}%)` : posthocOf({ posthoc: method });

  if (allSingle) {
    // No within-subcolumn replication (N == total): exact limit is one-way
    // ANOVA on the single value per subcolumn.
    // Sweep 173: apply the same extremeScale guard as the REML branch
    // (values ~1e308 overflowed mean(v) here), and return the REML
    // branch's zero-variance NA result instead of letting aov/etaCI
    // throw on constant data.
    const allMeans = asGroups.flatMap((g) => g.values);
    if (allMeans.every((value) => value === allMeans[0])) {
      const { groups: described, diff } = await describe(asGroups, pairs);
      const comparisons: ComparisonRow[] | undefined = label
        ? pairs.map(([i, j]) => ({
            group1: described[i].name,
            group2: described[j].name,
            diff: diff(i, j),
            p: null,
          }))
        : undefined;
      return {
        testType: "nested-anova",
        effectSizes:
          params?.effectSizes === false
            ? undefined
            : [
                effectSizeRow("Between groups", null, null, null, null, null, {
                  dfEffect: dfn,
                  dfError: dfd,
                  totalEqualsPartial: true,
                }),
              ],
        stats: [
          { label: "F", value: null },
          { label: "DFn", value: dfn },
          { label: "DFd", value: dfd },
          pRow("P value", null),
          { label: "SS between groups", value: 0 },
          { label: "SS within groups", value: 0 },
          { label: "Grand mean", value: allMeans[0] ?? null },
          { label: "Subcolumns", value: total },
          { label: "Groups", value: k },
        ],
        groups: described,
        notes:
          remlStatement(groups, false, true) +
          droppedStatement(dropped) +
          ` All values are identical, so there is no variation to test.` +
          (label ? ` Followed by ${label}.` : ""),
        comparisons,
        comparisonsLabel: label,
        ...(method === "fdr" ? { comparisonsQValues: true } : {}),
      };
    }
    const ext = extremeScale(allMeans);
    const scaledGroups =
      ext === 1 ? asGroups : asGroups.map((g) => ({ name: g.name, values: g.values.map((y) => y / ext) }));
    const restoreSsSingle = (name: string) =>
      `{tmp_<-(${name}*sc)*sc;tmp_<-(tmp_*${ext})*${ext};if(${name}==0)0 else if(is.finite(tmp_)&&tmp_!=0)tmp_ else NA_real_}`;
    const setup =
      `${R_EFFECT_CI};${groupsSetup(scaledGroups)};sc<-max(abs(v-mean(v)));if(!(sc>1e100||(sc>0&&sc<1e-100)))sc<-1;` +
      `a<-summary(aov(I((v-mean(v))/sc)~gr))[[1]];ec<-etaCI(a$"F value"[1],a$Df[1],a$Df[2],length(v))`;
    const mainNames =
      `F=a$"F value"[1],dfn=a$Df[1],dfd=a$Df[2],p=a$"Pr(>F)"[1],` +
      `ssb=${restoreSsSingle('a$"Sum Sq"[1]')},ssw=${restoreSsSingle('a$"Sum Sq"[2]')},ssbSc=a$"Sum Sq"[1],sswSc=a$"Sum Sq"[2],grand=mean(v),pLo=ec[1],pHi=ec[2]`;
    let code: string;
    if (method === "none") {
      code = `${setup};c(${mainNames})`;
    } else {
      const ph =
        method === "tukey"
          ? tukeyPosthocStatements(k, "aov(I((v-mean(v))/sc)~gr)")
          : pairwisePosthocStatements(k, `pairwise.t.test(I((v-mean(v))/sc),gr,p.adjust.method="none")$p.value`);
      code = `${setup};${ph.setup};c(${mainNames},${ph.assign})`;
    }
    const v = await evalNamedVector(code);
    const { groups: described, diff } = await describe(asGroups, pairs);
    let comparisons: ComparisonRow[] | undefined = label
      ? pairs.map(([i, j]) => ({
          group1: described[i].name,
          group2: described[j].name,
          diff: diff(i, j),
          p: v[`p_${i}_${j}`] ?? null,
        }))
      : undefined;
    if (comparisons) {
      if (method === "sidak" || method === "holm-sidak") comparisons = adjustComparisonRows(comparisons, method);
      if (method === "fdr") {
        const raw = comparisons;
        const corrected = fdrMethod === "bky" ? adjustNestedBky(raw) : adjustFdrComparisonRows(raw, fdrMethod);
        comparisons = corrected.map((row, index) => ({
          ...row,
          rawP: raw[index].p,
          significant: row.p !== null && row.p < fdrQ / 100,
        }));
      }
      if (method === "bonferroni") {
        const count = comparisons.filter(({ p }) => p !== null).length;
        comparisons = comparisons.map((row) => ({ ...row, p: row.p === null ? null : Math.min(1, count * row.p) }));
      }
    }
    const effectSizes =
      params?.effectSizes === false
        ? undefined
        : [
            effectSizeRow(
              "Between groups",
              v.ssbSc ?? v.ssb,
              v.sswSc ?? v.ssw,
              (v.ssbSc ?? v.ssb ?? 0) + (v.sswSc ?? v.ssw ?? 0),
              v.pLo,
              v.pHi,
              { dfEffect: v.dfn, dfError: v.dfd, totalEqualsPartial: true },
            ),
          ];
    return {
      testType: "nested-anova",
      effectSizes,
      stats: [
        { label: "F", value: v.F },
        { label: "DFn", value: v.dfn },
        { label: "DFd", value: v.dfd },
        pRow("P value", v.p),
        { label: "SS between groups", value: v.ssb },
        { label: "SS within groups", value: v.ssw },
        { label: "Grand mean", value: restoreLinear(v.grand, ext) },
        { label: "Subcolumns", value: total },
        { label: "Groups", value: k },
      ],
      groups: described,
      notes:
        remlStatement(groups, false, true) +
        droppedStatement(dropped) +
        ` One-way ANOVA assuming normal distributions with equal variances` +
        (label ? `, followed by ${label}.` : `.`),
      comparisons,
      comparisonsLabel: label,
      ...(method === "fdr" ? { comparisonsQValues: true } : {}),
    };
  }

  // REML nested mixed-effects fit on raw observations. Scale first in TS by
  // an exact power of 2 at extreme magnitudes (1e±140..1e±308), then center
  // and condition in R so offset data (e.g. ~1e13 with small spread) keeps
  // full double precision. SS between/within groups stay on the subcolumn-
  // means scale so existing balanced/precision pins and blank-on-overflow
  // behavior remain intact.
  const rawY = obs.map((o) => o.y);
  const ext = extremeScale(rawY);
  const yExt = ext === 1 ? rawY : rawY.map((y) => y / ext);
  const gIdx = obs.map((o) => o.group);
  const subIdx = obs.map((o) => o.subcolumn);

  // Pairwise contrast statements matching `describe()` sign convention:
  // diff(i, j) = mean(G_i) - mean(G_j).
  const activePairs = method !== "none" ? pairs : [];
  const equalMode = equalSubSizes && subSize >= 2;
  const pairRSetup = activePairs
    .map(([i, j]) => {
      const pExpr =
        method === "tukey"
          ? `if(is.finite(t_ij))ptukey(abs(t_ij)*sqrt(2),${k},${dfd},lower.tail=FALSE) else NA_real_`
          : `if(is.finite(t_ij))2*stats::pt(-abs(t_ij),${dfd}) else NA_real_`;
      if (equalMode) {
        return (
          `d_${i}_${j}<-(gmeans[${i + 1}]-gmeans[${j + 1}])*sc;` +
          `se_ij<-sqrt(max(0,mse_eff*(1/mgs[${i + 1}]+1/mgs[${j + 1}])));` +
          `t_ij<-if(se_ij>0)(gmeans[${i + 1}]-gmeans[${j + 1}])/se_ij else NA_real_;` +
          `p_${i}_${j}<-${pExpr}`
        );
      }
      const cTerms: string[] = [];
      if (i > 0) cTerms.push(`cc[${i + 1}]<-1`);
      if (j > 0) cTerms.push(`cc[${j + 1}]<--1`);
      return (
        `cc<-rep(0,${k});${cTerms.join(";")};` +
        `d_${i}_${j}<-sum(cc*fe)*sc;` +
        `se_ij<-sqrt(max(0,as.numeric(t(cc)%*%V%*%cc)));` +
        `t_ij<-if(se_ij>0)sum(cc*fe)/se_ij else NA_real_;` +
        `p_${i}_${j}<-${pExpr}`
      );
    })
    .join(";");
  const pairRAssign = activePairs.map(([i, j]) => `d_${i}_${j}=unname(d_${i}_${j}),p_${i}_${j}=unname(p_${i}_${j})`).join(",");

  // Scale-restoration helper for SS: restore sequentially through sc and ext
  // so extreme magnitudes (nestedTiny ~1e-308, nestedHuge ~1e307) return NA
  // instead of silent 0 or Inf, while 1e13-offset data restores exactly.
  const restoreSs = (name: string) =>
    `{tmp_<-(${name}*sc)*sc;tmp_<-(tmp_*${ext})*${ext};if(${name}==0)0 else if(is.finite(tmp_)&&tmp_!=0)tmp_ else NA_real_}`;

  // Equal subcolumn replicate count m0 >= 2 has an exact closed-form REML
  // solution (15 sig figs, zero optimizer noise), matching Prism 11.2 in
  // both non-singular and singular regimes. Unequal subcolumn sizes fit
  // lme4::lmer with tight optimizer tolerance.
  const fitBlock = equalMode
    ? `warnOther<-0;warnConv<-0;m0<-${subSize};` +
      `sm_c<-unname(tapply(ysc,sub_r,mean));sg_r<-unname(tapply(as.integer(gr_r),sub_r,function(z)z[1]));` +
      `mgs<-tabulate(sg_r,nbins=${k});gmeans<-unname(tapply(sm_c,factor(sg_r,levels=1:${k}),mean));` +
      `sm_gm<-mean(sm_c);` +
      `ssb_raw<-sum(mgs*(gmeans-sm_gm)^2);` +
      `ssw_raw<-sum((sm_c-gmeans[sg_r])^2);` +
      `ss_sub<-m0*ssw_raw;ms_sub<-ss_sub/${dfd};` +
      `ss_res<-sum((ysc-sm_c[as.integer(sub_r)])^2);ms_res<-ss_res/${obs.length - subCount};` +
      `if(ms_sub>ms_res){singular<-0;vres<-ms_res;vsub<-(ms_sub-ms_res)/m0;mse_eff<-ms_sub/m0}` +
      `else{singular<-1;vsub<-0;vres<-(ss_sub+ss_res)/${obs.length - k};mse_eff<-vres/m0};` +
      `F_val<-if(mse_eff>0)(ssb_raw/${dfn})/mse_eff else NA_real_;`
    : `sm_c<-unname(tapply(ysc,sub_r,mean));sg_r<-unname(tapply(as.integer(gr_r),sub_r,function(z)z[1]));` +
      `mgs<-tabulate(sg_r,nbins=${k});gmeans<-unname(tapply(sm_c,factor(sg_r,levels=1:${k}),mean));` +
      `sm_gm<-mean(sm_c);` +
      `ssb_raw<-sum(mgs*(gmeans-sm_gm)^2);` +
      `ssw_raw<-sum((sm_c-gmeans[sg_r])^2);` +
      `warnOther<-0;warnConv<-0;` +
      `m<-withCallingHandlers(lme4::lmer(ysc~gr_r+(1|sub_r),REML=TRUE,control=lme4::lmerControl(optCtrl=list(xtol_abs=1e-12,ftol_abs=1e-12))),warning=function(w){msg<-conditionMessage(w);if(!grepl("singular",msg)){warnOther<<-warnOther+1;if(grepl("failed to converge|unable to evaluate|degenerate Hessian|nearly unidentifiable|Model failed",msg))warnConv<<-1};invokeRestart("muffleWarning")});` +
      `fe<-lme4::fixef(m);V<-as.matrix(stats::vcov(m));` +
      `b<-fe[-1];Vb<-V[-1,-1,drop=FALSE];` +
      `F_val<-tryCatch(as.numeric(t(b)%*%solve(Vb,b))/${dfn},error=function(e)NA_real_);` +
      `vc<-as.data.frame(lme4::VarCorr(m));` +
      `vsub<-vc$vcov[vc$grp=="sub_r"];vres<-vc$vcov[vc$grp=="Residual"];` +
      `vsub<-if(length(vsub))max(0,vsub[1]) else 0;vres<-if(length(vres))max(0,vres[1]) else 0;` +
      `singular<-as.numeric(lme4::isSingular(m));`;

  const code =
    `${R_EFFECT_CI};` +
    `y<-${rVec(yExt)};gr_r<-factor(c(${gIdx.join(",")}),levels=1:${k},labels=paste0("G",1:${k}));` +
    `sub_r<-factor(c(${subIdx.join(",")}));mu0<-mean(y);yc<-y-mu0;sc<-max(abs(yc));` +
    `if(!(sc>0)){` +
    `c(F=NA_real_,dfn=${dfn},dfd=${dfd},p=NA_real_,ssb=0,ssw=0,ssbSc=0,sswSc=0,` +
    `grand=mu0,pLo=NA_real_,pHi=NA_real_,sdSub=0,sdRes=0,singular=0,warnOther=0,warnConv=0` +
    `${activePairs.length ? "," + activePairs.map(([i, j]) => `d_${i}_${j}=0,p_${i}_${j}=NA_real_`).join(",") : ""})}` +
    `else{if(!(sc>1e100||sc<1e-100||(abs(mu0)>0&&abs(mu0)>1e8*sc)))sc<-1;` +
    `ysc<-yc/sc;` +
    fitBlock +
    `ssb_out<-${restoreSs("ssb_raw")};ssw_out<-${restoreSs("ssw_raw")};` +
    `grand_out<-(mu0+sm_gm*sc);` +
    `p_val<-if(is.finite(F_val))stats::pf(F_val,${dfn},${dfd},lower.tail=FALSE) else NA_real_;` +
    `ec<-if(is.finite(F_val))etaCI(F_val,${dfn},${dfd},${total}) else c(NA_real_,NA_real_);` +
    `${activePairs.length ? pairRSetup + ";" : ""}` +
    `c(F=F_val,dfn=${dfn},dfd=${dfd},p=p_val,ssb=ssb_out,ssw=ssw_out,ssbSc=ssb_raw,sswSc=ssw_raw,` +
    `grand=grand_out,pLo=ec[1],pHi=ec[2],sdSub=sqrt(vsub)*sc,sdRes=sqrt(vres)*sc,` +
    `singular=singular,warnOther=warnOther,warnConv=warnConv${pairRAssign ? "," + pairRAssign : ""})}`;

  const v = await evalNamedVector(code);
  const singular = v.singular === 1;
  const { groups: described } = await describe(asGroups, []);

  let comparisons: ComparisonRow[] | undefined = label
    ? pairs.map(([i, j]) => ({
        group1: described[i].name,
        group2: described[j].name,
        diff: restoreLinear(v[`d_${i}_${j}`], ext),
        p: v[`p_${i}_${j}`] ?? null,
      }))
    : undefined;
  if (comparisons) {
    if (method === "sidak" || method === "holm-sidak") comparisons = adjustComparisonRows(comparisons, method);
    if (method === "fdr") {
      const raw = comparisons;
      const corrected = fdrMethod === "bky" ? adjustNestedBky(raw) : adjustFdrComparisonRows(raw, fdrMethod);
      comparisons = corrected.map((row, index) => ({
        ...row,
        rawP: raw[index].p,
        significant: row.p !== null && row.p < fdrQ / 100,
      }));
    }
    if (method === "bonferroni") {
      const count = comparisons.filter(({ p }) => p !== null).length;
      comparisons = comparisons.map((row) => ({ ...row, p: row.p === null ? null : Math.min(1, count * row.p) }));
    }
  }
  // Sweep 173: SS between/within are on the subcolumn-means scale,
  // while F/P (and the eta² CI) come from the REML fit — in singular
  // or unequal-size regimes F != (SSB/DFn)/(SSW/DFd), so eta²/omega²
  // derived from the means SS disagreed with both. Derive them from
  // F instead (synthetic SS with MSE = 1: SSB = F·DFn, SSW = DFd),
  // which coincides with the SS formulas whenever F is the means
  // ANOVA F. The SS rows stay, labelled by the note below.
  const fVal = v.F;
  const effectSizes =
    params?.effectSizes === false
      ? undefined
      : [
          effectSizeRow(
            "Between groups",
            fVal != null && Number.isFinite(fVal) && fVal >= 0 ? fVal * dfn : null,
            fVal != null && Number.isFinite(fVal) && fVal >= 0 ? dfd : null,
            fVal != null && Number.isFinite(fVal) && fVal >= 0 ? fVal * dfn + dfd : null,
            v.pLo,
            v.pHi,
            { dfEffect: v.dfn, dfError: v.dfd, totalEqualsPartial: true },
          ),
        ];
  const stats: StatRow[] = [
    { label: "F", value: v.F },
    { label: "DFn", value: v.dfn },
    { label: "DFd", value: v.dfd },
    pRow("P value", v.p),
    { label: "SS between groups", value: v.ssb },
    { label: "SS within groups", value: v.ssw },
    { label: "Grand mean", value: restoreLinear(v.grand, ext) },
    { label: "Subcolumns", value: total },
    { label: "Groups", value: k },
    { label: "SD (subcolumns)", value: restoreLinear(v.sdSub, ext) },
    { label: "SD (residual)", value: restoreLinear(v.sdRes, ext) },
  ];
  return {
    testType: "nested-anova",
    effectSizes,
    stats,
    groups: described,
    notes:
      remlStatement(groups, singular, false) +
      droppedStatement(dropped) +
      ` SS between/within groups are on the subcolumn-means scale; F, P value and effect sizes are from the REML fit, so F need not equal (SS between/DFn)/(SS within/DFd) when the fit is singular or subcolumn sizes are unequal.` +
      (v.warnOther
        ? v.warnConv
          ? ` The mixed-model fit reported convergence warnings; interpret the result with caution.`
          : ` The mixed-model fit reported ${v.warnOther} warning(s) other than a singular/boundary fit; interpret the result with caution.`
        : "") +
      (label ? ` Followed by ${label}.` : ""),
    comparisons,
    comparisonsLabel: label,
    ...(method === "fdr" ? { comparisonsQValues: true } : {}),
  };
}
