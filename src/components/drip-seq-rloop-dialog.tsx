import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDripGcSkew, computeDripIpMix, computeDripRnasehEnrichment, parseStrictFinite } from "../lib/drip-seq-rloop-calc";
type Tab = "drip-ip-mix" | "drip-rnaseh-enrichment" | "drip-gc-skew";
export function DripSeqRloopDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("drip-ip-mix");
  const [dna, setDna] = useState("4.4"); const [ip, setIp] = useState("12"); const [rh, setRh] = useState("2"); const [g, setG] = useState("65"); const [c, setC] = useState("35");
  const mRes = useMemo(() => { const v = parseStrictFinite(dna); return v === null ? { ok: false as const, error: "DNA mass must be finite." } : computeDripIpMix({ dnaUg: v }); }, [dna]);
  const rRes = useMemo(() => { const a = parseStrictFinite(ip), b = parseStrictFinite(rh); return a === null || b === null ? { ok: false as const, error: "Inputs must be finite." } : computeDripRnasehEnrichment({ ipPctInput: a, rnasehPctInput: b }); }, [ip, rh]);
  const gRes = useMemo(() => { const a = parseStrictFinite(g), b = parseStrictFinite(c); return a === null || b === null ? { ok: false as const, error: "Counts must be finite." } : computeDripGcSkew({ gCount: a, cCount: b }); }, [g, c]);
  const active = tab === "drip-ip-mix" ? mRes : tab === "drip-rnaseh-enrichment" ? rRes : gRes;
  return (<Dialog open={open} onClose={onClose} title="DRIP-seq R-loop QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["drip-ip-mix", "S9.6 IP"], ["drip-rnaseh-enrichment", "RNase H"], ["drip-gc-skew", "GC-Skew"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`drip-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "drip-ip-mix" && <input data-testid="drip-dna" value={dna} onChange={(e) => setDna(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "drip-rnaseh-enrichment" && <div className="grid grid-cols-2 gap-2"><input value={ip} onChange={(e) => setIp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={rh} onChange={(e) => setRh(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
    {tab === "drip-gc-skew" && <div className="grid grid-cols-2 gap-2"><input value={g} onChange={(e) => setG(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={c} onChange={(e) => setC(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
    {!active.ok ? <div role="alert" data-testid="drip-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="drip-output">{tab === "drip-ip-mix" && mRes.ok && `S9.6=${mRes.antibodyUl.toFixed(1)} µL`}{tab === "drip-rnaseh-enrichment" && rRes.ok && `Fold=${rRes.foldEnrichment.toFixed(1)}x`}{tab === "drip-gc-skew" && gRes.ok && `Skew=${gRes.gcSkew.toFixed(2)}`}</div>{onCreateTable && <Button data-testid="drip-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
