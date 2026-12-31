import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAzmNtmDose, computeAzmOtoGiGate, computeAzmQtcGate, parseStrictFinite } from "../lib/azithromycin-ntm-pk-dosing-calc";
type Tab = "azm-ntm-dose" | "azm-qtc-gate" | "azm-oto-gi-gate";
export function AzithromycinNtmPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("azm-ntm-dose");
  const [reg, setReg] = useState("tiw"); const [qtc, setQtc] = useState("430"); const [sym, setSym] = useState("none");
  const dRes = useMemo(() => computeAzmNtmDose({ regimen: reg }), [reg]);
  const qRes = useMemo(() => { const v = parseStrictFinite(qtc); return v === null ? { ok: false as const, error: "QTc must be finite." } : computeAzmQtcGate({ qtcMs: v }); }, [qtc]);
  const sRes = useMemo(() => computeAzmOtoGiGate({ symptom: sym }), [sym]);
  const active = tab === "azm-ntm-dose" ? dRes : tab === "azm-qtc-gate" ? qRes : sRes;
  return (<Dialog open={open} onClose={onClose} title="Azithromycin NTM PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["azm-ntm-dose", "NTM Dose"], ["azm-qtc-gate", "QTc Gate"], ["azm-oto-gi-gate", "Oto/GI Gate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`azm-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "azm-ntm-dose" && <select aria-label="Regimen" data-testid="azm-reg" value={reg} onChange={(e) => setReg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"><option value="tiw">TIW (500 mg 3x/wk)</option><option value="daily">Daily (250 mg q24h)</option></select>}
    {tab === "azm-qtc-gate" && <input aria-label="QTc (ms)" data-testid="azm-qtc" value={qtc} onChange={(e) => setQtc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "azm-oto-gi-gate" && <select aria-label="Symptoms" data-testid="azm-sym" value={sym} onChange={(e) => setSym(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"><option value="none">None</option><option value="gi_mild">Mild GI Upset</option><option value="hearing_loss">Hearing Shift / Tinnitus</option></select>}
    {!active.ok ? <div role="alert" data-testid="azm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="azm-output">{tab === "azm-ntm-dose" && dRes.ok && `Dose=${dRes.doseMg}mg · ${dRes.schedule}`}{tab === "azm-qtc-gate" && qRes.ok && `QTc=${qRes.qtcMs}ms · ${qRes.status}`}{tab === "azm-oto-gi-gate" && sRes.ok && `Safety=${sRes.status}`}</div>{onCreateTable && <Button data-testid="azm-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
