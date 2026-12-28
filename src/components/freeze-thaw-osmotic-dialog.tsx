// Freeze-Thaw Cryoprotectant & Recovery Dialog (Roadmap D4-73).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCpaOsmolality,
  computeStepwiseDilution,
  computeThawRecovery,
  parseStrictFinite,
  type CpaAgent,
} from "../lib/freeze-thaw-osmotic-calc";

export function FreezeThawOsmoticDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"cpa" | "dilution" | "recovery">("cpa");

  const [agent, setAgent] = useState<CpaAgent>("dmso");
  const [concPct, setConcPct] = useState("10");
  const [baseOsm, setBaseOsm] = useState("300");

  const [c0M, setC0M] = useState("1.4");
  const [cFinalM, setCFinalM] = useState("0.1");
  const [stepF, setStepF] = useState("2");

  const [live, setLive] = useState("180");
  const [dead, setDead] = useState("20");
  const [preV, setPreV] = useState("10");
  const [postV, setPostV] = useState("8");

  const cpaRes = useMemo(() => {
    const pct = parseStrictFinite(concPct);
    const osm = parseStrictFinite(baseOsm);
    if (pct === null || osm === null) {
      return { ok: false as const, error: "Concentration and base osmolality are required." };
    }
    return computeCpaOsmolality({ agent, concPct: pct, baseOsmMosmKg: osm });
  }, [agent, concPct, baseOsm]);

  const dilRes = useMemo(() => {
    const vals = [c0M, cFinalM, stepF].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All stepwise dilution inputs are required." };
    }
    const [vc0, vcf, vs] = vals as number[];
    return computeStepwiseDilution({ c0M: vc0, cFinalM: vcf, stepFactor: vs });
  }, [c0M, cFinalM, stepF]);

  const recRes = useMemo(() => {
    const vals = [live, dead, preV, postV].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All cell count fields are required." };
    }
    const [vl, vd, vpre, vpost] = vals as number[];
    return computeThawRecovery({ liveCount: vl, deadCount: vd, preViable: vpre, postViable: vpost });
  }, [live, dead, preV, postV]);

  const activeResult = tab === "cpa" ? cpaRes : tab === "dilution" ? dilRes : recRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Freeze–Thaw Cryoprotectant & Recovery Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="ft-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Freeze-thaw calculators">
          {(
            [
              ["cpa", "CPA Osmolality"],
              ["dilution", "Stepwise Wash"],
              ["recovery", "Thaw Recovery"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`ft-tab-${id}`}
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

        {tab === "cpa" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Cryoprotectant</span>
              <select
                data-testid="ft-agent"
                value={agent}
                onChange={(e) => setAgent(e.target.value as CpaAgent)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              >
                <option value="dmso">DMSO (% v/v)</option>
                <option value="glycerol">Glycerol (% v/v)</option>
                <option value="ethylene-glycol">Ethylene Glycol (% v/v)</option>
                <option value="trehalose">Trehalose (% w/v)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Concentration (%)</span>
              <input data-testid="ft-pct" value={concPct} onChange={(e) => setConcPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Base Osm (mOsm/kg)</span>
              <input data-testid="ft-base" value={baseOsm} onChange={(e) => setBaseOsm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "dilution" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Initial [CPA] (M)</span>
              <input data-testid="ft-c0" value={c0M} onChange={(e) => setC0M(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target ≤ [CPA] (M)</span>
              <input data-testid="ft-cf" value={cFinalM} onChange={(e) => setCFinalM(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Step Factor (×)</span>
              <input data-testid="ft-step" value={stepF} onChange={(e) => setStepF(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "recovery" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Live Count</span>
              <input data-testid="ft-live" value={live} onChange={(e) => setLive(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Dead Count</span>
              <input data-testid="ft-dead" value={dead} onChange={(e) => setDead(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Pre-Freeze Viable</span>
              <input data-testid="ft-pre" value={preV} onChange={(e) => setPreV(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Post-Thaw Viable</span>
              <input data-testid="ft-post" value={postV} onChange={(e) => setPostV(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="ft-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "cpa" && cpaRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">CPA Molarity</div>
                  <div data-testid="ft-m" className="text-regular-strong text-primary">
                    {cpaRes.molarityM.toFixed(3)} M
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Total Osmolality</div>
                  <div data-testid="ft-osm" className="text-regular-strong text-primary">
                    {cpaRes.totalOsmMosmKg.toFixed(0)} mOsm/kg
                  </div>
                </div>
              </>
            )}
            {tab === "dilution" && dilRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Wash Steps</div>
                  <div data-testid="ft-steps" className="text-regular-strong text-primary">
                    {dilRes.nSteps} steps
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Achieved Final</div>
                  <div data-testid="ft-final" className="text-regular-strong text-primary">
                    {dilRes.achievedFinalM.toFixed(4)} M
                  </div>
                </div>
              </>
            )}
            {tab === "recovery" && recRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Viability</div>
                  <div data-testid="ft-viab" className="text-regular-strong text-primary">
                    {recRes.viabilityPct.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Recovery</div>
                  <div data-testid="ft-rec" className="text-regular-strong text-primary">
                    {recRes.recoveryPct.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Effective Yield</div>
                  <div className="text-regular-strong text-primary">
                    {recRes.effectiveYieldPct.toFixed(1)}%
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
