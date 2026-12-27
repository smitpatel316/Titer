// Microfluidics & Rheology Calculator Dialog (Roadmap D4-37).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeChannelShear,
  computePecletMixing,
  computeReynoldsFlow,
  parseStrictFinite,
} from "../lib/microfluidics-rheology-calc";

export function MicrofluidicsRheologyDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"shear" | "reynolds" | "peclet">("shear");
  const [widthText, setWidthText] = useState("1000");
  const [heightText, setHeightText] = useState("100");
  const [flowText, setFlowText] = useState("60");
  const [viscText, setViscText] = useState("1");
  const [densityText, setDensityText] = useState("1000");
  const [diffText, setDiffText] = useState("500");

  const width = parseStrictFinite(widthText);
  const height = parseStrictFinite(heightText);
  const flow = parseStrictFinite(flowText);
  const visc = parseStrictFinite(viscText);
  const density = parseStrictFinite(densityText);
  const diff = parseStrictFinite(diffText);

  const shearOut = useMemo(() => {
    if (width === null || height === null || flow === null || visc === null) {
      return { ok: false as const, error: "Width, height, flow rate, and viscosity are required." };
    }
    return computeChannelShear({
      widthUm: width,
      heightUm: height,
      flowRateUlMin: flow,
      viscosityCp: visc,
    });
  }, [width, height, flow, visc]);

  const reynoldsOut = useMemo(() => {
    if (
      width === null ||
      height === null ||
      flow === null ||
      visc === null ||
      density === null
    ) {
      return {
        ok: false as const,
        error: "Width, height, flow rate, viscosity, and density are required.",
      };
    }
    return computeReynoldsFlow({
      widthUm: width,
      heightUm: height,
      flowRateUlMin: flow,
      viscosityCp: visc,
      densityKgM3: density,
    });
  }, [width, height, flow, visc, density]);

  const pecletOut = useMemo(() => {
    if (width === null || height === null || flow === null || diff === null) {
      return {
        ok: false as const,
        error: "Width, height, flow rate, and diffusivity are required.",
      };
    }
    return computePecletMixing({
      widthUm: width,
      heightUm: height,
      flowRateUlMin: flow,
      diffusivityUm2Sec: diff,
    });
  }, [width, height, flow, diff]);

  const activeResult = tab === "shear" ? shearOut : tab === "reynolds" ? reynoldsOut : pecletOut;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Microfluidics & Rheology Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="mf-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Microfluidics calculators">
          {(
            [
              ["shear", "Wall Shear"],
              ["reynolds", "Reynolds / Entry"],
              ["peclet", "Péclet / Mixing"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`mf-tab-${id}`}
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

        <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1 text-secondary">
            <span>Width (µm)</span>
            <input
              data-testid="mf-width-input"
              value={widthText}
              onChange={(e) => setWidthText(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
          <label className="flex flex-col gap-1 text-secondary">
            <span>Height (µm)</span>
            <input
              data-testid="mf-height-input"
              value={heightText}
              onChange={(e) => setHeightText(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
          <label className="flex flex-col gap-1 text-secondary">
            <span>Flow Rate (µL/min)</span>
            <input
              data-testid="mf-flow-input"
              value={flowText}
              onChange={(e) => setFlowText(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
          {(tab === "shear" || tab === "reynolds") && (
            <label className="flex flex-col gap-1 text-secondary">
              <span>Viscosity (cP)</span>
              <input
                data-testid="mf-visc-input"
                value={viscText}
                onChange={(e) => setViscText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          )}
          {tab === "reynolds" && (
            <label className="flex flex-col gap-1 text-secondary">
              <span>Density (kg/m³)</span>
              <input
                data-testid="mf-density-input"
                value={densityText}
                onChange={(e) => setDensityText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          )}
          {tab === "peclet" && (
            <label className="flex flex-col gap-1 text-secondary">
              <span>Diffusivity (µm²/s)</span>
              <input
                data-testid="mf-diff-input"
                value={diffText}
                onChange={(e) => setDiffText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          )}
        </div>

        {!activeResult.ok ? (
          <div role="alert" data-testid="mf-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : tab === "shear" && shearOut.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Wall Shear Stress</div>
              <div data-testid="mf-tau-dyn" className="text-regular-strong text-primary">
                {shearOut.tauDynCm2.toFixed(2)} dyn/cm²
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Wall Shear Stress (SI)</div>
              <div data-testid="mf-tau-pa" className="text-regular-strong text-primary">
                {shearOut.tauPa.toFixed(3)} Pa
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Shear Rate</div>
              <div className="text-regular-strong text-primary">
                {shearOut.shearRatePerSec.toFixed(1)} s⁻¹
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Mean Velocity</div>
              <div className="text-regular-strong text-primary">
                {shearOut.velMmSec.toFixed(2)} mm/s
              </div>
            </div>
          </div>
        ) : tab === "reynolds" && reynoldsOut.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Reynolds Number</div>
              <div data-testid="mf-reynolds" className="text-regular-strong text-primary">
                {reynoldsOut.reynolds.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Flow Regime</div>
              <div data-testid="mf-regime" className="text-regular-strong text-primary">
                {reynoldsOut.regime}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Hydraulic Diameter</div>
              <div className="text-regular-strong text-primary">
                {reynoldsOut.dhUm.toFixed(1)} µm
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Entry Length</div>
              <div className="text-regular-strong text-primary">
                {reynoldsOut.entryLengthMm.toFixed(4)} mm
              </div>
            </div>
          </div>
        ) : tab === "peclet" && pecletOut.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Péclet Number</div>
              <div data-testid="mf-peclet" className="text-regular-strong text-primary">
                {pecletOut.peclet.toFixed(1)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Mixing Length</div>
              <div data-testid="mf-lmix" className="text-regular-strong text-primary">
                {pecletOut.mixingLengthMm.toFixed(2)} mm
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Diffusion Time</div>
              <div className="text-regular-strong text-primary">
                {pecletOut.diffTimeSec.toFixed(1)} s
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Mean Velocity</div>
              <div className="text-regular-strong text-primary">
                {pecletOut.velMmSec.toFixed(2)} mm/s
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
