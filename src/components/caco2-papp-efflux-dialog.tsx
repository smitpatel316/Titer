// Caco-2 Papp AB/BA Permeability, Efflux Ratio, Transwell Recovery & TEER QC Dialog (Roadmap D4-88).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCaco2Papp,
  computeTeerIntegrity,
  computeTranswellRecovery,
  parseStrictFinite,
} from "../lib/caco2-papp-efflux-calc";

export function Caco2PappEffluxDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"papp" | "recovery" | "teer">("papp");

  const [vr, setVr] = useState("0.6");
  const [area, setArea] = useState("0.33");
  const [c0, setC0] = useState("10");
  const [slopeAb, setSlopeAb] = useState("0.015");
  const [slopeBa, setSlopeBa] = useState("0.045");

  const [cDonor0, setCDonor0] = useState("10");
  const [cDonorEnd, setCDonorEnd] = useState("8.2");
  const [vDonor, setVDonor] = useState("0.2");
  const [cRecEnd, setCRecEnd] = useState("0.45");
  const [vRec, setVRec] = useState("0.6");

  const [rTotal, setRTotal] = useState("1500");
  const [rBlank, setRBlank] = useState("120");
  const [threshold, setThreshold] = useState("300");

  const pappRes = useMemo(() => {
    const vals = [vr, area, c0, slopeAb, slopeBa].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "All Papp parameters must be finite numbers." };
    const [receiverVolMl, areaCm2, c0DonorUm, slopeAbUmPerMin, slopeBaUmPerMin] = vals as number[];
    return computeCaco2Papp({ receiverVolMl, areaCm2, c0DonorUm, slopeAbUmPerMin, slopeBaUmPerMin });
  }, [vr, area, c0, slopeAb, slopeBa]);

  const recRes = useMemo(() => {
    const vals = [cDonor0, cDonorEnd, vDonor, cRecEnd, vRec].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "All recovery parameters must be finite numbers." };
    const [cDonor0Um, cDonorFinalUm, vDonorMl, cReceiverFinalUm, vReceiverMl] = vals as number[];
    return computeTranswellRecovery({ cDonor0Um, cDonorFinalUm, vDonorMl, cReceiverFinalUm, vReceiverMl });
  }, [cDonor0, cDonorEnd, vDonor, cRecEnd, vRec]);

  const teerRes = useMemo(() => {
    const vals = [rTotal, rBlank, area, threshold].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "All TEER parameters must be finite numbers." };
    const [rTotalOhm, rBlankOhm, areaCm2, thresholdOhmCm2] = vals as number[];
    return computeTeerIntegrity({ rTotalOhm, rBlankOhm, areaCm2, thresholdOhmCm2 });
  }, [rTotal, rBlank, area, threshold]);

  const activeResult = tab === "papp" ? pappRes : tab === "recovery" ? recRes : teerRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Caco-2 Permeability, Efflux Ratio & TEER QC"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="caco2-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Caco-2 calculators">
          {(
            [
              ["papp", "Papp & Efflux Ratio"],
              ["recovery", "Transwell Recovery"],
              ["teer", "TEER Integrity"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`caco2-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id
                  ? "bg-accent text-on-accent"
                  : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "papp" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>V_receiver (mL)</span>
              <input value={vr} onChange={(e) => setVr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Area (cm²)</span>
              <input data-testid="caco2-area" value={area} onChange={(e) => setArea(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>C₀ donor (µM)</span>
              <input value={c0} onChange={(e) => setC0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>A→B slope (µM/min)</span>
              <input value={slopeAb} onChange={(e) => setSlopeAb(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>B→A slope (µM/min)</span>
              <input value={slopeBa} onChange={(e) => setSlopeBa(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "recovery" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>C₀ donor (µM)</span>
              <input value={cDonor0} onChange={(e) => setCDonor0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>C_final donor (µM)</span>
              <input value={cDonorEnd} onChange={(e) => setCDonorEnd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>V_donor (mL)</span>
              <input value={vDonor} onChange={(e) => setVDonor(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>C_final receiver (µM)</span>
              <input value={cRecEnd} onChange={(e) => setCRecEnd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>V_receiver (mL)</span>
              <input value={vRec} onChange={(e) => setVRec(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "teer" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>R_total (Ω)</span>
              <input value={rTotal} onChange={(e) => setRTotal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>R_blank (Ω)</span>
              <input value={rBlank} onChange={(e) => setRBlank(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Area (cm²)</span>
              <input value={area} onChange={(e) => setArea(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Min TEER (Ω·cm²)</span>
              <input value={threshold} onChange={(e) => setThreshold(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="caco2-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {activeResult.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5" data-testid="caco2-output">
            {tab === "papp" && pappRes.ok && (
              <div className="flex flex-wrap gap-4 font-mono text-primary">
                <span>Papp AB: {pappRes.pappAbE6CmS.toFixed(2)}×10⁻⁶</span>
                <span>Papp BA: {pappRes.pappBaE6CmS.toFixed(2)}×10⁻⁶</span>
                <span>ER: {pappRes.effluxRatio.toFixed(2)}</span>
                <span>{pappRes.permeabilityClass}</span>
              </div>
            )}
            {tab === "recovery" && recRes.ok && (
              <div className="flex flex-wrap gap-4 font-mono text-primary">
                <span>Recovery: {recRes.recoveryPct.toFixed(1)}%</span>
                <span>QC: {recRes.verdict}</span>
              </div>
            )}
            {tab === "teer" && teerRes.ok && (
              <div className="flex flex-wrap gap-4 font-mono text-primary">
                <span>TEER: {teerRes.teerOhmCm2.toFixed(1)} Ω·cm²</span>
                <span>{teerRes.verdict}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
