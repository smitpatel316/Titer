// Fermentation Chemostat Monod, Washout Productivity & RQ/Pirt Balance Dialog (Roadmap D4-108).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeChemostatSteady, computeWashoutProductivity, computeYieldRqBalance, parseStrictFinite } from "../lib/fermentation-chemostat-monod-calc";

export function FermentationChemostatMonodDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"chemostat-steady" | "washout-productivity" | "yield-rq-balance">("chemostat-steady");
  const [muMax, setMuMax] = useState("0.6");
  const [ks, setKs] = useState("0.2");
  const [sIn, setSIn] = useState("10");
  const [dRate, setDRate] = useState("0.3");
  const [our, setOur] = useState("40");
  const [cer, setCer] = useState("40");

  const ssRes = useMemo(() => {
    const v = [muMax, ks, sIn, dRate].map(parseStrictFinite);
    if (v.some((x) => x === null)) return { ok: false as const, error: "All parameters must be finite." };
    const [m, k, s, d] = v as number[];
    return computeChemostatSteady({ muMaxPerH: m, ksGL: k, sInGL: s, dilutionRatePerH: d, yieldXS: 0.5 });
  }, [muMax, ks, sIn, dRate]);
  const optRes = useMemo(() => {
    const v = [muMax, ks, sIn].map(parseStrictFinite);
    if (v.some((x) => x === null)) return { ok: false as const, error: "All parameters must be finite." };
    const [m, k, s] = v as number[];
    return computeWashoutProductivity({ muMaxPerH: m, ksGL: k, sInGL: s, yieldXS: 0.5 });
  }, [muMax, ks, sIn]);
  const rqRes = useMemo(() => {
    const o = parseStrictFinite(our); const c = parseStrictFinite(cer);
    return o === null || c === null ? { ok: false as const, error: "OUR and CER must be finite." } : computeYieldRqBalance({ ourMmolLh: o, cerMmolLh: c, biomassGL: 5, muPerH: 0.2, yTrue: 0.5, maintenanceMs: 0.02 });
  }, [our, cer]);

  const active = tab === "chemostat-steady" ? ssRes : tab === "washout-productivity" ? optRes : rqRes;

  return (
    <Dialog open={open} onClose={onClose} title="Chemostat Monod, Washout & RQ/Pirt Balance" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="monod-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Chemostat calculators">
          {([["chemostat-steady", "Steady State"], ["washout-productivity", "Washout & D_opt"], ["yield-rq-balance", "RQ & Pirt"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`monod-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {(tab === "chemostat-steady" || tab === "washout-productivity") && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>μ_max (h⁻¹)</span><input value={muMax} onChange={(e) => setMuMax(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>K_s (g/L)</span><input value={ks} onChange={(e) => setKs(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>S_in (g/L)</span><input value={sIn} onChange={(e) => setSIn(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            {tab === "chemostat-steady" && <label className="flex flex-col gap-1 text-secondary"><span>Dilution rate D (h⁻¹)</span><input data-testid="monod-d" value={dRate} onChange={(e) => setDRate(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
          </div>
        )}
        {tab === "yield-rq-balance" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>OUR (mmol/L·h)</span><input value={our} onChange={(e) => setOur(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>CER (mmol/L·h)</span><input value={cer} onChange={(e) => setCer(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="monod-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="monod-output">
            {tab === "chemostat-steady" && ssRes.ok && <span>X: {ssRes.xBiomassGL.toFixed(2)} g/L | S: {ssRes.sEffluentGL.toFixed(2)} g/L | P: {ssRes.productivityGLH.toFixed(2)} g/L·h</span>}
            {tab === "washout-productivity" && optRes.ok && <span>D_opt: {optRes.dOptPerH.toFixed(3)} h⁻¹ | P_max: {optRes.pMaxGLH.toFixed(2)} g/L·h</span>}
            {tab === "yield-rq-balance" && rqRes.ok && <span>RQ: {rqRes.rq.toFixed(2)} ({rqRes.regime})</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
