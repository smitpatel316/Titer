// Unmatched Finkelstein-Schoenfeld / Pocock Hierarchical Win Ratio with Bebu-Lachin U-Statistic Variance (Roadmap S2-173).
import type { TableData } from "../../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function normCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp(-0.5 * z * z);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + 1.330274429 * t))));
  return z >= 0 ? 1 - p : p;
}

export interface WinRatioPatient {
  arm: "T" | "C";
  tier1Time: number;
  tier1Event: 0 | 1;
  tier2Score: number;
}

export function parseWinRatioText(text: string): Result<{ patients: WinRatioPatient[] }> {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const patients: WinRatioPatient[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;]+/).map((p) => p.trim());
    if (parts.length !== 4) return { ok: false, error: `Row ${i + 1}: expected 4 columns (arm T/C, tier1Time, tier1Event 0/1, tier2Score).` };
    if (i === 0 && parts[0].toUpperCase() !== "T" && parts[0].toUpperCase() !== "C" && parseStrictFinite(parts[1]) === null) continue;
    const arm = parts[0].toUpperCase();
    if (arm !== "T" && arm !== "C") return { ok: false, error: `Row ${i + 1}: arm must be "T" or "C".` };
    const t = parseStrictFinite(parts[1]);
    const e = parseStrictFinite(parts[2]);
    const s = parseStrictFinite(parts[3]);
    if (t === null || t <= 0) return { ok: false, error: `Row ${i + 1}: tier1Time must be > 0.` };
    if (e !== 0 && e !== 1) return { ok: false, error: `Row ${i + 1}: tier1Event must be 0 or 1.` };
    if (s === null) return { ok: false, error: `Row ${i + 1}: tier2Score must be finite.` };
    patients.push({ arm, tier1Time: t, tier1Event: e, tier2Score: s });
  }
  if (patients.length < 4) return { ok: false, error: "Need at least 4 patients." };
  return { ok: true, patients };
}

/** Returns +1 if treated patient wins, -1 if control wins, 0 if tie. */
function comparePair(t: WinRatioPatient, c: WinRatioPatient): number {
  if (t.tier1Event === 1 && c.tier1Event === 1) {
    if (t.tier1Time > c.tier1Time) return 1;
    if (t.tier1Time < c.tier1Time) return -1;
  } else if (t.tier1Event === 1 && c.tier1Event === 0) {
    if (t.tier1Time < c.tier1Time) return -1;
  } else if (t.tier1Event === 0 && c.tier1Event === 1) {
    if (c.tier1Time < t.tier1Time) return 1;
  }
  // Tier 1 tied: compare tier2Score (higher is better)
  if (t.tier2Score > c.tier2Score) return 1;
  if (t.tier2Score < c.tier2Score) return -1;
  return 0;
}

export interface WinRatioResult {
  nTreated: number;
  nControl: number;
  wins: number;
  losses: number;
  ties: number;
  totalPairs: number;
  winRatio: number;
  winOdds: number;
  netBenefit: number;
  seLogWr: number;
  ciLo: number;
  ciHi: number;
  zScore: number;
  pValue: number;
  tableData: TableData;
}

export function computeWinRatioHierarchical(input: { patients: WinRatioPatient[] }): Result<WinRatioResult> {
  const { patients } = input ?? {};
  if (!Array.isArray(patients) || patients.length < 4) return { ok: false, error: "Provide at least 4 patients." };
  const treated: WinRatioPatient[] = [];
  const control: WinRatioPatient[] = [];
  for (const p of patients) {
    if (p.arm !== "T" && p.arm !== "C") return { ok: false, error: 'Each patient arm must be "T" or "C".' };
    if (!Number.isFinite(p.tier1Time) || p.tier1Time <= 0 || (p.tier1Event !== 0 && p.tier1Event !== 1) || !Number.isFinite(p.tier2Score)) {
      return { ok: false, error: "All patient fields must be valid finite values." };
    }
    if (p.arm === "T") treated.push(p);
    else control.push(p);
  }
  const nT = treated.length;
  const nC = control.length;
  if (nT < 2 || nC < 2) return { ok: false, error: "Need at least 2 patients in each arm (T and C)." };

  const totalPairs = nT * nC;
  let wins = 0;
  let losses = 0;
  let ties = 0;
  // Bebu-Lachin U-statistic kernels
  const wRow = new Float64Array(nT);
  const lRow = new Float64Array(nT);
  const wCol = new Float64Array(nC);
  const lCol = new Float64Array(nC);
  for (let i = 0; i < nT; i++) {
    for (let j = 0; j < nC; j++) {
      const k = comparePair(treated[i], control[j]);
      if (k === 1) {
        wins++;
        wRow[i]++;
        wCol[j]++;
      } else if (k === -1) {
        losses++;
        lRow[i]++;
        lCol[j]++;
      } else {
        ties++;
      }
    }
  }
  if (wins === 0 || losses === 0) {
    return { ok: false, error: "Win ratio requires at least 1 win and 1 loss across T×C pairs." };
  }
  const pW = wins / totalPairs;
  const pL = losses / totalPairs;
  const winRatio = pW / pL;
  const winOdds = (wins + 0.5 * ties) / (losses + 0.5 * ties);
  const netBenefit = (wins - losses) / totalPairs;

  // Bebu & Lachin (2016) asymptotic covariance of (pW, pL)
  let sWW1 = 0; let sLL1 = 0; let sWL1 = 0;
  for (let i = 0; i < nT; i++) {
    const rw = wRow[i] / nC - pW;
    const rl = lRow[i] / nC - pL;
    sWW1 += rw * rw;
    sLL1 += rl * rl;
    sWL1 += rw * rl;
  }
  sWW1 /= nT - 1; sLL1 /= nT - 1; sWL1 /= nT - 1;

  let sWW2 = 0; let sLL2 = 0; let sWL2 = 0;
  for (let j = 0; j < nC; j++) {
    const cw = wCol[j] / nT - pW;
    const cl = lCol[j] / nT - pL;
    sWW2 += cw * cw;
    sLL2 += cl * cl;
    sWL2 += cw * cl;
  }
  sWW2 /= nC - 1; sLL2 /= nC - 1; sWL2 /= nC - 1;

  const varW = sWW1 / nT + sWW2 / nC;
  const varL = sLL1 / nT + sLL2 / nC;
  const covWL = sWL1 / nT + sWL2 / nC;
  const varLogWr = varW / (pW * pW) + varL / (pL * pL) - (2 * covWL) / (pW * pL);
  if (!(varLogWr > 0) || !Number.isFinite(varLogWr))
    return { ok: false, error: "Bebu-Lachin variance estimate is zero (every patient has identical win/loss proportions); no finite SE/CI exists." };
  const seLogWr = Math.sqrt(varLogWr);
  const logWr = Math.log(winRatio);
  const ciLo = Math.exp(logWr - 1.959964 * seLogWr);
  const ciHi = Math.exp(logWr + 1.959964 * seLogWr);
  const zScore = logWr / seLogWr;
  const pValue = Math.min(1, 2 * (1 - normCdf(Math.abs(zScore))));

  const tableData: TableData = {
    columns: ["Metric", "Value", "Note"],
    rows: [
      ["Win Ratio (W/L)", winRatio.toFixed(3), `95% CI [${ciLo.toFixed(3)}, ${ciHi.toFixed(3)}]`],
      ["Win Odds", winOdds.toFixed(3), `${wins}W / ${losses}L / ${ties}T`],
      ["Net Benefit", netBenefit.toFixed(3), `${totalPairs} pairs (${nT}T×${nC}C)`],
      ["SE(ln WR)", seLogWr.toFixed(4), "Bebu–Lachin U-stat"],
      ["z / two-sided p", `${zScore.toFixed(3)} / ${pValue < 0.0001 ? "<0.0001" : pValue.toFixed(4)}`, "H₀: WR = 1"],
    ],
  };

  return {
    ok: true, nTreated: nT, nControl: nC, wins, losses, ties, totalPairs,
    winRatio, winOdds, netBenefit, seLogWr, ciLo, ciHi, zScore, pValue, tableData,
  };
}
