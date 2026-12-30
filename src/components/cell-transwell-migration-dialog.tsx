// Cell Transwell Migration, Invasion Index & TEER Dialog (Roadmap D4-214).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeInvasionIndexPct,
  computeTeerOhmCm2,
  computeTranswellSeedDensity,
  parseStrictFinite,
} from "../lib/cell-transwell-migration-calc";

type Tab = "transwell-seed-density" | "invasion-index-pct" | "teer-ohm-cm2";

export function CellTranswellMigrationDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("transwell-seed-density");
  const [density, setDensity] = useState("100000");
  const [stock, setStock] = useState("1000000");
  const [invaded, setInvaded] = useState("45");
  const [migrated, setMigrated] = useState("150");
  const [rSample, setRSample] = useState("1200");
  const [rBlank, setRBlank] = useState("200");

  const seedRes = useMemo(() => {
    const d = parseStrictFinite(density);
    const s = parseStrictFinite(stock);
    return d === null || s === null
      ? { ok: false as const, error: "Density and stock concentration must be finite." }
      : computeTranswellSeedDensity({ targetDensityPerCm2: d, stockCellsPerMl: s });
  }, [density, stock]);

  const invRes = useMemo(() => {
    const i = parseStrictFinite(invaded);
    const m = parseStrictFinite(migrated);
    return i === null || m === null
      ? { ok: false as const, error: "Invaded and migrated counts must be finite." }
      : computeInvasionIndexPct({ invadedCells: i, migratedCells: m });
  }, [invaded, migrated]);

  const teerRes = useMemo(() => {
    const rs = parseStrictFinite(rSample);
    const rb = parseStrictFinite(rBlank);
    return rs === null || rb === null
      ? { ok: false as const, error: "Sample and blank resistance must be finite." }
      : computeTeerOhmCm2({ rSampleOhm: rs, rBlankOhm: rb });
  }, [rSample, rBlank]);

  const active = tab === "transwell-seed-density" ? seedRes : tab === "invasion-index-pct" ? invRes : teerRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Transwell Migration, Invasion & TEER"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button
            variant="accent"
            data-testid="tw-insert-btn"
            onClick={() => onCreateTable(active.tableData)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Transwell calculators">
          {(
            [
              ["transwell-seed-density", "Seeding"],
              ["invasion-index-pct", "Invasion %"],
              ["teer-ohm-cm2", "TEER"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`tw-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "transwell-seed-density" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target Density (cells/cm²)</span>
              <input data-testid="tw-density" value={density} onChange={(e) => setDensity(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Stock (cells/mL)</span>
              <input value={stock} onChange={(e) => setStock(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "invasion-index-pct" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Invaded (Matrigel)</span>
              <input value={invaded} onChange={(e) => setInvaded(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Migrated (Control)</span>
              <input value={migrated} onChange={(e) => setMigrated(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "teer-ohm-cm2" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Sample R (Ω)</span>
              <input value={rSample} onChange={(e) => setRSample(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Blank R (Ω)</span>
              <input value={rBlank} onChange={(e) => setRBlank(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="tw-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tw-output">
            {tab === "transwell-seed-density" && seedRes.ok && <span>Cells={seedRes.cellsPerInsert.toFixed(0)} · Stock={seedRes.stockVolUl.toFixed(1)} µL</span>}
            {tab === "invasion-index-pct" && invRes.ok && <span>Invasion={invRes.invasionIndexPct.toFixed(1)}%</span>}
            {tab === "teer-ohm-cm2" && teerRes.ok && <span>TEER={teerRes.teerOhmCm2.toFixed(1)} Ω·cm²</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
