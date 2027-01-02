import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTuckerCongruence, parseTuckerPairsText } from "../stats/column/tucker-congruence-phi";

const DEFAULT_PAIRS = "0.82, 0.79\n0.75, 0.72\n0.68, 0.70\n0.15, 0.12\n-0.10, -0.08\n0.61, 0.65";

export function TuckerCongruencePhiPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [pairsText, setPairsText] = useState(DEFAULT_PAIRS);

  const res = useMemo(() => {
    const parsed = parseTuckerPairsText(pairsText);
    if (!parsed.ok) return parsed;
    return computeTuckerCongruence({ x: parsed.x, y: parsed.y });
  }, [pairsText]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Factor loading pairs (x, y per line)</span>
        <textarea
          aria-label="Factor loading pairs"
          rows={6}
          value={pairsText}
          onChange={(e) => setPairsText(e.target.value)}
          className="rounded border border-separator bg-control p-2 font-mono text-primary"
        />
      </label>
      {!res.ok ? (
        <div role="alert" data-testid="tucker-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {res.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tucker-output">
            n={String(res.n)} · phi={res.phi.toFixed(4)} · |phi|={res.absPhi.toFixed(4)} · angle={res.angleDeg.toFixed(2)}° · {res.band}
          </div>
          {onCreateTable && (
            <Button data-testid="tucker-insert-btn" onClick={() => onCreateTable(res.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
