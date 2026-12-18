/// <reference types="node" />
// Round 28 lane C fallthrough (seq938 follow-on held item): TOST
// equivalence bounds in standardized (Cohen's d / δ) units, tested
// exactly with the noncentral t at each bound.
//
// Run: `node --import tsx tests/plane28/seq938-followon.ts`
//
// Independent derivation: the noncentral-t CDF by direct mixture
// integration in Python — F(x; ν, λ) = E[Φ(x·√(V/ν) − λ)] over
// V ~ χ²_ν, Simpson over W = √(V/ν) ∈ [0, 4] (200k panels) — an
// algorithm independent of this repo's AS-243 series. It reproduces
// the seq-938 central-t pin (upper tail t=3, df=18:
// 0.0038427060701571583) to 1.2e-14, and the values below to ~1e-9
// (CI endpoints by bisection inversion of the same integral).
// δ̂ = t·s, s = √(1/n0 + 1/n1) unpaired, 1/√n paired/one-sample.
import { ok, strictEqual } from "node:assert/strict";
import { bayesTostParamError, tostStandardized } from "../../src/stats/bayes-tost";
import { compareTwoGroupsSpec } from "../../src/stats/column/compare-two-groups";
import { oneSampleTSpec } from "../../src/stats/column/one-sample-t";

const close = (actual: number, expected: number, tol = 1e-9) =>
  Math.abs(actual - expected) <= tol * Math.max(1, Math.abs(expected));

// ── Kernel known answers (Python mixture integral) ─────────────────────
const cases: {
  name: string;
  t: number;
  df: number;
  s: number;
  lower: number;
  upper: number;
  dhat: number;
  pLower: number;
  pUpper: number;
  ciLo: number;
  ciHi: number;
  decision: string;
}[] = [
  {
    name: "paired equivalent", t: 0.2, df: 19, s: 1 / Math.sqrt(20), lower: -0.5, upper: 0.5,
    dhat: 0.044721359549995794, pLower: 0.007503772940631648, pUpper: 0.020793950487269112,
    ciLo: -0.3238539720337668, ciHi: 0.4121287684696249, decision: "equivalent",
  },
  {
    name: "paired inconclusive", t: 1, df: 19, s: 1 / Math.sqrt(20), lower: -0.5, upper: 0.5,
    dhat: 0.22360679774997896, pLower: 0.000728816104954011, pUpper: 0.10875616976198421,
    ciLo: -0.1518153987703878, ciHi: 0.5932726859205685, decision: "inconclusive",
  },
  {
    name: "unpaired not-equivalent", t: 3.5, df: 23, s: Math.sqrt(1 / 12 + 1 / 13), lower: -0.5, upper: 0.5,
    dhat: 1.4011213457945124, pLower: 1.1564167248678814e-05, pUpper: 0.9759255465455814,
    ciLo: 0.6477187326510032, ciHi: 2.1279348900080635, decision: "not-equivalent",
  },
  {
    name: "one-sample equivalent", t: 0.8, df: 10, s: 1 / Math.sqrt(11), lower: -0.8, upper: 0.8,
    dhat: 0.24120907566221092, pLower: 0.00035789243318129493, pUpper: 0.03259151617944025,
    ciLo: -0.26823827351795665, ciHi: 0.7389821587862517, decision: "equivalent",
  },
];
for (const c of cases) {
  const r = tostStandardized({ t: c.t, df: c.df, deltaPerT: c.s, lower: c.lower, upper: c.upper, alpha: 0.05 });
  ok(r !== null, `${c.name}: computed`);
  ok(close(r.estimate, c.dhat, 1e-12), `${c.name}: δ̂ ${r.estimate} ≈ ${c.dhat}`);
  ok(close(r.pLower, c.pLower, 1e-9), `${c.name}: pLower ${r.pLower} ≈ ${c.pLower}`);
  ok(close(r.pUpper, c.pUpper, 1e-9), `${c.name}: pUpper ${r.pUpper} ≈ ${c.pUpper}`);
  ok(close(r.pTost, Math.max(c.pLower, c.pUpper), 1e-9), `${c.name}: pTOST = max`);
  ok(close(r.ciLo, c.ciLo, 1e-8), `${c.name}: CI lo ${r.ciLo} ≈ ${c.ciLo}`);
  ok(close(r.ciHi, c.ciHi, 1e-8), `${c.name}: CI hi ${r.ciHi} ≈ ${c.ciHi}`);
  strictEqual(r.decision, c.decision, `${c.name}: verdict`);
  strictEqual(r.equivalent, r.ciLo >= c.lower && r.ciHi <= c.upper, `${c.name}: verdict ⇔ CI inside bounds`);
  strictEqual(r.ciPercent, 90, `${c.name}: α=0.05 → 90% CI`);
}
strictEqual(tostStandardized({ t: 1, df: 19, deltaPerT: 0, lower: -0.5, upper: 0.5, alpha: 0.05 }), null, "s=0 refused");
strictEqual(tostStandardized({ t: 1, df: 19, deltaPerT: 0.2, lower: 0.5, upper: -0.5, alpha: 0.05 }), null, "reversed bounds refused");
strictEqual(tostStandardized({ t: 1, df: 19, deltaPerT: 0.2, lower: -0.5, upper: 0.5, alpha: 0.5 }), null, "α=0.5 refused");
strictEqual(
  bayesTostParamError({ equivalenceScale: "cohens-d" }),
  'The equivalence scale must be "raw" or "standardized".',
  "unknown scale named",
);
strictEqual(bayesTostParamError({ equivalenceScale: "standardized" }), undefined, "standardized is valid");

// ── Spec wiring: rows only where the scale asks, raw otherwise ─────────
const desc = (name: string, n: number) => ({ name, mean: 0, sd: null, sem: null, median: null, n });
const pooledV: Record<string, number | null> = {
  t: 3, df: 23, p: 0.006, md: 1.5, ci_lo: 0.46, ci_hi: 2.54, r2: 0.28,
  d: 1.2, g: 1.16, gl: 1.1, dLo: 0.4, dHi: 2, gLo: 0.38, gHi: 1.94, glLo: 0.32, glHi: 1.6,
  F: 1.3, Fdfn: 24, Fdfd: 24, Fp: 0.5, Finf: null,
};
const basePooled = {
  paired: false, gaussian: true, equalVariance: true, ratio: false, tails: "two-sided" as const,
};
const stdRows = compareTwoGroupsSpec.rows!(pooledV, [desc("A", 25), desc("B", 25)], {
  ...basePooled,
  equivalenceLower: -0.5,
  equivalenceUpper: 0.5,
  equivalenceScale: "standardized",
});
const stdP = stdRows.find((r) => r.label === "TOST (standardized) equivalence P value");
const expectStd = tostStandardized({
  t: 3, df: 23, deltaPerT: Math.sqrt(1 / 25 + 1 / 25), lower: -0.5, upper: 0.5, alpha: 0.05,
});
ok(stdP !== undefined && expectStd && close(stdP.value ?? Number.NaN, expectStd.pTost, 1e-12), "spec standardized TOST P matches the kernel");
ok(stdRows.some((r) => r.label === "Standardized estimate (δ)"), "δ̂ row present");
ok(stdRows.some((r) => r.label.startsWith("TOST verdict (standardized):")), "standardized verdict row present");
ok(stdRows.every((r) => !r.label.startsWith("TOST equivalence P value")), "no raw TOST rows beside the standardized ones");

const rawRows = compareTwoGroupsSpec.rows!(pooledV, [desc("A", 25), desc("B", 25)], {
  ...basePooled,
  equivalenceLower: 0,
  equivalenceUpper: 3,
});
ok(rawRows.some((r) => r.label === "TOST equivalence P value"), "raw bounds still give the raw TOST");
ok(rawRows.every((r) => !r.label.includes("standardized")), "raw run is untouched by the new scale");

// One-sample: per-column prefix + s = 1/√n.
const oneRows = oneSampleTSpec.rows!(
  { t0: 0.8, df0: 10, p0: 0.44, md0: 0.24, ci_lo0: -0.45, ci_hi0: 0.93, d0: 0.24, g0: 0.23, dLo0: -0.4, dHi0: 0.9, gLo0: -0.38, gHi0: 0.85 },
  [desc("S", 11)],
  {
    hypotheticalValue: 0, tails: "two-sided", gaussian: true,
    equivalenceLower: -0.8, equivalenceUpper: 0.8, equivalenceScale: "standardized",
  },
);
const oneP = oneRows.find((r) => r.label === "S — TOST (standardized) equivalence P value");
const expectOne = tostStandardized({ t: 0.8, df: 10, deltaPerT: 1 / Math.sqrt(11), lower: -0.8, upper: 0.8, alpha: 0.05 });
ok(oneP !== undefined && expectOne && close(oneP.value ?? Number.NaN, expectOne.pTost, 1e-12), "one-sample standardized TOST P matches the kernel pin");
ok(oneRows.some((r) => r.label === "S — TOST verdict (standardized): equivalent within bounds"), "one-sample equivalent verdict");

console.log("seq938-followon: all pins passed");
