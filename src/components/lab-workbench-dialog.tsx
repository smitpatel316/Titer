// Unified Scientific Workbench & Calculators Hub Dialog (Roadmap W19-1).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  WORKBENCH_CATEGORIES,
  WORKBENCH_TOOLS,
  searchWorkbenchTools,
  type WorkbenchCategory,
  type WorkbenchToolMeta,
} from "../lib/lab-workbench-registry";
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
import { DoseResponseQuickPanel } from "./dose-response-quick-panel";
import { KmLogRankPanel } from "./km-logrank-panel";
import { MetaDiagnosticsPanel } from "./meta-diagnostics-panel";
import { VolcanoSummaryPanel } from "./volcano-summary-panel";
import { PlateQcPanel } from "./plate-qc-panel";
import { ElisaCurveDialog } from "./elisa-curve-dialog";
import { QpcrDialog } from "./qpcr-dialog";
import { WesternBlotDialog } from "./western-blot-dialog";
import { PlateLayoutDialog } from "./plate-layout-dialog";
import { PairedProportionsPanel } from "./paired-proportions-panel";
import { AssumptionDiagnosticsPanel } from "./assumption-diagnostics-panel";
import { PkDosingPanel } from "./pk-dosing-panel";
import { CloningCalculatorDialog } from "./cloning-calculator-dialog";
import { NonparamRankPanel } from "./nonparam-rank-panel";
import { CalibrationLodPanel } from "./calibration-lod-panel";
import { ReliabilitySuitePanel } from "./reliability-suite-panel";
import { BenchBiophysicsDialog } from "./bench-biophysics-dialog";
import { KruskalDunnPanel } from "./kruskal-dunn-panel";
import { CorrelationSuitePanel } from "./correlation-suite-panel";
import { ProportionTrendPanel } from "./proportion-trend-panel";
import { RandomizationDialog } from "./randomization-dialog";
import { WelchAnovaPanel } from "./welch-anova-panel";
import { BayesTPanel } from "./bayes-t-panel";
import { PoissonRatesPanel } from "./poisson-rates-panel";
import { ViabilityAssayDialog } from "./viability-assay-dialog";
import { FriedmanPostHocPanel } from "./friedman-posthoc-panel";
import { ChisqTablePanel } from "./chisq-table-panel";
import { ExpDecayPanel } from "./exp-decay-panel";
import { MicrobiologyTiterDialog } from "./microbiology-titer-dialog";
import { LogisticQuickPanel } from "./logistic-quick-panel";
import { TwoWayAnovaPanel } from "./two-way-anova-panel";
import { ReferenceIntervalsPanel } from "./reference-intervals-panel";
import { SpectroscopyOpticsDialog } from "./spectroscopy-optics-dialog";
import { AncovaSuitePanel } from "./ancova-suite-panel";
import { HillSchildPanel } from "./hill-schild-panel";
import { ParametricSurvivalPanel } from "./parametric-survival-panel";
import { ChromatographyQcDialog } from "./chromatography-qc-dialog";
import { RmSphericityPanel } from "./rm-sphericity-panel";
import { TrendChangePointPanel } from "./trend-changepoint-panel";
import { HotellingMahalanobisPanel } from "./hotelling-mahalanobis-panel";
import { RadioisotopeDecayDialog } from "./radioisotope-decay-dialog";
// Sweep 179 (#681-#688; #676 wires #645-#680, union = 71 tools).
import { MantelHaenszelPanel } from "./mantel-haenszel-panel";
import { CircularStatsPanel } from "./circular-stats-panel";
import { PolynomialModelPanel } from "./polynomial-model-panel";
import { GelElectrophoresisDialog } from "./gel-electrophoresis-dialog";
import { ToleranceIntervalsPanel } from "./tolerance-intervals-panel";
import { IccRepeatabilityPanel } from "./icc-repeatability-panel";
import { PoissonRegressionPanel } from "./poisson-regression-panel";
import { CellMediaOsmolarityDialog } from "./cell-media-osmolarity-dialog";
import { WestgardSpcPanel } from "./westgard-spc-panel";
import { HardyWeinbergPanel } from "./hardy-weinberg-panel";
import { ProbitLd50Panel } from "./probit-ld50-panel";
import { BiophysicsThermoDialog } from "./biophysics-thermo-dialog";
import { FlowCompControlsPanel } from "./flow-comp-controls-panel";
import { WeightedKappaPanel } from "./weighted-kappa-panel";
import { FdrQvaluePanel } from "./fdr-qvalue-panel";
import { DemingMethodPanel } from "./deming-method-panel";
import { EnzymeAssayPrepDialog } from "./enzyme-assay-prep-dialog";

export function LabWorkbenchDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  /** Create a table from a tool's result, named for the tool. */
  onCreateTable?: (table: TableData, name: string) => void;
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

  // A tool's create-table action: hand the table to the host under the
  // tool's name and close the tool dialog (the host closes the hub).
  const createTable = (name: string) =>
    onCreateTable
      ? (table: TableData): void => {
          onCreateTable(table, name);
          setOpenDialogId(null);
        }
      : undefined;

  const renderInlinePanel = (id: string) => {
    switch (id) {
      case "enzyme-kinetics":
        return <EnzymeKineticsPanel />;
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
      case "dose-response-quick":
        return <DoseResponseQuickPanel />;
      case "km-logrank":
        return <KmLogRankPanel />;
      case "meta-diagnostics":
        return <MetaDiagnosticsPanel />;
      case "volcano-hits":
        return (
          <VolcanoSummaryPanel
            onExportHits={
              onCreateTable
                ? (hits) =>
                    onCreateTable(
                      {
                        columns: ["Title", "Feature", "log2FC", "P-value", "Adjusted P", "Class"],
                        rows: hits.map((h, i) => [
                          String(i + 1),
                          h.feature,
                          String(h.log2Fc),
                          String(h.pValue),
                          String(h.adjustedP),
                          h.hitClass,
                        ]),
                      },
                      "Volcano hits",
                    )
                : undefined
            }
          />
        );
      case "plate-qc":
        return <PlateQcPanel />;
      case "paired-proportions":
        return <PairedProportionsPanel />;
      case "assumption-diagnostics":
        return <AssumptionDiagnosticsPanel />;
      case "pk-dosing":
        return <PkDosingPanel onCreateTable={createTable("PK dosing")} />;
      case "nonparam-rank":
        return <NonparamRankPanel />;
      case "calibration-lod":
        return <CalibrationLodPanel onCreateTable={createTable("Calibration")} />;
      case "reliability-suite":
        return <ReliabilitySuitePanel />;
      case "kruskal-dunn":
        return <KruskalDunnPanel onCreateTable={createTable("Kruskal-Wallis")} />;
      case "correlation-suite":
        return <CorrelationSuitePanel onCreateTable={createTable("Correlation")} />;
      case "proportion-trend":
        return <ProportionTrendPanel />;
      case "welch-anova":
        return <WelchAnovaPanel onCreateTable={createTable("Welch ANOVA")} />;
      case "bayes-t":
        return <BayesTPanel />;
      case "poisson-rates":
        return <PoissonRatesPanel />;
      case "friedman-posthoc":
        return <FriedmanPostHocPanel onCreateTable={createTable("Friedman")} />;
      case "chisq-table":
        return <ChisqTablePanel onCreateTable={createTable("Chi-square")} />;
      case "exp-decay":
        return <ExpDecayPanel />;
      case "logistic-quick":
        return <LogisticQuickPanel onCreateTable={createTable("Logistic regression")} />;
      case "two-way-anova":
        return <TwoWayAnovaPanel onCreateTable={createTable("Two-way ANOVA")} />;
      case "reference-intervals":
        return <ReferenceIntervalsPanel onCreateTable={createTable("Reference intervals")} />;
      case "ancova-suite":
        return <AncovaSuitePanel onCreateTable={createTable("ANCOVA")} />;
      case "hill-schild-pd":
        return <HillSchildPanel onCreateTable={createTable("Hill/Schild")} />;
      case "parametric-survival":
        return <ParametricSurvivalPanel onCreateTable={createTable("Parametric survival")} />;
      case "rm-sphericity":
        return <RmSphericityPanel onCreateTable={createTable("RM-ANOVA sphericity")} />;
      case "trend-changepoint":
        return <TrendChangePointPanel onCreateTable={createTable("Trend / change-point")} />;
      case "hotelling-mahalanobis":
        return <HotellingMahalanobisPanel onCreateTable={createTable("Hotelling T2")} />;
      case "mantel-haenszel":
        return <MantelHaenszelPanel onCreateTable={createTable("Mantel-Haenszel")} />;
      case "circular-stats":
        return <CircularStatsPanel onCreateTable={createTable("Circular statistics")} />;
      case "polynomial-model-select":
        return <PolynomialModelPanel onCreateTable={createTable("Polynomial model selection")} />;
      case "tolerance-intervals":
        return <ToleranceIntervalsPanel onCreateTable={createTable("Tolerance intervals")} />;
      case "icc-repeatability":
        return <IccRepeatabilityPanel onCreateTable={createTable("ICC repeatability")} />;
      case "poisson-regression-quick":
        return <PoissonRegressionPanel onCreateTable={createTable("Poisson regression")} />;
      case "westgard-spc":
        return <WestgardSpcPanel onCreateTable={createTable("Westgard QC")} />;
      case "hardy-weinberg-ld":
        return <HardyWeinbergPanel onCreateTable={createTable("Hardy-Weinberg / LD")} />;
      case "probit-ld50":
        return <ProbitLd50Panel onCreateTable={createTable("Probit LD50")} />;
      case "flow-comp-controls":
        return <FlowCompControlsPanel onCreateTable={createTable("Spillover matrix")} />;
      case "weighted-kappa":
        return <WeightedKappaPanel onCreateTable={createTable("Weighted kappa")} />;
      case "fdr-qvalue":
        return <FdrQvaluePanel onCreateTable={createTable("FDR q-values")} />;
      case "deming-method":
        return <DemingMethodPanel onCreateTable={createTable("Deming regression")} />;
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
              placeholder={`Search ${WORKBENCH_TOOLS.length} tools (e.g. EC50, buffer, TOST, DeLong, primer)...`}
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
        onCreateTable={createTable("Buffer recipe")}
      />
      <ProteinAssayDialog
        open={openDialogId === "protein-assay"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Protein assay")}
      />
      <ManuscriptStatsDialog
        open={openDialogId === "manuscript-stats"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Manuscript stats")}
      />
      <OligoPcrDialog
        open={openDialogId === "oligo-pcr"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("PCR master mix")}
      />
      <CellSeedingDialog
        open={openDialogId === "cell-seeding"}
        onClose={() => setOpenDialogId(null)}
      />
      <SerialDilutionDialog
        open={openDialogId === "serial-dilution"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Serial dilution")}
      />
      <BioUnitConverterDialog
        open={openDialogId === "bio-unit-converter"}
        onClose={() => setOpenDialogId(null)}
      />
      <ElisaCurveDialog
        open={openDialogId === "elisa-4pl"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("ELISA concentrations")}
      />
      <QpcrDialog
        open={openDialogId === "qpcr-ddct"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("qPCR fold change")}
      />
      <WesternBlotDialog
        open={openDialogId === "western-blot"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Western blot normalization")}
      />
      <PlateLayoutDialog
        open={openDialogId === "plate-layout"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Plate map")}
      />
      <CloningCalculatorDialog
        open={openDialogId === "cloning-calculator"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Cloning")}
      />
      <BenchBiophysicsDialog
        open={openDialogId === "bench-biophysics"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Bench biophysics")}
      />
      <RandomizationDialog
        open={openDialogId === "randomization-blinding"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Randomization")}
      />
      <ViabilityAssayDialog
        open={openDialogId === "viability-assay"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Viability assay")}
      />
      <MicrobiologyTiterDialog
        open={openDialogId === "microbiology-titer"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Microbiology titer")}
      />
      <SpectroscopyOpticsDialog
        open={openDialogId === "spectroscopy-optics"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Spectroscopy")}
      />
      <ChromatographyQcDialog
        open={openDialogId === "chromatography-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Chromatography QC")}
      />
      <RadioisotopeDecayDialog
        open={openDialogId === "radioisotope-decay"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Radioisotope decay")}
      />
      <GelElectrophoresisDialog
        open={openDialogId === "gel-electrophoresis"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Gel electrophoresis")}
      />
      <CellMediaOsmolarityDialog
        open={openDialogId === "cell-media-osmolarity"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Cell media osmolarity")}
      />
      <BiophysicsThermoDialog
        open={openDialogId === "biophysics-thermo"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Biophysics thermo")}
      />
      <EnzymeAssayPrepDialog
        open={openDialogId === "enzyme-assay-prep"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Enzyme assay prep")}
      />
    </>
  );
}
