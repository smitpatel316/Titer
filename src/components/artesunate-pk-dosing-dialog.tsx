import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeArtPadhGate, computeArtParaQc, computeArtWtDose, parseStrictFinite } from "../lib/artesunate-pk-dosing-calc";
type Tab = "art-wt-dose" | "art-para-qc" | "art-padh-gate";
export function ArtesunatePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("art-wt-dose");
  const [wt, setWt] = useState("70"); const [para, setPara] = useState("0.6"); const [hb, setHb] = useState("0.5");
  const dRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeArtWtDose({ weightKg: v }); }, [wt]);
  const pRes = useMemo(() => { const v = parseStrictFinite(para); return v === null ? { ok: false as const, error: "Parasitemia % must be finite." } : computeArtParaQc({ parasitemiaPct: v }); }, [para]);
  const hRes = useMemo(() => { const v = parseStrictFinite(hb); return v === null ? { ok: false as const, error: "Hb drop must be finite." } : computeArtPadhGate({ hbDropGDl: v }); }, [hb]);
  const active = tab === "art-wt-dose" ? dRes : tab === "art-para-qc" ? pRes : hRes;
  return (<Dialog open={open} onClose={onClose} title="Artesunate IV PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["art-wt-dose", "Weight Dose"], ["art-para-qc", "Parasitemia"], ["art-padh-gate", "PADH Gate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`art-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "art-wt-dose" && <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input aria-label="Weight in kg" data-testid="art-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "art-para-qc" && <label className="flex flex-col gap-1 text-secondary"><span>Parasitemia (%)</span><input aria-label="Parasitemia percent" data-testid="art-para" value={para} onChange={(e) => setPara(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "art-padh-gate" && <label className="flex flex-col gap-1 text-secondary"><span>Hemoglobin drop (g/dL)</span><input aria-label="Hemoglobin drop g per dL" data-testid="art-hb" value={hb} onChange={(e) => setHb(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="art-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="art-output">{tab === "art-wt-dose" && dRes.ok && `Dose=${dRes.doseMg.toFixed(1)}mg IV (${dRes.mgPerKg.toFixed(1)}mg/kg)`}{tab === "art-para-qc" && pRes.ok && `Para=${pRes.parasitemiaPct.toFixed(2)}% · ${pRes.status}`}{tab === "art-padh-gate" && hRes.ok && `HbDrop=${hRes.hbDropGDl.toFixed(1)} · ${hRes.status}`}</div>{onCreateTable && <Button data-testid="art-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
