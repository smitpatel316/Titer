import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeErkRate, computeErkHalfLife, parseStrictFinite } from "../lib/elimination-rate-constant-check-calc";
type Tab = "erk-rate" | "erk-half-life";
// Batch 224 hub calculator: every input carries a visible label.
export function EliminationRateConstantCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("erk-rate");
  const [halfLifeHours, setHalfLifeHours] = useState("6");
  const [ratePerHour, setRatePerHour] = useState("0.11552453009332421");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(halfLifeHours); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeErkRate({ halfLifeHours: v0 }); }, [halfLifeHours]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(ratePerHour); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeErkHalfLife({ ratePerHour: v0 }); }, [ratePerHour]);
  const active = tab === "erk-rate" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Elimination Rate Constant"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["erk-rate", "Rate constant (1/h)"], ["erk-half-life", "Half-life (h)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`erk-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "erk-rate" && <><label className="flex flex-col gap-1 text-xs text-secondary">Half-life (h)<input data-testid="erk-halfLifeHours" aria-label="Half-life (h)" value={halfLifeHours} onChange={(e) => setHalfLifeHours(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "erk-half-life" && <><label className="flex flex-col gap-1 text-xs text-secondary">Rate constant (1/h)<input data-testid="erk-ratePerHour" aria-label="Rate constant (1/h)" value={ratePerHour} onChange={(e) => setRatePerHour(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="erk-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="erk-output">{tab === "erk-rate" && r0.ok && `Elimination rate constant (1/h)=${String(Number(r0.ratePerHour.toPrecision(6)))}`} {tab === "erk-half-life" && r1.ok && `Half-life (h)=${String(Number(r1.halfLifeHours.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="erk-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
