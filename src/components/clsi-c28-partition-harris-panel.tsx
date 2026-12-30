// CLSI C28 Harris-Boyd Partitioning Panel (Roadmap S2-312).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiC28PartitionHarris,
  parseHarrisBoydGroupsText,
} from "../stats/column/clsi-c28-partition-harris";

const DEFAULT_HB = "10.0 10.2 9.8 10.1 9.9\n15.0 15.3 14.8 15.2 14.9";

export function ClsiC28PartitionHarrisPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_HB);
  const result = useMemo(() => {
    const parsed = parseHarrisBoydGroupsText(raw);
    return parsed.ok ? computeClsiC28PartitionHarris(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Two Subgroups (line 1 = Group 1, line 2 = Group 2; ≥ 5 each)</span>
        <textarea data-testid="hb-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="hb-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hb-output">
            z={result.zStat.toFixed(2)} · {result.recommendPartition ? "PARTITION" : "COMBINE"}
          </div>
          {onCreateTable && (
            <Button data-testid="hb-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
