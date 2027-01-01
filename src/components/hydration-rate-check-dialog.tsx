import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHydRate, computeHydTotal, parseStrictFinite } from "../lib/hydration-rate-check-calc";
type Tab = "hyd-rate" | "hyd-total";
// Batch 223 hub calculator: every input carries a visible label.
export function HydrationRateCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("hyd-rate");
  const [totalVolumeMl, setTotalVolumeMl] = useState("2400");
  const [durationHours, setDurationHours] = useState("12");
  const [rateMlPerHour, setRateMlPerHour] = useState("200");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(totalVolumeMl); const v1 = parseStrictFinite(durationHours); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeHydRate({ totalVolumeMl: v0, durationHours: v1 }); }, [totalVolumeMl, durationHours]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(rateMlPerHour); const v1 = parseStrictFinite(durationHours); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeHydTotal({ rateMlPerHour: v0, durationHours: v1 }); }, [rateMlPerHour, durationHours]);
  const active = tab === "hyd-rate" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Hydration Rate"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["hyd-rate", "Rate (mL/hour)"], ["hyd-total", "Total volume (mL)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`hyd-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "hyd-rate" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total volume (mL)<input data-testid="hyd-totalVolumeMl" aria-label="Total volume (mL)" value={totalVolumeMl} onChange={(e) => setTotalVolumeMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Duration (hours)<input data-testid="hyd-durationHours" aria-label="Duration (hours)" value={durationHours} onChange={(e) => setDurationHours(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "hyd-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Rate (mL/hour)<input data-testid="hyd-rateMlPerHour" aria-label="Rate (mL/hour)" value={rateMlPerHour} onChange={(e) => setRateMlPerHour(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Duration (hours)<input data-testid="hyd-durationHours" aria-label="Duration (hours)" value={durationHours} onChange={(e) => setDurationHours(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="hyd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hyd-output">{tab === "hyd-rate" && r0.ok && `Rate (mL/hour)=${String(Number(r0.rateMlPerHour.toPrecision(6)))}`} {tab === "hyd-total" && r1.ok && `Total volume (mL)=${String(Number(r1.totalVolumeMl.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="hyd-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
