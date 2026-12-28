// Lipophilicity logD(pH), pH-Dependent Solubility & Ligand Efficiency (Roadmap D4-93).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type LogDResult =
  | {
      ok: true;
      ionClass: "acid" | "base" | "zwitterion";
      logD: number;
      neutralFraction: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeLogDAtPh(input: {
  logP: number;
  pka: number;
  pkaBase?: number;
  ph: number;
  ionClass: "acid" | "base" | "zwitterion";
}): LogDResult {
  const { logP, pka, pkaBase = 9.0, ph, ionClass } = input;
  if (ionClass !== "acid" && ionClass !== "base" && ionClass !== "zwitterion") {
    return { ok: false, error: 'ionClass must be "acid", "base", or "zwitterion".' };
  }
  if (![logP, pka, pkaBase, ph].every(Number.isFinite)) {
    return { ok: false, error: "logP, pKa, and pH must be finite numbers." };
  }
  if (ph < 0 || ph > 14 || pka < -2 || pka > 16 || pkaBase < -2 || pkaBase > 16) {
    return { ok: false, error: "pH must be in [0, 14] and pKa in [-2, 16]." };
  }

  if (ionClass === "zwitterion" && pkaBase <= pka) {
    return { ok: false, error: "For a zwitterion, pkaBase (conjugate acid of the base) must exceed the acid pKa." };
  }
  let denom: number;
  if (ionClass === "acid") denom = 1 + 10 ** (ph - pka);
  else if (ionClass === "base") denom = 1 + 10 ** (pka - ph);
  else denom = 1 + 10 ** (ph - pka) + 10 ** (pkaBase - ph);

  const logD = logP - Math.log10(denom);
  const neutralFraction = 1 / denom;

  return {
    ok: true,
    ionClass,
    logD,
    neutralFraction,
    tableData: {
      columns: ["Metric", "Value", "Note"],
      rows: [
        ["Ionization Class", ionClass, `pH = ${ph.toFixed(2)}`],
        ["logP", logP.toFixed(2), "Neutral species"],
        ["logD(pH)", logD.toFixed(2), "Apparent distribution"],
        ["Neutral Fraction", `${(neutralFraction * 100).toFixed(1)}%`, "Henderson–Hasselbalch"],
      ],
    },
  };
}

export type PhSolubilityResult =
  | {
      ok: true;
      solubilityUgMl: number;
      foldIncrease: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computePhSolubility(input: {
  s0UgMl: number;
  pka: number;
  ph: number;
  ionClass: "acid" | "base";
}): PhSolubilityResult {
  const { s0UgMl, pka, ph, ionClass } = input;
  if (ionClass !== "acid" && ionClass !== "base") {
    return { ok: false, error: 'ionClass must be "acid" or "base".' };
  }
  if (![s0UgMl, pka, ph].every(Number.isFinite) || s0UgMl <= 0) {
    return { ok: false, error: "Intrinsic solubility S0 must be > 0; pKa and pH must be finite." };
  }
  if (ph < 0 || ph > 14 || pka < -2 || pka > 16) {
    return { ok: false, error: "pH must be in [0, 14] and pKa in [-2, 16]." };
  }
  const foldIncrease = ionClass === "acid" ? 1 + 10 ** (ph - pka) : 1 + 10 ** (pka - ph);
  const solubilityUgMl = s0UgMl * foldIncrease;

  return {
    ok: true,
    solubilityUgMl,
    foldIncrease,
    tableData: {
      columns: ["Metric", "Value", "Units / Note"],
      rows: [
        ["Intrinsic S₀", s0UgMl.toFixed(2), "µg/mL"],
        ["Ionization Factor", `${foldIncrease.toFixed(2)}×`, `${ionClass} @ pH ${ph.toFixed(2)}`],
        ["Total Solubility S(pH)", solubilityUgMl.toFixed(2), "µg/mL"],
      ],
    },
  };
}

export type LigandEfficiencyResult =
  | {
      ok: true;
      pIc50: number;
      le: number;
      lle: number;
      lelp: number | null;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeLigandEfficiency(input: {
  ic50Nm: number;
  heavyAtomCount: number;
  cLogP: number;
}): LigandEfficiencyResult {
  const { ic50Nm, heavyAtomCount, cLogP } = input;
  if (![ic50Nm, heavyAtomCount, cLogP].every(Number.isFinite)) {
    return { ok: false, error: "IC50, heavy atom count, and cLogP must be finite numbers." };
  }
  if (ic50Nm <= 0 || !Number.isInteger(heavyAtomCount) || heavyAtomCount < 1) {
    return { ok: false, error: "IC50 must be > 0 nM and heavyAtomCount must be an integer >= 1." };
  }
  const pIc50 = 9 - Math.log10(ic50Nm);
  const le = (1.37 * pIc50) / heavyAtomCount;
  const lle = pIc50 - cLogP;
  // Sweep 185: was NaN in the numeric result when LE <= 0.
  const lelp = le > 0 ? cLogP / le : null;

  return {
    ok: true,
    pIc50,
    le,
    lle,
    lelp,
    tableData: {
      columns: ["Metric", "Value", "Guideline"],
      rows: [
        ["pIC₅₀", pIc50.toFixed(2), "−log₁₀(IC₅₀ M)"],
        ["LE (kcal/mol/HA)", le.toFixed(3), "Target ≥ 0.30"],
        ["LLE (LipE)", lle.toFixed(2), "Target ≥ 5.0"],
        ["LELP", lelp !== null ? lelp.toFixed(2) : "— (LE <= 0)", "Target < 10"],
      ],
    },
  };
}
