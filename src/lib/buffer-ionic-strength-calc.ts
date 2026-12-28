// Buffer Ionic Strength, Debye Length, Henderson-Hasselbalch & Tris pKa(T) (Roadmap D4-63).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export interface IonSpecies {
  name: string;
  concMm: number;
  charge: number;
}

export function parseIonText(
  text: string,
): { ok: true; ions: IonSpecies[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const ions: IonSpecies[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,;\t]+/).map((s) => s.trim()).filter((s) => s.length > 0);
    if (parts.length === 2 || parts.length === 3) {
      const conc = parseStrictFinite(parts[parts.length - 2]);
      const charge = parseStrictFinite(parts[parts.length - 1]);
      if (conc !== null && charge !== null) {
        ions.push({ name: parts.length === 3 ? parts[0] : `Ion ${ions.length + 1}`, concMm: conc, charge });
        continue;
      }
    }
    // Sweep 183: only an all-non-numeric first row is a header. A malformed
    // first data row ("Na+, 150, one") was silently dropped, understating I.
    if (i === 0 && ions.length === 0 && /[a-zA-Z]/.test(lines[i]) && parts.every((p) => parseStrictFinite(p) === null))
      continue; // header row
    return { ok: false, error: `Line ${i + 1} must be "name, concentration (mM), charge" (name optional).` };
  }
  if (ions.length === 0) return { ok: false, error: "No valid ion rows found." };
  if (ions.length > MAX_ION_SPECIES) return { ok: false, error: `Too many ion rows (max ${MAX_ION_SPECIES}).` };
  return { ok: true, ions };
}

type Err = { ok: false; error: string };

// Sweep 183: fixed-decimal formatting silently zeroed small-but-real
// values in exported tables (ratio 1e-8 -> "0.0000").
function fmtSmall(v: number, digits = 4): string {
  if (v !== 0 && Number.isFinite(v) && Math.abs(v) < 10 ** -digits) return v.toExponential(3);
  return v.toFixed(digits);
}
export const MAX_ION_SPECIES = 10000;
const err = (error: string): Err => ({ ok: false, error });

export type IonicStrengthResult =
  | {
      ok: true;
      ionicStrengthMm: number;
      ionicStrengthM: number;
      debyeLengthNm: number;
      tempC: number;
      tableData: TableData;
    }
  | Err;

export function computeIonicStrength(ions: IonSpecies[], tempC = 25): IonicStrengthResult {
  if (!Array.isArray(ions) || ions.length === 0)
    return err("At least one ion species is required.");
  if (ions.length > MAX_ION_SPECIES)
    return err(`Too many ion species (max ${MAX_ION_SPECIES}).`);
  if (!Number.isFinite(tempC) || tempC < -10 || tempC > 100)
    return err("Temperature must be between -10 and 100 C.");
  let sum = 0;
  let netChargeMm = 0;
  for (const ion of ions) {
    if (!ion || typeof ion !== "object")
      return err("Each ion must be an object with name, concMm and charge.");
    if (!Number.isFinite(ion.concMm) || ion.concMm < 0)
      return err(`Concentration for ${ion.name} must be finite and >= 0 mM.`);
    if (!Number.isInteger(ion.charge) || ion.charge === 0 || Math.abs(ion.charge) > 6)
      return err(`Charge for ${ion.name} must be a non-zero integer with |z| <= 6.`);
    sum += ion.concMm * ion.charge * ion.charge;
    netChargeMm += ion.concMm * ion.charge;
  }
  const ionicStrengthMm = 0.5 * sum;
  if (!(ionicStrengthMm > 0) || !Number.isFinite(ionicStrengthMm))
    return err("Ionic strength is zero or overflowed; check the concentrations.");
  const ionicStrengthM = ionicStrengthMm / 1000;
  // Debye length: sqrt(eps_r eps_0 k_B T / (2 N_A e^2 I)), I in mol/m^3.
  const epsR = 87.74 - 0.4008 * tempC + 9.398e-4 * tempC ** 2 - 1.41e-6 * tempC ** 3;
  const eps0 = 8.8541878128e-12;
  const kB = 1.380649e-23;
  const nA = 6.02214076e23;
  const e = 1.602176634e-19;
  const tempK = tempC + 273.15;
  const debyeM = Math.sqrt((epsR * eps0 * kB * tempK) / (2 * nA * e * e * ionicStrengthM * 1000));
  const debyeLengthNm = debyeM * 1e9;
  if (!Number.isFinite(debyeLengthNm)) return err("Debye length overflowed; check the inputs.");
  return {
    ok: true,
    ionicStrengthMm,
    ionicStrengthM,
    debyeLengthNm,
    tempC,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Ionic strength (mM)", fmtSmall(ionicStrengthMm, 3), "I = 1/2 sum c_i z_i^2 (concentrations, not activities)"],
        ["Ionic strength (M)", ionicStrengthM.toExponential(3), ""],
        ["Debye length (nm)", fmtSmall(debyeLengthNm, 3), `water at ${tempC} C, eps_r = ${epsR.toFixed(1)}; dilute-limit formula`],
        ...(Math.abs(netChargeMm) > 1e-9
          ? [["Net charge (mM of charge)", fmtSmall(netChargeMm, 3), "not electroneutral: a counter-ion may be missing"]]
          : []),
      ],
    },
  };
}

export type HendersonHasselbalchResult =
  | {
      ok: true;
      ratioBaseToAcid: number;
      acidMm: number;
      baseMm: number;
      bufferCapacityMmPerPh: number;
      tableData: TableData;
    }
  | Err;

export function computeHendersonHasselbalch(input: {
  pKa: number;
  pH: number;
  totalMm: number;
}): HendersonHasselbalchResult {
  if (!Number.isFinite(input.pKa) || input.pKa < -2 || input.pKa > 16)
    return err("pKa must be between -2 and 16.");
  if (!Number.isFinite(input.pH) || input.pH < -2 || input.pH > 16)
    return err("pH must be between -2 and 16.");
  if (!Number.isFinite(input.totalMm) || input.totalMm <= 0)
    return err("Total buffer concentration must be finite and > 0 mM.");
  const ratioBaseToAcid = 10 ** (input.pH - input.pKa);
  const baseMm = (input.totalMm * ratioBaseToAcid) / (1 + ratioBaseToAcid);
  const acidMm = input.totalMm - baseMm;
  const ka = 10 ** -input.pKa;
  const h = 10 ** -input.pH;
  const totalM = input.totalMm / 1000;
  const bufferCapacityMmPerPh =
    1000 * 2.302585 * totalM * ((ka * h) / (ka + h) ** 2) +
    1000 * 2.302585 * (h + 1e-14 / h);
  if (![ratioBaseToAcid, acidMm, baseMm, bufferCapacityMmPerPh].every(Number.isFinite))
    return err("Buffer calculation overflowed; check the inputs.");
  return {
    ok: true,
    ratioBaseToAcid,
    acidMm,
    baseMm,
    bufferCapacityMmPerPh,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["[A-]/[HA] ratio", fmtSmall(ratioBaseToAcid), `pH ${input.pH}, pKa ${input.pKa}`],
        ["Acid form HA (mM)", fmtSmall(acidMm, 3), "single-pKa speciation; polyprotic buffers need one step at a time"],
        ["Base form A- (mM)", fmtSmall(baseMm, 3), ""],
        ["Buffer capacity (mM per pH unit)", fmtSmall(bufferCapacityMmPerPh, 3), "buffer term peaks at pH = pKa; water term (Kw at 25 C) dominates at pH extremes"],
      ],
    },
  };
}

export type TrisResult =
  | {
      ok: true;
      pKaAtTemp: number;
      pHAtTemp: number;
      ratioBaseToAcid: number;
      tableData: TableData;
    }
  | Err;

// Tris: pKa 8.07 at 25 C, dpKa/dT = -0.028 per C (standard bench value).
export const TRIS_PKA_25 = 8.07;
export const TRIS_DPKA_DT = -0.028;

export function computeTrisTemperature(input: {
  pHSet: number;
  tempSetC: number;
  tempUseC: number;
}): TrisResult {
  if (!Number.isFinite(input.pHSet) || input.pHSet < 0 || input.pHSet > 14)
    return err("Set pH must be between 0 and 14.");
  for (const [name, v] of [
    ["Set temperature", input.tempSetC],
    ["Use temperature", input.tempUseC],
  ] as const) {
    if (!Number.isFinite(v) || v < -10 || v > 100) return err(`${name} must be between -10 and 100 C.`);
  }
  const pKaAtTemp = TRIS_PKA_25 + TRIS_DPKA_DT * (input.tempUseC - 25);
  const pHAtTemp = input.pHSet + TRIS_DPKA_DT * (input.tempUseC - input.tempSetC);
  if (pHAtTemp < 0 || pHAtTemp > 14)
    return err(`Linear Tris extrapolation gives pH ${pHAtTemp.toFixed(2)} at ${input.tempUseC} C, outside 0-14; check the set pH and temperatures.`);
  const ratioBaseToAcid = 10 ** (pHAtTemp - pKaAtTemp);
  return {
    ok: true,
    pKaAtTemp,
    pHAtTemp,
    ratioBaseToAcid,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        [`Tris pKa at ${input.tempUseC} C`, pKaAtTemp.toFixed(3), "pKa 8.07 at 25 C, -0.028/C"],
        [`Actual pH at ${input.tempUseC} C`, pHAtTemp.toFixed(3), `set to ${input.pHSet} at ${input.tempSetC} C`],
        ["[base]/[acid] ratio", fmtSmall(ratioBaseToAcid), "unchanged by temperature"],
      ],
    },
  };
}
