import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSepPercent, computeSepInBed, parseStrictFinite } from "../lib/sleep-efficiency-percent-check-calc";
type Tab = "sep-percent" | "sep-in-bed";
// Batch 224 hub calculator: every input carries a visible label.
export function SleepEfficiencyPercentCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("sep-percent");
  const [minutesAsleep, setMinutesAsleep] = useState("420");
  const [minutesInBed, setMinutesInBed] = useState("480");
  const [percent, setPercent] = useState("87.5");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(minutesAsleep); const v1 = parseStrictFinite(minutesInBed); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeSepPercent({ minutesAsleep: v0, minutesInBed: v1 }); }, [minutesAsleep, minutesInBed]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(minutesAsleep); const v1 = parseStrictFinite(percent); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeSepInBed({ minutesAsleep: v0, percent: v1 }); }, [minutesAsleep, percent]);
  const active = tab === "sep-percent" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Sleep Efficiency Percent"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["sep-percent", "Sleep efficiency (%)"], ["sep-in-bed", "Time in bed (min)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`sep-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "sep-percent" && <><label className="flex flex-col gap-1 text-xs text-secondary">Minutes asleep<input data-testid="sep-minutesAsleep" aria-label="Minutes asleep" value={minutesAsleep} onChange={(e) => setMinutesAsleep(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Minutes in bed<input data-testid="sep-minutesInBed" aria-label="Minutes in bed" value={minutesInBed} onChange={(e) => setMinutesInBed(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "sep-in-bed" && <><label className="flex flex-col gap-1 text-xs text-secondary">Minutes asleep<input data-testid="sep-minutesAsleep" aria-label="Minutes asleep" value={minutesAsleep} onChange={(e) => setMinutesAsleep(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Sleep efficiency (%)<input data-testid="sep-percent" aria-label="Sleep efficiency (%)" value={percent} onChange={(e) => setPercent(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="sep-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sep-output">{tab === "sep-percent" && r0.ok && `Sleep efficiency (%)=${String(Number(r0.percent.toPrecision(6)))}`} {tab === "sep-in-bed" && r1.ok && `Time in bed (min)=${String(Number(r1.minutesInBed.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="sep-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
