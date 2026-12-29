// Inhaler Dose Uniformity Dialog (Roadmap D4-184).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDeliveredDose, computeFineParticleFraction, computeDoseUniformity, parseStrictFinite } from "../lib/inhaler-dose-uniformity-calc";

export function InhalerDoseDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"delivered" | "fine-particle" | "uniformity">("delivered");
  const [v0, setV0] = useState("85");
  const [v1, setV1] = useState("45");
  const [v2, setV2] = useState("100");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Delivered mcg (label 100 mcg) must be a finite number." } : computeDeliveredDose({ deliveredMcg: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Fine-particle mcg (delivered 90 mcg) must be a finite number." } : computeFineParticleFraction({ fineMcg: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Dose % label must be a finite number." } : computeDoseUniformity({ dosePctLabel: v });
  }, [v2]);
  const active = tab === "delivered" ? r0 : tab === "fine-particle" ? r1 : tab === "uniformity" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Inhaler Dose Uniformity" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="inhaler-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Inhaler Dose Uniformity">
          {([["delivered", "Delivered"], ["fine-particle", "Fine Particle"], ["uniformity", "Uniformity"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`inhaler-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "delivered" && <label className="flex flex-col gap-1 text-secondary"><span>Delivered mcg (label 100 mcg)</span><input data-testid="inhaler-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "fine-particle" && <label className="flex flex-col gap-1 text-secondary"><span>Fine-particle mcg (delivered 90 mcg)</span><input data-testid="inhaler-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "uniformity" && <label className="flex flex-col gap-1 text-secondary"><span>Dose % label</span><input data-testid="inhaler-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="inhaler-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="inhaler-output">
            {tab === "delivered" && r0.ok && <span>{r0.pctLabel.toPrecision(4)}% label</span>}
            {tab === "fine-particle" && r1.ok && <span>FPF {r1.fpfPct.toPrecision(4)}%</span>}
            {tab === "uniformity" && r2.ok && <span>Within window: {r2.withinWindow ? "yes" : "no"}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
