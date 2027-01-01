import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeScdDistance, computeScdStride, parseStrictFinite } from "../lib/step-count-distance-check-calc";
type Tab = "scd-distance" | "scd-stride";
// Batch 222 hub calculator: every input carries a visible label.
export function StepCountDistanceCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("scd-distance");
  const [steps, setSteps] = useState("10000");
  const [strideLengthM, setStridelengthm] = useState("0.75");
  const [distanceKm, setDistancekm] = useState("7.5");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(steps); const v1 = parseStrictFinite(strideLengthM); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeScdDistance({ steps: v0, strideLengthM: v1 }); }, [steps, strideLengthM]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(distanceKm); const v1 = parseStrictFinite(steps); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeScdStride({ distanceKm: v0, steps: v1 }); }, [distanceKm, steps]);
  const active = tab === "scd-distance" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Step Count Distance"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["scd-distance", "Distance"], ["scd-stride", "Stride"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`scd-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "scd-distance" && <><label className="flex flex-col gap-1 text-xs text-secondary">Steps (whole count)<input data-testid="scd-steps" aria-label="Steps (whole count)" value={steps} onChange={(e) => setSteps(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Stride length (m/step)<input data-testid="scd-strideLengthM" aria-label="Stride length (m/step)" value={strideLengthM} onChange={(e) => setStridelengthm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "scd-stride" && <><label className="flex flex-col gap-1 text-xs text-secondary">Distance (km)<input data-testid="scd-distanceKm" aria-label="Distance (km)" value={distanceKm} onChange={(e) => setDistancekm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Steps (whole count)<input data-testid="scd-steps" aria-label="Steps (whole count)" value={steps} onChange={(e) => setSteps(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="scd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="scd-output">{tab === "scd-distance" && r0.ok && `Distance (km)=${String(Number(r0.distanceKm.toPrecision(6)))}`} {tab === "scd-stride" && r1.ok && `Stride length (m/step)=${String(Number(r1.strideLengthM.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="scd-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
