// Hydrogel swelling ratio, crosslink density from shear modulus, and
// mesh-size estimate (Roadmap D4-158).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const finite = (vals: number[]) => vals.every(Number.isFinite);
const NOT_FINITE = "Result is not finite; check input magnitudes.";

export interface SwellingResult { swellingRatio: number; waterContentPct: number; tableData: TableData }
export function computeHydrogelSwelling(input: { swollenMassG: number; dryMassG: number }): Result<SwellingResult> {
  const { swollenMassG, dryMassG } = input ?? ({} as never);
  if ([swollenMassG, dryMassG].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Swollen and dry masses must be positive." };
  }
  if (swollenMassG < dryMassG) return { ok: false, error: "Swollen mass cannot be below dry mass." };
  const swellingRatio = (swollenMassG - dryMassG) / dryMassG;
  const waterContentPct = ((swollenMassG - dryMassG) / swollenMassG) * 100;
  if (!finite([swellingRatio, waterContentPct])) return { ok: false, error: NOT_FINITE };
  return { ok: true, swellingRatio, waterContentPct, tableData: {
    columns: ["Hydrogel swelling", "Value"],
    rows: [["Mass swelling ratio Q", swellingRatio.toFixed(3)],
           ["Water content", `${waterContentPct.toFixed(1)}%`],
           ["Dry mass (assumed)", `${dryMassG} g`]],
  } };
}

export interface CrosslinkResult { crosslinkMolM3: number; mcKgMol: number; tableData: TableData }
export function computeHydrogelCrosslink(input: { shearModulusPa: number; tempK?: number; densityKgM3?: number }): Result<CrosslinkResult> {
  const shearModulusPa = input?.shearModulusPa;
  const tempK = input?.tempK ?? 310;
  const densityKgM3 = input?.densityKgM3 ?? 1000;
  if ([shearModulusPa, tempK, densityKgM3].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Shear modulus, temperature and density must be positive." };
  }
  // Rubber elasticity: G = nu * R * T; Mc = rho / nu.
  const crosslinkMolM3 = shearModulusPa / (8.314 * tempK);
  const mcKgMol = densityKgM3 / crosslinkMolM3;
  if (!finite([crosslinkMolM3, mcKgMol])) return { ok: false, error: NOT_FINITE };
  return { ok: true, crosslinkMolM3, mcKgMol, tableData: {
    columns: ["Hydrogel crosslink density", "Value"],
    rows: [["Crosslink density nu = G/(RT)", `${crosslinkMolM3.toPrecision(4)} mol/m^3`],
           ["Mc (rho/nu)", `${mcKgMol.toPrecision(4)} kg/mol`],
           ["Assumptions", `T=${tempK} K, rho=${densityKgM3} kg/m^3, affine rubber elasticity`]],
  } };
}

export interface MeshResult { meshNm: number; tableData: TableData }
export function computeHydrogelMesh(input: { shearModulusPa: number; tempK?: number }): Result<MeshResult> {
  const shearModulusPa = input?.shearModulusPa;
  const tempK = input?.tempK ?? 310;
  if ([shearModulusPa, tempK].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Shear modulus and temperature must be positive." };
  }
  const nu = shearModulusPa / (8.314 * tempK);
  // Mean spacing between crosslinks: xi ~ (nu * N_A)^(-1/3).
  const meshNm = Math.pow(1 / (nu * 6.02214076e23), 1 / 3) * 1e9;
  if (!finite([meshNm])) return { ok: false, error: NOT_FINITE };
  return { ok: true, meshNm, tableData: {
    columns: ["Hydrogel mesh size", "Value"],
    rows: [["Mesh size estimate xi", `${meshNm.toFixed(2)} nm`],
           ["Assumptions", `T=${tempK} K; xi=(nu*N_A)^(-1/3), order-of-magnitude estimate`]],
  } };
}
