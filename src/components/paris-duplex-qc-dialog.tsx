import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeParAmtMix, computeParChimQc, computeParGelQc, parseStrictFinite } from "../lib/paris-duplex-qc-calc";
type Tab = "par-amt-mix" | "par-gel-qc" | "par-chim-qc";
export function ParisDuplexQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("par-amt-mix");
  const [nSamp, setNSamp] = useState("4"); const [overage, setOverage] = useState("1.1"); const [rec, setRec] = useState("5"); const [gap, setGap] = useState("4.5");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); const ov = parseStrictFinite(overage); return v === null || ov === null ? { ok: false as const, error: "Samples and overage must be finite." } : computeParAmtMix({ nSamples: v, overage: ov }); }, [nSamp, overage]);
  const gRes = useMemo(() => { const v = parseStrictFinite(rec); return v === null ? { ok: false as const, error: "Recovered ng must be finite." } : computeParGelQc({ recoveredNg: v }); }, [rec]);
  const cRes = useMemo(() => { const v = parseStrictFinite(gap); return v === null ? { ok: false as const, error: "Gapped % must be finite." } : computeParChimQc({ gappedPct: v }); }, [gap]);
  const active = tab === "par-amt-mix" ? mRes : tab === "par-gel-qc" ? gRes : cRes;
  return (<Dialog open={open} onClose={onClose} title="PARIS RNA Duplex Crosslinking QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["par-amt-mix", "AMT Mix"], ["par-gel-qc", "2D-Gel %"], ["par-chim-qc", "Chimeric %"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`par-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "par-amt-mix" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>Number of samples</span><input aria-label="Number of samples" data-testid="par-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Overage factor</span><input aria-label="Overage factor" data-testid="par-overage" value={overage} onChange={(e) => setOverage(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {tab === "par-gel-qc" && <label className="flex flex-col gap-1 text-secondary"><span>2D-gel recovered RNA (ng per 100 ng input)</span><input aria-label="2D-gel recovered RNA ng" data-testid="par-rec" value={rec} onChange={(e) => setRec(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "par-chim-qc" && <label className="flex flex-col gap-1 text-secondary"><span>Gapped chimeric reads (%)</span><input aria-label="Gapped chimeric reads percent" data-testid="par-gap" value={gap} onChange={(e) => setGap(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="par-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="par-output">{tab === "par-amt-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "par-gel-qc" && gRes.ok && `Recovery=${gRes.recoveryPct.toFixed(2)}% · ${gRes.status}`}{tab === "par-chim-qc" && cRes.ok && `Chimeric=${cRes.gappedPct.toFixed(2)}% · ${cRes.status}`}</div>{onCreateTable && <Button data-testid="par-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
