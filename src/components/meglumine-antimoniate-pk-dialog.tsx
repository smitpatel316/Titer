import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMaOrganGate, computeMaQtcGate, computeMaSbvDose, parseStrictFinite, type MaIndication } from "../lib/meglumine-antimoniate-pk-calc";

type Tab = "ma-sbv-dose" | "ma-qtc-gate" | "ma-organ-gate";

export function MeglumineAntimoniatePkDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ma-sbv-dose");
  const [indication, setIndication] = useState<MaIndication>("visceral-28d");
  const [weightKg, setWeightKg] = useState("65");
  const [whoCap, setWhoCap] = useState<"no" | "yes">("no");

  const [qtcf, setQtcf] = useState("430");
  const [kVal, setKVal] = useState("4.1");
  const [mgVal, setMgVal] = useState("2.0");

  const [lipase, setLipase] = useState("1.2");
  const [alt, setAlt] = useState("1.4");
  const [crcl, setCrcl] = useState("90");

  const doseRes = useMemo(() => {
    const w = parseStrictFinite(weightKg);
    if (w === null) return { ok: false as const, error: "Weight must be a finite number." };
    return computeMaSbvDose({ indication, weightKg: w, applyWho850MgCap: whoCap });
  }, [indication, weightKg, whoCap]);

  const qtcRes = useMemo(() => {
    const q = parseStrictFinite(qtcf); const k = parseStrictFinite(kVal); const m = parseStrictFinite(mgVal);
    if (q === null || k === null || m === null) return { ok: false as const, error: "All ECG/electrolyte fields must be finite numbers." };
    return computeMaQtcGate({ qtcfMs: q, potassiumMmolL: k, magnesiumMgDl: m });
  }, [qtcf, kVal, mgVal]);

  const orgRes = useMemo(() => {
    const l = parseStrictFinite(lipase); const a = parseStrictFinite(alt); const c = parseStrictFinite(crcl);
    if (l === null || a === null || c === null) return { ok: false as const, error: "All organ safety fields must be finite numbers." };
    return computeMaOrganGate({ lipaseXuln: l, altXuln: a, crclMlMin: c });
  }, [lipase, alt, crcl]);

  const active = tab === "ma-sbv-dose" ? doseRes : tab === "ma-qtc-gate" ? qtcRes : orgRes;

  return (
    <Dialog open={open} onClose={onClose} title="Meglumine Antimoniate (Glucantime) PK">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["ma-sbv-dose", "SbV Dosing"], ["ma-qtc-gate", "ECG QTc Gate"], ["ma-organ-gate", "Organ Safety"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`ma-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "ma-sbv-dose" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Indication</span><select aria-label="Indication" value={indication} onChange={(e) => setIndication(e.target.value as MaIndication)} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="cutaneous-20d">Cutaneous (20 d)</option><option value="mucocutaneous-28d">Mucocutaneous (28 d)</option><option value="visceral-28d">Visceral (28 d)</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input aria-label="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Apply 850 mg SbV cap</span><select aria-label="Apply 850 mg SbV cap" value={whoCap} onChange={(e) => setWhoCap(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No (uncapped 20 mg/kg)</option><option value="yes">Yes (850 mg/d WHO cap)</option></select></label>
          </div>
        )}
        {tab === "ma-qtc-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>QTcF (ms)</span><input aria-label="QTcF (ms)" value={qtcf} onChange={(e) => setQtcf(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Serum K+ (mmol/L)</span><input aria-label="Serum K+ (mmol/L)" value={kVal} onChange={(e) => setKVal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Serum Mg2+ (mg/dL)</span><input aria-label="Serum Mg2+ (mg/dL)" value={mgVal} onChange={(e) => setMgVal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "ma-organ-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Lipase (x ULN)</span><input aria-label="Lipase (x ULN)" value={lipase} onChange={(e) => setLipase(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>ALT (x ULN)</span><input aria-label="ALT (x ULN)" value={alt} onChange={(e) => setAlt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>CrCl (mL/min)</span><input aria-label="CrCl (mL/min)" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="ma-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ma-output">
              {tab === "ma-sbv-dose" && doseRes.ok && `${doseRes.dailySbvMg.toFixed(0)}mg SbV/d (${doseRes.dailyVolumeMl.toFixed(2)}mL) x ${String(doseRes.durationDays)}d · Amps=${String(doseRes.totalAmpoules)}`}
              {tab === "ma-qtc-gate" && qtcRes.ok && `${qtcRes.action}`}
              {tab === "ma-organ-gate" && orgRes.ok && `${orgRes.action}`}
            </div>
            {onCreateTable && <Button data-testid="ma-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
