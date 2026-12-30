import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeM1aAlkbDelta, computeM1aDimrothMix, computeM1aRtMismatch, parseStrictFinite } from "../lib/m1a-seq-rt-calc";
type Tab = "m1a-dimroth-mix" | "m1a-rt-mismatch" | "m1a-alkb-delta";
export function M1aSeqRtDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("m1a-dimroth-mix");
  const [nSamp, setNSamp] = useState("4"); const [mm, setMm] = useState("30"); const [un, setUn] = useState("24");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeM1aDimrothMix({ nSamples: v }); }, [nSamp]);
  const rRes = useMemo(() => { const v = parseStrictFinite(mm); return v === null ? { ok: false as const, error: "Reads must be finite." } : computeM1aRtMismatch({ mismatchReads: v }); }, [mm]);
  const dRes = useMemo(() => { const v = parseStrictFinite(un); return v === null ? { ok: false as const, error: "Untreated % must be finite." } : computeM1aAlkbDelta({ untreatedPct: v }); }, [un]);
  const active = tab === "m1a-dimroth-mix" ? mRes : tab === "m1a-rt-mismatch" ? rRes : dRes;
  return (<Dialog open={open} onClose={onClose} title="m1A-seq RT Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["m1a-dimroth-mix", "Dimroth"], ["m1a-rt-mismatch", "RT Signal"], ["m1a-alkb-delta", "AlkB Delta"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`m1a-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "m1a-dimroth-mix" && <input data-testid="m1a-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "m1a-rt-mismatch" && <input data-testid="m1a-mm" value={mm} onChange={(e) => setMm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "m1a-alkb-delta" && <input data-testid="m1a-un" value={un} onChange={(e) => setUn(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="m1a-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="m1a-output">{tab === "m1a-dimroth-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "m1a-rt-mismatch" && rRes.ok && `Signal=${rRes.signalPct.toFixed(2)}%`}{tab === "m1a-alkb-delta" && dRes.ok && `Delta=${dRes.deltaPct.toFixed(2)}%`}</div>{onCreateTable && <Button data-testid="m1a-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
