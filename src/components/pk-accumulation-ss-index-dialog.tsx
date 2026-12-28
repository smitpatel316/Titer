// PK Accumulation, Fluctuation & Washout Dialog (Roadmap D4-151).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePkAccumulationIndex, computePkPeakTroughFluctuation, computePkWashoutThreshold, parseStrictFinite } from "../lib/pk-accumulation-ss-index-calc";

export function PkAccumulationSsIndexDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"accumulation-index" | "peak-trough-fluctuation" | "washout-threshold">("accumulation-index");
  const [v0, setV0] = useState("12");
  const [v1, setV1] = useState("100");
  const [v2, setV2] = useState("100");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Half-life (h, tau = 24 h) must be a finite number." } : computePkAccumulationIndex({ halfLifeH: v, tauH: 24 });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Cmax,ss (Cmin,ss = 25, Cavg,ss = 50) must be a finite number." } : computePkPeakTroughFluctuation({ cmaxSs: v, cminSs: 25, cavgSs: 50 });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Start concentration (threshold 3.125, t1/2 = 12 h) must be a finite number." } : computePkWashoutThreshold({ startConc: v, thresholdConc: 3.125, halfLifeH: 12 });
  }, [v2]);
  const active = tab === "accumulation-index" ? r0 : tab === "peak-trough-fluctuation" ? r1 : tab === "washout-threshold" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="PK Accumulation, Fluctuation & Washout" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="pkss-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="PK Accumulation, Fluctuation & Washout">
          {([["accumulation-index", "Accumulation"], ["peak-trough-fluctuation", "Fluctuation"], ["washout-threshold", "Washout"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`pkss-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "accumulation-index" && <label className="flex flex-col gap-1 text-secondary"><span>Half-life (h, tau = 24 h)</span><input data-testid="pkss-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "peak-trough-fluctuation" && <label className="flex flex-col gap-1 text-secondary"><span>Cmax,ss (Cmin,ss = 25, Cavg,ss = 50)</span><input data-testid="pkss-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "washout-threshold" && <label className="flex flex-col gap-1 text-secondary"><span>Start concentration (threshold 3.125, t1/2 = 12 h)</span><input data-testid="pkss-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="pkss-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pkss-output">
            {tab === "accumulation-index" && r0.ok && <span>R_ss={r0.accumulationIndex.toFixed(2)}</span>}
            {tab === "peak-trough-fluctuation" && r1.ok && <span>Fluctuation={r1.fluctuationPct.toFixed(0)}%</span>}
            {tab === "washout-threshold" && r2.ok && <span>Washout={r2.hours.toFixed(0)} h</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
