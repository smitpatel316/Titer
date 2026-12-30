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
  const [tol, setTol] = useState("5");
  const result = useMemo(() => {
    const parsed = parseEp31PairsText(raw);
    const tolerance = Number(tol);
    return parsed.ok
      ? computeClsiEp31Verification({ ...parsed, tolerance })
      : parsed;
  }, [raw, tol]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Paired rows: reference test (≥5 pairs)</span>
        <textarea data-testid="ep31-input" rows={4} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Tolerance (±, same units as values)</span>
        <input data-testid="ep31-tol" value={tol} onChange={(e) => setTol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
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
