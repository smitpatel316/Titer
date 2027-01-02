// Fager & McGowan (1963) sample-size-adjusted affinity index a/sqrt((a+b)(a+c)) - 1/(2*sqrt(max(a+b,a+c))) (Roadmap S2-466).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210 display: never render a small real result as 0.0000.
const fmtSig = (v: number): string =>
  v !== 0 && Math.abs(v) < 0.00005 ? v.toExponential(3) : Math.abs(v) >= 1000000 ? v.toExponential(4) : v.toFixed(4);

// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseFagerMcGowanText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 co-occurrence table)." };
  const [a, b, c, d] = tokens.map(strictNum);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeFagerMcGowan(input: { a: number; b: number; c: number; d: number }): Result<{
  fagerMcGowan: number; ochiaiBase: number; sizePenalty: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const s = Math.max(a, b, c, d);
  if (s <= 0) return { ok: false, error: "Total count N = a+b+c+d must be > 0." };
  const aa = a / s; const bb = b / s; const cc = c / s;
  const r1 = aa + bb;
  const c1 = aa + cc;
  if (r1 <= 0 || c1 <= 0) {
    return { ok: false, error: "Positive marginals (a+b) and (a+c) must both be > 0." };
  }
  const ochiaiBase = Math.sqrt((aa / r1) * (aa / c1));
  const sizePenalty = 1 / (2 * Math.sqrt(Math.max(r1, c1)) * Math.sqrt(s));
  const fagerMcGowan = ochiaiBase - sizePenalty;
  return finiteOk({
    ok: true, fagerMcGowan, ochiaiBase, sizePenalty,
    tableData: {
      columns: ["Fager-McGowan Metric", "Value", "Notes"],
      rows: [
        ["Fager-McGowan affinity (FM)", fmtSig(fagerMcGowan), "Ochiai - 1/(2*sqrt(max(a+b, a+c)))"],
        ["Geometric mean overlap", fmtSig(ochiaiBase), "a / sqrt((a+b)(a+c))"],
        ["Sample-size correction", fmtSig(sizePenalty), "1 / (2 * sqrt(max(a+b, a+c)))"],
        ["2x2 Counts (a,b,c,d)", `${String(a)}, ${String(b)}, ${String(c)}, ${String(d)}`, "Affinity >= 0.5 recurrent group threshold"],
      ],
    },
  });
}
