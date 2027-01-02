import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeQnIvSevere, computeQnOralUncomp, computeQnSafetyGate, parseStrictFinite } from "../lib/quinine-pk-dosing-calc";

type Tab = "qn-iv-severe" | "qn-oral-uncomp" | "qn-safety-gate";

export function QuininePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("qn-iv-severe");
  const [weightKg, setWeightKg] = useState("65");
  const [prior24, setPrior24] = useState<"no" | "yes">("no");
  const [renal48, setRenal48] = useState<"no" | "yes">("no");
  const [region, setRegion] = useState<"se-asia-7d" | "other-3d">("se-asia-7d");

  const [gluc, setGluc] = useState("95");
  const [qtcf, setQtcf] = useState("430");
  const [bwf, setBwf] = useState<"no" | "yes">("no");

  const ivRes = useMemo(() => {
    const w = parseStrictFinite(weightKg);
    if (w === null) return { ok: false as const, error: "Weight must be a finite number." };
    return computeQnIvSevere({ weightKg: w, priorQuinineOrMefloquine24h: prior24, after48hWithRenalOrSevereDysfunction: renal48 });
  }, [weightKg, prior24, renal48]);

  const oralRes = useMemo(() => {
    const w = parseStrictFinite(weightKg);
    if (w === null) return { ok: false as const, error: "Weight must be a finite number." };
    return computeQnOralUncomp({ weightKg: w, region });
  }, [weightKg, region]);

  const safeRes = useMemo(() => {
    const g = parseStrictFinite(gluc); const q = parseStrictFinite(qtcf);
    if (g === null || q === null) return { ok: false as const, error: "Glucose and QTcF must be finite numbers." };
    return computeQnSafetyGate({ bloodGlucoseMgDl: g, qtcfMs: q, g6pdOrBlackwaterFever: bwf });
  }, [gluc, qtcf, bwf]);

  const active = tab === "qn-iv-severe" ? ivRes : tab === "qn-oral-uncomp" ? oralRes : safeRes;

  return (
    <Dialog open={open} onClose={onClose} title="Quinine Malaria PK &amp; Safety Gate">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["qn-iv-severe", "IV Severe"], ["qn-oral-uncomp", "Oral Sulfate"], ["qn-safety-gate", "Safety Gate"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`qn-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "qn-iv-severe" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input aria-label="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Quinine/mefloquine in prior 24h</span><select aria-label="Quinine or mefloquine in prior 24h" value={prior24} onChange={(e) => setPrior24(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No (give 20 mg/kg load)</option><option value="yes">Yes (omit loading dose)</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>&gt;48h with renal/severe dysfunction</span><select aria-label="Over 48h with renal or severe dysfunction" value={renal48} onChange={(e) => setRenal48(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No (10 mg/kg q8h)</option><option value="yes">Yes (reduce 1/3, q12h)</option></select></label>
          </div>
        )}
        {tab === "qn-oral-uncomp" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input aria-label="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Geographic resistance region</span><select aria-label="Geographic resistance region" value={region} onChange={(e) => setRegion(e.target.value as "se-asia-7d" | "other-3d")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="se-asia-7d">Southeast Asia (7 days)</option><option value="other-3d">Outside SE Asia (3 days + partner)</option></select></label>
          </div>
        )}
        {tab === "qn-safety-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Blood glucose (mg/dL)</span><input aria-label="Blood glucose (mg/dL)" value={gluc} onChange={(e) => setGluc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>QTcF (ms)</span><input aria-label="QTcF (ms)" value={qtcf} onChange={(e) => setQtcf(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>G6PD hemolysis / blackwater fever</span><select aria-label="G6PD hemolysis or blackwater fever" value={bwf} onChange={(e) => setBwf(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="qn-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="qn-output">
              {tab === "qn-iv-severe" && ivRes.ok && `Load=${ivRes.loadingDoseSaltMg.toFixed(0)}mg · Maint=${ivRes.maintenanceDoseSaltMg.toFixed(0)}mg q${String(ivRes.maintenanceIntervalHours)}h`}
              {tab === "qn-oral-uncomp" && oralRes.ok && `${oralRes.dosePer8hSaltMg.toFixed(0)}mg q8h x ${String(oralRes.durationDays)}d (${String(oralRes.totalDoses)} doses)`}
              {tab === "qn-safety-gate" && safeRes.ok && `${safeRes.action}`}
            </div>
            {onCreateTable && <Button data-testid="qn-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
