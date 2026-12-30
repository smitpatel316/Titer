// Phenytoin Sheiner-Tozer, Winter-Tozer & Free Fraction PK Dialog (Roadmap D4-233).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computePhenytoinFreeFraction,
  computeSheinerTozerCorrected,
  computeWinterTozerRenal,
  parseStrictFinite,
} from "../lib/phenytoin-sheiner-tozer-pk-calc";

type Tab = "sheiner-tozer-corrected" | "winter-tozer-renal" | "phenytoin-free-fraction";

export function PhenytoinSheinerTozerPkDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("sheiner-tozer-corrected");
  const [total, setTotal] = useState("10");
  const [alb, setAlb] = useState("2.0");
  const [free, setFree] = useState("1.5");

  const stRes = useMemo(() => {
    const t = parseStrictFinite(total);
    const a = parseStrictFinite(alb);
    return t === null || a === null
      ? { ok: false as const, error: "Total level and albumin must be finite." }
      : computeSheinerTozerCorrected({ measuredTotalMcgMl: t, albuminGDl: a });
  }, [total, alb]);

  const wtRes = useMemo(() => {
    const t = parseStrictFinite(total);
    const a = parseStrictFinite(alb);
    return t === null || a === null
      ? { ok: false as const, error: "Total level and albumin must be finite." }
      : computeWinterTozerRenal({ measuredTotalMcgMl: t, albuminGDl: a });
  }, [total, alb]);

  const ffRes = useMemo(() => {
    const f = parseStrictFinite(free);
    const t = parseStrictFinite(total);
    return f === null || t === null
      ? { ok: false as const, error: "Free and total levels must be finite." }
      : computePhenytoinFreeFraction({ freeMcgMl: f, totalMcgMl: t });
  }, [free, total]);

  const active = tab === "sheiner-tozer-corrected" ? stRes : tab === "winter-tozer-renal" ? wtRes : ffRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Phenytoin Sheiner-Tozer & Free Fraction PK"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="pht-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Phenytoin PK calculators">
          {(
            [
              ["sheiner-tozer-corrected", "Sheiner-Tozer"],
              ["winter-tozer-renal", "Winter-Tozer"],
              ["phenytoin-free-fraction", "Free Fraction"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`pht-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {(tab === "sheiner-tozer-corrected" || tab === "winter-tozer-renal") && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Measured Total (µg/mL)</span>
              <input data-testid="pht-total" value={total} onChange={(e) => setTotal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Albumin (g/dL)</span>
              <input value={alb} onChange={(e) => setAlb(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "phenytoin-free-fraction" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Free Phenytoin (µg/mL)</span>
            <input value={free} onChange={(e) => setFree(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="pht-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pht-output">
            {tab === "sheiner-tozer-corrected" && stRes.ok && <span>Corrected={stRes.correctedTotalMcgMl.toFixed(1)}</span>}
            {tab === "winter-tozer-renal" && wtRes.ok && <span>ESRD={wtRes.correctedTotalMcgMl.toFixed(1)}</span>}
            {tab === "phenytoin-free-fraction" && ffRes.ok && <span>Free={ffRes.freeFractionPct.toFixed(1)}%</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
