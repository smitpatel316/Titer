// Protein Stability Arrhenius, Gibbs-Helmholtz & Q10 Calculator (Roadmap D4-55).
import type { TableData } from "../store/types";

const R_KJ_MOL_K = 8.314462618e-3;

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type ArrheniusResult =
  | {
      ok: true;
      accelerationFactor: number;
      predictedShelfLifeDays: number;
      tHalfRefDays: number | null;
      t90RefDays: number | null;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeArrheniusStability(input: {
  eaKjMol: number;
  tRefC: number;
  tAccC: number;
  accTimeDays: number;
  kRefPerDay?: number;
}): ArrheniusResult {
  const { eaKjMol, tRefC, tAccC, accTimeDays, kRefPerDay } = input;
  if (!Number.isFinite(eaKjMol) || !Number.isFinite(tRefC) || !Number.isFinite(tAccC) || !Number.isFinite(accTimeDays)) {
    return { ok: false, error: "Activation energy, temperatures, and time must be finite numbers." };
  }
  const tRefK = tRefC + 273.15;
  const tAccK = tAccC + 273.15;
  if (eaKjMol <= 0 || tRefK <= 0 || tAccK <= 0 || accTimeDays <= 0) {
    return { ok: false, error: "Ea > 0, T > −273.15 °C, and accelerated duration > 0 are required." };
  }
  if (kRefPerDay !== undefined && (!Number.isFinite(kRefPerDay) || kRefPerDay <= 0)) {
    return { ok: false, error: "First-order rate constant k_ref must be finite and > 0." };
  }
  const exponent = (eaKjMol / R_KJ_MOL_K) * (1 / tRefK - 1 / tAccK);
  const accelerationFactor = Math.exp(exponent);
  if (!Number.isFinite(accelerationFactor)) {
    return { ok: false, error: "Acceleration factor overflowed; reduce Ea or temperature gap." };
  }
  const predictedShelfLifeDays = accTimeDays * accelerationFactor;
  const tHalfRefDays = kRefPerDay !== undefined ? Math.LN2 / kRefPerDay : null;
  const t90RefDays = kRefPerDay !== undefined ? -Math.log(0.9) / kRefPerDay : null;

  const rows: string[][] = [
    ["Acceleration factor (AF)", accelerationFactor.toFixed(2), "×"],
    ["Predicted real-time duration", predictedShelfLifeDays.toFixed(1), "days"],
    ["Activation energy (Ea)", eaKjMol.toFixed(1), "kJ/mol"],
  ];
  if (tHalfRefDays !== null && t90RefDays !== null) {
    rows.push(["First-order t1/2 (ref)", tHalfRefDays.toFixed(1), "days"]);
    rows.push(["Shelf-life t90 (ref)", t90RefDays.toFixed(1), "days"]);
  }

  return {
    ok: true,
    accelerationFactor,
    predictedShelfLifeDays,
    tHalfRefDays,
    t90RefDays,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows,
    },
  };
}

export type GibbsResult =
  | {
      ok: true;
      deltaGKjMol: number;
      kUnfold: number;
      foldedFraction: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeGibbsHelmholtz(input: {
  tempC: number;
  tmC: number;
  deltaHmKjMol: number;
  deltaCpKjMolK: number;
}): GibbsResult {
  const { tempC, tmC, deltaHmKjMol, deltaCpKjMolK } = input;
  if (![tempC, tmC, deltaHmKjMol, deltaCpKjMolK].every((v) => Number.isFinite(v))) {
    return { ok: false, error: "All Gibbs–Helmholtz inputs must be finite numbers." };
  }
  const tK = tempC + 273.15;
  const tmK = tmC + 273.15;
  if (tK <= 0 || tmK <= 0 || deltaHmKjMol <= 0 || deltaCpKjMolK < 0) {
    return { ok: false, error: "Temperatures must be > −273.15 °C, ΔHm > 0, and ΔCp ≥ 0." };
  }
  const deltaGKjMol =
    tK === tmK
      ? 0
      : deltaHmKjMol * (1 - tK / tmK) -
        deltaCpKjMolK * (tmK - tK + tK * Math.log(tK / tmK));
  const exponent = -deltaGKjMol / (R_KJ_MOL_K * tK);
  const kUnfold = exponent > 700 ? Infinity : Math.exp(exponent);
  const foldedFraction = Number.isFinite(kUnfold) ? 1 / (1 + kUnfold) : 0;

  return {
    ok: true,
    deltaGKjMol,
    kUnfold,
    foldedFraction,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Folding stability ΔG(T)", deltaGKjMol.toFixed(2), "kJ/mol"],
        ["Folded fraction (f_folded)", foldedFraction.toFixed(4), "—"],
        ["Unfolding equilibrium (K_u)", Number.isFinite(kUnfold) ? kUnfold.toExponential(2) : "∞", "—"],
      ],
    },
  };
}

export type Q10Result =
  | {
      ok: true;
      accelerationFactor: number;
      predictedShelfLifeDays: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeQ10ShelfLife(input: {
  q10: number;
  tRefC: number;
  tAccC: number;
  accTimeDays: number;
}): Q10Result {
  const { q10, tRefC, tAccC, accTimeDays } = input;
  if (![q10, tRefC, tAccC, accTimeDays].every((v) => Number.isFinite(v))) {
    return { ok: false, error: "All Q10 inputs must be finite numbers." };
  }
  if (q10 <= 0 || accTimeDays <= 0 || tRefC <= -273.15 || tAccC <= -273.15) {
    return { ok: false, error: "Q10 > 0, duration > 0, and temperatures > −273.15 °C are required." };
  }
  const accelerationFactor = q10 ** ((tAccC - tRefC) / 10);
  if (!Number.isFinite(accelerationFactor)) {
    return { ok: false, error: "Q10 acceleration factor overflowed." };
  }
  const predictedShelfLifeDays = accTimeDays * accelerationFactor;

  return {
    ok: true,
    accelerationFactor,
    predictedShelfLifeDays,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Q10 acceleration factor", accelerationFactor.toFixed(2), "×"],
        ["Predicted real-time duration", predictedShelfLifeDays.toFixed(1), "days"],
      ],
    },
  };
}
