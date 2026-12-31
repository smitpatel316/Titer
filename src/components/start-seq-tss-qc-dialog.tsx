import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeStsDecapQc, computeStsPrepMix, computeStsTssQc, parseStrictFinite } from "../lib/start-seq-tss-qc-calc";
type Tab = "sts-prep-mix" | "sts-decap-qc" | "sts-tss-qc";
export function StartSeqTssQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("sts-prep-mix");
  const [nSamp, setNSamp] = useState("4"); const [cap, setCap] = useState("86"); const [tss, setTss] = useState("74"); const [ov, setOv] = useState("1.1"); const [tot, setTot] = useState("100");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); const o = parseStrictFinite(ov); return v === null || o === null ? { ok: false as const, error: "Samples and overage must be finite." } : computeStsPrepMix({ nSamples: v, overage: o }); }, [nSamp, ov]);
  const dRes = useMemo(() => { const v = parseStrictFinite(cap); const t = parseStrictFinite(tot); return v === null || t === null ? { ok: false as const, error: "Capped and total reads must be finite." } : computeStsDecapQc({ cappedReads: v, totalReads: t }); }, [cap, tot]);
  const tRes = useMemo(() => { const v = parseStrictFinite(tss); return v === null ? { ok: false as const, error: "TSS % must be finite." } : computeStsTssQc({ tssWindowPct: v }); }, [tss]);
  const active = tab === "sts-prep-mix" ? mRes : tab === "sts-decap-qc" ? dRes : tRes;
  return (<Dialog open={open} onClose={onClose} title="Start-seq Short-Capped TSS QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["sts-prep-mix", "RppH Mix"], ["sts-decap-qc", "Decap %"], ["sts-tss-qc", "TSS Focus"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`sts-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "sts-prep-mix" && <><input data-testid="sts-nsamp" aria-label="Samples" placeholder="Samples" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="sts-ov" aria-label="Overage factor (1.1 = +10%)" placeholder="Overage factor (1.1 = +10%)" value={ov} onChange={(e) => setOv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "sts-decap-qc" && <><input data-testid="sts-cap" aria-label="Capped reads" placeholder="Capped reads" value={cap} onChange={(e) => setCap(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="sts-tot" aria-label="Total reads" placeholder="Total reads" value={tot} onChange={(e) => setTot(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "sts-tss-qc" && <input aria-label="TSS window %" data-testid="sts-tss" value={tss} onChange={(e) => setTss(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="sts-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sts-output">{tab === "sts-prep-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "sts-decap-qc" && dRes.ok && `Decap=${dRes.decapPct.toFixed(2)}% · ${dRes.status}`}{tab === "sts-tss-qc" && tRes.ok && `TSS=${tRes.tssWindowPct.toFixed(1)}% · ${tRes.status}`}</div>{onCreateTable && <Button data-testid="sts-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
