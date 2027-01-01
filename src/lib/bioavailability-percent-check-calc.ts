// Batch 224: Bioavailability percent from oral and intravenous AUC at equal doses, plus oral AUC from bioavailability percent and intravenous AUC.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeBavPercent(input: { oralAuc?: number, intravenousAuc?: number }): Result<{ percent: number; tableData: TableData }> {
  const oralAuc = input?.oralAuc ?? 80, intravenousAuc = input?.intravenousAuc ?? 100;
  if (!(oralAuc >= 0 && oralAuc <= 1000000000 && intravenousAuc > 0 && intravenousAuc <= 1000000000))
    return { ok: false, error: "Require oral AUC in [0, 1000000000] and intravenous AUC in (0, 1000000000]." };
  let percent = 100 * oralAuc / intravenousAuc;
  if (percent > 10000 * (1 + 1e-9)) return { ok: false, error: "Implied bioavailability percent exceeds the supported maximum 10000." };
  percent = Math.min(percent, 10000);
  return finiteOk({ ok: true, percent, tableData: { columns: ["Bioavailability Percent", "Value"], rows: [["Bioavailability (%)", fmt(percent)]] } });
}
export function computeBavOralAuc(input: { percent?: number, intravenousAuc?: number }): Result<{ oralAuc: number; tableData: TableData }> {
  const percent = input?.percent ?? 80, intravenousAuc = input?.intravenousAuc ?? 100;
  if (!(percent >= 0 && percent <= 10000 && intravenousAuc > 0 && intravenousAuc <= 1000000000))
    return { ok: false, error: "Require bioavailability percent in [0, 10000] and intravenous AUC in (0, 1000000000]." };
  let oralAuc = percent / 100 * intravenousAuc;
  if (oralAuc > 1000000000 * (1 + 1e-9)) return { ok: false, error: "Implied oral AUC exceeds the supported maximum 1000000000." };
  oralAuc = Math.min(oralAuc, 1000000000);
  return finiteOk({ ok: true, oralAuc, tableData: { columns: ["Bioavailability Percent", "Value"], rows: [["Oral AUC", fmt(oralAuc)]] } });
}
