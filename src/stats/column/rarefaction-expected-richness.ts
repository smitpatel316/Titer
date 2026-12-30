// Hurlbert rarefaction expected richness E(S_m) (Roadmap S2-381).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

function logFact(n: number): number {
  if (n <= 1) return 0;
  if (n < 50) { let s = 0; for (let i = 2; i <= n; i++) s += Math.log(i); return s; }
  return n * Math.log(n) - n + 0.5 * Math.log(2 * Math.PI * n) + 1 / (12 * n) - 1 / (360 * n * n * n);
}
function logChoose(n: number, k: number): number {
  if (k < 0 || k > n) return -Infinity;
  return logFact(n) - logFact(k) - logFact(n - k);
}

export function parseRarefactionText(raw: string): Result<{ counts: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: "Enter at least 2 non-negative integer counts." };
  const counts: number[] = [];
  for (const t of toks) {
    const v = Number(t);
    if (!Number.isFinite(v) || !Number.isInteger(v) || v < 0) return { ok: false, error: `Invalid integer count "${t}".` };
    counts.push(v);
  }
  const pos = counts.filter((c) => c > 0);
  if (pos.length < 2 || pos.reduce((s, c) => s + c, 0) < 4) return { ok: false, error: "Require >=2 positive taxa and total N >= 4." };
  return { ok: true, counts };
}

export function computeRarefactionRichness(input: { counts: number[]; subsampleM?: number }): Result<{
  sObs: number; totalN: number; subsampleM: number; expectedRichness: number; tableData: TableData;
}> {
  const counts = input?.counts;
  if (!Array.isArray(counts) || counts.length < 2 || counts.some((v) => !Number.isFinite(v) || !Number.isInteger(v) || v < 0)) {
    return { ok: false, error: "Provide at least 2 non-negative finite integer counts." };
  }
  const pos = counts.filter((c) => c > 0);
  const totalN = pos.reduce((s, c) => s + c, 0);
  if (pos.length < 2 || totalN < 4) return { ok: false, error: "Require >=2 positive taxa and total N >= 4." };
  const m = input?.subsampleM ?? Math.floor(totalN / 2);
  if (!Number.isFinite(m) || !Number.isInteger(m) || m < 1 || m > totalN) {
    return { ok: false, error: `Subsample m must be an integer in [1, ${totalN}].` };
  }
  const denom = logChoose(totalN, m);
  let expectedRichness = 0;
  for (const ni of pos) {
    const logP = totalN - ni >= m ? logChoose(totalN - ni, m) - denom : -Infinity;
    expectedRichness += 1 - (Number.isFinite(logP) ? Math.exp(logP) : 0);
  }
  return finiteOk({ ok: true, sObs: pos.length, totalN, subsampleM: m, expectedRichness, tableData: {
    columns: ["Hurlbert Rarefaction", "Value", "Notes"],
    rows: [
      [`E(S_${m})`, expectedRichness.toFixed(3), `Subsample m=${m}`],
      ["Observed S_obs", String(pos.length), `Total N=${totalN}`],
    ],
  }});
}
