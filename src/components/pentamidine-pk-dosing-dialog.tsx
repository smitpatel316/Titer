import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePtmIvDose, computePtmRenalGate, computePtmSafetyGate, parseStrictFinite } from "../lib/pentamidine-pk-dosing-calc";
type Tab = "ptm-iv-dose" | "ptm-renal-gate" | "ptm-safety-gate";
export function PentamidinePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ptm-iv-dose");
  const [wt, setWt] = useState("65"); const [crcl, setCrcl] = useState("75"); const [glu, setGlu] = useState("98"); const [qtc, setQtc] = useState("430");
  const dRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computePtmIvDose({ weightKg: v }); }, [wt]);
  const rRes = useMemo(() => { const v = parseStrictFinite(crcl); return v === null ? { ok: false as const, error: "CrCl must be finite." } : computePtmRenalGate({ crClMlMin: v }); }, [crcl]);
  const sRes = useMemo(() => { const v = parseStrictFinite(glu); const q = parseStrictFinite(qtc); return v === null || q === null ? { ok: false as const, error: "Glucose and QTc must be finite." } : computePtmSafetyGate({ glucoseMgDl: v, qtcMs: q }); }, [glu, qtc]);
  const active = tab === "ptm-iv-dose" ? dRes : tab === "ptm-renal-gate" ? rRes : sRes;
  return (<Dialog open={open} onClose={onClose} title="Pentamidine IV PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ptm-iv-dose", "IV Dose"], ["ptm-renal-gate", "Renal Gate"], ["ptm-safety-gate", "Glucose/QTc"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ptm-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ptm-iv-dose" && <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input aria-label="Weight in kg" data-testid="ptm-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "ptm-renal-gate" && <label className="flex flex-col gap-1 text-secondary"><span>CrCl (mL/min)</span><input aria-label="Creatinine clearance mL per min" data-testid="ptm-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "ptm-safety-gate" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>Serum glucose (mg/dL)</span><input aria-label="Serum glucose mg per dL" data-testid="ptm-glu" value={glu} onChange={(e) => setGlu(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>QTc (ms)</span><input aria-label="QTc interval ms" data-testid="ptm-qtc" value={qtc} onChange={(e) => setQtc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {!active.ok ? <div role="alert" data-testid="ptm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ptm-output">{tab === "ptm-iv-dose" && dRes.ok && `Dose=${String(dRes.doseMg)}mg IV q24h`}{tab === "ptm-renal-gate" && rRes.ok && `CrCl=${rRes.crClMlMin.toFixed(0)} · ${rRes.schedule}`}{tab === "ptm-safety-gate" && sRes.ok && `Glucose=${sRes.glucoseMgDl.toFixed(0)} · ${sRes.status}`}</div>{onCreateTable && <Button data-testid="ptm-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
