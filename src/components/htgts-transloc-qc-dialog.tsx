import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHtgCompQc, computeHtgJuncQc, computeHtgLamMix, parseStrictFinite } from "../lib/htgts-transloc-qc-calc";
type Tab = "htg-lam-mix" | "htg-junc-qc" | "htg-comp-qc";
export function HtgtsTranslocQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("htg-lam-mix");
  const [nSamp, setNSamp] = useState("4"); const [overage, setOverage] = useState("1.1"); const [junc, setJunc] = useState("18"); const [comp, setComp] = useState("12500");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); const ov = parseStrictFinite(overage); return v === null || ov === null ? { ok: false as const, error: "Samples and overage must be finite." } : computeHtgLamMix({ nSamples: v, overage: ov }); }, [nSamp, overage]);
  const jRes = useMemo(() => { const v = parseStrictFinite(junc); return v === null ? { ok: false as const, error: "Junction % must be finite." } : computeHtgJuncQc({ junctionPct: v }); }, [junc]);
  const cRes = useMemo(() => { const v = parseStrictFinite(comp); return v === null ? { ok: false as const, error: "Junction count must be finite." } : computeHtgCompQc({ uniqueJunctions: v }); }, [comp]);
  const active = tab === "htg-lam-mix" ? mRes : tab === "htg-junc-qc" ? jRes : cRes;
  return (<Dialog open={open} onClose={onClose} title="LAM-HTGTS Translocation QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["htg-lam-mix", "LAM-PCR Mix"], ["htg-junc-qc", "Junction %"], ["htg-comp-qc", "Complexity"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`htg-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "htg-lam-mix" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>Number of samples</span><input aria-label="Number of samples" data-testid="htg-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Overage factor</span><input aria-label="Overage factor" data-testid="htg-overage" value={overage} onChange={(e) => setOverage(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {tab === "htg-junc-qc" && <label className="flex flex-col gap-1 text-secondary"><span>Bait-prey junction capture (%)</span><input aria-label="Bait prey junction capture percent" data-testid="htg-junc" value={junc} onChange={(e) => setJunc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "htg-comp-qc" && <label className="flex flex-col gap-1 text-secondary"><span>Unique translocation junctions</span><input aria-label="Unique translocation junctions" data-testid="htg-comp" value={comp} onChange={(e) => setComp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="htg-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="htg-output">{tab === "htg-lam-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "htg-junc-qc" && jRes.ok && `Junc=${jRes.junctionPct.toFixed(1)}% · ${jRes.status}`}{tab === "htg-comp-qc" && cRes.ok && `Unique=${String(cRes.uniqueJunctions)} · ${cRes.status}`}</div>{onCreateTable && <Button data-testid="htg-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
