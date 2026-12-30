import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFaireEnrichRatio, computeFairePcMix, computeFaireXlinkQc, parseStrictFinite } from "../lib/faire-seq-enrich-calc";
type Tab = "faire-pc-mix" | "faire-enrich-ratio" | "faire-xlink-qc";
export function FaireSeqEnrichDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("faire-pc-mix");
  const [nSamp, setNSamp] = useState("4"); const [op, setOp] = useState("12"); const [xl, setXl] = useState("5");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeFairePcMix({ nSamples: v }); }, [nSamp]);
  const rRes = useMemo(() => { const v = parseStrictFinite(op); return v === null ? { ok: false as const, error: "Signal must be finite." } : computeFaireEnrichRatio({ openSignal: v }); }, [op]);
  const qRes = useMemo(() => { const v = parseStrictFinite(xl); return v === null ? { ok: false as const, error: "Time must be finite." } : computeFaireXlinkQc({ minCrosslink: v }); }, [xl]);
  const active = tab === "faire-pc-mix" ? mRes : tab === "faire-enrich-ratio" ? rRes : qRes;
  return (<Dialog open={open} onClose={onClose} title="FAIRE-seq Enrichment Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["faire-pc-mix", "PCI Mix"], ["faire-enrich-ratio", "Enrich Ratio"], ["faire-xlink-qc", "Xlink QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`fai-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "faire-pc-mix" && <input data-testid="fai-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "faire-enrich-ratio" && <input data-testid="fai-op" value={op} onChange={(e) => setOp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "faire-xlink-qc" && <input data-testid="fai-xl" value={xl} onChange={(e) => setXl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="fai-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="fai-output">{tab === "faire-pc-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "faire-enrich-ratio" && rRes.ok && `Ratio=${rRes.ratio.toFixed(2)}x`}{tab === "faire-xlink-qc" && qRes.ok && `Xlink=${qRes.minCrosslink.toFixed(1)}min`}</div>{onCreateTable && <Button data-testid="fai-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
