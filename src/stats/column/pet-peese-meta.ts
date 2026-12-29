// PET-PEESE publication-bias correction (Stanley & Doucouliagos):
// PET regresses effect on its standard error, PEESE on variance,
// both precision-weighted (1/se^2); the intercept estimates the
// bias-corrected effect. Conditional rule: report PEESE when the
// PET intercept differs from zero at 10%, otherwise PET
// (Roadmap S2-229).
import type { TableData } from "../../store/types";
import { centralTCdf } from "../distributions";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface StudyEffect { effect: number; se: number }

export function parseEffectSeText(raw: string): Result<{ studies: StudyEffect[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const studies: StudyEffect[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,;\t\s]+/).filter(Boolean);
    if (parts.length !== 2) return { ok: false, error: `Row ${i + 1} must be: effect, standard error.` };
    if (parts.some((t) => /^[+-]?(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t)))) {
      if (i === 0 && parts.every((t) => /^[a-z]/i.test(t) && !/^[+-]?(nan|inf(inity)?)$/i.test(t))) continue;
      return { ok: false, error: `Row ${i + 1} contains an invalid value.` };
    }
    studies.push({ effect: Number(parts[0]), se: Number(parts[1]) });
  }
  if (studies.length < 4) return { ok: false, error: "Provide at least 4 studies (effect, SE)." };
  return { ok: true, studies };
}

interface WlsFit { intercept: number; interceptSe: number; slope: number; t: number; p: number }

function wls(xs: number[], ys: number[], ws: number[]): WlsFit | null {
  const sw = ws.reduce((a, b) => a + b, 0);
  const mx = xs.reduce((a, x, i) => a + ws[i] * x, 0) / sw;
  const my = ys.reduce((a, y, i) => a + ws[i] * y, 0) / sw;
  const sxx = xs.reduce((a, x, i) => a + ws[i] * (x - mx) ** 2, 0);
  if (!(sxx > 0)) return null;
  const slope = xs.reduce((a, x, i) => a + ws[i] * (x - mx) * (ys[i] - my), 0) / sxx;
  const intercept = my - slope * mx;
  const df = xs.length - 2;
  const s2 = ys.reduce((a, y, i) => a + ws[i] * (y - intercept - slope * xs[i]) ** 2, 0) / df;
  const interceptSe = Math.sqrt(s2 * (1 / sw + (mx * mx) / sxx));
  const t = interceptSe > 0 ? intercept / interceptSe : (intercept === 0 ? 0 : Infinity);
  const p = interceptSe > 0 ? 2 * (1 - centralTCdf(Math.abs(t), df)) : (intercept === 0 ? 1 : 0);
  return { intercept, interceptSe, slope, t, p };
}

export interface PetPeeseResult {
  k: number;
  pet: WlsFit;
  peese: WlsFit;
  chosen: "PET" | "PEESE";
  corrected: number;
  tableData: TableData;
}

export function computePetPeese(input: { studies: StudyEffect[] }): Result<PetPeeseResult> {
  const studies = input?.studies;
  if (!Array.isArray(studies) || studies.length < 4) {
    return { ok: false, error: "Provide at least 4 studies with effect and SE." };
  }
  if (studies.length > 50000) return { ok: false, error: "At most 50000 studies are supported." };
  if (studies.some((s) => !Number.isFinite(s?.effect) || !Number.isFinite(s?.se) || s.se <= 0)) {
    return { ok: false, error: "Every effect must be finite and every SE positive." };
  }
  const ys = studies.map((s) => s.effect);
  const ws = studies.map((s) => 1 / (s.se * s.se));
  const pet = wls(studies.map((s) => s.se), ys, ws);
  const peese = wls(studies.map((s) => s.se * s.se), ys, ws);
  if (!pet || !peese) return { ok: false, error: "Standard errors must vary across studies." };
  const chosen = pet.p < 0.1 ? "PEESE" : "PET";
  const corrected = chosen === "PEESE" ? peese.intercept : pet.intercept;
  // t may be Infinity on a perfect fit (p = 0); every other
  // reported field must be finite (interceptSe can overflow to
  // Infinity when squared residuals overflow, sweep188).
  if (![pet.intercept, pet.interceptSe, pet.slope, pet.p,
    peese.intercept, peese.interceptSe, peese.slope, peese.p,
    corrected].every(Number.isFinite)) {
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  }
  const tableData: TableData = {
    columns: ["PET-PEESE publication-bias correction", "Value"],
    rows: [
      ["Studies", String(studies.length)],
      ["PET intercept (SE)", `${pet.intercept.toPrecision(5)} (${pet.interceptSe.toPrecision(4)}), p=${pet.p.toPrecision(3)}`],
      ["PEESE intercept (SE)", `${peese.intercept.toPrecision(5)} (${peese.interceptSe.toPrecision(4)}), p=${peese.p.toPrecision(3)}`],
      ["Conditional estimate", `${chosen}: ${corrected.toPrecision(5)}`],
      ["Rule", "PEESE when PET intercept p < 0.10, otherwise PET (Stanley)"],
    ],
  };
  return { ok: true, k: studies.length, pet, peese, chosen, corrected, tableData };
}
