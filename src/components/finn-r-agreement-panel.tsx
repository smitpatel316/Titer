import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFinnRAgreement, parseFinnMatrixText } from "../stats/column/finn-r-agreement";

const DEFAULT_FINN = [
  "4 4 5 4",
  "4 5 4 4",
  "4 4 4 5",
  "5 4 4 4",
  "4 4 4 4",
].join("\n");

export function FinnRAgreementPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState(DEFAULT_FINN);
  const [scalePoints, setScalePoints] = useState("5");

  const result = useMemo(() => {
    const p = parseFinnMatrixText(raw);
    if (!p.ok) return p;
    const t = scalePoints.trim();
    const a = Number(t);
    if (!t || !Number.isFinite(a)) return { ok: false as const, error: "Scale points (A) must be a finite integer >= 2." };
    return computeFinnRAgreement({ ratings: p.ratings, scalePoints: a });
  }, [raw, scalePoints]);

  return (
    <div data-testid="finn-r-agreement-panel" className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Target x rater numeric ratings (one target per line)</span>
        <textarea rows={5} aria-label="Target by rater numeric ratings" data-testid="finn-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Discrete scale points (A, integer &gt;= 2)</span>
        <input aria-label="Discrete scale points" data-testid="finn-scale" value={scalePoints} onChange={(e) => setScalePoints(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="finn-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="finn-output">
            N={String(result.targetCount)} · k={String(result.raterCount)} · r_F={result.finnR.toFixed(4)} · MS_w={result.msWithin.toFixed(4)} · ICC={result.iccOneWay === null ? "N/A" : result.iccOneWay.toFixed(4)}
          </div>
          {onCreateTable && <Button data-testid="finn-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
