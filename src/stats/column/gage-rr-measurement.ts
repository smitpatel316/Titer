// Crossed Gage R&R Measurement System Analysis ANOVA (AIAG 4th ed.) (Roadmap S2-169).
import type { TableData } from "../../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
const BAD_LABEL = /^(nan|inf(inity)?)$/i;

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function logGamma(z: number): number {
  const c = [
    76.1800917294715, -86.5053203294168, 24.0140982408309,
    -1.23173957245016, 0.00120865097386618, -5.395239384953e-6,
  ];
  let y = z;
  let tmp = z + 5.5;
  tmp -= (z + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.506628274631 * ser) / z);
}

function betaInc(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  const cf = (xx: number, aa: number, bb: number): number => {
    const qab = aa + bb;
    const qap = aa + 1;
    const qam = aa - 1;
    let c = 1;
    let d = 1 - (qab * xx) / qap;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= 200; m++) {
      const m2 = 2 * m;
      let num = (m * (bb - m) * xx) / ((qam + m2) * (aa + m2));
      d = 1 + num * d;
      if (Math.abs(d) < 1e-30) d = 1e-30;
      c = 1 + num / c;
      if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d;
      h *= d * c;
      num = (-(aa + m) * (qab + m) * xx) / ((aa + m2) * (qap + m2));
      d = 1 + num * d;
      if (Math.abs(d) < 1e-30) d = 1e-30;
      c = 1 + num / c;
      if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 1e-12) break;
    }
    return h;
  };
  return x < (a + 1) / (a + b + 2) ? (bt * cf(x, a, b)) / a : 1 - (bt * cf(1 - x, b, a)) / b;
}

function fUpperP(f: number, df1: number, df2: number): number {
  if (!Number.isFinite(f) || f <= 0) return 1;
  if (df1 <= 0 || df2 <= 0) return Number.NaN;
  const x = df2 / (df2 + df1 * f);
  return Math.min(1, Math.max(0, betaInc(x, df2 / 2, df1 / 2)));
}

export interface GageRrObs {
  part: string;
  operator: string;
  value: number;
}

export function parseGageRrText(text: string): Result<{ obs: GageRrObs[] }> {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const obs: GageRrObs[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;]+/).map((p) => p.trim());
    if (parts.length !== 3) return { ok: false, error: `Row ${i + 1}: expected 3 columns (part, operator, value).` };
    const [part, operator, vStr] = parts;
    if (i === 0 && parseStrictFinite(vStr) === null && !BAD_LABEL.test(part) && !BAD_LABEL.test(operator)) continue;
    if (!part || BAD_LABEL.test(part) || !operator || BAD_LABEL.test(operator)) {
      return { ok: false, error: `Row ${i + 1}: part and operator labels cannot be empty, NaN, or Infinity.` };
    }
    const value = parseStrictFinite(vStr);
    if (value === null) return { ok: false, error: `Row ${i + 1}: value "${vStr}" must be finite.` };
    obs.push({ part, operator, value });
  }
  if (obs.length < 8) return { ok: false, error: "Need at least 8 observations for a crossed Gage R&R study." };
  return { ok: true, obs };
}

export interface GageRrResult {
  parts: number;
  operators: number;
  replicates: number;
  pooled: boolean;
  sigmaRepeatability: number;
  sigmaReproducibility: number;
  sigmaGrr: number;
  sigmaPart: number;
  sigmaTotal: number;
  pctStudyVarGrr: number;
  pctContributionGrr: number;
  pctToleranceGrr: number | null;
  ndc: number;
  verdict: "Acceptable (<10%)" | "Marginal (10-30%)" | "Unacceptable (>30%)";
  interactionP: number;
  tableData: TableData;
}

export function computeGageRrAnova(input: { obs: GageRrObs[]; tolerance?: number }): Result<GageRrResult> {
  const { obs, tolerance } = input ?? {};
  if (!Array.isArray(obs) || obs.length < 8) return { ok: false, error: "Provide at least 8 observations." };
  if (tolerance !== undefined && (!Number.isFinite(tolerance) || tolerance <= 0)) {
    return { ok: false, error: "tolerance must be > 0." };
  }

  const partIds = [...new Set(obs.map((o) => o.part))];
  const opIds = [...new Set(obs.map((o) => o.operator))];
  const a = partIds.length;
  const b = opIds.length;
  if (a < 2 || b < 2) return { ok: false, error: "Need at least 2 distinct parts and 2 distinct operators." };

  const cellMap = new Map<string, number[]>();
  let grandSum = 0;
  for (const o of obs) {
    if (!Number.isFinite(o.value)) return { ok: false, error: "All measurement values must be finite." };
    const key = `${o.part}\u0000${o.operator}`;
    const arr = cellMap.get(key) ?? [];
    arr.push(o.value);
    cellMap.set(key, arr);
    grandSum += o.value;
  }
  const r = cellMap.get(`${partIds[0]}\u0000${opIds[0]}`)?.length ?? 0;
  if (r < 2) return { ok: false, error: "Need at least 2 replicates per part-operator cell." };
  for (const p of partIds) {
    for (const op of opIds) {
      const cell = cellMap.get(`${p}\u0000${op}`);
      if (!cell || cell.length !== r) {
        return { ok: false, error: "Crossed Gage R&R ANOVA requires a balanced design (equal replicates in every part×operator cell)." };
      }
    }
  }
  const N = a * b * r;
  const grandMean = grandSum / N;

  const partMean = new Map<string, number>();
  for (const p of partIds) {
    let s = 0;
    for (const op of opIds) s += cellMap.get(`${p}\u0000${op}`)!.reduce((x, y) => x + y, 0);
    partMean.set(p, s / (b * r));
  }
  const opMean = new Map<string, number>();
  for (const op of opIds) {
    let s = 0;
    for (const p of partIds) s += cellMap.get(`${p}\u0000${op}`)!.reduce((x, y) => x + y, 0);
    opMean.set(op, s / (a * r));
  }

  let ssPart = 0;
  for (const p of partIds) ssPart += b * r * (partMean.get(p)! - grandMean) ** 2;
  let ssOp = 0;
  for (const op of opIds) ssOp += a * r * (opMean.get(op)! - grandMean) ** 2;
  let ssInt = 0;
  let ssEquip = 0;
  for (const p of partIds) {
    for (const op of opIds) {
      const vals = cellMap.get(`${p}\u0000${op}`)!;
      const cm = vals.reduce((x, y) => x + y, 0) / r;
      ssInt += r * (cm - partMean.get(p)! - opMean.get(op)! + grandMean) ** 2;
      for (const v of vals) ssEquip += (v - cm) ** 2;
    }
  }

  const dfPart = a - 1;
  const dfOp = b - 1;
  const dfInt = (a - 1) * (b - 1);
  const dfEquip = a * b * (r - 1);

  const msPart = ssPart / dfPart;
  const msOp = ssOp / dfOp;
  const msInt = ssInt / dfInt;
  const msEquip = ssEquip / dfEquip;

  const interactionP = msEquip > 0 ? fUpperP(msInt / msEquip, dfInt, dfEquip) : msInt > 0 ? 0 : 1;
  const pooled = interactionP > 0.25;

  const varEquip = pooled ? (ssEquip + ssInt) / (dfEquip + dfInt) : msEquip;
  const denomInt = pooled ? varEquip : msInt;
  const varInt = pooled ? 0 : Math.max(0, (msInt - msEquip) / r);
  const varOp = Math.max(0, (msOp - denomInt) / (a * r));
  const varPart = Math.max(0, (msPart - denomInt) / (b * r));
  const varReprod = varOp + varInt;
  const varGrr = varEquip + varReprod;
  const varTotal = varGrr + varPart;
  if (varTotal <= 0) return { ok: false, error: "Total variance is zero (all measurements identical)." };

  const sigmaRepeatability = Math.sqrt(varEquip);
  const sigmaReproducibility = Math.sqrt(varReprod);
  const sigmaGrr = Math.sqrt(varGrr);
  const sigmaPart = Math.sqrt(varPart);
  const sigmaTotal = Math.sqrt(varTotal);
  const pctStudyVarGrr = (sigmaGrr / sigmaTotal) * 100;
  const pctContributionGrr = (varGrr / varTotal) * 100;
  const pctToleranceGrr = tolerance !== undefined ? ((6 * sigmaGrr) / tolerance) * 100 : null;
  const ndc = sigmaGrr > 0 ? Math.floor((1.41 * sigmaPart) / sigmaGrr) : 999;
  const verdict = pctStudyVarGrr < 10 ? "Acceptable (<10%)" : pctStudyVarGrr <= 30 ? "Marginal (10-30%)" : "Unacceptable (>30%)";

  const tableData: TableData = {
    columns: ["Source / Metric", "Value", "Note"],
    rows: [
      ["Total Gage R&R (%StudyVar)", `${pctStudyVarGrr.toFixed(2)}%`, verdict],
      ["Total Gage R&R (%Contribution)", `${pctContributionGrr.toFixed(2)}%`, pooled ? "Interaction pooled (p>0.25)" : "Interaction kept"],
      ["Repeatability σ_EV", sigmaRepeatability.toFixed(4), `df=${pooled ? dfEquip + dfInt : dfEquip}`],
      ["Reproducibility σ_AV", sigmaReproducibility.toFixed(4), `p_int=${interactionP.toFixed(4)}`],
      ["Part-to-Part σ_PV", sigmaPart.toFixed(4), `${a} parts × ${b} ops × ${r} reps`],
      ["ndc (distinct categories)", String(ndc), "AIAG target >= 5"],
      ["%Tolerance (6σ_GRR / Tol)", pctToleranceGrr === null ? "—" : `${pctToleranceGrr.toFixed(2)}%`, tolerance ? `Tol=${tolerance}` : "Not supplied"],
    ],
  };

  return {
    ok: true, parts: a, operators: b, replicates: r, pooled,
    sigmaRepeatability, sigmaReproducibility, sigmaGrr, sigmaPart, sigmaTotal,
    pctStudyVarGrr, pctContributionGrr, pctToleranceGrr, ndc, verdict, interactionP, tableData,
  };
}
