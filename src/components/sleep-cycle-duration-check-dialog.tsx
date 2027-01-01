import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeScyDuration, computeScyCycle, parseStrictFinite } from "../lib/sleep-cycle-duration-check-calc";
type Tab = "scy-duration" | "scy-cycle";
// Batch 223 hub calculator: every input carries a visible label.
export function SleepCycleDurationCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("scy-duration");
  const [cycleCount, setCycleCount] = useState("5");
  const [cycleMinutes, setCycleMinutes] = useState("90");
  const [durationHours, setDurationHours] = useState("7.5");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(cycleCount); const v1 = parseStrictFinite(cycleMinutes); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeScyDuration({ cycleCount: v0, cycleMinutes: v1 }); }, [cycleCount, cycleMinutes]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(durationHours); const v1 = parseStrictFinite(cycleCount); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeScyCycle({ durationHours: v0, cycleCount: v1 }); }, [durationHours, cycleCount]);
  const active = tab === "scy-duration" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Sleep Cycle Duration"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["scy-duration", "Duration (hours)"], ["scy-cycle", "Cycle length (minutes)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`scy-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "scy-duration" && <><label className="flex flex-col gap-1 text-xs text-secondary">Cycle count<input data-testid="scy-cycleCount" aria-label="Cycle count" value={cycleCount} onChange={(e) => setCycleCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Cycle length (minutes)<input data-testid="scy-cycleMinutes" aria-label="Cycle length (minutes)" value={cycleMinutes} onChange={(e) => setCycleMinutes(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "scy-cycle" && <><label className="flex flex-col gap-1 text-xs text-secondary">Duration (hours)<input data-testid="scy-durationHours" aria-label="Duration (hours)" value={durationHours} onChange={(e) => setDurationHours(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Cycle count<input data-testid="scy-cycleCount" aria-label="Cycle count" value={cycleCount} onChange={(e) => setCycleCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="scy-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="scy-output">{tab === "scy-duration" && r0.ok && `Duration (hours)=${String(Number(r0.durationHours.toPrecision(6)))}`} {tab === "scy-cycle" && r1.ok && `Cycle length (minutes)=${String(Number(r1.cycleMinutes.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="scy-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
