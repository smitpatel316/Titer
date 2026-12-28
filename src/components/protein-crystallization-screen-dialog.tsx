// Crystallization Drop, Reservoir & Cryo Dialog (Roadmap D4-153).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDropEquilibration, computeReservoirDilution, computeCryoprotectantAddition, parseStrictFinite } from "../lib/protein-crystallization-screen-calc";

export function ProteinCrystallizationScreenDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"drop-equilibration" | "reservoir-dilution" | "cryoprotectant">("drop-equilibration");
  const [v0, setV0] = useState("10");
  const [v1, setV1] = useState("20");
  const [v2, setV2] = useState("25");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Protein stock mg/mL (1 uL + 1 uL reservoir) must be a finite number." } : computeDropEquilibration({ proteinStockMgMl: v, proteinVolUl: 1, reservoirVolUl: 1 });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Target precipitant % (40% stock, 1000 uL) must be a finite number." } : computeReservoirDilution({ stockPct: 40, targetPct: v, finalVolUl: 1000 });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Target cryoprotectant % (2 uL drop, 50% stock) must be a finite number." } : computeCryoprotectantAddition({ dropVolUl: 2, targetPct: v });
  }, [v2]);
  const active = tab === "drop-equilibration" ? r0 : tab === "reservoir-dilution" ? r1 : tab === "cryoprotectant" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Crystallization Drop, Reservoir & Cryo" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="xtal-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Crystallization Drop, Reservoir & Cryo">
          {([["drop-equilibration", "Drop Equilibration"], ["reservoir-dilution", "Reservoir Dilution"], ["cryoprotectant", "Cryoprotectant"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`xtal-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "drop-equilibration" && <label className="flex flex-col gap-1 text-secondary"><span>Protein stock mg/mL (1 uL + 1 uL reservoir)</span><input data-testid="xtal-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "reservoir-dilution" && <label className="flex flex-col gap-1 text-secondary"><span>Target precipitant % (40% stock, 1000 uL)</span><input data-testid="xtal-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "cryoprotectant" && <label className="flex flex-col gap-1 text-secondary"><span>Target cryoprotectant % (2 uL drop, 50% stock)</span><input data-testid="xtal-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="xtal-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="xtal-output">
            {tab === "drop-equilibration" && r0.ok && <span>Equilibrated={r0.equilibratedProteinMgMl.toFixed(1)} mg/mL</span>}
            {tab === "reservoir-dilution" && r1.ok && <span>Stock={r1.stockVolUl.toFixed(0)} uL</span>}
            {tab === "cryoprotectant" && r2.ok && <span>Add={r2.cryoVolUl.toFixed(2)} uL</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
