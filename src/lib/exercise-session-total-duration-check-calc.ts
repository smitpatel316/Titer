// Batch 226: Total exercise duration from whole session count and minutes per session, plus whole session count from total duration and minutes per session.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
// Exact integer results must not round at 6 sig figs (sweep208:
// 1234567 -> "1234570"); non-integers keep 6 sig figs.
const fmt = (x: number): string => Number.isInteger(x) ? String(x) : String(Number(x.toPrecision(6)));
// Whole-count tolerance is scale-aware: an absolute epsilon would
// reject exact large whole counts below one float ulp (sweep207).
const isWhole = (x: number): boolean => Math.abs(x - Math.round(x)) <= Math.max(1e-9, 8 * Number.EPSILON * Math.abs(x));

export function computeEstTotal(input: { sessionCount?: number, minutesPerSession?: number }): Result<{ totalDurationMinutes: number; tableData: TableData }> {
  const sessionCount = input?.sessionCount ?? 12, minutesPerSession = input?.minutesPerSession ?? 45;
  if (!(Number.isInteger(sessionCount) && sessionCount >= 0 && sessionCount <= 10000000 && typeof minutesPerSession === "number" && minutesPerSession >= 0 && minutesPerSession <= 100000 && sessionCount * minutesPerSession <= 1000000000000))
    return { ok: false, error: "Require a whole session count in [0, 10000000], minutes per session in [0, 100000], and an implied total duration <= 1000000000000 minutes." };
  const totalDurationMinutes = sessionCount * minutesPerSession;
  return finiteOk({ ok: true, totalDurationMinutes, tableData: { columns: ["Exercise Session Total Duration", "Value"], rows: [["Total exercise duration (minutes)", fmt(totalDurationMinutes)]] } });
}
export function computeEstSessions(input: { totalDurationMinutes?: number, minutesPerSession?: number }): Result<{ sessionCount: number; tableData: TableData }> {
  const totalDurationMinutes = input?.totalDurationMinutes ?? 540, minutesPerSession = input?.minutesPerSession ?? 45;
  if (!(totalDurationMinutes >= 0 && totalDurationMinutes <= 1000000000000 && minutesPerSession > 0 && minutesPerSession <= 100000 && totalDurationMinutes / minutesPerSession <= 10000000 && isWhole(totalDurationMinutes / minutesPerSession)))
    return { ok: false, error: "Require total exercise duration in [0, 1000000000000] minutes, minutes per session in (0, 100000], and an implied whole session count <= 10000000." };
  const sessionCount = Math.round(totalDurationMinutes / minutesPerSession);
  return finiteOk({ ok: true, sessionCount, tableData: { columns: ["Exercise Session Total Duration", "Value"], rows: [["Session count", String(sessionCount)]] } });
}
