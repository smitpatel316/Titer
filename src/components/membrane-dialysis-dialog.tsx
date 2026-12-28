// Membrane Dialysis Buffer Exchange, Diafiltration & MWCO Dialog (Roadmap D4-77).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeBatchDialysis,
  computeDiafiltration,
  computeMwcoRecommendation,
  parseStrictFinite,
} from "../lib/membrane-dialysis-calc";

export function MembraneDialysisDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"batch" | "diafiltration" | "mwco">("batch");

  const [sVol, setSVol] = useState("10");
  const [bVol, setBVol] = useState("90");
  const [c0, setC0] = useState("500");
  const [exch, setExch] = useState("3");
  const [targetC, setTargetC] = useState("1");

  const [dv, setDv] = useState("5");
  const [sieve, setSieve] = useState("1");
  const [remPct, setRemPct] = useState("99");

  const [targetMw, setTargetMw] = useState("150");
  const [contamMw, setContamMw] = useState("5");

  const batchRes = useMemo(() => {
    const vals = [sVol, bVol, c0, exch].map(parseStrictFinite);
    const tc = targetC.trim() === "" ? undefined : parseStrictFinite(targetC);
    if (vals.some((v) => v === null) || (targetC.trim() !== "" && tc === null)) {
      return { ok: false as const, error: "Sample/bath volume, initial conc., and exchanges are required." };
    }
    const [vs, vb, vc, ve] = vals as number[];
    return computeBatchDialysis({
      sampleVolMl: vs,
      bathVolMl: vb,
      initialConcMm: vc,
      exchanges: ve,
      targetConcMm: tc ?? undefined,
    });
  }, [sVol, bVol, c0, exch, targetC]);

  const dfRes = useMemo(() => {
    const vals = [sVol, dv, c0, sieve].map(parseStrictFinite);
    const rp = remPct.trim() === "" ? undefined : parseStrictFinite(remPct);
    if (vals.some((v) => v === null) || (remPct.trim() !== "" && rp === null)) {
      return { ok: false as const, error: "Volume, diavolumes, initial conc., and sieving coeff. are required." };
    }
    const [vs, vd, vc, vsv] = vals as number[];
    return computeDiafiltration({
      sampleVolMl: vs,
      diavolumes: vd,
      initialConcMm: vc,
      sievingCoeff: vsv,
      targetRemovalPct: rp ?? undefined,
    });
  }, [sVol, dv, c0, sieve, remPct]);

  const mwcoRes = useMemo(() => {
    const t = parseStrictFinite(targetMw);
    const c = parseStrictFinite(contamMw);
    if (t === null || c === null) {
      return { ok: false as const, error: "Target and contaminant MW are required." };
    }
    return computeMwcoRecommendation({ targetMwKda: t, contaminantMwKda: c });
  }, [targetMw, contamMw]);

  const activeResult = tab === "batch" ? batchRes : tab === "diafiltration" ? dfRes : mwcoRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Membrane Dialysis, Diafiltration & MWCO Selector"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="dial-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Dialysis calculators">
          {(
            [
              ["batch", "Batch Exchange"],
              ["diafiltration", "Diafiltration (TFF)"],
              ["mwco", "MWCO Selector"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`dial-tab-${id}`}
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

        {tab === "batch" && (
          <div className="grid grid-cols-5 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Sample (mL)</span>
              <input data-testid="dial-svol" value={sVol} onChange={(e) => setSVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Bath (mL)</span>
              <input data-testid="dial-bvol" value={bVol} onChange={(e) => setBVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>C₀ (mM)</span>
              <input data-testid="dial-c0" value={c0} onChange={(e) => setC0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Exchanges</span>
              <input data-testid="dial-exch" value={exch} onChange={(e) => setExch(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target (mM)</span>
              <input data-testid="dial-target" value={targetC} onChange={(e) => setTargetC(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "diafiltration" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Diavolumes (N)</span>
              <input data-testid="dial-dv" value={dv} onChange={(e) => setDv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Sieving Coeff. (S)</span>
              <input data-testid="dial-sieve" value={sieve} onChange={(e) => setSieve(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target Removal %</span>
              <input data-testid="dial-rempct" value={remPct} onChange={(e) => setRemPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Sample (mL)</span>
              <input value={sVol} onChange={(e) => setSVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "mwco" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target Protein MW (kDa)</span>
              <input data-testid="dial-tmw" value={targetMw} onChange={(e) => setTargetMw(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Contaminant MW (kDa)</span>
              <input data-testid="dial-cmw" value={contamMw} onChange={(e) => setContamMw(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="dial-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "batch" && batchRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Final Conc.</div>
                  <div data-testid="dial-final" className="text-regular-strong text-primary">
                    {batchRes.finalConcMm.toFixed(2)} mM
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Fold Reduction</div>
                  <div data-testid="dial-fold" className="text-regular-strong text-primary">
                    {batchRes.foldReduction.toFixed(0)}×
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Removed</div>
                  <div className="text-regular-strong text-primary">
                    {batchRes.removedPct.toFixed(2)}%
                  </div>
                </div>
              </>
            )}
            {tab === "diafiltration" && dfRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Removed</div>
                  <div data-testid="dial-df-rem" className="text-regular-strong text-primary">
                    {dfRes.removedPct.toFixed(2)}%
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Buffer Needed</div>
                  <div className="text-regular-strong text-primary">
                    {dfRes.bufferVolMl.toFixed(1)} mL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">DV for Target</div>
                  <div className="text-regular-strong text-primary">
                    {dfRes.diavolumesForTarget !== null ? dfRes.diavolumesForTarget.toFixed(2) : "—"}
                  </div>
                </div>
              </>
            )}
            {tab === "mwco" && mwcoRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">MWCO Window</div>
                  <div data-testid="dial-mwco-win" className="text-regular-strong text-primary">
                    {Number(mwcoRes.minMwcoKda.toPrecision(3))}–{Number(mwcoRes.maxMwcoKda.toPrecision(3))} kDa
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Ratio</div>
                  <div className="text-regular-strong text-primary">
                    {mwcoRes.separationRatio.toFixed(1)}×
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Verdict</div>
                  <div className="text-regular-strong text-primary">
                    {mwcoRes.feasible ? "Feasible" : "Low margin"}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
