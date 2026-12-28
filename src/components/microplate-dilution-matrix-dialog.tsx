// Microplate Dilution Matrix & Dead-Volume Dialog (Roadmap D4-120).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCheckerboard2d,
  computeDoseSeriesStock,
  computePlateDeadVolume,
  parseStrictFinite,
} from "../lib/microplate-dilution-matrix-calc";

export function MicroplateDilutionMatrixDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"checkerboard-2d" | "dose-series-stock" | "plate-dead-volume">("checkerboard-2d");
  const [topA, setTopA] = useState("64");
  const [masterMm, setMasterMm] = useState("10");
  const [maxDmso, setMaxDmso] = useState("0.5");
  const [plates, setPlates] = useState("4");

  const cbRes = useMemo(() => {
    const a = parseStrictFinite(topA);
    return a === null ? { ok: false as const, error: "Top conc A must be finite." } : computeCheckerboard2d({
      rows: 8, cols: 12, topConcA: a, topConcB: 32, foldA: 2, foldB: 2,
      wellVolumeUl: 100, micAAlone: 16, micBAlone: 8, comboConcA: 2, comboConcB: 1,
    });
  }, [topA]);

  const dsRes = useMemo(() => {
    const m = parseStrictFinite(masterMm);
    const d = parseStrictFinite(maxDmso);
    return m === null || d === null
      ? { ok: false as const, error: "Master stock and DMSO ceiling must be finite." }
      : computeDoseSeriesStock({ masterStockMm: m, topConcUm: 10, foldFactor: 3, nPoints: 10, finalWellVolUl: 100, maxDmsoPct: d });
  }, [masterMm, maxDmso]);

  const dvRes = useMemo(() => {
    const p = parseStrictFinite(plates);
    return p === null
      ? { ok: false as const, error: "Plate count must be finite." }
      : computePlateDeadVolume({ plateCount: p, wellsPerPlate: 96, dispenseUl: 50, deadVolumeMl: 2, overagePct: 10, stockFactorX: 10 });
  }, [plates]);

  const active = tab === "checkerboard-2d" ? cbRes : tab === "dose-series-stock" ? dsRes : dvRes;

  return (
    <Dialog open={open} onClose={onClose} title="Microplate Dilution Matrix & Reagent Planner" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="mpdm-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Microplate planners">
          {([["checkerboard-2d", "Checkerboard 2D"], ["dose-series-stock", "Dose Series"], ["plate-dead-volume", "Dead Volume"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`mpdm-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "checkerboard-2d" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Drug A top concentration</span><input data-testid="mpdm-topa" value={topA} onChange={(e) => setTopA(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "dose-series-stock" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Master stock (mM)</span><input value={masterMm} onChange={(e) => setMasterMm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Max DMSO (%)</span><input data-testid="mpdm-dmso" value={maxDmso} onChange={(e) => setMaxDmso(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {tab === "plate-dead-volume" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Plate count (96-well)</span><input value={plates} onChange={(e) => setPlates(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="mpdm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mpdm-output">
            {tab === "checkerboard-2d" && cbRes.ok && <span>FICI: {cbRes.fici.toFixed(3)} ({cbRes.verdict}) | 4× A={cbRes.stock4xA.toFixed(0)}</span>}
            {tab === "dose-series-stock" && dsRes.ok && <span>Top DMSO: {dsRes.topDmsoPct.toFixed(2)}% | {dsRes.steps.length} pts</span>}
            {tab === "plate-dead-volume" && dvRes.ok && <span>Total: {dvRes.totalWithDeadAndOverageMl.toFixed(2)} mL ({dvRes.totalActiveWells} wells)</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
