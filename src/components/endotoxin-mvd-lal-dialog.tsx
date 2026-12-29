// Endotoxin Limit, MVD & LAL Dilution Check Dialog (Roadmap D4-161).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeEndotoxinLimit, computeEndotoxinMvd, computeEndotoxinDilutionCheck, parseStrictFinite } from "../lib/endotoxin-mvd-lal-calc";

export function EndotoxinMvdLalDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"limit" | "mvd" | "dilution-check">("limit");
  const [v0, setV0] = useState("10");
  const [v1, setV1] = useState("0.5");
  const [v2, setV2] = useState("100");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Max dose mg/kg/h (K=5 EU/kg/h IV) must be a finite number." } : computeEndotoxinLimit({ maxDoseMgKgH: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Limit EU/mg (10 mg/mL, lambda 0.03) must be a finite number." } : computeEndotoxinMvd({ limitEuMg: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Proposed dilution (EL 0.5, 10 mg/mL) must be a finite number." } : computeEndotoxinDilutionCheck({ dilution: v });
  }, [v2]);
  const active = tab === "limit" ? r0 : tab === "mvd" ? r1 : tab === "dilution-check" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Endotoxin Limit, MVD & LAL Dilution Check" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="endotoxin-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Endotoxin Limit, MVD & LAL Dilution Check">
          {([["limit", "Limit"], ["mvd", "MVD"], ["dilution-check", "Dilution Check"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`endotoxin-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "limit" && <label className="flex flex-col gap-1 text-secondary"><span>Max dose mg/kg/h (K=5 EU/kg/h IV)</span><input data-testid="endotoxin-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "mvd" && <label className="flex flex-col gap-1 text-secondary"><span>Limit EU/mg (10 mg/mL, lambda 0.03)</span><input data-testid="endotoxin-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "dilution-check" && <label className="flex flex-col gap-1 text-secondary"><span>Proposed dilution (EL 0.5, 10 mg/mL)</span><input data-testid="endotoxin-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="endotoxin-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="endotoxin-output">
            {tab === "limit" && r0.ok && <span>EL={r0.limitEuMg.toFixed(2)} EU/mg</span>}
            {tab === "mvd" && r1.ok && <span>MVD={r1.mvd.toFixed(0)}-fold</span>}
            {tab === "dilution-check" && r2.ok && <span>{r2.valid ? 'VALID' : 'INVALID'}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
