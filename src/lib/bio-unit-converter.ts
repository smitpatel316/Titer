// Pure laboratory bio-unit, molarity, mass-weighing & C1V1 dilution converter (Roadmap D4-7).
// Zero external dependencies. Exact SI scaling within family; MW required across families.

export type MolarUnit = "M" | "mM" | "uM" | "nM" | "pM";
export type MassConcUnit = "g/L" | "mg/mL" | "ug/mL" | "ng/mL" | "pg/mL";
export type ConcUnit = MolarUnit | MassConcUnit;

const MOLAR_TO_M: Record<MolarUnit, number> = {
  M: 1,
  mM: 1e-3,
  uM: 1e-6,
  nM: 1e-9,
  pM: 1e-12,
};

const MASS_TO_GL: Record<MassConcUnit, number> = {
  "g/L": 1,
  "mg/mL": 1, // 1 mg/mL === 1 g/L
  "ug/mL": 1e-3,
  "ng/mL": 1e-6,
  "pg/mL": 1e-9,
};

const isMolar = (u: ConcUnit): u is MolarUnit => u in MOLAR_TO_M;

export const MOLAR_UNITS: readonly MolarUnit[] = ["M", "mM", "uM", "nM", "pM"];
export const MASS_CONC_UNITS: readonly MassConcUnit[] = ["g/L", "mg/mL", "ug/mL", "ng/mL", "pg/mL"];
export const ALL_CONC_UNITS: readonly ConcUnit[] = [...MOLAR_UNITS, ...MASS_CONC_UNITS];

export function convertConcentration(
  value: number,
  from: ConcUnit,
  to: ConcUnit,
  mwDa?: number,
): number | { error: string } {
  if (!Number.isFinite(value)) {
    return { error: "Concentration value must be a finite number." };
  }
  const fromMolar = isMolar(from);
  const toMolar = isMolar(to);

  if (fromMolar && toMolar) {
    return (value * MOLAR_TO_M[from]) / MOLAR_TO_M[to];
  }
  if (!fromMolar && !toMolar) {
    return (value * MASS_TO_GL[from]) / MASS_TO_GL[to];
  }
  if (typeof mwDa !== "number" || !Number.isFinite(mwDa) || mwDa <= 0) {
    return {
      error: `Molecular weight (Da > 0) is required to convert between ${from} and ${to}.`,
    };
  }
  if (!fromMolar && toMolar) {
    const gPerL = value * MASS_TO_GL[from];
    const molPerL = gPerL / mwDa;
    return molPerL / MOLAR_TO_M[to];
  }
  const molPerL = value * MOLAR_TO_M[from as MolarUnit];
  const gPerL = molPerL * mwDa;
  return gPerL / MASS_TO_GL[to as MassConcUnit];
}

export function convertConcentrationSeries(
  values: readonly (number | null)[],
  from: ConcUnit,
  to: ConcUnit,
  mwDa?: number,
): (number | null)[] | { error: string } {
  // Validate MW upfront even if values is empty.
  if (isMolar(from) !== isMolar(to) && (typeof mwDa !== "number" || !Number.isFinite(mwDa) || mwDa <= 0)) {
    return {
      error: `Molecular weight (Da > 0) is required to convert between ${from} and ${to}.`,
    };
  }
  const out: (number | null)[] = [];
  for (const v of values) {
    if (v === null) {
      out.push(null);
      continue;
    }
    const c = convertConcentration(v, from, to, mwDa);
    if (typeof c === "object" && "error" in c) return c;
    out.push(c);
  }
  return out;
}

export function computeStockMassMg(
  targetConc: number,
  concUnit: ConcUnit,
  volumeMl: number,
  mwDa?: number,
): { massMg: number; massUg: number } | { error: string } {
  if (!Number.isFinite(targetConc) || targetConc <= 0) {
    return { error: "Target concentration must be strictly positive." };
  }
  if (!Number.isFinite(volumeMl) || volumeMl <= 0) {
    return { error: "Volume (mL) must be strictly positive." };
  }
  const asGl = convertConcentration(targetConc, concUnit, "g/L", mwDa);
  if (typeof asGl === "object" && "error" in asGl) return asGl;
  // g/L === mg/mL, so mass(mg) = (mg/mL) * volume(mL)
  const massMg = asGl * volumeMl;
  return { massMg, massUg: massMg * 1000 };
}

export function solveC1V1(input: {
  c1: number;
  c2: number;
  v2Ul: number;
}): { v1StockUl: number; diluentUl: number; dilutionFactor: number } | { error: string } {
  const { c1, c2, v2Ul } = input;
  if (!Number.isFinite(c1) || c1 <= 0 || !Number.isFinite(c2) || c2 <= 0) {
    return { error: "Stock (C1) and target (C2) concentrations must be strictly positive." };
  }
  if (c2 > c1) {
    return { error: "Target concentration (C2) cannot exceed stock concentration (C1)." };
  }
  if (!Number.isFinite(v2Ul) || v2Ul <= 0) {
    return { error: "Final volume (V2) must be strictly positive." };
  }
  const v1StockUl = (c2 * v2Ul) / c1;
  return {
    v1StockUl,
    diluentUl: v2Ul - v1StockUl,
    dilutionFactor: c1 / c2,
  };
}
