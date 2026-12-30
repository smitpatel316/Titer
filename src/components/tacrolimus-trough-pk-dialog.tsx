// Tacrolimus Trough PK & AUC0-12 Estimate Dialog (Roadmap D4-247).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeTacrolimusAucTroughEst,
  computeTacrolimusDoseRatioAdj,
  computeTacrolimusWeightDose,
  parseStrictFinite,
} from "../lib/tacrolimus-trough-pk-calc";

type Tab = "tacrolimus-weight-dose" | "tacrolimus-dose-ratio-adj" | "tacrolimus-auc-trough-est";

export function TacrolimusTroughPkDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("tacrolimus-weight-dose");
  const [wt, setWt] = useState("70");
  const [dose, setDose] = useState("4");
  const [c0, setC0] = useState("5");
  const [target, setTarget] = useState("8");

  const wtRes = useMemo(() => {
    const w = parseStrictFinite(wt);
    return w === null
      ? { ok: false as const, error: "Weight must be finite." }
      : computeTacrolimusWeightDose({ weightKg: w });
  }, [wt]);

  const adjRes = useMemo(() => {
    const d = parseStrictFinite(dose);
    const cur = parseStrictFinite(c0);
    const tgt = parseStrictFinite(target);
    return d === null || cur === null || tgt === null
      ? { ok: false as const, error: "Dose and C0 values must be finite." }
      : computeTacrolimusDoseRatioAdj({ currentDailyMg: d, currentC0NgMl: cur, targetC0NgMl: tgt });
  }, [dose, c0, target]);

  const aucRes = useMemo(() => {
    const cur = parseStrictFinite(c0);
    return cur === null
      ? { ok: false as const, error: "Trough C0 must be finite." }
      : computeTacrolimusAucTroughEst({ c0NgMl: cur });
  }, [c0]);

  const active = tab === "tacrolimus-weight-dose" ? wtRes : tab === "tacrolimus-dose-ratio-adj" ? adjRes : aucRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Tacrolimus Trough PK & AUC₀₋₁₂"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="tac-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Tacrolimus PK modes">
          {(
            [
              ["tacrolimus-weight-dose", "Start Dose"],
              ["tacrolimus-dose-ratio-adj", "Ratio Adj"],
              ["tacrolimus-auc-trough-est", "AUC₀₋₁₂ Est"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`tac-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "tacrolimus-weight-dose" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Weight (kg, 0.1 mg/kg/day)</span>
            <input data-testid="tac-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "tacrolimus-dose-ratio-adj" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Daily Dose (mg)</span>
              <input value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Current C₀ (ng/mL)</span>
              <input value={c0} onChange={(e) => setC0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target C₀ (ng/mL)</span>
              <input value={target} onChange={(e) => setTarget(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "tacrolimus-auc-trough-est" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Measured Trough C₀ (ng/mL)</span>
            <input value={c0} onChange={(e) => setC0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="tac-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tac-output">
            {tab === "tacrolimus-weight-dose" && wtRes.ok && <span>Daily={wtRes.totalDailyMg.toFixed(1)} mg</span>}
            {tab === "tacrolimus-dose-ratio-adj" && adjRes.ok && <span>New={adjRes.newDailyDoseMg.toFixed(1)} mg</span>}
            {tab === "tacrolimus-auc-trough-est" && aucRes.ok && <span>AUC={aucRes.estimatedAuc012.toFixed(1)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
