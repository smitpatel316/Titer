// Brillouin diversity index HB & evenness from integer counts (Roadmap S2-377).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

function logFact(n: number): number {
  if (n <= 1) return 0;
  if (n < 50) { let s = 0; for (let i = 2; i <= n; i++) s += Math.log(i); return s; }
  // Stirling series (accurate < 1e-10 for n >= 50)
  return n * Math.log(n) - n + 0.5 * Math.log(2 * Math.PI * n) + 1 / (12 * n) - 1 / (360 * n * n * n);
}

export function parseBrillouinText(raw: string): Result<{ counts: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: "Enter at least 2 non-negative integer counts." };
  const counts: number[] = [];
  for (const t of toks) {
    const v = Number(t);
    if (!Number.isFinite(v) || !Number.isInteger(v) || v < 0) return { ok: false, error: `Invalid integer count "${t}".` };
    counts.push(v);
  }
  const pos = counts.filter((c) => c > 0);
  if (pos.length < 2) return { ok: false, error: "At least 2 taxa must have count > 0." };
  return { ok: true, counts };
}

export function computeBrillouinDiversity(input: { counts: number[] }): Result<{
  hb: number; hbMax: number; evenness: number; totalN: number; tableData: TableData;
}> {
  const counts = input?.counts;
  if (!Array.isArray(counts) || counts.length < 2 || counts.some((v) => !Number.isFinite(v) || !Number.isInteger(v) || v < 0)) {
    return { ok: false, error: "Provide at least 2 non-negative finite integer counts." };
  }
  const pos = counts.filter((c) => c > 0);
  if (pos.length < 2) return { ok: false, error: "At least 2 taxa must be > 0." };
  const totalN = pos.reduce((s, c) => s + c, 0);
  const s = pos.length;
  let sumLf = 0; for (const c of pos) sumLf += logFact(c);
  const hb = Math.max(0, (logFact(totalN) - sumLf) / totalN);
  const cFloor = Math.floor(totalN / s);
  const r = totalN - s * cFloor;
  const maxLf = (s - r) * logFact(cFloor) + r * logFact(cFloor + 1);
  const hbMax = Math.max(0, (logFact(totalN) - maxLf) / totalN);
  const evenness = hbMax > 0 ? Math.min(1, Math.max(0, hb / hbMax)) : 1;
  return finiteOk({ ok: true, hb, hbMax, evenness, totalN, tableData: {
    columns: ["Brillouin Metric", "Value", "Notes"],
    rows: [
      ["Brillouin HB (nats)", hb.toFixed(4), `S=${s}, N=${totalN}`],
      ["Max Possible HB_max", hbMax.toFixed(4), "Uniform integer split"],
      ["Evenness (HB / HB_max)", evenness.toFixed(4), "Range [0, 1]"],
    ],
  }});
}
