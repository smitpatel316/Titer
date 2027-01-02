import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCirEnrichQc, computeCirExoQc, computeCirLigMix, parseStrictFinite } from "../lib/circle-seq-qc-calc";
type Tab = "cir-lig-mix" | "cir-exo-qc" | "cir-enrich-qc";
export function CircleSeqQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("cir-lig-mix");
  const [nSamp, setNSamp] = useState("4"); const [overage, setOverage] = useState("1.1"); const [exo, setExo] = useState("95"); const [fold, setFold] = useState("24");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); const ov = parseStrictFinite(overage); return v === null || ov === null ? { ok: false as const, error: "Samples and overage must be finite." } : computeCirLigMix({ nSamples: v, overage: ov }); }, [nSamp, overage]);
  const eRes = useMemo(() => { const v = parseStrictFinite(exo); return v === null ? { ok: false as const, error: "Removal % must be finite." } : computeCirExoQc({ removalPct: v }); }, [exo]);
  const fRes = useMemo(() => { const v = parseStrictFinite(fold); return v === null ? { ok: false as const, error: "Fold must be finite." } : computeCirEnrichQc({ enrichFold: v }); }, [fold]);
  const active = tab === "cir-lig-mix" ? mRes : tab === "cir-exo-qc" ? eRes : fRes;
  return (<Dialog open={open} onClose={onClose} title="CIRCLE-seq Off-Target QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["cir-lig-mix", "Circularize Mix"], ["cir-exo-qc", "Exo Removal"], ["cir-enrich-qc", "Enrichment"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`cir-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "cir-lig-mix" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>Number of samples</span><input aria-label="Number of samples" data-testid="cir-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Overage factor</span><input aria-label="Overage factor" data-testid="cir-overage" value={overage} onChange={(e) => setOverage(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {tab === "cir-exo-qc" && <label className="flex flex-col gap-1 text-secondary"><span>Linear DNA removal (%)</span><input aria-label="Linear DNA removal percent" data-testid="cir-exo" value={exo} onChange={(e) => setExo(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "cir-enrich-qc" && <label className="flex flex-col gap-1 text-secondary"><span>On-target enrichment fold</span><input aria-label="On-target enrichment fold" data-testid="cir-fold" value={fold} onChange={(e) => setFold(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="cir-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cir-output">{tab === "cir-lig-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "cir-exo-qc" && eRes.ok && `Exo=${eRes.removalPct.toFixed(1)}% · ${eRes.status}`}{tab === "cir-enrich-qc" && fRes.ok && `Fold=${fRes.enrichFold.toFixed(1)}x · ${fRes.status}`}</div>{onCreateTable && <Button data-testid="cir-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
