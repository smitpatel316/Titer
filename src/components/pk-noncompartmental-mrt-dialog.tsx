// Non-Compartmental PK (NCA) & MRT Dialog (Roadmap D4-121).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeNcaExtrapQc,
  computeNcaLinLog,
  computeNcaSteadyState,
  parsePkTimeConcText,
  parseStrictFinite,
} from "../lib/pk-noncompartmental-mrt-calc";

const DEFAULT_PK = "time,conc\n0,100\n1,75\n2,56\n4,32\n8,10\n12,3.2";

export function PkNoncompartmentalMrtDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"nca-lin-log" | "nca-steady-state" | "nca-extrap-qc">("nca-lin-log");
  const [pkText, setPkText] = useState(DEFAULT_PK);
  const [dose, setDose] = useState("100");
  const [tau, setTau] = useState("12");
  const [extrap, setExtrap] = useState("12");

  const ncaRes = useMemo(() => {
    const p = parsePkTimeConcText(pkText);
    const d = parseStrictFinite(dose);
    if (!p.ok) return p;
    return d === null ? { ok: false as const, error: "Dose must be finite." } : computeNcaLinLog({ points: p.points, dose: d, route: "iv-bolus", terminalPoints: 3 });
  }, [pkText, dose]);

  const ssRes = useMemo(() => {
    const t = parseStrictFinite(tau);
    const d = parseStrictFinite(dose);
    return t === null || d === null
      ? { ok: false as const, error: "Tau and dose must be finite." }
      : computeNcaSteadyState({ aucTau: 360, cMaxSs: 60, cMinSs: 12, tau: t, dose: d, tHalf: 4 });
  }, [tau, dose]);

  const qcRes = useMemo(() => {
    const e = parseStrictFinite(extrap);
    return e === null
      ? { ok: false as const, error: "Extrap % must be finite." }
      : computeNcaExtrapQc({ aucExtrapPct: e, tStart: 4, tLast: 12, tHalf: 2.4, adjR2: 0.99 });
  }, [extrap]);

  const active = tab === "nca-lin-log" ? ncaRes : tab === "nca-steady-state" ? ssRes : qcRes;

  return (
    <Dialog open={open} onClose={onClose} title="Non-Compartmental PK (NCA) & MRT" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="nca-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="NCA calculators">
          {([["nca-lin-log", "Lin-Up/Log-Down"], ["nca-steady-state", "Steady-State"], ["nca-extrap-qc", "Extrap QC"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`nca-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "nca-lin-log" && (
          <div className="flex flex-col gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Dose (mg)</span><input data-testid="nca-dose" value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Time, Concentration</span><textarea data-testid="nca-input" rows={4} value={pkText} onChange={(e) => setPkText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
          </div>
        )}
        {tab === "nca-steady-state" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Dosing interval τ (h)</span><input value={tau} onChange={(e) => setTau(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "nca-extrap-qc" && (
          <label className="flex flex-col gap-1 text-secondary"><span>AUC_%extrap</span><input data-testid="nca-extrap" value={extrap} onChange={(e) => setExtrap(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="nca-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="nca-output">
            {tab === "nca-lin-log" && ncaRes.ok && <span>AUC∞={ncaRes.aucInf.toFixed(1)} | MRT={ncaRes.mrt.toFixed(2)} | t½={ncaRes.tHalf.toFixed(2)} | CL={ncaRes.clearance.toFixed(3)}</span>}
            {tab === "nca-steady-state" && ssRes.ok && <span>Cavg={ssRes.cAvg.toFixed(1)} | R_ac={ssRes.rAc.toFixed(2)} | %PTF={ssRes.ptfPct.toFixed(0)}%</span>}
            {tab === "nca-extrap-qc" && qcRes.ok && <span>{qcRes.passFdaEma ? "PASS" : "FAIL"} | span={qcRes.spanRatio.toFixed(2)}× t½</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
