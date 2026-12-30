// Piperacillin-Tazobactam PK/PD Dialog (Roadmap D4-279).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computePiptazoFtMic,
  computePiptazoInfusionRate,
  computePiptazoRenalDose,
  parseStrictFinite,
} from "../lib/piperacillin-tazo-pkpd-calc";

type Tab = "piptazo-ft-mic" | "piptazo-renal-dose" | "piptazo-infusion-rate";

export function PiperacillinTazoPkpdDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("piptazo-ft-mic");
  const [doseG, setDoseG] = useState("4.5");
  const [interval, setInterval] = useState("8");
  const [infusion, setInfusion] = useState("4");
  const [crcl, setCrcl] = useState("80");
  const [weight, setWeight] = useState("70");
  const [mic, setMic] = useState("16");
  const [bagMl, setBagMl] = useState("100");

  const ftRes = useMemo(() => {
    const d = parseStrictFinite(doseG), i = parseStrictFinite(interval), inf = parseStrictFinite(infusion);
    const c = parseStrictFinite(crcl), w = parseStrictFinite(weight), m = parseStrictFinite(mic);
    return d === null || i === null || inf === null || c === null || w === null || m === null
      ? { ok: false as const, error: "All PK/PD fields must be finite." }
      : computePiptazoFtMic({ doseG: d, intervalHr: i, infusionHr: inf, crclMlMin: c, weightKg: w, micMgL: m });
  }, [doseG, interval, infusion, crcl, weight, mic]);

  const renRes = useMemo(() => {
    const c = parseStrictFinite(crcl);
    return c === null ? { ok: false as const, error: "CrCl must be finite." } : computePiptazoRenalDose({ crclMlMin: c });
  }, [crcl]);

  const infRes = useMemo(() => {
    const b = parseStrictFinite(bagMl), d = parseStrictFinite(doseG), dur = parseStrictFinite(infusion);
    return b === null || d === null || dur === null
      ? { ok: false as const, error: "Infusion inputs must be finite." }
      : computePiptazoInfusionRate({ bagVolumeMl: b, doseG: d, durationHr: dur });
  }, [bagMl, doseG, infusion]);

  const active = tab === "piptazo-ft-mic" ? ftRes : tab === "piptazo-renal-dose" ? renRes : infRes;

  return (
    <Dialog open={open} onClose={onClose} title="Piperacillin-Tazobactam PK/PD">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([
            ["piptazo-ft-mic", "fT > MIC"],
            ["piptazo-renal-dose", "Renal"],
            ["piptazo-infusion-rate", "Pump Rate"],
          ] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`pip-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>
              {label}
            </button>
          ))}
        </div>
        {tab === "piptazo-ft-mic" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Dose (g)</span><input value={doseG} onChange={(e) => setDoseG(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Interval (h)</span><input value={interval} onChange={(e) => setInterval(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Infusion (h)</span><input value={infusion} onChange={(e) => setInfusion(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>CrCl (mL/m)</span><input data-testid="pip-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input value={weight} onChange={(e) => setWeight(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>MIC (mg/L)</span><input value={mic} onChange={(e) => setMic(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "piptazo-renal-dose" && (
          <label className="flex flex-col gap-1 text-secondary"><span>CrCl (mL/min)</span><input value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        )}
        {tab === "piptazo-infusion-rate" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Bag (mL)</span><input value={bagMl} onChange={(e) => setBagMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Dose (g)</span><input value={doseG} onChange={(e) => setDoseG(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Dur (h)</span><input value={infusion} onChange={(e) => setInfusion(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="pip-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pip-output">
              {tab === "piptazo-ft-mic" && ftRes.ok && `fT>MIC=${ftRes.ftAboveMicPct.toFixed(1)}%`}
              {tab === "piptazo-renal-dose" && renRes.ok && renRes.recommendedRegimen}
              {tab === "piptazo-infusion-rate" && infRes.ok && `${infRes.rateMlHr.toFixed(1)} mL/hr`}
            </div>
            {onCreateTable && <Button data-testid="pip-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
