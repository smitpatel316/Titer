// siRNA Knockdown Transfection Dialog (Roadmap D4-206).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeKnockdownPctDdct, computeLipidRnaRatioPrep, computeSirnaStockNmMix, parseStrictFinite } from "../lib/sirna-knockdown-transfect-calc";

export function SirnaKnockdownTransfectDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"sirna-stock-nm-mix" | "lipid-rna-ratio-prep" | "knockdown-pct-ddct">("sirna-stock-nm-mix");
  const [nm, setNm] = useState("25");
  const [pmol, setPmol] = useState("10");
  const [dct, setDct] = useState("3.2");

  const mixRes = useMemo(() => {
    const c = parseStrictFinite(nm);
    return c === null ? { ok: false as const, error: "Final nM must be finite." } : computeSirnaStockNmMix({ finalNm: c, wellVolMl: 0.5, wells: 12 });
  }, [nm]);
  const lipRes = useMemo(() => {
    const p = parseStrictFinite(pmol);
    return p === null ? { ok: false as const, error: "pmol must be finite." } : computeLipidRnaRatioPrep({ sirnaPmol: p, wells: 12 });
  }, [pmol]);
  const kdRes = useMemo(() => {
    const d = parseStrictFinite(dct);
    return d === null ? { ok: false as const, error: "ΔCt must be finite." } : computeKnockdownPctDdct({ dCtTreated: d, dCtControl: 0.2 });
  }, [dct]);
  const active = tab === "sirna-stock-nm-mix" ? mixRes : tab === "lipid-rna-ratio-prep" ? lipRes : kdRes;

  return (
    <Dialog open={open} onClose={onClose} title="siRNA Knockdown & Transfection Planner" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="sirna-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="siRNA calculators">
          {([["sirna-stock-nm-mix", "siRNA Mix"], ["lipid-rna-ratio-prep", "Lipid Prep"], ["knockdown-pct-ddct", "ΔΔCt KD%"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`sirna-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "sirna-stock-nm-mix" && <label className="flex flex-col gap-1 text-secondary"><span>Final siRNA (nM)</span><input data-testid="sirna-nm" value={nm} onChange={(e) => setNm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "lipid-rna-ratio-prep" && <label className="flex flex-col gap-1 text-secondary"><span>siRNA per well (pmol)</span><input value={pmol} onChange={(e) => setPmol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "knockdown-pct-ddct" && <label className="flex flex-col gap-1 text-secondary"><span>Treated ΔCt</span><input value={dct} onChange={(e) => setDct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="sirna-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sirna-output">
            {tab === "sirna-stock-nm-mix" && mixRes.ok && <span>Stock={mixRes.stockVolUl.toFixed(1)} µL</span>}
            {tab === "lipid-rna-ratio-prep" && lipRes.ok && <span>Lipid={lipRes.lipidUl.toFixed(1)} µL</span>}
            {tab === "knockdown-pct-ddct" && kdRes.ok && <span>KD={kdRes.knockdownPct.toFixed(1)}%</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
