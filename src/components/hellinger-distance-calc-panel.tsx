// Hellinger Distance Panel (Roadmap S2-344).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeHellingerDistance,
  parseHellingerText,
} from "../stats/column/hellinger-distance-calc";

const DEFAULT_HEL = "10 20 30 40\n40 30 20 10";

export function HellingerDistanceCalcPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_HEL);
  const result = useMemo(() => {
    const p = parseHellingerText(raw);
    return p.ok ? computeHellingerDistance(p) : p;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Two Distributions (line 1: P, line 2: Q; non-negative weights)</span>
        <textarea data-testid="hel-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="hel-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hel-output">
            H={result.hellinger.toFixed(3)} · BC={result.fidelity.toFixed(3)}
          </div>
          {onCreateTable && <Button data-testid="hel-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
