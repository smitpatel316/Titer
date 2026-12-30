// Rousseeuw-Croux Sn & Qn Scale Panel (Roadmap S2-313).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeSnQnRousseeuwScale,
  parseRousseeuwSeriesText,
} from "../stats/column/sn-qn-rousseeuw-scale";

const DEFAULT_ROUS = "10 11 10.5 9.8 10.2 10.1 10.4 9.9 100";

export function SnQnRousseeuwScalePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_ROUS);
  const result = useMemo(() => {
    const parsed = parseRousseeuwSeriesText(raw);
    return parsed.ok ? computeSnQnRousseeuwScale(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Numeric Sample (4–2,000 finite values)</span>
        <textarea data-testid="sq-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="sq-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sq-output">
            Sn={result.sn.toFixed(3)} · Qn={result.qn.toFixed(3)} · SD={result.sd.toFixed(2)}
          </div>
          {onCreateTable && (
            <Button data-testid="sq-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
