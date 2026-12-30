// Vancomycin Sawchuk-Zaske Two-Sample AUC24 Dosing Dialog (Roadmap D4-229).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeDoseForTargetAuc,
  computeSawchukKeVd,
  computeTwoSampleAuc24,
  parseStrictFinite,
} from "../lib/vancomycin-auc-sawchuk-calc";

type Tab = "sawchuk-ke-vd" | "two-sample-auc24" | "dose-for-target-auc";

export function VancomycinAucSawchukDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("sawchuk-ke-vd");
  const [c1, setC1] = useState("30");
  const [c2, setC2] = useState("15");
  const [curAuc, setCurAuc] = useState("400");

  const skRes = useMemo(() => {
    const a = parseStrictFinite(c1);
    const b = parseStrictFinite(c2);
    return a === null || b === null
      ? { ok: false as const, error: "Concentrations must be finite." }
      : computeSawchukKeVd({ doseMg: 1000, c1MgL: a, c2MgL: b, deltaTHr: 8 });
  }, [c1, c2]);

  const aucRes = useMemo(() => {
    const a = parseStrictFinite(c1);
    const b = parseStrictFinite(c2);
    return a === null || b === null
      ? { ok: false as const, error: "Concentrations must be finite." }
      : computeTwoSampleAuc24({ cPeakMgL: a, cTroughMgL: b, kePerHr: 0.1 });
  }, [c1, c2]);

  const adjRes = useMemo(() => {
    const a = parseStrictFinite(curAuc);
    return a === null
      ? { ok: false as const, error: "Current AUC₂₄ must be finite." }
      : computeDoseForTargetAuc({ currentDailyDoseMg: 2000, currentAuc24: a, targetAuc24: 500 });
  }, [curAuc]);

  const active = tab === "sawchuk-ke-vd" ? skRes : tab === "two-sample-auc24" ? aucRes : adjRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Vancomycin Sawchuk-Zaske AUC₂₄ Dosing"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="vanco-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Vancomycin PK calculators">
          {(
            [
              ["sawchuk-ke-vd", "ke / Vd Fit"],
              ["two-sample-auc24", "AUC₂₄"],
              ["dose-for-target-auc", "Target Dose"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`vanco-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {(tab === "sawchuk-ke-vd" || tab === "two-sample-auc24") && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>C₁ (mg/L, 1 hr post-infusion)</span>
              <input data-testid="vanco-c1" value={c1} onChange={(e) => setC1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Trough / C₂ (mg/L)</span>
              <input value={c2} onChange={(e) => setC2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "dose-for-target-auc" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Current AUC₂₄ (at 2000 mg/day)</span>
            <input value={curAuc} onChange={(e) => setCurAuc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="vanco-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="vanco-output">
            {tab === "sawchuk-ke-vd" && skRes.ok && <span>t1/2={skRes.halfLifeHr.toFixed(2)} hr · Vd={skRes.vdL.toFixed(1)} L</span>}
            {tab === "two-sample-auc24" && aucRes.ok && <span>AUC24={aucRes.auc24.toFixed(0)}</span>}
            {tab === "dose-for-target-auc" && adjRes.ok && <span>Dose={adjRes.newTotalDailyMg.toFixed(0)} mg/day</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
