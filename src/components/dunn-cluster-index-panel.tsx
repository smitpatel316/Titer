import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDunnCluster, parseDunnGroupsText, type DunnLinkageMode } from "../stats/column/dunn-cluster-index";

const DEFAULT_GROUPS = "1.0, 1.3, 1.1, 1.4\n5.1, 5.5, 5.2, 5.3\n9.2, 8.9, 9.4, 9.1";

export function DunnClusterIndexPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [groupsText, setGroupsText] = useState(DEFAULT_GROUPS);
  const [linkageMode, setLinkageMode] = useState<DunnLinkageMode>("single");

  const res = useMemo(() => {
    const parsed = parseDunnGroupsText(groupsText);
    if (!parsed.ok) return parsed;
    return computeDunnCluster({ groups: parsed.groups, linkageMode });
  }, [groupsText, linkageMode]);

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
        <span>Inter-cluster separation metric</span>
        <select
          aria-label="Inter-cluster separation metric"
          value={linkageMode}
          onChange={(e) => setLinkageMode(e.target.value as DunnLinkageMode)}
          className="rounded border border-separator bg-control px-2 py-1 text-primary"
        >
          <option value="single">Single-linkage minimum pairwise distance (classic Dunn)</option>
          <option value="centroid">Centroid-to-centroid distance</option>
        </select>
      </label>
      {!res.ok ? (
        <div role="alert" data-testid="dunn-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {res.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dunn-output">
            k={String(res.k)} · N={String(res.totalN)} · D={res.dunnIndex.toFixed(4)} · Closest={res.closestPair}
          </div>
          {onCreateTable && (
            <Button data-testid="dunn-insert-btn" onClick={() => onCreateTable(res.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
