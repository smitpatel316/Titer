// Buffer Ionic Strength, Debye Length, Henderson-Hasselbalch & pKa(T) Calculator (Roadmap D4-63).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type IonicStrengthResult =
  | {
      ok: true;
      ionicStrengthM: number;
      ionicStrengthMm: number;
      debyeNm: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeIonicStrength(input: {
  naclMm: number;
  kclMm: number;
  mgcl2Mm: number;
  cacl2Mm: number;
  tempC?: number;
}): IonicStrengthResult {
  const { naclMm, kclMm, mgcl2Mm, cacl2Mm, tempC = 25 } = input;
  if (![naclMm, kclMm, mgcl2Mm, cacl2Mm, tempC].every((v) => Number.isFinite(v))) {
    return { ok: false, error: "All salt concentrations and temperature must be finite numbers." };
  }
  if (naclMm < 0 || kclMm < 0 || mgcl2Mm < 0 || cacl2Mm < 0 || tempC <= -273.15) {
    return { ok: false, error: "Salt concentrations must be ≥ 0 mM and T > −273.15 °C." };
  }
  const ionicStrengthMm = naclMm + kclMm + 3 * (mgcl2Mm + cacl2Mm);
  if (!(ionicStrengthMm > 0)) {
    return { ok: false, error: "At least one salt concentration must be > 0 mM." };
  }
  const ionicStrengthM = ionicStrengthMm / 1000;
  const debyeNm = (0.304 / Math.sqrt(ionicStrengthM)) * Math.sqrt((tempC + 273.15) / 298.15);

  return {
    ok: true,
    ionicStrengthM,
    ionicStrengthMm,
    debyeNm,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Ionic strength (I)", ionicStrengthM.toFixed(4), "M"],
        ["Ionic strength (I)", ionicStrengthMm.toFixed(1), "mM"],
        ["Debye screening length (κ⁻¹)", debyeNm.toFixed(3), "nm"],
        ["Temperature", tempC.toFixed(1), "°C"],
      ],
    },
  };
}

export type HendersonResult =
  | {
      ok: true;
      ratioBaseToAcid: number;
      baseMm: number;
      acidMm: number;
      baseMmol: number;
      acidMmol: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeHendersonHasselbalch(input: {
  pH: number;
  pKa: number;
  totalMm: number;
  volMl: number;
}): HendersonResult {
  const { pH, pKa, totalMm, volMl } = input;
  if (![pH, pKa, totalMm, volMl].every((v) => Number.isFinite(v))) {
    return { ok: false, error: "pH, pKa, molarity, and volume must be finite numbers." };
  }
  if (totalMm <= 0 || volMl <= 0) {
    return { ok: false, error: "Total molarity and volume must be > 0." };
  }
  const diff = pH - pKa;
  if (Math.abs(diff) > 12) {
    return { ok: false, error: "|pH − pKa| must be ≤ 12 to avoid extreme numerical ratio." };
  }
  const ratioBaseToAcid = 10 ** diff;
  const baseMm = (totalMm * ratioBaseToAcid) / (1 + ratioBaseToAcid);
  const acidMm = totalMm - baseMm;
  const baseMmol = (baseMm * volMl) / 1000;
  const acidMmol = (acidMm * volMl) / 1000;

  return {
    ok: true,
    ratioBaseToAcid,
    baseMm,
    acidMm,
    baseMmol,
    acidMmol,
    tableData: {
      columns: ["Species", "Concentration (mM)", "Amount (mmol)"],
      rows: [
        ["Conjugate base [A⁻]", baseMm.toFixed(2), baseMmol.toFixed(3)],
        ["Weak acid [HA]", acidMm.toFixed(2), acidMmol.toFixed(3)],
        ["[A⁻] / [HA] ratio", ratioBaseToAcid.toFixed(3), `pH ${pH.toFixed(2)}`],
      ],
    },
  };
}

export type PkaTempResult =
  | {
      ok: true;
      pkaAtT: number;
      deltaPka: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computePkaTempShift(input: {
  pka25: number;
  dpkaPerC: number;
  tempC: number;
}): PkaTempResult {
  const { pka25, dpkaPerC, tempC } = input;
  if (![pka25, dpkaPerC, tempC].every((v) => Number.isFinite(v))) {
    return { ok: false, error: "pKa(25 °C), dpKa/dT, and temperature must be finite numbers." };
  }
  if (tempC <= -273.15) {
    return { ok: false, error: "Temperature must be > −273.15 °C." };
  }
  const deltaPka = dpkaPerC * (tempC - 25);
  const pkaAtT = pka25 + deltaPka;

  return {
    ok: true,
    pkaAtT,
    deltaPka,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        [`pKa at ${tempC.toFixed(1)} °C`, pkaAtT.toFixed(3), "—"],
        ["Shift ΔpKa vs 25 °C", `${deltaPka >= 0 ? "+" : ""}${deltaPka.toFixed(3)}`, "pH units"],
      ],
    },
  };
}
