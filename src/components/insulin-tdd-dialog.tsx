// Insulin TDD Rules (1800/500) Dialog (Roadmap D4-194).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeInsulinCorrectionFactor, computeInsulinCarbRatio, computeInsulinBasalShare, parseStrictFinite } from "../lib/insulin-tdd-rules-calc";

export function InsulinTddDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"correction" | "carb" | "basal">("correction");
  const [v0, setV0] = useState("50");
  const [v1, setV1] = useState("50");
  const [v2, setV2] = useState("50");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Total daily dose (units) must be a finite number." } : computeInsulinCorrectionFactor({ tddUnits: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Total daily dose (units) must be a finite number." } : computeInsulinCarbRatio({ tddUnits: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Total daily dose (units) must be a finite number." } : computeInsulinBasalShare({ tddUnits: v });
  }, [v2]);
  const active = tab === "correction" ? r0 : tab === "carb" ? r1 : tab === "basal" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Insulin TDD Rules (1800/500)" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="insulin-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Insulin TDD Rules (1800/500)">
          {([["correction", "Correction"], ["carb", "Carb Ratio"], ["basal", "Basal"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`insulin-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "correction" && <label className="flex flex-col gap-1 text-secondary"><span>Total daily dose (units)</span><input data-testid="insulin-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "carb" && <label className="flex flex-col gap-1 text-secondary"><span>Total daily dose (units)</span><input data-testid="insulin-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "basal" && <label className="flex flex-col gap-1 text-secondary"><span>Total daily dose (units)</span><input data-testid="insulin-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="insulin-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="insulin-output">
            {tab === "correction" && r0.ok && <span>{r0.value.toPrecision(4)} mg/dL per unit</span>}
            {tab === "carb" && r1.ok && <span>{r1.value.toPrecision(4)} g per unit</span>}
            {tab === "basal" && r2.ok && <span>{r2.value.toPrecision(4)} units/day basal</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
