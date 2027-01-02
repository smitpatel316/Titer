import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeStpDistance, computeStpCount, parseStrictFinite } from "../lib/step-total-distance-check-calc";
type Tab = "stp-distance" | "stp-count";
// Batch 227 hub calculator: every input carries a visible label.
export function StepTotalDistanceCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("stp-distance");
  const [stepCount, setStepCount] = useState("10000");
  const [strideLengthM, setStrideLengthM] = useState("0.75");
  const [totalDistanceM, setTotalDistanceM] = useState("7500");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(stepCount); const v1 = parseStrictFinite(strideLengthM); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeStpDistance({ stepCount: v0, strideLengthM: v1 }); }, [stepCount, strideLengthM]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(totalDistanceM); const v1 = parseStrictFinite(strideLengthM); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeStpCount({ totalDistanceM: v0, strideLengthM: v1 }); }, [totalDistanceM, strideLengthM]);
  const active = tab === "stp-distance" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Step Total Distance"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["stp-distance", "Total distance (m)"], ["stp-count", "Step count"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`stp-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "stp-distance" && <><label className="flex flex-col gap-1 text-xs text-secondary">Step count<input data-testid="stp-stepCount" aria-label="Step count" value={stepCount} onChange={(e) => setStepCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Stride length (m)<input data-testid="stp-strideLengthM" aria-label="Stride length (m)" value={strideLengthM} onChange={(e) => setStrideLengthM(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "stp-count" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total distance (m)<input data-testid="stp-totalDistanceM" aria-label="Total distance (m)" value={totalDistanceM} onChange={(e) => setTotalDistanceM(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Stride length (m)<input data-testid="stp-strideLengthM" aria-label="Stride length (m)" value={strideLengthM} onChange={(e) => setStrideLengthM(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="stp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="stp-output">{tab === "stp-distance" && r0.ok && `Total distance (m)=${String(Number(r0.totalDistanceM.toPrecision(6)))}`} {tab === "stp-count" && r1.ok && `Step count=${String(r1.stepCount)}`} </div>{onCreateTable && <Button data-testid="stp-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
