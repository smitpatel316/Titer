import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDifPerDay, computeDifInterval, parseStrictFinite } from "../lib/dose-interval-frequency-check-calc";
type Tab = "dif-per-day" | "dif-interval";
// Batch 222 hub calculator: every input carries a visible label.
export function DoseIntervalFrequencyCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("dif-per-day");
  const [intervalHours, setIntervalhours] = useState("8");
  const [dosesPerDay, setDosesperday] = useState("3");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(intervalHours); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeDifPerDay({ intervalHours: v0 }); }, [intervalHours]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(dosesPerDay); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeDifInterval({ dosesPerDay: v0 }); }, [dosesPerDay]);
  const active = tab === "dif-per-day" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Dose Interval Frequency"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["dif-per-day", "Per day"], ["dif-interval", "Interval"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`dif-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "dif-per-day" && <><label className="flex flex-col gap-1 text-xs text-secondary">Interval (h)<input data-testid="dif-intervalHours" aria-label="Interval (h)" value={intervalHours} onChange={(e) => setIntervalhours(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "dif-interval" && <><label className="flex flex-col gap-1 text-xs text-secondary">Doses per day<input data-testid="dif-dosesPerDay" aria-label="Doses per day" value={dosesPerDay} onChange={(e) => setDosesperday(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="dif-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dif-output">{tab === "dif-per-day" && r0.ok && `Doses per day (exact)=${String(Number(r0.dosesPerDay.toPrecision(6)))}`} {tab === "dif-interval" && r1.ok && `Interval (h)=${String(Number(r1.intervalHours.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="dif-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
