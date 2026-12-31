import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSmfCooccQc, computeSmfMethPct, computeSmfMtaseMix, parseStrictFinite } from "../lib/smf-seq-footprint-calc";
type Tab = "smf-mtase-mix" | "smf-meth-pct" | "smf-coocc-qc";
export function SmfSeqFootprintDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("smf-mtase-mix");
  const [nSamp, setNSamp] = useState("4"); const [mr, setMr] = useState("62"); const [co, setCo] = useState("35"); const [ov, setOv] = useState("1.1"); const [tot, setTot] = useState("100");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeSmfMtaseMix({ nSamples: v, overage: parseStrictFinite(ov) ?? Number.NaN }); }, [nSamp, ov]);
  const pRes = useMemo(() => { const v = parseStrictFinite(mr); return v === null ? { ok: false as const, error: "Reads must be finite." } : computeSmfMethPct({ methReads: v, totalReads: parseStrictFinite(tot) ?? Number.NaN }); }, [mr, tot]);
  const qRes = useMemo(() => { const v = parseStrictFinite(co); return v === null ? { ok: false as const, error: "Co-occupancy % must be finite." } : computeSmfCooccQc({ cooccPct: v }); }, [co]);
  const active = tab === "smf-mtase-mix" ? mRes : tab === "smf-meth-pct" ? pRes : qRes;
  return (<Dialog open={open} onClose={onClose} title="SMF-seq Footprinting Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["smf-mtase-mix", "MTase Mix"], ["smf-meth-pct", "Meth %"], ["smf-coocc-qc", "Co-Occ QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`smf-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "smf-mtase-mix" && <><input data-testid="smf-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="smf-ov" value={ov} onChange={(e) => setOv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "smf-meth-pct" && <><input data-testid="smf-mr" value={mr} onChange={(e) => setMr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="smf-tot" value={tot} onChange={(e) => setTot(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "smf-coocc-qc" && <input data-testid="smf-co" value={co} onChange={(e) => setCo(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="smf-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="smf-output">{tab === "smf-mtase-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "smf-meth-pct" && pRes.ok && `Meth=${pRes.methPct.toFixed(2)}%`}{tab === "smf-coocc-qc" && qRes.ok && `CoOcc=${qRes.cooccPct.toFixed(1)}%`}</div>{onCreateTable && <Button data-testid="smf-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
