import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCsdCells, computeCsdDensity, parseStrictFinite } from "../lib/cell-seeding-density-check-calc";
type Tab = "csd-cells" | "csd-density";
// Batch 221 hub calculator: every input carries a visible label.
export function CellSeedingDensityCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("csd-cells");
  const [densityCellsPerCm2, setDensityCellsPerCm2] = useState("20000");
  const [areaCm2, setAreaCm2] = useState("9.6");
  const [cellsSeeded, setCellsSeeded] = useState("192000");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(densityCellsPerCm2); const v1 = parseStrictFinite(areaCm2); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCsdCells({ densityCellsPerCm2: v0, areaCm2: v1 }); }, [densityCellsPerCm2, areaCm2]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(cellsSeeded); const v1 = parseStrictFinite(areaCm2); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCsdDensity({ cellsSeeded: v0, areaCm2: v1 }); }, [cellsSeeded, areaCm2]);
  const active = tab === "csd-cells" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Cell Seeding Density"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["csd-cells", "Cells needed"], ["csd-density", "Density"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`csd-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "csd-cells" && <><label className="flex flex-col gap-1 text-xs text-secondary">Seeding density (cells/cm2)<input data-testid="csd-densityCellsPerCm2" aria-label="Seeding density (cells/cm2)" value={densityCellsPerCm2} onChange={(e) => setDensityCellsPerCm2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Growth area (cm2)<input data-testid="csd-areaCm2" aria-label="Growth area (cm2)" value={areaCm2} onChange={(e) => setAreaCm2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "csd-density" && <><label className="flex flex-col gap-1 text-xs text-secondary">Cells seeded<input data-testid="csd-cellsSeeded" aria-label="Cells seeded" value={cellsSeeded} onChange={(e) => setCellsSeeded(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Growth area (cm2)<input data-testid="csd-areaCm2" aria-label="Growth area (cm2)" value={areaCm2} onChange={(e) => setAreaCm2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="csd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="csd-output">{tab === "csd-cells" && r0.ok && `Cells needed=${Number(r0.cellsNeeded.toPrecision(6))}`} {tab === "csd-density" && r1.ok && `Seeding density (cells/cm2)=${Number(r1.seedingDensity.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="csd-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
