// Extrusion bioprinting: nozzle wall shear, filament diameter from
// flow/speed, and print time/volume (Roadmap D4-160).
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

export interface NozzleShearResult { shearRatePerS: number; shearStressPa: number; tableData: TableData }
export function computeNozzleShear(input: { flowUlMin: number; nozzleRadiusUm?: number; viscosityPaS?: number }): Result<NozzleShearResult> {
  const flowUlMin = input?.flowUlMin;
  const nozzleRadiusUm = input?.nozzleRadiusUm ?? 200;
  const viscosityPaS = input?.viscosityPaS ?? 0.5;
  if ([flowUlMin, nozzleRadiusUm, viscosityPaS].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Flow, nozzle radius and viscosity must be positive." };
  }
  // Newtonian wall shear rate in a cylindrical nozzle: gamma = 4Q/(pi r^3).
  const qM3S = (flowUlMin * 1e-9) / 60;
  const rM = nozzleRadiusUm * 1e-6;
  const shearRatePerS = (4 * qM3S) / (Math.PI * rM ** 3);
  const shearStressPa = viscosityPaS * shearRatePerS;
  if (!finite([shearRatePerS, shearStressPa])) return { ok: false, error: NOT_FINITE };
  return { ok: true, shearRatePerS, shearStressPa, tableData: {
    columns: ["Bioprinting nozzle shear", "Value"],
    rows: [["Wall shear rate", `${shearRatePerS.toFixed(1)} /s`],
           ["Wall shear stress", `${shearStressPa.toFixed(2)} Pa`],
           ["Assumptions", `Nozzle radius ${nozzleRadiusUm} um, viscosity ${viscosityPaS} Pa.s, Newtonian (bioinks shear-thin; treat as upper bound)`]],
  } };
}

export interface FilamentResult { filamentDiameterMm: number; tableData: TableData }
export function computeFilamentDiameter(input: { speedMmS: number; flowUlMin?: number }): Result<FilamentResult> {
  const speedMmS = input?.speedMmS;
  const flowUlMin = input?.flowUlMin ?? 10;
  if ([speedMmS, flowUlMin].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Print speed and flow must be positive." };
  }
  // Volume conservation: filament area A = Q/v (uL = mm^3).
  const areaMm2 = (flowUlMin / 60) / speedMmS;
  const filamentDiameterMm = Math.sqrt((4 * areaMm2) / Math.PI);
  if (!finite([filamentDiameterMm])) return { ok: false, error: NOT_FINITE };
  return { ok: true, filamentDiameterMm, tableData: {
    columns: ["Bioprinting filament", "Value"],
    rows: [["Filament diameter", `${filamentDiameterMm.toFixed(3)} mm`],
           ["Assumptions", `Flow ${flowUlMin} uL/min, circular filament, no die swell or spreading`]],
  } };
}

export interface PrintTimeResult { minutes: number; volumeUl: number; tableData: TableData }
export function computePrintTime(input: { pathLengthMm: number; speedMmS?: number; flowUlMin?: number }): Result<PrintTimeResult> {
  const pathLengthMm = input?.pathLengthMm;
  const speedMmS = input?.speedMmS ?? 10;
  const flowUlMin = input?.flowUlMin ?? 10;
  if ([pathLengthMm, speedMmS, flowUlMin].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Path length, speed and flow must be positive." };
  }
  const minutes = pathLengthMm / speedMmS / 60;
  const volumeUl = flowUlMin * minutes;
  if (!finite([minutes, volumeUl])) return { ok: false, error: NOT_FINITE };
  return { ok: true, minutes, volumeUl, tableData: {
    columns: ["Bioprinting print time", "Value"],
    rows: [["Print time", `${minutes.toFixed(2)} min`],
           ["Bioink volume", `${volumeUl.toFixed(1)} uL`],
           ["Assumptions", `Speed ${speedMmS} mm/s, flow ${flowUlMin} uL/min, travel moves excluded`]],
  } };
}
