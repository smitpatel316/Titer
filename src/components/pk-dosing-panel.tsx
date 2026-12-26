// 1-Compartment PK Dosing & Steady-State Simulator Panel (Roadmap S2-29).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  simulatePkDosing,
  type PkDosingResult,
  type PkRoute,
} from "../stats/xy/pk-dosing-sim";

export function PkDosingPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData, result: PkDosingResult) => void;
}) {
  const [route, setRoute] = useState<PkRoute>("oral");
  const [doseMg, setDoseMg] = useState("100");
  const [bioavailability, setBioavailability] = useState("0.8");
  const [vdL, setVdL] = useState("20");
  const [clLPerHr, setClLPerHr] = useState("2");
  const [kaPerHr, setKaPerHr] = useState("1.2");
  const [tauHr, setTauHr] = useState("12");
  const [nDoses, setNDoses] = useState("6");

  const result = useMemo(
    () =>
      simulatePkDosing({
        route,
        doseMg: Number(doseMg),
        bioavailability: Number(bioavailability),
        vdL: Number(vdL),
        clLPerHr: Number(clLPerHr),
        kaPerHr: Number(kaPerHr),
        tauHr: Number(tauHr),
        nDoses: Number(nDoses),
      }),
    [route, doseMg, bioavailability, vdL, clLPerHr, kaPerHr, tauHr, nDoses],
  );

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          1-Compartment PK Dosing &amp; Steady-State Simulator
        </h2>
        <div className="flex gap-1" role="tablist" aria-label="Dosing route">
          {(
            [
              ["oral", "Oral"],
              ["iv-bolus", "IV Bolus"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={route === id}
              data-testid={`pk-route-${id}`}
              onClick={() => setRoute(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                route === id
                  ? "bg-accent text-on-accent"
                  : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Dose (mg)</span>
          <input
            data-testid="pk-dose"
            type="number"
            value={doseMg}
            onChange={(e) => setDoseMg(e.target.value)}
            className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Vd (L)</span>
          <input
            data-testid="pk-vd"
            type="number"
            value={vdL}
            onChange={(e) => setVdL(e.target.value)}
            className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>CL (L/h)</span>
          <input
            data-testid="pk-cl"
            type="number"
            value={clLPerHr}
            onChange={(e) => setClLPerHr(e.target.value)}
            className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Interval τ (h)</span>
          <input
            data-testid="pk-tau"
            type="number"
            value={tauHr}
            onChange={(e) => setTauHr(e.target.value)}
            className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
          />
        </label>
        {route === "oral" && (
          <>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Bioavail (F)</span>
              <input
                data-testid="pk-f"
                type="number"
                step="0.05"
                value={bioavailability}
                onChange={(e) => setBioavailability(e.target.value)}
                className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>ka (1/h)</span>
              <input
                data-testid="pk-ka"
                type="number"
                step="0.1"
                value={kaPerHr}
                onChange={(e) => setKaPerHr(e.target.value)}
                className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
              />
            </label>
          </>
        )}
        <label className="flex flex-col gap-1 text-secondary">
          <span>Doses (n)</span>
          <input
            data-testid="pk-ndoses"
            type="number"
            value={nDoses}
            onChange={(e) => setNDoses(e.target.value)}
            className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
          />
        </label>
      </div>

      {"error" in result ? (
        <p data-testid="pk-error" className="text-support-red">
          {result.error}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">t½ (h)</div>
              <div data-testid="pk-thalf" className="text-regular-strong text-primary">
                {result.halfLifeHr.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Css,avg (mg/L)</div>
              <div data-testid="pk-css-avg" className="text-regular-strong text-primary">
                {result.cssAvgMgL.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Css,max / min</div>
              <div data-testid="pk-css-range" className="text-regular-strong text-primary">
                {result.cssMaxMgL.toFixed(2)} / {result.cssMinMgL.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Accum (R) / LD</div>
              <div data-testid="pk-accum" className="text-regular-strong text-primary">
                {result.accumulationRatio.toFixed(2)}× / {result.loadingDoseMg.toFixed(1)} mg
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-secondary">
            <span data-testid="pk-meta">
              Tmax,ss = {result.tmaxSsHr.toFixed(2)} h · 90% SS ≈ {result.timeTo90PctSsHr.toFixed(1)} h ·{" "}
              {result.profile.length} profile points
            </span>
            {onCreateTable && (
              <Button
                size="small"
                variant="accent"
                data-testid="pk-create-table"
                onClick={() => onCreateTable(result.table, result)}
              >
                Create Profile Table
              </Button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
