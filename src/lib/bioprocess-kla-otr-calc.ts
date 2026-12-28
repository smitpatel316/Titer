// Bioprocess Oxygen Mass Transfer (kLa / OTR), Impeller Power & P/V Scale-Up (Roadmap D4-91).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type OtrKlaResult =
  | {
      ok: true;
      drivingForceMgL: number;
      otrMgLHr: number;
      otrMmolLHr: number;
      maxOtrMgLHr: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeOtrKla(input: {
  klaPerHr: number;
  cStarMgL: number;
  cLiquidMgL: number;
}): OtrKlaResult {
  const { klaPerHr, cStarMgL, cLiquidMgL } = input;
  if (![klaPerHr, cStarMgL, cLiquidMgL].every(Number.isFinite)) {
    return { ok: false, error: "All OTR inputs must be finite numbers." };
  }
  if (klaPerHr <= 0 || cStarMgL <= 0) {
    return { ok: false, error: "kLa and C* saturation DO must be > 0." };
  }
  if (cLiquidMgL < 0 || cLiquidMgL > cStarMgL) {
    return { ok: false, error: "Dissolved oxygen C_L must lie in [0, C*]." };
  }
  const drivingForceMgL = cStarMgL - cLiquidMgL;
  const otrMgLHr = klaPerHr * drivingForceMgL;
  const otrMmolLHr = otrMgLHr / 32;
  const maxOtrMgLHr = klaPerHr * cStarMgL;

  return {
    ok: true,
    drivingForceMgL,
    otrMgLHr,
    otrMmolLHr,
    maxOtrMgLHr,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Driving Force (C* − C_L)", drivingForceMgL.toFixed(2), "mg O₂/L"],
        ["OTR (mass)", otrMgLHr.toFixed(2), "mg O₂/(L·h)"],
        ["OTR (molar)", otrMmolLHr.toFixed(2), "mmol O₂/(L·h)"],
        ["Max OTR (at C_L = 0)", maxOtrMgLHr.toFixed(2), "mg O₂/(L·h)"],
      ],
    },
  };
}

export type ImpellerPowerResult =
  | {
      ok: true;
      powerW: number;
      pvWM3: number;
      tipSpeedMS: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeImpellerPower(input: {
  powerNumberNp: number;
  densityKgM3: number;
  rpm: number;
  impellerDiameterM: number;
  volumeL: number;
}): ImpellerPowerResult {
  const { powerNumberNp, densityKgM3, rpm, impellerDiameterM, volumeL } = input;
  if (![powerNumberNp, densityKgM3, rpm, impellerDiameterM, volumeL].every(Number.isFinite)) {
    return { ok: false, error: "All impeller power inputs must be finite numbers." };
  }
  if (powerNumberNp <= 0 || densityKgM3 <= 0 || rpm <= 0 || impellerDiameterM <= 0 || volumeL <= 0) {
    return { ok: false, error: "Np, density, RPM, impeller diameter, and volume must all be > 0." };
  }
  const nRps = rpm / 60;
  const powerW = powerNumberNp * densityKgM3 * nRps ** 3 * impellerDiameterM ** 5;
  const pvWM3 = powerW / (volumeL / 1000);
  const tipSpeedMS = Math.PI * impellerDiameterM * nRps;

  return {
    ok: true,
    powerW,
    pvWM3,
    tipSpeedMS,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Impeller Power (P)", powerW.toFixed(2), "W"],
        ["Power / Volume (P/V)", pvWM3.toFixed(1), "W/m³"],
        ["Tip Speed (v_tip)", tipSpeedMS.toFixed(2), "m/s"],
      ],
    },
  };
}

export type ScaleUpPvResult =
  | {
      ok: true;
      criterion: "constant-pv" | "constant-tip-speed";
      targetRpm: number;
      pvRatio: number;
      tipSpeedRatio: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeScaleUpPv(input: {
  criterion: "constant-pv" | "constant-tip-speed";
  sourceRpm: number;
  sourceDiameterM: number;
  targetDiameterM: number;
}): ScaleUpPvResult {
  const { criterion, sourceRpm, sourceDiameterM, targetDiameterM } = input;
  if (criterion !== "constant-pv" && criterion !== "constant-tip-speed") {
    return { ok: false, error: 'criterion must be "constant-pv" or "constant-tip-speed".' };
  }
  if (![sourceRpm, sourceDiameterM, targetDiameterM].every(Number.isFinite)) {
    return { ok: false, error: "RPM and impeller diameters must be finite numbers." };
  }
  if (sourceRpm <= 0 || sourceDiameterM <= 0 || targetDiameterM <= 0) {
    return { ok: false, error: "RPM and impeller diameters must be > 0." };
  }

  const dRatio = sourceDiameterM / targetDiameterM;
  const targetRpm =
    criterion === "constant-pv" ? sourceRpm * dRatio ** (2 / 3) : sourceRpm * dRatio;
  const nRatio = targetRpm / sourceRpm;
  const pvRatio = nRatio ** 3 * (targetDiameterM / sourceDiameterM) ** 2;
  const tipSpeedRatio = nRatio * (targetDiameterM / sourceDiameterM);

  return {
    ok: true,
    criterion,
    targetRpm,
    pvRatio,
    tipSpeedRatio,
    tableData: {
      columns: ["Metric", "Value", "Note"],
      rows: [
        ["Criterion", criterion, "Geometrically similar tanks"],
        ["Target RPM", targetRpm.toFixed(1), "rpm"],
        ["P/V Ratio (target/source)", pvRatio.toFixed(3), criterion === "constant-pv" ? "Conserved" : "Decreases on scale-up"],
        ["Tip-Speed Ratio", tipSpeedRatio.toFixed(3), criterion === "constant-tip-speed" ? "Conserved" : "Increases on scale-up"],
      ],
    },
  };
}
