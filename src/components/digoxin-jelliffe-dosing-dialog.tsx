// Digoxin Jelliffe/Koup Loading, Maintenance & Css PK Dialog (Roadmap D4-235).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeDigoxinClearanceMaintenance,
  computeDigoxinCssPredict,
  computeDigoxinLoadingDose,
  parseStrictFinite,
} from "../lib/digoxin-jelliffe-dosing-calc";

type Tab = "digoxin-loading-dose" | "digoxin-clearance-maintenance" | "digoxin-css-predict";

export function DigoxinJelliffeDosingDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("digoxin-loading-dose");
  const [ibw, setIbw] = useState("70");
  const [crcl, setCrcl] = useState("60");
  const [dailyDose, setDailyDose] = useState("125");

  const loadRes = useMemo(() => {
    const w = parseStrictFinite(ibw);
    const c = parseStrictFinite(crcl);
    return w === null || c === null
      ? { ok: false as const, error: "IBW and CrCl must be finite." }
      : computeDigoxinLoadingDose({ ibwKg: w, crclMlMin: c });
  }, [ibw, crcl]);

  const maintRes = useMemo(() => {
    const w = parseStrictFinite(ibw);
    const c = parseStrictFinite(crcl);
    return w === null || c === null
      ? { ok: false as const, error: "IBW and CrCl must be finite." }
      : computeDigoxinClearanceMaintenance({ ibwKg: w, crclMlMin: c });
  }, [ibw, crcl]);

  const cssRes = useMemo(() => {
    const d = parseStrictFinite(dailyDose);
    if (!maintRes.ok) return maintRes;
    return d === null
      ? { ok: false as const, error: "Daily dose must be finite." }
      : computeDigoxinCssPredict({ dailyDoseMcg: d, clearanceMlMin: maintRes.clearanceMlMin });
  }, [dailyDose, maintRes]);

  const active = tab === "digoxin-loading-dose" ? loadRes : tab === "digoxin-clearance-maintenance" ? maintRes : cssRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Digoxin Jelliffe/Koup PK Dosing"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="dig-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Digoxin PK calculators">
          {(
            [
              ["digoxin-loading-dose", "Loading Dose"],
              ["digoxin-clearance-maintenance", "Maintenance"],
              ["digoxin-css-predict", "Css Predict"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`dig-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {(tab === "digoxin-loading-dose" || tab === "digoxin-clearance-maintenance") && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Ideal Body Weight (kg)</span>
              <input data-testid="dig-ibw" value={ibw} onChange={(e) => setIbw(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>CrCl (mL/min)</span>
              <input value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "digoxin-css-predict" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Daily Oral Dose (mcg/day, F=0.7)</span>
            <input value={dailyDose} onChange={(e) => setDailyDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="dig-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dig-output">
            {tab === "digoxin-loading-dose" && loadRes.ok && <span>Load={loadRes.totalLoadMcg.toFixed(0)} mcg</span>}
            {tab === "digoxin-clearance-maintenance" && maintRes.ok && <span>Maint={maintRes.dailyDoseMcg.toFixed(0)} mcg/d</span>}
            {tab === "digoxin-css-predict" && cssRes.ok && <span>Css={cssRes.predictedCssNgMl.toFixed(2)} ng/mL</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
