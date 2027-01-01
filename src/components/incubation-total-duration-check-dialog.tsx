import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeItdTotal, computeItdPerCycle, parseStrictFinite } from "../lib/incubation-total-duration-check-calc";
type Tab = "itd-total" | "itd-per-cycle";
// Batch 224 hub calculator: every input carries a visible label.
export function IncubationTotalDurationCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("itd-total");
  const [cycleCount, setCycleCount] = useState("30");
  const [minutesPerCycle, setMinutesPerCycle] = useState("2");
  const [totalMinutes, setTotalMinutes] = useState("60");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(cycleCount); const v1 = parseStrictFinite(minutesPerCycle); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeItdTotal({ cycleCount: v0, minutesPerCycle: v1 }); }, [cycleCount, minutesPerCycle]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(totalMinutes); const v1 = parseStrictFinite(cycleCount); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeItdPerCycle({ totalMinutes: v0, cycleCount: v1 }); }, [totalMinutes, cycleCount]);
  const active = tab === "itd-total" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Incubation Total Duration"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["itd-total", "Total duration (min)"], ["itd-per-cycle", "Minutes per cycle"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`itd-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "itd-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Cycle count<input data-testid="itd-cycleCount" aria-label="Cycle count" value={cycleCount} onChange={(e) => setCycleCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Minutes per cycle<input data-testid="itd-minutesPerCycle" aria-label="Minutes per cycle" value={minutesPerCycle} onChange={(e) => setMinutesPerCycle(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "itd-per-cycle" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total duration (min)<input data-testid="itd-totalMinutes" aria-label="Total duration (min)" value={totalMinutes} onChange={(e) => setTotalMinutes(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Cycle count<input data-testid="itd-cycleCount" aria-label="Cycle count" value={cycleCount} onChange={(e) => setCycleCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="itd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="itd-output">{tab === "itd-total" && r0.ok && `Total duration (min)=${String(Number(r0.totalMinutes.toPrecision(6)))}`} {tab === "itd-per-cycle" && r1.ok && `Minutes per cycle=${String(Number(r1.minutesPerCycle.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="itd-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
