// ITC Thermodynamics, Wiseman c-Parameter & Dilution Calculator (Roadmap D4-61).
import type { TableData } from "../store/types";

const R_KJ_MOL_K = 8.314462618e-3;

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type ItcThermoResult =
  | {
      ok: true;
      deltaGKjMol: number;
      minusTDeltaSKjMol: number;
      deltaSJmolK: number;
      drivingForce: "Enthalpy-driven" | "Entropy-driven" | "Mixed" | "Neither (both opposed)";
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeItcThermo(input: {
  kdNm: number;
  deltaHKjMol: number;
  tempC: number;
}): ItcThermoResult {
  const { kdNm, deltaHKjMol, tempC } = input;
  if (![kdNm, deltaHKjMol, tempC].every((v) => Number.isFinite(v))) {
    return { ok: false, error: "Kd, ΔH, and temperature must be finite numbers." };
  }
  const tempK = tempC + 273.15;
  if (kdNm <= 0 || tempK <= 0) {
    return { ok: false, error: "Kd must be > 0 nM and T must be > −273.15 °C." };
  }
  const kdM = kdNm * 1e-9;
  const deltaGKjMol = R_KJ_MOL_K * tempK * Math.log(kdM);
  const minusTDeltaSKjMol = deltaGKjMol - deltaHKjMol;
  const deltaSJmolK = (-minusTDeltaSKjMol * 1000) / tempK;

  if (![deltaGKjMol, minusTDeltaSKjMol, deltaSJmolK].every(Number.isFinite)) {
    return { ok: false, error: "Computed thermodynamic values are not finite (Kd out of range)." };
  }
  // Compare only the favourable (negative) contributions, symmetrically:
  // an entropy-opposed binder is enthalpy-driven even when -TdS outweighs dH
  // (net-unfavourable dG), mirroring the enthalpy-opposed entropy case.
  const drivingForce =
    deltaHKjMol < 0 && minusTDeltaSKjMol >= 0
      ? "Enthalpy-driven"
      : minusTDeltaSKjMol < 0 && deltaHKjMol >= 0
        ? "Entropy-driven"
        : deltaHKjMol < 0 && minusTDeltaSKjMol < 0
          ? Math.abs(deltaHKjMol) > Math.abs(minusTDeltaSKjMol)
            ? "Enthalpy-driven"
            : Math.abs(minusTDeltaSKjMol) > Math.abs(deltaHKjMol)
              ? "Entropy-driven"
              : "Mixed"
          : "Neither (both opposed)"; // dH >= 0 and -TdS >= 0: nothing drives binding (cf. van 't Hoff "Neither")

  return {
    ok: true,
    deltaGKjMol,
    minusTDeltaSKjMol,
    deltaSJmolK,
    drivingForce,
    tableData: {
      columns: ["Thermodynamic Term", "Value", "Units / Notes"],
      rows: [
        ["ΔG = RT ln(Kd)", deltaGKjMol.toFixed(2), "kJ/mol"],
        ["ΔH (enthalpy)", deltaHKjMol.toFixed(2), "kJ/mol"],
        ["−TΔS", minusTDeltaSKjMol.toFixed(2), "kJ/mol"],
        ["ΔS (entropy)", deltaSJmolK.toFixed(2), "J/(mol·K)"],
        ["Signature", drivingForce, `T = ${tempC.toFixed(1)} °C`],
      ],
    },
  };
}

export type WisemanResult =
  | {
      ok: true;
      cValue: number;
      status: "Optimal (10–500)" | "Low (<10, weak c)" | "High (>500, steep isotherm)";
      recSyringeMinUm: number;
      recSyringeMaxUm: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeWisemanC(input: {
  stoichiometryN: number;
  cellConcUm: number;
  kdUm: number;
}): WisemanResult {
  const { stoichiometryN, cellConcUm, kdUm } = input;
  if (![stoichiometryN, cellConcUm, kdUm].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Stoichiometry n, cell concentration, and Kd must be finite and > 0." };
  }
  const cValue = (stoichiometryN * cellConcUm) / kdUm;
  const status =
    cValue < 10
      ? "Low (<10, weak c)"
      : cValue <= 500
        ? "Optimal (10–500)"
        : "High (>500, steep isotherm)";
  const recSyringeMinUm = 10 * stoichiometryN * cellConcUm;
  const recSyringeMaxUm = 20 * stoichiometryN * cellConcUm;
  if (![cValue, recSyringeMinUm, recSyringeMaxUm].every(Number.isFinite)) {
    return { ok: false, error: "Computed Wiseman values are not finite (inputs out of range)." };
  }

  return {
    ok: true,
    cValue,
    status,
    recSyringeMinUm,
    recSyringeMaxUm,
    tableData: {
      columns: ["Metric", "Value", "Units / Status"],
      rows: [
        ["Wiseman c-parameter", cValue.toFixed(1), status],
        ["Recommended syringe range", `${recSyringeMinUm.toFixed(0)}–${recSyringeMaxUm.toFixed(0)}`, "µM"],
      ],
    },
  };
}

export type ItcDilutionResult =
  | {
      ok: true;
      totalInjUl: number;
      finalMolarRatio: number;
      nmolPerInj: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeItcDilution(input: {
  cellVolUl: number;
  injVolUl: number;
  nInj: number;
  cellConcUm: number;
  syringeConcUm: number;
}): ItcDilutionResult {
  const { cellVolUl, injVolUl, nInj, cellConcUm, syringeConcUm } = input;
  if (![cellVolUl, injVolUl, nInj, cellConcUm, syringeConcUm].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "All ITC dilution parameters must be finite and > 0." };
  }
  if (!Number.isInteger(nInj)) {
    return { ok: false, error: "Number of injections must be a positive integer." };
  }
  const totalInjUl = injVolUl * nInj;
  if (totalInjUl > cellVolUl) {
    return {
      ok: false,
      error: "Total injected volume exceeds the cell volume; the final molar ratio is not meaningful.",
    };
  }
  const finalMolarRatio = (syringeConcUm * totalInjUl) / (cellConcUm * cellVolUl);
  const nmolPerInj = (syringeConcUm * injVolUl) / 1000;
  if (![totalInjUl, finalMolarRatio, nmolPerInj].every(Number.isFinite)) {
    return { ok: false, error: "Computed dilution values are not finite (inputs too large)." };
  }

  return {
    ok: true,
    totalInjUl,
    finalMolarRatio,
    nmolPerInj,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Total injected volume", totalInjUl.toFixed(1), "µL"],
        ["Final molar ratio (L/M)", finalMolarRatio.toFixed(2), "—"],
        ["Ligand per injection", nmolPerInj.toFixed(3), "nmol"],
      ],
    },
  };
}
