// Wilcoxon-Pratt Signed-Rank Panel (Roadmap S2-307).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeWilcoxonPrattZero,
  parsePrattPairsText,
} from "../stats/column/wilcoxon-pratt-zero";

const DEFAULT_PRATT = "10 10\n12 10\n15 10\n11 10\n14 10\n10 10\n13 10";

export function WilcoxonPrattZeroPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_PRATT);
  const result = useMemo(() => {
    const parsed = parsePrattPairsText(raw);
    return parsed.ok ? computeWilcoxonPrattZero(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Paired Data (≥ 5 rows: x y; zeros kept in ranking)</span>
        <textarea data-testid="wp-input" rows={5} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="wp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="wp-output">
            T+={result.tPlus.toFixed(1)} · n0={result.nZeros} · p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="wp-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
