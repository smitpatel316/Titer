// CLSI EP05-A3 Nested Day × Replicate Precision Analysis (Roadmap S2-143).
import { centralChiSquareQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type Ep05Row = {
  day: string;
  value: number;
};

export function parseEp05Text(
  text: string,
): { ok: true; rows: Ep05Row[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const rows: Ep05Row[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(",").map((s) => s.trim());
    if (parts.length !== 2) {
      return { ok: false, error: `Line ${i + 1} must be: day, value.` };
    }
    if (
      i === 0 &&
      !/^-?\d/.test(parts[1]) &&
      /[a-zA-Z]/.test(parts[1]) &&
      !/^(nan|inf)/i.test(parts[1])
    ) {
      continue;
    }
    const day = parts[0];
    if (!day) return { ok: false, error: `Line ${i + 1} day label is required.` };
    const value = parseStrictFinite(parts[1]);
    if (value === null) {
      return { ok: false, error: `Line ${i + 1} value must be a finite number.` };
    }
    rows.push({ day, value });
  }
  if (rows.length === 0) {
    return { ok: false, error: "No valid precision rows found." };
  }
  return { ok: true, rows };
}

export type ClsiEp05Result =
  | {
      ok: true;
      nDays: number;
      totalN: number;
      grandMean: number;
      msBetween: number;
      msWithin: number;
      n0: number;
      dfRepeat: number;
      dfWithinLab: number;
      sdRepeat: number;
      sdBetweenDay: number;
      sdWithinLab: number;
      cvRepeatPct: number | null;
      cvWithinLabPct: number | null;
      ciRepeatLow: number;
      ciRepeatHigh: number;
      ciWithinLabLow: number;
      ciWithinLabHigh: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeClsiEp05Precision(rows: Ep05Row[]): ClsiEp05Result {
  if (!Array.isArray(rows) || rows.length < 6) {
    return { ok: false, error: "At least 6 observations across ≥ 3 days are required." };
  }
  const byDay = new Map<string, number[]>();
  let totalSum = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const day = (r.day ?? "").trim();
    if (!day) return { ok: false, error: `Row ${i + 1} day label cannot be empty.` };
    if (!Number.isFinite(r.value)) return { ok: false, error: `Row ${i + 1} value must be finite.` };
    const list = byDay.get(day) ?? [];
    list.push(r.value);
    byDay.set(day, list);
    totalSum += r.value;
  }

  const k = byDay.size;
  if (k < 3) {
    return { ok: false, error: "At least 3 distinct days are required." };
  }
  for (const [day, vals] of byDay.entries()) {
    if (vals.length < 2) {
      return { ok: false, error: `Day "${day}" must have at least 2 replicates.` };
    }
  }

  const N = rows.length;
  const grandMean = totalSum / N;
  let ssB = 0;
  let ssW = 0;
  let sumNkSq = 0;
  for (const vals of byDay.values()) {
    const nk = vals.length;
    sumNkSq += nk * nk;
    const meanK = vals.reduce((a, b) => a + b, 0) / nk;
    ssB += nk * (meanK - grandMean) ** 2;
    for (const v of vals) {
      ssW += (v - meanK) ** 2;
    }
  }

  const dfB = k - 1;
  const dfW = N - k;
  const msB = ssB / dfB;
  const msW = ssW / dfW;
  if (!(ssB + ssW > 0)) {
    return { ok: false, error: "Observations are constant; variance components are zero." };
  }

  const n0 = (N - sumNkSq / N) / dfB;
  const vRepeat = msW;
  const vBetweenDay = Math.max(0, (msB - msW) / n0);
  const vWithinLab = vRepeat + vBetweenDay;

  let dfWithinLab = dfW;
  if (msB > msW) {
    const a1 = 1 / n0;
    const a2 = 1 - a1;
    const t1 = a1 * msB;
    const t2 = a2 * msW;
    const den = (t1 * t1) / dfB + (t2 * t2) / dfW;
    if (den > 0) {
      dfWithinLab = ((t1 + t2) * (t1 + t2)) / den;
    }
  }

  const sdRepeat = Math.sqrt(vRepeat);
  const sdBetweenDay = Math.sqrt(vBetweenDay);
  const sdWithinLab = Math.sqrt(vWithinLab);

  const cvRepeatPct = grandMean !== 0 ? (100 * sdRepeat) / Math.abs(grandMean) : null;
  const cvBetweenDayPct = grandMean !== 0 ? (100 * sdBetweenDay) / Math.abs(grandMean) : null;
  const cvWithinLabPct = grandMean !== 0 ? (100 * sdWithinLab) / Math.abs(grandMean) : null;

  const chiLowR = centralChiSquareQuantile(0.025, dfW);
  const chiHighR = centralChiSquareQuantile(0.975, dfW);
  const ciRepeatLow = Math.sqrt((dfW * vRepeat) / chiHighR);
  const ciRepeatHigh = Math.sqrt((dfW * vRepeat) / chiLowR);

  const chiLowWL = centralChiSquareQuantile(0.025, dfWithinLab);
  const chiHighWL = centralChiSquareQuantile(0.975, dfWithinLab);
  const ciWithinLabLow = Math.sqrt((dfWithinLab * vWithinLab) / chiHighWL);
  const ciWithinLabHigh = Math.sqrt((dfWithinLab * vWithinLab) / chiLowWL);
  if (![grandMean, msB, msW, sdRepeat, sdBetweenDay, sdWithinLab, ciRepeatHigh, ciWithinLabHigh].every(Number.isFinite)
    || ![cvRepeatPct, cvBetweenDayPct, cvWithinLabPct].every((v) => v === null || Number.isFinite(v))) {
    return { ok: false, error: "Observations overflow double precision; rescale units and retry." };
  }

  return {
    ok: true,
    nDays: k,
    totalN: N,
    grandMean,
    msBetween: msB,
    msWithin: msW,
    n0,
    dfRepeat: dfW,
    dfWithinLab,
    sdRepeat,
    sdBetweenDay,
    sdWithinLab,
    cvRepeatPct,
    cvWithinLabPct,
    ciRepeatLow,
    ciRepeatHigh,
    ciWithinLabLow,
    ciWithinLabHigh,
    tableData: {
      columns: ["Component", "SD", "%CV", "95% CI (SD)"],
      rows: [
        [
          "Repeatability (Within-Run)",
          sdRepeat.toFixed(4),
          cvRepeatPct !== null ? `${cvRepeatPct.toFixed(2)}%` : "—",
          `[${ciRepeatLow.toFixed(4)}, ${ciRepeatHigh.toFixed(4)}]`,
        ],
        [
          "Between-Day",
          sdBetweenDay.toFixed(4),
          cvBetweenDayPct !== null ? `${cvBetweenDayPct.toFixed(2)}%` : "—",
          `n₀ = ${n0.toFixed(2)}`,
        ],
        [
          "Within-Laboratory (Total)",
          sdWithinLab.toFixed(4),
          cvWithinLabPct !== null ? `${cvWithinLabPct.toFixed(2)}%` : "—",
          `[${ciWithinLabLow.toFixed(4)}, ${ciWithinLabHigh.toFixed(4)}]`,
        ],
      ],
    },
  };
}
