// Biologics Viscosity (Ross-Minton), Syringe Glide Force & Injectable Dose Dialog (Roadmap D4-115).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeInjectableDoseVol, computeRossMintonVisc, computeSyringeGlideForce, parseStrictFinite } from "../lib/biologics-formulation-visc-calc";

export function BiologicsFormulationViscDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"syringe-glide-force" | "ross-minton-visc" | "injectable-dose-vol">("syringe-glide-force");
  const [visc, setVisc] = useState("10");
  const [vol, setVol] = useState("1.0");
  const [timeS, setTimeS] = useState("10");
  const [conc, setConc] = useState("150");
  const [dose, setDose] = useState("300");

  const sgRes = useMemo(() => {
    const v = [visc, vol, timeS].map(parseStrictFinite);
    if (v.some((x) => x === null)) return { ok: false as const, error: "All fields must be finite." };
    const [mu, vl, t] = v as number[];
    return computeSyringeGlideForce({ viscosityCp: mu, volumeMl: vl, injectionTimeS: t });
  }, [visc, vol, timeS]);
  const rmRes = useMemo(() => {
    const c = parseStrictFinite(conc);
    return c === null ? { ok: false as const, error: "Concentration must be finite." } : computeRossMintonVisc({ concMgMl: c });
  }, [conc]);
  const ivRes = useMemo(() => {
    const d = parseStrictFinite(dose); const c = parseStrictFinite(conc);
    return d === null || c === null ? { ok: false as const, error: "Dose and concentration must be finite." } : computeInjectableDoseVol({ doseMg: d, stockConcMgMl: c });
  }, [dose, conc]);

  const active = tab === "syringe-glide-force" ? sgRes : tab === "ross-minton-visc" ? rmRes : ivRes;

  return (
    <Dialog open={open} onClose={onClose} title="Biologics Viscosity, Syringe Force & Dose Volume" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="visc-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Biologics formulation calculators">
          {([["syringe-glide-force", "Syringe Glide"], ["ross-minton-visc", "Ross–Minton"], ["injectable-dose-vol", "Dose Volume"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`visc-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "syringe-glide-force" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Viscosity (cP)</span><input data-testid="visc-mu" value={visc} onChange={(e) => setVisc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Volume (mL)</span><input value={vol} onChange={(e) => setVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Time (s)</span><input value={timeS} onChange={(e) => setTimeS(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {tab === "ross-minton-visc" && (
          <label className="flex flex-col gap-1 text-secondary"><span>mAb Concentration (mg/mL)</span><input value={conc} onChange={(e) => setConc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "injectable-dose-vol" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Dose (mg)</span><input value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Stock (mg/mL)</span><input value={conc} onChange={(e) => setConc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="visc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="visc-output">
            {tab === "syringe-glide-force" && sgRes.ok && <span>Force: {sgRes.fTotalN.toFixed(1)} N ({sgRes.scAcceptable ? "OK" : "High"})</span>}
            {tab === "ross-minton-visc" && rmRes.ok && <span>Viscosity: {rmRes.etaCp.toFixed(1)} cP | Max conc: {rmRes.maxInjectableConcMgMl.toFixed(0)} mg/mL</span>}
            {tab === "injectable-dose-vol" && ivRes.ok && <span>Net: {ivRes.netDoseVolMl.toFixed(2)} mL | Sites: {ivRes.injectionSites}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
