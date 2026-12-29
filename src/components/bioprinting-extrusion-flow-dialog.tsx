// Bioprinting Nozzle Shear, Filament & Print Time Dialog (Roadmap D4-160).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeNozzleShear, computeFilamentDiameter, computePrintTime, parseStrictFinite } from "../lib/bioprinting-extrusion-flow-calc";

export function BioprintingExtrusionFlowDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"nozzle-shear" | "filament" | "print-time">("nozzle-shear");
  const [v0, setV0] = useState("10");
  const [v1, setV1] = useState("10");
  const [v2, setV2] = useState("6000");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Flow uL/min (200 um radius, 0.5 Pa.s) must be a finite number." } : computeNozzleShear({ flowUlMin: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Print speed mm/s (10 uL/min) must be a finite number." } : computeFilamentDiameter({ speedMmS: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Path length mm (10 mm/s, 10 uL/min) must be a finite number." } : computePrintTime({ pathLengthMm: v });
  }, [v2]);
  const active = tab === "nozzle-shear" ? r0 : tab === "filament" ? r1 : tab === "print-time" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Bioprinting Nozzle Shear, Filament & Print Time" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="bioprint-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Bioprinting Nozzle Shear, Filament & Print Time">
          {([["nozzle-shear", "Nozzle Shear"], ["filament", "Filament"], ["print-time", "Print Time"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`bioprint-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "nozzle-shear" && <label className="flex flex-col gap-1 text-secondary"><span>Flow uL/min (200 um radius, 0.5 Pa.s)</span><input data-testid="bioprint-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "filament" && <label className="flex flex-col gap-1 text-secondary"><span>Print speed mm/s (10 uL/min)</span><input data-testid="bioprint-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "print-time" && <label className="flex flex-col gap-1 text-secondary"><span>Path length mm (10 mm/s, 10 uL/min)</span><input data-testid="bioprint-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="bioprint-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bioprint-output">
            {tab === "nozzle-shear" && r0.ok && <span>Shear={r0.shearStressPa.toFixed(1)} Pa</span>}
            {tab === "filament" && r1.ok && <span>Diameter={r1.filamentDiameterMm.toFixed(3)} mm</span>}
            {tab === "print-time" && r2.ok && <span>Time={r2.minutes.toFixed(1)} min</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
