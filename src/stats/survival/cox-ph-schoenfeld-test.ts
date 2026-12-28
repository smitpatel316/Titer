// Single-Covariate Cox PH & Grambsch–Therneau Schoenfeld Residual PH Test (Roadmap S2-114).
import { centralChiSquareCdf } from "../distributions";
import type { TableData } from "../../store/types";

export interface CoxPhRow {
  time: number;
  event: 0 | 1;
  x: number;
}

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseCoxRows(
  text: string,
): { ok: true; rows: CoxPhRow[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) {
    return { ok: false, error: "Enter rows as: time, event (0/1), x." };
  }
  const rows: CoxPhRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (parts.length < 3) {
      if (i === 0 && /[a-zA-Z]/.test(lines[i])) continue;
      return { ok: false, error: `Line ${i + 1}: expected "time, event, x".` };
    }
    const t = parseStrictFinite(parts[0]);
    const e = parseStrictFinite(parts[1]);
    const x = parseStrictFinite(parts[2]);
    if (t === null || e === null || x === null) {
      if (i === 0 && rows.length === 0) continue;
      return { ok: false, error: `Line ${i + 1}: invalid numeric value.` };
    }
    if (t <= 0) {
      return { ok: false, error: `Line ${i + 1}: time must be > 0.` };
    }
    if (e !== 0 && e !== 1) {
      return { ok: false, error: `Line ${i + 1}: event must be 0 or 1.` };
    }
    rows.push({ time: t, event: e, x });
  }
  if (rows.length === 0) {
    return { ok: false, error: "No valid survival rows found." };
  }
  return { ok: true, rows };
}

export type CoxSchoenfeldResult =
  | {
      ok: true;
      n: number;
      events: number;
      beta: number;
      seBeta: number;
      hr: number;
      hrCiLow: number;
      hrCiHigh: number;
      schoenfeldChiSq: number;
      pPhTest: number;
      phStatus: "PH Assumption Holds" | "PH Violated (Time-Varying HR)" | "PH Test Not Applicable (all event times tied)";
      tableData: TableData;
    }
  | { ok: false; error: string };

export function fitCoxSchoenfeldTest(rows: CoxPhRow[]): CoxSchoenfeldResult {
  const n = rows.length;
  if (n < 8) {
    return { ok: false, error: "At least 8 observations are required." };
  }
  let events = 0;
  for (const r of rows) {
    if (!Number.isFinite(r.time) || r.time <= 0 || !Number.isFinite(r.x)) {
      return { ok: false, error: "Times must be > 0 and covariates must be finite." };
    }
    if (r.event !== 0 && r.event !== 1) {
      return { ok: false, error: "Event indicators must be 0 or 1." };
    }
    if (r.event === 1) events++;
  }
  if (events < 5) {
    return { ok: false, error: "At least 5 uncensored events are required." };
  }

  const mx = rows.reduce((s, r) => s + r.x / n, 0);
  // Scale-safe sd: raw sum of squared deviations overflows at
  // |x| ~ 1e200 and underflows to 0 at |x| ~ 1e-200.
  const dmax = rows.every((r) => r.x === rows[0].x) ? 0 : rows.reduce((m, r) => Math.max(m, Math.abs(r.x - mx)), 0);
  if (!(dmax > 0)) {
    return { ok: false, error: "Covariate x must have non-zero variance." };
  }
  const sdX = dmax * Math.sqrt(rows.reduce((s, r) => s + ((r.x - mx) / dmax) ** 2, 0) / n);
  // Fit on z = (x - mx)/sd: the Newton step clamp (+-2) and iteration cap
  // are only meaningful on a unit-scale covariate. With x ~ 1e-7 the true
  // beta ~ 1e7 was unreachable and the fit silently stopped near beta = 0.
  // beta/se transform back by 1/sd; the Schoenfeld chi-square is invariant.
  const zRows: CoxPhRow[] = rows.map((r) => ({ time: r.time, event: r.event, x: (r.x - mx) / sdX }));

  // Breslow partial likelihood Newton–Raphson
  let beta = 0;
  let info = 1;
  let converged = false;
  for (let iter = 0; iter < 25; iter++) {
    let U = 0;
    let I = 0;
    for (let i = 0; i < n; i++) {
      if (zRows[i].event !== 1) continue;
      const ti = zRows[i].time;
      let maxEta = -Infinity;
      for (let j = 0; j < n; j++) {
        if (zRows[j].time >= ti) {
          const eta = beta * zRows[j].x;
          if (eta > maxEta) maxEta = eta;
        }
      }
      let s0 = 0;
      let s1 = 0;
      let s2 = 0;
      for (let j = 0; j < n; j++) {
        if (zRows[j].time >= ti) {
          const w = Math.exp(beta * zRows[j].x - maxEta);
          s0 += w;
          s1 += zRows[j].x * w;
          s2 += zRows[j].x * zRows[j].x * w;
        }
      }
      const xbar = s1 / s0;
      U += zRows[i].x - xbar;
      I += s2 / s0 - xbar * xbar;
    }
    info = I;
    if (!(I > 1e-12)) break;
    const step = Math.max(-2, Math.min(2, U / I));
    beta += step;
    if (Math.abs(step) < 1e-8) {
      converged = true;
      break;
    }
  }

  // Non-convergence on the z scale means (quasi-)separation: beta is
  // diverging, information collapses, and the old code reported an
  // iteration-cap beta with se = 0, a degenerate HR CI, and HR =
  // Infinity. There is no finite MLE to report.
  if (!converged || !(info > 1e-12)) {
    return {
      ok: false,
      error:
        "Cox fit did not converge (possible separation: the covariate perfectly orders the events), so no finite hazard ratio exists.",
    };
  }
  // beta stays on the z scale through the Schoenfeld loop below;
  // betaX is the per-unit-x coefficient reported to the user.
  const betaX = beta / sdX;
  const seBeta = 1 / Math.sqrt(info) / sdX;
  if (!Number.isFinite(betaX) || !Number.isFinite(seBeta)) {
    return { ok: false, error: "Covariate scale is outside the representable range; rescale x." };
  }
  // Cap the exponent symmetrically (as in the Firth/ordinal suites):
  // per-unit HR overflows purely from measuring x on a tiny scale.
  const clampExp = (v: number) => Math.exp(Math.min(Math.max(v, -50), 50));
  const hr = clampExp(betaX);
  const hrCiLow = clampExp(betaX - 1.96 * seBeta);
  const hrCiHigh = clampExp(betaX + 1.96 * seBeta);

  // Schoenfeld residuals & Grambsch–Therneau score test
  const evTimes: number[] = [];
  const schRes: number[] = [];
  for (let i = 0; i < n; i++) {
    if (zRows[i].event !== 1) continue;
    const ti = zRows[i].time;
    let maxEta = -Infinity;
    for (let j = 0; j < n; j++) {
      if (zRows[j].time >= ti) {
        const eta = beta * zRows[j].x;
        if (eta > maxEta) maxEta = eta;
      }
    }
    let s0 = 0;
    let s1 = 0;
    for (let j = 0; j < n; j++) {
      if (zRows[j].time >= ti) {
        const w = Math.exp(beta * zRows[j].x - maxEta);
        s0 += w;
        s1 += zRows[j].x * w;
      }
    }
    evTimes.push(ti);
    schRes.push(zRows[i].x - s1 / s0);
  }

  const tBar = evTimes.reduce((s, t) => s + t, 0) / events;
  let num = 0;
  let sumDt2 = 0;
  for (let i = 0; i < events; i++) {
    const dt = evTimes[i] - tBar;
    num += dt * schRes[i];
    sumDt2 += dt * dt;
  }
  const denom = (info / events) * sumDt2;
  const schoenfeldChiSq = denom > 0 ? (num * num) / denom : 0;
  const pPhTest = Math.max(0, Math.min(1, 1 - centralChiSquareCdf(schoenfeldChiSq, 1)));
  const phStatus =
    sumDt2 === 0
      ? "PH Test Not Applicable (all event times tied)"
      : pPhTest < 0.05
        ? "PH Violated (Time-Varying HR)"
        : "PH Assumption Holds";
  const fmtP = pPhTest < 1e-4 && pPhTest > 0 ? pPhTest.toExponential(2) : pPhTest.toFixed(4);

  const tableData: TableData = {
    columns: ["Metric", "Estimate", "Notes"],
    rows: [
      ["Coefficient (β)", betaX.toFixed(4), `SE = ${seBeta.toFixed(4)}`],
      ["Hazard Ratio (HR)", hr.toFixed(3), `95% CI [${hrCiLow.toFixed(3)}, ${hrCiHigh.toFixed(3)}]`],
      ["GT Schoenfeld χ²", schoenfeldChiSq.toFixed(3), `df = 1, p = ${fmtP}`],
      ["PH Diagnostic", phStatus, `${events} events / ${n} total`],
    ],
  };

  return {
    ok: true,
    n,
    events,
    beta: betaX,
    seBeta,
    hr,
    hrCiLow,
    hrCiHigh,
    schoenfeldChiSq,
    pPhTest,
    phStatus,
    tableData,
  };
}
