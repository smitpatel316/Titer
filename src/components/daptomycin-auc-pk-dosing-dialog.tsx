// Daptomycin AUC/MIC PK Dosing Dialog (Roadmap D4-277).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeDaptomycinAucMic,
  computeDaptomycinCminCpk,
  computeDaptomycinWeightDose,
  parseStrictFinite,
} from "../lib/daptomycin-auc-pk-dosing-calc";

type Tab = "daptomycin-auc-mic" | "daptomycin-weight-dose" | "daptomycin-cmin-cpk";

export function DaptomycinAucPkDosingDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("daptomycin-auc-mic");
  const [c1, setC1] = useState("60");
  const [c2, setC2] = useState("20");
  const [dt, setDt] = useState("12");
  const [mic, setMic] = useState("0.5");
  const [actualKg, setActualKg] = useState("70");
  const [idealKg, setIdealKg] = useState("65");
  const [mgPerKg, setMgPerKg] = useState("8");
  const [cmin, setCmin] = useState("26");

  const aucRes = useMemo(() => {
    const a = parseStrictFinite(c1), b = parseStrictFinite(c2), d = parseStrictFinite(dt), m = parseStrictFinite(mic);
    return a === null || b === null || d === null || m === null
      ? { ok: false as const, error: "PK inputs must be finite." }
      : computeDaptomycinAucMic({ c1MgL: a, c2MgL: b, deltaTHr: d, micMgL: m });
  }, [c1, c2, dt, mic]);

  const wtRes = useMemo(() => {
    const a = parseStrictFinite(actualKg), i = parseStrictFinite(idealKg), m = parseStrictFinite(mgPerKg);
    return a === null || i === null || m === null
      ? { ok: false as const, error: "Weight dosing inputs must be finite." }
      : computeDaptomycinWeightDose({ actualKg: a, idealKg: i, mgPerKg: m });
  }, [actualKg, idealKg, mgPerKg]);

  const cpRes = useMemo(() => {
    const c = parseStrictFinite(cmin);
    return c === null ? { ok: false as const, error: "Cmin must be finite." } : computeDaptomycinCminCpk({ cminMgL: c });
  }, [cmin]);

  const active = tab === "daptomycin-auc-mic" ? aucRes : tab === "daptomycin-weight-dose" ? wtRes : cpRes;

  return (
    <Dialog open={open} onClose={onClose} title="Daptomycin AUC/MIC PK Dosing">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([
            ["daptomycin-auc-mic", "AUC/MIC"],
            ["daptomycin-weight-dose", "Weight Dose"],
            ["daptomycin-cmin-cpk", "CPK Risk"],
          ] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`dap-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>
              {label}
            </button>
          ))}
        </div>

        {tab === "daptomycin-auc-mic" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>C1 (mg/L)</span><input data-testid="dap-c1" value={c1} onChange={(e) => setC1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>C2 (mg/L)</span><input value={c2} onChange={(e) => setC2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Δt (h)</span><input value={dt} onChange={(e) => setDt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>MIC (mg/L)</span><input value={mic} onChange={(e) => setMic(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "daptomycin-weight-dose" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Actual kg</span><input value={actualKg} onChange={(e) => setActualKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Ideal kg</span><input value={idealKg} onChange={(e) => setIdealKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>mg/kg</span><input value={mgPerKg} onChange={(e) => setMgPerKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "daptomycin-cmin-cpk" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Cmin (mg/L)</span><input value={cmin} onChange={(e) => setCmin(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        )}

        {!active.ok ? (
          <div role="alert" data-testid="dap-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dap-output">
              {tab === "daptomycin-auc-mic" && aucRes.ok && `AUC/MIC=${aucRes.aucMicRatio.toFixed(0)}`}
              {tab === "daptomycin-weight-dose" && wtRes.ok && `Dose=${wtRes.doseMg.toFixed(0)} mg`}
              {tab === "daptomycin-cmin-cpk" && cpRes.ok && cpRes.riskStatus}
            </div>
            {onCreateTable && <Button data-testid="dap-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
