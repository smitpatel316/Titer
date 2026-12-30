// Lepage Location-and-Scale Nonparametric Test Panel (Roadmap S2-282).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeLepageLocationScale,
  parseTwoGroupText,
} from "../stats/column/lepage-location-scale";

const DEFAULT_GROUPS = "1 2 3 4 5 6\n10 11 12 13 14 15";

export function LepageLocationScalePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_GROUPS);
  const result = useMemo(() => {
    const parsed = parseTwoGroupText(raw);
    return parsed.ok ? computeLepageLocationScale(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Two Groups (line 1 = Group X, line 2 = Group Y)</span>
        <textarea
          data-testid="lepage-input"
          rows={3}
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
        />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="lepage-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="lepage-output">
            D={result.lepageD.toFixed(3)} (Z_W={result.zWilcoxon.toFixed(2)}, Z_AB={result.zAnsari.toFixed(2)}) · p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="lepage-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
