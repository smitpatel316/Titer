// FDA 2005 HED/MRSD, BSA Dosing & MABEL Dialog (Roadmap D4-100).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFdaHedMrsd, computeHumanBsaDose, computeMabelStartingDose, parseStrictFinite, type FdaSpecies } from "../lib/allometric-dose-hed-calc";

export function AllometricDoseHedDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"fda-hed-mrsd" | "bsa-dose" | "mabel-dose">("fda-hed-mrsd");
  const [species, setSpecies] = useState<FdaSpecies>("rat");
  const [noael, setNoael] = useState("10");
  const [sf, setSf] = useState("10");
  const [ht, setHt] = useState("175");
  const [wt, setWt] = useState("70");
  const [mgM2, setMgM2] = useState("100");
  const [kd, setKd] = useState("1.0");
  const [ro, setRo] = useState("10");
  const [vd, setVd] = useState("3.5");
  const [mw, setMw] = useState("150");

  const hedRes = useMemo(() => {
    const n = parseStrictFinite(noael); const s = parseStrictFinite(sf);
    return n === null || s === null ? { ok: false as const, error: "NOAEL and SF must be finite." } : computeFdaHedMrsd({ species, noaelMgKg: n, safetyFactor: s });
  }, [species, noael, sf]);
  const bsaRes = useMemo(() => {
    const vals = [ht, wt, mgM2].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "Height, weight, and dose must be finite." };
    const [h, w, d] = vals as number[];
    return computeHumanBsaDose({ heightCm: h, weightKg: w, doseMgPerM2: d });
  }, [ht, wt, mgM2]);
  const mabRes = useMemo(() => {
    const vals = [kd, ro, vd, mw].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "All MABEL inputs must be finite." };
    const [k, r, v, m] = vals as number[];
    return computeMabelStartingDose({ kdNm: k, targetOccupancyPct: r, vdL: v, mwKda: m });
  }, [kd, ro, vd, mw]);

  const activeResult = tab === "fda-hed-mrsd" ? hedRes : tab === "bsa-dose" ? bsaRes : mabRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog open={open} onClose={onClose} title="FDA 2005 HED/MRSD, BSA Dose & MABEL" size="wide" dismissLabel="Close"
      footer={onCreateTable && activeTable ? <Button variant="accent" data-testid="hed-insert-btn" onClick={() => onCreateTable(activeTable)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="HED calculators">
          {([["fda-hed-mrsd", "FDA HED/MRSD"], ["bsa-dose", "BSA Dose"], ["mabel-dose", "MABEL"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`hed-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "fda-hed-mrsd" && <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1 text-secondary"><span>Species</span><select value={species} onChange={(e) => setSpecies(e.target.value as FdaSpecies)} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="mouse">Mouse</option><option value="rat">Rat</option><option value="dog">Dog</option><option value="monkey">Monkey</option><option value="minipig">Minipig</option></select></label>
          <label className="flex flex-col gap-1 text-secondary"><span>NOAEL (mg/kg)</span><input data-testid="hed-noael" value={noael} onChange={(e) => setNoael(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>Safety Factor</span><input value={sf} onChange={(e) => setSf(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        </div>}
        {tab === "bsa-dose" && <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1 text-secondary"><span>Height (cm)</span><input value={ht} onChange={(e) => setHt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>Dose (mg/m²)</span><input value={mgM2} onChange={(e) => setMgM2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        </div>}
        {tab === "mabel-dose" && <div className="grid grid-cols-4 gap-2">
          <label className="flex flex-col gap-1 text-secondary"><span>Kd (nM)</span><input value={kd} onChange={(e) => setKd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>Target RO (%)</span><input value={ro} onChange={(e) => setRo(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>Vd (L)</span><input value={vd} onChange={(e) => setVd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>MW (kDa)</span><input value={mw} onChange={(e) => setMw(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        </div>}
        {!activeResult.ok ? (
          <div role="alert" data-testid="hed-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{activeResult.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hed-output">
            {tab === "fda-hed-mrsd" && hedRes.ok && <span>HED: {hedRes.hedMgKg.toFixed(3)} mg/kg | MRSD: {hedRes.mrsdTotalMg.toFixed(2)} mg</span>}
            {tab === "bsa-dose" && bsaRes.ok && <span>BSA: {bsaRes.bsaMosteller.toFixed(2)} m² | Dose: {bsaRes.totalDoseMg.toFixed(1)} mg</span>}
            {tab === "mabel-dose" && mabRes.ok && <span>MABEL: {mabRes.mabelMg.toFixed(3)} mg</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
