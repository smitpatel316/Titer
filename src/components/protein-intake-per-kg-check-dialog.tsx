import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePikPerKg, computePikTotal, parseStrictFinite } from "../lib/protein-intake-per-kg-check-calc";
type Tab = "pik-per-kg" | "pik-total";
// Batch 226 hub calculator: every input carries a visible label.
export function ProteinIntakePerKgCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("pik-per-kg");
  const [totalProteinG, setTotalProteinG] = useState("140");
  const [bodyWeightKg, setBodyWeightKg] = useState("70");
  const [proteinGPerKg, setProteinGPerKg] = useState("2");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(totalProteinG); const v1 = parseStrictFinite(bodyWeightKg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePikPerKg({ totalProteinG: v0, bodyWeightKg: v1 }); }, [totalProteinG, bodyWeightKg]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(proteinGPerKg); const v1 = parseStrictFinite(bodyWeightKg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePikTotal({ proteinGPerKg: v0, bodyWeightKg: v1 }); }, [proteinGPerKg, bodyWeightKg]);
  const active = tab === "pik-per-kg" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Protein Intake per kg"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["pik-per-kg", "Protein intake (g/kg/day)"], ["pik-total", "Total protein intake (g/day)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`pik-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "pik-per-kg" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total protein intake (g/day)<input data-testid="pik-totalProteinG" aria-label="Total protein intake (g/day)" value={totalProteinG} onChange={(e) => setTotalProteinG(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Body weight (kg)<input data-testid="pik-bodyWeightKg" aria-label="Body weight (kg)" value={bodyWeightKg} onChange={(e) => setBodyWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "pik-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Protein intake (g/kg/day)<input data-testid="pik-proteinGPerKg" aria-label="Protein intake (g/kg/day)" value={proteinGPerKg} onChange={(e) => setProteinGPerKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Body weight (kg)<input data-testid="pik-bodyWeightKg" aria-label="Body weight (kg)" value={bodyWeightKg} onChange={(e) => setBodyWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="pik-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pik-output">{tab === "pik-per-kg" && r0.ok && `Protein intake (g/kg/day)=${String(Number(r0.proteinGPerKg.toPrecision(6)))}`} {tab === "pik-total" && r1.ok && `Total protein intake (g/day)=${String(Number(r1.totalProteinG.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="pik-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
