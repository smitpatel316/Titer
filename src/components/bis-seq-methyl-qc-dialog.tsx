import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBisConvMix, computeBisCpgQc, computeBisLambdaConv, parseStrictFinite } from "../lib/bis-seq-methyl-qc-calc";
type Tab = "bis-conv-mix" | "bis-lambda-conv" | "bis-cpg-qc";
export function BisSeqMethylQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("bis-conv-mix");
  const [nSamp, setNSamp] = useState("4"); const [ct, setCt] = useState("992"); const [cv, setCv] = useState("99.2"); const [ov, setOv] = useState("1.1"); const [tot, setTot] = useState("1000");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeBisConvMix({ nSamples: v, overage: parseStrictFinite(ov) ?? Number.NaN }); }, [nSamp, ov]);
  const lRes = useMemo(() => { const v = parseStrictFinite(ct); return v === null ? { ok: false as const, error: "Reads must be finite." } : computeBisLambdaConv({ ctReads: v, totalReads: parseStrictFinite(tot) ?? Number.NaN }); }, [ct, tot]);
  const qRes = useMemo(() => { const v = parseStrictFinite(cv); return v === null ? { ok: false as const, error: "Conv % must be finite." } : computeBisCpgQc({ convPct: v }); }, [cv]);
  const active = tab === "bis-conv-mix" ? mRes : tab === "bis-lambda-conv" ? lRes : qRes;
  return (<Dialog open={open} onClose={onClose} title="Bisulfite-seq Methylation QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["bis-conv-mix", "Conv Mix"], ["bis-lambda-conv", "Lambda %"], ["bis-cpg-qc", "CpG QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`bis-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "bis-conv-mix" && <><input data-testid="bis-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="bis-ov" value={ov} onChange={(e) => setOv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "bis-lambda-conv" && <><input data-testid="bis-ct" value={ct} onChange={(e) => setCt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="bis-tot" value={tot} onChange={(e) => setTot(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "bis-cpg-qc" && <input data-testid="bis-cv" value={cv} onChange={(e) => setCv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="bis-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bis-output">{tab === "bis-conv-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "bis-lambda-conv" && lRes.ok && `Conv=${lRes.convPct.toFixed(2)}%`}{tab === "bis-cpg-qc" && qRes.ok && `QC=${qRes.convPct.toFixed(2)}%`}</div>{onCreateTable && <Button data-testid="bis-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
