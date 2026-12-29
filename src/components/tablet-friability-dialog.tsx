// Tablet Friability & Tensile Strength Dialog (Roadmap D4-178).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFriability, computeTabletTensileStrength, computeTabletWeightDeviation, parseStrictFinite } from "../lib/tablet-friability-calc";

export function TabletFriabilityDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"friability" | "tensile-strength" | "weight-deviation">("friability");
  const [v0, setV0] = useState("6.45");
  const [v1, setV1] = useState("100");
  const [v2, setV2] = useState("525");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Final weight g (initial 6.5 g) must be a finite number." } : computeFriability({ finalWeightG: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Crushing force N (10 mm dia, 4 mm thick) must be a finite number." } : computeTabletTensileStrength({ crushingForceN: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Tablet weight mg (mean 500 mg) must be a finite number." } : computeTabletWeightDeviation({ tabletWeightMg: v });
  }, [v2]);
  const active = tab === "friability" ? r0 : tab === "tensile-strength" ? r1 : tab === "weight-deviation" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Tablet Friability & Tensile Strength" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="friab-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Tablet Friability & Tensile Strength">
          {([["friability", "Friability"], ["tensile-strength", "Tensile Strength"], ["weight-deviation", "Weight Deviation"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`friab-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "friability" && <label className="flex flex-col gap-1 text-secondary"><span>Final weight g (initial 6.5 g)</span><input data-testid="friab-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "tensile-strength" && <label className="flex flex-col gap-1 text-secondary"><span>Crushing force N (10 mm dia, 4 mm thick)</span><input data-testid="friab-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "weight-deviation" && <label className="flex flex-col gap-1 text-secondary"><span>Tablet weight mg (mean 500 mg)</span><input data-testid="friab-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="friab-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="friab-output">
            {tab === "friability" && r0.ok && <span>Loss={r0.lossPct.toPrecision(4)}%</span>}
            {tab === "tensile-strength" && r1.ok && <span>Tensile={r1.tensileMpa.toPrecision(4)} MPa</span>}
            {tab === "weight-deviation" && r2.ok && <span>Deviation={r2.deviationPct.toPrecision(4)}%</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
