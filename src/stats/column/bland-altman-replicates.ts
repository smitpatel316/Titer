// Bland-Altman (2007) Limits of Agreement with Replicate Measurements per Subject (Roadmap S2-177).
import type { TableData } from "../../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
const BAD_LABEL = /^(nan|inf(inity)?)$/i;

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface ReplicatePairRow {
  subject: string;
  methodA: number;
  methodB: number;
}

export function parseReplicatePairsText(text: string): Result<{ rows: ReplicatePairRow[] }> {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows: ReplicatePairRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;]+/).map((p) => p.trim());
    if (parts.length !== 3) return { ok: false, error: `Row ${i + 1}: expected 3 columns (subject, methodA, methodB).` };
    const [subject, aStr, bStr] = parts;
    if (i === 0 && parseStrictFinite(aStr) === null && parseStrictFinite(bStr) === null && !BAD_LABEL.test(subject)) continue;
    if (!subject || BAD_LABEL.test(subject)) return { ok: false, error: `Row ${i + 1}: subject label cannot be empty, NaN, or Infinity.` };
    const methodA = parseStrictFinite(aStr);
    const methodB = parseStrictFinite(bStr);
    if (methodA === null || methodB === null) return { ok: false, error: `Row ${i + 1}: methodA and methodB must be finite numbers.` };
    rows.push({ subject, methodA, methodB });
  }
  if (rows.length < 4) return { ok: false, error: "Need at least 4 replicate rows." };
  return { ok: true, rows };
}

export interface BlandAltmanRepResult {
  nSubjects: number;
  nObs: number;
  bias: number;
  s2Within: number;
  s2Between: number;
  sdTotal: number;
  loaLo: number;
  loaHi: number;
  rcWithin: number;
  tableData: TableData;
}

export function computeBlandAltmanReplicates(input: { rows: ReplicatePairRow[] }): Result<BlandAltmanRepResult> {
  const { rows } = input ?? {};
  if (!Array.isArray(rows) || rows.length < 4) return { ok: false, error: "Provide at least 4 rows." };
  const bySubj = new Map<string, number[]>();
  let grandSum = 0;
  for (const r of rows) {
    if (!r.subject || BAD_LABEL.test(r.subject.trim())) return { ok: false, error: "Subject labels cannot be empty, NaN, or Infinity." };
    if (!Number.isFinite(r.methodA) || !Number.isFinite(r.methodB)) return { ok: false, error: "All values must be finite." };
    const d = r.methodA - r.methodB;
    const arr = bySubj.get(r.subject) ?? [];
    arr.push(d);
    bySubj.set(r.subject, arr);
    grandSum += d;
  }
  const k = bySubj.size;
  const N = rows.length;
  if (k < 3) return { ok: false, error: "Need at least 3 distinct subjects." };
  if (N - k <= 0) return { ok: false, error: "Need at least 1 subject with >= 2 replicates (within-subject df > 0)." };

  const bias = grandSum / N;
  let ssBetween = 0;
  let ssWithin = 0;
  let sumM2 = 0;
  for (const vals of bySubj.values()) {
    const m = vals.length;
    sumM2 += m * m;
    const meanI = vals.reduce((a, b) => a + b, 0) / m;
    ssBetween += m * (meanI - bias) ** 2;
    for (const v of vals) ssWithin += (v - meanI) ** 2;
  }
  const msBetween = ssBetween / (k - 1);
  const msWithin = ssWithin / (N - k);
  const m0 = (N - sumM2 / N) / (k - 1);
  const s2Within = msWithin;
  const s2Between = Math.max(0, (msBetween - msWithin) / m0);
  const s2Total = s2Within + s2Between;
  const sdTotal = Math.sqrt(s2Total);
  if (!(sdTotal > 0)) return { ok: false, error: "All differences are identical; limits of agreement are degenerate." };
  const loaLo = bias - 1.96 * sdTotal;
  const loaHi = bias + 1.96 * sdTotal;
  const rcWithin = 2.77 * Math.sqrt(s2Within);

  const tableData: TableData = {
    columns: ["Metric", "Value", "Note"],
    rows: [
      ["Mean bias (A − B)", bias.toFixed(4), `${k} subjects, N=${N}`],
      ["Total SD (between+within)", sdTotal.toFixed(4), "Bland–Altman (2007)"],
      ["95% LoA low", loaLo.toFixed(4), "bias − 1.96·SD"],
      ["95% LoA high", loaHi.toFixed(4), "bias + 1.96·SD"],
      ["σ²_within / σ²_between", `${s2Within.toFixed(4)} / ${s2Between.toFixed(4)}`, `df_w=${N - k}`],
      ["Repeatability coeff (2.77·σ_w)", rcWithin.toFixed(4), "Within-subject"],
    ],
  };

  return { ok: true, nSubjects: k, nObs: N, bias, s2Within, s2Between, sdTotal, loaLo, loaHi, rcWithin, tableData };
}
