import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRcpOcc, computeRcpLigand, parseStrictFinite } from "../lib/receptor-occupancy-check-calc";
type Tab = "rcp-occ" | "rcp-ligand";
// Batch 221 hub calculator: every input carries a visible label.
export function ReceptorOccupancyCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("rcp-occ");
  const [ligandConcentration, setLigandConcentration] = useState("10");
  const [kd, setKd] = useState("10");
  const [occupancyPercent, setOccupancyPercent] = useState("50");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(ligandConcentration); const v1 = parseStrictFinite(kd); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeRcpOcc({ ligandConcentration: v0, kd: v1 }); }, [ligandConcentration, kd]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(occupancyPercent); const v1 = parseStrictFinite(kd); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeRcpLigand({ occupancyPercent: v0, kd: v1 }); }, [occupancyPercent, kd]);
  const active = tab === "rcp-occ" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Receptor Occupancy"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["rcp-occ", "Occupancy"], ["rcp-ligand", "Ligand"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`rcp-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "rcp-occ" && <><label className="flex flex-col gap-1 text-xs text-secondary">Ligand concentration<input data-testid="rcp-ligandConcentration" aria-label="Ligand concentration" value={ligandConcentration} onChange={(e) => setLigandConcentration(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Kd (same units)<input data-testid="rcp-kd" aria-label="Kd (same units)" value={kd} onChange={(e) => setKd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "rcp-ligand" && <><label className="flex flex-col gap-1 text-xs text-secondary">Occupancy (%)<input data-testid="rcp-occupancyPercent" aria-label="Occupancy (%)" value={occupancyPercent} onChange={(e) => setOccupancyPercent(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Kd (same units)<input data-testid="rcp-kd" aria-label="Kd (same units)" value={kd} onChange={(e) => setKd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="rcp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rcp-output">{tab === "rcp-occ" && r0.ok && `Occupancy (%)=${Number(r0.occupancyPercent.toPrecision(6))}`} {tab === "rcp-ligand" && r1.ok && `Ligand concentration=${Number(r1.ligandConcentration.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="rcp-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
