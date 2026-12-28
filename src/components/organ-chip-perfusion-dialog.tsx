// Organ-Chip Shear, Residence & Oxygen Dialog (Roadmap D4-156).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeChipWallShear, computeChipResidenceTime, computeChipOxygenDelivery, parseStrictFinite } from "../lib/organ-chip-perfusion-calc";

export function OrganChipPerfusionDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"wall-shear" | "residence-time" | "oxygen-delivery">("wall-shear");
  const [v0, setV0] = useState("60");
  const [v1, setV1] = useState("10");
  const [v2, setV2] = useState("60");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Flow uL/min (1 mm x 100 um channel) must be a finite number." } : computeChipWallShear({ flowUlMin: v, widthMm: 1, heightUm: 100 });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Flow uL/min (1x100um x 20 mm) must be a finite number." } : computeChipResidenceTime({ flowUlMin: v, widthMm: 1, heightUm: 100, lengthMm: 20 });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Flow uL/min (200 uM inlet O2) must be a finite number." } : computeChipOxygenDelivery({ flowUlMin: v, inletO2Um: 200 });
  }, [v2]);
  const active = tab === "wall-shear" ? r0 : tab === "residence-time" ? r1 : tab === "oxygen-delivery" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Organ-Chip Shear, Residence & Oxygen" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="chip-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Organ-Chip Shear, Residence & Oxygen">
          {([["wall-shear", "Wall Shear"], ["residence-time", "Residence"], ["oxygen-delivery", "Oxygen"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`chip-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "wall-shear" && <label className="flex flex-col gap-1 text-secondary"><span>Flow uL/min (1 mm x 100 um channel)</span><input data-testid="chip-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "residence-time" && <label className="flex flex-col gap-1 text-secondary"><span>Flow uL/min (1x100um x 20 mm)</span><input data-testid="chip-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "oxygen-delivery" && <label className="flex flex-col gap-1 text-secondary"><span>Flow uL/min (200 uM inlet O2)</span><input data-testid="chip-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="chip-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="chip-output">
            {tab === "wall-shear" && r0.ok && <span>Shear={r0.shearDynCm2.toFixed(2)} dyn/cm2</span>}
            {tab === "residence-time" && r1.ok && <span>Residence={r1.residenceMin.toFixed(2)} min</span>}
            {tab === "oxygen-delivery" && r2.ok && <span>O2={r2.oxygenNmolMin.toFixed(1)} nmol/min</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
