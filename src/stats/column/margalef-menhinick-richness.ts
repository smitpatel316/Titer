// Margalef and Menhinick species richness indices (Roadmap S2-369).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseMargalefCountsText(raw: string): Result<{ counts: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: "Enter at least 2 non-negative integer counts." };
  const counts: number[] = [];
  for (const t of toks) {
    const v = Number(t);
    if (!Number.isFinite(v) || !Number.isInteger(v) || v < 0) return { ok: false, error: `Invalid integer count "${t}".` };
    counts.push(v);
  }
  const pos = counts.filter((c) => c > 0);
  if (pos.length < 2 || pos.reduce((s, c) => s + c, 0) < 2) return { ok: false, error: "Require at least 2 positive taxa and total N >= 2." };
  return { ok: true, counts };
}

export function computeMargalefMenhinick(input: { counts: number[] }): Result<{
  sObs: number; totalN: number; margalef: number; menhinick: number; tableData: TableData;
}> {
  const counts = input?.counts;
  if (!Array.isArray(counts) || counts.length < 2 || counts.some((v) => !Number.isFinite(v) || !Number.isInteger(v) || v < 0)) {
    return { ok: false, error: "Provide at least 2 non-negative finite integer counts." };
  }
  const pos = counts.filter((c) => c > 0);
  const sObs = pos.length;
  const totalN = pos.reduce((s, c) => s + c, 0);
  if (sObs < 2 || totalN < 2) return { ok: false, error: "Require at least 2 positive taxa and total N >= 2." };
  const margalef = (sObs - 1) / Math.log(totalN);
  const menhinick = sObs / Math.sqrt(totalN);
  return finiteOk({ ok: true, sObs, totalN, margalef, menhinick, tableData: {
    columns: ["Richness Index", "Value", "Notes"],
    rows: [
      ["Margalef (S-1)/ln(N)", margalef.toFixed(4), `S=${sObs}, N=${totalN}`],
      ["Menhinick S/sqrt(N)", menhinick.toFixed(4), "Sample-size adjusted"],
    ],
  }});
}
