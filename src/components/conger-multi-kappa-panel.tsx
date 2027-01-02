import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCongerMultiKappa, parseCongerMatrixText } from "../stats/column/conger-multi-kappa";

const DEFAULT_MATRIX = [
  "A A A",
  "A A B",
  "B B B",
  "B B C",
  "C C C",
  "A B A",
].join("\n");

export function CongerMultiKappaPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState(DEFAULT_MATRIX);

  const result = useMemo(() => {
    const p = parseCongerMatrixText(raw);
    return p.ok ? computeCongerMultiKappa(p) : p;
  }, [raw]);

  return (
    <div data-testid="conger-multi-kappa-panel" className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Subject x rater rating matrix (one subject per line)</span>
        <textarea rows={5} aria-label="Subject by rater rating matrix" data-testid="cmk-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="cmk-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cmk-output">
            N={String(result.subjectCount)} · R={String(result.raterCount)} · k_Conger={result.kappaConger.toFixed(4)} · k_Fleiss={result.kappaFleiss.toFixed(4)} · Shift={result.marginalShift.toFixed(4)}
          </div>
          {onCreateTable && <Button data-testid="cmk-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
