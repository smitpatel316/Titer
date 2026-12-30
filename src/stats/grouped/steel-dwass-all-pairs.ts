// All-pairs nonparametric Steel-Dwass multiple comparisons (Roadmap S2-292).
import type { TableData } from "../../store/types";
import { regularizedIncompleteGammaQ } from "../distributions";
import { normalCdf } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface SteelDwassPair {
  i: number;
  j: number;
  wStat: number;
  zStat: number;
  qStat: number;
  pRaw: number;
  pAdj: number;
}

export interface SteelDwassResult {
  kGroups: number;
  nComparisons: number;
  pairs: SteelDwassPair[];
  tableData: TableData;
}

export function parseSteelDwassGroupsText(raw: string): Result<{ groups: number[][] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 3) {
    return { ok: false, error: "Enter at least 3 groups (one line per group, >= 3 finite numbers each)." };
  }
  const groups: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (tokens.length < 3) {
      return { ok: false, error: `Group ${i + 1}: enter at least 3 finite numbers.` };
    }
    const vals: number[] = [];
    for (let j = 0; j < tokens.length; j++) {
      const n = Number(tokens[j]);
      if (!Number.isFinite(n)) {
        return { ok: false, error: `Group ${i + 1}: invalid number "${tokens[j]}".` };
      }
      vals.push(n);
    }
    groups.push(vals);
  }
  return finiteOk({ ok: true, groups });
}

export function computeSteelDwassAllPairs(input: {
  groups: number[][];
}): Result<SteelDwassResult> {
  const groups = input?.groups;
  if (!Array.isArray(groups) || groups.length < 3) {
    return { ok: false, error: "Provide at least 3 independent groups." };
  }
  for (let g = 0; g < groups.length; g++) {
    if (!Array.isArray(groups[g]) || groups[g].length < 3 || groups[g].some((v) => !Number.isFinite(v))) {
      return { ok: false, error: `Group ${g + 1}: require at least 3 finite numbers.` };
    }
  }
  const kGroups = groups.length;
  const rawPairs: SteelDwassPair[] = [];

  for (let a = 0; a < kGroups; a++) {
    for (let b = a + 1; b < kGroups; b++) {
      const ga = groups[a];
      const gb = groups[b];
      const na = ga.length;
      const nb = gb.length;
      const N = na + nb;
      const pooled = [
        ...ga.map((v) => ({ v, g: 0 })),
        ...gb.map((v) => ({ v, g: 1 })),
      ].sort((x, y) => x.v - y.v);

      let wStat = 0;
      let tieSum = 0;
      let idx = 0;
      while (idx < N) {
        let jdx = idx;
        while (jdx + 1 < N && pooled[jdx + 1].v === pooled[idx].v) jdx++;
        const t = jdx - idx + 1;
        tieSum += t * t * t - t;
        const mid = (idx + 1 + jdx + 1) / 2;
        for (let m = idx; m <= jdx; m++) {
          if (pooled[m].g === 0) wStat += mid;
        }
        idx = jdx + 1;
      }
      const varW = ((na * nb) / (12 * N * (N - 1))) * (N * N * N - N - tieSum);
      if (varW <= 1e-15) {
        return { ok: false, error: `Groups ${a + 1} and ${b + 1} are completely tied (zero rank variance).` };
      }
      const expectedW = (na * (N + 1)) / 2;
      const zStat = (wStat - expectedW) / Math.sqrt(varW);
      const qStat = Math.SQRT2 * Math.abs(zStat);
      // Upper-tail form: 2*(1-Phi(|z|)) cancels to exact 0 for |z| >~ 8.3.
      const pRaw = Math.min(1, regularizedIncompleteGammaQ(0.5, (zStat * zStat) / 2));
      rawPairs.push({ i: a + 1, j: b + 1, wStat, zStat, qStat, pRaw, pAdj: pRaw });
    }
  }

  // Holm step-down adjustment across all m = k(k-1)/2 pairs
  const m = rawPairs.length;
  const order = rawPairs.map((_, idx) => idx).sort((x, y) => rawPairs[x].pRaw - rawPairs[y].pRaw);
  let runningMax = 0;
  for (let rank = 0; rank < m; rank++) {
    const idx = order[rank];
    const adj = Math.min(1, rawPairs[idx].pRaw * (m - rank));
    runningMax = Math.max(runningMax, adj);
    rawPairs[idx].pAdj = runningMax;
  }

  const tableData: TableData = {
    columns: ["Pair (i vs j)", "Z / q Statistic", "p_raw / p_adj (Holm)"],
    rows: rawPairs.map((p) => [
      `G${p.i} vs G${p.j}`,
      `Z=${p.zStat.toFixed(3)} / q=${p.qStat.toFixed(3)}`,
      `${p.pRaw < 0.0001 ? "<0.0001" : p.pRaw.toFixed(4)} / ${p.pAdj < 0.0001 ? "<0.0001" : p.pAdj.toFixed(4)}`,
    ]),
  };

  return finiteOk({ ok: true, kGroups, nComparisons: m, pairs: rawPairs, tableData });
}
