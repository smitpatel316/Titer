// PK/PD Effect Compartment & Indirect Response Dialog (Roadmap D4-123).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeBiophaseKe0Lag,
  computeIndirectTurnoverPd,
  computePkpdDriverIndex,
  parseStrictFinite,
} from "../lib/pkpd-effect-compartment-calc";

export function PkpdEffectCompartmentDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"biophase-ke0-lag" | "indirect-turnover-pd" | "pkpd-driver-index">("biophase-ke0-lag");
  const [ke0, setKe0] = useState("0.5");
  const [conc, setConc] = useState("10");
  const [mic, setMic] = useState("2");

  const bioRes = useMemo(() => {
    const k = parseStrictFinite(ke0);
    return k === null ? { ok: false as const, error: "ke0 must be finite." } : computeBiophaseKe0Lag({ c0: 100, ke: 0.2, ke0: k, ec50: 25, hillN: 1.5, timeH: 2 });
  }, [ke0]);

  const idrRes = useMemo(() => {
    const c = parseStrictFinite(conc);
    return c === null ? { ok: false as const, error: "Conc must be finite." } : computeIndirectTurnoverPd({ kIn: 10, kOut: 0.5, modeType: "inhibition", maxFrac: 0.9, conc: c, ic50OrEc50: 5 });
  }, [conc]);

  const drvRes = useMemo(() => {
    const m = parseStrictFinite(mic);
    return m === null ? { ok: false as const, error: "MIC must be finite." } : computePkpdDriverIndex({ cMaxTotal: 40, auc24Total: 200, fu: 0.5, mic: m, tauH: 12, tHalfH: 4 });
  }, [mic]);

  const active = tab === "biophase-ke0-lag" ? bioRes : tab === "indirect-turnover-pd" ? idrRes : drvRes;

  return (
    <Dialog open={open} onClose={onClose} title="PK/PD Effect Compartment & Driver Indices" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="pkpd-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="PK/PD models">
          {([["biophase-ke0-lag", "Biophase ke0"], ["indirect-turnover-pd", "Indirect PD"], ["pkpd-driver-index", "PK/PD Drivers"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`pkpd-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "biophase-ke0-lag" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Equilibration rate ke0 (1/h)</span><input data-testid="pkpd-ke0" value={ke0} onChange={(e) => setKe0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "indirect-turnover-pd" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Drug concentration</span><input value={conc} onChange={(e) => setConc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "pkpd-driver-index" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Pathogen MIC</span><input value={mic} onChange={(e) => setMic(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="pkpd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pkpd-output">
            {tab === "biophase-ke0-lag" && bioRes.ok && <span>t_max={bioRes.tMaxEffect.toFixed(2)} h | Effect={bioRes.effectAtTimePct.toFixed(1)}%</span>}
            {tab === "indirect-turnover-pd" && idrRes.ok && <span>R_ss={idrRes.rSteadyState.toFixed(2)} ({idrRes.changePct.toFixed(1)}%)</span>}
            {tab === "pkpd-driver-index" && drvRes.ok && <span>fCmax/MIC={drvRes.fCmaxOverMic.toFixed(1)} | fT&gt;MIC={drvRes.fTimeAboveMicPct.toFixed(0)}%</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
