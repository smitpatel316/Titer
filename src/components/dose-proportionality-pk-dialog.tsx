// PK Dose Proportionality & Saturable MM CL Dialog (Roadmap D4-135).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeDoseNormalizedQc,
  computeMmSaturableCl,
  computePowerModelSmith,
  parseDoseAucText,
  parseStrictFinite,
} from "../lib/dose-proportionality-pk-calc";

const DEFAULT_DP = "dose,auc\n10,102\n30,295\n100,990\n300,3040";

export function DoseProportionalityPkDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"power-model-smith" | "dose-normalized-qc" | "mm-saturable-cl">("power-model-smith");
  const [text, setText] = useState(DEFAULT_DP);
  const [conc, setConc] = useState("50");

  const pmRes = useMemo(() => {
    const p = parseDoseAucText(text);
    return p.ok ? computePowerModelSmith({ doses: p.doses, aucs: p.aucs }) : p;
  }, [text]);

  const dnRes = useMemo(() => {
    const p = parseDoseAucText(text);
    return p.ok ? computeDoseNormalizedQc({ doses: p.doses, aucs: p.aucs }) : p;
  }, [text]);

  const mmRes = useMemo(() => {
    const c = parseStrictFinite(conc);
    return c === null ? { ok: false as const, error: "Conc must be finite." } : computeMmSaturableCl({ vMax: 100, km: 50, conc: c });
  }, [conc]);

  const active = tab === "power-model-smith" ? pmRes : tab === "dose-normalized-qc" ? dnRes : mmRes;

  return (
    <Dialog open={open} onClose={onClose} title="PK Dose Proportionality & Saturable CL" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="dpk-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Dose proportionality tools">
          {([["power-model-smith", "Power Model"], ["dose-normalized-qc", "AUC/Dose CV"], ["mm-saturable-cl", "MM Saturable CL"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`dpk-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab !== "mm-saturable-cl" ? (
          <label className="flex flex-col gap-1 text-secondary"><span>Dose, AUC rows</span><textarea data-testid="dpk-input" rows={4} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
        ) : (
          <label className="flex flex-col gap-1 text-secondary"><span>Concentration</span><input value={conc} onChange={(e) => setConc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="dpk-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dpk-output">
            {tab === "power-model-smith" && pmRes.ok && <span>β={pmRes.beta.toFixed(3)} ({pmRes.proportional ? "PROPORTIONAL" : "NON-PROP"})</span>}
            {tab === "dose-normalized-qc" && dnRes.ok && <span>Mean={dnRes.meanDnAuc.toFixed(2)} | CV={dnRes.cvPct.toFixed(1)}%</span>}
            {tab === "mm-saturable-cl" && mmRes.ok && <span>CL(C)={mmRes.clAtConc.toFixed(2)} | Sat={mmRes.saturationPct.toFixed(0)}%</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
