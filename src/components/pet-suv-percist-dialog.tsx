// PET SUV, SUL & PERCIST Threshold Dialog (Roadmap D4-173).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSuv, computeSul, computePercistThreshold, parseStrictFinite } from "../lib/pet-suv-percist-calc";

export function PetSuvPercistDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"suv" | "sul" | "percist">("suv");
  const [v0, setV0] = useState("10");
  const [v1, setV1] = useState("2.33");
  const [v2, setV2] = useState("3");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Activity kBq/mL (300 MBq, 70 kg) must be a finite number." } : computeSuv({ activityKbqMl: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "SUV (70 kg, BMI 25, female) must be a finite number." } : computeSul({ suv: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Lesion SULpeak (liver 1.5 +/- 0.2) must be a finite number." } : computePercistThreshold({ lesionSulPeak: v });
  }, [v2]);
  const active = tab === "suv" ? r0 : tab === "sul" ? r1 : tab === "percist" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="PET SUV, SUL & PERCIST Threshold" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="petsuv-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="PET SUV, SUL & PERCIST Threshold">
          {([["suv", "SUV"], ["sul", "SUL"], ["percist", "PERCIST"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`petsuv-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "suv" && <label className="flex flex-col gap-1 text-secondary"><span>Activity kBq/mL (300 MBq, 70 kg)</span><input data-testid="petsuv-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "sul" && <label className="flex flex-col gap-1 text-secondary"><span>SUV (70 kg, BMI 25, female)</span><input data-testid="petsuv-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "percist" && <label className="flex flex-col gap-1 text-secondary"><span>Lesion SULpeak (liver 1.5 +/- 0.2)</span><input data-testid="petsuv-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="petsuv-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="petsuv-output">
            {tab === "suv" && r0.ok && <span>SUV={r0.suv.toPrecision(4)}</span>}
            {tab === "sul" && r1.ok && <span>SUL={r1.sul.toPrecision(4)}</span>}
            {tab === "percist" && r2.ok && <span>Threshold={r2.threshold.toPrecision(4)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
