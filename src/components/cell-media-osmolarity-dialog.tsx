// Cell Culture Osmolarity, 2x Cryo Media & Incubator Gas Dialog (Roadmap D4-23).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCryoMediaMix,
  computeIncubatorGas,
  computeSolutionOsmolarity,
} from "../lib/cell-media-osmolarity";

const DEFAULT_SOLUTES = [
  { name: "NaCl", molarityM: 0.14, dissociationI: 2 },
  { name: "KCl", molarityM: 0.005, dissociationI: 2 },
  { name: "Glucose", molarityM: 0.01, dissociationI: 1 },
];

export function CellMediaOsmolarityDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"osm" | "cryo" | "gas">("osm");
  const [vials, setVials] = useState("10");
  const [volPerVial, setVolPerVial] = useState("1.0");
  const [dmsoPct, setDmsoPct] = useState("10");
  const [serumPct, setSerumPct] = useState("20");

  const [atm, setAtm] = useState("760");
  const [co2, setCo2] = useState("5");
  const [o2, setO2] = useState("20.95");

  const osm = useMemo(() => computeSolutionOsmolarity(DEFAULT_SOLUTES), []);
  const cryo = useMemo(
    () =>
      computeCryoMediaMix({
        vialCount: Number(vials),
        volumePerVialMl: Number(volPerVial),
        overagePct: 0,
        finalDmsoPct: Number(dmsoPct),
        finalSerumPct: Number(serumPct),
        prepareAs2x: true,
      }),
    [vials, volPerVial, dmsoPct, serumPct],
  );
  const gas = useMemo(
    () =>
      computeIncubatorGas({
        atmPressureMmHg: Number(atm),
        tempC: 37,
        co2Pct: Number(co2),
        o2Pct: Number(o2),
      }),
    [atm, co2, o2],
  );

  const activeTable =
    tab === "osm" && !("error" in osm)
      ? osm.table
      : tab === "cryo" && !("error" in cryo)
        ? cryo.table
        : tab === "gas" && !("error" in gas)
          ? gas.table
          : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Cell Culture Osmolarity, Cryo Media & Incubator Gas"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="cm-create-table"
            onClick={() => onCreateTable(activeTable)}
          >
            Create Media Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Cell media calculator">
          {(
            [
              ["osm", "Osmolarity"],
              ["cryo", "2× Cryo Media"],
              ["gas", "Incubator Gas"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`cm-tab-${id}`}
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

        {tab === "osm" && !("error" in osm) && (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Total Osmolarity</div>
              <div data-testid="cm-osm" className="text-regular-strong text-primary">
                {osm.totalMosmPerL.toFixed(1)} mOsm/L
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Tonicity</div>
              <div className="text-regular-strong text-primary">{osm.tonicity}</div>
            </div>
          </div>
        )}

        {tab === "cryo" && (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Vials</span>
                <input value={vials} onChange={(e) => setVials(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>mL / vial</span>
                <input value={volPerVial} onChange={(e) => setVolPerVial(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Final DMSO %</span>
                <input value={dmsoPct} onChange={(e) => setDmsoPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Final FBS %</span>
                <input value={serumPct} onChange={(e) => setSerumPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
            </div>
            {"error" in cryo ? (
              <div role="alert" className="rounded bg-control p-2 text-support-red">{cryo.error}</div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">DMSO (2× mix)</div>
                  <div data-testid="cm-dmso" className="text-regular-strong text-primary">
                    {cryo.dmsoMl.toFixed(2)} mL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Serum (FBS)</div>
                  <div className="text-regular-strong text-primary">{cryo.serumMl.toFixed(2)} mL</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Base Media</div>
                  <div className="text-regular-strong text-primary">{cryo.baseMediaMl.toFixed(2)} mL</div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "gas" && (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Pressure (mmHg)</span>
                <input value={atm} onChange={(e) => setAtm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>CO2 %</span>
                <input value={co2} onChange={(e) => setCo2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>O2 %</span>
                <input value={o2} onChange={(e) => setO2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
            </div>
            {"error" in gas ? (
              <div role="alert" className="rounded bg-control p-2 text-support-red">{gas.error}</div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">pCO2</div>
                  <div data-testid="cm-pco2" className="text-regular-strong text-primary">
                    {gas.pCo2MmHg.toFixed(1)} mmHg
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">pO2</div>
                  <div className="text-regular-strong text-primary">{gas.pO2MmHg.toFixed(1)} mmHg</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">pH2O (37°C)</div>
                  <div className="text-regular-strong text-primary">{gas.pH2OMmHg.toFixed(2)} mmHg</div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
