import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAtsSegment, computeAtsAverage, parseStrictFinite } from "../lib/auc-trapezoid-segment-check-calc";
type Tab = "ats-segment" | "ats-average";
// Batch 223 hub calculator: every input carries a visible label.
export function AucTrapezoidSegmentCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ats-segment");
  const [averageConcentration, setAverageConcentration] = useState("4");
  const [timeIntervalHours, setTimeIntervalHours] = useState("2");
  const [aucSegment, setAucSegment] = useState("8");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(averageConcentration); const v1 = parseStrictFinite(timeIntervalHours); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeAtsSegment({ averageConcentration: v0, timeIntervalHours: v1 }); }, [averageConcentration, timeIntervalHours]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(aucSegment); const v1 = parseStrictFinite(timeIntervalHours); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeAtsAverage({ aucSegment: v0, timeIntervalHours: v1 }); }, [aucSegment, timeIntervalHours]);
  const active = tab === "ats-segment" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="AUC Trapezoid Segment"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ats-segment", "AUC segment"], ["ats-average", "Average concentration"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ats-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ats-segment" && <><label className="flex flex-col gap-1 text-xs text-secondary">Average concentration<input data-testid="ats-averageConcentration" aria-label="Average concentration" value={averageConcentration} onChange={(e) => setAverageConcentration(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Time interval (hours)<input data-testid="ats-timeIntervalHours" aria-label="Time interval (hours)" value={timeIntervalHours} onChange={(e) => setTimeIntervalHours(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "ats-average" && <><label className="flex flex-col gap-1 text-xs text-secondary">AUC segment<input data-testid="ats-aucSegment" aria-label="AUC segment" value={aucSegment} onChange={(e) => setAucSegment(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Time interval (hours)<input data-testid="ats-timeIntervalHours" aria-label="Time interval (hours)" value={timeIntervalHours} onChange={(e) => setTimeIntervalHours(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="ats-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ats-output">{tab === "ats-segment" && r0.ok && `AUC segment=${String(Number(r0.aucSegment.toPrecision(6)))}`} {tab === "ats-average" && r1.ok && `Average concentration=${String(Number(r1.averageConcentration.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="ats-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
