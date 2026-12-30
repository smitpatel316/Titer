// Hartley's F_max Variance Homogeneity Panel (Roadmap S2-309).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeHartleyFmaxVariance,
  parseHartleyGroupsText,
} from "../stats/column/hartley-fmax-variance";

const DEFAULT_HARTLEY = "10 11 10 9\n12 11 13 12\n2 10 18 26";

export function HartleyFmaxVariancePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_HARTLEY);
  const result = useMemo(() => {
    const parsed = parseHartleyGroupsText(raw);
    return parsed.ok ? computeHartleyFmaxVariance(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Groups (one line per group; ≥ 3 values each)</span>
        <textarea data-testid="hf-input" rows={4} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="hf-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hf-output">
            Fmax={result.fMax.toFixed(1)} · p≤{result.pValueUpper.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="hf-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
