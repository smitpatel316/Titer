import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHmedipAbMix, computeHmedipCrossReactivity, computeHmedipShearDilution, parseStrictFinite } from "../lib/hmedip-seq-5hmc-calc";
type Tab = "hmedip-ab-mix" | "hmedip-cross-reactivity" | "hmedip-shear-dilution";
export function HmedipSeq5hmcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("hmedip-ab-mix");
  const [dna, setDna] = useState("2"); const [hmc, setHmc] = useState("50"); const [mc, setMc] = useState("0.5"); const [stk, setStk] = useState("100");
  const aRes = useMemo(() => { const v = parseStrictFinite(dna); return v === null ? { ok: false as const, error: "DNA mass must be finite." } : computeHmedipAbMix({ dnaUg: v }); }, [dna]);
  const cRes = useMemo(() => { const a = parseStrictFinite(hmc), b = parseStrictFinite(mc); return a === null || b === null ? { ok: false as const, error: "Inputs must be finite." } : computeHmedipCrossReactivity({ hmcRecoveryPct: a, mcRecoveryPct: b }); }, [hmc, mc]);
  const sRes = useMemo(() => { const a = parseStrictFinite(dna), b = parseStrictFinite(stk); return a === null || b === null ? { ok: false as const, error: "Inputs must be finite." } : computeHmedipShearDilution({ dnaUg: a, stockNgUl: b }); }, [dna, stk]);
  const active = tab === "hmedip-ab-mix" ? aRes : tab === "hmedip-cross-reactivity" ? cRes : sRes;
  return (<Dialog open={open} onClose={onClose} title="hMeDIP-seq 5hmC IP"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["hmedip-ab-mix", "Ab Mix"], ["hmedip-cross-reactivity", "5hmC/5mC"], ["hmedip-shear-dilution", "Shearing"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`hmed-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "hmedip-ab-mix" && <input data-testid="hmed-dna" value={dna} onChange={(e) => setDna(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "hmedip-cross-reactivity" && <div className="grid grid-cols-2 gap-2"><input value={hmc} onChange={(e) => setHmc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={mc} onChange={(e) => setMc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
    {tab === "hmedip-shear-dilution" && <div className="grid grid-cols-2 gap-2"><input value={dna} onChange={(e) => setDna(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={stk} onChange={(e) => setStk(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
    {!active.ok ? <div role="alert" data-testid="hmed-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hmed-output">{tab === "hmedip-ab-mix" && aRes.ok && `Ab=${aRes.abUl.toFixed(1)} µL`}{tab === "hmedip-cross-reactivity" && cRes.ok && `Ratio=${cRes.specificityRatio.toFixed(0)}x`}{tab === "hmedip-shear-dilution" && sRes.ok && `TE=${sRes.bufferUl.toFixed(0)} µL`}</div>{onCreateTable && <Button data-testid="hmed-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
