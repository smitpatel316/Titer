// Flow Cytometry Antibody Cocktail, FMO Matrix & Comp-Beads Dialog (Roadmap D4-216).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeAntibodyCocktailMix,
  computeBeadEventsAcquisition,
  computeFmoTubeMatrix,
  parseStrictFinite,
} from "../lib/flow-comp-beads-fmo-calc";

type Tab = "antibody-cocktail-mix" | "fmo-tube-matrix" | "bead-events-acquisition";

export function FlowCompBeadsFmoDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("antibody-cocktail-mix");
  const [samples, setSamples] = useState("10");
  const [ulPerTest, setUlPerTest] = useState("5");
  const [nColors, setNColors] = useState("8");
  const [posPct, setPosPct] = useState("50");

  const mixRes = useMemo(() => {
    const s = parseStrictFinite(samples);
    const u = parseStrictFinite(ulPerTest);
    return s === null || u === null
      ? { ok: false as const, error: "Samples and µL/test must be finite." }
      : computeAntibodyCocktailMix({ samples: s, ulPerTest: u });
  }, [samples, ulPerTest]);

  const fmoRes = useMemo(() => {
    const c = parseStrictFinite(nColors);
    return c === null
      ? { ok: false as const, error: "Color count must be a finite integer." }
      : computeFmoTubeMatrix({ nColors: c });
  }, [nColors]);

  const beadRes = useMemo(() => {
    const p = parseStrictFinite(posPct);
    return p === null
      ? { ok: false as const, error: "Positive fraction must be finite." }
      : computeBeadEventsAcquisition({ positiveFractionPct: p });
  }, [posPct]);

  const active = tab === "antibody-cocktail-mix" ? mixRes : tab === "fmo-tube-matrix" ? fmoRes : beadRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Flow Cocktail, FMO & Comp-Beads"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="fmo-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Flow control calculators">
          {(
            [
              ["antibody-cocktail-mix", "Cocktail Mix"],
              ["fmo-tube-matrix", "FMO Matrix"],
              ["bead-events-acquisition", "Bead Events"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`fmo-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "antibody-cocktail-mix" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Samples</span>
              <input data-testid="fmo-samples" value={samples} onChange={(e) => setSamples(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Ab µL/test</span>
              <input value={ulPerTest} onChange={(e) => setUlPerTest(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "fmo-tube-matrix" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Panel Colors</span>
            <input value={nColors} onChange={(e) => setNColors(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "bead-events-acquisition" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Positive Bead Fraction (%)</span>
            <input value={posPct} onChange={(e) => setPosPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="fmo-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="fmo-output">
            {tab === "antibody-cocktail-mix" && mixRes.ok && <span>Ab={mixRes.antibodyVolUl.toFixed(1)} µL · Mix={mixRes.totalMixVolUl.toFixed(0)} µL</span>}
            {tab === "fmo-tube-matrix" && fmoRes.ok && <span>Tubes={fmoRes.totalControls}</span>}
            {tab === "bead-events-acquisition" && beadRes.ok && <span>Events={beadRes.totalEventsNeeded}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
