// Cyclosporine C0/C2 PK & AUC0-4 Proxy Dialog (Roadmap D4-249).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCsaAuc04C2Proxy,
  computeCsaC2AbsorptionAdj,
  computeCsaWeightDose,
  parseStrictFinite,
} from "../lib/cyclosporine-c0-c2-pk-calc";

type Tab = "csa-weight-dose" | "csa-c2-absorption-adj" | "csa-auc04-c2-proxy";

export function CyclosporineC0C2PkDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("csa-weight-dose");
  const [wt, setWt] = useState("70");
  const [dose, setDose] = useState("400");
  const [c2, setC2] = useState("800");
  const [targetC2, setTargetC2] = useState("1000");

  const wtRes = useMemo(() => {
    const w = parseStrictFinite(wt);
    return w === null
      ? { ok: false as const, error: "Weight must be finite." }
      : computeCsaWeightDose({ weightKg: w });
  }, [wt]);

  const adjRes = useMemo(() => {
    const d = parseStrictFinite(dose);
    const cur = parseStrictFinite(c2);
    const tgt = parseStrictFinite(targetC2);
    return d === null || cur === null || tgt === null
      ? { ok: false as const, error: "Dose and C2 values must be finite." }
      : computeCsaC2AbsorptionAdj({ currentDailyMg: d, currentC2NgMl: cur, targetC2NgMl: tgt });
  }, [dose, c2, targetC2]);

  const aucRes = useMemo(() => {
    const cur = parseStrictFinite(c2);
    return cur === null
      ? { ok: false as const, error: "C2 level must be finite." }
      : computeCsaAuc04C2Proxy({ c2NgMl: cur });
  }, [c2]);

  const active = tab === "csa-weight-dose" ? wtRes : tab === "csa-c2-absorption-adj" ? adjRes : aucRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Cyclosporine C₂ PK & AUC₀₋₄ Proxy"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="csa-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Cyclosporine PK modes">
          {(
            [
              ["csa-weight-dose", "Start Dose"],
              ["csa-c2-absorption-adj", "C₂ Adjust"],
              ["csa-auc04-c2-proxy", "AUC₀₋₄ Est"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`csa-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "csa-weight-dose" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Weight (kg, 6 mg/kg/day)</span>
            <input data-testid="csa-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "csa-c2-absorption-adj" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Daily Dose (mg)</span>
              <input value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Current C₂ (ng/mL)</span>
              <input value={c2} onChange={(e) => setC2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target C₂ (ng/mL)</span>
              <input value={targetC2} onChange={(e) => setTargetC2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "csa-auc04-c2-proxy" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Measured C₂ (ng/mL)</span>
            <input value={c2} onChange={(e) => setC2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="csa-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="csa-output">
            {tab === "csa-weight-dose" && wtRes.ok && <span>Daily={wtRes.totalDailyMg.toFixed(0)} mg</span>}
            {tab === "csa-c2-absorption-adj" && adjRes.ok && <span>New={adjRes.newDailyMg.toFixed(0)} mg{adjRes.warning ? ` — Warning: ${adjRes.warning}` : ""}</span>}
            {tab === "csa-auc04-c2-proxy" && aucRes.ok && <span>AUC={aucRes.estimatedAuc04.toFixed(0)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
