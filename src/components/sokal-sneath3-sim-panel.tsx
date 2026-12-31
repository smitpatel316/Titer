import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSokalSneath3, parseSokalSneath3Text } from "../stats/column/sokal-sneath3-sim";
export function SokalSneath3SimPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("16 2 2 16");
  const result = useMemo(() => { const p = parseSokalSneath3Text(raw); return p.ok ? computeSokalSneath3(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>2x2 counts: a b c d</span><input data-testid="ss3-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="ss3-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ss3-output">SS3={result.ss3Ratio === null ? ">1.79e308" : result.ss3Ratio.toFixed(4)}{result.log2MatchRatio !== null ? ` · log2=${result.log2MatchRatio.toFixed(3)}` : ""}</div>{onCreateTable && <Button data-testid="ss3-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
