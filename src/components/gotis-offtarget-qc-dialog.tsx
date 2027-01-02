import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGotFacsQc, computeGotInjMix, computeGotSnvQc, parseStrictFinite } from "../lib/gotis-offtarget-qc-calc";
type Tab = "got-inj-mix" | "got-facs-qc" | "got-snv-qc";
export function GotisOfftargetQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("got-inj-mix");
  const [nSamp, setNSamp] = useState("4"); const [overage, setOverage] = useState("1.1"); const [purity, setPurity] = useState("97.5"); const [snv, setSnv] = useState("1.1");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); const ov = parseStrictFinite(overage); return v === null || ov === null ? { ok: false as const, error: "Samples and overage must be finite." } : computeGotInjMix({ nSamples: v, overage: ov }); }, [nSamp, overage]);
  const fRes = useMemo(() => { const v = parseStrictFinite(purity); return v === null ? { ok: false as const, error: "Purity % must be finite." } : computeGotFacsQc({ purityPct: v }); }, [purity]);
  const sRes = useMemo(() => { const v = parseStrictFinite(snv); return v === null ? { ok: false as const, error: "SNV fold must be finite." } : computeGotSnvQc({ snvFold: v }); }, [snv]);
  const active = tab === "got-inj-mix" ? mRes : tab === "got-facs-qc" ? fRes : sRes;
  return (<Dialog open={open} onClose={onClose} title="GOTI Embryo Off-Target QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["got-inj-mix", "Inject Mix"], ["got-facs-qc", "FACS Purity"], ["got-snv-qc", "SNV Burden"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`got-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "got-inj-mix" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>Number of injection batches</span><input aria-label="Number of injection batches" data-testid="got-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Overage factor</span><input aria-label="Overage factor" data-testid="got-overage" value={overage} onChange={(e) => setOverage(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {tab === "got-facs-qc" && <label className="flex flex-col gap-1 text-secondary"><span>FACS tdTomato+ sort purity (%)</span><input aria-label="FACS tdTomato sort purity percent" data-testid="got-purity" value={purity} onChange={(e) => setPurity(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "got-snv-qc" && <label className="flex flex-col gap-1 text-secondary"><span>De novo SNV fold vs Cre-only</span><input aria-label="De novo SNV fold versus Cre only" data-testid="got-snv" value={snv} onChange={(e) => setSnv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="got-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="got-output">{tab === "got-inj-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "got-facs-qc" && fRes.ok && `Purity=${fRes.purityPct.toFixed(1)}% · ${fRes.status}`}{tab === "got-snv-qc" && sRes.ok && `SNV=${sRes.snvFold.toFixed(2)}x · ${sRes.status}`}</div>{onCreateTable && <Button data-testid="got-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
