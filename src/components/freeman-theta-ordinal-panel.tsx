import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFreemanTheta, parseFreemanMatrixText } from "../stats/column/freeman-theta-ordinal";

const DEFAULT_FREEMAN = [
  "18 8 2",
  "6 14 10",
  "2 7 21",
].join("\n");

export function FreemanThetaOrdinalPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState(DEFAULT_FREEMAN);

  const result = useMemo(() => {
    const p = parseFreemanMatrixText(raw);
    return p.ok ? computeFreemanTheta(p) : p;
  }, [raw]);

  return (
    <div data-testid="freeman-theta-ordinal-panel" className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Nominal groups (rows) x ordered levels (columns)</span>
        <textarea rows={4} aria-label="Nominal by ordinal count matrix" data-testid="fto-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="fto-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="fto-output">
            {String(result.nominalGroups)}x{String(result.ordinalLevels)} · theta={result.freemanTheta.toFixed(4)} · T_2={result.betweenGroupPairs.toFixed(0)}
          </div>
          {onCreateTable && <Button data-testid="fto-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
