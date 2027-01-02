import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCptIndDose, computeCptRenalGate, computeCptSafetyGate, parseStrictFinite } from "../lib/ceftaroline-pk-dosing-calc";
type Tab = "cpt-ind-dose" | "cpt-renal-gate" | "cpt-safety-gate";
export function CeftarolinePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("cpt-ind-dose");
  const [ind, setInd] = useState("absssi_cap"); const [crcl, setCrcl] = useState("75"); const [days, setDays] = useState("7"); const [anc, setAnc] = useState("3.2");
  const dRes = useMemo(() => computeCptIndDose({ indication: ind }), [ind]);
  const rRes = useMemo(() => { const v = parseStrictFinite(crcl); return v === null ? { ok: false as const, error: "CrCl must be finite." } : computeCptRenalGate({ crClMlMin: v }); }, [crcl]);
  const sRes = useMemo(() => { const v = parseStrictFinite(days); const a = parseStrictFinite(anc); return v === null || a === null ? { ok: false as const, error: "Duration and ANC must be finite." } : computeCptSafetyGate({ durationDays: v, ancKUl: a }); }, [days, anc]);
  const active = tab === "cpt-ind-dose" ? dRes : tab === "cpt-renal-gate" ? rRes : sRes;
  return (<Dialog open={open} onClose={onClose} title="Ceftaroline PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["cpt-ind-dose", "Indication"], ["cpt-renal-gate", "Renal Gate"], ["cpt-safety-gate", "CBC/Coombs"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`cpt-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "cpt-ind-dose" && <label className="flex flex-col gap-1 text-secondary"><span>Indication</span><select aria-label="Indication" data-testid="cpt-ind" value={ind} onChange={(e) => setInd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"><option value="absssi_cap">ABSSSI / CABP (600 mg q12h)</option><option value="mrsa_bacteremia">MRSA Bacteremia (600 mg q8h)</option></select></label>}
    {tab === "cpt-renal-gate" && <label className="flex flex-col gap-1 text-secondary"><span>CrCl (mL/min)</span><input aria-label="Creatinine clearance mL per min" data-testid="cpt-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "cpt-safety-gate" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>Therapy duration (days)</span><input aria-label="Therapy duration days" data-testid="cpt-days" value={days} onChange={(e) => setDays(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>ANC (K/µL)</span><input aria-label="Absolute neutrophil count K per uL" data-testid="cpt-anc" value={anc} onChange={(e) => setAnc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {!active.ok ? <div role="alert" data-testid="cpt-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cpt-output">{tab === "cpt-ind-dose" && dRes.ok && `Daily=${String(dRes.dailyMg)}mg · ${dRes.schedule}`}{tab === "cpt-renal-gate" && rRes.ok && `CrCl=${rRes.crClMlMin.toFixed(0)} · ${rRes.regimen}`}{tab === "cpt-safety-gate" && sRes.ok && `Days=${sRes.durationDays.toFixed(0)} · ${sRes.status}`}</div>{onCreateTable && <Button data-testid="cpt-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
