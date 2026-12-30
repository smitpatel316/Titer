// Urinary Excretion PK fe, CL_R & Sigma-Minus Dialog (Roadmap D4-225).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeRenalClearanceAe,
  computeRenalFractionFe,
  computeSigmaMinusKe,
  parseStrictFinite,
} from "../lib/pk-urinary-excretion-fe-calc";

type Tab = "renal-fraction-fe" | "renal-clearance-ae" | "sigma-minus-ke";

export function PkUrinaryExcretionFeDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("renal-fraction-fe");
  const [aeInf, setAeInf] = useState("60");
  const [aeInt, setAeInt] = useState("50");
  const [aeCum, setAeCum] = useState("50");

  const feRes = useMemo(() => {
    const a = parseStrictFinite(aeInf);
    return a === null
      ? { ok: false as const, error: "Ae_∞ must be finite." }
      : computeRenalFractionFe({ aeInfMg: a, doseMg: 100, clTotalLHr: 10 });
  }, [aeInf]);

  const clRes = useMemo(() => {
    const a = parseStrictFinite(aeInt);
    return a === null
      ? { ok: false as const, error: "Ae interval must be finite." }
      : computeRenalClearanceAe({ aeIntervalMg: a, aucIntervalMgHrL: 5 });
  }, [aeInt]);

  const smRes = useMemo(() => {
    const a = parseStrictFinite(aeCum);
    return a === null
      ? { ok: false as const, error: "Ae(t) must be finite." }
      : computeSigmaMinusKe({ aeInfMg: 100, aeCumulativeTMg: a, timeHr: 4 });
  }, [aeCum]);

  const active = tab === "renal-fraction-fe" ? feRes : tab === "renal-clearance-ae" ? clRes : smRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Urinary Excretion PK (fe, CL_R & Sigma-Minus)"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="urn-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Urinary PK calculators">
          {(
            [
              ["renal-fraction-fe", "Fraction f_e"],
              ["renal-clearance-ae", "CL_renal"],
              ["sigma-minus-ke", "Sigma-Minus"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`urn-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "renal-fraction-fe" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Ae_∞ (mg, Dose = 100 mg)</span>
            <input data-testid="urn-ae" value={aeInf} onChange={(e) => setAeInf(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "renal-clearance-ae" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Ae Interval (mg, AUC = 5)</span>
            <input value={aeInt} onChange={(e) => setAeInt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "sigma-minus-ke" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Cumulative Ae(4 hr) (mg, Ae_∞ = 100)</span>
            <input value={aeCum} onChange={(e) => setAeCum(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="urn-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="urn-output">
            {tab === "renal-fraction-fe" && feRes.ok && <span>fe={feRes.fe.toFixed(2)}</span>}
            {tab === "renal-clearance-ae" && clRes.ok && <span>CL_R={clRes.clRenalLHr.toFixed(1)} L/hr</span>}
            {tab === "sigma-minus-ke" && smRes.ok && <span>t1/2={smRes.halfLifeHr.toFixed(2)} hr</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
