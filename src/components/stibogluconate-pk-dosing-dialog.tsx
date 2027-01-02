import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSsgEcgGate, computeSsgPancreasGate, computeSsgSbvDose, parseStrictFinite, type SsgIndication } from "../lib/stibogluconate-pk-dosing-calc";

type Tab = "ssg-sbv-dose" | "ssg-ecg-gate" | "ssg-pancreas-gate";

export function StibogluconatePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ssg-sbv-dose");
  const [indication, setIndication] = useState<SsgIndication>("visceral-28d");
  const [weightKg, setWeightKg] = useState("65");
  const [whoCap, setWhoCap] = useState<"no" | "yes">("no");

  const [qtc, setQtc] = useState("430");
  const [tWave, setTWave] = useState<"no" | "yes">("no");
  const [arrhythmia, setArrhythmia] = useState<"no" | "yes">("no");

  const [amy, setAmy] = useState("1.5");
  const [pain, setPain] = useState<"no" | "yes">("no");
  const [alt, setAlt] = useState("1.8");

  const doseRes = useMemo(() => {
    const w = parseStrictFinite(weightKg);
    if (w === null) return { ok: false as const, error: "Weight must be a finite number." };
    return computeSsgSbvDose({ indication, weightKg: w, applyWho850MgCap: whoCap });
  }, [indication, weightKg, whoCap]);

  const ecgRes = useMemo(() => {
    const q = parseStrictFinite(qtc);
    if (q === null) return { ok: false as const, error: "QTc must be a finite number." };
    return computeSsgEcgGate({ qtcMs: q, tWaveInversionOrStChange: tWave, arrhythmiaPresent: arrhythmia });
  }, [qtc, tWave, arrhythmia]);

  const panRes = useMemo(() => {
    const am = parseStrictFinite(amy); const al = parseStrictFinite(alt);
    if (am === null || al === null) return { ok: false as const, error: "Amylase and ALT multiples must be finite numbers." };
    return computeSsgPancreasGate({ amylaseUlnMultiple: am, abdominalPainOrVomiting: pain, altUlnMultiple: al });
  }, [amy, pain, alt]);

  const active = tab === "ssg-sbv-dose" ? doseRes : tab === "ssg-ecg-gate" ? ecgRes : panRes;

  return (
    <Dialog open={open} onClose={onClose} title="Sodium Stibogluconate (SSG) Antimonial PK">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["ssg-sbv-dose", "SbV Weight Dose"], ["ssg-ecg-gate", "ECG QTc Gate"], ["ssg-pancreas-gate", "Pancreas / LFT"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`ssg-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "ssg-sbv-dose" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Leishmaniasis indication</span><select aria-label="Leishmaniasis indication" value={indication} onChange={(e) => setIndication(e.target.value as SsgIndication)} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="cutaneous-20d">Cutaneous (20d)</option><option value="visceral-28d">Visceral (28d)</option><option value="mucosal-28d">Mucosal (28d)</option><option value="visceral-combo-17d">Visceral SSG+Paromomycin (17d)</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input aria-label="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Apply legacy 850 mg cap</span><select aria-label="Apply legacy 850 mg cap" value={whoCap} onChange={(e) => setWhoCap(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No (CDC/IDSA uncapped)</option><option value="yes">Yes (850 mg/day cap)</option></select></label>
          </div>
        )}
        {tab === "ssg-ecg-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>QTc interval (ms)</span><input aria-label="QTc interval (ms)" value={qtc} onChange={(e) => setQtc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>T-wave / ST changes</span><select aria-label="T-wave or ST changes" value={tWave} onChange={(e) => setTWave(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Ventricular arrhythmia</span><select aria-label="Ventricular arrhythmia" value={arrhythmia} onChange={(e) => setArrhythmia(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
          </div>
        )}
        {tab === "ssg-pancreas-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Amylase (x ULN)</span><input aria-label="Amylase multiple (x ULN)" value={amy} onChange={(e) => setAmy(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Abdominal pain / vomiting</span><select aria-label="Abdominal pain or vomiting" value={pain} onChange={(e) => setPain(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>ALT (x ULN)</span><input aria-label="ALT multiple (x ULN)" value={alt} onChange={(e) => setAlt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="ssg-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ssg-output">
              {tab === "ssg-sbv-dose" && doseRes.ok && `${doseRes.finalDailySbvMg.toFixed(0)}mg SbV/d (${doseRes.dailyVolumeMl.toFixed(1)}mL) x ${String(doseRes.durationDays)}d`}
              {tab === "ssg-ecg-gate" && ecgRes.ok && `${ecgRes.action}`}
              {tab === "ssg-pancreas-gate" && panRes.ok && `${panRes.action}`}
            </div>
            {onCreateTable && <Button data-testid="ssg-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
