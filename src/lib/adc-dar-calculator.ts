// ADC Drug-to-Antibody Ratio (DAR) Calculator (Roadmap D4-42).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type UvVisDarResult =
  | {
      ok: true;
      cMabM: number;
      cDrugM: number;
      dar: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeUvVisDar(input: {
  a280: number;
  aDrug: number;
  epsMab280: number;
  epsMabDrug: number;
  epsDrug280: number;
  epsDrugDrug: number;
  pathLengthCm?: number;
}): UvVisDarResult {
  const { a280, aDrug, epsMab280, epsMabDrug, epsDrug280, epsDrugDrug, pathLengthCm = 1 } = input;
  if (
    !Number.isFinite(a280) ||
    !Number.isFinite(aDrug) ||
    !Number.isFinite(epsMab280) ||
    !Number.isFinite(epsMabDrug) ||
    !Number.isFinite(epsDrug280) ||
    !Number.isFinite(epsDrugDrug) ||
    !Number.isFinite(pathLengthCm)
  ) {
    return { ok: false, error: "All UV-Vis inputs must be finite numbers." };
  }
  if (a280 < 0 || aDrug < 0 || pathLengthCm <= 0) {
    return { ok: false, error: "Absorbances must be ≥ 0 and path length > 0." };
  }
  if (epsMab280 <= 0 || epsDrugDrug <= 0 || epsMabDrug < 0 || epsDrug280 < 0) {
    return { ok: false, error: "Extinction coefficients must be ≥ 0 (mAb@280 and drug@drug > 0)." };
  }
  const det = epsMab280 * epsDrugDrug - epsDrug280 * epsMabDrug;
  if (!(det > 0)) {
    return { ok: false, error: "Extinction matrix determinant must be positive." };
  }

  const cMabM = (epsDrugDrug * a280 - epsDrug280 * aDrug) / (det * pathLengthCm);
  const cDrugM = (epsMab280 * aDrug - epsMabDrug * a280) / (det * pathLengthCm);
  if (!(cMabM > 0) || cDrugM < 0) {
    return { ok: false, error: "Calculated concentrations are unphysical (check absorbances/ε)." };
  }
  const dar = cDrugM / cMabM;
  if (![cMabM, cDrugM, dar].every(Number.isFinite)) {
    return { ok: false, error: "UV-Vis DAR is out of range (overflow); check magnitudes." };
  }

  return {
    ok: true,
    cMabM,
    cDrugM,
    dar,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["mAb concentration", (cMabM * 1e6).toFixed(3), "µM"],
        ["Payload concentration", (cDrugM * 1e6).toFixed(3), "µM"],
        ["UV-Vis DAR", dar.toFixed(3), "mol drug / mol mAb"],
      ],
    },
  };
}

export type HicDarResult =
  | {
      ok: true;
      avgDar: number;
      totalArea: number;
      unconjugatedPct: number;
      highDarPct: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function parseHicPeaks(
  text: string,
): { ok: true; peaks: { darState: number; areaPct: number }[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const peaks: { darState: number; areaPct: number }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (parts.length !== 2) {
      // Header only when every token is non-numeric; a corrupt first
      // data row ("1, bad") must error, not be swallowed as a header.
      if (i === 0 && parts.every((t) => parseStrictFinite(t) === null)) continue;
      return { ok: false, error: `Line ${i + 1}: expected "DAR_state, area%".` };
    }
    const d = parseStrictFinite(parts[0]);
    const a = parseStrictFinite(parts[1]);
    if (d === null || a === null) {
      if (i === 0 && parts.every((t) => parseStrictFinite(t) === null)) continue;
      return { ok: false, error: `Line ${i + 1}: invalid numeric value.` };
    }
    peaks.push({ darState: d, areaPct: a });
  }
  return { ok: true, peaks };
}

export function computeHicWeightedDar(
  peaks: { darState: number; areaPct: number }[],
): HicDarResult {
  if (peaks.length < 2) {
    return { ok: false, error: "At least 2 HIC peaks are required." };
  }
  let totalArea = 0;
  let weighted = 0;
  let dar0 = 0;
  let highDar = 0;
  for (const p of peaks) {
    if (!Number.isInteger(p.darState) || !Number.isFinite(p.areaPct) || p.darState < 0 || p.areaPct < 0) {
      return { ok: false, error: "DAR states must be non-negative integers and peak areas finite and ≥ 0." };
    }
    totalArea += p.areaPct;
    weighted += p.darState * p.areaPct;
    if (p.darState === 0) dar0 += p.areaPct;
    if (p.darState >= 6) highDar += p.areaPct;
  }
  if (!(totalArea > 0)) {
    return { ok: false, error: "Total peak area must be > 0." };
  }
  const avgDar = weighted / totalArea;
  const unconjugatedPct = (100 * dar0) / totalArea;
  const highDarPct = (100 * highDar) / totalArea;
  if (![totalArea, avgDar, unconjugatedPct, highDarPct].every(Number.isFinite)) {
    return { ok: false, error: "HIC DAR is out of range (overflow); check peak magnitudes." };
  }

  return {
    ok: true,
    avgDar,
    totalArea,
    unconjugatedPct,
    highDarPct,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Weighted Avg DAR", avgDar.toFixed(3), `Total area = ${totalArea.toFixed(1)}%`],
        ["Unconjugated (DAR0)", `${unconjugatedPct.toFixed(1)}%`, "Free mAb"],
        ["High-DAR (≥6)", `${highDarPct.toFixed(1)}%`, "Clearance risk fraction"],
      ],
    },
  };
}

export type ConjugationResult =
  | {
      ok: true;
      mabNmol: number;
      payloadNmol: number;
      payloadVolUl: number;
      dmsoPct: number;
      dmsoWarning: boolean;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeConjugationReaction(input: {
  mabMassMg: number;
  mabMwKda?: number;
  payloadEquiv: number;
  payloadStockMm: number;
  reactionVolMl: number;
}): ConjugationResult {
  const { mabMassMg, mabMwKda = 150, payloadEquiv, payloadStockMm, reactionVolMl } = input;
  if (
    !Number.isFinite(mabMassMg) ||
    !Number.isFinite(mabMwKda) ||
    !Number.isFinite(payloadEquiv) ||
    !Number.isFinite(payloadStockMm) ||
    !Number.isFinite(reactionVolMl)
  ) {
    return { ok: false, error: "All conjugation parameters must be finite numbers." };
  }
  if (
    mabMassMg <= 0 ||
    mabMwKda <= 0 ||
    payloadEquiv <= 0 ||
    payloadStockMm <= 0 ||
    reactionVolMl <= 0
  ) {
    return { ok: false, error: "Mass, MW, equivalents, stock, and volume must be positive." };
  }

  // 1 mg / (150,000 g/mol) = 6.6667 nmol = mabMassMg * 1000 / mabMwKda
  const mabNmol = (mabMassMg * 1000) / mabMwKda;
  const payloadNmol = mabNmol * payloadEquiv;
  const payloadVolUl = payloadNmol / payloadStockMm; // nmol / (nmol/µL) = µL
  if (![mabNmol, payloadNmol, payloadVolUl].every(Number.isFinite)) {
    return { ok: false, error: "Conjugation result is out of range (overflow); check magnitudes." };
  }
  // Equality is also impossible: payload stock alone would fill the final
  // volume (100% DMSO, no room for the mAb solution).
  if (payloadVolUl >= reactionVolMl * 1000) {
    return {
      ok: false,
      error: "Payload stock volume exceeds the final reaction volume (DMSO would exceed 100%); increase reaction volume or stock concentration.",
    };
  }
  const dmsoPct = (payloadVolUl / (reactionVolMl * 1000)) * 100;
  const dmsoWarning = dmsoPct > 10;

  return {
    ok: true,
    mabNmol,
    payloadNmol,
    payloadVolUl,
    dmsoPct,
    dmsoWarning,
    tableData: {
      columns: ["Metric", "Value", "Units / Notes"],
      rows: [
        ["mAb amount", mabNmol.toFixed(2), "nmol"],
        ["Payload amount", payloadNmol.toFixed(2), `nmol (${payloadEquiv} eq)`],
        ["Payload stock volume", payloadVolUl.toFixed(2), "µL"],
        ["Cosolvent (DMSO)", `${dmsoPct.toFixed(2)}%`, dmsoWarning ? "Warning: >10% DMSO" : "OK (≤10%)"],
      ],
    },
  };
}
