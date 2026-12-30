import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAtmMitoPct, computeAtmTn5Mix, computeAtmTssQc, parseStrictFinite } from "../lib/atac-mito-qc-calc-calc";
type Tab = "atm-tn5-mix" | "atm-mito-pct" | "atm-tss-qc";
export function AtacMitoQcCalcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("atm-tn5-mix");
  const [nSamp, setNSamp] = useState("4"); const [mito, setMito] = useState("12"); const [tss, setTss] = useState("9.5");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeAtmTn5Mix({ nSamples: v }); }, [nSamp]);
  const pRes = useMemo(() => { const v = parseStrictFinite(mito); return v === null ? { ok: false as const, error: "Mito reads must be finite." } : computeAtmMitoPct({ mitoReads: v }); }, [mito]);
  const tRes = useMemo(() => { const v = parseStrictFinite(tss); return v === null ? { ok: false as const, error: "TSS score must be finite." } : computeAtmTssQc({ tssScore: v }); }, [tss]);
  const active = tab === "atm-tn5-mix" ? mRes : tab === "atm-mito-pct" ? pRes : tRes;
  return (<Dialog open={open} onClose={onClose} title="ATAC-seq Mito & TSS QC Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["atm-tn5-mix", "Tn5 Mix"], ["atm-mito-pct", "Mito %"], ["atm-tss-qc", "TSS QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`atm-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "atm-tn5-mix" && <input data-testid="atm-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "atm-mito-pct" && <input data-testid="atm-mito" value={mito} onChange={(e) => setMito(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "atm-tss-qc" && <input data-testid="atm-tss" value={tss} onChange={(e) => setTss(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="atm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="atm-output">{tab === "atm-tn5-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "atm-mito-pct" && pRes.ok && `Mito=${pRes.mitoPct.toFixed(2)}% · ${pRes.status}`}{tab === "atm-tss-qc" && tRes.ok && `TSS=${tRes.tssScore.toFixed(1)} · ${tRes.status}`}</div>{onCreateTable && <Button data-testid="atm-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
