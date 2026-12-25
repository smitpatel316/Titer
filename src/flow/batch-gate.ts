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

  const rows: (string | null)[][] = samples.map((s) => {
    const byName = new Map(s.populations.map((p) => [p.name, p]));
    const row: (string | null)[] = [s.sampleName];
    if (hasGroup) row.push(s.group ?? null);

    if (s.totalEvents <= 0) {
      warnings.push(`Sample "${s.sampleName}" has zero total events.`);
    }

    for (const name of popNames) {
      const pop = byName.get(name);
      if (!pop) {
        row.push(null, null, null);
        for (let i = 0; i < (mfiKeysByPop.get(name) ?? []).length; i++) row.push(null);
        continue;
      }
      const pctTotal = s.totalEvents > 0 ? (pop.count / s.totalEvents) * 100 : null;
      let pctParent: number | null = pctTotal;
      if (pop.parentName) {
        const parent = byName.get(pop.parentName);
        if (parent && parent.count > 0) {
          pctParent = (pop.count / parent.count) * 100;
        } else {
          pctParent = null;
          warnings.push(
            `Sample "${s.sampleName}" population "${pop.name}" references missing/empty parent "${pop.parentName}".`,
          );
        }
      }
      row.push(
        String(pop.count),
        pctTotal === null ? null : String(Number(pctTotal.toFixed(4))),
        pctParent === null ? null : String(Number(pctParent.toFixed(4))),
      );
      for (const ch of mfiKeysByPop.get(name) ?? []) {
        const val = pop.mfi?.[ch];
        row.push(val !== undefined && Number.isFinite(val) ? String(val) : null);
      }
    }
    return row;
  });

  return { table: { columns, rows }, warnings };
}
