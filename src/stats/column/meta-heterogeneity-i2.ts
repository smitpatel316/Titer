// Meta-analysis heterogeneity: Cochran Q, I^2, DerSimonian-Laird
// tau^2 and fixed/random pooled effects (Roadmap S2-251).
import type { TableData } from "../../store/types";
import { centralChiSquareCdf } from "../distributions";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export interface StudyEffect { effect: number; se: number }
export function parseEffectsText(raw: string): Result<{ studies: StudyEffect[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const studies: StudyEffect[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === 0 && /^effect\s*[,;\t ]\s*se$/i.test(lines[i])) continue;
    const parts = lines[i].split(/[,;\t ]+/).filter(Boolean);
    if (parts.length !== 2 || parts.some((p) => !Number.isFinite(Number(p)) || /^[+-]?(nan|inf)/i.test(p)))
      return { ok: false, error: `Row ${i + 1} must be effect, SE.` };
    studies.push({ effect: Number(parts[0]), se: Number(parts[1]) });
  }
  if (studies.length < 2) return { ok: false, error: "Provide at least 2 studies." };
  return { ok: true, studies };
}
export interface I2Result { k: number; q: number; df: number; qP: number; i2Pct: number; tau2: number; fixedEffect: number; randomEffect: number; tableData: TableData }
export function computeMetaHeterogeneity(input: { studies: StudyEffect[] }): Result<I2Result> {
  const s = input?.studies;
  if (!Array.isArray(s) || s.length < 2) return { ok: false, error: "Provide at least 2 studies." };
  if (s.length > 50000) return { ok: false, error: "At most 50000 studies are supported." };
  if (s.some((x) => !Number.isFinite(x?.effect) || !(Number.isFinite(x?.se) && x.se > 0)))
    return { ok: false, error: "Effects must be finite and SEs positive." };
  // Scale weights by the smallest SE and effects by the largest
  // |effect|: raw 1/se^2 overflows/underflows for se past ~1e154
  // either way, and raw effect sums overflow near 1e308, rejecting
  // studies whose Q/I2/tau2/pooled effects are all representable.
  const seMin = s.reduce((a, x) => Math.min(a, x.se), Infinity);
  const eScale = s.reduce((a, x) => Math.max(a, Math.abs(x.effect)), 0) || 1;
  const w = s.map((x) => (seMin / x.se) ** 2);
  const sw = w.reduce((a, b) => a + b, 0);
  const fixedScaled = s.reduce((a, x, i) => a + w[i] * (x.effect / eScale), 0) / sw;
  const fixedEffect = fixedScaled * eScale;
  const q = s.reduce((a, x) => {
    const diff = (x.effect / eScale) - fixedScaled;
    // diff = 0 with eScale / se = Infinity (equal huge effects, tiny
    // SEs) must contribute 0, not 0 * Infinity = NaN.
    return a + (diff === 0 ? 0 : (diff * (eScale / x.se)) ** 2);
  }, 0);
  const df = s.length - 1;
  const qP = 1 - centralChiSquareCdf(q, df);
  const i2Pct = q > 0 ? Math.max(0, 1 - df / q) * 100 : 0;
  // C = sum w_i * (sum of other weights) / sw. Neither sw - sum w^2/sw
  // nor w_i(1 - w_i/sw) survives a dominant study: sw rounds to w_max
  // once the rest are below its ulp (SE ratio >~1e8), zeroing the
  // dominant term and halving C (tau2 doubled). Prefix/suffix sums
  // give each study's others-total without that cancellation.
  const pref = new Array<number>(w.length + 1).fill(0);
  for (let i = 0; i < w.length; i++) pref[i + 1] = pref[i] + w[i];
  const suff = new Array<number>(w.length + 1).fill(0);
  for (let i = w.length - 1; i >= 0; i--) suff[i] = suff[i + 1] + w[i];
  const cScaled = w.reduce(
    (a, x, i) => a + (x * (pref[i] + suff[i + 1])) / sw, 0);
  const qScaled = s.reduce((a, x, i) => a + w[i] * ((x.effect / eScale) - fixedScaled) ** 2, 0);
  let tau2: number;
  if (cScaled > 0) {
    tau2 = Math.max(0, (qScaled / cScaled) * eScale * eScale
      - (df / cScaled) * seMin * seMin);
  } else if (q > df) {
    // Dominant-study limit: scaled weights of the other studies
    // underflowed. tau2 = (Q - df) / C with C = sum w_i (1 - u_i)
    // in the log domain (w_i = 1/se_i^2).
    const logW = s.map((x) => -2 * Math.log(x.se));
    const logSumExp = (xs: number[]): number => {
      const mx = Math.max(...xs);
      return mx + Math.log(xs.reduce((a, x) => a + Math.exp(x - mx), 0));
    };
    const logSumW = logSumExp(logW);
    const logC = logSumExp(s.map((_, i) => {
      const u = Math.exp(logW[i] - logSumW);
      return logW[i] + (u > 0.5
        ? logSumExp(logW.filter((_, j) => j !== i)) - logSumW
        : Math.log1p(-u));
    }));
    tau2 = Math.exp(Math.log(q - df) - logC);
  } else {
    tau2 = 0;
  }
  const seRef = Math.hypot(seMin, Math.sqrt(tau2));
  const wr = s.map((x) => 1 / ((x.se / seRef) ** 2 + (Math.sqrt(tau2) / seRef) ** 2));
  const randomEffect = (s.reduce((a, x, i) => a + wr[i] * (x.effect / eScale), 0)
    / wr.reduce((a, b) => a + b, 0)) * eScale;
  if (![q, qP, i2Pct, tau2, fixedEffect, randomEffect].every(Number.isFinite))
    return { ok: false, error: "Result is not finite; check SE magnitudes." };
  return { ok: true, k: s.length, q, df, qP, i2Pct, tau2, fixedEffect, randomEffect, tableData: {
    columns: ["Meta-analysis heterogeneity (I2)", "Value"],
    rows: [["Studies", String(s.length)],
      ["Cochran Q (df " + df + "), p", `${q.toPrecision(5)}, p=${qP.toPrecision(3)}`],
      ["I2 (%)", i2Pct.toPrecision(4)], ["Tau^2 (DL)", tau2.toPrecision(4)],
      ["Fixed / random pooled effect", `${fixedEffect.toPrecision(5)} / ${randomEffect.toPrecision(5)}`],
      ["Note", "Effects on a common scale (e.g. log OR); I2 is precision-dependent, not absolute heterogeneity"]],
  } };
}
