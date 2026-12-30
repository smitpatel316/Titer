// Residual Solvent PDE Limits & Exposure Dialog (Roadmap D4-163).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSolventOption1Limit, computeSolventDoseLimit, computeSolventExposure, parseStrictFinite } from "../lib/residual-solvent-pde-limit-calc";

export function ResidualSolventPdeLimitDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"option1-limit" | "dose-limit" | "exposure">("option1-limit");
  const [v0, setV0] = useState("8.9");
  const [v1, setV1] = useState("2");
  const [v2, setV2] = useState("1000");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "PDE mg/day (10 g/day dose) must be a finite number." } : computeSolventOption1Limit({ pdeMgDay: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Daily dose g (example PDE 5 mg/day) must be a finite number." } : computeSolventDoseLimit({ dailyDoseG: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Measured ppm (1 g/day, example PDE 5) must be a finite number." } : computeSolventExposure({ measuredPpm: v });
  }, [v2]);
  const active = tab === "option1-limit" ? r0 : tab === "dose-limit" ? r1 : tab === "exposure" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Residual Solvent PDE Limits & Exposure" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="solventpde-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Residual Solvent PDE Limits & Exposure">
          {([["option1-limit", "Option 1 Limit"], ["dose-limit", "Dose Limit"], ["exposure", "Exposure"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`solventpde-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "option1-limit" && <label className="flex flex-col gap-1 text-secondary"><span>PDE mg/day (10 g/day dose)</span><input data-testid="solventpde-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "dose-limit" && <label className="flex flex-col gap-1 text-secondary"><span>Daily dose g (example PDE 5 mg/day)</span><input data-testid="solventpde-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "exposure" && <label className="flex flex-col gap-1 text-secondary"><span>Measured ppm (1 g/day, example PDE 5)</span><input data-testid="solventpde-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="solventpde-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="solventpde-output">
            {tab === "option1-limit" && r0.ok && <span>Limit={r0.limitPpm.toPrecision(4)} ppm</span>}
            {tab === "dose-limit" && r1.ok && <span>Limit={r1.limitPpm.toPrecision(4)} ppm</span>}
            {tab === "exposure" && r2.ok && <span>{r2.pctPde.toPrecision(4)}% of PDE</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
