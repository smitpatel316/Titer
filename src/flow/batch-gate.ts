// Batch gating summary table builder (Roadmap D4-1).
//
// Converts tube-level flow cytometry population counts and MFIs into a
// Prism-ready TableData (`%Total`, `%Parent`, counts, and channel MFIs)
// ready for downstream ANOVA / t-test analyses.
import type { TableData } from "../store/types";

export interface BatchGatePopulation {
  name: string;
  parentName?: string;
  count: number;
  mfi?: Record<string, number>;
}

export interface BatchGateSample {
  sampleName: string;
  group?: string;
  totalEvents: number;
  populations: BatchGatePopulation[];
}

export interface BatchGateSummaryResult {
  table: TableData;
  warnings: string[];
}

/** Build a Prism-ready summary TableData across a batch of gated FCS tubes. */
export function buildBatchGateSummaryTable(
  samples: readonly BatchGateSample[],
): BatchGateSummaryResult {
  const warnings: string[] = [];
  const hasGroup = samples.some((s) => Boolean(s.group?.trim()));

  const popNames: string[] = [];
  const seenPops = new Set<string>();
  const mfiKeysByPop = new Map<string, string[]>();

  for (const s of samples) {
    for (const p of s.populations) {
      if (!seenPops.has(p.name)) {
        seenPops.add(p.name);
        popNames.push(p.name);
        mfiKeysByPop.set(p.name, []);
      }
      if (p.mfi) {
        const list = mfiKeysByPop.get(p.name)!;
        for (const ch of Object.keys(p.mfi)) {
          if (!list.includes(ch)) list.push(ch);
        }
      }
    }
  }

  const columns: string[] = ["Title"];
  if (hasGroup) columns.push("Group");
  for (const name of popNames) {
    columns.push(`${name} Count`);
    columns.push(`${name} %Total`);
    columns.push(`${name} %Parent`);
    for (const ch of mfiKeysByPop.get(name) ?? []) {
      columns.push(`${name} MFI (${ch})`);
    }
  }

  const validCount = (value: number): boolean =>
    Number.isFinite(value) && Number.isInteger(value) && value >= 0;

  const seenSamples = new Set<string>();
  const rows: (string | null)[][] = samples.map((s) => {
    // Sweep 173: duplicate populations in a sample were silently
    // collapsed (last won in the map); keep the first and warn.
    const byName = new Map<string, BatchGatePopulation>();
    for (const pop of s.populations) {
      if (byName.has(pop.name)) {
        warnings.push(
          `Sample "${s.sampleName}" lists population "${pop.name}" more than once; keeping the first.`,
        );
        continue;
      }
      byName.set(pop.name, pop);
    }
    const row: (string | null)[] = [s.sampleName];
    if (hasGroup) row.push(s.group ?? null);
    if (seenSamples.has(s.sampleName)) {
      warnings.push(`Sample name "${s.sampleName}" appears more than once.`);
    }
    seenSamples.add(s.sampleName);

    const totalValid = validCount(s.totalEvents);
    if (!totalValid) {
      warnings.push(
        `Sample "${s.sampleName}" totalEvents (${s.totalEvents}) is not a non-negative integer count.`,
      );
    } else if (s.totalEvents === 0) {
      warnings.push(`Sample "${s.sampleName}" has zero total events.`);
    }

    // Parent-cycle detection (including self-parent): a cycle made
    // %Parent read 100% (or a meaningless ratio) with no warning.
    const cyclic = new Set<string>();
    for (const pop of byName.values()) {
      const chain = new Set<string>();
      let cur: BatchGatePopulation | undefined = pop;
      while (cur?.parentName) {
        if (chain.has(cur.name)) {
          cyclic.add(pop.name);
          break;
        }
        chain.add(cur.name);
        if (cur.parentName === cur.name) {
          cyclic.add(pop.name);
          break;
        }
        cur = byName.get(cur.parentName);
      }
    }

    for (const name of popNames) {
      const pop = byName.get(name);
      if (!pop) {
        row.push(null, null, null);
        for (let i = 0; i < (mfiKeysByPop.get(name) ?? []).length; i++) row.push(null);
        continue;
      }
      const countValid = validCount(pop.count);
      if (!countValid) {
        warnings.push(
          `Sample "${s.sampleName}" population "${pop.name}" count (${pop.count}) is not a non-negative integer count.`,
        );
      } else if (totalValid && pop.count > s.totalEvents) {
        warnings.push(
          `Sample "${s.sampleName}" population "${pop.name}" count (${pop.count}) exceeds total events (${s.totalEvents}).`,
        );
      }
      const pctTotal =
        countValid && totalValid && s.totalEvents > 0 ? (pop.count / s.totalEvents) * 100 : null;
      let pctParent: number | null = pctTotal;
      if (pop.parentName) {
        if (cyclic.has(pop.name)) {
          pctParent = null;
          warnings.push(
            `Sample "${s.sampleName}" population "${pop.name}" has a cyclic parent chain via "${pop.parentName}".`,
          );
        } else {
          const parent = byName.get(pop.parentName);
          if (parent && validCount(parent.count) && parent.count > 0 && countValid) {
            if (pop.count > parent.count) {
              warnings.push(
                `Sample "${s.sampleName}" population "${pop.name}" count (${pop.count}) exceeds parent "${pop.parentName}" count (${parent.count}).`,
              );
            }
            pctParent = (pop.count / parent.count) * 100;
          } else {
            pctParent = null;
            // CodeRabbit #563: an invalid child count is not a missing
            // parent — only blame the parent when it is absent/empty.
            if (!parent || !validCount(parent.count) || parent.count <= 0) {
              warnings.push(
                `Sample "${s.sampleName}" population "${pop.name}" references missing/empty parent "${pop.parentName}".`,
              );
            }
          }
        }
      }
      // Sweep 173: full precision — toFixed(4) rounded a real
      // 0.00001% to 0.
      row.push(
        countValid ? String(pop.count) : null,
        pctTotal === null ? null : String(pctTotal),
        pctParent === null ? null : String(pctParent),
      );
      for (const ch of mfiKeysByPop.get(name) ?? []) {
        const val = pop.mfi?.[ch];
        // An MFI for a zero-count (or invalid-count) population is
        // undefined, not a measured fluorescence.
        row.push(
          countValid && pop.count > 0 && val !== undefined && Number.isFinite(val)
            ? String(val)
            : null,
        );
      }
    }
    return row;
  });

  return { table: { columns, rows }, warnings };
}
