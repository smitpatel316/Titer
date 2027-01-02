// Conger (1980) exact multi-rater generalized kappa vs Fleiss kappa (Roadmap S2-489).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseCongerMatrixText(raw: string): Result<{ ratings: string[][] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return { ok: false, error: "Enter at least 2 subject rows (one row per subject, columns = raters)." };
  if (lines.length > 2000) return { ok: false, error: "At most 2000 subject rows supported." };
  const ratings: string[][] = [];
  let raterCount = 0;
  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (cols.length < 2) return { ok: false, error: `Row ${i + 1} must have at least 2 raters.` };
    if (i === 0) raterCount = cols.length;
    else if (cols.length !== raterCount) return { ok: false, error: `Row ${i + 1} has ${cols.length} raters; expected ${raterCount}.` };
    if (cols.length > 200) return { ok: false, error: "At most 200 raters supported." };
    ratings.push(cols);
  }
  return { ok: true, ratings };
}

export interface CongerMultiKappaInput {
  ratings: string[][];
}

export interface CongerMultiKappaResult {
  subjectCount: number;
  raterCount: number;
  categoryCount: number;
  po: number;
  peConger: number;
  peFleiss: number;
  kappaConger: number;
  kappaFleiss: number;
  marginalShift: number;
  tableData: TableData;
}

export function computeCongerMultiKappa(input: CongerMultiKappaInput): Result<CongerMultiKappaResult> {
  const { ratings } = input;
  if (!Array.isArray(ratings) || ratings.length < 2 || ratings.length > 2000) {
    return { ok: false, error: "ratings must be an N x R matrix with N in 2..2000." };
  }
  const n = ratings.length;
  const r = Array.isArray(ratings[0]) ? ratings[0].length : 0;
  if (r < 2 || r > 200) return { ok: false, error: "Each subject row must have R in 2..200 raters." };

  const categories = new Set<string>();
  for (let i = 0; i < n; i++) {
    const row = ratings[i];
    if (!Array.isArray(row) || row.length !== r) return { ok: false, error: `Row ${i + 1} length mismatch; expected ${r}.` };
    for (let j = 0; j < r; j++) {
      const label = String(row[j]).trim();
      if (!label) return { ok: false, error: `Empty rating at subject ${i + 1}, rater ${j + 1}.` };
      categories.add(label);
    }
  }
  if (categories.size < 2) {
    return { ok: false, error: "Conger kappa is undefined when all raters assign a single constant category." };
  }

  let pairAgreeSum = 0;
  for (let i = 0; i < n; i++) {
    const counts = new Map<string, number>();
    for (let j = 0; j < r; j++) {
      const lab = String(ratings[i][j]).trim();
      counts.set(lab, (counts.get(lab) ?? 0) + 1);
    }
    for (const c of counts.values()) pairAgreeSum += c * (c - 1);
  }
  const po = pairAgreeSum / (n * r * (r - 1));

  let peFleiss = 0;
  let peConger = 0;
  for (const cat of categories) {
    let sumP = 0;
    let sumP2 = 0;
    for (let j = 0; j < r; j++) {
      let cnt = 0;
      for (let i = 0; i < n; i++) {
        if (String(ratings[i][j]).trim() === cat) cnt++;
      }
      const pjc = cnt / n;
      sumP += pjc;
      sumP2 += pjc * pjc;
    }
    const pBar = sumP / r;
    peFleiss += pBar * pBar;
    peConger += (sumP * sumP - sumP2) / (r * (r - 1));
  }

  if (1 - peConger <= 1e-15 || 1 - peFleiss <= 1e-15) {
    return { ok: false, error: "Chance agreement equals 1; kappa is undefined." };
  }
  const kappaConger = (po - peConger) / (1 - peConger);
  const kappaFleiss = (po - peFleiss) / (1 - peFleiss);
  const marginalShift = kappaConger - kappaFleiss;

  return finiteOk({
    ok: true,
    subjectCount: n,
    raterCount: r,
    categoryCount: categories.size,
    po,
    peConger,
    peFleiss,
    kappaConger,
    kappaFleiss,
    marginalShift,
    tableData: {
      columns: ["Conger Generalized Kappa Metric", "Value", "Notes"],
      rows: [
        ["Subjects (N) / Raters (R) / Categories (C)", `${String(n)} / ${String(r)} / ${String(categories.size)}`, "Complete N x R categorical matrix"],
        ["Observed pairwise agreement (P_o)", po.toFixed(4), "Mean pairwise rater match"],
        ["Conger chance agreement (P_e,C)", peConger.toFixed(4), "Rater-specific cross-marginal average"],
        ["Fleiss chance agreement (P_e,F)", peFleiss.toFixed(4), "Pooled-marginal squared sum"],
        ["Conger generalized kappa (k_C)", kappaConger.toFixed(4), "(P_o - P_e,C) / (1 - P_e,C); exact Cohen k for R=2"],
        ["Fleiss pooled kappa (k_F)", kappaFleiss.toFixed(4), "(P_o - P_e,F) / (1 - P_e,F)"],
        ["Marginal-heterogeneity shift (k_C - k_F)", marginalShift.toFixed(4), "Non-negative when rater marginals differ"],
      ],
    },
  });
}
