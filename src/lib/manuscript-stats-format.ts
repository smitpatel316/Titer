// Publication P-Value, FDR (Holm / BH) & Compact Letter Display Formatter (Roadmap S2-24).
import type { TableData } from "../store/types";

export type AdjustmentMethod = "none" | "holm" | "bh";
export type CitationStyle = "apa" | "nature" | "nejm" | "graphpad";

export interface PairwiseComparisonInput {
  id: string;
  groupA: string;
  groupB: string;
  pValue: number;
}

export interface FormattedComparisonRow {
  id: string;
  groupA: string;
  groupB: string;
  rawP: number;
  adjustedP: number;
  stars: string;
  formatted: string;
  significant: boolean;
}

export interface ManuscriptStatsResult {
  adjustment: AdjustmentMethod;
  style: CitationStyle;
  alpha: number;
  rows: FormattedComparisonRow[];
  groups: string[];
  cld: Record<string, string>;
  markdown: string;
  tsv: string;
  table: TableData;
}

export function formatStars(p: number): string {
  if (p < 0.0001) return "****";
  if (p < 0.001) return "***";
  if (p < 0.01) return "**";
  if (p < 0.05) return "*";
  return "ns";
}

export function formatPValue(p: number, style: CitationStyle): string {
  if (style === "graphpad") return formatStars(p);
  if (style === "apa") {
    if (p < 0.001) return "p < .001";
    const s = p.toFixed(3).replace(/^0/, "");
    return `p = ${s}`;
  }
  if (style === "nejm") {
    if (p < 0.001) return "P<0.001";
    return `P=${p < 0.01 ? p.toFixed(3) : p.toFixed(2)}`;
  }
  // nature
  if (p < 0.0001) return "P < 0.0001";
  if (p < 0.001) return "P < 0.001";
  return `P = ${p.toFixed(3)}`;
}

export function adjustPValues(raw: readonly number[], method: AdjustmentMethod): number[] {
  const m = raw.length;
  if (m === 0 || method === "none") return [...raw];
  const indexed = raw.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p);
  const out = new Array<number>(m);

  if (method === "holm") {
    let runningMax = 0;
    for (let k = 0; k < m; k++) {
      const adj = Math.min(1, indexed[k]!.p * (m - k));
      runningMax = Math.max(runningMax, adj);
      out[indexed[k]!.i] = runningMax;
    }
    return out;
  }

  // Benjamini-Hochberg FDR step-up
  let runningMin = 1;
  for (let k = m - 1; k >= 0; k--) {
    const adj = Math.min(1, (indexed[k]!.p * m) / (k + 1));
    runningMin = Math.min(runningMin, adj);
    out[indexed[k]!.i] = runningMin;
  }
  return out;
}

/** Exact CLD is capped: maximal-clique enumeration is exponential in the
 * worst case, and a greedy fallback can deny a shared letter to a
 * non-significant pair (falsely implying significance). Above this many
 * groups we refuse loudly instead of emitting wrong letters. */
export const MAX_CLD_GROUPS = 32;

function computeCld(
  groups: readonly string[],
  sigPairs: ReadonlySet<string>,
): Record<string, string> {
  const g = groups.length;
  const key = (i: number, j: number) => (i < j ? `${i}:${j}` : `${j}:${i}`);
  // BigInt masks: 32-bit `1 << j` shifts alias/overflow for j >= 31.
  const adj: bigint[] = Array.from({ length: g }, (_, i) => {
    let mask = 0n;
    for (let j = 0; j < g; j++) {
      if (i !== j && !sigPairs.has(key(i, j))) mask |= 1n << BigInt(j);
    }
    return mask;
  });

  // Maximal cliques of non-significantly-different groups, exact
  // Bron-Kerbosch with pivoting for every supported group count.
  const cliques: bigint[] = [];
  const bronKerbosch = (r: bigint, p: bigint, x: bigint) => {
    if (p === 0n && x === 0n) {
      cliques.push(r);
      return;
    }
    // Pivot: vertex in P union X with the most neighbours in P.
    let pivot = -1;
    let pivotNeighbours = -1;
    for (let v = 0; v < g; v++) {
      const bit = 1n << BigInt(v);
      if (((p | x) & bit) === 0n) continue;
      let count = 0;
      let rest = p & adj[v]!;
      while (rest !== 0n) {
        rest &= rest - 1n;
        count++;
      }
      if (count > pivotNeighbours) {
        pivotNeighbours = count;
        pivot = v;
      }
    }
    const candidates = pivot >= 0 ? p & ~adj[pivot]! : p;
    let pLocal = p;
    let xLocal = x;
    for (let v = 0; v < g; v++) {
      const bit = 1n << BigInt(v);
      if ((candidates & bit) === 0n) continue;
      bronKerbosch(r | bit, pLocal & adj[v]!, xLocal & adj[v]!);
      pLocal &= ~bit;
      xLocal |= bit;
    }
  };
  bronKerbosch(0n, (1n << BigInt(g)) - 1n, 0n);

  // Sort cliques deterministically by earliest member index
  cliques.sort((a, b) => {
    for (let i = 0; i < g; i++) {
      const bit = 1n << BigInt(i);
      const ba = (a & bit) !== 0n ? 1 : 0;
      const bb = (b & bit) !== 0n ? 1 : 0;
      if (ba !== bb) return bb - ba;
    }
    return 0;
  });

  const letters = "abcdefghijklmnopqrstuvwxyz";
  const result: Record<string, string> = {};
  for (let i = 0; i < g; i++) {
    const bit = 1n << BigInt(i);
    let label = "";
    for (let c = 0; c < cliques.length; c++) {
      if ((cliques[c]! & bit) !== 0n) {
        label += letters[c] ?? `(${c})`;
      }
    }
    result[groups[i]!] = label;
  }
  return result;
}

export function formatManuscriptStats(
  comparisons: readonly PairwiseComparisonInput[],
  opts?: {
    adjustment?: AdjustmentMethod;
    style?: CitationStyle;
    alpha?: number;
    groupOrder?: readonly string[];
  },
): ManuscriptStatsResult | { error: string } {
  if (comparisons.length === 0) {
    return { error: "Provide at least one pairwise comparison." };
  }
  for (const c of comparisons) {
    if (!Number.isFinite(c.pValue) || c.pValue < 0 || c.pValue > 1) {
      return { error: `Comparison "${c.id}" has invalid p-value (${c.pValue}). Must be in [0, 1].` };
    }
    if (!c.groupA.trim() || !c.groupB.trim()) {
      return { error: `Comparison "${c.id}" is missing a group name.` };
    }
    if (c.groupA === c.groupB) {
      return {
        error: `Comparison "${c.id}" compares group "${c.groupA}" with itself; self-comparisons are not allowed.`,
      };
    }
  }
  {
    // Reject duplicate (including reversed) pairs: they would double-count
    // in Holm/BH adjustment and silently overwrite each other in the CLD.
    const seenPairs = new Set<string>();
    for (const c of comparisons) {
      const pairKey =
        c.groupA < c.groupB ? `${c.groupA}\u0000${c.groupB}` : `${c.groupB}\u0000${c.groupA}`;
      if (seenPairs.has(pairKey)) {
        return {
          error: `Duplicate comparison for pair "${c.groupA}" vs "${c.groupB}"; supply each pair exactly once.`,
        };
      }
      seenPairs.add(pairKey);
    }
  }
  const adjustment = opts?.adjustment ?? "bh";
  const style = opts?.style ?? "nature";
  const alpha = opts?.alpha ?? 0.05;
  if (!(alpha > 0 && alpha < 0.5)) {
    return { error: "Alpha must be strictly between 0 and 0.5." };
  }

  const adjusted = adjustPValues(
    comparisons.map((c) => c.pValue),
    adjustment,
  );

  const discovered: string[] = [];
  for (const c of comparisons) {
    if (!discovered.includes(c.groupA)) discovered.push(c.groupA);
    if (!discovered.includes(c.groupB)) discovered.push(c.groupB);
  }
  const groups = opts?.groupOrder
    ? [
        ...opts.groupOrder.filter((g) => discovered.includes(g)),
        ...discovered.filter((g) => !opts.groupOrder!.includes(g)),
      ]
    : discovered;

  if (groups.length > MAX_CLD_GROUPS) {
    return {
      error: `Compact letter display supports at most ${MAX_CLD_GROUPS} groups (got ${groups.length}); split the comparisons or report adjusted p-values without letters.`,
    };
  }
  {
    // Require the complete pairwise matrix: an untested pair must not be
    // treated as non-significant (and share a CLD letter) by omission.
    const supplied = new Set(
      comparisons.map((c) =>
        c.groupA < c.groupB ? `${c.groupA}\u0000${c.groupB}` : `${c.groupB}\u0000${c.groupA}`,
      ),
    );
    const missing: string[] = [];
    for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        const a = groups[i]!;
        const b = groups[j]!;
        const pairKey = a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
        if (!supplied.has(pairKey)) missing.push(`${a} vs ${b}`);
      }
    }
    if (missing.length > 0) {
      const shown = missing.slice(0, 10).join(", ");
      const extra = missing.length > 10 ? `, and ${missing.length - 10} more` : "";
      return {
        error: `Incomplete pairwise comparisons: missing ${missing.length} pair(s) (${shown}${extra}). Every pair of groups must be supplied exactly once; untested pairs cannot be assumed non-significant.`,
      };
    }
  }

  const groupIndex = new Map(groups.map((g, i) => [g, i]));
  const sigPairs = new Set<string>();

  const rows: FormattedComparisonRow[] = comparisons.map((c, i) => {
    const adj = adjusted[i]!;
    const significant = adj < alpha;
    if (significant) {
      const ia = groupIndex.get(c.groupA)!;
      const ib = groupIndex.get(c.groupB)!;
      sigPairs.add(ia < ib ? `${ia}:${ib}` : `${ib}:${ia}`);
    }
    return {
      id: c.id,
      groupA: c.groupA,
      groupB: c.groupB,
      rawP: c.pValue,
      adjustedP: adj,
      stars: formatStars(adj),
      formatted: formatPValue(adj, style),
      significant,
    };
  });

  const cld = computeCld(groups, sigPairs);
  const header = ["Comparison", "Raw p", `Adj p (${adjustment})`, "Formatted", "Stars"];
  const mdLines = [
    `| ${header.join(" | ")} |`,
    `| ${header.map(() => "---").join(" | ")} |`,
    ...rows.map(
      (r) =>
        `| ${r.groupA} vs ${r.groupB} | ${r.rawP.toExponential(2)} | ${r.adjustedP.toExponential(2)} | ${r.formatted} | ${r.stars} |`,
    ),
  ];
  const tsvLines = [
    header.join("\t"),
    ...rows.map(
      (r) =>
        `${r.groupA} vs ${r.groupB}\t${r.rawP.toExponential(2)}\t${r.adjustedP.toExponential(2)}\t${r.formatted}\t${r.stars}`,
    ),
  ];

  const table: TableData = {
    columns: header,
    rows: rows.map((r) => [
      `${r.groupA} vs ${r.groupB}`,
      r.rawP.toFixed(6),
      r.adjustedP.toFixed(6),
      r.formatted,
      r.stars,
    ]),
  };

  return {
    adjustment,
    style,
    alpha,
    rows,
    groups,
    cld,
    markdown: mdLines.join("\n"),
    tsv: tsvLines.join("\n"),
    table,
  };
}
