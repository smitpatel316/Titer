// PFGE Switch Time, Agarose Plug & Field Gradient Dialog (Roadmap D4-238).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computePfgeAgarosePlugCells,
  computePfgeFieldGradient,
  computePfgeSwitchTime,
  parseStrictFinite,
} from "../lib/pulse-field-gel-pfge-calc";

type Tab = "pfge-switch-time" | "pfge-agarose-plug-cells" | "pfge-field-gradient";

export function PulseFieldGelPfgeDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("pfge-switch-time");
  const [minKb, setMinKb] = useState("40");
  const [maxKb, setMaxKb] = useState("600");
  const [stock, setStock] = useState("1e9");
  const [grad, setGrad] = useState("6");

  const swRes = useMemo(() => {
    const lo = parseStrictFinite(minKb);
    const hi = parseStrictFinite(maxKb);
    return lo === null || hi === null
      ? { ok: false as const, error: "Size limits must be finite." }
      : computePfgeSwitchTime({ minSizeKb: lo, maxSizeKb: hi });
  }, [minKb, maxKb]);

  const plugRes = useMemo(() => {
    const s = parseStrictFinite(stock);
    return s === null
      ? { ok: false as const, error: "Cell stock concentration must be finite." }
      : computePfgeAgarosePlugCells({ stockConcCellsMl: s });
  }, [stock]);

  const fldRes = useMemo(() => {
    const g = parseStrictFinite(grad);
    return g === null
      ? { ok: false as const, error: "Gradient must be finite." }
      : computePfgeFieldGradient({ targetGradientVCm: g });
  }, [grad]);

  const active = tab === "pfge-switch-time" ? swRes : tab === "pfge-agarose-plug-cells" ? plugRes : fldRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Pulsed-Field Gel Electrophoresis (PFGE)"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="pfge-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="PFGE modes">
          {(
            [
              ["pfge-switch-time", "Switch Ramp"],
              ["pfge-agarose-plug-cells", "Agarose Plug"],
              ["pfge-field-gradient", "Field Gradient"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`pfge-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "pfge-switch-time" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Min Size (kb)</span>
              <input data-testid="pfge-min" value={minKb} onChange={(e) => setMinKb(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Max Size (kb)</span>
              <input value={maxKb} onChange={(e) => setMaxKb(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "pfge-agarose-plug-cells" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Cell Stock (cells/mL)</span>
            <input value={stock} onChange={(e) => setStock(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "pfge-field-gradient" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Target Gradient (V/cm, 30 cm gap)</span>
            <input value={grad} onChange={(e) => setGrad(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="pfge-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pfge-output">
            {tab === "pfge-switch-time" && swRes.ok && <span>Ramp={swRes.initialSwitchSec.toFixed(1)}–{swRes.finalSwitchSec.toFixed(1)} s</span>}
            {tab === "pfge-agarose-plug-cells" && plugRes.ok && <span>Plug={plugRes.cellSuspUl.toFixed(0)}+{plugRes.agaroseUl.toFixed(0)} µL</span>}
            {tab === "pfge-field-gradient" && fldRes.ok && <span>V={fldRes.voltageV.toFixed(0)} V</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
