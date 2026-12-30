// Lithium Renal Clearance, Maintenance & Css PK Dialog (Roadmap D4-237).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeLithiumMaintenanceDose,
  computeLithiumSteadyStateCss,
  computeLithiumZermattenCl,
  parseStrictFinite,
} from "../lib/lithium-pk-dosing-calc";

type Tab = "lithium-zermatten-cl" | "lithium-maintenance-dose" | "lithium-steady-state-css";

export function LithiumPkDosingDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("lithium-zermatten-cl");
  const [crcl, setCrcl] = useState("80");
  const [target, setTarget] = useState("0.8");
  const [dose, setDose] = useState("900");

  const clRes = useMemo(() => {
    const c = parseStrictFinite(crcl);
    return c === null
      ? { ok: false as const, error: "CrCl must be finite." }
      : computeLithiumZermattenCl({ crclMlMin: c });
  }, [crcl]);

  const doseRes = useMemo(() => {
    const t = parseStrictFinite(target);
    if (!clRes.ok) return clRes;
    return t === null
      ? { ok: false as const, error: "Target Css must be finite." }
      : computeLithiumMaintenanceDose({ targetCssMeqL: t, lithiumClLDay: clRes.lithiumClLDay });
  }, [target, clRes]);

  const cssRes = useMemo(() => {
    const d = parseStrictFinite(dose);
    if (!clRes.ok) return clRes;
    return d === null
      ? { ok: false as const, error: "Daily dose must be finite." }
      : computeLithiumSteadyStateCss({ dailyLi2co3Mg: d, lithiumClLDay: clRes.lithiumClLDay });
  }, [dose, clRes]);

  const active = tab === "lithium-zermatten-cl" ? clRes : tab === "lithium-maintenance-dose" ? doseRes : cssRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Lithium Renal Clearance & PK Dosing"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="li-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Lithium PK modes">
          {(
            [
              ["lithium-zermatten-cl", "Renal CL"],
              ["lithium-maintenance-dose", "Maintenance"],
              ["lithium-steady-state-css", "Css Predict"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`li-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "lithium-zermatten-cl" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Creatinine Clearance (mL/min)</span>
            <input data-testid="li-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "lithium-maintenance-dose" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Target Css (mEq/L)</span>
            <input value={target} onChange={(e) => setTarget(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "lithium-steady-state-css" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Daily Li₂CO₃ Dose (mg/day)</span>
            <input value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="li-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="li-output">
            {tab === "lithium-zermatten-cl" && clRes.ok && <span>CL={clRes.lithiumClLDay.toFixed(1)} L/d</span>}
            {tab === "lithium-maintenance-dose" && doseRes.ok && <span>Dose={doseRes.dailyLi2co3Mg.toFixed(0)} mg/d</span>}
            {tab === "lithium-steady-state-css" && cssRes.ok && <span>Css={cssRes.predictedCssMeqL.toFixed(2)} mEq/L</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
