// Prevalence- and Bias-Adjusted Kappa (PABAK), PI, BI & Raw Cohen's Kappa (Roadmap S2-269).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const Z_95 = 1.95996398454005;

export interface PabakResult {
  n: number;
  observedAgree: number;
  expectedAgree: number;
  kappa: number;
  kappaSe: number;
  kappaCiLo: number;
  kappaCiHi: number;
  pabak: number;
  prevalenceIndex: number;
  biasIndex: number;
  tableData: TableData;
}

export function computeKappasPrevalencePabak(input: { a: number; b: number; c: number; d: number }): Result<PabakResult> {
  const { a, b, c, d } = input ?? {};
  if ([a, b, c, d].some((v) => !Number.isFinite(v) || !Number.isInteger(v) || v < 0)) {
    return { ok: false, error: "All 2x2 cell counts (a, b, c, d) must be non-negative integers." };
  }
  const n = a + b + c + d;
  if (!Number.isFinite(n)) return { ok: false, error: "Cell counts overflow the total N; rescale the counts." };
  if (n < 2) return { ok: false, error: "Total count N must be at least 2." };

  const observedAgree = (a + d) / n;
  const pRow1 = (a + b) / n;
  const pRow2 = (c + d) / n;
  const pCol1 = (a + c) / n;
  const pCol2 = (b + d) / n;
  const expectedAgree = pRow1 * pCol1 + pRow2 * pCol2;
  const kappa = expectedAgree < 1 ? (observedAgree - expectedAgree) / (1 - expectedAgree) : 1;
  const kappaSe = expectedAgree < 1
    ? Math.sqrt((observedAgree * (1 - observedAgree)) / (n * Math.pow(1 - expectedAgree, 2)))
    : 0;
  const kappaCiLo = Math.max(-1, kappa - Z_95 * kappaSe);
  const kappaCiHi = Math.min(1, kappa + Z_95 * kappaSe);
  // Byrt, Bishop & Carlin (1993)
  const pabak = 2 * observedAgree - 1;
  const prevalenceIndex = Math.abs(a - d) / n;
  const biasIndex = Math.abs(b - c) / n;

  const tableData: TableData = {
    columns: ["Metric", "Estimate", "95% CI / Context"],
    rows: [
      ["Observed agreement P_o", observedAgree.toFixed(4), `N=${n}`],
      ["Cohen's κ (raw)", kappa.toFixed(4), `[${kappaCiLo.toFixed(4)}, ${kappaCiHi.toFixed(4)}]`],
      ["PABAK (2·P_o − 1)", pabak.toFixed(4), `P_e=${expectedAgree.toFixed(4)}`],
      ["Prevalence Index (PI)", prevalenceIndex.toFixed(4), "|a − d| / N"],
      ["Bias Index (BI)", biasIndex.toFixed(4), "|b − c| / N"],
      ...(expectedAgree >= 1 ? [["Warning", "Single-category table (P_e = 1): Cohen's κ is undefined (0/0); κ = 1 shown by convention only"]] : []),
    ],
  };

  return finiteOk({
    ok: true, n, observedAgree, expectedAgree, kappa, kappaSe,
    kappaCiLo, kappaCiHi, pabak, prevalenceIndex, biasIndex, tableData,
  });
}
