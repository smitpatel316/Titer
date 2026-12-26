// Unified Scientific Workbench & Calculators Hub Dialog (Roadmap W19-1).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  WORKBENCH_CATEGORIES,
  searchWorkbenchTools,
  type WorkbenchCategory,
  type WorkbenchToolMeta,
} from "../lib/lab-workbench-registry";
import type { KineticsPoint } from "../stats/xy/enzyme-kinetics-summary";
import { EnzymeKineticsPanel } from "./enzyme-kinetics-panel";
import { ReceptorBindingPanel } from "./receptor-binding-panel";
import { GrowthKineticsPanel } from "./growth-kinetics-panel";
import { BioequivalencePanel } from "./bioequivalence-panel";
import { PassingBablokPanel } from "./passing-bablok-panel";
import { MethodAgreementPanel } from "./method-agreement-panel";
import { RocCutoffPanel } from "./roc-cutoff-panel";
import { DiagnosticAccuracyPanel } from "./diagnostic-accuracy-panel";
import { RiskRatioPanel } from "./risk-ratio-panel";
import { NonInferiorityPanel } from "./noninferiority-panel";
import { PowerSuitePanel } from "./power-suite-panel";
import { SurvivalPowerPanel } from "./survival-power-panel";
import { EffectSizePanel } from "./effect-size-panel";
import { BootstrapCiPanel } from "./bootstrap-ci-panel";
import { OutlierSuitePanel } from "./outlier-suite-panel";
import { BufferCalculatorDialog } from "./buffer-calculator-dialog";
import { ProteinAssayDialog } from "./protein-assay-dialog";
import { ManuscriptStatsDialog } from "./manuscript-stats-dialog";
import { OligoPcrDialog } from "./oligo-pcr-dialog";
import { CellSeedingDialog } from "./cell-seeding-dialog";
import { SerialDilutionDialog } from "./serial-dilution-dialog";
import { BioUnitConverterDialog } from "./bio-unit-converter-dialog";
import { PairedProportionsPanel } from "./paired-proportions-panel";
import { AssumptionDiagnosticsPanel } from "./assumption-diagnostics-panel";
import { PkDosingPanel } from "./pk-dosing-panel";
import { CloningCalculatorDialog } from "./cloning-calculator-dialog";
import { NonparamRankPanel } from "./nonparam-rank-panel";
import { CalibrationLodPanel } from "./calibration-lod-panel";
import { ReliabilitySuitePanel } from "./reliability-suite-panel";
import { BenchBiophysicsDialog } from "./bench-biophysics-dialog";

const SAMPLE_KINETICS: readonly KineticsPoint[] = [
  { substrate: 1, velocity: 16.7 },
  { substrate: 2, velocity: 28.6 },
  { substrate: 5, velocity: 50.0 },
  { substrate: 10, velocity: 66.7 },
  { substrate: 25, velocity: 83.3 },
  { substrate: 50, velocity: 90.9 },
];

export function LabWorkbenchDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<WorkbenchCategory | "All">("All");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [openDialogId, setOpenDialogId] = useState<string | null>(null);

  const filtered = useMemo(
    () => searchWorkbenchTools(query, category),
    [query, category],
  );
  const activeTool = useMemo(
    () => filtered.find((t) => t.id === selectedId) ?? null,
    [filtered, selectedId],
  );

  const openTool = (tool: WorkbenchToolMeta) => {
    if (tool.kind === "dialog") {
      setOpenDialogId(tool.id);
    } else {
      setSelectedId(tool.id);
    }
  };

  const renderInlinePanel = (id: string) => {
    switch (id) {
      case "enzyme-kinetics":
        return <EnzymeKineticsPanel points={SAMPLE_KINETICS} />;
      case "receptor-binding":
        return <ReceptorBindingPanel />;
      case "growth-kinetics":
        return <GrowthKineticsPanel />;
      case "bioequivalence":
        return <BioequivalencePanel />;
      case "passing-bablok":
        return <PassingBablokPanel />;
      case "method-agreement":
        return <MethodAgreementPanel />;
      case "roc-cutoff":
        return <RocCutoffPanel />;
      case "diagnostic-accuracy":
        return <DiagnosticAccuracyPanel />;
      case "risk-ratios":
        return <RiskRatioPanel />;
      case "noninferiority-tost":
        return <NonInferiorityPanel />;
      case "power-suite":
        return <PowerSuitePanel />;
      case "survival-power":
        return <SurvivalPowerPanel />;
      case "effect-sizes":
        return <EffectSizePanel />;
      case "bootstrap-ci":
        return <BootstrapCiPanel />;
      case "outlier-suite":
        return <OutlierSuitePanel />;
      case "paired-proportions":
        return <PairedProportionsPanel />;
      case "assumption-diagnostics":
        return <AssumptionDiagnosticsPanel />;
      case "pk-dosing":
        return (
          <PkDosingPanel
            onCreateTable={onCreateTable ? (t) => onCreateTable(t) : undefined}
          />
        );
      case "nonparam-rank":
        return <NonparamRankPanel />;
      case "calibration-lod":
        return (
          <>
            <p data-testid="wb-calibration-demo-note" className="text-small text-secondary">
              Demo calibration standards only — this panel has no standards
              editor yet, so do not report these LOD/LOQ values as your own.
            </p>
            <CalibrationLodPanel
              onCreateTable={onCreateTable ? (t) => onCreateTable(t) : undefined}
            />
          </>
        );
      case "reliability-suite":
        return <ReliabilitySuitePanel />;
      default:
        return null;
    }
  };

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        title="Scientific Workbench & Calculators"
        size="wide"
        dismissLabel="Close"
      >
        <div className="flex flex-col gap-3 text-small">
          <div className="flex flex-wrap items-center gap-2">
            <input
              data-testid="wb-search"
              type="search"
              placeholder="Search 30 tools (e.g. EC50, buffer, TOST, DeLong, primer)..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-7 min-w-56 flex-1 rounded-md border border-separator bg-control px-2.5 text-primary"
            />
            {activeTool && (
              <Button
                size="small"
                variant="ghost"
                data-testid="wb-back"
                onClick={() => setSelectedId(null)}
              >
                ← All tools
              </Button>
            )}
          </div>

          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Tool category">
            {(["All", ...WORKBENCH_CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={category === cat}
                data-testid={`wb-cat-${cat.replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase()}`}
                onClick={() => {
                  setCategory(cat);
                  setSelectedId(null);
                }}
                className={`rounded px-2 py-1 text-small-strong ${
                  category === cat
                    ? "bg-accent text-on-accent"
                    : "bg-control text-secondary hover:text-primary"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {activeTool ? (
            <div data-testid="wb-active-panel" className="flex flex-col gap-2">
              {renderInlinePanel(activeTool.id)}
            </div>
          ) : (
            <div data-testid="wb-catalog" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {filtered.length === 0 ? (
                <p data-testid="wb-empty" className="col-span-2 py-4 text-center text-secondary">
                  No matching scientific tools found.
                </p>
              ) : (
                filtered.map((tool) => (
                  <button
                    key={tool.id}
                    type="button"
                    data-testid={`wb-tool-${tool.id}`}
                    onClick={() => openTool(tool)}
                    className="flex flex-col items-start gap-1 rounded-md border border-separator bg-control/60 p-2.5 text-left hover:border-accent hover:bg-control"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-regular-strong text-primary">{tool.title}</span>
                      <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[11px] font-medium text-accent">
                        {tool.kind === "dialog" ? "Dialog" : "Panel"}
                      </span>
                    </div>
                    <span className="text-[11px] text-secondary">{tool.category}</span>
                    <span className="text-small text-secondary">{tool.description}</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </Dialog>

      <BufferCalculatorDialog
        open={openDialogId === "buffer-calculator"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={onCreateTable ? (t) => onCreateTable(t) : undefined}
      />
      <ProteinAssayDialog
        open={openDialogId === "protein-assay"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={onCreateTable ? (t) => onCreateTable(t) : undefined}
      />
      <ManuscriptStatsDialog
        open={openDialogId === "manuscript-stats"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={onCreateTable ? (t) => onCreateTable(t) : undefined}
      />
      <OligoPcrDialog
        open={openDialogId === "oligo-pcr"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={onCreateTable ? (t) => onCreateTable(t) : undefined}
      />
      <CellSeedingDialog
        open={openDialogId === "cell-seeding"}
        onClose={() => setOpenDialogId(null)}
      />
      <SerialDilutionDialog
        open={openDialogId === "serial-dilution"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={onCreateTable ? (t) => onCreateTable(t) : undefined}
      />
      <BioUnitConverterDialog
        open={openDialogId === "bio-unit-converter"}
        onClose={() => setOpenDialogId(null)}
      />
      <CloningCalculatorDialog
        open={openDialogId === "cloning-calculator"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={onCreateTable ? (t) => onCreateTable(t) : undefined}
      />
      <BenchBiophysicsDialog
        open={openDialogId === "bench-biophysics"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={onCreateTable ? (t) => onCreateTable(t) : undefined}
      />
    </>
  );
}
