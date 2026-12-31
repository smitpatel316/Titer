import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSlmBgQc, computeSlmIaaMix, computeSlmTcQc, parseStrictFinite } from "../lib/slam-seq-conv-qc-calc";
type Tab = "slm-iaa-mix" | "slm-tc-qc" | "slm-bg-qc";
export function SlamSeqConvQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("slm-iaa-mix");
  const [nSamp, setNSamp] = useState("4"); const [tc, setTc] = useState("2.8"); const [bg, setBg] = useState("0.08"); const [ov, setOv] = useState("1.1");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); const o = parseStrictFinite(ov); return v === null || o === null ? { ok: false as const, error: "Samples and overage must be finite." } : computeSlmIaaMix({ nSamples: v, overage: o }); }, [nSamp, ov]);
  const tRes = useMemo(() => { const v = parseStrictFinite(tc); return v === null ? { ok: false as const, error: "T>C % must be finite." } : computeSlmTcQc({ tcRatePct: v }); }, [tc]);
  const bRes = useMemo(() => { const v = parseStrictFinite(bg); return v === null ? { ok: false as const, error: "Background % must be finite." } : computeSlmBgQc({ nonTcRatePct: v }); }, [bg]);
  const active = tab === "slm-iaa-mix" ? mRes : tab === "slm-tc-qc" ? tRes : bRes;
  return (<Dialog open={open} onClose={onClose} title="SLAM-seq Alkylation & T>C QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["slm-iaa-mix", "IAA Mix"], ["slm-tc-qc", "T>C %"], ["slm-bg-qc", "Background"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`slm-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "slm-iaa-mix" && <><input data-testid="slm-nsamp" aria-label="Samples" placeholder="Samples" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="slm-ov" aria-label="Overage factor (1.1 = +10%)" placeholder="Overage factor (1.1 = +10%)" value={ov} onChange={(e) => setOv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "slm-tc-qc" && <input aria-label="T>C rate %" data-testid="slm-tc" value={tc} onChange={(e) => setTc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "slm-bg-qc" && <input aria-label="Background non-T>C %" data-testid="slm-bg" value={bg} onChange={(e) => setBg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="slm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="slm-output">{tab === "slm-iaa-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "slm-tc-qc" && tRes.ok && `T>C=${tRes.tcRatePct.toFixed(2)}% · ${tRes.status}`}{tab === "slm-bg-qc" && bRes.ok && `BG=${bRes.nonTcRatePct.toFixed(3)}% · ${bRes.status}`}</div>{onCreateTable && <Button data-testid="slm-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
