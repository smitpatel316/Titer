import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHm5cConvQc, computeHm5cDiffCalc, computeHm5cOxbsMix, parseStrictFinite } from "../lib/hm5c-seq-bs-calc";
type Tab = "hm5c-oxbs-mix" | "hm5c-diff-calc" | "hm5c-conv-qc";
export function Hm5cSeqBsDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("hm5c-oxbs-mix");
  const [nSamp, setNSamp] = useState("4"); const [ov, setOv] = useState("1.1"); const [bs, setBs] = useState("65"); const [ox, setOx] = useState("45"); const [conv, setConv] = useState("94");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeHm5cOxbsMix({ nSamples: v, overage: parseStrictFinite(ov) ?? NaN }); }, [nSamp, ov]);
  const dRes = useMemo(() => { const v = parseStrictFinite(bs); return v === null ? { ok: false as const, error: "BS% must be finite." } : computeHm5cDiffCalc({ bsPct: v, oxbsPct: parseStrictFinite(ox) ?? NaN }); }, [bs, ox]);
  const cRes = useMemo(() => { const v = parseStrictFinite(conv); return v === null ? { ok: false as const, error: "Conv% must be finite." } : computeHm5cConvQc({ convPct: v }); }, [conv]);
  const active = tab === "hm5c-oxbs-mix" ? mRes : tab === "hm5c-diff-calc" ? dRes : cRes;
  return (<Dialog open={open} onClose={onClose} title="5hmC oxBS Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["hm5c-oxbs-mix", "oxBS Mix"], ["hm5c-diff-calc", "5hmC Diff"], ["hm5c-conv-qc", "Conv QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`hm5-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "hm5c-oxbs-mix" && <input aria-label="Overage" data-testid="hm5-ov" value={ov} onChange={(e) => setOv(e.target.value)} placeholder="Overage (e.g. 1.1)" className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}{tab === "hm5c-oxbs-mix" && <input aria-label="Samples" data-testid="hm5-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "hm5c-diff-calc" && <input aria-label="oxBS %" data-testid="hm5-ox" value={ox} onChange={(e) => setOx(e.target.value)} placeholder="oxBS %" className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}{tab === "hm5c-diff-calc" && <input aria-label="BS %" data-testid="hm5-bs" value={bs} onChange={(e) => setBs(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "hm5c-conv-qc" && <input aria-label="Conversion %" data-testid="hm5-conv" value={conv} onChange={(e) => setConv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="hm5-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hm5-output">{tab === "hm5c-oxbs-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "hm5c-diff-calc" && dRes.ok && `5hmC=${dRes.hmcPct.toFixed(2)}%`}{tab === "hm5c-conv-qc" && cRes.ok && `Conv=${cRes.convPct.toFixed(1)}%`}</div>{onCreateTable && <Button data-testid="hm5-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
