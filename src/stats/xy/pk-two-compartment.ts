// 2-Compartment IV Bolus PK Solver with AICc Model Selection (Roadmap S2-71).
import type { TableData } from "../../store/types";

export interface PkPoint {
  time: number;
  conc: number;
}

export interface PkOneCompFit {
  c0: number;
  ke: number;
  tHalf: number;
  aucInf: number;
  cl: number;
  vd: number;
  ssrLog: number;
  aicc: number;
}

export interface PkTwoCompFit {
  a: number;
  alpha: number;
  b: number;
  beta: number;
  c0: number;
  tHalfAlpha: number;
  tHalfBeta: number;
  aucInf: number;
  aumcInf: number;
  mrt: number;
  cl: number;
  vc: number;
  vss: number;
  k10: number;
  k12: number;
  k21: number;
  ssrLog: number;
  aicc: number;
}

export interface PkTwoCompSuccess {
  ok: true;
  n: number;
  dose: number;
  oneComp: PkOneCompFit;
  twoComp: PkTwoCompFit;
  recommendedModel: "1-Compartment" | "2-Compartment";
  tableData: TableData;
}

export interface PkTwoCompError {
  ok: false;
  error: string;
}

export type PkTwoCompResult = PkTwoCompSuccess | PkTwoCompError;

function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function parsePkProfile(
  text: string,
): { ok: true; points: PkPoint[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 6) {
    return { ok: false, error: "Enter at least 6 (time, concentration) rows." };
  }
  const points: PkPoint[] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i].split(/[,\t;\s]+/);
    if (tokens.length !== 2) {
      return { ok: false, error: `Row ${i + 1} must contain 2 numbers: time, conc.` };
    }
    const time = parseStrictFinite(tokens[0]);
    const conc = parseStrictFinite(tokens[1]);
    if (time === null || conc === null) {
      return { ok: false, error: `Row ${i + 1} contains an invalid number.` };
    }
    points.push({ time, conc });
  }
  return { ok: true, points };
}

function fitLogLinear(points: PkPoint[]): { intercept: number; slope: number } {
  const n = points.length;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += points[i].time;
    sumY += Math.log(points[i].conc);
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = points[i].time - meanX;
    sxx += dx * dx;
    sxy += dx * (Math.log(points[i].conc) - meanY);
  }
  const slope = sxx > 0 ? sxy / sxx : 0;
  return { intercept: meanY - slope * meanX, slope };
}

function nelderMead(
  obj: (x: number[]) => number,
  start: number[],
  stepScale = 0.25,
  maxIter = 500,
): { x: number[]; fx: number } {
  const d = start.length;
  const simplex: { x: number[]; f: number }[] = [
    { x: [...start], f: obj(start) },
  ];
  for (let i = 0; i < d; i++) {
    const v = [...start];
    v[i] += Math.abs(v[i]) > 1e-4 ? stepScale * Math.abs(v[i]) : stepScale;
    simplex.push({ x: v, f: obj(v) });
  }

  for (let iter = 0; iter < maxIter; iter++) {
    simplex.sort((a, b) => a.f - b.f);
    if (simplex[d].f - simplex[0].f < 1e-14) break;

    const centroid = new Array<number>(d).fill(0);
    for (let i = 0; i < d; i++) {
      for (let j = 0; j < d; j++) centroid[j] += simplex[i].x[j] / d;
    }

    const worst = simplex[d];
    const xr = centroid.map((c, j) => c + (c - worst.x[j]));
    const fr = obj(xr);

    if (fr < simplex[0].f) {
      const xe = centroid.map((c, j) => c + 2 * (xr[j] - c));
      const fe = obj(xe);
      simplex[d] = fe < fr ? { x: xe, f: fe } : { x: xr, f: fr };
    } else if (fr < simplex[d - 1].f) {
      simplex[d] = { x: xr, f: fr };
    } else {
      const xc = centroid.map((c, j) =>
        fr < worst.f ? c + 0.5 * (xr[j] - c) : c + 0.5 * (worst.x[j] - c),
      );
      const fc = obj(xc);
      if (fc < Math.min(fr, worst.f)) {
        simplex[d] = { x: xc, f: fc };
      } else {
        const best = simplex[0].x;
        for (let i = 1; i <= d; i++) {
          const xs = best.map((b, j) => b + 0.5 * (simplex[i].x[j] - b));
          simplex[i] = { x: xs, f: obj(xs) };
        }
      }
    }
  }
  simplex.sort((a, b) => a.f - b.f);
  return { x: simplex[0].x, fx: simplex[0].f };
}

export function fitPkTwoCompartment(input: {
  dose: number;
  points: PkPoint[];
}): PkTwoCompResult {
  const { dose, points } = input;
  if (!Number.isFinite(dose) || dose <= 0) {
    return { ok: false, error: "IV bolus dose must be a finite number > 0." };
  }
  if (!Array.isArray(points) || points.length < 6) {
    return { ok: false, error: "At least 6 time-concentration points are required." };
  }
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!Number.isFinite(p.time) || p.time < 0) {
      return { ok: false, error: `Row ${i + 1} time must be finite and >= 0.` };
    }
    if (!Number.isFinite(p.conc) || p.conc <= 0) {
      return { ok: false, error: `Row ${i + 1} concentration must be finite and > 0.` };
    }
    if (i > 0 && p.time <= points[i - 1].time) {
      return { ok: false, error: "Time points must be strictly increasing." };
    }
  }

  const n = points.length;
  const lnC = points.map((p) => Math.log(p.conc));

  // 1-Compartment log-linear OLS
  const ols1 = fitLogLinear(points);
  const ke = -ols1.slope;
  if (ke <= 1e-12) {
    return { ok: false, error: "Concentration profile must show net elimination (decay > 0)." };
  }
  const c0_1 = Math.exp(ols1.intercept);
  let ssrLog1 = 0;
  for (let i = 0; i < n; i++) {
    const err = lnC[i] - (ols1.intercept - ke * points[i].time);
    ssrLog1 += err * err;
  }
  const aicc1 =
    n * Math.log(Math.max(1e-18, ssrLog1 / n)) + 2 * 2 + (2 * 2 * 3) / (n - 3);
  const aucInf1 = c0_1 / ke;
  const oneComp: PkOneCompFit = {
    c0: c0_1,
    ke,
    tHalf: Math.LN2 / ke,
    aucInf: aucInf1,
    cl: dose / aucInf1,
    vd: dose / c0_1,
    ssrLog: ssrLog1,
    aicc: aicc1,
  };

  // 2-Compartment parameterization: u = [ln(A), ln(alpha - beta), ln(B), ln(beta)]
  const decode = (u: number[]) => {
    const a = Math.exp(u[0]);
    const beta = Math.exp(u[3]);
    const alpha = beta + Math.exp(u[1]);
    const b = Math.exp(u[2]);
    return { a, alpha, b, beta };
  };
  const obj = (u: number[]): number => {
    if (u.some((v) => !Number.isFinite(v) || Math.abs(v) > 30)) return 1e12;
    const { a, alpha, b, beta } = decode(u);
    let ss = 0;
    for (let i = 0; i < n; i++) {
      const t = points[i].time;
      const pred = a * Math.exp(-alpha * t) + b * Math.exp(-beta * t);
      if (!Number.isFinite(pred) || pred <= 0) return 1e12;
      const err = lnC[i] - Math.log(pred);
      ss += err * err;
    }
    return ss;
  };

  // Seed 1: curve stripping on last half for terminal phase
  const tailStart = Math.max(2, Math.floor(n / 2));
  const tailFit = fitLogLinear(points.slice(tailStart));
  const beta0 = Math.max(1e-4, -tailFit.slope > 0 ? -tailFit.slope : ke * 0.5);
  const b0 = Math.max(1e-4, Math.min(c0_1 * 0.9, Math.exp(tailFit.intercept)));
  const a0 = Math.max(1e-4, points[0].conc * 1.1 - b0);
  const alpha0 = Math.max(beta0 * 3, ke * 2.5);
  const seed1 = [Math.log(a0), Math.log(alpha0 - beta0), Math.log(b0), Math.log(beta0)];

  // Seed 2: split rate around 1-comp fit
  const seed2 = [Math.log(c0_1 * 0.7), Math.log(ke * 3), Math.log(c0_1 * 0.3), Math.log(ke * 0.4)];

  const run1 = nelderMead(obj, seed1, 0.35, 500);
  const run2 = nelderMead(obj, seed2, 0.35, 500);
  const best = run1.fx <= run2.fx ? run1 : run2;
  const polish = nelderMead(obj, best.x, 0.05, 400);
  const params = decode(polish.fx <= best.fx ? polish.x : best.x);
  const ssrLog2 = Math.min(best.fx, polish.fx);

  const { a, alpha, b, beta } = params;
  const c0 = a + b;
  const aucInf = a / alpha + b / beta;
  const aumcInf = a / (alpha * alpha) + b / (beta * beta);
  const mrt = aumcInf / aucInf;
  const cl = dose / aucInf;
  const vc = dose / c0;
  const vss = cl * mrt;
  const k21 = (a * beta + b * alpha) / c0;
  const k10 = (alpha * beta) / k21;
  const k12 = Math.max(0, alpha + beta - k21 - k10);
  const aicc2 =
    n * Math.log(Math.max(1e-18, ssrLog2 / n)) + 2 * 4 + (2 * 4 * 5) / (n - 5);

  const twoComp: PkTwoCompFit = {
    a,
    alpha,
    b,
    beta,
    c0,
    tHalfAlpha: Math.LN2 / alpha,
    tHalfBeta: Math.LN2 / beta,
    aucInf,
    aumcInf,
    mrt,
    cl,
    vc,
    vss,
    k10,
    k12,
    k21,
    ssrLog: ssrLog2,
    aicc: aicc2,
  };

  const recommendedModel = aicc2 < aicc1 ? "2-Compartment" : "1-Compartment";

  const tableData: TableData = {
    columns: ["Parameter", "2-Comp", "1-Comp", "Units"],
    rows: [
      ["AICc", aicc2.toFixed(2), aicc1.toFixed(2), recommendedModel],
      ["CL", cl.toFixed(4), oneComp.cl.toFixed(4), "vol/time"],
      ["Vc / Vd", vc.toFixed(4), oneComp.vd.toFixed(4), "vol"],
      ["Vss", vss.toFixed(4), oneComp.vd.toFixed(4), "vol"],
      ["AUC(0→∞)", aucInf.toFixed(2), oneComp.aucInf.toFixed(2), "conc·time"],
      ["t½ (α / β)", `${twoComp.tHalfAlpha.toFixed(3)} / ${twoComp.tHalfBeta.toFixed(3)}`, oneComp.tHalf.toFixed(3), "time"],
      ["Micro k10 / k12 / k21", `${k10.toFixed(3)} / ${k12.toFixed(3)} / ${k21.toFixed(3)}`, `${ke.toFixed(3)} / — / —`, "time⁻¹"],
    ],
  };

  return { ok: true, n, dose, oneComp, twoComp, recommendedModel, tableData };
}
