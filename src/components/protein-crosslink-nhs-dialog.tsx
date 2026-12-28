// NHS/Maleimide Crosslinking, DOL & Hydrolysis Dialog (Roadmap D4-116).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDolSpectro, computeHydrolysisHalfLife, computeMolarExcessRxn, parseStrictFinite } from "../lib/protein-crosslink-nhs-calc";

export function ProteinCrosslinkNhsDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"molar-excess-rxn" | "dol-spectro" | "hydrolysis-half-life">("molar-excess-rxn");
  const [protMg, setProtMg] = useState("1");
  const [excess, setExcess] = useState("10");
  const [a280, setA280] = useState("1.0");
  const [aDye, setADye] = useState("0.5");
  const [ph, setPh] = useState("7.4");

  const rxRes = useMemo(() => {
    const m = parseStrictFinite(protMg); const ex = parseStrictFinite(excess);
    return m === null || ex === null ? { ok: false as const, error: "Fields must be finite." } : computeMolarExcessRxn({ proteinMg: m, proteinMwKda: 150, rxnVolMl: 1, molarExcess: ex, reagentStockMm: 10 });
  }, [protMg, excess]);
  const dolRes = useMemo(() => {
    const a1 = parseStrictFinite(a280); const a2 = parseStrictFinite(aDye);
    return a1 === null || a2 === null ? { ok: false as const, error: "Absorbances must be finite." } : computeDolSpectro({ a280: a1, aDye: a2, epsProtein: 210000, epsDye: 70000 });
  }, [a280, aDye]);
  const hyRes = useMemo(() => {
    const p = parseStrictFinite(ph);
    return p === null ? { ok: false as const, error: "pH must be finite." } : computeHydrolysisHalfLife({ ph: p });
  }, [ph]);

  const active = tab === "molar-excess-rxn" ? rxRes : tab === "dol-spectro" ? dolRes : hyRes;

  return (
    <Dialog open={open} onClose={onClose} title="NHS Crosslinking, Dye DOL & Hydrolysis" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="nhs-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Crosslinking calculators">
          {([["molar-excess-rxn", "Molar Excess"], ["dol-spectro", "Dye DOL"], ["hydrolysis-half-life", "NHS Hydrolysis"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`nhs-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "molar-excess-rxn" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Protein (mg)</span><input data-testid="nhs-mg" value={protMg} onChange={(e) => setProtMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Molar excess (×)</span><input value={excess} onChange={(e) => setExcess(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {tab === "dol-spectro" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>A₂₈₀</span><input value={a280} onChange={(e) => setA280(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>A_dye</span><input value={aDye} onChange={(e) => setADye(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {tab === "hydrolysis-half-life" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Buffer pH</span><input value={ph} onChange={(e) => setPh(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="nhs-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="nhs-output">
            {tab === "molar-excess-rxn" && rxRes.ok && <span>Add: {rxRes.reagentUl.toFixed(2)} µL | DMSO: {rxRes.dmsoPct.toFixed(2)}%</span>}
            {tab === "dol-spectro" && dolRes.ok && <span>DOL: {dolRes.dol.toFixed(2)}</span>}
            {tab === "hydrolysis-half-life" && hyRes.ok && <span>t½: {hyRes.tHalfMin.toFixed(1)} min</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
