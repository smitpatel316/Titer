// Valproate Free Fraction, Albumin Adj & Loading Dose PK Dialog (Roadmap D4-245).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeValproateAlbuminAdjust,
  computeValproateFreeFraction,
  computeValproateLoadingDose,
  parseStrictFinite,
} from "../lib/valproate-free-fraction-pk-calc";

type Tab = "valproate-free-fraction" | "valproate-albumin-adjust" | "valproate-loading-dose";

export function ValproateFreeFractionPkDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("valproate-free-fraction");
  const [free, setFree] = useState("10");
  const [total, setTotal] = useState("80");
  const [alb, setAlb] = useState("2.5");
  const [wt, setWt] = useState("70");

  const ffRes = useMemo(() => {
    const f = parseStrictFinite(free);
    const t = parseStrictFinite(total);
    return f === null || t === null
      ? { ok: false as const, error: "Free and total levels must be finite." }
      : computeValproateFreeFraction({ freeMcgMl: f, totalMcgMl: t });
  }, [free, total]);

  const albRes = useMemo(() => {
    const t = parseStrictFinite(total);
    const a = parseStrictFinite(alb);
    return t === null || a === null
      ? { ok: false as const, error: "Total level and albumin must be finite." }
      : computeValproateAlbuminAdjust({ totalMcgMl: t, albuminGDl: a });
  }, [total, alb]);

  const ldRes = useMemo(() => {
    const w = parseStrictFinite(wt);
    return w === null
      ? { ok: false as const, error: "Weight must be finite." }
      : computeValproateLoadingDose({ weightKg: w });
  }, [wt]);

  const active = tab === "valproate-free-fraction" ? ffRes : tab === "valproate-albumin-adjust" ? albRes : ldRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Valproate Free Fraction & Loading PK"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="vpa-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Valproate PK modes">
          {(
            [
              ["valproate-free-fraction", "Free Fraction"],
              ["valproate-albumin-adjust", "Albumin Adj"],
              ["valproate-loading-dose", "Loading Dose"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`vpa-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "valproate-free-fraction" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Free VPA (µg/mL)</span>
              <input data-testid="vpa-free" value={free} onChange={(e) => setFree(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Total VPA (µg/mL)</span>
              <input value={total} onChange={(e) => setTotal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "valproate-albumin-adjust" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Albumin (g/dL, uses Total VPA)</span>
            <input value={alb} onChange={(e) => setAlb(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "valproate-loading-dose" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Weight (kg, target 80 µg/mL from 0)</span>
            <input value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="vpa-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="vpa-output">
            {tab === "valproate-free-fraction" && ffRes.ok && <span>Free={ffRes.freeFractionPct.toFixed(1)}%</span>}
            {tab === "valproate-albumin-adjust" && albRes.ok && <span>Adj={albRes.adjustedTotalMcgMl.toFixed(1)}</span>}
            {tab === "valproate-loading-dose" && ldRes.ok && <span>Load={ldRes.loadingDoseMg.toFixed(0)} mg</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
