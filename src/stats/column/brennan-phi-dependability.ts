// Brennan & Kane (1977) one-facet G/D-study generalizability E*rho^2, dependability Phi, and Phi(lambda) (Roadmap S2-496).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseBrennanGStudyText(raw: string): Result<{ varPerson: number; varItem: number; varResidual: number; dStudyItems: number; cutOffset: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 5) return { ok: false, error: "Enter 5 numbers: varPerson varItem varResidual dStudyItems cutOffset (e.g. 2.4 0.8 3.6 10 0)." };
  const [varPerson, varItem, varResidual, dStudyItems, cutOffset] = tokens.map(strictNum);
  if (![varPerson, varItem, varResidual, dStudyItems, cutOffset].every(Number.isFinite)) {
    return { ok: false, error: "All 5 G/D-study parameters must be finite numbers." };
  }
  return { ok: true, varPerson, varItem, varResidual, dStudyItems, cutOffset };
}

export interface BrennanPhiDependabilityInput {
  varPerson: number;
  varItem: number;
  varResidual: number;
  dStudyItems: number;
  cutOffset: number;
}

export interface BrennanPhiDependabilityResult {
  varPerson: number;
  varItem: number;
  varResidual: number;
  dStudyItems: number;
  cutOffset: number;
  relativeErrorVar: number;
  absoluteErrorVar: number;
  relativeSem: number;
  absoluteSem: number;
  gCoeffErho2: number;
  phiDependability: number;
  phiLambda: number;
  tableData: TableData;
}

export function computeBrennanPhiDependability(input: BrennanPhiDependabilityInput): Result<BrennanPhiDependabilityResult> {
  const { varPerson, varItem, varResidual, dStudyItems, cutOffset } = input;
  if (!Number.isFinite(varPerson) || varPerson < 0) return { ok: false, error: "varPerson (sigma_p^2) must be finite and >= 0." };
  if (!Number.isFinite(varItem) || varItem < 0) return { ok: false, error: "varItem (sigma_i^2) must be finite and >= 0." };
  if (!Number.isFinite(varResidual) || varResidual < 0) return { ok: false, error: "varResidual (sigma_pi,e^2) must be finite and >= 0." };
  if (!Number.isInteger(dStudyItems) || dStudyItems < 1 || dStudyItems > 100000) {
    return { ok: false, error: "dStudyItems (n'_i) must be an integer between 1 and 100000." };
  }
  if (!Number.isFinite(cutOffset)) return { ok: false, error: "cutOffset (lambda - mu) must be a finite number." };

  const relativeErrorVar = varResidual / dStudyItems;
  // Divide before adding: varItem + varResidual can overflow.
  const absoluteErrorVar = varItem / dStudyItems + varResidual / dStudyItems;
  if (varPerson + relativeErrorVar <= 0 || varPerson + absoluteErrorVar <= 0) {
    return { ok: false, error: "At least one of varPerson or varResidual must be > 0." };
  }
  const relativeSem = Math.sqrt(relativeErrorVar);
  const absoluteSem = Math.sqrt(absoluteErrorVar);
  // Sweep210: ratio form via square roots. cutOffset^2 overflowed at
  // cutOffset=1e200 (Phi(lambda) should be ~1), and varPerson + errorVar
  // can overflow to Infinity/Infinity. Scale all variance terms by the
  // largest root-scale component.
  const ratioOf = (numVar: number, denVar: number) => {
    const s = Math.max(Math.sqrt(numVar), Math.sqrt(denVar));
    if (s === 0) return 0;
    const n = (Math.sqrt(numVar) / s) ** 2;
    const d = (Math.sqrt(denVar) / s) ** 2;
    return n / (n + d);
  };
  const gCoeffErho2 = ratioOf(varPerson, relativeErrorVar);
  const phiDependability = ratioOf(varPerson, absoluteErrorVar);
  const phiScale = Math.max(Math.sqrt(varPerson), Math.abs(cutOffset), Math.sqrt(absoluteErrorVar));
  const phiLambda = phiScale === 0
    ? 0
    : ((Math.sqrt(varPerson) / phiScale) ** 2 + (cutOffset / phiScale) ** 2) /
      ((Math.sqrt(varPerson) / phiScale) ** 2 + (cutOffset / phiScale) ** 2 + (Math.sqrt(absoluteErrorVar) / phiScale) ** 2);

  return finiteOk({
    ok: true,
    varPerson, varItem, varResidual, dStudyItems, cutOffset,
    relativeErrorVar, absoluteErrorVar, relativeSem, absoluteSem, gCoeffErho2, phiDependability, phiLambda,
    tableData: {
      columns: ["Brennan G/D-Study Metric", "Value", "Notes"],
      rows: [
        ["Variance components (p / i / pi,e)", `${varPerson.toFixed(4)} / ${varItem.toFixed(4)} / ${varResidual.toFixed(4)}`, "One-facet crossed p x i G-study"],
        ["D-study items (n'_i)", String(dStudyItems), "Planned items/raters in decision study"],
        ["Relative error var (sigma_delta^2) / SEM", `${relativeErrorVar.toFixed(4)} / ${relativeSem.toFixed(4)}`, "sigma_pi,e^2 / n'_i"],
        ["Absolute error var (sigma_Delta^2) / SEM", `${absoluteErrorVar.toFixed(4)} / ${absoluteSem.toFixed(4)}`, "(sigma_i^2 + sigma_pi,e^2) / n'_i"],
        ["Generalizability coefficient (E*rho^2)", gCoeffErho2.toFixed(4), "Norm-referenced relative decisions"],
        ["Dependability index (Phi)", phiDependability.toFixed(4), "Criterion-referenced absolute decisions (<= E*rho^2)"],
        [`Domain-referenced Phi(lambda) at offset ${cutOffset.toFixed(2)}`, phiLambda.toFixed(4), "(sigma_p^2 + (lambda - mu)^2) / (denom + sigma_Delta^2)"],
      ],
    },
  });
}
