import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDscCapQc, computeDscPrecQc, computeDscTailMix, parseStrictFinite } from "../lib/dsbcapture-seq-qc-calc";
type Tab = "dsc-tail-mix" | "dsc-cap-qc" | "dsc-prec-qc";
export function DsbcaptureSeqQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("dsc-tail-mix");
  const [nSamp, setNSamp] = useState("4"); const [overage, setOverage] = useState("1.1"); const [fold, setFold] = useState("22"); const [prec, setPrec] = useState("82");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); const ov = parseStrictFinite(overage); return v === null || ov === null ? { ok: false as const, error: "Samples and overage must be finite." } : computeDscTailMix({ nSamples: v, overage: ov }); }, [nSamp, overage]);
  const cRes = useMemo(() => { const v = parseStrictFinite(fold); return v === null ? { ok: false as const, error: "Capture fold must be finite." } : computeDscCapQc({ captureFold: v }); }, [fold]);
  const pRes = useMemo(() => { const v = parseStrictFinite(prec); return v === null ? { ok: false as const, error: "Precision % must be finite." } : computeDscPrecQc({ singleNtPct: v }); }, [prec]);
  const active = tab === "dsc-tail-mix" ? mRes : tab === "dsc-cap-qc" ? cRes : pRes;
  return (<Dialog open={open} onClose={onClose} title="DSBCapture In-Situ DSB QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["dsc-tail-mix", "A-Tail Mix"], ["dsc-cap-qc", "Capture Fold"], ["dsc-prec-qc", "1-nt Precision"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`dsc-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "dsc-tail-mix" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>Number of samples</span><input aria-label="Number of samples" data-testid="dsc-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Overage factor</span><input aria-label="Overage factor" data-testid="dsc-overage" value={overage} onChange={(e) => setOverage(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {tab === "dsc-cap-qc" && <label className="flex flex-col gap-1 text-secondary"><span>P5 capture enrichment fold</span><input aria-label="P5 capture enrichment fold" data-testid="dsc-fold" value={fold} onChange={(e) => setFold(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "dsc-prec-qc" && <label className="flex flex-col gap-1 text-secondary"><span>Single-nt break precision (%)</span><input aria-label="Single nucleotide break precision percent" data-testid="dsc-prec" value={prec} onChange={(e) => setPrec(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="dsc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dsc-output">{tab === "dsc-tail-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "dsc-cap-qc" && cRes.ok && `Fold=${cRes.captureFold.toFixed(1)}x · ${cRes.status}`}{tab === "dsc-prec-qc" && pRes.ok && `Prec=${pRes.singleNtPct.toFixed(1)}% · ${pRes.status}`}</div>{onCreateTable && <Button data-testid="dsc-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
