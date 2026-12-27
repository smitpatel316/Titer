// Pure 1-Compartment PK Dosing & Steady-State Simulator (Roadmap S2-29).
// Exact closed-form multi-dose superposition for IV bolus and oral dosing (with L'Hopital limit for ka == ke).
import type { TableData } from "../../store/types";

export type PkRoute = "iv-bolus" | "oral";

export interface PkDosingInput {
  route: PkRoute;
  doseMg: number;
  /** Bioavailability F in (0, 1]; ignored/forced to 1 for IV bolus. */
  bioavailability?: number;
  vdL: number;
  clLPerHr: number;
  /** First-order absorption rate constant ka (1/h); required for oral route. */
  kaPerHr?: number;
  /** Dosing interval tau (h). */
  tauHr: number;
  /** Number of doses to simulate (1..50). */
  nDoses: number;
  /** Samples per dosing interval (default 12). */
  stepsPerDose?: number;
}

export interface PkProfilePoint {
  timeHr: number;
  concMgL: number;
}

export interface PkDosingResult {
  route: PkRoute;
  bioavailability: number;
  kePerHr: number;
  halfLifeHr: number;
  accumulationRatio: number;
  loadingDoseMg: number;
  cssAvgMgL: number;
  cssMaxMgL: number;
  cssMinMgL: number;
  tmaxSsHr: number;
  timeTo90PctSsHr: number;
  profile: PkProfilePoint[];
  table: TableData;
}

function oralSingleDose(
  fDose: number,
  vd: number,
  ka: number,
  ke: number,
  t: number,
): number {
  if (t < 0) return 0;
  if (Math.abs(ka - ke) <= 1e-6 * Math.max(ka, ke)) {
    // Exact L'Hopital limit as ka -> ke: (F*D*ke/Vd) * t * exp(-ke*t)
    return ((fDose * ke) / vd) * t * Math.exp(-ke * t);
  }
  return ((fDose * ka) / (vd * (ka - ke))) * (Math.exp(-ke * t) - Math.exp(-ka * t));
}

function oralSteadyState(
  fDose: number,
  vd: number,
  ka: number,
  ke: number,
  tau: number,
  tInInterval: number,
): number {
  const t = Math.max(0, Math.min(tau, tInInterval));
  if (Math.abs(ka - ke) <= 1e-6 * Math.max(ka, ke)) {
    const e = Math.exp(-ke * tau);
    const denom = 1 - e;
    const term1 = t / denom;
    const term2 = (tau * e) / (denom * denom);
    return ((fDose * ke) / vd) * Math.exp(-ke * t) * (term1 + term2);
  }
  const eKe = Math.exp(-ke * tau);
  const eKa = Math.exp(-ka * tau);
  return (
    ((fDose * ka) / (vd * (ka - ke))) *
    (Math.exp(-ke * t) / (1 - eKe) - Math.exp(-ka * t) / (1 - eKa))
  );
}

export function simulatePkDosing(input: PkDosingInput): PkDosingResult | { error: string } {
  if (!(input.doseMg > 0) || !Number.isFinite(input.doseMg)) {
    return { error: "Dose (mg) must be a positive finite number." };
  }
  if (!(input.vdL > 0) || !Number.isFinite(input.vdL)) {
    return { error: "Volume of distribution Vd (L) must be positive." };
  }
  if (!(input.clLPerHr > 0) || !Number.isFinite(input.clLPerHr)) {
    return { error: "Clearance CL (L/h) must be positive." };
  }
  if (!(input.tauHr > 0) || !Number.isFinite(input.tauHr)) {
    return { error: "Dosing interval tau (h) must be positive." };
  }
  const nDoses = Math.round(input.nDoses);
  if (!Number.isFinite(input.nDoses) || nDoses < 1 || nDoses > 50) {
    return { error: "Number of doses must be an integer between 1 and 50." };
  }

  const bioavailability = input.route === "iv-bolus" ? 1 : (input.bioavailability ?? 1);
  if (!(bioavailability > 0 && bioavailability <= 1) || !Number.isFinite(bioavailability)) {
    return { error: "Bioavailability (F) must satisfy 0 < F <= 1." };
  }

  if (input.stepsPerDose !== undefined && !Number.isFinite(input.stepsPerDose)) {
    return { error: "Steps per dose must be a finite number when provided." };
  }

  const ka = input.kaPerHr ?? 1;
  if (input.route === "oral" && (!(ka > 0) || !Number.isFinite(ka))) {
    return { error: "Oral absorption rate ka (1/h) must be positive." };
  }

  const ke = input.clLPerHr / input.vdL;
  // B6: finite positive inputs can still overflow/underflow ke (Vd=1e-308
  // gives ke=Inf; CL/Vd underflowing gives ke=0 and infinite half-life/R).
  if (!Number.isFinite(ke) || ke <= 0) {
    return { error: "Derived elimination rate ke = CL/Vd is not finite and positive; check CL/Vd magnitudes." };
  }
  const halfLifeHr = Math.LN2 / ke;
  const expKeTau = Math.exp(-ke * input.tauHr);
  const fDose = bioavailability * input.doseMg;
  const cssAvgMgL = fDose / (input.clLPerHr * input.tauHr);

  let cssMaxMgL: number;
  let cssMinMgL: number;
  let tmaxSsHr: number;

  if (input.route === "iv-bolus") {
    cssMaxMgL = (input.doseMg / input.vdL) / (1 - expKeTau);
    cssMinMgL = cssMaxMgL * expKeTau;
    tmaxSsHr = 0;
  } else {
    if (Math.abs(ka - ke) <= 1e-6 * Math.max(ka, ke)) {
      // Exact derivative = 0 for L'Hopital steady-state: t = 1/ke - tau*exp(-ke*tau)/(1 - exp(-ke*tau))
      const rawTmax = 1 / ke - (input.tauHr * expKeTau) / (1 - expKeTau);
      tmaxSsHr = Math.max(0, Math.min(input.tauHr, rawTmax));
    } else {
      const eKa = Math.exp(-ka * input.tauHr);
      const rawTmax = Math.log((ka * (1 - expKeTau)) / (ke * (1 - eKa))) / (ka - ke);
      tmaxSsHr = Math.max(0, Math.min(input.tauHr, rawTmax));
    }
    cssMaxMgL = oralSteadyState(fDose, input.vdL, ka, ke, input.tauHr, tmaxSsHr);
    cssMinMgL = oralSteadyState(fDose, input.vdL, ka, ke, input.tauHr, input.tauHr);
  }

  // B4: accumulation / loading dose / time-to-90%-SS.
  // IV bolus: R = 1/(1-exp(-ke*tau)) exactly, LD = dose*R, t90 = ln10/ke.
  // Oral: those IV quantities ignore absorption and are badly wrong under
  // flip-flop (ka < ke). Define oral R as Css,max / single-dose Cmax (both
  // closed forms), LD = dose*R (loading dose matching Css,max), and t90 from
  // the slower exponent min(ka, ke), which governs approach to steady state.
  let accumulationRatio: number;
  let timeTo90PctSsHr: number;
  if (input.route === "iv-bolus") {
    accumulationRatio = 1 / (1 - expKeTau);
    timeTo90PctSsHr = Math.log(10) / ke;
  } else {
    let singleDoseCmax: number;
    if (Math.abs(ka - ke) <= 1e-6 * Math.max(ka, ke)) {
      singleDoseCmax = fDose / (input.vdL * Math.E); // peak at t = 1/ke
    } else {
      const tmaxSingle = Math.log(ka / ke) / (ka - ke);
      singleDoseCmax = oralSingleDose(fDose, input.vdL, ka, ke, tmaxSingle);
    }
    accumulationRatio = cssMaxMgL / singleDoseCmax;
    timeTo90PctSsHr = Math.log(10) / Math.min(ka, ke);
  }
  const loadingDoseMg = input.doseMg * accumulationRatio;

  if (
    ![
      halfLifeHr,
      accumulationRatio,
      loadingDoseMg,
      cssAvgMgL,
      cssMaxMgL,
      cssMinMgL,
      tmaxSsHr,
      timeTo90PctSsHr,
    ].every(Number.isFinite)
  ) {
    return { error: "PK inputs are too extreme in magnitude; derived quantities overflowed." };
  }

  const stepsPerDose = Math.max(4, Math.min(100, Math.round(input.stepsPerDose ?? 12)));
  const profile: PkProfilePoint[] = [];
  const totalSteps = nDoses * stepsPerDose;
  for (let s = 0; s <= totalSteps; s++) {
    const t = (s / stepsPerDose) * input.tauHr;
    let c = 0;
    for (let d = 0; d < nDoses; d++) {
      const dt = t - d * input.tauHr;
      if (dt < -1e-12) break;
      if (input.route === "iv-bolus") {
        c += (input.doseMg / input.vdL) * Math.exp(-ke * Math.max(0, dt));
      } else {
        c += oralSingleDose(fDose, input.vdL, ka, ke, Math.max(0, dt));
      }
    }
    profile.push({ timeHr: t, concMgL: c });
  }

  if (profile.some((pt) => !Number.isFinite(pt.timeHr) || !Number.isFinite(pt.concMgL))) {
    return { error: "PK inputs are too extreme in magnitude; simulated profile overflowed." };
  }

  const table: TableData = {
    columns: ["Time (h)", "Conc (mg/L)"],
    rows: profile.map((p) => [p.timeHr.toFixed(2), p.concMgL.toFixed(4)]),
  };

  return {
    route: input.route,
    bioavailability,
    kePerHr: ke,
    halfLifeHr,
    accumulationRatio,
    loadingDoseMg,
    cssAvgMgL,
    cssMaxMgL,
    cssMinMgL,
    tmaxSsHr,
    timeTo90PctSsHr,
    profile,
    table,
  };
}
