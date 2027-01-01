import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCdoCumulative, computeCdoCycles, parseStrictFinite } from "../lib/cumulative-dose-check-calc";
type Tab = "cdo-cumulative" | "cdo-cycles";
// Batch 225 hub calculator: every input carries a visible label.
export function CumulativeDoseCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("cdo-cumulative");
  const [dosePerCycleMg, setDosePerCycleMg] = useState("75");
  const [cycleCount, setCycleCount] = useState("6");
  const [cumulativeDoseMg, setCumulativeDoseMg] = useState("450");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(dosePerCycleMg); const v1 = parseStrictFinite(cycleCount); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCdoCumulative({ dosePerCycleMg: v0, cycleCount: v1 }); }, [dosePerCycleMg, cycleCount]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(cumulativeDoseMg); const v1 = parseStrictFinite(dosePerCycleMg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCdoCycles({ cumulativeDoseMg: v0, dosePerCycleMg: v1 }); }, [cumulativeDoseMg, dosePerCycleMg]);
  const active = tab === "cdo-cumulative" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Cumulative Dose"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["cdo-cumulative", "Cumulative dose (mg)"], ["cdo-cycles", "Cycle count"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`cdo-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "cdo-cumulative" && <><label className="flex flex-col gap-1 text-xs text-secondary">Dose per cycle (mg)<input data-testid="cdo-dosePerCycleMg" aria-label="Dose per cycle (mg)" value={dosePerCycleMg} onChange={(e) => setDosePerCycleMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Cycle count<input data-testid="cdo-cycleCount" aria-label="Cycle count" value={cycleCount} onChange={(e) => setCycleCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "cdo-cycles" && <><label className="flex flex-col gap-1 text-xs text-secondary">Cumulative dose (mg)<input data-testid="cdo-cumulativeDoseMg" aria-label="Cumulative dose (mg)" value={cumulativeDoseMg} onChange={(e) => setCumulativeDoseMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Dose per cycle (mg)<input data-testid="cdo-dosePerCycleMg" aria-label="Dose per cycle (mg)" value={dosePerCycleMg} onChange={(e) => setDosePerCycleMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="cdo-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cdo-output">{tab === "cdo-cumulative" && r0.ok && `Cumulative dose (mg)=${String(Number(r0.cumulativeDoseMg.toPrecision(6)))}`} {tab === "cdo-cycles" && r1.ok && `Cycle count=${String(Number(r1.cycleCount.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="cdo-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
