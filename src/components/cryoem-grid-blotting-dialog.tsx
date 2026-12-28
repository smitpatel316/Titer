// Cryo-EM Grid Density, Dose & Nyquist Dialog (Roadmap D4-150).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCryoemParticleDensity, computeCryoemElectronDose, computeCtfNyquistPixel, parseStrictFinite } from "../lib/cryoem-grid-blotting-calc";

export function CryoemGridBlottingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"particle-density" | "electron-dose" | "ctf-nyquist">("particle-density");
  const [v0, setV0] = useState("1");
  const [v1, setV1] = useState("15");
  const [v2, setV2] = useState("0.83");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Concentration (mg/mL, 500 kDa, 50 nm ice) must be a finite number." } : computeCryoemParticleDensity({ concMgMl: v, mwKda: 500, iceThicknessNm: 50 });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Dose rate (e-/A^2/s, 3 s, 40 frames) must be a finite number." } : computeCryoemElectronDose({ doseRateEPerA2S: v, exposureS: 3, frames: 40 });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Pixel size (A/px, 3 A target) must be a finite number." } : computeCtfNyquistPixel({ pixelSizeA: v, targetResolutionA: 3 });
  }, [v2]);
  const active = tab === "particle-density" ? r0 : tab === "electron-dose" ? r1 : tab === "ctf-nyquist" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Cryo-EM Grid Density, Dose & Nyquist" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="cryoem-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Cryo-EM Grid Density, Dose & Nyquist">
          {([["particle-density", "Particle Density"], ["electron-dose", "Electron Dose"], ["ctf-nyquist", "CTF Nyquist"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`cryoem-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "particle-density" && <label className="flex flex-col gap-1 text-secondary"><span>Concentration (mg/mL, 500 kDa, 50 nm ice)</span><input data-testid="cryoem-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "electron-dose" && <label className="flex flex-col gap-1 text-secondary"><span>Dose rate (e-/A^2/s, 3 s, 40 frames)</span><input data-testid="cryoem-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "ctf-nyquist" && <label className="flex flex-col gap-1 text-secondary"><span>Pixel size (A/px, 3 A target)</span><input data-testid="cryoem-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="cryoem-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cryoem-output">
            {tab === "particle-density" && r0.ok && <span>Density={r0.particlesPerUm2.toFixed(1)}/um2</span>}
            {tab === "electron-dose" && r1.ok && <span>Total={r1.totalDoseEPerA2.toFixed(1)} e-/A2</span>}
            {tab === "ctf-nyquist" && r2.ok && <span>Nyquist={r2.nyquistA.toFixed(2)} A</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
