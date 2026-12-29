// Sterilizing Filter Integrity (Bubble Point, Diffusion, Pressure Hold) Dialog (Roadmap D4-168).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBubblePoint, computeDiffusiveFlowLimit, computePressureHoldLeak, parseStrictFinite } from "../lib/filter-integrity-test-calc";

export function FilterIntegrityTestDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"bubble-point" | "diffusive-flow" | "pressure-hold">("bubble-point");
  const [v0, setV0] = useState("0.22");
  const [v1, setV1] = useState("0.6");
  const [v2, setV2] = useState("10");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Pore size um (water-wet, theoretical) must be a finite number." } : computeBubblePoint({ poreUm: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Membrane area m2 (25 mL/min per m2) must be a finite number." } : computeDiffusiveFlowLimit({ areaM2: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Decay mbar/min (upstream volume 1000 mL) must be a finite number." } : computePressureHoldLeak({ decayMbarMin: v });
  }, [v2]);
  const active = tab === "bubble-point" ? r0 : tab === "diffusive-flow" ? r1 : tab === "pressure-hold" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Sterilizing Filter Integrity (Bubble Point, Diffusion, Pressure Hold)" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="filterint-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Sterilizing Filter Integrity (Bubble Point, Diffusion, Pressure Hold)">
          {([["bubble-point", "Bubble Point"], ["diffusive-flow", "Diffusive Flow"], ["pressure-hold", "Pressure Hold"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`filterint-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "bubble-point" && <label className="flex flex-col gap-1 text-secondary"><span>Pore size um (water-wet, theoretical)</span><input data-testid="filterint-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "diffusive-flow" && <label className="flex flex-col gap-1 text-secondary"><span>Membrane area m2 (25 mL/min per m2)</span><input data-testid="filterint-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "pressure-hold" && <label className="flex flex-col gap-1 text-secondary"><span>Decay mbar/min (upstream volume 1000 mL)</span><input data-testid="filterint-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="filterint-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="filterint-output">
            {tab === "bubble-point" && r0.ok && <span>Bubble point={r0.bubblePointBar.toPrecision(4)} bar</span>}
            {tab === "diffusive-flow" && r1.ok && <span>Limit={r1.limitMlMin.toPrecision(4)} mL/min</span>}
            {tab === "pressure-hold" && r2.ok && <span>Leak={r2.leakMlMin.toPrecision(4)} mL/min</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
