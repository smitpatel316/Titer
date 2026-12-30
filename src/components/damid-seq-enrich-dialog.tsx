import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDamDpniMix, computeDamGatcQc, computeDamLog2Ratio, parseStrictFinite } from "../lib/damid-seq-enrich-calc";
type Tab = "dam-dpni-mix" | "dam-log2-ratio" | "dam-gatc-qc";
export function DamidSeqEnrichDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("dam-dpni-mix");
  const [nSamp, setNSamp] = useState("4"); const [dam, setDam] = useState("8"); const [cov, setCov] = useState("75"); const [ov, setOv] = useState("1.1"); const [ctrl, setCtrl] = useState("2");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeDamDpniMix({ nSamples: v, overage: parseStrictFinite(ov) ?? Number.NaN }); }, [nSamp, ov]);
  const rRes = useMemo(() => { const v = parseStrictFinite(dam); return v === null ? { ok: false as const, error: "Signal must be finite." } : computeDamLog2Ratio({ damSignal: v, ctrlSignal: parseStrictFinite(ctrl) ?? Number.NaN }); }, [dam, ctrl]);
  const qRes = useMemo(() => { const v = parseStrictFinite(cov); return v === null ? { ok: false as const, error: "Coverage % must be finite." } : computeDamGatcQc({ gatcCovPct: v }); }, [cov]);
  const active = tab === "dam-dpni-mix" ? mRes : tab === "dam-log2-ratio" ? rRes : qRes;
  return (<Dialog open={open} onClose={onClose} title="DamID-seq Enrichment Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["dam-dpni-mix", "DpnI Mix"], ["dam-log2-ratio", "log2 Ratio"], ["dam-gatc-qc", "GATC QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`dam-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "dam-dpni-mix" && <><input data-testid="dam-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="dam-ov" value={ov} onChange={(e) => setOv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "dam-log2-ratio" && <><input data-testid="dam-sig" value={dam} onChange={(e) => setDam(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="dam-ctrl" value={ctrl} onChange={(e) => setCtrl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "dam-gatc-qc" && <input data-testid="dam-cov" value={cov} onChange={(e) => setCov(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="dam-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dam-output">{tab === "dam-dpni-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "dam-log2-ratio" && rRes.ok && `log2R=${rRes.log2Ratio.toFixed(2)}`}{tab === "dam-gatc-qc" && qRes.ok && `GATC=${qRes.gatcCovPct.toFixed(1)}%`}</div>{onCreateTable && <Button data-testid="dam-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
