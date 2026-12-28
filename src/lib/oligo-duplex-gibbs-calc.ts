// Oligo Duplex SantaLucia (1998) Thermodynamics, Owczarzy Salt Tm & Nearest-Neighbor ε_260 (Roadmap D4-104).
import type { TableData } from "../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const R_KCAL = 1.98720425864083e-3; // kcal / (mol*K)

// SantaLucia (1998) unified DNA nearest-neighbor parameters: [ΔH kcal/mol, ΔS cal/(mol*K)]
const NN_PARAMS: Record<string, [number, number]> = {
  AA: [-7.9, -22.2], TT: [-7.9, -22.2],
  AT: [-7.2, -20.4],
  TA: [-7.2, -21.3],
  CA: [-8.5, -22.7], TG: [-8.5, -22.7],
  GT: [-8.4, -22.4], AC: [-8.4, -22.4],
  CT: [-7.8, -21.0], AG: [-7.8, -21.0],
  GA: [-8.2, -22.2], TC: [-8.2, -22.2],
  CG: [-10.6, -27.2],
  GC: [-9.8, -24.4],
  GG: [-8.0, -19.9], CC: [-8.0, -19.9],
};

// Cavaluzzi-Borer / Tataurov ssDNA 260 nm extinction coefficients (L / (mol*cm))
const MONO_EPS: Record<string, number> = { A: 15400, C: 7400, G: 11500, T: 8700 };
const DI_EPS: Record<string, number> = {
  AA: 27400, AC: 21200, AG: 25000, AT: 22800,
  CA: 21200, CC: 14600, CG: 18000, CT: 15200,
  GA: 25200, GC: 17600, GG: 21600, GT: 20000,
  TA: 23400, TC: 16200, TG: 19000, TT: 16800,
};
const BASE_MW: Record<string, number> = { A: 313.21, C: 289.18, G: 329.21, T: 304.2 };
const COMP: Record<string, string> = { A: "T", T: "A", C: "G", G: "C" };

function cleanDna(raw: string): Result<{ seq: string }> {
  if (typeof raw !== "string") return { ok: false, error: "Sequence must be a string." };
  const seq = raw.trim().toUpperCase().replace(/\s+/g, "");
  if (seq.length < 4 || seq.length > 200 || !/^[ACGT]+$/.test(seq)) {
    return { ok: false, error: "DNA sequence must contain 4–200 ACGT bases only." };
  }
  return { ok: true, seq };
}

function revComp(seq: string): string {
  let out = "";
  for (let i = seq.length - 1; i >= 0; i--) out += COMP[seq[i]];
  return out;
}

export interface NnDuplexResult {
  sequence: string;
  lengthBp: number;
  gcPct: number;
  isSelfComplementary: boolean;
  deltaH: number;
  deltaS: number;
  deltaG37: number;
  tmC: number;
  fractionAnnealed: number;
  tableData: TableData;
}

export function computeNnDuplexThermo(input: {
  sequence: string;
  naMm?: number;
  strandConcNm?: number;
  tempC?: number;
}): Result<NnDuplexResult> {
  const cleaned = cleanDna(input?.sequence);
  if (!cleaned.ok) return cleaned;
  const seq = cleaned.seq;
  const { naMm = 50, strandConcNm = 250, tempC = 55 } = input ?? {};
  if (!Number.isFinite(naMm) || naMm <= 0 || naMm > 2000) return { ok: false, error: "[Na+] must be in (0, 2000] mM." };
  if (!Number.isFinite(strandConcNm) || strandConcNm <= 0) return { ok: false, error: "Strand concentration must be > 0 nM." };
  if (!Number.isFinite(tempC) || tempC < -10 || tempC > 110) return { ok: false, error: "Temperature must be in [-10, 110] °C." };

  let dH = 0;
  let dS = 0;
  for (let i = 0; i < seq.length - 1; i++) {
    const pair = seq.slice(i, i + 2);
    const [h, s] = NN_PARAMS[pair];
    dH += h;
    dS += s;
  }
  // Initiation parameters (SantaLucia 1998)
  for (const term of [seq[0], seq[seq.length - 1]]) {
    if (term === "G" || term === "C") {
      dH += 0.1;
      dS += -2.8;
    } else {
      dH += 2.3;
      dS += 4.1;
    }
  }
  const isSelf = seq === revComp(seq);
  if (isSelf) dS += -1.4;

  // SantaLucia (1998) monovalent salt correction
  const naM = naMm / 1000;
  const dSSalt = dS + 0.368 * (seq.length - 1) * Math.log(naM);
  const deltaG37 = dH - (310.15 * dSSalt) / 1000;
  const ctM = strandConcNm * 1e-9;
  const denomConc = isSelf ? ctM : ctM / 4;
  const tmK = (dH * 1000) / (dSSalt + R_KCAL * 1000 * Math.log(denomConc));
  const tmC = tmK - 273.15;

  // Equilibrium annealed fraction at tempC
  const tK = tempC + 273.15;
  const dGT = dH - (tK * dSSalt) / 1000;
  const kEq = Math.exp(-dGT / (R_KCAL * tK));
  // Sweep 185: self-complementary 2A<=>D obeys f = 2x(1-f)^2 with
  // x = K*Ct (f = 0.5 at Tm where K = 1/Ct); the A+B formula below
  // gave 0.382 at Tm. Non-self equimolar strands obey f = x(1-f)^2.
  const x = kEq * (isSelf ? ctM : ctM * 0.5);
  const fractionAnnealed = !(x > 0) ? 0 : x > 1e6 ? 1
    : isSelf ? (4 * x + 1 - Math.sqrt(8 * x + 1)) / (4 * x)
    : (1 + 2 * x - Math.sqrt(1 + 4 * x)) / (2 * x);
  const gcCount = (seq.match(/[GC]/g) ?? []).length;
  const gcPct = (gcCount / seq.length) * 100;

  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Length (bp)", String(seq.length)],
      ["GC (%)", gcPct.toFixed(1)],
      ["ΔH° (kcal/mol)", dH.toFixed(2)],
      ["ΔS° salt (cal/mol·K)", dSSalt.toFixed(2)],
      ["ΔG°₃₇ (kcal/mol)", deltaG37.toFixed(2)],
      ["Tm (°C)", tmC.toFixed(2)],
      ["Annealed (%)", (fractionAnnealed * 100).toFixed(1)],
    ],
  };
  return { ok: true, sequence: seq, lengthBp: seq.length, gcPct, isSelfComplementary: isSelf, deltaH: dH, deltaS: dSSalt, deltaG37, tmC, fractionAnnealed, tableData };
}

export interface OwczarzyResult {
  regime: "monovalent" | "mixed" | "divalent";
  ratioR: number;
  tmSaltC: number;
  deltaTmC: number;
  tableData: TableData;
}

export function computeOwczarzySaltTm(input: {
  tm1MC: number;
  gcFraction: number;
  lengthBp: number;
  naMm: number;
  mgMm?: number;
}): Result<OwczarzyResult> {
  const { tm1MC, gcFraction, lengthBp, naMm, mgMm = 0 } = input ?? {};
  if (!Number.isFinite(tm1MC) || tm1MC < -20 || tm1MC > 120) return { ok: false, error: "tm1MC must be in [-20, 120] °C." };
  if (!Number.isFinite(gcFraction) || gcFraction < 0 || gcFraction > 1) return { ok: false, error: "gcFraction must be in [0, 1]." };
  if (!Number.isInteger(lengthBp) || lengthBp < 4) return { ok: false, error: "lengthBp must be an integer >= 4." };
  if (!Number.isFinite(naMm) || naMm <= 0) return { ok: false, error: "[Na+] must be > 0 mM." };
  if (!Number.isFinite(mgMm) || mgMm < 0) return { ok: false, error: "[Mg2+] must be >= 0 mM." };

  const naM = naMm / 1000;
  const mgM = mgMm / 1000;
  const ratioR = mgM > 0 ? Math.sqrt(mgM) / naM : 0;
  const t1m = tm1MC + 273.15;
  let invTm: number;
  let regime: "monovalent" | "mixed" | "divalent";
  const lnNa = Math.log(naM);
  const invNa = 1 / t1m + (4.29 * gcFraction - 3.95) * 1e-5 * lnNa + 9.40e-6 * lnNa * lnNa;

  if (mgM === 0 || ratioR < 0.22) {
    regime = "monovalent";
    invTm = invNa;
  } else {
    let a = 3.92e-5;
    const b = -9.11e-6;
    const c = 6.26e-5;
    let d = 1.42e-5;
    const e = -4.82e-4;
    const f = 5.25e-4;
    let g = 8.31e-5;
    if (ratioR < 6.0) {
      regime = "mixed";
      a = 3.92e-5 * (0.843 - 0.352 * Math.sqrt(naM) * lnNa);
      d = 1.42e-5 * (1.279 - 4.03e-3 * lnNa - 8.03e-3 * lnNa * lnNa);
      g = 8.31e-5 * (0.486 - 0.258 * lnNa + 5.25e-3 * lnNa * lnNa * lnNa);
    } else {
      regime = "divalent";
    }
    const lnMg = Math.log(mgM);
    invTm = 1 / t1m + a + b * lnMg + gcFraction * (c + d * lnMg) +
      (1 / (2 * (lengthBp - 1))) * (e + f * lnMg + g * lnMg * lnMg);
  }
  const tmSaltC = 1 / invTm - 273.15;
  const deltaTmC = tmSaltC - tm1MC;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Owczarzy R = √[Mg²⁺]/[Na⁺]", ratioR.toFixed(3)],
      ["Regime", regime],
      ["Tm at 1 M Na⁺ (°C)", tm1MC.toFixed(2)],
      ["Corrected Tm (°C)", tmSaltC.toFixed(2)],
      ["ΔTm (°C)", deltaTmC.toFixed(2)],
    ],
  };
  return { ok: true, regime, ratioR, tmSaltC, deltaTmC, tableData };
}

export interface OligoExtinctionResult {
  sequence: string;
  eps260: number;
  mwDa: number;
  nmolPerOd260: number;
  ugPerOd260: number;
  concUm: number;
  concNgUl: number;
  tableData: TableData;
}

export function computeOligoExtinction260(input: {
  sequence: string;
  a260?: number;
  pathlengthCm?: number;
}): Result<OligoExtinctionResult> {
  const cleaned = cleanDna(input?.sequence);
  if (!cleaned.ok) return cleaned;
  const seq = cleaned.seq;
  const { a260 = 1, pathlengthCm = 1 } = input ?? {};
  if (!Number.isFinite(a260) || a260 < 0) return { ok: false, error: "A260 must be >= 0." };
  if (!Number.isFinite(pathlengthCm) || pathlengthCm <= 0) return { ok: false, error: "Pathlength must be > 0 cm." };

  let diSum = 0;
  for (let i = 0; i < seq.length - 1; i++) diSum += DI_EPS[seq.slice(i, i + 2)];
  let midMono = 0;
  for (let i = 1; i < seq.length - 1; i++) midMono += MONO_EPS[seq[i]];
  const eps260 = diSum - midMono;

  let mwDa = -61.96; // unphosphorylated 5' OH ssDNA adjustment
  for (let i = 0; i < seq.length; i++) mwDa += BASE_MW[seq[i]];
  const nmolPerOd260 = 1e6 / eps260;
  const ugPerOd260 = (nmolPerOd260 * mwDa) / 1000;
  const concUm = (a260 / (eps260 * pathlengthCm)) * 1e6;
  const concNgUl = concUm * (mwDa / 1000);

  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["ε₂₆₀ (L/mol·cm)", String(eps260)],
      ["MW (Da)", mwDa.toFixed(2)],
      ["nmol / OD₂₆₀", nmolPerOd260.toFixed(3)],
      ["µg / OD₂₆₀", ugPerOd260.toFixed(3)],
      ["Conc (µM)", concUm.toFixed(3)],
      ["Conc (ng/µL)", concNgUl.toFixed(3)],
    ],
  };
  return { ok: true, sequence: seq, eps260, mwDa, nmolPerOd260, ugPerOd260, concUm, concNgUl, tableData };
}
