// Enzyme Turnover (kcat, kcat/Km), Specific Activity & Morrison Tight-Binding Calculator (Roadmap D4-74).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type KcatResult =
  | {
      ok: true;
      vmaxNmPerSec: number;
      kcatPerSec: number;
      effPerMSec: number;
      turnoverMs: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeEnzymeKcat(input: {
  vmaxUmPerMin: number;
  enzymeNm: number;
  kmUm: number;
}): KcatResult {
  const { vmaxUmPerMin, enzymeNm, kmUm } = input;
  if (![vmaxUmPerMin, enzymeNm, kmUm].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Vmax, enzyme concentration [E], and Km must be finite and > 0." };
  }
  const vmaxNmPerSec = (vmaxUmPerMin * 1000) / 60;
  const kcatPerSec = vmaxNmPerSec / enzymeNm;
  const effPerMSec = kcatPerSec / (kmUm * 1e-6);
  const turnoverMs = 1000 / kcatPerSec;

    if (![vmaxNmPerSec, kcatPerSec, effPerMSec, turnoverMs].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    vmaxNmPerSec,
    kcatPerSec,
    effPerMSec,
    turnoverMs,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Turnover number (kcat)", kcatPerSec < 0.01 ? kcatPerSec.toExponential(2) : kcatPerSec.toFixed(2), "s⁻¹"],
        ["Catalytic efficiency (kcat/Km)", effPerMSec.toExponential(2), "M⁻¹·s⁻¹"],
        ["Turnover time (1/kcat)", turnoverMs.toFixed(2), "ms"],
        ["Vmax", vmaxNmPerSec.toFixed(2), "nM/s"],
      ],
    },
  };
}

export type SpecActKcatResult =
  | {
      ok: true;
      kcatPerSec: number;
      kcatPerMin: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeKcatFromSpecAct(input: {
  specActUMg: number;
  mwKda: number;
  nSites?: number;
}): SpecActKcatResult {
  const { specActUMg, mwKda, nSites = 1 } = input;
  if (![specActUMg, mwKda, nSites].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Specific activity, MW, and active sites must be finite and > 0." };
  }
  if (!Number.isInteger(nSites)) {
    return { ok: false, error: "Number of active sites per enzyme must be a positive integer." };
  }
  const kcatPerSec = (specActUMg * mwKda) / (60 * nSites);
  const kcatPerMin = kcatPerSec * 60;

    if (![kcatPerSec, kcatPerMin].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    kcatPerSec,
    kcatPerMin,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["kcat (per site)", kcatPerSec < 0.01 ? kcatPerSec.toExponential(2) : kcatPerSec.toFixed(2), "s⁻¹"],
        ["kcat (per minute)", kcatPerMin.toFixed(1), "min⁻¹"],
        ["Active sites", String(nSites), "sites/mol"],
      ],
    },
  };
}

export type MorrisonResult =
  | {
      ok: true;
      kiCpNm: number;
      kiMorrisonNm: number | null;
      tightBinding: boolean;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeMorrisonKi(input: {
  ic50Nm: number;
  substrateUm: number;
  kmUm: number;
  enzymeNm: number;
}): MorrisonResult {
  const { ic50Nm, substrateUm, kmUm, enzymeNm } = input;
  if (![ic50Nm, substrateUm, kmUm, enzymeNm].every((v) => Number.isFinite(v))) {
    return { ok: false, error: "All IC50/Morrison inputs must be finite numbers." };
  }
  if (ic50Nm <= 0 || substrateUm < 0 || kmUm <= 0 || enzymeNm <= 0) {
    return { ok: false, error: "IC50, Km, and [E] must be > 0; [S] must be ≥ 0." };
  }
  const kiCpNm = ic50Nm / (1 + substrateUm / kmUm);
  // Morrison: IC50 = Ki(1 + [S]/Km) + [E]/2, so the substrate factor
  // divides the tight-binding term too (not IC50 - [E]/2 alone).
  const kiMorrisonNm = ic50Nm > enzymeNm / 2 ? (ic50Nm - enzymeNm / 2) / (1 + substrateUm / kmUm) : null;
  const tightBinding = enzymeNm >= 0.1 * ic50Nm;

    if (![kiCpNm].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    kiCpNm,
    kiMorrisonNm,
    tightBinding,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Cheng–Prusoff Ki", `${kiCpNm.toFixed(2)} nM`, "competitive"],
        ["Morrison Ki*", kiMorrisonNm !== null ? `${kiMorrisonNm.toFixed(2)} nM` : "— (IC50 ≤ [E]/2)", "(IC50 − [E]/2) / (1 + [S]/Km)"],
        ["Tight-binding flag", tightBinding ? "Yes ([E] ≥ 0.1×IC50)" : "No (classic)", `[E] = ${enzymeNm} nM`],
      ],
    },
  };
}
