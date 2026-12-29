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
  const q = s.reduce((a, x) => a + (((x.effect / eScale) - fixedScaled) * (eScale / x.se)) ** 2, 0);
  const df = s.length - 1;
  const qP = 1 - centralChiSquareCdf(q, df);
  const i2Pct = q > 0 ? Math.max(0, 1 - df / q) * 100 : 0;
  const cScaled = sw - w.reduce((a, x) => a + x * x, 0) / sw;
  const qScaled = s.reduce((a, x, i) => a + w[i] * ((x.effect / eScale) - fixedScaled) ** 2, 0);
  const tau2 = cScaled > 0
    ? Math.max(0, (qScaled / cScaled) * eScale * eScale - (df / cScaled) * seMin * seMin) : 0;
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
