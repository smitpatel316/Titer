import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeStmTotal, computeStmNights, parseStrictFinite } from "../lib/sleep-total-minutes-check-calc";
type Tab = "stm-total" | "stm-nights";
// Batch 227 hub calculator: every input carries a visible label.
export function SleepTotalMinutesCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("stm-total");
  const [nightCount, setNightCount] = useState("7");
  const [minutesPerNight, setMinutesPerNight] = useState("480");
  const [totalSleepMinutes, setTotalSleepMinutes] = useState("3360");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(nightCount); const v1 = parseStrictFinite(minutesPerNight); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeStmTotal({ nightCount: v0, minutesPerNight: v1 }); }, [nightCount, minutesPerNight]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(totalSleepMinutes); const v1 = parseStrictFinite(minutesPerNight); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeStmNights({ totalSleepMinutes: v0, minutesPerNight: v1 }); }, [totalSleepMinutes, minutesPerNight]);
  const active = tab === "stm-total" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Sleep Total Minutes"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["stm-total", "Total sleep minutes"], ["stm-nights", "Night count"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`stm-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "stm-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Night count<input data-testid="stm-nightCount" aria-label="Night count" value={nightCount} onChange={(e) => setNightCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Minutes per night<input data-testid="stm-minutesPerNight" aria-label="Minutes per night" value={minutesPerNight} onChange={(e) => setMinutesPerNight(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "stm-nights" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total sleep minutes<input data-testid="stm-totalSleepMinutes" aria-label="Total sleep minutes" value={totalSleepMinutes} onChange={(e) => setTotalSleepMinutes(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Minutes per night<input data-testid="stm-minutesPerNight" aria-label="Minutes per night" value={minutesPerNight} onChange={(e) => setMinutesPerNight(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="stm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="stm-output">{tab === "stm-total" && r0.ok && `Total sleep minutes=${String(Number(r0.totalSleepMinutes.toPrecision(6)))}`} {tab === "stm-nights" && r1.ok && `Night count=${String(r1.nightCount)}`} </div>{onCreateTable && <Button data-testid="stm-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
