// Cryopreservation, Lyophilization Cake & Post-Thaw Recovery Calculator (Roadmap D4-46).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type CryoMixResult =
  | {
      ok: true;
      freezeMixTotalMl: number;
      dmsoStockVolMl: number;
      baseMediaVolMl: number;
      finalTotalVolMl: number;
      twoXConcPct: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeCryoFreezeMix(input: {
  cellSuspensionMl: number;
  targetFinalDmsoPct: number;
  stockDmsoPct?: number;
}): CryoMixResult {
  const { cellSuspensionMl, targetFinalDmsoPct, stockDmsoPct = 100 } = input;
  if (
    !Number.isFinite(cellSuspensionMl) ||
    !Number.isFinite(targetFinalDmsoPct) ||
    !Number.isFinite(stockDmsoPct)
  ) {
    return { ok: false, error: "All cryo freeze mix inputs must be finite numbers." };
  }
  if (cellSuspensionMl <= 0 || targetFinalDmsoPct <= 0 || stockDmsoPct <= 0) {
    return { ok: false, error: "Volume, target DMSO %, and stock DMSO % must be positive." };
  }
  if (targetFinalDmsoPct > 100 || stockDmsoPct > 100) {
    return { ok: false, error: "DMSO percentages cannot exceed 100%." };
  }
  const twoXConcPct = 2 * targetFinalDmsoPct;
  if (twoXConcPct > stockDmsoPct) {
    return {
      ok: false,
      error: `2× freeze medium (${twoXConcPct}%) cannot exceed DMSO stock (${stockDmsoPct}%).`,
    };
  }

  const freezeMixTotalMl = cellSuspensionMl;
  const dmsoStockVolMl = freezeMixTotalMl * (twoXConcPct / stockDmsoPct);
  const baseMediaVolMl = freezeMixTotalMl - dmsoStockVolMl;
  const finalTotalVolMl = 2 * cellSuspensionMl;
  if (![dmsoStockVolMl, baseMediaVolMl, finalTotalVolMl].every(Number.isFinite)) {
    return { ok: false, error: "Cryo mix result is out of range (overflow); check magnitudes." };
  }

  return {
    ok: true,
    freezeMixTotalMl,
    dmsoStockVolMl,
    baseMediaVolMl,
    finalTotalVolMl,
    twoXConcPct,
    tableData: {
      columns: ["Component", "Volume (mL)", "Notes"],
      rows: [
        [`DMSO stock (${stockDmsoPct}%)`, dmsoStockVolMl.toFixed(3), `2× mix = ${twoXConcPct}% DMSO`],
        ["Base medium / FBS", baseMediaVolMl.toFixed(3), "Balance of 2× mix"],
        ["Total 2× freeze medium", freezeMixTotalMl.toFixed(3), "Add 1:1 to cell suspension"],
        ["Final cryo volume", finalTotalVolMl.toFixed(3), `${targetFinalDmsoPct}% final DMSO`],
      ],
    },
  };
}

export type LyoCakeResult =
  | {
      ok: true;
      totalSolidsMg: number;
      cakeHeightMm: number;
      reconVolMl: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeLyoCake(input: {
  fillVolMl: number;
  totalSolidsPctWv: number;
  vialInnerDiamMm: number;
  targetReconConcMgMl: number;
}): LyoCakeResult {
  const { fillVolMl, totalSolidsPctWv, vialInnerDiamMm, targetReconConcMgMl } = input;
  if (
    !Number.isFinite(fillVolMl) ||
    !Number.isFinite(totalSolidsPctWv) ||
    !Number.isFinite(vialInnerDiamMm) ||
    !Number.isFinite(targetReconConcMgMl)
  ) {
    return { ok: false, error: "All lyophilization cake inputs must be finite numbers." };
  }
  if (
    fillVolMl <= 0 ||
    totalSolidsPctWv <= 0 ||
    vialInnerDiamMm <= 0 ||
    targetReconConcMgMl <= 0
  ) {
    return { ok: false, error: "Fill volume, solids %, vial diameter, and target conc must be > 0." };
  }
  if (totalSolidsPctWv > 100) {
    return { ok: false, error: "Total solids cannot exceed 100% w/v." };
  }

  // 1% w/v = 10 mg/mL
  const totalSolidsMg = fillVolMl * totalSolidsPctWv * 10;
  const radiusMm = vialInnerDiamMm / 2;
  const areaMm2 = Math.PI * radiusMm * radiusMm;
  const cakeHeightMm = (fillVolMl * 1000) / areaMm2; // 1 mL = 1000 mm^3
  const reconVolMl = totalSolidsMg / targetReconConcMgMl;
  if (![totalSolidsMg, cakeHeightMm, reconVolMl].every(Number.isFinite)) {
    return { ok: false, error: "Lyo cake result is out of range (overflow); check magnitudes." };
  }

  return {
    ok: true,
    totalSolidsMg,
    cakeHeightMm,
    reconVolMl,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Total dry solids", totalSolidsMg.toFixed(2), "mg"],
        ["Nominal cake height", cakeHeightMm.toFixed(2), "mm"],
        ["Reconstitution volume", reconVolMl.toFixed(3), "mL"],
      ],
    },
  };
}

export type PostThawResult =
  | {
      ok: true;
      grossRecoveryPct: number;
      viableCellsRecovered: number;
      viableYieldPct: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computePostThawRecovery(input: {
  cellsFrozen: number;
  cellsRecovered: number;
  viabilityPct: number;
}): PostThawResult {
  const { cellsFrozen, cellsRecovered, viabilityPct } = input;
  if (
    !Number.isFinite(cellsFrozen) ||
    !Number.isFinite(cellsRecovered) ||
    !Number.isFinite(viabilityPct)
  ) {
    return { ok: false, error: "All post-thaw inputs must be finite numbers." };
  }
  if (cellsFrozen <= 0 || cellsRecovered < 0 || viabilityPct < 0 || viabilityPct > 100) {
    return {
      ok: false,
      error: "Frozen > 0, recovered ≥ 0, and viability % in [0, 100] are required.",
    };
  }

  const grossRecoveryPct = (100 * cellsRecovered) / cellsFrozen;
  const viableCellsRecovered = cellsRecovered * (viabilityPct / 100);
  const viableYieldPct = (100 * viableCellsRecovered) / cellsFrozen;
  if (![grossRecoveryPct, viableCellsRecovered, viableYieldPct].every(Number.isFinite)) {
    return { ok: false, error: "Post-thaw result is out of range (overflow); check magnitudes." };
  }

  return {
    ok: true,
    grossRecoveryPct,
    viableCellsRecovered,
    viableYieldPct,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Gross recovery", `${grossRecoveryPct.toFixed(1)}%`, grossRecoveryPct > 100 ? "WARNING: recovered exceeds frozen (counting error?)" : "Total recovered / frozen"],
        ["Viable cells recovered", viableCellsRecovered.toExponential(2), `${viabilityPct}% viable`],
        ["Viable yield", `${viableYieldPct.toFixed(1)}%`, "Viable recovered / frozen"],
      ],
    },
  };
}
