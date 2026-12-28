// Sanger Sequencing Prep & BigDye Dilution Dialog (Roadmap D4-130).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeBigDyeDilution,
  computeSangerPremix,
  computeSangerTilingCoverage,
  parseStrictFinite,
} from "../lib/sanger-sequencing-prep-calc";

export function SangerSequencingPrepDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"sanger-premix" | "bigdye-dilution" | "sanger-tiling">("sanger-premix");
  const [bp, setBp] = useState("5000");
  const [rxns, setRxns] = useState("12");
  const [region, setRegion] = useState("2400");

  const preRes = useMemo(() => {
    const b = parseStrictFinite(bp);
    return b === null ? { ok: false as const, error: "Size (bp) must be finite." } : computeSangerPremix({ templateType: "plasmid", ampliconOrPlasmidBp: b, templateConcNgUl: 100, primerStockUm: 10 });
  }, [bp]);

  const bdRes = useMemo(() => {
    const r = parseStrictFinite(rxns);
    return r === null ? { ok: false as const, error: "Reactions must be finite." } : computeBigDyeDilution({ reactions: r });
  }, [rxns]);

  const tilRes = useMemo(() => {
    const g = parseStrictFinite(region);
    return g === null ? { ok: false as const, error: "Region bp must be finite." } : computeSangerTilingCoverage({ regionBp: g });
  }, [region]);

  const active = tab === "sanger-premix" ? preRes : tab === "bigdye-dilution" ? bdRes : tilRes;

  return (
    <Dialog open={open} onClose={onClose} title="Sanger Sequencing Prep & BigDye Planner" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="sgr-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Sanger prep tools">
          {([["sanger-premix", "Premix"], ["bigdye-dilution", "BigDye Mix"], ["sanger-tiling", "Tiling"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`sgr-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "sanger-premix" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Plasmid size (bp)</span><input data-testid="sgr-bp" value={bp} onChange={(e) => setBp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "bigdye-dilution" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Reaction count</span><input value={rxns} onChange={(e) => setRxns(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "sanger-tiling" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Target region (bp)</span><input value={region} onChange={(e) => setRegion(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="sgr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sgr-output">
            {tab === "sanger-premix" && preRes.ok && <span>DNA={preRes.recommendedTemplateNg.toFixed(0)} ng | H2O={preRes.waterVolUl.toFixed(1)} µL</span>}
            {tab === "bigdye-dilution" && bdRes.ok && <span>BigDye={bdRes.bigDyeUl.toFixed(1)} µL | Buf={bdRes.seqBufferUl.toFixed(1)} µL</span>}
            {tab === "sanger-tiling" && tilRes.ok && <span>Primers={tilRes.primersNeeded} (1× strand)</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
