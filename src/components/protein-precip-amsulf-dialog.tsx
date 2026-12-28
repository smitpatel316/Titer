// Ammonium Sulfate Protein Precipitation Dialog (Roadmap D4-134).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeAmsulfCutGrams,
  computeDialysisSaltDecay,
  computeTwoStepCutPlan,
  parseStrictFinite,
} from "../lib/protein-precip-amsulf-calc";

export function ProteinPrecipAmsulfDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"amsulf-cut-grams" | "two-step-cut-plan" | "dialysis-salt-decay">("amsulf-cut-grams");
  const [target, setTarget] = useState("60");
  const [vol, setVol] = useState("100");
  const [changes, setChanges] = useState("3");

  const cutRes = useMemo(() => {
    const t = parseStrictFinite(target); const v = parseStrictFinite(vol);
    return t === null || v === null ? { ok: false as const, error: "Inputs must be finite." } : computeAmsulfCutGrams({ initialPct: 20, targetPct: t, volumeMl: v, tempC: 0 });
  }, [target, vol]);

  const twoRes = useMemo(() => {
    const v = parseStrictFinite(vol);
    return v === null ? { ok: false as const, error: "Volume must be finite." } : computeTwoStepCutPlan({ lowCutPct: 30, highCutPct: 65, volumeMl: v, tempC: 0 });
  }, [vol]);

  const diaRes = useMemo(() => {
    const c = parseStrictFinite(changes);
    return c === null ? { ok: false as const, error: "Changes must be finite." } : computeDialysisSaltDecay({ sampleVolMl: 5, bufferVolMl: 500, changes: c, initialSaltMm: 2000 });
  }, [changes]);

  const active = tab === "amsulf-cut-grams" ? cutRes : tab === "two-step-cut-plan" ? twoRes : diaRes;

  return (
    <Dialog open={open} onClose={onClose} title="Ammonium Sulfate Precipitation & Dialysis" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="ams-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Ammonium sulfate calculators">
          {([["amsulf-cut-grams", "Single Cut"], ["two-step-cut-plan", "Two-Step Cut"], ["dialysis-salt-decay", "Dialysis Decay"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`ams-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "amsulf-cut-grams" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Target % (20→X)</span><input data-testid="ams-target" value={target} onChange={(e) => setTarget(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Volume (mL)</span><input value={vol} onChange={(e) => setVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {tab === "two-step-cut-plan" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Sample volume (mL)</span><input value={vol} onChange={(e) => setVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "dialysis-salt-decay" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Buffer changes</span><input value={changes} onChange={(e) => setChanges(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="ams-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ams-output">
            {tab === "amsulf-cut-grams" && cutRes.ok && <span>{cutRes.gramsPerLiter.toFixed(1)} g/L | Add={cutRes.totalGrams.toFixed(1)} g</span>}
            {tab === "two-step-cut-plan" && twoRes.ok && <span>Step1={twoRes.step1Grams.toFixed(1)} g | Step2={twoRes.step2Grams.toFixed(1)} g</span>}
            {tab === "dialysis-salt-decay" && diaRes.ok && <span>Residual={diaRes.residualSaltMm.toExponential(2)} mM</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
