// Tukey Trimean, Midhinge & Gastwirth Resistant Summary Panel (Roadmap S2-315).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeTukeyTrimeanMidhinge,
  parseTukeySeriesText,
} from "../stats/column/tukey-trimean-midhinge";

const DEFAULT_TUKEY = "10 12 14 16 18 20 22 24 100";

export function TukeyTrimeanMidhingePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_TUKEY);
  const result = useMemo(() => {
    const parsed = parseTukeySeriesText(raw);
    return parsed.ok ? computeTukeyTrimeanMidhinge(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Numeric Sample (≥ 4 finite values)</span>
        <textarea data-testid="tk-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="tk-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tk-output">
            Trimean={result.trimean.toFixed(1)} · Out={result.innerOutliers + result.outerOutliers}
          </div>
          {onCreateTable && (
            <Button data-testid="tk-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
