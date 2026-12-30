// Lilliefors (1967) Normality Test Panel (Roadmap S2-327).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeLillieforsKsNormal,
  parseLillieforsSeriesText,
} from "../stats/column/lilliefors-ks-normal";

const DEFAULT_LILLIE = "1 1 1 2 2 2 3 10 40 100";

export function LillieforsKsNormalPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_LILLIE);
  const result = useMemo(() => {
    const parsed = parseLillieforsSeriesText(raw);
    return parsed.ok ? computeLillieforsKsNormal(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Numeric Sample (≥5 finite values)</span>
        <textarea data-testid="lil-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="lil-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="lil-output">
            D={result.dStat.toFixed(3)} · p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="lil-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
