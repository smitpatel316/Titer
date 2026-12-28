// LC-MS Molecular Formula Exact Mass, Adducts & Isotope Pattern Calculator (Roadmap D4-36).
import type { TableData } from "../store/types";

const MONO_MASS: Record<string, number> = {
  C: 12.0,
  H: 1.0078250322,
  N: 14.0030740044,
  O: 15.9949146196,
  S: 31.9720711744,
  P: 30.9737619984,
  F: 18.9984031627,
  Cl: 34.968852682,
  Br: 78.9183376,
  I: 126.9044719,
  Na: 22.989769282,
  K: 38.9637064864,
  Si: 27.9769265347,
};

const PROTON_MASS = 1.0072764666;
const ELECTRON_MASS = 0.0005485799;

export interface CalcError {
  ok: false;
  error: string;
}

export interface FormulaSuccess {
  ok: true;
  formula: string;
  counts: Record<string, number>;
  monoisotopicMass: number;
  dbe: number;
  tableData: TableData;
}

export function parseMolecularFormula(raw: string): FormulaSuccess | CalcError {
  if (typeof raw !== "string") {
    return { ok: false, error: "Enter a molecular formula (e.g. C8H10N4O2)." };
  }
  const formula = raw.trim();
  if (formula === "") {
    return { ok: false, error: "Enter a molecular formula (e.g. C8H10N4O2)." };
  }
  const counts: Record<string, number> = {};
  const tokenRe = /([A-Z][a-z]?)(\d*)/g;
  let pos = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(formula)) !== null) {
    if (match.index !== pos) {
      return { ok: false, error: `Unexpected character near "${formula.slice(pos)}".` };
    }
    const el = match[1];
    if (!(el in MONO_MASS)) {
      return { ok: false, error: `Unsupported element symbol "${el}".` };
    }
    const count = match[2] === "" ? 1 : Number(match[2]);
    if (!Number.isInteger(count) || count < 1) {
      return { ok: false, error: `Invalid atom count for "${el}".` };
    }
    counts[el] = (counts[el] ?? 0) + count;
    pos = match.index + match[0].length;
  }
  if (pos !== formula.length || Object.keys(counts).length === 0) {
    return { ok: false, error: `Could not parse molecular formula "${formula}".` };
  }

  let monoisotopicMass = 0;
  for (const [el, cnt] of Object.entries(counts)) {
    monoisotopicMass += MONO_MASS[el] * cnt;
  }
  const c = counts.C ?? 0;
  const h = counts.H ?? 0;
  const n = counts.N ?? 0;
  const p = counts.P ?? 0;
  const hal = (counts.F ?? 0) + (counts.Cl ?? 0) + (counts.Br ?? 0) + (counts.I ?? 0);
  // Sweep 181: Si is tetravalent like C; Na/K are monovalent like H/halogen.
  // (C4H12Si previously gave DBE -1; sodium acetate C2H3NaO2 gave 1.5, not 1.)
  const dbe = c + (counts.Si ?? 0) - (h + hal + (counts.Na ?? 0) + (counts.K ?? 0)) / 2 + (n + p) / 2 + 1;
  if (!Number.isFinite(monoisotopicMass) || !Number.isFinite(dbe)) {
    return { ok: false, error: "Formula mass is out of range (overflow); check atom counts." };
  }

  const tableData: TableData = {
    columns: ["Metric", "Value", "Units / Notes"],
    rows: [
      ["Formula", formula, Object.entries(counts).map(([e, k]) => `${e}:${k}`).join(" ")],
      ["Monoisotopic Mass", monoisotopicMass.toFixed(6), "Da"],
      ["DBE (RDB)", dbe.toFixed(1), "Double bond equivalents"],
      ["[M+H]⁺ m/z", (monoisotopicMass + PROTON_MASS).toFixed(6), "ESI positive"],
      ["[M−H]⁻ m/z", (monoisotopicMass - PROTON_MASS).toFixed(6), "ESI negative"],
    ],
  };

  return { ok: true, formula, counts, monoisotopicMass, dbe, tableData };
}

export interface AdductRow {
  label: string;
  polarity: "+" | "−";
  mz: number;
}

export interface AdductsSuccess {
  ok: true;
  neutralMass: number;
  adducts: AdductRow[];
  tableData: TableData;
}

export function computeEsiAdducts(neutralMass: number): AdductsSuccess | CalcError {
  if (!Number.isFinite(neutralMass) || neutralMass <= 0) {
    return { ok: false, error: "Neutral monoisotopic mass must be positive." };
  }

  const adducts: AdductRow[] = [
    { label: "[M+H]⁺", polarity: "+", mz: neutralMass + PROTON_MASS },
    { label: "[M+Na]⁺", polarity: "+", mz: neutralMass + MONO_MASS.Na - ELECTRON_MASS },
    { label: "[M+NH4]⁺", polarity: "+", mz: neutralMass + MONO_MASS.N + 4 * MONO_MASS.H - ELECTRON_MASS },
    { label: "[M+K]⁺", polarity: "+", mz: neutralMass + MONO_MASS.K - ELECTRON_MASS },
    { label: "[M+2H]²⁺", polarity: "+", mz: (neutralMass + 2 * PROTON_MASS) / 2 },
    { label: "[M−H]⁻", polarity: "−", mz: neutralMass - PROTON_MASS },
    { label: "[M+Cl]⁻", polarity: "−", mz: neutralMass + MONO_MASS.Cl + ELECTRON_MASS },
    { label: "[M+HCOO]⁻", polarity: "−", mz: neutralMass + MONO_MASS.C + 2 * MONO_MASS.O + MONO_MASS.H + ELECTRON_MASS },
  ];

  if (adducts.some((a) => !Number.isFinite(a.mz))) {
    return { ok: false, error: "Adduct m/z is out of range (overflow); check neutral mass." };
  }
  const tableData: TableData = {
    columns: ["Adduct", "Polarity", "m/z"],
    rows: adducts.map((a) => [a.label, a.polarity, a.mz.toFixed(5)]),
  };

  return { ok: true, neutralMass, adducts, tableData };
}

export interface IsotopePatternSuccess {
  ok: true;
  formula: string;
  monoisotopicMass: number;
  m0Pct: number;
  m1Pct: number;
  m2Pct: number;
  tableData: TableData;
}

export function computeIsotopePattern(formulaRaw: string): IsotopePatternSuccess | CalcError {
  const parsed = parseMolecularFormula(formulaRaw);
  if (!parsed.ok) return parsed;
  const k = parsed.counts;
  const c = k.C ?? 0;
  const n = k.N ?? 0;
  const o = k.O ?? 0;
  const s = k.S ?? 0;
  const cl = k.Cl ?? 0;
  const br = k.Br ?? 0;
  const si = k.Si ?? 0;

  // Approximate first- & second-order abundances relative to M = 100%
  const r1 = c * 0.010816 + n * 0.00369 + s * 0.00789 + si * 0.0506 + (k.H ?? 0) * 0.000115 + o * 0.00038;
  const r2 =
    cl * 0.3198 +
    br * 0.9728 +
    s * 0.0447 +
    o * 0.00205 +
    si * 0.0336 +
    (r1 * r1) / 2; // two +1 isotopes (all elements, not only 13C pairs)

  const m0Pct = 100;
  const m1Pct = r1 * 100;
  const m2Pct = r2 * 100;
  if (![m1Pct, m2Pct].every(Number.isFinite)) {
    return { ok: false, error: "Isotope pattern is out of range (overflow); check atom counts." };
  }

  const tableData: TableData = {
    columns: ["Peak", "Relative Mass (Da)", "Rel. Intensity (M=100%)"],
    rows: [
      ["M", parsed.monoisotopicMass.toFixed(5), m0Pct.toFixed(2) + "%"],
      ["M+1", (parsed.monoisotopicMass + 1.003355).toFixed(5), m1Pct.toFixed(2) + "%"],
      ["M+2", (parsed.monoisotopicMass + 2.00671).toFixed(5), m2Pct.toFixed(2) + "%"],
    ],
  };

  return {
    ok: true,
    formula: parsed.formula,
    monoisotopicMass: parsed.monoisotopicMass,
    m0Pct,
    m1Pct,
    m2Pct,
    tableData,
  };
}
