import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHeidkeSkill, parseHeidkeSkillText } from "../stats/column/heidke-skill-index";
export function HeidkeSkillIndexPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("18 2 2 18");
  const result = useMemo(() => { const p = parseHeidkeSkillText(raw); return p.ok ? computeHeidkeSkill(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>2x2 counts: a(TP) b(FP) c(FN) d(TN)</span><input data-testid="hsi-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="hsi-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hsi-output">HSS={result.hss.toFixed(4)} · Acc={result.accuracy.toFixed(4)}</div>{onCreateTable && <Button data-testid="hsi-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
