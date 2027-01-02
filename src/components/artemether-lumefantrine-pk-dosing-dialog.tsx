import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAlFoodVomitGate, computeAlQtcDdiGate, computeAlWeightBand, parseStrictFinite } from "../lib/artemether-lumefantrine-pk-dosing-calc";

type Tab = "al-weight-band" | "al-food-gate" | "al-qtc-ddi-gate";

export function ArtemetherLumefantrinePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("al-weight-band");
  const [weightKg, setWeightKg] = useState("65");

  const [withFat, setWithFat] = useState<"yes" | "no">("yes");
  const [didVomit, setDidVomit] = useState<"no" | "yes">("no");
  const [vomitMin, setVomitMin] = useState("30");

  const [inducer, setInducer] = useState<"no" | "yes">("no");
  const [qtc, setQtc] = useState("420");
  const [lowElec, setLowElec] = useState<"no" | "yes">("no");

  const bandRes = useMemo(() => {
    const w = parseStrictFinite(weightKg);
    if (w === null) return { ok: false as const, error: "Weight must be a finite number." };
    return computeAlWeightBand({ weightKg: w });
  }, [weightKg]);

  const foodRes = useMemo(() => {
    const m = parseStrictFinite(vomitMin);
    if (m === null) return { ok: false as const, error: "Minutes after dose must be a finite number." };
    return computeAlFoodVomitGate({ takenWithFatOrMilk: withFat, vomitedMinutesAfterDose: m, didVomit });
  }, [withFat, vomitMin, didVomit]);

  const qtcRes = useMemo(() => {
    const q = parseStrictFinite(qtc);
    if (q === null) return { ok: false as const, error: "Baseline QTc must be a finite number." };
    return computeAlQtcDdiGate({ strongCyp3a4Inducer: inducer, qtcMs: q, hypokalemiaOrHypomagnesemia: lowElec });
  }, [inducer, qtc, lowElec]);

  const active = tab === "al-weight-band" ? bandRes : tab === "al-food-gate" ? foodRes : qtcRes;

  return (
    <Dialog open={open} onClose={onClose} title="Artemether-Lumefantrine 6-Dose Malaria PK">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["al-weight-band", "6-Dose Band"], ["al-food-gate", "Fat / Emesis"], ["al-qtc-ddi-gate", "QTc / CYP3A4"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`al-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "al-weight-band" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input aria-label="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        )}
        {tab === "al-food-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Taken with fatty food or milk</span><select aria-label="Taken with fatty food or milk" value={withFat} onChange={(e) => setWithFat(e.target.value as "yes" | "no")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="yes">Yes</option><option value="no">No</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Vomited after dose</span><select aria-label="Vomited after dose" value={didVomit} onChange={(e) => setDidVomit(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Minutes after dose vomited</span><input aria-label="Minutes after dose vomited" value={vomitMin} onChange={(e) => setVomitMin(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "al-qtc-ddi-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Strong CYP3A4 inducer</span><select aria-label="Strong CYP3A4 inducer" value={inducer} onChange={(e) => setInducer(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Baseline QTc (ms)</span><input aria-label="Baseline QTc (ms)" value={qtc} onChange={(e) => setQtc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Hypokalemia or hypomagnesemia</span><select aria-label="Hypokalemia or hypomagnesemia" value={lowElec} onChange={(e) => setLowElec(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="al-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="al-output">
              {tab === "al-weight-band" && bandRes.ok && `Band=${bandRes.weightBand} · ${String(bandRes.tabletsPerDose)} tab(s)/dose x 6 = ${String(bandRes.totalTabletsCourse)} tabs`}
              {tab === "al-food-gate" && foodRes.ok && `${foodRes.action}`}
              {tab === "al-qtc-ddi-gate" && qtcRes.ok && `${qtcRes.action}`}
            </div>
            {onCreateTable && <Button data-testid="al-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
