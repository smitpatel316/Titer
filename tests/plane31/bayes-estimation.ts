/// <reference types="node" />
// Lane F (plane31) pins: JZS prior presets + BF edge behaviour.
// BF itself shipped in seq 938 (tests/plane26/seq938-bayes-tost.ts carries
// the mpmath known answers); this file pins the genuinely absent remainder:
// the Cauchy-r preset scale (narrow/medium/wide/ultrawide/custom) the
// wizard now asks by name, and the edge contract (symmetry, t = 0, huge-t
// saturation, n = 1 / zero-variance omission). Run:
// `node --import tsx tests/plane31/bayes-estimation.ts`.
import { ok, strictEqual } from "node:assert/strict";
import {
  JZS_DEFAULT_PRIOR_SCALE_R,
  JZS_PRIOR_PRESETS,
  bayesFactorRows,
  bayesPresetForScale,
  bayesPriorScaleForPreset,
  jzsBayesFactor,
  jzsRobustnessCurve,
} from "../../src/stats/bayes-tost";
import { compareTwoGroupsSpec } from "../../src/stats/column/compare-two-groups";
import { oneSampleTSpec } from "../../src/stats/column/one-sample-t";
import { bayesPresetSteps } from "../../src/views/analyses/wizards/shared";

const close = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const SQRT1_2 = Math.SQRT1_2;

// ── Presets: medium first (the wizard default), then the standard ladder ──
strictEqual(JZS_PRIOR_PRESETS[0]?.id, "medium", "medium preset is first (wizard default)");
strictEqual(JZS_PRIOR_PRESETS[0]?.priorScaleR, SQRT1_2, "medium preset r = √2/2");
strictEqual(bayesPriorScaleForPreset("medium"), SQRT1_2, "medium resolves to √2/2");
strictEqual(bayesPriorScaleForPreset("narrow"), Math.SQRT2 / 4, "narrow resolves to √2/4");
strictEqual(bayesPriorScaleForPreset("wide"), 1, "wide resolves to 1");
strictEqual(bayesPriorScaleForPreset("ultrawide"), Math.SQRT2, "ultrawide resolves to √2");
strictEqual(bayesPriorScaleForPreset("custom", 0.5), 0.5, "custom resolves to the entered r");
strictEqual(
  bayesPriorScaleForPreset("custom", undefined),
  JZS_DEFAULT_PRIOR_SCALE_R,
  "custom without an entered r falls back to the default (never undefined)",
);
strictEqual(bayesPriorScaleForPreset("nonsense", 0.5), 0.5, "unknown preset falls back to the custom r");
strictEqual(bayesPriorScaleForPreset(undefined, 0.8), 0.8, "legacy answers (no preset) keep their bayesR");
strictEqual(
  bayesPriorScaleForPreset("wide", 0.5),
  1,
  "a named preset wins over a stale custom r (Back-then-change)",
);
for (const p of JZS_PRIOR_PRESETS) {
  if (p.priorScaleR !== undefined) {
    strictEqual(bayesPresetForScale(p.priorScaleR), p.id, `presetForScale round-trips ${p.id}`);
  }
}
strictEqual(bayesPresetForScale(0.9), "custom", "off-preset r reports custom");
strictEqual(bayesPresetForScale(Number.NaN), "custom", "NaN r reports custom (parameter validation named it)");

// ── Edge contract ──────────────────────────────────────────────────────────
// Symmetry: the two-sided JZS factor depends on |t| only.
const pos = jzsBayesFactor(3, 12.5, 23, SQRT1_2);
const neg = jzsBayesFactor(-3, 12.5, 23, SQRT1_2);
ok(pos !== null && neg !== null && close(pos.bf10, neg.bf10, 1e-12), "BF10(-t) = BF10(t)");
// t = 0: evidence for the null, reciprocal pair, no NaN.
const at0 = jzsBayesFactor(0, 12.5, 23, SQRT1_2);
ok(at0 !== null && at0.bf01 > at0.bf10 && at0.bf10 > 0, "t = 0 favours the null (BF01 > BF10 > 0)");
ok(at0 !== null && close(at0.bf10 * at0.bf01, 1, 1e-12), "t = 0 reciprocal pair");
// Huge t saturates honestly: log10 stays finite and exact-ish, bf10 overflows
// to Infinity (the results formatter renders ∞) — never NaN.
const huge = jzsBayesFactor(1e300, 12.5, 23, SQRT1_2);
ok(huge !== null && Number.isFinite(huge.logBf10), "huge t: log BF10 finite");
strictEqual(huge?.bf10, Infinity, "huge t: BF10 saturates to Infinity");
strictEqual(huge?.bf01, 0, "huge t: BF01 saturates to 0");
ok(
  jzsRobustnessCurve(1e300, 12.5, 23, SQRT1_2).every((p) => Number.isFinite(p.log10Bf10)),
  "huge t: every robustness point keeps a finite log10",
);
const hugeRows = bayesFactorRows({ t: 1e300, effectiveN: 12.5, df: 23, priorScaleR: SQRT1_2 });
const hugeLog = hugeRows.find((r) => r.label.startsWith("log10 BF10"));
ok(hugeLog !== undefined && hugeLog.value !== null && Number.isFinite(hugeLog.value), "huge t rows: log10 row finite");
ok(hugeRows.every((r) => r.value === null || !Number.isNaN(r.value)), "huge t rows: no NaN value anywhere");
// Minimal domain: df = 1 computes; below it refuses.
ok(jzsBayesFactor(2, 0.5, 1, SQRT1_2) !== null, "df = 1 computes");
strictEqual(jzsBayesFactor(2, 10, 0.99, SQRT1_2), null, "df < 1 refused");

const desc = (name: string, n: number) => ({ name, mean: 0, sd: null, sem: null, median: null, n });
const pooledV: Record<string, number | null> = {
  t: 3, df: 23, p: 0.006, md: 1.5, ci_lo: 0.46, ci_hi: 2.54, r2: 0.28,
  d: 1.2, g: 1.16, gl: 1.1, dLo: 0.4, dHi: 2, gLo: 0.38, gHi: 1.94, glLo: 0.32, glHi: 1.6,
  F: 1.3, Fdfn: 24, Fdfd: 24, Fp: 0.5, Finf: null,
};
// Paired: BF rows present with N_eff = n (the pair count).
const pairedRows = compareTwoGroupsSpec.rows!(pooledV, [desc("A", 24), desc("B", 24)], {
  paired: true, gaussian: true, equalVariance: true, ratio: false, tails: "two-sided", bayesFactor: true, bayesPriorScaleR: 1,
});
const pairedBf = pairedRows.find((r) => r.label === "Bayes factor BF10 (JZS, r = 1)");
const expectPaired = jzsBayesFactor(3, 24, 23, 1);
ok(pairedBf !== undefined && expectPaired !== null && close(pairedBf.value ?? Number.NaN, expectPaired.bf10, 1e-12), "paired BF10 uses N_eff = n pairs at r = 1");
// n = 1 one-sample (df 0, t null from the runner): no BF rows, no NaN rows.
const oneNull = oneSampleTSpec.rows!(
  { t0: null, df0: null, p0: null, md0: null, ci_lo0: null, ci_hi0: null, d0: null, g0: null, dLo0: null, dHi0: null, gLo0: null, gHi0: null },
  [desc("S", 1)],
  { hypotheticalValue: 0, tails: "two-sided", gaussian: true, bayesFactor: true },
);
ok(oneNull.every((r) => !r.label.includes("Bayes factor")), "n = 1 (no t): BF rows omitted");
ok(oneNull.every((r) => r.value === null || !Number.isNaN(r.value)), "n = 1: no NaN row values");
// Zero variance: the runner's t is null (0/0) — same honest omission.
const zeroVar = compareTwoGroupsSpec.rows!({ ...pooledV, t: null, df: null }, [desc("A", 25), desc("B", 25)], {
  paired: false, gaussian: true, equalVariance: true, ratio: false, tails: "two-sided", bayesFactor: true,
});
ok(zeroVar.every((r) => !r.label.includes("Bayes factor") && !r.label.includes("robustness")), "zero-variance (t null): BF + robustness omitted");
ok(zeroVar.every((r) => r.value === null || !Number.isNaN(r.value)), "zero-variance: no NaN row values");

// Wizard step gating: the preset question stands where bayes=yes stands;
// the number question stands only under custom.
strictEqual(bayesPresetSteps({ bayes: "yes" }, true).filter(Boolean).length, 2, "legacy answers (no preset): preset + number questions");
strictEqual(bayesPresetSteps({ bayes: "yes", bayesPreset: "medium" }, true).filter(Boolean).length, 1, "medium: no number question");
strictEqual(bayesPresetSteps({ bayes: "yes", bayesPreset: "custom" }, true).filter(Boolean).length, 2, "custom: preset + number questions");
strictEqual(bayesPresetSteps({ bayes: "no", bayesPreset: "custom" }, true).filter(Boolean).length, 0, "bayes no: neither question");
strictEqual(bayesPresetSteps({ bayes: "yes", bayesPreset: "custom" }, false).filter(Boolean).length, 0, "not asked (Welch/one-tailed): neither question");

console.log("plane31/bayes-estimation: all pins passed");
