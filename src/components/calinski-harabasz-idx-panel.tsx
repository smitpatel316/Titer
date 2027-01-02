import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCalinskiHarabasz, parseCalinskiGroupsText } from "../stats/column/calinski-harabasz-idx";

const DEFAULT_GROUPS = "1.2, 1.5, 1.1, 1.4, 1.3\n5.1, 5.4, 4.9, 5.2, 5.0\n9.3, 8.9, 9.5, 9.1, 9.2";

export function CalinskiHarabaszIdxPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [groupsText, setGroupsText] = useState(DEFAULT_GROUPS);

  const res = useMemo(() => {
    const parsed = parseCalinskiGroupsText(groupsText);
    if (!parsed.ok) return parsed;
    return computeCalinskiHarabasz({ groups: parsed.groups });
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
        <div role="alert" data-testid="ch-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {res.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ch-output">
            k={String(res.k)} · N={String(res.totalN)} · CH={res.chIndex.toFixed(2)} · eta^2={res.etaSquared.toFixed(4)} · {res.band}
          </div>
          {onCreateTable && (
            <Button data-testid="ch-insert-btn" onClick={() => onCreateTable(res.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
