// Finn (1970) r_F interrater reliability for restricted-variance ratings alongside one-way ICC(1,1) (Roadmap S2-492).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseFinnMatrixText(raw: string): Result<{ ratings: number[][] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return { ok: false, error: "Enter at least 2 target rows (one row per target, columns = raters)." };
  if (lines.length > 2000) return { ok: false, error: "At most 2000 target rows supported." };
  const ratings: number[][] = [];
  let k = 0;
  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (cols.length < 2) return { ok: false, error: `Row ${i + 1} must have at least 2 raters.` };
    if (i === 0) k = cols.length;
    else if (cols.length !== k) return { ok: false, error: `Row ${i + 1} has ${cols.length} raters; expected ${k}.` };
    if (cols.length > 200) return { ok: false, error: "At most 200 raters supported." };
    const nums = cols.map(Number);
    if (!nums.every(Number.isFinite)) return { ok: false, error: `Row ${i + 1} contains a non-finite value.` };
    ratings.push(nums);
  }
  return { ok: true, ratings };
}

export interface FinnRAgreementInput {
  ratings: number[][];
  scalePoints: number;
}

export interface FinnRAgreementResult {
  targetCount: number;
  raterCount: number;
  scalePoints: number;
  msWithin: number;
  msBetween: number;
  chanceVariance: number;
  finnR: number;
  iccOneWay: number | null;
  tableData: TableData;
}

export function computeFinnRAgreement(input: FinnRAgreementInput): Result<FinnRAgreementResult> {
  const { ratings, scalePoints } = input;
  if (!Array.isArray(ratings) || ratings.length < 2 || ratings.length > 2000) {
    return { ok: false, error: "ratings must be an N x k numeric matrix with N in 2..2000." };
  }
  const n = ratings.length;
  const k = Array.isArray(ratings[0]) ? ratings[0].length : 0;
  if (k < 2 || k > 200) return { ok: false, error: "Each target row must have k in 2..200 raters." };
  if (!Number.isInteger(scalePoints) || scalePoints < 2 || scalePoints > 1000) {
    return { ok: false, error: "scalePoints (A) must be an integer between 2 and 1000." };
  }

  let grandMean = 0;
  let totalCount = 0;
  const rowMeans: number[] = [];
  let ssWithin = 0;

  for (let i = 0; i < n; i++) {
    const row = ratings[i];
    if (!Array.isArray(row) || row.length !== k) return { ok: false, error: `Row ${i + 1} length mismatch; expected ${k}.` };
    let rMean = 0;
    let rM2 = 0;
    for (let j = 0; j < k; j++) {
      const x = row[j];
      if (!Number.isFinite(x)) return { ok: false, error: `Non-finite rating at target ${i + 1}, rater ${j + 1}.` };
      const d1 = x - rMean;
      rMean += d1 / (j + 1);
      rM2 += d1 * (x - rMean);
      totalCount++;
      grandMean += (x - grandMean) / totalCount;
    }
    rowMeans.push(rMean);
    ssWithin += rM2;
  }

  let ssBetween = 0;
  for (let i = 0; i < n; i++) {
    const diff = rowMeans[i] - grandMean;
    ssBetween += k * diff * diff;
  }
  const msWithin = ssWithin / (n * (k - 1));
  const msBetween = ssBetween / (n - 1);
  const chanceVariance = (scalePoints * scalePoints - 1) / 12;
  const finnR = 1 - msWithin / chanceVariance;
  const iccDenom = msBetween + (k - 1) * msWithin;
  const iccOneWay = iccDenom > 0 ? (msBetween - msWithin) / iccDenom : null;

  return finiteOk({
    ok: true,
    targetCount: n,
    raterCount: k,
    scalePoints,
    msWithin,
    msBetween,
    chanceVariance,
    finnR,
    iccOneWay,
    tableData: {
      columns: ["Finn r_F Metric", "Value", "Notes"],
      rows: [
        ["Targets (N) / Raters (k) / Scale (A)", `${String(n)} / ${String(k)} / ${String(scalePoints)}`, "One-way random layout"],
        ["Within-target MS (MS_w)", msWithin.toFixed(4), "Pooled rater error variance"],
        ["Between-target MS (MS_b)", msBetween.toFixed(4), "Target-level variance"],
        ["Discrete uniform chance var (sigma_c^2)", chanceVariance.toFixed(4), "(A^2 - 1) / 12"],
        ["Finn r_F", finnR.toFixed(4), "1 - MS_w / sigma_c^2 (robust to low target variance)"],
        ["One-way ICC(1,1) reference", iccOneWay === null ? "Undefined (zero total variance)" : iccOneWay.toFixed(4), "Collapses when all targets share the same true level"],
      ],
    },
  });
}
