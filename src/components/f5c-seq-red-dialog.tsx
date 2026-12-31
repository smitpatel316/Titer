import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeF5cCtRate, computeF5cRedbsMix, computeF5cSpikeQc, parseStrictFinite } from "../lib/f5c-seq-red-calc";
type Tab = "f5c-redbs-mix" | "f5c-ct-rate" | "f5c-spike-qc";
export function F5cSeqRedDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("f5c-redbs-mix");
  const [nSamp, setNSamp] = useState("4"); const [ov, setOv] = useState("1.1"); const [ct, setCt] = useState("90"); const [tot, setTot] = useState("100"); const [sp, setSp] = useState("91");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeF5cRedbsMix({ nSamples: v, overage: parseStrictFinite(ov) ?? NaN }); }, [nSamp, ov]);
  const cRes = useMemo(() => { const v = parseStrictFinite(ct); return v === null ? { ok: false as const, error: "Reads must be finite." } : computeF5cCtRate({ ctReads: v, totalReads: parseStrictFinite(tot) ?? NaN }); }, [ct, tot]);
  const sRes = useMemo(() => { const v = parseStrictFinite(sp); return v === null ? { ok: false as const, error: "Spike % must be finite." } : computeF5cSpikeQc({ spikeConvPct: v }); }, [sp]);
  const active = tab === "f5c-redbs-mix" ? mRes : tab === "f5c-ct-rate" ? cRes : sRes;
  return (<Dialog open={open} onClose={onClose} title="f5C-seq redBS Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["f5c-redbs-mix", "redBS Mix"], ["f5c-ct-rate", "C>T Rate"], ["f5c-spike-qc", "Spike QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`f5c-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "f5c-redbs-mix" && <input aria-label="Overage" data-testid="f5c-ov" value={ov} onChange={(e) => setOv(e.target.value)} placeholder="Overage (e.g. 1.1)" className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}{tab === "f5c-redbs-mix" && <input aria-label="Samples" data-testid="f5c-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "f5c-ct-rate" && <input aria-label="Total reads" data-testid="f5c-tot" value={tot} onChange={(e) => setTot(e.target.value)} placeholder="Total reads" className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}{tab === "f5c-ct-rate" && <input aria-label="C>T reads" data-testid="f5c-ct" value={ct} onChange={(e) => setCt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "f5c-spike-qc" && <input aria-label="Spike conversion %" data-testid="f5c-sp" value={sp} onChange={(e) => setSp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="f5c-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="f5c-output">{tab === "f5c-redbs-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "f5c-ct-rate" && cRes.ok && `CT=${cRes.ctPct.toFixed(2)}%`}{tab === "f5c-spike-qc" && sRes.ok && `Spike=${sRes.spikeConvPct.toFixed(1)}%`}</div>{onCreateTable && <Button data-testid="f5c-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
