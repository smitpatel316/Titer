import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeOrwinFailsafeN, parseOrwinText } from "../stats/column/orwin-failsafe-n";

export function OrwinFailsafeNPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("18 0.55 0.20 0");

  const result = useMemo(() => {
    const p = parseOrwinText(raw);
    return p.ok ? computeOrwinFailsafeN(p) : p;
  }, [raw]);

  return (
    <div data-testid="orwin-failsafe-n-panel" className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Parameters: k d_obs d_crit d_missing</span>
        <input aria-label="Orwin fail-safe N parameters" data-testid="ofn-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="ofn-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ofn-output">
            k={String(result.studyCount)} · N_fs={String(result.failsafeNCeil)} (exact {result.failsafeNExact.toFixed(2)}) · {result.interpretation}
          </div>
          {onCreateTable && <Button data-testid="ofn-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
