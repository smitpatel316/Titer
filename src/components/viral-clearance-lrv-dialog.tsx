// Viral Clearance LRV, Target & Spike Dilution Dialog (Roadmap D4-169).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeStepLrv, computeMaxPostTiter, computeSpikeDilution, parseStrictFinite } from "../lib/viral-clearance-lrv-calc";

export function ViralClearanceLrvDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"lrv" | "max-post" | "spike">("lrv");
  const [v0, setV0] = useState("2");
  const [v1, setV1] = useState("8");
  const [v2, setV2] = useState("10");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Post-step titer log10 (pre-step 8 log10) must be a finite number." } : computeStepLrv({ postLog10: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Pre-step titer log10 (target LRV 6) must be a finite number." } : computeMaxPostTiter({ preLog10: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Spike volume mL (stock 8 log10/mL into 1000 mL) must be a finite number." } : computeSpikeDilution({ spikeVolumeMl: v });
  }, [v2]);
  const active = tab === "lrv" ? r0 : tab === "max-post" ? r1 : tab === "spike" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Viral Clearance LRV, Target & Spike Dilution" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="virallrv-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Viral Clearance LRV, Target & Spike Dilution">
          {([["lrv", "Step LRV"], ["max-post", "Max Post Titer"], ["spike", "Spike Dilution"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`virallrv-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "lrv" && <label className="flex flex-col gap-1 text-secondary"><span>Post-step titer log10 (pre-step 8 log10)</span><input data-testid="virallrv-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "max-post" && <label className="flex flex-col gap-1 text-secondary"><span>Pre-step titer log10 (target LRV 6)</span><input data-testid="virallrv-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "spike" && <label className="flex flex-col gap-1 text-secondary"><span>Spike volume mL (stock 8 log10/mL into 1000 mL)</span><input data-testid="virallrv-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="virallrv-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="virallrv-output">
            {tab === "lrv" && r0.ok && <span>LRV={r0.lrv.toFixed(2)} log10</span>}
            {tab === "max-post" && r1.ok && <span>Max post={r1.maxPostLog10.toFixed(2)} log10</span>}
            {tab === "spike" && r2.ok && <span>{r2.finalLog10PerMl.toFixed(2)} log10/mL</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
