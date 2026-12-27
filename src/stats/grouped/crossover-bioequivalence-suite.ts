// 2×2 Crossover Bioequivalence Suite (ABE & EMA RSABE) (Roadmap S2-101).
import { centralTQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export interface CrossoverRow {
  sequence: "RT" | "TR";
  p1: number;
  p2: number;
}

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseCrossoverRows(
  text: string,
): { ok: true; rows: CrossoverRow[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) {
    return { ok: false, error: "Enter rows as: sequence (RT/TR), period1, period2." };
  }

  const rows: CrossoverRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (parts.length < 3) {
      if (i === 0 && /[a-zA-Z]/.test(lines[i])) continue;
      return { ok: false, error: `Line ${i + 1}: expected "sequence, period1, period2".` };
    }
    const seq = parts[0].toUpperCase();
    if (seq !== "RT" && seq !== "TR") {
      if (i === 0 && isNaN(Number(parts[1]))) continue;
      return { ok: false, error: `Line ${i + 1}: sequence must be RT or TR.` };
    }
    const p1 = parseStrictFinite(parts[1]);
    const p2 = parseStrictFinite(parts[2]);
    if (p1 === null || p2 === null) {
      return { ok: false, error: `Line ${i + 1}: period values must be finite numbers.` };
    }
    if (p1 <= 0 || p2 <= 0) {
      return { ok: false, error: `Line ${i + 1}: PK values must be strictly positive.` };
    }
    rows.push({ sequence: seq, p1, p2 });
  }
  if (rows.length === 0) {
    return { ok: false, error: "No valid crossover rows found." };
  }
  return { ok: true, rows };
}

function meanAndSs(vals: number[]): { mean: number; ss: number } {
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  let ss = 0;
  for (const v of vals) {
    const d = v - mean;
    ss += d * d;
  }
  return { mean, ss };
}

export type BioequivalenceResult =
  | {
      ok: true;
      nRT: number;
      nTR: number;
      df: number;
      gmrPct: number;
      ci90LowPct: number;
      ci90HighPct: number;
      cvIntraPct: number;
      abePass: boolean;
      scaledLowPct: number;
      scaledHighPct: number;
      rsabePass: boolean;
      verdict: string;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function analyzeCrossoverBioequivalence(rows: CrossoverRow[]): BioequivalenceResult {
  if (rows.length < 6) {
    return { ok: false, error: "At least 6 total subjects are required." };
  }
  const dRT: number[] = [];
  const dTR: number[] = [];
  for (const r of rows) {
    if (r.sequence !== "RT" && r.sequence !== "TR") {
      return { ok: false, error: "Sequence must be RT or TR." };
    }
    if (!Number.isFinite(r.p1) || !Number.isFinite(r.p2) || r.p1 <= 0 || r.p2 <= 0) {
      return { ok: false, error: "All Period 1 and Period 2 PK values must be positive." };
    }
    const diff = Math.log(r.p2) - Math.log(r.p1);
    if (r.sequence === "RT") dRT.push(diff);
    else dTR.push(diff);
  }
  const nRT = dRT.length;
  const nTR = dTR.length;
  if (nRT < 2 || nTR < 2) {
    return { ok: false, error: "At least 2 subjects are required in each sequence (RT and TR)." };
  }

  const statRT = meanAndSs(dRT);
  const statTR = meanAndSs(dTR);
  const df = nRT + nTR - 2;
  const delta = 0.5 * (statRT.mean - statTR.mean);
  const s2d = (statRT.ss + statTR.ss) / df;
  const s2w = s2d / 2;
  const cvIntraPct = 100 * Math.sqrt(Math.max(0, Math.exp(s2w) - 1));
  const seDelta = 0.5 * Math.sqrt(s2d * (1 / nRT + 1 / nTR));
  const tCrit = centralTQuantile(0.95, df);

  const gmrPct = 100 * Math.exp(delta);
  const ci90LowPct = 100 * Math.exp(delta - tCrit * seDelta);
  const ci90HighPct = 100 * Math.exp(delta + tCrit * seDelta);
  const abePass = ci90LowPct >= 80 && ci90HighPct <= 125;

  // EMA reference-scaled widened limits when CV_intra > 30% (capped at 50%)
  let scaledLowPct = 80;
  let scaledHighPct = 125;
  if (cvIntraPct > 30) {
    const cvCap = Math.min(cvIntraPct, 50);
    const sWR = Math.sqrt(Math.log(1 + (cvCap * cvCap) / 10000));
    scaledLowPct = 100 * Math.exp(-0.76 * sWR);
    scaledHighPct = 100 * Math.exp(0.76 * sWR);
  }
  const rsabePass =
    ci90LowPct >= scaledLowPct && ci90HighPct <= scaledHighPct && gmrPct >= 80 && gmrPct <= 125;

  const verdict = abePass
    ? "PASS (ABE 80–125%)"
    : rsabePass
      ? "PASS (RSABE Widened)"
      : "FAIL";

  const tableData: TableData = {
    columns: ["Metric", "Estimate", "Criterion / Notes"],
    rows: [
      ["GMR (Test / Ref)", `${gmrPct.toFixed(2)}%`, "Point estimate"],
      ["90% CI", `[${ci90LowPct.toFixed(2)}%, ${ci90HighPct.toFixed(2)}%]`, "80.00%–125.00% ABE"],
      ["Intra-subject CV", `${cvIntraPct.toFixed(2)}%`, `df = ${df} (${nRT} RT, ${nTR} TR)`],
      [
        "EMA Scaled Limits",
        `[${scaledLowPct.toFixed(2)}%, ${scaledHighPct.toFixed(2)}%]`,
        cvIntraPct > 30 ? "Widened (HV drug)" : "Standard 80–125%",
      ],
      ["Conclusion", verdict, "TOST α = 0.05"],
    ],
  };

  return {
    ok: true,
    nRT,
    nTR,
    df,
    gmrPct,
    ci90LowPct,
    ci90HighPct,
    cvIntraPct,
    abePass,
    scaledLowPct,
    scaledHighPct,
    rsabePass,
    verdict,
    tableData,
  };
}
