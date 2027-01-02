// Austin & Colwell (1977) arcsin binary agreement (2/pi)*asin(sqrt((a+d)/N)) (Roadmap S2-462).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseAustinColwellText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 agreement table)." };
  const [a, b, c, d] = tokens.map(strictNum);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeAustinColwell(input: { a: number; b: number; c: number; d: number }): Result<{
  austinColwell: number; pMatch: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const s = Math.max(a, b, c, d);
  if (s <= 0) return { ok: false, error: "Total count N = a+b+c+d must be > 0." };
  const aa = a / s; const bb = b / s; const cc = c / s; const dd = d / s;
  const nn = aa + bb + cc + dd;
  const pMatch = Math.max(0, Math.min(1, (aa + dd) / nn));
  const austinColwell = (2 / Math.PI) * Math.asin(Math.sqrt(pMatch));
  return finiteOk({
    ok: true, austinColwell, pMatch,
    tableData: {
      columns: ["Austin-Colwell Metric", "Value", "Notes"],
      rows: [
        ["Austin-Colwell index (AC)", austinColwell.toFixed(4), "(2/pi) * asin(sqrt((a+d)/N)), range [0, 1]"],
        ["Simple matching proportion", pMatch.toFixed(4), "(a + d) / N"],
        ["2x2 Counts (a,b,c,d)", `${String(a)}, ${String(b)}, ${String(c)}, ${String(d)}`, "Variance-stabilized arcsin agreement"],
      ],
    },
  });
}
