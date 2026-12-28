// Sterile Filtration Vmax Sizing Dialog (Roadmap D4-128).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeAreaSafetyFactor,
  computeFluxPressureDrop,
  computeVmaxSizing,
  parseStrictFinite,
} from "../lib/sterile-filter-vmax-calc";

export function SterileFilterVmaxDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"vmax-sizing" | "area-safety-factor" | "flux-pressure-drop">("vmax-sizing");
  const [batchL, setBatchL] = useState("100");
  const [sf, setSf] = useState("1.5");
  const [flow, setFlow] = useState("2");

  const vmaxRes = useMemo(() => {
    const b = parseStrictFinite(batchL);
    return b === null ? { ok: false as const, error: "Batch volume must be finite." } : computeVmaxSizing({ time1Min: 5, vol1Ml: 200, time2Min: 15, vol2Ml: 450, testAreaCm2: 10, batchVolL: b });
  }, [batchL]);

  const areaRes = useMemo(() => {
    const s = parseStrictFinite(sf);
    return s === null ? { ok: false as const, error: "Safety factor must be finite." } : computeAreaSafetyFactor({ batchVolL: 100, vMaxLM2: 800, safetyFactor: s });
  }, [sf]);

  const fluxRes = useMemo(() => {
    const f = parseStrictFinite(flow);
    return f === null ? { ok: false as const, error: "Flow rate must be finite." } : computeFluxPressureDrop({ flowRateLMin: f, areaM2: 0.2, deltaPBar: 1.5 });
  }, [flow]);

  const active = tab === "vmax-sizing" ? vmaxRes : tab === "area-safety-factor" ? areaRes : fluxRes;

  return (
    <Dialog open={open} onClose={onClose} title="Sterile Filtration Vmax & Sizing Planner" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="sfv-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Sterile filter calculators">
          {([["vmax-sizing", "Vmax Sizing"], ["area-safety-factor", "Area Safety"], ["flux-pressure-drop", "Flux & ΔP"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`sfv-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "vmax-sizing" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Batch volume (L)</span><input data-testid="sfv-batch" value={batchL} onChange={(e) => setBatchL(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "area-safety-factor" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Safety factor (&gt;= 1)</span><input data-testid="sfv-sf" value={sf} onChange={(e) => setSf(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "flux-pressure-drop" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Flow rate (L/min)</span><input value={flow} onChange={(e) => setFlow(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="sfv-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sfv-output">
            {tab === "vmax-sizing" && vmaxRes.ok && <span>Vmax={vmaxRes.vMaxLM2.toFixed(0)} L/m² | MinArea={vmaxRes.minAreaCm2.toFixed(0)} cm²</span>}
            {tab === "area-safety-factor" && areaRes.ok && <span>DesignArea={areaRes.designAreaCm2.toFixed(0)} cm² | Load={areaRes.loadingLM2.toFixed(0)} L/m²</span>}
            {tab === "flux-pressure-drop" && fluxRes.ok && <span>Flux={fluxRes.fluxLMH.toFixed(0)} LMH | Perm={fluxRes.cleanWaterPerm.toFixed(0)} LMH/bar</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
