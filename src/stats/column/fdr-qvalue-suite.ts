// Multiple-Testing FDR & Differential Expression Volcano Summary (Roadmap S2-61).
import type { TableData } from "../../store/types";

export type FdrMethod = "bh" | "by" | "holm" | "storey";
export type VolcanoCall = "up" | "down" | "ns";

export interface FdrFeatureInput {
  feature: string;
  log2Fc: number;
  pValue: number;
}

export interface FdrFeatureResult {
  feature: string;
  log2Fc: number;
  pValue: number;
  qBh: number;
  qBy: number;
  pHolm: number;
  qStorey: number;
  activeAdjusted: number;
  call: VolcanoCall;
}

export interface FdrSuiteInput {
  rows: FdrFeatureInput[];
  method?: FdrMethod;
  fdrAlpha?: number;
  fcCutoff?: number;
  lambda?: number;
}

export interface FdrSuiteSuccess {
  ok: true;
  m: number;
  method: FdrMethod;
  fdrAlpha: number;
  fcCutoff: number;
  lambda: number;
  pi0: number;
  upCount: number;
  downCount: number;
  nsCount: number;
  results: FdrFeatureResult[];
  tableData: TableData;
}

export interface FdrSuiteError {
  ok: false;
  error: string;
}

export type FdrSuiteResult = FdrSuiteSuccess | FdrSuiteError;

function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function parseFdrTable(
  text: string,
): { ok: true; rows: FdrFeatureInput[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) {
    return { ok: false, error: "Enter at least 2 feature rows (feature,log2FC,pValue)." };
  }
  const rows: FdrFeatureInput[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;]+/).map((p) => p.trim());
    if (parts.length < 3) {
      return { ok: false, error: `Row ${i + 1} must have 3 columns: feature, log2FC, pValue.` };
    }
    const feature = parts[0];
    if (!feature) {
      return { ok: false, error: `Row ${i + 1} is missing a feature name.` };
    }
    const log2Fc = parseStrictFinite(parts[1]);
    if (log2Fc === null) {
      return { ok: false, error: `Row ${i + 1} (${feature}) has an invalid log2FC value.` };
    }
    const pValue = parseStrictFinite(parts[2]);
    if (pValue === null || pValue < 0 || pValue > 1) {
      return { ok: false, error: `Row ${i + 1} (${feature}) p-value must be between 0 and 1.` };
    }
    rows.push({ feature, log2Fc, pValue });
  }
  return { ok: true, rows };
}

function fmtP(p: number): string {
  if (p < 1e-4 && p > 0) return p.toExponential(2);
  return p.toFixed(4);
}

export function computeFdrSuite(input: FdrSuiteInput): FdrSuiteResult {
  const {
    rows,
    method = "bh",
    fdrAlpha = 0.05,
    fcCutoff = 1.0,
    lambda = 0.5,
  } = input;

  if (!Array.isArray(rows) || rows.length < 2) {
    return { ok: false, error: "Provide at least 2 features for multiple-testing correction." };
  }
  if (!Number.isFinite(fdrAlpha) || fdrAlpha <= 0 || fdrAlpha >= 1) {
    return { ok: false, error: "FDR alpha must be strictly between 0 and 1." };
  }
  if (!Number.isFinite(fcCutoff) || fcCutoff < 0) {
    return { ok: false, error: "|log2FC| cutoff must be a finite number >= 0." };
  }
  if (!Number.isFinite(lambda) || lambda <= 0 || lambda >= 1) {
    return { ok: false, error: "Storey λ must be strictly between 0 and 1." };
  }

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!Number.isFinite(r.log2Fc)) {
      return { ok: false, error: `Feature ${r.feature || i + 1} has a non-finite log2FC.` };
    }
    if (!Number.isFinite(r.pValue) || r.pValue < 0 || r.pValue > 1) {
      return { ok: false, error: `Feature ${r.feature || i + 1} p-value must be in [0, 1].` };
    }
  }

  const m = rows.length;
  const order = Array.from({ length: m }, (_, i) => i).sort((a, b) => {
    const diff = rows[a].pValue - rows[b].pValue;
    return diff !== 0 ? diff : a - b;
  });

  // Benjamini-Hochberg step-up
  const qBh = new Array<number>(m).fill(1);
  let runMinBh = 1;
  for (let rankIdx = m - 1; rankIdx >= 0; rankIdx--) {
    const idx = order[rankIdx];
    const raw = (rows[idx].pValue * m) / (rankIdx + 1);
    runMinBh = Math.min(runMinBh, raw);
    qBh[idx] = Math.min(1, Math.max(0, runMinBh));
  }

  // Benjamini-Yekutieli step-up
  let harmonic = 0;
  for (let k = 1; k <= m; k++) harmonic += 1 / k;
  const qBy = new Array<number>(m).fill(1);
  let runMinBy = 1;
  for (let rankIdx = m - 1; rankIdx >= 0; rankIdx--) {
    const idx = order[rankIdx];
    const raw = (rows[idx].pValue * m * harmonic) / (rankIdx + 1);
    runMinBy = Math.min(runMinBy, raw);
    qBy[idx] = Math.min(1, Math.max(0, runMinBy));
  }

  // Holm-Bonferroni step-down
  const pHolm = new Array<number>(m).fill(1);
  let runMaxHolm = 0;
  for (let rankIdx = 0; rankIdx < m; rankIdx++) {
    const idx = order[rankIdx];
    const raw = rows[idx].pValue * (m - rankIdx);
    runMaxHolm = Math.max(runMaxHolm, raw);
    pHolm[idx] = Math.min(1, Math.max(0, runMaxHolm));
  }

  // Storey pi0(lambda) & q-values
  const countAbove = rows.filter((r) => r.pValue > lambda).length;
  const rawPi0 =
    countAbove === 0
      ? 1 / (m * (1 - lambda))
      : countAbove / (m * (1 - lambda));
  const pi0 = Math.min(1, rawPi0);
  const qStorey = qBh.map((q, i) => Math.min(1, Math.max(rows[i].pValue, pi0 * q)));

  let upCount = 0;
  let downCount = 0;
  let nsCount = 0;
  const results: FdrFeatureResult[] = rows.map((r, i) => {
    const activeAdjusted =
      method === "bh"
        ? qBh[i]
        : method === "by"
          ? qBy[i]
          : method === "holm"
            ? pHolm[i]
            : qStorey[i];
    let call: VolcanoCall = "ns";
    if (activeAdjusted <= fdrAlpha && r.log2Fc > 0 && r.log2Fc >= fcCutoff) {
      call = "up";
      upCount++;
    } else if (activeAdjusted <= fdrAlpha && r.log2Fc < 0 && r.log2Fc <= -fcCutoff) {
      call = "down";
      downCount++;
    } else {
      nsCount++;
    }
    return {
      feature: r.feature,
      log2Fc: r.log2Fc,
      pValue: r.pValue,
      qBh: qBh[i],
      qBy: qBy[i],
      pHolm: pHolm[i],
      qStorey: qStorey[i],
      activeAdjusted,
      call,
    };
  });

  const tableData: TableData = {
    columns: ["Feature", "log2FC", "p-value", "BH q", "BY q", "Holm p", "Storey q", "Call"],
    rows: results.map((r) => [
      r.feature,
      r.log2Fc.toFixed(3),
      fmtP(r.pValue),
      fmtP(r.qBh),
      fmtP(r.qBy),
      fmtP(r.pHolm),
      fmtP(r.qStorey),
      r.call.toUpperCase(),
    ]),
  };

  return {
    ok: true,
    m,
    method,
    fdrAlpha,
    fcCutoff,
    lambda,
    pi0,
    upCount,
    downCount,
    nsCount,
    results,
    tableData,
  };
}
