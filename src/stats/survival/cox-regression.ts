// Cox proportional hazards regression of a Survival table, with R's survival package
// (coxph, Efron's method for tied times): each group's hazard ratio to the reference group,
// with its 95% interval (Wald) and P; the model's likelihood ratio, Wald and score
// (log-rank) tests; its concordance; and the proportional hazards assumption tested on
// scaled Schoenfeld residuals (cox.zph).
import type { AnalysisOutcome, Column, CoxParams, HazardRatioRow, StatRow } from "../types";
import { evalNamedVector } from "../webr";
import { rVec } from "../column/base";
import { survivalGroups } from "./base";

export async function runCox(columns: Column[], params: CoxParams | undefined): Promise<AnalysisOutcome> {
  const groups = survivalGroups(columns);
  if (!Array.isArray(groups)) return groups;

  // The reference first: its hazard is the one the others' are compared to.
  const ref = Math.max(
    0,
    groups.findIndex((g) => g.name === params?.reference),
  );
  const ordered = [groups[ref], ...groups.filter((_, i) => i !== ref)];
  const others = ordered.slice(1);
  const r = await evalNamedVector(
    `t<-${rVec(ordered.flatMap((g) => g.x))};s<-${rVec(ordered.flatMap((g) => g.y))}
g<-factor(${rVec(ordered.flatMap((g, i) => g.x.map(() => i + 1)))},levels=1:${ordered.length})
cf<-if(max(t)<1e-4)1/max(t) else 1
w<-0;f<-withCallingHandlers(survival::coxph(survival::Surv(t*cf,s)~g,ties="efron"),warning=function(e){w<<-1;invokeRestart("muffleWarning")});m<-summary(f);ph<-tryCatch(if(any(is.na(stats::coef(f)))) NA_real_ else survival::cox.zph(f)$table["GLOBAL","p"],error=function(e) NA_real_)
c(${others.map((_, i) => `hr_${i}=m$conf.int[${i + 1},1],lo_${i}=m$conf.int[${i + 1},3],hi_${i}=m$conf.int[${i + 1},4],p_${i}=m$coefficients[${i + 1},5]`).join(",")},
lr=unname(m$logtest[1]),df=unname(m$logtest[2]),lrp=unname(m$logtest[3]),
wald=unname(m$waldtest[1]),waldp=unname(m$waldtest[3]),score=unname(m$sctest[1]),scorep=unname(m$sctest[3]),
cindex=unname(m$concordance[1]),ph=ph,warned=w)`,
  );

  // Every coefficient NA means no group was ever at risk at another's event
  // time (disjoint follow-up): coxph then reports vacuous tests (chi-square
  // 0 on 0 df, P = 1, concordance 0.5) — open them all and say why, as the
  // log-rank runner does for its disjoint case. A single NA coefficient
  // among estimable ones leaves the tests meaningful (coxph drops it), so
  // only the all-NA case blanks.
  const noFit = others.length > 0 && others.every((_, i) => r[`hr_${i}`] == null);
  const open = (value: number | null | undefined) => (noFit ? null : (value ?? null));
  const stats: StatRow[] = [
    { label: "Likelihood ratio chi-square", value: open(r.lr) },
    { label: "df", value: open(r.df) },
    { label: "P value (likelihood ratio test)", value: open(r.lrp), p: true },
    { label: "Wald chi-square", value: open(r.wald) },
    { label: "Wald test P", value: open(r.waldp), p: true },
    { label: "Score (log-rank) chi-square", value: open(r.score) },
    { label: "Score test P", value: open(r.scorep), p: true },
    { label: "Concordance", value: open(r.cindex) },
    { label: "Proportional hazards test P", value: r.ph ?? null, p: true },
  ];
  const hazardRatios: HazardRatioRow[] = others.map((g, i) => ({
    comparison: `${g.name} vs. ${ordered[0].name}`,
    ratio: r[`hr_${i}`] ?? null,
    low: r[`lo_${i}`] ?? null,
    high: r[`hi_${i}`] ?? null,
    p: r[`p_${i}`] ?? null,
  }));

  return {
    testType: "cox",
    subtitle: "Cox proportional hazards regression",
    stats,
    groups: [],
    hazardRatios,
    notes:
      `Each group's hazard ratio to ${ordered[0].name}'s (R's survival package, coxph; Efron's method for tied ` +
      "times; Wald 95% intervals). A ratio above 1: that group's events come sooner. A small proportional " +
      "hazards P (cox.zph, scaled Schoenfeld residuals) warns that a ratio changes over time." +
      (noFit
        ? " The comparison cannot be computed — no subject from one group was at risk when another group's events occurred, so there are no hazard ratios and the model tests are open. "
        : "") +
      (r.warned
        ? " Warning: the model did not converge (a group with only events, or its events all before " +
          "another's, has no finite hazard ratio): its ratios, intervals and Wald test can't be relied on."
        : "") +
      (r.ph == null
        ? " The proportional hazards test could not be computed — a group with no event at risk leaves " +
          "a coefficient the test cannot use, so its P is open."
        : ""),
  };
}
