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

function computeCld(
  groups: readonly string[],
  sigPairs: ReadonlySet<string>,
): Record<string, string> {
  const g = groups.length;
  const key = (i: number, j: number) => (i < j ? `${i}:${j}` : `${j}:${i}`);
  const adj: number[] = Array.from({ length: g }, (_, i) => {
    let mask = 0;
    for (let j = 0; j < g; j++) {
      if (i !== j && !sigPairs.has(key(i, j))) mask |= 1 << j;
    }
    return mask;
  });

  // Maximal cliques of non-significantly-different groups
  const cliques: number[] = [];
  if (g <= 12) {
    const bronKerbosch = (r: number, p: number, x: number) => {
      if (p === 0 && x === 0) {
        cliques.push(r);
        return;
      }
      let pLocal = p;
      let xLocal = x;
      for (let v = 0; v < g; v++) {
        const bit = 1 << v;
        if ((pLocal & bit) === 0) continue;
        bronKerbosch(r | bit, pLocal & adj[v]!, xLocal & adj[v]!);
        pLocal &= ~bit;
        xLocal |= bit;
      }
    };
    bronKerbosch(0, (1 << g) - 1, 0);
  } else {
    // Greedy fallback for large group counts
    for (let i = 0; i < g; i++) {
      let clique = 1 << i;
      for (let j = 0; j < g; j++) {
        if (i !== j && (adj[j]! & clique) === clique) clique |= 1 << j;
      }
      if (!cliques.includes(clique)) cliques.push(clique);
    }
  }

  // Sort cliques deterministically by earliest member index
  cliques.sort((a, b) => {
    for (let i = 0; i < g; i++) {
      const ba = (a >> i) & 1;
      const bb = (b >> i) & 1;
      if (ba !== bb) return bb - ba;
    }
    return 0;
  });

  const letters = "abcdefghijklmnopqrstuvwxyz";
  const result: Record<string, string> = {};
  for (let i = 0; i < g; i++) {
    let label = "";
    for (let c = 0; c < cliques.length; c++) {
      if (((cliques[c]! >> i) & 1) === 1) {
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
