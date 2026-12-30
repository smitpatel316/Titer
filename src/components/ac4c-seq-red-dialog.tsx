import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAc4cCtRate, computeAc4cDeltaQc, computeAc4cRedMix, parseStrictFinite } from "../lib/ac4c-seq-red-calc";
type Tab = "ac4c-red-mix" | "ac4c-ct-rate" | "ac4c-delta-qc";
export function Ac4cSeqRedDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ac4c-red-mix");
  const [nSamp, setNSamp] = useState("4"); const [ct, setCt] = useState("36"); const [tr, setTr] = useState("18");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeAc4cRedMix({ nSamples: v }); }, [nSamp]);
  const cRes = useMemo(() => { const v = parseStrictFinite(ct); return v === null ? { ok: false as const, error: "C>T reads must be finite." } : computeAc4cCtRate({ ctReads: v }); }, [ct]);
  const dRes = useMemo(() => { const v = parseStrictFinite(tr); return v === null ? { ok: false as const, error: "Treated % must be finite." } : computeAc4cDeltaQc({ treatedPct: v }); }, [tr]);
  const active = tab === "ac4c-red-mix" ? mRes : tab === "ac4c-ct-rate" ? cRes : dRes;
  return (<Dialog open={open} onClose={onClose} title="ac4C-seq Reduction Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ac4c-red-mix", "NaCNBH3 Mix"], ["ac4c-ct-rate", "C>T Rate"], ["ac4c-delta-qc", "Delta QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ac4-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ac4c-red-mix" && <input data-testid="ac4-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "ac4c-ct-rate" && <input data-testid="ac4-ct" value={ct} onChange={(e) => setCt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "ac4c-delta-qc" && <input data-testid="ac4-tr" value={tr} onChange={(e) => setTr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="ac4-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ac4-output">{tab === "ac4c-red-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "ac4c-ct-rate" && cRes.ok && `CT=${cRes.ctPct.toFixed(2)}%`}{tab === "ac4c-delta-qc" && dRes.ok && `Delta=${dRes.deltaPct.toFixed(2)}%`}</div>{onCreateTable && <Button data-testid="ac4-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
