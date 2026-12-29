// Corrected Sodium, Calcium & Water Deficit Dialog (Roadmap D4-179).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCorrectedSodium, computeCorrectedCalcium, computeFreeWaterDeficit, parseStrictFinite } from "../lib/corrected-electrolytes-calc";

export function CorrectedElectrolytesDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"corrected-sodium" | "corrected-calcium" | "water-deficit">("corrected-sodium");
  const [v0, setV0] = useState("130");
  const [v1, setV1] = useState("8");
  const [v2, setV2] = useState("154");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Measured sodium mmol/L (glucose 400 mg/dL) must be a finite number." } : computeCorrectedSodium({ sodium: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Measured calcium mg/dL (albumin 2.5 g/dL) must be a finite number." } : computeCorrectedCalcium({ calciumMgDl: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Sodium mmol/L (weight 70 kg) must be a finite number." } : computeFreeWaterDeficit({ sodium: v });
  }, [v2]);
  const active = tab === "corrected-sodium" ? r0 : tab === "corrected-calcium" ? r1 : tab === "water-deficit" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Corrected Sodium, Calcium & Water Deficit" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="correlec-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Corrected Sodium, Calcium & Water Deficit">
          {([["corrected-sodium", "Corrected Sodium"], ["corrected-calcium", "Corrected Calcium"], ["water-deficit", "Water Deficit"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`correlec-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "corrected-sodium" && <label className="flex flex-col gap-1 text-secondary"><span>Measured sodium mmol/L (glucose 400 mg/dL)</span><input data-testid="correlec-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "corrected-calcium" && <label className="flex flex-col gap-1 text-secondary"><span>Measured calcium mg/dL (albumin 2.5 g/dL)</span><input data-testid="correlec-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "water-deficit" && <label className="flex flex-col gap-1 text-secondary"><span>Sodium mmol/L (weight 70 kg)</span><input data-testid="correlec-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="correlec-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="correlec-output">
            {tab === "corrected-sodium" && r0.ok && <span>Corrected Na={r0.correctedNa.toPrecision(4)}</span>}
            {tab === "corrected-calcium" && r1.ok && <span>Corrected Ca={r1.correctedCaMgDl.toPrecision(4)}</span>}
            {tab === "water-deficit" && r2.ok && <span>{r2.deficitL < 0 ? `Excess=${(-r2.deficitL).toPrecision(4)} L` : `Deficit=${r2.deficitL.toPrecision(4)} L`}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
