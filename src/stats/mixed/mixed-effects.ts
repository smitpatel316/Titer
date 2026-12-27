// Mixed-effects model — Prism's repeated-measures analysis that tolerates
// missing values: every observed cell stays in the fit (unlike
// repeated-measures ANOVA, which drops a subject entirely when any of its
// values is missing). Fit with lme4::lmer (plan 00 provisions lme4 and
// lmerTest); the denominator degrees of freedom behind the P values follow
// `dfMethod` (seq 181): Satterthwaite from lmerTest::lmer (the default when
// the param is omitted), Kenward-Roger from pbkrtest::vcovAdj +
// get_Lb_ddf, the Legacy design DF, or "auto" — Kenward-Roger when it
// computes, else Satterthwaite, else Legacy, with the notes naming the
// method that ran. Bespoke async runner
// (not a ColumnTestSpec) — it needs the long-format reshaping in TypeScript
// (build y / time / subject vectors from the wide table), one R call, and a
// coefficients table + variance components. v1: random intercept only,
// Column tables (rows = subjects) and Grouped tables (replicate columns =
// subjects); random slopes are the v2 follow-on (see types.ts). No base-R
// fallback: an aov(Error()) fit would be repeated-measures ANOVA, which drops
// incomplete subjects and silently defeats the point of the analysis.
import type {
  AnalysisOutcome,
  Column,
  ComparisonRow,
  GroupDescriptives,
  MixedEffectsDfMethod,
  MixedEffectsParams,
  RegressionCoefficient,
  StatRow,
  VarianceComponent,
} from "../types";
import { adjustFdrPValues, adjustPValues, dataGroups, describe, R_PTUKEY, rStr, rVec } from "../column/base";
import { groupsOf } from "../../lib/dataset";
import { ensurePackages, evalNamedVector, EvalCancelledError } from "../webr";
import { num } from "../../lib/format";

/** The user-facing error when the lme4/lmerTest packages cannot be loaded —
 *  never a raw R error (plan 00). Unreachable through runAnalysis (it installs
 *  requiredPackages first), but a direct runner call still fails clearly. */
export const MIXED_EFFECTS_PACKAGE_ERROR =
  "The lme4 / lmerTest R packages are not available in this build — see plan 00.";

/** The user-facing error when pbkrtest cannot be loaded for a
 *  Kenward-Roger fit — the runner only ensures it lazily, when the method
 *  is chosen, so a Satterthwaite or Legacy fit never pays for it. */
export const MIXED_EFFECTS_KR_PACKAGE_ERROR =
  "The pbkrtest R package is not available in this build, so Kenward-Roger degrees of freedom cannot be calculated — choose Satterthwaite instead.";

/** Low#243: true when an error is the user cancelling — directly
 *  (EvalCancelledError) or wrapped by classifyInstallError into a
 *  PackageError whose message embeds the cancellation. Exported for the
 *  lane pin (tests/plane15/b.ts). */
export function isCancellationError(err: unknown): boolean {
  if (err instanceof EvalCancelledError) return true;
  const detail = err instanceof Error ? err.message : String(err);
  // Sweep 132: match the wrapped EvalCancelledError phrasing only — any
  // "cancel" substring (a registry "download cancelled", a path) aborted
  // the auto fallback instead of degrading to Satterthwaite.
  return /calculation was cancelled/i.test(detail);
}

/** One long-format observation: `tm` is the numeric time/condition index
 *  (0-based column or row), `subj` identifies the subject (table row, or
 *  replicate index within a group), `grp` the between-subject factor level. */
interface LongObs {
  y: number;
  tm: number;
  subj: number;
  grp?: string;
}

/** A Grouped layout: the columns split into named groups ("A:Y1"…) with
 *  replicate columns inside them — the same signal readTable uses for its
 *  sets, plus a ":" in a column name (a grouped table with one replicate per
 *  group has one-column sets). */
function isGroupedLayout(columns: Column[]): boolean {
  return groupsOf(columns).some((g) => g.columns.length > 1) || columns.some((c) => c.name.includes(":"));
}

/** The repeated-measure factor's name: the columns' shared prefix (trailing
 *  digits/spaces trimmed), else "Condition" — e.g. T0–T3 → "T". The wizard
 *  uses the same rule, so the runner and the wizard agree on the name. */
export function columnFactorName(columns: Column[]): string {
  const names = columns.map((c) => c.name);
  let prefix = names[0] ?? "";
  for (const n of names.slice(1)) {
    let i = 0;
    while (i < prefix.length && i < n.length && prefix[i] === n[i]) i++;
    prefix = prefix.slice(0, i);
  }
  const trimmed = prefix.replace(/[\d\s._-]+$/, "");
  return trimmed || "Condition";
}

/** Column layout: columns are the repeated measurements, rows are subjects.
 *  Only individual missing cells are dropped — never a whole subject. */
function flattenColumn(columns: Column[]): {
  obs: LongObs[];
  subjectRows: number[];
  total: number;
  perColumn: number[];
} {
  const cols = dataGroups(columns);
  const rowCount = cols[0]?.byRow.length ?? 0;
  const subjectRows: number[] = [];
  for (let r = 0; r < rowCount; r++) if (cols.some((c) => c.byRow[r] != null)) subjectRows.push(r);
  const obs: LongObs[] = [];
  const perColumn = cols.map(() => 0);
  for (let j = 0; j < cols.length; j++) {
    for (const r of subjectRows) {
      const v = cols[j].byRow[r];
      if (v != null) {
        obs.push({ y: v, tm: j, subj: r });
        perColumn[j]++;
      }
    }
  }
  return { obs, subjectRows, total: subjectRows.length * cols.length, perColumn };
}

/** Grouped layout: column groups are factor A, rows are factor B (numeric row
 *  index), replicate columns are subjects — replicate k in group A is the same
 *  subject as replicate k in group B, so a replicate column missing in one
 *  group is a missing observation, not a missing subject. */
function flattenGroupedMixed(columns: Column[]): {
  obs: LongObs[];
  groups: string[];
  total: number;
  perGroup: Map<string, number>;
} {
  const groups = groupsOf(columns);
  const rowCount = columns[0]?.byRow.length ?? 0;
  const obs: LongObs[] = [];
  const perGroup = new Map<string, number>();
  let total = 0;
  // Rows holding no value at all are empty, not missing observations (like
  // flattenColumn's subjectRows): they count toward neither the total nor
  // the dropped-as-missing count. Row indices stay the original ones — tm
  // is a numeric predictor, so a gap in it is fine.
  const keptRows: number[] = [];
  for (let r = 0; r < rowCount; r++)
    if (groups.some((g) => g.columns.some((col) => col.byRow[r] != null))) keptRows.push(r);
  for (const g of groups) {
    perGroup.set(g.name, 0);
    for (const r of keptRows) {
      g.columns.forEach((col, k) => {
        total++;
        const v = col.byRow[r];
        if (v != null) {
          obs.push({ y: v, tm: r, subj: k, grp: g.name });
          perGroup.set(g.name, (perGroup.get(g.name) ?? 0) + 1);
        }
      });
    }
  }
  return { obs, groups: groups.map((g) => g.name), total, perGroup };
}

export async function runMixedEffects(
  columns: Column[],
  params: MixedEffectsParams | undefined,
): Promise<AnalysisOutcome> {
  if (params?.randomStructure === "slope") {
    return {
      error:
        "Random slopes are not yet supported — run the random-intercept model (random slopes arrive in v2).",
    };
  }
  const layout = params?.subjectId ?? (isGroupedLayout(columns) ? "replicate" : "row");

  // ── Long format + fixed-effect terms, per layout ───────────────────────
  let obs: LongObs[];
  let total: number;
  let subjectCount: number;
  let grpLevels: string[] | undefined;
  let grpName = "";
  let timeName: string;
  let timeLabels: string[];
  let interaction: boolean;
  let described: GroupDescriptives[];
  let thinLevels: { name: string; n: number }[] = [];
  if (layout === "row") {
    const cols = dataGroups(columns);
    if (cols.length < 3) {
      return { error: "Mixed-effects model needs at least 3 repeated measurements (columns with data)." };
    }
    const flat = flattenColumn(columns);
    obs = flat.obs;
    total = flat.total;
    subjectCount = flat.subjectRows.length;
    timeLabels = cols.map((c) => c.name);
    // Per-column available-case descriptives (NOT pairedGroups): the old sync
    // describe ran per column over that column's own non-missing values, and
    // the lme4 fit uses all 23 observations. pairedGroups drops the whole
    // row holding a missing value from EVERY time point, which silently
    // changed the pinned descriptives (T0/T1/T3 n 6 -> 5) in the rebase.
    described = (await describe(cols.map((c) => ({ name: c.name, values: c.values })))).groups;
    thinLevels = cols.map((c, j) => ({ name: c.name, n: flat.perColumn[j] })).filter((t) => t.n < 2);
    const sf = params?.subjectFactor;
    if (sf) {
      const rowCount = cols[0]?.byRow.length ?? 0;
      if (sf.levels.length !== rowCount) {
        return {
          error:
            `The subject factor “${sf.name}” lists ${sf.levels.length} level${sf.levels.length === 1 ? "" : "s"} ` +
            `for ${rowCount} table rows — it needs one level per row.`,
        };
      }
      const blank = flat.subjectRows.find((r) => !sf.levels[r]?.trim());
      if (blank !== undefined) {
        return { error: `The subject factor “${sf.name}” has no level for row ${blank + 1}.` };
      }
      grpLevels = [...new Set(flat.subjectRows.map((r) => sf.levels[r]!))];
      if (grpLevels.length < 2) {
        return { error: `The subject factor “${sf.name}” has only one level — it cannot be a fixed effect.` };
      }
      grpName = sf.name;
      for (const o of obs) o.grp = sf.levels[o.subj]!;
    }
    timeName = params?.fixedFactors?.[sf ? 1 : 0] ?? columnFactorName(cols);
    interaction = params?.interaction ?? false;
  } else {
    const groups = groupsOf(columns);
    if (groups.length < 2) {
      return { error: "Mixed-effects model needs at least 2 column groups." };
    }
    const rowCount = columns[0]?.byRow.length ?? 0;
    if (rowCount < 2) {
      return { error: "Mixed-effects model needs at least 2 rows." };
    }
    const flat = flattenGroupedMixed(columns);
    obs = flat.obs;
    total = flat.total;
    subjectCount = new Set(obs.map((o) => o.subj)).size;
    grpLevels = flat.groups;
    grpName = params?.fixedFactors?.[0] ?? "Group";
    described = (
      await describe(flat.groups.map((name) => ({ name, values: obs.filter((o) => o.grp === name).map((o) => o.y) })))
    ).groups;
    thinLevels = flat.groups
      .map((name) => ({ name, n: flat.perGroup.get(name) ?? 0 }))
      .filter((t) => t.n < 2);
    timeName = params?.fixedFactors?.[1] ?? "Row";
    const uniqueTm = [...new Set(obs.map((o) => o.tm))].sort((a, b) => a - b);
    timeLabels = uniqueTm.map((r) => `Row ${r + 1}`);
    interaction = params?.interaction ?? true;
  }

  if (subjectCount < 3) {
    return {
      error:
        `Mixed-effects model needs at least 3 subjects (random-effect groups) — ` +
        `this table has ${subjectCount}.`,
    };
  }
  if (obs.length / subjectCount < 3) {
    return {
      error:
        "Mixed-effects model needs at least 3 repeated measures per subject on average — " +
        `this table has ${num(obs.length / subjectCount)}.`,
    };
  }

  // Fixed-effect terms in formula order, with their display labels. R names
  // its coefficients by position, so the labels are built here in TypeScript
  // and the R variables stay the generic grp / tm (a factor named "T" would
  // shadow R's TRUE).
  // Categorical repeated factor (Prism REPEATED_MEASURES_BY_COLS): both
  // factors categorical, subjects matched across column groups, REML —
  // the factor-coded model the posthoc leg already fits, as the main fit.
  const categorical = params?.repeatedFactor === "categorical";
  const tmLevels = [...new Set(obs.map((o) => o.tm))].sort((a, b) => a - b);
  const tmLabel = (tm: number) => timeLabels[tmLevels.indexOf(tm)] ?? `Level ${tm + 1}`;
  const terms: { label: string }[] = [{ label: "Intercept" }];
  if (grpLevels) {
    for (const lv of grpLevels.slice(1)) terms.push({ label: `${grpName} (${lv} vs ${grpLevels[0]})` });
  }
  if (categorical) {
    for (const tm of tmLevels.slice(1))
      terms.push({ label: `${timeName} (${tmLabel(tm)} vs ${tmLabel(tmLevels[0]!)})` });
  } else terms.push({ label: timeName });
  if (interaction && grpLevels) {
    for (const lv of grpLevels.slice(1)) {
      if (categorical) {
        for (const tm of tmLevels.slice(1))
          terms.push({
            label: `${grpName} × ${timeName} (${lv} vs ${grpLevels[0]}, ${tmLabel(tm)} vs ${tmLabel(tmLevels[0]!)})`,
          });
      } else terms.push({ label: `${grpName} × ${timeName} (${lv} vs ${grpLevels[0]})` });
    }
  }
  const fixedPart =
    grpLevels == null ? timeName : interaction ? `${grpName} * ${timeName}` : `${grpName} + ${timeName}`;
  const equation = `y ~ ${fixedPart} + (1 | subject)`;
  const tmVar = categorical ? "tmf" : "tm";
  const formula =
    grpLevels == null
      ? `y~${tmVar}+(1|subj)`
      : interaction
        ? `y~grp*${tmVar}+(1|subj)`
        : `y~grp+${tmVar}+(1|subj)`;

  // ── Denominator DF (seq 181) ───────────────────────────────────────────
  // Omitted keeps "satterthwaite" — Titer's behaviour until now, so saved
  // analyses and the reference pins don't move; the wizard always sets the
  // method explicitly (defaulting to Prism's default, Kenward-Roger).
  const dfMethod: MixedEffectsDfMethod = params?.dfMethod ?? "satterthwaite";
  // Legacy DF — Prism's "within cells" term: n − p − (s − 1), with n the
  // observations used, p the fixed-effect parameters (terms.length) and s
  // the subjects. Complete + balanced this is (s−1)(a−1) for a one-way
  // design; Prism's table gives every test in a two-way-with-matching
  // design the same within-cells term, so one DF serves every coefficient.
  const legacyDf = obs.length - terms.length - (subjectCount - 1);
  if (dfMethod === "legacy" && legacyDf < 1) {
    return {
      error:
        `The Legacy denominator degrees of freedom are ${legacyDf} for this design — ` +
        `too few observations for the number of fixed effects and subjects. ` +
        `Choose Satterthwaite or Kenward-Roger instead.`,
    };
  }
  // Kenward-Roger needs pbkrtest, ensured lazily here — a Satterthwaite or
  // Legacy fit never pays for the install. runAnalysis already ensured
  // lme4/lmerTest; ensurePackages is idempotent for those. Under "auto"
  // a pbkrtest that cannot load is not an error: the fit proceeds and
  // Satterthwaite serves instead (krAttempted stays false, the notes
  // say so) — where an explicit Kenward-Roger errors with guidance.
  const useKr = dfMethod === "kenward-roger" || dfMethod === "auto";
  let krAttempted = false;
  if (useKr) {
    try {
      await ensurePackages(["pbkrtest"]);
      krAttempted = true;
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      // Low#243: a user cancellation during the install (EvalCancelledError,
      // or the PackageError classifyInstallError wraps it into, whose
      // message carries "cancelled") must stop this invocation — falling
      // through to the fit below starts a fresh, uncancelled evaluation.
      if (isCancellationError(err)) {
        return { error: detail };
      }
      if (dfMethod === "auto") {
        krAttempted = false;
      } else if (/not in (the )?registry|not in (the )?repo|no package called/i.test(detail)) {
        return { error: MIXED_EFFECTS_KR_PACKAGE_ERROR };
      } else {
        return {
          error:
            `Kenward-Roger degrees of freedom need the pbkrtest R package, which could not be loaded ` +
            `(${detail}) — choose Satterthwaite instead.`,
        };
      }
    }
  }

  // ── One R call ─────────────────────────────────────────────────────────
  // lmerTest::lmer (not library(lmerTest)) — summary() on its fit carries
  // the Satterthwaite df + p column; plain lmer's summary has 3 columns, so
  // the extraction branches on ncol(co) and reports p = null if lmerTest
  // ever stops providing it, rather than substituting lm p-values.
  // Kenward-Roger (pbkrtest::vcovAdj + get_Lb_ddf, one unit contrast per
  // coefficient) runs inside tryCatch: when it cannot be computed — a
  // singular fit, a variance estimated at zero — the Legacy DF takes over,
  // exactly as Prism falls back to Legacy there, and the notes say so.
  // evalNamedVector returns numbers only, so warnings are classified into
  // flags (converged / unidentifiable / boundary) instead of quoted verbatim.
  const decls = [
    `y<-${rVec(obs.map((o) => o.y))}`,
    `tm<-${rVec(obs.map((o) => o.tm))}`,
    `subj<-factor(c(${obs.map((o) => o.subj).join(",")}))`,
  ];
  if (grpLevels) {
    decls.push(
      `grp<-factor(c(${obs.map((o) => rStr(o.grp!)).join(",")}),levels=c(${grpLevels.map(rStr).join(",")}))`,
    );
  }
  if (categorical) decls.push(`tmf<-factor(tm,levels=c(${tmLevels.join(",")}))`);
  // R names its coefficients by position in summary(m)$coefficients, so a
  // rank-deficient fit that drops one (an all-zero interaction column, say)
  // would shift every later term's row and mislabel its estimate — as well
  // as crashing on co[r, 1] past the last row. Match by name instead: a
  // dropped term matches nothing and reports NA for every column.
  const coefNames = ["(Intercept)"];
  if (grpLevels) {
    for (const lv of grpLevels.slice(1)) coefNames.push(`grp${lv}`);
  }
  if (categorical) {
    for (const tm of tmLevels.slice(1)) coefNames.push(`tmf${tm}`);
  } else coefNames.push("tm");
  if (interaction && grpLevels) {
    for (const lv of grpLevels.slice(1)) {
      if (categorical) {
        for (const tm of tmLevels.slice(1)) coefNames.push(`grp${lv}:tmf${tm}`);
      } else coefNames.push(`grp${lv}:tm`);
    }
  }
  // The per-coefficient extraction, per DF method. The t statistic is the
  // same estimate/SE ratio in every method; only the SE (Kenward-Roger
  // adjusts it), the DF and the P value change. `d` is the denominator DF
  // behind `p`, reported per coefficient (Prism: each comparison gets its
  // own DF under Satterthwaite / Kenward-Roger).
  const coefKeys = terms.map((_, i) => {
    const r = i + 1;
    const est = `e${r}=if(!is.na(ix[${r}]))co[ix[${r}],1] else NA_real_`;
    const seSatt = `se${r}=if(!is.na(ix[${r}]))co[ix[${r}],2] else NA_real_`;
    const tSatt = `t${r}=if(!is.na(ix[${r}]))co[ix[${r}],if(nc>=5)4 else 3] else NA_real_`;
    const pSatt = `p${r}=if(!is.na(ix[${r}]))if(nc>=5)co[ix[${r}],5] else NA_real_ else NA_real_`;
    const dSatt = `d${r}=if(!is.na(ix[${r}]))if(nc>=5)co[ix[${r}],3] else NA_real_ else NA_real_`;
    // Legacy df can be <= 0 in sparse designs; the KR/auto fallback must
    // then report NA, not pt(., negative df) = NaN with a negative df.
    const pLegacyVal =
      legacyDf >= 1
        ? `if(!is.na(ix[${r}]))2*stats::pt(-abs(co[ix[${r}],if(nc>=5)4 else 3]),${legacyDf}) else NA_real_`
        : `NA_real_`;
    const dLegacyVal = legacyDf >= 1 ? `if(!is.na(ix[${r}]))${legacyDf} else NA_real_` : `NA_real_`;
    if (dfMethod === "legacy") return [est, seSatt, tSatt, `p${r}=${pLegacyVal}`, `d${r}=${dLegacyVal}`].join(",");
    if (dfMethod === "kenward-roger" || dfMethod === "auto") {
      // kr$ok==1: adjusted SE + KR ddf; kr$ok==0: Kenward-Roger's own
      // fallback is Legacy (Prism's rule when the KR correction cannot
      // be computed) — Auto inserts Satterthwaite between the two, so
      // its P/DF fall to the lmerTest columns when they exist (nc>=5),
      // and only then to Legacy. SE/t are the same either way.
      const seKr = `se${r}=if(kr$ok==1&&!is.na(ix[${r}]))sqrt(kr$Va[ix[${r}],ix[${r}]]) else if(!is.na(ix[${r}]))co[ix[${r}],2] else NA_real_`;
      const tKr = `t${r}=if(kr$ok==1&&!is.na(ix[${r}]))co[ix[${r}],1]/sqrt(kr$Va[ix[${r}],ix[${r}]]) else if(!is.na(ix[${r}]))co[ix[${r}],if(nc>=5)4 else 3] else NA_real_`;
      const pKr = `p${r}=if(kr$ok==1&&!is.na(ix[${r}]))2*stats::pt(-abs(co[ix[${r}],1]/sqrt(kr$Va[ix[${r}],ix[${r}]])),kr$dd[ix[${r}]]) else ${pLegacyVal}`;
      const dKr = `d${r}=if(kr$ok==1&&!is.na(ix[${r}]))kr$dd[ix[${r}]] else ${dLegacyVal}`;
      if (dfMethod === "kenward-roger") return [est, seKr, tKr, pKr, dKr].join(",");
      const pAuto = `p${r}=if(kr$ok==1&&!is.na(ix[${r}]))2*stats::pt(-abs(co[ix[${r}],1]/sqrt(kr$Va[ix[${r}],ix[${r}]])),kr$dd[ix[${r}]]) else if(!is.na(ix[${r}])&&nc>=5)co[ix[${r}],5] else ${pLegacyVal}`;
      const dAuto = `d${r}=if(kr$ok==1&&!is.na(ix[${r}]))kr$dd[ix[${r}]] else if(!is.na(ix[${r}])&&nc>=5)co[ix[${r}],3] else ${dLegacyVal}`;
      return [est, seKr, tKr, pAuto, dAuto].join(",");
    }
    return [est, seSatt, tSatt, pSatt, dSatt].join(",");
  });
  // Kenward-Roger setup: one unit contrast per fixed effect, each with its
  // own adjusted DF (get_Lb_ddf). Warnings muffled like the fit's; any
  // error lands in ok=0 and the extraction above falls back to Legacy.
  const krSetup = useKr
    ? krAttempted
      ? `nf<-length(lme4::fixef(m));` +
        `kr<-tryCatch(withCallingHandlers({Va<-pbkrtest::vcovAdj(m);dd<-sapply(seq_len(nf),function(j){L<-rep(0,nf);L[j]<-1;pbkrtest::get_Lb_ddf(m,L)});list(ok=1,Va=Va,dd=dd)},warning=function(w)invokeRestart("muffleWarning")),error=function(e)list(ok=0));`
      : `kr<-list(ok=0);`
    : "";
  const code =
    `${decls.join(";")};warns<-c();` +
    `m<-withCallingHandlers(lmerTest::lmer(${formula},REML=TRUE),` +
    `warning=function(w){warns<<-c(warns,conditionMessage(w));invokeRestart("muffleWarning")});` +
    `s<-summary(m);co<-s$coefficients;nc<-ncol(co);ix<-match(c(${coefNames.map(rStr).join(",")}),rownames(co));` +
    krSetup +
    `vc<-as.data.frame(lme4::VarCorr(m));` +
    // Nakagawa (2017) variance decomposition + residual diagnostics
    // (plane3 lane H, #140 pinned remainder): vf is the sample variance
    // of the fixed-effect predictions over the observed rows, vr the
    // summed random-effect variances; the marginal/conditional R² are
    // formed in TS from vf/vr/ve. Every piece is tryCatch-guarded to NA
    // so a diagnostics failure can never break a fit that worked before.
    // Only the Shapiro call is guarded inside (sweep 129): it errors for
    // n>5000 (and n<3, constant residuals), and wrapping all four
    // diagnostics in one tryCatch blanked the residual SD and the
    // fitted-residual correlation on every large fit too.
    `dg<-tryCatch({rs<-residuals(m);fs<-fitted(m);sw<-tryCatch(stats::shapiro.test(rs),error=function(e)list(statistic=NA_real_,p.value=NA_real_));c(sd=stats::sd(rs),w=unname(sw$statistic),p=sw$p.value,cor=stats::cor(fs,rs))},error=function(e)c(sd=NA_real_,w=NA_real_,p=NA_real_,cor=NA_real_));` +
    `nakvf<-tryCatch(stats::var(as.numeric(stats::model.matrix(m)%*%lme4::fixef(m))),error=function(e)NA_real_);` +
    `nakvr<-sum(vc$vcov[vc$grp!="Residual"]);` +
    `c(${coefKeys.join(",")},` +
    `sv=vc$vcov[vc$grp=="subj"],ssd=vc$sdcor[vc$grp=="subj"],` +
    `rv=vc$vcov[vc$grp=="Residual"],rsd=vc$sdcor[vc$grp=="Residual"],` +
    `aic=AIC(m),bic=BIC(m),ll=as.numeric(stats::logLik(m)),reml=-2*as.numeric(stats::logLik(m)),` +
    `nobs=nobs(m),ngrps=length(unique(subj)),dfres=df.residual(m),` +
    `singular=as.numeric(lme4::isSingular(m)),nwarn=length(warns),` +
    `conv=as.numeric(any(grepl("failed to converge",warns))),` +
    `unident=as.numeric(any(grepl("unidentifiable",warns))),` +
    `bound=as.numeric(any(grepl("singular|boundary",warns))),` +
    `nakVf=nakvf,nakVr=nakvr,dgSd=unname(dg["sd"]),dgW=unname(dg["w"]),dgP=unname(dg["p"]),dgCor=unname(dg["cor"])` +
    `${useKr ? ",krOk=kr$ok" : ""}${dfMethod === "auto" ? ",sattOk=as.numeric(nc>=5)" : ""})`;

  let v: Awaited<ReturnType<typeof evalNamedVector>>;
  try {
    v = await evalNamedVector(code);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    if (/there is no package called|package.*lme4|lme4.*package|lmerTest/i.test(detail)) {
      return { error: MIXED_EFFECTS_PACKAGE_ERROR };
    }
    if (dfMethod === "kenward-roger" && /pbkrtest/i.test(detail)) {
      return { error: MIXED_EFFECTS_KR_PACKAGE_ERROR };
    }
    return { error: detail };
  }

  const coefficients: RegressionCoefficient[] = terms.map((t, i) => ({
    term: t.label,
    estimate: v[`e${i + 1}`] ?? null,
    stdError: v[`se${i + 1}`] ?? null,
    t: v[`t${i + 1}`] ?? null,
    p: v[`p${i + 1}`] ?? null,
    df: v[`d${i + 1}`] ?? null,
  }));
  const varianceComponents: VarianceComponent[] = [
    { group: "Subject", component: "Intercept", variance: v.sv ?? null, sd: v.ssd ?? null },
    { group: "Residual", component: "Residual", variance: v.rv ?? null, sd: v.rsd ?? null },
  ];
  const dropped = total - obs.length;
  const stats: StatRow[] = [
    { label: "AIC", value: v.aic ?? null },
    { label: "BIC", value: v.bic ?? null },
    { label: "Log-likelihood", value: v.ll ?? null },
    { label: "REML criterion", value: v.reml ?? null },
    // Nakagawa et al. (2017): marginal R² = σ²f/(σ²f+σ²r+σ²e),
    // conditional = (σ²f+σ²r)/(denominator). Null when any variance is
    // unavailable or the denominator is not positive (a constant fit).
    ...(() => {
      const vf = v.nakVf ?? null;
      const vr = v.nakVr ?? null;
      const ve = v.rv ?? null;
      const denom = vf != null && vr != null && ve != null ? vf + vr + ve : null;
      const usable = vf != null && vr != null && ve != null && denom != null && denom > 0;
      return [
        { label: "Marginal R² (Nakagawa)", value: usable ? vf / denom : null },
        { label: "Conditional R² (Nakagawa)", value: usable ? (vf + vr) / denom : null },
      ];
    })(),
    { label: "Residuals Shapiro-Wilk W", value: v.dgW ?? null },
    { label: "Residuals Shapiro-Wilk P", value: v.dgP ?? null },
    { label: "Residual SD", value: v.dgSd ?? null },
    { label: "Fitted-residual correlation", value: v.dgCor ?? null },
    { label: "Observations used", value: v.nobs ?? obs.length },
    { label: "Observations in table", value: total },
    { label: "Observations dropped as missing", value: dropped },
    { label: "Subjects (groups)", value: v.ngrps ?? subjectCount },
    { label: "Residual DF", value: v.dfres ?? null },
  ];

  const perSubject = new Map<number, number>();
  for (const o of obs) perSubject.set(o.subj, (perSubject.get(o.subj) ?? 0) + 1);
  const singles = [...perSubject.values()].filter((n) => n === 1).length;
  // The fit never changes with the DF method — only the reference
  // distribution behind the P values. The Satterthwaite sentence is kept
  // verbatim (the reference test pins it); the other two name their engine.
  const dfNote =
    dfMethod === "legacy"
      ? "P-values by the Legacy method — denominator degrees of freedom from the design (the matching repeated-measures ANOVA error term)."
      : dfMethod === "kenward-roger"
        ? "P-values by the Kenward-Roger approximation (pbkrtest) — standard errors adjusted for the estimated variance components."
        : dfMethod === "auto"
          ? "P-values by Auto — Kenward-Roger when it can be computed, otherwise Satterthwaite (Legacy only if Satterthwaite is unavailable)."
          : "P-values by Satterthwaite's approximation (lmerTest).";
  const notesParts = [
    `Mixed-effects model: ${equation}. Random intercept per subject, fitted by restricted maximum likelihood (REML).`,
    dfNote,
    `${obs.length} of ${total} observations used (${dropped} observation${dropped === 1 ? "" : "s"} dropped as missing).`,
  ];
  if (dfMethod === "kenward-roger" && v.krOk === 0) {
    notesParts.push(
      "Kenward-Roger could not be computed for this fit, so the Legacy degrees of freedom were used instead — as Prism does when a variance component is estimated at zero.",
    );
  }
  if (dfMethod === "auto") {
    // Which leg of the Auto rule served this fit (see dfNote): the
    // pbkrtest package, the KR correction, or Satterthwaite itself.
    if (!krAttempted) {
      // pbkrtest unavailable: Satterthwaite served only if its DF columns
      // exist (sattOk) — otherwise the extraction fell to Legacy, and the
      // note must name Legacy, not Satterthwaite (sweep 129).
      notesParts.push(
        v.sattOk === 1
          ? "Auto used Satterthwaite — the pbkrtest package needed for Kenward-Roger is not available in this build."
          : "Auto used the Legacy degrees of freedom — the pbkrtest package needed for Kenward-Roger is not available in this build, and Satterthwaite could not be computed for this fit.",
      );
    } else if (v.krOk === 1) {
      notesParts.push("Auto used Kenward-Roger, which could be computed for this fit.");
    } else if (v.sattOk === 1) {
      notesParts.push(
        "Auto used Satterthwaite — Kenward-Roger could not be computed for this fit (as when a variance component is estimated at zero).",
      );
    } else {
      notesParts.push(
        "Auto used the Legacy degrees of freedom — neither Kenward-Roger nor Satterthwaite could be computed for this fit.",
      );
    }
  }
  if (dfMethod === "legacy" && dropped > 0) {
    notesParts.push(
      "The Legacy method is not reliable with missing values — Satterthwaite or Kenward-Roger is recommended.",
    );
  }
  if (singles > 0) {
    notesParts.push(
      `${singles} subject${singles === 1 ? " has" : "s have"} only a single observation and contribute${singles === 1 ? "s" : ""} no within-subject information.`,
    );
  }
  for (const t of thinLevels) {
    notesParts.push(
      `“${t.name}” has only ${t.n} observation${t.n === 1 ? "" : "s"} — its mean is a single point.`,
    );
  }
  if (v.singular === 1) {
    notesParts.push(
      "Singular fit — estimated subject variance is (near) zero; the model reduces to an ordinary regression and the random effect may not be needed.",
    );
  }
  if (v.conv === 1) {
    notesParts.push("lmer() reported the model failed to converge — fixed effects and p-values may be unreliable.");
  }
  if (v.unident === 1) {
    notesParts.push(
      "lmer() reported the model is nearly unidentifiable (very large eigenvalue) — consider rescaling the variables.",
    );
  }
  if (v.bound === 1 && v.singular !== 1) {
    notesParts.push("lmer() reported a boundary (singular) fit.");
  }
  if ((v.nwarn ?? 0) > 0 && v.conv !== 1 && v.unident !== 1 && v.bound !== 1) {
    notesParts.push("lmer() issued a warning while fitting — estimates may be unreliable.");
  }
  if (v.p1 == null) {
    notesParts.push("P-values are unavailable because lmerTest did not load — estimates are reported without p-values.");
  }
  const droppedTerms = coefficients.filter((c) => c.estimate == null).map((c) => c.term);
  if (droppedTerms.length > 0) {
    notesParts.push(
      `${droppedTerms.map((t) => `“${t}”`).join(", ")} could not be estimated — the fixed effects are ` +
        `rank-deficient, so ${droppedTerms.length === 1 ? "it was" : "they were"} dropped from the fit.`,
    );
  }

  // ── Optional post-hoc contrasts across repeated-measure levels (S2-3) ──
  // Runs a separate factor-coded REML fit only when `params?.posthoc` is
  // explicitly requested and !== "none", so the default continuous-time
  // model and all saved analyses / reference pins remain byte-identical.
  const posthoc = params?.posthoc;
  let comparisons: ComparisonRow[] | undefined;
  let comparisonsLabel: string | undefined;
  let comparisonsQValues: boolean | undefined;
  if (posthoc && posthoc !== "none") {
    const tmLevels = [...new Set(obs.map((o) => o.tm))].sort((a, b) => a - b);
    const k = tmLevels.length;
    if (k < 2) {
      return { error: "Post-hoc comparisons require at least 2 repeated-measure levels with observations." };
    }
    let pairs: [number, number][];
    let controlLabel = timeLabels[0] ?? `Level ${tmLevels[0] + 1}`;
    if (posthoc === "dunnett") {
      let ctrlIdx = 0;
      if (params?.control != null) {
        const found = timeLabels.indexOf(params.control);
        if (found < 0) {
          return {
            error: `Post-hoc control level “${params.control}” does not match any repeated-measure level (${timeLabels.join(", ")}).`,
          };
        }
        ctrlIdx = found;
      }
      controlLabel = timeLabels[ctrlIdx]!;
      pairs = [];
      for (let i = 0; i < k; i++) {
        if (i !== ctrlIdx) pairs.push([i, ctrlIdx]);
      }
    } else {
      pairs = [];
      for (let i = 0; i < k; i++) {
        for (let j = i + 1; j < k; j++) pairs.push([i, j]);
      }
    }
    const m = pairs.length;
    const fFormula =
      grpLevels == null ? "y~tmf+(1|subj)" : interaction ? "y~grp*tmf+(1|subj)" : "y~grp+tmf+(1|subj)";
    const fDecl = [
      ...decls,
      `tmf<-factor(tm,levels=c(${tmLevels.join(",")}))`,
    ];
    const pairR = pairs.map(([i, j]) => `c(${i + 1},${j + 1})`).join(",");
    const nGrp = grpLevels ? grpLevels.length : 1;
    const fCode =
      `${R_PTUKEY};` +
      `${fDecl.join(";")};` +
      `mf<-withCallingHandlers(lmerTest::lmer(${fFormula},REML=TRUE),warning=function(w)invokeRestart("muffleWarning"));` +
      `fe<-lme4::fixef(mf);nm<-names(fe);nf<-length(fe);` +
      `lv<-levels(tmf);ng<-${nGrp};` +
      `glv<-${grpLevels ? `c(${grpLevels.map(rStr).join(",")})` : "character(0)"};` +
      // Sweep 175 A2: a term lmer dropped as rank-deficient is absent
      // from fixef; silently leaving its contrast weight at 0 reported
      // a fabricated estimate for a non-estimable contrast. Track it
      // and report NA for that comparison instead.
      `estimable<-TRUE;` +
      `makeL<-function(i,j){` +
      `L<-rep(0,nf);names(L)<-nm;` +
      `if(i>1){tn<-paste0("tmf",lv[i]);if(tn%in%nm)L[tn]<-L[tn]+1 else estimable<<-FALSE;` +
      (interaction && grpLevels
        ? `if(ng>1)for(g in 2:ng){inm<-paste0("grp",glv[g],":tmf",lv[i]);if(inm%in%nm)L[inm]<-L[inm]+1/ng else estimable<<-FALSE};`
        : "") +
      `};` +
      `if(j>1){tn<-paste0("tmf",lv[j]);if(tn%in%nm)L[tn]<-L[tn]-1 else estimable<<-FALSE;` +
      (interaction && grpLevels
        ? `if(ng>1)for(g in 2:ng){inm<-paste0("grp",glv[g],":tmf",lv[j]);if(inm%in%nm)L[inm]<-L[inm]-1/ng else estimable<<-FALSE};`
        : "") +
      `};unname(L)};` +
      `pairs<-list(${pairR});` +
      `dfMode<-${rStr(dfMethod)};` +
      `krOkF<-0;` +
      (useKr && krAttempted
        ? `krVaF<-tryCatch(withCallingHandlers(as.matrix(pbkrtest::vcovAdj(mf)),warning=function(w)invokeRestart("muffleWarning")),error=function(e)NULL);` +
          `if(!is.null(krVaF))krOkF<-1;`
        : `krVaF<-NULL;`) +
      `vRaw<-as.matrix(stats::vcov(mf));` +
      `legDfF<-nobs(mf)-nf-(length(unique(subj))-1);if(legDfF<1)legDfF<-NA_real_;` +
      `usedMode<-if(dfMode=="legacy")"legacy" else if(dfMode=="kenward-roger")if(krOkF==1)"kr" else "legacy" else if(dfMode=="auto")if(krOkF==1)"kr" else "satt" else "satt";` +
      `out<-c(usedKr=as.numeric(usedMode=="kr"),usedSatt=as.numeric(usedMode=="satt"),usedLeg=as.numeric(usedMode=="legacy"));` +
      `for(idx in seq_along(pairs)){` +
      `ij<-pairs[[idx]];estimable<-TRUE;L<-makeL(ij[1],ij[2]);est<-if(estimable)sum(L*fe) else NA_real_;` +
      `if(!estimable){se<-NA_real_;dd<-NA_real_;tv<-NA_real_;pv<-NA_real_}else if(usedMode=="kr"){` +
      `se<-sqrt(as.numeric(t(L)%*%krVaF%*%L));` +
      `dd<-tryCatch(withCallingHandlers(as.numeric(pbkrtest::get_Lb_ddf(mf,L)),warning=function(w)invokeRestart("muffleWarning")),error=function(e)NA_real_);` +
      `if(!is.finite(dd)){se<-sqrt(as.numeric(t(L)%*%vRaw%*%L));dd<-legDfF};` +
      `tv<-if(is.finite(se)&&se>0)est/se else NA_real_;` +
      `pv<-if(is.finite(tv)&&is.finite(dd)&&dd>0)2*stats::pt(-abs(tv),dd) else NA_real_;` +
      `}else if(usedMode=="satt"){` +
      `ct<-tryCatch(withCallingHandlers(lmerTest::contest1D(mf,L,ddf="Satterthwaite"),warning=function(w)invokeRestart("muffleWarning")),error=function(e)NULL);` +
      `if(!is.null(ct)){` +
      `se<-as.numeric(ct[["Std. Error"]]);if(!length(se)||is.na(se))se<-sqrt(as.numeric(t(L)%*%vRaw%*%L));` +
      `dd<-as.numeric(ct[["df"]]);tv<-as.numeric(ct[["t value"]]);pv<-as.numeric(ct[["Pr(>|t|)"]]);` +
      `}else{` +
      `se<-sqrt(as.numeric(t(L)%*%vRaw%*%L));dd<-legDfF;tv<-if(is.finite(se)&&se>0)est/se else NA_real_;` +
      `pv<-if(is.finite(tv)&&is.finite(dd)&&dd>0)2*stats::pt(-abs(tv),dd) else NA_real_;` +
      `}` +
      `}else{` +
      `se<-sqrt(as.numeric(t(L)%*%vRaw%*%L));dd<-legDfF;tv<-if(is.finite(se)&&se>0)est/se else NA_real_;` +
      `pv<-if(is.finite(tv)&&is.finite(dd)&&dd>0)2*stats::pt(-abs(tv),dd) else NA_real_;` +
      `};` +
      // Method-specific simultaneous critical value (for 95% CI) and Tukey P
      `pAdj<-NA_real_;hw<-NA_real_;` +
      (posthoc === "tukey"
        ? `if(is.finite(tv)&&is.finite(dd)&&dd>0){pAdj<-ptk(abs(tv)*sqrt(2),${k},dd);` +
          `critQ<-tryCatch(if(dd>=2)stats::qtukey(0.95,${k},dd)/sqrt(2) else stats::uniroot(function(x)ptk(x*sqrt(2),${k},dd)-0.05,c(0,500))$root,error=function(e)NA_real_);` +
          `hw<-critQ*se};`
        : posthoc === "bonferroni"
          ? `if(is.finite(pv)){pAdj<-min(1,${m}*pv)};` +
            `if(is.finite(dd)&&dd>0&&is.finite(se)){hw<-stats::qt(1-0.05/(2*${m}),dd)*se};`
          : posthoc === "sidak" || posthoc === "dunnett"
            ? `if(is.finite(dd)&&dd>0&&is.finite(se)){a1<--expm1(log1p(-0.05)/${m});hw<-stats::qt(1-a1/2,dd)*se};`
            : "") +
      `out[paste0("d_",idx)]<-est;out[paste0("se_",idx)]<-se;out[paste0("t_",idx)]<-tv;` +
      `out[paste0("df_",idx)]<-dd;out[paste0("rp_",idx)]<-pv;out[paste0("ap_",idx)]<-pAdj;` +
      `out[paste0("hw_",idx)]<-hw};out`;

    let cv: Awaited<ReturnType<typeof evalNamedVector>>;
    try {
      cv = await evalNamedVector(fCode);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return { error: `Post-hoc contrast calculation failed: ${detail}` };
    }

    const rawPs = pairs.map((_, idx) => cv[`rp_${idx + 1}`] ?? null);
    let adjPs: (number | null)[];
    if (posthoc === "tukey" || posthoc === "bonferroni") {
      adjPs = pairs.map((_, idx) => cv[`ap_${idx + 1}`] ?? null);
    } else if (posthoc === "sidak" || posthoc === "dunnett") {
      adjPs = adjustPValues(rawPs, "sidak");
    } else if (posthoc === "holm-sidak") {
      adjPs = adjustPValues(rawPs, "holm-sidak");
    } else {
      adjPs = adjustFdrPValues(rawPs, "bh");
      comparisonsQValues = true;
    }

    const hasCi = posthoc === "tukey" || posthoc === "bonferroni" || posthoc === "sidak" || posthoc === "dunnett";
    comparisons = pairs.map(([i, j], idx) => {
      const diff = cv[`d_${idx + 1}`] ?? null;
      const hw = hasCi ? (cv[`hw_${idx + 1}`] ?? null) : null;
      return {
        group1: timeLabels[i]!,
        group2: timeLabels[j]!,
        diff,
        ...(hasCi && diff != null && hw != null ? { low: diff - hw, high: diff + hw } : {}),
        t: cv[`t_${idx + 1}`] ?? null,
        df: cv[`df_${idx + 1}`] ?? null,
        rawP: rawPs[idx],
        p: adjPs[idx] ?? null,
      };
    });

    const phMethodUsed =
      cv.usedKr === 1 ? "Kenward-Roger" : cv.usedSatt === 1 ? "Satterthwaite" : "Legacy";
    const phNames: Record<Exclude<typeof posthoc, "none">, string> = {
      tukey: "Tukey",
      sidak: "Šídák",
      "holm-sidak": "Holm–Šídák",
      bonferroni: "Bonferroni",
      dunnett: `vs ${controlLabel} (Šídák-adjusted)`,
      fdr: "FDR (Benjamini–Hochberg)",
    };
    comparisonsLabel = `Post-hoc contrasts across ${timeName} — ${phNames[posthoc]} (${phMethodUsed} DF)`;
    notesParts.push(
      `Post-hoc contrasts fit a factor-coded model across ${k} ${timeName} levels (${phMethodUsed} denominator DF, ${phNames[posthoc]} multiplicity adjustment).`,
    );
    if (comparisons.some((c) => c.diff == null))
      notesParts.push(
        "Some post-hoc contrasts are not estimable (rank-deficient factor model — a level or interaction term was dropped) and are reported as missing, not as zero.",
      );
  }

  return {
    testType: "mixed-effects",
    subtitle: "Mixed-effects model (random intercept)",
    equation,
    stats,
    groups: described,
    notes: notesParts.join(" "),
    coefficients,
    varianceComponents,
    ...(comparisons ? { comparisons, comparisonsLabel } : {}),
    ...(comparisonsQValues ? { comparisonsQValues: true } : {}),
  };
}
