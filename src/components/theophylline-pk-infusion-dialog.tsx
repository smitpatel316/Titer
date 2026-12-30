// Theophylline Loading, IV Infusion & Aminophylline Salt Dialog (Roadmap D4-239).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeAminophyllineSaltConv,
  computeTheophyllineInfusionRate,
  computeTheophyllineLoadingDose,
  parseStrictFinite,
} from "../lib/theophylline-pk-infusion-calc";

type Tab = "theophylline-loading-dose" | "theophylline-infusion-rate" | "aminophylline-salt-conv";

export function TheophyllinePkInfusionDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("theophylline-loading-dose");
  const [wt, setWt] = useState("70");
  const [amino, setAmino] = useState("500");

  const ldRes = useMemo(() => {
    const w = parseStrictFinite(wt);
    return w === null
      ? { ok: false as const, error: "Weight must be finite." }
      : computeTheophyllineLoadingDose({ weightKg: w });
  }, [wt]);

  const infRes = useMemo(() => {
    const w = parseStrictFinite(wt);
    return w === null
      ? { ok: false as const, error: "Weight must be finite." }
      : computeTheophyllineInfusionRate({ weightKg: w });
  }, [wt]);

  const convRes = useMemo(() => {
    const a = parseStrictFinite(amino);
    return a === null
      ? { ok: false as const, error: "Aminophylline mass must be finite." }
      : computeAminophyllineSaltConv({ aminophyllineMg: a });
  }, [amino]);

  const active = tab === "theophylline-loading-dose" ? ldRes : tab === "theophylline-infusion-rate" ? infRes : convRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Theophylline & Aminophylline IV PK"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="theo-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Theophylline PK modes">
          {(
            [
              ["theophylline-loading-dose", "Loading"],
              ["theophylline-infusion-rate", "Infusion"],
              ["aminophylline-salt-conv", "Salt Conv"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`theo-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {(tab === "theophylline-loading-dose" || tab === "theophylline-infusion-rate") && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Weight (kg)</span>
            <input data-testid="theo-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "aminophylline-salt-conv" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Aminophylline Mass (mg)</span>
            <input value={amino} onChange={(e) => setAmino(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="theo-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="theo-output">
            {tab === "theophylline-loading-dose" && ldRes.ok && <span>Load={ldRes.theophyllineLoadMg.toFixed(0)} mg</span>}
            {tab === "theophylline-infusion-rate" && infRes.ok && <span>Rate={infRes.theophyllineMgHr.toFixed(1)} mg/hr</span>}
            {tab === "aminophylline-salt-conv" && convRes.ok && <span>Theo={convRes.theophyllineMg.toFixed(0)} mg</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
