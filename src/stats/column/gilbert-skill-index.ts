// Gilbert Skill Score (Equitable Threat Score, ETS) (a - a_ref)/(a + b + c - a_ref) (Roadmap S2-445).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseGilbertSkillText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (TP FP FN TN)." };
  const [a, b, c, d] = tokens.map(Number);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeGilbertSkill(input: { a: number; b: number; c: number; d: number }): Result<{
  ets: number; csi: number; aRef: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const scale = Math.max(a, b, c, d);
  if (scale <= 0) return { ok: false, error: "Total count N = a+b+c+d must be > 0." };
  const [A, B, C, D] = [a / scale, b / scale, c / scale, d / scale];
  const n = a + b + c + d;
  const aRefScaled = ((A + B) * (A + C)) / (A + B + C + D);
  const aRef = aRefScaled * scale;
  // Determinant form: ETS = (ad-bc) / (b*s + c*(a+c) + s*d) with
  // s=a+b+c (denominator = (a+b+c-a_ref)*N, all terms >= 0). The
  // direct A-aRefScaled subtraction cancels catastrophically when
  // a dominates (a~9e15,b=0,c=1,d=2 must give ETS~2/3, not 1/2).
  // Both sides divided by s keep every factor in [0,1].
  const s = A + B + C;
  const etsDenom = s > 0 ? B + (C * (A + C)) / s + D : 0;
  if (etsDenom <= 0) return { ok: false, error: "Require a + b + c - a_ref > 0." };
  const ets = ((A / s) * D - (B / s) * C) / etsDenom;
  const csi = (A + B + C) > 0 ? A / (A + B + C) : 0;
  return finiteOk({
    ok: true, ets, csi, aRef,
    tableData: {
      columns: ["Gilbert Skill (ETS) Metric", "Value", "Notes"],
      rows: [
        ["Equitable Threat Score (ETS)", ets.toFixed(4), "(a - a_ref) / (a + b + c - a_ref)"],
        ["Threat Score (CSI)", csi.toFixed(4), "a / (a + b + c)"],
        ["Random-chance hits (a_ref)", aRef.toFixed(2), "(a+b)(a+c)/N"],
        ["Counts (TP,FP,FN,TN)", `${a}, ${b}, ${c}, ${d}`, Number.isFinite(n) ? `N = ${n}` : "N exceeds finite range (scaled counts used)"],
      ],
    },
  });
}
