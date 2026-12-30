// Gehan–Breslow Generalized Wilcoxon Panel (Roadmap S2-343).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeGehanBreslowWilcoxon,
  parseGehanBreslowText,
} from "../stats/column/gehan-breslow-wilcoxon";

const DEFAULT_GB = "2 1 0\n4 1 0\n5 1 0\n6 0 0\n8 1 1\n10 1 1\n12 0 1\n14 1 1";

export function GehanBreslowWilcoxonPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_GB);
  const result = useMemo(() => {
    const p = parseGehanBreslowText(raw);
    return p.ok ? computeGehanBreslowWilcoxon(p) : p;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Survival Rows (time status group; ≥4 rows)</span>
        <textarea data-testid="gb-input" rows={4} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="gb-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gb-output">
            χ²={result.chi2.toFixed(2)} · p={result.pValue.toFixed(3)}
          </div>
          {onCreateTable && <Button data-testid="gb-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
