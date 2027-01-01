import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSadtTotal, computeSadtPerM2, parseStrictFinite } from "../lib/surface-area-dose-total-check-calc";
type Tab = "sadt-total" | "sadt-per-m2";
// Batch 223 hub calculator: every input carries a visible label.
export function SurfaceAreaDoseTotalCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("sadt-total");
  const [doseMgPerM2, setDoseMgPerM2] = useState("75");
  const [bodySurfaceAreaM2, setBodySurfaceAreaM2] = useState("1.8");
  const [totalDoseMg, setTotalDoseMg] = useState("135");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(doseMgPerM2); const v1 = parseStrictFinite(bodySurfaceAreaM2); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeSadtTotal({ doseMgPerM2: v0, bodySurfaceAreaM2: v1 }); }, [doseMgPerM2, bodySurfaceAreaM2]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(totalDoseMg); const v1 = parseStrictFinite(bodySurfaceAreaM2); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeSadtPerM2({ totalDoseMg: v0, bodySurfaceAreaM2: v1 }); }, [totalDoseMg, bodySurfaceAreaM2]);
  const active = tab === "sadt-total" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Surface Area Dose Total"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["sadt-total", "Total dose (mg)"], ["sadt-per-m2", "Dose (mg/m2)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`sadt-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "sadt-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Dose (mg/m2)<input data-testid="sadt-doseMgPerM2" aria-label="Dose (mg/m2)" value={doseMgPerM2} onChange={(e) => setDoseMgPerM2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Body surface area (m2)<input data-testid="sadt-bodySurfaceAreaM2" aria-label="Body surface area (m2)" value={bodySurfaceAreaM2} onChange={(e) => setBodySurfaceAreaM2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "sadt-per-m2" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total dose (mg)<input data-testid="sadt-totalDoseMg" aria-label="Total dose (mg)" value={totalDoseMg} onChange={(e) => setTotalDoseMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Body surface area (m2)<input data-testid="sadt-bodySurfaceAreaM2" aria-label="Body surface area (m2)" value={bodySurfaceAreaM2} onChange={(e) => setBodySurfaceAreaM2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="sadt-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sadt-output">{tab === "sadt-total" && r0.ok && `Total dose (mg)=${String(Number(r0.totalDoseMg.toPrecision(6)))}`} {tab === "sadt-per-m2" && r1.ok && `Dose (mg/m2)=${String(Number(r1.doseMgPerM2.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="sadt-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
