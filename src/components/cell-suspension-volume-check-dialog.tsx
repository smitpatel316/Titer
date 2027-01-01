import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCsusVolume, computeCsusConcentration, parseStrictFinite } from "../lib/cell-suspension-volume-check-calc";
type Tab = "csus-volume" | "csus-concentration";
// Batch 223 hub calculator: every input carries a visible label.
export function CellSuspensionVolumeCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("csus-volume");
  const [totalCellsMillion, setTotalCellsMillion] = useState("10");
  const [concentrationMillionPerMl, setConcentrationMillionPerMl] = useState("2");
  const [volumeMl, setVolumeMl] = useState("5");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(totalCellsMillion); const v1 = parseStrictFinite(concentrationMillionPerMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCsusVolume({ totalCellsMillion: v0, concentrationMillionPerMl: v1 }); }, [totalCellsMillion, concentrationMillionPerMl]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(totalCellsMillion); const v1 = parseStrictFinite(volumeMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCsusConcentration({ totalCellsMillion: v0, volumeMl: v1 }); }, [totalCellsMillion, volumeMl]);
  const active = tab === "csus-volume" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Cell Suspension Volume"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["csus-volume", "Volume (mL)"], ["csus-concentration", "Concentration (million/mL)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`csus-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "csus-volume" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total cells (millions)<input data-testid="csus-totalCellsMillion" aria-label="Total cells (millions)" value={totalCellsMillion} onChange={(e) => setTotalCellsMillion(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Concentration (million/mL)<input data-testid="csus-concentrationMillionPerMl" aria-label="Concentration (million/mL)" value={concentrationMillionPerMl} onChange={(e) => setConcentrationMillionPerMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "csus-concentration" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total cells (millions)<input data-testid="csus-totalCellsMillion" aria-label="Total cells (millions)" value={totalCellsMillion} onChange={(e) => setTotalCellsMillion(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Volume (mL)<input data-testid="csus-volumeMl" aria-label="Volume (mL)" value={volumeMl} onChange={(e) => setVolumeMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="csus-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="csus-output">{tab === "csus-volume" && r0.ok && `Volume (mL)=${String(Number(r0.volumeMl.toPrecision(6)))}`} {tab === "csus-concentration" && r1.ok && `Concentration (million/mL)=${String(Number(r1.concentrationMillionPerMl.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="csus-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
