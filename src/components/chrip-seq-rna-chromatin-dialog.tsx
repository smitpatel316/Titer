import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeChirpCrosslinkMix, computeChirpEvenOddQc, computeChirpProbeTiling, parseStrictFinite } from "../lib/chrip-seq-rna-chromatin-calc";
type Tab = "chirp-probe-tiling" | "chirp-even-odd-qc" | "chirp-crosslink-mix";
export function ChripSeqRnaChromatinDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("chirp-probe-tiling");
  const [len, setLen] = useState("2000"); const [sh, setSh] = useState("60"); const [ev, setEv] = useState("100"); const [od, setOd] = useState("100"); const [sus, setSus] = useState("20");
  const pRes = useMemo(() => { const v = parseStrictFinite(len); return v === null ? { ok: false as const, error: "Length must be finite." } : computeChirpProbeTiling({ rnaLengthNt: v }); }, [len]);
  const qRes = useMemo(() => { const a = parseStrictFinite(sh), b = parseStrictFinite(ev), c = parseStrictFinite(od); return a === null || b === null || c === null ? { ok: false as const, error: "Counts must be finite." } : computeChirpEvenOddQc({ sharedPeaks: a, evenPeaks: b, oddPeaks: c }); }, [sh, ev, od]);
  const cRes = useMemo(() => { const v = parseStrictFinite(sus); return v === null ? { ok: false as const, error: "Volume must be finite." } : computeChirpCrosslinkMix({ suspensionMl: v }); }, [sus]);
  const active = tab === "chirp-probe-tiling" ? pRes : tab === "chirp-even-odd-qc" ? qRes : cRes;
  return (<Dialog open={open} onClose={onClose} title="ChIRP-seq RNA-Chromatin"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["chirp-probe-tiling", "Probes"], ["chirp-even-odd-qc", "Even/Odd"], ["chirp-crosslink-mix", "Crosslink"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`chp-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "chirp-probe-tiling" && <input data-testid="chp-len" value={len} onChange={(e) => setLen(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "chirp-even-odd-qc" && <div className="grid grid-cols-3 gap-2"><input value={sh} onChange={(e) => setSh(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={ev} onChange={(e) => setEv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={od} onChange={(e) => setOd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
    {tab === "chirp-crosslink-mix" && <input value={sus} onChange={(e) => setSus(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="chp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="chp-output">{tab === "chirp-probe-tiling" && pRes.ok && `Probes=${pRes.totalProbes}`}{tab === "chirp-even-odd-qc" && qRes.ok && `J=${qRes.jaccardPct.toFixed(1)}%`}{tab === "chirp-crosslink-mix" && cRes.ok && `Stock=${cRes.stockMl.toFixed(2)} mL`}</div>{onCreateTable && <Button data-testid="chp-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
