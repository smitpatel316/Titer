import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSitEnrichQc, computeSitReproQc, computeSitRnpMix, parseStrictFinite } from "../lib/site-seq-offtarget-qc-calc";
type Tab = "sit-rnp-mix" | "sit-enrich-qc" | "sit-repro-qc";
export function SiteSeqOfftargetQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("sit-rnp-mix");
  const [nSamp, setNSamp] = useState("4"); const [overage, setOverage] = useState("1.1"); const [fold, setFold] = useState("15"); const [repro, setRepro] = useState("86");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); const ov = parseStrictFinite(overage); return v === null || ov === null ? { ok: false as const, error: "Samples and overage must be finite." } : computeSitRnpMix({ nSamples: v, overage: ov }); }, [nSamp, overage]);
  const eRes = useMemo(() => { const v = parseStrictFinite(fold); return v === null ? { ok: false as const, error: "Fold must be finite." } : computeSitEnrichQc({ enrichFold: v }); }, [fold]);
  const rRes = useMemo(() => { const v = parseStrictFinite(repro); return v === null ? { ok: false as const, error: "Reproducibility % must be finite." } : computeSitReproQc({ reproPct: v }); }, [repro]);
  const active = tab === "sit-rnp-mix" ? mRes : tab === "sit-enrich-qc" ? eRes : rRes;
  return (<Dialog open={open} onClose={onClose} title="SITE-seq Off-Target QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["sit-rnp-mix", "RNP Mix"], ["sit-enrich-qc", "Capture Fold"], ["sit-repro-qc", "Reproducibility"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`sit-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "sit-rnp-mix" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>Number of samples</span><input aria-label="Number of samples" data-testid="sit-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Overage factor</span><input aria-label="Overage factor" data-testid="sit-overage" value={overage} onChange={(e) => setOverage(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {tab === "sit-enrich-qc" && <label className="flex flex-col gap-1 text-secondary"><span>Selective capture fold</span><input aria-label="Selective capture fold" data-testid="sit-fold" value={fold} onChange={(e) => setFold(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "sit-repro-qc" && <label className="flex flex-col gap-1 text-secondary"><span>Replicate site overlap (%)</span><input aria-label="Replicate site overlap percent" data-testid="sit-repro" value={repro} onChange={(e) => setRepro(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="sit-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sit-output">{tab === "sit-rnp-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "sit-enrich-qc" && eRes.ok && `Fold=${eRes.enrichFold.toFixed(1)}x · ${eRes.status}`}{tab === "sit-repro-qc" && rRes.ok && `Repro=${rRes.reproPct.toFixed(1)}% · ${rRes.status}`}</div>{onCreateTable && <Button data-testid="sit-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
