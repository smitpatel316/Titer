import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeLindellRwgStar, parseLindellVarsText } from "../stats/column/lindell-rwg-star";

export function LindellRwgStarPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [varsText, setVarsText] = useState("0.42 0.55 0.39 0.48");
  const [scalePoints, setScalePoints] = useState("5");

  const result = useMemo(() => {
    const p = parseLindellVarsText(varsText);
    if (!p.ok) return p;
    const t = scalePoints.trim();
    const a = Number(t);
    if (!t || !Number.isFinite(a)) return { ok: false as const, error: "Scale points (A) must be a finite integer >= 2." };
    return computeLindellRwgStar({ itemVariances: p.itemVariances, scalePoints: a });
  }, [varsText, scalePoints]);

  return (
    <div data-testid="lindell-rwg-star-panel" className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Observed item variances (space/comma separated, J &gt;= 1)</span>
        <input aria-label="Observed item variances" data-testid="lrwg-vars" value={varsText} onChange={(e) => setVarsText(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Discrete scale points (A, integer &gt;= 2)</span>
        <input aria-label="Discrete scale points" data-testid="lrwg-scale" value={scalePoints} onChange={(e) => setScalePoints(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="lrwg-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="lrwg-output">
            J={String(result.itemCount)} · r*_WG(J)={result.rwgStar.toFixed(4)} · MinBound={result.rwgStarMinBound.toFixed(4)} · r_WG(J)={result.rwgJClassical.toFixed(4)}
          </div>
          {onCreateTable && <Button data-testid="lrwg-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
