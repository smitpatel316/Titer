import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMefIndDose, computeMefNeuroGate, computeMefQtcGate, parseStrictFinite } from "../lib/mefloquine-pk-dosing-calc";
type Tab = "mef-ind-dose" | "mef-neuro-gate" | "mef-qtc-gate";
export function MefloquinePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("mef-ind-dose");
  const [ind, setInd] = useState("ppx"); const [hx, setHx] = useState("none"); const [qtc, setQtc] = useState("420");
  const dRes = useMemo(() => computeMefIndDose({ indication: ind }), [ind]);
  const nRes = useMemo(() => computeMefNeuroGate({ neuroHistory: hx }), [hx]);
  const qRes = useMemo(() => { const v = parseStrictFinite(qtc); return v === null ? { ok: false as const, error: "QTc must be finite." } : computeMefQtcGate({ qtcMs: v }); }, [qtc]);
  const active = tab === "mef-ind-dose" ? dRes : tab === "mef-neuro-gate" ? nRes : qRes;
  return (<Dialog open={open} onClose={onClose} title="Mefloquine PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["mef-ind-dose", "Indication"], ["mef-neuro-gate", "Neuropsych"], ["mef-qtc-gate", "QTc Gate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`mef-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "mef-ind-dose" && <label className="flex flex-col gap-1 text-secondary"><span>Indication</span><select aria-label="Mefloquine indication" data-testid="mef-ind" value={ind} onChange={(e) => setInd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="ppx">Prophylaxis (250 mg weekly)</option><option value="tx">Treatment (1250 mg split)</option></select></label>}
    {tab === "mef-neuro-gate" && <label className="flex flex-col gap-1 text-secondary"><span>Neuropsychiatric / seizure history</span><select aria-label="Neuropsychiatric or seizure history" data-testid="mef-hx" value={hx} onChange={(e) => setHx(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="none">None</option><option value="mood_anxiety">Depression / Anxiety</option><option value="psychosis_seizure">Psychosis / Seizure</option></select></label>}
    {tab === "mef-qtc-gate" && <label className="flex flex-col gap-1 text-secondary"><span>Baseline QTc (ms)</span><input aria-label="Baseline QTc milliseconds" data-testid="mef-qtc" value={qtc} onChange={(e) => setQtc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="mef-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mef-output">{tab === "mef-ind-dose" && dRes.ok && `Salt=${String(dRes.saltMg)}mg · ${dRes.schedule}`}{tab === "mef-neuro-gate" && nRes.ok && `Hx=${nRes.neuroHistory} · ${nRes.status}`}{tab === "mef-qtc-gate" && qRes.ok && `QTc=${qRes.qtcMs.toFixed(0)}ms · ${qRes.status}`}</div>{onCreateTable && <Button data-testid="mef-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
