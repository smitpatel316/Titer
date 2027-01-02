import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDecFilariaDose, computeDecLoaloaGate, computeDecOnchoUrineGate, parseStrictFinite, type DecIndication } from "../lib/diethylcarbamazine-pk-dosing-calc";

type Tab = "dec-filaria-dose" | "dec-loaloa-gate" | "dec-oncho-urine-gate";

export function DiethylcarbamazinePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("dec-filaria-dose");
  const [indication, setIndication] = useState<DecIndication>("lymphatic-filariasis-12d");
  const [weightKg, setWeightKg] = useState("65");
  const [tabMg, setTabMg] = useState("50");

  const [mfCount, setMfCount] = useState("500");
  const [africaExp, setAfricaExp] = useState<"no" | "yes">("no");

  const [oncho, setOncho] = useState<"no" | "yes">("no");
  const [urinePh, setUrinePh] = useState("6.2");
  const [crcl, setCrcl] = useState("90");

  const doseRes = useMemo(() => {
    const w = parseStrictFinite(weightKg); const t = parseStrictFinite(tabMg);
    if (w === null || t === null) return { ok: false as const, error: "Weight and tablet strength must be finite numbers." };
    return computeDecFilariaDose({ indication, weightKg: w, tabletStrengthMg: t });
  }, [indication, weightKg, tabMg]);

  const loaRes = useMemo(() => {
    const m = parseStrictFinite(mfCount);
    if (m === null) return { ok: false as const, error: "Loa loa microfilaremia must be a finite number." };
    return computeDecLoaloaGate({ loaLoaMfPerMl: m, centralAfricaExposure: africaExp });
  }, [mfCount, africaExp]);

  const oncRes = useMemo(() => {
    const p = parseStrictFinite(urinePh); const c = parseStrictFinite(crcl);
    if (p === null || c === null) return { ok: false as const, error: "Urine pH and CrCl must be finite numbers." };
    return computeDecOnchoUrineGate({ onchocerciasisCoInfection: oncho, urinePh: p, crclMlMin: c });
  }, [oncho, urinePh, crcl]);

  const active = tab === "dec-filaria-dose" ? doseRes : tab === "dec-loaloa-gate" ? loaRes : oncRes;

  return (
    <Dialog open={open} onClose={onClose} title="Diethylcarbamazine (DEC) Filariasis PK &amp; Gates">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["dec-filaria-dose", "Filariasis Dose"], ["dec-loaloa-gate", "Loa loa Gate"], ["dec-oncho-urine-gate", "Oncho / pH"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`dec-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "dec-filaria-dose" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Indication</span><select aria-label="Indication" value={indication} onChange={(e) => setIndication(e.target.value as DecIndication)} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="lymphatic-filariasis-12d">Lymphatic filariasis (12d)</option><option value="lymphatic-filariasis-1d">LF single-dose MDA (1d)</option><option value="tpe-21d">Tropical pulm. eosinophilia (21d)</option><option value="loiasis-21d">Loiasis (21d, low mf only)</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input aria-label="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Tablet strength (mg)</span><input aria-label="Tablet strength (mg)" value={tabMg} onChange={(e) => setTabMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "dec-loaloa-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Loa loa density (mf/mL)</span><input aria-label="Loa loa density (mf/mL)" value={mfCount} onChange={(e) => setMfCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Central/West Africa exposure</span><select aria-label="Central or West Africa exposure" value={africaExp} onChange={(e) => setAfricaExp(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
          </div>
        )}
        {tab === "dec-oncho-urine-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Onchocerciasis co-infection</span><select aria-label="Onchocerciasis co-infection" value={oncho} onChange={(e) => setOncho(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Urine pH</span><input aria-label="Urine pH" value={urinePh} onChange={(e) => setUrinePh(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Creatinine clearance (mL/min)</span><input aria-label="Creatinine clearance (mL/min)" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="dec-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dec-output">
              {tab === "dec-filaria-dose" && doseRes.ok && `${doseRes.dailyDoseMg.toFixed(0)}mg/d x ${String(doseRes.durationDays)}d · Tabs=${doseRes.nearestHalfTabletsPerDay.toFixed(1)}/d`}
              {tab === "dec-loaloa-gate" && loaRes.ok && `${loaRes.encephalopathyRisk} · ${loaRes.action}`}
              {tab === "dec-oncho-urine-gate" && oncRes.ok && `${oncRes.action}`}
            </div>
            {onCreateTable && <Button data-testid="dec-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
