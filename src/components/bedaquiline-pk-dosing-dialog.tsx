import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBedaqCourseTabs, computeBedaqQtcfGate, computeBedaqRegimen, parseStrictFinite } from "../lib/bedaquiline-pk-dosing-calc";
type Tab = "bedaq-regimen" | "bedaq-course-tabs" | "bedaq-qtcf-gate";
export function BedaquilinePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("bedaq-regimen");
  const [phase, setPhase] = useState<"loading" | "maintenance">("loading"); const [wks, setWks] = useState("22"); const [qtcf, setQtcf] = useState("440");
  const rRes = useMemo(() => computeBedaqRegimen({ phase }), [phase]);
  const tRes = useMemo(() => { const v = parseStrictFinite(wks); return v === null ? { ok: false as const, error: "Weeks must be finite." } : computeBedaqCourseTabs({ maintWeeks: v }); }, [wks]);
  const qRes = useMemo(() => { const v = parseStrictFinite(qtcf); return v === null ? { ok: false as const, error: "QTcF must be finite." } : computeBedaqQtcfGate({ qtcfMs: v }); }, [qtcf]);
  const active = tab === "bedaq-regimen" ? rRes : tab === "bedaq-course-tabs" ? tRes : qRes;
  return (<Dialog open={open} onClose={onClose} title="Bedaquiline PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["bedaq-regimen", "Regimen"], ["bedaq-course-tabs", "Tablets"], ["bedaq-qtcf-gate", "QTcF Gate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`bed-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "bedaq-regimen" && <select data-testid="bed-phase" value={phase} onChange={(e) => setPhase(e.target.value as "loading" | "maintenance")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="loading">Loading (400 mg qd)</option><option value="maintenance">Maint. (200 mg TIW)</option></select>}
    {tab === "bedaq-course-tabs" && <input data-testid="bed-wks" value={wks} onChange={(e) => setWks(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "bedaq-qtcf-gate" && <input data-testid="bed-qtcf" value={qtcf} onChange={(e) => setQtcf(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="bed-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bed-output">{tab === "bedaq-regimen" && rRes.ok && `Dose=${rRes.doseMg} mg`}{tab === "bedaq-course-tabs" && tRes.ok && `Tabs=${tRes.tablets100}`}{tab === "bedaq-qtcf-gate" && qRes.ok && qRes.status}</div>{onCreateTable && <Button data-testid="bed-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
