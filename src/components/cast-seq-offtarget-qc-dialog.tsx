import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCstHotQc, computeCstLmpcrMix, computeCstSensQc, parseStrictFinite } from "../lib/cast-seq-offtarget-qc-calc";
type Tab = "cst-lmpcr-mix" | "cst-hot-qc" | "cst-sens-qc";
export function CastSeqOfftargetQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("cst-lmpcr-mix");
  const [nSamp, setNSamp] = useState("4"); const [overage, setOverage] = useState("1.1"); const [fold, setFold] = useState("28"); const [lod, setLod] = useState("0.05");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); const ov = parseStrictFinite(overage); return v === null || ov === null ? { ok: false as const, error: "Samples and overage must be finite." } : computeCstLmpcrMix({ nSamples: v, overage: ov }); }, [nSamp, overage]);
  const hRes = useMemo(() => { const v = parseStrictFinite(fold); return v === null ? { ok: false as const, error: "Fold must be finite." } : computeCstHotQc({ hotspotFold: v }); }, [fold]);
  const sRes = useMemo(() => { const v = parseStrictFinite(lod); return v === null ? { ok: false as const, error: "LoD % must be finite." } : computeCstSensQc({ limitDetectPct: v }); }, [lod]);
  const active = tab === "cst-lmpcr-mix" ? mRes : tab === "cst-hot-qc" ? hRes : sRes;
  return (<Dialog open={open} onClose={onClose} title="CAST-Seq Chromosomal Aberration QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["cst-lmpcr-mix", "LM-PCR Mix"], ["cst-hot-qc", "Hotspot Fold"], ["cst-sens-qc", "Aberration LoD"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`cst-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "cst-lmpcr-mix" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>Number of samples</span><input aria-label="Number of samples" data-testid="cst-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Overage factor</span><input aria-label="Overage factor" data-testid="cst-overage" value={overage} onChange={(e) => setOverage(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {tab === "cst-hot-qc" && <label className="flex flex-col gap-1 text-secondary"><span>Translocation hotspot fold</span><input aria-label="Translocation hotspot fold" data-testid="cst-fold" value={fold} onChange={(e) => setFold(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "cst-sens-qc" && <label className="flex flex-col gap-1 text-secondary"><span>Chromosomal aberration LoD (%)</span><input aria-label="Chromosomal aberration limit of detection percent" data-testid="cst-lod" value={lod} onChange={(e) => setLod(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="cst-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cst-output">{tab === "cst-lmpcr-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "cst-hot-qc" && hRes.ok && `Fold=${hRes.hotspotFold.toFixed(1)}x · ${hRes.status}`}{tab === "cst-sens-qc" && sRes.ok && `LoD=${sRes.limitDetectPct.toFixed(3)}% · ${sRes.status}`}</div>{onCreateTable && <Button data-testid="cst-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
