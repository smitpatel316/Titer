// Wasserstein-1D Distance Panel (Roadmap S2-345).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeWasserstein1dDistance,
  parseWassersteinText,
} from "../stats/column/wasserstein-1d-distance";

const DEFAULT_W1 = "1 2 3 4 5\n4 5 6 7 8";

export function Wasserstein1dDistancePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_W1);
  const result = useMemo(() => {
    const p = parseWassersteinText(raw);
    return p.ok ? computeWasserstein1dDistance(p) : p;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Two Samples (line 1: A, line 2: B; ≥3 values each)</span>
        <textarea data-testid="w1-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="w1-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="w1-output">
            W1={result.w1.toFixed(2)} · Δμ={result.meanShift.toFixed(2)}
          </div>
          {onCreateTable && <Button data-testid="w1-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
