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
  const scale = Math.max(a, b, c, d);
  if (scale <= 0) return { ok: false, error: "All 4 marginals (a+b, c+d, a+c, b+d) must be > 0." };
  const [A, B, C, D] = [a / scale, b / scale, c / scale, d / scale];
  const r1 = A + B; const r2 = C + D; const c1 = A + C; const c2 = B + D;
  if (r1 <= 0 || r2 <= 0 || c1 <= 0 || c2 <= 0) {
    return { ok: false, error: "All 4 marginals (a+b, c+d, a+c, b+d) must be > 0." };
  }
  // Factorized det/marginal-product ratios: forming A*D or r1*c2
  // directly underflows to 0/0 when cells span >~150 orders of
  // magnitude (e.g. a=1,b=0,c=1e200,d=1 must give C7=1). Each
  // factor below is in [0,1]. det>=0: C7 = det/min(r1*c2, c1*r2)
  // = max of the two ratios; det<0: C7 = det/min(r1*c1, r2*c2)
  // = min of the two (negative) ratios.
  const detOver = (x: number, y: number, u: number, v: number) =>
    (A / x) * (D / y) - (B / u) * (C / v);
  const detSign = Math.sign(
    (a > 0 && d > 0 ? Math.log(a) + Math.log(d) : -Infinity) -
    (b > 0 && c > 0 ? Math.log(b) + Math.log(c) : -Infinity),
  );
  const coleC7 = Math.max(-1, Math.min(1, detSign >= 0
    ? Math.max(detOver(r1, c2, r1, c2), detOver(c1, r2, c1, r2))
    : Math.min(detOver(r1, c1, r1, c1), detOver(r2, c2, r2, c2))));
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
