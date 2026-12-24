// "Compare one group to a value" — tests whether each column differs from a
// user-chosen hypothetical value. Resolves to a one-sample t test (parametric), its
// lognormal form (the geometric mean: a t test of the logarithms against the value's),
// or a Wilcoxon signed-rank test (non-parametric), Prism-wizard style.
import type { OneSampleTParams, StatRow } from "../types";
import {
  JZS_DEFAULT_PRIOR_SCALE_R,
  TOST_DEFAULT_ALPHA,
  bayesFactorRows,
  bayesTostParamError,
  contrastSe,
  hasEquivalenceBounds,
  tostRows,
  tostStandardizedRows,
} from "../bayes-tost";
import { ciRows, declareGroups, extremeScale, identical, pRow, R_EFFECT_CI, R_HEDGES, rAlt, type ColumnTestSpec } from "./base";
import { unreachablePWarning, wilcoxonMinP } from "./rank-min-p";

const DEFAULTS: OneSampleTParams = { hypotheticalValue: 0, tails: "two-sided", gaussian: true, effectSizes: true };

/** BF + TOST rows for one column's t test (seq 938), on its tested scale. */
function bayesTostRows(
  v: Record<string, number | null>,
  i: number,
  n: number,
  p: OneSampleTParams,
  estimate: number | null,
  ciLo: number | null,
  ciHi: number | null,
  prefix: string,
) {
  const rows: StatRow[] = [];
  const t = v[`t${i}`] ?? null;
  const df = v[`df${i}`] ?? null;
  if (p.bayesFactor === true && p.gaussian && p.tails === "two-sided" && t !== null && df !== null) {
    rows.push(
      ...bayesFactorRows({
        t,
        effectiveN: n,
        df,
        priorScaleR: p.bayesPriorScaleR ?? JZS_DEFAULT_PRIOR_SCALE_R,
        prefix,
      }),
    );
  }
  if (p.gaussian && hasEquivalenceBounds(p)) {
    if (p.equivalenceScale === "standardized") {
      rows.push(
        ...tostStandardizedRows({
          t,
          df,
          deltaPerT: n > 0 ? 1 / Math.sqrt(n) : null,
          lower: p.equivalenceLower,
          upper: p.equivalenceUpper,
          alpha: p.equivalenceAlpha ?? TOST_DEFAULT_ALPHA,
          prefix,
        }),
      );
    } else {
      rows.push(
        ...tostRows({
          estimate,
          se: contrastSe(estimate, t, df, ciLo, ciHi),
          df,
          lower: p.equivalenceLower,
          upper: p.equivalenceUpper,
          alpha: p.equivalenceAlpha ?? TOST_DEFAULT_ALPHA,
          prefix,
        }),
      );
    }
  }
  return rows;
}

export const oneSampleTSpec: ColumnTestSpec<OneSampleTParams> = {
  testType: "one-sample-t",
  minGroups: 1,
  // 1, not 2: the Wilcoxon path computes at n=1 in R (p=1); checkGroups keeps
  // the at-least-2 refusal for the Gaussian paths alone (L2).
  minValues: 1,
  check: (_, params) => {
    const p = { ...DEFAULTS, ...params };
    const bayesErr = bayesTostParamError(p);
    if (bayesErr) return bayesErr;
    if (p.gaussian && p.lognormal && !(p.hypotheticalValue > 0))
      return `A geometric mean is compared to a value above 0, not ${p.hypotheticalValue}.`;
  },
  checkGroups: (groups, params) => {
    const p = { ...DEFAULTS, ...params };
    for (const g of groups) {
      if (p.gaussian && g.values.length < 2)
        return `“${g.name}” holds ${g.values.length} value${g.values.length === 1 ? "" : "s"}; this test needs at least 2 in each group.`;
      const nonPositive = p.gaussian && p.lognormal ? g.values.find((v) => v <= 0) : undefined;
      if (nonPositive !== undefined)
        return `The lognormal t test needs values above 0; “${g.name}” holds ${nonPositive}.`;
      if (p.gaussian && identical(g.values))
        return `“${g.name}”'s values are all identical: the one-sample t test needs some scatter.`;
      if (!p.gaussian && g.values.every((v) => v === p.hypotheticalValue))
        return `Every value of “${g.name}” equals ${p.hypotheticalValue}: the Wilcoxon test has no difference to rank.`;
    }
  },
  rCode: (groups, params) => {
    const p = { ...DEFAULTS, ...params };
    const alt = rAlt(p.tails);
    const decl = declareGroups(groups);
    if (!p.gaussian) {
      // conf.int gives the Hodges-Lehmann pseudo-median and its CI (shifted
      // by the hypothetical value below); rb is the matched rank-biserial
      // correlation of the signed differences (Kerby 1958), as in the paired
      // two-group test.
      const stmts = groups.map(
        (_, i) =>
          `wt${i}<-suppressWarnings(wilcox.test(g${i},mu=${p.hypotheticalValue},alternative="${alt}",conf.int=TRUE));` +
          `dz${i}<-g${i}-${p.hypotheticalValue};zz${i}<-dz${i}[dz${i}!=0];rk${i}<-rank(abs(zz${i}));` +
          `rbv${i}<-(sum(rk${i}[zz${i}>0])-sum(rk${i}[zz${i}<0]))/sum(rk${i})`,
      );
      const vals = groups.map(
        (_, i) =>
          `V${i}=unname(wt${i}$statistic),p${i}=wt${i}$p.value,mh${i}=median(g${i})-${p.hypotheticalValue},` +
          `hl${i}=unname(wt${i}$estimate)-${p.hypotheticalValue},hlLo${i}=wt${i}$conf.int[1]-${p.hypotheticalValue},hlHi${i}=wt${i}$conf.int[2]-${p.hypotheticalValue},al${i}=attr(wt${i}$conf.int,"conf.level"),rb${i}=rbv${i}`,
      );
      return `${decl};${stmts.join(";")};c(${vals.join(",")})`;
    }
    if (p.lognormal) {
      const stmts = groups.map(
        (_, i) => `tt${i}<-t.test(log(g${i}),mu=log(${p.hypotheticalValue}),alternative="${alt}")`,
      );
      const vals = groups.map(
        (_, i) =>
          `t${i}=unname(tt${i}$statistic),df${i}=unname(tt${i}$parameter),p${i}=tt${i}$p.value,` +
          `gm${i}=exp(unname(tt${i}$estimate)),ci_lo${i}=exp(tt${i}$conf.int[1]),ci_hi${i}=exp(tt${i}$conf.int[2])`,
      );
      return `${decl};${stmts.join(";")};c(${vals.join(",")})`;
    }
    // Extreme magnitudes: scale values (and mu) by a power of two (exact; t
    // and effect sizes are scale-invariant) and multiply estimates back (L2).
    // The scale follows the values (the squares R computes): a huge mu with
    // ordinary values needs none — scaling ordinary values by mu's scale
    // underflows their variance to 0 ("essentially constant"). Only when
    // mu/scale itself would overflow does the combined scale stand.
    const scales = groups.map((g) => {
      const fromValues = extremeScale(g.values);
      return fromValues === 1 || Number.isFinite(p.hypotheticalValue / fromValues)
        ? fromValues
        : extremeScale([...g.values, p.hypotheticalValue]);
    });
    const mus = groups.map((_, i) => p.hypotheticalValue / scales[i]!);
    const stmts = groups.map(
      (_, i) =>
        `${scales[i] === 1 ? "" : `g${i}<-g${i}/${scales[i]};`}tt${i}<-t.test(g${i},mu=${mus[i]},alternative="${alt}")`,
    );
    // Effect size: the distance to the hypothetical value in SDs. Its 95%
    // CI (and Hedges' g's) by noncentral-t inversion: t = d·√n, so the
    // ncp's CI scales by 1/√n; one-tailed, the one-sided bound instead.
    const tc = groups.map(
      (_, i) =>
        `tc${i}<-if("${alt}"=="two.sided")tci(tt${i}$statistic,tt${i}$parameter)else tci1(tt${i}$statistic,tt${i}$parameter,"${alt}");` +
        `dLo${i}=tc${i}[1]/sqrt(length(g${i}));dHi${i}=tc${i}[2]/sqrt(length(g${i}))`,
    );
    const backs = groups.map((_, i) => (scales[i] === 1 ? "" : `*${scales[i]}`));
    const vals = groups.map(
      (_, i) =>
        `t${i}=unname(tt${i}$statistic),df${i}=unname(tt${i}$parameter),p${i}=tt${i}$p.value,` +
        // Low#114: restore the estimate to the original scale BEFORE
        // subtracting the original hypothetical value — mu/scale underflows
        // to 0 at extreme scales and would silently erase a tiny mu.
        `md${i}=unname(tt${i}$estimate)${backs[i]}-${p.hypotheticalValue},ci_lo${i}=tt${i}$conf.int[1]${backs[i]},ci_hi${i}=tt${i}$conf.int[2]${backs[i]},` +
        `d${i}=(mean(g${i})-${mus[i]})/sd(g${i}),` +
        `g${i}=(mean(g${i})-${mus[i]})/sd(g${i})*J(length(g${i})-1),` +
        `dLo${i}=dLo${i},dHi${i}=dHi${i},gLo${i}=dLo${i}*J(length(g${i})-1),gHi${i}=dHi${i}*J(length(g${i})-1)`,
    );
    return `${decl};${R_HEDGES};${R_EFFECT_CI};${stmts.join(";")};${tc.join(";")};c(${vals.join(",")})`;
  },
  rows: (v, groups, params) => {
    const p = { ...DEFAULTS, ...params };
    if (!p.gaussian) {
      return groups.flatMap((g, i) => [
        { label: `${g.name} — Test statistic (V)`, value: v[`V${i}`] },
        pRow(`${g.name} — P value`, v[`p${i}`]),
        { label: `${g.name} — Median vs. hypothetical`, value: v[`mh${i}`] },
        ...(p.effectSizes === false
          ? []
          : [
              { label: `${g.name} — Hodges-Lehmann pseudo-median vs. hypothetical`, value: v[`hl${i}`] },
              ...ciRows(p.tails, v[`hlLo${i}`] ?? null, v[`hlHi${i}`] ?? null, `${g.name} — Hodges-Lehmann pseudo-median vs. hypothetical `),
              // Seq 970: same achieved-level surfacing as the two-group
              // test — R's exact interval may not reach the requested 95%.
              ...(v[`al${i}`] != null && v[`al${i}`]! < 0.95
                ? [{ label: `${g.name} — Achieved confidence level (Hodges-Lehmann interval)`, value: v[`al${i}`] }]
                : []),
              { label: `${g.name} — Matched-pairs rank-biserial correlation`, value: v[`rb${i}`] ?? null },
            ]),
      ]);
    }
    if (p.lognormal)
      return groups.flatMap((g, i) => {
        const gm = v[`gm${i}`] ?? null;
        const logEst = gm !== null && gm > 0 ? Math.log(gm) - Math.log(p.hypotheticalValue) : null;
        const logLo = v[`ci_lo${i}`];
        const logHi = v[`ci_hi${i}`];
        return [
          { label: `${g.name} — t`, value: v[`t${i}`] },
          { label: `${g.name} — df`, value: v[`df${i}`] },
          pRow(`${g.name} — P value`, v[`p${i}`]),
          { label: `${g.name} — Geometric mean`, value: v[`gm${i}`] },
          ...ciRows(p.tails, v[`ci_lo${i}`], v[`ci_hi${i}`], `${g.name} — Geometric mean `, true),
          ...bayesTostRows(
            v,
            i,
            g.n,
            p,
            logEst,
            logLo != null && logLo > 0 ? Math.log(logLo) - Math.log(p.hypotheticalValue) : null,
            logHi != null && logHi > 0 ? Math.log(logHi) - Math.log(p.hypotheticalValue) : null,
            `${g.name} — `,
          ),
        ];
      });
    return groups.flatMap((g, i) => [
      { label: `${g.name} — t`, value: v[`t${i}`] },
      { label: `${g.name} — df`, value: v[`df${i}`] },
      pRow(`${g.name} — P value`, v[`p${i}`]),
      { label: `${g.name} — Mean vs. hypothetical`, value: v[`md${i}`] },
      ...ciRows(p.tails, v[`ci_lo${i}`], v[`ci_hi${i}`], `${g.name} — `),
      ...(p.effectSizes === false
        ? []
        : [
            { label: `${g.name} — Cohen's d`, value: v[`d${i}`] },
            ...ciRows(p.tails, v[`dLo${i}`], v[`dHi${i}`], `${g.name} — Cohen's d `),
            { label: `${g.name} — Hedges' g`, value: v[`g${i}`] },
            ...ciRows(p.tails, v[`gLo${i}`], v[`gHi${i}`], `${g.name} — Hedges' g `),
          ]),
      ...bayesTostRows(v, i, g.n, p, v[`md${i}`] ?? null, v[`ci_lo${i}`] ?? null, v[`ci_hi${i}`] ?? null, `${g.name} — `),
    ]);
  },
  notes: (params, groups) => {
    const p = { ...DEFAULTS, ...params };
    const tail = p.tails === "two-sided" ? "Two-tailed P value." : "One-tailed P value.";
    if (!p.gaussian) {
      // Sweep 167: aggregate per column, not across columns — a
      // tied small column (exact conditional) beside a tied large
      // one (normal approximation) was described by whichever
      // single sentence the cross-column `every` picked, which is
      // wrong for one of them either way.
      const tiedGroups = groups
        .map((g) => {
          const d = g.values.map((v) => Math.abs(v - p.hypotheticalValue)).filter((v) => v !== 0);
          return {
            name: g.name,
            tied: d.length !== new Set(d).size || g.values.some((v) => v === p.hypotheticalValue),
            exact: d.length < 50,
          };
        })
        .filter((g) => g.tied);
      const tiedExact = tiedGroups.filter((g) => g.exact);
      const tiedApprox = tiedGroups.filter((g) => !g.exact);
      const tiedNote =
        tiedExact.length && tiedApprox.length
          ? ` Tied or zero differences present — ${tiedExact.map((g) => `“${g.name}”`).join(", ")} ${tiedExact.length === 1 ? "uses" : "use"} the exact conditional distribution (zero differences dropped), while ${tiedApprox.map((g) => `“${g.name}”`).join(", ")} ${tiedApprox.length === 1 ? "uses" : "use"} the normal approximation (tie-corrected, zero differences dropped).`
          : tiedExact.length
            ? ` Tied or zero differences present — the P value uses the exact conditional distribution (zero differences dropped), not the normal approximation.`
            : tiedApprox.length
              ? ` Tied or zero differences present — the P value uses the normal approximation (tie-corrected, zero differences dropped), not the exact distribution.`
              : "";
      // Seq 965/970: per column, warn when the exact floor for its
      // non-zero differences sits above 0.05 — tied |differences|
      // included, since R 4.6's exact conditional P value respects
      // the same floor.
      const unreachable = groups
        .map((g) => {
          const absDiffs = g.values
            .map((v) => Math.abs(v - p.hypotheticalValue))
            .filter((v) => v !== 0);
          const warn = unreachablePWarning(
            wilcoxonMinP(absDiffs.length, p.tails),
            `${absDiffs.length} non-zero difference${absDiffs.length === 1 ? "" : "s"}`,
          );
          return warn ? ` “${g.name}”:${warn}` : "";
        })
        .join("");
      return (
        `Non-parametric: tests whether each column's median differs from the hypothetical value ${p.hypotheticalValue}, with no normality assumption. ${tail}` +
        tiedNote +
        unreachable
      );
    }
    const extra =
      (p.bayesFactor === true && p.tails === "two-sided"
        ? ` Bayes factor: the two-sided JZS BF10 uses a Cauchy prior-scale r = ${Number((p.bayesPriorScaleR ?? JZS_DEFAULT_PRIOR_SCALE_R).toFixed(4))} on the standardized effect (BF10 > 1 favours the alternative; BF01 = 1/BF10 favours the null); BF10 across r in [0.1, 2.0] is tabled as a robustness curve.`
        : "") +
      (hasEquivalenceBounds(p)
        ? p.equivalenceScale === "standardized"
          ? ` Equivalence (TOST): two one-sided noncentral-t tests at alpha = ${p.equivalenceAlpha ?? TOST_DEFAULT_ALPHA} against bounds [${p.equivalenceLower}, ${p.equivalenceUpper}] in standardized (Cohen's d) units on the ${p.lognormal ? "log" : "difference"} scale; the effect is equivalent when the ${Number(((1 - 2 * (p.equivalenceAlpha ?? TOST_DEFAULT_ALPHA)) * 100).toFixed(2))}% CI for the standardized effect lies inside the bounds.`
          : ` Equivalence (TOST): two one-sided tests at alpha = ${p.equivalenceAlpha ?? TOST_DEFAULT_ALPHA} against bounds [${p.equivalenceLower}, ${p.equivalenceUpper}] on the ${p.lognormal ? "log" : "difference"} scale; the effect is equivalent when the ${Number(((1 - 2 * (p.equivalenceAlpha ?? TOST_DEFAULT_ALPHA)) * 100).toFixed(2))}% CI lies inside the bounds.`
        : "");
    if (p.lognormal)
      return `Tests whether each column's geometric mean differs from the hypothetical value ${p.hypotheticalValue}: a t test of the logarithms against log(${p.hypotheticalValue}). Assumes lognormally distributed data. ${tail}${extra}`;
    return `Tests whether each column's mean differs from the hypothetical value ${p.hypotheticalValue}. Assumes normally distributed data. ${tail}${extra}`;
  },
  subtitle: (params) => {
    const p = { ...DEFAULTS, ...params };
    if (p.gaussian && p.lognormal) return `Lognormal one-sample t test (H0: geometric mean = ${p.hypotheticalValue})`;
    return p.gaussian
      ? `One-sample t test (H0: mean = ${p.hypotheticalValue})`
      : `Wilcoxon signed-rank test (H0: median = ${p.hypotheticalValue})`;
  },
};
