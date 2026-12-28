// Yeast LiAc/PEG Transformation Dialog (Roadmap D4-142).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCfuEfficiencyLib, computeLiAcPegMix, computeOd600HarvestPrep, parseStrictFinite } from "../lib/yeast-transformation-liac-calc";

export function YeastTransformationLiacDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"liac-peg-mix" | "od600-harvest-prep" | "cfu-efficiency-lib">("liac-peg-mix");
  const [rxns, setRxns] = useState("6");
  const [od, setOd] = useState("0.6");
  const [cols, setCols] = useState("120");

  const mixRes = useMemo(() => {
    const r = parseStrictFinite(rxns);
    return r === null ? { ok: false as const, error: "Reactions must be finite." } : computeLiAcPegMix({ reactions: r });
  }, [rxns]);
  const harRes = useMemo(() => {
    const o = parseStrictFinite(od);
    return o === null ? { ok: false as const, error: "OD600 must be finite." } : computeOd600HarvestPrep({ targetCellsTotal: 1e8, currentOd600: o });
  }, [od]);
  const cfuRes = useMemo(() => {
    const c = parseStrictFinite(cols);
    return c === null ? { ok: false as const, error: "Colonies must be finite." } : computeCfuEfficiencyLib({ colonyCount: c, dilutionFactor: 100, plateVolUl: 100, totalRecoveryUl: 1000, dnaUg: 1 });
  }, [cols]);
  const active = tab === "liac-peg-mix" ? mixRes : tab === "od600-harvest-prep" ? harRes : cfuRes;

  return (
    <Dialog open={open} onClose={onClose} title="Yeast LiAc/PEG Transformation Planner" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="yeast-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Yeast transformation calculators">
          {([["liac-peg-mix", "LiAc/PEG Mix"], ["od600-harvest-prep", "OD600 Harvest"], ["cfu-efficiency-lib", "CFU Efficiency"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`yeast-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "liac-peg-mix" && <label className="flex flex-col gap-1 text-secondary"><span>Transformations</span><input data-testid="yeast-rxns" value={rxns} onChange={(e) => setRxns(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "od600-harvest-prep" && <label className="flex flex-col gap-1 text-secondary"><span>Current OD600</span><input value={od} onChange={(e) => setOd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "cfu-efficiency-lib" && <label className="flex flex-col gap-1 text-secondary"><span>Colonies counted</span><input value={cols} onChange={(e) => setCols(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="yeast-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="yeast-output">
            {tab === "liac-peg-mix" && mixRes.ok && <span>Total={mixRes.totalUl.toFixed(1)} µL</span>}
            {tab === "od600-harvest-prep" && harRes.ok && <span>Harvest={harRes.harvestVolMl.toFixed(1)} mL</span>}
            {tab === "cfu-efficiency-lib" && cfuRes.ok && <span>Eff={cfuRes.effCfuPerUg.toExponential(1)} CFU/µg</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}