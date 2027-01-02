import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeLmfLean, computeLmfFat, parseStrictFinite } from "../lib/lean-mass-from-fat-check-calc";
type Tab = "lmf-lean" | "lmf-fat";
// Batch 227 hub calculator: every input carries a visible label.
export function LeanMassFromFatCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("lmf-lean");
  const [bodyWeightKg, setBodyWeightKg] = useState("70");
  const [bodyFatMassKg, setBodyFatMassKg] = useState("14");
  const [leanMassKg, setLeanMassKg] = useState("56");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(bodyWeightKg); const v1 = parseStrictFinite(bodyFatMassKg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeLmfLean({ bodyWeightKg: v0, bodyFatMassKg: v1 }); }, [bodyWeightKg, bodyFatMassKg]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(bodyWeightKg); const v1 = parseStrictFinite(leanMassKg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeLmfFat({ bodyWeightKg: v0, leanMassKg: v1 }); }, [bodyWeightKg, leanMassKg]);
  const active = tab === "lmf-lean" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Lean Mass from Fat"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["lmf-lean", "Lean mass (kg)"], ["lmf-fat", "Body fat mass (kg)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`lmf-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "lmf-lean" && <><label className="flex flex-col gap-1 text-xs text-secondary">Body weight (kg)<input data-testid="lmf-bodyWeightKg" aria-label="Body weight (kg)" value={bodyWeightKg} onChange={(e) => setBodyWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Body fat mass (kg)<input data-testid="lmf-bodyFatMassKg" aria-label="Body fat mass (kg)" value={bodyFatMassKg} onChange={(e) => setBodyFatMassKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "lmf-fat" && <><label className="flex flex-col gap-1 text-xs text-secondary">Body weight (kg)<input data-testid="lmf-bodyWeightKg" aria-label="Body weight (kg)" value={bodyWeightKg} onChange={(e) => setBodyWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Lean mass (kg)<input data-testid="lmf-leanMassKg" aria-label="Lean mass (kg)" value={leanMassKg} onChange={(e) => setLeanMassKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="lmf-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="lmf-output">{tab === "lmf-lean" && r0.ok && `Lean mass (kg)=${String(Number(r0.leanMassKg.toPrecision(6)))}`} {tab === "lmf-fat" && r1.ok && `Body fat mass (kg)=${String(Number(r1.bodyFatMassKg.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="lmf-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
