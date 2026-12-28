// Caco-2 Papp AB/BA Permeability, Efflux Ratio, Transwell Recovery & TEER QC (Roadmap D4-88).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type Caco2PappResult =
  | {
      ok: true;
      pappAbE6CmS: number;
      pappBaE6CmS: number;
      effluxRatio: number;
      permeabilityClass: "Low" | "Moderate" | "High";
      pgpFlag: "Possible P-gp/BCRP Substrate" | "Passive / Low Efflux";
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeCaco2Papp(input: {
  receiverVolMl: number;
  areaCm2: number;
  c0DonorUm: number;
  slopeAbUmPerMin: number;
  slopeBaUmPerMin: number;
}): Caco2PappResult {
  const { receiverVolMl, areaCm2, c0DonorUm, slopeAbUmPerMin, slopeBaUmPerMin } = input;
  if (![receiverVolMl, areaCm2, c0DonorUm, slopeAbUmPerMin, slopeBaUmPerMin].every(Number.isFinite)) {
    return { ok: false, error: "All Caco-2 permeability inputs must be finite numbers." };
  }
  if (receiverVolMl <= 0 || areaCm2 <= 0 || c0DonorUm <= 0) {
    return { ok: false, error: "Receiver volume, membrane area, and C0 donor concentration must be > 0." };
  }
  if (slopeAbUmPerMin <= 0 || slopeBaUmPerMin < 0) {
    return { ok: false, error: "AB slope must be > 0 and BA slope must be >= 0." };
  }

  // Papp (cm/s) = (Vr [mL=cm^3] * dC/dt [uM/s]) / (A [cm^2] * C0 [uM])
  const pappAbCmS = (receiverVolMl * (slopeAbUmPerMin / 60)) / (areaCm2 * c0DonorUm);
  const pappBaCmS = (receiverVolMl * (slopeBaUmPerMin / 60)) / (areaCm2 * c0DonorUm);
  const pappAbE6CmS = pappAbCmS * 1e6;
  const pappBaE6CmS = pappBaCmS * 1e6;
  const effluxRatio = pappBaE6CmS / pappAbE6CmS;
  const permeabilityClass = pappAbE6CmS < 1 ? "Low" : pappAbE6CmS <= 10 ? "Moderate" : "High";
  const pgpFlag = effluxRatio >= 2 ? "Possible P-gp/BCRP Substrate" : "Passive / Low Efflux";

  return {
    ok: true,
    pappAbE6CmS,
    pappBaE6CmS,
    effluxRatio,
    permeabilityClass,
    pgpFlag,
    tableData: {
      columns: ["Metric", "Value", "Units / Note"],
      rows: [
        ["Papp (A→B)", pappAbE6CmS.toFixed(2), "×10⁻⁶ cm/s"],
        ["Papp (B→A)", pappBaE6CmS.toFixed(2), "×10⁻⁶ cm/s"],
        ["Efflux Ratio (B→A / A→B)", effluxRatio.toFixed(2), pgpFlag],
        ["Permeability Class", permeabilityClass, "Low <1 | Mod 1–10 | High >10"],
      ],
    },
  };
}

export type TranswellRecoveryResult =
  | {
      ok: true;
      initialMassPmol: number;
      finalDonorPmol: number;
      finalReceiverPmol: number;
      recoveryPct: number;
      verdict: "Pass" | "Borderline" | "Fail";
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeTranswellRecovery(input: {
  cDonor0Um: number;
  cDonorFinalUm: number;
  vDonorMl: number;
  cReceiverFinalUm: number;
  vReceiverMl: number;
}): TranswellRecoveryResult {
  const { cDonor0Um, cDonorFinalUm, vDonorMl, cReceiverFinalUm, vReceiverMl } = input;
  if (![cDonor0Um, cDonorFinalUm, vDonorMl, cReceiverFinalUm, vReceiverMl].every(Number.isFinite)) {
    return { ok: false, error: "All recovery inputs must be finite numbers." };
  }
  if (cDonor0Um <= 0 || vDonorMl <= 0 || vReceiverMl <= 0) {
    return { ok: false, error: "Initial donor concentration and chamber volumes must be > 0." };
  }
  if (cDonorFinalUm < 0 || cReceiverFinalUm < 0) {
    return { ok: false, error: "Final concentrations must be >= 0." };
  }

  // 1 uM * 1 mL = 1 nmol = 1000 pmol
  const initialMassPmol = cDonor0Um * vDonorMl * 1000;
  const finalDonorPmol = cDonorFinalUm * vDonorMl * 1000;
  const finalReceiverPmol = cReceiverFinalUm * vReceiverMl * 1000;
  const recoveryPct = (100 * (finalDonorPmol + finalReceiverPmol)) / initialMassPmol;
  const verdict =
    recoveryPct >= 80 && recoveryPct <= 120
      ? "Pass"
      : recoveryPct >= 70 && recoveryPct <= 130
        ? "Borderline"
        : "Fail";

  return {
    ok: true,
    initialMassPmol,
    finalDonorPmol,
    finalReceiverPmol,
    recoveryPct,
    verdict,
    tableData: {
      columns: ["Metric", "Value", "Units / QC"],
      rows: [
        ["Initial Mass", initialMassPmol.toFixed(1), "pmol"],
        ["Final Donor Mass", finalDonorPmol.toFixed(1), "pmol"],
        ["Final Receiver Mass", finalReceiverPmol.toFixed(1), "pmol"],
        ["Mass Balance Recovery", `${recoveryPct.toFixed(1)}%`, verdict],
      ],
    },
  };
}

export type TeerResult =
  | {
      ok: true;
      netResistanceOhm: number;
      teerOhmCm2: number;
      verdict: "Intact" | "Compromised";
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeTeerIntegrity(input: {
  rTotalOhm: number;
  rBlankOhm: number;
  areaCm2: number;
  thresholdOhmCm2?: number;
}): TeerResult {
  const { rTotalOhm, rBlankOhm, areaCm2, thresholdOhmCm2 = 300 } = input;
  if (![rTotalOhm, rBlankOhm, areaCm2, thresholdOhmCm2].every(Number.isFinite)) {
    return { ok: false, error: "All TEER inputs must be finite numbers." };
  }
  if (rTotalOhm < 0 || rBlankOhm < 0 || areaCm2 <= 0 || thresholdOhmCm2 <= 0) {
    return { ok: false, error: "Resistances must be >= 0; area and threshold must be > 0." };
  }
  const netResistanceOhm = rTotalOhm - rBlankOhm;
  if (netResistanceOhm < 0) {
    return { ok: false, error: "Total resistance must be >= blank membrane resistance." };
  }
  const teerOhmCm2 = netResistanceOhm * areaCm2;
  const verdict = teerOhmCm2 >= thresholdOhmCm2 ? "Intact" : "Compromised";

  return {
    ok: true,
    netResistanceOhm,
    teerOhmCm2,
    verdict,
    tableData: {
      columns: ["Metric", "Value", "Units / QC"],
      rows: [
        ["Net Resistance", netResistanceOhm.toFixed(1), "Ω"],
        ["TEER", teerOhmCm2.toFixed(1), "Ω·cm²"],
        ["Threshold", thresholdOhmCm2.toFixed(1), "Ω·cm²"],
        ["Monolayer QC", verdict, verdict === "Intact" ? "Tight junctions intact" : "Below threshold"],
      ],
    },
  };
}
