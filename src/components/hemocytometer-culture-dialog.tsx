// Hemocytometer Counting, Passage Split & Cryopreservation Dialog (Roadmap D4-28).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCryoVials,
  computeHemocytometer,
  computePassageSplit,
  parseCountList,
  parseStrictFinite,
} from "../lib/hemocytometer-culture";

export function HemocytometerCultureDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"count" | "split" | "cryo">("count");

  // Tab 1: Hemocytometer
  const [liveText, setLiveText] = useState("48, 52, 50, 50");
  const [deadText, setDeadText] = useState("2, 3, 2, 3");
  const [dfText, setDfText] = useState("2");
  const [volText, setVolText] = useState("10");

  // Tab 2: Passage split
  const [stockConc, setStockConc] = useState("1000000");
  const [targetDens, setTargetDens] = useState("10000");
  const [area, setArea] = useState("75");
  const [vessels, setVessels] = useState("3");
  const [mediaVol, setMediaVol] = useState("15");
  const [margin, setMargin] = useState("10");

  // Tab 3: Cryopreservation
  const [totalLive, setTotalLive] = useState("10000000");
  const [cellsVial, setCellsVial] = useState("2000000");
  const [volVial, setVolVial] = useState("1.0");
  const [dmsoPct, setDmsoPct] = useState("10");

  const countOut = useMemo(() => {
    const live = parseCountList(liveText);
    const dead = parseCountList(deadText);
    const df = parseStrictFinite(dfText);
    const vol = parseStrictFinite(volText);
    if (!live || !dead || df === null || vol === null) {
      return { ok: false as const, error: "Enter valid non-negative integer counts, dilution factor, and volume." };
    }
    return computeHemocytometer({ liveCounts: live, deadCounts: dead, dilutionFactor: df, totalVolumeMl: vol });
  }, [liveText, deadText, dfText, volText]);

  const splitOut = useMemo(() => {
    const vals = [
      parseStrictFinite(stockConc),
      parseStrictFinite(targetDens),
      parseStrictFinite(area),
      parseStrictFinite(vessels),
      parseStrictFinite(mediaVol),
      parseStrictFinite(margin),
    ];
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All passage split inputs must be valid numbers." };
    }
    return computePassageSplit({
      stockLiveCellsPerMl: vals[0]!,
      targetDensityPerCm2: vals[1]!,
      vesselAreaCm2: vals[2]!,
      vesselCount: vals[3]!,
      mediaPerVesselMl: vals[4]!,
      safetyMarginPct: vals[5]!,
    });
  }, [stockConc, targetDens, area, vessels, mediaVol, margin]);

  const cryoOut = useMemo(() => {
    const vals = [
      parseStrictFinite(totalLive),
      parseStrictFinite(cellsVial),
      parseStrictFinite(volVial),
      parseStrictFinite(dmsoPct),
    ];
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All cryopreservation inputs must be valid numbers." };
    }
    return computeCryoVials({
      totalLiveCells: vals[0]!,
      cellsPerVial: vals[1]!,
      volumePerVialMl: vals[2]!,
      dmsoPct: vals[3]!,
    });
  }, [totalLive, cellsVial, volVial, dmsoPct]);

  const activeResult = tab === "count" ? countOut : tab === "split" ? splitOut : cryoOut;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Hemocytometer Count, Passage Split & Cryopreservation"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="hc-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Cell culture calculator">
          {(
            [
              ["count", "Hemocytometer"],
              ["split", "Passage Split"],
              ["cryo", "Cryopreservation"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`hc-tab-${id}`}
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

        {tab === "count" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="col-span-2 flex flex-col gap-0.5 text-secondary">
                <span>Live counts per square</span>
                <input
                  data-testid="hc-live"
                  value={liveText}
                  onChange={(e) => setLiveText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
              <label className="col-span-2 flex flex-col gap-0.5 text-secondary">
                <span>Dead counts per square</span>
                <input
                  data-testid="hc-dead"
                  value={deadText}
                  onChange={(e) => setDeadText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Dilution Factor</span>
                <input
                  data-testid="hc-df"
                  value={dfText}
                  onChange={(e) => setDfText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Suspension Vol (mL)</span>
                <input
                  value={volText}
                  onChange={(e) => setVolText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
            </div>
            {!countOut.ok ? (
              <div role="alert" data-testid="hc-error" className="rounded bg-control p-2 text-support-red">
                {countOut.error}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Live cells/mL</div>
                  <div data-testid="hc-live-conc" className="text-regular-strong text-primary">
                    {countOut.liveCellsPerMl.toExponential(2)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Viability</div>
                  <div data-testid="hc-viability" className="text-regular-strong text-primary">
                    {countOut.viabilityPct.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Total Live Cells</div>
                  <div className="text-regular-strong text-primary">
                    {countOut.totalLiveCells.toExponential(2)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Square CV</div>
                  <div className="text-regular-strong text-primary">
                    {countOut.squareCvPct.toFixed(1)}%
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "split" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Stock (cells/mL)</span>
                <input
                  value={stockConc}
                  onChange={(e) => setStockConc(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Density (cells/cm²)</span>
                <input
                  value={targetDens}
                  onChange={(e) => setTargetDens(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Vessel Area (cm²)</span>
                <input
                  data-testid="hc-area"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Vessel Count</span>
                <input
                  value={vessels}
                  onChange={(e) => setVessels(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Media / Vessel (mL)</span>
                <input
                  value={mediaVol}
                  onChange={(e) => setMediaVol(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Safety Margin (%)</span>
                <input
                  value={margin}
                  onChange={(e) => setMargin(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
            </div>
            {!splitOut.ok ? (
              <div role="alert" data-testid="hc-error" className="rounded bg-control p-2 text-support-red">
                {splitOut.error}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Stock / Vessel</div>
                  <div data-testid="hc-stock-vessel" className="text-regular-strong text-primary">
                    {splitOut.stockVolPerVesselMl.toFixed(2)} mL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Media / Vessel</div>
                  <div className="text-regular-strong text-primary">
                    {splitOut.diluentPerVesselMl.toFixed(2)} mL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Master Stock</div>
                  <div className="text-regular-strong text-primary">
                    {splitOut.masterStockMl.toFixed(2)} mL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Master Media</div>
                  <div className="text-regular-strong text-primary">
                    {splitOut.masterMediaMl.toFixed(2)} mL
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "cryo" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Total Live Cells</span>
                <input
                  value={totalLive}
                  onChange={(e) => setTotalLive(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Cells / Vial</span>
                <input
                  data-testid="hc-cells-vial"
                  value={cellsVial}
                  onChange={(e) => setCellsVial(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Vol / Vial (mL)</span>
                <input
                  value={volVial}
                  onChange={(e) => setVolVial(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>DMSO (%)</span>
                <input
                  value={dmsoPct}
                  onChange={(e) => setDmsoPct(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
            </div>
            {!cryoOut.ok ? (
              <div role="alert" data-testid="hc-error" className="rounded bg-control p-2 text-support-red">
                {cryoOut.error}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Cryovials</div>
                  <div data-testid="hc-vials" className="text-regular-strong text-primary">
                    {cryoOut.numVials} vials
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">DMSO</div>
                  <div className="text-regular-strong text-primary">
                    {cryoOut.dmsoVolMl.toFixed(2)} mL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Base Media</div>
                  <div className="text-regular-strong text-primary">
                    {cryoOut.baseMediaVolMl.toFixed(2)} mL
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
