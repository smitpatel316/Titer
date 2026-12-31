import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTapsBoraneMix, computeTapsCtRate, computeTapsSpikeQc, parseStrictFinite } from "../lib/taps-seq-5mc-calc";
type Tab = "taps-borane-mix" | "taps-ct-rate" | "taps-spike-qc";
export function TapsSeq5mcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("taps-borane-mix");
  const [nSamp, setNSamp] = useState("4"); const [ov, setOv] = useState("1.1"); const [ct, setCt] = useState("92"); const [tot, setTot] = useState("100"); const [cv, setCv] = useState("92");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeTapsBoraneMix({ nSamples: v, overage: parseStrictFinite(ov) ?? NaN }); }, [nSamp, ov]);
  const cRes = useMemo(() => { const v = parseStrictFinite(ct); return v === null ? { ok: false as const, error: "Reads must be finite." } : computeTapsCtRate({ ctReads: v, totalReads: parseStrictFinite(tot) ?? NaN }); }, [ct, tot]);
  const sRes = useMemo(() => { const v = parseStrictFinite(cv); return v === null ? { ok: false as const, error: "Conv % must be finite." } : computeTapsSpikeQc({ convPct: v }); }, [cv]);
  const active = tab === "taps-borane-mix" ? mRes : tab === "taps-ct-rate" ? cRes : sRes;
  return (<Dialog open={open} onClose={onClose} title="TAPS-seq 5mC Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["taps-borane-mix", "Borane Mix"], ["taps-ct-rate", "C>T Rate"], ["taps-spike-qc", "Spike QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`tap-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "taps-borane-mix" && <input aria-label="Overage" data-testid="tap-ov" value={ov} onChange={(e) => setOv(e.target.value)} placeholder="Overage (e.g. 1.1)" className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}{tab === "taps-borane-mix" && <input aria-label="Samples" data-testid="tap-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "taps-ct-rate" && <input aria-label="Total reads" data-testid="tap-tot" value={tot} onChange={(e) => setTot(e.target.value)} placeholder="Total reads" className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}{tab === "taps-ct-rate" && <input aria-label="C>T reads" data-testid="tap-ct" value={ct} onChange={(e) => setCt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "taps-spike-qc" && <input aria-label="Spike conversion %" data-testid="tap-cv" value={cv} onChange={(e) => setCv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="tap-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tap-output">{tab === "taps-borane-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "taps-ct-rate" && cRes.ok && `CT=${cRes.ctPct.toFixed(2)}%`}{tab === "taps-spike-qc" && sRes.ok && `Conv=${sRes.convPct.toFixed(1)}%`}</div>{onCreateTable && <Button data-testid="tap-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
