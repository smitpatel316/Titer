// Drug Combination Synergy (Bliss Independence & HSA Excess) (Roadmap S2-141).
import { centralTCdf, centralTQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type SynergyRow = {
  doseA: number;
  doseB: number;
  effA: number;
  effB: number;
  effAB: number;
};

export function parseCombinationMatrixText(
  text: string,
): { ok: true; rows: SynergyRow[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const rows: SynergyRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(",").map((s) => s.trim());
    if (parts.length !== 5) {
      return { ok: false, error: `Line ${i + 1} must be: doseA, doseB, effA, effB, effAB.` };
    }
    if (
      i === 0 &&
      !/^-?\d/.test(parts[0]) &&
      /[a-zA-Z]/.test(parts[0]) &&
      !/^(nan|inf)/i.test(parts[0])
    ) {
      continue;
    }
    const vals = parts.map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false, error: `Line ${i + 1} contains invalid numeric values.` };
    }
    const [doseA, doseB, effA, effB, effAB] = vals as number[];
    if (doseA <= 0 || doseB <= 0) {
      return { ok: false, error: `Line ${i + 1} doses must be > 0.` };
    }
    if ([effA, effB, effAB].some((e) => e < 0 || e > 1)) {
      return { ok: false, error: `Line ${i + 1} fractional inhibitions must lie in [0, 1].` };
    }
    rows.push({ doseA, doseB, effA, effB, effAB });
  }
  if (rows.length === 0) {
    return { ok: false, error: "No valid combination rows found." };
  }
  return { ok: true, rows };
}

export type SynergyPairResult = {
  doseA: number;
  doseB: number;
  blissExpected: number;
  blissExcess: number;
  hsaExcess: number;
};

export type DrugSynergyResult =
  | {
      ok: true;
      n: number;
      pairs: SynergyPairResult[];
      meanBlissExcess: number;
      sdBlissExcess: number;
      ciLow: number;
      ciHigh: number;
      tStat: number;
      pValue: number;
      meanHsaExcess: number;
      maxBlissExcess: number;
      verdict: "Synergistic" | "Antagonistic" | "Additive";
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeDrugSynergy(rows: SynergyRow[]): DrugSynergyResult {
  if (!Array.isArray(rows) || rows.length < 4) {
    return { ok: false, error: "At least 4 combination dose pairs are required." };
  }
  const pairs: SynergyPairResult[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (![r.doseA, r.doseB, r.effA, r.effB, r.effAB].every(Number.isFinite)) {
      return { ok: false, error: `Row ${i + 1} contains non-finite values.` };
    }
    if (r.doseA <= 0 || r.doseB <= 0) {
      return { ok: false, error: `Row ${i + 1} doses must be > 0.` };
    }
    if ([r.effA, r.effB, r.effAB].some((e) => e < 0 || e > 1)) {
      return { ok: false, error: `Row ${i + 1} fractional inhibitions must lie in [0, 1].` };
    }
    const blissExpected = r.effA + r.effB - r.effA * r.effB;
    const blissExcess = r.effAB - blissExpected;
    const hsaExcess = r.effAB - Math.max(r.effA, r.effB);
    pairs.push({ doseA: r.doseA, doseB: r.doseB, blissExpected, blissExcess, hsaExcess });
  }

  const n = pairs.length;
  const meanBlissExcess = pairs.reduce((s, p) => s + p.blissExcess, 0) / n;
  const meanHsaExcess = pairs.reduce((s, p) => s + p.hsaExcess, 0) / n;
  const maxBlissExcess = pairs.reduce((m, p) => Math.max(m, p.blissExcess), -Infinity);
  const ss = pairs.reduce((s, p) => s + (p.blissExcess - meanBlissExcess) ** 2, 0);
  const sdBlissExcess = Math.sqrt(ss / (n - 1));
  const se = sdBlissExcess / Math.sqrt(n);
  const df = n - 1;

  let tStat = 0;
  let pValue = 1;
  let ciLow = meanBlissExcess;
  let ciHigh = meanBlissExcess;
  if (se > 0) {
    tStat = meanBlissExcess / se;
    pValue = Math.min(1, Math.max(0, 2 * (1 - centralTCdf(Math.abs(tStat), df))));
    const tCrit = centralTQuantile(0.975, df);
    ciLow = meanBlissExcess - tCrit * se;
    ciHigh = meanBlissExcess + tCrit * se;
  } else if (meanBlissExcess !== 0) {
    // Zero spread across dose pairs is not infinite evidence: the t
    // statistic is undefined (0 denominator), so p = 0 / a Synergistic
    // verdict from identical deterministic excesses is fabricated.
    return {
      ok: false,
      error: "Bliss excess is identical at every dose pair (zero variance); a t-test p-value is undefined.",
    };
  }

  const verdict: "Synergistic" | "Antagonistic" | "Additive" =
    pValue < 0.05 && meanBlissExcess > 0
      ? "Synergistic"
      : pValue < 0.05 && meanBlissExcess < 0
        ? "Antagonistic"
        : "Additive";

  return {
    ok: true,
    n,
    pairs,
    meanBlissExcess,
    sdBlissExcess,
    ciLow,
    ciHigh,
    tStat,
    pValue,
    meanHsaExcess,
    maxBlissExcess,
    verdict,
    tableData: {
      columns: ["Dose A", "Dose B", "Bliss Expected", "Bliss Excess", "HSA Excess"],
      rows: [
        ...pairs.map((p) => [
          String(p.doseA),
          String(p.doseB),
          p.blissExpected.toFixed(3),
          p.blissExcess.toFixed(3),
          p.hsaExcess.toFixed(3),
        ]),
        [
          "Mean",
          verdict,
          `p = ${pValue < 1e-4 ? pValue.toExponential(2) : pValue.toFixed(4)}`,
          meanBlissExcess.toFixed(3),
          meanHsaExcess.toFixed(3),
        ],
      ],
    },
  };
}
