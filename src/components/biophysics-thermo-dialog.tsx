// Biophysics Thermodynamics & Membrane Potential Dialog (Roadmap D4-24).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  R_GAS,
  computeNernstGhk,
  fitArrhenius,
  fitVantHoff,
} from "../lib/biophysics-thermo";

// Editable example data (Ea = 50 kJ/mol, A = 1e9); users replace with their own points.
const DEFAULT_ARRH_TEXT = [15, 25, 35, 45]
  .map((tempC) => `${tempC}, ${1e9 * Math.exp(-50000 / (R_GAS * (tempC + 273.15)))}`)
  .join("\n");

// Editable example data (ΔH° = -40 kJ/mol, ΔS° = +20 J/(mol·K)).
const DEFAULT_VH_TEXT = [15, 25, 35]
  .map((tempC) => {
    const t = tempC + 273.15;
    return `${tempC}, ${Math.exp((-40000 - t * 20) / (R_GAS * t))}`;
  })
  .join("\n");

function parsePoints(text: string): { tempC: number; value: number }[] | { error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l, i) => ({ text: l.trim(), row: i + 1 }))
    .filter((l) => l.text);
  const pts: { tempC: number; value: number }[] = [];
  for (const line of lines) {
    const tokens = line.text.split(/[,\t;\s]+/).filter(Boolean);
    if (tokens.length !== 2) return { error: `Row ${line.row}: expected "tempC, value".` };
    const tempC = Number(tokens[0]);
    const value = Number(tokens[1]);
    if (!Number.isFinite(tempC) || !Number.isFinite(value)) {
      return { error: `Row ${line.row}: both values must be numbers.` };
    }
    pts.push({ tempC, value });
  }
  return pts;
}

export function BiophysicsThermoDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"arrh" | "vh" | "ghk">("arrh");
  const [arrhText, setArrhText] = useState(DEFAULT_ARRH_TEXT);
  const [vhText, setVhText] = useState(DEFAULT_VH_TEXT);
  const [kIn, setKIn] = useState("140");
  const [kOut, setKOut] = useState("4");
  const [naIn, setNaIn] = useState("12");
  const [naOut, setNaOut] = useState("145");
  const [clIn, setClIn] = useState("4");
  const [clOut, setClOut] = useState("110");
  const [tempC, setTempC] = useState("37");
  const [pK, setPK] = useState("1");
  const [pNa, setPNa] = useState("0.04");
  const [pCl, setPCl] = useState("0.45");

  const arrh = useMemo(() => {
    const pts = parsePoints(arrhText);
    if ("error" in pts) return pts;
    return fitArrhenius(pts.map((pt) => ({ tempC: pt.tempC, rateK: pt.value })));
  }, [arrhText]);
  const vh = useMemo(() => {
    const pts = parsePoints(vhText);
    if ("error" in pts) return pts;
    return fitVantHoff(pts.map((pt) => ({ tempC: pt.tempC, kdMolar: pt.value })));
  }, [vhText]);
  const ghk = useMemo(
    () =>
      tempC.trim() === "" || pK.trim() === "" || pNa.trim() === "" || pCl.trim() === ""
        ? { error: "Temperature and permeabilities must not be blank." }
        : computeNernstGhk({
        tempC: Number(tempC),
        kIn: Number(kIn),
        kOut: Number(kOut),
        naIn: Number(naIn),
        naOut: Number(naOut),
        clIn: Number(clIn),
        clOut: Number(clOut),
        pK: Number(pK),
        pNa: Number(pNa),
        pCl: Number(pCl),
      }),
    [kIn, kOut, naIn, naOut, clIn, clOut, tempC, pK, pNa, pCl],
  );

  const activeTable =
    tab === "arrh" && !("error" in arrh)
      ? arrh.table
      : tab === "vh" && !("error" in vh)
        ? vh.table
        : tab === "ghk" && !("error" in ghk)
          ? ghk.table
          : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Arrhenius, van 't Hoff & Nernst/GHK Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="bt-create-table"
            onClick={() => onCreateTable(activeTable)}
          >
            Create Thermo Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Thermodynamics mode">
          {(
            [
              ["arrh", "Arrhenius (Ea / Q10)"],
              ["vh", "van 't Hoff (ΔH° / ΔS°)"],
              ["ghk", "Nernst / GHK"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`bt-tab-${id}`}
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

        {tab === "arrh" && (
          <label className="flex flex-col gap-0.5 text-secondary">
            <span>Points, one per line: temp (°C), rate constant k</span>
            <textarea aria-label="Arrhenius points (temp C, rate k)" rows={4} value={arrhText} onChange={(e) => setArrhText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "arrh" && "error" in arrh && (
          <div role="alert" className="rounded bg-control p-2 text-support-red">{arrh.error}</div>
        )}
        {tab === "arrh" && !("error" in arrh) && (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Activation Energy Ea</div>
              <div data-testid="bt-ea" className="text-regular-strong text-primary">
                {arrh.eaKjPerMol.toFixed(2)} kJ/mol
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Q10 (25→35°C)</div>
              <div className="text-regular-strong text-primary">{arrh.q10At25to35.toFixed(2)}</div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">R²</div>
              <div className="text-regular-strong text-primary">{arrh.rSquared.toFixed(5)}</div>
            </div>
          </div>
        )}

        {tab === "vh" && (
          <label className="flex flex-col gap-0.5 text-secondary">
            <span>Points, one per line: temp (°C), Kd (M)</span>
            <textarea aria-label="van 't Hoff points (temp C, Kd in M)" rows={4} value={vhText} onChange={(e) => setVhText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "vh" && "error" in vh && (
          <div role="alert" className="rounded bg-control p-2 text-support-red">{vh.error}</div>
        )}
        {tab === "vh" && !("error" in vh) && (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">ΔH°</div>
              <div data-testid="bt-dh" className="text-regular-strong text-primary">
                {vh.deltaHKjPerMol.toFixed(2)} kJ/mol
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">ΔS°</div>
              <div className="text-regular-strong text-primary">
                {vh.deltaSJPerMolK.toFixed(2)} J/(mol·K)
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Driver</div>
              <div className="text-regular-strong text-primary">{vh.driver}</div>
            </div>
          </div>
        )}

        {tab === "ghk" && (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>[K⁺] in (mM)</span>
                <input value={kIn} onChange={(e) => setKIn(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>[K⁺] out (mM)</span>
                <input value={kOut} onChange={(e) => setKOut(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              {(
                [
                  ["[Na⁺] in (mM)", naIn, setNaIn],
                  ["[Na⁺] out (mM)", naOut, setNaOut],
                  ["[Cl⁻] in (mM)", clIn, setClIn],
                  ["[Cl⁻] out (mM)", clOut, setClOut],
                  ["Temperature (°C)", tempC, setTempC],
                  ["P_K (relative)", pK, setPK],
                  ["P_Na (relative)", pNa, setPNa],
                  ["P_Cl (relative)", pCl, setPCl],
                ] as const
              ).map(([label, value, setter]) => (
                <label key={label} className="flex flex-col gap-0.5 text-secondary">
                  <span>{label}</span>
                  <input value={value} onChange={(e) => setter(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
                </label>
              ))}
            </div>
            {"error" in ghk ? (
              <div role="alert" className="rounded bg-control p-2 text-support-red">{ghk.error}</div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">GHK Vm</div>
                  <div data-testid="bt-vm" className="text-regular-strong text-primary">
                    {ghk.ghkVmMv.toFixed(1)} mV
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">E_K⁺</div>
                  <div className="text-regular-strong text-primary">{ghk.eKMv.toFixed(1)} mV</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">E_Na⁺</div>
                  <div className="text-regular-strong text-primary">{ghk.eNaMv.toFixed(1)} mV</div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
