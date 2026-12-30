// CLSI EP10-A3 Preliminary Evaluation Panel (Roadmap S2-304).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp10PrelimEval,
  parseEp10RunsText,
} from "../stats/column/clsi-ep10-prelim-eval";

const DEFAULT_EP10 = "50.1 100.2 10.1 50.0 49.9 10.0 9.9 100.1 99.8 50.2\n50.0 99.9 10.2 50.1 50.2 9.8 10.0 100.0 100.3 49.8";

export function ClsiEp10PrelimEvalPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_EP10);
  const [lowStr, setLowStr] = useState("10");
  const [midStr, setMidStr] = useState("50");
  const [highStr, setHighStr] = useState("100");

  const result = useMemo(() => {
    const parsed = parseEp10RunsText(raw);
    if (!parsed.ok) return parsed;
    const lo = lowStr.trim() ? Number(lowStr.trim()) : NaN;
    const md = midStr.trim() ? Number(midStr.trim()) : NaN;
    const hi = highStr.trim() ? Number(highStr.trim()) : NaN;
    if (![lo, md, hi].every(Number.isFinite)) {
      return { ok: false as const, error: "Targets must be finite numbers." };
    }
    return computeClsiEp10PrelimEval({ runs: parsed.runs, lowTarget: lo, midTarget: md, highTarget: hi });
  }, [raw, lowStr, midStr, highStr]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-3 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Low Target</span>
          <input data-testid="ep10-low" value={lowStr} onChange={(e) => setLowStr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Mid Target</span>
          <input value={midStr} onChange={(e) => setMidStr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>High Target</span>
          <input value={highStr} onChange={(e) => setHighStr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Runs (10 values/row: M-H-L-M-M-L-L-H-H-M)</span>
        <textarea data-testid="ep10-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="ep10-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep10-output">
            Carry={result.carryoverLow.toFixed(2)} · sr={result.repeatabilitySd.toFixed(3)}
          </div>
          {onCreateTable && (
            <Button data-testid="ep10-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
