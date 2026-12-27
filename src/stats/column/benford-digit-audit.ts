// Benford's Law First-Digit & Terminal-Digit Audit Suite (Roadmap S2-89).
import { centralChiSquareCdf } from "../distributions";
import type { TableData } from "../../store/types";

export type BenfordConformity =
  | "Close conformity"
  | "Acceptable conformity"
  | "Marginally acceptable"
  | "Nonconforming";

export interface BenfordDigitRow {
  digit: number;
  count: number;
  observedProp: number;
  expectedProp: number;
  zStat: number;
}

export interface BenfordAuditSuccess {
  ok: true;
  n: number;
  chiSq: number;
  df: 8;
  pBenford: number;
  mad: number;
  conformity: BenfordConformity;
  maxAbsZ: number;
  maxZDigit: number;
  terminalChiSq: number;
  pTerminal: number;
  digits: BenfordDigitRow[];
  tableData: TableData;
}

export interface BenfordAuditError {
  ok: false;
  error: string;
}

export type BenfordAuditResult = BenfordAuditSuccess | BenfordAuditError;

function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function parseAuditValues(
  text: string,
): { ok: true; values: number[] } | { ok: false; error: string } {
  const tokens = text
    .split(/[\r\n,;\t\s]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
  if (tokens.length === 0) {
    return { ok: false, error: "Enter at least 20 non-zero numeric values." };
  }
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const v = parseStrictFinite(tokens[i]);
    if (v === null) {
      return { ok: false, error: `Invalid numeric value "${tokens[i]}" at position ${i + 1}.` };
    }
    values.push(v);
  }
  return { ok: true, values };
}

export function analyzeBenfordAudit(input: {
  values: number[];
  alpha?: number;
}): BenfordAuditResult {
  const { values, alpha = 0.05 } = input;
  if (!Array.isArray(values)) {
    return { ok: false, error: "Values array is required." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }

  const nonZero: number[] = [];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (!Number.isFinite(v)) {
      return { ok: false, error: `Value at position ${i + 1} is not finite.` };
    }
    if (v !== 0) nonZero.push(Math.abs(v));
  }
  if (nonZero.length < 20) {
    return { ok: false, error: "Benford audit requires at least 20 non-zero numeric values." };
  }

  const n = nonZero.length;
  const counts = new Array<number>(9).fill(0);
  const termCounts = new Array<number>(10).fill(0);

  for (const abs of nonZero) {
    // Leading digit from the decimal string: log10/pow10 underflows
    // for subnormal values (e.g. 5e-324).
    const mantissaDigits = String(abs).split(/[eE]/)[0].replace(/[^0-9]/g, "").replace(/^0+/, "");
    const lead = Math.min(9, Math.max(1, Number(mantissaDigits[0] ?? "1")));
    counts[lead - 1]++;
    // Terminal digit = last significant decimal digit as recorded
    // (12.34 -> 4, 0.00123 -> 3); rounding to units first would audit
    // the units digit instead. Integer values use the units digit.
    let lastDigit: number;
    if (Number.isInteger(abs)) {
      lastDigit = abs % 10;
    } else {
      const mantissa = String(abs).split(/[eE]/)[0];
      const digitsOnly = mantissa.replace(/[^0-9]/g, "");
      lastDigit = Number(digitsOnly[digitsOnly.length - 1]);
    }
    termCounts[lastDigit]++;
  }

  let chiSq = 0;
  let madSum = 0;
  let maxAbsZ = -1;
  let maxZDigit = 1;
  const digits: BenfordDigitRow[] = [];

  for (let d = 1; d <= 9; d++) {
    const count = counts[d - 1];
    const observedProp = count / n;
    const expectedProp = Math.log10(1 + 1 / d);
    const expectedCount = n * expectedProp;
    chiSq += ((count - expectedCount) ** 2) / expectedCount;
    const absDiff = Math.abs(observedProp - expectedProp);
    madSum += absDiff;
    const cc = Math.max(0, absDiff - 1 / (2 * n));
    const se = Math.sqrt((expectedProp * (1 - expectedProp)) / n);
    const zStat = se > 0 ? (Math.sign(observedProp - expectedProp) * cc) / se : 0;
    if (Math.abs(zStat) > maxAbsZ) {
      maxAbsZ = Math.abs(zStat);
      maxZDigit = d;
    }
    digits.push({ digit: d, count, observedProp, expectedProp, zStat });
  }

  const mad = madSum / 9;
  const pBenford = Math.min(1, Math.max(0, 1 - centralChiSquareCdf(chiSq, 8)));

  let conformity: BenfordConformity = "Nonconforming";
  if (mad < 0.006) conformity = "Close conformity";
  else if (mad < 0.012) conformity = "Acceptable conformity";
  else if (mad < 0.015) conformity = "Marginally acceptable";

  // Terminal-digit uniformity test (chi-square, df=9)
  const termExp = n / 10;
  let terminalChiSq = 0;
  for (let t = 0; t < 10; t++) {
    terminalChiSq += ((termCounts[t] - termExp) ** 2) / termExp;
  }
  const pTerminal = Math.min(1, Math.max(0, 1 - centralChiSquareCdf(terminalChiSq, 9)));

  const fmtP = (p: number) => (p < 1e-4 && p > 0 ? p.toExponential(2) : p.toFixed(4));
  const tableData: TableData = {
    columns: ["Digit / Summary", "Observed", "Expected", "z / Notes"],
    rows: [
      ...digits.map((r) => [
        `Leading ${r.digit}`,
        `${r.count} (${(r.observedProp * 100).toFixed(1)}%)`,
        `${(r.expectedProp * 100).toFixed(1)}%`,
        `z = ${r.zStat.toFixed(2)}`,
      ]),
      ["Benford χ² (df=8)", chiSq.toFixed(3), `p = ${fmtP(pBenford)} (${pBenford < alpha ? "reject" : "do not reject"} at α = ${alpha})`, `MAD = ${mad.toFixed(4)} (${conformity})`],
      ["Terminal Uniform χ² (df=9)", terminalChiSq.toFixed(3), `p = ${fmtP(pTerminal)}`, `α = ${alpha}`],
    ],
  };

  return {
    ok: true,
    n,
    chiSq,
    df: 8,
    pBenford,
    mad,
    conformity,
    maxAbsZ,
    maxZDigit,
    terminalChiSq,
    pTerminal,
    digits,
    tableData,
  };
}
