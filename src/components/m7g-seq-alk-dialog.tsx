import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeM7gCleavageRate, computeM7gDeltaQc, computeM7gRedMix, parseStrictFinite } from "../lib/m7g-seq-alk-calc";
type Tab = "m7g-red-mix" | "m7g-cleavage-rate" | "m7g-delta-qc";
export function M7gSeqAlkDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("m7g-red-mix");
  const [nSamp, setNSamp] = useState("4"); const [ov, setOv] = useState("1.1"); const [cl, setCl] = useState("45"); const [tot, setTot] = useState("200"); const [tr, setTr] = useState("22.5"); const [mk, setMk] = useState("2.5");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeM7gRedMix({ nSamples: v, overage: parseStrictFinite(ov) ?? NaN }); }, [nSamp, ov]);
  const cRes = useMemo(() => { const v = parseStrictFinite(cl); return v === null ? { ok: false as const, error: "Cleaved reads must be finite." } : computeM7gCleavageRate({ cleavedReads: v, totalReads: parseStrictFinite(tot) ?? NaN }); }, [cl, tot]);
  const dRes = useMemo(() => { const v = parseStrictFinite(tr); return v === null ? { ok: false as const, error: "Treated % must be finite." } : computeM7gDeltaQc({ treatedPct: v, mockPct: parseStrictFinite(mk) ?? NaN }); }, [tr, mk]);
  const active = tab === "m7g-red-mix" ? mRes : tab === "m7g-cleavage-rate" ? cRes : dRes;
  return (<Dialog open={open} onClose={onClose} title="m7G-seq Alk Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["m7g-red-mix", "NaBH4 Mix"], ["m7g-cleavage-rate", "Cleavage"], ["m7g-delta-qc", "Delta QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`m7g-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "m7g-red-mix" && <input data-testid="m7g-ov" value={ov} onChange={(e) => setOv(e.target.value)} placeholder="Overage (e.g. 1.1)" className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}{tab === "m7g-red-mix" && <input data-testid="m7g-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "m7g-cleavage-rate" && <input data-testid="m7g-tot" value={tot} onChange={(e) => setTot(e.target.value)} placeholder="Total reads" className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}{tab === "m7g-cleavage-rate" && <input data-testid="m7g-cl" value={cl} onChange={(e) => setCl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "m7g-delta-qc" && <input data-testid="m7g-mk" value={mk} onChange={(e) => setMk(e.target.value)} placeholder="Mock %" className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}{tab === "m7g-delta-qc" && <input data-testid="m7g-tr" value={tr} onChange={(e) => setTr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="m7g-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="m7g-output">{tab === "m7g-red-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "m7g-cleavage-rate" && cRes.ok && `Cleaved=${cRes.cleavagePct.toFixed(2)}%`}{tab === "m7g-delta-qc" && dRes.ok && `Delta=${dRes.deltaPct.toFixed(2)}%`}</div>{onCreateTable && <Button data-testid="m7g-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
