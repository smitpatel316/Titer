// DPI Blend, Emitted Dose & USP <905> Dialog (Roadmap D4-157).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDpiBlendRatio, computeDpiEmittedFineDose, computeUsp905AcceptanceValue, parseStrictFinite } from "../lib/inhaled-dry-powder-blending-calc";

export function InhaledDryPowderBlendingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"blend-ratio" | "emitted-fine-dose" | "usp905-acceptance">("blend-ratio");
  const [v0, setV0] = useState("4");
  const [v1, setV1] = useState("80");
  const [v2, setV2] = useState("100");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Drug % (25 mg dose, 10% fines) must be a finite number." } : computeDpiBlendRatio({ doseMg: 25, drugPct: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Emitted % (1 mg nominal, 50% FPF) must be a finite number." } : computeDpiEmittedFineDose({ nominalMg: 1, emittedPct: v, fineParticleFractionPct: 50 });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Unit % label offset demo (10 units near value) must be a finite number." } : computeUsp905AcceptanceValue({ unitsPctLabel: [v-2,v-1,v,v+1,v+2,v-1,v,v+1,v-2,v+2] });
  }, [v2]);
  const active = tab === "blend-ratio" ? r0 : tab === "emitted-fine-dose" ? r1 : tab === "usp905-acceptance" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="DPI Blend, Emitted Dose & USP <905>" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="dpi-insert-btn" onClick={() => onCreateTable(tab === "usp905-acceptance" ? { ...active.tableData, rows: [...active.tableData.rows, ["Note", "Demo synthetic units around the entered value; not measured content uniformity"]] } : active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="DPI Blend, Emitted Dose & USP <905>">
          {([["blend-ratio", "Blend Ratio"], ["emitted-fine-dose", "Emitted/Fine"], ["usp905-acceptance", "USP <905>"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`dpi-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "blend-ratio" && <label className="flex flex-col gap-1 text-secondary"><span>Drug % (25 mg dose, 10% fines)</span><input data-testid="dpi-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "emitted-fine-dose" && <label className="flex flex-col gap-1 text-secondary"><span>Emitted % (1 mg nominal, 50% FPF)</span><input data-testid="dpi-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "usp905-acceptance" && <label className="flex flex-col gap-1 text-secondary"><span>Unit % label offset demo (10 units near value)</span><input data-testid="dpi-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="dpi-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dpi-output">
            {tab === "blend-ratio" && r0.ok && <span>Carrier={r0.carrierMg.toFixed(1)} mg</span>}
            {tab === "emitted-fine-dose" && r1.ok && <span>FPD={r1.fineParticleMg.toFixed(2)} mg</span>}
            {tab === "usp905-acceptance" && r2.ok && <span>AV={r2.acceptanceValue.toFixed(1)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
