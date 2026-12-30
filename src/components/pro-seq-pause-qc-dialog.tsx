import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePrpPauseIdx, computePrpRunonMix, computePrpSpikeQc, parseStrictFinite } from "../lib/pro-seq-pause-qc-calc";
type Tab = "prp-runon-mix" | "prp-pause-idx" | "prp-spike-qc";
export function ProSeqPauseQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("prp-runon-mix");
  const [nSamp, setNSamp] = useState("4"); const [prom, setProm] = useState("12"); const [sp, setSp] = useState("4");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computePrpRunonMix({ nSamples: v }); }, [nSamp]);
  const pRes = useMemo(() => { const v = parseStrictFinite(prom); return v === null ? { ok: false as const, error: "Promoter density must be finite." } : computePrpPauseIdx({ promoterDensity: v }); }, [prom]);
  const sRes = useMemo(() => { const v = parseStrictFinite(sp); return v === null ? { ok: false as const, error: "Spike reads must be finite." } : computePrpSpikeQc({ spikeReads: v }); }, [sp]);
  const active = tab === "prp-runon-mix" ? mRes : tab === "prp-pause-idx" ? pRes : sRes;
  return (<Dialog open={open} onClose={onClose} title="PRO-seq Pausing & Spike-in QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["prp-runon-mix", "Run-on Mix"], ["prp-pause-idx", "Pause Index"], ["prp-spike-qc", "Spike-in QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`prp-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "prp-runon-mix" && <input data-testid="prp-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "prp-pause-idx" && <input data-testid="prp-prom" value={prom} onChange={(e) => setProm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "prp-spike-qc" && <input data-testid="prp-sp" value={sp} onChange={(e) => setSp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="prp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="prp-output">{tab === "prp-runon-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "prp-pause-idx" && pRes.ok && `PI=${pRes.pausingIndex.toFixed(2)} · ${pRes.status}`}{tab === "prp-spike-qc" && sRes.ok && `Spike=${sRes.spikePct.toFixed(2)}% · ${sRes.status}`}</div>{onCreateTable && <Button data-testid="prp-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
