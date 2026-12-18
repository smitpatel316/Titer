// FlowJo track, seq 448 (F2b): the real display transforms.
//
// Per-parameter transforms on the event store: log, the REAL Parks/Moore
// logicle/biexponential (W, T, M, A), arcsinh, Hyperlog. Implemented from
// the published math — never from decompiled FlowJo code, and never the
// flow-fcs crate's biexponential, which F0 proved is arcsinh with the
// width ignored (it diverges up to 0.25 of display scale from true W=0.5
// logicle near zero).
//
// ── Sources ─────────────────────────────────────────────────────────────
// * logicle + Hyperlog: the GatingML 2.0 definitions (Parks et al. 2006).
//   logicle(x,T,W,M,A) = root(B(y) − x), B(y) = a·e^{b·y} − c·e^{−d·y} − f;
//   hyperlog(x,T,W,M,A) = root(EH(y) − x), EH(y) = a·e^{b·y} + c·y − f.
//   Both share the display-scale convention: the top of scale T maps to
//   display 1, and the zero of the data maps to x1 = (A+W)/(M+A)
//   (B(x1) = EH(x1) = 0 by construction). Below zero both REFLECT about
//   x1 — logicle(x) = 2·x1 − logicle(−x) for x < 0 (seq 710: the raw
//   biexponential's negative tail is far too shallow; FlowKit/FlowUtils
//   on the real 8-color ICS workspace put x=−21934.89 at −0.2987 where
//   the unreflected root gave −0.8440, and the reflected form matches
//   FlowKit to ~1e-16 across parameter sets). The inverse reflects the
//   same way below x1. The Python reference that the
//   goldens come from is ~/workspace/.helix-flowjo/eval/logicle_ref.py
//   (logicle) + make_transform_goldens.py (Hyperlog, per flowCore).
// * FlowJo's "biexponential" IS this logicle: FlowJo's own docs say "one
//   implementation of biexponential is called logicle as presented by
//   Parks, Moore and Roederer", and FlowJo's default display is logicle
//   (T=262144, M=4.5, W=0.5, A=0) — the F0 evaluation's default. There is
//   no separate "biexponential" kind: kind "logicle" with (T, W, M, A) is
//   the FlowJo biex.
// * arcsinh: the Stanford identity y = asinh(x·sinh(M·ln10)/T) /
//   ((M+A)·ln10) + A/(M+A) — exactly logicle at W=0 (F0: 5.6e-17).
// * log: the normalized GatingML logarithmic form on the same (T, M)
//   axis family: y = 1 + (log_base(x) − log_base(T))/M for x > 0; x ≤ 0
//   piles on the axis floor (as FlowJo's log display does) — and so
//   does every positive x below T·base^{M·(floor−1)} (bug 127: without
//   the clamp the map is non-monotonic and contradicts the inverse).
// * linear: y = (x+A)/(T+A) (GatingML; A is the bottom-of-scale offset).
//
// ── Data transform vs display transform ─────────────────────────────────
// The DATA transform runs over a stored column's base (compensated when
// active, else raw) into a display-layer copy (the store's
// `applyTransform`, the `flow_apply_transform` Rust command, the MCP
// tool) and the sample node records it in `flowSample.transforms` —
// re-transforming an already-transformed parameter is refused by the MCP
// executor (reload the sample to start from raw values); the store
// itself recomputes from the base, so a second application could never
// compose silently (#117). The DISPLAY transform is separate: the viewer
// (`src/flow/viewer.ts`) plots transformed copies and sets Plotly
// tickvals/ticktext from `flowAxisTicks` — it never rewrites the store.
//
// f64 throughout here: the store holds f32, so a stored column rounds the
// result to f32 (~1e-7 relative) — the pin asserts the pure functions at
// 1e-9/1e-12 and the stored column at 1e-6 relative.

import type { FlowTransformRef } from "./sample";
import type { FlowParamStats } from "./store";

/** The transform kinds (the same five `FlowTransformRef` carries). */
export type FlowTransformKind = "log" | "logicle" | "arcsinh" | "hyperlog" | "linear";

/** Kind-specific numbers, as a caller supplies them (all optional —
 *  `resolveTransform` fills the defaults and validates). */
/** Gate-coordinate convention versions (params.convention). 1 is the
 *  legacy unreflected convention gate bounds were saved under before
 *  the seq-710 reflection; 2 is the current reflected convention.
 *  A persisted ref without the field is legacy (1) — that is exactly
 *  the file population the version exists for — while a transform
 *  resolved fresh defaults to current (2). New refs are stamped 2 at
 *  creation (see `stampCurrentTransformConvention`). */
export const FLOW_TRANSFORM_CONVENTION_LEGACY = 1;
export const FLOW_TRANSFORM_CONVENTION_CURRENT = 2;

export interface FlowTransformParams {
  /** Top of scale: maps to display 1. Default 262144. */
  T?: number;
  /** Gate-coordinate convention (1 legacy, 2 current). Default current
   *  for a fresh resolve; `transformFromRef` supplies legacy when a
   *  persisted ref omits it. */
  convention?: number;
  /** Width of the linear region, in decades. Default 0.5 (logicle/Hyperlog). */
  W?: number;
  /** Decades of the logarithmic scale. Default 4.5. */
  M?: number;
  /** Extra negative decades. Default 0. */
  A?: number;
  /** Log base (log kind only). Default 10. */
  base?: number;
  /** Display value non-positive log inputs pile on (log kind only). Default 0. */
  floor?: number;
  /** Standard Gating-ML output bounds (`transforms:boundMin`/`boundMax`):
   *  the evaluated value is clamped into [boundMin, boundMax]. Absent on
   *  Titer display transforms (unbounded, as before). */
  boundMin?: number;
  boundMax?: number;
}

/** A transform with every number filled in and validated. */
export interface ResolvedFlowTransform {
  kind: FlowTransformKind;
  T: number;
  W: number;
  M: number;
  A: number;
  base: number;
  floor: number;
  /** Convention version (see FLOW_TRANSFORM_CONVENTION_*). Optional so
   *  hand-built resolved literals keep compiling; undefined reads as
   *  current. resolveTransform always sets it, and transformFromRef
   *  sets legacy for an unmarked persisted ref. */
  convention?: number;
  /** Standard output bounds, when the definition carried them. */
  boundMin?: number;
  boundMax?: number;
}

const LN10 = Math.LN10;

/** The FlowJo/flowCore default display: T=262144, M=4.5, W=0.5, A=0. */
export const FLOW_TRANSFORM_DEFAULTS = {
  T: 262144,
  W: 0.5,
  M: 4.5,
  A: 0,
  base: 10,
  floor: 0,
} as const;

const finiteNumber = (value: unknown, name: string): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Transform parameter “${name}” must be a finite number.`);
  }
  return value;
};

/** Fill a kind's defaults and validate the GatingML ranges. Throws with
 *  the offending parameter named — the MCP executor surfaces this. */
export function resolveTransform(
  kind: FlowTransformKind,
  params: FlowTransformParams | Record<string, number> = {},
): ResolvedFlowTransform {
  if (kind !== "log" && kind !== "logicle" && kind !== "arcsinh" && kind !== "hyperlog" && kind !== "linear") {
    throw new Error(`Unknown transform kind “${kind}” — log, logicle, arcsinh, hyperlog or linear.`);
  }
  const p = params as FlowTransformParams;
  const T = p.T === undefined ? FLOW_TRANSFORM_DEFAULTS.T : finiteNumber(p.T, "T");
  const M = p.M === undefined ? FLOW_TRANSFORM_DEFAULTS.M : finiteNumber(p.M, "M");
  const A = p.A === undefined ? FLOW_TRANSFORM_DEFAULTS.A : finiteNumber(p.A, "A");
  const W = p.W === undefined ? FLOW_TRANSFORM_DEFAULTS.W : finiteNumber(p.W, "W");
  const base = p.base === undefined ? FLOW_TRANSFORM_DEFAULTS.base : finiteNumber(p.base, "base");
  const floor = p.floor === undefined ? FLOW_TRANSFORM_DEFAULTS.floor : finiteNumber(p.floor, "floor");
  const convention =
    p.convention === undefined
      ? FLOW_TRANSFORM_CONVENTION_CURRENT
      : finiteNumber(p.convention, "convention");
  if (convention !== FLOW_TRANSFORM_CONVENTION_LEGACY && convention !== FLOW_TRANSFORM_CONVENTION_CURRENT) {
    throw new Error(
      `Transform parameter “convention” must be ${FLOW_TRANSFORM_CONVENTION_LEGACY} (legacy) or ${FLOW_TRANSFORM_CONVENTION_CURRENT} (current) (got ${convention}).`,
    );
  }
  const boundMin = p.boundMin === undefined ? undefined : finiteNumber(p.boundMin, "boundMin");
  const boundMax = p.boundMax === undefined ? undefined : finiteNumber(p.boundMax, "boundMax");
  if (boundMin !== undefined && boundMax !== undefined && boundMin > boundMax) {
    throw new Error(`Transform parameters “boundMin”/“boundMax” are inverted (boundMin=${boundMin} > boundMax=${boundMax}).`);
  }
  if (T <= 0) throw new Error(`Transform parameter “T” must be positive (got ${T}).`);
  if (M <= 0) throw new Error(`Transform parameter “M” must be positive (got ${M}).`);
  if (kind === "logicle" || kind === "hyperlog") {
    // GatingML 2.0: W ≤ M/2 and A ∈ [−W, M−2W]; Hyperlog additionally
    // needs W > 0 (its ca divides by w = W/(M+A)).
    if (kind === "hyperlog" && W <= 0) {
      throw new Error(`Hyperlog needs W > 0 (got ${W}) — ca divides by W/(M+A).`);
    }
    if (W < 0 || W > M / 2) {
      throw new Error(`Transform parameter “W” must lie in [0, M/2] = [0, ${M / 2}] (got ${W}).`);
    }
    if (A < -W || A > M - 2 * W) {
      throw new Error(`Transform parameter “A” must lie in [−W, M−2W] = [${-W}, ${M - 2 * W}] (got ${A}).`);
    }
    // Bug 127, same class as the arcsinh guard below: both coefficient
    // solves exponentiate b = (M+A)·ln10 (exp(b), exp(b·x0), exp(b·x1)
    // with x0, x1 ≤ 1), so past ~700 those overflow to Infinity, `a`
    // collapses to 0 and every event maps to one constant display
    // value whose inverse is 0 — silent data loss.
    if ((M + A) * LN10 > 700) {
      throw new Error(
        `Transform parameters “M + A” must keep (M+A)·ln10 at or below 700 for ${kind} (exp overflow in the coefficient solve; got M=${M}, A=${A}).`,
      );
    }
    if (kind === "hyperlog") {
      // Sweep 132: a tiny positive W passes every range check above,
      // but ca = exp(b·x0)/w overflows (W ≲ 1e-308 at the defaults)
      // and fa/a collapse to NaN — every event maps to NaN, the same
      // silent data loss the exp guard above closes. Finite-check
      // the solved coefficients (a must also stay positive: a = 0
      // maps every event to one constant) and refuse by name.
      const coeffs = hyperlogCoeffs(T, W, M, A);
      if (
        !(coeffs.a > 0) ||
        !Number.isFinite(coeffs.a) ||
        !Number.isFinite(coeffs.b) ||
        !Number.isFinite(coeffs.c) ||
        !Number.isFinite(coeffs.f) ||
        !Number.isFinite(coeffs.x1)
      ) {
        throw new Error(
          `Hyperlog parameters collapse in the coefficient solve (got T=${T}, W=${W}, M=${M}, A=${A}) — W is too small for ca = exp(b·x0)/(W/(M+A)) to stay finite.`,
        );
      }
    }
    // Plane16b-C seed 2: the solved coefficient `a` is proportional
    // to T (a = T/denominator, denominator ≈3.2e4 for the defaults),
    // so a subnormal-tiny T (≤~1e-320) underflows `a` to exactly 0 —
    // every coefficient collapses and every event maps to one
    // constant display value. A tiny W overflows `ca` instead and
    // `a` comes out NaN. Refuse both by name, like the overflow
    // guards above; the T≥1e-200 solver-tolerance class is open
    // PR #262's BUG16-C3, cited not duplicated here.
    // Sweep 133: checking `a` alone is not enough for logicle — at
    // T=1e308, W=0.35, M=0.7, A=0 the solved `a` stays finite
    // (≈1.8e307) but `c = ca·a` overflows to Infinity and B(y)
    // collapses to a constant map. Mirror the hyperlog finite-check
    // over every solved logicle coefficient (a must also stay
    // positive, per the seed-2 note above).
    if (kind === "logicle") {
      const coeffs = logicleCoeffs(T, W, M, A);
      if (
        !(coeffs.a > 0) ||
        !Number.isFinite(coeffs.a) ||
        !Number.isFinite(coeffs.b) ||
        !Number.isFinite(coeffs.c) ||
        !Number.isFinite(coeffs.d) ||
        !Number.isFinite(coeffs.f) ||
        !Number.isFinite(coeffs.x1)
      ) {
        throw new Error(
          `Transform parameters “T”, “W”, “M” and “A” must keep every solved logicle coefficient positive/finite (got T=${T}, W=${W}, M=${M}, A=${A}) — a tiny T underflows coefficient “a” to 0 and a huge T overflows coefficient “c” to Infinity, and every event would map to a constant display value.`,
        );
      }
    } else {
      const solvedA = hyperlogCoeffs(T, W, M, A).a;
      if (!Number.isFinite(solvedA) || solvedA <= 0) {
        throw new Error(
          `Transform parameters “T”, “W”, “M” and “A” must keep the solved ${kind} coefficient “a” positive and finite (got T=${T}, W=${W}, M=${M}, A=${A}) — a tiny T underflows it to 0 and a tiny W overflows the solve, and every event would map to a constant display value.`,
        );
      }
    }
  }
  // Bug16-C2: T + A itself can overflow to Infinity (T=A=1e308 passes
  // the > 0 test) — every event then maps to ~0 and the inverse is
  // Inf/NaN. Reject a non-finite sum by name, like the arcsinh guard.
  if (kind === "linear" && (T + A <= 0 || !Number.isFinite(T + A))) {
    throw new Error(`Transform parameters “T + A” must be finite and positive for linear (got T=${T}, A=${A}).`);
  }
  if (kind === "log" && base <= 1) {
    throw new Error(`Transform parameter “base” must be above 1 (got ${base}).`);
  }
  if (kind === "log") {
    // Plane16b-C seed 1: the inverse is T·base^(M·(y−1)) and the
    // forward map divides the log-distance by M, so past
    // M·ln(base) ≈ 700 the display step per decade (1/M) vanishes
    // under f64 resolution near 1 — at M=1e308 every positive event
    // maps to display exactly 1 and inverts to T. Same 700 bound
    // the sibling kinds carry (their exp/sinh overflow point).
    if (M * Math.log(base) > 700) {
      throw new Error(
        `Transform parameters “M” and “base” must keep M·ln(base) at or below 700 for log (display collapse in the forward map and pow overflow in the inverse; got M=${M}, base=${base}).`,
      );
    }
    // The pile-up threshold T·base^(M·(floor−1)) reaches T itself
    // at floor=1 (the top of scale): every event at or below T
    // piles at the floor and inverts to 0 — a constant map. A
    // floor below 1 piles only the bottom decades, by design.
    if (floor >= 1) {
      throw new Error(
        `Transform parameter “floor” must be below 1 for log (got ${floor}) — at or past the top of scale every event piles at the floor and the map is constant.`,
      );
    }
  }
  if (kind === "arcsinh") {
    // Bug 127: the Stanford identity divides by (M + A)·ln10 and takes
    // sinh(M·ln10). A = −M divides by zero (NaN/±Infinity for every
    // event), A < −M flips the axis backward, and M·ln10 / (M+A)·ln10
    // past ~700 overflows sinh/exp to Infinity.
    if (M + A <= 0) {
      throw new Error(`Transform parameters “M + A” must be positive for arcsinh (got M=${M}, A=${A}).`);
    }
    if (M * LN10 > 700 || (M + A) * LN10 > 700) {
      throw new Error(`Transform parameters “M” and “M + A” must keep M·ln10 and (M+A)·ln10 at or below 700 for arcsinh (sinh/exp overflow; got M=${M}, A=${A}).`);
    }
  }
  // arcsinh carries no linear-region width (W is ignored); log carries
  // no W/A and linear carries A but no W — the resolved record keeps
  // the defaults so the wire
  // format is one shape for every kind.
  return {
    kind,
    T,
    W,
    M,
    A,
    base,
    floor,
    convention,
    ...(boundMin !== undefined ? { boundMin } : {}),
    ...(boundMax !== undefined ? { boundMax } : {}),
  };
}

/** A sample node's transform record, resolved (defaults filled). An
 *  unmarked persisted ref resolves under the LEGACY convention: its
 *  gate bounds were written in the pre-reflection display space, and
 *  the reflected inverse would move them (the PR45 example: a saved
 *  −0.85 exported ≈−22281 then, ≈−5.67M under the reflected inverse). */
export function transformFromRef(ref: FlowTransformRef): ResolvedFlowTransform {
  const params = ref.params ?? {};
  return resolveTransform(ref.kind, {
    ...params,
    convention: params.convention ?? FLOW_TRANSFORM_CONVENTION_LEGACY,
  });
}

/** Stamp the current convention onto a newly created ref, so it never
 *  reads back as legacy. An explicit convention already on the ref
 *  (a wsp import, a hand-edited file) is kept. */
export function stampCurrentTransformConvention(ref: FlowTransformRef): FlowTransformRef {
  if (ref.params?.convention !== undefined) return ref;
  return { ...ref, params: { ...ref.params, convention: FLOW_TRANSFORM_CONVENTION_CURRENT } };
}

/** The reflected (seq-710) form applies unless the transform is legacy. */
const isReflected = (t: ResolvedFlowTransform): boolean =>
  t.convention !== FLOW_TRANSFORM_CONVENTION_LEGACY;

// ── Logicle (GatingML 2.0) ────────────────────────────────────────────────

interface LogicleCoeffs {
  a: number;
  b: number;
  c: number;
  d: number;
  f: number;
  /** Display value of data zero, (A+W)/(M+A) — the reflection point. */
  x1: number;
}

/** d solves 2·(ln d − ln b) + w·(d+b) = 0; d ∈ (0, b] for w > 0, d = b
 *  at w = 0. Bisection, mirroring the Python reference exactly. */
function solveLogicleD(b: number, w: number): number {
  if (w <= 0) return b;
  const f = (d: number) => 2 * (Math.log(d) - Math.log(b)) + w * (d + b);
  let lo = 1e-12;
  let hi = b;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if ((f(lo) < 0) === (f(mid) < 0)) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

function logicleCoeffs(T: number, W: number, M: number, A: number): LogicleCoeffs {
  const w = W / (M + A);
  const x2 = A / (M + A);
  const x1 = x2 + w;
  const x0 = x2 + 2 * w;
  const b = (M + A) * LN10;
  const d = solveLogicleD(b, w);
  const ca = Math.exp(x0 * (b + d));
  const fa = Math.exp(b * x1) - ca / Math.exp(d * x1);
  const a = T / (Math.exp(b) - fa - ca / Math.exp(d));
  const c = ca * a;
  const f = fa * a;
  return { a, b, c, d, f, x1 };
}

const logicleB = (y: number, p: LogicleCoeffs): number =>
  p.a * Math.exp(p.b * y) - p.c * Math.exp(-p.d * y) - p.f;
const logicleDB = (y: number, p: LogicleCoeffs): number =>
  p.a * p.b * Math.exp(p.b * y) + p.c * p.d * Math.exp(-p.d * y);

// ── Hyperlog (GatingML 2.0, flowCore) ─────────────────────────────────────

interface HyperlogCoeffs {
  a: number;
  b: number;
  c: number;
  f: number;
  /** Display value of data zero, (A+W)/(M+A) — the reflection point. */
  x1: number;
}

function hyperlogCoeffs(T: number, W: number, M: number, A: number): HyperlogCoeffs {
  const w = W / (M + A);
  const x2 = A / (M + A);
  const x1 = x2 + w;
  const x0 = x2 + 2 * w;
  const b = (M + A) * LN10;
  const e0 = Math.exp(b * x0);
  const ca = e0 / w;
  const fa = Math.exp(b * x1) + ca * x1;
  const a = T / (Math.exp(b) + ca - fa);
  const c = ca * a;
  const f = fa * a;
  return { a, b, c, f, x1 };
}

const hyperlogEH = (y: number, p: HyperlogCoeffs): number => p.a * Math.exp(p.b * y) + p.c * y - p.f;
const hyperlogDEH = (y: number, p: HyperlogCoeffs): number => p.a * p.b * Math.exp(p.b * y) + p.c;

// ── Root finding (logicle + Hyperlog share it) ────────────────────────────

/** Bracketed Newton on a strictly increasing F with F' > 0: Newton while
 *  it stays inside the bracket, bisection otherwise. The bracket is the
 *  display range [−2, 2], exactly as the Python reference holds it — an
 *  x outside F([−2, 2]) is off the bottom/top of the display and clamps
 *  to the edge (FlowJo piles such events at the axis, it does not extend
 *  it): Hyperlog's negative tail is linear, so a large negative x (e.g.
 *  −100000) clamps at the reflected edge 2·x1−2, while logicle's
 *  exponential tail keeps B(−2) far below any realistic x. No bracket
 *  expansion —
 *  expanding finds a "true" root the reference (and the display) never
 *  shows, and the two sides would disagree. */
function solveMonotonic(
  forward: (y: number) => number,
  derivative: (y: number) => number,
  x: number,
): number {
  // Bug 127: a non-finite x must come back NaN. Without this, NaN fails
  // both |f| <= tol and f < 0, collapsing hi down to -2, and ±Infinity
  // makes tol infinite so iteration 0 returns 0 — bogus finite plot
  // coordinates for events that carry no value.
  if (!Number.isFinite(x)) return NaN;
  let lo = -2;
  let hi = 2;
  // Bug16-C3: the tolerance is RELATIVE to |x| (floored only against
  // underflow). The old absolute floor of 1 in data units made
  // iteration 0 accept y=0 for every small x whenever the whole
  // data range [0, T] sat far below 1 (a crafted T=1e-200 mapped
  // data 0 to display 0 instead of x1).
  const tol = 1e-12 * Math.max(Math.abs(x), 1e-300);
  let y = 0;
  for (let i = 0; i < 100; i++) {
    const f = forward(y) - x;
    if (Math.abs(f) <= tol) return y;
    if (f < 0) lo = y;
    else hi = y;
    const slope = derivative(y);
    const newton = slope > 0 && Number.isFinite(slope) ? y - f / slope : NaN;
    y = Number.isFinite(newton) && newton > lo && newton < hi ? newton : (lo + hi) / 2;
    if (hi - lo < 1e-15) return (lo + hi) / 2;
  }
  return y;
}

// ── Forward / inverse ─────────────────────────────────────────────────────

/** Clamp a display value into the definition's standard bounds, when it
 *  carried any (absent = unbounded, the display-transform path). */
const clampBounded = (t: ResolvedFlowTransform, y: number): number =>
  Math.min(t.boundMax ?? y, Math.max(t.boundMin ?? y, y));

// Sweep 133: arcsinh multiply-before-divide overflow. The Stanford
// identity evaluated naively overflows long before the true result
// does — at T=1e308, apply(T) formed x·sinh(M·ln10) = Infinity
// (true display 1) and invert(1) likewise; at M=300, invert(1.1)
// formed sinh(760…) = Infinity (true ≈2.62e35). Evaluate in the log
// domain whenever the direct form over/underflows: log(sinh(s)) for
// s ≥ 0 stays finite for every s the resolve guard admits (and far
// past it), and asinh(z) for large z is ln(2z).
const logSinh = (s: number): number =>
  s > 20 ? s - Math.LN2 + Math.log1p(-Math.exp(-2 * s)) : Math.log(Math.sinh(s));
// Sweep 136: log(sinh(s)) when s itself must not be formed — s is a
// subnormal product (M·ln10 at M = 5e-324 rounds 2.302 quanta to 2, a
// 13% error; (M+A)·ln10·delta likewise) but log|s| is known exactly
// from the factors' logs. For |s| <= e^-20 the sinh(s)/s correction
// is below e^-40, so log|s| is the whole answer; above that exp
// recovers s as a normal double and logSinh takes over.
const logSinhFromLogAbs = (logAbs: number): number =>
  logAbs <= -20 ? logAbs : logSinh(Math.exp(logAbs));
// log(sinh(M·ln10)) without forming the subnormal product M·ln10.
const logSinhMLn10 = (M: number): number =>
  M * LN10 < 2.2250738585072014e-308
    ? logSinhFromLogAbs(Math.log(M) + Math.log(LN10))
    : logSinh(M * LN10);
const asinhFromLogAbs = (logAbs: number): number =>
  logAbs > 20 ? logAbs + Math.LN2 : Math.asinh(Math.exp(logAbs));

/** One data value → display units. */
export function applyTransformValue(t: ResolvedFlowTransform, x: number): number {
  return clampBounded(t, applyUnbounded(t, x));
}

function applyUnbounded(t: ResolvedFlowTransform, x: number): number {
  switch (t.kind) {
    case "linear":
      return (x + t.A) / (t.T + t.A);
    case "log":
      // Bug 127: positive values below the pile-up threshold
      // T·base^{M·(floor−1)} pile at the floor too — otherwise f(0) =
      // floor > f(small positive), the map is non-monotonic and
      // contradicts invertTransformValue (y <= floor -> 0).
      return x <= 0 ? t.floor : Math.max(t.floor, 1 + (Math.log(x) / Math.log(t.base) - Math.log(t.T) / Math.log(t.base)) / t.M);
    case "arcsinh": {
      // Divide before multiplying, and fall back to the log domain
      // when even that over/underflows (x/T itself can overflow for
      // a tiny T, or underflow to 0 against a huge sinh factor).
      // Sweep 134: a subnormal arg is underflow too — it carries a
      // handful of quanta, so asinh(arg) inherits a large relative
      // error the log domain does not have. Sweep 135: the same for
      // a subnormal x/T intermediate whose arg is normal again after
      // the huge sinh factor (x=1e-10, T=1e308, M=130: x/T=1e-318,
      // arg~5e-189, direct form 1.3e-6 low).
      const ratio = x / t.T;
      const sinhM = Math.sinh(t.M * LN10);
      const arg = ratio * sinhM;
      // Sweep 136: a subnormal sinh(M·ln10) factor (M = 5e-324: the
      // product rounds 2.302 quanta to 2) quantises arg by 13% when
      // A >> M stops it cancelling against the divisor — log domain.
      const logAbsArg = Math.log(Math.abs(x)) - Math.log(t.T) + logSinhMLn10(t.M);
      const asinhArg =
        Number.isFinite(arg) &&
        (Math.abs(arg) >= 2.2250738585072014e-308 || x === 0) &&
        (ratio === 0 || Math.abs(ratio) >= 2.2250738585072014e-308) &&
        (Math.abs(sinhM) >= 2.2250738585072014e-308 || x === 0)
          ? Math.asinh(arg)
          : Math.sign(x) * asinhFromLogAbs(logAbsArg);
      // Sweep 136: the divisor (M+A)·ln10 can itself be subnormal
      // (M+A = 5e-324 at A = 0), quantising the quotient the same
      // way — divide in the log domain from the factors' logs.
      // Sweep 137: asinhArg itself can be subnormal (or underflow
      // to 0) while the quotient is O(1) — T=1, M=5e-324, A=0,
      // x=1 gave 0.869 for a true display of 1, x=0.01 gave 0 —
      // so the log-domain quotient must take log|asinhArg| from
      // logAbsArg (asinh(z) ≈ z for |z| ≤ e^-20), never from the
      // quantised asinhArg value.
      const denom = (t.M + t.A) * LN10;
      const logAbsAsinh =
        logAbsArg <= -20 ? logAbsArg : Math.log(Math.abs(asinhFromLogAbs(logAbsArg)));
      const quotient =
        x !== 0 &&
        ((denom > 0 && denom < 2.2250738585072014e-308) ||
          Math.abs(asinhArg) < 2.2250738585072014e-308)
          ? Math.sign(x) * Math.exp(logAbsAsinh - Math.log(t.M + t.A) - Math.log(LN10))
          : asinhArg / denom;
      return quotient + t.A / (t.M + t.A);
    }
    case "logicle": {
      const p = logicleCoeffs(t.T, t.W, t.M, t.A);
      // Seq 710: reflect below zero about x1 (see the header note). A
      // legacy-convention transform keeps the unreflected root solve.
      return x < 0 && isReflected(t)
        ? 2 * p.x1 - solveMonotonic((y) => logicleB(y, p), (y) => logicleDB(y, p), -x)
        : solveMonotonic((y) => logicleB(y, p), (y) => logicleDB(y, p), x);
    }
    case "hyperlog": {
      const p = hyperlogCoeffs(t.T, t.W, t.M, t.A);
      return x < 0 && isReflected(t)
        ? 2 * p.x1 - solveMonotonic((y) => hyperlogEH(y, p), (y) => hyperlogDEH(y, p), -x)
        : solveMonotonic((y) => hyperlogEH(y, p), (y) => hyperlogDEH(y, p), x);
    }
  }
}

/** One display value → data units (the exact inverse, except log at/below
 *  the floor: every non-positive data value piles there, and so does every
 *  positive value below the bottom decade (x ≤ T·base^{M·(floor−1)} —
 *  8.29 on the defaults) — the inverse of the floor is 0, and the log
 *  transform is only invertible above the pile-up threshold. That is the
 *  log scale's nature, not a bug: FlowJo piles the same events at the
 *  axis bottom. */
export function invertTransformValue(t: ResolvedFlowTransform, yIn: number): number {
  // A bounded definition's inverse starts from the clamped coordinate:
  // values past a bound pile on it, and the bound inverts to the data
  // value that reaches it.
  const y = clampBounded(t, yIn);
  switch (t.kind) {
    case "linear":
      return y * (t.T + t.A) - t.A;
    case "log":
      return y <= t.floor ? 0 : t.T * Math.pow(t.base, t.M * (y - 1));
    case "arcsinh": {
      const delta = y - t.A / (t.M + t.A);
      if (delta === 0) return 0;
      const denom = (t.M + t.A) * LN10;
      const p = denom * delta;
      // Ratio before scaling by T, log domain when the ratio itself
      // over/underflows (sinh(p) past ~710, or a ratio underflowing
      // to 0 that a huge T would have brought back into range).
      // Sweep 134: a subnormal ratio counts as underflow — at
      // T=1e308, y≈4.94e-321 the ratio rounded to one quantum
      // (5e-324) and the direct form returned a value 52% too large,
      // where the log domain is exact.
      const sinhP = Math.sinh(p);
      const sinhM = Math.sinh(t.M * LN10);
      const ratio = sinhP / sinhM;
      const direct = t.T * ratio;
      // Sweep 135: a subnormal sinh(p) numerator takes the log
      // domain too, symmetric with the forward x/T intermediate.
      // Sweep 136: so do a subnormal p itself (formed before the log
      // domain, it quantises before logSinh can see it — the pinned
      // T=1e308 case was 3.5e-5 high), a subnormal sinh(M·ln10)
      // denominator, and a subnormal (M+A)·ln10 factor in p.
      if (
        Number.isFinite(direct) &&
        Math.abs(ratio) >= 2.2250738585072014e-308 &&
        Math.abs(sinhP) >= 2.2250738585072014e-308 &&
        Math.abs(sinhM) >= 2.2250738585072014e-308 &&
        Math.abs(p) >= 2.2250738585072014e-308 &&
        Math.abs(denom) >= 2.2250738585072014e-308
      )
        return direct;
      const logSinhP =
        Math.abs(p) < 2.2250738585072014e-308 || Math.abs(denom) < 2.2250738585072014e-308
          ? logSinhFromLogAbs(Math.log(Math.abs(delta)) + Math.log(t.M + t.A) + Math.log(LN10))
          : logSinh(Math.abs(p));
      const logAbs = Math.log(t.T) + logSinhP - logSinhMLn10(t.M);
      return Math.sign(delta) * Math.exp(logAbs);
    }
    case "logicle": {
      const p = logicleCoeffs(t.T, t.W, t.M, t.A);
      // Legacy convention: the unreflected inverse evaluates B(y)
      // directly below x1 — the export saved gates were written under.
      return y < p.x1 && isReflected(t) ? -logicleB(2 * p.x1 - y, p) : logicleB(y, p);
    }
    case "hyperlog": {
      const p = hyperlogCoeffs(t.T, t.W, t.M, t.A);
      return y < p.x1 && isReflected(t) ? -hyperlogEH(2 * p.x1 - y, p) : hyperlogEH(y, p);
    }
  }
}

/** Apply a resolved transform to a whole column, writing the results
 *  into `column` (the store calls this on a fresh copy of the base
 *  column; the Rust side mirrors it). Returns the before/after stats
 *  of the parameter for the caller's summary. */
export function applyTransformToColumn(
  t: ResolvedFlowTransform,
  column: Float32Array,
  name: string,
): { before: FlowParamStats; after: FlowParamStats } {
  const stats = (values: Float32Array): FlowParamStats => {
    let count = 0;
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    for (let i = 0; i < values.length; i++) {
      const v = values[i];
      if (!Number.isFinite(v)) continue;
      count++;
      if (v < min) min = v;
      if (v > max) max = v;
      sum += v;
    }
    return { name, count, min: count ? min : null, max: count ? max : null, mean: count ? sum / count : null };
  };
  const before = stats(column);
  for (let i = 0; i < column.length; i++) {
    if (Number.isFinite(column[i])) column[i] = applyTransformValue(t, column[i]);
  }
  return { before, after: stats(column) };
}

// ── Axis ticks (display) ──────────────────────────────────────────────────

/** FlowJo-style tick label for a data value: 0, 10, 100, 1k, 10k, … */
export function formatFlowTick(value: number): string {
  if (value === 0) return "0";
  if (value >= 1000 && value % 1000 === 0) return `${value / 1000}k`;
  return String(value);
}

/** The standard axis ticks for a transform: the data values 0, 10, 100,
 *  … up to the top of scale T, positioned at their forward-transformed
 *  display values and labelled with the data values. Display only — the
 *  data transform is separate (see the header note). */
export function flowAxisTicks(t: ResolvedFlowTransform): { tickvals: number[]; ticktext: string[] } {
  const dataTicks: number[] = [0];
  for (let v = 10; v < t.T; v *= 10) dataTicks.push(v);
  dataTicks.push(t.T);
  return {
    tickvals: dataTicks.map((v) => applyTransformValue(t, v)),
    ticktext: dataTicks.map(formatFlowTick),
  };
}

// ── Rust command client ───────────────────────────────────────────────────

/** What the `flow_apply_transform` command returns (camelCase wire
 *  format — see the `rename_all = "camelCase"` on the Rust structs). */
export interface FlowTransformResult {
  sampleId: string;
  parameter: string;
  kind: FlowTransformKind;
  eventCount: number;
  before: FlowParamStats;
  after: FlowParamStats;
}

/** Apply a transform to one parameter of a loaded sample, in the Rust
 *  event store, via the Tauri command. The `@tauri-apps/api` import is
 *  dynamic so this module also loads in node (tests) and in plain web
 *  dev, where the command does not exist. Sends the RESOLVED parameters
 *  (canonical, validated) — the Rust side resolves again and validates. */
export async function applyFlowTransform(
  sampleId: string,
  parameter: string,
  transform: FlowTransformRef,
): Promise<FlowTransformResult> {
  const resolved = transformFromRef(transform);
  // Sweep 131: the Rust command does not read boundMin/boundMax, so a
  // bounded definition sent there would evaluate UNBOUNDED silently —
  // refuse it here instead of dropping the clamp. (The TS evaluator
  // clamps; a bounded transform must stay on that path until the Rust
  // command learns the bounds.)
  if (resolved.boundMin !== undefined || resolved.boundMax !== undefined) {
    throw new Error(
      `Transform on "${parameter}" carries output bounds (boundMin=${resolved.boundMin ?? "−∞"}, boundMax=${resolved.boundMax ?? "+∞"}) the Rust event store does not apply — refused rather than evaluated unbounded.`,
    );
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<FlowTransformResult>("flow_apply_transform", {
    sampleId: sampleId,
    parameter,
    kind: resolved.kind,
    params: {
      T: resolved.T,
      W: resolved.W,
      M: resolved.M,
      A: resolved.A,
      base: resolved.base,
      floor: resolved.floor,
      // Sweep 131: the convention must ride along — without it the Rust
      // side resolved every ref as current, so a legacy (unmarked,
      // pre-reflection) transform transformed its column in the
      // reflected space its saved gate bounds were never written in.
      convention: resolved.convention,
    },
  });
}
