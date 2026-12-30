// Terry–Hoeffding Normal Scores Panel (Roadmap S2-335).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeTerryHoeffdingScores,
  parseTwoSampleNormalScoresText,
} from "../stats/column/terry-hoeffding-scores";

const DEFAULT_TH = "10.2 11.4 12.1 13.0 13.8\n7.5 8.1 8.9 9.2 9.8";

export function TerryHoeffdingScoresPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_TH);
  const result = useMemo(() => {
    const parsed = parseTwoSampleNormalScoresText(raw);
    return parsed.ok ? computeTerryHoeffdingScores(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Two Groups (line 1: A, line 2: B; ≥3 finite values each)</span>
        <textarea
          data-testid="th-input"
          rows={3}
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
        />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="th-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="th-output">
            z={result.zStat.toFixed(2)} · p={result.pValue.toExponential(2)}
          </div>
          {onCreateTable && (
            <Button data-testid="th-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
