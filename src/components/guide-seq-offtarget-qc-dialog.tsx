import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGdsOdnMix, computeGdsOntargetQc, computeGdsSpecQc, parseStrictFinite } from "../lib/guide-seq-offtarget-qc-calc";
type Tab = "gds-odn-mix" | "gds-ontarget-qc" | "gds-spec-qc";
export function GuideSeqOfftargetQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("gds-odn-mix");
  const [nSamp, setNSamp] = useState("4"); const [integ, setInteg] = useState("32"); const [spec, setSpec] = useState("88");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeGdsOdnMix({ nSamples: v }); }, [nSamp]);
  const iRes = useMemo(() => { const v = parseStrictFinite(integ); return v === null ? { ok: false as const, error: "Integration % must be finite." } : computeGdsOntargetQc({ integrationPct: v }); }, [integ]);
  const sRes = useMemo(() => { const v = parseStrictFinite(spec); return v === null ? { ok: false as const, error: "Specificity % must be finite." } : computeGdsSpecQc({ onTargetReadPct: v }); }, [spec]);
  const active = tab === "gds-odn-mix" ? mRes : tab === "gds-ontarget-qc" ? iRes : sRes;
  return (<Dialog open={open} onClose={onClose} title="GUIDE-seq Off-Target QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["gds-odn-mix", "dsODN Mix"], ["gds-ontarget-qc", "Integration %"], ["gds-spec-qc", "Specificity %"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`gds-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "gds-odn-mix" && <label className="flex flex-col gap-1 text-secondary"><span>Number of samples</span><input aria-label="Number of samples" data-testid="gds-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "gds-ontarget-qc" && <label className="flex flex-col gap-1 text-secondary"><span>On-target dsODN integration (%)</span><input aria-label="On-target dsODN integration percent" data-testid="gds-integ" value={integ} onChange={(e) => setInteg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "gds-spec-qc" && <label className="flex flex-col gap-1 text-secondary"><span>On-target read share (%)</span><input aria-label="On-target read share percent" data-testid="gds-spec" value={spec} onChange={(e) => setSpec(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="gds-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gds-output">{tab === "gds-odn-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "gds-ontarget-qc" && iRes.ok && `Integ=${iRes.integrationPct.toFixed(1)}% · ${iRes.status}`}{tab === "gds-spec-qc" && sRes.ok && `Spec=${sRes.onTargetReadPct.toFixed(1)}% · ${sRes.status}`}</div>{onCreateTable && <Button data-testid="gds-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
