// Hamann matching coefficient ((a+d)-(b+c))/(a+b+c+d) (Roadmap S2-430).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseHamannText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d." };
  const [a, b, c, d] = tokens.map(Number);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeHamannSim(input: { a: number; b: number; c: number; d: number }): Result<{
  hamannH: number; n: number | null; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const m = Math.max(a, b, c, d);
  if (m <= 0) return { ok: false, error: "Total count a + b + c + d must be > 0." };
  const [as, bs, cs, ds] = [a / m, b / m, c / m, d / m];
  const hamannH = (as + ds - (bs + cs)) / (as + bs + cs + ds);
  const nRaw = a + b + c + d;
  const n = Number.isFinite(nRaw) ? nRaw : null;
  return finiteOk({
    ok: true, hamannH, n,
    tableData: {
      columns: ["Hamann Coefficient", "Value", "Notes"],
      rows: [
        ["Hamann (H)", hamannH.toFixed(4), "((a + d) - (b + c)) / n in [-1, 1]"],
        ["Total N", n === null ? ">1.79e308" : String(n), `Counts (${a}, ${b}, ${c}, ${d})`],
      ],
    },
  });
}
