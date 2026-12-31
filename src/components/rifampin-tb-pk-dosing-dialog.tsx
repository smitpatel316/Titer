import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRifDdiGate, computeRifPeakTdm, computeRifWeightDose, parseStrictFinite } from "../lib/rifampin-tb-pk-dosing-calc";
type Tab = "rif-weight-dose" | "rif-peak-tdm" | "rif-ddi-gate";
export function RifampinTbPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("rif-weight-dose");
  const [wt, setWt] = useState("60"); const [c2, setC2] = useState("12"); const [cm, setCm] = useState("none"); const [reg, setReg] = useState("standard");
  const dRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeRifWeightDose({ weightKg: v, regimen: reg }); }, [wt, reg]);
  const tRes = useMemo(() => { const v = parseStrictFinite(c2); return v === null ? { ok: false as const, error: "Peak must be finite." } : computeRifPeakTdm({ c2hUgMl: v }); }, [c2]);
  const gRes = useMemo(() => computeRifDdiGate({ coMed: cm }), [cm]);
  const active = tab === "rif-weight-dose" ? dRes : tab === "rif-peak-tdm" ? tRes : gRes;
  return (<Dialog open={open} onClose={onClose} title="Rifampin TB PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["rif-weight-dose", "Weight Dose"], ["rif-peak-tdm", "2h Peak TDM"], ["rif-ddi-gate", "CYP DDI Gate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`rif-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "rif-weight-dose" && <><select data-testid="rif-reg" aria-label="Regimen" value={reg} onChange={(e) => setReg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"><option value="standard">Standard (10 mg/kg, max 600)</option><option value="high_dose">High-dose (20 mg/kg)</option></select><input data-testid="rif-wt" aria-label="Weight kg" placeholder="Weight kg" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "rif-peak-tdm" && <input aria-label="2h peak (ug/mL)" data-testid="rif-c2" value={c2} onChange={(e) => setC2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "rif-ddi-gate" && <select aria-label="Co-medication" data-testid="rif-cm" value={cm} onChange={(e) => setCm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"><option value="none">No High-Risk CYP Co-med</option><option value="warfarin_doac">Warfarin / DOAC</option><option value="protease_inhibitor">HIV Protease Inhibitor</option></select>}
    {!active.ok ? <div role="alert" data-testid="rif-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rif-output">{tab === "rif-weight-dose" && dRes.ok && `Dose=${dRes.doseMg}mg (${dRes.regimen})`}{tab === "rif-peak-tdm" && tRes.ok && `C2h=${tRes.c2hUgMl} · ${tRes.status}`}{tab === "rif-ddi-gate" && gRes.ok && `DDI=${gRes.status}`}</div>{onCreateTable && <Button data-testid="rif-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
