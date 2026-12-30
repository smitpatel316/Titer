import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeYuleY, parseYuleYText } from "../stats/column/yule-y-colligation";
export function YuleYColligationPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("9 1 1 9");
  const result = useMemo(() => { const p = parseYuleYText(raw); return p.ok ? computeYuleY(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>2x2 counts: a b c d</span><input data-testid="yyc-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="yyc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="yyc-output">Y={result.yuleY.toFixed(4)}{result.oddsRatio !== null ? ` · OR=${result.oddsRatio.toFixed(2)}` : ""}</div>{onCreateTable && <Button data-testid="yyc-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
