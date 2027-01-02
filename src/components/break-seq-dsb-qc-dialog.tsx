import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBrkDinQc, computeBrkOvlpQc, computeBrkPlugMix, parseStrictFinite } from "../lib/break-seq-dsb-qc-calc";
type Tab = "brk-plug-mix" | "brk-din-qc" | "brk-ovlp-qc";
export function BreakSeqDsbQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("brk-plug-mix");
  const [nSamp, setNSamp] = useState("4"); const [overage, setOverage] = useState("1.1"); const [din, setDin] = useState("8.4"); const [ovlp, setOvlp] = useState("72");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); const ov = parseStrictFinite(overage); return v === null || ov === null ? { ok: false as const, error: "Samples and overage must be finite." } : computeBrkPlugMix({ nSamples: v, overage: ov }); }, [nSamp, overage]);
  const dRes = useMemo(() => { const v = parseStrictFinite(din); return v === null ? { ok: false as const, error: "DIN must be finite." } : computeBrkDinQc({ dinScore: v }); }, [din]);
  const oRes = useMemo(() => { const v = parseStrictFinite(ovlp); return v === null ? { ok: false as const, error: "Overlap % must be finite." } : computeBrkOvlpQc({ overlapPct: v }); }, [ovlp]);
  const active = tab === "brk-plug-mix" ? mRes : tab === "brk-din-qc" ? dRes : oRes;
  return (<Dialog open={open} onClose={onClose} title="Break-seq Agarose-Plug DSB QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["brk-plug-mix", "In-Gel Mix"], ["brk-din-qc", "Plug DIN"], ["brk-ovlp-qc", "Peak Overlap"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`brk-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "brk-plug-mix" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>Number of samples</span><input aria-label="Number of samples" data-testid="brk-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Overage factor</span><input aria-label="Overage factor" data-testid="brk-overage" value={overage} onChange={(e) => setOverage(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {tab === "brk-din-qc" && <label className="flex flex-col gap-1 text-secondary"><span>Plug DNA Integrity Number (DIN 1-10)</span><input aria-label="Plug DNA Integrity Number" data-testid="brk-din" value={din} onChange={(e) => setDin(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "brk-ovlp-qc" && <label className="flex flex-col gap-1 text-secondary"><span>Replicate peak overlap (%)</span><input aria-label="Replicate peak overlap percent" data-testid="brk-ovlp" value={ovlp} onChange={(e) => setOvlp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="brk-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="brk-output">{tab === "brk-plug-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "brk-din-qc" && dRes.ok && `DIN=${dRes.dinScore.toFixed(1)} · ${dRes.status}`}{tab === "brk-ovlp-qc" && oRes.ok && `Overlap=${oRes.overlapPct.toFixed(1)}% · ${oRes.status}`}</div>{onCreateTable && <Button data-testid="brk-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
