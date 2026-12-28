// Baculovirus Sf9 Expression Dialog (Roadmap D4-144).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHarvestYieldQc, computeMoiVirusInoculum, computeSf9CultureSplit, parseStrictFinite } from "../lib/baculovirus-sf9-expression-calc";

export function BaculovirusSf9ExpressionDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"moi-virus-inoculum" | "sf9-culture-split" | "harvest-yield-qc">("moi-virus-inoculum");
  const [moi, setMoi] = useState("2");
  const [curDens, setCurDens] = useState("4");
  const [mg, setMg] = useState("15");

  const moiRes = useMemo(() => {
    const m = parseStrictFinite(moi);
    return m === null ? { ok: false as const, error: "MOI must be finite." } : computeMoiVirusInoculum({ cultureVolMl: 500, cellDensityMPerMl: 2, targetMoi: m, virusTiterPfuPerMl: 1e8 });
  }, [moi]);
  const splitRes = useMemo(() => {
    const d = parseStrictFinite(curDens);
    return d === null ? { ok: false as const, error: "Density must be finite." } : computeSf9CultureSplit({ currentDensityMPerMl: d, targetDensityMPerMl: 0.8, targetVolMl: 500 });
  }, [curDens]);
  const yRes = useMemo(() => {
    const y = parseStrictFinite(mg);
    return y === null ? { ok: false as const, error: "Yield must be finite." } : computeHarvestYieldQc({ purifiedMg: y, cultureVolL: 0.5, harvestDensityMPerMl: 2 });
  }, [mg]);
  const active = tab === "moi-virus-inoculum" ? moiRes : tab === "sf9-culture-split" ? splitRes : yRes;

  return (
    <Dialog open={open} onClose={onClose} title="Baculovirus Sf9 Expression Planner" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="sf9-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Baculovirus Sf9 calculators">
          {([["moi-virus-inoculum", "MOI Inoculum"], ["sf9-culture-split", "Culture Split"], ["harvest-yield-qc", "Yield QC"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`sf9-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "moi-virus-inoculum" && <label className="flex flex-col gap-1 text-secondary"><span>Target MOI (PFU/cell)</span><input data-testid="sf9-moi" value={moi} onChange={(e) => setMoi(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "sf9-culture-split" && <label className="flex flex-col gap-1 text-secondary"><span>Current density (×10⁶/mL)</span><input value={curDens} onChange={(e) => setCurDens(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "harvest-yield-qc" && <label className="flex flex-col gap-1 text-secondary"><span>Purified protein (mg)</span><input value={mg} onChange={(e) => setMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="sf9-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sf9-output">
            {tab === "moi-virus-inoculum" && moiRes.ok && <span>Virus={moiRes.virusVolMl.toFixed(1)} mL</span>}
            {tab === "sf9-culture-split" && splitRes.ok && <span>Seed={splitRes.seedVolMl.toFixed(1)} mL</span>}
            {tab === "harvest-yield-qc" && yRes.ok && <span>Yield={yRes.yieldMgPerL.toFixed(1)} mg/L</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}