// Radioligand Binding, Cheng–Prusoff & Scatchard Calculator (Roadmap D4-48).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type ChengPrusoffResult =
  | {
      ok: true;
      kiNm: number;
      pKi: number;
      shiftFactor: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeChengPrusoff(input: {
  ic50Nm: number;
  radioligandNm: number;
  kdNm: number;
}): ChengPrusoffResult {
  const { ic50Nm, radioligandNm, kdNm } = input;
  if (!Number.isFinite(ic50Nm) || !Number.isFinite(radioligandNm) || !Number.isFinite(kdNm)) {
    return { ok: false, error: "IC50, [L], and Kd must be finite numbers." };
  }
  if (ic50Nm <= 0 || radioligandNm < 0 || kdNm <= 0) {
    return { ok: false, error: "IC50 > 0, [L] ≥ 0, and Kd > 0 are required." };
  }
  const shiftFactor = 1 + radioligandNm / kdNm;
  const kiNm = ic50Nm / shiftFactor;
  const pKi = -Math.log10(kiNm * 1e-9);
  if (![shiftFactor, kiNm, pKi].every(Number.isFinite) || kiNm <= 0) {
    return { ok: false, error: "Cheng-Prusoff result is out of range (overflow/underflow); check magnitudes." };
  }
  return {
    ok: true,
    kiNm,
    pKi,
    shiftFactor,
    tableData: {
      columns: ["Metric", "Value", "Units / Notes"],
      rows: [
        ["Ki (Cheng–Prusoff)", kiNm.toFixed(4), "nM"],
        ["pKi", pKi.toFixed(3), "−log10(Ki in M)"],
        ["Shift factor (1 + [L]/Kd)", shiftFactor.toFixed(3), "IC50 / Ki"],
      ],
    },
  };
}

export type SpecificActivityResult =
  | {
      ok: true;
      dpm: number;
      fmol: number;
      concNm: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeSpecificActivityFmol(input: {
  cpm: number;
  countingEffPct: number;
  specActCiMmol: number;
  sampleVolUl?: number;
}): SpecificActivityResult {
  const { cpm, countingEffPct, specActCiMmol, sampleVolUl = 100 } = input;
  if (
    !Number.isFinite(cpm) ||
    !Number.isFinite(countingEffPct) ||
    !Number.isFinite(specActCiMmol) ||
    !Number.isFinite(sampleVolUl)
  ) {
    return { ok: false, error: "All DPM/specific-activity inputs must be finite numbers." };
  }
  if (cpm < 0 || countingEffPct <= 0 || countingEffPct > 100 || specActCiMmol <= 0 || sampleVolUl <= 0) {
    return {
      ok: false,
      error: "CPM ≥ 0, efficiency in (0, 100], specific activity > 0, and volume > 0 required.",
    };
  }
  const dpm = cpm / (countingEffPct / 100);
  // 1 Ci/mmol = 2.22 dpm/fmol
  const fmol = dpm / (2.22 * specActCiMmol);
  // 1 fmol / 1 µL = 1e-15 mol / 1e-6 L = 1e-9 M = 1 nM
  const concNm = fmol / sampleVolUl;
  return {
    ok: true,
    dpm,
    fmol,
    concNm,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["DPM", dpm.toFixed(1), "dpm"],
        ["Amount bound", fmol.toFixed(3), "fmol"],
        ["Concentration", concNm.toFixed(4), "nM"],
      ],
    },
  };
}

export type ScatchardResult =
  | {
      ok: true;
      kdNm: number;
      bmaxFmol: number;
      slope: number;
      intercept: number;
      r2: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function parseScatchardRows(
  text: string,
): { ok: true; points: { freeNm: number; totalBoundFmol: number; nsbFmol: number }[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const points: { freeNm: number; totalBoundFmol: number; nsbFmol: number }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (parts.length > 3) {
      return { ok: false, error: `Line ${i + 1}: expected exactly "free_nM, total_fmol, nsb_fmol" (extra columns are not ignored).` };
    }
    if (parts.length < 3) {
      // Header only when every token is non-numeric (sweep 181 parser
      // class; this parser was missed): "1, bad" is a corrupt first
      // data row, not a header.
      if (i === 0 && parts.every((t) => parseStrictFinite(t) === null)) continue;
      return { ok: false, error: `Line ${i + 1}: expected "free_nM, total_fmol, nsb_fmol".` };
    }
    const f = parseStrictFinite(parts[0]);
    const tb = parseStrictFinite(parts[1]);
    const ns = parseStrictFinite(parts[2]);
    if (f === null || tb === null || ns === null) {
      if (i === 0 && parts.every((t) => parseStrictFinite(t) === null)) continue;
      return { ok: false, error: `Line ${i + 1}: invalid numeric value.` };
    }
    points.push({ freeNm: f, totalBoundFmol: tb, nsbFmol: ns });
  }
  return { ok: true, points };
}

export function computeScatchardLinear(
  points: { freeNm: number; totalBoundFmol: number; nsbFmol: number }[],
): ScatchardResult {
  if (points.length < 3) {
    return { ok: false, error: "At least 3 saturation points are required." };
  }
  const xs: number[] = [];
  const ys: number[] = [];
  for (const p of points) {
    if (!Number.isFinite(p.freeNm) || !Number.isFinite(p.totalBoundFmol) || !Number.isFinite(p.nsbFmol)) {
      return { ok: false, error: "All Scatchard entries must be finite numbers." };
    }
    const spec = p.totalBoundFmol - p.nsbFmol;
    if (p.freeNm <= 0 || spec <= 0) {
      return { ok: false, error: "Free [L] and specific bound (Total − NSB) must be > 0." };
    }
    xs.push(spec);
    ys.push(spec / p.freeNm);
  }

  const n = xs.length;
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (!(sxx > 0)) { // exact-zero: absolute 1e-12 rejected valid fmol-scale data (sweep 181)
    return { ok: false, error: "Specific bound values must vary." };
  }
  const slope = sxy / sxx;
  if (!(slope < 0)) {
    return { ok: false, error: "Scatchard slope must be negative (check saturation data)." };
  }
  const intercept = my - slope * mx;
  const kdNm = -1 / slope;
  const bmaxFmol = -intercept / slope;
  const r2 = syy > 0 ? Math.max(0, Math.min(1, (sxy * sxy) / (sxx * syy))) : 1;
  if (![slope, intercept, kdNm, bmaxFmol, r2].every(Number.isFinite)) {
    return { ok: false, error: "Scatchard result is out of range (overflow); check magnitudes." };
  }

  return {
    ok: true,
    kdNm,
    bmaxFmol,
    slope,
    intercept,
    r2,
    tableData: {
      columns: ["Metric", "Estimate", "Units / Notes"],
      rows: [
        ["Kd", kdNm.toFixed(4), "nM (−1 / slope)"],
        ["Bmax", bmaxFmol.toFixed(2), "fmol (−intercept / slope)"],
        ["R²", r2.toFixed(4), `${n} saturation points`],
      ],
    },
  };
}
