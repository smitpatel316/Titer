// Single-Cell RNA-seq Capture, Sequencing Budget & Rare-Cell Power Dialog (Roadmap D4-47).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCaptureDoublets,
  computeRareCellPower,
  computeSequencingBudget,
  parseStrictFinite,
} from "../lib/single-cell-depth-calc";

export function SingleCellDepthDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"capture" | "seq" | "power">("capture");
  const [targetCellsText, setTargetCellsText] = useState("10000");
  const [effPctText, setEffPctText] = useState("65");
  const [dblRateText, setDblRateText] = useState("0.8");

  const [readsPerCellText, setReadsPerCellText] = useState("50000");
  const [laneCapText, setLaneCapText] = useState("400");

  const [rarePctText, setRarePctText] = useState("1");
  const [minCellsText, setMinCellsText] = useState("10");
  const [confText, setConfText] = useState("95");

  const capRes = useMemo(() => {
    const targetRecoveredCells = parseStrictFinite(targetCellsText);
    const captureEfficiencyPct = parseStrictFinite(effPctText);
    const doubletRatePer1kPct = parseStrictFinite(dblRateText);
    if (
      targetRecoveredCells === null ||
      captureEfficiencyPct === null ||
      doubletRatePer1kPct === null
    ) {
      return { ok: false as const, error: "All capture inputs are required." };
    }
    return computeCaptureDoublets({
      targetRecoveredCells,
      captureEfficiencyPct,
      doubletRatePer1kPct,
    });
  }, [targetCellsText, effPctText, dblRateText]);

  const seqRes = useMemo(() => {
    const recoveredCells = parseStrictFinite(targetCellsText);
    const readsPerCell = parseStrictFinite(readsPerCellText);
    const laneCapacityMillions = parseStrictFinite(laneCapText);
    if (recoveredCells === null || readsPerCell === null || laneCapacityMillions === null) {
      return { ok: false as const, error: "All sequencing budget inputs are required." };
    }
    return computeSequencingBudget({ recoveredCells, readsPerCell, laneCapacityMillions });
  }, [targetCellsText, readsPerCellText, laneCapText]);

  const powRes = useMemo(() => {
    const rareFreqPct = parseStrictFinite(rarePctText);
    const minCellsWanted = parseStrictFinite(minCellsText);
    const confidencePct = parseStrictFinite(confText);
    if (rareFreqPct === null || minCellsWanted === null || confidencePct === null) {
      return { ok: false as const, error: "All rare-cell power inputs are required." };
    }
    return computeRareCellPower({ rareFreqPct, minCellsWanted, confidencePct });
  }, [rarePctText, minCellsText, confText]);

  const activeResult = tab === "capture" ? capRes : tab === "seq" ? seqRes : powRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Single-Cell RNA-seq Depth & Power Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="sc-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Single-cell calculators">
          {(
            [
              ["capture", "Capture & Doublets"],
              ["seq", "Sequencing Budget"],
              ["power", "Rare-Cell Power"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`sc-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id
                  ? "bg-accent text-on-accent"
                  : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {(tab === "capture" || tab === "seq") && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Recovered Cells</span>
              <input
                data-testid="sc-cells"
                value={targetCellsText}
                onChange={(e) => setTargetCellsText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            {tab === "capture" ? (
              <>
                <label className="flex flex-col gap-1 text-secondary">
                  <span>Capture Eff (%)</span>
                  <input
                    value={effPctText}
                    onChange={(e) => setEffPctText(e.target.value)}
                    className="rounded border border-separator bg-control px-2 py-1 text-primary"
                  />
                </label>
                <label className="flex flex-col gap-1 text-secondary">
                  <span>Doublet % / 1k</span>
                  <input
                    value={dblRateText}
                    onChange={(e) => setDblRateText(e.target.value)}
                    className="rounded border border-separator bg-control px-2 py-1 text-primary"
                  />
                </label>
              </>
            ) : (
              <>
                <label className="flex flex-col gap-1 text-secondary">
                  <span>Reads / Cell</span>
                  <input
                    value={readsPerCellText}
                    onChange={(e) => setReadsPerCellText(e.target.value)}
                    className="rounded border border-separator bg-control px-2 py-1 text-primary"
                  />
                </label>
                <label className="flex flex-col gap-1 text-secondary">
                  <span>Lane Cap (M reads)</span>
                  <input
                    value={laneCapText}
                    onChange={(e) => setLaneCapText(e.target.value)}
                    className="rounded border border-separator bg-control px-2 py-1 text-primary"
                  />
                </label>
              </>
            )}
          </div>
        )}

        {tab === "power" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Rare Pop Freq (%)</span>
              <input
                value={rarePctText}
                onChange={(e) => setRarePctText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Min Rare Cells</span>
              <input
                value={minCellsText}
                onChange={(e) => setMinCellsText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Confidence (%)</span>
              <input
                value={confText}
                onChange={(e) => setConfText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="sc-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : tab === "capture" && capRes.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Doublet Rate</div>
              <div data-testid="sc-doublet" className="text-regular-strong text-primary">
                {capRes.expectedDoubletPct.toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Cells to Load</div>
              <div className="text-regular-strong text-primary">
                {capRes.cellsToLoad.toLocaleString()}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Expected Singlets</div>
              <div className="text-regular-strong text-primary">
                {capRes.expectedSinglets.toLocaleString()}
              </div>
            </div>
          </div>
        ) : tab === "seq" && seqRes.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Total Reads</div>
              <div data-testid="sc-reads" className="text-regular-strong text-primary">
                {seqRes.totalReadsMillions.toFixed(0)}M
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Lanes Required</div>
              <div data-testid="sc-lanes" className="text-regular-strong text-primary">
                {seqRes.lanesRequired.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Total Bases</div>
              <div className="text-regular-strong text-primary">
                {seqRes.totalGb.toFixed(1)} Gb
              </div>
            </div>
          </div>
        ) : tab === "power" && powRes.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Cells Required</div>
              <div data-testid="sc-pow-cells" className="text-regular-strong text-primary">
                {powRes.cellsRequired.toLocaleString()}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Achieved Confidence</div>
              <div className="text-regular-strong text-primary">
                {powRes.achievedConfidencePct.toFixed(2)}%
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
