// A test's conditions, checked by R after it ran: each data set's normality (Shapiro-Wilk)
// where the test assumes it, the equality of SDs where it does, the residuals of a model, the
// expected counts of a chi-square, a Cox model's proportional hazards. A check never stops a
// test: it says whether a condition holds and, when it doesn't, what to consider instead.
import { num, pText } from "../../lib/format";
import { dataGroups, pairedGroups, rStr, rVec, type Group } from "../column/base";
import { flattenGrouped, flattenThreeWay, rowGroupBands } from "../grouped/base";
import { nestedMeans } from "../nested/base";
import { canonicalLevelOf, levelsOf, pairUp, splitXY, xyPoints } from "../../lib/dataset";
import type { RowGroup } from "../../store/types";
import { evalNamedVector } from "../webr";
import { summarizedGroups } from "../column/summaries";
import type { SummaryFormat } from "../../lib/summary-format";
import type { AnalysisParams, AnalysisResult, AnalysisType, Check, Column, LinearRegressionParams } from "../types";

/** X and the chosen Y series, as `xy/linear-regression`'s `pickXY` (upstream imports it;
 *  Titer's copy is not exported — Lane B owns that file, so this local copy stands until
 *  the export lands, when this should import it instead). */
function pickXY(columns: Column[], params: LinearRegressionParams | undefined): Group[] {
  const named = (name?: string) => columns.find((c) => c.name === name);
  let points: { x: number[]; y: number[] } | undefined;
  if (params?.x !== undefined) {
    const [x, y] = [named(params.x), named(params.y)];
    if (x && y) points = pairUp(x, y);
  } else {
    const { x, ys } = splitXY(columns);
    const y = params?.y === undefined ? ys[0] : ys.find((s) => s.name === params.y);
    if (x && y) points = xyPoints(x, y);
  }
  return points ? [{ name: "", values: points.x }, { name: "", values: points.y }] : [];
}

type Params = Record<string, unknown> | undefined;

/** R: `sw(x)`, Shapiro-Wilk's P, none (NA) outside 3 to 5000 values or for values all alike.
 *  Low#205: the all-alike test is exact equality, not var(x)==0 — squared
 *  deviations of tiny scaled residuals underflow to var 0 although the
 *  values vary, and Shapiro-Wilk is scale-invariant, so extreme scales are
 *  normalized by max|x| first. Ordinary magnitudes take the same path. */
const R_SW =
  // Sweep 132: scale by a power of two (exact — dividing by max|x| can
  // round 1-ulp-distinct values to identical, and shapiro.test then
  // errors, losing every check); tryCatch is the backstop to NA.
  "sw<-function(x){x<-x[is.finite(x)];if(length(x)<3||length(x)>5000||all(x==x[1]))NA else {s<-max(abs(x));if(s>0&&(s<1e-100||s>1e100))x<-x/2^floor(log2(s));tryCatch(shapiro.test(x)$p.value,error=function(e)NA)}}";

/** What to test for normality, each named, and the test that doesn't assume it. */
interface Normality {
  /** R expressions of the values to test, by the name they're said with. */
  parts: { name: string; r: string }[];
  what: string;
  instead?: string;
}

/** The R for a list of normality tests: `w_i` each. */
const normalityR = (n: Normality) => n.parts.map((part, i) => `w_${i}=sw(${part.r})`).join(",");

/** The check said for normality tests' P values: all pass, or which may not. */
function normalityCheck(n: Normality, v: Record<string, number | null>): Check | undefined {
  const tested = n.parts.map((part, i) => ({ ...part, p: v[`w_${i}`] ?? null })).filter((t) => t.p != null);
  if (!tested.length)
    return { ok: true, text: `Normality ${n.what}: not tested (it needs 3 values or more that vary).` };
  const failing = tested.filter((t) => t.p! < 0.05);
  const each = (ts: typeof tested) => ts.map((t) => `${t.name} ${pText(t.p)}`).join(", ");
  if (!failing.length)
    return {
      ok: true,
      text: `Normality ${n.what} (Shapiro-Wilk): consistent with a normal distribution (${each(tested)}).`,
    };
  const names = failing.map((t) => t.name);
  const which = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  return {
    ok: false,
    text:
      `Normality ${n.what} (Shapiro-Wilk): ${which} may not be normal (${failing.length > 1 ? each(failing) : pText(failing[0].p)}).` +
      (n.instead ? ` ${n.instead} doesn't assume it.` : " Transforming the data (logarithms) may help.") +
      " With few values the test rarely flags a departure; with many, even a slight one.",
  };
}

const named = (groups: Group[]) => groups.map((g) => ({ name: `“${g.name}”`, r: rVec(g.values) }));
const logs = (groups: Group[]) => groups.map((g) => ({ name: `“${g.name}”`, r: `log(${rVec(g.values)})` }));

export async function checksOf(
  type: AnalysisType,
  params: AnalysisParams | undefined,
  columns: Column[],
  result: AnalysisResult,
  rowGroups?: RowGroup[],
  summaryFormat?: SummaryFormat,
): Promise<Check[]> {
  const p = params as Params;
  const stat = (label: string) => result.stats.find((s) => s.label === label)?.value;
  const analyzedNames = new Set(result.groups.map((g) => g.name));
  const groups = () => dataGroups(columns).filter((c) => analyzedNames.has(c.name));
  // A table of summaries: no values to test for normality; equal SDs by Bartlett's test alone.
  const summaries = columns.some((c) => c.spread);
  const checks: Check[] = [];
  let normality: Normality | undefined;
  let extra = ""; // more R, its names its own
  let after: (v: Record<string, number | null>) => void = () => {};
  // Brown-Forsythe is degenerate below 3 values per cell/group (sweep
  // 128): with exactly 2, both deviations from the cell median are the
  // same number (|a−b|/2), so the deviations' within-cell SS is 0 and
  // F = ∞ / P = 0 whenever any two cells' spreads differ at all — a
  // near-certain false "SDs may differ" on the commonest replicated
  // design. Singleton cells (deviation 0) distort it likewise. The test
  // therefore runs only when every cell/group holds ≥3 values (and at
  // least two cells/groups exist to compare); otherwise the check says
  // "not tested" instead of inventing a verdict.
  const bfTestable = (sizes: number[]) => sizes.length >= 2 && sizes.every((n) => n >= 3);
  // Low#191: center values by the first before cell medians/means — at a
  // large common offset a cell median halfway between two doubles rounds
  // before subtraction and flips the Brown-Forsythe verdict. The shift
  // cancels in every deviation; if it overflows (opposite extremes) the
  // raw values stand, as before.
  const ctr = "r0<-v[1];vc<-v-r0;if(all(is.finite(vc)))v<-vc;";
  const bfNotTested = (sizes: number[], per: string) =>
    sizes.length < 2
      ? "Brown-Forsythe needs at least two of them to compare."
      : `Brown-Forsythe needs at least 3 ${per} — below that the deviations from the median carry no within-cell scatter to test (at 2, both are the same number), so the test is degenerate.`;
  const cellSizes = (cell: string[]) => {
    const counts = new Map<string, number>();
    for (const c of cell) counts.set(c, (counts.get(c) ?? 0) + 1);
    return [...counts.values()];
  };
  // The Brown-Forsythe equal-SDs verdict (`bfx` from `extra`): `where` sits
  // in "Equal SDs <where>", `differ` completes the failure sentence,
  // `sizes`/`per` guard the degeneracy above ("3 values in every cell").
  const equalSdAcross =
    (where: string, differ: string, sizes: number[], per: string) =>
    (v: Record<string, number | null>) => {
      if (!bfTestable(sizes)) {
        checks.push({ ok: true, text: `Equal SDs ${where}: not tested (${bfNotTested(sizes, per)})` });
        return;
      }
      if (v.bfx == null) return;
      checks.push(
        v.bfx < 0.05
          ? {
              ok: false,
              text: `Equal SDs ${where} (Brown-Forsythe, ${pText(v.bfx)}): ${differ}`,
            }
          : { ok: true, text: `Equal SDs ${where} (Brown-Forsythe, ${pText(v.bfx)}): consistent with equal SDs.` },
      );
    };

  switch (type) {
    case "compare-two-groups": {
      if (p?.gaussian === false) return [];
      const two = groups().slice(0, 2);
      if (p?.paired) {
        const [a, b] = pairedGroups(two);
        if (!a || !b) return [];
        const ratio = p.ratio === true;
        normality = {
          parts: [
            {
              name: ratio ? `the log ratios “${a.name}” / “${b.name}”` : `the differences “${a.name}” − “${b.name}”`,
              r: ratio ? `log(${rVec(a.values)}/${rVec(b.values)})` : `${rVec(a.values)}-${rVec(b.values)}`,
            },
          ],
          what: ratio ? "of the log ratios" : "of the differences",
          instead: "The Wilcoxon matched-pairs test",
        };
        break;
      }
      if (!summaries)
        normality = {
          parts: p?.lognormal ? logs(two) : named(two),
          what: p?.lognormal ? "of each group's logarithms" : "of each group",
          instead: "The Mann-Whitney test",
        };
      if (!p?.lognormal) {
        const fp = stat("F test P value");
        if (fp != null)
          checks.push(
            p?.equalVariance === false
              ? { ok: true, text: `Equal SDs (F test, ${pText(fp)}): not needed, Welch's t test doesn't assume them.` }
              : fp < 0.05
                ? {
                    ok: false,
                    text: `Equal SDs (F test, ${pText(fp)}): the SDs differ. Welch's t test doesn't assume they are equal.`,
                  }
                : { ok: true, text: `Equal SDs (F test, ${pText(fp)}): consistent with equal SDs.` },
          );
      }
      break;
    }
    case "one-sample-t":
      if (p?.gaussian === false) return [];
      normality = p?.lognormal
        ? { parts: logs(groups()), what: "of each column's logarithms", instead: "The Wilcoxon signed-rank test" }
        : { parts: named(groups()), what: "of each column", instead: "The Wilcoxon signed-rank test" };
      break;
    case "anova": {
      const gs = groups();
      const log = p?.lognormal === true;
      const sums = summarizedGroups(gs);
      // The pre-existing one-way Brown-Forsythe has the same n=2
      // degeneracy as the cell-wise sites (sweep 128): omit it (Bartlett's
      // still runs — it is not degenerate at n=2) and say so.
      const bfSizes = gs.map((g) => g.values.length);
      const bfOmitted = !(summaries && typeof sums !== "string") && !bfTestable(bfSizes);
      if (summaries && typeof sums !== "string")
        // Bartlett's statistic from each group's N and SD, as bartlett.test computes it.
        extra =
          `,{n<-${rVec(sums.map((g) => g.n))};s2<-${rVec(sums.map((g) => g.sd ** 2))};f<-n-1;k<-length(n);` +
          "K<-(sum(f)*log(sum(f*s2)/sum(f))-sum(f*log(s2)))/(1+(sum(1/f)-1/sum(f))/(3*(k-1)));c(bt=pchisq(K,k-1,lower.tail=FALSE))}";
      else {
        normality = log
          ? { parts: logs(gs), what: "of each group's logarithms", instead: "The Kruskal-Wallis test" }
          : { parts: named(gs), what: "of each group", instead: "The Kruskal-Wallis test" };
        // Brown-Forsythe (an ANOVA of each value's distance to its group's median) and Bartlett's,
        // of the logarithms for a lognormal ANOVA.
        extra =
          `,{G<-${log ? "lapply(" : ""}list(${gs.map((g) => rVec(g.values)).join(",")})${log ? ",log)" : ""};v<-unlist(G);gr<-factor(rep(seq_along(G),lengths(G)));` +
          (bfOmitted
            ? ""
            : ctr + "d<-abs(v-ave(v,gr,FUN=median));") +
          `c(${bfOmitted ? "" : "bf=tryCatch(oneway.test(d~gr,var.equal=TRUE)$p.value,error=function(e)NA),"}bt=tryCatch(bartlett.test(v,gr)$p.value,error=function(e)NA))}`;
      }
      after = (v) => {
        const bfNote = bfOmitted ? ` (${bfNotTested(bfSizes, "values in every group")})` : "";
        if (v.bf == null && v.bt == null) {
          if (bfOmitted) checks.push({ ok: true, text: `Equal SDs: not tested.${bfNote}` });
          return;
        }
        const tests = [v.bf != null && `Brown-Forsythe ${pText(v.bf)}`, v.bt != null && `Bartlett's ${pText(v.bt)}`]
          .filter(Boolean)
          .join(", ");
        const differ = (v.bf ?? 1) < 0.05 || (v.bt ?? 1) < 0.05;
        checks.push(
          p?.equalSd === false
            ? { ok: true, text: `Equal SDs (${tests}): not needed, Welch's ANOVA doesn't assume them.${bfNote}` }
            : differ
              ? {
                  ok: false,
                  text: `Equal SDs (${tests}): the SDs may differ. Welch's ANOVA doesn't assume they are equal.${bfNote}`,
                }
              : { ok: true, text: `Equal SDs (${tests}): consistent with equal SDs.${bfNote}` },
        );
      };
      break;
    }
    case "rm-anova": {
      if (p?.mixed) return [];
      // The residuals once each subject's level and each group's are taken out.
      const gs = pairedGroups(columns);
      if (gs.length < 2) return [];
      normality = {
        parts: [
          {
            name: "the residuals",
            r: `{M<-cbind(${gs.map((g) => rVec(g.values)).join(",")});as.vector(M-outer(rowMeans(M),colMeans(M),"+")+mean(M))}`,
          },
        ],
        what: "of the residuals",
        instead: "The Friedman test",
      };
      const eps = stat("Geisser-Greenhouse epsilon");
      if (eps != null)
        checks.push({
          ok: true,
          text: `Sphericity: not assumed. The Geisser-Greenhouse epsilon (${num(eps)}) corrects the degrees of freedom${eps < 0.75 ? ": the groups' differences vary in scatter from pair to pair" : ""}.`,
        });
      break;
    }
    case "two-way-anova": {
      if (p?.design === "nonparametric") return [];
      if (p?.design === "repeated-measures") {
        // The within-subjects residuals need the subject structure the
        // flattened columns don't carry here; the epsilon is the check
        // this design can state (as in rm-anova above).
        if (summaries) return [];
        const eps = stat("Geisser-Greenhouse epsilon");
        if (eps != null)
          checks.push({
            ok: true,
            text:
              `Sphericity: not assumed. The Geisser-Greenhouse epsilon (${num(eps)}) corrects the degrees ` +
              `of freedom of the row and interaction effects${eps < 0.75 ? ": the rows' differences vary in scatter from pair to pair" : ""}.`,
          });
        // Low#190: this branch has no normality/extra R to run — return the
        // sphericity check directly instead of spending (and possibly
        // losing it to) a pointless c(none=NA) evaluation below.
        return checks;
      }
      if (summaries) break;
      const { values, group, row } = flattenGrouped(columns);
      const cell = group.map((g, i) => `${g}\u0000${row[i]}`);
      const codes = [...new Set(cell)];
      const kVec = rVec(cell.map((c) => codes.indexOf(c)));
      normality = {
        parts: [
          {
            name: "the residuals",
            r: `{v<-${rVec(values)};${ctr}k<-${kVec};v-ave(v,k)}`,
          },
        ],
        what: "of the residuals",
        instead: "The Scheirer-Ray-Hare test",
      };
      // Brown-Forsythe across the cells: an ANOVA of each value's distance
      // to its cell's median — the equal-SDs condition the pooled error
      // term assumes. Guarded at ≥3 values/cell (see bfTestable).
      const sizes = cellSizes(cell);
      extra = bfTestable(sizes)
        ? `,{v<-${rVec(values)};${ctr}k<-${kVec};d<-abs(v-ave(v,k,FUN=median));` +
          "c(bfx=tryCatch(oneway.test(d~factor(k),var.equal=TRUE)$p.value,error=function(e)NA))}"
        : "";
      after = equalSdAcross("across cells", "the SDs may differ from cell to cell — the pooled error term each effect is tested on assumes they don't.", sizes, "values in every cell");
      break;
    }
    case "three-way-anova": {
      if (summaries) break;
      const bands = rowGroupBands(rowGroups);
      if (!bands) break;
      const flat = flattenThreeWay(columns, bands);
      if (!flat.values.length) break;
      const cell = flat.values.map((_, i) => `${flat.a[i]}\u0000${flat.b[i]}\u0000${flat.c[i]}`);
      const codes = [...new Set(cell)];
      const kVec = rVec(cell.map((c) => codes.indexOf(c)));
      normality = {
        parts: [
          {
            name: "the residuals",
            r: `{v<-${rVec(flat.values)};${ctr}k<-${kVec};v-ave(v,k)}`,
          },
        ],
        what: "of the residuals",
      };
      const sizes = cellSizes(cell);
      extra = bfTestable(sizes)
        ? `,{v<-${rVec(flat.values)};${ctr}k<-${kVec};d<-abs(v-ave(v,k,FUN=median));` +
          "c(bfx=tryCatch(oneway.test(d~factor(k),var.equal=TRUE)$p.value,error=function(e)NA))}"
        : "";
      after = equalSdAcross("across cells", "the SDs may differ from cell to cell — the pooled error term each effect is tested on assumes they don't.", sizes, "values in every cell");
      break;
    }
    case "nested-anova": {
      // Low#192: on a summary-format table nestedMeans would pool the
      // Mean/SD/N subcolumns as if replicates — the verdict would describe
      // mixed summary values, not subgroup means. Skip diagnostics there.
      if (summaryFormat !== undefined && summaryFormat !== "replicates") return [];
      // The assumption sits on the subcolumn means (one per subgroup): their
      // normality within each group, and their SDs across groups.
      const gs = nestedMeans(columns).groups.filter((g) => analyzedNames.has(g.name) && g.means.length > 0);
      if (!gs.length) break;
      normality = {
        parts: gs.map((g) => ({ name: `“${g.name}”`, r: rVec(g.means) })),
        what: "of each group's subcolumn means",
        instead: "A rank-based test on the subcolumn means",
      };
      const sizes = gs.map((g) => g.means.length);
      extra = bfTestable(sizes)
        ? `,{G<-list(${gs.map((g) => rVec(g.means)).join(",")});v<-unlist(G);gr<-factor(rep(seq_along(G),lengths(G)));` +
          ctr +
          "d<-abs(v-ave(v,gr,FUN=median));c(bfx=tryCatch(oneway.test(d~gr,var.equal=TRUE)$p.value,error=function(e)NA))}"
        : "";
      after = equalSdAcross(
        "of the subcolumn means across groups",
        "the SDs of the subcolumn means may differ from group to group.",
        sizes,
        "subcolumn means in every group",
      );
      break;
    }
    case "multifactor-anova": {
      // The complete rows the runner fit (response + every factor level):
      // Shapiro-Wilk on the fitted model's residuals below, Brown-Forsythe
      // still grouped by full-factor cell.
      const byName = new Map(columns.map((c) => [c.name, c]));
      const response =
        typeof p?.response === "string" ? byName.get(p.response) : dataGroups(columns)[0];
      if (!response) break;
      const factorNames =
        Array.isArray(p?.factors) && (p.factors as string[]).length > 0
          ? (p.factors as string[])
          : columns
              .filter((c) => c !== response && c.variableType !== "label" && levelsOf(c).length >= 2)
              .map((c) => c.name);
      const factors = factorNames.map((n) => byName.get(n));
      if (!factors.length || factors.some((f) => f === undefined)) break;
      // Cells as the runner pools them (seq 359): case-variant spellings
      // resolve to the first-seen level, or the diagnostics split cells
      // the fit pooled — wrong residual means, wrong Brown-Forsythe
      // partition (sweep 129).
      const factorLevels = factors.map((f) => levelsOf(f!));
      const values: number[] = [];
      const cell: string[] = [];
      const at: string[][] = factors.map(() => []);
      for (let r = 0; r < response.byRow.length; r++) {
        const v = response.byRow[r];
        if (v == null) continue;
        const lv = factors.map((f, i) => canonicalLevelOf(factorLevels[i], f!.cells[r]));
        if (lv.some((l) => !l)) continue;
        values.push(v);
        cell.push(lv.join("\u0000"));
        lv.forEach((l, i) => at[i].push(l!));
      }
      if (values.length < 3) break;
      const codes = [...new Set(cell)];
      const kVec = rVec(cell.map((c) => codes.indexOf(c)));
      // Shapiro-Wilk tests the FITTED model's residuals (Med#49): the
      // runner's ^3 scope, refit here on the same complete rows. Cell-mean
      // residuals are the model residuals only for a saturated ≤3-factor
      // design; with 4+ factors the omitted higher contrasts stay in the
      // fitted residuals, where cell residuals would read all-zero on a
      // one-per-cell design. Extreme magnitudes get the runner's
      // center/scale guard (Shapiro-Wilk is scale-invariant). Fitted
      // values do not depend on contrast coding, so lm() matches aov().
      const formula =
        factors.length === 1 ? "v~F1" : `v~(${factors.map((_, i) => `F${i + 1}`).join("+")})^3`;
      const factorR = factors.map((_, i) => `F${i + 1}<-factor(c(${at[i].map(rStr).join(",")}))`).join(";");
      normality = {
        parts: [
          {
            name: "the residuals",
            r: `{v<-${rVec(values)};vc<-v-mean(v);sc<-max(abs(vc));if(sc>1e100||(sc>0&&sc<1e-100))v<-vc/sc;${factorR};resid(lm(${formula}))}`,
          },
        ],
        what: "of the residuals",
      };
      const sizes = cellSizes(cell);
      extra = bfTestable(sizes)
        ? `,{v<-${rVec(values)};${ctr}k<-${kVec};d<-abs(v-ave(v,k,FUN=median));` +
          "c(bfx=tryCatch(oneway.test(d~factor(k),var.equal=TRUE)$p.value,error=function(e)NA))}"
        : "";
      after = equalSdAcross("across cells", "the SDs may differ from cell to cell — the pooled error term each effect is tested on assumes they don't.", sizes, "values in every cell");
      break;
    }
    case "linear-regression": {
      if (result.fit) return [];
      if (summaries) break;
      const [x, y] = pickXY(columns, params as LinearRegressionParams | undefined);
      if (!x || !y) return [];
      const origin = (params as LinearRegressionParams | undefined)?.forceOrigin;
      const fixedPoint = (params as LinearRegressionParams | undefined)?.fixedPoint;
      // The fit the residuals come from is weighted when params.weights is
      // set — the same schemes as linear-regression.ts, over these vectors.
      // A weighted fit's raw residuals are still heteroscedastic, so the
      // check reads its standardized residuals (resid * sqrt(w)): those are
      // the quantities the weighted model assumes normal.
      const weights = (params as LinearRegressionParams | undefined)?.weights ?? "none";
      const wVec =
        weights === "1/y"
          ? `1/${rVec(y.values)}`
          : weights === "1/y2"
            ? `1/${rVec(y.values)}^2`
            : weights === "1/x"
              ? `1/${rVec(x.values)}`
              : weights === "1/x2"
                ? `1/${rVec(x.values)}^2`
                : undefined;
      // Center x/y before lm() (Nov 2026, #103 seq 575): at ~1e13 scale the
      // uncentered QR loses the residuals to rounding (ssRes off by ~20%).
      // Centered residuals equal the uncentered ones in exact arithmetic
      // (the intercept absorbs the shift), so only the numerics change.
      // Weighted centering uses the weighted means. Through a fixed point
      // (the origin included, +0) the deviations from the point are NOT
      // centered — centering would change the model — but they are scaled
      // by their joint maximum, as in linear-regression.ts: at ~1e200 the
      // unscaled QR overflows to NA residuals. The residuals scale by
      // 1/sc uniformly, which the normality test is invariant to.
      const wExpr =
        weights === "1/y"
          ? "1/yv"
          : weights === "1/y2"
            ? "1/yv^2"
            : weights === "1/x"
              ? "1/xv"
              : weights === "1/x2"
                ? "1/xv^2"
                : undefined;
      const through = fixedPoint ?? (origin ? { x: 0, y: 0 } : undefined);
      const fit = through
        ? `{xv<-${rVec(x.values)};yv<-${rVec(y.values)};dx<-xv-(${through.x});dy<-yv-(${through.y});` +
          `sc<-max(abs(dx),abs(dy));if(sc==0)sc<-1;${wVec ? `w<-${wVec};` : ""}` +
          `resid(lm(I(dy/sc)~I(dx/sc)+0${wVec ? ",weights=w" : ""}))${wVec ? "*sqrt(w)" : ""}}`
        : wExpr
          ? `{xv<-${rVec(x.values)};yv<-${rVec(y.values)};w<-${wExpr};xw<-sum(w*xv)/sum(w);yw<-sum(w*yv)/sum(w);x0<-xv-xw;y0<-yv-yw;resid(lm(y0~x0,weights=w))*sqrt(w)}`
          : `{xv<-${rVec(x.values)};yv<-${rVec(y.values)};x0<-xv-mean(xv);y0<-yv-mean(yv);resid(lm(y0~x0))}`;
      normality = {
        parts: [{ name: wVec ? "the weighted residuals" : "the residuals", r: fit }],
        what: "of the residuals",
      };
      break;
    }
    case "correlation": {
      if (p?.method === "spearman" || p?.method === "kendall" || result.matrix || (result.correlations?.length ?? 2) > 1)
        return [];
      if (summaries) break;
      // Pearson's P assumes both variables normal: those correlated.
      const names = result.correlations
        ? [columns.find((c) => c.values.length)?.name, result.correlations[0].variable]
        : result.groups.map((g) => g.name);
      // A variable that is a replicate set (an XY table's "A" holding
      // "A:Y1", "A:Y2", …) is checked on every replicate subcolumn pooled,
      // not only the first one `find` returns.
      const parts = names.flatMap((n) => {
        if (n === undefined) return [];
        const cols = columns.filter((c) => c.set === n || c.name === n);
        if (!cols.length) return [];
        return [{ name: n, values: cols.flatMap((c) => c.values) }];
      });
      normality = { parts: named(parts), what: "of each variable", instead: "Spearman's correlation" };
      break;
    }
    case "chi-square": {
      // Fisher's exact test has no expected counts to meet.
      if (stat("P value (Fisher's exact test)") !== undefined) return [];
      const gs = pairedGroups(columns);
      extra = `,{m<-cbind(${gs.map((g) => rVec(g.values)).join(",")});e<-suppressWarnings(chisq.test(m))$expected;c(low=sum(e<5),cells=length(e))}`;
      after = (v) => {
        if (v.low == null) return;
        checks.push(
          v.low > 0
            ? {
                ok: false,
                text: `Expected counts: ${v.low} of ${v.cells} cells expect fewer than 5, so the chi-square P is approximate. Combining categories would help.`,
              }
            : { ok: true, text: "Expected counts: every cell expects 5 or more." },
        );
      };
      break;
    }
    case "cox": {
      const ph = stat("Proportional hazards test P");
      if (ph == null) return [];
      return [
        ph < 0.05
          ? {
              ok: false,
              text: `Proportional hazards (cox.zph, ${pText(ph)}): the hazard ratios may change over time, which the model assumes they don't.`,
            }
          : {
              ok: true,
              text: `Proportional hazards (cox.zph, ${pText(ph)}): consistent with ratios constant over time.`,
            },
      ];
    }
    default:
      return [];
  }

  const v = await evalNamedVector(`${R_SW};c(${normality ? normalityR(normality) : "none=NA"}${extra})`);
  const n = summaries
    ? { ok: true, text: "Normality: not tested, a table of summaries holds no values to test." }
    : normality && normalityCheck(normality, v);
  after(v);
  return n ? [n, ...checks] : checks;
}
