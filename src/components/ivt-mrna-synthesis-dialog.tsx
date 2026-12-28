// T7 IVT mRNA Synthesis Dialog (Roadmap D4-136).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCapGtpStoich, computeMrnaA260Yield, computeT7IvtMastermix, parseStrictFinite } from "../lib/ivt-mrna-synthesis-calc";

export function IvtMrnaSynthesisDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"t7-ivt-mastermix" | "cap-gtp-stoich" | "mrna-a260-yield">("t7-ivt-mastermix");
  const [rxnVol, setRxnVol] = useState("20");
  const [ratio, setRatio] = useState("4");
  const [a260, setA260] = useState("1.2");

  const mixRes = useMemo(() => {
    const v = parseStrictFinite(rxnVol);
    return v === null ? { ok: false as const, error: "Volume must be finite." } : computeT7IvtMastermix({ reactionVolUl: v, templateMassNg: 1000, templateConcNgUl: 250, replicates: 2, overagePct: 10 });
  }, [rxnVol]);
  const capRes = useMemo(() => {
    const r = parseStrictFinite(ratio);
    return r === null ? { ok: false as const, error: "Ratio must be finite." } : computeCapGtpStoich({ capToGtpRatio: r, gtpFinalMm: 2, reactionVolUl: 20, capStockMm: 40 });
  }, [ratio]);
  const yldRes = useMemo(() => {
    const a = parseStrictFinite(a260);
    return a === null ? { ok: false as const, error: "A260 must be finite." } : computeMrnaA260Yield({ a260: a, dilutionFactor: 20, elutionVolUl: 50, lengthNt: 1500 });
  }, [a260]);
  const active = tab === "t7-ivt-mastermix" ? mixRes : tab === "cap-gtp-stoich" ? capRes : yldRes;

  return (
    <Dialog open={open} onClose={onClose} title="T7 IVT mRNA Synthesis & Yield Planner" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="ivt-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="IVT mRNA calculators">
          {([["t7-ivt-mastermix", "IVT Master Mix"], ["cap-gtp-stoich", "Cap:GTP Ratio"], ["mrna-a260-yield", "A260 Yield"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`ivt-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "t7-ivt-mastermix" && <label className="flex flex-col gap-1 text-secondary"><span>Reaction vol (µL)</span><input data-testid="ivt-vol" value={rxnVol} onChange={(e) => setRxnVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "cap-gtp-stoich" && <label className="flex flex-col gap-1 text-secondary"><span>Cap:GTP ratio</span><input value={ratio} onChange={(e) => setRatio(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "mrna-a260-yield" && <label className="flex flex-col gap-1 text-secondary"><span>A260 (1 cm)</span><input value={a260} onChange={(e) => setA260(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="ivt-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ivt-output">
            {tab === "t7-ivt-mastermix" && mixRes.ok && <span>H2O={mixRes.waterUl.toFixed(1)} µL | ×{mixRes.scaleFactor.toFixed(2)}</span>}
            {tab === "cap-gtp-stoich" && capRes.ok && <span>Capping≈{capRes.predictedCappingPct.toFixed(0)}%</span>}
            {tab === "mrna-a260-yield" && yldRes.ok && <span>Yield={yldRes.totalYieldUg.toFixed(1)} µg | {yldRes.molarityUm.toFixed(2)} µM</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
