// Phage Display Biopanning Dialog (Roadmap D4-138).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeLibraryDiversityCov, computePanningEnrichment, computePhageA269Virions, parseStrictFinite } from "../lib/biopanning-phage-display-calc";

export function BiopanningPhageDisplayDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"library-diversity-cov" | "panning-enrichment" | "phage-a269-virions">("library-diversity-cov");
  const [div, setDiv] = useState("1000000000");
  const [outTgt, setOutTgt] = useState("500000");
  const [a269, setA269] = useState("0.85");

  const covRes = useMemo(() => {
    const d = parseStrictFinite(div);
    return d === null ? { ok: false as const, error: "Diversity must be finite." } : computeLibraryDiversityCov({ libraryDiversity: d, inputTiterCfuMl: 1e11, volumeMl: 1 });
  }, [div]);
  const enrRes = useMemo(() => {
    const o = parseStrictFinite(outTgt);
    return o === null ? { ok: false as const, error: "Output PFU must be finite." } : computePanningEnrichment({ inputPfu: 1e11, outputTargetPfu: o, outputControlPfu: 5000 });
  }, [outTgt]);
  const virRes = useMemo(() => {
    const a = parseStrictFinite(a269);
    return a === null ? { ok: false as const, error: "A269 must be finite." } : computePhageA269Virions({ a269: a, a320: 0.05, dilutionFactor: 10 });
  }, [a269]);
  const active = tab === "library-diversity-cov" ? covRes : tab === "panning-enrichment" ? enrRes : virRes;

  return (
    <Dialog open={open} onClose={onClose} title="Phage Display Biopanning & Virion Planner" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="phd-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Phage display calculators">
          {([["library-diversity-cov", "Coverage"], ["panning-enrichment", "Enrichment"], ["phage-a269-virions", "A269 Virions"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`phd-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "library-diversity-cov" && <label className="flex flex-col gap-1 text-secondary"><span>Library diversity</span><input data-testid="phd-div" value={div} onChange={(e) => setDiv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "panning-enrichment" && <label className="flex flex-col gap-1 text-secondary"><span>Target output PFU</span><input value={outTgt} onChange={(e) => setOutTgt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "phage-a269-virions" && <label className="flex flex-col gap-1 text-secondary"><span>A269</span><input value={a269} onChange={(e) => setA269(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="phd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="phd-output">
            {tab === "library-diversity-cov" && covRes.ok && <span>Cov={covRes.foldCoverage.toFixed(0)}×</span>}
            {tab === "panning-enrichment" && enrRes.ok && <span>Enrich={enrRes.enrichmentFactor.toFixed(0)}×</span>}
            {tab === "phage-a269-virions" && virRes.ok && <span>{virRes.virionsPerMl.toExponential(2)} vir/mL</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
