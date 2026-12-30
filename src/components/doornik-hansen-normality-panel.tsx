// Doornik-Hansen (2008) Omnibus Normality Panel (Roadmap S2-323).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeDoornikHansenNormality,
  parseDoornikSeriesText,
} from "../stats/column/doornik-hansen-normality";

const DEFAULT_DH = "1 1 1 1 2 2 3 10 25 50";

export function DoornikHansenNormalityPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_DH);
  const result = useMemo(() => {
    const parsed = parseDoornikSeriesText(raw);
    return parsed.ok ? computeDoornikHansenNormality(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Numeric Sample (≥8 finite values)</span>
        <textarea data-testid="dh-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="dh-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dh-output">
            E={result.statisticE.toFixed(2)} · p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="dh-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
