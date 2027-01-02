import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSilhouetteCluster, parseSilhouetteGroupsText } from "../stats/column/silhouette-cluster-score";

const DEFAULT_GROUPS = "1.0, 1.2, 1.4, 1.1\n5.0, 5.3, 5.1, 5.2\n9.2, 9.0, 9.4, 9.1";

export function SilhouetteClusterScorePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [groupsText, setGroupsText] = useState(DEFAULT_GROUPS);

  const res = useMemo(() => {
    const parsed = parseSilhouetteGroupsText(groupsText);
    if (!parsed.ok) return parsed;
    return computeSilhouetteCluster({ groups: parsed.groups });
  }, [groupsText]);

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
      {!res.ok ? (
        <div role="alert" data-testid="sil-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {res.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sil-output">
            k={String(res.k)} · N={String(res.totalN)} · s={res.meanSilhouette.toFixed(4)} · neg={String(res.negativeCount)} · {res.band}
          </div>
          {onCreateTable && (
            <Button data-testid="sil-insert-btn" onClick={() => onCreateTable(res.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
