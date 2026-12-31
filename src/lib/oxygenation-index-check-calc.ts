// Batch 218: SpO2/FiO2 ratio and oxygenation index.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const pct = (x: number) => Number.isFinite(x) && x > 0 && x <= 100;

export function computeOxySfRatio(input: { spo2Pct?: number; fio2Pct?: number }): Result<{ sfRatio: number; status: string; tableData: TableData }> {
  const spo2 = input?.spo2Pct ?? 94, fio2 = input?.fio2Pct ?? 40;
  if (!pct(spo2) || !pct(fio2) || fio2 < 21)
    return { ok: false, error: "Require spo2Pct in (0, 100] and fio2Pct in [21, 100]." };
  const sfRatio = spo2 / (fio2 / 100);
  const band = sfRatio > 315 ? "ABOVE 315 (mild/no ARDS band)" : sfRatio > 235 ? "235-315 band" : sfRatio > 150 ? "150-235 band" : "<= 150 band";
  // S/F is validated against P/F only at SpO2 <= 97%; above that the
  // dissociation curve plateaus and S/F overstates oxygenation.
  const status = spo2 > 97 ? `${band} — CAUTION: SpO2 > 97%, S/F not validated on the plateau; use P/F` : band;
  return finiteOk({ ok: true, sfRatio, status, tableData: { columns: ["S/F Ratio", "Value"], rows: [["S/F ratio", sfRatio.toFixed(0)], ["Band", status]] } });
}

export function computeOxyIndex(input: { meanAirwayPressureCmH2o?: number; fio2Pct?: number; pao2MmHg?: number }): Result<{ oxygenationIndex: number; tableData: TableData }> {
  const map = input?.meanAirwayPressureCmH2o ?? 12, fio2 = input?.fio2Pct ?? 60, pao2 = input?.pao2MmHg ?? 80;
  if (!Number.isFinite(map) || map <= 0 || map > 100 || !pct(fio2) || fio2 < 21 || !Number.isFinite(pao2) || pao2 <= 0 || pao2 > 1000)
    return { ok: false, error: "Require meanAirwayPressureCmH2o in (0, 100], fio2Pct in [21, 100], pao2MmHg in (0, 1000]." };
  const oxygenationIndex = (map * (fio2 / 100) * 100) / pao2;
  return finiteOk({ ok: true, oxygenationIndex, tableData: { columns: ["Oxygenation Index", "Value"], rows: [["OI", oxygenationIndex.toFixed(1)]] } });
}
