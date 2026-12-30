// Royston H MVN Panel (Roadmap S2-341).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeRoystonMvnNormality,
  parseRoystonText,
} from "../stats/column/royston-mvn-normality";

const DEFAULT_ROY = "1.2 2.1\n1.5 2.4\n1.8 2.9\n2.1 3.0\n2.4 3.5\n1.9 2.7\n2.6 3.8\n1.4 2.0";

export function RoystonMvnNormalityPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_ROY);
  const result = useMemo(() => {
    const p = parseRoystonText(raw);
    return p.ok ? computeRoystonMvnNormality(p) : p;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Multivariate Rows (2–4 cols, ≥6 rows)</span>
        <textarea data-testid="roy-input" rows={4} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="roy-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="roy-output">
            H={result.hStat.toFixed(3)} · p={result.pValue.toFixed(3)}
          </div>
          {onCreateTable && <Button data-testid="roy-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
