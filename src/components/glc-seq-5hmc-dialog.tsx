import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGlcBgtMix, computeGlcProtPct, computeGlcSpikeQc, parseStrictFinite } from "../lib/glc-seq-5hmc-calc";
type Tab = "glc-bgt-mix" | "glc-prot-pct" | "glc-spike-qc";
export function GlcSeq5hmcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("glc-bgt-mix");
  const [nSamp, setNSamp] = useState("4"); const [pr, setPr] = useState("88"); const [pct, setPct] = useState("88"); const [ov, setOv] = useState("1.1"); const [tot, setTot] = useState("100");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeGlcBgtMix({ nSamples: v, overage: parseStrictFinite(ov) ?? Number.NaN }); }, [nSamp, ov]);
  const pRes = useMemo(() => { const v = parseStrictFinite(pr); return v === null ? { ok: false as const, error: "Reads must be finite." } : computeGlcProtPct({ protReads: v, totalReads: parseStrictFinite(tot) ?? Number.NaN }); }, [pr, tot]);
  const sRes = useMemo(() => { const v = parseStrictFinite(pct); return v === null ? { ok: false as const, error: "Protection % must be finite." } : computeGlcSpikeQc({ protPct: v }); }, [pct]);
  const active = tab === "glc-bgt-mix" ? mRes : tab === "glc-prot-pct" ? pRes : sRes;
  return (<Dialog open={open} onClose={onClose} title="5hmC β-GT Glucosylation Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["glc-bgt-mix", "β-GT Mix"], ["glc-prot-pct", "Prot %"], ["glc-spike-qc", "Spike QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`glc-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "glc-bgt-mix" && <><input data-testid="glc-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="glc-ov" value={ov} onChange={(e) => setOv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "glc-prot-pct" && <><input data-testid="glc-pr" value={pr} onChange={(e) => setPr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="glc-tot" value={tot} onChange={(e) => setTot(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "glc-spike-qc" && <input data-testid="glc-pct" value={pct} onChange={(e) => setPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="glc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="glc-output">{tab === "glc-bgt-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "glc-prot-pct" && pRes.ok && `Prot=${pRes.protPct.toFixed(2)}%`}{tab === "glc-spike-qc" && sRes.ok && `QC=${sRes.protPct.toFixed(1)}%`}</div>{onCreateTable && <Button data-testid="glc-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
