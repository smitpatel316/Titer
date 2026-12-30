import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBruBeadCapture, computeBruElongationIndex, computeBruPulseMix, parseStrictFinite } from "../lib/bru-seq-pulse-calc";
type Tab = "bru-pulse-mix" | "bru-bead-capture" | "bru-elongation-index";
export function BruSeqPulseDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("bru-pulse-mix");
  const [ml, setMl] = useState("10"); const [ug, setUg] = useState("50"); const [wf, setWf] = useState("60"); const [min, setMin] = useState("30");
  const pRes = useMemo(() => { const v = parseStrictFinite(ml); return v === null ? { ok: false as const, error: "Volume must be finite." } : computeBruPulseMix({ cultureMl: v }); }, [ml]);
  const bRes = useMemo(() => { const v = parseStrictFinite(ug); return v === null ? { ok: false as const, error: "RNA mass must be finite." } : computeBruBeadCapture({ rnaUg: v }); }, [ug]);
  const eRes = useMemo(() => { const a = parseStrictFinite(wf), b = parseStrictFinite(min); return a === null || b === null ? { ok: false as const, error: "Inputs must be finite." } : computeBruElongationIndex({ waveFrontKb: a, chaseMin: b }); }, [wf, min]);
  const active = tab === "bru-pulse-mix" ? pRes : tab === "bru-bead-capture" ? bRes : eRes;
  return (<Dialog open={open} onClose={onClose} title="Bru-seq Nascent RNA"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["bru-pulse-mix", "BrU Mix"], ["bru-bead-capture", "Beads"], ["bru-elongation-index", "Elongation"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`bru-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "bru-pulse-mix" && <input data-testid="bru-ml" value={ml} onChange={(e) => setMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "bru-bead-capture" && <input data-testid="bru-ug" value={ug} onChange={(e) => setUg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "bru-elongation-index" && <div className="grid grid-cols-2 gap-2"><input value={wf} onChange={(e) => setWf(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={min} onChange={(e) => setMin(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
    {!active.ok ? <div role="alert" data-testid="bru-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bru-output">{tab === "bru-pulse-mix" && pRes.ok && `BrU=${pRes.volumeUl.toFixed(0)} µL`}{tab === "bru-bead-capture" && bRes.ok && `Beads=${bRes.beadUl.toFixed(0)} µL`}{tab === "bru-elongation-index" && eRes.ok && `Rate=${eRes.rateKbMin.toFixed(2)} kb/min`}</div>{onCreateTable && <Button data-testid="bru-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
