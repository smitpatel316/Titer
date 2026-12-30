// Blomqvist Medial Correlation Beta Panel (Roadmap S2-322).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeBlomqvistBetaMedial,
  parseBlomqvistPairsText,
} from "../stats/column/blomqvist-beta-medial";

const DEFAULT_BLOMQVIST = "1 2\n2 3\n3 4\n4 5\n5 6\n6 7\n7 8\n8 9";

export function BlomqvistBetaMedialPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_BLOMQVIST);
  const result = useMemo(() => {
    const parsed = parseBlomqvistPairsText(raw);
    return parsed.ok ? computeBlomqvistBetaMedial(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Paired rows: x y (≥6 pairs)</span>
        <textarea data-testid="blm-input" rows={5} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="blm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="blm-output">
            β={result.beta.toFixed(2)} · z={result.zScore.toFixed(2)} · p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="blm-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
