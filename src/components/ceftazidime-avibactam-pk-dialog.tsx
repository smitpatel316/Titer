import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCazaviAvibactamCt, computeCazaviFtMic, computeCazaviRenalDose, parseStrictFinite } from "../lib/ceftazidime-avibactam-pk-calc";

type Tab = "cazavi-ft-mic" | "cazavi-renal-dose" | "cazavi-avibactam-ct";

export function CeftazidimeAvibactamPkDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("cazavi-ft-mic");
  const [doseG, setDoseG] = useState("2.5");
  const [interval, setInterval] = useState("8");
  const [infusion, setInfusion] = useState("2");
  const [crcl, setCrcl] = useState("70");
  const [weight, setWeight] = useState("70");
  const [mic, setMic] = useState("8");
  const [ct, setCt] = useState("1.5");

  const fRes = useMemo(() => {
    const d = parseStrictFinite(doseG), i = parseStrictFinite(interval), inf = parseStrictFinite(infusion);
    const c = parseStrictFinite(crcl), w = parseStrictFinite(weight), m = parseStrictFinite(mic);
    return d === null || i === null || inf === null || c === null || w === null || m === null
      ? { ok: false as const, error: "All PK fields must be finite." }
      : computeCazaviFtMic({ doseG: d, intervalHr: i, infusionHr: inf, crclMlMin: c, weightKg: w, micMgL: m });
  }, [doseG, interval, infusion, crcl, weight, mic]);
  const rRes = useMemo(() => { const c = parseStrictFinite(crcl); return c === null ? { ok: false as const, error: "CrCl must be finite." } : computeCazaviRenalDose({ crclMlMin: c }); }, [crcl]);
  const cRes = useMemo(() => { const v = parseStrictFinite(ct); return v === null ? { ok: false as const, error: "Trough must be finite." } : computeCazaviAvibactamCt({ freeTroughMgL: v }); }, [ct]);
  const active = tab === "cazavi-ft-mic" ? fRes : tab === "cazavi-renal-dose" ? rRes : cRes;

  return (
    <Dialog open={open} onClose={onClose} title="Ceftazidime-Avibactam PK/PD">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["cazavi-ft-mic", "fT > MIC"], ["cazavi-renal-dose", "Renal"], ["cazavi-avibactam-ct", "AVI CT"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`caz-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "cazavi-ft-mic" && <div className="grid grid-cols-3 gap-2"><input value={doseG} onChange={(e) => setDoseG(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={interval} onChange={(e) => setInterval(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={infusion} onChange={(e) => setInfusion(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="caz-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={weight} onChange={(e) => setWeight(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={mic} onChange={(e) => setMic(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
        {tab === "cazavi-renal-dose" && <input value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
        {tab === "cazavi-avibactam-ct" && <input value={ct} onChange={(e) => setCt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
        {!active.ok ? <div role="alert" data-testid="caz-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (
          <><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="caz-output">{tab === "cazavi-ft-mic" && fRes.ok && `fT>MIC=${fRes.ftAboveMicPct.toFixed(1)}%`}{tab === "cazavi-renal-dose" && rRes.ok && rRes.recommendedRegimen}{tab === "cazavi-avibactam-ct" && cRes.ok && (cRes.meetsCt ? "CT Met" : "Below CT")}</div>{onCreateTable && <Button data-testid="caz-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>
        )}
      </div>
    </Dialog>
  );
}
