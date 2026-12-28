// PCR Annealing, Touchdown Ramp & Master Mix Dialog (Roadmap D4-92).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computePcrAnnealing,
  computePcrMasterMix,
  computeTouchdownSchedule,
  parseStrictFinite,
} from "../lib/pcr-touchdown-annealing-calc";

export function PcrTouchdownAnnealingDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"annealing" | "touchdown" | "master-mix">("annealing");

  const [tmFwd, setTmFwd] = useState("62");
  const [tmRev, setTmRev] = useState("60");
  const [poly, setPoly] = useState<"taq" | "phusion" | "q5">("q5");
  const [mismatches, setMismatches] = useState("0");

  const [startT, setStartT] = useState("68");
  const [endT, setEndT] = useState("58");
  const [stepT, setStepT] = useState("1");
  const [plateau, setPlateau] = useState("20");

  const [rxnCount, setRxnCount] = useState("10");
  const [rxnVol, setRxnVol] = useState("25");
  const [overage, setOverage] = useState("10");

  const annRes = useMemo(() => {
    const vals = [tmFwd, tmRev, mismatches].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "Tm values and mismatches must be finite." };
    const [tmFwdC, tmRevC, mm] = vals as number[];
    return computePcrAnnealing({ tmFwdC, tmRevC, polymerase: poly, mismatches: mm });
  }, [tmFwd, tmRev, poly, mismatches]);

  const tdRes = useMemo(() => {
    const vals = [startT, endT, stepT, plateau].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "All touchdown parameters must be finite." };
    const [startTempC, endTempC, stepPerCycleC, plateauCycles] = vals as number[];
    return computeTouchdownSchedule({ startTempC, endTempC, stepPerCycleC, plateauCycles });
  }, [startT, endT, stepT, plateau]);

  const mmRes = useMemo(() => {
    const vals = [rxnCount, rxnVol, overage].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "All master-mix parameters must be finite." };
    const [reactionCount, reactionVolUl, overagePct] = vals as number[];
    return computePcrMasterMix({ reactionCount, reactionVolUl, overagePct });
  }, [rxnCount, rxnVol, overage]);

  const activeResult = tab === "annealing" ? annRes : tab === "touchdown" ? tdRes : mmRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="PCR Annealing, Touchdown Ramp & Master Mix"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button variant="accent" data-testid="pcr-td-insert-btn" onClick={() => onCreateTable(activeTable)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="PCR calculators">
          {(
            [
              ["annealing", "Annealing Ta"],
              ["touchdown", "Touchdown Ramp"],
              ["master-mix", "Master Mix"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`pcr-td-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "annealing" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Fwd Tm (°C)</span>
              <input data-testid="pcr-td-tm1" value={tmFwd} onChange={(e) => setTmFwd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Rev Tm (°C)</span>
              <input value={tmRev} onChange={(e) => setTmRev(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Polymerase</span>
              <select value={poly} onChange={(e) => setPoly(e.target.value as "taq" | "phusion" | "q5")} className="rounded border border-separator bg-control px-2 py-1 text-primary">
                <option value="taq">Taq</option>
                <option value="phusion">Phusion</option>
                <option value="q5">Q5</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Mismatches</span>
              <input value={mismatches} onChange={(e) => setMismatches(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "touchdown" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Start (°C)</span>
              <input value={startT} onChange={(e) => setStartT(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>End (°C)</span>
              <input value={endT} onChange={(e) => setEndT(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Step (°C/cycle)</span>
              <input value={stepT} onChange={(e) => setStepT(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Plateau cycles</span>
              <input value={plateau} onChange={(e) => setPlateau(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "master-mix" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Reactions</span>
              <input value={rxnCount} onChange={(e) => setRxnCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Vol/Rxn (µL)</span>
              <input value={rxnVol} onChange={(e) => setRxnVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Overage (%)</span>
              <input value={overage} onChange={(e) => setOverage(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="pcr-td-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {activeResult.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5" data-testid="pcr-td-output">
            {tab === "annealing" && annRes.ok && (
              <div className="flex flex-wrap gap-4 font-mono text-primary">
                <span>Ta: {annRes.recommendedTaC.toFixed(1)} °C</span>
                <span>ΔTm: {annRes.deltaTmC.toFixed(1)} °C</span>
              </div>
            )}
            {tab === "touchdown" && tdRes.ok && (
              <div className="flex flex-wrap gap-4 font-mono text-primary">
                <span>Ramp: {tdRes.rampCycles} cycles</span>
                <span>Total: {tdRes.totalCycles} cycles</span>
              </div>
            )}
            {tab === "master-mix" && mmRes.ok && (
              <div className="flex flex-wrap gap-4 font-mono text-primary">
                <span>Effective: {mmRes.effectiveReactions.toFixed(1)}×</span>
                <span>Mix Total: {mmRes.totalVolumeUl.toFixed(1)} µL</span>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
