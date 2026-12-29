// UV-Vis Two-Component Beer-Lambert Deconvolution, Nucleic Acid Purity & Pathlength (Roadmap D4-75).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type VierordtResult =
  | {
      ok: true;
      concAUm: number;
      concBUm: number;
      totalConcUm: number;
      fracAPct: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeVierordtMix(input: {
  a1: number;
  a2: number;
  eA1: number;
  eB1: number;
  eA2: number;
  eB2: number;
  pathCm?: number;
}): VierordtResult {
  const { a1, a2, eA1, eB1, eA2, eB2, pathCm = 1 } = input;
  if (![a1, a2, eA1, eB1, eA2, eB2, pathCm].every((v) => Number.isFinite(v))) {
    return { ok: false, error: "All absorbances, extinction coefficients, and pathlength must be finite." };
  }
  if (pathCm <= 0) {
    return { ok: false, error: "Cuvette pathlength must be > 0 cm." };
  }
  if (a1 < 0 || a2 < 0 || eA1 < 0 || eB1 < 0 || eA2 < 0 || eB2 < 0) {
    return { ok: false, error: "Absorbances and extinction coefficients (µM⁻¹·cm⁻¹) must be >= 0." };
  }
  const det = eA1 * eB2 - eB1 * eA2;
  if (Math.abs(det) < 1e-12) {
    return { ok: false, error: "Extinction matrix is singular; choose wavelengths with distinct spectra." };
  }
  const y1 = a1 / pathCm;
  const y2 = a2 / pathCm;
  const concAUm = (eB2 * y1 - eB1 * y2) / det;
  const concBUm = (-eA2 * y1 + eA1 * y2) / det;
  if (concAUm < 0 || concBUm < 0) {
    return { ok: false, error: "Deconvolution gives a negative concentration; check absorbances and ε values (µM⁻¹·cm⁻¹)." };
  }
  const totalConcUm = concAUm + concBUm;
  const fracAPct = totalConcUm !== 0 ? (100 * concAUm) / totalConcUm : 0;

  return {
    ok: true,
    concAUm,
    concBUm,
    totalConcUm,
    fracAPct,
    tableData: {
      columns: ["Component", "Concentration", "Share (%)"],
      rows: [
        ["Analyte A", `${concAUm.toPrecision(4)} µM`, `${fracAPct.toFixed(1)}% (ε in µM⁻¹·cm⁻¹)`],
        ["Analyte B", `${concBUm.toPrecision(4)} µM`, `${(100 - fracAPct).toFixed(1)}%`],
        ["Total", `${totalConcUm.toFixed(3)} µM`, "100.0%"],
      ],
    },
  };
}

export type NucleicAcidType = "dsDNA" | "ssDNA" | "RNA";

const NA_FACTORS: Record<NucleicAcidType, number> = {
  dsDNA: 50,
  ssDNA: 33,
  RNA: 40,
};

export type NucleicPurityResult =
  | {
      ok: true;
      type: NucleicAcidType;
      concNgUl: number;
      r260280: number;
      r260230: number;
      status: string;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeNucleicAcidPurity(input: {
  type: NucleicAcidType;
  a260: number;
  a280: number;
  a230: number;
  dilution?: number;
}): NucleicPurityResult {
  const { type, a260, a280, a230, dilution = 1 } = input;
  // hasOwnProperty: "toString"/"constructor" otherwise resolve via
  // the prototype chain and export NaN concentration (sweep 186).
  const factor = Object.prototype.hasOwnProperty.call(NA_FACTORS, type) ? NA_FACTORS[type] : undefined;
  if (!factor) {
    return { ok: false, error: 'Nucleic acid type must be "dsDNA", "ssDNA", or "RNA".' };
  }
  if (![a260, a280, a230, dilution].every((v) => Number.isFinite(v))) {
    return { ok: false, error: "A260, A280, A230, and dilution must be finite numbers." };
  }
  if (a260 <= 0 || a280 <= 0 || a230 <= 0 || dilution <= 0) {
    return { ok: false, error: "All absorbance readings and dilution factor must be > 0." };
  }
  const concNgUl = a260 * factor * dilution;
  const r260280 = a260 / a280;
  const r260230 = a260 / a230;
  const low280 = type === "RNA" ? 1.9 : 1.7;
  const status =
    r260280 >= low280 && r260230 >= 1.8
      ? "Pure"
      : r260280 < low280
        ? "Protein/phenol carryover"
        : "Salt/organic carryover";

  return {
    ok: true,
    type,
    concNgUl,
    r260280,
    r260230,
    status,
    tableData: {
      columns: ["Metric", "Value", "Units / Status"],
      rows: [
        [`${type} concentration`, concNgUl.toFixed(1), "ng/µL"],
        ["A260 / A280", r260280.toFixed(2), status],
        ["A260 / A230", r260230.toFixed(2), r260230 >= 1.8 ? "Clean (≥1.8)" : "Low (<1.8)"],
      ],
    },
  };
}

export type PathNormResult =
  | {
      ok: true;
      aNormalized: number;
      recDilutionFactor: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computePathlengthNorm(input: {
  aMeasured: number;
  measuredPathCm: number;
  targetPathCm?: number;
  targetAu?: number;
}): PathNormResult {
  const { aMeasured, measuredPathCm, targetPathCm = 1, targetAu = 0.5 } = input;
  if (![aMeasured, measuredPathCm, targetPathCm, targetAu].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Measured absorbance, pathlengths, and target AU must be finite and > 0." };
  }
  const aNormalized = aMeasured * (targetPathCm / measuredPathCm);
  const recDilutionFactor = Math.max(1, aNormalized / targetAu);

  return {
    ok: true,
    aNormalized,
    recDilutionFactor,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Normalized absorbance", aNormalized.toFixed(3), `AU at ${targetPathCm} cm`],
        ["Recommended dilution", `${recDilutionFactor.toFixed(2)}×`, `target ${targetAu} AU`],
      ],
    },
  };
}
