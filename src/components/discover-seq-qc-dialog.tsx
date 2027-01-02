import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDisBlenderQc, computeDisChipMix, computeDisEnrichQc, parseStrictFinite } from "../lib/discover-seq-qc-calc";
type Tab = "dis-chip-mix" | "dis-enrich-qc" | "dis-blender-qc";
export function DiscoverSeqQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("dis-chip-mix");
  const [nSamp, setNSamp] = useState("4"); const [overage, setOverage] = useState("1.1"); const [fold, setFold] = useState("12"); const [score, setScore] = useState("15");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); const ov = parseStrictFinite(overage); return v === null || ov === null ? { ok: false as const, error: "Samples and overage must be finite." } : computeDisChipMix({ nSamples: v, overage: ov }); }, [nSamp, overage]);
  const eRes = useMemo(() => { const v = parseStrictFinite(fold); return v === null ? { ok: false as const, error: "Fold must be finite." } : computeDisEnrichQc({ enrichFold: v }); }, [fold]);
  const bRes = useMemo(() => { const v = parseStrictFinite(score); return v === null ? { ok: false as const, error: "BLENDER score must be finite." } : computeDisBlenderQc({ blenderScore: v }); }, [score]);
  const active = tab === "dis-chip-mix" ? mRes : tab === "dis-enrich-qc" ? eRes : bRes;
  return (<Dialog open={open} onClose={onClose} title="DISCOVER-seq MRE11 QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["dis-chip-mix", "ChIP Mix"], ["dis-enrich-qc", "MRE11 Fold"], ["dis-blender-qc", "BLENDER"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`dis-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "dis-chip-mix" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>Number of samples</span><input aria-label="Number of samples" data-testid="dis-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Overage factor</span><input aria-label="Overage factor" data-testid="dis-overage" value={overage} onChange={(e) => setOverage(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {tab === "dis-enrich-qc" && <label className="flex flex-col gap-1 text-secondary"><span>MRE11 ChIP enrichment fold</span><input aria-label="MRE11 ChIP enrichment fold" data-testid="dis-fold" value={fold} onChange={(e) => setFold(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "dis-blender-qc" && <label className="flex flex-col gap-1 text-secondary"><span>BLENDER score</span><input aria-label="BLENDER score" data-testid="dis-score" value={score} onChange={(e) => setScore(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="dis-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dis-output">{tab === "dis-chip-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "dis-enrich-qc" && eRes.ok && `Fold=${eRes.enrichFold.toFixed(1)}x · ${eRes.status}`}{tab === "dis-blender-qc" && bRes.ok && `BLENDER=${bRes.blenderScore.toFixed(1)} · ${bRes.status}`}</div>{onCreateTable && <Button data-testid="dis-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
