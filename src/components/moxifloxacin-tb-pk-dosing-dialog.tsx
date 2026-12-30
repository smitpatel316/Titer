import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMoxFaucMic, computeMoxQtcfGate, computeMoxTbRegimen, parseStrictFinite } from "../lib/moxifloxacin-tb-pk-dosing-calc";
type Tab = "mox-tb-regimen" | "mox-fauc-mic" | "mox-qtcf-gate";
export function MoxifloxacinTbPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("mox-tb-regimen");
  const [dose, setDose] = useState("400"); const [auc, setAuc] = useState("35"); const [qtc, setQtc] = useState("430");
  const dRes = useMemo(() => { const v = parseStrictFinite(dose); return v === null ? { ok: false as const, error: "Dose must be finite." } : computeMoxTbRegimen({ doseMg: v }); }, [dose]);
  const fRes = useMemo(() => { const v = parseStrictFinite(auc); return v === null ? { ok: false as const, error: "fAUC must be finite." } : computeMoxFaucMic({ fAuc24: v }); }, [auc]);
  const qRes = useMemo(() => { const v = parseStrictFinite(qtc); return v === null ? { ok: false as const, error: "QTcF must be finite." } : computeMoxQtcfGate({ qtcfMs: v }); }, [qtc]);
  const active = tab === "mox-tb-regimen" ? dRes : tab === "mox-fauc-mic" ? fRes : qRes;
  return (<Dialog open={open} onClose={onClose} title="Moxifloxacin TB PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["mox-tb-regimen", "Regimen"], ["mox-fauc-mic", "fAUC/MIC"], ["mox-qtcf-gate", "QTcF Gate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`mox-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "mox-tb-regimen" && <input data-testid="mox-dose" value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "mox-fauc-mic" && <input data-testid="mox-auc" value={auc} onChange={(e) => setAuc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "mox-qtcf-gate" && <input data-testid="mox-qtc" value={qtc} onChange={(e) => setQtc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="mox-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mox-output">{tab === "mox-tb-regimen" && dRes.ok && `${dRes.label}`}{tab === "mox-fauc-mic" && fRes.ok && `Ratio=${fRes.ratio.toFixed(1)} · ${fRes.status}`}{tab === "mox-qtcf-gate" && qRes.ok && `QTcF=${qRes.qtcfMs.toFixed(0)} · ${qRes.status}`}</div>{onCreateTable && <Button data-testid="mox-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
