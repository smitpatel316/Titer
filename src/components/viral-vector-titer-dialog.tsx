// Viral Vector Titer Dialog (Roadmap D4-41).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeAavQpcrTiter,
  computeInVivoDose,
  computeLentivirusFacsTiter,
  parseStrictFinite,
} from "../lib/viral-vector-titer";

export function ViralVectorTiterDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"aav" | "lenti" | "dose">("aav");
  const [copiesText, setCopiesText] = useState("1e6");
  const [tplVolText, setTplVolText] = useState("5");
  const [aavDilText, setAavDilText] = useState("1000");
  const [genomeType, setGenomeType] = useState<"ssAAV" | "scAAV">("ssAAV");

  const [cellsText, setCellsText] = useState("1e5");
  const [pctPosText, setPctPosText] = useState("10");
  const [virusVolText, setVirusVolText] = useState("10");
  const [lentiDilText, setLentiDilText] = useState("10");

  const [targetVgText, setTargetVgText] = useState("1e13");
  const [weightGText, setWeightGText] = useState("25");
  const [stockVgText, setStockVgText] = useState("1e13");
  const [animalsText, setAnimalsText] = useState("6");

  const aavRes = useMemo(() => {
    const copiesPerReaction = parseStrictFinite(copiesText);
    const templateVolUl = parseStrictFinite(tplVolText);
    const dilutionFactor = parseStrictFinite(aavDilText);
    if (copiesPerReaction === null || templateVolUl === null || dilutionFactor === null) {
      return { ok: false as const, error: "Copies, template volume, and dilution are required." };
    }
    return computeAavQpcrTiter({ copiesPerReaction, templateVolUl, dilutionFactor, genomeType });
  }, [copiesText, tplVolText, aavDilText, genomeType]);

  const lentiRes = useMemo(() => {
    const cellsSeeded = parseStrictFinite(cellsText);
    const percentPositive = parseStrictFinite(pctPosText);
    const virusVolUl = parseStrictFinite(virusVolText);
    const dilutionFactor = parseStrictFinite(lentiDilText);
    if (
      cellsSeeded === null ||
      percentPositive === null ||
      virusVolUl === null ||
      dilutionFactor === null
    ) {
      return { ok: false as const, error: "All lentivirus FACS inputs are required." };
    }
    return computeLentivirusFacsTiter({ cellsSeeded, percentPositive, virusVolUl, dilutionFactor });
  }, [cellsText, pctPosText, virusVolText, lentiDilText]);

  const doseRes = useMemo(() => {
    const targetVgPerKg = parseStrictFinite(targetVgText);
    const animalWeightG = parseStrictFinite(weightGText);
    const stockVgPerMl = parseStrictFinite(stockVgText);
    const animals = parseStrictFinite(animalsText);
    if (
      targetVgPerKg === null ||
      animalWeightG === null ||
      stockVgPerMl === null ||
      animals === null
    ) {
      return { ok: false as const, error: "All in vivo dosing inputs are required." };
    }
    return computeInVivoDose({ targetVgPerKg, animalWeightG, stockVgPerMl, animals });
  }, [targetVgText, weightGText, stockVgText, animalsText]);

  const activeResult = tab === "aav" ? aavRes : tab === "lenti" ? lentiRes : doseRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Viral Vector Titer & Dosing Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="vv-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Viral vector calculators">
          {(
            [
              ["aav", "AAV qPCR"],
              ["lenti", "Lentivirus FACS"],
              ["dose", "In Vivo Dose"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`vv-tab-${id}`}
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

        {tab === "aav" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Copies / rxn</span>
              <input
                data-testid="vv-copies-input"
                value={copiesText}
                onChange={(e) => setCopiesText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Template (µL)</span>
              <input
                data-testid="vv-tpl-input"
                value={tplVolText}
                onChange={(e) => setTplVolText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Dilution Factor</span>
              <input
                data-testid="vv-dil-input"
                value={aavDilText}
                onChange={(e) => setAavDilText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Genome Type</span>
              <select
                data-testid="vv-genome-select"
                value={genomeType}
                onChange={(e) => setGenomeType(e.target.value as "ssAAV" | "scAAV")}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              >
                <option value="ssAAV">ssAAV (2× vs dsDNA)</option>
                <option value="scAAV">scAAV (1× vs dsDNA)</option>
              </select>
            </label>
          </div>
        )}

        {tab === "lenti" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Cells Seeded</span>
              <input
                data-testid="vv-cells-input"
                value={cellsText}
                onChange={(e) => setCellsText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>% Positive</span>
              <input
                data-testid="vv-pct-input"
                value={pctPosText}
                onChange={(e) => setPctPosText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Virus Vol (µL)</span>
              <input
                data-testid="vv-vol-input"
                value={virusVolText}
                onChange={(e) => setVirusVolText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Dilution Factor</span>
              <input
                data-testid="vv-lenti-dil-input"
                value={lentiDilText}
                onChange={(e) => setLentiDilText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "dose" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target (vg/kg)</span>
              <input
                data-testid="vv-target-vg"
                value={targetVgText}
                onChange={(e) => setTargetVgText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Weight (g)</span>
              <input
                data-testid="vv-weight-g"
                value={weightGText}
                onChange={(e) => setWeightGText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Stock (vg/mL)</span>
              <input
                data-testid="vv-stock-vg"
                value={stockVgText}
                onChange={(e) => setStockVgText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Animals</span>
              <input
                data-testid="vv-animals"
                value={animalsText}
                onChange={(e) => setAnimalsText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="vv-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : tab === "aav" && aavRes.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">AAV Titer</div>
              <div data-testid="vv-aav-titer" className="text-regular-strong text-primary">
                {aavRes.vgPerMl.toExponential(2)} vg/mL
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">log₁₀(vg/mL)</div>
              <div className="text-regular-strong text-primary">
                {aavRes.log10VgPerMl.toFixed(2)}
              </div>
            </div>
          </div>
        ) : tab === "lenti" && lentiRes.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Poisson TU/mL</div>
              <div data-testid="vv-lenti-poisson" className="text-regular-strong text-primary">
                {lentiRes.tuMlPoisson.toExponential(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Linear TU/mL</div>
              <div className="text-regular-strong text-primary">
                {lentiRes.tuMlLinear.toExponential(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Poisson MOI</div>
              <div className="text-regular-strong text-primary">
                {lentiRes.moi.toFixed(3)} {lentiRes.highMoiWarning ? "(>20%!)" : ""}
              </div>
            </div>
          </div>
        ) : tab === "dose" && doseRes.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Volume / Animal</div>
              <div data-testid="vv-dose-vol" className="text-regular-strong text-primary">
                {doseRes.volPerAnimalUl.toFixed(1)} µL
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Total Stock Volume</div>
              <div className="text-regular-strong text-primary">
                {doseRes.totalVolUl.toFixed(1)} µL
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
