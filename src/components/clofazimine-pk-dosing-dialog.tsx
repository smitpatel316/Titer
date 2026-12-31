import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeClofaCourseCaps, computeClofaQtcfGate, computeClofaRegimen, parseStrictFinite } from "../lib/clofazimine-pk-dosing-calc";
type Tab = "clofa-regimen" | "clofa-course-caps" | "clofa-qtcf-gate";
export function ClofaziminePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("clofa-regimen");
  const [ind, setInd] = useState<"mdr_tb" | "leprosy">("mdr_tb"); const [days, setDays] = useState("30"); const [qtcf, setQtcf] = useState("440");
  const rRes = useMemo(() => computeClofaRegimen({ indication: ind }), [ind]);
  const cRes = useMemo(() => { const v = parseStrictFinite(days); return v === null ? { ok: false as const, error: "Days must be finite." } : computeClofaCourseCaps({ days: v, dailyMg: rRes.ok ? rRes.dailyMg : 100, indication: ind }); }, [days, rRes, ind]);
  const qRes = useMemo(() => { const v = parseStrictFinite(qtcf); return v === null ? { ok: false as const, error: "QTcF must be finite." } : computeClofaQtcfGate({ qtcfMs: v }); }, [qtcf]);
  const active = tab === "clofa-regimen" ? rRes : tab === "clofa-course-caps" ? cRes : qRes;
  return (<Dialog open={open} onClose={onClose} title="Clofazimine PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["clofa-regimen", "Regimen"], ["clofa-course-caps", "Capsules"], ["clofa-qtcf-gate", "QTcF Gate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`clo-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "clofa-regimen" && <select aria-label="Indication" data-testid="clo-ind" value={ind} onChange={(e) => setInd(e.target.value as "mdr_tb" | "leprosy")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="mdr_tb">MDR-TB (100 mg qd)</option><option value="leprosy">Leprosy (50 mg qd)</option></select>}
    {tab === "clofa-course-caps" && <select aria-label="Indication" data-testid="clo-ind-course" value={ind} onChange={(e) => setInd(e.target.value as "mdr_tb" | "leprosy")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="mdr_tb">MDR-TB (100 mg qd)</option><option value="leprosy">Leprosy (50 mg qd + supervised)</option></select>}{tab === "clofa-course-caps" && <input aria-label="Course days" data-testid="clo-days" value={days} onChange={(e) => setDays(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "clofa-qtcf-gate" && <input aria-label="QTcF (ms)" data-testid="clo-qtcf" value={qtcf} onChange={(e) => setQtcf(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="clo-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="clo-output">{tab === "clofa-regimen" && rRes.ok && `Daily=${rRes.dailyMg} mg`}{tab === "clofa-course-caps" && cRes.ok && `Caps=${cRes.capsules50}`}{tab === "clofa-qtcf-gate" && qRes.ok && qRes.status}</div>{onCreateTable && <Button data-testid="clo-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
