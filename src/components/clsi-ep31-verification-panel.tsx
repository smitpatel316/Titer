// CLSI EP31 Verification & Drift Tolerance Panel (Roadmap S2-326).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp31Verification,
  parseEp31PairsText,
} from "../stats/column/clsi-ep31-verification";

const DEFAULT_EP31 = "100 101\n120 119\n140 142\n160 161\n180 179\n200 202";

export function ClsiEp31VerificationPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_EP31);
  const result = useMemo(() => {
    const parsed = parseEp31PairsText(raw);
    return parsed.ok ? computeClsiEp31Verification(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Paired rows: reference test (≥5 pairs, ±5.0 tol)</span>
        <textarea data-testid="ep31-input" rows={4} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="ep31-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep31-output">
            Bias={result.meanDiff.toFixed(2)} · Tol={result.pctWithinTol.toFixed(0)}%
          </div>
          {onCreateTable && (
            <Button data-testid="ep31-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
