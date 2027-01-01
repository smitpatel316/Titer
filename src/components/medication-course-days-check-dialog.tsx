import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMcdDays, computeMcdTablets, parseStrictFinite } from "../lib/medication-course-days-check-calc";
type Tab = "mcd-days" | "mcd-tablets";
// Batch 226 hub calculator: every input carries a visible label.
export function MedicationCourseDaysCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("mcd-days");
  const [totalTabletCount, setTotalTabletCount] = useState("84");
  const [tabletsPerDay, setTabletsPerDay] = useState("2");
  const [courseDays, setCourseDays] = useState("42");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(totalTabletCount); const v1 = parseStrictFinite(tabletsPerDay); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeMcdDays({ totalTabletCount: v0, tabletsPerDay: v1 }); }, [totalTabletCount, tabletsPerDay]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(courseDays); const v1 = parseStrictFinite(tabletsPerDay); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeMcdTablets({ courseDays: v0, tabletsPerDay: v1 }); }, [courseDays, tabletsPerDay]);
  const active = tab === "mcd-days" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Medication Course Days"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["mcd-days", "Course days"], ["mcd-tablets", "Total tablet count"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`mcd-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "mcd-days" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total tablet count<input data-testid="mcd-totalTabletCount" aria-label="Total tablet count" value={totalTabletCount} onChange={(e) => setTotalTabletCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Tablets per day (whole count)<input data-testid="mcd-tabletsPerDay" aria-label="Tablets per day (whole count)" value={tabletsPerDay} onChange={(e) => setTabletsPerDay(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "mcd-tablets" && <><label className="flex flex-col gap-1 text-xs text-secondary">Course days<input data-testid="mcd-courseDays" aria-label="Course days" value={courseDays} onChange={(e) => setCourseDays(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Tablets per day (whole count)<input data-testid="mcd-tabletsPerDay" aria-label="Tablets per day (whole count)" value={tabletsPerDay} onChange={(e) => setTabletsPerDay(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="mcd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mcd-output">{tab === "mcd-days" && r0.ok && `Course days=${String(r0.courseDays)}`} {tab === "mcd-tablets" && r1.ok && `Total tablet count=${String(r1.totalTabletCount)}`} </div>{onCreateTable && <Button data-testid="mcd-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
