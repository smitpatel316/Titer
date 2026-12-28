// CFSE Proliferation Indices, Begg S-Phase Transit & Passage Scheduling Dialog (Roadmap D4-96).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCfseProliferation,
  computePassageSchedule,
  computeSPhaseTransit,
  parseGenerationCountsText,
  parseStrictFinite,
} from "../lib/cell-cycle-doubling-flow-calc";

export function CellCycleDoublingFlowDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"cfse-index" | "s-phase-transit" | "passage-schedule">("cfse-index");
  const [genText, setGenText] = useState("1000, 1200, 2400, 1600, 400");
  const [rm, setRm] = useState("0.75");
  const [tLabel, setTLabel] = useState("4");
  const [li, setLi] = useState("0.32");
  const [seed, setSeed] = useState("250000");
  const [td, setTd] = useState("24");
  const [maxCells, setMaxCells] = useState("2000000");

  const cfseRes = useMemo(() => {
    const parsed = parseGenerationCountsText(genText);
    if (!parsed.ok) return parsed;
    return computeCfseProliferation({ genCounts: parsed.genCounts });
  }, [genText]);

  const spRes = useMemo(() => {
    const vals = [rm, tLabel, li].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "RM, labeling time, and LI must be finite." };
    const [r, t, l] = vals as number[];
    return computeSPhaseTransit({ relativeMovement: r, labelingTimeHr: t, labelingIndex: l });
  }, [rm, tLabel, li]);

  const pasRes = useMemo(() => {
    const vals = [seed, td, maxCells].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "Seed, doubling time, and capacity must be finite." };
    const [s, d, m] = vals as number[];
    return computePassageSchedule({ seedCells: s, doublingTimeHr: d, maxCapacityCells: m });
  }, [seed, td, maxCells]);

  const activeResult = tab === "cfse-index" ? cfseRes : tab === "s-phase-transit" ? spRes : pasRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="CFSE Proliferation, S-Phase Transit & Passage Schedule"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button variant="accent" data-testid="cfse-insert-btn" onClick={() => onCreateTable(activeTable)}>Insert Table</Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Cell cycle calculators">
          {(
            [
              ["cfse-index", "CFSE Indices"],
              ["s-phase-transit", "S-Phase (Begg)"],
              ["passage-schedule", "Passage Schedule"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`cfse-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>
              {label}
            </button>
          ))}
        </div>

        {tab === "cfse-index" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Generation counts (G0, G1, G2, …)</span>
            <input data-testid="cfse-gens" value={genText} onChange={(e) => setGenText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
          </label>
        )}
        {tab === "s-phase-transit" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Relative Movement</span><input value={rm} onChange={(e) => setRm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Labeling Time (h)</span><input value={tLabel} onChange={(e) => setTLabel(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Labeling Index</span><input value={li} onChange={(e) => setLi(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {tab === "passage-schedule" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Seed Cells</span><input value={seed} onChange={(e) => setSeed(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Doubling Time (h)</span><input value={td} onChange={(e) => setTd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Max Capacity</span><input value={maxCells} onChange={(e) => setMaxCells(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="cfse-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{activeResult.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cfse-output">
            {tab === "cfse-index" && cfseRes.ok && <span>DI: {cfseRes.divisionIndex.toFixed(2)} | PI: {cfseRes.proliferationIndex.toFixed(2)} | Divided: {cfseRes.pctDivided.toFixed(1)}%</span>}
            {tab === "s-phase-transit" && spRes.ok && <span>T_s: {spRes.sPhaseHr.toFixed(1)} h | T_pot: {spRes.tPotHr.toFixed(1)} h</span>}
            {tab === "passage-schedule" && pasRes.ok && <span>Passage in: {pasRes.hoursToPassage.toFixed(1)} h ({pasRes.doublings.toFixed(2)} doublings)</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
