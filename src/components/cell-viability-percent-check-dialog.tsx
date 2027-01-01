import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCvpPercent, computeCvpTotal, parseStrictFinite } from "../lib/cell-viability-percent-check-calc";
type Tab = "cvp-percent" | "cvp-total";
// Batch 224 hub calculator: every input carries a visible label.
export function CellViabilityPercentCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("cvp-percent");
  const [viableCells, setViableCells] = useState("90");
  const [totalCells, setTotalCells] = useState("100");
  const [percent, setPercent] = useState("90");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(viableCells); const v1 = parseStrictFinite(totalCells); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCvpPercent({ viableCells: v0, totalCells: v1 }); }, [viableCells, totalCells]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(viableCells); const v1 = parseStrictFinite(percent); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCvpTotal({ viableCells: v0, percent: v1 }); }, [viableCells, percent]);
  const active = tab === "cvp-percent" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Cell Viability Percent"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["cvp-percent", "Viability (%)"], ["cvp-total", "Total cells"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`cvp-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "cvp-percent" && <><label className="flex flex-col gap-1 text-xs text-secondary">Viable cells<input data-testid="cvp-viableCells" aria-label="Viable cells" value={viableCells} onChange={(e) => setViableCells(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Total cells<input data-testid="cvp-totalCells" aria-label="Total cells" value={totalCells} onChange={(e) => setTotalCells(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "cvp-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Viable cells<input data-testid="cvp-viableCells" aria-label="Viable cells" value={viableCells} onChange={(e) => setViableCells(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Viability (%)<input data-testid="cvp-percent" aria-label="Viability (%)" value={percent} onChange={(e) => setPercent(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="cvp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cvp-output">{tab === "cvp-percent" && r0.ok && `Viability (%)=${String(Number(r0.percent.toPrecision(6)))}`} {tab === "cvp-total" && r1.ok && `Total cells=${String(Number(r1.totalCells.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="cvp-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
