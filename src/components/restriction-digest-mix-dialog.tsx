// Restriction Digest Master Mix & Glycerol Star-Activity Dialog (Roadmap D4-122).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeDigestMasterMix,
  computeFragmentPmolEnds,
  computeGlycerolStarCheck,
  parseStrictFinite,
} from "../lib/restriction-digest-mix-calc";

export function RestrictionDigestMixDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"digest-master-mix" | "glycerol-star-check" | "fragment-pmol-ends">("digest-master-mix");
  const [dnaMass, setDnaMass] = useState("1000");
  const [enzVol, setEnzVol] = useState("1");
  const [rxnVol, setRxnVol] = useState("20");
  const [vecNg, setVecNg] = useState("50");

  const mixRes = useMemo(() => {
    const m = parseStrictFinite(dnaMass); const r = parseStrictFinite(rxnVol);
    return m === null || r === null ? { ok: false as const, error: "DNA mass and volume must be finite." } : computeDigestMasterMix({ dnaMassNg: m, dnaConcNgUl: 200, enzyme1Units: 10, enzyme1StockUUl: 20, reactionVolUl: r, replicates: 2, overagePct: 10 });
  }, [dnaMass, rxnVol]);

  const glyRes = useMemo(() => {
    const e = parseStrictFinite(enzVol); const r = parseStrictFinite(rxnVol);
    return e === null || r === null ? { ok: false as const, error: "Volumes must be finite." } : computeGlycerolStarCheck({ enzyme1VolUl: e, enzyme2VolUl: 1, reactionVolUl: r, stockGlycerolPct: 50 });
  }, [enzVol, rxnVol]);

  const endRes = useMemo(() => {
    const v = parseStrictFinite(vecNg);
    return v === null ? { ok: false as const, error: "Vector mass must be finite." } : computeFragmentPmolEnds({ vectorMassNg: v, vectorBp: 5000, insertBp: 1500, molarRatio: 3 });
  }, [vecNg]);

  const active = tab === "digest-master-mix" ? mixRes : tab === "glycerol-star-check" ? glyRes : endRes;

  return (
    <Dialog open={open} onClose={onClose} title="Restriction Digest Mix & Glycerol Planner" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="rdm-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Restriction digest tools">
          {([["digest-master-mix", "Master Mix"], ["glycerol-star-check", "Glycerol QC"], ["fragment-pmol-ends", "Molar Ends"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`rdm-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "digest-master-mix" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>DNA mass (ng)</span><input value={dnaMass} onChange={(e) => setDnaMass(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Rxn vol (µL)</span><input data-testid="rdm-rxn" value={rxnVol} onChange={(e) => setRxnVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {tab === "glycerol-star-check" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Enzyme 1 vol (µL)</span><input data-testid="rdm-enz" value={enzVol} onChange={(e) => setEnzVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "fragment-pmol-ends" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Vector mass (ng)</span><input value={vecNg} onChange={(e) => setVecNg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="rdm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rdm-output">
            {tab === "digest-master-mix" && mixRes.ok && <span>H2O: {mixRes.waterVolUl.toFixed(1)} µL/rxn | Scale ×{mixRes.totalScaleFactor.toFixed(2)}</span>}
            {tab === "glycerol-star-check" && glyRes.ok && <span>Glycerol: {glyRes.finalGlycerolPct.toFixed(1)}% ({glyRes.safe ? "SAFE" : "RISK"})</span>}
            {tab === "fragment-pmol-ends" && endRes.ok && <span>Insert needed: {endRes.insertMassNgNeeded.toFixed(1)} ng</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
