// Wald Sequential Probability Ratio Test (SPRT) for Binomial & Normal streams (Roadmap S2-152).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type SprtParseResult =
  | { ok: true; values: number[] }
  | { ok: false; error: string };

export function parseSprtSeries(text: string): SprtParseResult {
  const tokens = text
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
  if (tokens.length === 0) {
    return { ok: false, error: "Enter at least 1 numeric observation." };
  }
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const val = parseStrictFinite(tokens[i]);
    if (val === null) {
      return { ok: false, error: `Token ${i + 1} ("${tokens[i]}") is not a finite number.` };
    }
    values.push(val);
  }
  return { ok: true, values };
}

export interface SprtStep {
  step: number;
  observation: number;
  increment: number;
  cumulativeLlr: number;
  boundary: "Upper (H1)" | "Lower (H0)" | "Continue";
}

export type SprtResult =
  | {
      ok: true;
      model: "binomial" | "normal";
      alpha: number;
      beta: number;
      upperBoundA: number;
      lowerBoundB: number;
      decision: "Accept H1" | "Accept H0" | "Continue";
      stoppingStep: number | null;
      finalLlr: number;
      asnH0: number;
      asnH1: number;
      steps: SprtStep[];
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeWaldSprt(input: {
  model: "binomial" | "normal";
  values: number[];
  h0: number;
  h1: number;
  sigma?: number;
  alpha?: number;
  beta?: number;
}): SprtResult {
  const { model, values, h0, h1, sigma = 1, alpha = 0.05, beta = 0.1 } = input;
  if (model !== "binomial" && model !== "normal") {
    return { ok: false, error: 'model must be "binomial" or "normal".' };
  }
  if (!Array.isArray(values) || values.length === 0) {
    return { ok: false, error: "At least 1 observation is required." };
  }
  if (![h0, h1, sigma, alpha, beta].every(Number.isFinite)) {
    return { ok: false, error: "h0, h1, sigma, alpha, and beta must be finite numbers." };
  }
  if (alpha <= 0 || alpha >= 0.5 || beta <= 0 || beta >= 0.5) {
    return { ok: false, error: "alpha and beta must lie in (0, 0.5)." };
  }
  if (h0 === h1) {
    return { ok: false, error: "H0 and H1 parameters must differ." };
  }

  let eLlrH0: number;
  let eLlrH1: number;
  if (model === "binomial") {
    if (h0 <= 0 || h0 >= 1 || h1 <= 0 || h1 >= 1) {
      return { ok: false, error: "Binomial p0 and p1 must lie strictly in (0, 1)." };
    }
    for (let i = 0; i < values.length; i++) {
      if (values[i] !== 0 && values[i] !== 1) {
        return { ok: false, error: `Observation ${i + 1} (${values[i]}) must be 0 or 1 for binomial SPRT.` };
      }
    }
    const log1 = Math.log(h1 / h0);
    const log0 = Math.log((1 - h1) / (1 - h0));
    eLlrH0 = h0 * log1 + (1 - h0) * log0;
    eLlrH1 = h1 * log1 + (1 - h1) * log0;
  } else {
    if (sigma <= 0) {
      return { ok: false, error: "Normal sigma must be > 0." };
    }
    for (let i = 0; i < values.length; i++) {
      if (!Number.isFinite(values[i])) {
        return { ok: false, error: `Observation ${i + 1} must be finite.` };
      }
    }
    const deltaSq = (h1 - h0) ** 2 / (2 * sigma ** 2);
    eLlrH0 = -deltaSq;
    eLlrH1 = deltaSq;
  }

  const upperBoundA = Math.log((1 - beta) / alpha);
  const lowerBoundB = Math.log(beta / (1 - alpha));

  // Wald approximate Average Sample Number (ASN)
  if (!Number.isFinite(eLlrH0) || !Number.isFinite(eLlrH1) || eLlrH0 === 0 || eLlrH1 === 0)
    return { ok: false, error: "Hypothesis separation is outside the representable range for this sigma; rescale observations/sigma." };
  const asnH0 = ((1 - alpha) * lowerBoundB + alpha * upperBoundA) / eLlrH0;
  const asnH1 = (beta * lowerBoundB + (1 - beta) * upperBoundA) / eLlrH1;

  let llr = 0;
  let decision: "Accept H1" | "Accept H0" | "Continue" = "Continue";
  let stoppingStep: number | null = null;
  const steps: SprtStep[] = [];

  for (let i = 0; i < values.length; i++) {
    const x = values[i];
    const inc =
      model === "binomial"
        ? x === 1
          ? Math.log(h1 / h0)
          : Math.log((1 - h1) / (1 - h0))
        : ((h1 - h0) / (sigma * sigma)) * (x - (h0 + h1) / 2);
    if (!Number.isFinite(inc)) return { ok: false, error: "Log-likelihood increment overflowed; rescale observations/sigma." };
    llr += inc;
    if (!Number.isFinite(llr)) return { ok: false, error: "Cumulative log-likelihood ratio overflowed; rescale observations/sigma." };
    let boundary: SprtStep["boundary"] = "Continue";
    if (llr >= upperBoundA) {
      boundary = "Upper (H1)";
      if (stoppingStep === null) {
        stoppingStep = i + 1;
        decision = "Accept H1";
      }
    } else if (llr <= lowerBoundB) {
      boundary = "Lower (H0)";
      if (stoppingStep === null) {
        stoppingStep = i + 1;
        decision = "Accept H0";
      }
    }
    steps.push({ step: i + 1, observation: x, increment: inc, cumulativeLlr: llr, boundary });
  }

  return {
    ok: true,
    model,
    alpha,
    beta,
    upperBoundA,
    lowerBoundB,
    decision,
    stoppingStep,
    finalLlr: llr,
    asnH0,
    asnH1,
    steps,
    tableData: {
      columns: ["Step", "Obs", "ΔLLR", "Cum LLR", "Boundary"],
      rows: steps.map((s) => [
        String(s.step),
        model === "binomial" ? String(s.observation) : s.observation.toFixed(3),
        s.increment.toFixed(4),
        s.cumulativeLlr.toFixed(4),
        s.boundary,
      ]),
    },
  };
}
