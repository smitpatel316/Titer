// Ocular Intravitreal PK Dialog (Roadmap D4-141).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeInjectionVolSafety, computeTroughIntervalIc90, computeVitrealThalfMw, parseStrictFinite } from "../lib/ocular-intravitreal-pk-calc";

export function OcularIntravitrealPkDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"vitreal-thalf-mw" | "trough-interval-ic90" | "injection-vol-safety">("vitreal-thalf-mw");
  const [mw, setMw] = useState("150");
  const [dose, setDose] = useState("2");
  const [injUl, setInjUl] = useState("50");

  const tRes = useMemo(() => {
    const m = parseStrictFinite(mw);
    return m === null ? { ok: false as const, error: "MW must be finite." } : computeVitrealThalfMw({ mwKda: m, species: "human" });
  }, [mw]);
  const iRes = useMemo(() => {
    const d = parseStrictFinite(dose);
    return d === null ? { ok: false as const, error: "Dose must be finite." } : computeTroughIntervalIc90({ doseMg: d, tHalfDays: 8, ic90UgMl: 10 });
  }, [dose]);
  const vRes = useMemo(() => {
    const u = parseStrictFinite(injUl);
    return u === null ? { ok: false as const, error: "Volume must be finite." } : computeInjectionVolSafety({ injectionVolUl: u });
  }, [injUl]);
  const active = tab === "vitreal-thalf-mw" ? tRes : tab === "trough-interval-ic90" ? iRes : vRes;

  return (
    <Dialog open={open} onClose={onClose} title="Ocular Intravitreal PK & IOP Safety" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="ivt-eye-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Intravitreal PK calculators">
          {([["vitreal-thalf-mw", "Vitreal t½"], ["trough-interval-ic90", "Dosing Interval"], ["injection-vol-safety", "Volume Safety"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`eye-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "vitreal-thalf-mw" && <label className="flex flex-col gap-1 text-secondary"><span>Biologic MW (kDa)</span><input data-testid="eye-mw" value={mw} onChange={(e) => setMw(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "trough-interval-ic90" && <label className="flex flex-col gap-1 text-secondary"><span>Dose (mg)</span><input value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "injection-vol-safety" && <label className="flex flex-col gap-1 text-secondary"><span>Injection volume (µL)</span><input value={injUl} onChange={(e) => setInjUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="eye-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="eye-output">
            {tab === "vitreal-thalf-mw" && tRes.ok && <span>t½={tRes.tHalfDays.toFixed(1)} d</span>}
            {tab === "trough-interval-ic90" && iRes.ok && <span>Interval={iRes.intervalWeeks.toFixed(1)} wks</span>}
            {tab === "injection-vol-safety" && vRes.ok && <span>{vRes.pctOfVitreous.toFixed(2)}% ({vRes.safe ? "ACCEPTABLE" : "HIGH IOP RISK"})</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
