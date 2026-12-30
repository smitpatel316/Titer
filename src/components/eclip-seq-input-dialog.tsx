import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeEclipEnrichFc, computeEclipInputSplit, computeEclipUv254, parseStrictFinite } from "../lib/eclip-seq-input-calc";
type Tab = "eclip-uv-254" | "eclip-input-split" | "eclip-enrich-fc";
export function EclipSeqInputDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("eclip-uv-254");
  const [dose, setDose] = useState("400"); const [tot, setTot] = useState("1000"); const [ip, setIp] = useState("80"); const [sm, setSm] = useState("10");
  const uRes = useMemo(() => { const v = parseStrictFinite(dose); return v === null ? { ok: false as const, error: "Dose must be finite." } : computeEclipUv254({ targetMjCm2: v }); }, [dose]);
  const sRes = useMemo(() => { const v = parseStrictFinite(tot); return v === null ? { ok: false as const, error: "Volume must be finite." } : computeEclipInputSplit({ lysateUl: v }); }, [tot]);
  const eRes = useMemo(() => { const a = parseStrictFinite(ip), b = parseStrictFinite(sm); return a === null || b === null ? { ok: false as const, error: "RPMs must be finite." } : computeEclipEnrichFc({ ipRpm: a, smInputRpm: b }); }, [ip, sm]);
  const active = tab === "eclip-uv-254" ? uRes : tab === "eclip-input-split" ? sRes : eRes;
  return (<Dialog open={open} onClose={onClose} title="eCLIP-seq SMInput & Enrichment"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["eclip-uv-254", "UV 254"], ["eclip-input-split", "Split"], ["eclip-enrich-fc", "FC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ec-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "eclip-uv-254" && <input data-testid="ec-dose" value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "eclip-input-split" && <input data-testid="ec-tot" value={tot} onChange={(e) => setTot(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "eclip-enrich-fc" && <div className="grid grid-cols-2 gap-2"><input value={ip} onChange={(e) => setIp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={sm} onChange={(e) => setSm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
    {!active.ok ? <div role="alert" data-testid="ec-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ec-output">{tab === "eclip-uv-254" && uRes.ok && `Time=${uRes.seconds.toFixed(0)} s`}{tab === "eclip-input-split" && sRes.ok && `SM=${sRes.smInputUl.toFixed(0)} µL`}{tab === "eclip-enrich-fc" && eRes.ok && `log2FC=${eRes.log2Fc.toFixed(2)}`}</div>{onCreateTable && <Button data-testid="ec-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
