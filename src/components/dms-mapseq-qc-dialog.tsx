import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDmsAcQc, computeDmsGuQc, computeDmsProbeMix, parseStrictFinite } from "../lib/dms-mapseq-qc-calc";
type Tab = "dms-probe-mix" | "dms-ac-qc" | "dms-gu-qc";
export function DmsMapseqQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("dms-probe-mix");
  const [nSamp, setNSamp] = useState("4"); const [overage, setOverage] = useState("1.1"); const [ac, setAc] = useState("2.4"); const [gu, setGu] = useState("0.15");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); const ov = parseStrictFinite(overage); return v === null || ov === null ? { ok: false as const, error: "Samples and overage must be finite." } : computeDmsProbeMix({ nSamples: v, overage: ov }); }, [nSamp, overage]);
  const aRes = useMemo(() => { const v = parseStrictFinite(ac); return v === null ? { ok: false as const, error: "A/C % must be finite." } : computeDmsAcQc({ acMutPct: v }); }, [ac]);
  const gRes = useMemo(() => { const v = parseStrictFinite(gu); return v === null ? { ok: false as const, error: "G/U % must be finite." } : computeDmsGuQc({ guBgPct: v }); }, [gu]);
  const active = tab === "dms-probe-mix" ? mRes : tab === "dms-ac-qc" ? aRes : gRes;
  return (<Dialog open={open} onClose={onClose} title="DMS-MaPseq RNA Probing QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["dms-probe-mix", "DMS Mix"], ["dms-ac-qc", "A/C Rate"], ["dms-gu-qc", "G/U BG"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`dms-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "dms-probe-mix" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>Number of samples</span><input aria-label="Number of samples" data-testid="dms-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Overage factor</span><input aria-label="Overage factor" data-testid="dms-overage" value={overage} onChange={(e) => setOverage(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {tab === "dms-ac-qc" && <label className="flex flex-col gap-1 text-secondary"><span>A/C mutation rate (%)</span><input aria-label="A/C mutation rate percent" data-testid="dms-ac" value={ac} onChange={(e) => setAc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "dms-gu-qc" && <label className="flex flex-col gap-1 text-secondary"><span>G/U background rate (%)</span><input aria-label="G/U background rate percent" data-testid="dms-gu" value={gu} onChange={(e) => setGu(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="dms-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dms-output">{tab === "dms-probe-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "dms-ac-qc" && aRes.ok && `A/C=${aRes.acMutPct.toFixed(2)}% · ${aRes.status}`}{tab === "dms-gu-qc" && gRes.ok && `G/U=${gRes.guBgPct.toFixed(3)}% · ${gRes.status}`}</div>{onCreateTable && <Button data-testid="dms-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
