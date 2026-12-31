import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeLefaCourseUnits, computeLefaHepaticGate, computeLefaRegimen, parseStrictFinite } from "../lib/lefamulin-pk-dosing-calc";
type Tab = "lefa-regimen" | "lefa-hepatic-gate" | "lefa-course-units";
export function LefamulinPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("lefa-regimen");
  const [route, setRoute] = useState<"iv_cabp" | "po_cabp">("iv_cabp"); const [cp, setCp] = useState<"A" | "B" | "C">("A"); const [days, setDays] = useState("5");
  const rRes = useMemo(() => computeLefaRegimen({ route }), [route]);
  const hRes = useMemo(() => computeLefaHepaticGate({ childPugh: cp }), [cp]);
  const uRes = useMemo(() => { const v = parseStrictFinite(days); return v === null ? { ok: false as const, error: "Days must be finite." } : computeLefaCourseUnits({ days: v, route, childPughC: cp === "C" }); }, [days, route, cp]);
  const active = tab === "lefa-regimen" ? rRes : tab === "lefa-hepatic-gate" ? hRes : uRes;
  return (<Dialog open={open} onClose={onClose} title="Lefamulin PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["lefa-regimen", "Regimen"], ["lefa-hepatic-gate", "Hepatic"], ["lefa-course-units", "Units"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`lef-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "lefa-regimen" && <select aria-label="Route" data-testid="lef-route" value={route} onChange={(e) => setRoute(e.target.value as "iv_cabp" | "po_cabp")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="iv_cabp">IV 150 mg q12h</option><option value="po_cabp">PO 600 mg q12h</option></select>}
    {tab === "lefa-hepatic-gate" && <select aria-label="Child-Pugh class" data-testid="lef-cp" value={cp} onChange={(e) => setCp(e.target.value as "A" | "B" | "C")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="A">Child-Pugh A</option><option value="B">Child-Pugh B</option><option value="C">Child-Pugh C</option></select>}
    {tab === "lefa-course-units" && <select aria-label="Route" data-testid="lef-route-units" value={route} onChange={(e) => setRoute(e.target.value as "iv_cabp" | "po_cabp")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="iv_cabp">IV 150 mg q12h</option><option value="po_cabp">PO 600 mg q12h</option></select>}{tab === "lefa-course-units" && <select aria-label="Child-Pugh class" data-testid="lef-cp-units" value={cp} onChange={(e) => setCp(e.target.value as "A" | "B" | "C")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="A">Child-Pugh A</option><option value="B">Child-Pugh B</option><option value="C">Child-Pugh C</option></select>}{tab === "lefa-course-units" && <input aria-label="Course days" data-testid="lef-days" value={days} onChange={(e) => setDays(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="lef-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="lef-output">{tab === "lefa-regimen" && rRes.ok && `Dose=${rRes.doseMg} mg`}{tab === "lefa-hepatic-gate" && hRes.ok && hRes.status}{tab === "lefa-course-units" && uRes.ok && `Units=${uRes.units}`}</div>{onCreateTable && <Button data-testid="lef-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
