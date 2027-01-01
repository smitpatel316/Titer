import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGrdDistance, computeGrdRate, parseStrictFinite } from "../lib/gel-run-distance-check-calc";
type Tab = "grd-distance" | "grd-rate";
// Batch 224 hub calculator: every input carries a visible label.
export function GelRunDistanceCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("grd-distance");
  const [rateMmPerMinute, setRateMmPerMinute] = useState("2.5");
  const [durationMinutes, setDurationMinutes] = useState("40");
  const [distanceMm, setDistanceMm] = useState("100");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(rateMmPerMinute); const v1 = parseStrictFinite(durationMinutes); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeGrdDistance({ rateMmPerMinute: v0, durationMinutes: v1 }); }, [rateMmPerMinute, durationMinutes]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(distanceMm); const v1 = parseStrictFinite(durationMinutes); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeGrdRate({ distanceMm: v0, durationMinutes: v1 }); }, [distanceMm, durationMinutes]);
  const active = tab === "grd-distance" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Gel Run Distance"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["grd-distance", "Distance (mm)"], ["grd-rate", "Rate (mm/min)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`grd-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "grd-distance" && <><label className="flex flex-col gap-1 text-xs text-secondary">Rate (mm/min)<input data-testid="grd-rateMmPerMinute" aria-label="Rate (mm/min)" value={rateMmPerMinute} onChange={(e) => setRateMmPerMinute(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Duration (min)<input data-testid="grd-durationMinutes" aria-label="Duration (min)" value={durationMinutes} onChange={(e) => setDurationMinutes(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "grd-rate" && <><label className="flex flex-col gap-1 text-xs text-secondary">Distance (mm)<input data-testid="grd-distanceMm" aria-label="Distance (mm)" value={distanceMm} onChange={(e) => setDistanceMm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Duration (min)<input data-testid="grd-durationMinutes" aria-label="Duration (min)" value={durationMinutes} onChange={(e) => setDurationMinutes(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="grd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="grd-output">{tab === "grd-distance" && r0.ok && `Distance (mm)=${String(Number(r0.distanceMm.toPrecision(6)))}`} {tab === "grd-rate" && r1.ok && `Rate (mm/min)=${String(Number(r1.rateMmPerMinute.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="grd-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
