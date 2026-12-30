// Kendall's Tau-a Exact Concordance Panel (Roadmap S2-325).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeKendallTauAExact,
  parseKendallTauAPairsText,
} from "../stats/column/kendall-tau-a-exact";

const DEFAULT_TAUA = "1 2\n2 4\n3 5\n4 7\n5 9\n6 11\n7 13\n8 15";

export function KendallTauAExactPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_TAUA);
  const result = useMemo(() => {
    const parsed = parseKendallTauAPairsText(raw);
    return parsed.ok ? computeKendallTauAExact(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Paired rows: x y (≥5 pairs)</span>
        <textarea data-testid="kta-input" rows={5} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="kta-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="kta-output">
            τa={result.tauA.toFixed(2)} · z={result.zScore.toFixed(2)} · p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="kta-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
