import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeClsiEp33DriftVerify, parseDriftSeriesText } from "../stats/column/clsi-ep33-drift-verify";

export function ClsiEp33DriftVerifyPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("100 100.5 101 101.2 101.8 102");
  const result = useMemo(() => { const p = parseDriftSeriesText(raw); return p.ok ? computeClsiEp33DriftVerify(p) : p; }, [raw]);
  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Ordered Measurements (≥4 values)</span><textarea data-testid="ep33-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
      {!result.ok ? <div role="alert" data-testid="ep33-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (
        <><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep33-output">Drift={result.driftPct.toFixed(2)}% · {result.verdict}</div>{onCreateTable && <Button data-testid="ep33-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>
      )}
    </div>
  );
}
