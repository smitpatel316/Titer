// Lentivirus Transduction MOI Dialog (Roadmap D4-148).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeLentiVolumeMoi, computePoissonVcnSingle, computePuromycinKillSplit, parseStrictFinite } from "../lib/lentivirus-transduction-moi-calc";

export function LentivirusTransductionMoiDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"lenti-volume-moi" | "poisson-vcn-single" | "puromycin-kill-split">("lenti-volume-moi");
  const [moiVol, setMoiVol] = useState("0.3");
  const [moiPoi, setMoiPoi] = useState("0.3");
  const [puro, setPuro] = useState("2");

  const volRes = useMemo(() => {
    const m = parseStrictFinite(moiVol);
    return m === null ? { ok: false as const, error: "MOI must be finite." } : computeLentiVolumeMoi({ cellCount: 1e6, targetMoi: m, titerTuPerMl: 1e7 });
  }, [moiVol]);
  const poiRes = useMemo(() => {
    const m = parseStrictFinite(moiPoi);
    return m === null ? { ok: false as const, error: "MOI must be finite." } : computePoissonVcnSingle({ moi: m });
  }, [moiPoi]);
  const purRes = useMemo(() => {
    const p = parseStrictFinite(puro);
    return p === null ? { ok: false as const, error: "Conc must be finite." } : computePuromycinKillSplit({ targetConcUgMl: p, mediaVolMl: 10 });
  }, [puro]);
  const active = tab === "lenti-volume-moi" ? volRes : tab === "poisson-vcn-single" ? poiRes : purRes;

  return (
    <Dialog open={open} onClose={onClose} title="Lentivirus MOI, Poisson VCN & Selection" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="lenti-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Lentivirus calculators">
          {([["lenti-volume-moi", "MOI Volume"], ["poisson-vcn-single", "Poisson VCN"], ["puromycin-kill-split", "Puromycin"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`lenti-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "lenti-volume-moi" && <label className="flex flex-col gap-1 text-secondary"><span>Target MOI</span><input data-testid="lenti-moi" value={moiVol} onChange={(e) => setMoiVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "poisson-vcn-single" && <label className="flex flex-col gap-1 text-secondary"><span>MOI</span><input value={moiPoi} onChange={(e) => setMoiPoi(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "puromycin-kill-split" && <label className="flex flex-col gap-1 text-secondary"><span>Puromycin (µg/mL)</span><input value={puro} onChange={(e) => setPuro(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="lenti-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="lenti-output">
            {tab === "lenti-volume-moi" && volRes.ok && <span>Vol={volRes.virusVolUl.toFixed(1)} µL</span>}
            {tab === "poisson-vcn-single" && poiRes.ok && <span>Single={poiRes.singleCopyPct.toFixed(1)}%</span>}
            {tab === "puromycin-kill-split" && purRes.ok && <span>Stock={purRes.stockVolUl.toFixed(1)} µL</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}