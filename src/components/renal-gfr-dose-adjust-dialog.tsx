// 2021 CKD-EPI eGFR, Renal Dose Adjustment & AUC24/MIC Dosing Dialog (Roadmap D4-95).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeAucTargetDose,
  computeEgfrCkdEpi,
  computeRenalDoseAdjust,
  parseStrictFinite,
} from "../lib/renal-gfr-dose-adjust-calc";

export function RenalGfrDoseAdjustDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"egfr" | "renal-adjust" | "auc-dosing">("egfr");

  const [scr, setScr] = useState("1.2");
  const [age, setAge] = useState("55");
  const [sex, setSex] = useState<"female" | "male">("male");
  const [wt, setWt] = useState("75");

  const [dose, setDose] = useState("500");
  const [interval, setInterval] = useState("12");
  const [fe, setFe] = useState("0.8");
  const [clcr, setClcr] = useState("40");

  const [cl, setCl] = useState("3.5");
  const [targetAuc, setTargetAuc] = useState("400");
  const [mic, setMic] = useState("1.0");

  const egfrRes = useMemo(() => {
    const s = parseStrictFinite(scr);
    const a = parseStrictFinite(age);
    const w = wt.trim() === "" ? undefined : parseStrictFinite(wt);
    if (s === null || a === null || w === null) return { ok: false as const, error: "SCr, age, and weight must be finite." };
    return computeEgfrCkdEpi({ scrMgDl: s, ageYears: a, sex, weightKg: w });
  }, [scr, age, sex, wt]);

  const adjRes = useMemo(() => {
    const vals = [dose, interval, fe, clcr].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "All renal adjustment fields must be finite." };
    const [d, iv, f, c] = vals as number[];
    return computeRenalDoseAdjust({ normalDoseMg: d, normalIntervalHr: iv, feUnchanged: f, patientClcrMlMin: c });
  }, [dose, interval, fe, clcr]);

  const aucRes = useMemo(() => {
    const c = parseStrictFinite(cl);
    const a = parseStrictFinite(targetAuc);
    const m = mic.trim() === "" ? undefined : parseStrictFinite(mic);
    if (c === null || a === null || m === null) return { ok: false as const, error: "CL, AUC24, and MIC must be finite." };
    return computeAucTargetDose({ clLHr: c, targetAuc24: a, micMgL: m });
  }, [cl, targetAuc, mic]);

  const activeResult = tab === "egfr" ? egfrRes : tab === "renal-adjust" ? adjRes : aucRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="CKD-EPI 2021 eGFR, Renal Dose Adjust & AUC₂₄/MIC"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button variant="accent" data-testid="renal-insert-btn" onClick={() => onCreateTable(activeTable)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Renal calculators">
          {(
            [
              ["egfr", "CKD-EPI eGFR"],
              ["renal-adjust", "Dettli Adjust"],
              ["auc-dosing", "AUC₂₄ / MIC"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`renal-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "egfr" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>SCr (mg/dL)</span><input data-testid="renal-scr" value={scr} onChange={(e) => setScr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Age (yr)</span><input value={age} onChange={(e) => setAge(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Sex</span>
              <select value={sex} onChange={(e) => setSex(e.target.value as "female" | "male")} className="rounded border border-separator bg-control px-2 py-1 text-primary">
                <option value="male">Male</option>
                <option value="female">Female</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}

        {tab === "renal-adjust" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Dose (mg)</span><input value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Interval (h)</span><input value={interval} onChange={(e) => setInterval(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>f_e (renal)</span><input value={fe} onChange={(e) => setFe(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Patient CrCl</span><input value={clcr} onChange={(e) => setClcr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}

        {tab === "auc-dosing" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>CL (L/h)</span><input value={cl} onChange={(e) => setCl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Target AUC₂₄</span><input value={targetAuc} onChange={(e) => setTargetAuc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>MIC (mg/L)</span><input value={mic} onChange={(e) => setMic(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="renal-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{activeResult.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="renal-output">
            {tab === "egfr" && egfrRes.ok && <span>eGFR: {egfrRes.egfrMlMin173.toFixed(1)} ({egfrRes.ckdStage})</span>}
            {tab === "renal-adjust" && adjRes.ok && <span>Q: {adjRes.dettliQ.toFixed(2)} | Reduced: {adjRes.reducedDoseMg.toFixed(0)} mg | Ext: q{adjRes.extendedIntervalHr.toFixed(1)}h</span>}
            {tab === "auc-dosing" && aucRes.ok && <span>Daily Dose: {aucRes.dailyDoseMg.toFixed(0)} mg</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
