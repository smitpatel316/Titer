// Klotz (1962) Two-Sample Normal-Scores Scale Panel (Roadmap S2-317).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeKlotzNormalScoresScale,
  parseKlotzTwoSampleText,
} from "../stats/column/klotz-normal-scores-scale";

const DEFAULT_KLOTZ = "9.8 10.0 10.1 9.9 10.2 10.0\n2.0 18.0 4.0 16.0 1.0 19.0";

export function KlotzNormalScoresScalePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_KLOTZ);
  const result = useMemo(() => {
    const parsed = parseKlotzTwoSampleText(raw);
    return parsed.ok ? computeKlotzNormalScoresScale(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>2 lines: Group X values / Group Y values (≥4 each)</span>
        <textarea data-testid="klz-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="klz-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="klz-output">
            K={result.kStat.toFixed(2)} · z={result.zScore.toFixed(2)} · p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="klz-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
