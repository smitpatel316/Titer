// Formulation Tonicity (NaCl E-Value, Freezing-Point Depression) & Multi-Excipient Osmolality (Roadmap D4-97).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export interface ExcipientRow {
  name: string;
  concGPerL: number;
  mwDa: number;
  dissociationI: number;
  osmoticCoeffPhi?: number;
}

export type ExcipientParseResult =
  | { ok: true; excipients: ExcipientRow[] }
  | { ok: false; error: string };

export function parseExcipientsText(text: string): ExcipientParseResult {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { ok: false, error: "Enter at least 1 excipient row (name, g/L, MW, i [, phi])." };
  const excipients: ExcipientRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;]+/).map((p) => p.trim());
    // Sweep 185: header only when every numeric column is a label;
    // "NaCl, bad, 58, 2" is corrupt data, not a header.
    if (i === 0 && parts.length >= 4 && [parts[1], parts[2], parts[3]].every((p) => parseStrictFinite(p) === null) && /[a-zA-Z]/.test(parts[1])) continue;
    if (parts.length < 4) return { ok: false, error: `Row ${i + 1}: expected "name, g/L, MW, i [, phi]".` };
    if (/^(nan|inf(inity)?)$/i.test(parts[0])) {
      return { ok: false, error: `Row ${i + 1}: invalid excipient name "${parts[0]}".` };
    }
    const concGPerL = parseStrictFinite(parts[1]);
    const mwDa = parseStrictFinite(parts[2]);
    const dissociationI = parseStrictFinite(parts[3]);
    const osmoticCoeffPhi = parts[4] !== undefined && parts[4] !== "" ? parseStrictFinite(parts[4]) : 1;
    if (concGPerL === null || mwDa === null || dissociationI === null || osmoticCoeffPhi === null) {
      return { ok: false, error: `Row ${i + 1}: numeric values must be finite.` };
    }
    excipients.push({ name: parts[0] || `E${excipients.length + 1}`, concGPerL, mwDa, dissociationI, osmoticCoeffPhi });
  }
  if (excipients.length === 0) return { ok: false, error: "No excipient rows found." };
  return { ok: true, excipients };
}

export type NaClEquivResult =
  | {
      ok: true;
      naclNeededG: number;
      naclProvidedByDrugG: number;
      remainingNaClEquivG: number;
      adjustingAgentG: number;
      status: "Hypotonic (adjust)" | "Isotonic" | "Hypertonic";
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeNaClEquivTonicity(input: {
  drugMassG: number;
  eValue: number;
  volumeMl: number;
  secondaryEValue?: number;
}): NaClEquivResult {
  const { drugMassG, eValue, volumeMl, secondaryEValue = 1.0 } = input;
  if (![drugMassG, eValue, volumeMl, secondaryEValue].every(Number.isFinite)) {
    return { ok: false, error: "All NaCl-equivalent inputs must be finite." };
  }
  if (drugMassG < 0 || eValue < 0 || volumeMl <= 0 || secondaryEValue <= 0) {
    return { ok: false, error: "Mass/E >= 0 and volume/secondaryE > 0 required." };
  }
  const naclNeededG = 0.009 * volumeMl;
  const naclProvidedByDrugG = drugMassG * eValue;
  const remainingNaClEquivG = naclNeededG - naclProvidedByDrugG;
  const adjustingAgentG = remainingNaClEquivG > 0 ? remainingNaClEquivG / secondaryEValue : 0;
  const status =
    Math.abs(remainingNaClEquivG) < 1e-4 ? "Isotonic" :
    remainingNaClEquivG > 0 ? "Hypotonic (adjust)" : "Hypertonic";

  return {
    ok: true,
    naclNeededG,
    naclProvidedByDrugG,
    remainingNaClEquivG,
    adjustingAgentG,
    status,
    tableData: {
      columns: ["Metric", "Value", "Note"],
      rows: [
        ["NaCl Equiv. Required (0.9%)", `${naclNeededG.toFixed(4)} g`, `${volumeMl} mL`],
        ["Provided by Drug", `${naclProvidedByDrugG.toFixed(4)} g`, `E = ${eValue}`],
        ["Adjusting Agent Needed", `${adjustingAgentG.toFixed(4)} g`, status],
      ],
    },
  };
}

export type FreezingPointResult =
  | { ok: true; drugDeltaTf: number; remainingDeltaTf: number; adjustingPctW_V: number; adjustingMassG: number; tableData: TableData }
  | { ok: false; error: string };

export function computeFreezingPointTonicity(input: {
  drugPctW_V: number;
  deltaTf1Pct: number;
  adjustingDeltaTf1Pct?: number;
  volumeMl: number;
}): FreezingPointResult {
  const { drugPctW_V, deltaTf1Pct, adjustingDeltaTf1Pct = 0.58, volumeMl } = input;
  if (![drugPctW_V, deltaTf1Pct, adjustingDeltaTf1Pct, volumeMl].every(Number.isFinite)) {
    return { ok: false, error: "All freezing-point inputs must be finite." };
  }
  if (drugPctW_V < 0 || deltaTf1Pct < 0 || adjustingDeltaTf1Pct <= 0 || volumeMl <= 0) {
    return { ok: false, error: "Concentrations/ΔTf >= 0, adjusting ΔTf > 0, and volume > 0 required." };
  }
  const drugDeltaTf = drugPctW_V * deltaTf1Pct;
  const remainingDeltaTf = Math.max(0, 0.52 - drugDeltaTf);
  const adjustingPctW_V = remainingDeltaTf / adjustingDeltaTf1Pct;
  const adjustingMassG = (adjustingPctW_V / 100) * volumeMl;

  return {
    ok: true,
    drugDeltaTf,
    remainingDeltaTf,
    adjustingPctW_V,
    adjustingMassG,
    tableData: {
      columns: ["Metric", "Value", "Units / Note"],
      rows: [
        ["Drug ΔTf", `${drugDeltaTf.toFixed(3)} °C`, "Target 0.520 °C"],
        ["Remaining ΔTf", `${remainingDeltaTf.toFixed(3)} °C`, drugDeltaTf > 0.52 ? "Hypertonic" : "To adjust"],
        ["Adjusting Conc.", `${adjustingPctW_V.toFixed(3)} % w/v`, `${adjustingMassG.toFixed(4)} g / ${volumeMl} mL`],
      ],
    },
  };
}

export type ExcipientOsmolResult =
  | {
      ok: true;
      totalMOsmL: number;
      verdict: "Hypotonic" | "Isotonic" | "Hypertonic";
      contributions: { name: string; mOsmL: number }[];
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeExcipientOsmolality(input: { excipients: ExcipientRow[] }): ExcipientOsmolResult {
  const { excipients } = input;
  if (!Array.isArray(excipients) || excipients.length === 0) {
    return { ok: false, error: "At least 1 excipient is required." };
  }
  let totalMOsmL = 0;
  const contributions: { name: string; mOsmL: number }[] = [];
  for (let i = 0; i < excipients.length; i++) {
    const e = excipients[i];
    const phi = e.osmoticCoeffPhi ?? 1;
    if (![e.concGPerL, e.mwDa, e.dissociationI, phi].every(Number.isFinite) || e.concGPerL < 0 || e.mwDa <= 0 || e.dissociationI <= 0 || phi <= 0) {
      return { ok: false, error: `Excipient ${i + 1}: conc >= 0, MW > 0, i > 0, phi > 0 required.` };
    }
    const mOsmL = (e.concGPerL / e.mwDa) * 1000 * e.dissociationI * phi;
    totalMOsmL += mOsmL;
    contributions.push({ name: e.name || `E${i + 1}`, mOsmL });
  }
  const verdict = totalMOsmL < 270 ? "Hypotonic" : totalMOsmL <= 310 ? "Isotonic" : "Hypertonic";

  return {
    ok: true,
    totalMOsmL,
    verdict,
    contributions,
    tableData: {
      columns: ["Excipient", "mOsm/L", "Status"],
      rows: [
        ...contributions.map((c) => [c.name, c.mOsmL.toFixed(1), "Component"]),
        ["TOTAL", totalMOsmL.toFixed(1), verdict],
      ],
    },
  };
}
