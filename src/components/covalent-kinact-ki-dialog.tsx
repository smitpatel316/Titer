// Covalent Inhibitor kinact/KI & Burst Titration Dialog (Roadmap D4-139).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeKinactKiHyperbolic, computePresteadyBurstSite, computeTimeDepIc50Shift, parseStrictFinite } from "../lib/covalent-kinact-ki-calc";

export function CovalentKinactKiDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"kinact-ki-hyperbolic" | "presteady-burst-site" | "time-dep-ic50-shift">("kinact-ki-hyperbolic");
  const [ki, setKi] = useState("0.5");
  const [amp, setAmp] = useState("0.85");
  const [icPre, setIcPre] = useState("0.2");

  const kRes = useMemo(() => {
    const k = parseStrictFinite(ki);
    return k === null ? { ok: false as const, error: "KI must be finite." } : computeKinactKiHyperbolic({ kInactPerSec: 0.01, kiUm: k, concUm: 1 });
  }, [ki]);
  const bRes = useMemo(() => {
    const a = parseStrictFinite(amp);
    return a === null ? { ok: false as const, error: "Burst amplitude must be finite." } : computePresteadyBurstSite({ burstAmplitudeUm: a, nominalEnzymeUm: 1, burstRatePerSec: 2, steadyStateRateUmS: 0.5 });
  }, [amp]);
  const sRes = useMemo(() => {
    const i = parseStrictFinite(icPre);
    return i === null ? { ok: false as const, error: "IC50 must be finite." } : computeTimeDepIc50Shift({ ic50NoPreinc: 1.0, ic50Preinc: i, preincMin: 30 });
  }, [icPre]);
  const active = tab === "kinact-ki-hyperbolic" ? kRes : tab === "presteady-burst-site" ? bRes : sRes;

  return (
    <Dialog open={open} onClose={onClose} title="Covalent Inhibitor k_inact/K_I & Burst Titration" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="cov-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Covalent kinetics">
          {([["kinact-ki-hyperbolic", "k_inact/K_I"], ["presteady-burst-site", "Burst Site"], ["time-dep-ic50-shift", "IC50 Shift"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`cov-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "kinact-ki-hyperbolic" && <label className="flex flex-col gap-1 text-secondary"><span>K_I (µM)</span><input data-testid="cov-ki" value={ki} onChange={(e) => setKi(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "presteady-burst-site" && <label className="flex flex-col gap-1 text-secondary"><span>Burst amplitude (µM)</span><input value={amp} onChange={(e) => setAmp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "time-dep-ic50-shift" && <label className="flex flex-col gap-1 text-secondary"><span>IC50 after pre-inc</span><input value={icPre} onChange={(e) => setIcPre(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="cov-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cov-output">
            {tab === "kinact-ki-hyperbolic" && kRes.ok && <span>Eff={kRes.efficiencyM1S1.toExponential(2)} M⁻¹s⁻¹</span>}
            {tab === "presteady-burst-site" && bRes.ok && <span>Active={bRes.activeSiteFracPct.toFixed(0)}%</span>}
            {tab === "time-dep-ic50-shift" && sRes.ok && <span>Shift={sRes.foldShift.toFixed(1)}× ({sRes.timeDependentFlag ? "TDI" : "WEAK"})</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
