// mTOR Inhibitor (Sirolimus / Everolimus) PK & TDM Dialog (Roadmap D4-255).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeMtorStartDose,
  computeMtorSteadyStateWashout,
  computeMtorTroughAdjust,
  parseStrictFinite,
} from "../lib/sirolimus-everolimus-pk-calc";

type Tab = "mtor-start-dose" | "mtor-trough-adjust" | "mtor-steady-state-washout";

export function SirolimusEverolimusPkDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("mtor-start-dose");
  const [weight, setWeight] = useState("70");
  const [curDose, setCurDose] = useState("2");
  const [trough, setTrough] = useState("4");
  const [target, setTarget] = useState("8");
  const [halfLife, setHalfLife] = useState("62");

  const startRes = useMemo(() => {
    const w = parseStrictFinite(weight);
    return w === null
      ? { ok: false as const, error: "Weight must be finite." }
      : computeMtorStartDose({ weightKg: w });
  }, [weight]);

  const adjRes = useMemo(() => {
    const d = parseStrictFinite(curDose);
    const m = parseStrictFinite(trough);
    const t = parseStrictFinite(target);
    return d === null || m === null || t === null
      ? { ok: false as const, error: "Dose and trough values must be finite." }
      : computeMtorTroughAdjust({ currentDoseMg: d, measuredTroughNgMl: m, targetTroughNgMl: t });
  }, [curDose, trough, target]);

  const ssRes = useMemo(() => {
    const h = parseStrictFinite(halfLife);
    return h === null
      ? { ok: false as const, error: "Half-life must be finite." }
      : computeMtorSteadyStateWashout({ halfLifeHours: h });
  }, [halfLife]);

  const active = tab === "mtor-start-dose" ? startRes : tab === "mtor-trough-adjust" ? adjRes : ssRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Sirolimus / Everolimus TDM & PK"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="mtor-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="mTOR PK modes">
          {(
            [
              ["mtor-start-dose", "Start Dose"],
              ["mtor-trough-adjust", "Trough Adjust"],
              ["mtor-steady-state-washout", "Steady State"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`mtor-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "mtor-start-dose" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Body Weight (kg)</span>
            <input data-testid="mtor-wt" value={weight} onChange={(e) => setWeight(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "mtor-trough-adjust" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Current (mg/d)</span>
              <input value={curDose} onChange={(e) => setCurDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Measured (ng/mL)</span>
              <input value={trough} onChange={(e) => setTrough(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target (ng/mL)</span>
              <input value={target} onChange={(e) => setTarget(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "mtor-steady-state-washout" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Elimination Half-life (h)</span>
            <input value={halfLife} onChange={(e) => setHalfLife(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="mtor-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mtor-output">
            {tab === "mtor-start-dose" && startRes.ok && <span>Load={startRes.loadingDoseMg.toFixed(1)} mg</span>}
            {tab === "mtor-trough-adjust" && adjRes.ok && <span>New={adjRes.newDoseMg.toFixed(1)} mg/d</span>}
            {tab === "mtor-steady-state-washout" && ssRes.ok && <span>SS={ssRes.timeToSsDays.toFixed(1)} d</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
