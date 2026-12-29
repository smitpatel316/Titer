// ICH Q3D Elemental Impurity PDE Limits Dialog (Roadmap D4-166).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeQ3dLimit, computeQ3dExposure, computeQ3dMaxDose, parseStrictFinite } from "../lib/ich-q3d-elemental-pde-calc";

export function IchQ3dElementalPdeDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"limit" | "exposure" | "max-dose">("limit");
  const [v0, setV0] = useState("2");
  const [v1, setV1] = useState("2.5");
  const [v2, setV2] = useState("2.5");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Daily dose g/day (PDE 5 ug/day, lead oral) must be a finite number." } : computeQ3dLimit({ dailyDoseG: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Measured ppm (dose 1 g/day, PDE 5 ug/day) must be a finite number." } : computeQ3dExposure({ concentrationPpm: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Measured ppm (PDE 5 ug/day) must be a finite number." } : computeQ3dMaxDose({ concentrationPpm: v });
  }, [v2]);
  const active = tab === "limit" ? r0 : tab === "exposure" ? r1 : tab === "max-dose" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="ICH Q3D Elemental Impurity PDE Limits" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="q3d-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="ICH Q3D Elemental Impurity PDE Limits">
          {([["limit", "Limit"], ["exposure", "Exposure"], ["max-dose", "Max Dose"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`q3d-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "limit" && <label className="flex flex-col gap-1 text-secondary"><span>Daily dose g/day (PDE 5 ug/day, lead oral)</span><input data-testid="q3d-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "exposure" && <label className="flex flex-col gap-1 text-secondary"><span>Measured ppm (dose 1 g/day, PDE 5 ug/day)</span><input data-testid="q3d-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "max-dose" && <label className="flex flex-col gap-1 text-secondary"><span>Measured ppm (PDE 5 ug/day)</span><input data-testid="q3d-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="q3d-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="q3d-output">
            {tab === "limit" && r0.ok && <span>Limit={r0.limitPpm.toPrecision(4)} ppm</span>}
            {tab === "exposure" && r1.ok && <span>{r1.pctPde.toPrecision(4)}% of PDE</span>}
            {tab === "max-dose" && r2.ok && <span>Max dose={r2.maxDoseG.toPrecision(4)} g/day</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
