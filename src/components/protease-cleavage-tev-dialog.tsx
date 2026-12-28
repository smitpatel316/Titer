// TEV / HRV-3C Protease Cleavage Dialog (Roadmap D4-140).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCleavedBandImac, computeTempTimeScaling, computeTevMolarRatio, parseStrictFinite } from "../lib/protease-cleavage-tev-calc";

export function ProteaseCleavageTevDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"tev-molar-ratio" | "temp-time-scaling" | "cleaved-band-imac">("tev-molar-ratio");
  const [subMg, setSubMg] = useState("10");
  const [tgtC, setTgtC] = useState("16");
  const [fusMg, setFusMg] = useState("10");

  const molRes = useMemo(() => {
    const m = parseStrictFinite(subMg);
    return m === null ? { ok: false as const, error: "Mass must be finite." } : computeTevMolarRatio({ substrateMg: m, substrateMwKda: 50, proteaseStockMgMl: 2 });
  }, [subMg]);
  const tmpRes = useMemo(() => {
    const t = parseStrictFinite(tgtC);
    return t === null ? { ok: false as const, error: "Temp must be finite." } : computeTempTimeScaling({ refTimeH: 4, refTempC: 30, targetTempC: t });
  }, [tgtC]);
  const imRes = useMemo(() => {
    const f = parseStrictFinite(fusMg);
    return f === null ? { ok: false as const, error: "Fusion mass must be finite." } : computeCleavedBandImac({ fusionMg: f, fusionMwKda: 55, tagMwKda: 27 });
  }, [fusMg]);
  const active = tab === "tev-molar-ratio" ? molRes : tab === "temp-time-scaling" ? tmpRes : imRes;

  return (
    <Dialog open={open} onClose={onClose} title="TEV / HRV-3C Protease Cleavage Planner" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="tev-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="TEV cleavage calculators">
          {([["tev-molar-ratio", "Molar Ratio"], ["temp-time-scaling", "Temp/Time"], ["cleaved-band-imac", "Reverse IMAC"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`tev-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "tev-molar-ratio" && <label className="flex flex-col gap-1 text-secondary"><span>Substrate mass (mg)</span><input data-testid="tev-mg" value={subMg} onChange={(e) => setSubMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "temp-time-scaling" && <label className="flex flex-col gap-1 text-secondary"><span>Target temp (°C)</span><input value={tgtC} onChange={(e) => setTgtC(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "cleaved-band-imac" && <label className="flex flex-col gap-1 text-secondary"><span>Fusion mass (mg)</span><input value={fusMg} onChange={(e) => setFusMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="tev-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tev-output">
            {tab === "tev-molar-ratio" && molRes.ok && <span>TEV={molRes.proteaseMg.toFixed(3)} mg ({molRes.proteaseVolUl.toFixed(1)} µL)</span>}
            {tab === "temp-time-scaling" && tmpRes.ok && <span>Time={tmpRes.estimatedHours.toFixed(1)} h</span>}
            {tab === "cleaved-band-imac" && imRes.ok && <span>Target={imRes.targetYieldMg.toFixed(2)} mg</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
