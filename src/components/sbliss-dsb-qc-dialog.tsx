import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSblIvtQc, computeSblLinkMix, computeSblUmiQc, parseStrictFinite } from "../lib/sbliss-dsb-qc-calc";
type Tab = "sbl-link-mix" | "sbl-ivt-qc" | "sbl-umi-qc";
export function SblissDsbQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("sbl-link-mix");
  const [nSamp, setNSamp] = useState("4"); const [overage, setOverage] = useState("1.1"); const [ivt, setIvt] = useState("1200"); const [umi, setUmi] = useState("54");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); const ov = parseStrictFinite(overage); return v === null || ov === null ? { ok: false as const, error: "Samples and overage must be finite." } : computeSblLinkMix({ nSamples: v, overage: ov }); }, [nSamp, overage]);
  const iRes = useMemo(() => { const v = parseStrictFinite(ivt); return v === null ? { ok: false as const, error: "IVT yield must be finite." } : computeSblIvtQc({ rnaYieldNg: v }); }, [ivt]);
  const uRes = useMemo(() => { const v = parseStrictFinite(umi); return v === null ? { ok: false as const, error: "UMI % must be finite." } : computeSblUmiQc({ uniqueUmiPct: v }); }, [umi]);
  const active = tab === "sbl-link-mix" ? mRes : tab === "sbl-ivt-qc" ? iRes : uRes;
  return (<Dialog open={open} onClose={onClose} title="sBLISS Suspension DSB QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["sbl-link-mix", "Linker Mix"], ["sbl-ivt-qc", "IVT Yield"], ["sbl-umi-qc", "UMI Complexity"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`sbl-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "sbl-link-mix" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>Number of samples</span><input aria-label="Number of samples" data-testid="sbl-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Overage factor</span><input aria-label="Overage factor" data-testid="sbl-overage" value={overage} onChange={(e) => setOverage(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {tab === "sbl-ivt-qc" && <label className="flex flex-col gap-1 text-secondary"><span>IVT RNA yield (ng)</span><input aria-label="IVT RNA yield nanograms" data-testid="sbl-ivt" value={ivt} onChange={(e) => setIvt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "sbl-umi-qc" && <label className="flex flex-col gap-1 text-secondary"><span>Unique DSB UMI rate (%)</span><input aria-label="Unique DSB UMI rate percent" data-testid="sbl-umi" value={umi} onChange={(e) => setUmi(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="sbl-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sbl-output">{tab === "sbl-link-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "sbl-ivt-qc" && iRes.ok && `IVT=${iRes.rnaYieldNg.toFixed(0)}ng · ${iRes.status}`}{tab === "sbl-umi-qc" && uRes.ok && `UMI=${uRes.uniqueUmiPct.toFixed(1)}% · ${uRes.status}`}</div>{onCreateTable && <Button data-testid="sbl-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
