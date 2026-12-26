// Pure bench-pharmacology serial dilution & assay plate recipe calculator (Roadmap D4-6).
// Emits a mass-balanced pipetting schedule and a ready-to-fill XY Dose-Response TableData.
import type { TableData } from "../store/types";

export interface SerialDilutionInput {
  topConcentration: number;
  unit: string;
  stockConcentration: number;
  dilutionFactor: number;
  steps: number;
  replicates: number;
  wellVolumeUl: number;
  overagePct?: number;
  includeZeroControl?: boolean;
  targetDmsoPct?: number;
}

export interface DilutionStepRow {
  stepIndex: number;
  label: string;
  concentration: number;
  log10Conc: number | null;
  transferUl: number;
  diluentUl: number;
  finalPrepUl: number;
}

export interface SerialDilutionRecipe {
  unit: string;
  rows: DilutionStepRow[];
  totalDiluentUl: number;
  initialStockUl: number;
  dmsoPctAtTop: number | null;
  warnings: string[];
  table: TableData;
}

const fmtConc = (c: number): string => {
  if (c === 0) return "0";
  if (c >= 1e4 || c < 1e-3) return c.toExponential(3);
  return String(Number(c.toPrecision(5)));
};

export function buildSerialDilutionRecipe(
  input: SerialDilutionInput,
): SerialDilutionRecipe | { error: string } {
  const {
    topConcentration,
    stockConcentration,
    dilutionFactor,
    steps,
    replicates,
    wellVolumeUl,
  } = input;
  const overagePct = input.overagePct ?? 10;
  const includeZero = input.includeZeroControl ?? true;
  const unit = input.unit.trim() || "nM";

  if (!Number.isFinite(topConcentration) || topConcentration <= 0) {
    return { error: "Top concentration must be a strictly positive number." };
  }
  if (!Number.isFinite(stockConcentration) || stockConcentration < topConcentration) {
    return { error: "Stock concentration must be greater than or equal to top concentration." };
  }
  if (!Number.isFinite(dilutionFactor) || dilutionFactor <= 1) {
    return { error: "Dilution factor must be strictly greater than 1." };
  }
  if (!Number.isInteger(steps) || steps < 2) {
    return { error: "Steps must be an integer >= 2." };
  }
  if (!Number.isInteger(replicates) || replicates < 1) {
    return { error: "Replicates must be an integer >= 1." };
  }
  if (!Number.isFinite(wellVolumeUl) || wellVolumeUl <= 0) {
    return { error: "Well volume must be strictly positive." };
  }
  if (!Number.isFinite(overagePct) || overagePct < 0) {
    return { error: "Overage % must be >= 0." };
  }

  const useVol = replicates * wellVolumeUl * (1 + overagePct / 100);
  const carryVol = useVol / (dilutionFactor - 1);
  const rows: DilutionStepRow[] = [];
  const warnings: string[] = [];

  for (let i = 0; i < steps; i++) {
    const conc = topConcentration / dilutionFactor ** i;
    // Every step (including the last) preps useVol + carryVol: the transfer
    // into a step is carryVol, so carryVol / (useVol + carryVol) = 1/DF.
    // Prepping only useVol for the last step would make its ratio 1/(DF-1)
    // and its actual concentration DF/(DF-1)x the stated value; the excess
    // carryVol in the final step is simply discarded.
    const finalPrepUl = useVol + carryVol;
    const transferUl =
      i === 0 ? (finalPrepUl * topConcentration) / stockConcentration : carryVol;
    const diluentUl = finalPrepUl - transferUl;

    if (transferUl < 1) {
      warnings.push(
        `Step ${i + 1} requires transferring ${transferUl.toFixed(2)} µL (< 1 µL); consider an intermediate stock or larger volume.`,
      );
    }

    rows.push({
      stepIndex: i + 1,
      label: `D${i + 1}`,
      concentration: conc,
      log10Conc: Math.log10(conc),
      transferUl,
      diluentUl,
      finalPrepUl,
    });
  }

  if (includeZero) {
    rows.push({
      stepIndex: steps + 1,
      label: "Vehicle (0)",
      concentration: 0,
      log10Conc: null,
      transferUl: 0,
      diluentUl: useVol,
      finalPrepUl: useVol,
    });
  }

  const initialStockUl = rows[0]!.transferUl;
  const totalDiluentUl = rows.reduce((acc, r) => acc + r.diluentUl, 0);
  const dmsoPctAtTop = (topConcentration / stockConcentration) * 100;
  if (input.targetDmsoPct !== undefined && dmsoPctAtTop > input.targetDmsoPct) {
    warnings.push(
      `Top concentration implies ${dmsoPctAtTop.toFixed(2)}% solvent (> ${input.targetDmsoPct}% target).`,
    );
  }

  const repCols =
    replicates === 1
      ? ["Response"]
      : Array.from({ length: replicates }, (_, idx) => `Response:Y${idx + 1}`);
  const tableRows: (string | null)[][] = rows.map((r, idx) => [
    String(idx + 1),
    fmtConc(r.concentration),
    ...repCols.map(() => null),
  ]);

  return {
    unit,
    rows,
    totalDiluentUl,
    initialStockUl,
    dmsoPctAtTop,
    warnings,
    table: {
      columns: ["Title", `Conc (${unit})`, ...repCols],
      rows: tableRows,
    },
  };
}
