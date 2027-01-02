import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCohenF2LocalReg, parseCohenF2BlockText } from "../stats/column/cohen-f2-local-reg";

export function CohenF2LocalRegPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("0.22 0.36 3 2 120");

  const result = useMemo(() => {
    const p = parseCohenF2BlockText(raw);
    return p.ok ? computeCohenF2LocalReg(p) : p;
  }, [raw]);

  return (
    <div data-testid="cohen-f2-local-reg-panel" className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Hierarchical block params: r2Reduced r2Full basePredictors addedPredictors N</span>
        <input aria-label="Hierarchical regression parameters" data-testid="cf2-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="cf2-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cf2-output">
            f^2={result.localF2.toFixed(4)} · R^2_part={result.partialR2.toFixed(4)} · F({String(result.dfNum)},{String(result.dfDen)})={result.incrementalF.toFixed(2)} · {result.benchmarkBand}
          </div>
          {onCreateTable && <Button data-testid="cf2-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
