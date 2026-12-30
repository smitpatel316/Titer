// Doolittle / Clayton Skill Score a/(a+b) - c/(c+d) (PPV minus false omission rate) (Roadmap S2-447).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseDoolittleSkillText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (TP FP FN TN)." };
  const [a, b, c, d] = tokens.map(Number);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeDoolittleSkill(input: { a: number; b: number; c: number; d: number }): Result<{
  css: number; ppv: number; forRate: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const scale = Math.max(a, b, c, d);
  if (scale <= 0) return { ok: false, error: "Require a+b > 0 and c+d > 0." };
  const [A, B, C, D] = [a / scale, b / scale, c / scale, d / scale];
  const predPos = A + B; const predNeg = C + D;
  if (predPos <= 0 || predNeg <= 0) return { ok: false, error: "Require a+b > 0 and c+d > 0." };
  const ppv = A / predPos;
  const forRate = C / predNeg;
  const css = ppv - forRate;
  return finiteOk({
    ok: true, css, ppv, forRate,
    tableData: {
      columns: ["Doolittle / Clayton Skill Metric", "Value", "Notes"],
      rows: [
        ["Clayton / Doolittle Skill (CSS)", css.toFixed(4), "PPV - FOR (Markedness) in [-1, +1]"],
        ["Positive Predictive Value (PPV)", ppv.toFixed(4), "a / (a + b)"],
        ["False Omission Rate (FOR)", forRate.toFixed(4), "c / (c + d)"],
        ["Counts (TP,FP,FN,TN)", `${a}, ${b}, ${c}, ${d}`, "2x2 confusion counts"],
      ],
    },
  });
}
