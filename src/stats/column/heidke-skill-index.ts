// Heidke Skill Score (HSS) 2(ad-bc)/((a+c)(c+d)+(a+b)(b+d)) (Roadmap S2-446).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseHeidkeSkillText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (TP FP FN TN)." };
  const [a, b, c, d] = tokens.map(Number);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeHeidkeSkill(input: { a: number; b: number; c: number; d: number }): Result<{
  hss: number; accuracy: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const scale = Math.max(a, b, c, d);
  if (scale <= 0) return { ok: false, error: "Require (a+c)(c+d) + (a+b)(b+d) > 0." };
  const [A, B, C, D] = [a / scale, b / scale, c / scale, d / scale];
  const n = a + b + c + d;
  const denom = (A + C) * (C + D) + (A + B) * (B + D);
  if (denom <= 0) return { ok: false, error: "Require (a+c)(c+d) + (a+b)(b+d) > 0." };
  const hss = Math.max(-1, Math.min(1, (2 * (A * D - B * C)) / denom));
  const accuracy = (A + D) / (A + B + C + D);
  return finiteOk({
    ok: true, hss, accuracy,
    tableData: {
      columns: ["Heidke Skill Metric", "Value", "Notes"],
      rows: [
        ["Heidke Skill Score (HSS)", hss.toFixed(4), "2(ad-bc) / ((a+c)(c+d) + (a+b)(b+d))"],
        ["Overall accuracy", accuracy.toFixed(4), "(a + d) / N"],
        ["Counts (TP,FP,FN,TN)", `${a}, ${b}, ${c}, ${d}`, Number.isFinite(n) ? `N = ${n}` : "N exceeds finite range (scaled counts used)"],
      ],
    },
  });
}
