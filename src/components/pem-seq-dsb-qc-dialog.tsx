import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePemExtMix, computePemRatioQc, computePemRmbQc, parseStrictFinite } from "../lib/pem-seq-dsb-qc-calc";
type Tab = "pem-ext-mix" | "pem-ratio-qc" | "pem-rmb-qc";
export function PemSeqDsbQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("pem-ext-mix");
  const [nSamp, setNSamp] = useState("4"); const [overage, setOverage] = useState("1.1"); const [edit, setEdit] = useState("50"); const [tr, setTr] = useState("0.5"); const [rmb, setRmb] = useState("45");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); const ov = parseStrictFinite(overage); return v === null || ov === null ? { ok: false as const, error: "Samples and overage must be finite." } : computePemExtMix({ nSamples: v, overage: ov }); }, [nSamp, overage]);
  const rRes = useMemo(() => {
    const e = parseStrictFinite(edit); const t = parseStrictFinite(tr);
    if (e === null || t === null) return { ok: false as const, error: "Editing % and translocation % must be finite." };
    return computePemRatioQc({ editPct: e, translocPct: t });
  }, [edit, tr]);
  const bRes = useMemo(() => { const v = parseStrictFinite(rmb); return v === null ? { ok: false as const, error: "RMB % must be finite." } : computePemRmbQc({ rmbUniquePct: v }); }, [rmb]);
  const active = tab === "pem-ext-mix" ? mRes : tab === "pem-ratio-qc" ? rRes : bRes;
  return (<Dialog open={open} onClose={onClose} title="PEM-seq Editing &amp; Translocation QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["pem-ext-mix", "Ext Mix"], ["pem-ratio-qc", "Edit/Transloc"], ["pem-rmb-qc", "RMB Collapse"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`pem-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "pem-ext-mix" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>Number of samples</span><input aria-label="Number of samples" data-testid="pem-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Overage factor</span><input aria-label="Overage factor" data-testid="pem-overage" value={overage} onChange={(e) => setOverage(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {tab === "pem-ratio-qc" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>On-target editing (%)</span><input aria-label="On-target editing percent" data-testid="pem-edit" value={edit} onChange={(e) => setEdit(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Translocation (%)</span><input aria-label="Translocation percent" data-testid="pem-tr" value={tr} onChange={(e) => setTr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {tab === "pem-rmb-qc" && <label className="flex flex-col gap-1 text-secondary"><span>Unique RMB molecules (%)</span><input aria-label="Unique RMB molecules percent" data-testid="pem-rmb" value={rmb} onChange={(e) => setRmb(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="pem-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pem-output">{tab === "pem-ext-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "pem-ratio-qc" && rRes.ok && `Ratio=${rRes.translocPer100Edits.toFixed(2)}/100 · ${rRes.status}`}{tab === "pem-rmb-qc" && bRes.ok && `RMB=${bRes.rmbUniquePct.toFixed(1)}% · ${bRes.status}`}</div>{onCreateTable && <Button data-testid="pem-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
