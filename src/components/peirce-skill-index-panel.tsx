import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePeirceSkill, parsePeirceSkillText } from "../stats/column/peirce-skill-index";
export function PeirceSkillIndexPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("18 2 2 18");
  const result = useMemo(() => { const p = parsePeirceSkillText(raw); return p.ok ? computePeirceSkill(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>2x2 counts: a(TP) b(FP) c(FN) d(TN)</span><input data-testid="psi-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="psi-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="psi-output">PSS={result.pss.toFixed(4)} · HR={result.hitRate.toFixed(3)} · FAR={result.falseAlarmRate.toFixed(3)}</div>{onCreateTable && <Button data-testid="psi-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
