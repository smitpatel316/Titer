import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGoodTuringCoverage, parseGoodTuringCountsText } from "../stats/column/good-turing-coverage";
export function GoodTuringCoveragePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("1 1 2 5 11 30 50");
  const result = useMemo(() => { const p = parseGoodTuringCountsText(raw); return p.ok ? computeGoodTuringCoverage(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Species / Feature Integer Counts (&gt;=2 bins)</span><textarea data-testid="gt-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="gt-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gt-output">Cov={result.coveragePct.toFixed(1)}% · Unseen={result.unseenMass.toFixed(3)}</div>{onCreateTable && <Button data-testid="gt-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
