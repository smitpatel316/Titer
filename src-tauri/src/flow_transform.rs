// FlowJo track, seq 448 (F2b): the real display transforms (Rust side).
//
// The same math as `src/flow/transforms.ts` — the two implementations are
// differential-tested against the same golden fixture
// (`tests/testdata/flow/transform-goldens.json`, generated from the
// published definitions by `~/workspace/.helix-flowjo/eval/make_transform_goldens.py`),
// so a drift in either shows up in the flow-f2b pin. Sources, and the
// FlowJo-biex note, live in the TS header; the short version: GatingML
// 2.0 logicle + Hyperlog (Parks et al. 2006), the Stanford arcsinh
// identity, the normalized GatingML log form, linear — never decompiled
// FlowJo code, and never the flow-fcs crate's biexponential (F0 proved
// it is arcsinh with the width ignored).
//
// The `flow_apply_transform` command transforms one parameter's column in
// the Rust event store: over the base column (compensated when active,
// else raw) into a display-layer copy — the raw columns are never
// mutated (#117). The sample node records the transform (the MCP
// executor), and the viewer plots transformed copies with axis ticks
// (display) — neither rewrites the store's raw columns.

use crate::flow_store::{FlowParamStats, FlowStore};
use serde::Serialize;

/// The transform kinds, as the wire spells them.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TransformKind {
    Log,
    Logicle,
    Arcsinh,
    Hyperlog,
    Linear,
}

impl TransformKind {
    pub fn from_str(s: &str) -> Option<Self> {
        match s {
            "log" => Some(Self::Log),
            "logicle" => Some(Self::Logicle),
            "arcsinh" => Some(Self::Arcsinh),
            "hyperlog" => Some(Self::Hyperlog),
            "linear" => Some(Self::Linear),
            _ => None,
        }
    }

    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Log => "log",
            Self::Logicle => "logicle",
            Self::Arcsinh => "arcsinh",
            Self::Hyperlog => "hyperlog",
            Self::Linear => "linear",
        }
    }
}

/// A transform with every number filled in and validated.
#[derive(Debug, Clone, Copy)]
pub struct ResolvedTransform {
    pub kind: TransformKind,
    pub t: f64,
    pub w: f64,
    pub m: f64,
    pub a: f64,
    pub base: f64,
    pub floor: f64,
    /// Gate-coordinate convention: 1 legacy (unreflected tail, the
    /// pre-seq-710 form persisted gate bounds were saved under),
    /// 2 current (reflected). Mirrors the TS side: this resolver
    /// serves persisted refs (`transformFromRef`), so an absent
    /// convention resolves legacy; fresh transforms are stamped 2
    /// by their creators before they reach here.
    pub convention: u8,
}

const LN10: f64 = std::f64::consts::LN_10;

/// The FlowJo/flowCore default display: T=262144, M=4.5, W=0.5, A=0.
const DEFAULT_T: f64 = 262144.0;
const DEFAULT_W: f64 = 0.5;
const DEFAULT_M: f64 = 4.5;
const DEFAULT_A: f64 = 0.0;
const DEFAULT_BASE: f64 = 10.0;
const DEFAULT_FLOOR: f64 = 0.0;

fn param_number(params: &serde_json::Value, name: &str) -> Result<Option<f64>, String> {
    match params.get(name) {
        None | Some(serde_json::Value::Null) => Ok(None),
        Some(v) => v
            .as_f64()
            .filter(|n| n.is_finite())
            .map(Some)
            .ok_or_else(|| {
                format!("Transform parameter “{name}” must be a finite number.")
            }),
    }
}

/// Fill a kind's defaults and validate the GatingML ranges. Mirrors the
/// TS `resolveTransform` exactly (same defaults, same messages).
pub fn resolve_transform(kind: &str, params: &serde_json::Value) -> Result<ResolvedTransform, String> {
    let kind = TransformKind::from_str(kind)
        .ok_or_else(|| format!("Unknown transform kind “{kind}” — log, logicle, arcsinh, hyperlog or linear."))?;
    let t = param_number(params, "T")?.unwrap_or(DEFAULT_T);
    let m = param_number(params, "M")?.unwrap_or(DEFAULT_M);
    let a = param_number(params, "A")?.unwrap_or(DEFAULT_A);
    let w = param_number(params, "W")?.unwrap_or(DEFAULT_W);
    let base = param_number(params, "base")?.unwrap_or(DEFAULT_BASE);
    let floor = param_number(params, "floor")?.unwrap_or(DEFAULT_FLOOR);
    let convention = match param_number(params, "convention")? {
        None => 1,
        Some(1.0) => 1,
        Some(2.0) => 2,
        Some(c) => {
            return Err(format!(
                "Transform parameter “convention” must be 1 (legacy) or 2 (current) (got {c})."
            ))
        }
    };
    if t <= 0.0 {
        return Err(format!("Transform parameter “T” must be positive (got {t})."));
    }
    if m <= 0.0 {
        return Err(format!("Transform parameter “M” must be positive (got {m})."));
    }
    if kind == TransformKind::Logicle || kind == TransformKind::Hyperlog {
        // GatingML 2.0: W ≤ M/2 and A ∈ [−W, M−2W]; Hyperlog additionally
        // needs W > 0 (its ca divides by w = W/(M+A)).
        if kind == TransformKind::Hyperlog && w <= 0.0 {
            return Err(format!("Hyperlog needs W > 0 (got {w}) — ca divides by W/(M+A)."));
        }
        if !(0.0..=m / 2.0).contains(&w) {
            return Err(format!(
                "Transform parameter “W” must lie in [0, M/2] = [0, {}] (got {w}).",
                m / 2.0
            ));
        }
        if a < -w || a > m - 2.0 * w {
            return Err(format!(
                "Transform parameter “A” must lie in [−W, M−2W] = [{}, {}] (got {a}).",
                -w,
                m - 2.0 * w
            ));
        }
        // Bug 127, same class as the arcsinh guard below: both
        // coefficient solves exponentiate b = (M+A)·ln10 (exp(b),
        // exp(b·x0), exp(b·x1) with x0, x1 ≤ 1), so past ~700 those
        // overflow to Infinity, `a` collapses to 0 and every event
        // maps to one constant display value whose inverse is 0.
        if (m + a) * LN10 > 700.0 {
            return Err(format!(
                "Transform parameters “M + A” must keep (M+A)·ln10 at or below 700 for {} (exp overflow in the coefficient solve; got M={m}, A={a}).",
                kind.as_str()
            ));
        }
        if kind == TransformKind::Hyperlog {
            // Sweep 132 (TS mirror): a tiny positive W passes every
            // range check above, but ca = exp(b·x0)/w overflows
            // (W ≲ 1e-308 at the defaults) and fa/a collapse to NaN —
            // every event maps to NaN. Finite-check the solved
            // coefficients (a must also stay positive) and refuse.
            let coeffs = hyperlog_coeffs(t, w, m, a);
            if coeffs.a <= 0.0 || coeffs.a.is_nan()
                || !coeffs.a.is_finite()
                || !coeffs.b.is_finite()
                || !coeffs.c.is_finite()
                || !coeffs.f.is_finite()
                || !coeffs.x1.is_finite()
            {
                return Err(format!(
                    "Hyperlog parameters collapse in the coefficient solve (got T={t}, W={w}, M={m}, A={a}) — W is too small for ca = exp(b·x0)/(W/(M+A)) to stay finite."
                ));
            }
        }
        // Plane16b-C seed 2: the solved coefficient `a` is
        // proportional to T (a = T/denominator), so a
        // subnormal-tiny T underflows it to exactly 0 and every
        // event maps to one constant display value; a tiny W
        // overflows `ca` and `a` comes out NaN. Refuse both by
        // name (mirrors the TS guard). The T≥1e-200
        // solver-tolerance class is open PR #262's BUG16-C3.
        //
        // Sweep 133 (TS mirror): checking `a` alone is not enough
        // for logicle — at T=1e308, W=0.35, M=0.7, A=0 the solved
        // `a` stays finite (≈1.8e307) but `c = ca·a` overflows to
        // Infinity and B(y) collapses to a constant map. Finite-
        // check every solved logicle coefficient (`a` must also
        // stay positive, per the seed-2 note above).
        if kind == TransformKind::Logicle {
            let coeffs = logicle_coeffs(t, w, m, a);
            if coeffs.a <= 0.0
                || !coeffs.a.is_finite()
                || !coeffs.b.is_finite()
                || !coeffs.c.is_finite()
                || !coeffs.d.is_finite()
                || !coeffs.f.is_finite()
                || !coeffs.x1.is_finite()
            {
                return Err(format!(
                    "Transform parameters “T”, “W”, “M” and “A” must keep every solved logicle coefficient positive/finite (got T={t}, W={w}, M={m}, A={a}) — a tiny T underflows coefficient “a” to 0 and a huge T overflows coefficient “c” to Infinity, and every event would map to a constant display value."
                ));
            }
        } else {
            let solved_a = hyperlog_coeffs(t, w, m, a).a;
            if !solved_a.is_finite() || solved_a <= 0.0 {
                return Err(format!(
                    "Transform parameters “T”, “W”, “M” and “A” must keep the solved {} coefficient “a” positive and finite (got T={t}, W={w}, M={m}, A={a}) — a tiny T underflows it to 0 and a tiny W overflows the solve, and every event would map to a constant display value.",
                    kind.as_str()
                ));
            }
        }
    }
    // Bug16-C2: T + A itself can overflow to Infinity (T=A=1e308),
    // mapping every event to ~0 — reject a non-finite sum by name.
    if kind == TransformKind::Linear && (t + a <= 0.0 || !(t + a).is_finite()) {
        return Err(format!(
            "Transform parameters “T + A” must be finite and positive for linear (got T={t}, A={a})."
        ));
    }
    if kind == TransformKind::Log && base <= 1.0 {
        return Err(format!("Transform parameter “base” must be above 1 (got {base})."));
    }
    if kind == TransformKind::Log {
        // Plane16b-C seed 1: past M·ln(base) ≈ 700 the display
        // step per decade (1/M) vanishes under f64 resolution
        // near 1 — at M=1e308 every positive event maps to
        // display exactly 1 and inverts to T. Same 700 bound
        // the sibling kinds carry.
        if m * base.ln() > 700.0 {
            return Err(format!(
                "Transform parameters “M” and “base” must keep M·ln(base) at or below 700 for log (display collapse in the forward map and pow overflow in the inverse; got M={m}, base={base})."
            ));
        }
        // The pile-up threshold T·base^(M·(floor−1)) reaches T
        // itself at floor=1: every event piles at the floor
        // and inverts to 0 — a constant map.
        if floor >= 1.0 {
            return Err(format!(
                "Transform parameter “floor” must be below 1 for log (got {floor}) — at or past the top of scale every event piles at the floor and the map is constant."
            ));
        }
    }
    if kind == TransformKind::Arcsinh {
        // Bug 127: the Stanford identity divides by (M + A)·ln10 and
        // takes sinh(M·ln10). A = −M divides by zero (NaN/±Infinity for
        // every event), A < −M flips the axis backward, and M·ln10 /
        // (M+A)·ln10 past ~700 overflows sinh/exp to Infinity.
        if m + a <= 0.0 {
            return Err(format!(
                "Transform parameters “M + A” must be positive for arcsinh (got M={m}, A={a})."
            ));
        }
        if m * LN10 > 700.0 || (m + a) * LN10 > 700.0 {
            return Err(format!(
                "Transform parameters “M” and “M + A” must keep M·ln10 and (M+A)·ln10 at or below 700 for arcsinh (sinh/exp overflow; got M={m}, A={a})."
            ));
        }
    }
    Ok(ResolvedTransform { kind, t, w, m, a, base, floor, convention })
}

// ── Logicle (GatingML 2.0) ────────────────────────────────────────────────

#[derive(Debug, Clone, Copy)]
struct LogicleCoeffs {
    a: f64,
    b: f64,
    c: f64,
    d: f64,
    f: f64,
    /// Display value of data zero, (A+W)/(M+A) — the reflection point.
    x1: f64,
}

/// d solves 2·(ln d − ln b) + w·(d+b) = 0; d ∈ (0, b] for w > 0, d = b
/// at w = 0. Bisection, mirroring the Python reference exactly.
fn solve_logicle_d(b: f64, w: f64) -> f64 {
    if w <= 0.0 {
        return b;
    }
    let f = |d: f64| 2.0 * (d.ln() - b.ln()) + w * (d + b);
    let mut lo = 1e-12f64;
    let mut hi = b;
    for _ in 0..200 {
        let mid = (lo + hi) / 2.0;
        if (f(lo) < 0.0) == (f(mid) < 0.0) {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    (lo + hi) / 2.0
}

fn logicle_coeffs(t: f64, w_in: f64, m: f64, a_in: f64) -> LogicleCoeffs {
    let w = w_in / (m + a_in);
    let x2 = a_in / (m + a_in);
    let x1 = x2 + w;
    let x0 = x2 + 2.0 * w;
    let b = (m + a_in) * LN10;
    let d = solve_logicle_d(b, w);
    let ca = (x0 * (b + d)).exp();
    let fa = (b * x1).exp() - ca / (d * x1).exp();
    let a = t / ((b).exp() - fa - ca / (d).exp());
    let c = ca * a;
    let f = fa * a;
    LogicleCoeffs { a, b, c, d, f, x1 }
}

fn logicle_b(y: f64, p: &LogicleCoeffs) -> f64 {
    p.a * (p.b * y).exp() - p.c * (-p.d * y).exp() - p.f
}

fn logicle_db(y: f64, p: &LogicleCoeffs) -> f64 {
    p.a * p.b * (p.b * y).exp() + p.c * p.d * (-p.d * y).exp()
}

// ── Hyperlog (GatingML 2.0, flowCore) ─────────────────────────────────────

#[derive(Debug, Clone, Copy)]
struct HyperlogCoeffs {
    a: f64,
    b: f64,
    c: f64,
    f: f64,
    /// Display value of data zero, (A+W)/(M+A) — the reflection point.
    x1: f64,
}

fn hyperlog_coeffs(t: f64, w_in: f64, m: f64, a_in: f64) -> HyperlogCoeffs {
    let w = w_in / (m + a_in);
    let x2 = a_in / (m + a_in);
    let x1 = x2 + w;
    let x0 = x2 + 2.0 * w;
    let b = (m + a_in) * LN10;
    let e0 = (b * x0).exp();
    let ca = e0 / w;
    let fa = (b * x1).exp() + ca * x1;
    let a = t / ((b).exp() + ca - fa);
    let c = ca * a;
    let f = fa * a;
    HyperlogCoeffs { a, b, c, f, x1 }
}

fn hyperlog_eh(y: f64, p: &HyperlogCoeffs) -> f64 {
    p.a * (p.b * y).exp() + p.c * y - p.f
}

fn hyperlog_deh(y: f64, p: &HyperlogCoeffs) -> f64 {
    p.a * p.b * (p.b * y).exp() + p.c
}

// ── Root finding (logicle + Hyperlog share it) ────────────────────────────

/// Bracketed Newton on a strictly increasing F with F' > 0: Newton while
/// it stays inside the bracket, bisection otherwise. The bracket is the
/// display range [−2, 2], exactly as the Python reference holds it — an
/// x outside F([−2, 2]) is off the bottom/top of the display and clamps
/// to the edge (FlowJo piles such events at the axis, it does not extend
/// it). No bracket expansion: expanding finds a "true" root the reference
/// (and the display) never shows. Mirrors the TS `solveMonotonic` exactly.
fn solve_monotonic(forward: &dyn Fn(f64) -> f64, derivative: &dyn Fn(f64) -> f64, x: f64) -> f64 {
    // Bug 127: a non-finite x must come back NaN. Without this, NaN
    // fails both |f| <= tol and f < 0, collapsing hi down to -2, and
    // ±Infinity makes tol infinite so iteration 0 returns 0 — bogus
    // finite plot coordinates for events that carry no value.
    if !x.is_finite() {
        return f64::NAN;
    }
    let mut lo = -2.0f64;
    let mut hi = 2.0f64;
    // Bug16-C3 (mirrors TS): relative tolerance, floored only against
    // underflow — an absolute floor accepted y=0 at iteration 0 for
    // every small x when the data range sat far below 1 (T=1e-200).
    let tol = 1e-12 * x.abs().max(1e-300);
    let mut y = 0.0f64;
    for _ in 0..100 {
        let f = forward(y) - x;
        if f.abs() <= tol {
            return y;
        }
        if f < 0.0 {
            lo = y;
        } else {
            hi = y;
        }
        let slope = derivative(y);
        let newton = if slope > 0.0 && slope.is_finite() { y - f / slope } else { f64::NAN };
        y = if newton.is_finite() && newton > lo && newton < hi {
            newton
        } else {
            (lo + hi) / 2.0
        };
        if hi - lo < 1e-15 {
            return (lo + hi) / 2.0;
        }
    }
    y
}

// ── Forward / inverse ─────────────────────────────────────────────────────

// Sweep 133 (TS mirror): arcsinh multiply-before-divide overflow.
// The Stanford identity evaluated naively overflows long before the
// true result does — at T=1e308, apply(T) formed x·sinh(M·ln10) =
// Infinity (true display 1) and invert(1) likewise; at M=300,
// invert(1.1) formed sinh(760…) = Infinity (true ≈2.62e35).
// Evaluate in the log domain whenever the direct form
// over/underflows: log(sinh(s)) for s ≥ 0 stays finite for every s
// the resolve guard admits (and far past it), and asinh(z) for
// large z is ln(2z).
fn log_sinh(s: f64) -> f64 {
    if s > 20.0 {
        s - std::f64::consts::LN_2 + (-(-2.0 * s).exp()).ln_1p()
    } else {
        s.sinh().ln()
    }
}

// Sweep 136 (TS mirror): log(sinh(s)) when s itself must not be
// formed — s is a subnormal product (M·ln10 at M = 5e-324 rounds
// 2.302 quanta to 2, a 13% error; (M+A)·ln10·delta likewise) but
// log|s| is known exactly from the factors' logs.
fn log_sinh_from_log_abs(log_abs: f64) -> f64 {
    if log_abs <= -20.0 {
        log_abs
    } else {
        log_sinh(log_abs.exp())
    }
}

// log(sinh(M·ln10)) without forming the subnormal product M·ln10.
fn log_sinh_m_ln10(m: f64) -> f64 {
    if m * LN10 < f64::MIN_POSITIVE {
        log_sinh_from_log_abs(m.ln() + LN10.ln())
    } else {
        log_sinh(m * LN10)
    }
}

fn asinh_from_log_abs(log_abs: f64) -> f64 {
    if log_abs > 20.0 {
        log_abs + std::f64::consts::LN_2
    } else {
        log_abs.exp().asinh()
    }
}

/// One data value → display units.
pub fn transform_value(t: &ResolvedTransform, x: f64) -> f64 {
    match t.kind {
        TransformKind::Linear => (x + t.a) / (t.t + t.a),
        TransformKind::Log => {
            if x <= 0.0 {
                t.floor
            } else {
                // Bug 127: positive values below the pile-up threshold
                // T·base^{M·(floor−1)} pile at the floor too — otherwise
                // f(0) = floor > f(small positive), the map is
                // non-monotonic and contradicts the inverse (y <= floor
                // -> 0).
                (1.0 + (x.ln() / t.base.ln() - t.t.ln() / t.base.ln()) / t.m).max(t.floor)
            }
        }
        TransformKind::Arcsinh => {
            // Divide before multiplying, and fall back to the log
            // domain when even that over/underflows (x/T itself can
            // overflow for a tiny T, or underflow to 0 against a
            // huge sinh factor). Sweep 134: a subnormal arg counts
            // as underflow (TS mirror). Sweep 135: so does a
            // subnormal x/T intermediate whose arg is normal again
            // after the huge sinh factor (TS mirror).
            let ratio = x / t.t;
            let sinh_m = (t.m * LN10).sinh();
            let arg = ratio * sinh_m;
            // Sweep 136 (TS mirror): a subnormal sinh(M·ln10) factor
            // quantises arg by 13% when A >> M stops it cancelling
            // against the divisor — log domain.
            let log_abs_arg = x.abs().ln() - t.t.ln() + log_sinh_m_ln10(t.m);
            let asinh_arg = if arg.is_finite()
                && (arg.abs() >= f64::MIN_POSITIVE || x == 0.0)
                && (ratio == 0.0 || ratio.abs() >= f64::MIN_POSITIVE)
                && (sinh_m.abs() >= f64::MIN_POSITIVE || x == 0.0)
            {
                arg.asinh()
            } else {
                x.signum() * asinh_from_log_abs(log_abs_arg)
            };
            // Sweep 136 (TS mirror): the divisor (M+A)·ln10 can
            // itself be subnormal — divide in the log domain.
            // Sweep 137 (TS mirror): asinh_arg itself can be
            // subnormal (or underflow to 0) while the quotient is
            // O(1) — T=1, M=5e-324, A=0, x=1 gave 0.869 for a true
            // display of 1 — so log|asinh_arg| comes from
            // log_abs_arg (asinh(z) ≈ z for |z| ≤ e^-20), never
            // from the quantised asinh_arg value.
            let denom = (t.m + t.a) * LN10;
            let log_abs_asinh = if log_abs_arg <= -20.0 {
                log_abs_arg
            } else {
                asinh_from_log_abs(log_abs_arg).abs().ln()
            };
            let quotient = if x != 0.0
                && ((denom > 0.0 && denom < f64::MIN_POSITIVE)
                    || asinh_arg.abs() < f64::MIN_POSITIVE)
            {
                x.signum() * (log_abs_asinh - (t.m + t.a).ln() - LN10.ln()).exp()
            } else {
                asinh_arg / denom
            };
            quotient + t.a / (t.m + t.a)
        }
        TransformKind::Logicle => {
            let p = logicle_coeffs(t.t, t.w, t.m, t.a);
            // Seq 710: reflect below zero about x1 — the unreflected
            // biexponential tail put x=-21934.89 at -0.8440 where
            // FlowKit/FlowUtils (real 8-color ICS) give -0.2987. A
            // legacy-convention transform keeps the unreflected tail.
            if x < 0.0 && t.convention != 1 {
                2.0 * p.x1 - solve_monotonic(&|y| logicle_b(y, &p), &|y| logicle_db(y, &p), -x)
            } else {
                solve_monotonic(&|y| logicle_b(y, &p), &|y| logicle_db(y, &p), x)
            }
        }
        TransformKind::Hyperlog => {
            let p = hyperlog_coeffs(t.t, t.w, t.m, t.a);
            if x < 0.0 && t.convention != 1 {
                2.0 * p.x1 - solve_monotonic(&|y| hyperlog_eh(y, &p), &|y| hyperlog_deh(y, &p), -x)
            } else {
                solve_monotonic(&|y| hyperlog_eh(y, &p), &|y| hyperlog_deh(y, &p), x)
            }
        }
    }
}

/// One display value → data units (the exact inverse, except log
/// at/below the floor — see the TS `invertTransformValue`). Mirrors
/// the TS inverse, including the sweep-133 arcsinh log-domain form;
/// no Rust consumer calls it yet (gating/export still invert on the
/// TS side), so it is pinned by the unit tests below.
#[allow(dead_code)]
pub fn invert_transform_value(t: &ResolvedTransform, y: f64) -> f64 {
    match t.kind {
        TransformKind::Linear => y * (t.t + t.a) - t.a,
        TransformKind::Log => {
            if y <= t.floor {
                0.0
            } else {
                t.t * t.base.powf(t.m * (y - 1.0))
            }
        }
        TransformKind::Arcsinh => {
            let delta = y - t.a / (t.m + t.a);
            if delta == 0.0 {
                return 0.0;
            }
            let denom = (t.m + t.a) * LN10;
            let p = denom * delta;
            // Ratio before scaling by T, log domain when the ratio
            // itself over/underflows (sinh(p) past ~710, or a ratio
            // underflowing to 0 that a huge T would have brought
            // back into range). Sweep 134: a subnormal ratio counts
            // as underflow — at T=1e308 it rounded to one quantum
            // and the direct form was 52% too large (TS mirror).
            let sinh_p = p.sinh();
            let sinh_m = (t.m * LN10).sinh();
            let ratio = sinh_p / sinh_m;
            let direct = t.t * ratio;
            // Sweep 135: a subnormal sinh(p) numerator takes the
            // log domain too (TS mirror). Sweep 136: so do a
            // subnormal p itself (quantised before log_sinh sees
            // it), a subnormal sinh(M·ln10) denominator, and a
            // subnormal (M+A)·ln10 factor in p (TS mirror).
            if direct.is_finite()
                && ratio.abs() >= f64::MIN_POSITIVE
                && sinh_p.abs() >= f64::MIN_POSITIVE
                && sinh_m.abs() >= f64::MIN_POSITIVE
                && p.abs() >= f64::MIN_POSITIVE
                && denom.abs() >= f64::MIN_POSITIVE
            {
                direct
            } else {
                let log_sinh_p = if p.abs() < f64::MIN_POSITIVE || denom.abs() < f64::MIN_POSITIVE {
                    log_sinh_from_log_abs(delta.abs().ln() + (t.m + t.a).ln() + LN10.ln())
                } else {
                    log_sinh(p.abs())
                };
                let log_abs = t.t.ln() + log_sinh_p - log_sinh_m_ln10(t.m);
                delta.signum() * log_abs.exp()
            }
        }
        TransformKind::Logicle => {
            let p = logicle_coeffs(t.t, t.w, t.m, t.a);
            // Legacy convention: the unreflected inverse evaluates
            // B(y) directly below x1.
            if y < p.x1 && t.convention != 1 {
                -logicle_b(2.0 * p.x1 - y, &p)
            } else {
                logicle_b(y, &p)
            }
        }
        TransformKind::Hyperlog => {
            let p = hyperlog_coeffs(t.t, t.w, t.m, t.a);
            if y < p.x1 && t.convention != 1 {
                -hyperlog_eh(2.0 * p.x1 - y, &p)
            } else {
                hyperlog_eh(y, &p)
            }
        }
    }
}

// ── Tauri command ─────────────────────────────────────────────────────────

/// What the `flow_apply_transform` command returns (camelCase wire
/// format — the TS `FlowTransformResult` mirrors this).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FlowTransformResult {
    pub sample_id: String,
    pub parameter: String,
    pub kind: String,
    pub event_count: usize,
    pub before: FlowParamStats,
    pub after: FlowParamStats,
}

/// Apply a transform to one parameter of a loaded sample, in the Rust
/// event store. Resolves + validates the parameters first (nothing is
/// applied when they are wrong); the store refuses an unknown sample /
/// parameter. The transform runs over the base column (compensated when
/// active, else raw) into a display-layer copy — raw is never mutated
/// (#117) — and the caller records the transform on the sample node.
#[tauri::command]
pub fn flow_apply_transform(
    state: tauri::State<'_, FlowStore>,
    sample_id: String,
    parameter: String,
    kind: String,
    params: serde_json::Value,
) -> Result<FlowTransformResult, String> {
    let resolved = resolve_transform(&kind, &params)?;
    let spec = resolved;
    let stored = crate::flow_store::StoredTransform {
        param: parameter.clone(),
        kind: spec.kind.as_str().to_string(),
        t: spec.t,
        w: spec.w,
        m: spec.m,
        a: spec.a,
        base: spec.base,
        floor: spec.floor,
        convention: spec.convention,
    };
    let (event_count, before, after) = state.apply_transform(&sample_id, &parameter, &stored)?;
    Ok(FlowTransformResult {
        sample_id,
        parameter,
        kind: spec.kind.as_str().to_string(),
        event_count,
        before,
        after,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn golden() -> serde_json::Value {
        let text = include_str!("../../tests/testdata/flow/transform-goldens.json");
        serde_json::from_str(text).expect("golden fixture parses")
    }

    fn resolve(kind: &str, set: &serde_json::Value) -> ResolvedTransform {
        // The goldens are the current (reflected) convention.
        let params = serde_json::json!({
            "T": set["T"], "W": set["W"], "M": set["M"], "A": set["A"], "convention": 2,
        });
        resolve_transform(kind, &params).expect("golden params resolve")
    }

    #[test]
    fn differential_vs_golden_fixture() {
        // The Rust math against the same Python reference the TS side
        // pins: root-found kinds (logicle, Hyperlog) at 1e-9, closed
        // forms at 1e-12. A failure here is this implementation's, not
        // the reference's — the Python bisection is exact to ~1e-60.
        let g = golden();
        let sets = g["param_sets"].as_object().expect("param_sets");
        let mut xs: Vec<f64> = g["x_grid"].as_array().expect("x_grid").iter().map(|v| v.as_f64().unwrap()).collect();
        xs.extend(g["x_sweep"].as_array().expect("x_sweep").iter().map(|v| v.as_f64().unwrap()));
        for (kind, by_set) in g["values"].as_object().expect("values") {
            let tol = if kind == "logicle" || kind == "hyperlog" { 1e-9 } else { 1e-12 };
            for (set_name, want) in by_set.as_object().expect("by set") {
                let t = resolve(kind, &sets[set_name]);
                let want = want.as_array().expect("series");
                assert_eq!(want.len(), xs.len(), "{kind}/{set_name} series length");
                let mut worst = 0.0f64;
                for (i, x) in xs.iter().enumerate() {
                    let got = transform_value(&t, *x);
                    let d = (got - want[i].as_f64().unwrap()).abs();
                    worst = worst.max(d);
                    assert!(d <= tol, "{kind}/{set_name} at x={x}: got {got}, want {} (diff {d})", want[i]);
                }
                assert!(worst <= tol, "{kind}/{set_name} worst diff {worst}");
            }
        }
    }

    #[test]
    fn w0_identity_and_logicle_zero() {
        // logicle at W=0 IS arcsinh (F0: 5.6e-17), and logicle(0) is
        // exactly x1 = (A+W)/(M+A) (B(x1) = 0 by construction).
        let g = golden();
        let mut xs: Vec<f64> = g["x_grid"].as_array().expect("x_grid").iter().map(|v| v.as_f64().unwrap()).collect();
        xs.extend(g["x_sweep"].as_array().expect("x_sweep").iter().map(|v| v.as_f64().unwrap()));
        let arc = resolve_transform("arcsinh", &serde_json::json!({ "T": 262144, "M": 4.5, "A": 0 })).unwrap();
        let log0 = resolve_transform("logicle", &serde_json::json!({ "T": 262144, "W": 0, "M": 4.5, "A": 0 })).unwrap();
        let worst = xs
            .iter()
            .map(|x| (transform_value(&log0, *x) - transform_value(&arc, *x)).abs())
            .fold(0.0f64, f64::max);
        assert!(worst <= 1e-12, "logicle W=0 vs arcsinh worst diff {worst}");
        let log_default =
            resolve_transform("logicle", &serde_json::json!({ "T": 262144, "W": 0.5, "M": 4.5, "A": 0 })).unwrap();
        assert!((transform_value(&log_default, 0.0) - 0.5 / 4.5).abs() < 1e-9, "logicle(0) must be x1");
        // Every kind maps T -> 1.
        for kind in ["log", "logicle", "arcsinh", "hyperlog", "linear"] {
            let t = resolve_transform(kind, &serde_json::json!({ "T": 262144, "W": 0.5, "M": 4.5, "A": 0 })).unwrap();
            assert!((transform_value(&t, 262144.0) - 1.0).abs() < 1e-9, "{kind} must map T -> 1");
        }
    }

    #[test]
    fn seq710_negative_tail_reflects_about_x1() {
        // FlowKit 1.3.2 / FlowUtils on the real 8-color ICS workspace
        // (T=262144, W=1, M=4.418539922, A=0): x=-21934.89 -> -0.2987497,
        // x=-1000 -> 0.06211857. Pre-fix (unreflected root): -0.8440 and
        // 0.05188. Hyperlog default: x=-20000 -> -0.52748445 (FlowKit).
        let t = resolve_transform(
            "logicle",
            &serde_json::json!({ "T": 262144, "W": 1, "M": 4.418539922, "A": 0, "convention": 2 }),
        )
        .unwrap();
        assert!((transform_value(&t, -21934.89) - -0.2987496988783244).abs() < 1e-12);
        assert!((transform_value(&t, -1000.0) - 0.06211856987570635).abs() < 1e-12);
        let h = resolve_transform(
            "hyperlog",
            &serde_json::json!({ "T": 262144, "W": 0.5, "M": 4.5, "A": 0, "convention": 2 }),
        )
        .unwrap();
        assert!((transform_value(&h, -20000.0) - -0.5274844547673763).abs() < 1e-12);
        // Legacy convention (absent = persisted pre-versioning refs):
        // the unreflected tail the seq-710 values replaced.
        let legacy = resolve_transform(
            "logicle",
            &serde_json::json!({ "T": 262144, "W": 1, "M": 4.418539922, "A": 0 }),
        )
        .unwrap();
        assert_eq!(legacy.convention, 1);
        assert!((transform_value(&legacy, -21934.89) - -0.8440).abs() < 1e-3);
    }

    #[test]
    fn bug127_non_finite_inputs_are_nan() {
        // Pre-fix: solve_monotonic mapped NaN -> -2 and ±Infinity -> 0
        // (bogus finite plot coordinates for events with no value).
        for kind in ["logicle", "hyperlog"] {
            let t = resolve_transform(kind, &serde_json::json!({ "T": 262144, "W": 0.5, "M": 4.5, "A": 0 })).unwrap();
            assert!(transform_value(&t, f64::NAN).is_nan(), "{kind}(NaN) must be NaN");
            assert!(transform_value(&t, f64::INFINITY).is_nan(), "{kind}(+Inf) must be NaN");
            assert!(transform_value(&t, f64::NEG_INFINITY).is_nan(), "{kind}(-Inf) must be NaN");
        }
    }

    #[test]
    fn bug127_arcsinh_rejects_nonpositive_m_plus_a() {
        // A = -M divides by (M + A)·ln10 == 0; A < -M flips the axis;
        // M·ln10 past ~700 overflows sinh to Infinity.
        assert!(resolve_transform("arcsinh", &serde_json::json!({ "T": 262144, "M": 4.5, "A": -4.5 })).is_err());
        assert!(resolve_transform("arcsinh", &serde_json::json!({ "T": 262144, "M": 4.5, "A": -5 })).is_err());
        assert!(resolve_transform("arcsinh", &serde_json::json!({ "T": 262144, "M": 400, "A": 0 })).is_err());
        let t = resolve_transform("arcsinh", &serde_json::json!({ "T": 262144, "M": 4.5, "A": 0 })).unwrap();
        assert!((transform_value(&t, 262144.0) - 1.0).abs() < 1e-9, "a valid arcsinh must still map T -> 1");
        let t = resolve_transform("arcsinh", &serde_json::json!({ "T": 262144, "M": 4.5, "A": -1 })).unwrap();
        assert!(transform_value(&t, 1000.0).is_finite(), "arcsinh with -M < A < 0 must still evaluate");
    }

    #[test]
    fn bug15c_logicle_hyperlog_reject_exp_overflow() {
        // (M+A)·ln10 past ~700 overflows exp(b) in the coefficient
        // solves: `a` collapses to 0 and every event maps to one
        // constant display value with inverse 0 (measured on the TS
        // mirror at M=400: 1, 100 and 262144 all -> 0.7706 -> 0).
        assert!(resolve_transform("logicle", &serde_json::json!({ "T": 262144, "M": 400 })).is_err());
        assert!(resolve_transform("hyperlog", &serde_json::json!({ "T": 262144, "M": 400 })).is_err());
        assert!(resolve_transform(
            "logicle",
            &serde_json::json!({ "T": 262144, "M": 400, "W": 200, "A": 0 })
        )
        .is_err());
        // Large but finite-exp parameters still resolve and evaluate.
        let t = resolve_transform("logicle", &serde_json::json!({ "T": 262144, "M": 300 })).unwrap();
        assert!((transform_value(&t, 262144.0) - 1.0).abs() < 1e-9, "logicle M=300 must still map T -> 1");
        let t = resolve_transform("hyperlog", &serde_json::json!({ "T": 262144, "M": 300 })).unwrap();
        assert!((transform_value(&t, 262144.0) - 1.0).abs() < 1e-9, "hyperlog M=300 must still map T -> 1");
    }

    #[test]
    fn sweep132_hyperlog_tiny_w_rejected() {
        // W=1e-320 passes W > 0 / W ≤ M/2 / the (M+A)·ln10 guard, but
        // ca = exp(b·x0)/w overflows and every event maps to NaN.
        assert!(resolve_transform("hyperlog", &serde_json::json!({ "W": 1e-320 })).is_err());
        // W=1e-300 keeps ca finite and still maps T -> 1.
        let t = resolve_transform("hyperlog", &serde_json::json!({ "W": 1e-300 })).unwrap();
        assert!(
            (transform_value(&t, 262144.0) - 1.0).abs() < 1e-9,
            "hyperlog W=1e-300 must still map T -> 1"
        );
    }

    #[test]
    fn sweep133_logicle_coefficient_overflow_rejected() {
        // Sweep 133 (TS mirror, PR #296): at T=1e308, W=0.35,
        // M=0.7, A=0 the solved `a` stays finite but c = ca·a
        // overflows to Infinity and B(y) collapses to a constant
        // map — the old a-only guard admitted it.
        let err = resolve_transform(
            "logicle",
            &serde_json::json!({ "T": 1e308, "W": 0.35, "M": 0.7, "A": 0 }),
        )
        .expect_err("logicle c-overflow must refuse");
        assert!(err.contains("coefficient"), "refusal names the coefficients: {err}");
        // One decade down every coefficient stays finite and the
        // anchors hold.
        let t = resolve_transform(
            "logicle",
            &serde_json::json!({ "T": 1e307, "W": 0.35, "M": 0.7, "A": 0, "convention": 2 }),
        )
        .unwrap();
        assert!((transform_value(&t, 1e307) - 1.0).abs() < 1e-9, "T maps to display 1");
        assert!((transform_value(&t, 0.0) - 0.5).abs() < 1e-9, "0 maps to x1 = (A+W)/(M+A)");
        let back = invert_transform_value(&t, 1.0);
        assert!((back / 1e307 - 1.0).abs() < 1e-9, "display 1 inverts to T: {back}");
    }

    #[test]
    fn sweep133_arcsinh_log_domain_anchors_stay_finite() {
        // Sweep 133 (TS mirror, PR #296): multiply-before-divide
        // overflowed at T=1e308 (apply(T) and invert(1) both
        // Infinity) and at M=300 invert(1.1). The log-domain form
        // keeps every anchor finite and exact.
        let t = resolve_transform("arcsinh", &serde_json::json!({ "T": 1e308, "M": 4.5, "A": 0 })).unwrap();
        let applied = transform_value(&t, 1e308);
        assert!(applied.is_finite() && (applied - 1.0).abs() < 1e-9, "apply(T) must be 1: {applied}");
        let inverted = invert_transform_value(&t, 1.0);
        assert!(
            inverted.is_finite() && (inverted / 1e308 - 1.0).abs() < 1e-9,
            "invert(1) must be T: {inverted}"
        );

        let t = resolve_transform("arcsinh", &serde_json::json!({ "T": 262144, "M": 300, "A": 0 })).unwrap();
        let v = invert_transform_value(&t, 1.1);
        assert!(v.is_finite(), "M=300 invert(1.1) must be finite: {v}");
        assert!((v / 2.62144e35 - 1.0).abs() < 1e-9, "invert(1.1) ≈ 262144·10^30: {v}");
        assert!((transform_value(&t, v) - 1.1).abs() < 1e-9, "and it round-trips");

        // Ordinary arcsinh is unchanged.
        let t = resolve_transform("arcsinh", &serde_json::json!({ "T": 262144, "M": 4.5, "A": 0 })).unwrap();
        assert!((transform_value(&t, 262144.0) - 1.0).abs() < 1e-9, "T maps to display 1");
        for x in [1000.0, -1000.0] {
            let back = invert_transform_value(&t, transform_value(&t, x));
            assert!((back - x).abs() < 1e-9, "{x} round-trips: {back}");
        }
    }

    #[test]
    fn sweep134_arcsinh_subnormal_ratio_uses_log_domain() {
        // Sweep 134 (TS mirror): at T=1e308, y = 1000 quanta
        // (≈4.94e-321) the sinh ratio is subnormal and rounds to one
        // quantum, so the direct form returned ≈4.94e-16 — 52% above
        // the true ≈3.24e-16. Sweep 136: p itself is subnormal here
        // and quantised before the log domain, so the first oracle
        // (the implementation's own output, 3.5e-5 high) is replaced
        // by the high-precision value.
        let t = resolve_transform("arcsinh", &serde_json::json!({ "T": 1e308, "M": 4.5, "A": 0 })).unwrap();
        let y = 1000.0 * f64::from_bits(1);
        let v = invert_transform_value(&t, y);
        assert!((v / 3.237746596029222e-16 - 1.0).abs() < 1e-9, "subnormal-ratio inverse: {v}");
        assert_eq!(invert_transform_value(&t, 0.0), 0.0, "zero still inverts to zero");
    }

    #[test]
    fn sweep135_arcsinh_subnormal_intermediate_uses_log_domain() {
        // Sweep 135 (TS mirror): x/T = 1e-318 is subnormal while
        // arg = (x/T)·sinh(130·ln10) ~ 5e-189 is normal, so the
        // direct form inherited the intermediate's quantisation
        // (~1.3e-6 low). The log-domain form is exact.
        let t = resolve_transform("arcsinh", &serde_json::json!({ "T": 1e308, "M": 130, "A": 0 })).unwrap();
        let v = transform_value(&t, 1e-10);
        assert!(
            (v / 1.6703633919355422e-191 - 1.0).abs() < 1e-9,
            "subnormal-intermediate forward: {v}"
        );
        assert_eq!(transform_value(&t, 0.0), 0.0, "zero still maps to zero");
    }

    #[test]
    fn sweep136_arcsinh_subnormal_factor_and_p_use_log_domain() {
        // Sweep 136 (TS mirror): M = 5e-324 (one quantum) makes
        // M·ln10 = 2.302 quanta, rounding to 2 — sinh(M·ln10) 13%
        // low. With A >> M nothing cancels it: forward was 13% low,
        // inverse ~15% high. Oracles are high-precision values of
        // the exact expression at the double inputs.
        let t = resolve_transform(
            "arcsinh",
            &serde_json::json!({ "T": 1e-308, "M": 5e-324, "A": 1e-300 }),
        )
        .unwrap();
        let fwd = transform_value(&t, 1.0);
        assert!(
            (fwd / 4.940656458412466e284 - 1.0).abs() < 1e-9,
            "subnormal-factor forward: {fwd}"
        );
        let inv = invert_transform_value(&t, 4.342944819032518e299);
        assert!(
            (inv / 1.033027489002169e15 - 1.0).abs() < 1e-9,
            "subnormal-factor inverse: {inv}"
        );
        // CONTROL A = 0: the subnormal divisor (M+A)·ln10 must not
        // quantise the quotient either (exact forward is 1e308).
        let t0 = resolve_transform(
            "arcsinh",
            &serde_json::json!({ "T": 1e-308, "M": 5e-324, "A": 0 }),
        )
        .unwrap();
        let fwd0 = transform_value(&t0, 1.0);
        assert!((fwd0 / 1e308 - 1.0).abs() < 1e-9, "A=0 control forward: {fwd0}");
        assert_eq!(invert_transform_value(&t0, 0.0), 0.0, "zero still inverts to zero");
    }

    #[test]
    fn sweep137_arcsinh_subnormal_asinh_arg_quotient() {
        // Sweep 137 (TS mirror): with M = 5e-324 the asinh numerator
        // is subnormal at ordinary x/T, so forming it quantised the
        // O(1) quotient — x=1 read 0.869, x=0.01 read 0. The true
        // display at T=1, A=0 is x itself (asinh(sinh(M·ln10)·x) /
        // (M·ln10) → x as M → 0, exact at these inputs in f64).
        let t = resolve_transform(
            "arcsinh",
            &serde_json::json!({ "T": 1, "M": 5e-324, "A": 0 }),
        )
        .unwrap();
        for x in [1.0, 0.25, 0.01, -0.5] {
            let v = transform_value(&t, x);
            assert!((v / x - 1.0).abs() < 1e-9, "subnormal-asinh forward x={x}: {v}");
        }
        assert_eq!(transform_value(&t, 0.0), 0.0, "zero still maps to zero");
    }

    #[test]
    fn bug127_log_is_monotonic() {
        // Pre-fix: f(0) = 0 > f(1) = -0.204 — zero/negative events
        // plotted above positive ones, contradicting the inverse (which
        // maps all y <= floor to 0). Positive values below the pile-up
        // threshold T·base^{M·(floor-1)} (≈8.29 on the defaults) pile at
        // the floor, so the map is non-decreasing everywhere.
        let t = resolve_transform("log", &serde_json::json!({ "T": 262144, "M": 4.5 })).unwrap();
        let xs = [-100000.0, -100.0, -1.0, 0.0, 0.001, 1.0, 8.29, 10.0, 100.0, 1000.0, 262144.0, 500000.0];
        let mut prev = f64::NEG_INFINITY;
        for x in xs {
            let y = transform_value(&t, x);
            assert!(y >= prev, "log must be monotonic: f({x}) = {y} < f(prev) = {prev}");
            prev = y;
        }
        assert_eq!(transform_value(&t, 0.0), 0.0, "log(0) piles at the floor");
        assert_eq!(transform_value(&t, 1.0), 0.0, "log(1) piles at the floor (below the 8.29 threshold)");
        assert!(transform_value(&t, 10.0) > 0.0, "log(10) stays above the floor");
    }

    #[test]
    fn plane16b_c_log_and_tiny_t_guards() {
        // Seed 1: M·ln(base) past ~700 collapses the log display
        // (M=1e308 maps every positive event to exactly 1, inverting
        // to T) — same 700 bound as the sibling kinds.
        assert!(resolve_transform("log", &serde_json::json!({ "T": 262144, "M": 1e308, "base": 10 })).is_err());
        assert!(resolve_transform("log", &serde_json::json!({ "T": 262144, "M": 400, "base": 10 })).is_err());
        assert!(resolve_transform("log", &serde_json::json!({ "T": 262144, "M": 4.5, "base": 1e308 })).is_err());
        let t = resolve_transform("log", &serde_json::json!({ "T": 262144, "M": 300, "base": 10 })).unwrap();
        assert!((transform_value(&t, 262144.0) - 1.0).abs() < 1e-9, "log M=300 must still map T -> 1");
        // floor >= 1 (the top of scale) makes the whole map constant.
        assert!(resolve_transform("log", &serde_json::json!({ "T": 262144, "M": 4.5, "floor": 1 })).is_err());
        assert!(resolve_transform("log", &serde_json::json!({ "T": 262144, "M": 4.5, "floor": 2 })).is_err());
        assert!(resolve_transform("log", &serde_json::json!({ "T": 262144, "M": 4.5, "floor": 0.5 })).is_ok());
        assert!(resolve_transform("log", &serde_json::json!({ "T": 262144, "M": 4.5, "floor": -1e308 })).is_ok());
        // Seed 2: subnormal-tiny T underflows the solved coefficient
        // `a` to exactly 0 (a = T/denominator ≈ T/3.2e4 at the
        // defaults), collapsing every event to a constant display.
        for kind in ["logicle", "hyperlog"] {
            assert!(
                resolve_transform(kind, &serde_json::json!({ "T": 1e-320, "W": 0.5, "M": 4.5, "A": 0 })).is_err(),
                "{kind} T=1e-320 must be refused (coefficient underflow)"
            );
            assert!(
                resolve_transform(kind, &serde_json::json!({ "T": 5e-324, "W": 0.5, "M": 4.5, "A": 0 })).is_err(),
                "{kind} T=5e-324 must be refused"
            );
            assert!(
                resolve_transform(kind, &serde_json::json!({ "T": 1e-300, "W": 0.5, "M": 4.5, "A": 0 })).is_ok(),
                "{kind} T=1e-300 still resolves (a stays normal)"
            );
            let t = resolve_transform(kind, &serde_json::json!({ "T": 262144, "W": 0.5, "M": 4.5, "A": 0 })).unwrap();
            assert!((transform_value(&t, 262144.0) - 1.0).abs() < 1e-9, "{kind} defaults must still map T -> 1");
        }
    }

    #[test]
    fn resolve_rejects_bad_parameters() {
        assert!(resolve_transform("nope", &serde_json::json!({})).is_err());
        assert!(resolve_transform("hyperlog", &serde_json::json!({ "W": 0 })).is_err());
        assert!(resolve_transform("logicle", &serde_json::json!({ "W": 3 })).is_err());
        assert!(resolve_transform("logicle", &serde_json::json!({ "W": 0.5, "A": 5 })).is_err());
        assert!(resolve_transform("logicle", &serde_json::json!({ "T": 0 })).is_err());
        assert!(resolve_transform("log", &serde_json::json!({ "base": 1 })).is_err());
        // Defaults fill in: an empty params object is the FlowJo default.
        let t = resolve_transform("logicle", &serde_json::json!({})).unwrap();
        assert_eq!((t.t, t.w, t.m, t.a), (262144.0, 0.5, 4.5, 0.0));
    }

    #[test]
    fn bug16c_linear_overflow_and_tiny_top_of_scale() {
        // Bug16-C2: T + A overflowing to Infinity mapped every event
        // to ~0; reject by name. A finite huge sum still resolves.
        let err = resolve_transform("linear", &serde_json::json!({ "T": 1e308, "A": 1e308 }))
            .expect_err("overflowing T + A must refuse");
        assert!(err.contains("T + A"), "refusal names T + A: {err}");
        let ok = resolve_transform("linear", &serde_json::json!({ "T": 5e307, "A": 5e307 })).unwrap();
        assert_eq!(transform_value(&ok, 5.0), 0.5);
        // Bug16-C3: at T=1e-200 the solver's old absolute tolerance
        // floor returned y=0 for data 0 instead of x1 = (A+W)/(M+A).
        for kind in ["logicle", "hyperlog"] {
            let t = resolve_transform(kind, &serde_json::json!({ "T": 1e-200 })).unwrap();
            let got = transform_value(&t, 0.0);
            assert!((got - 0.5 / 4.5).abs() < 1e-9, "{kind}(0) at T=1e-200: got {got}, want x1");
        }
    }

    #[test]
    fn store_apply_end_to_end() {
        // Resolve → store transform → before/after stats, through the
        // same spec the command passes the store.
        let store = FlowStore::with_budget(1024 * 1024);
        store
            .insert(
                "s1",
                Some("Sample 1".to_string()),
                None,
                vec!["FL1-A".to_string()],
                vec![vec![0.0, 100.0, 262144.0]],
            )
            .expect("test sample loads");
        let spec = resolve_transform("logicle", &serde_json::json!({ "T": 262144, "W": 0.5, "M": 4.5, "A": 0 })).unwrap();
        let stored = crate::flow_store::StoredTransform {
            param: "FL1-A".to_string(),
            kind: spec.kind.as_str().to_string(),
            t: spec.t,
            w: spec.w,
            m: spec.m,
            a: spec.a,
            base: spec.base,
            floor: spec.floor,
            convention: spec.convention,
        };
        let (events, before, after) = store.apply_transform("s1", "FL1-A", &stored).expect("transform applies");
        assert_eq!(events, 3);
        assert_eq!(before.max, Some(262144.0));
        assert!((after.max.unwrap() - 1.0).abs() < 1e-6, "T must map to display 1: {:?}", after.max);
        assert!((after.min.unwrap() - 0.5 / 4.5).abs() < 1e-6, "0 must map to x1: {:?}", after.min);
    }
}
