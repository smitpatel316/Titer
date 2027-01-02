import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeIduDuration, computeIduTotal, parseStrictFinite } from "../lib/infusion-duration-check-calc";
type Tab = "idu-duration" | "idu-total";
// Batch 227 hub calculator: every input carries a visible label.
export function InfusionDurationCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("idu-duration");
  const [totalInfusionMl, setTotalInfusionMl] = useState("1000");
  const [infusionRateMlPerHour, setInfusionRateMlPerHour] = useState("125");
  const [infusionDurationHours, setInfusionDurationHours] = useState("8");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(totalInfusionMl); const v1 = parseStrictFinite(infusionRateMlPerHour); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeIduDuration({ totalInfusionMl: v0, infusionRateMlPerHour: v1 }); }, [totalInfusionMl, infusionRateMlPerHour]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(infusionDurationHours); const v1 = parseStrictFinite(infusionRateMlPerHour); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeIduTotal({ infusionDurationHours: v0, infusionRateMlPerHour: v1 }); }, [infusionDurationHours, infusionRateMlPerHour]);
  const active = tab === "idu-duration" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Infusion Duration"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["idu-duration", "Infusion duration (hours)"], ["idu-total", "Total infusion volume (mL)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`idu-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "idu-duration" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total infusion volume (mL)<input data-testid="idu-totalInfusionMl" aria-label="Total infusion volume (mL)" value={totalInfusionMl} onChange={(e) => setTotalInfusionMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Infusion rate (mL/hour)<input data-testid="idu-infusionRateMlPerHour" aria-label="Infusion rate (mL/hour)" value={infusionRateMlPerHour} onChange={(e) => setInfusionRateMlPerHour(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "idu-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Infusion duration (hours)<input data-testid="idu-infusionDurationHours" aria-label="Infusion duration (hours)" value={infusionDurationHours} onChange={(e) => setInfusionDurationHours(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Infusion rate (mL/hour)<input data-testid="idu-infusionRateMlPerHour" aria-label="Infusion rate (mL/hour)" value={infusionRateMlPerHour} onChange={(e) => setInfusionRateMlPerHour(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="idu-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="idu-output">{tab === "idu-duration" && r0.ok && `Infusion duration (hours)=${String(Number(r0.infusionDurationHours.toPrecision(6)))}`} {tab === "idu-total" && r1.ok && `Total infusion volume (mL)=${String(Number(r1.totalInfusionMl.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="idu-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
