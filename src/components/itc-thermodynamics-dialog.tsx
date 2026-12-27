// ITC Thermodynamics & Wiseman c-Parameter Dialog (Roadmap D4-61).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeItcDilution,
  computeItcThermo,
  computeWisemanC,
  parseStrictFinite,
} from "../lib/itc-thermodynamics-calc";

export function ItcThermodynamicsDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"thermo" | "wiseman" | "dilution">("thermo");

  const [kdNm, setKdNm] = useState("100");
  const [dH, setDH] = useState("-45");
  const [tempC, setTempC] = useState("25");

  const [nStoich, setNStoich] = useState("1");
  const [cellUm, setCellUm] = useState("20");
  const [kdUm, setKdUm] = useState("0.5");

  const [cellVol, setCellVol] = useState("200");
  const [injVol, setInjVol] = useState("2");
  const [nInj, setNInj] = useState("20");
  const [cCell, setCCell] = useState("20");
  const [cSyr, setCSyr] = useState("200");

  const thermoRes = useMemo(() => {
    const vals = [kdNm, dH, tempC].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "Kd, ΔH, and temperature are required." };
    }
    const [vkd, vdh, vt] = vals as number[];
    return computeItcThermo({ kdNm: vkd, deltaHKjMol: vdh, tempC: vt });
  }, [kdNm, dH, tempC]);

  const wisemanRes = useMemo(() => {
    const vals = [nStoich, cellUm, kdUm].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "Stoichiometry, cell conc, and Kd are required." };
    }
    const [vn, vc, vkd] = vals as number[];
    return computeWisemanC({ stoichiometryN: vn, cellConcUm: vc, kdUm: vkd });
  }, [nStoich, cellUm, kdUm]);

  const dilRes = useMemo(() => {
    const vals = [cellVol, injVol, nInj, cCell, cSyr].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All dilution inputs are required." };
    }
    const [vcv, viv, vni, vcc, vcs] = vals as number[];
    return computeItcDilution({
      cellVolUl: vcv,
      injVolUl: viv,
      nInj: vni,
      cellConcUm: vcc,
      syringeConcUm: vcs,
    });
  }, [cellVol, injVol, nInj, cCell, cSyr]);

  const activeResult = tab === "thermo" ? thermoRes : tab === "wiseman" ? wisemanRes : dilRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="ITC Thermodynamics & Wiseman c-Parameter Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="itc-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="ITC calculators">
          {(
            [
              ["thermo", "ΔG / ΔH / −TΔS"],
              ["wiseman", "Wiseman c"],
              ["dilution", "Titration Ratio"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`itc-tab-${id}`}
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

        {tab === "thermo" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Kd (nM)</span>
              <input data-testid="itc-kd" value={kdNm} onChange={(e) => setKdNm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>ΔH (kJ/mol)</span>
              <input data-testid="itc-dh" value={dH} onChange={(e) => setDH(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Temp (°C)</span>
              <input data-testid="itc-temp" value={tempC} onChange={(e) => setTempC(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "wiseman" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Stoichiometry (n)</span>
              <input data-testid="itc-n" value={nStoich} onChange={(e) => setNStoich(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Cell [M] (µM)</span>
              <input data-testid="itc-cell" value={cellUm} onChange={(e) => setCellUm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Kd (µM)</span>
              <input data-testid="itc-kd-um" value={kdUm} onChange={(e) => setKdUm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "dilution" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Cell Vol (µL)</span>
              <input data-testid="itc-cvol" value={cellVol} onChange={(e) => setCellVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Inj Vol (µL)</span>
              <input data-testid="itc-ivol" value={injVol} onChange={(e) => setInjVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span># Injections</span>
              <input data-testid="itc-ninj" value={nInj} onChange={(e) => setNInj(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Cell [M] (µM)</span>
              <input data-testid="itc-cc" value={cCell} onChange={(e) => setCCell(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Syringe [L] (µM)</span>
              <input data-testid="itc-cs" value={cSyr} onChange={(e) => setCSyr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="itc-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "thermo" && thermoRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">ΔG</div>
                  <div data-testid="itc-dg" className="text-regular-strong text-primary">
                    {thermoRes.deltaGKjMol.toFixed(2)} kJ/mol
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">−TΔS</div>
                  <div data-testid="itc-tds" className="text-regular-strong text-primary">
                    {thermoRes.minusTDeltaSKjMol.toFixed(2)} kJ/mol
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Driving Force</div>
                  <div data-testid="itc-drive" className="text-regular-strong text-primary">
                    {thermoRes.drivingForce}
                  </div>
                </div>
              </>
            )}
            {tab === "wiseman" && wisemanRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Wiseman c</div>
                  <div data-testid="itc-c" className="text-regular-strong text-primary">
                    {wisemanRes.cValue.toFixed(1)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Status</div>
                  <div data-testid="itc-cstatus" className="text-regular-strong text-primary">
                    {wisemanRes.status}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Syringe Rec (µM)</div>
                  <div className="text-regular-strong text-primary">
                    {wisemanRes.recSyringeMinUm.toFixed(0)}–{wisemanRes.recSyringeMaxUm.toFixed(0)}
                  </div>
                </div>
              </>
            )}
            {tab === "dilution" && dilRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Final Molar Ratio</div>
                  <div data-testid="itc-ratio" className="text-regular-strong text-primary">
                    {dilRes.finalMolarRatio.toFixed(2)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Ligand / Inj</div>
                  <div data-testid="itc-nmol" className="text-regular-strong text-primary">
                    {dilRes.nmolPerInj.toFixed(3)} nmol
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
