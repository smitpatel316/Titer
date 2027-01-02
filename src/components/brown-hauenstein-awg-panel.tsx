import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBrownHauensteinAwg, parseBrownHauensteinRatingsText } from "../stats/column/brown-hauenstein-awg";

export function BrownHauensteinAwgPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [ratingsText, setRatingsText] = useState("4 4 5 4 3 4");
  const [scaleMin, setScaleMin] = useState("1");
  const [scaleMax, setScaleMax] = useState("5");

  const result = useMemo(() => {
    const parsed = parseBrownHauensteinRatingsText(ratingsText);
    if (!parsed.ok) return parsed;
    const tLo = scaleMin.trim();
    const tHi = scaleMax.trim();
    const lo = Number(tLo);
    const hi = Number(tHi);
    if (!tLo || !tHi || !Number.isFinite(lo) || !Number.isFinite(hi)) {
      return { ok: false as const, error: "Scale min and max must be finite numbers." };
    }
    return computeBrownHauensteinAwg({ ratings: parsed.ratings, scaleMin: lo, scaleMax: hi });
  }, [ratingsText, scaleMin, scaleMax]);

  return (
    <div data-testid="brown-hauenstein-awg-panel" className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Rater scores (space/comma separated, k &gt;= 2)</span>
        <input aria-label="Rater scores" data-testid="bhawg-ratings" value={ratingsText} onChange={(e) => setRatingsText(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Scale minimum (L)</span>
          <input aria-label="Scale minimum" data-testid="bhawg-min" value={scaleMin} onChange={(e) => setScaleMin(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Scale maximum (H)</span>
          <input aria-label="Scale maximum" data-testid="bhawg-max" value={scaleMax} onChange={(e) => setScaleMax(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
        </label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="bhawg-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bhawg-output">
            k={String(result.raterCount)} · a_WG={result.awg.toFixed(4)} · Mean={result.meanRating.toFixed(3)} · {result.interpretation}
          </div>
          {onCreateTable && <Button data-testid="bhawg-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
