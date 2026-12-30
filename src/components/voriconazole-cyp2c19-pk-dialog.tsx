// Voriconazole CYP2C19 TDM & Hepatic Dosing Dialog (Roadmap D4-257).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeVoriHepaticChildPugh,
  computeVoriStartDose,
  computeVoriTroughAdjust,
  parseStrictFinite,
} from "../lib/voriconazole-cyp2c19-pk-calc";

type Tab = "vori-start-dose" | "vori-trough-adjust" | "vori-hepatic-child-pugh";

export function VoriconazoleCyp2c19PkDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("vori-start-dose");
  const [weight, setWeight] = useState("70");
  const [curDose, setCurDose] = useState("200");
  const [trough, setTrough] = useState("0.8");
  const [target, setTarget] = useState("2.5");
  const [stdMaint, setStdMaint] = useState("200");

  const startRes = useMemo(() => {
    const w = parseStrictFinite(weight);
    return w === null
      ? { ok: false as const, error: "Weight must be finite." }
      : computeVoriStartDose({ weightKg: w });
  }, [weight]);

  const adjRes = useMemo(() => {
    const d = parseStrictFinite(curDose);
    const m = parseStrictFinite(trough);
    const t = parseStrictFinite(target);
    return d === null || m === null || t === null
      ? { ok: false as const, error: "Dose and trough values must be finite." }
      : computeVoriTroughAdjust({ currentDoseMg: d, measuredTroughMgL: m, targetTroughMgL: t });
  }, [curDose, trough, target]);

  const hepRes = useMemo(() => {
    const s = parseStrictFinite(stdMaint);
    return s === null
      ? { ok: false as const, error: "Standard maintenance dose must be finite." }
      : computeVoriHepaticChildPugh({ standardMaintMg: s });
  }, [stdMaint]);

  const active = tab === "vori-start-dose" ? startRes : tab === "vori-trough-adjust" ? adjRes : hepRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Voriconazole CYP2C19 PK & TDM"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="vor-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Voriconazole modes">
          {(
            [
              ["vori-start-dose", "Start Dose"],
              ["vori-trough-adjust", "Trough Adjust"],
              ["vori-hepatic-child-pugh", "Child-Pugh"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`vor-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "vori-start-dose" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Body Weight (kg)</span>
            <input data-testid="vor-wt" value={weight} onChange={(e) => setWeight(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "vori-trough-adjust" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Current (mg q12h)</span>
              <input value={curDose} onChange={(e) => setCurDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Measured (mg/L)</span>
              <input value={trough} onChange={(e) => setTrough(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target (mg/L)</span>
              <input value={target} onChange={(e) => setTarget(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "vori-hepatic-child-pugh" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Standard Maintenance (mg q12h)</span>
            <input value={stdMaint} onChange={(e) => setStdMaint(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="vor-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="vor-output">
            {tab === "vori-start-dose" && startRes.ok && <span>Load={startRes.loadingDoseMg.toFixed(0)} mg</span>}
            {tab === "vori-trough-adjust" && adjRes.ok && <span>New={adjRes.newDoseMg.toFixed(0)} mg</span>}
            {tab === "vori-hepatic-child-pugh" && hepRes.ok && <span>Hep={hepRes.reducedMaintMg.toFixed(0)} mg</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
