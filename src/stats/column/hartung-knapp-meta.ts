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
      if (i === 0 && parts.every((t) => /^[a-z]/i.test(t))) continue;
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
  const wFe = studies.map((s) => 1 / (s.se * s.se));
  const swFe = wFe.reduce((a, b) => a + b, 0);
  const muFe = studies.reduce((a, s, i) => a + wFe[i] * s.effect, 0) / swFe;
  const q = studies.reduce((a, s, i) => a + wFe[i] * (s.effect - muFe) ** 2, 0);
  const c = swFe - wFe.reduce((a, w) => a + w * w, 0) / swFe;
  const tau2 = Math.max(0, (q - (k - 1)) / c);
  const w = studies.map((s) => 1 / (s.se * s.se + tau2));
  const sw = w.reduce((a, b) => a + b, 0);
  const pooled = studies.reduce((a, s, i) => a + w[i] * s.effect, 0) / sw;
  const hkVar = studies.reduce((a, s, i) => a + w[i] * (s.effect - pooled) ** 2, 0) / ((k - 1) * sw);
  const hkSe = Math.sqrt(hkVar);
  const crit = centralTQuantile(0.975, k - 1);
  const ciLo = pooled - crit * hkSe;
  const ciHi = pooled + crit * hkSe;
  const piHalf = crit * Math.sqrt(tau2 + hkVar);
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
      ["95% prediction interval", `${piLo.toPrecision(5)} to ${piHi.toPrecision(5)}`],
    ],
  };
  return { ok: true, k, pooled, tau2, hkSe, ciLo, ciHi, piLo, piHi, tableData };
}
