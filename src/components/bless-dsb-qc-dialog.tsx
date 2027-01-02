import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBlsBluntMix, computeBlsCapQc, computeBlsSnrQc, parseStrictFinite } from "../lib/bless-dsb-qc-calc";
type Tab = "bls-blunt-mix" | "bls-cap-qc" | "bls-snr-qc";
export function BlessDsbQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("bls-blunt-mix");
  const [nSamp, setNSamp] = useState("4"); const [overage, setOverage] = useState("1.1"); const [fold, setFold] = useState("18"); const [snr, setSnr] = useState("8.5");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); const ov = parseStrictFinite(overage); return v === null || ov === null ? { ok: false as const, error: "Samples and overage must be finite." } : computeBlsBluntMix({ nSamples: v, overage: ov }); }, [nSamp, overage]);
  const cRes = useMemo(() => { const v = parseStrictFinite(fold); return v === null ? { ok: false as const, error: "Fold must be finite." } : computeBlsCapQc({ enrichFold: v }); }, [fold]);
  const sRes = useMemo(() => { const v = parseStrictFinite(snr); return v === null ? { ok: false as const, error: "SNR must be finite." } : computeBlsSnrQc({ dsbSnr: v }); }, [snr]);
  const active = tab === "bls-blunt-mix" ? mRes : tab === "bls-cap-qc" ? cRes : sRes;
  return (<Dialog open={open} onClose={onClose} title="BLESS DNA DSB Mapping QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["bls-blunt-mix", "Blunt Mix"], ["bls-cap-qc", "Capture Fold"], ["bls-snr-qc", "DSB SNR"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`bls-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "bls-blunt-mix" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>Number of samples</span><input aria-label="Number of samples" data-testid="bls-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Overage factor</span><input aria-label="Overage factor" data-testid="bls-overage" value={overage} onChange={(e) => setOverage(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {tab === "bls-cap-qc" && <label className="flex flex-col gap-1 text-secondary"><span>Streptavidin enrichment fold</span><input aria-label="Streptavidin enrichment fold" data-testid="bls-fold" value={fold} onChange={(e) => setFold(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "bls-snr-qc" && <label className="flex flex-col gap-1 text-secondary"><span>DSB signal-to-background ratio</span><input aria-label="DSB signal to background ratio" data-testid="bls-snr" value={snr} onChange={(e) => setSnr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="bls-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bls-output">{tab === "bls-blunt-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "bls-cap-qc" && cRes.ok && `Fold=${cRes.enrichFold.toFixed(1)}x · ${cRes.status}`}{tab === "bls-snr-qc" && sRes.ok && `SNR=${sRes.dsbSnr.toFixed(2)} · ${sRes.status}`}</div>{onCreateTable && <Button data-testid="bls-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
