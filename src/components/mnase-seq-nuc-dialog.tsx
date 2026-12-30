import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMnaseDigestMix, computeMnaseFragQc, computeMnaseMonoPct, parseStrictFinite } from "../lib/mnase-seq-nuc-calc";
type Tab = "mnase-digest-mix" | "mnase-mono-pct" | "mnase-frag-qc";
export function MnaseSeqNucDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("mnase-digest-mix");
  const [nSamp, setNSamp] = useState("4"); const [mo, setMo] = useState("82"); const [bp, setBp] = useState("147");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeMnaseDigestMix({ nSamples: v }); }, [nSamp]);
  const pRes = useMemo(() => { const v = parseStrictFinite(mo); return v === null ? { ok: false as const, error: "Reads must be finite." } : computeMnaseMonoPct({ monoReads: v }); }, [mo]);
  const qRes = useMemo(() => { const v = parseStrictFinite(bp); return v === null ? { ok: false as const, error: "Peak bp must be finite." } : computeMnaseFragQc({ peakBp: v }); }, [bp]);
  const active = tab === "mnase-digest-mix" ? mRes : tab === "mnase-mono-pct" ? pRes : qRes;
  return (<Dialog open={open} onClose={onClose} title="MNase-seq Nucleosome Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["mnase-digest-mix", "Digest Mix"], ["mnase-mono-pct", "Mono %"], ["mnase-frag-qc", "Frag QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`mns-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "mnase-digest-mix" && <input data-testid="mns-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "mnase-mono-pct" && <input data-testid="mns-mo" value={mo} onChange={(e) => setMo(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "mnase-frag-qc" && <input data-testid="mns-bp" value={bp} onChange={(e) => setBp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="mns-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mns-output">{tab === "mnase-digest-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "mnase-mono-pct" && pRes.ok && `Mono=${pRes.monoPct.toFixed(2)}%`}{tab === "mnase-frag-qc" && qRes.ok && `Peak=${qRes.peakBp.toFixed(0)}bp`}</div>{onCreateTable && <Button data-testid="mns-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
