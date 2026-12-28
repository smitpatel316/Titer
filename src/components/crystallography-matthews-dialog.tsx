// Crystallography Matthews V_M, Bragg d-Spacing & Cryo-EM Density Dialog (Roadmap D4-102).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBraggResolution, computeCryoEmGridDensity, computeMatthewsCoeff, parseStrictFinite } from "../lib/crystallography-matthews-calc";

export function CrystallographyMatthewsDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"matthews-vm" | "bragg-resolution" | "cryoem-grid">("matthews-vm");
  const [vol, setVol] = useState("500000");
  const [zOps, setZOps] = useState("4");
  const [mwDa, setMwDa] = useState("50000");
  const [copies, setCopies] = useState("1");
  const [wave, setWave] = useState("1.5418");
  const [twoTheta, setTwoTheta] = useState("30");
  const [conc, setConc] = useState("1.0");
  const [mwKda, setMwKda] = useState("500");
  const [ice, setIce] = useState("50");
  const [fov, setFov] = useState("400");

  const vmRes = useMemo(() => {
    const v = [vol, zOps, mwDa, copies].map(parseStrictFinite);
    if (v.some((x) => x === null)) return { ok: false as const, error: "Matthews inputs must be finite." };
    const [a, b, c, d] = v as number[];
    return computeMatthewsCoeff({ unitCellVolumeA3: a, zSymmetryOps: b, mwDa: c, copiesInAsu: d });
  }, [vol, zOps, mwDa, copies]);
  const brRes = useMemo(() => {
    const w = parseStrictFinite(wave); const t = parseStrictFinite(twoTheta);
    return w === null || t === null ? { ok: false as const, error: "Wavelength and 2θ must be finite." } : computeBraggResolution({ wavelengthA: w, twoThetaDeg: t });
  }, [wave, twoTheta]);
  const crRes = useMemo(() => {
    const v = [conc, mwKda, ice, fov].map(parseStrictFinite);
    if (v.some((x) => x === null)) return { ok: false as const, error: "Cryo-EM inputs must be finite." };
    const [c, m, ic, f] = v as number[];
    return computeCryoEmGridDensity({ concMgMl: c, mwKda: m, iceThicknessNm: ic, fieldViewNm: f });
  }, [conc, mwKda, ice, fov]);

  const activeResult = tab === "matthews-vm" ? vmRes : tab === "bragg-resolution" ? brRes : crRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog open={open} onClose={onClose} title="Matthews V_M, Bragg d-Spacing & Cryo-EM Density" size="wide" dismissLabel="Close"
      footer={onCreateTable && activeTable ? <Button variant="accent" data-testid="xtal-insert-btn" onClick={() => onCreateTable(activeTable)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Structural calculators">
          {([["matthews-vm", "Matthews V_M"], ["bragg-resolution", "Bragg d"], ["cryoem-grid", "Cryo-EM Grid"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`xtal-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "matthews-vm" && <div className="grid grid-cols-4 gap-2">
          <label className="flex flex-col gap-1 text-secondary"><span>V_cell (Å³)</span><input data-testid="xtal-vol" value={vol} onChange={(e) => setVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>Z ops</span><input value={zOps} onChange={(e) => setZOps(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>MW (Da)</span><input value={mwDa} onChange={(e) => setMwDa(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>Copies/ASU</span><input value={copies} onChange={(e) => setCopies(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        </div>}
        {tab === "bragg-resolution" && <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-secondary"><span>λ (Å)</span><input value={wave} onChange={(e) => setWave(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>2θ (deg)</span><input value={twoTheta} onChange={(e) => setTwoTheta(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        </div>}
        {tab === "cryoem-grid" && <div className="grid grid-cols-4 gap-2">
          <label className="flex flex-col gap-1 text-secondary"><span>mg/mL</span><input value={conc} onChange={(e) => setConc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>MW (kDa)</span><input value={mwKda} onChange={(e) => setMwKda(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>Ice (nm)</span><input value={ice} onChange={(e) => setIce(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>FOV (nm)</span><input value={fov} onChange={(e) => setFov(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        </div>}
        {!activeResult.ok ? <div role="alert" data-testid="xtal-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{activeResult.error}</div> : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="xtal-output">
            {tab === "matthews-vm" && vmRes.ok && <span>V_M: {vmRes.vm.toFixed(2)} | Solvent: {vmRes.solventPct.toFixed(1)}%</span>}
            {tab === "bragg-resolution" && brRes.ok && <span>d: {brRes.dSpacingA.toFixed(3)} Å</span>}
            {tab === "cryoem-grid" && crRes.ok && <span>Particles/FOV: {crRes.particlesPerFov.toFixed(1)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
