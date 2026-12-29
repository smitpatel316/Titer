// Loss on Drying & Water Activity Dialog (Roadmap D4-180).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeLossOnDrying, computeDryBasisMoisture, computeWaterActivityBand, parseStrictFinite } from "../lib/moisture-water-activity-calc";

export function MoistureWaterActivityDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"loss-on-drying" | "dry-basis" | "water-activity">("loss-on-drying");
  const [v0, setV0] = useState("9.8");
  const [v1, setV1] = useState("20");
  const [v2, setV2] = useState("0.85");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Final weight g (initial 10 g) must be a finite number." } : computeLossOnDrying({ finalWeightG: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Wet-basis moisture % must be a finite number." } : computeDryBasisMoisture({ wetBasisPct: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Water activity aw (0-1) must be a finite number." } : computeWaterActivityBand({ waterActivity: v });
  }, [v2]);
  const active = tab === "loss-on-drying" ? r0 : tab === "dry-basis" ? r1 : tab === "water-activity" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Loss on Drying & Water Activity" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="moisture-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Loss on Drying & Water Activity">
          {([["loss-on-drying", "Loss on Drying"], ["dry-basis", "Dry Basis"], ["water-activity", "Water Activity"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`moisture-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "loss-on-drying" && <label className="flex flex-col gap-1 text-secondary"><span>Final weight g (initial 10 g)</span><input data-testid="moisture-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "dry-basis" && <label className="flex flex-col gap-1 text-secondary"><span>Wet-basis moisture %</span><input data-testid="moisture-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "water-activity" && <label className="flex flex-col gap-1 text-secondary"><span>Water activity aw (0-1)</span><input data-testid="moisture-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="moisture-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="moisture-output">
            {tab === "loss-on-drying" && r0.ok && <span>LOD={r0.lodPct.toPrecision(4)}%</span>}
            {tab === "dry-basis" && r1.ok && <span>Dry basis={r1.dryBasisPct.toPrecision(4)}%</span>}
            {tab === "water-activity" && r2.ok && <span>aw={r2.aw.toPrecision(4)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
