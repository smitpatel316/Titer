import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCopheneticCorr, parseCopheneticPairsText } from "../stats/column/cophenetic-corr-tree";

const DEFAULT_PAIRS = "0.12, 0.14\n0.45, 0.48\n0.82, 0.79\n0.36, 0.40\n0.78, 0.79\n0.65, 0.62";

export function CopheneticCorrTreePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [pairsText, setPairsText] = useState(DEFAULT_PAIRS);

  const res = useMemo(() => {
    const parsed = parseCopheneticPairsText(pairsText);
    if (!parsed.ok) return parsed;
    return computeCopheneticCorr({ originalDistances: parsed.originalDistances, copheneticDistances: parsed.copheneticDistances });
  }, [pairsText]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Distance pairs (original_d, cophenetic_t per line)</span>
        <textarea
          aria-label="Distance pairs"
          rows={6}
          value={pairsText}
          onChange={(e) => setPairsText(e.target.value)}
          className="rounded border border-separator bg-control p-2 font-mono text-primary"
        />
      </label>
      {!res.ok ? (
        <div role="alert" data-testid="coph-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {res.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="coph-output">
            m={String(res.pairCount)} · c={res.copheneticR.toFixed(4)} · c^2={res.rSquared.toFixed(4)} · RMSE={res.rmse.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="coph-insert-btn" onClick={() => onCreateTable(res.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
