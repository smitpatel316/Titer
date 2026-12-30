// Carbamazepine Autoinduction PK Dialog (Roadmap D4-243).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCbzInitialVsInducedCl,
  computeCbzMaintenanceDose,
  computeCbzSteadyStateCss,
  parseStrictFinite,
} from "../lib/carbamazepine-autoinduction-pk-calc";

type Tab = "cbz-initial-vs-induced-cl" | "cbz-maintenance-dose" | "cbz-steady-state-css";

export function CarbamazepineAutoinductionPkDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("cbz-initial-vs-induced-cl");
  const [wt, setWt] = useState("70");
  const [target, setTarget] = useState("8");
  const [dose, setDose] = useState("1000");

  const clRes = useMemo(() => {
    const w = parseStrictFinite(wt);
    return w === null
      ? { ok: false as const, error: "Weight must be finite." }
      : computeCbzInitialVsInducedCl({ weightKg: w });
  }, [wt]);

  const maintRes = useMemo(() => {
    const t = parseStrictFinite(target);
    if (!clRes.ok) return clRes;
    return t === null
      ? { ok: false as const, error: "Target Css must be finite." }
      : computeCbzMaintenanceDose({ targetCssMgL: t, clearanceLHr: clRes.inducedClLHr });
  }, [target, clRes]);

  const cssRes = useMemo(() => {
    const d = parseStrictFinite(dose);
    if (!clRes.ok) return clRes;
    return d === null
      ? { ok: false as const, error: "Daily dose must be finite." }
      : computeCbzSteadyStateCss({ dailyDoseMg: d, clearanceLHr: clRes.inducedClLHr });
  }, [dose, clRes]);

  const active = tab === "cbz-initial-vs-induced-cl" ? clRes : tab === "cbz-maintenance-dose" ? maintRes : cssRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Carbamazepine Autoinduction PK"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="cbz-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="CBZ PK modes">
          {(
            [
              ["cbz-initial-vs-induced-cl", "Autoinduction"],
              ["cbz-maintenance-dose", "Maintenance"],
              ["cbz-steady-state-css", "Css Predict"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`cbz-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "cbz-initial-vs-induced-cl" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Weight (kg; monotherapy autoinduced CL)</span>
            <input data-testid="cbz-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "cbz-maintenance-dose" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Target Css (mg/L; induced CL from Weight, F=0.8)</span>
            <input value={target} onChange={(e) => setTarget(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "cbz-steady-state-css" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Total Daily Dose (mg/day, F=0.8)</span>
            <input value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="cbz-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cbz-output">
            {tab === "cbz-initial-vs-induced-cl" && clRes.ok && <span>InducedCL={clRes.inducedClLHr.toFixed(2)} L/hr</span>}
            {tab === "cbz-maintenance-dose" && maintRes.ok && <span>Dose={maintRes.dailyDoseMg.toFixed(0)} mg/d</span>}
            {tab === "cbz-steady-state-css" && cssRes.ok && <span>Css={cssRes.predictedCssMgL.toFixed(2)} mg/L</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
