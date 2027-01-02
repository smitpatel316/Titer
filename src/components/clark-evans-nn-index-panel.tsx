import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeClarkEvans, parseStrictFinite } from "../stats/column/clark-evans-nn-index";

export function ClarkEvansNnIndexPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [rObs, setRObs] = useState("4.2");
  const [nPts, setNPts] = useState("64");
  const [area, setArea] = useState("10000");
  const [perim, setPerim] = useState("400");

  const res = useMemo(() => {
    const r = parseStrictFinite(rObs);
    const n = parseStrictFinite(nPts);
    const a = parseStrictFinite(area);
    const p = parseStrictFinite(perim);
    if (r === null || n === null || a === null || p === null) {
      return { ok: false as const, error: "All spatial nearest-neighbor inputs must be finite numbers." };
    }
    return computeClarkEvans({ meanObservedDist: r, pointCount: n, studyArea: a, perimeter: p });
  }, [rObs, nPts, area, perim]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary"><span>Mean observed NN distance (r_O)</span><input aria-label="Mean observed NN distance" value={rObs} onChange={(e) => setRObs(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>Point count (n)</span><input aria-label="Point count" value={nPts} onChange={(e) => setNPts(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>Study window area (A)</span><input aria-label="Study window area" value={area} onChange={(e) => setArea(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>Window perimeter P (0 = uncorrected)</span><input aria-label="Window perimeter" value={perim} onChange={(e) => setPerim(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
      </div>
      {!res.ok ? (
        <div role="alert" data-testid="ce-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {res.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ce-output">
            R={res.clarkEvansR.toFixed(4)} · z={res.zScore.toFixed(2)} · p={res.twoSidedP < 1e-4 ? res.twoSidedP.toExponential(2) : res.twoSidedP.toFixed(4)} · {res.pattern}
          </div>
          {onCreateTable && (
            <Button data-testid="ce-insert-btn" onClick={() => onCreateTable(res.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
