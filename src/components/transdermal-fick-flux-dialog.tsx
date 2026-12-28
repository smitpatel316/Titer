// Transdermal Fick Flux, Potts-Guy Kp & Lag-Time Dialog (Roadmap D4-131).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeFickSteadyFlux,
  computeLagTimeDiffusivity,
  computePottsGuyKp,
  parseStrictFinite,
} from "../lib/transdermal-fick-flux-calc";

export function TransdermalFickFluxDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"fick-steady-flux" | "potts-guy-kp" | "lag-time-diffusivity">("fick-steady-flux");
  const [slope, setSlope] = useState("0.25");
  const [mw, setMw] = useState("300");
  const [lag, setLag] = useState("2");

  const fluxRes = useMemo(() => {
    const s = parseStrictFinite(slope);
    return s === null ? { ok: false as const, error: "Slope must be finite." } : computeFickSteadyFlux({ amountSlopeMgH: s, areaCm2: 1.5, donorConcMgMl: 10 });
  }, [slope]);

  const pgRes = useMemo(() => {
    const m = parseStrictFinite(mw);
    return m === null ? { ok: false as const, error: "MW must be finite." } : computePottsGuyKp({ mwDa: m, logP: 2.5, satSolubilityMgMl: 1 });
  }, [mw]);

  const lagRes = useMemo(() => {
    const l = parseStrictFinite(lag);
    return l === null ? { ok: false as const, error: "Lag time must be finite." } : computeLagTimeDiffusivity({ thicknessCm: 0.002, lagTimeH: l, kpCmH: 0.005 });
  }, [lag]);

  const active = tab === "fick-steady-flux" ? fluxRes : tab === "potts-guy-kp" ? pgRes : lagRes;

  return (
    <Dialog open={open} onClose={onClose} title="Transdermal Fick Flux & Potts-Guy Kp" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="tff-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Transdermal flux tools">
          {([["fick-steady-flux", "Fick Jss"], ["potts-guy-kp", "Potts-Guy"], ["lag-time-diffusivity", "Lag Time"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`tff-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "fick-steady-flux" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Steady slope (mg/h)</span><input data-testid="tff-slope" value={slope} onChange={(e) => setSlope(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "potts-guy-kp" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Molecular weight (Da)</span><input value={mw} onChange={(e) => setMw(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "lag-time-diffusivity" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Lag time (h)</span><input value={lag} onChange={(e) => setLag(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="tff-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tff-output">
            {tab === "fick-steady-flux" && fluxRes.ok && <span>Jss={fluxRes.fluxJss.toFixed(3)} | Kp={fluxRes.kpCmH.toFixed(4)}</span>}
            {tab === "potts-guy-kp" && pgRes.ok && <span>logKp={pgRes.logKpCmH.toFixed(2)} | Jmax={pgRes.predictedMaxFluxUgCm2H.toFixed(2)}</span>}
            {tab === "lag-time-diffusivity" && lagRes.ok && <span>D={lagRes.diffusivityCm2H.toExponential(2)} | K={lagRes.partitionK.toFixed(1)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
