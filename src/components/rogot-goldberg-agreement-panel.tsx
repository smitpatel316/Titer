import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRogotGoldberg, parseRogotGoldbergText } from "../stats/column/rogot-goldberg-agreement";
export function RogotGoldbergAgreementPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("18 2 2 18");
  const result = useMemo(() => { const p = parseRogotGoldbergText(raw); return p.ok ? computeRogotGoldberg(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>2x2 counts: a b c d</span><input aria-label="2x2 counts a b c d" data-testid="rga-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="rga-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rga-output">A1={result.rogotA1.toFixed(4)} · Ppos={result.pPos.toFixed(4)} · Pneg={result.pNeg.toFixed(4)}</div>{onCreateTable && <Button data-testid="rga-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
