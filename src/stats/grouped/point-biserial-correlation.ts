// Point-biserial correlation between a binary group and a continuous
// value, with group means and the equivalent t statistic (Roadmap S2-261).
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export interface GroupValue { group: number; value: number }
export function parseGroupValueText(raw: string): Result<{ rows: GroupValue[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows: GroupValue[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === 0 && /^group\s*[,;\t ]\s*value$/i.test(lines[i])) continue;
    const parts = lines[i].split(/[,;\t ]+/).filter(Boolean);
    if (parts.length !== 2 || parts.some((p) => !Number.isFinite(Number(p)) || /^[+-]?(nan|inf)/i.test(p)))
      return { ok: false, error: `Row ${i + 1} must be group (0/1), value.` };
    rows.push({ group: Number(parts[0]), value: Number(parts[1]) });
  }
  if (rows.length < 4) return { ok: false, error: "Provide at least 4 rows." };
  return { ok: true, rows };
}
export interface PointBiserialResult {
  n: number; n1: number; mean0: number; mean1: number;
  rPb: number; tStat: number; tableData: TableData;
}
export function computePointBiserial(input: { rows: GroupValue[] }): Result<PointBiserialResult> {
  const rows = input?.rows;
  if (!Array.isArray(rows) || rows.length < 4) return { ok: false, error: "Provide at least 4 rows." };
  if (rows.length > 50000) return { ok: false, error: "At most 50000 rows are supported." };
  if (rows.some((r) => (r?.group !== 0 && r?.group !== 1) || !Number.isFinite(r?.value)))
    return { ok: false, error: "Group must be 0 or 1 and value finite." };
  const g1 = rows.filter((r) => r.group === 1), g0 = rows.filter((r) => r.group === 0);
  if (g1.length < 2 || g0.length < 2) return { ok: false, error: "Each group needs at least 2 rows." };
  const scale = rows.reduce((a, r) => Math.max(a, Math.abs(r.value)), 0);
  if (!(scale > 0)) return { ok: false, error: "Values are all zero; correlation is undefined." };
  const scaled = rows.map((r) => ({ group: r.group, v: r.value / scale }));
  const mean = (a: { v: number }[]) => a.reduce((x, r) => x + r.v, 0) / a.length;
  const m1s = mean(scaled.filter((r) => r.group === 1));
  const m0s = mean(scaled.filter((r) => r.group === 0));
  const mAll = mean(scaled);
  const sdPop = Math.sqrt(scaled.reduce((a, r) => a + (r.v - mAll) ** 2, 0) / scaled.length);
  if (!(sdPop > 0)) return { ok: false, error: "Values are constant; correlation is undefined." };
  const p = g1.length / rows.length, q = 1 - p;
  const rPb = ((m1s - m0s) / sdPop) * Math.sqrt(p * q);
  if (!Number.isFinite(rPb) || Math.abs(rPb) >= 1)
    return { ok: false, error: "Point-biserial r is not finite/in range; check inputs." };
  const tStat = rPb * Math.sqrt((rows.length - 2) / (1 - rPb * rPb));
  const mean0 = m0s * scale, mean1 = m1s * scale;
  if (![mean0, mean1, tStat].every(Number.isFinite))
    return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, n: rows.length, n1: g1.length, mean0, mean1, rPb, tStat, tableData: {
    columns: ["Point-biserial correlation", "Value"],
    rows: [["Rows (group 1)", `${rows.length} (${g1.length})`],
      ["Mean group 0 / group 1", `${mean0.toPrecision(5)} / ${mean1.toPrecision(5)}`],
      ["Point-biserial r", rPb.toPrecision(5)],
      ["t statistic (df n-2)", tStat.toPrecision(4)],
      ["Note", "r_pb = (M1-M0)/s * sqrt(pq), s = population SD of all values"]],
  } };
}
