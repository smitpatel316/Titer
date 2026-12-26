// Hemocytometer Cell Count, Viability & Plate-Seeding Dialog (Roadmap D4-9).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Input } from "../ui/controls";
import { computeCellSeedingPlan, type CellSeedingInput } from "../lib/cell-seeding";

function parseCounts(raw: string): number[] {
  return raw
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map(Number);
}

export function CellSeedingDialog({
  open,
  onClose,
  initialInput,
}: {
  open: boolean;
  onClose: () => void;
  initialInput?: Partial<CellSeedingInput>;
}) {
  const [liveText, setLiveText] = useState((initialInput?.liveCounts ?? [50, 50, 50, 50]).join(", "));
  const [deadText, setDeadText] = useState((initialInput?.deadCounts ?? [5, 5, 5, 5]).join(", "));
  const [dilution, setDilution] = useState(String(initialInput?.dilutionFactor ?? 2));
  const [stockVol, setStockVol] = useState(String(initialInput?.stockVolumeMl ?? 10));
  const [targetPerWell, setTargetPerWell] = useState(String(initialInput?.targetCellsPerWell ?? 5000));
  const [wells, setWells] = useState(String(initialInput?.wellCount ?? 96));
  const [wellVol, setWellVol] = useState(String(initialInput?.wellVolumeUl ?? 100));
  const [overage, setOverage] = useState(String(initialInput?.overagePct ?? 10));

  const result = useMemo(
    () =>
      computeCellSeedingPlan({
        liveCounts: parseCounts(liveText),
        deadCounts: deadText.trim() ? parseCounts(deadText) : undefined,
        dilutionFactor: Number(dilution),
        stockVolumeMl: Number(stockVol),
        targetCellsPerWell: Number(targetPerWell),
        wellCount: Number(wells),
        wellVolumeUl: Number(wellVol),
        overagePct: Number(overage),
      }),
    [liveText, deadText, dilution, stockVol, targetPerWell, wells, wellVol, overage],
  );

  return (
    <Dialog open={open} onClose={onClose} title="Hemocytometer & Plate-Seeding Calculator" size="wide" dismissLabel="Close">
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-2 text-small sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-secondary">Live cell counts (per square)</span>
            <Input data-testid="cs-live" value={liveText} onChange={(e) => setLiveText(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-secondary">Dead cell counts (optional)</span>
            <Input data-testid="cs-dead" value={deadText} onChange={(e) => setDeadText(e.target.value)} />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2 text-small sm:grid-cols-3">
          <label className="flex flex-col gap-1"><span className="text-secondary">Dilution factor</span><Input type="number" data-testid="cs-dil" value={dilution} onChange={(e) => setDilution(e.target.value)} /></label>
          <label className="flex flex-col gap-1"><span className="text-secondary">Stock vol (mL)</span><Input type="number" data-testid="cs-stock" value={stockVol} onChange={(e) => setStockVol(e.target.value)} /></label>
          <label className="flex flex-col gap-1"><span className="text-secondary">Cells / well</span><Input type="number" data-testid="cs-target" value={targetPerWell} onChange={(e) => setTargetPerWell(e.target.value)} /></label>
          <label className="flex flex-col gap-1"><span className="text-secondary">Well count</span><Input type="number" value={wells} onChange={(e) => setWells(e.target.value)} /></label>
          <label className="flex flex-col gap-1"><span className="text-secondary">Well vol (µL)</span><Input type="number" value={wellVol} onChange={(e) => setWellVol(e.target.value)} /></label>
          <label className="flex flex-col gap-1"><span className="text-secondary">Overage (%)</span><Input type="number" value={overage} onChange={(e) => setOverage(e.target.value)} /></label>
        </div>

        {"error" in result ? (
          <div role="alert" data-testid="cs-error" className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red">
            {result.error}
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2 text-small">
              <span
                data-testid="cs-badge"
                className={`rounded px-2 py-0.5 text-small-strong ${
                  result.feasibleWithoutSpin
                    ? "bg-accent/15 text-accent"
                    : "bg-support-red/15 text-support-red"
                }`}
              >
                {result.feasibleWithoutSpin ? "Ready to seed" : "Centrifuge & resuspend needed"}
              </span>
              {result.viabilityPct !== null && (
                <span className="font-mono text-secondary">
                  Viability: {result.viabilityPct.toFixed(1)}%
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-md border border-separator bg-control/50 p-2.5 text-small sm:grid-cols-4">
              <div>
                <div className="text-secondary">Live cells/mL</div>
                <div data-testid="cs-conc" className="font-mono text-primary">
                  {result.liveCellsPerMl.toExponential(2)}
                </div>
              </div>
              <div>
                <div className="text-secondary">Total live cells</div>
                <div className="font-mono text-primary">{result.totalLiveCells.toExponential(2)}</div>
              </div>
              <div>
                <div className="text-secondary">Cell suspension</div>
                <div className="font-mono text-primary">{result.cellSuspensionMl.toFixed(2)} mL</div>
              </div>
              <div>
                <div className="text-secondary">Fresh media</div>
                <div className="font-mono text-primary">
                  {result.mediaToAddMl >= 0 ? `${result.mediaToAddMl.toFixed(2)} mL` : "—"}
                </div>
              </div>
            </div>

            {result.warnings.length > 0 && (
              <ul
                role="alert"
                data-testid="cs-warnings"
                className="list-disc rounded-md border border-support-red/40 bg-support-red/10 py-2 pr-3 pl-6 text-small text-support-red"
              >
                {result.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
