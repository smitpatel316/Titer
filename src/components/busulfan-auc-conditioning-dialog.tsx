// Busulfan Conditioning PK/AUC Dialog (Roadmap D4-259).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeBuAucAdjust,
  computeBuCumulativeExposure,
  computeBuStartDose,
  parseStrictFinite,
} from "../lib/busulfan-auc-conditioning-calc";

type Tab = "bu-start-dose" | "bu-auc-adjust" | "bu-cumulative-exposure";

export function BusulfanAucConditioningDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("bu-start-dose");
  const [weight, setWeight] = useState("70");
  const [curDose, setCurDose] = useState("224");
  const [obsAuc, setObsAuc] = useState("4200");
  const [tgtAuc, setTgtAuc] = useState("4800");
  const [days, setDays] = useState("4");

  const startRes = useMemo(() => {
    const w = parseStrictFinite(weight);
    return w === null
      ? { ok: false as const, error: "Weight must be finite." }
      : computeBuStartDose({ weightKg: w });
  }, [weight]);

  const adjRes = useMemo(() => {
    const d = parseStrictFinite(curDose);
    const o = parseStrictFinite(obsAuc);
    const t = parseStrictFinite(tgtAuc);
    return d === null || o === null || t === null
      ? { ok: false as const, error: "Dose and AUC values must be finite." }
      : computeBuAucAdjust({ currentDoseMg: d, observedAucUmMin: o, targetAucUmMin: t });
  }, [curDose, obsAuc, tgtAuc]);

  const cumRes = useMemo(() => {
    const t = parseStrictFinite(tgtAuc);
    const d = parseStrictFinite(days);
    return t === null || d === null
      ? { ok: false as const, error: "Daily AUC and days must be finite." }
      : computeBuCumulativeExposure({ dailyAucUmMin: t, days: d });
  }, [tgtAuc, days]);

  const active = tab === "bu-start-dose" ? startRes : tab === "bu-auc-adjust" ? adjRes : cumRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Busulfan AUC Conditioning PK"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="bu-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Busulfan modes">
          {(
            [
              ["bu-start-dose", "Start Dose"],
              ["bu-auc-adjust", "AUC Adjust"],
              ["bu-cumulative-exposure", "Cumulative"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`bu-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "bu-start-dose" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Weight (kg, 3.2 mg/kg q24h)</span>
            <input data-testid="bu-wt" value={weight} onChange={(e) => setWeight(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "bu-auc-adjust" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Current (mg)</span>
              <input value={curDose} onChange={(e) => setCurDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Obs AUC (µM·min)</span>
              <input value={obsAuc} onChange={(e) => setObsAuc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target (µM·min)</span>
              <input value={tgtAuc} onChange={(e) => setTgtAuc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "bu-cumulative-exposure" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Daily AUC (µM·min)</span>
              <input value={tgtAuc} onChange={(e) => setTgtAuc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Days</span>
              <input value={days} onChange={(e) => setDays(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="bu-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bu-output">
            {tab === "bu-start-dose" && startRes.ok && <span>Dose={startRes.doseMg.toFixed(1)} mg</span>}
            {tab === "bu-auc-adjust" && adjRes.ok && <span>New={adjRes.newDoseMg.toFixed(1)} mg</span>}
            {tab === "bu-cumulative-exposure" && cumRes.ok && <span>Cum={cumRes.cumMgHrL.toFixed(2)} mg·h/L</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
