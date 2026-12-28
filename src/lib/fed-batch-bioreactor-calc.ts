// Fed-Batch Bioreactor Exponential Feed, IVCD/qP & Osmolality Calculator (Roadmap D4-51).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type ExpFeedResult =
  | {
      ok: true;
      f0LPerHr: number;
      fEndLPerHr: number;
      cumulativeFeedL: number;
      finalVolL: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeExponentialFeed(input: {
  x0GL: number;
  v0L: number;
  muPerHr: number;
  yieldGPerG: number;
  feedConcGL: number;
  durationHr: number;
}): ExpFeedResult {
  const { x0GL, v0L, muPerHr, yieldGPerG, feedConcGL, durationHr } = input;
  if (
    !Number.isFinite(x0GL) ||
    !Number.isFinite(v0L) ||
    !Number.isFinite(muPerHr) ||
    !Number.isFinite(yieldGPerG) ||
    !Number.isFinite(feedConcGL) ||
    !Number.isFinite(durationHr)
  ) {
    return { ok: false, error: "All exponential feed inputs must be finite numbers." };
  }
  if (
    x0GL <= 0 ||
    v0L <= 0 ||
    muPerHr <= 0 ||
    yieldGPerG <= 0 ||
    feedConcGL <= 0 ||
    durationHr <= 0
  ) {
    return { ok: false, error: "All feed parameters must be strictly positive." };
  }

  const f0LPerHr = (muPerHr * x0GL * v0L) / (yieldGPerG * feedConcGL);
  const expFactor = Math.exp(muPerHr * durationHr);
  if (!Number.isFinite(expFactor) || !Number.isFinite(f0LPerHr)) {
    return { ok: false, error: "Exponential feed result is out of range (overflow); check mu x duration." };
  }
  const fEndLPerHr = f0LPerHr * expFactor;
  const cumulativeFeedL = (f0LPerHr / muPerHr) * (expFactor - 1);
  const finalVolL = v0L + cumulativeFeedL;
  // Sweep 181 guarded expFactor/f0 only; the products can still overflow.
  if (![fEndLPerHr, cumulativeFeedL, finalVolL].every(Number.isFinite)) {
    return { ok: false, error: "Exponential feed result is out of range (overflow); check magnitudes." };
  }

  return {
    ok: true,
    f0LPerHr,
    fEndLPerHr,
    cumulativeFeedL,
    finalVolL,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Initial feed rate (F₀)", (f0LPerHr * 1000).toFixed(2), "mL/h"],
        ["End feed rate (F_end)", (fEndLPerHr * 1000).toFixed(2), "mL/h"],
        ["Cumulative feed", cumulativeFeedL.toFixed(3), "L"],
        ["Final volume", finalVolL.toFixed(3), "L"],
      ],
    },
  };
}

export type IvcdQpResult =
  | {
      ok: true;
      ivcd: number;
      qpPgCellDay: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function parseVcdPoints(
  text: string,
): { ok: true; points: { day: number; vcdMCellsMl: number }[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const points: { day: number; vcdMCellsMl: number }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (parts.length !== 2) {
      if (i === 0 && parts.every((t) => parseStrictFinite(t) === null)) continue;
      return { ok: false, error: `Line ${i + 1}: expected "day, VCD".` };
    }
    const d = parseStrictFinite(parts[0]);
    const v = parseStrictFinite(parts[1]);
    if (d === null || v === null) {
      // Header only when both tokens are non-numeric; "0, bad" is a
      // corrupt first data row, not a header.
      if (i === 0 && parts.every((t) => parseStrictFinite(t) === null)) continue;
      return { ok: false, error: `Line ${i + 1}: invalid numeric value.` };
    }
    points.push({ day: d, vcdMCellsMl: v });
  }
  return { ok: true, points };
}

export function computeIvcdQp(
  points: { day: number; vcdMCellsMl: number }[],
  finalTiterMgL: number,
): IvcdQpResult {
  if (!Number.isFinite(finalTiterMgL) || finalTiterMgL < 0) {
    return { ok: false, error: "Final titer must be a finite number ≥ 0 mg/L." };
  }
  if (points.length < 2) {
    return { ok: false, error: "At least 2 (day, VCD) points are required." };
  }
  for (const pt of points) {
    if (!Number.isFinite(pt.day) || !Number.isFinite(pt.vcdMCellsMl) || pt.vcdMCellsMl < 0) {
      return { ok: false, error: "Days must be finite and VCD must be ≥ 0." };
    }
  }
  const sorted = [...points].sort((a, b) => a.day - b.day);
  let ivcd = 0;
  for (let i = 0; i < sorted.length - 1; i++) {
    const dt = sorted[i + 1].day - sorted[i].day;
    if (dt < 0) return { ok: false, error: "Days must be monotonically non-decreasing." };
    ivcd += 0.5 * (sorted[i].vcdMCellsMl + sorted[i + 1].vcdMCellsMl) * dt;
  }
  if (!(ivcd > 0)) {
    return { ok: false, error: "Integrated viable cell density (IVCD) must be > 0." };
  }
  // 1 mg/L = 1e6 pg/mL; divided by 1e6 cells*day/mL = pg/cell/day
  const qpPgCellDay = finalTiterMgL / ivcd;
  if (!Number.isFinite(ivcd) || !Number.isFinite(qpPgCellDay)) {
    return { ok: false, error: "IVCD/qP result is out of range (overflow); check magnitudes." };
  }

  return {
    ok: true,
    ivcd,
    qpPgCellDay,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["IVCD (trapezoidal)", ivcd.toFixed(2), "10⁶ cells·day/mL"],
        ["Final titer", finalTiterMgL.toFixed(1), "mg/L"],
        ["Specific productivity (qP)", qpPgCellDay.toFixed(2), "pg/cell/day"],
      ],
    },
  };
}

export type OsmBalanceResult =
  | {
      ok: true;
      finalVolL: number;
      finalOsm: number;
      hyperOsmWarning: boolean;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeOsmolalityBalance(input: {
  cultureVolL: number;
  cultureOsm: number;
  feedVolL: number;
  feedOsm: number;
}): OsmBalanceResult {
  const { cultureVolL, cultureOsm, feedVolL, feedOsm } = input;
  if (
    !Number.isFinite(cultureVolL) ||
    !Number.isFinite(cultureOsm) ||
    !Number.isFinite(feedVolL) ||
    !Number.isFinite(feedOsm)
  ) {
    return { ok: false, error: "All osmolality balance inputs must be finite numbers." };
  }
  if (cultureVolL <= 0 || cultureOsm < 0 || feedVolL < 0 || feedOsm < 0) {
    return { ok: false, error: "Culture volume > 0 and osmolalities/feed volume ≥ 0 required." };
  }

  const finalVolL = cultureVolL + feedVolL;
  const finalOsm = (cultureVolL * cultureOsm + feedVolL * feedOsm) / finalVolL;
  if (!Number.isFinite(finalVolL) || !Number.isFinite(finalOsm)) {
    return { ok: false, error: "Osmolality result is out of range (overflow); check magnitudes." };
  }
  const hyperOsmWarning = finalOsm > 400;

  return {
    ok: true,
    finalVolL,
    finalOsm,
    hyperOsmWarning,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Final volume", `${finalVolL.toFixed(3)} L`, "Culture + feed"],
        ["Final osmolality", `${finalOsm.toFixed(1)} mOsm/kg`, hyperOsmWarning ? "HYPEROSMOLAR (>400)" : "In range (≤400)"],
      ],
    },
  };
}
