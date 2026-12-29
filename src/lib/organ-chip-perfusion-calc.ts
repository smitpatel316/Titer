// Organ-chip perfusion: rectangular-channel wall shear stress, residence
// time and oxygen delivery (Roadmap D4-156).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface ShearResult {
  shearDynCm2: number;
  shearPa: number;
  tableData: TableData;
}

export function computeChipWallShear(input: {
  flowUlMin: number;
  widthMm: number;
  heightUm: number;
  viscosityCp?: number;
}): Result<ShearResult> {
  const { flowUlMin, widthMm, heightUm } = input ?? ({} as never);
  const viscosityCp = input?.viscosityCp ?? 1;
  if ([flowUlMin, widthMm, heightUm, viscosityCp].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Flow, channel dimensions and viscosity must be positive." };
  }
  if (heightUm >= widthMm * 1000) {
    return { ok: false, error: "Parallel-plate shear formula needs channel height below width." };
  }
  // tau = 6 mu Q / (w h^2); SI: mu Pa.s = cP*1e-3, Q m3/s = uL/min*1e-9/60,
  // w m = mm*1e-3, h m = um*1e-6.
  const mu = viscosityCp * 1e-3;
  const q = (flowUlMin * 1e-9) / 60;
  const w = widthMm * 1e-3;
  const h = heightUm * 1e-6;
  const shearPa = (6 * mu * q) / (w * h * h);
  const shearDynCm2 = shearPa * 10;
  const tableData: TableData = {
    columns: ["Organ-chip wall shear", "Value"],
    rows: [
      ["Wall shear stress", `${shearDynCm2.toFixed(3)} dyn/cm^2 (${shearPa.toFixed(4)} Pa)`],
      ["Flow rate", `${flowUlMin} uL/min`],
      ...(widthMm * 1000 < 5 * heightUm
        ? [["Geometry warning", "Width:height < 5:1; parallel-plate shear is approximate for this channel"]]
        : []),
    ],
  };
  if (![shearDynCm2, shearPa].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, shearDynCm2, shearPa, tableData };
}

export interface ResidenceResult {
  channelVolUl: number;
  residenceMin: number;
  tableData: TableData;
}

export function computeChipResidenceTime(input: {
  flowUlMin: number;
  widthMm: number;
  heightUm: number;
  lengthMm: number;
}): Result<ResidenceResult> {
  const { flowUlMin, widthMm, heightUm, lengthMm } = input ?? ({} as never);
  if ([flowUlMin, widthMm, heightUm, lengthMm].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Flow and channel dimensions must be positive." };
  }
  // mm * um * mm = 1e-3 * 1e-6 * 1e-3 m3 = 1e-12 m3 = 1e-3 uL per unit product.
  const channelVolUl = widthMm * heightUm * lengthMm * 1e-3;
  const residenceMin = channelVolUl / flowUlMin;
  const tableData: TableData = {
    columns: ["Organ-chip residence", "Value"],
    rows: [
      ["Channel volume", `${channelVolUl.toFixed(2)} uL`],
      ["Mean residence time", `${residenceMin.toFixed(2)} min`],
    ],
  };
  if (![channelVolUl, residenceMin].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, channelVolUl, residenceMin, tableData };
}

export interface OxygenResult {
  oxygenNmolMin: number;
  perMillionCellsNmolMin: number;
  tableData: TableData;
}

export function computeChipOxygenDelivery(input: {
  flowUlMin: number;
  inletO2Um: number;
  cellCount?: number;
}): Result<OxygenResult> {
  const { flowUlMin, inletO2Um } = input ?? ({} as never);
  const cellCount = input?.cellCount ?? 1e6;
  if ([flowUlMin, inletO2Um, cellCount].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Flow, inlet O2 and cell count must be positive." };
  }
  // uL/min * umol/L: 1 uL = 1e-6 L, so nmol/min = flow * conc / 1000.
  const oxygenNmolMin = (flowUlMin * inletO2Um) / 1000;
  const perMillionCellsNmolMin = oxygenNmolMin / (cellCount / 1e6);
  const tableData: TableData = {
    columns: ["Organ-chip oxygen delivery", "Value"],
    rows: [
      ["O2 delivery rate", `${oxygenNmolMin.toFixed(3)} nmol/min`],
      ["Per 10^6 cells", `${perMillionCellsNmolMin.toFixed(3)} nmol/min`],
    ],
  };
  if (![oxygenNmolMin, perMillionCellsNmolMin].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, oxygenNmolMin, perMillionCellsNmolMin, tableData };
}
