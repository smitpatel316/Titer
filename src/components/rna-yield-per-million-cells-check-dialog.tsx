import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRypYield, computeRypTotal, parseStrictFinite } from "../lib/rna-yield-per-million-cells-check-calc";
type Tab = "ryp-yield" | "ryp-total";
// Batch 223 hub calculator: every input carries a visible label.
export function RnaYieldPerMillionCellsCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ryp-yield");
  const [totalRnaUg, setTotalRnaUg] = useState("30");
  const [cellCountMillion, setCellCountMillion] = useState("5");
  const [yieldUgPerMillionCells, setYieldUgPerMillionCells] = useState("6");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(totalRnaUg); const v1 = parseStrictFinite(cellCountMillion); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeRypYield({ totalRnaUg: v0, cellCountMillion: v1 }); }, [totalRnaUg, cellCountMillion]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(yieldUgPerMillionCells); const v1 = parseStrictFinite(cellCountMillion); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeRypTotal({ yieldUgPerMillionCells: v0, cellCountMillion: v1 }); }, [yieldUgPerMillionCells, cellCountMillion]);
  const active = tab === "ryp-yield" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="RNA Yield per Million Cells"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ryp-yield", "Yield (ug/million cells)"], ["ryp-total", "Total RNA (ug)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ryp-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ryp-yield" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total RNA (ug)<input data-testid="ryp-totalRnaUg" aria-label="Total RNA (ug)" value={totalRnaUg} onChange={(e) => setTotalRnaUg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Cell count (millions)<input data-testid="ryp-cellCountMillion" aria-label="Cell count (millions)" value={cellCountMillion} onChange={(e) => setCellCountMillion(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "ryp-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Yield (ug/million cells)<input data-testid="ryp-yieldUgPerMillionCells" aria-label="Yield (ug/million cells)" value={yieldUgPerMillionCells} onChange={(e) => setYieldUgPerMillionCells(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Cell count (millions)<input data-testid="ryp-cellCountMillion" aria-label="Cell count (millions)" value={cellCountMillion} onChange={(e) => setCellCountMillion(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="ryp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ryp-output">{tab === "ryp-yield" && r0.ok && `Yield (ug/million cells)=${String(Number(r0.yieldUgPerMillionCells.toPrecision(6)))}`} {tab === "ryp-total" && r1.ok && `Total RNA (ug)=${String(Number(r1.totalRnaUg.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="ryp-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
