// Ordinary least-squares simple linear regression of a chosen Y data series on X: an XY
// table's X, or two variables of a Multiple Variables table (`x`, `y`). Optionally forces the line through the origin (intercept = 0)
// or through any fixed point (seq 706), with interpolation CIs (Y at a chosen X, X at a
// chosen Y), the departure-from-linearity runs test, and replicates pooled or averaged;
// reports 95% confidence intervals for the slope and intercept alongside the fit, plus
// their standard errors, the X-intercept with its Fieller 95% CI, the residual SD (Sy.x),
// and the F test for slope ≠ 0 (TITER-601); on a table of summaries, of the means
// weighted by their N, the scatter around them added, which gives the values' line.
import type { AnalysisOutcome, Column, FitRow, LinearRegressionParams, NonlinearWeightScheme, StatRow } from "../types";
import { describe, identical, outcomeOf, pRow, rBool, rVec, type ColumnTestSpec, type Group } from "../column/base";
import { evalNamedVector } from "../webr";
import { pairUp, splitXY, xyDataSetAt, xyPoints, xyProblem, xyRows, type DataSet } from "../../lib/dataset";
import { describePoints, describeXY, rWeights, weightsOf, type Weights } from "./summaries";
import { lineEquation } from "../../lib/format";

const DEFAULTS: LinearRegressionParams = { forceOrigin: false };

/** Seq 706 coordinates must be finite wherever they are consumed — the
 *  spec's check refuses them, and runners that never pass through check()
 *  (the summary fit) refuse them here instead of silently dropping the
 *  constraint/interpolation via fixedPointOf/lineExtras. */
const finiteCoordinateProblem = (params: LinearRegressionParams | undefined): string | undefined => {
  if (params?.fixedPoint !== undefined &&
      !(Number.isFinite(params.fixedPoint.x) && Number.isFinite(params.fixedPoint.y)))
    return "The fixed point needs finite X and Y values.";
  if (params?.interpolateX !== undefined && !Number.isFinite(params.interpolateX))
    return "The X value to interpolate at must be a finite number.";
  if (params?.interpolateY !== undefined && !Number.isFinite(params.interpolateY))
    return "The Y value to interpolate at must be a finite number.";
  return undefined;
};

/** Seq 706: the fixed point the line is constrained through, if any —
 *  `fixedPoint` wins over `forceOrigin` (the origin is its {0, 0} case).
 *  A malformed point (from a file or a direct call) is no constraint;
 *  the spec's check refuses it plainly instead. */
export function fixedPointOf(params: LinearRegressionParams | undefined): { x: number; y: number } | undefined {
  const fp = params?.fixedPoint;
  if (fp && Number.isFinite(fp.x) && Number.isFinite(fp.y)) return fp;
  return params?.forceOrigin ? { x: 0, y: 0 } : undefined;
}

/** R arguments for the seq-706 extras (fixed point, interpolation,
 *  runs test) as `line()` takes them; empty when none are asked, so
 *  plain fits keep byte-identical R. */
const lineExtras = (params: LinearRegressionParams | undefined): string => {
  const fp = fixedPointOf(params);
  const parts: string[] = [];
  if (fp && (fp.x !== 0 || fp.y !== 0)) parts.push(`fx=(${fp.x}),fy=(${fp.y})`);
  if (params?.interpolateX !== undefined && Number.isFinite(params.interpolateX))
    parts.push(`ix=(${params.interpolateX})`);
  if (params?.interpolateY !== undefined && Number.isFinite(params.interpolateY))
    parts.push(`iy=(${params.interpolateY})`);
  if (params?.runsTest) parts.push("runs=TRUE");
  return parts.length ? `,${parts.join(",")}` : "";
};

/** The seq-706 result rows (interpolation, runs test) read from a
 *  named-vector result carrying `line()`'s or the spec rCode's extras.
 *  Labels name the asked value, as Prism's results do. */
export function linearExtraRows(
  v: Record<string, number | null | undefined>,
  params: LinearRegressionParams | undefined,
): StatRow[] {
  const nn = (x: number | null | undefined): number | null => (x == null || Number.isNaN(x) ? null : x);
  const rows: StatRow[] = [];
  if (params?.interpolateX !== undefined && Number.isFinite(params.interpolateX)) {
    const at = `Y value when X = ${params.interpolateX}`;
    rows.push(
      { label: at, value: nn(v.yAtX) },
      { label: `${at} SE`, value: nn(v.yAtXSe) },
      { label: `${at} 95% CI lower`, value: nn(v.yAtXCiLo) },
      { label: `${at} 95% CI upper`, value: nn(v.yAtXCiHi) },
    );
  }
  if (params?.interpolateY !== undefined && Number.isFinite(params.interpolateY)) {
    const at = `X value when Y = ${params.interpolateY}`;
    rows.push(
      { label: at, value: nn(v.xAtY) },
      { label: `${at} 95% CI lower`, value: nn(v.xAtYCiLo) },
      { label: `${at} 95% CI upper`, value: nn(v.xAtYCiHi) },
    );
  }
  if (params?.runsTest) {
    rows.push(
      { label: "Points above line", value: nn(v.runsAbove) },
      { label: "Points below line", value: nn(v.runsBelow) },
      { label: "Number of runs", value: nn(v.runsCount) },
      pRow("P value (runs test)", nn(v.runsP)),
    );
  }
  return rows;
}

/** R: `line(x, y, origin, w, e)`, the least-squares line and its 95% CIs; on a table of
 *  summaries, of the means weighted by their N (`w`), the scatter around them added (`e`:
 *  xy/summaries.ts), which gives the values' line. X and Y are centered first (the same line,
 *  its intercept then taken back to X = 0 with its exact SE: the centered intercept and the
 *  slope are uncorrelated), so values far from 0 for their spread (dates in seconds,
 *  1000000000000.4…) lose no precision in lm's QR. r is Pearson's, from the same sums. The
 *  vector also carries the spec's richer results (TITER-601): the slope and intercept SEs,
 *  the residual SD, the F test for slope ≠ 0, and the X-intercept with its Fieller 95% CI
 *  (b and the slope are correlated, Cov = −mx·Var(slope)). */
export const R_LINE_RAW = `lineRaw<-function(x,y,origin,w=rep(1,length(y)),e=c(0,0),fx=0,fy=0,ix=NA,iy=NA,runs=FALSE){
fixed<-origin||fx!=0||fy!=0
if(fixed){m<-lm(I(y-fy)~I(x-fx)+0,weights=w);ty<-sum(w*(y-fy)^2)+e[1]}else{mx<-sum(w*x)/sum(w);my<-sum(w*y)/sum(w);m<-lm(I(y-my)~I(x-mx),weights=w);ty<-sum(w*(y-my)^2)+e[1]}
ss<-deviance(m)+e[1];df<-df.residual(m)+e[2];V<-summary(m)$cov.unscaled*ss/df;q<-qt(0.975,df);cf<-coef(m);k<-length(cf)
a<-cf[[k]];sa<-sqrt(V[k,k]);v<-c(slope=a,slopeSe=sa,slo=a-q*sa,shi=a+q*sa,b=0,blo=NA,bhi=NA,r=NA,r2=1-ss/ty,p=2*pt(-abs(a/sa),df),n=sum(w),residSd=sqrt(ss/df),fStat=(a/sa)^2,fDf=df,fP=2*pt(-abs(a/sa),df),xIntercept=0,yAtX=NA,yAtXSe=NA,yAtXCiLo=NA,yAtXCiHi=NA,xAtY=NA,xAtYCiLo=NA,xAtYCiHi=NA,runsAbove=NA,runsBelow=NA,runsCount=NA,runsP=NA)
if(fixed){b<-fy-a*fx;sb<-abs(fx)*sa;cv<--fx*sa^2}else{b<-cf[[1]]+my-a*mx;sb<-sqrt(V[1,1]+mx^2*V[2,2]);cv<--mx*V[2,2]}
v[c("b","blo","bhi","interceptSe")]<-c(b,b-q*sb,b+q*sb,sb)
va<-sa^2;vb<-sb^2;xi<-if(a==0)NA else -b/a;fA<-a^2-q^2*va;fB<-2*(a*b-q^2*cv);fC<-b^2-q^2*vb;fD<-fB^2-4*fA*fC
v[c("xIntercept","xInterceptCiLo","xInterceptCiHi")]<-c(xi,if(is.finite(fA)&&is.finite(fD)&&fA>0&&fD>=0)(-fB-sqrt(fD))/(2*fA) else NA,if(is.finite(fA)&&is.finite(fD)&&fA>0&&fD>=0)(-fB+sqrt(fD))/(2*fA) else NA)
if(!fixed)v[["r"]]<-sum(w*(x-mx)*(y-my))/sqrt(sum(w*(x-mx)^2)*ty)
if(!is.na(ix)){yh<-b+a*ix;seh<-sqrt(max(vb+2*ix*cv+ix^2*va,0));v[c("yAtX","yAtXSe","yAtXCiLo","yAtXCiHi")]<-c(yh,seh,yh-q*seh,yh+q*seh)}
if(!is.na(iy)){gB<-2*(a*(b-iy)-q^2*cv);gC<-(b-iy)^2-q^2*vb;gD<-gB^2-4*fA*gC
v[c("xAtY","xAtYCiLo","xAtYCiHi")]<-c(if(a==0)NA else (iy-b)/a,if(is.finite(fA)&&is.finite(gD)&&fA>0&&gD>=0)(-gB-sqrt(gD))/(2*fA) else NA,if(is.finite(fA)&&is.finite(gD)&&fA>0&&gD>=0)(-gB+sqrt(gD))/(2*fA) else NA)}
if(runs){o<-order(x);sg<-sign((y-(b+a*x))[o]);sg<-sg[sg!=0];n1<-sum(sg>0);n2<-sum(sg<0);nr<-if(length(sg))1+sum(sg[-1]!=sg[-length(sg)]) else 0
pmf<-function(R){if(R%%2==0){k<-R/2;exp(log(2)+lchoose(n1-1,k-1)+lchoose(n2-1,k-1)-lchoose(n1+n2,n1))}else{k<-(R-1)/2;exp(lchoose(n1-1,k)+lchoose(n2-1,k-1)-lchoose(n1+n2,n1))+exp(lchoose(n1-1,k-1)+lchoose(n2-1,k)-lchoose(n1+n2,n1))}}
v[c("runsAbove","runsBelow","runsCount","runsP")]<-c(n1,n2,nr,if(n1>0&&n2>0)sum(sapply(2:nr,pmf)) else NA)}
v}`;
export const R_LINE = R_LINE_RAW + `;line<-function(x,y,origin,w=rep(1,length(y)),e=c(0,0),fx=0,fy=0,ix=NA,iy=NA,runs=FALSE){
s<-max(abs(c(x,y,fx,fy)));sc<-if(s>1e140||(s>0&&s<1e-140))2^floor(log2(s))else 1
if(sc==1)return(lineRaw(x,y,origin,w,e,fx,fy,ix,iy,runs))
v<-lineRaw(x/sc,y/sc,origin,w,c(e[1]/sc/sc,e[2]),fx/sc,fy/sc,if(is.na(ix))NA else ix/sc,if(is.na(iy))NA else iy/sc,runs)
for(nm in c("b","blo","bhi","interceptSe","residSd","yAtX","yAtXSe","yAtXCiLo","yAtXCiHi","xIntercept","xInterceptCiLo","xInterceptCiHi","xAtY","xAtYCiLo","xAtYCiHi"))if(nm%in%names(v))v[[nm]]<-v[[nm]]*sc
v}`;

/** What X and Y lack for a line, or nothing (`weights`: Y's means'; their values may vary
 *  around equal means). Exported for "compare-slopes", whose every set must make a line
 *  before the lines can be compared. */
export function lineProblem(
  x: Group,
  y: Group,
  origin: boolean,
  weights?: Weights,
  fixedPoint?: { x: number; y: number },
): string | undefined {
  const fp = fixedPoint ?? (origin ? { x: 0, y: 0 } : undefined);
  const need = fp ? 2 : 3;
  const count = weights ? weights.w.reduce((a, b) => a + b, 0) : y.values.length;
  if (count < need) return `“${y.name}” needs at least ${need} ${weights ? "values" : "points"} to be regressed on X.`;
  const scatter = (weights?.e[0] ?? 0) > 0;
  // Through a fixed point, a line needs one X other than the point's;
  // else, two different Xs and a Y that changes.
  if (fp) {
    if (x.values.every((v) => v === fp.x))
      return fp.x === 0 && fp.y === 0
        ? `“${x.name}” holds only 0s: a line through the origin needs another X.`
        : `“${x.name}” holds only ${fp.x}s: a line through (${fp.x}, ${fp.y}) needs another X.`;
    if (y.values.every((v) => v === fp.y) && !scatter)
      return fp.x === 0 && fp.y === 0
        ? `“${y.name}” holds only 0s: there is nothing to regress on “${x.name}”.`
        : `“${y.name}” holds only ${fp.y}s: there is nothing to regress on “${x.name}”.`;
    return undefined;
  }
  if (identical(x.values)) return `“${x.name}”'s values are all identical: a line needs X values that differ.`;
  if (identical(y.values) && !scatter)
    return `“${y.name}”'s values are all identical: there is no change in it to regress on “${x.name}”.`;
}

/** The R statements for a weighting scheme, over the `x`/`y` vectors.
 *  Sweep 133: the raw weights overflow/underflow at extreme values
 *  (1/y² is Inf at y ~ 1e-200 and 0 at y ~ 1e200, so lm saw Inf/zero
 *  weights and returned NA although the fit is ordinary), and the
 *  sweep-132 normalize-by-max(w) could not rescue weights that were
 *  already Inf/0. Only relative weights matter to the fit, so build
 *  them normalized from ratios — (yRef/y)² with yRef the smallest
 *  |y| keeps every weight in (0, 1] at any magnitude. `wden` is the
 *  separate sqrt factor the residual SD divides by to restore the
 *  true weights' scale (sqrt(max(w_true)) = 1/wden), kept as a
 *  divisor so it is never squared back into overflow. */
const WEIGHT_R: Record<Exclude<NonlinearWeightScheme, "none" | "1/sd2" | "1/yk">, string> = {
  "1/y": "wref<-min(y);w<-wref/y;wden<-sqrt(wref)",
  "1/y2": "wref<-min(abs(y));w<-(wref/y)^2;wden<-wref",
  "1/x": "wref<-min(x);w<-wref/x;wden<-sqrt(wref)",
  "1/x2": "wref<-min(abs(x));w<-(wref/x)^2;wden<-wref",
};
/** R: `rsd`, the residual SD from the scaled fit's sigma — × the
 *  fit's scale, ÷ wden to restore the true weights (sweep 133).
 *  The direct product can overflow when sigma·scale is huge and
 *  wden huger (the quotient is ordinary); only then fall back to
 *  the log form, so ordinary values are bit-identical. */
const rsdR = (scale: string): string =>
  // Sweep 134: the product can also UNDERflow (sigma 1e-20 at a 1e-300
  // scale, wden 1e-300: the true rsd is 1e-20, the direct product is
  // subnormal/0), so a zero or subnormal-scale product from a nonzero
  // sigma takes the log form too; ordinary products stay bit-identical.
  `rsd<-s$sigma*${scale}/wden;if(is.finite(s$sigma)&&s$sigma!=0&&(!is.finite(rsd)||abs(s$sigma*${scale})<1e-290))rsd<-exp(log(s$sigma)+log(${scale})-log(wden));`;
const WEIGHT_LABEL: Record<Exclude<NonlinearWeightScheme, "none" | "1/sd2" | "1/yk">, string> = {
  "1/y": "1/Y",
  "1/y2": "1/Y²",
  "1/x": "1/X",
  "1/x2": "1/X²",
};

/** X and the chosen Y series (the first by default), on the rows where both have a value. */

/** X and Y regressed, on the points they make: two variables named (on the rows where
 *  both have a value), else an XY table's X and the chosen Y data set (the first by
 *  default), each replicate a point. */
export function pickXY(columns: Column[], params: LinearRegressionParams | undefined): Group[] {
  const named = (name?: string) => columns.find((c) => c.name === name);
  let points: { x: number[]; y: number[] } | undefined;
  let names: [string, string] = ["", ""];
  if (params?.x !== undefined) {
    const [x, y] = [named(params.x), named(params.y)];
    if (x && y) [points, names] = [pairUp(x, y), [x.name, y.name]];
  } else {
    const { x, ys } = splitXY(columns);
    // TITER-588 follow-up: when the fit pins its Y by column index,
    // the set holding that column is the fit's — a name alone can't
    // tell two same-titled Y data sets apart. The index is validated
    // by the spec's check (xyProblem); an unresolvable index fits
    // nothing rather than the wrong same-named column.
    const y =
      params?.yColumn !== undefined
        ? xyDataSetAt(columns, params.yColumn, params.y, params.yReplicates)
        : params?.y === undefined
          ? ys[0]
          : ys.find((s) => s.name === params.y);
    if (x && y) {
      // Seq 706: replicates averaged (Prism's AVERAGE) fit the mean at
      // each X; pooled (the default) each replicate is its own point.
      points =
        params?.replicates === "means"
          ? (() => {
              const rows = xyRows(x, y);
              return { x: rows.x, y: rows.values.map((vs) => vs.reduce((a, b) => a + b, 0) / vs.length) };
            })()
          : xyPoints(x, y);
      names = [x.name, y.name];
    }
  }
  return points
    ? [
        { name: names[0], values: points.x },
        { name: names[1], values: points.y },
      ]
    : [];
}

/** R regressing `y` on `x` (on a table of summaries, their means weighted: `weights`), ending
 *  in the spec's named results — the same rich set the values path returns (TITER-601). */
const lineCode = (
  x: number[],
  y: number[],
  origin: boolean,
  weights?: Weights,
  params?: LinearRegressionParams,
) =>
  `${R_LINE};v<-line(${rVec(x)},${rVec(y)},${rBool(origin)}${rWeights(weights)}${lineExtras(params)});` +
  `c(slope=v[["slope"]],slopeSe=v[["slopeSe"]],intercept=v[["b"]],interceptSe=v[["interceptSe"]],r=v[["r"]],r2=v[["r2"]],p=v[["p"]],` +
  `slopeCiLo=v[["slo"]],slopeCiHi=v[["shi"]],interceptCiLo=v[["blo"]],interceptCiHi=v[["bhi"]],` +
  `xIntercept=v[["xIntercept"]],xInterceptCiLo=v[["xInterceptCiLo"]],xInterceptCiHi=v[["xInterceptCiHi"]],` +
  `yAtX=v[["yAtX"]],yAtXSe=v[["yAtXSe"]],yAtXCiLo=v[["yAtXCiLo"]],yAtXCiHi=v[["yAtXCiHi"]],` +
  `xAtY=v[["xAtY"]],xAtYCiLo=v[["xAtYCiLo"]],xAtYCiHi=v[["xAtYCiHi"]],` +
  `runsAbove=v[["runsAbove"]],runsBelow=v[["runsBelow"]],runsCount=v[["runsCount"]],runsP=v[["runsP"]],` +
  `residSd=v[["residSd"]],fStat=v[["fStat"]],fDf=v[["fDf"]],fP=v[["fP"]])`;

export const linearRegressionSpec: ColumnTestSpec<LinearRegressionParams> = {
  testType: "linear-regression",
  minGroups: 2,
  check: (columns, params) => {
    // Seq 706: a malformed fixed point / interpolation value (a file or
    // a direct call) is refused, never silently dropped to a plain fit.
    const coordProblem = finiteCoordinateProblem(params);
    if (coordProblem) return coordProblem;
    if (params?.x !== undefined) {
      const empty = [params.x, params.y].map((n) => columns.find((c) => c.name === n)).find((c) => c && !c.values.length);
      return empty && `“${empty.name}” holds no numbers yet.`;
    }
    const problem = xyProblem(columns, params?.y, params?.yColumn, params?.yReplicates);
    if (problem) return problem;
    // Plan 26: weighting, the same schemes as nonlinear regression except
    // 1/SD² and 1/Y^K: 1/SD² needs the replicate columns this runner never
    // sees, 1/Y^K needs the exponent K this runner never fits.
    const weights = params?.weights ?? "none";
    // `1/sd2` is not in this runner's weights type — it can still arrive
    // from a saved file or a direct runAnalysis call, so check by string.
    if ((weights as string) === "1/sd2")
      return "Weighting by 1/SD² needs replicate SDs, which linear regression doesn't see — use nonlinear regression with the same weighting.";
    // Same for `1/yk` (seq 200): the exponent K is a nonlinear-only param.
    if ((weights as string) === "1/yk")
      return "Weighting by 1/Y^K needs the exponent K, which linear regression doesn't fit — use nonlinear regression with the same weighting.";
    if (weights === "none") return undefined;
    const pairs = pickXY(columns, params);
    if (pairs.length < 2) return undefined;
    if (weights === "1/y" && pairs[1].values.some((v) => v <= 0))
      return "Weighting by 1/Y needs all Y > 0 — some fitted Y are ≤ 0.";
    if (weights === "1/y2" && pairs[1].values.some((v) => v === 0))
      return "Weighting by 1/Y² needs Y ≠ 0 — some fitted Y are 0.";
    if (weights === "1/x" && pairs[0].values.some((v) => v <= 0))
      return "Weighting by 1/X needs all X > 0 — some fitted X are ≤ 0.";
    if (weights === "1/x2" && pairs[0].values.some((v) => v === 0))
      return "Weighting by 1/X² needs X ≠ 0 — some fitted X are 0.";
    return undefined;
  },
  parseGroups: pickXY,
  // Centered first (upstream 1.1.1, ported weight-aware): X and Y are centered
  // on their WEIGHTED means, so values far from 0 for their spread (dates in
  // seconds, 1000000000000.4…) lose no precision in lm's QR — and the fit
  // stays weighted (Plan 26), which upstream's centered R_LINE drops. The
  // centered intercept and slope are uncorrelated (the weighted mean of the
  // centered X is 0), so the intercept comes back to X = 0 with its exact SE:
  // b = b0c + my − slope·mx, sb² = se(b0c)² + (mx·se(slope))². Through the
  // origin the line is instead fit on x and y scaled by their joint maximum:
  // uniform scaling leaves the slope, its SE, R² and P exactly unchanged,
  // and the scaled fit's residuals are computed at O(1), where the unscaled
  // fit's residuals (y − slope·x, both ~1e13) lose the P value to rounding.
  // Pearson's r is computed on the centered values too: cor(x,y) itself is
  // 3.7e-8 off at 1e13 (R and NumPy agree on the wrong value), while cor on
  // the centered values matches the exact r to all digits.
  checkGroups: ([x, y], params) =>
    lineProblem(x, y, (params ?? DEFAULTS).forceOrigin, undefined, fixedPointOf(params)),
  rCode: (groups, params) => {
    const weights = (params ?? DEFAULTS).weights ?? "none";
    const wAssign = weights === "none" ? "wden<-1;" : `${WEIGHT_R[weights]};`;
    const wArg = weights === "none" ? "" : ",weights=w";
    // Overflow-safe means and conditional power-of-two scales for the centered
    // fit (R_LINE's cm/scl): at 1e308/1e-308 the unscaled sums are Inf/0 and
    // lm/summary return NA; scaled, the slope rescales by sy/sx below.
    const cmOf = (v: string) =>
      weights === "none"
        ? `cm(${v})`
        : `cw(${v})`;
    const cmDefs =
      `cm<-function(v){s<-max(abs(v));if(s>1e140||(s>0&&s<1e-140)){k<-2^floor(log2(s));mean(v/k)*k}else mean(v)};` +
      `cw<-function(v){s<-max(abs(v));if(s>1e140||(s>0&&s<1e-140)){k<-2^floor(log2(s));weighted.mean(v/k,w)*k}else weighted.mean(v,w)};` +
      `scl<-function(v){s<-max(abs(v));if(s>1e140||(s>0&&s<1e-140))2^floor(log2(s))else 1};` +
      // Range-safe (a*sy)/sx (Low#107): multiply-first overflows at huge
      // sy though the quotient is representable; divide-first underflows
      // at tiny sx. The first form is tried exactly as before (bit-
      // identical when finite nonzero); only an infinite/zero result
      // from nonzero operands falls back to the other association.
      `md<-function(a,sx,sy){r<-(a*sy)/sx;if((!is.finite(r)&&a!=0)||(r==0&&a!=0&&sy!=0))r<-(a/sx)*sy;r};`;
    const head = `x<-${rVec(groups[0].values)};y<-${rVec(groups[1].values)};${wAssign}`;
    // Seq 706 extras, from a/b and their covariance (va/vb/cv) in scope:
    // Y at a chosen X (mean response), X at a chosen Y (Fieller, the
    // X-intercept quadratic shifted), and the runs test on residuals in
    // X order (exact P for so few runs — Prism's departure-from-
    // linearity test; seq701 fixture: 5 above, 5 below, 7 runs,
    // P = P(R ≤ 7) = 0.8333). The interpolate-Y Fieller bounds carry the
    // X-intercept's is.finite guard (sweep 129): at ~1e200 the
    // discriminant overflows to NaN and the unguarded if errored the
    // whole fit instead of reporting NA bounds.
    const extras =
      `yAtX<-NA;yAtXSe<-NA;yAtXCiLo<-NA;yAtXCiHi<-NA;xAtY<-NA;xAtYCiLo<-NA;xAtYCiHi<-NA;` +
      `runsAbove<-NA;runsBelow<-NA;runsCount<-NA;runsP<-NA;` +
      (params?.interpolateX !== undefined
        ? `yh<-b+a*(${params.interpolateX});seh<-sqrt(max(vb+2*(${params.interpolateX})*cv+(${params.interpolateX})^2*va,0));` +
          `yAtX<-yh;yAtXSe<-seh;yAtXCiLo<-yh-q*seh;yAtXCiHi<-yh+q*seh;`
        : "") +
      (params?.interpolateY !== undefined
        ? `gB<-2*(a*(b-(${params.interpolateY}))-q^2*cv);gC<-(b-(${params.interpolateY}))^2-q^2*vb;gD<-gB^2-4*fA*gC;` +
          `xAtY<-if(a==0)NA else ((${params.interpolateY})-b)/a;` +
          `xAtYCiLo<-if(is.finite(fA)&&is.finite(gD)&&fA>0&&gD>=0)(-gB-sqrt(gD))/(2*fA) else NA;xAtYCiHi<-if(is.finite(fA)&&is.finite(gD)&&fA>0&&gD>=0)(-gB+sqrt(gD))/(2*fA) else NA;`
        : "") +
      (params?.runsTest
        ? `o<-order(x);sg<-sign((y-(b+a*x))[o]);sg<-sg[sg!=0];n1<-sum(sg>0);n2<-sum(sg<0);` +
          `nr<-if(length(sg))1+sum(sg[-1]!=sg[-length(sg)]) else 0;` +
          `pmf<-function(R){if(R%%2==0){k<-R/2;exp(log(2)+lchoose(n1-1,k-1)+lchoose(n2-1,k-1)-lchoose(n1+n2,n1))}else{k<-(R-1)/2;exp(lchoose(n1-1,k)+lchoose(n2-1,k-1)-lchoose(n1+n2,n1))+exp(lchoose(n1-1,k-1)+lchoose(n2-1,k)-lchoose(n1+n2,n1))}};` +
          `runsAbove<-n1;runsBelow<-n2;runsCount<-nr;runsP<-if(n1>0&&n2>0)sum(sapply(2:nr,pmf)) else NA;`
        : "");
    const extraEntries =
      `yAtX=unname(yAtX),yAtXSe=unname(yAtXSe),yAtXCiLo=unname(yAtXCiLo),yAtXCiHi=unname(yAtXCiHi),` +
      `xAtY=unname(xAtY),xAtYCiLo=unname(xAtYCiLo),xAtYCiHi=unname(xAtYCiHi),` +
      `runsAbove=unname(runsAbove),runsBelow=unname(runsBelow),runsCount=unname(runsCount),runsP=unname(runsP),`;

    // summary(lm)'s R² is the weighted one when weights are given, so no
    // further adjustment is needed — centering and scaling leave it unchanged.
    const fp = fixedPointOf(params);
    if (fp && fp.x === 0 && fp.y === 0) {
      return (
        // Low#206 (all four scaled-through-point branches): at extreme
        // scales the raw weights (1/y² ~1e-301 at y~1e150) underflow the
        // weighted RSS on scaled residuals to a zero SE. Sweep 133:
        // the weights arrive normalized from ratios (WEIGHT_R), so no
        // rescale is needed here at any magnitude; residSd divides by
        // wden to restore the true weights' scale (rsdR).
        `${head}sc<-max(abs(x),abs(y));if(sc==0)sc<-1;m<-lm(I(y/sc)~I(x/sc)+0${wArg});s<-summary(m);co<-s$coefficients;q<-qt(0.975,df.residual(m));` +
        // Uniform scaling leaves the slope, its SE, R², P and F unchanged;
        // the scaled residual SD comes back to Y units by ×sc.
        `fs<-s$fstatistic;fp<-pf(fs[1],fs[2],fs[3],lower.tail=FALSE);` +
        `a<-co[1,1];b<-0;va<-co[1,2]^2;vb<-0;cv<-0;fA<-a^2-q^2*va;${extras}${rsdR("sc")}` +
        `c(slope=unname(co[1,1]),slopeSe=unname(co[1,2]),intercept=0,r=cor(x-mean(x),y-mean(y)),r2=s$r.squared,p=unname(co[1,4]),` +
        `slopeCiLo=unname(co[1,1]-q*co[1,2]),slopeCiHi=unname(co[1,1]+q*co[1,2]),` +
        `${extraEntries}xIntercept=0,residSd=unname(rsd),fStat=unname(fs[1]),fDf=unname(fs[3]),fP=unname(fp))`
      );
    }
    if (fp) {
      // Seq 706: through (fx, fy) — one parameter, the slope of
      // (y − fy) on (x − fx); the intercept b = fy − a·fx inherits its
      // SE and covariance from the slope alone (Cov = −fx·Var(a)).
      // Both deviations scaled by their joint maximum, as the origin
      // branch scales x/y: at ~1e200 (or ~1e-200) the unscaled QR sums
      // overflow/underflow and lm returns NA although the slope is O(1).
      // Common scaling leaves slope/SE/t/R²/F unchanged; the residual
      // SD comes back to Y units by ×sc below. The Fieller discriminant
      // below is unscaled (vb squares fx), so at ~1e200 it overflows to
      // NaN and the bounds must read NA instead of erroring the whole
      // fit ("missing value where TRUE/FALSE needed") — sweep-int guard;
      // finite cases evaluate exactly as before.
      return (
        `${head}dx<-x-(${fp.x});dy<-y-(${fp.y});sc<-max(abs(dx),abs(dy));if(sc==0)sc<-1;m<-lm(I(dy/sc)~I(dx/sc)+0${wArg});s<-summary(m);co<-s$coefficients;q<-qt(0.975,df.residual(m));` +
        `a<-co[1,1];b<-(${fp.y})-a*(${fp.x});sb<-abs((${fp.x}))*co[1,2];va<-co[1,2]^2;vb<-sb^2;cv<- -(${fp.x})*va;` +
        `fs<-s$fstatistic;fp<-pf(fs[1],fs[2],fs[3],lower.tail=FALSE);` +
        `xi<-if(a==0)NA else -b/a;fA<-a^2-q^2*va;fB<-2*(a*b-q^2*cv);fC<-b^2-q^2*vb;fD<-fB^2-4*fA*fC;` +
        `xilo<-if(is.finite(fA)&&is.finite(fD)&&fA>0&&fD>=0)(-fB-sqrt(fD))/(2*fA) else NA;xihi<-if(is.finite(fA)&&is.finite(fD)&&fA>0&&fD>=0)(-fB+sqrt(fD))/(2*fA) else NA;${extras}${rsdR("sc")}` +
        `c(slope=unname(a),slopeSe=unname(co[1,2]),intercept=unname(b),interceptSe=unname(sb),` +
        `r=cor(dx/sc,dy/sc),r2=s$r.squared,p=unname(co[1,4]),` +
        `slopeCiLo=unname(a-q*co[1,2]),slopeCiHi=unname(a+q*co[1,2]),` +
        `interceptCiLo=unname(b-q*sb),interceptCiHi=unname(b+q*sb),` +
        `xIntercept=unname(xi),xInterceptCiLo=unname(xilo),xInterceptCiHi=unname(xihi),` +
        `${extraEntries}residSd=unname(rsd),fStat=unname(fs[1]),fDf=unname(fs[3]),fP=unname(fp))`
      );
    }
    return (
      `${head}${cmDefs}mx<-${cmOf("x")};my<-${cmOf("y")};xc<-x-mx;yc<-y-my;sx<-scl(xc);sy<-scl(yc);mux<-cm(x);muy<-cm(y);m<-lm(I(yc/sy)~I(xc/sx)${wArg});s<-summary(m);co<-s$coefficients;q<-qt(0.975,df.residual(m));` +
      `sl<-md(co[2,1],sx,sy);slse<-md(co[2,2],sx,sy);b<-co[1,1]*sy+my-sl*mx;t1<-co[1,2];t2<-(mx/sx)*co[2,2];mm<-max(abs(t1),abs(t2));sb<-if(mm==0)0 else sy*mm*sqrt((t1/mm)^2+(t2/mm)^2);` +
      // F test (slope ≠ 0) and the X-intercept with its Fieller interval,
      // computed in the scaled centered fit (bs = its intercept shifted to
      // y = 0, uncorrelated with its slope) and mapped back by mx + sx·root:
      // at original scale b² and sb² overflow/underflow at extreme
      // magnitudes. A ≤ 0 (slope not significant) or a negative discriminant
      // leaves the interval unbounded: NA.
      `fs<-s$fstatistic;fp<-pf(fs[1],fs[2],fs[3],lower.tail=FALSE);` +
      `a<-sl;bs<-co[1,1]+my/sy;xi<-if(co[2,1]==0)NA else mx+sx*(-bs/co[2,1]);` +
      `va<-slse^2;vb<-sb^2;cv<--mx*va;` +
      `fA<-co[2,1]^2-q^2*co[2,2]^2;fB<-2*co[2,1]*bs;fC<-bs^2-q^2*co[1,2]^2;fD<-fB^2-4*fA*fC;` +
      `xilo<-if(fA>0&&fD>=0)mx+sx*(-fB-sqrt(fD))/(2*fA) else NA;` +
      `xihi<-if(fA>0&&fD>=0)mx+sx*(-fB+sqrt(fD))/(2*fA) else NA;${extras}${rsdR("sy")}` +
      `c(slope=unname(sl),slopeSe=unname(slse),intercept=unname(b),interceptSe=unname(sb),` +
      `r=cor((x-mux)/sx,(y-muy)/sy),r2=s$r.squared,p=unname(co[2,4]),` +
      `slopeCiLo=unname(sl-q*slse),slopeCiHi=unname(sl+q*slse),` +
      `interceptCiLo=unname(b-q*sb),interceptCiHi=unname(b+q*sb),` +
      `xIntercept=unname(xi),xInterceptCiLo=unname(xilo),xInterceptCiHi=unname(xihi),` +
      `${extraEntries}residSd=unname(rsd),fStat=unname(fs[1]),fDf=unname(fs[3]),fP=unname(fp))`
    );
  },
  rows: (v, _groups, params) => {
    const fp = fixedPointOf(params);
    const origin = fp !== undefined && fp.x === 0 && fp.y === 0;
    // R's NA crosses into JS as NaN: the Fieller interval and the F
    // statistic are null when they are unbounded (slope not significant,
    // perfect fit), never NaN.
    const nn = (x: number | null | undefined): number | null => (x == null || Number.isNaN(x) ? null : x);
    const rows: StatRow[] = [
      { label: "Slope", value: v.slope },
      { label: "Slope SE", value: v.slopeSe },
      { label: "Slope 95% CI lower", value: v.slopeCiLo },
      { label: "Slope 95% CI upper", value: v.slopeCiHi },
    ];
    if (origin) {
      rows.push({ label: "Y-intercept", value: 0 }, { label: "X-intercept", value: 0 });
    } else {
      rows.push(
        { label: "Y-intercept", value: v.intercept },
        { label: "Y-intercept SE", value: v.interceptSe },
        { label: "Intercept 95% CI lower", value: v.interceptCiLo },
        { label: "Intercept 95% CI upper", value: v.interceptCiHi },
        { label: "X-intercept", value: nn(v.xIntercept) },
        { label: "X-intercept 95% CI lower", value: nn(v.xInterceptCiLo) },
        { label: "X-intercept 95% CI upper", value: nn(v.xInterceptCiHi) },
      );
      // r is the unweighted cor(x,y): on a weighted fit r² ≠ the weighted R²,
      // so no r is shown (Prism shows none either) — same rule as the
      // multi-Y table below.
      if (!fp && ((params ?? DEFAULTS).weights ?? "none") === "none")
        rows.push({ label: "Pearson r", value: v.r });
    }
    rows.push(...linearExtraRows(v, params));
    rows.push(
      { label: "R squared", value: v.r2 },
      { label: "Sy.x", value: v.residSd },
      { label: "Degrees of freedom", value: v.fDf },
      { label: "F statistic", value: nn(v.fStat) },
      pRow("P value (slope ≠ 0)", v.p),
      pRow("F test P value", v.fP),
    );
    return rows;
  },
  notes: (params, groups) => {
    const weights = (params ?? DEFAULTS).weights ?? "none";
    const fp = fixedPointOf(params);
    return (
      `Ordinary least-squares linear regression of “${groups[1]?.name ?? "Y"}” on “${groups[0]?.name ?? "X"}”` +
      `${fp ? (fp.x === 0 && fp.y === 0 ? ", forced through the origin" : `, constrained through (${fp.x}, ${fp.y})`) : ""}` +
      `${params?.replicates === "means" ? ", replicates averaged at each X" : ""}. ` +
      (weights === "none"
        ? "Assumes a linear relationship and homoscedastic residuals."
        : `Weighted by ${WEIGHT_LABEL[weights]}; R² is weighted.`) +
      (params?.runsTest
        ? " The runs test's P value is the exact probability of so few runs of residuals above/below the line (in X order) — a small P is evidence of departure from linearity."
        : "")
    );
  },
  subtitle: (params) => {
    const fp = fixedPointOf(params);
    return fp
      ? fp.x === 0 && fp.y === 0
        ? "Simple linear regression (through origin)"
        : `Simple linear regression (through (${fp.x}, ${fp.y}))`
      : "Simple linear regression";
  },
  equation: (v, _groups, params) => {
    if (v.slope == null) return undefined;
    const fp = fixedPointOf(params);
    return lineEquation(v.slope, fp ? fp.y - v.slope * fp.x : v.intercept);
  },
};

/** An XY table's X and the Y data sets named, each one's points (and their weights, on a
 *  table of summaries); else what one lacks for a line. */
function lines(columns: Column[], names: (string | undefined)[], origin: boolean, params?: LinearRegressionParams) {
  const { x, ys } = splitXY(columns);
  const sets = names.map((name) => (name === undefined ? ys[0] : ys.find((s) => s.name === name)));
  const lacking = sets.findIndex((s) => !s);
  if (!x || lacking >= 0) return xyProblem(columns, names[Math.max(0, lacking)])!;
  const fits = [];
  for (const set of sets as DataSet[]) {
    const pooled = xyPoints(x, set);
    // Seq 706: replicates averaged fit the mean at each X (a summaries
    // table's means are already that, weighted by N — untouched).
    const points =
      params?.replicates === "means" && !set.columns[0]?.spread
        ? (() => {
            const rows = xyRows(x, set);
            return {
              x: rows.x,
              y: rows.values.map((vs) => vs.reduce((a, b) => a + b, 0) / vs.length),
              rows: rows.rows,
              columns: rows.rows.map(() => set.name),
            };
          })()
        : pooled;
    const weights = weightsOf(set, x, points.rows);
    if (typeof weights === "string") return weights;
    const problem = lineProblem(
      { name: x.name, values: points.x },
      { name: set.name, values: points.y },
      origin,
      weights,
      fixedPointOf(params),
    );
    if (problem) return problem;
    fits.push({ set, points, weights });
  }
  return { x, fits };
}

/** One Y data set of an XY table of summaries regressed on X: what the spec gives on values. */
export async function runLineOfSummaries(
  columns: Column[],
  params: LinearRegressionParams | undefined,
): Promise<AnalysisOutcome> {
  // This runner never passes through the spec's check(), so the seq-706
  // finite-coordinate refusal lives here too (Low#48).
  const coordProblem = finiteCoordinateProblem(params);
  if (coordProblem) return { error: coordProblem };
  const fp = fixedPointOf(params);
  const origin = fp !== undefined && fp.x === 0 && fp.y === 0;
  const read = lines(columns, [params?.y], origin, params);
  if (typeof read === "string") return { error: read };
  const { set, points, weights } = read.fits[0];
  const groups = [
    { name: read.x.name, values: points.x },
    { name: set.name, values: points.y },
  ];
  const v = await evalNamedVector(lineCode(points.x, points.y, origin, weights, params));
  const described = await describePoints(read.x, points.x, set, points.rows, weights!);
  return outcomeOf(linearRegressionSpec, params, groups, columns, v, { groups: described, diff: () => null }, []);
}

/** Several Y data sets of an XY table, each regressed on X on its own (each replicate a
 *  point, or each mean weighted by its N): their best-fit values side by side, every number R's. */
export async function runLinearRegressions(
  columns: Column[],
  params: LinearRegressionParams & { ys: string[] },
): Promise<AnalysisOutcome> {
  const fp0 = fixedPointOf(params);
  const origin = fp0 !== undefined && fp0.x === 0 && fp0.y === 0;
  // Seq 706: interpolation and the runs test are single-fit results.
  if (params.interpolateX !== undefined || params.interpolateY !== undefined || params.runsTest)
    return {
      error:
        "Interpolation and the runs test report on one fit — fit a single Y data set for those, or fit each data set separately.",
    };
  if (params.fixedPoint !== undefined &&
      !(Number.isFinite(params.fixedPoint.x) && Number.isFinite(params.fixedPoint.y)))
    return { error: "The fixed point needs finite X and Y values." };
  // The multi-Y path never passes through the spec's check(), so weight
  // validity is checked here, per set on the paired points — the same
  // rules as the single-Y check, naming the set that fails them.
  const weights = params.weights ?? "none";
  const summaries = columns.some((c) => c.spread);
  if (summaries && weights !== "none")
    return {
      error:
        "Weighting by 1/Y, 1/Y², 1/X or 1/X² doesn't combine with a table of summaries: each mean is already weighted by its N.",
    };
  if ((weights as string) === "1/sd2")
    return {
      error:
        "Weighting by 1/SD² needs replicate SDs, which linear regression doesn't see — use nonlinear regression with the same weighting.",
    };
  if ((weights as string) === "1/yk")
    return {
      error:
        "Weighting by 1/Y^K needs the exponent K, which linear regression doesn't fit — use nonlinear regression with the same weighting.",
    };
  const read = lines(columns, params.ys, origin, params);
  if (typeof read === "string") return { error: read };
  const { x, fits } = read;
  if (weights !== "none") {
    for (let i = 0; i < fits.length; i++) {
      const p = fits[i].points;
      const bad =
        (weights === "1/y" && p.y.some((v) => v <= 0)) ||
        (weights === "1/y2" && p.y.some((v) => v === 0)) ||
        (weights === "1/x" && p.x.some((v) => v <= 0)) ||
        (weights === "1/x2" && p.x.some((v) => v === 0));
      if (!bad) continue;
      const need =
        weights === "1/y"
          ? "Weighting by 1/Y needs all Y > 0 — some fitted Y are ≤ 0."
          : weights === "1/y2"
            ? "Weighting by 1/Y² needs Y ≠ 0 — some fitted Y are 0."
            : weights === "1/x"
              ? "Weighting by 1/X needs all X > 0 — some fitted X are ≤ 0."
              : "Weighting by 1/X² needs X ≠ 0 — some fitted X are 0.";
      return { error: `“${fits[i].set.name}”: ${need}` };
    }
  }
  // Weights are per set: 1/Y and 1/Y² read that set's own Y (1/X and 1/X²
  // read the shared X), so the w vector is built inside each set's R code.
  // Each set's fit is centered (or scaled, through the origin) exactly as
  // the single-Y rCode above — same weighted means, same back-transform.
  // On a table of summaries, instead, each set's means are regressed
  // weighted by their N with the scatter around them added (`R_LINE`).
  const wAssign = weights === "none" ? "wden<-1;" : `${WEIGHT_R[weights]};`;
  const wArg = weights === "none" ? "" : ",weights=w";
  const fp = fixedPointOf(params);
  const cmOf = (v: string) => (weights === "none" ? `cm(${v})` : `cw(${v})`);
  const cmDefs =
    `cm<-function(v){s<-max(abs(v));if(s>1e140||(s>0&&s<1e-140)){k<-2^floor(log2(s));mean(v/k)*k}else mean(v)};` +
    `cw<-function(v){s<-max(abs(v));if(s>1e140||(s>0&&s<1e-140)){k<-2^floor(log2(s));weighted.mean(v/k,w)*k}else weighted.mean(v,w)};` +
    `scl<-function(v){s<-max(abs(v));if(s>1e140||(s>0&&s<1e-140))2^floor(log2(s))else 1};` +
    // Range-safe (a*sy)/sx (Low#107), as in the single-Y cmDefs above.
    `md<-function(a,sx,sy){r<-(a*sy)/sx;if((!is.finite(r)&&a!=0)||(r==0&&a!=0&&sy!=0))r<-(a/sx)*sy;r};`;
  const fitCode = (p: { x: number[]; y: number[] }, i: number) => {
    const head = `x<-${rVec(p.x)};y<-${rVec(p.y)};${wAssign}`;
    if (fp && (fp.x !== 0 || fp.y !== 0)) {
      // Deviations scaled by their joint maximum, as the single-Y fixed
      // branch and the origin branch below: slope/SE/R²/P invariant,
      // and the unscaled QR over/underflows at extreme magnitudes.
      return (
        `${head}dx<-x-(${fp.x});dy<-y-(${fp.y});sc<-max(abs(dx),abs(dy));if(sc==0)sc<-1;m<-lm(I(dy/sc)~I(dx/sc)+0${wArg});s<-summary(m);co<-s$coefficients;q<-qt(0.975,df.residual(m));` +
        `b<-(${fp.y})-co[1,1]*(${fp.x});sb<-abs((${fp.x}))*co[1,2];` +
        `v${i}<-c(slope=unname(co[1,1]),slo=co[1,1]-q*co[1,2],shi=co[1,1]+q*co[1,2],` +
        `b=unname(b),blo=b-q*sb,bhi=b+q*sb,r=NA,r2=s$r.squared,p=co[1,4],n=length(y))`
      );
    }
    if (origin) {
      return (
        `${head}sc<-max(abs(x),abs(y));if(sc==0)sc<-1;m<-lm(I(y/sc)~I(x/sc)+0${wArg});s<-summary(m);co<-s$coefficients;q<-qt(0.975,df.residual(m));` +
        `v${i}<-c(slope=unname(co[1,1]),slo=co[1,1]-q*co[1,2],shi=co[1,1]+q*co[1,2],` +
        `b=0,blo=NA,bhi=NA,r=NA,r2=s$r.squared,p=co[1,4],n=length(y))`
      );
    }
    return (
      `${head}${cmDefs}mx<-${cmOf("x")};my<-${cmOf("y")};xc<-x-mx;yc<-y-my;sx<-scl(xc);sy<-scl(yc);mux<-cm(x);muy<-cm(y);m<-lm(I(yc/sy)~I(xc/sx)${wArg});s<-summary(m);co<-s$coefficients;q<-qt(0.975,df.residual(m));` +
      `sl<-md(co[2,1],sx,sy);slse<-md(co[2,2],sx,sy);b<-co[1,1]*sy+my-sl*mx;t1<-co[1,2];t2<-(mx/sx)*co[2,2];mm<-max(abs(t1),abs(t2));sb<-if(mm==0)0 else sy*mm*sqrt((t1/mm)^2+(t2/mm)^2);` +
      `v${i}<-c(slope=unname(sl),slo=sl-q*slse,shi=sl+q*slse,` +
      `b=unname(b),blo=b-q*sb,bhi=b+q*sb,r=cor((x-mux)/sx,(y-muy)/sy),r2=s$r.squared,p=co[2,4],n=length(y))`
    );
  };
  const v = await evalNamedVector(
    (summaries
      ? `${R_LINE};` +
        fits
          .map(
            ({ points: p, weights: w }, i) =>
              `v${i}<-line(${rVec(p.x)},${rVec(p.y)},${rBool(origin)}${rWeights(w)}${lineExtras(params)})`,
          )
          .join(";")
      : fits.map((f, i) => fitCode(f.points, i)).join(";")) +
      `;c(${fits.map((_, i) => `setNames(v${i},paste0(names(v${i}),"_${i}"))`).join(",")})`,
  );
  const sets = fits.map((f) => f.set);
  const of = (key: string) => sets.map((_, i) => v[`${key}_${i}`] ?? null);
  const range = (lo: string, hi: string) =>
    sets.map((_, i): [number | null, number | null] => [v[`${lo}_${i}`] ?? null, v[`${hi}_${i}`] ?? null]);
  const rows: FitRow[] = [
    { label: "Slope", values: of("slope") },
    { label: "95% CI", ranges: range("slo", "shi") },
    { label: "Y-intercept", values: of("b") },
    ...(origin ? [] : [{ label: "95% CI", ranges: range("blo", "bhi") }]),
    // No Pearson r on a weighted fit (it is the unweighted cor(x,y), so
    // r² ≠ the weighted R²) — same rule as the single-Y table above.
    ...(fp || weights !== "none" ? [] : [{ label: "Pearson r", values: of("r") }]),
    { label: "R squared", values: of("r2") },
    { label: "P value (slope ≠ 0)", values: of("p"), p: true },
    { label: "N", values: of("n") },
  ];
  return {
    testType: "linear-regression",
    subtitle: fp
      ? fp.x === 0 && fp.y === 0
        ? "Simple linear regression (through origin)"
        : `Simple linear regression (through (${fp.x}, ${fp.y}))`
      : "Simple linear regression",
    stats: [],
    fit: { sets: sets.map((s) => s.name), rows },
    groups: summaries
      ? await describeXY(x, sets)
      : (await describe([x, ...sets.map((s) => ({ name: s.name, values: s.columns.flatMap((c) => c.values) }))]))
          .groups,
    notes:
      `Ordinary least-squares linear regression of each Y data set on “${x.name}”, each on its own` +
      `${fp ? (fp.x === 0 && fp.y === 0 ? ", forced through the origin" : `, constrained through (${fp.x}, ${fp.y})`) : ""}` +
      `${params.replicates === "means" ? ", replicates averaged at each X" : ""}. ` +
      (weights === "none"
        ? "Assumes a linear relationship and homoscedastic residuals."
        : `Weighted by ${WEIGHT_LABEL[weights]}; R² is weighted.`),
  };
}
