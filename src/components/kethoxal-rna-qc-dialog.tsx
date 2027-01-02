import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeKetClickQc, computeKetProbeMix, computeKetSsgQc, parseStrictFinite } from "../lib/kethoxal-rna-qc-calc";
type Tab = "ket-probe-mix" | "ket-click-qc" | "ket-ssg-qc";
export function KethoxalRnaQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ket-probe-mix");
  const [nSamp, setNSamp] = useState("4"); const [overage, setOverage] = useState("1.1"); const [cap, setCap] = useState("12"); const [fold, setFold] = useState("3.5");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); const ov = parseStrictFinite(overage); return v === null || ov === null ? { ok: false as const, error: "Samples and overage must be finite." } : computeKetProbeMix({ nSamples: v, overage: ov }); }, [nSamp, overage]);
  const cRes = useMemo(() => { const v = parseStrictFinite(cap); return v === null ? { ok: false as const, error: "Captured ng must be finite." } : computeKetClickQc({ capturedNg: v }); }, [cap]);
  const gRes = useMemo(() => { const v = parseStrictFinite(fold); return v === null ? { ok: false as const, error: "Fold must be finite." } : computeKetSsgQc({ gEnrichFold: v }); }, [fold]);
  const active = tab === "ket-probe-mix" ? mRes : tab === "ket-click-qc" ? cRes : gRes;
  return (<Dialog open={open} onClose={onClose} title="Kethoxal-seq RNA Probing QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ket-probe-mix", "Kethoxal Mix"], ["ket-click-qc", "Capture %"], ["ket-ssg-qc", "ssG Fold"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ket-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ket-probe-mix" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>Number of samples</span><input aria-label="Number of samples" data-testid="ket-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Overage factor</span><input aria-label="Overage factor" data-testid="ket-overage" value={overage} onChange={(e) => setOverage(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {tab === "ket-click-qc" && <label className="flex flex-col gap-1 text-secondary"><span>Captured RNA (ng per 100 ng input)</span><input aria-label="Captured RNA ng" data-testid="ket-cap" value={cap} onChange={(e) => setCap(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "ket-ssg-qc" && <label className="flex flex-col gap-1 text-secondary"><span>Single-stranded G fold enrichment</span><input aria-label="Single-stranded G fold enrichment" data-testid="ket-fold" value={fold} onChange={(e) => setFold(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="ket-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ket-output">{tab === "ket-probe-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "ket-click-qc" && cRes.ok && `Capture=${cRes.capturePct.toFixed(2)}% · ${cRes.status}`}{tab === "ket-ssg-qc" && gRes.ok && `ssG=${gRes.gEnrichFold.toFixed(2)}x · ${gRes.status}`}</div>{onCreateTable && <Button data-testid="ket-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
