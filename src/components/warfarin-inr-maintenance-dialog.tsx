// Warfarin INR Adjustment, Split Regimen & Rosendaal TTR Dialog (Roadmap D4-253).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeWarfarinSplitDailyRegimen,
  computeWarfarinTtrRosendaal,
  computeWarfarinWeeklyAdjPct,
  parseStrictFinite,
} from "../lib/warfarin-inr-maintenance-calc";

type Tab = "warfarin-weekly-adj-pct" | "warfarin-split-daily-regimen" | "warfarin-ttr-rosendaal";

export function WarfarinInrMaintenanceDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("warfarin-weekly-adj-pct");
  const [weekly, setWeekly] = useState("35");
  const [inr, setInr] = useState("1.7");
  const [inr2, setInr2] = useState("2.5");
  const [days, setDays] = useState("14");

  const adjRes = useMemo(() => {
    const w = parseStrictFinite(weekly);
    const i = parseStrictFinite(inr);
    return w === null || i === null
      ? { ok: false as const, error: "Weekly dose and INR must be finite." }
      : computeWarfarinWeeklyAdjPct({ currentWeeklyMg: w, measuredInr: i });
  }, [weekly, inr]);

  const splitRes = useMemo(() => {
    const w = parseStrictFinite(weekly);
    return w === null
      ? { ok: false as const, error: "Weekly dose must be finite." }
      : computeWarfarinSplitDailyRegimen({ weeklyMg: w });
  }, [weekly]);

  const ttrRes = useMemo(() => {
    const i1 = parseStrictFinite(inr);
    const i2 = parseStrictFinite(inr2);
    const d = parseStrictFinite(days);
    return i1 === null || i2 === null || d === null
      ? { ok: false as const, error: "INR values and days must be finite." }
      : computeWarfarinTtrRosendaal({ inr1: i1, inr2: i2, intervalDays: d });
  }, [inr, inr2, days]);

  const active = tab === "warfarin-weekly-adj-pct" ? adjRes : tab === "warfarin-split-daily-regimen" ? splitRes : ttrRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Warfarin INR Adjustment & Rosendaal TTR"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="war-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Warfarin modes">
          {(
            [
              ["warfarin-weekly-adj-pct", "INR Adjust"],
              ["warfarin-split-daily-regimen", "7-Day Split"],
              ["warfarin-ttr-rosendaal", "Rosendaal TTR"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`war-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "warfarin-weekly-adj-pct" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Current Weekly Dose (mg)</span>
              <input data-testid="war-weekly" value={weekly} onChange={(e) => setWeekly(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Measured INR</span>
              <input value={inr} onChange={(e) => setInr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "warfarin-split-daily-regimen" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Weekly Dose (mg, 2.5 mg step)</span>
            <input value={weekly} onChange={(e) => setWeekly(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "warfarin-ttr-rosendaal" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Follow-up INR₂ (from {inr})</span>
              <input value={inr2} onChange={(e) => setInr2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Interval (days)</span>
              <input value={days} onChange={(e) => setDays(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="war-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="war-output">
            {tab === "warfarin-weekly-adj-pct" && adjRes.ok && <span>New={adjRes.newWeeklyMg.toFixed(1)} mg/wk</span>}
            {tab === "warfarin-split-daily-regimen" && splitRes.ok && <span>Avg={splitRes.avgDailyMg.toFixed(1)} mg/d</span>}
            {tab === "warfarin-ttr-rosendaal" && ttrRes.ok && <span>TTR={ttrRes.ttrPct.toFixed(1)}%</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
