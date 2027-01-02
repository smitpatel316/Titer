import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTheilU, parseTheilUMatrixText } from "../stats/column/theil-u-uncertainty";

const DEFAULT_MAT = [
  "40 8 2",
  "5 32 13",
  "1 6 38",
].join("\n");

export function TheilUUncertaintyPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState(DEFAULT_MAT);

  const result = useMemo(() => {
    const p = parseTheilUMatrixText(raw);
    return p.ok ? computeTheilU(p) : p;
  }, [raw]);

  return (
    <div data-testid="theil-u-uncertainty-panel" className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>R x C contingency counts (one row per line)</span>
        <textarea rows={4} aria-label="Contingency count matrix" data-testid="tu-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="tu-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tu-output">
            U(Y|X)={result.uColGivenRow.toFixed(4)} · U(X|Y)={result.uRowGivenCol.toFixed(4)} · U_sym={result.uSymmetric.toFixed(4)} · I={result.mutualInfoBits.toFixed(3)}b
          </div>
          {onCreateTable && <Button data-testid="tu-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
