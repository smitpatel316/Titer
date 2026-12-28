// Funnel Plot Publication Bias: Egger Regression, Begg-Mazumdar & Trim-and-Fill (Roadmap S2-144).
import { centralTCdf, normalCdf } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type FunnelStudy = {
  study: string;
  effect: number;
  se: number;
};

export function parseFunnelStudiesText(
  text: string,
): { ok: true; studies: FunnelStudy[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const studies: FunnelStudy[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(",").map((s) => s.trim());
    if (parts.length !== 3) {
      return { ok: false, error: `Line ${i + 1} must be: study, effect, SE.` };
    }
    if (
      i === 0 &&
      !/^-?\d/.test(parts[1]) &&
      /[a-zA-Z]/.test(parts[1]) &&
      !/^(nan|inf)/i.test(parts[1])
    ) {
      continue;
    }
    const effect = parseStrictFinite(parts[1]);
    const se = parseStrictFinite(parts[2]);
    if (effect === null || se === null) {
      return { ok: false, error: `Line ${i + 1} effect and SE must be finite numbers.` };
    }
    if (se <= 0) return { ok: false, error: `Line ${i + 1} SE must be > 0.` };
    studies.push({ study: parts[0] || `Study ${i + 1}`, effect, se });
  }
  if (studies.length === 0) {
    return { ok: false, error: "No valid study rows found." };
  }
  return { ok: true, studies };
}

function poolMeta(studies: { effect: number; se: number }[]) {
  const k = studies.length;
  // Scale SEs by their median so weights neither overflow (tiny SE) nor
  // underflow (huge SE); pooled effects are scale-invariant; Q/C/tauSq/seRe rescale below.
  const sortedSe = studies.map((s) => s.se).sort((a, b) => a - b);
  const seScale = sortedSe[Math.floor(k / 2)] || 1;
  const scaled = studies.map((s) => ({ effect: s.effect, se: s.se / seScale }));
  const ws = scaled.map((s) => 1 / (s.se * s.se));
  const sumW = ws.reduce((a, b) => a + b, 0);
  const sumWSq = ws.reduce((a, b) => a + b * b, 0);
  const pooledFe = scaled.reduce((a, s, i) => a + ws[i] * s.effect, 0) / sumW;
  // Q and C in original units: scaled versions are seScale^2 times larger.
  const Q = scaled.reduce((a, s, i) => a + ws[i] * (s.effect - pooledFe) ** 2, 0) / (seScale * seScale);
  const df = k - 1;
  const i2Pct = Q > df && Q > 0 ? (100 * (Q - df)) / Q : 0;
  const C = (sumW - sumWSq / sumW) / (seScale * seScale);
  const tauSq = C > 0 ? Math.max(0, (Q - df) / C) : 0;

  const wRe = scaled.map((s) => 1 / (s.se * s.se + tauSq / (seScale * seScale)));
  const sumWRe = wRe.reduce((a, b) => a + b, 0);
  const pooledRe = scaled.reduce((a, s, i) => a + wRe[i] * s.effect, 0) / sumWRe;
  const seRe = seScale / Math.sqrt(sumWRe);
  return { sumW: sumW / (seScale * seScale), pooledFe, Q, i2Pct, tauSq, pooledRe, seRe };
}

export type FunnelBiasResult =
  | {
      ok: true;
      k: number;
      pooledFe: number;
      pooledRe: number;
      seRe: number;
      i2Pct: number;
      tauSq: number;
      eggerIntercept: number;
      eggerSe: number;
      eggerT: number;
      eggerP: number;
      beggTau: number;
      beggZ: number;
      beggP: number;
      trimSide: "right" | "left";
      k0Missing: number;
      adjustedRe: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeFunnelPublicationBias(studies: FunnelStudy[]): FunnelBiasResult {
  if (!Array.isArray(studies) || studies.length < 5) {
    return { ok: false, error: "At least 5 studies are required for publication bias tests." };
  }
  for (let i = 0; i < studies.length; i++) {
    const s = studies[i];
    if (!Number.isFinite(s.effect) || !Number.isFinite(s.se) || s.se <= 0) {
      return { ok: false, error: `Study ${i + 1} requires finite effect and SE > 0.` };
    }
  }

  const k = studies.length;
  const seMin = Math.min(...studies.map((s) => s.se));
  const seMax = Math.max(...studies.map((s) => s.se));
  if (!(seMax > seMin * (1 + 1e-12))) {
    return { ok: false, error: "Study standard errors must not all be identical." };
  }

  const meta = poolMeta(studies);

  // Egger's regression: z_i = y_i / SE_i on precision p_i = 1 / SE_i
  const seSorted = studies.map((s) => s.se).sort((a, b) => a - b);
  const seMed = seSorted[Math.floor(k / 2)];
  const px = studies.map((s) => seMed / s.se);
  const zy = studies.map((s) => (s.effect / s.se) * seMed);
  const pMean = px.reduce((a, b) => a + b, 0) / k;
  const zMean = zy.reduce((a, b) => a + b, 0) / k;
  let spp = 0;
  let spz = 0;
  for (let i = 0; i < k; i++) {
    const dx = px[i] - pMean;
    spp += dx * dx;
    spz += dx * (zy[i] - zMean);
  }
  if (!(spp > 1e-14 * k)) {
    return { ok: false, error: "Insufficient precision spread for Egger regression." };
  }
  const slope = spz / spp;
  const eggerIntercept = (zMean - slope * pMean) / seMed;
  const rss = zy.reduce((s, y, i) => {
    const e = y - (eggerIntercept * seMed + slope * px[i]);
    return s + e * e;
  }, 0);
  const dfEgger = k - 2;
  const mse = rss / dfEgger;
  const eggerSe = Math.sqrt(Math.max(0, mse * (1 / k + (pMean * pMean) / spp))) / seMed;
  // Perfect fit (rss=0): a nonzero intercept is infinitely significant, not p=1.
  const eggerT = eggerSe > 0 ? eggerIntercept / eggerSe : eggerIntercept === 0 ? 0 : Math.sign(eggerIntercept) * Infinity;
  const eggerP = eggerSe > 0 ? Math.max(0, 2 * (1 - centralTCdf(Math.abs(eggerT), dfEgger))) : eggerIntercept === 0 ? 1 : 0;

  // Begg-Mazumdar Kendall rank correlation between t_i* and variance v_i
  // Scaled variances (rank correlation is invariant to the positive scale).
  const vs = studies.map((s) => (s.se / seMed) ** 2);
  const invSumW = 1 / studies.reduce((a, s) => a + (seMed / s.se) ** 2, 0);
  const tStar = studies.map((s, i) => {
    const vStar = Math.max(1e-15, vs[i] - invSumW);
    return (s.effect - meta.pooledFe) / Math.sqrt(vStar);
  });
  let concordant = 0;
  let discordant = 0;
  let tiesT = 0;
  let tiesV = 0;
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      const dt = tStar[j] - tStar[i];
      const dv = vs[j] - vs[i];
      const prod = dt * dv;
      if (prod > 0) concordant++;
      else if (prod < 0) discordant++;
      if (dt === 0) tiesT++;
      if (dv === 0) tiesV++;
    }
  }
  const pairs = (k * (k - 1)) / 2;
  const tauDen = Math.sqrt(Math.max(0, (pairs - tiesT) * (pairs - tiesV)));
  const beggTau = tauDen > 0 ? (concordant - discordant) / tauDen : 0;
  const varTau = (2 * (2 * k + 5)) / (9 * k * (k - 1));
  const beggZ = beggTau / Math.sqrt(varTau);
  const beggP = Math.max(0, 2 * (1 - normalCdf(Math.abs(beggZ))));

  // Duval-Tweedie L0 Trim-and-Fill
  function runTrimFill(sign: 1 | -1) {
    let k0 = 0;
    let thetaTrim = poolMeta(studies).pooledRe;
    for (let iter = 0; iter < 20; iter++) {
      const trimmed = [...studies]
        .sort((a, b) => sign * (b.effect - a.effect))
        .slice(k0);
      if (trimmed.length < 2) break;
      const theta = poolMeta(trimmed).pooledRe;
      thetaTrim = theta;
      const devs = studies.map((s) => ({
        d: sign * (s.effect - theta),
        absD: Math.abs(s.effect - theta),
      }));
      devs.sort((a, b) => a.absD - b.absD);
      let tSum = 0;
      for (let r = 0; r < devs.length; r++) {
        if (devs[r].d > 0) tSum += r + 1;
      }
      const nextK0 = Math.max(
        0,
        Math.min(Math.floor(k / 2), Math.round((4 * tSum - k * (k + 1)) / (2 * k - 1))),
      );
      if (nextK0 === k0) break;
      k0 = nextK0;
    }
    // Mirror imputed studies around the trimmed estimate, not the full pooled mean.
    const center = thetaTrim;
    const extremes = [...studies]
      .sort((a, b) => sign * (b.effect - a.effect))
      .slice(0, k0);
    const imputed = extremes.map((s) => ({
      effect: 2 * center - s.effect,
      se: s.se,
    }));
    const adjustedRe = poolMeta([...studies, ...imputed]).pooledRe;
    return { k0, adjustedRe };
  }

  const right = runTrimFill(1);
  const left = runTrimFill(-1);
  const trimSide: "right" | "left" = right.k0 >= left.k0 ? "right" : "left";
  const k0Missing = trimSide === "right" ? right.k0 : left.k0;
  const adjustedRe = trimSide === "right" ? right.adjustedRe : left.adjustedRe;

  if (![meta.pooledFe, meta.pooledRe, meta.seRe, eggerIntercept, adjustedRe].every(Number.isFinite)) {
    return { ok: false, error: "Study effects/SEs overflow double precision; rescale units and retry." };
  }
  return {
    ok: true,
    k,
    pooledFe: meta.pooledFe,
    pooledRe: meta.pooledRe,
    seRe: meta.seRe,
    i2Pct: meta.i2Pct,
    tauSq: meta.tauSq,
    eggerIntercept,
    eggerSe,
    eggerT,
    eggerP,
    beggTau,
    beggZ,
    beggP,
    trimSide,
    k0Missing,
    adjustedRe,
    tableData: {
      columns: ["Metric", "Estimate", "p-value / Detail"],
      rows: [
        ["Pooled RE Effect (DL)", meta.pooledRe.toFixed(4), `SE = ${meta.seRe.toFixed(4)} · I² = ${meta.i2Pct.toFixed(1)}%`],
        ["Egger Intercept (b₀)", eggerIntercept.toFixed(3), `t = ${eggerT.toFixed(2)} · p = ${eggerP < 1e-4 ? eggerP.toExponential(2) : eggerP.toFixed(4)}`],
        ["Begg–Mazumdar (τ)", beggTau.toFixed(3), `z = ${beggZ.toFixed(2)} · p = ${beggP < 1e-4 ? beggP.toExponential(2) : beggP.toFixed(4)}`],
        ["Trim-and-Fill (L₀)", `k₀ = ${k0Missing} (${trimSide})`, `Adjusted RE = ${adjustedRe.toFixed(4)}`],
      ],
    },
  };
}
