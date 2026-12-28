// Publication-bias diagnostics: Begg-Mazumdar rank correlation and
// Duval-Tweedie trim-and-fill (L0 estimator, fixed-effect pooling)
// (Roadmap S2-214).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseTrimFillText(raw: string): Result<{ effects: number[]; ses: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const effects: number[] = [];
  const ses: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const toks = lines[i].split(/[,;\t\s]+/).filter(Boolean);
    if (toks.length === 2 && i === 0 && toks.every((t) => !Number.isFinite(Number(t)) && !/^(nan|inf(inity)?)$/i.test(t))) continue; // header (both cells non-numeric)
    if (toks.length !== 2) return { ok: false, error: `Row ${i + 1} needs 2 columns (effect, SE).` };
    if (toks.some((t) => /^(nan|inf(inity)?)$/i.test(t))) return { ok: false, error: `Row ${i + 1} contains NaN/Infinity.` };
    const e = Number(toks[0]);
    const se = Number(toks[1]);
    if (!Number.isFinite(e) || !Number.isFinite(se) || se <= 0) return { ok: false, error: `Row ${i + 1} needs a finite effect and SE > 0.` };
    effects.push(e);
    ses.push(se);
  }
  if (effects.length < 4) return { ok: false, error: "Provide at least 4 studies (effect, SE per row)." };
  return { ok: true, effects, ses };
}

function poolFE(effects: number[], ses: number[]): { mu: number; se: number } {
  // Scale weights by the smallest SE so 1/SE^2 cannot over/underflow
  // for very small or very large (but finite) SEs (sweep 186).
  const seMin = Math.min(...ses);
  let sw = 0;
  let swy = 0;
  for (let i = 0; i < effects.length; i++) {
    const ratio = seMin / ses[i];
    const w = ratio * ratio;
    sw += w;
    swy += w * effects[i];
  }
  return { mu: swy / sw, se: seMin / Math.sqrt(sw) };
}

/** Average ranks (1-based) of |values|, ties averaged. */
function ranksAbs(values: number[]): number[] {
  const order = values.map((v, i) => ({ a: Math.abs(v), i })).sort((x, y) => x.a - y.a);
  const ranks = new Array<number>(values.length);
  let i = 0;
  while (i < order.length) {
    let j = i;
    while (j + 1 < order.length && order[j + 1].a === order[i].a) j++;
    const avg = (i + 1 + (j + 1)) / 2;
    for (let k = i; k <= j; k++) ranks[order[k].i] = avg;
    i = j + 1;
  }
  return ranks;
}

export interface TrimFillResult {
  k: number;
  originalMu: number;
  originalSe: number;
  k0: number;
  side: "left" | "right" | "none";
  adjustedMu: number;
  adjustedSe: number;
  adjustedLo: number;
  adjustedHi: number;
  beggTau: number | null;
  tableData: TableData;
}

export function computeBeggMazumdarTrimFill(input: { effects: number[]; ses: number[] }): Result<TrimFillResult> {
  const { effects, ses } = input ?? ({} as { effects: number[]; ses: number[] });
  if (!Array.isArray(effects) || !Array.isArray(ses) || effects.length !== ses.length || effects.length < 4) {
    return { ok: false, error: "Provide at least 4 paired effects and SEs." };
  }
  if (effects.length > 5000) return { ok: false, error: "Begg rank correlation is O(k^2); provide at most 5000 studies." };
  if (effects.some((v) => !Number.isFinite(v)) || ses.some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Effects must be finite and every SE must be > 0." };
  }
  const k = effects.length;
  const orig = poolFE(effects, ses);

  // Begg-Mazumdar: Kendall tau between effect and its variance.
  let concordant = 0;
  let discordant = 0;
  let tiesEffect = 0;
  let tiesVariance = 0;
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      const de = Math.sign(effects[i] - effects[j]);
      const dv = Math.sign(ses[i] - ses[j]); // SE > 0, so variance order = SE order (no squaring overflow)
      if (de === 0) tiesEffect++;
      if (dv === 0) tiesVariance++;
      const s = de * dv;
      if (s > 0) concordant++;
      else if (s < 0) discordant++;
    }
  }
  // Kendall tau-b: tie pairs leave the denominator (sweep 186).
  const pairs = (k * (k - 1)) / 2;
  const tauDenom = Math.sqrt((pairs - tiesEffect) * (pairs - tiesVariance));
  // Tau is undefined (not 0) when every effect or every SE is tied.
  const beggTau = tauDenom > 0 ? (concordant - discordant) / tauDenom : null;

  // Decide which side is over-represented, then work in signed space
  // where the excess is positive (missing studies on the left).
  if (!Number.isFinite(orig.mu) || !Number.isFinite(orig.se)) {
    return { ok: false, error: "Pooled effect overflowed; rescale the effects/SEs to a smaller magnitude." };
  }
  const centered = effects.map((e) => e - orig.mu);
  if (centered.some((d) => !Number.isFinite(d))) {
    return { ok: false, error: "Effect range overflowed; rescale the effects to a smaller magnitude." };
  }
  const ranks = ranksAbs(centered);
  const tPos = centered.reduce((s, d, i) => s + (d > 0 ? ranks[i] : 0), 0);
  const expected = (k * (k + 1)) / 4;
  const flip = tPos < expected;
  const signed = effects.map((e) => (flip ? -e : e));

  // Iterative L0 trim-and-fill (Duval & Tweedie 2000).
  let k0 = 0;
  let muSigned = poolFE(signed, ses).mu;
  for (let iter = 0; iter < 100; iter++) {
    const d = signed.map((e) => e - muSigned);
    const r = ranksAbs(d);
    const t = d.reduce((s, v, i) => s + (v > 0 ? r[i] : 0), 0);
    const l0 = (4 * t - k * (k + 1)) / (2 * k - 1);
    const next = Math.max(0, Math.min(k - 2, Math.round(l0)));
    if (next === k0 && iter > 0) break;
    k0 = next;
    if (k0 === 0) break;
    // Trim the k0 studies farthest above the centre and re-pool.
    const order = signed.map((e, i) => ({ d: e - muSigned, i })).sort((a, b) => b.d - a.d);
    const trimmed = new Set(order.slice(0, k0).map((o) => o.i));
    const keepE: number[] = [];
    const keepS: number[] = [];
    signed.forEach((e, i) => { if (!trimmed.has(i)) { keepE.push(e); keepS.push(ses[i]); } });
    muSigned = poolFE(keepE, keepS).mu;
  }

  let adjustedMu = orig.mu;
  let adjustedSe = orig.se;
  if (k0 > 0) {
    const order = signed.map((e, i) => ({ d: e - muSigned, i })).sort((a, b) => b.d - a.d);
    const fillE = [...signed];
    const fillS = [...ses];
    for (const o of order.slice(0, k0)) {
      fillE.push(2 * muSigned - signed[o.i]);
      fillS.push(ses[o.i]);
    }
    const adj = poolFE(fillE, fillS);
    adjustedMu = flip ? -adj.mu : adj.mu;
    adjustedSe = adj.se;
  }
  const side: TrimFillResult["side"] = k0 === 0 ? "none" : flip ? "right" : "left";
  const z = 1.959963984540054;
  const tableData: TableData = {
    columns: ["Trim-and-fill", "Value"],
    rows: [
      ["Studies (k)", String(k)],
      ["Original pooled effect (SE)", `${orig.mu.toFixed(4)} (${orig.se.toFixed(4)})`],
      ["Begg-Mazumdar Kendall tau", beggTau === null ? "undefined (all effects or all SEs tied)" : beggTau.toFixed(4)],
      ["Imputed missing studies (k0)", k0 === 0 ? "0" : `${k0} on the ${side}`],
      ["Adjusted pooled effect (SE)", `${adjustedMu.toFixed(4)} (${adjustedSe.toFixed(4)})`],
      ["Adjusted 95% CI", `${(adjustedMu - z * adjustedSe).toFixed(4)} to ${(adjustedMu + z * adjustedSe).toFixed(4)}`],
    ],
  };
  return {
    ok: true, k, originalMu: orig.mu, originalSe: orig.se, k0, side,
    adjustedMu, adjustedSe, adjustedLo: adjustedMu - z * adjustedSe,
    adjustedHi: adjustedMu + z * adjustedSe, beggTau, tableData,
  };
}
