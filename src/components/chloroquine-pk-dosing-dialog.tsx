import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCqMalariaDose, computeCqProphylaxis, computeCqSafetyGate, parseStrictFinite } from "../lib/chloroquine-pk-dosing-calc";

type Tab = "cq-malaria-dose" | "cq-prophylaxis" | "cq-safety-gate";

export function ChloroquinePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("cq-malaria-dose");
  const [weightKg, setWeightKg] = useState("65");
  const [adultCaps, setAdultCaps] = useState<"yes" | "no">("yes");
  const [travelWeeks, setTravelWeeks] = useState("4");

  const [qtcf, setQtcf] = useState("420");
  const [cumG, setCumG] = useState("10");
  const [resPf, setResPf] = useState<"no" | "yes">("no");
  const [retPsor, setRetPsor] = useState<"no" | "yes">("no");

  const doseRes = useMemo(() => {
    const w = parseStrictFinite(weightKg);
    if (w === null) return { ok: false as const, error: "Weight must be a finite number." };
    return computeCqMalariaDose({ weightKg: w, applyAdultCaps: adultCaps });
  }, [weightKg, adultCaps]);

  const proRes = useMemo(() => {
    const w = parseStrictFinite(weightKg); const tw = parseStrictFinite(travelWeeks);
    if (w === null || tw === null) return { ok: false as const, error: "Weight and travel weeks must be finite numbers." };
    return computeCqProphylaxis({ weightKg: w, travelWeeks: tw });
  }, [weightKg, travelWeeks]);

  const safeRes = useMemo(() => {
    const q = parseStrictFinite(qtcf); const cg = parseStrictFinite(cumG);
    if (q === null || cg === null) return { ok: false as const, error: "QTcF and cumulative base grams must be finite numbers." };
    return computeCqSafetyGate({ qtcfMs: q, cumulativeBaseGrams: cg, suspectedCqResistantFalciparum: resPf, retinalOrPsoriasisRisk: retPsor });
  }, [qtcf, cumG, resPf, retPsor]);

  const active = tab === "cq-malaria-dose" ? doseRes : tab === "cq-prophylaxis" ? proRes : safeRes;

  return (
    <Dialog open={open} onClose={onClose} title="Chloroquine Base Malaria PK &amp; Safety Gate">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["cq-malaria-dose", "3-Day Treatment"], ["cq-prophylaxis", "Prophylaxis"], ["cq-safety-gate", "Safety Gate"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`cq-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "cq-malaria-dose" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input aria-label="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Apply adult 1500 mg base cap</span><select aria-label="Apply adult 1500 mg base cap" value={adultCaps} onChange={(e) => setAdultCaps(e.target.value as "yes" | "no")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="yes">Yes (600/600/300 mg base)</option><option value="no">No (uncapped weight-based)</option></select></label>
          </div>
        )}
        {tab === "cq-prophylaxis" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input aria-label="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Travel duration (weeks)</span><input aria-label="Travel duration (weeks)" value={travelWeeks} onChange={(e) => setTravelWeeks(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "cq-safety-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>QTcF (ms)</span><input aria-label="QTcF (ms)" value={qtcf} onChange={(e) => setQtcf(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Cumulative base (g)</span><input aria-label="Cumulative base (g)" value={cumG} onChange={(e) => setCumG(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Suspected CQ-resistant P. falciparum</span><select aria-label="Suspected CQ-resistant P. falciparum" value={resPf} onChange={(e) => setResPf(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Retinopathy / psoriasis / porphyria</span><select aria-label="Retinopathy, psoriasis, or porphyria" value={retPsor} onChange={(e) => setRetPsor(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="cq-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cq-output">
              {tab === "cq-malaria-dose" && doseRes.ok && `Total=${doseRes.totalBaseMg.toFixed(0)}mg base (${doseRes.totalPhosphateSaltMg.toFixed(0)}mg salt) · Tabs=${doseRes.tablets150MgBaseTotal.toFixed(1)}`}
              {tab === "cq-prophylaxis" && proRes.ok && `${proRes.weeklyBaseMg.toFixed(0)}mg base/wk x ${String(proRes.totalDosingWeeks)}wk · Tabs=${String(proRes.totalTablets150MgBase)}`}
              {tab === "cq-safety-gate" && safeRes.ok && `${safeRes.action}`}
            </div>
            {onCreateTable && <Button data-testid="cq-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
