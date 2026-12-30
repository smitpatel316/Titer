import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAztreonamFtMic, computeAztreonamInfusionMix, computeAztreonamRenalDose, parseStrictFinite } from "../lib/aztreonam-renal-pkpd-calc";

type Tab = "aztreonam-ft-mic" | "aztreonam-renal-dose" | "aztreonam-infusion-mix";

export function AztreonamRenalPkpdDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("aztreonam-ft-mic");
  const [doseG, setDoseG] = useState("2"); const [interval, setInterval] = useState("8"); const [infusion, setInfusion] = useState("2");
  const [crcl, setCrcl] = useState("70"); const [weight, setWeight] = useState("70"); const [mic, setMic] = useState("4");
  const [bagMl, setBagMl] = useState("50");
  const fRes = useMemo(() => {
    const d = parseStrictFinite(doseG), i = parseStrictFinite(interval), inf = parseStrictFinite(infusion);
    const c = parseStrictFinite(crcl), w = parseStrictFinite(weight), m = parseStrictFinite(mic);
    return d === null || i === null || inf === null || c === null || w === null || m === null ? { ok: false as const, error: "All PK fields must be finite." } : computeAztreonamFtMic({ doseG: d, intervalHr: i, infusionHr: inf, crclMlMin: c, weightKg: w, micMgL: m });
  }, [doseG, interval, infusion, crcl, weight, mic]);
  const rRes = useMemo(() => { const c = parseStrictFinite(crcl); return c === null ? { ok: false as const, error: "CrCl must be finite." } : computeAztreonamRenalDose({ crclMlMin: c }); }, [crcl]);
  const mRes = useMemo(() => { const b = parseStrictFinite(bagMl), inf = parseStrictFinite(infusion), d = parseStrictFinite(doseG); return b === null || inf === null || d === null ? { ok: false as const, error: "Prep inputs must be finite." } : computeAztreonamInfusionMix({ bagVolumeMl: b, durationHr: inf, doseG: d }); }, [bagMl, infusion, doseG]);
  const active = tab === "aztreonam-ft-mic" ? fRes : tab === "aztreonam-renal-dose" ? rRes : mRes;
  return (
    <Dialog open={open} onClose={onClose} title="Aztreonam Renal PK/PD">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">{([["aztreonam-ft-mic", "fT > MIC"], ["aztreonam-renal-dose", "Renal"], ["aztreonam-infusion-mix", "Prep"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`azt-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
        {tab === "aztreonam-ft-mic" && <div className="grid grid-cols-3 gap-2"><input value={doseG} onChange={(e) => setDoseG(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={interval} onChange={(e) => setInterval(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={infusion} onChange={(e) => setInfusion(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="azt-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={weight} onChange={(e) => setWeight(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={mic} onChange={(e) => setMic(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
        {tab === "aztreonam-renal-dose" && <input value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
        {tab === "aztreonam-infusion-mix" && <div className="grid grid-cols-3 gap-2"><input value={bagMl} onChange={(e) => setBagMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={infusion} onChange={(e) => setInfusion(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={doseG} onChange={(e) => setDoseG(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
        {!active.ok ? <div role="alert" data-testid="azt-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (
          <><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="azt-output">{tab === "aztreonam-ft-mic" && fRes.ok && `fT>MIC=${fRes.ftAboveMicPct.toFixed(1)}%`}{tab === "aztreonam-renal-dose" && rRes.ok && rRes.recommendedRegimen}{tab === "aztreonam-infusion-mix" && mRes.ok && `Rate=${mRes.rateMlHr.toFixed(1)} mL/hr`}</div>{onCreateTable && <Button data-testid="azt-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>
        )}
      </div>
    </Dialog>
  );
}
