// Contingency-table analysis: Pearson's chi-square test, with Fisher's exact test
// used automatically for 2×2 tables (more accurate for small samples — Prism's
// default there), and the chi-square test for trend (Cochran–Armitage) on a
// qualifying 2×k / k×2 table when the user confirms the categories are ordered
// and equally spaced. Each data column holding counts is a group; each row is a
// category. The count matrix is built from complete rows (every group column
// filled) and the whole test is one WebR round-trip returning a flat named vector.
import { CONTINGENCY_TESTS, ODDS_RATIO_METHODS, type AnalysisOutcome, type ChiSquareParams, type Column, type StatRow } from "../types";
import { buildContingencyMatrix } from "./common";
import { pairedGroups, rVec, R_EFFECT_CI } from "../column/base";
import { evalNamedVector } from "../webr";
import { num } from "../../lib/format";

type Test = NonNullable<ChiSquareParams["test"]>;

const SUBTITLES: Record<Test, string> = {
  fisher: "Fisher's exact test",
  yates: "Chi-square test with Yates' correction",
  "chi-square": "Pearson's chi-square test",
  trend: "Chi-square test for trend",
};

/** The subtitle for a validated test — `test` passed the check in
 *  runChiSquare below, so this is never undefined for a cross-family value. */
const subtitleOf = (t: Test): string => SUBTITLES[t];

/** R: `wil(x, n)`, the Wilson score 95% CI of the proportion x / n. */
const R_WILSON =
  "wil<-function(x,n){z<-qnorm(0.975);p<-x/n;c0<-(p+z^2/(2*n))/(1+z^2/n);h<-z*sqrt(p*(1-p)/n+z^2/(4*n^2))/(1+z^2/n);c(c0-h,c0+h)}";

export async function runChiSquare(columns: Column[], params?: ChiSquareParams): Promise<AnalysisOutcome> {
  const built = buildContingencyMatrix(columns);
  if ("error" in built) return built;
  const { matrix, rows, cols, incomplete } = built;
  const groups = pairedGroups(columns);
  const flat = matrix.flat();
  const is2x2 = rows === 2 && cols === 2;
  // A test this analysis doesn't offer is refused, never silently run —
  // `test !== "chi-square"` below would otherwise force Yates' correction.
  if (params?.test !== undefined && !(CONTINGENCY_TESTS as readonly string[]).includes(params.test))
    return {
      error: `“${params.test}” is not a chi-square test — choose Fisher's exact, Yates' corrected chi-square, Pearson's chi-square or the chi-square test for trend.`,
    };
  const test = params?.test ?? (is2x2 ? "fisher" : "chi-square");
  if ((test === "fisher" || test === "yates") && !is2x2)
    return { error: `${subtitleOf(test)} is for a 2 × 2 table; this one is ${rows} × ${cols}.` };
  // The odds-ratio interval method: Fisher's conditional interval (the
  // saved-analysis default) or the Baptista–Pike interval Prism reports.
  // An unknown method is refused, never silently run as Fisher's — and the
  // choice only exists on a 2 × 2, the only table with an odds ratio.
  if (params?.oddsRatio !== undefined && !(ODDS_RATIO_METHODS as readonly string[]).includes(params.oddsRatio))
    return {
      error: `“${params.oddsRatio}” is not an odds-ratio interval method — choose Fisher's conditional interval or Baptista–Pike.`,
    };
  const oddsRatio = params?.oddsRatio ?? "fisher";
  if (params?.oddsRatio !== undefined && !is2x2)
    return { error: `The odds-ratio interval method is for a 2 × 2 table; this one is ${rows} × ${cols}.` };
  // Fisher's exact test sums the probability of every table with these margins: beyond
  // ten million subjects, more than R can hold. (fisher.test runs for the odds ratio
  // even when the chi-square is the chosen P source, so the cap applies either way.)
  const total = flat.reduce((a, v) => a + v, 0);
  if (is2x2 && total > 1e7)
    return { error: `Fisher's exact test takes up to 10,000,000 subjects in all; this table holds ${num(total)}.` };

  // Counts whose totals overflow the number range (cells near 1e308) make
  // every expected count Inf or NaN downstream: chisq.test then throws a raw
  // "missing value where TRUE/FALSE needed" or returns NaN statistics that
  // render as unexplained nulls. Name the overflow before calling R. (A 2×2
  // never reaches here — the subject cap above refuses it first.)
  const rowSums = matrix.map((r) => r.reduce((s, v) => s + v, 0));
  const colSums = matrix[0].map((_, c) => matrix.reduce((s, r) => s + r[c], 0));
  // R's expected counts are outer(rowSums, colSums) / total, computed as a
  // product first: that overflows long before the sums do (cells near 1e160
  // already), leaving every expected count Inf and the statistic NaN.
  const productOverflow = rowSums.some((r) => colSums.some((c) => !Number.isFinite(r * c)));
  if (
    !Number.isFinite(total) ||
    rowSums.some((s) => !Number.isFinite(s)) ||
    colSums.some((s) => !Number.isFinite(s)) ||
    productOverflow
  )
    return {
      error:
        "The counts are too large: a row, column or grand total overflows, or a row-by-column product " +
        "overflows (each past about 1.8×10^308), so the expected counts can't be computed. " +
        "Check the entered counts and try again.",
    };

  // The trend test has one direction: 2 columns × ≥3 rows trends across rows
  // on the first column's proportion; ≥3 columns × 2 rows trends across
  // columns on the first row's proportion. A 2×2 has no trend (1 df trend =
  // the association itself) and a 3×3 has no single trend direction.
  const trendAcrossRows = !is2x2 && cols === 2 && rows >= 3;
  const trendAcrossCols = !is2x2 && rows === 2 && cols >= 3;
  const trendShape = trendAcrossRows || trendAcrossCols;
  // `test: "trend"` asks for the trend test: it needs a qualifying shape; the
  // ordering confirmation (`trendOrdered`) still gates it, per Titer's rule
  // that a meaningless trend is never silently reported.
  if (test === "trend" && !trendShape)
    return {
      error: `The chi-square test for trend needs 2 columns and 3 rows or more, or 2 rows and 3 columns or more; this table is ${rows} × ${cols}.`,
    };
  // Prism always computes the trend on a qualifying table; Titer only does
  // when the user confirms the ordering, so a meaningless trend is never
  // silently reported.
  const trend = trendShape && params?.trendOrdered === true;
  const trendX = trendAcrossRows ? matrix.map((r) => r[0]) : matrix[0];
  const trendN = trendAcrossRows
    ? matrix.map((r) => r.reduce((s, v) => s + v, 0))
    : matrix[0].map((_, c) => matrix.reduce((s, r) => s + r[c], 0));

  // The trend test is undefined when the first row/column holds 0% or 100%
  // of the counts: prop.trend.test then crashes R's lm.wfit with
  // "NA/NaN/Inf in 'x'". A wholly empty row/column also makes the chi-square
  // statistic itself undefined (expected counts of 0 give 0/0), so there is
  // no meaningful result to return — name the cause instead of calling
  // prop.trend.test.
  const trendFirst = trendX.reduce((s, v) => s + v, 0);
  const trendTotal = trendN.reduce((s, v) => s + v, 0);
  const trendUndefined = trend && (trendFirst === 0 || trendFirst === trendTotal);
  if (trendUndefined) {
    return {
      error:
        `The chi-square test for trend is undefined here: the first ${trendAcrossRows ? "column" : "row"} holds ` +
        `${trendFirst === 0 ? "0%" : "100%"} of the counts, so there is no variation in the proportion to trend across. ` +
        `With an empty ${trendAcrossRows ? "column" : "row"}, the chi-square statistic is undefined too — ` +
        `add counts to the empty ${trendAcrossRows ? "column" : "row"}, or drop it, and try again.`,
    };
  }

  // A row or column holding no counts at all makes the test itself
  // undefined: its expected counts are all 0, so (O − E)² / E is 0/0 and
  // R's chisq.test returns NaN for the statistic and P (no error) — the
  // result would render as unexplained nulls. Name the empty row/column
  // instead of calling R. (Checked after the trend guard above, so a
  // constant first row/column keeps that test's more specific message.)
  const emptyRow = rowSums.findIndex((s) => s === 0);
  const emptyCol = colSums.findIndex((s) => s === 0);
  if (emptyRow !== -1 || emptyCol !== -1) {
    const empty = emptyRow !== -1 ? `row ${emptyRow + 1}` : `column “${groups[emptyCol].name}”`;
    const kind = emptyRow !== -1 ? "row" : "column";
    return {
      error:
        `The chi-square test can't run on this table: ${empty} holds no counts, so its expected counts are all 0 ` +
        `and the statistic would be 0/0. Add counts to the empty ${kind}, or drop it, and try again.`,
    };
  }

  // Baptista–Pike odds-ratio interval (mid-p inversion of Fisher's exact
  // test, Fagerland et al. — the interval Prism 11 reports): the limits
  // solve f(θ) = 0, where f sums the noncentral-hypergeometric
  // probabilities of tables no more likely than the observed one, less
  // half the observed table's probability, less α. Log-scale weights:
  // choose() overflows past ~1e308 on large tables (choose(10000, 5000)
  // is ~10^3009), so lchoose() carries them. Bracketing is adaptive on
  // log odds, in the log-odds argument itself (no exp/log round-trip):
  // the reference's fixed [1e-5, estimate] / [estimate, 1e5] reverses
  // when the estimate leaves [1e-5, 1e5] — valid counts [1000,1] /
  // [1,1000] give 1e6 and aborted the whole analysis. From a log-odds
  // anchor where f is positive — the log estimate when finite, the tail
  // the observed count sits against when a zero cell puts the estimate
  // on a boundary (a zero cell puts the count at the support's edge, so
  // f stays positive toward that tail) — step outward, doubling, until
  // f changes sign, then uniroot on the log bracket. A side that never
  // changes sign before the log-odds bound is unbounded: 0 below, Inf
  // above. A zero estimate has lower limit 0, an infinite estimate has
  // upper limit Inf — both fall out of the same rule, since f stays
  // positive toward that tail; a 0/0 estimate is probed on both tails.
  const BP_R =
    `bpf<-function(lth,a,n1p,n2p,np1,alpha){xlo<-max(0,np1-n2p);xhi<-min(np1,n1p);xs<-xlo:xhi;` +
    `lw0<-lchoose(n1p,xs)+lchoose(n2p,np1-xs);lw<-lw0+xs*lth;lw<-lw-max(lw);p<-exp(lw);p<-p/sum(p);` +
    `pobs<-p[a-xlo+1];sum(p[p<=pobs])-0.5*pobs-alpha};` +
    `bpe<-function(l0,dir,a,n1p,n2p,np1,alpha){f0<-bpf(l0,a,n1p,n2p,np1,alpha);if(is.na(f0)||f0<=0)return(NA_real_);` +
    `lp<-l0;step<-1;repeat{ln<-lp+dir*step;if(ln>700||ln< -700)return(NA_real_);` +
    `fn<-bpf(ln,a,n1p,n2p,np1,alpha);if(is.na(fn))return(NA_real_);` +
    `if(fn<=0){if(fn==0)return(ln);return(uniroot(function(u)bpf(u,a,n1p,n2p,np1,alpha),if(dir<0)c(ln,lp) else c(lp,ln),tol=1e-9)$root)};` +
    `lp<-ln;step<-step*2;if(step>8192)return(NA_real_)}};` +
    `bpEst<-m[1,1]*m[2,2]/(m[1,2]*m[2,1]);` +
    `bpAnc<-NA_real_;for(u in c(if(is.finite(bpEst)&&bpEst>0)log(bpEst) else if(is.infinite(bpEst))30 else -30,-30,30)){f<-bpf(u,m[1,1],sum(m[1,]),sum(m[2,]),sum(m[,1]),0.05);if(!is.na(f)&&f>0){bpAnc<-u;break}};` +
    `bpLo<-if(is.na(bpAnc))0 else {e<-bpe(bpAnc,-1,m[1,1],sum(m[1,]),sum(m[2,]),sum(m[,1]),0.05);if(is.na(e))0 else exp(e)};` +
    `bpHi<-if(is.na(bpAnc))Inf else {e<-bpe(bpAnc,1,m[1,1],sum(m[1,]),sum(m[2,]),sum(m[,1]),0.05);if(is.na(e))Inf else exp(e)};`;

  // R fisher.test's conditional CI can return a bracket artifact on
  // near-perfect large tables: [[200,1],[1,200]] gives an upper limit of
  // exactly 2^52 where P(X <= a) is 9e-12, not the 0.025 the limit solves
  // (hand inversion: ~1.59e6). Verify each finite positive bound against
  // its own definition — noncentral-hypergeometric tails on the fixed
  // margins, log weights as in BP_R — and recompute by uniroot on log
  // theta only when the tail misses 0.025 by more than 0.0025 (R's own
  // root tolerance leaves well-behaved bounds within ~3e-4), so ordinary
  // tables keep fisher.test's values untouched.
  const FY_R =
    `fyLo<-ft$conf.int[1];fyHi<-ft$conf.int[2];` +
    `fy1<-sum(m[1,]);fy2<-sum(m[2,]);fym<-sum(m[,1]);fya<-m[1,1];` +
    `fyxs<-max(0,fym-fy2):min(fy1,fym);fylw<-lchoose(fy1,fyxs)+lchoose(fy2,fym-fyxs);` +
    `fytail<-function(th,upper){lw<-fylw+fyxs*log(th);lw<-lw-max(lw);p<-exp(lw);p<-p/sum(p);if(upper)sum(p[fyxs<=fya]) else sum(p[fyxs>=fya])};` +
    `fyfix<-function(th,upper)tryCatch(exp(uniroot(function(u)fytail(exp(u),upper)-0.025,c(-60,60),tol=1e-10)$root),error=function(e)th);` +
    `if(is.finite(fyHi)&&fyHi>0&&abs(fytail(fyHi,TRUE)-0.025)>0.0025)fyHi<-fyfix(fyHi,TRUE);` +
    `if(is.finite(fyLo)&&fyLo>0&&abs(fytail(fyLo,FALSE)-0.025)>0.0025)fyLo<-fyfix(fyLo,FALSE);`;

  // as.numeric() drops R's own names ("X-squared", "df"…): the keys are only ours.
  const rCode = is2x2
    ? `${R_WILSON};${R_EFFECT_CI};m<-matrix(${rVec(flat)},nrow=2,byrow=TRUE);ft<-fisher.test(m);${FY_R}ct<-suppressWarnings(chisq.test(m,correct=${test !== "chi-square" ? "TRUE" : "FALSE"}));cu<-suppressWarnings(chisq.test(m,correct=FALSE));` +
      // The first column's risk in row 1 over row 2, its CI on the log (Katz); Phi, signed;
      // the two risks' difference, its CI Newcombe's (Wilson's of each risk combined).
      // Phi's 95% CI (seq 161) by noncentral-chi-square inversion on the UNCORRECTED
      // statistic (the signed Phi is √(χ²/n) with the table's sign): a negative Phi's
      // interval flips, so the lower bound is the more negative one.
      `n1<-sum(m[1,]);n2<-sum(m[2,]);p1<-m[1,1]/n1;p2<-m[2,1]/n2;rr<-p1/p2;` +
      `z<-qnorm(0.975)*sqrt(1/m[1,1]-1/n1+1/m[2,1]-1/n2);w1<-wil(m[1,1],n1);w2<-wil(m[2,1],n2);d<-p1-p2;` +
      `dlo<-d-sqrt((p1-w1[1])^2+(w2[2]-p2)^2);dhi<-d+sqrt((w1[2]-p1)^2+(p2-w2[1])^2);` +
      `ph<-(m[1,1]*m[2,2]-m[1,2]*m[2,1])/sqrt(prod(rowSums(m),colSums(m)));` +
      // Phi is a correlation bounded by 1: the inverted noncentrality bound can
      // exceed n on a near-perfect table, so clip to the parameter space.
      `vc<-xci(as.numeric(cu$statistic),1);phiLo<-if(ph<0)-sqrt(vc[2]/sum(m)) else sqrt(vc[1]/sum(m));phiHi<-if(ph<0)-sqrt(vc[1]/sum(m)) else sqrt(vc[2]/sum(m));phiLo<-max(min(phiLo,1),-1);phiHi<-max(min(phiHi,1),-1);` +
      // Phi lives in [-1, 1]: the ncp inversion's bound can leave the space
      // on near-perfect tables (sqrt(143/100) = 1.196 at [[50,0],[0,50]]),
      // so clip it back — the inversion is right, the space is definitional.
      `vc<-xci(as.numeric(cu$statistic),1);phiLo<-if(ph<0)-sqrt(vc[2]/sum(m)) else sqrt(vc[1]/sum(m));phiHi<-if(ph<0)-sqrt(vc[1]/sum(m)) else sqrt(vc[2]/sum(m));` +
      `phiLo<-pmin(1,pmax(-1,phiLo));phiHi<-pmin(1,pmax(-1,phiHi));` +
      `se<-wil(m[1,1],sum(m[,1]));sp<-wil(m[2,2],sum(m[,2]));pp<-wil(m[1,1],n1);np<-wil(m[2,2],n2);` +
      (oddsRatio === "baptista-pike" ? BP_R : "") +
      `c(p=${test === "fisher" ? "ft$p.value" : "ct$p.value"},odds=as.numeric(ft$estimate),oddsLo=fyLo,oddsHi=fyHi,` +
      (oddsRatio === "baptista-pike"
        ? `bpOdds=bpEst,bpOddsLo=bpLo,bpOddsHi=bpHi,bpRecip=1/bpEst,bpRecipLo=1/bpHi,bpRecipHi=1/bpLo,`
        : "") +
      `chisq=as.numeric(ct$statistic),df=as.numeric(ct$parameter),n=sum(m),` +
      `chisqU=as.numeric(cu$statistic),` +
      `rr=rr,rrLo=rr*exp(-z),rrHi=rr*exp(z),phi=ph,phiLo=phiLo,phiHi=phiHi,` +
      `d=d,dLo=dlo,dHi=dhi,nnt=1/abs(d),nntLo=if(dlo>0||dhi<0)1/max(abs(c(dlo,dhi))) else NA,nntHi=if(dlo>0||dhi<0)1/min(abs(c(dlo,dhi))) else NA,` +
      `sens=m[1,1]/sum(m[,1]),sensLo=se[1],sensHi=se[2],spec=m[2,2]/sum(m[,2]),specLo=sp[1],specHi=sp[2],` +
      `ppv=p1,ppvLo=pp[1],ppvHi=pp[2],npv=m[2,2]/n2,npvLo=np[1],npvHi=np[2])`
    : `${R_EFFECT_CI};m<-matrix(${rVec(flat)},nrow=${rows},byrow=TRUE);ct<-suppressWarnings(chisq.test(m));` +
      (trend ? `tt<-prop.trend.test(${rVec(trendX)},${rVec(trendN)});` : "") +
      // Cramér's V's 95% CI (seq 161) by noncentral-chi-square inversion:
      // V = √(χ²/(n·(min(r,c) − 1))), so the ncp's CI scales by the same divisor.
      `vc<-xci(as.numeric(ct$statistic),as.numeric(ct$parameter));` +
      // Cramér's V is bounded by 1 likewise — clip the inverted bound.
      `vLo=sqrt(vc[1]/(sum(m)*(min(dim(m))-1)));vHi=sqrt(vc[2]/(sum(m)*(min(dim(m))-1)));vLo<-min(max(vLo,0),1);vHi<-min(max(vHi,0),1);` +
      // Cramér's V lives in [0, 1]: clip the inversion's bounds to the space.
      `vLo=pmin(1,pmax(0,sqrt(vc[1]/(sum(m)*(min(dim(m))-1)))));vHi=pmin(1,pmax(0,sqrt(vc[2]/(sum(m)*(min(dim(m))-1)))));` +
      `c(chisq=as.numeric(ct$statistic),df=as.numeric(ct$parameter),p=ct$p.value,n=sum(m)` +
      (trend ? `,trend=as.numeric(tt$statistic),trendP=tt$p.value` : "") +
      `,cramer=sqrt(as.numeric(ct$statistic)/(sum(m)*(min(dim(m))-1))),vLo=vLo,vHi=vHi)`;

  const v = await evalNamedVector(rCode);
  const row = (label: string, key: string, p = false): StatRow => ({
    label,
    value: v[key] ?? null,
    ...(p ? { p } : {}),
  });
  /** A measure and its 95% CI's bounds, each a row. */
  const withCi = (label: string, key: string, ci = "95% CI") => [
    row(label, key),
    row(`${label.replace(/ \(.*\)$/, "")} ${ci} lower`, `${key}Lo`),
    row(`${label.replace(/ \(.*\)$/, "")} ${ci} upper`, `${key}Hi`),
  ];
  const stats: StatRow[] = [];
  if (is2x2) {
    stats.push(
      test === "fisher" ? row("P value (Fisher's exact test)", "p", true) : row("P value", "p", true),
      ...(test === "fisher"
        ? []
        : [row(`Chi-square${test === "yates" ? " (Yates' correction)" : ""}`, "chisq"), row("df", "df")]),
      ...withCi(
        oddsRatio === "baptista-pike" ? "Odds ratio (Baptista–Pike)" : "Odds ratio (conditional estimate)",
        oddsRatio === "baptista-pike" ? "bpOdds" : "odds",
      ),
      ...(oddsRatio === "baptista-pike" ? withCi("Reciprocal odds ratio (Baptista–Pike)", "bpRecip") : []),
      ...withCi(`Relative risk (${groups[0].name})`, "rr"),
      ...withCi(`Difference of risks (${groups[0].name})`, "d"),
      ...withCi("Number needed to treat", "nnt"),
      ...(params?.effectSizes === false ? [row("Phi", "phi")] : withCi("Phi", "phi")),
      ...withCi("Sensitivity", "sens"),
      ...withCi("Specificity", "spec"),
      ...withCi("Positive predictive value", "ppv"),
      ...withCi("Negative predictive value", "npv"),
      // QAB-4: the chi-square shown for reference is the UNCORRECTED Pearson
      // statistic (Prism's default), not the Yates-corrected one — so it is
      // computed separately (`cu`), whatever test was chosen for the P value.
      ...(test === "fisher" ? [row("Chi-square (for reference)", "chisqU"), row("df", "df")] : []),
    );
  } else {
    stats.push({ label: "Chi-square", value: v.chisq ?? null });
    stats.push({ label: "df", value: v.df ?? null });
    stats.push({ label: "P value", value: v.p ?? null, p: true });
    if (trend) {
      stats.push({ label: "Chi-square for trend", value: v.trend ?? null });
      stats.push({ label: "P value (test for trend)", value: v.trendP ?? null, p: true });
    }
    stats.push({ label: "Cramér's V", value: v.cramer ?? null });
    if (params?.effectSizes !== false) {
      stats.push({ label: "Cramér's V 95% CI lower", value: v.vLo ?? null });
      stats.push({ label: "Cramér's V 95% CI upper", value: v.vHi ?? null });
    }
  }

  const first = groups[0].name;
  const notes =
    `Contingency table ${rows}×${cols}, N = ${num(v.n ?? null)}. ${is2x2 ? subtitleOf(test) : "Pearson's chi-square test"}. ` +
    (is2x2
      ? (oddsRatio === "baptista-pike"
          ? `The odds ratio is for the table as entered (rows × columns): a·d / b·c, with its 95% CI by the ` +
            `Baptista–Pike method and its reciprocal with the inverted interval. `
          : `The odds ratio is for the table as entered (rows × columns): Fisher's conditional estimate, close to ` +
            `but not a·d / b·c. `) +
        `The relative risk and the difference of risks compare the first row's share of ` +
        `“${first}” with the second row's; the number needed to treat is one over that difference` +
        (v.nntLo == null ? ", its CI running through infinity as the difference's runs through 0" : "") +
        `. Sensitivity, specificity and predictive values read the rows as a test's results (positive first) ` +
        `and the columns as the condition (present first).`
      : "") +
    (trend
      ? ` Chi-square test for trend (Cochran–Armitage, 1 df): tests for a linear trend in the proportion in the first ` +
        `${trendAcrossRows ? "column across ordered, equally spaced rows." : "row across ordered, equally spaced columns."}`
      : trendShape
        ? ` The table has ordered-looking dimensions (${rows} × ${cols}); the chi-square test for trend was not run — ` +
          `confirm the categories are in a natural order and equally spaced to include it.`
        : "") +
    (incomplete > 0
      ? ` ${incomplete} row${incomplete === 1 ? "" : "s"} left out for missing data (a count missing in some group column): the table above is the complete rows only.`
      : "");

  return {
    testType: "chi-square",
    subtitle: is2x2 ? subtitleOf(test) : "Pearson's chi-square test",
    stats,
    groups: [],
    notes,
  };
}
