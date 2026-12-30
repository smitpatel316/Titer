import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeIclipCircQc, computeIclipL3Ligation, computeIclipUv254, parseStrictFinite } from "../lib/iclip-seq-cdna-calc";
type Tab = "iclip-uv-254" | "iclip-l3-ligation" | "iclip-circ-qc";
export function IclipSeqCdnaDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("iclip-uv-254");
  const [dose, setDose] = useState("150"); const [nSamp, setNSamp] = useState("4"); const [uniq, setUniq] = useState("420000");
  const uvRes = useMemo(() => { const v = parseStrictFinite(dose); return v === null ? { ok: false as const, error: "Dose must be finite." } : computeIclipUv254({ targetMjCm2: v }); }, [dose]);
  const ligRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeIclipL3Ligation({ nSamples: v }); }, [nSamp]);
  const qcRes = useMemo(() => { const v = parseStrictFinite(uniq); return v === null ? { ok: false as const, error: "Unique reads must be finite." } : computeIclipCircQc({ uniqueReads: v }); }, [uniq]);
  const active = tab === "iclip-uv-254" ? uvRes : tab === "iclip-l3-ligation" ? ligRes : qcRes;
  return (<Dialog open={open} onClose={onClose} title="iCLIP-seq cDNA Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["iclip-uv-254", "UV 254"], ["iclip-l3-ligation", "L3 Ligase"], ["iclip-circ-qc", "cDNA QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`icl-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "iclip-uv-254" && <input data-testid="icl-dose" value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "iclip-l3-ligation" && <input data-testid="icl-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "iclip-circ-qc" && <input data-testid="icl-uniq" value={uniq} onChange={(e) => setUniq(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="icl-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="icl-output">{tab === "iclip-uv-254" && uvRes.ok && `Time=${uvRes.exposureSec.toFixed(1)}s`}{tab === "iclip-l3-ligation" && ligRes.ok && `Total=${ligRes.totalUl.toFixed(1)}uL`}{tab === "iclip-circ-qc" && qcRes.ok && `Unique=${qcRes.uniquePct.toFixed(1)}%`}</div>{onCreateTable && <Button data-testid="icl-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
