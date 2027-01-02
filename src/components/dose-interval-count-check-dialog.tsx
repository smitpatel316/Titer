import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDicCount, computeDicCourse, parseStrictFinite } from "../lib/dose-interval-count-check-calc";
type Tab = "dic-count" | "dic-course";
// Batch 227 hub calculator: every input carries a visible label.
export function DoseIntervalCountCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("dic-count");
  const [courseDurationHours, setCourseDurationHours] = useState("72");
  const [doseIntervalHours, setDoseIntervalHours] = useState("8");
  const [doseCount, setDoseCount] = useState("9");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(courseDurationHours); const v1 = parseStrictFinite(doseIntervalHours); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeDicCount({ courseDurationHours: v0, doseIntervalHours: v1 }); }, [courseDurationHours, doseIntervalHours]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(doseCount); const v1 = parseStrictFinite(doseIntervalHours); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeDicCourse({ doseCount: v0, doseIntervalHours: v1 }); }, [doseCount, doseIntervalHours]);
  const active = tab === "dic-count" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Dose Interval Count"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["dic-count", "Dose count"], ["dic-course", "Course duration (hours)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`dic-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "dic-count" && <><label className="flex flex-col gap-1 text-xs text-secondary">Course duration (hours)<input data-testid="dic-courseDurationHours" aria-label="Course duration (hours)" value={courseDurationHours} onChange={(e) => setCourseDurationHours(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Dose interval (hours)<input data-testid="dic-doseIntervalHours" aria-label="Dose interval (hours)" value={doseIntervalHours} onChange={(e) => setDoseIntervalHours(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "dic-course" && <><label className="flex flex-col gap-1 text-xs text-secondary">Dose count<input data-testid="dic-doseCount" aria-label="Dose count" value={doseCount} onChange={(e) => setDoseCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Dose interval (hours)<input data-testid="dic-doseIntervalHours" aria-label="Dose interval (hours)" value={doseIntervalHours} onChange={(e) => setDoseIntervalHours(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="dic-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dic-output">{tab === "dic-count" && r0.ok && `Dose count=${String(r0.doseCount)}`} {tab === "dic-course" && r1.ok && `Course duration (hours)=${String(Number(r1.courseDurationHours.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="dic-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
