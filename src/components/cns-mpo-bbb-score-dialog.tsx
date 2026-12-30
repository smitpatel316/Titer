// CNS MPO Desirability, Brain Kp,uu & Efflux Dialog (Roadmap D4-207).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBbbEffluxErRisk, computeBrainKpuuUnbound, computePfizerCnsMpo, parseStrictFinite } from "../lib/cns-mpo-bbb-score-calc";

export function CnsMpoBbbScoreDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"pfizer-cns-mpo" | "brain-kpuu-unbound" | "bbb-efflux-er-risk">("pfizer-cns-mpo");
  const [mw, setMw] = useState("350");
  const [cb, setCb] = useState("120");
  const [ba, setBa] = useState("18");

  const mpoRes = useMemo(() => {
    const m = parseStrictFinite(mw);
    return m === null ? { ok: false as const, error: "MW must be finite." } : computePfizerCnsMpo({ clogP: 2.5, clogD: 1.8, mw: m, tpsa: 65, hbd: 1, pKa: 7.5 });
  }, [mw]);
  const kpRes = useMemo(() => {
    const c = parseStrictFinite(cb);
    return c === null ? { ok: false as const, error: "Conc must be finite." } : computeBrainKpuuUnbound({ cBrain: c, cPlasma: 100, fuBrain: 0.08, fuPlasma: 0.16 });
  }, [cb]);
  const erRes = useMemo(() => {
    const b = parseStrictFinite(ba);
    return b === null ? { ok: false as const, error: "Papp must be finite." } : computeBbbEffluxErRisk({ pappBToA: b, pappAToB: 10 });
  }, [ba]);
  const active = tab === "pfizer-cns-mpo" ? mpoRes : tab === "brain-kpuu-unbound" ? kpRes : erRes;

  return (
    <Dialog open={open} onClose={onClose} title="CNS MPO Desirability & BBB Penetration" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="cns-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="CNS MPO calculators">
          {([["pfizer-cns-mpo", "CNS MPO"], ["brain-kpuu-unbound", "Brain Kp,uu"], ["bbb-efflux-er-risk", "Efflux ER"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`cns-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "pfizer-cns-mpo" && <label className="flex flex-col gap-1 text-secondary"><span>Molecular weight (Da)</span><input data-testid="cns-mw" value={mw} onChange={(e) => setMw(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "brain-kpuu-unbound" && <label className="flex flex-col gap-1 text-secondary"><span>Total brain conc</span><input value={cb} onChange={(e) => setCb(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "bbb-efflux-er-risk" && <label className="flex flex-col gap-1 text-secondary"><span>Papp (B→A)</span><input value={ba} onChange={(e) => setBa(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="cns-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cns-output">
            {tab === "pfizer-cns-mpo" && mpoRes.ok && <span>MPO={mpoRes.score.toFixed(2)}</span>}
            {tab === "brain-kpuu-unbound" && kpRes.ok && <span>Kp,uu={kpRes.kpuuBrain.toFixed(2)}</span>}
            {tab === "bbb-efflux-er-risk" && erRes.ok && <span>ER={erRes.effluxRatio.toFixed(2)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
