// Bowman–Shenton Normality Panel (Roadmap S2-337).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeBowmanShentonNormality,
  parseBowmanShentonText,
} from "../stats/column/bowman-shenton-normality";

const DEFAULT_BS = "1.2 1.8 2.1 2.0 2.3 1.9 2.2 2.4 1.7 2.5";

export function BowmanShentonNormalityPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_BS);
  const result = useMemo(() => {
    const p = parseBowmanShentonText(raw);
    return p.ok ? computeBowmanShentonNormality(p) : p;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Observations (≥8 finite values)</span>
        <textarea data-testid="bs-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="bs-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bs-output">
            X²={result.statistic.toFixed(2)} · p={result.pValue.toFixed(3)}
          </div>
          {onCreateTable && (
            <Button data-testid="bs-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
