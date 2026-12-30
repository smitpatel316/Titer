// Saturable Michaelis-Menten Nonlinear PK Dialog (Roadmap D4-227).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeDoseForTargetCss,
  computeNonlinearCss,
  computeVmaxKmTwoDose,
  parseStrictFinite,
} from "../lib/pk-michaelis-menten-nonlinear-calc";

type Tab = "nonlinear-css" | "dose-for-target-css" | "vmax-km-two-dose";

export function PkMichaelisMentenNonlinearDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("nonlinear-css");
  const [r0, setR0] = useState("300");
  const [targetCss, setTargetCss] = useState("6");
  const [css2, setCss2] = useState("16");

  const cssRes = useMemo(() => {
    const r = parseStrictFinite(r0);
    return r === null
      ? { ok: false as const, error: "Dose rate must be finite." }
      : computeNonlinearCss({ doseRateMgDay: r, vmaxMgDay: 500, kmMgL: 4 });
  }, [r0]);

  const doseRes = useMemo(() => {
    const c = parseStrictFinite(targetCss);
    return c === null
      ? { ok: false as const, error: "Target C_ss must be finite." }
      : computeDoseForTargetCss({ targetCssMgL: c, vmaxMgDay: 500, kmMgL: 4 });
  }, [targetCss]);

  const fitRes = useMemo(() => {
    const c2 = parseStrictFinite(css2);
    return c2 === null
      ? { ok: false as const, error: "C_ss2 must be finite." }
      : computeVmaxKmTwoDose({ r1MgDay: 300, css1MgL: 6, r2MgDay: 400, css2MgL: c2 });
  }, [css2]);

  const active = tab === "nonlinear-css" ? cssRes : tab === "dose-for-target-css" ? doseRes : fitRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Nonlinear Michaelis-Menten Steady-State PK"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="mmpk-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Michaelis-Menten PK calculators">
          {(
            [
              ["nonlinear-css", "Predict C_ss"],
              ["dose-for-target-css", "Target Dose"],
              ["vmax-km-two-dose", "Two-Dose Fit"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`mmpk-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "nonlinear-css" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Dose Rate R₀ (mg/day; V_max=500, K_m=4)</span>
            <input data-testid="mmpk-r0" value={r0} onChange={(e) => setR0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "dose-for-target-css" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Target C_ss (mg/L)</span>
            <input value={targetCss} onChange={(e) => setTargetCss(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "vmax-km-two-dose" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Second C_ss at R₂=400 mg/day</span>
            <input value={css2} onChange={(e) => setCss2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="mmpk-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mmpk-output">
            {tab === "nonlinear-css" && cssRes.ok && <span>Css={cssRes.cssMgL.toFixed(2)} mg/L</span>}
            {tab === "dose-for-target-css" && doseRes.ok && <span>R0={doseRes.doseRateMgDay.toFixed(1)} mg/day</span>}
            {tab === "vmax-km-two-dose" && fitRes.ok && <span>Vmax={fitRes.vmaxMgDay.toFixed(0)} · Km={fitRes.kmMgL.toFixed(1)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
