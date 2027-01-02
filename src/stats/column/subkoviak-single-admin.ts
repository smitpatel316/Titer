// Subkoviak (1976) single-administration mastery decision consistency p_0 and kappa_S (Roadmap S2-490).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseSubkoviakScoresText(raw: string): Result<{ scores: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 2) return { ok: false, error: "Enter at least 2 examinee raw scores (e.g. 14 18 22 25 27 19 16 24)." };
  if (tokens.length > 5000) return { ok: false, error: "At most 5000 examinee scores supported." };
  const scores: number[] = [];
  for (const tok of tokens) {
    const v = strictNum(tok);
    if (!Number.isFinite(v)) return { ok: false, error: "Every examinee score must be a finite number." };
    scores.push(v);
  }
  return { ok: true, scores };
}

export interface SubkoviakSingleAdminInput {
  scores: number[];
  itemCount: number;
  cutScore: number;
  reliability: number;
}

export interface SubkoviakSingleAdminResult {
  examineeCount: number;
  itemCount: number;
  cutScore: number;
  reliability: number;
  meanScore: number;
  meanMasteryProb: number;
  p0: number;
  pc: number;
  kappaS: number;
  tableData: TableData;
}

function buildLogFact(n: number): Float64Array {
  const lf = new Float64Array(n + 1);
  for (let i = 1; i <= n; i++) lf[i] = lf[i - 1] + Math.log(i);
  return lf;
}

function binomUpperTail(n: number, c: number, p: number, lf: Float64Array): number {
  if (c <= 0) return 1;
  if (c > n) return 0;
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  const logP = Math.log(p);
  const logQ = Math.log(1 - p);
  let sum = 0;
  for (let k = c; k <= n; k++) {
    const logPmf = lf[n] - lf[k] - lf[n - k] + k * logP + (n - k) * logQ;
    sum += Math.exp(logPmf);
  }
  return Math.min(1, Math.max(0, sum));
}

export function computeSubkoviakSingleAdmin(input: SubkoviakSingleAdminInput): Result<SubkoviakSingleAdminResult> {
  const { scores, itemCount, cutScore, reliability } = input;
  if (!Array.isArray(scores) || scores.length < 2 || scores.length > 5000) {
    return { ok: false, error: "scores must contain 2 to 5000 finite numbers." };
  }
  if (!Number.isInteger(itemCount) || itemCount < 2 || itemCount > 500) {
    return { ok: false, error: "itemCount (n) must be an integer between 2 and 500." };
  }
  if (!Number.isInteger(cutScore) || cutScore < 1 || cutScore > itemCount) {
    return { ok: false, error: "cutScore (c) must be an integer between 1 and itemCount." };
  }
  if (!Number.isFinite(reliability) || reliability < 0 || reliability > 1) {
    return { ok: false, error: "reliability (r_xx) must be in [0, 1]." };
  }
  let meanScore = 0;
  for (let i = 0; i < scores.length; i++) {
    const x = scores[i];
    if (!Number.isFinite(x) || x < 0 || x > itemCount) {
      return { ok: false, error: `Score ${x} lies outside [0, itemCount] = [0, ${itemCount}].` };
    }
    meanScore += (x - meanScore) / (i + 1);
  }

  const lf = buildLogFact(itemCount);
  let sumM = 0;
  let sumAgree = 0;
  for (let i = 0; i < scores.length; i++) {
    const tHat = reliability * scores[i] + (1 - reliability) * meanScore;
    const pHat = Math.min(1, Math.max(0, tHat / itemCount));
    const m = binomUpperTail(itemCount, cutScore, pHat, lf);
    sumM += m;
    sumAgree += m * m + (1 - m) * (1 - m);
  }
  const nExam = scores.length;
  const meanMasteryProb = sumM / nExam;
  const p0 = sumAgree / nExam;
  const pc = meanMasteryProb * meanMasteryProb + (1 - meanMasteryProb) * (1 - meanMasteryProb);
  if (1 - pc <= 1e-12) {
    return { ok: false, error: "Subkoviak kappa_S is undefined when all examinees have 0% or 100% mastery probability (p_c = 1)." };
  }
  const kappaS = (p0 - pc) / (1 - pc);

  return finiteOk({
    ok: true,
    examineeCount: nExam,
    itemCount,
    cutScore,
    reliability,
    meanScore,
    meanMasteryProb,
    p0,
    pc,
    kappaS,
    tableData: {
      columns: ["Subkoviak Mastery Consistency Metric", "Value", "Notes"],
      rows: [
        ["Examinees (N) / Items (n) / Cut (c)", `${String(nExam)} / ${String(itemCount)} / ${String(cutScore)}`, `Reliability r_xx = ${reliability.toFixed(3)}`],
        ["Mean raw score", meanScore.toFixed(3), "Sample mean used in Kelley regression"],
        ["Mean mastery probability", meanMasteryProb.toFixed(4), "Average P(Y >= c | p_hat_i)"],
        ["Decision consistency (p_0)", p0.toFixed(4), "Mean [m_i^2 + (1 - m_i)^2]"],
        ["Chance agreement (p_c)", pc.toFixed(4), "m_bar^2 + (1 - m_bar)^2"],
        ["Subkoviak kappa (kappa_S)", kappaS.toFixed(4), "(p_0 - p_c) / (1 - p_c)"],
      ],
    },
  });
}
