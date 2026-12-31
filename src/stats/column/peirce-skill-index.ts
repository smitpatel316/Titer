// Peirce Skill Score (Hanssen-Kuipers / True Skill Statistic) a/(a+c) - b/(b+d) (Roadmap S2-444).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parsePeirceSkillText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (TP FP FN TN)." };
  const [a, b, c, d] = tokens.map(Number);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computePeirceSkill(input: { a: number; b: number; c: number; d: number }): Result<{
  pss: number; hitRate: number; falseAlarmRate: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const scale = Math.max(a, b, c, d);
  if (scale <= 0) return { ok: false, error: "Require a+c > 0 and b+d > 0." };
  const [A, B, C, D] = [a / scale, b / scale, c / scale, d / scale];
  const pos = A + C; const neg = B + D;
  if (pos <= 0 || neg <= 0) return { ok: false, error: "Require a+c > 0 and b+d > 0." };
  const hitRate = A / pos;
  const falseAlarmRate = B / neg;
  const pss = hitRate - falseAlarmRate;
  return finiteOk({
    ok: true, pss, hitRate, falseAlarmRate,
    tableData: {
      columns: ["Peirce Skill Metric", "Value", "Notes"],
      rows: [
        ["Peirce Skill Score (PSS / TSS)", pss.toFixed(4), "Hit rate - False alarm rate in [-1, +1]"],
        ["Hit rate (Sensitivity)", hitRate.toFixed(4), "a / (a + c)"],
        ["False alarm rate (1 - Spec)", falseAlarmRate.toFixed(4), "b / (b + d)"],
        ["Counts (TP,FP,FN,TN)", `${a}, ${b}, ${c}, ${d}`, "2x2 confusion counts"],
      ],
    },
  });
}
