// CLSI EP25 Reagent Stability Panel (Roadmap S2-283).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp25ReagentStability,
  parseStabilityPairsText,
} from "../stats/xy/clsi-ep25-reagent-stability";

const DEFAULT_STAB = "0 100\n3 99.5\n6 99.1\n9 98.4\n12 97.9";

export function ClsiEp25ReagentStabilityPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_STAB);
  const [limitStr, setLimitStr] = useState("5");
  const [tTargetStr, setTTargetStr] = useState("12");

  const result = useMemo(() => {
    const parsed = parseStabilityPairsText(raw);
    if (!parsed.ok) return parsed;
    const lim = limitStr.trim() ? Number(limitStr.trim()) : NaN;
    const tt = tTargetStr.trim() ? Number(tTargetStr.trim()) : NaN;
    if (!Number.isFinite(lim) || !Number.isFinite(tt)) {
      return { ok: false as const, error: "Drift limit and target time must be finite numbers." };
    }
    return computeClsiEp25ReagentStability({ points: parsed.points, driftLimit: lim, tTarget: tt });
  }, [raw, limitStr, tTargetStr]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Allowable Drift Limit</span>
          <input data-testid="ep25-limit" value={limitStr} onChange={(e) => setLimitStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Target Time</span>
          <input value={tTargetStr} onChange={(e) => setTTargetStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Stability Points (one per line: time, response)</span>
        <textarea data-testid="ep25-input" rows={5} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="ep25-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep25-output">
            Slope={result.slope.toFixed(3)} · Drift={result.predictedDrift.toFixed(2)} · {result.withinLimit ? "PASS" : "FAIL"}
          </div>
          {onCreateTable && (
            <Button data-testid="ep25-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
