// DLS & Zeta Potential Calculator Dialog (Roadmap D4-52).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeDlsPdi,
  computeStokesEinstein,
  computeZetaPotential,
  parseStrictFinite,
} from "../lib/dls-zeta-calc";

export function DlsZetaDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"stokes" | "pdi" | "zeta">("stokes");
  const [diffText, setDiffText] = useState("4.9");
  const [tempText, setTempText] = useState("25");
  const [viscText, setViscText] = useState("0.89");

  const [zAvgText, setZAvgText] = useState("100");
  const [sdText, setSdText] = useState("25");

  const [mobText, setMobText] = useState("-2.35");
  const [model, setModel] = useState<"smoluchowski" | "huckel">("smoluchowski");

  const stokesRes = useMemo(() => {
    const diffusionUm2Sec = parseStrictFinite(diffText);
    const tempC = parseStrictFinite(tempText);
    const viscosityCp = parseStrictFinite(viscText);
    if (diffusionUm2Sec === null || tempC === null || viscosityCp === null) {
      return { ok: false as const, error: "All Stokes–Einstein inputs are required." };
    }
    return computeStokesEinstein({ diffusionUm2Sec, tempC, viscosityCp });
  }, [diffText, tempText, viscText]);

  const pdiRes = useMemo(() => {
    const zAvgNm = parseStrictFinite(zAvgText);
    const peakSdNm = parseStrictFinite(sdText);
    if (zAvgNm === null || peakSdNm === null) {
      return { ok: false as const, error: "Z-average and peak SD are required." };
    }
    return computeDlsPdi({ zAvgNm, peakSdNm });
  }, [zAvgText, sdText]);

  const zetaRes = useMemo(() => {
    const mobilityUmCmVs = parseStrictFinite(mobText);
    const viscosityCp = parseStrictFinite(viscText);
    if (mobilityUmCmVs === null || viscosityCp === null) {
      return { ok: false as const, error: "Electrophoretic mobility and viscosity are required." };
    }
    return computeZetaPotential({ mobilityUmCmVs, viscosityCp, model });
  }, [mobText, viscText, model]);

  const activeResult = tab === "stokes" ? stokesRes : tab === "pdi" ? pdiRes : zetaRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="DLS Particle Size & Zeta Potential Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="dls-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="DLS and Zeta calculators">
          {(
            [
              ["stokes", "Stokes–Einstein"],
              ["pdi", "PDI / Quality"],
              ["zeta", "Zeta Potential"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`dls-tab-${id}`}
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

        {tab === "stokes" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>D (µm²/s)</span>
              <input
                data-testid="dls-diff"
                value={diffText}
                onChange={(e) => setDiffText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Temp (°C)</span>
              <input
                value={tempText}
                onChange={(e) => setTempText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Viscosity (cP)</span>
              <input
                value={viscText}
                onChange={(e) => setViscText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "pdi" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Z-Average (nm)</span>
              <input
                value={zAvgText}
                onChange={(e) => setZAvgText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Peak SD (nm)</span>
              <input
                value={sdText}
                onChange={(e) => setSdText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "zeta" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Mobility (µm·cm/V·s)</span>
              <input
                value={mobText}
                onChange={(e) => setMobText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Viscosity (cP)</span>
              <input
                value={viscText}
                onChange={(e) => setViscText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Henry Model</span>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value as "smoluchowski" | "huckel")}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              >
                <option value="smoluchowski">Smoluchowski (1.5)</option>
                <option value="huckel">Hückel (1.0)</option>
              </select>
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="dls-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : tab === "stokes" && stokesRes.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Hydrodynamic Diameter</div>
              <div data-testid="dls-dh" className="text-regular-strong text-primary">
                {stokesRes.dhNm.toFixed(1)} nm
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Hydrodynamic Radius</div>
              <div className="text-regular-strong text-primary">
                {stokesRes.rhNm.toFixed(1)} nm
              </div>
            </div>
          </div>
        ) : tab === "pdi" && pdiRes.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">PDI</div>
              <div data-testid="dls-pdi" className="text-regular-strong text-primary">
                {pdiRes.pdi.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Quality Grade</div>
              <div data-testid="dls-grade" className="text-regular-strong text-primary">
                {pdiRes.grade}
              </div>
            </div>
          </div>
        ) : tab === "zeta" && zetaRes.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Zeta Potential (ζ)</div>
              <div data-testid="dls-zeta" className="text-regular-strong text-primary">
                {zetaRes.zetaMv.toFixed(2)} mV
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Stability</div>
              <div className="text-regular-strong text-primary">
                {zetaRes.stability}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
