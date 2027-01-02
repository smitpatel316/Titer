import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTqG6pdGate, computeTqProphylaxis, computeTqRadicalCure, parseStrictFinite } from "../lib/tafenoquine-pk-dosing-calc";

type Tab = "tq-radical-cure" | "tq-prophylaxis" | "tq-g6pd-gate";

export function TafenoquinePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("tq-radical-cure");
  const [weightKg, setWeightKg] = useState("65");
  const [ageYears, setAgeYears] = useState("30");
  const [travelWeeks, setTravelWeeks] = useState("4");

  const [g6pdPct, setG6pdPct] = useState("85");
  const [pregBf, setPregBf] = useState<"no" | "yes">("no");
  const [psych, setPsych] = useState<"no" | "yes">("no");

  const radRes = useMemo(() => {
    const w = parseStrictFinite(weightKg); const a = parseStrictFinite(ageYears);
    if (w === null || a === null) return { ok: false as const, error: "Weight and age must be finite numbers." };
    return computeTqRadicalCure({ weightKg: w, ageYears: a });
  }, [weightKg, ageYears]);

  const proRes = useMemo(() => {
    const tw = parseStrictFinite(travelWeeks);
    if (tw === null) return { ok: false as const, error: "Travel weeks must be a finite integer." };
    return computeTqProphylaxis({ travelWeeks: tw });
  }, [travelWeeks]);

  const g6Res = useMemo(() => {
    const g = parseStrictFinite(g6pdPct);
    if (g === null) return { ok: false as const, error: "G6PD activity (%) must be a finite number." };
    return computeTqG6pdGate({ g6pdActivityPct: g, pregnantOrBreastfeedingUnknownG6pd: pregBf, psychosisHistory: psych });
  }, [g6pdPct, pregBf, psych]);

  const active = tab === "tq-radical-cure" ? radRes : tab === "tq-prophylaxis" ? proRes : g6Res;

  return (
    <Dialog open={open} onClose={onClose} title="Tafenoquine PK &amp; Mandatory G6PD Gate">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["tq-radical-cure", "P. vivax Cure"], ["tq-prophylaxis", "Prophylaxis"], ["tq-g6pd-gate", "G6PD >=70% Gate"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`tq-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "tq-radical-cure" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input aria-label="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Age (years)</span><input aria-label="Age (years)" value={ageYears} onChange={(e) => setAgeYears(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "tq-prophylaxis" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Travel duration (weeks, 1-26)</span><input aria-label="Travel duration (weeks)" value={travelWeeks} onChange={(e) => setTravelWeeks(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        )}
        {tab === "tq-g6pd-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Quantitative G6PD activity (%)</span><input aria-label="Quantitative G6PD activity (%)" value={g6pdPct} onChange={(e) => setG6pdPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Pregnant or breastfeeding unknown G6PD</span><select aria-label="Pregnant or breastfeeding unknown G6PD" value={pregBf} onChange={(e) => setPregBf(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>History of psychotic disorder</span><select aria-label="History of psychotic disorder" value={psych} onChange={(e) => setPsych(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="tq-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tq-output">
              {tab === "tq-radical-cure" && radRes.ok && `${radRes.singleDoseMg.toFixed(0)}mg single dose · ${String(radRes.tabletCount)} x ${radRes.formulation}`}
              {tab === "tq-prophylaxis" && proRes.ok && `Doses=${String(proRes.totalDoses200Mg)} x 200mg · 100mg Tabs=${String(proRes.totalTablets100Mg)}`}
              {tab === "tq-g6pd-gate" && g6Res.ok && `${g6Res.action}`}
            </div>
            {onCreateTable && <Button data-testid="tq-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
