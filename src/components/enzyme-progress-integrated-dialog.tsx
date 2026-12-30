// Enzyme Progress Curve Depletion, Linear Window & kcat/Km Dialog (Roadmap D4-215).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeFirstOrderKcatKm,
  computeLinearVelocityWindow,
  computeSubstrateDepletionPct,
  parseStrictFinite,
} from "../lib/enzyme-progress-integrated-calc";

type Tab = "substrate-depletion-pct" | "linear-velocity-window" | "first-order-kcat-km";

export function EnzymeProgressIntegratedDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("substrate-depletion-pct");
  const [s0, setS0] = useState("100");
  const [prod, setProd] = useState("8");
  const [s0Win, setS0Win] = useState("200");
  const [vel, setVel] = useState("2");
  const [kObs, setKObs] = useState("0.05");
  const [enz, setEnz] = useState("1e-7");

  const depRes = useMemo(() => {
    const a = parseStrictFinite(s0);
    const b = parseStrictFinite(prod);
    return a === null || b === null
      ? { ok: false as const, error: "Substrate and product must be finite numbers." }
      : computeSubstrateDepletionPct({ s0Um: a, productFormedUm: b });
  }, [s0, prod]);

  const winRes = useMemo(() => {
    const a = parseStrictFinite(s0Win);
    const b = parseStrictFinite(vel);
    return a === null || b === null
      ? { ok: false as const, error: "Substrate and velocity must be finite numbers." }
      : computeLinearVelocityWindow({ s0Um: a, velocityUmPerMin: b });
  }, [s0Win, vel]);

  const kRes = useMemo(() => {
    const a = parseStrictFinite(kObs);
    const b = parseStrictFinite(enz);
    return a === null || b === null
      ? { ok: false as const, error: "k_obs and [E] must be finite numbers." }
      : computeFirstOrderKcatKm({ kObsPerS: a, enzymeConcM: b });
  }, [kObs, enz]);

  const active = tab === "substrate-depletion-pct" ? depRes : tab === "linear-velocity-window" ? winRes : kRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Enzyme Progress & kcat/Km"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button
            variant="accent"
            data-testid="enzp-insert-btn"
            onClick={() => onCreateTable(active.tableData)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Enzyme progress calculators">
          {(
            [
              ["substrate-depletion-pct", "Depletion %"],
              ["linear-velocity-window", "Linear Window"],
              ["first-order-kcat-km", "kcat/Km"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`enzp-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "substrate-depletion-pct" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>[S]₀ (µM)</span>
              <input value={s0} onChange={(e) => setS0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Product [P] (µM)</span>
              <input data-testid="enzp-prod" value={prod} onChange={(e) => setProd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "linear-velocity-window" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>[S]₀ (µM)</span>
              <input value={s0Win} onChange={(e) => setS0Win(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Velocity v₀ (µM/min)</span>
              <input value={vel} onChange={(e) => setVel(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "first-order-kcat-km" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>k_obs (s⁻¹)</span>
              <input value={kObs} onChange={(e) => setKObs(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>[E] (M)</span>
              <input value={enz} onChange={(e) => setEnz(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="enzp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="enzp-output">
            {tab === "substrate-depletion-pct" && depRes.ok && <span>Depletion={depRes.depletionPct.toFixed(1)}%</span>}
            {tab === "linear-velocity-window" && winRes.ok && <span>Window={winRes.maxWindowMin.toFixed(1)} min</span>}
            {tab === "first-order-kcat-km" && kRes.ok && <span>kcat/Km={kRes.kcatOverKmPerMPerS.toExponential(2)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
