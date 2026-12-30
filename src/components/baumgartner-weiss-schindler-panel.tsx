// Baumgartner-Weiss-Schindler (BWS) Two-Sample EDF Rank Test Panel (Roadmap S2-298).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeBaumgartnerWeissSchindler,
  parseBwsGroupsText,
} from "../stats/column/baumgartner-weiss-schindler";

const DEFAULT_BWS = "1.2 1.8 2.1 2.4 2.9 3.1\n3.5 4.0 4.4 4.9 5.2 5.8";

export function BaumgartnerWeissSchindlerPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_BWS);
  const result = useMemo(() => {
    const parsed = parseBwsGroupsText(raw);
    return parsed.ok ? computeBaumgartnerWeissSchindler(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Two Groups (line 1 = Group X, line 2 = Group Y; ≥ 4 each)</span>
        <textarea data-testid="bws-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="bws-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bws-output">
            B={result.bStat.toFixed(3)} · p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="bws-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
