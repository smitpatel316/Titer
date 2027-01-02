import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMinkowskiLp, parseMinkowskiPairsText } from "../stats/column/minkowski-lp-dist";

const DEFAULT_PAIRS = [
  "1.0 4.0",
  "2.5 6.5",
  "8.0 3.0",
  "0.0 2.0",
].join("\n");

export function MinkowskiLpDistPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState(DEFAULT_PAIRS);
  const [pText, setPText] = useState("3");

  const result = useMemo(() => {
    const parsed = parseMinkowskiPairsText(raw);
    if (!parsed.ok) return parsed;
    const t = pText.trim();
    const p = Number(t);
    if (!t || !Number.isFinite(p)) return { ok: false as const, error: "Order p must be a finite number in [1, 100]." };
    return computeMinkowskiLp({ ...parsed, p });
  }, [raw, pText]);

  return (
    <div data-testid="minkowski-lp-dist-panel" className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Paired coordinates (one dimension per line): x y</span>
        <textarea rows={4} aria-label="Paired vector coordinates" data-testid="mlp-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Minkowski order (p &gt;= 1)</span>
        <input aria-label="Minkowski order p" data-testid="mlp-p" value={pText} onChange={(e) => setPText(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="mlp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mlp-output">
            d={String(result.dimensions)} · L_p={result.minkowskiDist === null ? "undefined (overflow)" : result.minkowskiDist.toFixed(4)} · L_1={result.manhattanL1 === null ? "undefined (overflow)" : result.manhattanL1.toFixed(4)} · L_2={result.euclideanL2 === null ? "undefined (overflow)" : result.euclideanL2.toFixed(4)} · L_inf={result.chebyshevLinf === null ? "undefined (overflow)" : result.chebyshevLinf.toFixed(4)}
          </div>
          {onCreateTable && <Button data-testid="mlp-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
