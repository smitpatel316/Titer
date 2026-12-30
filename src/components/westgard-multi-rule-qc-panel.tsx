// Westgard Multi-Rule QC Evaluator Panel (Roadmap S2-332).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeWestgardMultiRuleQc,
  parseWestgardZScoresText,
} from "../stats/column/westgard-multi-rule-qc";

const DEFAULT_WG = "0.2 -0.5 1.1 2.3 2.5 -0.1";

export function WestgardMultiRuleQcPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_WG);
  const result = useMemo(() => {
    const parsed = parseWestgardZScoresText(raw);
    return parsed.ok ? computeWestgardMultiRuleQc(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Ordered QC z-scores (≥2 values)</span>
        <textarea data-testid="wg-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="wg-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="wg-output">
            {result.rejected ? `REJECT: ${result.triggeredRules.join(",")}` : "IN CONTROL"}
          </div>
          {onCreateTable && (
            <Button data-testid="wg-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
