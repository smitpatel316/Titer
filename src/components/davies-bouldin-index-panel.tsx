import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDaviesBouldin, parseDbGroupsText, type DbScatterMode } from "../stats/column/davies-bouldin-index";

const DEFAULT_GROUPS = "1.0, 1.3, 1.1, 1.4, 1.2\n5.1, 5.4, 4.9, 5.2, 5.0\n9.2, 8.9, 9.4, 9.1, 9.0";

export function DaviesBouldinIndexPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [groupsText, setGroupsText] = useState(DEFAULT_GROUPS);
  const [scatterMode, setScatterMode] = useState<DbScatterMode>("mad");

  const res = useMemo(() => {
    const parsed = parseDbGroupsText(groupsText);
    if (!parsed.ok) return parsed;
    return computeDaviesBouldin({ groups: parsed.groups, scatterMode });
  }, [groupsText, scatterMode]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Cluster rows (one cluster of numeric values per line)</span>
        <textarea
          aria-label="Cluster rows"
          rows={5}
          value={groupsText}
          onChange={(e) => setGroupsText(e.target.value)}
          className="rounded border border-separator bg-control p-2 font-mono text-primary"
        />
      </label>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Intra-cluster scatter metric</span>
        <select
          aria-label="Intra-cluster scatter metric"
          value={scatterMode}
          onChange={(e) => setScatterMode(e.target.value as DbScatterMode)}
          className="rounded border border-separator bg-control px-2 py-1 text-primary"
        >
          <option value="mad">Mean absolute distance to centroid (q = 1, classic DB)</option>
          <option value="rms">Root-mean-square distance to centroid (q = 2)</option>
        </select>
      </label>
      {!res.ok ? (
        <div role="alert" data-testid="db-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {res.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="db-output">
            k={String(res.k)} · N={String(res.totalN)} · DB={res.dbIndex.toFixed(4)} · Worst={res.worstPair} ({res.worstRatio.toFixed(4)})
          </div>
          {onCreateTable && (
            <Button data-testid="db-insert-btn" onClick={() => onCreateTable(res.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
