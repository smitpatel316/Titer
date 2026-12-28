// Sucrose/CsCl Density Gradient & Rotor k-Factor Scaling Dialog (Roadmap D4-101).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCsclDensityFromRi, computeKFactorRunTime, computeSucroseDensity, parseStrictFinite } from "../lib/centrifuge-sucrose-gradient-calc";

export function CentrifugeSucroseGradientDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"sucrose-density" | "cscl-ri" | "k-factor-scale">("sucrose-density");
  const [pct, setPct] = useState("20");
  const [ri, setRi] = useState("1.4000");
  const [srcK, setSrcK] = useState("133");
  const [tgtK, setTgtK] = useState("200");
  const [srcTime, setSrcTime] = useState("60");

  const sucRes = useMemo(() => {
    const v = parseStrictFinite(pct);
    return v === null ? { ok: false as const, error: "Sucrose % must be finite." } : computeSucroseDensity({ pctWw: v });
  }, [pct]);
  const csclRes = useMemo(() => {
    const v = parseStrictFinite(ri);
    return v === null ? { ok: false as const, error: "Refractive index must be finite." } : computeCsclDensityFromRi({ refractiveIndex: v });
  }, [ri]);
  const kRes = useMemo(() => {
    const vals = [srcK, tgtK, srcTime].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "k-factors and time must be finite." };
    const [sk, tk, st] = vals as number[];
    return computeKFactorRunTime({ sourceK: sk, targetK: tk, sourceTimeMin: st });
  }, [srcK, tgtK, srcTime]);

  const activeResult = tab === "sucrose-density" ? sucRes : tab === "cscl-ri" ? csclRes : kRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog open={open} onClose={onClose} title="Sucrose / CsCl Gradients & Rotor k-Factor" size="wide" dismissLabel="Close"
      footer={onCreateTable && activeTable ? <Button variant="accent" data-testid="grad-insert-btn" onClick={() => onCreateTable(activeTable)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Gradient calculators">
          {([["sucrose-density", "Sucrose"], ["cscl-ri", "CsCl RI"], ["k-factor-scale", "k-Factor Scale"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`grad-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "sucrose-density" && <label className="flex max-w-[180px] flex-col gap-1 text-secondary"><span>Sucrose (% w/w)</span><input data-testid="grad-pct" value={pct} onChange={(e) => setPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "cscl-ri" && <label className="flex max-w-[180px] flex-col gap-1 text-secondary"><span>Refractive Index (n_D)</span><input value={ri} onChange={(e) => setRi(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "k-factor-scale" && <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1 text-secondary"><span>Source k</span><input value={srcK} onChange={(e) => setSrcK(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>Target k</span><input value={tgtK} onChange={(e) => setTgtK(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>Source Time (min)</span><input value={srcTime} onChange={(e) => setSrcTime(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        </div>}
        {!activeResult.ok ? (
          <div role="alert" data-testid="grad-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{activeResult.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="grad-output">
            {tab === "sucrose-density" && sucRes.ok && <span>ρ: {sucRes.densityGMl.toFixed(4)} g/mL | {sucRes.molarityM.toFixed(2)} M</span>}
            {tab === "cscl-ri" && csclRes.ok && <span>ρ: {csclRes.densityGMl.toFixed(4)} g/mL</span>}
            {tab === "k-factor-scale" && kRes.ok && <span>Target Time: {kRes.targetTimeMin.toFixed(1)} min</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
