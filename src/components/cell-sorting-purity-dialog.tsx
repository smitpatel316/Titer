// FACS Cell Sorting Purity & Yield Dialog (Roadmap D4-132).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCollectionTubeVol,
  computeDropletPoissonAbort,
  computeSortTimeYield,
  parseStrictFinite,
} from "../lib/cell-sorting-purity-calc";

export function CellSortingPurityDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"droplet-poisson-abort" | "sort-time-yield" | "collection-tube-vol">("droplet-poisson-abort");
  const [rate, setRate] = useState("5000");
  const [popPct, setPopPct] = useState("5");
  const [cells, setCells] = useState("1000000");

  const poiRes = useMemo(() => {
    const r = parseStrictFinite(rate);
    return r === null ? { ok: false as const, error: "Event rate must be finite." } : computeDropletPoissonAbort({ eventRatePerSec: r, dropDriveHz: 30000, envelopeDrops: 1.5 });
  }, [rate]);

  const timRes = useMemo(() => {
    const p = parseStrictFinite(popPct);
    const r = parseStrictFinite(rate);
    return p === null || r === null ? { ok: false as const, error: "Inputs must be finite." } : computeSortTimeYield({ targetPopulationPct: p, desiredCells: 500000, eventRatePerSec: r, efficiencyPct: 80 });
  }, [popPct, rate]);

  const colRes = useMemo(() => {
    const c = parseStrictFinite(cells);
    return c === null ? { ok: false as const, error: "Cell count must be finite." } : computeCollectionTubeVol({ nozzleUm: 100, sortedCells: c, catchBufferUl: 500 });
  }, [cells]);

  const active = tab === "droplet-poisson-abort" ? poiRes : tab === "sort-time-yield" ? timRes : colRes;

  return (
    <Dialog open={open} onClose={onClose} title="FACS Cell Sorting Purity & Yield Planner" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="facs-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="FACS sorting calculators">
          {([["droplet-poisson-abort", "Poisson Abort"], ["sort-time-yield", "Sort Time"], ["collection-tube-vol", "Collection Vol"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`facs-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "droplet-poisson-abort" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Event rate (evt/s)</span><input data-testid="facs-rate" value={rate} onChange={(e) => setRate(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "sort-time-yield" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Target population (%)</span><input value={popPct} onChange={(e) => setPopPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "collection-tube-vol" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Sorted cells</span><input value={cells} onChange={(e) => setCells(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="facs-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="facs-output">
            {tab === "droplet-poisson-abort" && poiRes.ok && <span>Abort={poiRes.purityAbortRatePct.toFixed(1)}% | Rec={poiRes.theoreticalRecoveryPct.toFixed(1)}%</span>}
            {tab === "sort-time-yield" && timRes.ok && <span>Time={timRes.durationMin.toFixed(1)} min</span>}
            {tab === "collection-tube-vol" && colRes.ok && <span>Final={colRes.finalVolumeMl.toFixed(2)} mL</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
