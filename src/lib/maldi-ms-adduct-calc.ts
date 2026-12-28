// MALDI / ESI Mass Spec Charge-State Ladder, Adducts & ppm Error Calculator (Roadmap D4-72).
import type { TableData } from "../store/types";

const PROTON_MASS = 1.007276;

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type ChargeLadderResult =
  | {
      ok: true;
      mode: "positive" | "negative";
      neutralMassDa: number;
      rows: { z: number; mz: number }[];
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeChargeLadder(input: {
  neutralMassDa: number;
  polarity?: "positive" | "negative";
}): ChargeLadderResult {
  const { neutralMassDa, polarity = "positive" } = input;
  if (!Number.isFinite(neutralMassDa) || neutralMassDa <= 0) {
    return { ok: false, error: "Neutral mass M must be a finite number > 0 Da." };
  }
  if (polarity !== "positive" && polarity !== "negative") {
    return { ok: false, error: 'Polarity must be "positive" or "negative".' };
  }
  const rows: { z: number; mz: number }[] = [];
  for (let z = 1; z <= 6; z++) {
    const mz =
      polarity === "positive"
        ? (neutralMassDa + z * PROTON_MASS) / z
        : (neutralMassDa - z * PROTON_MASS) / z;
    if (!(mz > 0)) {
      return { ok: false, error: `Neutral mass ${neutralMassDa} Da is too small for z = −${z} negative mode.` };
    }
    rows.push({ z, mz });
  }
  return {
    ok: true,
    mode: polarity,
    neutralMassDa,
    rows,
    tableData: {
      columns: ["Charge State", "Ion", "m/z"],
      rows: rows.map((r) => [
        String(r.z),
        polarity === "positive" ? `[M+${r.z}H]${r.z}+` : `[M-${r.z}H]${r.z}-`,
        r.mz.toFixed(4),
      ]),
    },
  };
}

export type AdductsResult =
  | {
      ok: true;
      neutralMassDa: number;
      adducts: { ion: string; mz: number }[];
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeMsAdducts(input: { neutralMassDa: number }): AdductsResult {
  const { neutralMassDa: M } = input;
  if (!Number.isFinite(M) || M <= 0) {
    return { ok: false, error: "Neutral mass M must be a finite number > 0 Da." };
  }
  if (M <= PROTON_MASS) {
    return { ok: false, error: "Neutral mass M must exceed proton mass (1.007276 Da)." };
  }
  const adducts = [
    { ion: "[M+H]+", mz: M + 1.007276 },
    { ion: "[M+Na]+", mz: M + 22.989218 },
    { ion: "[M+K]+", mz: M + 38.963158 },
    { ion: "[M+NH4]+", mz: M + 18.033823 },
    { ion: "[2M+H]+", mz: 2 * M + 1.007276 },
    { ion: "[M-H]-", mz: M - 1.007276 },
    { ion: "[M+Cl]-", mz: M + 34.969402 },
    { ion: "[M+HCOO]-", mz: M + 44.998201 },
  ];
  if (adducts.some((a) => !Number.isFinite(a.mz))) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    neutralMassDa: M,
    adducts,
    tableData: {
      columns: ["Adduct", "Mode", "Exact m/z"],
      rows: adducts.map((a) => [a.ion, a.ion.endsWith("+") ? "Positive" : "Negative", a.mz.toFixed(4)]),
    },
  };
}

export type PpmErrorResult =
  | {
      ok: true;
      daError: number;
      ppmError: number;
      tier: "High-Res Pass (≤5 ppm)" | "Moderate (5–20 ppm)" | "Out of Spec (>20 ppm)";
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computePpmError(input: { obsMz: number; theoMz: number }): PpmErrorResult {
  const { obsMz, theoMz } = input;
  if (!Number.isFinite(obsMz) || !Number.isFinite(theoMz) || obsMz <= 0 || theoMz <= 0) {
    return { ok: false, error: "Observed and theoretical m/z must be finite numbers > 0." };
  }
  const daError = obsMz - theoMz;
  const ppmError = (daError / theoMz) * 1e6;
  const absPpm = Math.abs(ppmError);
  const tier =
    absPpm <= 5
      ? "High-Res Pass (≤5 ppm)"
      : absPpm <= 20
        ? "Moderate (5–20 ppm)"
        : "Out of Spec (>20 ppm)";

    if (![daError, ppmError].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    daError,
    ppmError,
    tier,
    tableData: {
      columns: ["Metric", "Value", "Units / Status"],
      rows: [
        ["Mass error (ppm)", `${ppmError >= 0 ? "+" : ""}${ppmError.toFixed(2)}`, tier],
        ["Mass error (Da)", `${daError >= 0 ? "+" : ""}${daError.toFixed(5)}`, "Da"],
        ["Theoretical m/z", theoMz.toFixed(4), "m/z"],
      ],
    },
  };
}
