// Biologics Formulation Viscosity (Ross-Minton), Syringe Glide Force & Injectable Dose Volume (Roadmap D4-115).
import type { TableData } from "../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const NEEDLE_ID_MM: Record<string, number> = {
  "25G": 0.26,
  "27G": 0.21,
  "29G": 0.184,
  "30G": 0.159,
};

export interface SyringeGlideResult {
  flowRateMlS: number;
  deltaPKpa: number;
  fHydroN: number;
  fTotalN: number;
  scAcceptable: boolean;
  tableData: TableData;
}

export function computeSyringeGlideForce(input: {
  needleGauge?: string;
  needleIdMm?: number;
  needleLenMm?: number;
  barrelIdMm?: number;
  viscosityCp: number;
  volumeMl: number;
  injectionTimeS: number;
  frictionN?: number;
}): Result<SyringeGlideResult> {
  const { needleGauge = "27G", needleIdMm, needleLenMm = 12.7, barrelIdMm = 6.35, viscosityCp, volumeMl, injectionTimeS, frictionN = 2.5 } = input ?? {};
  const idMm = needleIdMm ?? NEEDLE_ID_MM[needleGauge];
  if (!Number.isFinite(idMm) || idMm <= 0) return { ok: false, error: `Unknown needleGauge "${needleGauge}" or invalid needleIdMm.` };
  for (const [k, v] of [["needleLenMm", needleLenMm], ["barrelIdMm", barrelIdMm], ["viscosityCp", viscosityCp], ["volumeMl", volumeMl], ["injectionTimeS", injectionTimeS]] as const) {
    if (!Number.isFinite(v) || v <= 0) return { ok: false, error: `${k} must be finite and > 0.` };
  }
  if (!Number.isFinite(frictionN) || frictionN < 0) return { ok: false, error: "frictionN must be >= 0." };

  const flowRateMlS = volumeMl / injectionTimeS;
  const qM3S = flowRateMlS * 1e-6;
  const muPaS = viscosityCp * 1e-3;
  const rNeedleM = (idMm / 2) * 1e-3;
  const lenM = needleLenMm * 1e-3;
  const rBarrelM = (barrelIdMm / 2) * 1e-3;

  // Hagen-Poiseuille pressure drop across cylindrical needle
  const deltaPPa = (8 * muPaS * lenM * qM3S) / (Math.PI * Math.pow(rNeedleM, 4));
  const areaBarrelM2 = Math.PI * rBarrelM * rBarrelM;
  const fHydroN = deltaPPa * areaBarrelM2;
  const fTotalN = fHydroN + frictionN;
  const scAcceptable = fTotalN <= 20;

  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Flow rate (mL/s)", flowRateMlS.toFixed(3)],
      ["Pressure drop ΔP (kPa)", (deltaPPa / 1000).toFixed(1)],
      ["Hydrodynamic force (N)", fHydroN.toFixed(2)],
      ["Total glide force (N)", fTotalN.toFixed(2)],
      ["SC injectability (≤ 20 N)", scAcceptable ? "Acceptable" : "Exceeds 20 N"],
    ],
  };
  return { ok: true, flowRateMlS, deltaPKpa: deltaPPa / 1000, fHydroN, fTotalN, scAcceptable, tableData };
}

export interface RossMintonResult {
  etaCp: number;
  maxInjectableConcMgMl: number;
  tableData: TableData;
}

export function computeRossMintonVisc(input: {
  eta0Cp?: number;
  intrinsicViscMlMg?: number;
  crowdingRatioKv?: number;
  concMgMl: number;
  targetMaxCp?: number;
}): Result<RossMintonResult> {
  const { eta0Cp = 1.0, intrinsicViscMlMg = 0.0065, crowdingRatioKv = 0.45, concMgMl, targetMaxCp = 20 } = input ?? {};
  if (!Number.isFinite(eta0Cp) || eta0Cp <= 0 || !Number.isFinite(intrinsicViscMlMg) || intrinsicViscMlMg <= 0 || !Number.isFinite(crowdingRatioKv) || crowdingRatioKv <= 0) {
    return { ok: false, error: "eta0Cp, intrinsicViscMlMg, and crowdingRatioKv must be > 0." };
  }
  if (!Number.isFinite(concMgMl) || concMgMl < 0) return { ok: false, error: "concMgMl must be >= 0." };
  if (!Number.isFinite(targetMaxCp) || targetMaxCp <= eta0Cp) return { ok: false, error: "targetMaxCp must be > eta0Cp." };

  const denom = 1 - crowdingRatioKv * intrinsicViscMlMg * concMgMl;
  if (denom <= 0.05) {
    return { ok: false, error: "Concentration exceeds Ross–Minton packing limit." };
  }
  const etaCp = eta0Cp * Math.exp((intrinsicViscMlMg * concMgMl) / denom);
  const lnRatio = Math.log(targetMaxCp / eta0Cp);
  const maxInjectableConcMgMl = lnRatio / (intrinsicViscMlMg * (1 + crowdingRatioKv * lnRatio));
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Predicted viscosity (cP)", etaCp.toFixed(2)],
      [`Max conc for ${targetMaxCp} cP (mg/mL)`, maxInjectableConcMgMl.toFixed(1)],
    ],
  };
  return { ok: true, etaCp, maxInjectableConcMgMl, tableData };
}

export interface InjectableDoseVolResult {
  netDoseVolMl: number;
  injectionSites: number;
  volPerSiteMl: number;
  totalDrawVolMl: number;
  tableData: TableData;
}

export function computeInjectableDoseVol(input: {
  doseMg: number;
  stockConcMgMl: number;
  maxSiteVolMl?: number;
  deadVolMl?: number;
}): Result<InjectableDoseVolResult> {
  const { doseMg, stockConcMgMl, maxSiteVolMl = 2.0, deadVolMl = 0.15 } = input ?? {};
  if (!Number.isFinite(doseMg) || doseMg <= 0 || !Number.isFinite(stockConcMgMl) || stockConcMgMl <= 0 || !Number.isFinite(maxSiteVolMl) || maxSiteVolMl <= 0) {
    return { ok: false, error: "doseMg, stockConcMgMl, and maxSiteVolMl must be > 0." };
  }
  if (!Number.isFinite(deadVolMl) || deadVolMl < 0) return { ok: false, error: "deadVolMl must be >= 0." };
  const netDoseVolMl = doseMg / stockConcMgMl;
  const injectionSites = Math.max(1, Math.ceil(netDoseVolMl / maxSiteVolMl));
  const volPerSiteMl = netDoseVolMl / injectionSites;
  const totalDrawVolMl = netDoseVolMl + injectionSites * deadVolMl;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Net dose volume (mL)", netDoseVolMl.toFixed(3)],
      ["Injection sites required", String(injectionSites)],
      ["Volume / site (mL)", volPerSiteMl.toFixed(3)],
      ["Total draw incl. dead vol (mL)", totalDrawVolMl.toFixed(3)],
    ],
  };
  return { ok: true, netDoseVolMl, injectionSites, volPerSiteMl, totalDrawVolMl, tableData };
}
