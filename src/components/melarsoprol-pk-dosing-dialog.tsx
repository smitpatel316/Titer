import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMel10dDose, computeMelEncephGate, computeMelSteroidPlan, parseStrictFinite } from "../lib/melarsoprol-pk-dosing-calc";

type Tab = "mel-10d-dose" | "mel-steroid-plan" | "mel-enceph-gate";

export function MelarsoprolPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("mel-10d-dose");
  const [weightKg, setWeightKg] = useState("65");

  const [enceph, setEnceph] = useState<"no" | "yes">("no");
  const [extrav, setExtrav] = useState<"no" | "yes">("no");
  const [g6pd, setG6pd] = useState<"no" | "yes">("no");

  const doseRes = useMemo(() => {
    const w = parseStrictFinite(weightKg);
    if (w === null) return { ok: false as const, error: "Weight must be a finite number." };
    return computeMel10dDose({ weightKg: w });
  }, [weightKg]);

  const sterRes = useMemo(() => {
    const w = parseStrictFinite(weightKg);
    if (w === null) return { ok: false as const, error: "Weight must be a finite number." };
    return computeMelSteroidPlan({ weightKg: w });
  }, [weightKg]);

  const encRes = useMemo(() => computeMelEncephGate({
    encephalopathySigns: enceph, ivExtravasationOrPhlebitis: extrav, g6pdDeficiencyOrHemolysis: g6pd,
  }), [enceph, extrav, g6pd]);

  const active = tab === "mel-10d-dose" ? doseRes : tab === "mel-steroid-plan" ? sterRes : encRes;

  return (
    <Dialog open={open} onClose={onClose} title="Melarsoprol Stage-2 HAT PK &amp; Encephalopathy Gate">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["mel-10d-dose", "10-Day IV Dose"], ["mel-steroid-plan", "Prednisolone"], ["mel-enceph-gate", "Encephalopathy"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`mel-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {(tab === "mel-10d-dose" || tab === "mel-steroid-plan") && (
          <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input aria-label="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        )}
        {tab === "mel-enceph-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Reactive encephalopathy signs</span><select aria-label="Reactive encephalopathy signs" value={enceph} onChange={(e) => setEnceph(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>IV extravasation / phlebitis</span><select aria-label="IV extravasation or phlebitis" value={extrav} onChange={(e) => setExtrav(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>G6PD deficiency / hemolysis</span><select aria-label="G6PD deficiency or hemolysis" value={g6pd} onChange={(e) => setG6pd(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="mel-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mel-output">
              {tab === "mel-10d-dose" && doseRes.ok && `${doseRes.dailyDoseMg.toFixed(1)}mg/d (${doseRes.dailyVolumeMl.toFixed(2)}mL) x 10d · Amps=${String(doseRes.ampoules5MlNeeded)}`}
              {tab === "mel-steroid-plan" && sterRes.ok && `Days1-9=${sterRes.days1To9DailyMg.toFixed(0)}mg · Taper=${sterRes.day10Mg.toFixed(0)}/${sterRes.day11Mg.toFixed(0)}/${sterRes.day12Mg.toFixed(0)}mg`}
              {tab === "mel-enceph-gate" && encRes.ok && `${encRes.action}`}
            </div>
            {onCreateTable && <Button data-testid="mel-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
