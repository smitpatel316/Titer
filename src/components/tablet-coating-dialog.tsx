// Tablet Coating Weight Gain Dialog (Roadmap D4-186).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCoatingGain, computeCoatingMass, computeCoatingYield, parseStrictFinite } from "../lib/tablet-coating-weight-gain-calc";

export function TabletCoatingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"gain" | "mass" | "yield">("gain");
  const [v0, setV0] = useState("515");
  const [v1, setV1] = useState("3");
  const [v2, setV2] = useState("47.5");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Coated tablet mg (core 500 mg) must be a finite number." } : computeCoatingGain({ coatedMg: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Gain % (core 500 mg) must be a finite number." } : computeCoatingMass({ gainPct: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Coated batch kg (theoretical 50 kg) must be a finite number." } : computeCoatingYield({ coatedBatchKg: v });
  }, [v2]);
  const active = tab === "gain" ? r0 : tab === "mass" ? r1 : tab === "yield" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Tablet Coating Weight Gain" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="coating-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Tablet Coating Weight Gain">
          {([["gain", "Gain"], ["mass", "Mass"], ["yield", "Yield"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`coating-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "gain" && <label className="flex flex-col gap-1 text-secondary"><span>Coated tablet mg (core 500 mg)</span><input data-testid="coating-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "mass" && <label className="flex flex-col gap-1 text-secondary"><span>Gain % (core 500 mg)</span><input data-testid="coating-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "yield" && <label className="flex flex-col gap-1 text-secondary"><span>Coated batch kg (theoretical 50 kg)</span><input data-testid="coating-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="coating-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="coating-output">
            {tab === "gain" && r0.ok && <span>Gain {r0.gainPct.toPrecision(4)}%</span>}
            {tab === "mass" && r1.ok && <span>{r1.coatingMg.toPrecision(4)} mg</span>}
            {tab === "yield" && r2.ok && <span>Yield {r2.yieldPct.toPrecision(4)}%</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
