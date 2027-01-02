import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeJamesDemareeRwg, parseJamesDemareeVarsText } from "../stats/column/james-demaree-rwg";

export function JamesDemareeRwgPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [varsText, setVarsText] = useState("0.45 0.52 0.38 0.41");
  const [scalePoints, setScalePoints] = useState("5");

  const result = useMemo(() => {
    const parsed = parseJamesDemareeVarsText(varsText);
    if (!parsed.ok) return parsed;
    const trimmed = scalePoints.trim();
    const a = Number(trimmed);
    if (!trimmed || !Number.isFinite(a)) return { ok: false as const, error: "Scale points (A) must be a finite integer >= 2." };
    return computeJamesDemareeRwg({ itemVariances: parsed.itemVariances, scalePoints: a });
  }, [varsText, scalePoints]);

  return (
    <div data-testid="james-demaree-rwg-panel" className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Observed item variances (space/comma separated, J &gt;= 1)</span>
        <input aria-label="Observed item variances" data-testid="jrwg-vars" value={varsText} onChange={(e) => setVarsText(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Discrete scale points (A, integer &gt;= 2)</span>
        <input aria-label="Discrete scale points" data-testid="jrwg-scale" value={scalePoints} onChange={(e) => setScalePoints(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="jrwg-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="jrwg-output">
            J={String(result.itemCount)} · A={String(result.scalePoints)} · r_WG={result.rwgTruncated.toFixed(4)} · r_WG(J)={result.rwgJ.toFixed(4)} · {result.agreementBand}
          </div>
          {onCreateTable && <Button data-testid="jrwg-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
