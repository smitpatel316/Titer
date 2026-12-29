// Nanoparticle Encapsulation Efficiency, Drug Loading, Korsmeyer-Peppas Release & Dose (Roadmap D4-78).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type ReleasePoint = {
  timeH: number;
  fracReleased: number;
};

export function parseReleaseProfileText(
  text: string,
): { ok: true; points: ReleasePoint[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const points: ReleasePoint[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t]/).map((s) => s.trim());
    if (parts.length !== 2) {
      return { ok: false, error: `Line ${i + 1} must be: time(h), fraction_released(0-1).` };
    }
    // Header only when BOTH columns are labels (sweep 186: the
    // anisotropy/ISR fix from sweep 184 was not applied here, so a
    // corrupt first row "bad, 0.1" was silently dropped).
    if (
      i === 0 &&
      parts.every(
        (part) =>
          !/^-?\d/.test(part) && /[a-zA-Z]/.test(part) && !/^(nan|inf)/i.test(part),
      )
    ) {
      continue;
    }
    const timeH = parseStrictFinite(parts[0]);
    const fracReleased = parseStrictFinite(parts[1]);
    if (timeH === null || fracReleased === null) {
      return { ok: false, error: `Line ${i + 1} contains invalid numeric values.` };
    }
    if (timeH <= 0 || fracReleased <= 0 || fracReleased > 1) {
      return { ok: false, error: `Line ${i + 1} requires time > 0 and 0 < fraction ≤ 1.` };
    }
    points.push({ timeH, fracReleased });
  }
  if (points.length < 3) {
    return { ok: false, error: "Enter at least 3 release time points." };
  }
  return { ok: true, points };
}

export type EeDlResult =
  | {
      ok: true;
      encapsulatedMg: number;
      eePct: number;
      dlPct: number;
      drugCarrierRatio: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeEncapsulationLoading(input: {
  totalDrugMg: number;
  freeDrugMg: number;
  carrierMg: number;
}): EeDlResult {
  const { totalDrugMg, freeDrugMg, carrierMg } = input;
  if (![totalDrugMg, freeDrugMg, carrierMg].every(Number.isFinite)) {
    return { ok: false, error: "Drug and carrier masses must be finite numbers." };
  }
  if (totalDrugMg <= 0 || carrierMg <= 0) {
    return { ok: false, error: "Total drug and carrier masses must be > 0 mg." };
  }
  if (freeDrugMg < 0 || freeDrugMg > totalDrugMg) {
    return { ok: false, error: "Free drug mass must satisfy 0 ≤ free ≤ total drug." };
  }
  const encapsulatedMg = totalDrugMg - freeDrugMg;
  const eePct = (100 * encapsulatedMg) / totalDrugMg;
  const dlPct = (100 * encapsulatedMg) / (encapsulatedMg + carrierMg);
  const drugCarrierRatio = encapsulatedMg / carrierMg;

  return {
    ok: true,
    encapsulatedMg,
    eePct,
    dlPct,
    drugCarrierRatio,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Encapsulated Drug", encapsulatedMg.toFixed(3), "mg"],
        ["Encapsulation Efficiency (EE%)", eePct.toFixed(2), "%"],
        ["Drug Loading (DL%)", dlPct.toFixed(2), "% w/w"],
        ["Drug : Carrier Ratio", drugCarrierRatio.toFixed(4), "mg/mg"],
      ],
    },
  };
}

export type KorsmeyerPeppasResult =
  | {
      ok: true;
      nExponent: number;
      kConstant: number;
      r2: number;
      t50H: number;
      mechanism: string;
      usedPoints: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeKorsmeyerPeppas(input: {
  points: ReleasePoint[];
}): KorsmeyerPeppasResult {
  const { points } = input;
  if (!Array.isArray(points)) {
    return { ok: false, error: "Release points array is required." };
  }
  const valid = points.filter(
    (p) => Number.isFinite(p.timeH) && Number.isFinite(p.fracReleased) && p.timeH > 0 && p.fracReleased > 0 && p.fracReleased <= 0.6,
  );
  if (valid.length < 3) {
    return { ok: false, error: "At least 3 points with t > 0 and 0 < fraction ≤ 0.60 are required." };
  }
  const xs = valid.map((p) => Math.log(p.timeH));
  const ys = valid.map((p) => Math.log(p.fracReleased));
  const xMean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const yMean = ys.reduce((a, b) => a + b, 0) / ys.length;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i] - xMean;
    const dy = ys[i] - yMean;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (!(sxx > 1e-12)) {
    return { ok: false, error: "Qualifying release time points must have distinct times." };
  }
  const nExponent = sxy / sxx;
  if (!(nExponent > 0)) {
    return { ok: false, error: "Fitted release exponent n must be positive." };
  }
  const intercept = yMean - nExponent * xMean;
  const kConstant = Math.exp(intercept);
  const r2 = syy > 0 ? Math.min(1, (sxy * sxy) / (sxx * syy)) : 1;
  const t50H = Math.pow(0.5 / kConstant, 1 / nExponent);
  // Spherical-geometry thresholds (nanoparticles): 0.43 / 0.85.
  const mechanism =
    nExponent <= 0.43
      ? "Fickian diffusion (sphere)"
      : nExponent < 0.85
        ? "Anomalous (non-Fickian, sphere)"
        : "Case-II / erosion (sphere)";

  return {
    ok: true,
    nExponent,
    kConstant,
    r2,
    t50H,
    mechanism,
    usedPoints: valid.length,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Release Exponent (n)", nExponent.toFixed(3), mechanism],
        ["Rate Constant (k)", kConstant.toPrecision(4), "h⁻ⁿ"],
        ["Fit R²", r2.toFixed(4), `${valid.length} pts (≤ 60% rel.)`],
        ["Predicted t₅₀", t50H.toPrecision(4), t50H > Math.max(...valid.map((p) => p.timeH)) ? "h (extrapolated beyond fitted points)" : "h"],
      ],
    },
  };
}

export type NanoparticleDoseResult =
  | {
      ok: true;
      drugDoseMg: number;
      injVolMl: number;
      injVolUl: number;
      maxDosesPerBatch: number;
      carrierDoseMgKg: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeNanoparticleDose(input: {
  doseMgKg: number;
  subjectMassKg: number;
  stockConcMgMl: number;
  batchDrugMg: number;
  dlPct: number;
}): NanoparticleDoseResult {
  const { doseMgKg, subjectMassKg, stockConcMgMl, batchDrugMg, dlPct } = input;
  if (![doseMgKg, subjectMassKg, stockConcMgMl, batchDrugMg, dlPct].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "All dosing parameters must be finite and > 0." };
  }
  if (dlPct >= 100) {
    return { ok: false, error: "Drug loading (DL%) must be strictly < 100%." };
  }
  const drugDoseMg = doseMgKg * subjectMassKg;
  const injVolMl = drugDoseMg / stockConcMgMl;
  const injVolUl = injVolMl * 1000;
  const maxDosesPerBatch = Math.floor(batchDrugMg / drugDoseMg);
  const carrierDoseMgKg = doseMgKg * ((100 - dlPct) / dlPct);

  return {
    ok: true,
    drugDoseMg,
    injVolMl,
    injVolUl,
    maxDosesPerBatch,
    carrierDoseMgKg,
    tableData: {
      columns: ["Parameter", "Value", "Units"],
      rows: [
        ["API Dose per Subject", drugDoseMg.toFixed(3), "mg"],
        ["Injection Volume", injVolMl.toFixed(3), `mL (${injVolUl.toFixed(1)} µL)`],
        ["Max Doses per Batch", String(maxDosesPerBatch), "doses"],
        ["Carrier Dose", carrierDoseMgKg.toFixed(2), "mg/kg"],
      ],
    },
  };
}
