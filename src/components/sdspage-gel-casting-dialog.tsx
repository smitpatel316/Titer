// SDS-PAGE Gel Casting Dialog (Roadmap D4-124).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeGradientGelSolutions,
  computeResolvingStackingMix,
  computeTargetKdaSelector,
  parseStrictFinite,
} from "../lib/sdspage-gel-casting-calc";

export function SdspageGelCastingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"resolving-stacking-mix" | "target-kda-selector" | "gradient-gel-solutions">("resolving-stacking-mix");
  const [resPct, setResPct] = useState("12");
  const [kda, setKda] = useState("45");
  const [highPct, setHighPct] = useState("15");

  const mixRes = useMemo(() => {
    const p = parseStrictFinite(resPct);
    return p === null ? { ok: false as const, error: "Resolving %T must be finite." } : computeResolvingStackingMix({ gelCount: 2, resolvingVolPerGelMl: 7.5, stackingVolPerGelMl: 2.5, resolvingPct: p, stockAcrylamidePct: 30 });
  }, [resPct]);

  const kdaRes = useMemo(() => {
    const k = parseStrictFinite(kda);
    return k === null ? { ok: false as const, error: "kDa must be finite." } : computeTargetKdaSelector({ targetKda: k });
  }, [kda]);

  const gradRes = useMemo(() => {
    const h = parseStrictFinite(highPct);
    return h === null ? { ok: false as const, error: "High %T must be finite." } : computeGradientGelSolutions({ lowPct: 4, highPct: h, totalGradientMl: 10, stockAcrylamidePct: 30 });
  }, [highPct]);

  const active = tab === "resolving-stacking-mix" ? mixRes : tab === "target-kda-selector" ? kdaRes : gradRes;

  return (
    <Dialog open={open} onClose={onClose} title="SDS-PAGE Gel Casting Planner" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="sds-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="SDS-PAGE calculators">
          {([["resolving-stacking-mix", "Resolving/Stacking"], ["target-kda-selector", "kDa Selector"], ["gradient-gel-solutions", "Gradient Gel"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`sds-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "resolving-stacking-mix" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Resolving %T (6–20%)</span><input data-testid="sds-pct" value={resPct} onChange={(e) => setResPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "target-kda-selector" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Target MW (kDa)</span><input value={kda} onChange={(e) => setKda(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "gradient-gel-solutions" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Heavy %T (high end)</span><input value={highPct} onChange={(e) => setHighPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="sds-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sds-output">
            {tab === "resolving-stacking-mix" && mixRes.ok && <span>Acrylamide={mixRes.resolving.acrylamideMl.toFixed(1)} mL | H2O={mixRes.resolving.waterMl.toFixed(1)} mL</span>}
            {tab === "target-kda-selector" && kdaRes.ok && <span>{kdaRes.recommendedPct} | {kdaRes.bufferSystem}</span>}
            {tab === "gradient-gel-solutions" && gradRes.ok && <span>Heavy={gradRes.heavyAcrylamideMl.toFixed(2)} mL | Sucrose={gradRes.heavySucroseG.toFixed(2)} g</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
