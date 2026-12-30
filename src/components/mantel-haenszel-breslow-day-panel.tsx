// Breslow-Day-Tarone Odds Ratio Homogeneity Panel (Roadmap S2-277).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeMantelHaenszelBreslowDay,
  parseStrata2x2Text,
} from "../stats/contingency/mantel-haenszel-breslow-day";

const DEFAULT_STRATA = "Center1 12 8 6 14\nCenter2 18 12 9 21\nCenter3 10 15 12 5";

export function MantelHaenszelBreslowDayPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_STRATA);
  const result = useMemo(() => {
    const parsed = parseStrata2x2Text(raw);
    return parsed.ok ? computeMantelHaenszelBreslowDay({ strata: parsed.strata }) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>2×2 Strata (one per line: optional label, a, b, c, d)</span>
        <textarea
          data-testid="bd-input"
          rows={4}
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
        />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="bd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bd-output">
            OR_MH={result.orMh.toFixed(3)} · BD χ²={result.bdChi2.toFixed(3)} · Tarone χ²={result.taroneChi2.toFixed(3)} (df={result.df}, p={result.taronePValue.toFixed(4)})
          </div>
          {onCreateTable && (
            <Button data-testid="bd-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
