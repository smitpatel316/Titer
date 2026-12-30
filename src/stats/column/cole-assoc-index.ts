// Cole's C7 interspecific association coefficient from 2x2 counts (Roadmap S2-442).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseColeAssocText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 table cells)." };
  const [a, b, c, d] = tokens.map(Number);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeColeAssoc(input: { a: number; b: number; c: number; d: number }): Result<{
  coleC7: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const r1 = a + b; const r2 = c + d; const c1 = a + c; const c2 = b + d;
  if (r1 <= 0 || r2 <= 0 || c1 <= 0 || c2 <= 0) {
    return { ok: false, error: "All 4 marginals (a+b, c+d, a+c, b+d) must be > 0." };
  }
  const det = a * d - b * c;
  const denom = det >= 0 ? Math.min(r1 * c2, c1 * r2) : Math.min(r1 * c1, r2 * c2);
  const coleC7 = Math.max(-1, Math.min(1, det / denom));
  return finiteOk({
    ok: true, coleC7,
    tableData: {
      columns: ["Cole C7 Association Metric", "Value", "Notes"],
      rows: [
        ["Cole's C7 coefficient", coleC7.toFixed(4), "Normalized (ad-bc) / max_cov in [-1, +1]"],
        ["2x2 Counts (a,b,c,d)", `${a}, ${b}, ${c}, ${d}`, "Cole (1949) interspecific association"],
      ],
    },
  });
}
