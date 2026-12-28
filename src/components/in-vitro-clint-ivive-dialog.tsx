// Microsomal CLint IVIVE, Well-Stirred CLH & Hallifax-Houston fu,mic Dialog (Roadmap D4-87).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeAustinFuMic,
  computeMicrosomalClint,
  computeWellStirredCl,
  parseStrictFinite,
} from "../lib/in-vitro-clint-ivive-calc";

export function InVitroClintIviveDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"clint" | "well-stirred" | "fu-inc">("clint");

  const [tHalf, setTHalf] = useState("20");
  const [prot, setProt] = useState("0.5");
  const [fuInc, setFuInc] = useState("0.8");

  const [clintLiver, setClintLiver] = useState("80");
  const [fuP, setFuP] = useState("0.1");
  const [rb, setRb] = useState("1.0");

  const [logP, setLogP] = useState("3.5");

  const clRes = useMemo(() => {
    const vals = [tHalf, prot, fuInc].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "Half-life, protein conc., and fu,inc are required." };
    const [vt, vp, vf] = vals as number[];
    return computeMicrosomalClint({ halfLifeMin: vt, proteinMgMl: vp, fuInc: vf });
  }, [tHalf, prot, fuInc]);

  const wsRes = useMemo(() => {
    const vals = [clintLiver, fuP, rb].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "CLint, fu,p, and RB are required." };
    const [vc, vf, vr] = vals as number[];
    return computeWellStirredCl({ clintLiverMlMinKg: vc, fuPlasma: vf, rbRatio: vr });
  }, [clintLiver, fuP, rb]);

  const fuRes = useMemo(() => {
    const lp = parseStrictFinite(logP);
    const vp = parseStrictFinite(prot);
    if (lp === null || vp === null) return { ok: false as const, error: "logP and protein conc. are required." };
    return computeAustinFuMic({ logP: lp, proteinMgMl: vp });
  }, [logP, prot]);

  const activeResult = tab === "clint" ? clRes : tab === "well-stirred" ? wsRes : fuRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Microsomal CLint IVIVE, Well-Stirred CLH & fu,mic"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="ivive-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="IVIVE calculators">
          {(
            [
              ["clint", "Microsomal CLint"],
              ["well-stirred", "Well-Stirred CLH"],
              ["fu-inc", "Hallifax–Houston fu"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`ivive-tab-${id}`}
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

        {tab === "clint" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>t₁/₂ (min)</span>
              <input value={tHalf} onChange={(e) => setTHalf(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Protein (mg/mL)</span>
              <input value={prot} onChange={(e) => setProt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>fu,inc</span>
              <input data-testid="ivive-fuinc" value={fuInc} onChange={(e) => setFuInc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "well-stirred" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Liver CLint (mL/min/kg)</span>
              <input value={clintLiver} onChange={(e) => setClintLiver(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>fu,p</span>
              <input value={fuP} onChange={(e) => setFuP(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>R_B Ratio</span>
              <input value={rb} onChange={(e) => setRb(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "fu-inc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>logP</span>
              <input value={logP} onChange={(e) => setLogP(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Protein (mg/mL)</span>
              <input value={prot} onChange={(e) => setProt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="ivive-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "clint" && clRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">CLint,u</div>
                  <div data-testid="ivive-clintu" className="text-regular-strong text-primary">
                    {clRes.clintUUlMinMg.toFixed(1)} µL/min/mg
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Scaled Liver CLint</div>
                  <div className="text-regular-strong text-primary">
                    {clRes.clintLiverMlMinKg.toFixed(1)} mL/min/kg
                  </div>
                </div>
              </>
            )}
            {tab === "well-stirred" && wsRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">CLH</div>
                  <div data-testid="ivive-clh" className="text-regular-strong text-primary">
                    {wsRes.clHepMlMinKg.toFixed(2)} mL/min/kg
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Extraction (EH)</div>
                  <div className="text-regular-strong text-primary">
                    {wsRes.extractionRatio.toFixed(2)} ({wsRes.extractionClass})
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">FH</div>
                  <div className="text-regular-strong text-primary">
                    {(100 * wsRes.fhOral).toFixed(1)}%
                  </div>
                </div>
              </>
            )}
            {tab === "fu-inc" && fuRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">fu,mic</div>
                  <div data-testid="ivive-fumic" className="text-regular-strong text-primary">
                    {fuRes.fuMic.toFixed(3)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">NSB</div>
                  <div className="text-regular-strong text-primary">
                    {fuRes.nsbPct.toFixed(1)}%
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
