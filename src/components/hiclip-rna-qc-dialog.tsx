import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHicHybQc, computeHicLigMix, computeHicUvQc, parseStrictFinite } from "../lib/hiclip-rna-qc-calc";
type Tab = "hic-lig-mix" | "hic-hyb-qc" | "hic-uv-qc";
export function HiclipRnaQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("hic-lig-mix");
  const [nSamp, setNSamp] = useState("4"); const [overage, setOverage] = useState("1.1"); const [hyb, setHyb] = useState("2.8"); const [uv, setUv] = useState("12");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); const ov = parseStrictFinite(overage); return v === null || ov === null ? { ok: false as const, error: "Samples and overage must be finite." } : computeHicLigMix({ nSamples: v, overage: ov }); }, [nSamp, overage]);
  const hRes = useMemo(() => { const v = parseStrictFinite(hyb); return v === null ? { ok: false as const, error: "Hybrid % must be finite." } : computeHicHybQc({ hybridPct: v }); }, [hyb]);
  const uRes = useMemo(() => { const v = parseStrictFinite(uv); return v === null ? { ok: false as const, error: "UV fold must be finite." } : computeHicUvQc({ uvEnrichFold: v }); }, [uv]);
  const active = tab === "hic-lig-mix" ? mRes : tab === "hic-hyb-qc" ? hRes : uRes;
  return (<Dialog open={open} onClose={onClose} title="hiCLIP RBP-RNA Duplex QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["hic-lig-mix", "Ligation Mix"], ["hic-hyb-qc", "Hybrid %"], ["hic-uv-qc", "UV Fold"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`hic-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "hic-lig-mix" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>Number of samples</span><input aria-label="Number of samples" data-testid="hic-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Overage factor</span><input aria-label="Overage factor" data-testid="hic-overage" value={overage} onChange={(e) => setOverage(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {tab === "hic-hyb-qc" && <label className="flex flex-col gap-1 text-secondary"><span>Chimeric hybrid reads (%)</span><input aria-label="Chimeric hybrid reads percent" data-testid="hic-hyb" value={hyb} onChange={(e) => setHyb(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "hic-uv-qc" && <label className="flex flex-col gap-1 text-secondary"><span>UV+ / UV- enrichment fold</span><input aria-label="UV enrichment fold" data-testid="hic-uv" value={uv} onChange={(e) => setUv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="hic-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hic-output">{tab === "hic-lig-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "hic-hyb-qc" && hRes.ok && `Hybrid=${hRes.hybridPct.toFixed(2)}% · ${hRes.status}`}{tab === "hic-uv-qc" && uRes.ok && `UV=${uRes.uvEnrichFold.toFixed(1)}x · ${uRes.status}`}</div>{onCreateTable && <Button data-testid="hic-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
