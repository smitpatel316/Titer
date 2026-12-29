// Random-effects meta-analysis with DerSimonian-Laird tau^2,
// Hartung-Knapp variance adjustment and t reference (df = k-1),
// plus a 95% prediction interval (Roadmap S2-243).
import type { TableData } from "../../store/types";
import { centralTQuantile } from "../distributions";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface StudyEffect { effect: number; se: number }

export function parseStudyEffectText(raw: string): Result<{ studies: StudyEffect[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const studies: StudyEffect[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,;\t\s]+/).filter(Boolean);
    if (parts.length !== 2) return { ok: false, error: `Row ${i + 1} must be: effect, standard error.` };
    if (parts.some((t) => /^[+-]?(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t)))) {
      if (i === 0 && parts.every((t) => /^[a-z]/i.test(t) && !/^(nan|inf(inity)?)$/i.test(t))) continue;
      return { ok: false, error: `Row ${i + 1} contains an invalid value.` };
    }
    studies.push({ effect: Number(parts[0]), se: Number(parts[1]) });
  }
  if (studies.length < 3) return { ok: false, error: "Provide at least 3 studies." };
  return { ok: true, studies };
}

export interface HkResult {
  k: number;
  pooled: number;
  tau2: number;
  hkSe: number;
  ciLo: number;
  ciHi: number;
  piLo: number;
  piHi: number;
  tableData: TableData;
}

export function computeHartungKnapp(input: { studies: StudyEffect[] }): Result<HkResult> {
  const studies = input?.studies;
  if (!Array.isArray(studies) || studies.length < 3) return { ok: false, error: "Provide at least 3 studies." };
  if (studies.length > 50000) return { ok: false, error: "At most 50000 studies are supported." };
  if (studies.some((s) => !Number.isFinite(s?.effect) || !Number.isFinite(s?.se) || s.se <= 0)) {
    return { ok: false, error: "Every effect must be finite and every SE positive." };
  }
  const k = studies.length;
  // Normalized (log-domain) weights throughout: raw 1/se^2 overflows for
  // se ~ 1e-200 and underflows to 0 for se ~ 1e200, although the pooled
  // effect, tau^2 and HK SE are all well-defined at those scales.
  const normalizeLogWeights = (logW: number[]): { u: number[]; logSum: number } => {
    const mx = Math.max(...logW);
    const ex = logW.map((x) => Math.exp(x - mx));
    const sum = ex.reduce((a, b) => a + b, 0);
    return { u: ex.map((x) => x / sum), logSum: mx + Math.log(sum) };
  };
  const effects = studies.map((s) => s.effect);
  const spread = Math.max(...effects) - Math.min(...effects);
  const scale = Math.max(spread, Math.max(...studies.map((s) => s.se)));
  if (!Number.isFinite(scale) || !(scale > 0)) {
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  }
  const fe = normalizeLogWeights(studies.map((s) => -2 * Math.log(s.se)));
  const muFe = studies.reduce((a, s, i) => a + fe.u[i] * s.effect, 0);
  // DL tau^2 in scale units: with u = w/sum(w),
  // tau2/scale^2 = [sum u ((e-muFe)/scale)^2 - (k-1)/(sum(w) scale^2)]
  //                / (1 - sum u^2).
  const aTerm = studies.reduce((a, s, i) => a + fe.u[i] * ((s.effect - muFe) / scale) ** 2, 0);
  const bTerm = 1 - fe.u.reduce((a, u) => a + u * u, 0);
  const qTerm = Math.exp(Math.log(k - 1) - fe.logSum - 2 * Math.log(scale));
  if (!(bTerm > 0)) {
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  }
  const tau2Scaled = Math.max(0, (aTerm - qTerm) / bTerm);
  const tau2 = tau2Scaled * scale * scale;
  const logTau2 = tau2Scaled > 0 ? Math.log(tau2Scaled) + 2 * Math.log(scale) : -Infinity;
  const re = normalizeLogWeights(studies.map((s) => {
    const logVarSe = 2 * Math.log(s.se);
    const logVar = logTau2 === -Infinity
      ? logVarSe
      : Math.max(logVarSe, logTau2)
        + Math.log1p(Math.exp(-Math.abs(logVarSe - logTau2)));
    return -logVar;
  }));
  const pooled = studies.reduce((a, s, i) => a + re.u[i] * s.effect, 0);
  const hkSeRaw = scale * Math.sqrt(
    studies.reduce((a, s, i) => a + re.u[i] * ((s.effect - pooled) / scale) ** 2, 0) / (k - 1));
  const seDl = Math.exp(-re.logSum / 2);
  // Modified Hartung-Knapp truncation (as in the HKSJ tool): the plain HK
  // variance is 0 when all effects agree, giving a zero-width CI that
  // claims certainty the study SEs do not support; floor it at the
  // conventional random-effects variance 1/sum(w).
  const hkSe = Math.max(hkSeRaw, seDl);
  const crit = centralTQuantile(0.975, k - 1);
  const ciLo = pooled - crit * hkSe;
  const ciHi = pooled + crit * hkSe;
  // Prediction interval uses t with k - 2 df (Higgins-Thompson), matching
  // the HKSJ prediction tool; k - 1 understates it, badly at small k.
  const piCrit = centralTQuantile(0.975, k - 2);
  const piHalf = piCrit * Math.hypot(Math.sqrt(tau2), seDl);
  const piLo = pooled - piHalf;
  const piHi = pooled + piHalf;
  if (![pooled, tau2, hkSe, ciLo, ciHi, piLo, piHi].every(Number.isFinite)) {
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  }
  const tableData: TableData = {
    columns: ["Hartung-Knapp random-effects meta-analysis", "Value"],
    rows: [
      ["Studies", String(k)],
      ["Pooled effect (HK SE)", `${pooled.toPrecision(5)} (${hkSe.toPrecision(4)})`],
      ["95% CI (t, df " + (k - 1) + ")", `${ciLo.toPrecision(5)} to ${ciHi.toPrecision(5)}`],
      ["tau^2 (DerSimonian-Laird)", tau2.toPrecision(4)],
      ["95% prediction interval (t, df " + (k - 2) + ")", `${piLo.toPrecision(5)} to ${piHi.toPrecision(5)}`],
    ],
  };
  return { ok: true, k, pooled, tau2, hkSe, ciLo, ciHi, piLo, piHi, tableData };
}
