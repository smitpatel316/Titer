// Number needed to treat/harm from control and experimental event
// rates: ARR, relative risk reduction and NNT (Roadmap S2-267).
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export interface NntInput { controlRate: number; experimentalRate: number }
export function parseNntText(raw: string): Result<NntInput> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === 0 && /^control\s*[,;\t ]\s*experimental$/i.test(lines[i])) continue;
    const parts = lines[i].split(/[,;\t ]+/).filter(Boolean);
    if (parts.length !== 2 || parts.some((p) => !Number.isFinite(Number(p)) || /^[+-]?(nan|inf)/i.test(p)))
      return { ok: false, error: `Row ${i + 1} must be control rate, experimental rate.` };
    rows.push(parts.map(Number));
  }
  if (rows.length !== 1) return { ok: false, error: "Provide exactly one row: control, experimental." };
  return { ok: true, controlRate: rows[0][0], experimentalRate: rows[0][1] };
}
export interface NntResult {
  arr: number; rrr: number | null; nnt: number | null;
  label: string; tableData: TableData;
}
export function computeNntArr(input: NntInput): Result<NntResult> {
  const { controlRate: cer, experimentalRate: eer } = input ?? ({} as NntInput);
  if (![cer, eer].every((p) => Number.isFinite(p) && p >= 0 && p <= 1))
    return { ok: false, error: "Event rates must lie in [0, 1] (proportions, not %). " };
  const arr = cer - eer;
  const rrr = cer > 0 ? arr / cer : null;
  const nnt = arr === 0 ? null : 1 / Math.abs(arr);
  const label = arr > 0 ? "NNT (benefit)" : arr < 0 ? "NNH (harm)" : "no difference";
  if (!Number.isFinite(arr) || (nnt !== null && !Number.isFinite(nnt)))
    return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, arr, rrr, nnt, label, tableData: {
    columns: ["NNT from event rates", "Value"],
    rows: [["Absolute risk reduction (CER-EER)", arr.toPrecision(4)],
      ["Relative risk reduction", rrr === null ? "n/a (control rate 0)" : rrr.toPrecision(4)],
      [label, nnt === null ? "infinite (no difference)" : nnt.toPrecision(4)],
      ["Note", "NNT = 1/|ARR|; round up to the next whole patient when reporting; baseline risk drives NNT"]],
  } };
}
