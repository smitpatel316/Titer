// Proteomics Trypsin Digestion & StageTip Dialog (Roadmap D4-210).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeC18StageTipLoad, computeDttIaaAlkylation, computeTrypsinRatioPrep, parseStrictFinite } from "../lib/digestion-trypsin-proteomics-calc";

export function DigestionTrypsinProteomicsDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"trypsin-ratio-prep" | "dtt-iaa-alkylation" | "c18-stage-tip-load">("trypsin-ratio-prep");
  const [ug, setUg] = useState("100");
  const [vol, setVol] = useState("100");
  const [pep, setPep] = useState("25");

  const trypRes = useMemo(() => {
    const p = parseStrictFinite(ug);
    return p === null ? { ok: false as const, error: "Mass must be finite." } : computeTrypsinRatioPrep({ proteinUg: p });
  }, [ug]);
  const dttRes = useMemo(() => {
    const v = parseStrictFinite(vol);
    return v === null ? { ok: false as const, error: "Volume must be finite." } : computeDttIaaAlkylation({ sampleVolUl: v });
  }, [vol]);
  const tipRes = useMemo(() => {
    const p = parseStrictFinite(pep);
    return p === null ? { ok: false as const, error: "Peptide mass must be finite." } : computeC18StageTipLoad({ peptideUg: p });
  }, [pep]);
  const active = tab === "trypsin-ratio-prep" ? trypRes : tab === "dtt-iaa-alkylation" ? dttRes : tipRes;

  return (
    <Dialog open={open} onClose={onClose} title="Proteomics Trypsin Digestion & StageTip" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="tryp-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Trypsin proteomics calculators">
          {([["trypsin-ratio-prep", "Trypsin Prep"], ["dtt-iaa-alkylation", "DTT / IAA"], ["c18-stage-tip-load", "C18 StageTip"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`tryp-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "trypsin-ratio-prep" && <label className="flex flex-col gap-1 text-secondary"><span>Protein input (µg)</span><input data-testid="tryp-ug" value={ug} onChange={(e) => setUg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "dtt-iaa-alkylation" && <label className="flex flex-col gap-1 text-secondary"><span>Sample volume (µL)</span><input value={vol} onChange={(e) => setVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "c18-stage-tip-load" && <label className="flex flex-col gap-1 text-secondary"><span>Peptide load (µg)</span><input value={pep} onChange={(e) => setPep(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="tryp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tryp-output">
            {tab === "trypsin-ratio-prep" && trypRes.ok && <span>Trypsin={trypRes.trypsinUg.toFixed(1)} µg</span>}
            {tab === "dtt-iaa-alkylation" && dttRes.ok && <span>DTT={dttRes.dttVolUl.toFixed(1)} µL</span>}
            {tab === "c18-stage-tip-load" && tipRes.ok && <span>Disks={tipRes.disksNeeded}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
