// PLGA Microsphere Loading, Release & Dose Dialog (Roadmap D4-155).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePlgaLoading, computePlgaHiguchiRelease, computePlgaDepotDose, parseStrictFinite } from "../lib/plga-microsphere-depot-calc";

export function PlgaMicrosphereDepotDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"loading" | "higuchi-release" | "depot-dose">("loading");
  const [v0, setV0] = useState("8");
  const [v1, setV1] = useState("10");
  const [v2, setV2] = useState("1");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Actual loading % (50 mg drug / 450 mg PLGA) must be a finite number." } : computePlgaLoading({ drugMg: 50, polymerMg: 450, actualLoadingPct: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "kH %/sqrt(day) (day 25) must be a finite number." } : computePlgaHiguchiRelease({ kHPctPerSqrtDay: v, days: 25 });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Target mg/day (30 days, 10% loading) must be a finite number." } : computePlgaDepotDose({ targetMgPerDay: v, durationDays: 30, loadingPct: 10 });
  }, [v2]);
  const active = tab === "loading" ? r0 : tab === "higuchi-release" ? r1 : tab === "depot-dose" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="PLGA Microsphere Loading, Release & Dose" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="plga-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="PLGA Microsphere Loading, Release & Dose">
          {([["loading", "Loading"], ["higuchi-release", "Higuchi Release"], ["depot-dose", "Depot Dose"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`plga-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "loading" && <label className="flex flex-col gap-1 text-secondary"><span>Actual loading % (50 mg drug / 450 mg PLGA)</span><input data-testid="plga-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "higuchi-release" && <label className="flex flex-col gap-1 text-secondary"><span>kH %/sqrt(day) (day 25)</span><input data-testid="plga-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "depot-dose" && <label className="flex flex-col gap-1 text-secondary"><span>Target mg/day (30 days, 10% loading)</span><input data-testid="plga-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="plga-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="plga-output">
            {tab === "loading" && r0.ok && <span>EE={r0.encapsulationEfficiencyPct.toFixed(0)}%</span>}
            {tab === "higuchi-release" && r1.ok && <span>Released={r1.releasedPct.toFixed(0)}%</span>}
            {tab === "depot-dose" && r2.ok && <span>Microspheres={r2.microsphereMg.toFixed(0)} mg</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
