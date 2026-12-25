// Nested t test — compares two groups using a nested mixed-effects model
// fitted by REML (`y ~ group + (1 | subcolumn)` via lme4::lmer), matching
// GraphPad Prism 11.2. Denominator degrees of freedom are the total populated
// subcolumn count minus 2 (`df = m_sub - 2`). On balanced designs with
// positive between-subcolumn variance, this matches an unpaired Student t test
// on subcolumn means exactly; when within-subcolumn variance dominates
// (singular fit, σ²_subcolumn clamped to 0), REML pools variance across
// observations instead of discarding within-subcolumn variation. When every
// subcolumn has only a single observation, it falls back cleanly to Student's
// unpaired t test on those values.
import type { AnalysisOutcome, AnalysisParams, Column, StatRow } from "../types";
import { describe, extremeScale, pRow, rVec } from "../column/base";
import { evalNamedVector } from "../webr";
import { droppedStatement, nestedObservations, remlStatement } from "./base";

const restoreLinear = (x: number | null | undefined, factor: number): number | null => {
  if (x == null || !Number.isFinite(x)) return null;
  const out = x * factor;
  return Number.isFinite(out) ? out : null;
};

export async function runNestedTTest(columns: Column[], params: AnalysisParams | undefined): Promise<AnalysisOutcome> {
  // `sets` names the two groups to compare (seq 246): on a 3+ group table
  // the caller — MCP or the wizard — picks two, and the test runs on those
  // alone. `runAnalysis` already filters the columns by `sets` before
  // calling, so this is the same filter for direct callers.
  const sets = params?.sets;
  const selected = sets?.length ? columns.filter((c) => sets.includes(c.name.split(":")[0])) : columns;
  const { obs, groups, dropped, subCount, allSingle, equalSubSizes, subSize } = nestedObservations(selected);
  if (groups.length !== 2) {
    return {
      error: sets?.length
        ? `Nested t test needs exactly two groups — sets [${sets.map((s) => `“${s}”`).join(", ")}] select ${groups.length} on this table.`
        : `Nested t test needs exactly two groups — this table has ${groups.length}.`,
    };
  }
  const empty = groups.filter((g) => g.means.length === 0);
  if (empty.length) {
    return {
      error: `Group “${empty[0].name}” has no subcolumns with values. Enter data into at least one subcolumn and try again.`,
    };
  }
  const thin = groups.filter((g) => g.means.length < 2);
  if (thin.length) {
    return {
      error:
        `Nested t test needs at least two subcolumns with values in each group — with one subcolumn per group ` +
        `there is no variation to test. “${thin[0].name}” has ${thin[0].means.length}.`,
    };
  }
  const [g0, g1] = groups;
  const df = subCount - 2;
  const described = (
    await describe(
      groups.map((g) => ({ name: g.name, values: g.means })),
    )
  ).groups;

  if (allSingle) {
    // No within-subcolumn replication (N == subCount): lmer cannot separate
    // random-intercept variance from residual variance, and the exact limit
    // is Student's unpaired t test on the single value per subcolumn.
    const ext = extremeScale([...g0.means, ...g1.means]);
    const g0s = ext === 1 ? g0.means : g0.means.map((y) => y / ext);
    const g1s = ext === 1 ? g1.means : g1.means.map((y) => y / ext);
    const code =
      `g0<-${rVec(g0s)};g1<-${rVec(g1s)};allv<-c(g0,g1);mu0<-mean(allv);` +
      `sc<-max(abs(allv-mu0));` +
      `if(!(sc>0)){c(t=NA_real_,df=${df},p=NA_real_,m1=mu0,m2=mu0,diff=0,lo=0,hi=0,sc=1,singular=0)}` +
      `else{if(!(sc>1e100||sc<1e-100||(abs(mu0)>0&&abs(mu0)>1e8*sc)))sc<-1;` +
      `g0c<-(g0-mu0)/sc;g1c<-(g1-mu0)/sc;tt<-t.test(g1c,g0c,var.equal=TRUE);` +
      `c(t=unname(tt$statistic),df=unname(tt$parameter),p=tt$p.value,` +
      `m1=mu0+mean(g0c)*sc,m2=mu0+mean(g1c)*sc,` +
      `diff=(mean(g1c)-mean(g0c))*sc,lo=tt$conf.int[1]*sc,hi=tt$conf.int[2]*sc,sc=sc,singular=0)}`;
    const v = await evalNamedVector(code);
    return {
      testType: "nested-t-test",
      stats: [
        { label: "t", value: v.t },
        { label: "df", value: v.df },
        pRow("P value", v.p),
        { label: `Mean (${g0.name})`, value: restoreLinear(v.m1, ext) },
        { label: `Mean (${g1.name})`, value: restoreLinear(v.m2, ext) },
        { label: "Difference of means", value: restoreLinear(v.diff, ext) },
        { label: "95% CI lower", value: restoreLinear(v.lo, ext) },
        { label: "95% CI upper", value: restoreLinear(v.hi, ext) },
        { label: `Subcolumns (${g0.name})`, value: g0.means.length },
        { label: `Subcolumns (${g1.name})`, value: g1.means.length },
      ],
      groups: described,
      notes:
        remlStatement(groups, false, true) +
        droppedStatement(dropped) +
        ` Student's t test (equal variances assumed) comparing “${g0.name}” with “${g1.name}”.`,
    };
  }

  // REML nested mixed-effects fit on raw observations. Scale first in TS by
  // an exact power of 2 at extreme magnitudes (1e±140..1e±308) so R's mean
  // and differences never overflow/underflow; then center + condition in R
  // (also handles offset data like ~1e13 with small spread).
  const rawY = obs.map((o) => o.y);
  const ext = extremeScale(rawY);
  const yExt = ext === 1 ? rawY : rawY.map((y) => y / ext);
  const gIdx = obs.map((o) => o.group);
  const subIdx = obs.map((o) => o.subcolumn);

  // Positive t means group 2 (G2) > group 1 (G1), matching the prior
  // `t.test(g1, g0)` sign convention.
  // When every populated subcolumn has the same replicate count m0 >= 2
  // (even when groups differ in subcolumn count), the REML solution has an
  // exact closed form with zero optimizer noise (15 sig figs). When
  // subcolumn sizes vary, fit lme4::lmer with tight optimizer tolerance.
  const fitBlock =
    equalSubSizes && subSize >= 2
      ? `warnOther<-0;warnConv<-0;m0<-${subSize};` +
        `sm<-tapply(ysc,sub,mean);sg<-tapply(as.integer(gr),sub,function(z)z[1]);` +
        `mg1<-sum(sg==1);mg2<-sum(sg==2);` +
        `m1_sc<-mean(sm[sg==1]);m2_sc<-mean(sm[sg==2]);` +
        `ss_sub<-m0*(sum((sm[sg==1]-m1_sc)^2)+sum((sm[sg==2]-m2_sc)^2));` +
        `ms_sub<-ss_sub/${subCount - 2};` +
        `ss_res<-sum((ysc-sm[as.integer(sub)])^2);` +
        `ms_res<-ss_res/${obs.length - subCount};` +
        `if(ms_sub>ms_res){singular<-0;vres<-ms_res;vsub<-(ms_sub-ms_res)/m0;mse_eff<-ms_sub/m0}` +
        `else{singular<-1;vsub<-0;vres<-(ss_sub+ss_res)/${obs.length - 2};mse_eff<-vres/m0};` +
        `fe1<-m1_sc;diff_sc<-m2_sc-m1_sc;se_sc<-sqrt(mse_eff*(1/mg1+1/mg2));`
      : `warnOther<-0;warnConv<-0;` +
        `m<-withCallingHandlers(lme4::lmer(ysc~gr+(1|sub),REML=TRUE,control=lme4::lmerControl(optCtrl=list(xtol_abs=1e-12,ftol_abs=1e-12))),warning=function(w){msg<-conditionMessage(w);if(!grepl("singular",msg)){warnOther<<-warnOther+1;if(grepl("failed to converge|unable to evaluate|degenerate Hessian|nearly unidentifiable|Model failed",msg))warnConv<<-1};invokeRestart("muffleWarning")});` +
        `fe<-lme4::fixef(m);V<-as.matrix(stats::vcov(m));` +
        `fe1<-unname(fe[1]);diff_sc<-unname(fe[2]);se_sc<-sqrt(V[2,2]);` +
        `vc<-as.data.frame(lme4::VarCorr(m));` +
        `vsub<-vc$vcov[vc$grp=="sub"];vres<-vc$vcov[vc$grp=="Residual"];` +
        `vsub<-if(length(vsub))max(0,vsub[1]) else 0;vres<-if(length(vres))max(0,vres[1]) else 0;` +
        `singular<-as.numeric(lme4::isSingular(m));`;
  const code =
    `y<-${rVec(yExt)};gr<-factor(c(${gIdx.join(",")}),levels=1:2,labels=c("G1","G2"));` +
    `sub<-factor(c(${subIdx.join(",")}));mu0<-mean(y);yc<-y-mu0;sc<-max(abs(yc));` +
    `if(!(sc>0)){c(t=NA_real_,df=${df},p=NA_real_,m1=mu0,m2=mu0,diff=0,lo=0,hi=0,` +
    `sdSub=0,sdRes=0,icc=NA_real_,singular=0,sc=1,warnOther=0,warnConv=0)}` +
    `else{if(!(sc>1e100||sc<1e-100||(abs(mu0)>0&&abs(mu0)>1e8*sc)))sc<-1;` +
    `ysc<-yc/sc;` +
    fitBlock +
    `t_val<-if(se_sc>0)diff_sc/se_sc else NA_real_;` +
    `p_val<-if(is.finite(t_val))2*stats::pt(-abs(t_val),${df}) else NA_real_;` +
    `tcrit<-stats::qt(0.975,${df});` +
    `vt<-vsub+vres;` +
    `c(t=t_val,df=${df},p=p_val,` +
    `m1=mu0+fe1*sc,m2=mu0+(fe1+diff_sc)*sc,` +
    `diff=diff_sc*sc,lo=(diff_sc-tcrit*se_sc)*sc,hi=(diff_sc+tcrit*se_sc)*sc,` +
    `sdSub=sqrt(vsub)*sc,sdRes=sqrt(vres)*sc,` +
    `icc=if(vt>0)vsub/vt else NA_real_,singular=singular,sc=sc,warnOther=warnOther,warnConv=warnConv)}`;
  const v = await evalNamedVector(code);
  const singular = v.singular === 1;
  const stats: StatRow[] = [
    { label: "t", value: v.t },
    { label: "df", value: v.df },
    pRow("P value", v.p),
    { label: `Mean (${g0.name})`, value: restoreLinear(v.m1, ext) },
    { label: `Mean (${g1.name})`, value: restoreLinear(v.m2, ext) },
    { label: "Difference of means", value: restoreLinear(v.diff, ext) },
    { label: "95% CI lower", value: restoreLinear(v.lo, ext) },
    { label: "95% CI upper", value: restoreLinear(v.hi, ext) },
    { label: `Subcolumns (${g0.name})`, value: g0.means.length },
    { label: `Subcolumns (${g1.name})`, value: g1.means.length },
    { label: "SD (subcolumns)", value: restoreLinear(v.sdSub, ext) },
    { label: "SD (residual)", value: restoreLinear(v.sdRes, ext) },
    { label: "ICC", value: v.icc ?? null },
  ];
  return {
    testType: "nested-t-test",
    stats,
    groups: described,
    notes:
      remlStatement(groups, singular, false) +
      droppedStatement(dropped) +
      (v.warnOther
        ? v.warnConv
          ? ` The mixed-model fit reported convergence warnings; interpret the result with caution.`
          : ` The mixed-model fit reported ${v.warnOther} warning(s) other than a singular/boundary fit; interpret the result with caution.`
        : "") +
      ` Comparing “${g0.name}” with “${g1.name}” (df = ${df}).`,
  };
}
