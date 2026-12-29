// A-a Gradient, P/F Ratio & Oxygenation Index Dialog (Roadmap D4-181).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAaGradient, computePfRatio, computeOxygenationIndex, parseStrictFinite } from "../lib/aa-gradient-pf-calc";

export function AaGradientPfDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"aa-gradient" | "pf-ratio" | "oxygenation-index">("aa-gradient");
  const [v0, setV0] = useState("80");
  const [v1, setV1] = useState("80");
  const [v2, setV2] = useState("15");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "PaO2 mmHg (FiO2 0.21, PaCO2 40) must be a finite number." } : computeAaGradient({ pao2MmHg: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "PaO2 mmHg (FiO2 0.4) must be a finite number." } : computePfRatio({ pao2MmHg: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Mean airway pressure cmH2O (FiO2 0.6, PaO2 80) must be a finite number." } : computeOxygenationIndex({ meanAirwayPressureCmH2o: v });
  }, [v2]);
  const active = tab === "aa-gradient" ? r0 : tab === "pf-ratio" ? r1 : tab === "oxygenation-index" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="A-a Gradient, P/F Ratio & Oxygenation Index" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="aagrad-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="A-a Gradient, P/F Ratio & Oxygenation Index">
          {([["aa-gradient", "A-a Gradient"], ["pf-ratio", "P/F Ratio"], ["oxygenation-index", "Oxygenation Index"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`aagrad-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "aa-gradient" && <label className="flex flex-col gap-1 text-secondary"><span>PaO2 mmHg (FiO2 0.21, PaCO2 40)</span><input data-testid="aagrad-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "pf-ratio" && <label className="flex flex-col gap-1 text-secondary"><span>PaO2 mmHg (FiO2 0.4)</span><input data-testid="aagrad-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "oxygenation-index" && <label className="flex flex-col gap-1 text-secondary"><span>Mean airway pressure cmH2O (FiO2 0.6, PaO2 80)</span><input data-testid="aagrad-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="aagrad-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="aagrad-output">
            {tab === "aa-gradient" && r0.ok && <span>A-a={r0.aaGradient.toPrecision(4)} mmHg</span>}
            {tab === "pf-ratio" && r1.ok && <span>P/F={r1.pfRatio.toPrecision(4)}</span>}
            {tab === "oxygenation-index" && r2.ok && <span>OI={r2.oxygenationIndex.toPrecision(4)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
