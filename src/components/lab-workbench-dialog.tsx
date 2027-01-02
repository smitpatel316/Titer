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
// Post-2.29.0 wiring (12 engines, #799-#810).
import { BetaRegressionPanel } from "./beta-regression-panel";
import { CdEllipticityDialog } from "./cd-ellipticity-dialog";
import { FirthLogisticPanel } from "./firth-logistic-panel";
import { GibsonAssemblyDialog } from "./gibson-assembly-dialog";
import { HtsZprimeSsmdDialog } from "./hts-zprime-ssmd-dialog";
import { ItcThermodynamicsDialog } from "./itc-thermodynamics-dialog";
import { KalmanFilterPanel } from "./kalman-filter-panel";
import { MarkovChainPanel } from "./markov-chain-panel";
import { MoranSpatialPanel } from "./moran-spatial-panel";
import { OrdinalLogisticPanel } from "./ordinal-logistic-panel";
import { ProteinPurificationTableDialog } from "./protein-purification-table-dialog";
import { QnmrPurityDialog } from "./qnmr-purity-dialog";
// Batch 56 wiring (S2-125/126, D4-62/63).
import { MantelMatrixPanel } from "./mantel-matrix-panel";
import { EmpiricalBayesPanel } from "./empirical-bayes-panel";
import { TransfectionDdctDialog } from "./transfection-ddct-dialog";
import { BufferIonicStrengthDialog } from "./buffer-ionic-strength-dialog";
// Batch 57-58 wiring (S2-127..130, D4-64..67).
import { WeightedKappaGwetPanel } from "./weighted-kappa-gwet-panel";
import { CusumEwmaPanel } from "./cusum-ewma-panel";
import { HurdlePoissonPanel } from "./hurdle-poisson-panel";
import { DemingPassingBablokPanel } from "./deming-passing-bablok-panel";
import { FlowStainingSpilloverDialog } from "./flow-staining-spillover-dialog";
import { WesternDensitometryDialog } from "./western-densitometry-dialog";
import { PrimerTmGcDialog } from "./primer-tm-gc-dialog";
import { MichaelisMentenKiDialog } from "./michaelis-menten-ki-dialog";
// Batch 59-60 wiring (S2-131..134, D4-68..71).
import { BlandAltmanPanel } from "./bland-altman-panel";
import { YoudenThresholdPanel } from "./youden-threshold-panel";
import { ZeroInflatedNbPanel } from "./zero-inflated-nb-panel";
import { RidgeTraceVifPanel } from "./ridge-trace-vif-panel";
import { Elisa4plBackcalcDialog } from "./elisa-4pl-backcalc-dialog";
import { ViabilityIc50Dialog } from "./viability-ic50-dialog";
import { PlasmidCopyLigationDialog } from "./plasmid-copy-ligation-dialog";
import { QpcrEfficiencyDialog } from "./qpcr-efficiency-dialog";
// Batch 61 wiring (S2-135/136, D4-72/73).
import { MultinomialLogitPanel } from "./multinomial-logit-panel";
import { BivariateCopulaPanel } from "./bivariate-copula-panel";
import { MaldiMsAdductDialog } from "./maldi-ms-adduct-dialog";
import { FreezeThawOsmoticDialog } from "./freeze-thaw-osmotic-dialog";
// Batch 62 wiring (S2-137/138, D4-74/75).
import { HiddenMarkovPanel } from "./hidden-markov-panel";
import { StratifiedLogRankPanel } from "./stratified-logrank-panel";
import { EnzymeTurnoverKcatDialog } from "./enzyme-turnover-kcat-dialog";
import { SpectroBeerMixDialog } from "./spectro-beer-mix-dialog";
// Batch 63 wiring (S2-139/140, D4-76/77).
import { LogLogisticAftPanel } from "./log-logistic-aft-panel";
import { CompetingRisksCifPanel } from "./competing-risks-cif-panel";
import { SecMwCalibrationDialog } from "./sec-mw-calibration-dialog";
import { MembraneDialysisDialog } from "./membrane-dialysis-dialog";
// Batch 64 wiring (S2-141/142, D4-78/79).
import { BlissLoeweSynergyPanel } from "./bliss-loewe-synergy-panel";
import { PoissonChangepointPanel } from "./poisson-changepoint-panel";
import { NanoparticleEncapsulationDialog } from "./nanoparticle-encapsulation-dialog";
import { FluorescenceAnisotropyDialog } from "./fluorescence-anisotropy-dialog";
// Batch 65 wiring (S2-143/144, D4-80/81 — Roadmap v7 launch).
import { ClsiEp05PrecisionPanel } from "./clsi-ep05-precision-panel";
import { FunnelEggerBiasPanel } from "./funnel-egger-bias-panel";
import { LcmsMatrixRecoveryDialog } from "./lcms-matrix-recovery-dialog";
import { ChromatographyGradientDialog } from "./chromatography-gradient-dialog";
// Batch 66 wiring (S2-145/146, D4-82/83 — Roadmap v7 Track V7-B).
import { ClsiEp06LinearityPanel } from "./clsi-ep06-linearity-panel";
import { PCurveEvidentialPanel } from "./p-curve-evidential-panel";
import { ThermalShiftDsfDialog } from "./thermal-shift-dsf-dialog";
import { AucSedimentationDialog } from "./auc-sedimentation-dialog";
// Batch 67 wiring (S2-147/148, D4-84/85 — Roadmap v7 completion).
import { MantelCoxTrendPanel } from "./mantel-cox-trend-panel";
import { NonparamEquivalenceTostPanel } from "./nonparam-equivalence-tost-panel";
import { CyclicVoltammetryDialog } from "./cyclic-voltammetry-dialog";
import { OsmoticPumpDosingDialog } from "./osmotic-pump-dosing-dialog";
// Batch 68 wiring (S2-149/150, D4-86/87 — Roadmap v8 launch).
import { ClsiEp17LobLodPanel } from "./clsi-ep17-lob-lod-panel";
import { GrimSpriteAuditPanel } from "./grim-sprite-audit-panel";
import { SilacTmtProteomicsDialog } from "./silac-tmt-proteomics-dialog";
import { InVitroClintIviveDialog } from "./in-vitro-clint-ivive-dialog";
// Batch 69 wiring (S2-151/152, D4-88/89 — Roadmap v8 Track V8-B).
import { ShewhartPUChartPanel } from "./shewhart-p-u-chart-panel";
import { SequentialSprtWaldPanel } from "./sequential-sprt-wald-panel";
import { Caco2PappEffluxDialog } from "./caco2-papp-efflux-dialog";
import { IsoelectricChargePeptideDialog } from "./isoelectric-charge-peptide-dialog";
// Batch 70 wiring (S2-153/154, D4-90/91 — Roadmap v8 Track V8-C completion).
import { SimonTwoStageTrialPanel } from "./simon-two-stage-trial-panel";
import { NelsonAalenHazardPanel } from "./nelson-aalen-hazard-panel";
import { ElectroporationFieldDialog } from "./electroporation-field-dialog";
import { BioprocessKlaOtrDialog } from "./bioprocess-kla-otr-dialog";
// Batch 71 wiring (S2-155/156, D4-92/93 — Roadmap v9 Track V9-A launch).
import { DunnettManyToOnePanel } from "./dunnett-many-to-one-panel";
import { DiagnosticOddsBivariatePanel } from "./diagnostic-odds-bivariate-panel";
import { PcrTouchdownAnnealingDialog } from "./pcr-touchdown-annealing-dialog";
import { LipophilicityLogdPkaDialog } from "./lipophilicity-logd-pka-dialog";
// Batch 72 wiring (S2-157/158, D4-94/95 — Roadmap v9 Track V9-B).
import { ScheffeTukeyHsdPanel } from "./scheffe-tukey-hsd-panel";
import { FleissKappaRaterPanel } from "./fleiss-kappa-rater-panel";
import { HplcVanDeemterDialog } from "./hplc-van-deemter-dialog";
import { RenalGfrDoseAdjustDialog } from "./renal-gfr-dose-adjust-dialog";
// Batch 73 wiring (S2-159/160, D4-96/97 — Roadmap v9 Track V9-C completion).
import { KaplanMeierSampleAccrualPanel } from "./kaplan-meier-sample-accrual-panel";
import { PowerEquivalenceTostNPanel } from "./power-equivalence-tost-n-panel";
import { CellCycleDoublingFlowDialog } from "./cell-cycle-doubling-flow-dialog";
import { FormulationTonicityOsmolDialog } from "./formulation-tonicity-osmol-dialog";
// Batch 74 wiring (S2-161/162, D4-98/99 — Roadmap v10 Track V10-A launch).
import { BayesianDiagnosticFaganPanel } from "./bayesian-diagnostic-fagan-panel";
import { AndersonDarlingNormalityPanel } from "./anderson-darling-normality-panel";
import { MichaelisInhibitionTypesDialog } from "./michaelis-inhibition-types-dialog";
import { RnaSeqTpmFpkmDialog } from "./rna-seq-tpm-fpkm-dialog";
// Batch 75 wiring (S2-163/164, D4-100/101 — Roadmap v10 Track V10-B).
import { MannWhitneyHodgesCiPanel } from "./mann-whitney-hodges-ci-panel";
import { CohenDPowerPrecisionPanel } from "./cohen-d-power-precision-panel";
import { AllometricDoseHedDialog } from "./allometric-dose-hed-dialog";
import { CentrifugeSucroseGradientDialog } from "./centrifuge-sucrose-gradient-dialog";
// Batch 76 wiring (S2-165/166, D4-102/103 — Roadmap v10 Track V10-C completion).
import { McnemarStuartMaxwellPanel } from "./mcnemar-stuart-maxwell-panel";
import { BrierNetBenefitDcaPanel } from "./brier-net-benefit-dca-panel";
import { CrystallographyMatthewsDialog } from "./crystallography-matthews-dialog";
import { RadioligandChengKiDialog } from "./radioligand-cheng-ki-dialog";
// Batch 77 wiring (S2-167/168, D4-104/105 — Roadmap v11 Track V11-A).
import { PoissonSmrAttributablePanel } from "./poisson-smr-attributable-panel";
import { BootstrapBcaRatioPanel } from "./bootstrap-bca-ratio-panel";
import { OligoDuplexGibbsDialog } from "./oligo-duplex-gibbs-dialog";
import { PkRenalHepaticClearanceDialog } from "./pk-renal-hepatic-clearance-dialog";
// Batch 78 wiring (S2-169/170, D4-106/107 — Roadmap v11 Track V11-B).
import { GageRrMeasurementPanel } from "./gage-rr-measurement-panel";
import { MetaHksjPredictionPanel } from "./meta-hksj-prediction-panel";
import { AntibodyEngineeringScfvDialog } from "./antibody-engineering-scfv-dialog";
import { BiocalorimetryDscTmDialog } from "./biocalorimetry-dsc-tm-dialog";
// Batch 79 wiring (S2-171/172, D4-108/109 — Roadmap v11 Track V11-C completion).
import { SurvivalCureMixturePanel } from "./survival-cure-mixture-panel";
import { ExactSignWilcoxonSignedPanel } from "./exact-sign-wilcoxon-signed-panel";
import { FermentationChemostatMonodDialog } from "./fermentation-chemostat-monod-dialog";
import { IvInfusionBolusLoadingDialog } from "./iv-infusion-bolus-loading-dialog";
// Batch 80 wiring (S2-173/174, D4-110/111 — Roadmap v12 Track V12-A).
import { WinRatioHierarchicalPanel } from "./win-ratio-hierarchical-panel";
import { BayesFactorProportionPanel } from "./bayes-factor-proportion-panel";
import { MembraneLipidCmcDialog } from "./membrane-lipid-cmc-dialog";
import { BioavailabilityFlipFlopDialog } from "./bioavailability-flip-flop-dialog";
// Batch 81 wiring (S2-175/176, D4-112/113 — Roadmap v12 Track V12-B).
import { SteigersDependentCorrPanel } from "./steigers-dependent-corr-panel";
import { DiagnosticNetBenefitNntPanel } from "./diagnostic-net-benefit-nnt-panel";
import { ChromatinChipEnrichmentDialog } from "./chromatin-chip-enrichment-dialog";
import { ToxicologyMarginTiDialog } from "./toxicology-margin-ti-dialog";
// Batch 82 wiring (S2-177/178, D4-114/115 — Roadmap v12 Track V12-C completion).
import { BlandAltmanReplicatesPanel } from "./bland-altman-replicates-panel";
import { MultivariatePowerManovaPanel } from "./multivariate-power-manova-panel";
import { SpectroscopyCircularFluoDialog } from "./spectroscopy-circular-fluo-dialog";
import { BiologicsFormulationViscDialog } from "./biologics-formulation-visc-dialog";
// Batch 83 wiring (S2-179/180, D4-116/117 — Roadmap v13 Track V13-A).
import { SensitivityEvalueBiasPanel } from "./sensitivity-evalue-bias-panel";
import { ZeroTruncatedPoissonPanel } from "./zero-truncated-poisson-panel";
import { ProteinCrosslinkNhsDialog } from "./protein-crosslink-nhs-dialog";
import { DrugInteractionDdiStaticDialog } from "./drug-interaction-ddi-static-dialog";
// Batch 84 wiring (S2-181/182, D4-118/119 — Roadmap v13 Track V13-B).
import { EquivalencePairedTostPanel } from "./equivalence-paired-tost-panel";
import { GrubbDixonRosnerPanel } from "./grubb-dixon-rosner-panel";
import { ChromatographyIonExchangeDialog } from "./chromatography-ion-exchange-dialog";
import { ReceptorReserveFurchgottDialog } from "./receptor-reserve-furchgott-dialog";
import { CronbachMcdonaldOmegaPanel } from "./cronbach-mcdonald-omega-panel";
import { KaplanMeierMedianCiPanel } from "./kaplan-meier-median-ci-panel";
import { MicroplateDilutionMatrixDialog } from "./microplate-dilution-matrix-dialog";
import { PkNoncompartmentalMrtDialog } from "./pk-noncompartmental-mrt-dialog";
import { FarringtonManningNiPanel } from "./farrington-manning-ni-panel";
import { GamesHowellPosthocPanel } from "./games-howell-posthoc-panel";
import { RestrictionDigestMixDialog } from "./restriction-digest-mix-dialog";
import { PkpdEffectCompartmentDialog } from "./pkpd-effect-compartment-dialog";
import { FlemingHarringtonLogrankPanel } from "./fleming-harrington-logrank-panel";
import { ProcessCapabilityCpkPanel } from "./process-capability-cpk-panel";
import { SdspageGelCastingDialog } from "./sdspage-gel-casting-dialog";
import { PlasmaProteinBindingDialog } from "./plasma-protein-binding-dialog";
import { HarmanBartlettKmoPanel } from "./harman-bartlett-kmo-panel";
import { CochranQRepeatedPanel } from "./cochran-q-repeated-panel";
import { GoldenGateAssemblyDialog } from "./golden-gate-assembly-dialog";
import { DissolutionF2WeibullDialog } from "./dissolution-f2-weibull-dialog";
import { TimeDependentRocPanel } from "./time-dependent-roc-panel";
import { MoodMedianFlignerPanel } from "./mood-median-fligner-panel";
import { SterileFilterVmaxDialog } from "./sterile-filter-vmax-dialog";
import { PediatricBsaDosingDialog } from "./pediatric-bsa-dosing-dialog";
import { HosmerLemeshowGofPanel } from "./hosmer-lemeshow-gof-panel";
import { ControlChartXbarRPanel } from "./control-chart-xbar-r-panel";
import { SangerSequencingPrepDialog } from "./sanger-sequencing-prep-dialog";
import { TransdermalFickFluxDialog } from "./transdermal-fick-flux-dialog";
import { SiegelTukeyAnsariPanel } from "./siegel-tukey-ansari-panel";
import { MantelHaenszelRrPanel } from "./mantel-haenszel-rr-panel";
import { CellSortingPurityDialog } from "./cell-sorting-purity-dialog";
import { FirstInHumanMabelDialog } from "./first-in-human-mabel-dialog";
import { PageTrendRepeatedPanel } from "./page-trend-repeated-panel";
import { SomersDGoodmanKruskalPanel } from "./somers-d-goodman-kruskal-panel";
import { ProteinPrecipAmsulfDialog } from "./protein-precip-amsulf-dialog";
import { DoseProportionalityPkDialog } from "./dose-proportionality-pk-dialog";
import { TrimmedYuenWelchPanel } from "./trimmed-yuen-welch-panel";
import { NelsonRunsWaldWolfowitzPanel } from "./nelson-runs-wald-wolfowitz-panel";
import { IvtMrnaSynthesisDialog } from "./ivt-mrna-synthesis-dialog";
import { InhalationLungDepositionDialog } from "./inhalation-lung-deposition-dialog";
import { VanDerWaerdenRankPanel } from "./van-der-waerden-rank-panel";
import { MultivariateMardiaSkewPanel } from "./multivariate-mardia-skew-panel";
import { BiopanningPhageDisplayDialog } from "./biopanning-phage-display-dialog";
import { CovalentKinactKiDialog } from "./covalent-kinact-ki-dialog";
import { PetoOddsMetaRarePanel } from "./peto-odds-meta-rare-panel";
import { WilsonNewcombeDiffPanel } from "./wilson-newcombe-diff-panel";
import { ProteaseCleavageTevDialog } from "./protease-cleavage-tev-dialog";
import { OcularIntravitrealPkDialog } from "./ocular-intravitreal-pk-dialog";
import { MantelProcrustesRvPanel } from "./mantel-procrustes-rv-panel";
import { AcceptanceSamplingAqlPanel } from "./acceptance-sampling-aql-panel";
import { YeastTransformationLiacDialog } from "./yeast-transformation-liac-dialog";
import { BioequivalenceRsabeDialog } from "./bioequivalence-rsabe-dialog";
import { DurbinBibdRankPanel } from "./durbin-bibd-rank-panel";
import { SpearmanBrownProphecyPanel } from "./spearman-brown-prophecy-panel";
import { BaculovirusSf9ExpressionDialog } from "./baculovirus-sf9-expression-dialog";
import { AllostericTernModulatorDialog } from "./allosteric-tern-modulator-dialog";
import { LinConcordanceCccPanel } from "./lin-concordance-ccc-panel";
import { CramerVonMisesKsPanel } from "./cramer-von-mises-ks-panel";
import { BiotinylationNhsLabelingDialog } from "./biotinylation-nhs-labeling-dialog";
import { TargetEngagementRoPkDialog } from "./target-engagement-ro-pk-dialog";
import { ShannonSimpsonDiversityPanel } from "./shannon-simpson-diversity-panel";
import { ClsiEp12QualitativePanel } from "./clsi-ep12-qualitative-panel";
import { LentivirusTransductionMoiDialog } from "./lentivirus-transduction-moi-dialog";
import { PkaHendersonSolubilityDialog } from "./pka-henderson-solubility-dialog";
import { BowleyMedcoupleSkewPanel } from "./bowley-medcouple-skew-panel";
import { BeggMazumdarTrimFillPanel } from "./begg-mazumdar-trimfill-panel";
import { CryoemGridBlottingDialog } from "./cryoem-grid-blotting-dialog";
import { PkAccumulationSsIndexDialog } from "./pk-accumulation-ss-index-dialog";
import { SkillingsMackBlocksPanel } from "./skillings-mack-blocks-panel";
import { GiniInequalitySuitePanel } from "./gini-inequality-suite-panel";
import { SpriBeadCleanupDialog } from "./spri-bead-cleanup-dialog";
import { ProteinCrystallizationScreenDialog } from "./protein-crystallization-screen-dialog";
import { DistanceCorrelationSuitePanel } from "./distance-correlation-suite-panel";
import { RosenbaumSensitivityBoundsPanel } from "./rosenbaum-sensitivity-bounds-panel";
import { AavVectorGenomeTiterDialog } from "./aav-vector-genome-titer-dialog";
import { PlgaMicrosphereDepotDialog } from "./plga-microsphere-depot-dialog";
import { VanElterenStratifiedWilcoxonPanel } from "./van-elteren-stratified-wilcoxon-panel";
import { QuadeRankAncovaPanel } from "./quade-rank-ancova-panel";
import { OrganChipPerfusionDialog } from "./organ-chip-perfusion-dialog";
import { InhaledDryPowderBlendingDialog } from "./inhaled-dry-powder-blending-dialog";
import { CuzickTrendTestPanel } from "./cuzick-trend-test-panel";
import { RepeatedMedianRegressionPanel } from "./repeated-median-regression-panel";
import { HydrogelSwellingMeshDialog } from "./hydrogel-swelling-mesh-dialog";
import { AutoclaveF0LethalityDialog } from "./autoclave-f0-lethality-dialog";
import { BrayCurtisJaccardPanel } from "./bray-curtis-jaccard-panel";
import { HuberBiweightLocationPanel } from "./huber-biweight-location-panel";
import { BioprintingExtrusionFlowDialog } from "./bioprinting-extrusion-flow-dialog";
import { EndotoxinMvdLalDialog } from "./endotoxin-mvd-lal-dialog";
import { BoschlooExactTestPanel } from "./boschloo-exact-test-panel";
import { AdditiveInteractionReriPanel } from "./additive-interaction-reri-panel";
import { FrapRecoveryDiffusionDialog } from "./frap-recovery-diffusion-dialog";
import { ResidualSolventPdeLimitDialog } from "./residual-solvent-pde-limit-dialog";
import { TotalDeviationIndexPanel } from "./total-deviation-index-panel";
import { MeasurementUncertaintyGumPanel } from "./measurement-uncertainty-gum-panel";
import { CalciumImagingDffDialog } from "./calcium-imaging-dff-dialog";
import { ExosomeIsolationYieldDialog } from "./exosome-isolation-yield-dialog";
import { PetPeeseMetaPanel } from "./pet-peese-meta-panel";
import { MendelianRandomizationPanel } from "./mendelian-randomization-panel";
import { IchQ3dElementalPdeDialog } from "./ich-q3d-elemental-pde-dialog";
import { CleaningValidationMacoDialog } from "./cleaning-validation-maco-dialog";
import { RubinMiPoolingPanel } from "./rubin-mi-pooling-panel";
import { CliffDeltaPanel } from "./cliff-delta-panel";
import { FilterIntegrityTestDialog } from "./filter-integrity-test-dialog";
import { ViralClearanceLrvDialog } from "./viral-clearance-lrv-dialog";
import { BreuschPaganWhitePanel } from "./breusch-pagan-white-panel";
import { JarqueBeraPanel } from "./jarque-bera-panel";
import { Hba1cEagGmiDialog } from "./hba1c-eag-gmi-dialog";
import { EgfrCkdepiDialog } from "./egfr-ckdepi-dialog";
import { GseaEnrichmentPanel } from "./gsea-enrichment-panel";
import { DeseqMedianRatioPanel } from "./deseq-median-ratio-panel";
import { Her2FishRatioDialog } from "./her2-fish-ratio-dialog";
import { PetSuvPercistDialog } from "./pet-suv-percist-dialog";
import { LjungBoxArchPanel } from "./ljung-box-arch-panel";
import { DnaMethylationPanel } from "./dna-methylation-panel";
import { Usp905ContentUniformityDialog } from "./usp905-content-uniformity-dialog";
import { ChildPughMeldDialog } from "./child-pugh-meld-dialog";
import { ChowBreakPanel } from "./chow-break-panel";
import { VariantAlleleFrequencyPanel } from "./variant-allele-frequency-panel";
import { CarrHausnerFlowDialog } from "./carr-hausner-flow-dialog";
import { AnionOsmolalGapDialog } from "./anion-osmolal-gap-dialog";
import { DieboldMarianoPanel } from "./diebold-mariano-panel";
import { CopyNumberLog2Panel } from "./copy-number-log2-panel";
import { TabletFriabilityDialog } from "./tablet-friability-dialog";
import { CorrectedElectrolytesDialog } from "./corrected-electrolytes-dialog";
import { HartungKnappPanel } from "./hartung-knapp-panel";
import { AtacChipFripPanel } from "./atac-chip-frip-panel";
import { MoistureWaterActivityDialog } from "./moisture-water-activity-dialog";
import { AaGradientPfDialog } from "./aa-gradient-pf-dialog";
import { TheilSenPanel } from "./theil-sen-panel";
import { ChipQpcrPanel } from "./chip-qpcr-panel";
import { HplcResolutionDialog } from "./hplc-resolution-dialog";
import { GlasgowComaDialog } from "./glasgow-coma-dialog";
import { JonckheereTerpstraPanel } from "./jonckheere-terpstra-panel";
import { FragmentProfilePanel } from "./fragment-profile-panel";
import { InhalerDoseDialog } from "./inhaler-dose-dialog";
import { Cha2ds2VascDialog } from "./cha2ds2-vasc-dialog";
import { DagostinoPearsonPanel } from "./dagostino-pearson-panel";
import { SupercoilPanel } from "./supercoil-panel";
import { TabletCoatingDialog } from "./tablet-coating-dialog";
import { Curb65Dialog } from "./curb65-dialog";
import { MetaHeterogeneityPanel } from "./meta-heterogeneity-panel";
import { StainIndexPanel } from "./stain-index-panel";
import { PhotostabilityDialog } from "./photostability-dialog";
import { WellsDvtDialog } from "./wells-dvt-dialog";
import { PredictionErrorPanel } from "./prediction-error-panel";
import { SeahorseOcrPanel } from "./seahorse-ocr-panel";
import { CleanroomIsoDialog } from "./cleanroom-iso-dialog";
import { News2Dialog } from "./news2-dialog";
import { MutualInfoPanel } from "./mutual-info-panel";
import { DnaLibraryMolarityPanel } from "./dna-library-molarity-panel";
import { PkpdTargetDialog } from "./pkpd-target-dialog";
import { LiverFibrosisDialog } from "./liver-fibrosis-dialog";
import { EffectiveSampleSizePanel } from "./effective-sample-size-panel";
import { CfseDivisionPanel } from "./cfse-division-panel";
import { InsulinTddDialog } from "./insulin-tdd-dialog";
import { PhqGadDialog } from "./phq-gad-dialog";
import { PartialCorrPanel } from "./partial-corr-panel";
import { AnnexinQuadrantsPanel } from "./annexin-quadrants-panel";
import { RumackMatthewDialog } from "./rumack-matthew-dialog";
import { Abcd2HasBledCapriniDialog } from "./abcd2-hasbled-caprini-dialog";
import { PointBiserialPanel } from "./point-biserial-panel";
import { A260PurityPanel } from "./a260-purity-panel";
import { QtcBandsDialog } from "./qtc-bands-dialog";
import { QsofaSirsDialog } from "./qsofa-sirs-dialog";
import { EtaOmegaPanel } from "./eta-omega-panel";
import { PcrMasterMixPanel } from "./pcr-master-mix-panel";
import { OpioidMmeDialog } from "./opioid-mme-dialog";
import { CharlsonDialog } from "./charlson-dialog";
import { CohenHPanel } from "./cohen-h-panel";
import { TransformEfficiencyPanel } from "./transform-efficiency-panel";
import { StatinIntensityDialog } from "./statin-intensity-dialog";
import { MmseMocaDialog } from "./mmse-moca-dialog";
import { NntArrPanel } from "./nnt-arr-panel";
import { GlucoseLactatePanel } from "./glucose-lactate-panel";
import { BenzoEquivDialog } from "./benzo-equiv-dialog";
import { BarthelAdlDialog } from "./barthel-adl-dialog";
import { KappasPrevalencePabakPanel } from "./kappas-prevalence-pabak-panel";
import { KendallWConcordancePanel } from "./kendall-w-concordance-panel";
import { SirnaKnockdownTransfectDialog } from "./sirna-knockdown-transfect-dialog";
import { CnsMpoBbbScoreDialog } from "./cns-mpo-bbb-score-dialog";
import { SavageExponentialScoresPanel } from "./savage-exponential-scores-panel";
import { ClsiEp09BiasLimitsPanel } from "./clsi-ep09-bias-limits-panel";
import { MammalianChoTransientDialog } from "./mammalian-cho-transient-dialog";
import { LigandEfficiencyMetricsDialog } from "./ligand-efficiency-metrics-dialog";
import { HotellingT2PairedProfilePanel } from "./hotelling-t2-paired-profile-panel";
import { SampleSizeIccPrecisionPanel } from "./sample-size-icc-precision-panel";
import { DigestionTrypsinProteomicsDialog } from "./digestion-trypsin-proteomics-dialog";
import { PkRenalDialysisExtractDialog } from "./pk-renal-dialysis-extract-dialog";
import { ClsiEp15VerificationPanel } from "./clsi-ep15-verification-panel";
import { BartlettBoxMCovPanel } from "./bartlett-box-m-cov-panel";
import { ImmunoprecipitationBeadDialog } from "./immunoprecipitation-bead-dialog";
import { PkHepaticWellStirredDialog } from "./pk-hepatic-well-stirred-dialog";
import { MantelHaenszelBreslowDayPanel } from "./mantel-haenszel-breslow-day-panel";
import { ClsiEp28RefIntervalPanel } from "./clsi-ep28-ref-interval-panel";
import { CellTranswellMigrationDialog } from "./cell-transwell-migration-dialog";
import { EnzymeProgressIntegratedDialog } from "./enzyme-progress-integrated-dialog";
import { MantelPartialThreeMatrixPanel } from "./mantel-partial-three-matrix-panel";
import { PowerTwoRatesPoissonPanel } from "./power-two-rates-poisson-panel";
import { FlowCompBeadsFmoDialog } from "./flow-comp-beads-fmo-dialog";
import { PkOralFlipflopKaDialog } from "./pk-oral-flipflop-ka-dialog";
import { ClsiEp07InterferenceBiasPanel } from "./clsi-ep07-interference-bias-panel";
import { LepageLocationScalePanel } from "./lepage-location-scale-panel";
import { UltrafiltrationMwcoConcDialog } from "./ultrafiltration-mwco-conc-dialog";
import { PkBiliaryEnterohepaticDialog } from "./pk-biliary-enterohepatic-dialog";
import { ClsiEp25ReagentStabilityPanel } from "./clsi-ep25-reagent-stability-panel";
import { CucconiLocationScalePanel } from "./cucconi-location-scale-panel";
import { CryostatSectionSlidePlanDialog } from "./cryostat-section-slide-plan-dialog";
import { PkBrainKpUuUnboundDialog } from "./pk-brain-kp-uu-unbound-dialog";
import { PowerNoninferiorityMeansPanel } from "./power-noninferiority-means-panel";
import { ConoverSquaredRanksPanel } from "./conover-squared-ranks-panel";
import { GelFiltrationDesaltDialog } from "./gel-filtration-desalt-dialog";
import { PkPulmonaryInhaledFpDialog } from "./pk-pulmonary-inhaled-fp-dialog";
import { BartelsRankRandomnessPanel } from "./bartels-rank-randomness-panel";
import { ClsiEp21TotalAnalyticalErrPanel } from "./clsi-ep21-total-analytical-err-panel";
import { ChromatinSonicationShearingDialog } from "./chromatin-sonication-shearing-dialog";
import { PkUrinaryExcretionFeDialog } from "./pk-urinary-excretion-fe-dialog";
import { PettittChangePointRankPanel } from "./pettitt-change-point-rank-panel";
import { ClsiEp34ExtendedDilutionPanel } from "./clsi-ep34-extended-dilution-panel";
import { AtacSeqTn5TransposaseDialog } from "./atac-seq-tn5-transposase-dialog";
import { PkMichaelisMentenNonlinearDialog } from "./pk-michaelis-menten-nonlinear-dialog";
import { PowerDiagnosticSensSpecPanel } from "./power-diagnostic-sens-spec-panel";
import { SteelDwassAllPairsPanel } from "./steel-dwass-all-pairs-panel";
import { LiposomeLnpNpRatioDialog } from "./liposome-lnp-np-ratio-dialog";
import { VancomycinAucSawchukDialog } from "./vancomycin-auc-sawchuk-dialog";
import { CoxStuartTrendSignPanel } from "./cox-stuart-trend-sign-panel";
import { ClsiEp24CutoffUtilityPanel } from "./clsi-ep24-cutoff-utility-panel";
import { ImmunofluorescenceColocDialog } from "./immunofluorescence-coloc-dialog";
import { AminoglycosideHartfordPkDialog } from "./aminoglycoside-hartford-pk-dialog";
import { FlignerPolicelloRankPanel } from "./fligner-policello-rank-panel";
import { ClsiEp35SampleMatrixEqPanel } from "./clsi-ep35-sample-matrix-eq-panel";
import { YeastTwoHybridMatingDialog } from "./yeast-two-hybrid-mating-dialog";
import { PhenytoinSheinerTozerPkDialog } from "./phenytoin-sheiner-tozer-pk-dialog";
import { PowerAucHanleyMcneilPanel } from "./power-auc-hanley-mcneil-panel";
import { BaumgartnerWeissSchindlerPanel } from "./baumgartner-weiss-schindler-panel";
import { CometAssayDnaDamageDialog } from "./comet-assay-dna-damage-dialog";
import { DigoxinJelliffeDosingDialog } from "./digoxin-jelliffe-dosing-dialog";
import { EppsSingletonEdfPanel } from "./epps-singleton-edf-panel";
import { ClsiEp14CommutabilityPanel } from "./clsi-ep14-commutability-panel";
import { SouthernNorthernProbeDialog } from "./southern-northern-probe-dialog";
import { LithiumPkDosingDialog } from "./lithium-pk-dosing-dialog";
import { PowerWilcoxonNoetherPanel } from "./power-wilcoxon-noether-panel";
import { ClsiEp26LotReagentVerifPanel } from "./clsi-ep26-lot-reagent-verif-panel";
import { PulseFieldGelPfgeDialog } from "./pulse-field-gel-pfge-dialog";
import { TheophyllinePkInfusionDialog } from "./theophylline-pk-infusion-dialog";
import { PowerKappaDonnerPanel } from "./power-kappa-donner-panel";
import { ClsiEp10PrelimEvalPanel } from "./clsi-ep10-prelim-eval-panel";
import { IsothermalLampPrimerMixDialog } from "./isothermal-lamp-primer-mix-dialog";
import { MethotrexateLeucovorinPkDialog } from "./methotrexate-leucovorin-pk-dialog";
import { CochranCOutlierVarPanel } from "./cochran-c-outlier-var-panel";
import { ClsiEp27ErrorGridPanel } from "./clsi-ep27-error-grid-panel";
import { HistologyParaffinFixationDialog } from "./histology-paraffin-fixation-dialog";
import { CarbamazepineAutoinductionPkDialog } from "./carbamazepine-autoinduction-pk-dialog";
import { WilcoxonPrattZeroPanel } from "./wilcoxon-pratt-zero-panel";
import { ClsiEp23QcPlanRiskPanel } from "./clsi-ep23-qc-plan-risk-panel";
import { EmsaGelShiftKdDialog } from "./emsa-gel-shift-kd-dialog";
import { ValproateFreeFractionPkDialog } from "./valproate-free-fraction-pk-dialog";
import { HartleyFmaxVariancePanel } from "./hartley-fmax-variance-panel";
import { ClsiEp37CommutableRmPanel } from "./clsi-ep37-commutable-rm-panel";
import { RibosomeProfilingRpkmDialog } from "./ribosome-profiling-rpkm-dialog";
import { TacrolimusTroughPkDialog } from "./tacrolimus-trough-pk-dialog";
import { BuishandRangeChangepointPanel } from "./buishand-range-changepoint-panel";
import { ClsiC28PartitionHarrisPanel } from "./clsi-c28-partition-harris-panel";
import { SingleCellMultipletPoissonDialog } from "./single-cell-multiplet-poisson-dialog";
import { CyclosporineC0C2PkDialog } from "./cyclosporine-c0-c2-pk-dialog";
import { SnQnRousseeuwScalePanel } from "./sn-qn-rousseeuw-scale-panel";
import { ClsiEp32MetrologicalTracePanel } from "./clsi-ep32-metrological-trace-panel";
import { YeastTetradDissectionDialog } from "./yeast-tetrad-dissection-dialog";
import { HeparinAntiXaDosingDialog } from "./heparin-anti-xa-dosing-dialog";
import { TukeyTrimeanMidhingePanel } from "./tukey-trimean-midhinge-panel";
import { OBrienRankSumPanel } from "./o-brien-rank-sum-panel";
import { PhageLambdaPackagingDialog } from "./phage-lambda-packaging-dialog";
import { WarfarinInrMaintenanceDialog } from "./warfarin-inr-maintenance-dialog";
import { KlotzNormalScoresScalePanel } from "./klotz-normal-scores-scale-panel";
import { ClsiEp30CommutableCalPanel } from "./clsi-ep30-commutable-cal-panel";
import { DnaFootprintingDnaseDialog } from "./dna-footprinting-dnase-dialog";
import { SirolimusEverolimusPkDialog } from "./sirolimus-everolimus-pk-dialog";
import { SpearmanFootruleRankPanel } from "./spearman-footrule-rank-panel";
import { ClsiEp29TraceabilityPanel } from "./clsi-ep29-traceability-panel";
import { CrisprPrimePegRnaDialog } from "./crispr-prime-peg-rna-dialog";
import { VoriconazoleCyp2c19PkDialog } from "./voriconazole-cyp2c19-pk-dialog";
import { AbbeVonNeumannRatioPanel } from "./abbe-von-neumann-ratio-panel";
import { BlomqvistBetaMedialPanel } from "./blomqvist-beta-medial-panel";
import { CutAndRunTagDialog } from "./cut-and-run-tag-dialog";
import { BusulfanAucConditioningDialog } from "./busulfan-auc-conditioning-dialog";
import { DoornikHansenNormalityPanel } from "./doornik-hansen-normality-panel";
import { ClsiEp39SurrogateSamplePanel } from "./clsi-ep39-surrogate-sample-panel";
import { LongReadN50NanoporeDialog } from "./long-read-n50-nanopore-dialog";
import { LinezolidTdmPkDialog } from "./linezolid-tdm-pk-dialog";
import { KendallTauAExactPanel } from "./kendall-tau-a-exact-panel";
import { ClsiEp31VerificationPanel } from "./clsi-ep31-verification-panel";
import { InSituHybridizationIshDialog } from "./in-situ-hybridization-ish-dialog";
import { MycophenolateMpaAucDialog } from "./mycophenolate-mpa-auc-dialog";
import { LillieforsKsNormalPanel } from "./lilliefors-ks-normal-panel";
import { ClsiEp16UncertaintyPanel } from "./clsi-ep16-uncertainty-panel";
import { ClipSeqCrosslinkDialog } from "./clip-seq-crosslink-dialog";
import { AmikacinIntervalPkDialog } from "./amikacin-interval-pk-dialog";
import { KolmogorovSmirnovTwoPanel } from "./kolmogorov-smirnov-two-panel";
import { ClsiEp19MethodEvalPanel } from "./clsi-ep19-method-eval-panel";
import { HiCContactMatrixDialog } from "./hi-c-contact-matrix-dialog";
import { MeropenemExtendedInfusionDialog } from "./meropenem-extended-infusion-dialog";
import { BrierSkillScorePanel } from "./brier-skill-score-panel";
import { WestgardMultiRuleQcPanel } from "./westgard-multi-rule-qc-panel";
import { SpatialVisiumSpotDialog } from "./spatial-visium-spot-dialog";
import { GanciclovirValganciclovirPkDialog } from "./ganciclovir-valganciclovir-pk-dialog";
import { EwmaControlLimitsPanel } from "./ewma-control-limits-panel";
import { ClsiEp22RiskMitigationPanel } from "./clsi-ep22-risk-mitigation-panel";
import { RnaScopeSmfishDialog } from "./rna-scope-smfish-dialog";
import { ColistinCbaPkDosingDialog } from "./colistin-cba-pk-dosing-dialog";
import { TerryHoeffdingScoresPanel } from "./terry-hoeffding-scores-panel";
import { ClsiEp18RiskControlPanel } from "./clsi-ep18-risk-control-panel";
import { MerfishSeqfishPanelDialog } from "./merfish-seqfish-panel-dialog";
import { PosaconazoleItraconazolePkDialog } from "./posaconazole-itraconazole-pk-dialog";
import { BowmanShentonNormalityPanel } from "./bowman-shenton-normality-panel";
import { TaroneWareLogrankPanel } from "./tarone-ware-logrank-panel";
import { RiboseqCodonPeriodicityDialog } from "./riboseq-codon-periodicity-dialog";
import { CefepimePkpdFtMicDialog } from "./cefepime-pkpd-ft-mic-dialog";
import { HenzeZirklerNormalityPanel } from "./henze-zirkler-normality-panel";
import { PetoPrenticeLogrankPanel } from "./peto-prentice-logrank-panel";
import { MnaseSeqNucleosomeDialog } from "./mnase-seq-nucleosome-dialog";
import { DaptomycinAucPkDosingDialog } from "./daptomycin-auc-pk-dosing-dialog";
import { RoystonMvnNormalityPanel } from "./royston-mvn-normality-panel";
import { BhattacharyyaDistanceCalcPanel } from "./bhattacharyya-distance-calc-panel";
import { GroSeqNascentRnaDialog } from "./gro-seq-nascent-rna-dialog";
import { PiperacillinTazoPkpdDialog } from "./piperacillin-tazo-pkpd-dialog";
import { GehanBreslowWilcoxonPanel } from "./gehan-breslow-wilcoxon-panel";
import { HellingerDistanceCalcPanel } from "./hellinger-distance-calc-panel";
import { RipSeqRnaIpDialog } from "./rip-seq-rna-ip-dialog";
import { FlucytosineTdmPkDialog } from "./flucytosine-tdm-pk-dialog";
import { Wasserstein1dDistancePanel } from "./wasserstein-1d-distance-panel";
import { ClsiEp20ErrorBudgetPanel } from "./clsi-ep20-error-budget-panel";
import { ProSeqRunonDialog } from "./pro-seq-runon-dialog";
import { IsoniazidRifampinTdmDialog } from "./isoniazid-rifampin-tdm-dialog";
import { JensenShannonDivergencePanel } from "./jensen-shannon-divergence-panel";
import { ClsiEp33DriftVerifyPanel } from "./clsi-ep33-drift-verify-panel";
import { CageseqTssEnrichmentDialog } from "./cageseq-tss-enrichment-dialog";
import { CeftazidimeAvibactamPkDialog } from "./ceftazidime-avibactam-pk-dialog";
import { EnergyDistanceTwoSamplePanel } from "./energy-distance-two-sample-panel";
import { TotalVariationDistancePanel } from "./total-variation-distance-panel";
import { DamidSeqLaminaDialog } from "./damid-seq-lamina-dialog";
import { EthambutolPyrazinamidePkDialog } from "./ethambutol-pyrazinamide-pk-dialog";
import { KullbackLeiblerDiscretePanel } from "./kullback-leibler-discrete-panel";
import { MmdRbfTwoSamplePanel } from "./mmd-rbf-two-sample-panel";
import { BrduSeqReplicationDialog } from "./brdu-seq-replication-dialog";
import { AztreonamRenalPkpdDialog } from "./aztreonam-renal-pkpd-dialog";
import { CochranArmitageExactPanel } from "./cochran-armitage-exact-panel";
import { ChiSquareDivergencePanel } from "./chi-square-divergence-panel";
import { ChripSeqRnaChromatinDialog } from "./chrip-seq-rna-chromatin-dialog";
import { ErtapenemRenalPkpdDialog } from "./ertapenem-renal-pkpd-dialog";
import { RenyiEntropyDiscretePanel } from "./renyi-entropy-discrete-panel";
import { ClsiEp08LinearityCheckPanel } from "./clsi-ep08-linearity-check-panel";
import { DrpSeqRnaPolDialog } from "./drp-seq-rna-pol-dialog";
import { CeftolozaneTazoPkpdDialog } from "./ceftolozane-tazo-pkpd-dialog";
import { TsallisEntropyDiscretePanel } from "./tsallis-entropy-discrete-panel";
import { JeffreysDivergenceCalcPanel } from "./jeffreys-divergence-calc-panel";
import { TtSeqNascentDialog } from "./tt-seq-nascent-dialog";
import { TeicoplaninTroughPkDialog } from "./teicoplanin-trough-pk-dialog";
import { AlphaDivergenceDiscretePanel } from "./alpha-divergence-discrete-panel";
import { Chao1RichnessEstimatorPanel } from "./chao1-richness-estimator-panel";
import { SlamSeqT2cDialog } from "./slam-seq-t2c-dialog";
import { MicafunginPkDosingDialog } from "./micafungin-pk-dosing-dialog";
import { RenyiDivergenceDiscretePanel } from "./renyi-divergence-discrete-panel";
import { MorisitaHornOverlapPanel } from "./morisita-horn-overlap-panel";
import { BruSeqPulseDialog } from "./bru-seq-pulse-dialog";
import { AnidulafunginPkDosingDialog } from "./anidulafungin-pk-dosing-dialog";
import { TsallisDivergenceDiscretePanel } from "./tsallis-divergence-discrete-panel";
import { GoodTuringCoveragePanel } from "./good-turing-coverage-panel";
import { DripSeqRloopDialog } from "./drip-seq-rloop-dialog";
import { CaspofunginPkDosingDialog } from "./caspofungin-pk-dosing-dialog";
import { BergerParkerDominancePanel } from "./berger-parker-dominance-panel";
import { CanberraDistanceCalcPanel } from "./canberra-distance-calc-panel";
import { MedipSeqIpDialog } from "./medip-seq-ip-dialog";
import { TrimethoprimSmxPkDialog } from "./trimethoprim-smx-pk-dialog";
import { PielouEvennessCalcPanel } from "./pielou-evenness-calc-panel";
import { CosineSimilarityCalcPanel } from "./cosine-similarity-calc-panel";
import { HmedipSeq5hmcDialog } from "./hmedip-seq-5hmc-dialog";
import { MetronidazolePkDosingDialog } from "./metronidazole-pk-dosing-dialog";
import { MargalefMenhinickRichnessPanel } from "./margalef-menhinick-richness-panel";
import { SorensenDiceOverlapPanel } from "./sorensen-dice-overlap-panel";
import { EmSeqConversionDialog } from "./em-seq-conversion-dialog";
import { DoxycyclinePkDosingDialog } from "./doxycycline-pk-dosing-dialog";
import { GiniSimpsonIndexPanel } from "./gini-simpson-index-panel";
import { ChebyshevDistanceCalcPanel } from "./chebyshev-distance-calc-panel";
import { OxbsSeq5mcDialog } from "./oxbs-seq-5mc-dialog";
import { ClindamycinPkDosingDialog } from "./clindamycin-pk-dosing-dialog";
import { OchiaiSimilarityIndexPanel } from "./ochiai-similarity-index-panel";
import { KulczynskiSimilarityCalcPanel } from "./kulczynski-similarity-calc-panel";
import { RrbsSeqDigestDialog } from "./rrbs-seq-digest-dialog";
import { TigecyclinePkDosingDialog } from "./tigecycline-pk-dosing-dialog";
import { SimpsonEvennessCalcPanel } from "./simpson-evenness-calc-panel";
import { ManhattanDistanceCalcPanel } from "./manhattan-distance-calc-panel";
import { WgbsSeqDepthDialog } from "./wgbs-seq-depth-dialog";
import { TedizolidPkDosingDialog } from "./tedizolid-pk-dosing-dialog";
import { BrillouinDiversityCalcPanel } from "./brillouin-diversity-calc-panel";
import { HeipEvennessCalcPanel } from "./heip-evenness-calc-panel";
import { TabSeq5hmcDialog } from "./tab-seq-5hmc-dialog";
import { MinocyclinePkDosingDialog } from "./minocycline-pk-dosing-dialog";
import { McIntoshDiversityCalcPanel } from "./mcintosh-diversity-calc-panel";
import { CamargoEvennessCalcPanel } from "./camargo-evenness-calc-panel";
import { ParClipT2cDialog } from "./par-clip-t2c-dialog";
import { FidaxomicinPkDosingDialog } from "./fidaxomicin-pk-dosing-dialog";
import { RarefactionExpectedRichnessPanel } from "./rarefaction-expected-richness-panel";
import { Jackknife1RichnessEstPanel } from "./jackknife1-richness-est-panel";
import { EclipSeqInputDialog } from "./eclip-seq-input-dialog";
import { NitrofurantoinRenalPkDialog } from "./nitrofurantoin-renal-pk-dialog";
import { FisherAlphaDiversityPanel } from "./fisher-alpha-diversity-panel";
import { Chao2IncidenceRichnessPanel } from "./chao2-incidence-richness-panel";
import { IclipSeqCdnaDialog } from "./iclip-seq-cdna-dialog";
import { FosfomycinUtiPkDialog } from "./fosfomycin-uti-pk-dialog";
import { SmithWilsonEvennessPanel } from "./smith-wilson-evenness-panel";
import { Jackknife2RichnessEstPanel } from "./jackknife2-richness-est-panel";
import { NomeseqGpccDialog } from "./nomeseq-gpcc-dialog";
import { DalbavancinPkDosingDialog } from "./dalbavancin-pk-dosing-dialog";
import { HurlbertPieCalcPanel } from "./hurlbert-pie-calc-panel";
import { AceRichnessEstPanel } from "./ace-richness-est-panel";
import { MeripM6aPeakDialog } from "./merip-m6a-peak-dialog";
import { OritavancinPkDosingDialog } from "./oritavancin-pk-dosing-dialog";
import { BullaEvennessCalcPanel } from "./bulla-evenness-calc-panel";
import { IceIncidenceEstPanel } from "./ice-incidence-est-panel";
import { Ac4cSeqRedDialog } from "./ac4c-seq-red-dialog";
import { RifaximinHePkDialog } from "./rifaximin-he-pk-dialog";
import { SheldonEvennessCalcPanel } from "./sheldon-evenness-calc-panel";
import { WhittakerBetaDivPanel } from "./whittaker-beta-div-panel";
import { PsiseqCmcDialog } from "./psiseq-cmc-dialog";
import { TelavancinRenalPkDialog } from "./telavancin-renal-pk-dialog";
import { AlataloEvennessCalcPanel } from "./alatalo-evenness-calc-panel";
import { HarrisonBetaTurnPanel } from "./harrison-beta-turn-panel";
import { M1aSeqRtDialog } from "./m1a-seq-rt-dialog";
import { PlazomicinTdmPkDialog } from "./plazomicin-tdm-pk-dialog";
import { MolinariEvennessCalcPanel } from "./molinari-evenness-calc-panel";
import { WilliamsBetaTurnPanel } from "./williams-beta-turn-panel";
import { M7gSeqAlkDialog } from "./m7g-seq-alk-dialog";
import { EravacyclinePkDosingDialog } from "./eravacycline-pk-dosing-dialog";
import { KvalsethEvennessCalcPanel } from "./kvalseth-evenness-calc-panel";
import { LennonBetaSimPanel } from "./lennon-beta-sim-panel";
import { InosineSeqIceDialog } from "./inosine-seq-ice-dialog";
import { OmadacyclinePkDosingDialog } from "./omadacycline-pk-dosing-dialog";
import { RoutledgeBetaDivPanel } from "./routledge-beta-div-panel";
import { BaselgaBetaNesPanel } from "./baselga-beta-nes-panel";
import { Hm5cSeqBsDialog } from "./hm5c-seq-bs-dialog";
import { LefamulinPkDosingDialog } from "./lefamulin-pk-dosing-dialog";
import { CodyBetaTurnPanel } from "./cody-beta-turn-panel";
import { PiankaNicheOverlapPanel } from "./pianka-niche-overlap-panel";
import { M6amSeqDialog } from "./m6am-seq-dialog";
import { BedaquilinePkDosingDialog } from "./bedaquiline-pk-dosing-dialog";
import { SchoenerNicheOverlapPanel } from "./schoener-niche-overlap-panel";
import { RenkonenPercentSimPanel } from "./renkonen-percent-sim-panel";
import { F5cSeqRedDialog } from "./f5c-seq-red-dialog";
import { DelamanidPkDosingDialog } from "./delamanid-pk-dosing-dialog";
import { SteinhausSimCalcPanel } from "./steinhaus-sim-calc-panel";
import { PattenEvennessCalcPanel } from "./patten-evenness-calc-panel";
import { F5uSeqDialog } from "./f5u-seq-dialog";
import { PretomanidPkDosingDialog } from "./pretomanid-pk-dosing-dialog";
import { ChordDistanceCalcPanel } from "./chord-distance-calc-panel";
import { RuzickaSimCalcPanel } from "./ruzicka-sim-calc-panel";
import { TapsSeq5mcDialog } from "./taps-seq-5mc-dialog";
import { ClofaziminePkDosingDialog } from "./clofazimine-pk-dosing-dialog";
import { TanimotoSimCalcPanel } from "./tanimoto-sim-calc-panel";
import { CzekanowskiSimCalcPanel } from "./czekanowski-sim-calc-panel";
import { GlcSeq5hmcDialog } from "./glc-seq-5hmc-dialog";
import { CycloserinePkDosingDialog } from "./cycloserine-pk-dosing-dialog";
import { MagurranAlphaDivPanel } from "./magurran-alpha-div-panel";
import { SimberloffRarefactionPanel } from "./simberloff-rarefaction-panel";
import { DnamModEnrichmentDialog } from "./dnam-mod-enrichment-dialog";
import { EthionamidePkDosingDialog } from "./ethionamide-pk-dosing-dialog";
import { RaoQuadraticEntropyPanel } from "./rao-quadratic-entropy-panel";
import { JaccardBetaTurnPanel } from "./jaccard-beta-turn-panel";
import { BisSeqMethylQcDialog } from "./bis-seq-methyl-qc-dialog";
import { ProthionamidePkDosingDialog } from "./prothionamide-pk-dosing-dialog";
import { HornOverlapIndexPanel } from "./horn-overlap-index-panel";
import { SoergelDistanceCalcPanel } from "./soergel-distance-calc-panel";
import { DipSeq5hmcDialog } from "./dip-seq-5hmc-dialog";
import { TerizidonePkDosingDialog } from "./terizidone-pk-dosing-dialog";
import { KulczynskiDistCalcPanel } from "./kulczynski-dist-calc-panel";
import { MountfordSimCalcPanel } from "./mountford-sim-calc-panel";
import { SmfSeqFootprintDialog } from "./smf-seq-footprint-dialog";
import { CapreomycinPkDosingDialog } from "./capreomycin-pk-dosing-dialog";
import { BrayCurtisDissimPanel } from "./bray-curtis-dissim-panel";
import { SorensenBetaTurnPanel } from "./sorensen-beta-turn-panel";
import { ChipExoPeakDialog } from "./chip-exo-peak-dialog";
import { KanamycinTbPkDosingDialog } from "./kanamycin-tb-pk-dosing-dialog";
import { DiceDistanceCalcPanel } from "./dice-distance-calc-panel";
import { GowersDistanceCalcPanel } from "./gowers-distance-calc-panel";
import { DamidSeqEnrichDialog } from "./damid-seq-enrich-dialog";
import { PasTbPkDosingDialog } from "./pas-tb-pk-dosing-dialog";
import { RogersTanimotoSimPanel } from "./rogers-tanimoto-sim-panel";
import { RusselRaoSimPanel } from "./russel-rao-sim-panel";
import { MnaseSeqNucDialog } from "./mnase-seq-nuc-dialog";
import { MoxifloxacinTbPkDosingDialog } from "./moxifloxacin-tb-pk-dosing-dialog";
import { SokalMichenerSimPanel } from "./sokal-michener-sim-panel";
import { YuleQAssociationPanel } from "./yule-q-association-panel";
import { ChipSeqPeakQcDialog } from "./chip-seq-peak-qc-dialog";
import { LevofloxacinTbPkDosingDialog } from "./levofloxacin-tb-pk-dosing-dialog";
import { SokalSneathSimPanel } from "./sokal-sneath-sim-panel";
import { PhiBinaryCorrPanel } from "./phi-binary-corr-panel";
import { CutntagPeakQcDialog } from "./cutntag-peak-qc-dialog";
import { PyzTbPkDosingDialog } from "./pyz-tb-pk-dosing-dialog";
import { BaroniUrbaniBuserPanel } from "./baroni-urbani-buser-panel";
import { HamannSimCalcPanel } from "./hamann-sim-calc-panel";
import { FaireSeqEnrichDialog } from "./faire-seq-enrich-dialog";
import { RifabutinTbPkDosingDialog } from "./rifabutin-tb-pk-dosing-dialog";
import { OchiaiBinarySimPanel } from "./ochiai-binary-sim-panel";
import { JaccardBinaryDistPanel } from "./jaccard-binary-dist-panel";
import { DnaseHsPeakQcDialog } from "./dnase-hs-peak-qc-dialog";
import { RifapentineTbPkDosingDialog } from "./rifapentine-tb-pk-dosing-dialog";
import { YuleYColligationPanel } from "./yule-y-colligation-panel";
import { SokalSneath2SimPanel } from "./sokal-sneath2-sim-panel";
import { AtacMitoQcCalcDialog } from "./atac-mito-qc-calc-dialog";
import { EthambutolTbPkDosingDialog } from "./ethambutol-tb-pk-dosing-dialog";
import { KulczynskiBinarySimPanel } from "./kulczynski-binary-sim-panel";
import { BraunBlanquetSimPanel } from "./braun-blanquet-sim-panel";
import { ProSeqPauseQcDialog } from "./pro-seq-pause-qc-dialog";
import { IsoniazidTbPkDosingDialog } from "./isoniazid-tb-pk-dosing-dialog";
import { SimpsonBetaDivPanel } from "./simpson-beta-div-panel";
import { AnderbergDissimPanel } from "./anderberg-dissim-panel";
import { GroSeqRunonQcDialog } from "./gro-seq-runon-qc-dialog";
import { RifampinTbPkDosingDialog } from "./rifampin-tb-pk-dosing-dialog";
import { ForbesAssocIndexPanel } from "./forbes-assoc-index-panel";
import { SokalSneath4SimPanel } from "./sokal-sneath4-sim-panel";
import { TtSeqLabelingQcDialog } from "./tt-seq-labeling-qc-dialog";
import { StreptomycinTbPkDosingDialog } from "./streptomycin-tb-pk-dosing-dialog";
import { MichaelBinarySimPanel } from "./michael-binary-sim-panel";
import { ColeAssocIndexPanel } from "./cole-assoc-index-panel";
import { NetSeqPol2QcDialog } from "./net-seq-pol2-qc-dialog";
import { AmikacinNtmPkDosingDialog } from "./amikacin-ntm-pk-dosing-dialog";
import { SokalSneath5SimPanel } from "./sokal-sneath5-sim-panel";
import { PeirceSkillIndexPanel } from "./peirce-skill-index-panel";
import { SlamSeqConvQcDialog } from "./slam-seq-conv-qc-dialog";
import { ClarithromycinNtmPkDosingDialog } from "./clarithromycin-ntm-pk-dosing-dialog";
import { GilbertSkillIndexPanel } from "./gilbert-skill-index-panel";
import { HeidkeSkillIndexPanel } from "./heidke-skill-index-panel";
import { IcshapeRnaQcDialog } from "./icshape-rna-qc-dialog";
import { AzithromycinNtmPkDosingDialog } from "./azithromycin-ntm-pk-dosing-dialog";
import { DoolittleSkillIndexPanel } from "./doolittle-skill-index-panel";
import { SokalSneath3SimPanel } from "./sokal-sneath3-sim-panel";
import { StartSeqTssQcDialog } from "./start-seq-tss-qc-dialog";
import { ImipenemNtmPkDosingDialog } from "./imipenem-ntm-pk-dosing-dialog";
import { PipetteAccuracyQcDialog } from "./pipette-accuracy-qc-dialog";
import { AliquotFreezeThawPlannerDialog } from "./aliquot-freeze-thaw-planner-dialog";
import { ConductivityTdsWaterQcDialog } from "./conductivity-tds-water-qc-dialog";
import { BalanceMinimumWeightQcDialog } from "./balance-minimum-weight-qc-dialog";
import { AucDoseClearanceCheckDialog } from "./auc-dose-clearance-check-dialog";
import { TabletSplittingDoseCheckDialog } from "./tablet-splitting-dose-check-dialog";
import { DoseBandingCheckDialog } from "./dose-banding-check-dialog";
import { VialWastageCheckDialog } from "./vial-wastage-check-dialog";
import { MeanArterialPressureCheckDialog } from "./mean-arterial-pressure-check-dialog";
import { UrineOutputOliguriaCheckDialog } from "./urine-output-oliguria-check-dialog";
import { BmiAdultClassCheckDialog } from "./bmi-adult-class-check-dialog";
import { OxygenationIndexCheckDialog } from "./oxygenation-index-check-dialog";
import { DiagnosticLikelihoodRatioCheckDialog } from "./diagnostic-likelihood-ratio-check-dialog";
import { CoefficientVariationCheckDialog } from "./coefficient-variation-check-dialog";
import { PercentChangeFoldCheckDialog } from "./percent-change-fold-check-dialog";
import { ZscoreReferenceCheckDialog } from "./zscore-reference-check-dialog";
import { AgarPlateColonyCountCheckDialog } from "./agar-plate-colony-count-check-dialog";
import { StockSolutionDilutionCheckDialog } from "./stock-solution-dilution-check-dialog";
import { SoluteMolarityMassCheckDialog } from "./solute-molarity-mass-check-dialog";
import { PercentSolutionWvCheckDialog } from "./percent-solution-wv-check-dialog";
import { DropFactorCheckDialog } from "./drop-factor-check-dialog";
import { HalfLifeDecayCheckDialog } from "./half-life-decay-check-dialog";
import { LoadingDoseVdCheckDialog } from "./loading-dose-vd-check-dialog";
import { MaintenanceDoseRateCheckDialog } from "./maintenance-dose-rate-check-dialog";
import { BodySurfaceAreaCheckDialog } from "./body-surface-area-check-dialog";
import { IdealBodyWeightCheckDialog } from "./ideal-body-weight-check-dialog";
import { WaistHeightRatioCheckDialog } from "./waist-height-ratio-check-dialog";
import { BasalMetabolicRateCheckDialog } from "./basal-metabolic-rate-check-dialog";
import { OddsRatio2x2CheckDialog } from "./odds-ratio-2x2-check-dialog";
import { RiskDifferenceNntCheckDialog } from "./risk-difference-nnt-check-dialog";
import { PooledVarianceCheckDialog } from "./pooled-variance-check-dialog";
import { ConfidenceIntervalMeanCheckDialog } from "./confidence-interval-mean-check-dialog";
import { CentrifugeRcfRpmCheckDialog } from "./centrifuge-rcf-rpm-check-dialog";
import { BeerLambertAbsorbanceCheckDialog } from "./beer-lambert-absorbance-check-dialog";
import { PcrMastermixVolumeCheckDialog } from "./pcr-mastermix-volume-check-dialog";
import { TitrationMolarityCheckDialog } from "./titration-molarity-check-dialog";
import { InfusionRateMlhrCheckDialog } from "./infusion-rate-mlhr-check-dialog";
import { DosePerKgCheckDialog } from "./dose-per-kg-check-dialog";
import { ExtractionRatioCheckDialog } from "./extraction-ratio-check-dialog";
import { TherapeuticIndexCheckDialog } from "./therapeutic-index-check-dialog";
import { CorrectedCalciumCheckDialog } from "./corrected-calcium-check-dialog";
import { CorrectedSodiumGlucoseCheckDialog } from "./corrected-sodium-glucose-check-dialog";
import { CardiacOutputStrokeVolumeCheckDialog } from "./cardiac-output-stroke-volume-check-dialog";
import { TargetHeartRateCheckDialog } from "./target-heart-rate-check-dialog";
import { StandardErrorMeanCheckDialog } from "./standard-error-mean-check-dialog";
import { PercentErrorCheckDialog } from "./percent-error-check-dialog";
import { WeightedMeanCheckDialog } from "./weighted-mean-check-dialog";
import { LinearInterpolationCheckDialog } from "./linear-interpolation-check-dialog";
import { CellSeedingDensityCheckDialog } from "./cell-seeding-density-check-dialog";
import { DnaAmountPmolCheckDialog } from "./dna-amount-pmol-check-dialog";
import { GelAgaroseMassCheckDialog } from "./gel-agarose-mass-check-dialog";
import { AntibioticStockVolumeCheckDialog } from "./antibiotic-stock-volume-check-dialog";
import { FreeDrugConcentrationCheckDialog } from "./free-drug-concentration-check-dialog";
import { ReceptorOccupancyCheckDialog } from "./receptor-occupancy-check-dialog";
import { SteadyStateConcentrationCheckDialog } from "./steady-state-concentration-check-dialog";
import { PercentInhibitionCheckDialog } from "./percent-inhibition-check-dialog";
import { BunCreatinineRatioCheckDialog } from "./bun-creatinine-ratio-check-dialog";
import { UrineOutputRateCheckDialog } from "./urine-output-rate-check-dialog";
import { ShockIndexCheckDialog } from "./shock-index-check-dialog";
import { WeightChangePercentCheckDialog } from "./weight-change-percent-check-dialog";
import { GeometricMeanCheckDialog } from "./geometric-mean-check-dialog";
import { HarmonicMeanCheckDialog } from "./harmonic-mean-check-dialog";
import { RootMeanSquareCheckDialog } from "./root-mean-square-check-dialog";
import { CoefficientDeterminationCheckDialog } from "./coefficient-determination-check-dialog";
import { CultureMediaVolumeCheckDialog } from "./culture-media-volume-check-dialog";
import { GlycerolStockPercentCheckDialog } from "./glycerol-stock-percent-check-dialog";
import { ProteinLoadingMassCheckDialog } from "./protein-loading-mass-check-dialog";
import { GelLoadingDyeVolumeCheckDialog } from "./gel-loading-dye-volume-check-dialog";
import { DoseIntervalFrequencyCheckDialog } from "./dose-interval-frequency-check-dialog";
import { TabletTotalDoseCheckDialog } from "./tablet-total-dose-check-dialog";
import { MgmlUgmlConcentrationCheckDialog } from "./mgml-ugml-concentration-check-dialog";
import { DailyDoseTotalCheckDialog } from "./daily-dose-total-check-dialog";
import { FluidBalanceNetCheckDialog } from "./fluid-balance-net-check-dialog";
import { RespiratoryPeriodCheckDialog } from "./respiratory-period-check-dialog";
import { TemperatureFahrenheitCelsiusCheckDialog } from "./temperature-fahrenheit-celsius-check-dialog";
import { StepCountDistanceCheckDialog } from "./step-count-distance-check-dialog";
import { MidrangeCheckDialog } from "./midrange-check-dialog";
import { RangeWidthCheckDialog } from "./range-width-check-dialog";
import { OddsFromProbabilityCheckDialog } from "./odds-from-probability-check-dialog";
import { InterquartileRangeCheckDialog } from "./interquartile-range-check-dialog";
import { CellSuspensionVolumeCheckDialog } from "./cell-suspension-volume-check-dialog";
import { SampleDilutionFactorCheckDialog } from "./sample-dilution-factor-check-dialog";
import { GelWellVolumeCheckDialog } from "./gel-well-volume-check-dialog";
import { RnaYieldPerMillionCellsCheckDialog } from "./rna-yield-per-million-cells-check-dialog";
import { InfusionTotalVolumeCheckDialog } from "./infusion-total-volume-check-dialog";
import { SurfaceAreaDoseTotalCheckDialog } from "./surface-area-dose-total-check-dialog";
import { AucTrapezoidSegmentCheckDialog } from "./auc-trapezoid-segment-check-dialog";
import { PercentRemainingCheckDialog } from "./percent-remaining-check-dialog";
import { HeartRatePeriodCheckDialog } from "./heart-rate-period-check-dialog";
import { ProteinCalorieGramsCheckDialog } from "./protein-calorie-grams-check-dialog";
import { SleepCycleDurationCheckDialog } from "./sleep-cycle-duration-check-dialog";
import { HydrationRateCheckDialog } from "./hydration-rate-check-dialog";
import { SdVarianceCheckDialog } from "./sd-variance-check-dialog";
import { ProportionPercentCheckDialog } from "./proportion-percent-check-dialog";
import { SumOfSquaresMeanCheckDialog } from "./sum-of-squares-mean-check-dialog";
import { ExpectedCountProportionCheckDialog } from "./expected-count-proportion-check-dialog";
import { IncubationTotalDurationCheckDialog } from "./incubation-total-duration-check-dialog";
import { CellViabilityPercentCheckDialog } from "./cell-viability-percent-check-dialog";
import { DnaConcentrationA260CheckDialog } from "./dna-concentration-a260-check-dialog";
import { GelRunDistanceCheckDialog } from "./gel-run-distance-check-dialog";
import { VolumeDistributionCheckDialog } from "./volume-distribution-check-dialog";
import { EliminationRateConstantCheckDialog } from "./elimination-rate-constant-check-dialog";
import { BioavailabilityPercentCheckDialog } from "./bioavailability-percent-check-dialog";
import { PeakTroughRatioCheckDialog } from "./peak-trough-ratio-check-dialog";
import { PulsePressureCheckDialog } from "./pulse-pressure-check-dialog";
import { MinuteVentilationCheckDialog } from "./minute-ventilation-check-dialog";
import { WaterIntakePerKgCheckDialog } from "./water-intake-per-kg-check-dialog";
import { SleepEfficiencyPercentCheckDialog } from "./sleep-efficiency-percent-check-dialog";
import { FRatioVariancesCheckDialog } from "./f-ratio-variances-check-dialog";
import { DegreesFreedomTwoSampleCheckDialog } from "./degrees-freedom-two-sample-check-dialog";
import { SampleTotalGroupsCheckDialog } from "./sample-total-groups-check-dialog";
import { VarianceMeanRatioCheckDialog } from "./variance-mean-ratio-check-dialog";
import { AliquotCountCheckDialog } from "./aliquot-count-check-dialog";
import { GelBufferVolumeCheckDialog } from "./gel-buffer-volume-check-dialog";
import { ProteinYieldPerLitreCheckDialog } from "./protein-yield-per-litre-check-dialog";
import { PlasmidMassPerReactionCheckDialog } from "./plasmid-mass-per-reaction-check-dialog";
import { HalfLifeCountCheckDialog } from "./half-life-count-check-dialog";
import { DrugAmountPerVialCheckDialog } from "./drug-amount-per-vial-check-dialog";
import { CumulativeDoseCheckDialog } from "./cumulative-dose-check-dialog";
import { WeightBasedInfusionRateCheckDialog } from "./weight-based-infusion-rate-check-dialog";
import { AnkleBrachialIndexCheckDialog } from "./ankle-brachial-index-check-dialog";
import { WaistHipRatioCheckDialog } from "./waist-hip-ratio-check-dialog";
import { HeartRateReserveCheckDialog } from "./heart-rate-reserve-check-dialog";
import { EjectionFractionPercentCheckDialog } from "./ejection-fraction-percent-check-dialog";
import { MarginOfErrorCheckDialog } from "./margin-of-error-check-dialog";
import { VarianceOfMeanCheckDialog } from "./variance-of-mean-check-dialog";
import { PercentileRankPercentCheckDialog } from "./percentile-rank-percent-check-dialog";
import { TStatisticMeanDifferenceCheckDialog } from "./t-statistic-mean-difference-check-dialog";
import { CultureFlaskCountCheckDialog } from "./culture-flask-count-check-dialog";
import { DnaMassPerLaneCheckDialog } from "./dna-mass-per-lane-check-dialog";
import { EnzymeUnitsPerReactionCheckDialog } from "./enzyme-units-per-reaction-check-dialog";
import { AntibodyMassPerSampleCheckDialog } from "./antibody-mass-per-sample-check-dialog";
import { ExposurePerDoseCheckDialog } from "./exposure-per-dose-check-dialog";
import { MedicationCourseDaysCheckDialog } from "./medication-course-days-check-dialog";
import { InfusionBagCountCheckDialog } from "./infusion-bag-count-check-dialog";
import { ClearancePerKgCheckDialog } from "./clearance-per-kg-check-dialog";
import { BodyFatMassCheckDialog } from "./body-fat-mass-check-dialog";
import { CalorieDeficitTotalCheckDialog } from "./calorie-deficit-total-check-dialog";
import { ExerciseSessionTotalDurationCheckDialog } from "./exercise-session-total-duration-check-dialog";
import { ProteinIntakePerKgCheckDialog } from "./protein-intake-per-kg-check-dialog";
import { MeanFromTotalCheckDialog } from "./mean-from-total-check-dialog";
import { ConfidenceIntervalWidthCheckDialog } from "./confidence-interval-width-check-dialog";
import { ResidualValueCheckDialog } from "./residual-value-check-dialog";
import { SlopeRiseRunCheckDialog } from "./slope-rise-run-check-dialog";
import { PrimerMassPerReactionCheckDialog } from "./primer-mass-per-reaction-check-dialog";
import { CentrifugeTubeCountCheckDialog } from "./centrifuge-tube-count-check-dialog";
import { SequencingTotalBasesCheckDialog } from "./sequencing-total-bases-check-dialog";
import { BufferSaltMassCheckDialog } from "./buffer-salt-mass-check-dialog";
import { InfusionDurationCheckDialog } from "./infusion-duration-check-dialog";
import { TabletTotalStrengthCheckDialog } from "./tablet-total-strength-check-dialog";
import { DoseIntervalCountCheckDialog } from "./dose-interval-count-check-dialog";
import { BioavailabilityAbsorbedDoseCheckDialog } from "./bioavailability-absorbed-dose-check-dialog";
import { LeanMassFromFatCheckDialog } from "./lean-mass-from-fat-check-dialog";
import { StepTotalDistanceCheckDialog } from "./step-total-distance-check-dialog";
import { SleepTotalMinutesCheckDialog } from "./sleep-total-minutes-check-dialog";
import { FluidIntakePerKgCheckDialog } from "./fluid-intake-per-kg-check-dialog";
import { VarianceFromStandardDeviationCheckDialog } from "./variance-from-standard-deviation-check-dialog";
import { RangeFromExtremesCheckDialog } from "./range-from-extremes-check-dialog";
import { StandardErrorFromSdCheckDialog } from "./standard-error-from-sd-check-dialog";
import { ZScoreValueCheckDialog } from "./z-score-value-check-dialog";
import { FaithBinarySimPanel } from "./faith-binary-sim-panel";
import { DennisAssocIndexPanel } from "./dennis-assoc-index-panel";
import { DmsMapseqQcDialog } from "./dms-mapseq-qc-dialog";
import { CefoxitinNtmPkDosingDialog } from "./cefoxitin-ntm-pk-dosing-dialog";
import { FossumAssocIndexPanel } from "./fossum-assoc-index-panel";
import { DigbyTetAssocPanel } from "./digby-tet-assoc-panel";
import { ParisDuplexQcDialog } from "./paris-duplex-qc-dialog";
import { CeftarolinePkDosingDialog } from "./ceftaroline-pk-dosing-dialog";
import { EyraudAssocIndexPanel } from "./eyraud-assoc-index-panel";
import { TetrachoricApproxBinaryPanel } from "./tetrachoric-approx-binary-panel";
import { KethoxalRnaQcDialog } from "./kethoxal-rna-qc-dialog";
import { PentamidinePkDosingDialog } from "./pentamidine-pk-dosing-dialog";
import { HammingBinaryDistPanel } from "./hamming-binary-dist-panel";
import { HolleyGuilfordGPanel } from "./holley-guilford-g-panel";
import { HiclipRnaQcDialog } from "./hiclip-rna-qc-dialog";
import { AtovaquonePkDosingDialog } from "./atovaquone-pk-dosing-dialog";
import { ScottPiBinaryPanel } from "./scott-pi-binary-panel";
import { BennettSAgreementPanel } from "./bennett-s-agreement-panel";
import { BlessDsbQcDialog } from "./bless-dsb-qc-dialog";
import { PyrimethaminePkDosingDialog } from "./pyrimethamine-pk-dosing-dialog";
import { StilesAssocIndexPanel } from "./stiles-assoc-index-panel";
import { TarwidBinaryAssocPanel } from "./tarwid-binary-assoc-panel";
import { GuideSeqOfftargetQcDialog } from "./guide-seq-offtarget-qc-dialog";
import { DapsonePkDosingDialog } from "./dapsone-pk-dosing-dialog";
import { McConnaugheySimPanel } from "./mcconnaughey-sim-panel";
import { AustinColwellSimPanel } from "./austin-colwell-sim-panel";
import { DigenomeSeqQcDialog } from "./digenome-seq-qc-dialog";
import { PrimaquinePkDosingDialog } from "./primaquine-pk-dosing-dialog";
import { SorgenfreiBinarySimPanel } from "./sorgenfrei-binary-sim-panel";
import { BangdiwalaBAgreementPanel } from "./bangdiwala-b-agreement-panel";
import { CircleSeqQcDialog } from "./circle-seq-qc-dialog";
import { ArtesunatePkDosingDialog } from "./artesunate-pk-dosing-dialog";
import { LoevingerHAssocPanel } from "./loevinger-h-assoc-panel";
import { FagerMcGowanSimPanel } from "./fager-mcgowan-sim-panel";
import { DiscoverSeqQcDialog } from "./discover-seq-qc-dialog";
import { MefloquinePkDosingDialog } from "./mefloquine-pk-dosing-dialog";
import { TverskyBinarySimPanel } from "./tversky-binary-sim-panel";
import { KuderRichardsonKr20Panel } from "./kuder-richardson-kr20-panel";
import { SiteSeqOfftargetQcDialog } from "./site-seq-offtarget-qc-dialog";
import { PraziquantelPkDosingDialog } from "./praziquantel-pk-dosing-dialog";
import { RogotGoldbergAgreementPanel } from "./rogot-goldberg-agreement-panel";
import { KuderRichardsonKr21Panel } from "./kuder-richardson-kr21-panel";
import { SblissDsbQcDialog } from "./sbliss-dsb-qc-dialog";
import { AlbendazolePkDosingDialog } from "./albendazole-pk-dosing-dialog";
import { GowerLegendreSimPanel } from "./gower-legendre-sim-panel";
import { CicchettiFeinsteinPposPanel } from "./cicchetti-feinstein-ppos-panel";
import { HtgtsTranslocQcDialog } from "./htgts-transloc-qc-dialog";
import { IvermectinPkDosingDialog } from "./ivermectin-pk-dosing-dialog";
import { PearsonHeronCosPanel } from "./pearson-heron-cos-panel";
import { JoreskogRhoRelPanel } from "./joreskog-rho-rel-panel";
import { DsbcaptureSeqQcDialog } from "./dsbcapture-seq-qc-dialog";
import { NitazoxanidePkDosingDialog } from "./nitazoxanide-pk-dosing-dialog";
import { FlanaganRulonRelPanel } from "./flanagan-rulon-rel-panel";
import { KristofThreePartRelPanel } from "./kristof-three-part-rel-panel";
import { BreakSeqDsbQcDialog } from "./break-seq-dsb-qc-dialog";
import { MiltefosinePkDosingDialog } from "./miltefosine-pk-dosing-dialog";
import { LivingstonK2RelPanel } from "./livingston-k2-rel-panel";
import { HolstiCoderAgreePanel } from "./holsti-coder-agree-panel";
import { GotisOfftargetQcDialog } from "./gotis-offtarget-qc-dialog";
import { BenznidazolePkDosingDialog } from "./benznidazole-pk-dosing-dialog";
import { RajuBetaRelPanel } from "./raju-beta-rel-panel";
import { PerreaultLeighIrPanel } from "./perreault-leigh-ir-panel";
import { UditasEditQcDialog } from "./uditas-edit-qc-dialog";
import { NifurtimoxPkDosingDialog } from "./nifurtimox-pk-dosing-dialog";
import { MosierCompositeRelPanel } from "./mosier-composite-rel-panel";
import { SwaminathanHambletonKPanel } from "./swaminathan-hambleton-k-panel";
import { CastSeqOfftargetQcDialog } from "./cast-seq-offtarget-qc-dialog";
import { TriclabendazolePkDosingDialog } from "./triclabendazole-pk-dosing-dialog";
import { AngoffSplitRelPanel } from "./angoff-split-rel-panel";
import { GilmerFeldtRelPanel } from "./gilmer-feldt-rel-panel";
import { PemSeqDsbQcDialog } from "./pem-seq-dsb-qc-dialog";
import { ParomomycinPkDosingDialog } from "./paromomycin-pk-dosing-dialog";
import { JamesDemareeRwgPanel } from "./james-demaree-rwg-panel";
import { BrownHauensteinAwgPanel } from "./brown-hauenstein-awg-panel";
import { IdlvCaptureQcDialog } from "./idlv-capture-qc-dialog";
import { SuraminPkDosingDialog } from "./suramin-pk-dosing-dialog";
import { KelleyTrueScorePanel } from "./kelley-true-score-panel";
import { LordBinomialSemPanel } from "./lord-binomial-sem-panel";
import { TagSeqOfftargetQcDialog } from "./tag-seq-offtarget-qc-dialog";
import { TinidazolePkDosingDialog } from "./tinidazole-pk-dosing-dialog";
import { CongerMultiKappaPanel } from "./conger-multi-kappa-panel";
import { SubkoviakSingleAdminPanel } from "./subkoviak-single-admin-panel";
import { ChangeSeqOfftargetQcDialog } from "./change-seq-offtarget-qc-dialog";
import { MebendazolePkDosingDialog } from "./mebendazole-pk-dosing-dialog";
import { LindellRwgStarPanel } from "./lindell-rwg-star-panel";
import { FinnRAgreementPanel } from "./finn-r-agreement-panel";
import { OneSeqOfftargetQcDialog } from "./one-seq-offtarget-qc-dialog";
import { SecnidazolePkDosingDialog } from "./secnidazole-pk-dosing-dialog";
import { CohenQCorrDiffPanel } from "./cohen-q-corr-diff-panel";
import { MengDepCorrPanel } from "./meng-dep-corr-panel";
import { TtissOfftargetQcDialog } from "./ttiss-offtarget-qc-dialog";
import { PyrantelPkDosingDialog } from "./pyrantel-pk-dosing-dialog";
import { ZouCorrDiffCiPanel } from "./zou-corr-diff-ci-panel";
import { BrennanPhiDependabilityPanel } from "./brennan-phi-dependability-panel";
import { RhampseqEditQcDialog } from "./rhampseq-edit-qc-dialog";
import { EflornithinePkDosingDialog } from "./eflornithine-pk-dosing-dialog";
import { TschuprowTContingencyPanel } from "./tschuprow-t-contingency-panel";
import { OrwinFailsafeNPanel } from "./orwin-failsafe-n-panel";
import { EndSeqDsbQcDialog } from "./end-seq-dsb-qc-dialog";
import { FexinidazolePkDosingDialog } from "./fexinidazole-pk-dosing-dialog";
import { FreemanThetaOrdinalPanel } from "./freeman-theta-ordinal-panel";
import { RosenthalBesdEffectPanel } from "./rosenthal-besd-effect-panel";
import { T7e1MismatchQcDialog } from "./t7e1-mismatch-qc-dialog";
import { DiethylcarbamazinePkDosingDialog } from "./diethylcarbamazine-pk-dosing-dialog";
import { CohenWChiEffectPanel } from "./cohen-w-chi-effect-panel";
import { HerfindahlHhiConcPanel } from "./herfindahl-hhi-conc-panel";
import { CutTagChromatinQcDialog } from "./cut-tag-chromatin-qc-dialog";
import { NiclosamidePkDosingDialog } from "./niclosamide-pk-dosing-dialog";
import { TheilUUncertaintyPanel } from "./theil-u-uncertainty-panel";
import { CohenFAnovaEffectPanel } from "./cohen-f-anova-effect-panel";
import { CutRunChromatinQcDialog } from "./cut-run-chromatin-qc-dialog";
import { ArtemetherLumefantrinePkDosingDialog } from "./artemether-lumefantrine-pk-dosing-dialog";
import { GoodmanKruskalTauNomPanel } from "./goodman-kruskal-tau-nom-panel";
import { RosembergFailsafeNPanel } from "./rosemberg-failsafe-n-panel";
import { MicroCChromatinQcDialog } from "./micro-c-chromatin-qc-dialog";
import { StibogluconatePkDosingDialog } from "./stibogluconate-pk-dosing-dialog";
import { MinkowskiLpDistPanel } from "./minkowski-lp-dist-panel";
import { CohenF2LocalRegPanel } from "./cohen-f2-local-reg-panel";
import { HiChipLoopQcDialog } from "./hi-chip-loop-qc-dialog";
import { MelarsoprolPkDosingDialog } from "./melarsoprol-pk-dosing-dialog";
import { TuckerCongruencePhiPanel } from "./tucker-congruence-phi-panel";
import { FowlkesMallowsIndexPanel } from "./fowlkes-mallows-index-panel";
import { ChiaPetLoopQcDialog } from "./chia-pet-loop-qc-dialog";
import { MeglumineAntimoniatePkDialog } from "./meglumine-antimoniate-pk-dialog";
import { CalinskiHarabaszIdxPanel } from "./calinski-harabasz-idx-panel";
import { VMeasureClusterPanel } from "./v-measure-cluster-panel";
import { PlacSeqLoopQcDialog } from "./plac-seq-loop-qc-dialog";
import { ChloroquinePkDosingDialog } from "./chloroquine-pk-dosing-dialog";
import { DaviesBouldinIndexPanel } from "./davies-bouldin-index-panel";
import { FBetaPrecisionRecallPanel } from "./f-beta-precision-recall-panel";
import { CaptureCTargetQcDialog } from "./capture-c-target-qc-dialog";
import { TafenoquinePkDosingDialog } from "./tafenoquine-pk-dosing-dialog";
import { SilhouetteClusterScorePanel } from "./silhouette-cluster-score-panel";
import { CopheneticCorrTreePanel } from "./cophenetic-corr-tree-panel";
import { ThreeCQpcrLoopQcDialog } from "./three-c-qpcr-loop-qc-dialog";
import { QuininePkDosingDialog } from "./quinine-pk-dosing-dialog";
import { DunnClusterIndexPanel } from "./dunn-cluster-index-panel";
import { ClarkEvansNnIndexPanel } from "./clark-evans-nn-index-panel";
import { Gam3dCryosectionQcDialog } from "./gam-3d-cryosection-qc-dialog";
import { AmodiaquinePkDosingDialog } from "./amodiaquine-pk-dosing-dialog";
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

// Post-2.28.0 wiring (84 engines).
import { AdcDarDialog } from "./adc-dar-dialog";
import { AntimicrobialMicFicDialog } from "./antimicrobial-mic-fic-dialog";
import { AutocorrelationPanel } from "./autocorrelation-panel";
import { BayesAbBetaPanel } from "./bayes-ab-beta-panel";
import { BenfordDigitPanel } from "./benford-digit-panel";
import { BioassayPotencyPanel } from "./bioassay-potency-panel";
import { BioprocessBioreactorDialog } from "./bioprocess-bioreactor-dialog";
import { BoxCoxPanel } from "./box-cox-panel";
import { BrunnerMunzelPanel } from "./brunner-munzel-panel";
import { CalibrationBrierPanel } from "./calibration-brier-panel";
import { CanonicalCorrelationPanel } from "./canonical-correlation-panel";
import { CellTherapyExpansionDialog } from "./cell-therapy-expansion-dialog";
import { CentrifugationRotorDialog } from "./centrifugation-rotor-dialog";
import { CircularLinearPanel } from "./circular-linear-panel";
import { ClusterTrialPowerPanel } from "./cluster-trial-power-panel";
import { CochranBowkerPanel } from "./cochran-bowker-panel";
import { CompositionalClrPanel } from "./compositional-clr-panel";
import { CorrelationComparePanel } from "./correlation-compare-panel";
import { CosinorRhythmPanel } from "./cosinor-rhythm-panel";
import { CountOverdispersionPanel } from "./count-overdispersion-panel";
import { CoxPhSchoenfeldPanel } from "./cox-ph-schoenfeld-panel";
import { CrisprEditingDialog } from "./crispr-editing-dialog";
import { CrossoverBioequivalencePanel } from "./crossover-bioequivalence-panel";
import { CryoLyoFormulationDialog } from "./cryo-lyo-formulation-dialog";
import { DdpcrPoissonDialog } from "./ddpcr-poisson-dialog";
import { DecisionCurvePanel } from "./decision-curve-panel";
import { DelongRocComparePanel } from "./delong-roc-compare-panel";
import { DistributionDistancePanel } from "./distribution-distance-panel";
import { DlsZetaDialog } from "./dls-zeta-dialog";
import { DoeFactorialPanel } from "./doe-factorial-panel";
import { ElasticNetPanel } from "./elastic-net-panel";
import { ElectrophysiologyPatchDialog } from "./electrophysiology-patch-dialog";
import { ExactCiPanel } from "./exact-ci-panel";
import { ExtremeValueGpdPanel } from "./extreme-value-gpd-panel";
import { FedBatchBioreactorDialog } from "./fed-batch-bioreactor-dialog";
import { GeeExchangeablePanel } from "./gee-exchangeable-panel";
import { GrangerCausalityPanel } from "./granger-causality-panel";
import { GroupSequentialPanel } from "./group-sequential-panel";
import { HarrellCIndexPanel } from "./harrell-c-index-panel";
import { HemocytometerCultureDialog } from "./hemocytometer-culture-dialog";
import { HplcMethodTransferDialog } from "./hplc-method-transfer-dialog";
import { ImmunologyElisaTiterDialog } from "./immunology-elisa-titer-dialog";
import { IsotonicPavaPanel } from "./isotonic-pava-panel";
import { KrippendorffAlphaPanel } from "./krippendorff-alpha-panel";
import { LandmarkHazardPanel } from "./landmark-hazard-panel";
import { LinearDiscriminantPanel } from "./linear-discriminant-panel";
import { LipidNanoparticleDialog } from "./lipid-nanoparticle-dialog";
import { MassSpecIsotopesDialog } from "./mass-spec-isotopes-dialog";
import { MassSpecPeptideDialog } from "./mass-spec-peptide-dialog";
import { MediationAnalysisPanel } from "./mediation-analysis-panel";
import { MetaRegressionPanel } from "./meta-regression-panel";
import { MicrofluidicsRheologyDialog } from "./microfluidics-rheology-dialog";
import { MicroscopyImagingDialog } from "./microscopy-imaging-dialog";
import { NegativeBinomialPanel } from "./negative-binomial-panel";
import { NetReclassificationPanel } from "./net-reclassification-panel";
import { NgsSequencingDialog } from "./ngs-sequencing-dialog";
import { OrderedTrendPanel } from "./ordered-trend-panel";
import { OrganoidSpheroidDialog } from "./organoid-spheroid-dialog";
import { PathAnalysisPanel } from "./path-analysis-panel";
import { PermanovaDistancePanel } from "./permanova-distance-panel";
import { PermutationTestPanel } from "./permutation-test-panel";
import { PharmacokineticsAllometryDialog } from "./pharmacokinetics-allometry-dialog";
import { PkTwoCompartmentPanel } from "./pk-two-compartment-panel";
import { PlsRegressionPanel } from "./pls-regression-panel";
import { PropensityIptwPanel } from "./propensity-iptw-panel";
import { ProteinStabilityArrheniusDialog } from "./protein-stability-arrhenius-dialog";
import { ProteinTffA280Dialog } from "./protein-tff-a280-dialog";
import { QuantileRegressionPanel } from "./quantile-regression-panel";
import { RadioligandBindingDialog } from "./radioligand-binding-dialog";
import { RidgeCollinearityPanel } from "./ridge-collinearity-panel";
import { RmstSuitePanel } from "./rmst-suite-panel";
import { RsmQuadraticPanel } from "./rsm-quadratic-panel";
import { SeasonalTrendPanel } from "./seasonal-trend-panel";
import { SegmentedRegressionPanel } from "./segmented-regression-panel";
import { SingleCellDepthDialog } from "./single-cell-depth-dialog";
import { SpectralFlowPanelDialog } from "./spectral-flow-panel-dialog";
import { SprKineticBindingDialog } from "./spr-kinetic-binding-dialog";
import { TmddReceptorOccupancyDialog } from "./tmdd-receptor-occupancy-dialog";
import { TobitRegressionPanel } from "./tobit-regression-panel";
import { VarianceHomogeneityPanel } from "./variance-homogeneity-panel";
import { ViralVectorTiterDialog } from "./viral-vector-titer-dialog";
import { WeibullAftPanel } from "./weibull-aft-panel";
import { WlsHeteroscedasticityPanel } from "./wls-heteroscedasticity-panel";
import { ZeroInflatedPoissonPanel } from "./zero-inflated-poisson-panel";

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
      case "ordinal-logistic":
        return <OrdinalLogisticPanel onCreateTable={createTable("Ordinal logistic regression")} />;
      case "beta-regression":
        return <BetaRegressionPanel onCreateTable={createTable("Beta regression")} />;
      case "kalman-filter":
        return <KalmanFilterPanel onCreateTable={createTable("Kalman filter")} />;
      case "markov-chain":
        return <MarkovChainPanel onCreateTable={createTable("Markov chain")} />;
      case "moran-spatial":
        return <MoranSpatialPanel onCreateTable={createTable("Spatial autocorrelation")} />;
      case "firth-logistic":
        return <FirthLogisticPanel onCreateTable={createTable("Firth logistic regression")} />;
      case "mantel-matrix":
        return <MantelMatrixPanel onCreateTable={createTable("Mantel matrix test")} />;
      case "empirical-bayes":
        return <EmpiricalBayesPanel onCreateTable={createTable("Empirical Bayes shrinkage")} />;
      case "weighted-kappa-gwet":
        return <WeightedKappaGwetPanel onCreateTable={createTable("Weighted kappa / Gwet AC1")} />;
      case "cusum-ewma-spc":
        return <CusumEwmaPanel onCreateTable={createTable("CUSUM / EWMA SPC")} />;
      case "hurdle-poisson":
        return <HurdlePoissonPanel onCreateTable={createTable("Hurdle Poisson")} />;
      case "deming-passing-bablok":
        return <DemingPassingBablokPanel onCreateTable={createTable("Deming / Passing-Bablok")} />;
      case "bland-altman-proportional":
        return <BlandAltmanPanel onCreateTable={createTable("Bland-Altman agreement")} />;
      case "youden-threshold":
        return <YoudenThresholdPanel onCreateTable={createTable("Youden threshold sweep")} />;
      case "zero-inflated-nb":
        return <ZeroInflatedNbPanel onCreateTable={createTable("Zero-inflated NB")} />;
      case "ridge-trace-vif":
        return <RidgeTraceVifPanel onCreateTable={createTable("Ridge trace / VIF")} />;
      case "multinomial-logit":
        return <MultinomialLogitPanel onCreateTable={createTable("Multinomial logistic")} />;
      case "bivariate-copula":
        return <BivariateCopulaPanel onCreateTable={createTable("Bivariate copula")} />;
      case "hidden-markov-viterbi":
        return <HiddenMarkovPanel onCreateTable={createTable("2-State Gaussian HMM")} />;
      case "stratified-logrank":
        return <StratifiedLogRankPanel onCreateTable={createTable("Stratified log-rank")} />;
      case "log-logistic-aft":
        return <LogLogisticAftPanel onCreateTable={createTable("Log-logistic AFT")} />;
      case "competing-risks-cif":
        return <CompetingRisksCifPanel onCreateTable={createTable("Competing risks CIF")} />;
      case "bliss-loewe-synergy":
        return <BlissLoeweSynergyPanel onCreateTable={createTable("Bliss / HSA synergy")} />;
      case "poisson-changepoint":
        return <PoissonChangepointPanel onCreateTable={createTable("Changepoint detection")} />;
      case "clsi-ep05-precision":
        return <ClsiEp05PrecisionPanel onCreateTable={createTable("CLSI EP05 precision")} />;
      case "funnel-egger-bias":
        return <FunnelEggerBiasPanel onCreateTable={createTable("Publication bias")} />;
      case "clsi-ep06-linearity":
        return <ClsiEp06LinearityPanel onCreateTable={createTable("CLSI EP06 linearity")} />;
      case "p-curve-evidential":
        return <PCurveEvidentialPanel onCreateTable={createTable("P-curve evidential value")} />;
      case "mantel-cox-trend":
        return <MantelCoxTrendPanel onCreateTable={createTable("Mantel-Cox trend")} />;
      case "nonparam-equivalence-tost":
        return <NonparamEquivalenceTostPanel onCreateTable={createTable("Nonparametric TOST")} />;
      case "clsi-ep17-lob-lod":
        return <ClsiEp17LobLodPanel onCreateTable={createTable("CLSI EP17 LoB/LoD")} />;
      case "grim-sprite-audit":
        return <GrimSpriteAuditPanel onCreateTable={createTable("GRIM/GRIMMER audit")} />;
      case "shewhart-p-u-chart":
        return <ShewhartPUChartPanel onCreateTable={createTable("Shewhart p/u chart")} />;
      case "sequential-sprt-wald":
        return <SequentialSprtWaldPanel onCreateTable={createTable("Wald SPRT")} />;
      case "simon-two-stage-trial":
        return <SimonTwoStageTrialPanel onCreateTable={createTable("Simon two-stage")} />;
      case "nelson-aalen-hazard":
        return <NelsonAalenHazardPanel onCreateTable={createTable("Nelson-Aalen hazard")} />;
      case "dunnett-many-to-one":
        return <DunnettManyToOnePanel onCreateTable={createTable("Dunnett comparisons")} />;
      case "diagnostic-odds-bivariate":
        return <DiagnosticOddsBivariatePanel onCreateTable={createTable("DTA meta-analysis")} />;
      case "scheffe-tukey-hsd":
        return <ScheffeTukeyHsdPanel onCreateTable={createTable("Tukey/Scheffé post-hoc")} />;
      case "fleiss-kappa-rater":
        return <FleissKappaRaterPanel onCreateTable={createTable("Fleiss kappa")} />;
      case "kaplan-meier-sample-accrual":
        return <KaplanMeierSampleAccrualPanel onCreateTable={createTable("Survival accrual")} />;
      case "power-equivalence-tost-n":
        return <PowerEquivalenceTostNPanel onCreateTable={createTable("TOST sample size")} />;
      case "bayesian-diagnostic-fagan":
        return <BayesianDiagnosticFaganPanel onCreateTable={createTable("Bayesian Fagan chain")} />;
      case "anderson-darling-normality":
        return <AndersonDarlingNormalityPanel onCreateTable={createTable("Normality battery")} />;
      case "mann-whitney-hodges-ci":
        return <MannWhitneyHodgesCiPanel onCreateTable={createTable("Mann-Whitney HL CI")} />;
      case "cohen-d-power-precision":
        return <CohenDPowerPrecisionPanel onCreateTable={createTable("Precision / Type S&M")} />;
      case "mcnemar-stuart-maxwell":
        return <McnemarStuartMaxwellPanel onCreateTable={createTable("Stuart-Maxwell / Bhapkar")} />;
      case "brier-net-benefit-dca":
        return <BrierNetBenefitDcaPanel onCreateTable={createTable("Brier & Recalibration")} />;
      case "poisson-smr-attributable":
        return <PoissonSmrAttributablePanel onCreateTable={createTable("SMR, PAF & DSR")} />;
      case "bootstrap-bca-ratio":
        return <BootstrapBcaRatioPanel onCreateTable={createTable("BCa Bootstrap Ratio")} />;
      case "gage-rr-measurement":
        return <GageRrMeasurementPanel onCreateTable={createTable("Gage R&R ANOVA")} />;
      case "meta-hksj-prediction":
        return <MetaHksjPredictionPanel onCreateTable={createTable("HKSJ Meta-Analysis")} />;
      case "survival-cure-mixture":
        return <SurvivalCureMixturePanel onCreateTable={createTable("Mixture Cure Model")} />;
      case "exact-sign-wilcoxon-signed":
        return <ExactSignWilcoxonSignedPanel onCreateTable={createTable("Exact Paired Nonparam")} />;
      case "win-ratio-hierarchical":
        return <WinRatioHierarchicalPanel onCreateTable={createTable("Hierarchical Win Ratio")} />;
      case "bayes-factor-proportion":
        return <BayesFactorProportionPanel onCreateTable={createTable("Bayes Factor")} />;
      case "steigers-dependent-corr":
        return <SteigersDependentCorrPanel onCreateTable={createTable("Dependent Correlations")} />;
      case "diagnostic-net-benefit-nnt":
        return <DiagnosticNetBenefitNntPanel onCreateTable={createTable("Screening NNS & Utility")} />;
      case "bland-altman-replicates":
        return <BlandAltmanReplicatesPanel onCreateTable={createTable("Bland-Altman Replicates")} />;
      case "multivariate-power-manova":
        return <MultivariatePowerManovaPanel onCreateTable={createTable("MANOVA & Power")} />;
      case "sensitivity-evalue-bias":
        return <SensitivityEvalueBiasPanel onCreateTable={createTable("E-Value Sensitivity")} />;
      case "zero-truncated-poisson":
        return <ZeroTruncatedPoissonPanel onCreateTable={createTable("Zero-Truncated Poisson")} />;
      case "equivalence-paired-tost":
        return <EquivalencePairedTostPanel onCreateTable={createTable("Paired Equivalence TOST")} />;
      case "grubb-dixon-rosner":
        return <GrubbDixonRosnerPanel onCreateTable={createTable("Rosner ESD & Dixon Q")} />;
      case "cronbach-mcdonald-omega":
        return <CronbachMcdonaldOmegaPanel onCreateTable={createTable("McDonald's Omega & α")} />;
      case "kaplan-meier-median-ci":
        return <KaplanMeierMedianCiPanel onCreateTable={createTable("KM Median & Quartile CIs")} />;
      case "farrington-manning-ni":
        return <FarringtonManningNiPanel onCreateTable={createTable("Farrington-Manning NI")} />;
      case "games-howell-posthoc":
        return <GamesHowellPosthocPanel onCreateTable={createTable("Games-Howell Post-Hoc")} />;
      case "fleming-harrington-logrank":
        return <FlemingHarringtonLogrankPanel onCreateTable={createTable("Fleming-Harrington Log-Rank")} />;
      case "process-capability-cpk":
        return <ProcessCapabilityCpkPanel onCreateTable={createTable("Process Capability Cpk")} />;
      case "harman-bartlett-kmo":
        return <HarmanBartlettKmoPanel onCreateTable={createTable("KMO & Bartlett Sphericity")} />;
      case "cochran-q-repeated":
        return <CochranQRepeatedPanel onCreateTable={createTable("Cochran's Q & Post-Hoc")} />;
      case "time-dependent-roc":
        return <TimeDependentRocPanel onCreateTable={createTable("Time-Dependent IPCW AUC")} />;
      case "mood-median-fligner":
        return <MoodMedianFlignerPanel onCreateTable={createTable("Mood Median & Fligner-Killeen")} />;
      case "hosmer-lemeshow-gof":
        return <HosmerLemeshowGofPanel onCreateTable={createTable("Hosmer-Lemeshow GOF")} />;
      case "control-chart-xbar-r":
        return <ControlChartXbarRPanel onCreateTable={createTable("Shewhart X̄-R Chart")} />;
      case "siegel-tukey-ansari":
        return <SiegelTukeyAnsariPanel onCreateTable={createTable("Siegel-Tukey & Ansari-Bradley")} />;
      case "mantel-haenszel-rr":
        return <MantelHaenszelRrPanel onCreateTable={createTable("Mantel-Haenszel RR/RD")} />;
      case "page-trend-repeated":
        return <PageTrendRepeatedPanel onCreateTable={createTable("Page's L Ordered Trend")} />;
      case "somers-d-goodman-kruskal":
        return <SomersDGoodmanKruskalPanel onCreateTable={createTable("Somers' D & Gamma")} />;
      case "trimmed-yuen-welch":
        return <TrimmedYuenWelchPanel onCreateTable={createTable("Yuen Trimmed t-Test")} />;
      case "nelson-runs-wald-wolfowitz":
        return <NelsonRunsWaldWolfowitzPanel onCreateTable={createTable("Runs & Von Neumann QC")} />;
      case "van-der-waerden-rank":
        return <VanDerWaerdenRankPanel onCreateTable={createTable("Van der Waerden ANOVA")} />;
      case "multivariate-mardia-skew":
        return <MultivariateMardiaSkewPanel onCreateTable={createTable("Mardia Multivariate Normality")} />;
      case "peto-odds-meta-rare":
        return <PetoOddsMetaRarePanel onCreateTable={createTable("Peto Rare-Event Meta")} />;
      case "wilson-newcombe-diff":
        return <WilsonNewcombeDiffPanel onCreateTable={createTable("Wilson-Newcombe Diff")} />;
      case "mantel-procrustes-rv":
        return <MantelProcrustesRvPanel onCreateTable={createTable("Escoufier RV Similarity")} />;
      case "acceptance-sampling-aql":
        return <AcceptanceSamplingAqlPanel onCreateTable={createTable("Acceptance Sampling AQL")} />;
      case "durbin-bibd-rank":
        return <DurbinBibdRankPanel onCreateTable={createTable("Durbin BIBD Rank Test")} />;
      case "spearman-brown-prophecy":
        return <SpearmanBrownProphecyPanel onCreateTable={createTable("Spearman-Brown Prophecy")} />;
      case "lin-concordance-ccc":
        return <LinConcordanceCccPanel onCreateTable={createTable("Lin Concordance CCC")} />;
      case "cramer-von-mises-ks":
        return <CramerVonMisesKsPanel onCreateTable={createTable("Cramer-von Mises & Kuiper")} />;
      case "shannon-simpson-diversity":
        return <ShannonSimpsonDiversityPanel onCreateTable={createTable("Alpha Diversity")} />;
      case "clsi-ep12-qualitative":
        return <ClsiEp12QualitativePanel onCreateTable={createTable("CLSI EP12 Agreement")} />;
      case "bowley-medcouple-skew":
        return <BowleyMedcoupleSkewPanel onCreateTable={createTable("Bowley & Medcouple Skewness")} />;
      case "begg-mazumdar-trimfill":
        return <BeggMazumdarTrimFillPanel onCreateTable={createTable("Trim-and-Fill Meta-Analysis")} />;
      case "skillings-mack-blocks":
        return <SkillingsMackBlocksPanel onCreateTable={createTable("Skillings-Mack Test")} />;
      case "gini-inequality-suite":
        return <GiniInequalitySuitePanel onCreateTable={createTable("Inequality Indices")} />;
      case "distance-correlation-suite":
        return <DistanceCorrelationSuitePanel onCreateTable={createTable("Distance Correlation")} />;
      case "rosenbaum-sensitivity-bounds":
        return <RosenbaumSensitivityBoundsPanel onCreateTable={createTable("Rosenbaum Sensitivity")} />;
      case "van-elteren-stratified-wilcoxon":
        return <VanElterenStratifiedWilcoxonPanel onCreateTable={createTable("Van Elteren Test")} />;
      case "quade-rank-ancova":
        return <QuadeRankAncovaPanel onCreateTable={createTable("Quade Rank ANCOVA")} />;
      case "cuzick-trend-test":
        return <CuzickTrendTestPanel onCreateTable={createTable("Cuzick Trend Test")} />;
      case "repeated-median-regression":
        return <RepeatedMedianRegressionPanel onCreateTable={createTable("Repeated-Median Regression")} />;
      case "bray-curtis-jaccard-dissimilarity":
        return <BrayCurtisJaccardPanel onCreateTable={createTable("Community Dissimilarity")} />;
      case "huber-biweight-location":
        return <HuberBiweightLocationPanel onCreateTable={createTable("Robust Location")} />;
      case "boschloo-exact-test":
        return <BoschlooExactTestPanel onCreateTable={createTable("Boschloo Exact Test")} />;
      case "additive-interaction-reri":
        return <AdditiveInteractionReriPanel onCreateTable={createTable("Additive Interaction RERI")} />;
      case "total-deviation-index":
        return <TotalDeviationIndexPanel onCreateTable={createTable("Total Deviation Index")} />;
      case "measurement-uncertainty-gum":
        return <MeasurementUncertaintyGumPanel onCreateTable={createTable("GUM Uncertainty Budget")} />;
      case "pet-peese-meta":
        return <PetPeeseMetaPanel onCreateTable={createTable("PET-PEESE Correction")} />;
      case "mendelian-randomization-ivw":
        return <MendelianRandomizationPanel onCreateTable={createTable("Mendelian Randomization")} />;
      case "rubin-mi-pooling":
        return <RubinMiPoolingPanel onCreateTable={createTable("Rubin MI Pooling")} />;
      case "cliff-delta-vargha":
        return <CliffDeltaPanel onCreateTable={createTable("Cliff's Delta")} />;
      case "breusch-pagan-white":
        return <BreuschPaganWhitePanel onCreateTable={createTable("Breusch-Pagan / White")} />;
      case "jarque-bera-normality":
        return <JarqueBeraPanel onCreateTable={createTable("Jarque-Bera Normality")} />;
      case "gsea-enrichment-score":
        return <GseaEnrichmentPanel onCreateTable={createTable("GSEA Enrichment Score")} />;
      case "deseq-median-ratio":
        return <DeseqMedianRatioPanel onCreateTable={createTable("DESeq Size Factors")} />;
      case "ljung-box-arch":
        return <LjungBoxArchPanel onCreateTable={createTable("Ljung-Box / ARCH-LM Diagnostics")} />;
      case "dna-methylation-beta-mvalue":
        return <DnaMethylationPanel onCreateTable={createTable("DNA Methylation Beta / M-Value")} />;
      case "chow-structural-break":
        return <ChowBreakPanel onCreateTable={createTable("Chow Structural-Break Test")} />;
      case "variant-allele-frequency":
        return <VariantAlleleFrequencyPanel onCreateTable={createTable("Variant Allele Frequency")} />;
      case "diebold-mariano-forecast":
        return <DieboldMarianoPanel onCreateTable={createTable("Diebold-Mariano Forecast Comparison")} />;
      case "copy-number-log2ratio":
        return <CopyNumberLog2Panel onCreateTable={createTable("Copy-Number Log2 Ratio")} />;
      case "hartung-knapp-meta":
        return <HartungKnappPanel onCreateTable={createTable("Hartung-Knapp Meta-Analysis")} />;
      case "atac-chip-frip":
        return <AtacChipFripPanel onCreateTable={createTable("ATAC/ChIP FRiP")} />;
      case "theil-sen-slope":
        return <TheilSenPanel onCreateTable={createTable("Theil-Sen Slope")} />;
      case "chip-qpcr-percent-input":
        return <ChipQpcrPanel onCreateTable={createTable("ChIP-qPCR Percent Input")} />;
      case "jonckheere-terpstra-trend":
        return <JonckheereTerpstraPanel onCreateTable={createTable("Jonckheere-Terpstra Trend")} />;
      case "dna-fragment-size-profile":
        return <FragmentProfilePanel onCreateTable={createTable("DNA Fragment Size Profile")} />;
      case "dagostino-pearson-omnibus":
        return <DagostinoPearsonPanel onCreateTable={createTable("D'Agostino-Pearson Omnibus")} />;
      case "plasmid-supercoil-fraction":
        return <SupercoilPanel onCreateTable={createTable("Plasmid Supercoil Fraction")} />;
      case "meta-heterogeneity-i2":
        return <MetaHeterogeneityPanel onCreateTable={createTable("Meta-Analysis Heterogeneity")} />;
      case "antibody-titration-stain-index":
        return <StainIndexPanel onCreateTable={createTable("Antibody Titration Stain Index")} />;
      case "prediction-error-metrics":
        return <PredictionErrorPanel onCreateTable={createTable("Prediction Error Metrics")} />;
      case "seahorse-ocr-bioenergetics":
        return <SeahorseOcrPanel onCreateTable={createTable("Seahorse OCR Bioenergetics")} />;
      case "mutual-information-contingency":
        return <MutualInfoPanel onCreateTable={createTable("Mutual Information")} />;
      case "dna-library-molarity":
        return <DnaLibraryMolarityPanel onCreateTable={createTable("DNA Library Molarity")} />;
      case "effective-sample-size-weights":
        return <EffectiveSampleSizePanel onCreateTable={createTable("Effective Sample Size")} />;
      case "cfse-division-index":
        return <CfseDivisionPanel onCreateTable={createTable("CFSE Division Index")} />;
      case "partial-correlation-r":
        return <PartialCorrPanel onCreateTable={createTable("Partial Correlation")} />;
      case "annexin-v-apoptosis-quadrants":
        return <AnnexinQuadrantsPanel onCreateTable={createTable("Annexin V Apoptosis")} />;
      case "point-biserial-correlation":
        return <PointBiserialPanel onCreateTable={createTable("Point-Biserial Correlation")} />;
      case "a260-purity-ratios":
        return <A260PurityPanel onCreateTable={createTable("A260 Purity Ratios")} />;
      case "eta-omega-squared":
        return <EtaOmegaPanel onCreateTable={createTable("Eta / Omega Squared")} />;
      case "pcr-master-mix":
        return <PcrMasterMixPanel onCreateTable={createTable("PCR Master Mix")} />;
      case "cohen-h-proportions":
        return <CohenHPanel onCreateTable={createTable("Cohen h (Proportions)")} />;
      case "bacterial-transformation-efficiency":
        return <TransformEfficiencyPanel onCreateTable={createTable("Transformation Efficiency")} />;
      case "nnt-arr":
        return <NntArrPanel onCreateTable={createTable("NNT from Event Rates")} />;
      case "glucose-lactate-flux":
        return <GlucoseLactatePanel onCreateTable={createTable("Glucose-Lactate Flux")} />;
      case "kappas-prevalence-pabak":
        return <KappasPrevalencePabakPanel onCreateTable={createTable("PABAK Kappa")} />;
      case "kendall-w-concordance":
        return <KendallWConcordancePanel onCreateTable={createTable("Kendall's W Concordance")} />;
      case "savage-exponential-scores":
        return <SavageExponentialScoresPanel onCreateTable={createTable("Savage Exponential Scores")} />;
      case "clsi-ep09-bias-limits":
        return <ClsiEp09BiasLimitsPanel onCreateTable={createTable("CLSI EP09 Bias & Sigma")} />;
      case "hotelling-t2-paired-profile":
        return <HotellingT2PairedProfilePanel onCreateTable={createTable("Hotelling T² Profile")} />;
      case "sample-size-icc-precision":
        return <SampleSizeIccPrecisionPanel onCreateTable={createTable("ICC Sample Size (Bonett)")} />;
      case "clsi-ep15-verification":
        return <ClsiEp15VerificationPanel onCreateTable={createTable("CLSI EP15-A3 Verification")} />;
      case "bartlett-box-m-cov":
        return <BartlettBoxMCovPanel onCreateTable={createTable("Box's M Covariance")} />;
      case "mantel-haenszel-breslow-day":
        return <MantelHaenszelBreslowDayPanel onCreateTable={createTable("Breslow-Day-Tarone")} />;
      case "clsi-ep28-ref-interval":
        return <ClsiEp28RefIntervalPanel onCreateTable={createTable("CLSI EP28-A3c Verification")} />;
      case "mantel-partial-three-matrix":
        return <MantelPartialThreeMatrixPanel onCreateTable={createTable("Partial Mantel")} />;
      case "power-two-rates-poisson":
        return <PowerTwoRatesPoissonPanel onCreateTable={createTable("Poisson Rate Power")} />;
      case "clsi-ep07-interference-bias":
        return <ClsiEp07InterferenceBiasPanel onCreateTable={createTable("CLSI EP07 Interference")} />;
      case "lepage-location-scale":
        return <LepageLocationScalePanel onCreateTable={createTable("Lepage Test")} />;
      case "clsi-ep25-reagent-stability":
        return <ClsiEp25ReagentStabilityPanel onCreateTable={createTable("CLSI EP25 Stability")} />;
      case "cucconi-location-scale":
        return <CucconiLocationScalePanel onCreateTable={createTable("Cucconi Test")} />;
      case "power-noninferiority-means":
        return <PowerNoninferiorityMeansPanel onCreateTable={createTable("Non-Inferiority Means Power")} />;
      case "conover-squared-ranks":
        return <ConoverSquaredRanksPanel onCreateTable={createTable("Conover Squared-Ranks")} />;
      case "bartels-rank-randomness":
        return <BartelsRankRandomnessPanel onCreateTable={createTable("Bartels Randomness")} />;
      case "clsi-ep21-total-analytical-err":
        return <ClsiEp21TotalAnalyticalErrPanel onCreateTable={createTable("CLSI EP21 TAE")} />;
      case "pettitt-change-point-rank":
        return <PettittChangePointRankPanel onCreateTable={createTable("Pettitt Change-Point")} />;
      case "clsi-ep34-extended-dilution":
        return <ClsiEp34ExtendedDilutionPanel onCreateTable={createTable("CLSI EP34 Dilution")} />;
      case "power-diagnostic-sens-spec":
        return <PowerDiagnosticSensSpecPanel onCreateTable={createTable("Buderer Diagnostic Power")} />;
      case "steel-dwass-all-pairs":
        return <SteelDwassAllPairsPanel onCreateTable={createTable("Steel-Dwass Post-Hoc")} />;
      case "cox-stuart-trend-sign":
        return <CoxStuartTrendSignPanel onCreateTable={createTable("Cox-Stuart Trend")} />;
      case "clsi-ep24-cutoff-utility":
        return <ClsiEp24CutoffUtilityPanel onCreateTable={createTable("CLSI EP24 Cutoff")} />;
      case "fligner-policello-rank":
        return <FlignerPolicelloRankPanel onCreateTable={createTable("Fligner-Policello Rank")} />;
      case "clsi-ep35-sample-matrix-eq":
        return <ClsiEp35SampleMatrixEqPanel onCreateTable={createTable("CLSI EP35 Matrix")} />;
      case "power-auc-hanley-mcneil":
        return <PowerAucHanleyMcneilPanel onCreateTable={createTable("Hanley-McNeil AUC")} />;
      case "baumgartner-weiss-schindler":
        return <BaumgartnerWeissSchindlerPanel onCreateTable={createTable("BWS Rank Test")} />;
      case "epps-singleton-edf":
        return <EppsSingletonEdfPanel onCreateTable={createTable("Epps-Singleton ECF")} />;
      case "clsi-ep14-commutability":
        return <ClsiEp14CommutabilityPanel onCreateTable={createTable("CLSI EP14 Commutability")} />;
      case "power-wilcoxon-noether":
        return <PowerWilcoxonNoetherPanel onCreateTable={createTable("Noether Wilcoxon")} />;
      case "clsi-ep26-lot-reagent-verif":
        return <ClsiEp26LotReagentVerifPanel onCreateTable={createTable("CLSI EP26 Lot")} />;
      case "power-kappa-donner":
        return <PowerKappaDonnerPanel onCreateTable={createTable("Kappa Power")} />;
      case "clsi-ep10-prelim-eval":
        return <ClsiEp10PrelimEvalPanel onCreateTable={createTable("CLSI EP10 Prelim")} />;
      case "cochran-c-outlier-var":
        return <CochranCOutlierVarPanel onCreateTable={createTable("Cochran C Variance")} />;
      case "clsi-ep27-error-grid":
        return <ClsiEp27ErrorGridPanel onCreateTable={createTable("CLSI EP27 Grid")} />;
      case "wilcoxon-pratt-zero":
        return <WilcoxonPrattZeroPanel onCreateTable={createTable("Wilcoxon-Pratt")} />;
      case "clsi-ep23-qc-plan-risk":
        return <ClsiEp23QcPlanRiskPanel onCreateTable={createTable("CLSI EP23 QC Risk")} />;
      case "hartley-fmax-variance":
        return <HartleyFmaxVariancePanel onCreateTable={createTable("Hartley Fmax")} />;
      case "clsi-ep37-commutable-rm":
        return <ClsiEp37CommutableRmPanel onCreateTable={createTable("CLSI EP37 Diff-in-Bias")} />;
      case "buishand-range-changepoint":
        return <BuishandRangeChangepointPanel onCreateTable={createTable("Buishand Range")} />;
      case "clsi-c28-partition-harris":
        return <ClsiC28PartitionHarrisPanel onCreateTable={createTable("CLSI C28 Harris-Boyd")} />;
      case "sn-qn-rousseeuw-scale":
        return <SnQnRousseeuwScalePanel onCreateTable={createTable("Sn/Qn Robust Scale")} />;
      case "clsi-ep32-metrological-trace":
        return <ClsiEp32MetrologicalTracePanel onCreateTable={createTable("CLSI EP32 Uncertainty")} />;
      case "tukey-trimean-midhinge":
        return <TukeyTrimeanMidhingePanel onCreateTable={createTable("Tukey Trimean")} />;
      case "o-brien-rank-sum":
        return <OBrienRankSumPanel onCreateTable={createTable("O'Brien Rank-Sum")} />;
      case "klotz-normal-scores-scale":
        return <KlotzNormalScoresScalePanel onCreateTable={createTable("Klotz Scale")} />;
      case "clsi-ep30-commutable-cal":
        return <ClsiEp30CommutableCalPanel onCreateTable={createTable("CLSI EP30 Calibrator")} />;
      case "spearman-footrule-rank":
        return <SpearmanFootruleRankPanel onCreateTable={createTable("Spearman Footrule")} />;
      case "clsi-ep29-traceability":
        return <ClsiEp29TraceabilityPanel onCreateTable={createTable("CLSI EP29 Uncertainty")} />;
      case "abbe-von-neumann-ratio":
        return <AbbeVonNeumannRatioPanel onCreateTable={createTable("Abbe von Neumann")} />;
      case "blomqvist-beta-medial":
        return <BlomqvistBetaMedialPanel onCreateTable={createTable("Blomqvist Beta")} />;
      case "doornik-hansen-normality":
        return <DoornikHansenNormalityPanel onCreateTable={createTable("Doornik-Hansen")} />;
      case "clsi-ep39-surrogate-sample":
        return <ClsiEp39SurrogateSamplePanel onCreateTable={createTable("CLSI EP39 Surrogate")} />;
      case "kendall-tau-a-exact":
        return <KendallTauAExactPanel onCreateTable={createTable("Kendall Tau-a")} />;
      case "clsi-ep31-verification":
        return <ClsiEp31VerificationPanel onCreateTable={createTable("CLSI EP31 Verification")} />;
      case "lilliefors-ks-normal":
        return <LillieforsKsNormalPanel onCreateTable={createTable("Lilliefors Test")} />;
      case "clsi-ep16-uncertainty":
        return <ClsiEp16UncertaintyPanel onCreateTable={createTable("CLSI EP16 Six-Sigma")} />;
      case "kolmogorov-smirnov-two":
        return <KolmogorovSmirnovTwoPanel onCreateTable={createTable("Two-Sample KS")} />;
      case "clsi-ep19-method-eval":
        return <ClsiEp19MethodEvalPanel onCreateTable={createTable("CLSI EP19 TEa")} />;
      case "brier-skill-score":
        return <BrierSkillScorePanel onCreateTable={createTable("Brier Skill Score")} />;
      case "westgard-multi-rule-qc":
        return <WestgardMultiRuleQcPanel onCreateTable={createTable("Westgard QC")} />;
      case "ewma-control-limits":
        return <EwmaControlLimitsPanel onCreateTable={createTable("EWMA Control")} />;
      case "clsi-ep22-risk-mitigation":
        return <ClsiEp22RiskMitigationPanel onCreateTable={createTable("CLSI EP22 FMEA")} />;
      case "terry-hoeffding-scores":
        return <TerryHoeffdingScoresPanel onCreateTable={createTable("Terry-Hoeffding")} />;
      case "clsi-ep18-risk-control":
        return <ClsiEp18RiskControlPanel onCreateTable={createTable("CLSI EP18 Risk")} />;
      case "bowman-shenton-normality":
        return <BowmanShentonNormalityPanel onCreateTable={createTable("Bowman-Shenton")} />;
      case "tarone-ware-logrank":
        return <TaroneWareLogrankPanel onCreateTable={createTable("Tarone-Ware")} />;
      case "henze-zirkler-normality":
        return <HenzeZirklerNormalityPanel onCreateTable={createTable("Henze-Zirkler")} />;
      case "peto-prentice-logrank":
        return <PetoPrenticeLogrankPanel onCreateTable={createTable("Peto-Prentice")} />;
      case "royston-mvn-normality":
        return <RoystonMvnNormalityPanel onCreateTable={createTable("Royston MVN")} />;
      case "bhattacharyya-distance-calc":
        return <BhattacharyyaDistanceCalcPanel onCreateTable={createTable("Bhattacharyya")} />;
      case "gehan-breslow-wilcoxon":
        return <GehanBreslowWilcoxonPanel onCreateTable={createTable("Gehan-Breslow")} />;
      case "hellinger-distance-calc":
        return <HellingerDistanceCalcPanel onCreateTable={createTable("Hellinger")} />;
      case "wasserstein-1d-distance":
        return <Wasserstein1dDistancePanel onCreateTable={createTable("Wasserstein-1D")} />;
      case "clsi-ep20-error-budget":
        return <ClsiEp20ErrorBudgetPanel onCreateTable={createTable("CLSI EP20 Budget")} />;
      case "jensen-shannon-divergence":
        return <JensenShannonDivergencePanel onCreateTable={createTable("Jensen-Shannon")} />;
      case "clsi-ep33-drift-verify":
        return <ClsiEp33DriftVerifyPanel onCreateTable={createTable("CLSI EP33 Drift")} />;
      case "energy-distance-two-sample":
        return <EnergyDistanceTwoSamplePanel onCreateTable={createTable("Energy Distance")} />;
      case "total-variation-distance":
        return <TotalVariationDistancePanel onCreateTable={createTable("Total Variation")} />;
      case "kullback-leibler-discrete":
        return <KullbackLeiblerDiscretePanel onCreateTable={createTable("KL Divergence")} />;
      case "mmd-rbf-two-sample":
        return <MmdRbfTwoSamplePanel onCreateTable={createTable("RBF MMD")} />;
      case "cochran-armitage-exact":
        return <CochranArmitageExactPanel onCreateTable={createTable("Cochran-Armitage")} />;
      case "chi-square-divergence":
        return <ChiSquareDivergencePanel onCreateTable={createTable("Chi-Sq Divergence")} />;
      case "renyi-entropy-discrete":
        return <RenyiEntropyDiscretePanel onCreateTable={createTable("Renyi Entropy")} />;
      case "clsi-ep08-linearity-check":
        return <ClsiEp08LinearityCheckPanel onCreateTable={createTable("CLSI EP08")} />;
      case "tsallis-entropy-discrete":
        return <TsallisEntropyDiscretePanel onCreateTable={createTable("Tsallis Entropy")} />;
      case "jeffreys-divergence-calc":
        return <JeffreysDivergenceCalcPanel onCreateTable={createTable("Jeffreys PSI")} />;
      case "alpha-divergence-discrete":
        return <AlphaDivergenceDiscretePanel onCreateTable={createTable("Alpha Divergence")} />;
      case "chao1-richness-estimator":
        return <Chao1RichnessEstimatorPanel onCreateTable={createTable("Chao1 Richness")} />;
      case "renyi-divergence-discrete":
        return <RenyiDivergenceDiscretePanel onCreateTable={createTable("Renyi Divergence")} />;
      case "morisita-horn-overlap":
        return <MorisitaHornOverlapPanel onCreateTable={createTable("Morisita-Horn")} />;
      case "tsallis-divergence-discrete":
        return <TsallisDivergenceDiscretePanel onCreateTable={createTable("Tsallis Divergence")} />;
      case "good-turing-coverage":
        return <GoodTuringCoveragePanel onCreateTable={createTable("Good-Turing")} />;
      case "berger-parker-dominance":
        return <BergerParkerDominancePanel onCreateTable={createTable("Berger-Parker")} />;
      case "canberra-distance-calc":
        return <CanberraDistanceCalcPanel onCreateTable={createTable("Canberra Distance")} />;
      case "pielou-evenness-calc":
        return <PielouEvennessCalcPanel onCreateTable={createTable("Pielou Evenness")} />;
      case "cosine-similarity-calc":
        return <CosineSimilarityCalcPanel onCreateTable={createTable("Cosine Similarity")} />;
      case "margalef-menhinick-richness":
        return <MargalefMenhinickRichnessPanel onCreateTable={createTable("Margalef-Menhinick")} />;
      case "sorensen-dice-overlap":
        return <SorensenDiceOverlapPanel onCreateTable={createTable("Sorensen-Dice")} />;
      case "gini-simpson-index":
        return <GiniSimpsonIndexPanel onCreateTable={createTable("Gini-Simpson")} />;
      case "chebyshev-distance-calc":
        return <ChebyshevDistanceCalcPanel onCreateTable={createTable("Chebyshev Distance")} />;
      case "ochiai-similarity-index":
        return <OchiaiSimilarityIndexPanel onCreateTable={createTable("Ochiai Similarity")} />;
      case "kulczynski-similarity-calc":
        return <KulczynskiSimilarityCalcPanel onCreateTable={createTable("Kulczynski")} />;
      case "simpson-evenness-calc":
        return <SimpsonEvennessCalcPanel onCreateTable={createTable("Simpson Evenness")} />;
      case "manhattan-distance-calc":
        return <ManhattanDistanceCalcPanel onCreateTable={createTable("Manhattan Distance")} />;
      case "brillouin-diversity-calc":
        return <BrillouinDiversityCalcPanel onCreateTable={createTable("Brillouin Diversity")} />;
      case "heip-evenness-calc":
        return <HeipEvennessCalcPanel onCreateTable={createTable("Heip Evenness")} />;
      case "mcintosh-diversity-calc":
        return <McIntoshDiversityCalcPanel onCreateTable={createTable("McIntosh Diversity")} />;
      case "camargo-evenness-calc":
        return <CamargoEvennessCalcPanel onCreateTable={createTable("Camargo Evenness")} />;
      case "rarefaction-expected-richness":
        return <RarefactionExpectedRichnessPanel onCreateTable={createTable("Hurlbert Rarefaction")} />;
      case "jackknife1-richness-est":
        return <Jackknife1RichnessEstPanel onCreateTable={createTable("Jackknife-1")} />;
      case "fisher-alpha-diversity":
        return <FisherAlphaDiversityPanel onCreateTable={createTable("Fisher's Alpha")} />;
      case "chao2-incidence-richness":
        return <Chao2IncidenceRichnessPanel onCreateTable={createTable("Chao2 Richness")} />;
      case "smith-wilson-evenness":
        return <SmithWilsonEvennessPanel onCreateTable={createTable("Smith-Wilson")} />;
      case "jackknife2-richness-est":
        return <Jackknife2RichnessEstPanel onCreateTable={createTable("Jackknife-2")} />;
      case "hurlbert-pie-calc":
        return <HurlbertPieCalcPanel onCreateTable={createTable("Hurlbert PIE")} />;
      case "ace-richness-est":
        return <AceRichnessEstPanel onCreateTable={createTable("ACE Richness")} />;
      case "bulla-evenness-calc":
        return <BullaEvennessCalcPanel onCreateTable={createTable("Bulla Evenness")} />;
      case "ice-incidence-est":
        return <IceIncidenceEstPanel onCreateTable={createTable("ICE Richness")} />;
      case "sheldon-evenness-calc":
        return <SheldonEvennessCalcPanel onCreateTable={createTable("Sheldon Evenness")} />;
      case "whittaker-beta-div":
        return <WhittakerBetaDivPanel onCreateTable={createTable("Whittaker Beta")} />;
      case "alatalo-evenness-calc":
        return <AlataloEvennessCalcPanel onCreateTable={createTable("Alatalo F21")} />;
      case "harrison-beta-turn":
        return <HarrisonBetaTurnPanel onCreateTable={createTable("Harrison Beta")} />;
      case "molinari-evenness-calc":
        return <MolinariEvennessCalcPanel onCreateTable={createTable("Molinari G21")} />;
      case "williams-beta-turn":
        return <WilliamsBetaTurnPanel onCreateTable={createTable("Williams Beta")} />;
      case "kvalseth-evenness-calc":
        return <KvalsethEvennessCalcPanel onCreateTable={createTable("Kvalseth Evenness")} />;
      case "lennon-beta-sim":
        return <LennonBetaSimPanel onCreateTable={createTable("Lennon Beta")} />;
      case "routledge-beta-div":
        return <RoutledgeBetaDivPanel onCreateTable={createTable("Routledge Beta")} />;
      case "baselga-beta-nes":
        return <BaselgaBetaNesPanel onCreateTable={createTable("Baselga Beta")} />;
      case "cody-beta-turn":
        return <CodyBetaTurnPanel onCreateTable={createTable("Cody Beta")} />;
      case "pianka-niche-overlap":
        return <PiankaNicheOverlapPanel onCreateTable={createTable("Pianka Overlap")} />;
      case "schoener-niche-overlap":
        return <SchoenerNicheOverlapPanel onCreateTable={createTable("Schoener Overlap")} />;
      case "renkonen-percent-sim":
        return <RenkonenPercentSimPanel onCreateTable={createTable("Renkonen Sim")} />;
      case "steinhaus-sim-calc":
        return <SteinhausSimCalcPanel onCreateTable={createTable("Steinhaus Sim")} />;
      case "patten-evenness-calc":
        return <PattenEvennessCalcPanel onCreateTable={createTable("Patten Evenness")} />;
      case "chord-distance-calc":
        return <ChordDistanceCalcPanel onCreateTable={createTable("Chord Distance")} />;
      case "ruzicka-sim-calc":
        return <RuzickaSimCalcPanel onCreateTable={createTable("Ruzicka Sim")} />;
      case "tanimoto-sim-calc":
        return <TanimotoSimCalcPanel onCreateTable={createTable("Tanimoto Sim")} />;
      case "czekanowski-sim-calc":
        return <CzekanowskiSimCalcPanel onCreateTable={createTable("Czekanowski Sim")} />;
      case "magurran-alpha-div":
        return <MagurranAlphaDivPanel onCreateTable={createTable("Kempton-Taylor Q")} />;
      case "simberloff-rarefaction":
        return <SimberloffRarefactionPanel onCreateTable={createTable("Simberloff Rarefaction")} />;
      case "rao-quadratic-entropy":
        return <RaoQuadraticEntropyPanel onCreateTable={createTable("Rao Entropy")} />;
      case "jaccard-beta-turn":
        return <JaccardBetaTurnPanel onCreateTable={createTable("Jaccard Beta")} />;
      case "horn-overlap-index":
        return <HornOverlapIndexPanel onCreateTable={createTable("Horn Overlap")} />;
      case "soergel-distance-calc":
        return <SoergelDistanceCalcPanel onCreateTable={createTable("Soergel Distance")} />;
      case "kulczynski-dist-calc":
        return <KulczynskiDistCalcPanel onCreateTable={createTable("Kulczynski Dist")} />;
      case "mountford-sim-calc":
        return <MountfordSimCalcPanel onCreateTable={createTable("Mountford Sim")} />;
      case "bray-curtis-dissim":
        return <BrayCurtisDissimPanel onCreateTable={createTable("Bray-Curtis")} />;
      case "sorensen-beta-turn":
        return <SorensenBetaTurnPanel onCreateTable={createTable("Sorensen Beta")} />;
      case "dice-distance-calc":
        return <DiceDistanceCalcPanel onCreateTable={createTable("Dice Distance")} />;
      case "gowers-distance-calc":
        return <GowersDistanceCalcPanel onCreateTable={createTable("Gower Dist")} />;
      case "rogers-tanimoto-sim":
        return <RogersTanimotoSimPanel onCreateTable={createTable("Rogers-Tanimoto")} />;
      case "russel-rao-sim":
        return <RusselRaoSimPanel onCreateTable={createTable("Russell-Rao")} />;
      case "sokal-michener-sim":
        return <SokalMichenerSimPanel onCreateTable={createTable("Sokal-Michener")} />;
      case "yule-q-association":
        return <YuleQAssociationPanel onCreateTable={createTable("Yule's Q")} />;
      case "sokal-sneath-sim":
        return <SokalSneathSimPanel onCreateTable={createTable("Sokal-Sneath")} />;
      case "phi-binary-corr":
        return <PhiBinaryCorrPanel onCreateTable={createTable("Phi Binary")} />;
      case "baroni-urbani-buser":
        return <BaroniUrbaniBuserPanel onCreateTable={createTable("Baroni-Urbani & Buser")} />;
      case "hamann-sim-calc":
        return <HamannSimCalcPanel onCreateTable={createTable("Hamann")} />;
      case "ochiai-binary-sim":
        return <OchiaiBinarySimPanel onCreateTable={createTable("Binary Ochiai")} />;
      case "jaccard-binary-dist":
        return <JaccardBinaryDistPanel onCreateTable={createTable("Binary Jaccard")} />;
      case "yule-y-colligation":
        return <YuleYColligationPanel onCreateTable={createTable("Yule's Y")} />;
      case "sokal-sneath2-sim":
        return <SokalSneath2SimPanel onCreateTable={createTable("Sokal-Sneath-2")} />;
      case "kulczynski-binary-sim":
        return <KulczynskiBinarySimPanel onCreateTable={createTable("Binary Kulczynski-2")} />;
      case "braun-blanquet-sim":
        return <BraunBlanquetSimPanel onCreateTable={createTable("Braun-Blanquet")} />;
      case "simpson-beta-div":
        return <SimpsonBetaDivPanel onCreateTable={createTable("Simpson Beta")} />;
      case "anderberg-dissim":
        return <AnderbergDissimPanel onCreateTable={createTable("Anderberg")} />;
      case "forbes-assoc-index":
        return <ForbesAssocIndexPanel onCreateTable={createTable("Forbes Index")} />;
      case "sokal-sneath4-sim":
        return <SokalSneath4SimPanel onCreateTable={createTable("Sokal-Sneath-4")} />;
      case "michael-binary-sim":
        return <MichaelBinarySimPanel onCreateTable={createTable("Michael Binary")} />;
      case "cole-assoc-index":
        return <ColeAssocIndexPanel onCreateTable={createTable("Cole C7")} />;
      case "sokal-sneath5-sim":
        return <SokalSneath5SimPanel onCreateTable={createTable("Sokal-Sneath-5")} />;
      case "peirce-skill-index":
        return <PeirceSkillIndexPanel onCreateTable={createTable("Peirce Skill")} />;
      case "gilbert-skill-index":
        return <GilbertSkillIndexPanel onCreateTable={createTable("Gilbert ETS")} />;
      case "heidke-skill-index":
        return <HeidkeSkillIndexPanel onCreateTable={createTable("Heidke HSS")} />;
      case "doolittle-skill-index":
        return <DoolittleSkillIndexPanel onCreateTable={createTable("Doolittle Skill")} />;
      case "sokal-sneath3-sim":
        return <SokalSneath3SimPanel onCreateTable={createTable("Sokal-Sneath-3")} />;
      case "faith-binary-sim":
        return <FaithBinarySimPanel onCreateTable={createTable("Faith Binary")} />;
      case "dennis-assoc-index":
        return <DennisAssocIndexPanel onCreateTable={createTable("Dennis Index")} />;
      case "fossum-assoc-index":
        return <FossumAssocIndexPanel onCreateTable={createTable("Fossum Index")} />;
      case "digby-tet-assoc":
        return <DigbyTetAssocPanel onCreateTable={createTable("Digby H")} />;
      case "eyraud-assoc-index":
        return <EyraudAssocIndexPanel onCreateTable={createTable("Eyraud Index")} />;
      case "tetrachoric-approx-binary":
        return <TetrachoricApproxBinaryPanel onCreateTable={createTable("Tetrachoric Approx")} />;
      case "hamming-binary-dist":
        return <HammingBinaryDistPanel onCreateTable={createTable("Binary Hamming")} />;
      case "holley-guilford-g":
        return <HolleyGuilfordGPanel onCreateTable={createTable("Holley-Guilford G")} />;
      case "scott-pi-binary":
        return <ScottPiBinaryPanel onCreateTable={createTable("Scott's Pi")} />;
      case "bennett-s-agreement":
        return <BennettSAgreementPanel onCreateTable={createTable("Bennett S")} />;
      case "stiles-assoc-index":
        return <StilesAssocIndexPanel onCreateTable={createTable("Stiles Assoc")} />;
      case "tarwid-binary-assoc":
        return <TarwidBinaryAssocPanel onCreateTable={createTable("Tarwid Assoc")} />;
      case "mcconnaughey-sim":
        return <McConnaugheySimPanel onCreateTable={createTable("McConnaughey Sim")} />;
      case "austin-colwell-sim":
        return <AustinColwellSimPanel onCreateTable={createTable("Austin-Colwell")} />;
      case "sorgenfrei-binary-sim":
        return <SorgenfreiBinarySimPanel onCreateTable={createTable("Sorgenfrei Sim")} />;
      case "bangdiwala-b-agreement":
        return <BangdiwalaBAgreementPanel onCreateTable={createTable("Bangdiwala B")} />;
      case "loevinger-h-assoc":
        return <LoevingerHAssocPanel onCreateTable={createTable("Loevinger H")} />;
      case "fager-mcgowan-sim":
        return <FagerMcGowanSimPanel onCreateTable={createTable("Fager-McGowan")} />;
      case "tversky-binary-sim":
        return <TverskyBinarySimPanel onCreateTable={createTable("Tversky Sim")} />;
      case "kuder-richardson-kr20":
        return <KuderRichardsonKr20Panel onCreateTable={createTable("KR-20")} />;
      case "rogot-goldberg-agreement":
        return <RogotGoldbergAgreementPanel onCreateTable={createTable("Rogot-Goldberg A1")} />;
      case "kuder-richardson-kr21":
        return <KuderRichardsonKr21Panel onCreateTable={createTable("KR-21")} />;
      case "gower-legendre-sim":
        return <GowerLegendreSimPanel onCreateTable={createTable("Gower-Legendre")} />;
      case "cicchetti-feinstein-ppos":
        return <CicchettiFeinsteinPposPanel onCreateTable={createTable("Cicchetti-Feinstein")} />;
      case "pearson-heron-cos":
        return <PearsonHeronCosPanel onCreateTable={createTable("Pearson-Heron Qcos")} />;
      case "joreskog-rho-rel":
        return <JoreskogRhoRelPanel onCreateTable={createTable("Joreskog Rho")} />;
      case "flanagan-rulon-rel":
        return <FlanaganRulonRelPanel onCreateTable={createTable("Flanagan-Rulon")} />;
      case "kristof-three-part-rel":
        return <KristofThreePartRelPanel onCreateTable={createTable("Kristof 3-Part")} />;
      case "livingston-k2-rel":
        return <LivingstonK2RelPanel onCreateTable={createTable("Livingston k^2")} />;
      case "holsti-coder-agree":
        return <HolstiCoderAgreePanel onCreateTable={createTable("Holsti CR")} />;
      case "raju-beta-rel":
        return <RajuBetaRelPanel onCreateTable={createTable("Raju Beta")} />;
      case "perreault-leigh-ir":
        return <PerreaultLeighIrPanel onCreateTable={createTable("Perreault-Leigh Ir")} />;
      case "mosier-composite-rel":
        return <MosierCompositeRelPanel onCreateTable={createTable("Mosier Composite")} />;
      case "swaminathan-hambleton-k":
        return <SwaminathanHambletonKPanel onCreateTable={createTable("Swaminathan-Hambleton")} />;
      case "angoff-split-rel":
        return <AngoffSplitRelPanel onCreateTable={createTable("Angoff Split-Half")} />;
      case "gilmer-feldt-rel":
        return <GilmerFeldtRelPanel onCreateTable={createTable("Gilmer-Feldt")} />;
      case "james-demaree-rwg":
        return <JamesDemareeRwgPanel onCreateTable={createTable("James-Demaree r_WG")} />;
      case "brown-hauenstein-awg":
        return <BrownHauensteinAwgPanel onCreateTable={createTable("Brown-Hauenstein a_WG")} />;
      case "kelley-true-score":
        return <KelleyTrueScorePanel onCreateTable={createTable("Kelley True Score")} />;
      case "lord-binomial-sem":
        return <LordBinomialSemPanel onCreateTable={createTable("Lord Binomial SEM")} />;
      case "conger-multi-kappa":
        return <CongerMultiKappaPanel onCreateTable={createTable("Conger Multi-Rater Kappa")} />;
      case "subkoviak-single-admin":
        return <SubkoviakSingleAdminPanel onCreateTable={createTable("Subkoviak Consistency")} />;
      case "lindell-rwg-star":
        return <LindellRwgStarPanel onCreateTable={createTable("Lindell r*_WG(J)")} />;
      case "finn-r-agreement":
        return <FinnRAgreementPanel onCreateTable={createTable("Finn r_F Agreement")} />;
      case "cohen-q-corr-diff":
        return <CohenQCorrDiffPanel onCreateTable={createTable("Cohen q Correlation Diff")} />;
      case "meng-dep-corr":
        return <MengDepCorrPanel onCreateTable={createTable("Meng Dependent Correlations")} />;
      case "zou-corr-diff-ci":
        return <ZouCorrDiffCiPanel onCreateTable={createTable("Zou Correlation-Diff CI")} />;
      case "brennan-phi-dependability":
        return <BrennanPhiDependabilityPanel onCreateTable={createTable("Brennan Phi Dependability")} />;
      case "tschuprow-t-contingency":
        return <TschuprowTContingencyPanel onCreateTable={createTable("Tschuprow T Contingency")} />;
      case "orwin-failsafe-n":
        return <OrwinFailsafeNPanel onCreateTable={createTable("Orwin Fail-Safe N")} />;
      case "freeman-theta-ordinal":
        return <FreemanThetaOrdinalPanel onCreateTable={createTable("Freeman theta")} />;
      case "rosenthal-besd-effect":
        return <RosenthalBesdEffectPanel onCreateTable={createTable("Rosenthal BESD")} />;
      case "cohen-w-chi-effect":
        return <CohenWChiEffectPanel onCreateTable={createTable("Cohen w Effect Size")} />;
      case "herfindahl-hhi-conc":
        return <HerfindahlHhiConcPanel onCreateTable={createTable("Herfindahl HHI")} />;
      case "theil-u-uncertainty":
        return <TheilUUncertaintyPanel onCreateTable={createTable("Theil U Uncertainty")} />;
      case "cohen-f-anova-effect":
        return <CohenFAnovaEffectPanel onCreateTable={createTable("Cohen f Effect Size")} />;
      case "goodman-kruskal-tau-nom":
        return <GoodmanKruskalTauNomPanel onCreateTable={createTable("Goodman-Kruskal tau")} />;
      case "rosemberg-failsafe-n":
        return <RosembergFailsafeNPanel onCreateTable={createTable("Rosenberg Fail-Safe N+")} />;
      case "minkowski-lp-dist":
        return <MinkowskiLpDistPanel onCreateTable={createTable("Minkowski L_p Distance")} />;
      case "cohen-f2-local-reg":
        return <CohenF2LocalRegPanel onCreateTable={createTable("Cohen Local f^2")} />;
      case "tucker-congruence-phi":
        return <TuckerCongruencePhiPanel onCreateTable={createTable("Tucker Congruence phi")} />;
      case "fowlkes-mallows-index":
        return <FowlkesMallowsIndexPanel onCreateTable={createTable("Fowlkes-Mallows & ARI")} />;
      case "calinski-harabasz-idx":
        return <CalinskiHarabaszIdxPanel onCreateTable={createTable("Calinski-Harabasz CH")} />;
      case "v-measure-cluster":
        return <VMeasureClusterPanel onCreateTable={createTable("V-Measure Clustering")} />;
      case "davies-bouldin-index":
        return <DaviesBouldinIndexPanel onCreateTable={createTable("Davies-Bouldin DB")} />;
      case "f-beta-precision-recall":
        return <FBetaPrecisionRecallPanel onCreateTable={createTable("F_beta Score")} />;
      case "silhouette-cluster-score":
        return <SilhouetteClusterScorePanel onCreateTable={createTable("Cluster Silhouette")} />;
      case "cophenetic-corr-tree":
        return <CopheneticCorrTreePanel onCreateTable={createTable("Cophenetic Correlation")} />;
      case "dunn-cluster-index":
        return <DunnClusterIndexPanel onCreateTable={createTable("Dunn Cluster Index")} />;
      case "clark-evans-nn-index":
        return <ClarkEvansNnIndexPanel onCreateTable={createTable("Clark-Evans NN Index")} />;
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
      case "autocorrelation":
        return <AutocorrelationPanel onCreateTable={createTable("Time-Series Autocorrelation")} />;
      case "bayes-ab-beta":
        return <BayesAbBetaPanel onCreateTable={createTable("Bayesian Beta-Binomial A/B & Evidence")} />;
      case "benford-digit":
        return <BenfordDigitPanel onCreateTable={createTable("Benford's Law First-Digit & Terminal-Digit Audit")} />;
      case "bioassay-potency":
        return <BioassayPotencyPanel onCreateTable={createTable("USP <1034> Parallel-Line Bioassay Relative Potency")} />;
      case "box-cox":
        return <BoxCoxPanel onCreateTable={createTable("Box\u2013Cox & Yeo\u2013Johnson Power Transformation")} />;
      case "brunner-munzel":
        return <BrunnerMunzelPanel onCreateTable={createTable("Brunner-Munzel Stochastic Equality")} />;
      case "calibration-brier":
        return <CalibrationBrierPanel onCreateTable={createTable("Clinical Risk Model Calibration & Brier Score")} />;
      case "canonical-correlation":
        return <CanonicalCorrelationPanel onCreateTable={createTable("Two-Block Canonical Correlation Analysis")} />;
      case "circular-linear":
        return <CircularLinearPanel onCreateTable={createTable("Circular\u2013Linear Regression")} />;
      case "cluster-trial-power":
        return <ClusterTrialPowerPanel onCreateTable={createTable("Cluster-Randomized & Stepped-Wedge Trial Power")} />;
      case "cochran-bowker":
        return <CochranBowkerPanel onCreateTable={createTable("Cochran's Q & Bowker's Symmetry")} />;
      case "compositional-clr":
        return <CompositionalClrPanel onCreateTable={createTable("Compositional Data Analysis (CLR / Diversity / Aitchison Distance)")} />;
      case "correlation-compare":
        return <CorrelationComparePanel onCreateTable={createTable("Correlation Comparison & Attenuation Correction")} />;
      case "cosinor-rhythm":
        return <CosinorRhythmPanel onCreateTable={createTable("Cosinor Circadian Rhythmometry")} />;
      case "count-overdispersion":
        return <CountOverdispersionPanel onCreateTable={createTable("Count Overdispersion Diagnostics")} />;
      case "cox-ph-schoenfeld":
        return <CoxPhSchoenfeldPanel onCreateTable={createTable("Cox PH & Grambsch\u2013Therneau Schoenfeld Residual Test")} />;
      case "crossover-bioequivalence":
        return <CrossoverBioequivalencePanel onCreateTable={createTable("2\u00d72 Crossover Bioequivalence")} />;
      case "decision-curve":
        return <DecisionCurvePanel onCreateTable={createTable("Decision Curve Analysis (DCA)")} />;
      case "delong-roc-compare":
        return <DelongRocComparePanel onCreateTable={createTable("DeLong Paired ROC AUC Comparison")} />;
      case "distribution-distance":
        return <DistributionDistancePanel onCreateTable={createTable("Two-Sample Distribution Distance")} />;
      case "doe-factorial":
        return <DoeFactorialPanel onCreateTable={createTable("DoE 2\u00b2 & 2\u00b3 Full Factorial")} />;
      case "elastic-net":
        return <ElasticNetPanel onCreateTable={createTable("Elastic Net Regularized Regression")} />;
      case "exact-ci":
        return <ExactCiPanel onCreateTable={createTable("Exact Binomial & Poisson Confidence Intervals")} />;
      case "extreme-value-gpd":
        return <ExtremeValueGpdPanel onCreateTable={createTable("Extreme Value Peak-Over-Threshold GPD")} />;
      case "gee-exchangeable":
        return <GeeExchangeablePanel onCreateTable={createTable("Gaussian GEE Exchangeable")} />;
      case "granger-causality":
        return <GrangerCausalityPanel onCreateTable={createTable("Bivariate Granger Causality")} />;
      case "group-sequential":
        return <GroupSequentialPanel onCreateTable={createTable("Group-Sequential Interim Boundaries & Conditional Power")} />;
      case "harrell-c-index":
        return <HarrellCIndexPanel onCreateTable={createTable("Harrell's C-Index")} />;
      case "isotonic-pava":
        return <IsotonicPavaPanel onCreateTable={createTable("Isotonic (Monotonic) Regression PAVA")} />;
      case "krippendorff-alpha":
        return <KrippendorffAlphaPanel onCreateTable={createTable("Krippendorff's Alpha Multi-Rater Agreement")} />;
      case "landmark-hazard":
        return <LandmarkHazardPanel onCreateTable={createTable("Landmark Conditional Survival & Nelson-Aalen Hazard")} />;
      case "linear-discriminant":
        return <LinearDiscriminantPanel onCreateTable={createTable("Fisher Linear Discriminant Analysis")} />;
      case "mediation-analysis":
        return <MediationAnalysisPanel onCreateTable={createTable("Causal Mediation Analysis")} />;
      case "meta-regression":
        return <MetaRegressionPanel onCreateTable={createTable("Mixed-Effects Meta-Regression")} />;
      case "negative-binomial":
        return <NegativeBinomialPanel onCreateTable={createTable("Negative Binomial (NB2) MLE")} />;
      case "net-reclassification":
        return <NetReclassificationPanel onCreateTable={createTable("Net Reclassification Improvement (NRI) & IDI")} />;
      case "ordered-trend":
        return <OrderedTrendPanel onCreateTable={createTable("Ordered-Alternative Nonparametric Trend")} />;
      case "path-analysis":
        return <PathAnalysisPanel onCreateTable={createTable("Standardized Path Analysis / SEM")} />;
      case "permanova-distance":
        return <PermanovaDistancePanel onCreateTable={createTable("PERMANOVA Multivariate Distance Group Test")} />;
      case "permutation-test":
        return <PermutationTestPanel onCreateTable={createTable("Exact & Monte Carlo Permutation Test")} />;
      case "pk-two-compartment":
        return <PkTwoCompartmentPanel onCreateTable={createTable("2-Compartment IV Bolus PK")} />;
      case "pls-regression":
        return <PlsRegressionPanel onCreateTable={createTable("NIPALS PLS1 Regression & VIP Scores")} />;
      case "propensity-iptw":
        return <PropensityIptwPanel onCreateTable={createTable("Propensity Score & Stabilized IPTW")} />;
      case "quantile-regression":
        return <QuantileRegressionPanel onCreateTable={createTable("Quantile Regression")} />;
      case "ridge-collinearity":
        return <RidgeCollinearityPanel onCreateTable={createTable("Collinearity (VIF) & Ridge Regression")} />;
      case "rmst-suite":
        return <RmstSuitePanel onCreateTable={createTable("Restricted Mean Survival Time (RMST) Comparison")} />;
      case "rsm-quadratic":
        return <RsmQuadraticPanel onCreateTable={createTable("2-Factor RSM Quadratic Response Surface")} />;
      case "seasonal-trend":
        return <SeasonalTrendPanel onCreateTable={createTable("Seasonal\u2013Trend Decomposition")} />;
      case "segmented-regression":
        return <SegmentedRegressionPanel onCreateTable={createTable("Segmented (Piecewise / Broken-Stick) Linear Regression")} />;
      case "tobit-regression":
        return <TobitRegressionPanel onCreateTable={createTable("Left-Censored Type-I Tobit Regression")} />;
      case "variance-homogeneity":
        return <VarianceHomogeneityPanel onCreateTable={createTable("Homogeneity of Variance")} />;
      case "weibull-aft":
        return <WeibullAftPanel onCreateTable={createTable("Censored Weibull AFT & Reliability")} />;
      case "wls-heteroscedasticity":
        return <WlsHeteroscedasticityPanel onCreateTable={createTable("Weighted Least Squares, Breusch-Pagan & HC3 Robust SE")} />;
      case "zero-inflated-poisson":
        return <ZeroInflatedPoissonPanel onCreateTable={createTable("Zero-Inflated Poisson (ZIP)")} />;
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
      <AdcDarDialog
        open={openDialogId === "adc-dar"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("ADC Drug-to-Antibody Ratio (DAR)")}
      />
      <AntimicrobialMicFicDialog
        open={openDialogId === "antimicrobial-mic-fic"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Antimicrobial FICI Synergy & MIC/MBC")}
      />
      <BioprocessBioreactorDialog
        open={openDialogId === "bioprocess-bioreactor"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Bioreactor Growth Kinetics, qP & Oxygen Transfer")}
      />
      <CellTherapyExpansionDialog
        open={openDialogId === "cell-therapy-expansion"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Cell Therapy & CAR-T Expansion")}
      />
      <CentrifugationRotorDialog
        open={openDialogId === "centrifugation-rotor"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Centrifugation (RCF/RPM), Ultracentrifuge k-Factor & Sucrose Gradient")}
      />
      <CrisprEditingDialog
        open={openDialogId === "crispr-editing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("CRISPR Editing & RNP Calculator")}
      />
      <CryoLyoFormulationDialog
        open={openDialogId === "cryo-lyo-formulation"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Cryopreservation & Lyophilization Formulation")}
      />
      <DdpcrPoissonDialog
        open={openDialogId === "ddpcr-poisson"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Droplet Digital PCR (ddPCR) Poisson")}
      />
      <DlsZetaDialog
        open={openDialogId === "dls-zeta"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("DLS & Zeta Potential Calculator")}
      />
      <ElectrophysiologyPatchDialog
        open={openDialogId === "electrophysiology-patch"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Electrophysiology Patch-Clamp & Cable-Theory")}
      />
      <FedBatchBioreactorDialog
        open={openDialogId === "fed-batch-bioreactor"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Fed-Batch Bioreactor Feed, IVCD/qP & Osmolality")}
      />
      <HemocytometerCultureDialog
        open={openDialogId === "hemocytometer-culture"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Hemocytometer Counting, Passage Split & Cryopreservation")}
      />
      <HplcMethodTransferDialog
        open={openDialogId === "hplc-method-transfer"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("HPLC-to-UHPLC Method Transfer")}
      />
      <ImmunologyElisaTiterDialog
        open={openDialogId === "immunology-elisa-titer"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Immunology ELISA & Neutralization Titer")}
      />
      <LipidNanoparticleDialog
        open={openDialogId === "lipid-nanoparticle"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Lipid Nanoparticle (LNP) Formulation")}
      />
      <MassSpecIsotopesDialog
        open={openDialogId === "mass-spec-isotopes"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("LC-MS Molecular Formula, ESI Adducts & Isotope Pattern")}
      />
      <MassSpecPeptideDialog
        open={openDialogId === "mass-spec-peptide"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Mass Spectrometry Peptide Mass, Charge Deconvolution & ppm Error")}
      />
      <MicrofluidicsRheologyDialog
        open={openDialogId === "microfluidics-rheology"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Microfluidics & Rheology Calculator")}
      />
      <MicroscopyImagingDialog
        open={openDialogId === "microscopy-imaging"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Microscopy Resolution, Nyquist Sampling & Photon SNR")}
      />
      <NgsSequencingDialog
        open={openDialogId === "ngs-sequencing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("NGS Library Molarity, Coverage & Pool Balance")}
      />
      <OrganoidSpheroidDialog
        open={openDialogId === "organoid-spheroid"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("3D Organoid & Spheroid Volume, TGI & Matrigel Dome")}
      />
      <PharmacokineticsAllometryDialog
        open={openDialogId === "pharmacokinetics-allometry"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Preclinical-to-Human Allometric Scaling (FDA HED/MRSD, Power-Law, MABEL)")}
      />
      <ProteinStabilityArrheniusDialog
        open={openDialogId === "protein-stability-arrhenius"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Protein Stability Arrhenius, Gibbs-Helmholtz & Q10")}
      />
      <ProteinTffA280Dialog
        open={openDialogId === "protein-tff-a280"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("TFF Diafiltration, Ultrafiltration & Protein A280 (Pace)")}
      />
      <RadioligandBindingDialog
        open={openDialogId === "radioligand-binding"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Radioligand Binding, Cheng\u2013Prusoff & Scatchard")}
      />
      <SingleCellDepthDialog
        open={openDialogId === "single-cell-depth"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Single-Cell RNA-seq Capture, Sequencing Budget & Rare-Cell Power")}
      />
      <SpectralFlowPanelDialog
        open={openDialogId === "spectral-flow-panel"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Spectral Flow Cytometry Panel Calculator")}
      />
      <SprKineticBindingDialog
        open={openDialogId === "spr-kinetic-binding"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("SPR / BLI Label-Free Kinetic Binding & Rmax")}
      />
      <TmddReceptorOccupancyDialog
        open={openDialogId === "tmdd-receptor-occupancy"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("TMDD & Receptor Occupancy")}
      />
      <ViralVectorTiterDialog
        open={openDialogId === "viral-vector-titer"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Viral Vector Titer")}
      />
      <QnmrPurityDialog
        open={openDialogId === "qnmr-purity"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("qNMR purity")}
      />
      <CdEllipticityDialog
        open={openDialogId === "cd-ellipticity"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("CD ellipticity")}
      />
      <HtsZprimeSsmdDialog
        open={openDialogId === "hts-zprime-ssmd"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("HTS Z-prime / SSMD")}
      />
      <ProteinPurificationTableDialog
        open={openDialogId === "protein-purification"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Protein purification")}
      />
      <GibsonAssemblyDialog
        open={openDialogId === "gibson-assembly"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Gibson assembly")}
      />
      <ItcThermodynamicsDialog
        open={openDialogId === "itc-thermodynamics"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("ITC thermodynamics")}
      />
      <TransfectionDdctDialog
        open={openDialogId === "transfection-ddct"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Transfection / ddCt")}
      />
      <BufferIonicStrengthDialog
        open={openDialogId === "buffer-ionic-strength"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Buffer ionic strength")}
      />
      <FlowStainingSpilloverDialog
        open={openDialogId === "flow-staining-spillover"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Flow staining / spillover")}
      />
      <WesternDensitometryDialog
        open={openDialogId === "western-densitometry"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Western densitometry")}
      />
      <PrimerTmGcDialog
        open={openDialogId === "primer-tm-gc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Primer Tm / GC")}
      />
      <MichaelisMentenKiDialog
        open={openDialogId === "michaelis-menten-ki"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Michaelis-Menten / Ki")}
      />
      <Elisa4plBackcalcDialog
        open={openDialogId === "elisa-4pl-backcalc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("ELISA 4PL back-calculation")}
      />
      <ViabilityIc50Dialog
        open={openDialogId === "viability-ic50"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Viability IC50")}
      />
      <PlasmidCopyLigationDialog
        open={openDialogId === "plasmid-copy-ligation"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Plasmid copy / ligation")}
      />
      <QpcrEfficiencyDialog
        open={openDialogId === "qpcr-efficiency"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("qPCR efficiency")}
      />
      <MaldiMsAdductDialog
        open={openDialogId === "maldi-ms-adduct"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("MALDI/ESI adducts & ppm")}
      />
      <FreezeThawOsmoticDialog
        open={openDialogId === "freeze-thaw-osmotic"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Freeze-thaw cryoprotectant")}
      />
      <EnzymeTurnoverKcatDialog
        open={openDialogId === "enzyme-turnover-kcat"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Enzyme turnover & Morrison Ki")}
      />
      <SpectroBeerMixDialog
        open={openDialogId === "spectro-beer-mix"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("UV-Vis Beer-Lambert mix")}
      />
      <SecMwCalibrationDialog
        open={openDialogId === "sec-mw-calibration"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("SEC MW calibration")}
      />
      <MembraneDialysisDialog
        open={openDialogId === "membrane-dialysis"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Membrane dialysis & MWCO")}
      />
      <NanoparticleEncapsulationDialog
        open={openDialogId === "nanoparticle-encapsulation"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Nanoparticle encapsulation")}
      />
      <FluorescenceAnisotropyDialog
        open={openDialogId === "fluorescence-anisotropy"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Fluorescence anisotropy")}
      />
      <LcmsMatrixRecoveryDialog
        open={openDialogId === "lcms-matrix-recovery"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("LC-MS matrix & ISR")}
      />
      <ChromatographyGradientDialog
        open={openDialogId === "chromatography-gradient"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("HPLC gradient scaling")}
      />
      <ThermalShiftDsfDialog
        open={openDialogId === "thermal-shift-dsf"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("DSF thermal shift")}
      />
      <AucSedimentationDialog
        open={openDialogId === "auc-sedimentation"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("AUC sedimentation")}
      />
      <CyclicVoltammetryDialog
        open={openDialogId === "cyclic-voltammetry"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Cyclic voltammetry")}
      />
      <OsmoticPumpDosingDialog
        open={openDialogId === "osmotic-pump-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Osmotic pump dosing")}
      />
      <SilacTmtProteomicsDialog
        open={openDialogId === "silac-tmt-proteomics"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("SILAC/TMT proteomics")}
      />
      <InVitroClintIviveDialog
        open={openDialogId === "in-vitro-clint-ivive"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("CLint IVIVE")}
      />
      <Caco2PappEffluxDialog
        open={openDialogId === "caco2-papp-efflux"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Caco-2 permeability")}
      />
      <IsoelectricChargePeptideDialog
        open={openDialogId === "isoelectric-charge-peptide"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Peptide properties")}
      />
      <ElectroporationFieldDialog
        open={openDialogId === "electroporation-field"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Electroporation field")}
      />
      <BioprocessKlaOtrDialog
        open={openDialogId === "bioprocess-kla-otr"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Bioprocess kLa/OTR")}
      />
      <PcrTouchdownAnnealingDialog
        open={openDialogId === "pcr-touchdown-annealing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("PCR touchdown")}
      />
      <LipophilicityLogdPkaDialog
        open={openDialogId === "lipophilicity-logd-pka"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("logD & LE")}
      />
      <HplcVanDeemterDialog
        open={openDialogId === "hplc-van-deemter"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("HPLC Van Deemter")}
      />
      <RenalGfrDoseAdjustDialog
        open={openDialogId === "renal-gfr-dose-adjust"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Renal dose adjust")}
      />
      <CellCycleDoublingFlowDialog
        open={openDialogId === "cell-cycle-doubling-flow"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("CFSE & cell cycle")}
      />
      <FormulationTonicityOsmolDialog
        open={openDialogId === "formulation-tonicity-osmol"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Tonicity & osmolality")}
      />
      <MichaelisInhibitionTypesDialog
        open={openDialogId === "michaelis-inhibition-types"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Enzyme inhibition")}
      />
      <RnaSeqTpmFpkmDialog
        open={openDialogId === "rna-seq-tpm-fpkm"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("RNA-seq normalization")}
      />
      <AllometricDoseHedDialog
        open={openDialogId === "allometric-dose-hed"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("FDA HED & MABEL")}
      />
      <CentrifugeSucroseGradientDialog
        open={openDialogId === "centrifuge-sucrose-gradient"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Gradient & k-factor")}
      />
      <CrystallographyMatthewsDialog
        open={openDialogId === "crystallography-matthews"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Matthews & Cryo-EM")}
      />
      <RadioligandChengKiDialog
        open={openDialogId === "radioligand-cheng-ki"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Schild & Black-Leff")}
      />
      <OligoDuplexGibbsDialog
        open={openDialogId === "oligo-duplex-gibbs"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Oligo Duplex Gibbs")}
      />
      <PkRenalHepaticClearanceDialog
        open={openDialogId === "pk-renal-hepatic-clearance"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Hepatic & Renal Clearance")}
      />
      <AntibodyEngineeringScfvDialog
        open={openDialogId === "antibody-engineering-scfv"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Antibody Valency & Avidity")}
      />
      <BiocalorimetryDscTmDialog
        open={openDialogId === "biocalorimetry-dsc-tm"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("DSC & Gibbs-Helmholtz")}
      />
      <FermentationChemostatMonodDialog
        open={openDialogId === "fermentation-chemostat-monod"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Chemostat Monod")}
      />
      <IvInfusionBolusLoadingDialog
        open={openDialogId === "iv-infusion-bolus-loading"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("IV Infusion & Loading")}
      />
      <MembraneLipidCmcDialog
        open={openDialogId === "membrane-lipid-cmc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Detergent CMC & Lipids")}
      />
      <BioavailabilityFlipFlopDialog
        open={openDialogId === "bioavailability-flip-flop"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Oral PK & Flip-Flop")}
      />
      <ChromatinChipEnrichmentDialog
        open={openDialogId === "chromatin-chip-enrichment"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("ChIP-qPCR & Spike-In")}
      />
      <ToxicologyMarginTiDialog
        open={openDialogId === "toxicology-margin-ti"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Toxicology Safety Margins")}
      />
      <SpectroscopyCircularFluoDialog
        open={openDialogId === "spectroscopy-circular-fluo"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Fluorescence Spec")}
      />
      <BiologicsFormulationViscDialog
        open={openDialogId === "biologics-formulation-visc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Biologics Viscosity")}
      />
      <ProteinCrosslinkNhsDialog
        open={openDialogId === "protein-crosslink-nhs"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("NHS Crosslinking & DOL")}
      />
      <DrugInteractionDdiStaticDialog
        open={openDialogId === "drug-interaction-ddi-static"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("ICH M12 Static DDI")}
      />
      <ChromatographyIonExchangeDialog
        open={openDialogId === "chromatography-ion-exchange"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Ion-Exchange Chromatography")}
      />
      <ReceptorReserveFurchgottDialog
        open={openDialogId === "receptor-reserve-furchgott"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Furchgott & Receptor Reserve")}
      />
      <MicroplateDilutionMatrixDialog
        open={openDialogId === "microplate-dilution-matrix"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Microplate Dilution Matrix")}
      />
      <PkNoncompartmentalMrtDialog
        open={openDialogId === "pk-noncompartmental-mrt"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Non-Compartmental PK & MRT")}
      />
      <RestrictionDigestMixDialog
        open={openDialogId === "restriction-digest-mix"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Restriction Digest Mix")}
      />
      <PkpdEffectCompartmentDialog
        open={openDialogId === "pkpd-effect-compartment"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("PK/PD Effect Compartment")}
      />
      <SdspageGelCastingDialog
        open={openDialogId === "sdspage-gel-casting"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("SDS-PAGE Gel Casting")}
      />
      <PlasmaProteinBindingDialog
        open={openDialogId === "plasma-protein-binding"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Plasma Protein Binding")}
      />
      <GoldenGateAssemblyDialog
        open={openDialogId === "golden-gate-assembly"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Golden Gate Assembly")}
      />
      <DissolutionF2WeibullDialog
        open={openDialogId === "dissolution-f2-weibull"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Dissolution f1/f2 & BCS")}
      />
      <SterileFilterVmaxDialog
        open={openDialogId === "sterile-filter-vmax"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Sterile Filter Vmax")}
      />
      <PediatricBsaDosingDialog
        open={openDialogId === "pediatric-bsa-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Pediatric BSA & Calvert")}
      />
      <SangerSequencingPrepDialog
        open={openDialogId === "sanger-sequencing-prep"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Sanger Sequencing Prep")}
      />
      <TransdermalFickFluxDialog
        open={openDialogId === "transdermal-fick-flux"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Transdermal Fick Flux")}
      />
      <CellSortingPurityDialog
        open={openDialogId === "cell-sorting-purity"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("FACS Cell Sorting")}
      />
      <FirstInHumanMabelDialog
        open={openDialogId === "first-in-human-mabel"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("FIH MABEL & MRSD")}
      />
      <ProteinPrecipAmsulfDialog
        open={openDialogId === "protein-precip-amsulf"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Ammonium Sulfate Precip")}
      />
      <DoseProportionalityPkDialog
        open={openDialogId === "dose-proportionality-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("PK Dose Proportionality")}
      />
      <IvtMrnaSynthesisDialog
        open={openDialogId === "ivt-mrna-synthesis"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("T7 IVT mRNA Synthesis")}
      />
      <InhalationLungDepositionDialog
        open={openDialogId === "inhalation-lung-deposition"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Inhalation Aerosol FPF")}
      />
      <BiopanningPhageDisplayDialog
        open={openDialogId === "biopanning-phage-display"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Phage Display Biopanning")}
      />
      <CovalentKinactKiDialog
        open={openDialogId === "covalent-kinact-ki"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Covalent k_inact/K_I")}
      />
      <ProteaseCleavageTevDialog
        open={openDialogId === "protease-cleavage-tev"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("TEV Protease Cleavage")}
      />
      <OcularIntravitrealPkDialog
        open={openDialogId === "ocular-intravitreal-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Ocular Intravitreal PK")}
      />
      <YeastTransformationLiacDialog
        open={openDialogId === "yeast-transformation-liac"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Yeast LiAc/PEG Transformation")}
      />
      <BioequivalenceRsabeDialog
        open={openDialogId === "bioequivalence-rsabe"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Bioequivalence RSABE")}
      />
      <BaculovirusSf9ExpressionDialog
        open={openDialogId === "baculovirus-sf9-expression"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Baculovirus Sf9 Expression")}
      />
      <AllostericTernModulatorDialog
        open={openDialogId === "allosteric-tern-modulator"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Allosteric ATCM")}
      />
      <BiotinylationNhsLabelingDialog
        open={openDialogId === "biotinylation-nhs-labeling"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("NHS Biotinylation & DOL")}
      />
      <TargetEngagementRoPkDialog
        open={openDialogId === "target-engagement-ro-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Target Engagement RO")}
      />
      <LentivirusTransductionMoiDialog
        open={openDialogId === "lentivirus-transduction-moi"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Lentivirus MOI & VCN")}
      />
      <PkaHendersonSolubilityDialog
        open={openDialogId === "pka-henderson-solubility"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("pKa Solubility & BCS")}
      />
      <CryoemGridBlottingDialog
        open={openDialogId === "cryoem-grid-blotting"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Cryo-EM Grid & Dose")}
      />
      <PkAccumulationSsIndexDialog
        open={openDialogId === "pk-accumulation-ss-index"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("PK Accumulation & Washout")}
      />
      <SpriBeadCleanupDialog
        open={openDialogId === "spri-bead-cleanup"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("SPRI Bead Cleanup")}
      />
      <ProteinCrystallizationScreenDialog
        open={openDialogId === "protein-crystallization-screen"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Crystallization Screen")}
      />
      <AavVectorGenomeTiterDialog
        open={openDialogId === "aav-vector-genome-titer"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("AAV Titer & Dose")}
      />
      <PlgaMicrosphereDepotDialog
        open={openDialogId === "plga-microsphere-depot"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("PLGA Microsphere Depot")}
      />
      <OrganChipPerfusionDialog
        open={openDialogId === "organ-chip-perfusion"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Organ-Chip Perfusion")}
      />
      <InhaledDryPowderBlendingDialog
        open={openDialogId === "inhaled-dry-powder-blending"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("DPI Blend & Uniformity")}
      />
      <HydrogelSwellingMeshDialog
        open={openDialogId === "hydrogel-swelling-mesh"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Hydrogel Swelling & Mesh")}
      />
      <AutoclaveF0LethalityDialog
        open={openDialogId === "autoclave-f0-lethality"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Autoclave F0 Lethality")}
      />
      <BioprintingExtrusionFlowDialog
        open={openDialogId === "bioprinting-extrusion-flow"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Bioprinting Extrusion")}
      />
      <EndotoxinMvdLalDialog
        open={openDialogId === "endotoxin-mvd-lal"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Endotoxin Limit & MVD")}
      />
      <FrapRecoveryDiffusionDialog
        open={openDialogId === "frap-recovery-diffusion"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("FRAP Recovery & Diffusion")}
      />
      <ResidualSolventPdeLimitDialog
        open={openDialogId === "residual-solvent-pde-limit"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Residual Solvent PDE Limit")}
      />
      <CalciumImagingDffDialog
        open={openDialogId === "calcium-imaging-dff"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Calcium Imaging deltaF/F0")}
      />
      <ExosomeIsolationYieldDialog
        open={openDialogId === "exosome-isolation-yield"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Exosome Isolation Yield")}
      />
      <IchQ3dElementalPdeDialog
        open={openDialogId === "ich-q3d-elemental-pde"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("ICH Q3D Elemental PDE")}
      />
      <CleaningValidationMacoDialog
        open={openDialogId === "cleaning-validation-maco"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Cleaning Validation MACO")}
      />
      <FilterIntegrityTestDialog
        open={openDialogId === "filter-integrity-test"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Filter Integrity Test")}
      />
      <ViralClearanceLrvDialog
        open={openDialogId === "viral-clearance-lrv"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Viral Clearance LRV")}
      />
      <Hba1cEagGmiDialog
        open={openDialogId === "hba1c-eag-gmi"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("HbA1c eAG / GMI")}
      />
      <EgfrCkdepiDialog
        open={openDialogId === "egfr-ckdepi"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("eGFR CKD-EPI")}
      />
      <Her2FishRatioDialog
        open={openDialogId === "her2-fish-ratio"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("HER2 FISH Ratio")}
      />
      <PetSuvPercistDialog
        open={openDialogId === "pet-suv-percist"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("PET SUV / PERCIST")}
      />
      <Usp905ContentUniformityDialog
        open={openDialogId === "usp905-content-uniformity"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("USP <905> Content Uniformity")}
      />
      <ChildPughMeldDialog
        open={openDialogId === "child-pugh-meld"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Child-Pugh & MELD")}
      />
      <CarrHausnerFlowDialog
        open={openDialogId === "carr-hausner-flow"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Carr / Hausner Powder Flow")}
      />
      <AnionOsmolalGapDialog
        open={openDialogId === "anion-osmolal-gap"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Anion & Osmolal Gap")}
      />
      <TabletFriabilityDialog
        open={openDialogId === "tablet-friability-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Tablet Friability QC")}
      />
      <CorrectedElectrolytesDialog
        open={openDialogId === "corrected-electrolytes"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Corrected Electrolytes")}
      />
      <MoistureWaterActivityDialog
        open={openDialogId === "moisture-water-activity"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Moisture & Water Activity")}
      />
      <AaGradientPfDialog
        open={openDialogId === "aa-gradient-pf-ratio"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("A-a Gradient & P/F Ratio")}
      />
      <HplcResolutionDialog
        open={openDialogId === "hplc-resolution-plates"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("HPLC Resolution & Plates")}
      />
      <GlasgowComaDialog
        open={openDialogId === "glasgow-coma-scale"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Glasgow Coma Scale")}
      />
      <InhalerDoseDialog
        open={openDialogId === "inhaler-dose-uniformity"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Inhaler Dose Uniformity")}
      />
      <Cha2ds2VascDialog
        open={openDialogId === "cha2ds2-vasc-risk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("CHA2DS2-VASc Risk")}
      />
      <TabletCoatingDialog
        open={openDialogId === "tablet-coating-weight-gain"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Tablet Coating Weight Gain")}
      />
      <Curb65Dialog
        open={openDialogId === "curb65-pneumonia-score"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("CURB-65 Pneumonia Score")}
      />
      <PhotostabilityDialog
        open={openDialogId === "photostability-ich-q1b"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Photostability ICH Q1B")}
      />
      <WellsDvtDialog
        open={openDialogId === "wells-dvt-score"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Wells DVT Score")}
      />
      <CleanroomIsoDialog
        open={openDialogId === "cleanroom-iso-class"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Cleanroom ISO Class")}
      />
      <News2Dialog
        open={openDialogId === "news2-early-warning"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("NEWS2 Early Warning")}
      />
      <PkpdTargetDialog
        open={openDialogId === "pkpd-target-attainment"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("PK/PD Target Attainment")}
      />
      <LiverFibrosisDialog
        open={openDialogId === "liver-fibrosis-scores"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Liver Fibrosis Scores")}
      />
      <InsulinTddDialog
        open={openDialogId === "insulin-tdd-rules"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Insulin TDD Rules")}
      />
      <PhqGadDialog
        open={openDialogId === "phq9-gad7-severity"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("PHQ-9 / GAD-7 Severity")}
      />
      <RumackMatthewDialog
        open={openDialogId === "acetaminophen-rumack-matthew"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Acetaminophen Rumack-Matthew")}
      />
      <Abcd2HasBledCapriniDialog
        open={openDialogId === "abcd2-hasbled-caprini"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("ABCD2 / HAS-BLED / Caprini")}
      />
      <QtcBandsDialog
        open={openDialogId === "qtc-correction-bands"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("QTc Bands")}
      />
      <QsofaSirsDialog
        open={openDialogId === "qsofa-sirs-sepsis"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("qSOFA / SIRS / SOFA")}
      />
      <OpioidMmeDialog
        open={openDialogId === "opioid-mme-bands"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Opioid MME Bands")}
      />
      <CharlsonDialog
        open={openDialogId === "charlson-comorbidity"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Charlson Comorbidity")}
      />
      <StatinIntensityDialog
        open={openDialogId === "statin-intensity-bands"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Statin Intensity Bands")}
      />
      <MmseMocaDialog
        open={openDialogId === "mmse-moca-cognitive"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("MMSE / MoCA / Mini-Cog")}
      />
      <BenzoEquivDialog
        open={openDialogId === "benzodiazepine-equivalents"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Benzodiazepine Equivalents")}
      />
      <BarthelAdlDialog
        open={openDialogId === "barthel-adl-bands"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Barthel / Katz / Lawton ADL")}
      />
      <SirnaKnockdownTransfectDialog
        open={openDialogId === "sirna-knockdown-transfect"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("siRNA Knockdown")}
      />
      <CnsMpoBbbScoreDialog
        open={openDialogId === "cns-mpo-bbb-score"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("CNS MPO & BBB")}
      />
      <MammalianChoTransientDialog
        open={openDialogId === "mammalian-cho-transient"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("CHO Transient Transfection")}
      />
      <LigandEfficiencyMetricsDialog
        open={openDialogId === "ligand-efficiency-metrics"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Ligand Efficiency Metrics")}
      />
      <DigestionTrypsinProteomicsDialog
        open={openDialogId === "digestion-trypsin-proteomics"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Trypsin Digestion Prep")}
      />
      <PkRenalDialysisExtractDialog
        open={openDialogId === "pk-renal-dialysis-extract"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Hemodialysis PK")}
      />
      <ImmunoprecipitationBeadDialog
        open={openDialogId === "immunoprecipitation-bead-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("IP Bead & Elution Prep")}
      />
      <PkHepaticWellStirredDialog
        open={openDialogId === "pk-hepatic-well-stirred"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Hepatic Clearance PK")}
      />
      <CellTranswellMigrationDialog
        open={openDialogId === "cell-transwell-migration"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Transwell & TEER")}
      />
      <EnzymeProgressIntegratedDialog
        open={openDialogId === "enzyme-progress-integrated"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Enzyme Progress")}
      />
      <FlowCompBeadsFmoDialog
        open={openDialogId === "flow-comp-beads-fmo"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Flow FMO & Beads")}
      />
      <PkOralFlipflopKaDialog
        open={openDialogId === "pk-oral-flipflop-ka"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Oral PK Bateman")}
      />
      <UltrafiltrationMwcoConcDialog
        open={openDialogId === "ultrafiltration-mwco-conc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("MWCO Ultrafiltration")}
      />
      <PkBiliaryEnterohepaticDialog
        open={openDialogId === "pk-biliary-enterohepatic"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Biliary EHR PK")}
      />
      <CryostatSectionSlidePlanDialog
        open={openDialogId === "cryostat-section-slide-plan"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Cryostat & Slide Prep")}
      />
      <PkBrainKpUuUnboundDialog
        open={openDialogId === "pk-brain-kp-uu-unbound"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("CNS Kp,uu PK")}
      />
      <GelFiltrationDesaltDialog
        open={openDialogId === "gel-filtration-desalt-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Desalting Prep")}
      />
      <PkPulmonaryInhaledFpDialog
        open={openDialogId === "pk-pulmonary-inhaled-fp"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Pulmonary Inhaled PK")}
      />
      <ChromatinSonicationShearingDialog
        open={openDialogId === "chromatin-sonication-shearing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Chromatin Sonication")}
      />
      <PkUrinaryExcretionFeDialog
        open={openDialogId === "pk-urinary-excretion-fe"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Urinary Excretion PK")}
      />
      <AtacSeqTn5TransposaseDialog
        open={openDialogId === "atac-seq-tn5-transposase"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("ATAC-seq Tn5 Prep")}
      />
      <PkMichaelisMentenNonlinearDialog
        open={openDialogId === "pk-michaelis-menten-nonlinear"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Nonlinear MM PK")}
      />
      <LiposomeLnpNpRatioDialog
        open={openDialogId === "liposome-lnp-np-ratio-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("LNP Formulation")}
      />
      <VancomycinAucSawchukDialog
        open={openDialogId === "vancomycin-auc-sawchuk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Vancomycin AUC24 PK")}
      />
      <ImmunofluorescenceColocDialog
        open={openDialogId === "immunofluorescence-coloc-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Confocal IF & Manders")}
      />
      <AminoglycosideHartfordPkDialog
        open={openDialogId === "aminoglycoside-hartford-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Aminoglycoside PK")}
      />
      <YeastTwoHybridMatingDialog
        open={openDialogId === "yeast-two-hybrid-mating"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Y2H Mating & 3-AT")}
      />
      <PhenytoinSheinerTozerPkDialog
        open={openDialogId === "phenytoin-sheiner-tozer-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Phenytoin PK")}
      />
      <CometAssayDnaDamageDialog
        open={openDialogId === "comet-assay-dna-damage"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Comet Assay DNA")}
      />
      <DigoxinJelliffeDosingDialog
        open={openDialogId === "digoxin-jelliffe-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Digoxin PK")}
      />
      <SouthernNorthernProbeDialog
        open={openDialogId === "southern-northern-probe-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Blot Probe & Wash")}
      />
      <LithiumPkDosingDialog
        open={openDialogId === "lithium-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Lithium PK")}
      />
      <PulseFieldGelPfgeDialog
        open={openDialogId === "pulse-field-gel-pfge-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("PFGE Setup")}
      />
      <TheophyllinePkInfusionDialog
        open={openDialogId === "theophylline-pk-infusion"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Theophylline PK")}
      />
      <IsothermalLampPrimerMixDialog
        open={openDialogId === "isothermal-lamp-primer-mix"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("LAMP Primer Mix")}
      />
      <MethotrexateLeucovorinPkDialog
        open={openDialogId === "methotrexate-leucovorin-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("HDMTX & Leucovorin")}
      />
      <HistologyParaffinFixationDialog
        open={openDialogId === "histology-paraffin-fixation"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Histology Prep")}
      />
      <CarbamazepineAutoinductionPkDialog
        open={openDialogId === "carbamazepine-autoinduction-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Carbamazepine PK")}
      />
      <EmsaGelShiftKdDialog
        open={openDialogId === "emsa-gel-shift-kd-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("EMSA Gel-Shift")}
      />
      <ValproateFreeFractionPkDialog
        open={openDialogId === "valproate-free-fraction-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Valproate PK")}
      />
      <RibosomeProfilingRpkmDialog
        open={openDialogId === "ribosome-profiling-rpkm"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Ribo-seq TE & Prep")}
      />
      <TacrolimusTroughPkDialog
        open={openDialogId === "tacrolimus-trough-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Tacrolimus PK")}
      />
      <SingleCellMultipletPoissonDialog
        open={openDialogId === "single-cell-multiplet-poisson"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("scRNA Multiplet")}
      />
      <CyclosporineC0C2PkDialog
        open={openDialogId === "cyclosporine-c0-c2-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Cyclosporine PK")}
      />
      <YeastTetradDissectionDialog
        open={openDialogId === "yeast-tetrad-dissection-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Yeast Tetrad Linkage")}
      />
      <HeparinAntiXaDosingDialog
        open={openDialogId === "heparin-anti-xa-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Heparin Anti-Xa")}
      />
      <PhageLambdaPackagingDialog
        open={openDialogId === "phage-lambda-packaging-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Phage Lambda")}
      />
      <WarfarinInrMaintenanceDialog
        open={openDialogId === "warfarin-inr-maintenance"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Warfarin INR")}
      />
      <DnaFootprintingDnaseDialog
        open={openDialogId === "dna-footprinting-dnase-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("DNase Footprinting")}
      />
      <SirolimusEverolimusPkDialog
        open={openDialogId === "sirolimus-everolimus-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("mTOR Inhibitor PK")}
      />
      <CrisprPrimePegRnaDialog
        open={openDialogId === "crispr-prime-peg-rna-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Prime Editing pegRNA")}
      />
      <VoriconazoleCyp2c19PkDialog
        open={openDialogId === "voriconazole-cyp2c19-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Voriconazole PK")}
      />
      <CutAndRunTagDialog
        open={openDialogId === "cut-and-run-tag-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("CUT&RUN CUT&Tag")}
      />
      <BusulfanAucConditioningDialog
        open={openDialogId === "busulfan-auc-conditioning"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Busulfan AUC")}
      />
      <LongReadN50NanoporeDialog
        open={openDialogId === "long-read-n50-nanopore"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Long-Read N50")}
      />
      <LinezolidTdmPkDialog
        open={openDialogId === "linezolid-tdm-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Linezolid PK")}
      />
      <InSituHybridizationIshDialog
        open={openDialogId === "in-situ-hybridization-ish"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("ISH FISH")}
      />
      <MycophenolateMpaAucDialog
        open={openDialogId === "mycophenolate-mpa-auc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Mycophenolate AUC")}
      />
      <ClipSeqCrosslinkDialog
        open={openDialogId === "clip-seq-crosslink-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("CLIP-seq Workflow")}
      />
      <AmikacinIntervalPkDialog
        open={openDialogId === "amikacin-interval-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Amikacin PK")}
      />
      <HiCContactMatrixDialog
        open={openDialogId === "hi-c-contact-matrix-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Hi-C Matrix")}
      />
      <MeropenemExtendedInfusionDialog
        open={openDialogId === "meropenem-extended-infusion"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Meropenem PK")}
      />
      <SpatialVisiumSpotDialog
        open={openDialogId === "spatial-visium-spot-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Visium Spatial")}
      />
      <GanciclovirValganciclovirPkDialog
        open={openDialogId === "ganciclovir-valganciclovir-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Ganciclovir PK")}
      />
      <RnaScopeSmfishDialog
        open={openDialogId === "rna-scope-smfish-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("RNAscope smFISH")}
      />
      <ColistinCbaPkDosingDialog
        open={openDialogId === "colistin-cba-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Colistin CBA PK")}
      />
      <MerfishSeqfishPanelDialog
        open={openDialogId === "merfish-seqfish-panel"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("MERFISH Panel")}
      />
      <PosaconazoleItraconazolePkDialog
        open={openDialogId === "posaconazole-itraconazole-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Azole TDM")}
      />
      <RiboseqCodonPeriodicityDialog
        open={openDialogId === "riboseq-codon-periodicity"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Ribo-seq QC")}
      />
      <CefepimePkpdFtMicDialog
        open={openDialogId === "cefepime-pkpd-ft-mic"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Cefepime PK/PD")}
      />
      <MnaseSeqNucleosomeDialog
        open={openDialogId === "mnase-seq-nucleosome"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("MNase-seq QC")}
      />
      <DaptomycinAucPkDosingDialog
        open={openDialogId === "daptomycin-auc-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Daptomycin PK")}
      />
      <GroSeqNascentRnaDialog
        open={openDialogId === "gro-seq-nascent-rna"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("GRO-seq RNA")}
      />
      <PiperacillinTazoPkpdDialog
        open={openDialogId === "piperacillin-tazo-pkpd"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Pip-Tazo PK/PD")}
      />
      <RipSeqRnaIpDialog
        open={openDialogId === "rip-seq-rna-ip-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("RIP-seq IP")}
      />
      <FlucytosineTdmPkDialog
        open={openDialogId === "flucytosine-tdm-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Flucytosine TDM")}
      />
      <ProSeqRunonDialog
        open={openDialogId === "pro-seq-runon-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("PRO-seq Run-On")}
      />
      <IsoniazidRifampinTdmDialog
        open={openDialogId === "isoniazid-rifampin-tdm"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("TB TDM")}
      />
      <CageseqTssEnrichmentDialog
        open={openDialogId === "cageseq-tss-enrichment"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("CAGE-seq QC")}
      />
      <CeftazidimeAvibactamPkDialog
        open={openDialogId === "ceftazidime-avibactam-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("CAZ-AVI PK")}
      />
      <DamidSeqLaminaDialog
        open={openDialogId === "damid-seq-lamina-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("DamID-seq")}
      />
      <EthambutolPyrazinamidePkDialog
        open={openDialogId === "ethambutol-pyrazinamide-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("EMB/PZA TDM")}
      />
      <BrduSeqReplicationDialog
        open={openDialogId === "brdu-seq-replication-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Repli-seq")}
      />
      <AztreonamRenalPkpdDialog
        open={openDialogId === "aztreonam-renal-pkpd"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Aztreonam PK")}
      />
      <ChripSeqRnaChromatinDialog
        open={openDialogId === "chrip-seq-rna-chromatin"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("ChIRP-seq")}
      />
      <ErtapenemRenalPkpdDialog
        open={openDialogId === "ertapenem-renal-pkpd"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Ertapenem PK")}
      />
      <DrpSeqRnaPolDialog
        open={openDialogId === "drp-seq-rna-pol-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("DRB-seq Pol II")}
      />
      <CeftolozaneTazoPkpdDialog
        open={openDialogId === "ceftolozane-tazo-pkpd"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("C/T PK/PD")}
      />
      <TtSeqNascentDialog
        open={openDialogId === "tt-seq-nascent-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("TT-seq RNA")}
      />
      <TeicoplaninTroughPkDialog
        open={openDialogId === "teicoplanin-trough-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Teicoplanin PK")}
      />
      <SlamSeqT2cDialog
        open={openDialogId === "slam-seq-t2c-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("SLAM-seq T>C")}
      />
      <MicafunginPkDosingDialog
        open={openDialogId === "micafungin-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Micafungin PK")}
      />
      <BruSeqPulseDialog
        open={openDialogId === "bru-seq-pulse-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Bru-seq RNA")}
      />
      <AnidulafunginPkDosingDialog
        open={openDialogId === "anidulafungin-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Anidulafungin PK")}
      />
      <DripSeqRloopDialog
        open={openDialogId === "drip-seq-rloop-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("DRIP-seq R-loop")}
      />
      <CaspofunginPkDosingDialog
        open={openDialogId === "caspofungin-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Caspofungin PK")}
      />
      <MedipSeqIpDialog
        open={openDialogId === "medip-seq-ip-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("MeDIP-seq IP")}
      />
      <TrimethoprimSmxPkDialog
        open={openDialogId === "trimethoprim-smx-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("TMP-SMX PK")}
      />
      <HmedipSeq5hmcDialog
        open={openDialogId === "hmedip-seq-5hmc-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("hMeDIP-seq 5hmC")}
      />
      <MetronidazolePkDosingDialog
        open={openDialogId === "metronidazole-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Metronidazole PK")}
      />
      <EmSeqConversionDialog
        open={openDialogId === "em-seq-conversion-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("EM-seq QC")}
      />
      <DoxycyclinePkDosingDialog
        open={openDialogId === "doxycycline-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Doxycycline PK")}
      />
      <OxbsSeq5mcDialog
        open={openDialogId === "oxbs-seq-5mc-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("oxBS-seq 5mC")}
      />
      <ClindamycinPkDosingDialog
        open={openDialogId === "clindamycin-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Clindamycin PK")}
      />
      <RrbsSeqDigestDialog
        open={openDialogId === "rrbs-seq-digest-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("RRBS Digest")}
      />
      <TigecyclinePkDosingDialog
        open={openDialogId === "tigecycline-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Tigecycline PK")}
      />
      <WgbsSeqDepthDialog
        open={openDialogId === "wgbs-seq-depth-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("WGBS Depth")}
      />
      <TedizolidPkDosingDialog
        open={openDialogId === "tedizolid-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Tedizolid PK")}
      />
      <TabSeq5hmcDialog
        open={openDialogId === "tab-seq-5hmc-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("TAB-seq 5hmC")}
      />
      <MinocyclinePkDosingDialog
        open={openDialogId === "minocycline-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Minocycline PK")}
      />
      <ParClipT2cDialog
        open={openDialogId === "par-clip-t2c-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("PAR-CLIP")}
      />
      <FidaxomicinPkDosingDialog
        open={openDialogId === "fidaxomicin-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Fidaxomicin PK")}
      />
      <EclipSeqInputDialog
        open={openDialogId === "eclip-seq-input-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("eCLIP SMInput")}
      />
      <NitrofurantoinRenalPkDialog
        open={openDialogId === "nitrofurantoin-renal-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Nitrofurantoin PK")}
      />
      <IclipSeqCdnaDialog
        open={openDialogId === "iclip-seq-cdna-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("iCLIP cDNA")}
      />
      <FosfomycinUtiPkDialog
        open={openDialogId === "fosfomycin-uti-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Fosfomycin PK")}
      />
      <NomeseqGpccDialog
        open={openDialogId === "nomeseq-gpcc-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("NOMe-seq")}
      />
      <DalbavancinPkDosingDialog
        open={openDialogId === "dalbavancin-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Dalbavancin PK")}
      />
      <MeripM6aPeakDialog
        open={openDialogId === "merip-m6a-peak-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("MeRIP m6A")}
      />
      <OritavancinPkDosingDialog
        open={openDialogId === "oritavancin-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Oritavancin PK")}
      />
      <Ac4cSeqRedDialog
        open={openDialogId === "ac4c-seq-red-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("ac4C-seq")}
      />
      <RifaximinHePkDialog
        open={openDialogId === "rifaximin-he-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Rifaximin PK")}
      />
      <PsiseqCmcDialog
        open={openDialogId === "psiseq-cmc-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Pseudo-seq CMC")}
      />
      <TelavancinRenalPkDialog
        open={openDialogId === "telavancin-renal-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Telavancin PK")}
      />
      <M1aSeqRtDialog
        open={openDialogId === "m1a-seq-rt-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("m1A-seq RT")}
      />
      <PlazomicinTdmPkDialog
        open={openDialogId === "plazomicin-tdm-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Plazomicin PK")}
      />
      <M7gSeqAlkDialog
        open={openDialogId === "m7g-seq-alk-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("m7G-seq Alk")}
      />
      <EravacyclinePkDosingDialog
        open={openDialogId === "eravacycline-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Eravacycline PK")}
      />
      <InosineSeqIceDialog
        open={openDialogId === "inosine-seq-ice-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("ICE-seq Inosine")}
      />
      <OmadacyclinePkDosingDialog
        open={openDialogId === "omadacycline-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Omadacycline PK")}
      />
      <Hm5cSeqBsDialog
        open={openDialogId === "hm5c-seq-bs-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("5hmC oxBS")}
      />
      <LefamulinPkDosingDialog
        open={openDialogId === "lefamulin-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Lefamulin PK")}
      />
      <M6amSeqDialog
        open={openDialogId === "m6am-seq-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("m6Am-seq FTO")}
      />
      <BedaquilinePkDosingDialog
        open={openDialogId === "bedaquiline-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Bedaquiline PK")}
      />
      <F5cSeqRedDialog
        open={openDialogId === "f5c-seq-red-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("f5C-seq redBS")}
      />
      <DelamanidPkDosingDialog
        open={openDialogId === "delamanid-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Delamanid PK")}
      />
      <F5uSeqDialog
        open={openDialogId === "f5u-seq-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("5fU-seq Label")}
      />
      <PretomanidPkDosingDialog
        open={openDialogId === "pretomanid-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Pretomanid PK")}
      />
      <TapsSeq5mcDialog
        open={openDialogId === "taps-seq-5mc-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("TAPS-seq 5mC")}
      />
      <ClofaziminePkDosingDialog
        open={openDialogId === "clofazimine-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Clofazimine PK")}
      />
      <GlcSeq5hmcDialog
        open={openDialogId === "glc-seq-5hmc-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("5hmC β-GT")}
      />
      <CycloserinePkDosingDialog
        open={openDialogId === "cycloserine-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Cycloserine PK")}
      />
      <DnamModEnrichmentDialog
        open={openDialogId === "dnam-mod-enrichment"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("DNA 6mA/4mC IP")}
      />
      <EthionamidePkDosingDialog
        open={openDialogId === "ethionamide-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Ethionamide PK")}
      />
      <BisSeqMethylQcDialog
        open={openDialogId === "bis-seq-methyl-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Bisulfite QC")}
      />
      <ProthionamidePkDosingDialog
        open={openDialogId === "prothionamide-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Prothionamide PK")}
      />
      <DipSeq5hmcDialog
        open={openDialogId === "dip-seq-5hmc-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("5hmC Pull-Down")}
      />
      <TerizidonePkDosingDialog
        open={openDialogId === "terizidone-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Terizidone PK")}
      />
      <SmfSeqFootprintDialog
        open={openDialogId === "smf-seq-footprint-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("SMF-seq")}
      />
      <CapreomycinPkDosingDialog
        open={openDialogId === "capreomycin-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Capreomycin PK")}
      />
      <ChipExoPeakDialog
        open={openDialogId === "chip-exo-peak-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("ChIP-exo")}
      />
      <KanamycinTbPkDosingDialog
        open={openDialogId === "kanamycin-tb-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Kanamycin PK")}
      />
      <DamidSeqEnrichDialog
        open={openDialogId === "damid-seq-enrich-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("DamID-seq")}
      />
      <PasTbPkDosingDialog
        open={openDialogId === "pas-tb-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("PAS PK")}
      />
      <MnaseSeqNucDialog
        open={openDialogId === "mnase-seq-nuc-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("MNase-seq")}
      />
      <MoxifloxacinTbPkDosingDialog
        open={openDialogId === "moxifloxacin-tb-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Moxifloxacin TB PK")}
      />
      <ChipSeqPeakQcDialog
        open={openDialogId === "chip-seq-peak-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("ChIP-seq QC")}
      />
      <LevofloxacinTbPkDosingDialog
        open={openDialogId === "levofloxacin-tb-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Levofloxacin TB PK")}
      />
      <CutntagPeakQcDialog
        open={openDialogId === "cutntag-peak-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("CUT&Tag QC")}
      />
      <PyzTbPkDosingDialog
        open={openDialogId === "pyz-tb-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Pyrazinamide TB PK")}
      />
      <FaireSeqEnrichDialog
        open={openDialogId === "faire-seq-enrich-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("FAIRE-seq")}
      />
      <RifabutinTbPkDosingDialog
        open={openDialogId === "rifabutin-tb-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Rifabutin TB PK")}
      />
      <DnaseHsPeakQcDialog
        open={openDialogId === "dnase-hs-peak-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("DNase-seq QC")}
      />
      <RifapentineTbPkDosingDialog
        open={openDialogId === "rifapentine-tb-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Rifapentine TB PK")}
      />
      <AtacMitoQcCalcDialog
        open={openDialogId === "atac-mito-qc-calc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("ATAC-seq QC")}
      />
      <EthambutolTbPkDosingDialog
        open={openDialogId === "ethambutol-tb-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Ethambutol TB PK")}
      />
      <ProSeqPauseQcDialog
        open={openDialogId === "pro-seq-pause-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("PRO-seq QC")}
      />
      <IsoniazidTbPkDosingDialog
        open={openDialogId === "isoniazid-tb-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Isoniazid TB PK")}
      />
      <GroSeqRunonQcDialog
        open={openDialogId === "gro-seq-runon-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("GRO-seq QC")}
      />
      <RifampinTbPkDosingDialog
        open={openDialogId === "rifampin-tb-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Rifampin TB PK")}
      />
      <TtSeqLabelingQcDialog
        open={openDialogId === "tt-seq-labeling-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("TT-seq QC")}
      />
      <StreptomycinTbPkDosingDialog
        open={openDialogId === "streptomycin-tb-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Streptomycin TB PK")}
      />
      <NetSeqPol2QcDialog
        open={openDialogId === "net-seq-pol2-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("NET-seq QC")}
      />
      <AmikacinNtmPkDosingDialog
        open={openDialogId === "amikacin-ntm-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Amikacin NTM PK")}
      />
      <SlamSeqConvQcDialog
        open={openDialogId === "slam-seq-conv-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("SLAM-seq QC")}
      />
      <ClarithromycinNtmPkDosingDialog
        open={openDialogId === "clarithromycin-ntm-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Clarithromycin NTM PK")}
      />
      <IcshapeRnaQcDialog
        open={openDialogId === "icshape-rna-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("icSHAPE QC")}
      />
      <AzithromycinNtmPkDosingDialog
        open={openDialogId === "azithromycin-ntm-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Azithromycin NTM PK")}
      />
      <StartSeqTssQcDialog
        open={openDialogId === "start-seq-tss-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Start-seq QC")}
      />
      <ImipenemNtmPkDosingDialog
        open={openDialogId === "imipenem-ntm-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Imipenem NTM PK")}
      />
      <PipetteAccuracyQcDialog
        open={openDialogId === "pipette-accuracy-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Pipette Accuracy & Correction QC")}
      />
      <AliquotFreezeThawPlannerDialog
        open={openDialogId === "aliquot-freeze-thaw-planner"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Aliquot & Freeze-Thaw Planner")}
      />
      <ConductivityTdsWaterQcDialog
        open={openDialogId === "conductivity-tds-water-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Conductivity, TDS & Ultrapure Water QC")}
      />
      <BalanceMinimumWeightQcDialog
        open={openDialogId === "balance-minimum-weight-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Balance Minimum Weight QC")}
      />
      <AucDoseClearanceCheckDialog
        open={openDialogId === "auc-dose-clearance-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("AUC, Dose & Clearance Check")}
      />
      <TabletSplittingDoseCheckDialog
        open={openDialogId === "tablet-splitting-dose-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Tablet Splitting Dose Check")}
      />
      <DoseBandingCheckDialog
        open={openDialogId === "dose-banding-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Dose Banding Check")}
      />
      <VialWastageCheckDialog
        open={openDialogId === "vial-wastage-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Vial Wastage & Sharing Check")}
      />
      <MeanArterialPressureCheckDialog
        open={openDialogId === "mean-arterial-pressure-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Mean Arterial Pressure & Shock Index")}
      />
      <UrineOutputOliguriaCheckDialog
        open={openDialogId === "urine-output-oliguria-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Urine Output & Oliguria Check")}
      />
      <BmiAdultClassCheckDialog
        open={openDialogId === "bmi-adult-class-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Adult BMI & Healthy Weight Range")}
      />
      <OxygenationIndexCheckDialog
        open={openDialogId === "oxygenation-index-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Oxygenation Index & S/F Ratio")}
      />
      <DiagnosticLikelihoodRatioCheckDialog
        open={openDialogId === "diagnostic-likelihood-ratio-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Diagnostic Likelihood Ratios")}
      />
      <CoefficientVariationCheckDialog
        open={openDialogId === "coefficient-variation-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Coefficient of Variation & SEM")}
      />
      <PercentChangeFoldCheckDialog
        open={openDialogId === "percent-change-fold-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Percent Change & Fold Change")}
      />
      <ZscoreReferenceCheckDialog
        open={openDialogId === "zscore-reference-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Z-Score & Reference Percentile")}
      />
      <AgarPlateColonyCountCheckDialog
        open={openDialogId === "agar-plate-colony-count-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Agar Plate Colony Count (CFU/mL)")}
      />
      <StockSolutionDilutionCheckDialog
        open={openDialogId === "stock-solution-dilution-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Stock Solution Dilution (C1V1=C2V2)")}
      />
      <SoluteMolarityMassCheckDialog
        open={openDialogId === "solute-molarity-mass-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Solute Molarity & Mass")}
      />
      <PercentSolutionWvCheckDialog
        open={openDialogId === "percent-solution-wv-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Percent Solution (% w/v)")}
      />
      <DropFactorCheckDialog
        open={openDialogId === "drop-factor-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("IV Drop Factor & Drip Rate")}
      />
      <HalfLifeDecayCheckDialog
        open={openDialogId === "half-life-decay-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Half-Life Decay")}
      />
      <LoadingDoseVdCheckDialog
        open={openDialogId === "loading-dose-vd-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Loading Dose & Volume of Distribution")}
      />
      <MaintenanceDoseRateCheckDialog
        open={openDialogId === "maintenance-dose-rate-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Maintenance Dose Rate & Steady State")}
      />
      <BodySurfaceAreaCheckDialog
        open={openDialogId === "body-surface-area-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Body Surface Area (Mosteller)")}
      />
      <IdealBodyWeightCheckDialog
        open={openDialogId === "ideal-body-weight-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Ideal & Adjusted Body Weight (Devine)")}
      />
      <WaistHeightRatioCheckDialog
        open={openDialogId === "waist-height-ratio-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Waist-to-Height Ratio")}
      />
      <BasalMetabolicRateCheckDialog
        open={openDialogId === "basal-metabolic-rate-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Basal Metabolic Rate (Mifflin-St Jeor)")}
      />
      <OddsRatio2x2CheckDialog
        open={openDialogId === "odds-ratio-2x2-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Odds Ratio & Risk Ratio (2x2)")}
      />
      <RiskDifferenceNntCheckDialog
        open={openDialogId === "risk-difference-nnt-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Risk Difference, ARR & NNT")}
      />
      <PooledVarianceCheckDialog
        open={openDialogId === "pooled-variance-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Pooled Variance & Cohen d")}
      />
      <ConfidenceIntervalMeanCheckDialog
        open={openDialogId === "confidence-interval-mean-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Confidence Interval for a Mean")}
      />
      <CentrifugeRcfRpmCheckDialog
        open={openDialogId === "centrifuge-rcf-rpm-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Centrifuge RCF & RPM")}
      />
      <BeerLambertAbsorbanceCheckDialog
        open={openDialogId === "beer-lambert-absorbance-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Beer-Lambert Absorbance")}
      />
      <PcrMastermixVolumeCheckDialog
        open={openDialogId === "pcr-mastermix-volume-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("PCR Mastermix Volume")}
      />
      <TitrationMolarityCheckDialog
        open={openDialogId === "titration-molarity-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Titration Molarity (1:1)")}
      />
      <InfusionRateMlhrCheckDialog
        open={openDialogId === "infusion-rate-mlhr-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Infusion Rate (mL/h)")}
      />
      <DosePerKgCheckDialog
        open={openDialogId === "dose-per-kg-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Weight-Based Dose (mg/kg)")}
      />
      <ExtractionRatioCheckDialog
        open={openDialogId === "extraction-ratio-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Extraction Ratio")}
      />
      <TherapeuticIndexCheckDialog
        open={openDialogId === "therapeutic-index-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Therapeutic Index")}
      />
      <CorrectedCalciumCheckDialog
        open={openDialogId === "corrected-calcium-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Corrected Calcium (Albumin)")}
      />
      <CorrectedSodiumGlucoseCheckDialog
        open={openDialogId === "corrected-sodium-glucose-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Corrected Sodium (Glucose)")}
      />
      <CardiacOutputStrokeVolumeCheckDialog
        open={openDialogId === "cardiac-output-stroke-volume-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Cardiac Output & Stroke Volume")}
      />
      <TargetHeartRateCheckDialog
        open={openDialogId === "target-heart-rate-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Target Heart Rate")}
      />
      <StandardErrorMeanCheckDialog
        open={openDialogId === "standard-error-mean-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Standard Error of the Mean")}
      />
      <PercentErrorCheckDialog
        open={openDialogId === "percent-error-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Percent Error (Signed)")}
      />
      <WeightedMeanCheckDialog
        open={openDialogId === "weighted-mean-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Weighted Mean")}
      />
      <LinearInterpolationCheckDialog
        open={openDialogId === "linear-interpolation-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Linear Interpolation")}
      />
      <CellSeedingDensityCheckDialog
        open={openDialogId === "cell-seeding-density-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Cell Seeding Density")}
      />
      <DnaAmountPmolCheckDialog
        open={openDialogId === "dna-amount-pmol-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("DNA Amount (pmol)")}
      />
      <GelAgaroseMassCheckDialog
        open={openDialogId === "gel-agarose-mass-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Agarose Gel Mass")}
      />
      <AntibioticStockVolumeCheckDialog
        open={openDialogId === "antibiotic-stock-volume-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Antibiotic Stock Volume")}
      />
      <FreeDrugConcentrationCheckDialog
        open={openDialogId === "free-drug-concentration-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Free Drug Concentration")}
      />
      <ReceptorOccupancyCheckDialog
        open={openDialogId === "receptor-occupancy-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Receptor Occupancy")}
      />
      <SteadyStateConcentrationCheckDialog
        open={openDialogId === "steady-state-concentration-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Steady-State Concentration")}
      />
      <PercentInhibitionCheckDialog
        open={openDialogId === "percent-inhibition-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Percent Inhibition")}
      />
      <BunCreatinineRatioCheckDialog
        open={openDialogId === "bun-creatinine-ratio-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("BUN/Creatinine Ratio")}
      />
      <UrineOutputRateCheckDialog
        open={openDialogId === "urine-output-rate-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Urine Output Rate")}
      />
      <ShockIndexCheckDialog
        open={openDialogId === "shock-index-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Shock Index")}
      />
      <WeightChangePercentCheckDialog
        open={openDialogId === "weight-change-percent-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Weight Change (%)")}
      />
      <GeometricMeanCheckDialog
        open={openDialogId === "geometric-mean-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Geometric Mean (Two Values)")}
      />
      <HarmonicMeanCheckDialog
        open={openDialogId === "harmonic-mean-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Harmonic Mean (Two Values)")}
      />
      <RootMeanSquareCheckDialog
        open={openDialogId === "root-mean-square-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Root Mean Square (Two Values)")}
      />
      <CoefficientDeterminationCheckDialog
        open={openDialogId === "coefficient-determination-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Coefficient of Determination (R2)")}
      />
      <CultureMediaVolumeCheckDialog
        open={openDialogId === "culture-media-volume-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Culture Media Volume")}
      />
      <GlycerolStockPercentCheckDialog
        open={openDialogId === "glycerol-stock-percent-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Glycerol Stock Percent (v/v)")}
      />
      <ProteinLoadingMassCheckDialog
        open={openDialogId === "protein-loading-mass-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Protein Loading Mass")}
      />
      <GelLoadingDyeVolumeCheckDialog
        open={openDialogId === "gel-loading-dye-volume-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Gel Loading Dye Volume")}
      />
      <DoseIntervalFrequencyCheckDialog
        open={openDialogId === "dose-interval-frequency-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Dose Interval Frequency")}
      />
      <TabletTotalDoseCheckDialog
        open={openDialogId === "tablet-total-dose-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Tablet Total Dose")}
      />
      <MgmlUgmlConcentrationCheckDialog
        open={openDialogId === "mgml-ugml-concentration-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Concentration mg/mL to ug/mL")}
      />
      <DailyDoseTotalCheckDialog
        open={openDialogId === "daily-dose-total-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Daily Dose Total")}
      />
      <FluidBalanceNetCheckDialog
        open={openDialogId === "fluid-balance-net-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Fluid Balance (Net)")}
      />
      <RespiratoryPeriodCheckDialog
        open={openDialogId === "respiratory-period-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Respiratory Period")}
      />
      <TemperatureFahrenheitCelsiusCheckDialog
        open={openDialogId === "temperature-fahrenheit-celsius-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Temperature Fahrenheit / Celsius")}
      />
      <StepCountDistanceCheckDialog
        open={openDialogId === "step-count-distance-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Step Count Distance")}
      />
      <MidrangeCheckDialog
        open={openDialogId === "midrange-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Midrange")}
      />
      <RangeWidthCheckDialog
        open={openDialogId === "range-width-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Range Width")}
      />
      <OddsFromProbabilityCheckDialog
        open={openDialogId === "odds-from-probability-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Odds from Probability")}
      />
      <InterquartileRangeCheckDialog
        open={openDialogId === "interquartile-range-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Interquartile Range (IQR)")}
      />
      <CellSuspensionVolumeCheckDialog
        open={openDialogId === "cell-suspension-volume-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Cell Suspension Volume")}
      />
      <SampleDilutionFactorCheckDialog
        open={openDialogId === "sample-dilution-factor-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Sample Dilution Factor")}
      />
      <GelWellVolumeCheckDialog
        open={openDialogId === "gel-well-volume-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Gel Well Volume")}
      />
      <RnaYieldPerMillionCellsCheckDialog
        open={openDialogId === "rna-yield-per-million-cells-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("RNA Yield per Million Cells")}
      />
      <InfusionTotalVolumeCheckDialog
        open={openDialogId === "infusion-total-volume-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Infusion Total Volume")}
      />
      <SurfaceAreaDoseTotalCheckDialog
        open={openDialogId === "surface-area-dose-total-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Surface Area Dose Total")}
      />
      <AucTrapezoidSegmentCheckDialog
        open={openDialogId === "auc-trapezoid-segment-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("AUC Trapezoid Segment")}
      />
      <PercentRemainingCheckDialog
        open={openDialogId === "percent-remaining-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Percent Remaining")}
      />
      <HeartRatePeriodCheckDialog
        open={openDialogId === "heart-rate-period-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Heart Rate Period")}
      />
      <ProteinCalorieGramsCheckDialog
        open={openDialogId === "protein-calorie-grams-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Protein Calorie Grams")}
      />
      <SleepCycleDurationCheckDialog
        open={openDialogId === "sleep-cycle-duration-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Sleep Cycle Duration")}
      />
      <HydrationRateCheckDialog
        open={openDialogId === "hydration-rate-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Hydration Rate")}
      />
      <SdVarianceCheckDialog
        open={openDialogId === "sd-variance-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("SD / Variance")}
      />
      <ProportionPercentCheckDialog
        open={openDialogId === "proportion-percent-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Proportion Percent")}
      />
      <SumOfSquaresMeanCheckDialog
        open={openDialogId === "sum-of-squares-mean-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Sum of Squares Mean")}
      />
      <ExpectedCountProportionCheckDialog
        open={openDialogId === "expected-count-proportion-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Expected Count from Proportion")}
      />
      <IncubationTotalDurationCheckDialog
        open={openDialogId === "incubation-total-duration-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Incubation Total Duration")}
      />
      <CellViabilityPercentCheckDialog
        open={openDialogId === "cell-viability-percent-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Cell Viability Percent")}
      />
      <DnaConcentrationA260CheckDialog
        open={openDialogId === "dna-concentration-a260-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("DNA Concentration from A260")}
      />
      <GelRunDistanceCheckDialog
        open={openDialogId === "gel-run-distance-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Gel Run Distance")}
      />
      <VolumeDistributionCheckDialog
        open={openDialogId === "volume-distribution-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Volume of Distribution")}
      />
      <EliminationRateConstantCheckDialog
        open={openDialogId === "elimination-rate-constant-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Elimination Rate Constant")}
      />
      <BioavailabilityPercentCheckDialog
        open={openDialogId === "bioavailability-percent-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Bioavailability Percent")}
      />
      <PeakTroughRatioCheckDialog
        open={openDialogId === "peak-trough-ratio-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Peak / Trough Ratio")}
      />
      <PulsePressureCheckDialog
        open={openDialogId === "pulse-pressure-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Pulse Pressure")}
      />
      <MinuteVentilationCheckDialog
        open={openDialogId === "minute-ventilation-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Minute Ventilation")}
      />
      <WaterIntakePerKgCheckDialog
        open={openDialogId === "water-intake-per-kg-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Water Intake per kg")}
      />
      <SleepEfficiencyPercentCheckDialog
        open={openDialogId === "sleep-efficiency-percent-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Sleep Efficiency Percent")}
      />
      <FRatioVariancesCheckDialog
        open={openDialogId === "f-ratio-variances-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("F Ratio of Variances")}
      />
      <DegreesFreedomTwoSampleCheckDialog
        open={openDialogId === "degrees-freedom-two-sample-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Degrees of Freedom (Two Sample)")}
      />
      <SampleTotalGroupsCheckDialog
        open={openDialogId === "sample-total-groups-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Sample Total from Groups")}
      />
      <VarianceMeanRatioCheckDialog
        open={openDialogId === "variance-mean-ratio-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Variance / Mean Ratio")}
      />
      <AliquotCountCheckDialog
        open={openDialogId === "aliquot-count-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Aliquot Count")}
      />
      <GelBufferVolumeCheckDialog
        open={openDialogId === "gel-buffer-volume-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Gel Buffer Volume")}
      />
      <ProteinYieldPerLitreCheckDialog
        open={openDialogId === "protein-yield-per-litre-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Protein Yield per Litre")}
      />
      <PlasmidMassPerReactionCheckDialog
        open={openDialogId === "plasmid-mass-per-reaction-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Plasmid Mass per Reaction")}
      />
      <HalfLifeCountCheckDialog
        open={openDialogId === "half-life-count-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Half-Life Count")}
      />
      <DrugAmountPerVialCheckDialog
        open={openDialogId === "drug-amount-per-vial-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Drug Amount per Vial")}
      />
      <CumulativeDoseCheckDialog
        open={openDialogId === "cumulative-dose-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Cumulative Dose")}
      />
      <WeightBasedInfusionRateCheckDialog
        open={openDialogId === "weight-based-infusion-rate-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Weight-Based Infusion Rate")}
      />
      <AnkleBrachialIndexCheckDialog
        open={openDialogId === "ankle-brachial-index-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Ankle-Brachial Index")}
      />
      <WaistHipRatioCheckDialog
        open={openDialogId === "waist-hip-ratio-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Waist-Hip Ratio")}
      />
      <HeartRateReserveCheckDialog
        open={openDialogId === "heart-rate-reserve-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Heart Rate Reserve")}
      />
      <EjectionFractionPercentCheckDialog
        open={openDialogId === "ejection-fraction-percent-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Ejection Fraction Percent")}
      />
      <MarginOfErrorCheckDialog
        open={openDialogId === "margin-of-error-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Margin of Error")}
      />
      <VarianceOfMeanCheckDialog
        open={openDialogId === "variance-of-mean-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Variance of the Mean")}
      />
      <PercentileRankPercentCheckDialog
        open={openDialogId === "percentile-rank-percent-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Percentile Rank Percent")}
      />
      <TStatisticMeanDifferenceCheckDialog
        open={openDialogId === "t-statistic-mean-difference-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("T Statistic from Mean Difference")}
      />
      <CultureFlaskCountCheckDialog
        open={openDialogId === "culture-flask-count-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Culture Flask Count")}
      />
      <DnaMassPerLaneCheckDialog
        open={openDialogId === "dna-mass-per-lane-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("DNA Mass per Lane")}
      />
      <EnzymeUnitsPerReactionCheckDialog
        open={openDialogId === "enzyme-units-per-reaction-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Enzyme Units per Reaction")}
      />
      <AntibodyMassPerSampleCheckDialog
        open={openDialogId === "antibody-mass-per-sample-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Antibody Mass per Sample")}
      />
      <ExposurePerDoseCheckDialog
        open={openDialogId === "exposure-per-dose-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Exposure per Dose")}
      />
      <MedicationCourseDaysCheckDialog
        open={openDialogId === "medication-course-days-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Medication Course Days")}
      />
      <InfusionBagCountCheckDialog
        open={openDialogId === "infusion-bag-count-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Infusion Bag Count")}
      />
      <ClearancePerKgCheckDialog
        open={openDialogId === "clearance-per-kg-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Clearance per kg")}
      />
      <BodyFatMassCheckDialog
        open={openDialogId === "body-fat-mass-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Body Fat Mass")}
      />
      <CalorieDeficitTotalCheckDialog
        open={openDialogId === "calorie-deficit-total-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Calorie Deficit Total")}
      />
      <ExerciseSessionTotalDurationCheckDialog
        open={openDialogId === "exercise-session-total-duration-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Exercise Session Total Duration")}
      />
      <ProteinIntakePerKgCheckDialog
        open={openDialogId === "protein-intake-per-kg-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Protein Intake per kg")}
      />
      <MeanFromTotalCheckDialog
        open={openDialogId === "mean-from-total-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Mean from Total")}
      />
      <ConfidenceIntervalWidthCheckDialog
        open={openDialogId === "confidence-interval-width-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Confidence Interval Width")}
      />
      <ResidualValueCheckDialog
        open={openDialogId === "residual-value-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Residual Value")}
      />
      <SlopeRiseRunCheckDialog
        open={openDialogId === "slope-rise-run-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Slope from Rise and Run")}
      />
      <PrimerMassPerReactionCheckDialog
        open={openDialogId === "primer-mass-per-reaction-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Primer Mass per Reaction")}
      />
      <CentrifugeTubeCountCheckDialog
        open={openDialogId === "centrifuge-tube-count-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Centrifuge Tube Count")}
      />
      <SequencingTotalBasesCheckDialog
        open={openDialogId === "sequencing-total-bases-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Sequencing Total Bases")}
      />
      <BufferSaltMassCheckDialog
        open={openDialogId === "buffer-salt-mass-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Buffer Salt Mass")}
      />
      <InfusionDurationCheckDialog
        open={openDialogId === "infusion-duration-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Infusion Duration")}
      />
      <TabletTotalStrengthCheckDialog
        open={openDialogId === "tablet-total-strength-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Tablet Total Strength")}
      />
      <DoseIntervalCountCheckDialog
        open={openDialogId === "dose-interval-count-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Dose Interval Count")}
      />
      <BioavailabilityAbsorbedDoseCheckDialog
        open={openDialogId === "bioavailability-absorbed-dose-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Bioavailability Absorbed Dose")}
      />
      <LeanMassFromFatCheckDialog
        open={openDialogId === "lean-mass-from-fat-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Lean Mass from Fat")}
      />
      <StepTotalDistanceCheckDialog
        open={openDialogId === "step-total-distance-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Step Total Distance")}
      />
      <SleepTotalMinutesCheckDialog
        open={openDialogId === "sleep-total-minutes-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Sleep Total Minutes")}
      />
      <FluidIntakePerKgCheckDialog
        open={openDialogId === "fluid-intake-per-kg-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Fluid Intake per kg")}
      />
      <VarianceFromStandardDeviationCheckDialog
        open={openDialogId === "variance-from-standard-deviation-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Variance from Standard Deviation")}
      />
      <RangeFromExtremesCheckDialog
        open={openDialogId === "range-from-extremes-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Range from Extremes")}
      />
      <StandardErrorFromSdCheckDialog
        open={openDialogId === "standard-error-from-sd-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Standard Error from SD")}
      />
      <ZScoreValueCheckDialog
        open={openDialogId === "z-score-value-check"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Z Score Value")}
      />
      <DmsMapseqQcDialog
        open={openDialogId === "dms-mapseq-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("DMS-MaPseq QC")}
      />
      <CefoxitinNtmPkDosingDialog
        open={openDialogId === "cefoxitin-ntm-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Cefoxitin NTM PK")}
      />
      <ParisDuplexQcDialog
        open={openDialogId === "paris-duplex-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("PARIS Duplex QC")}
      />
      <CeftarolinePkDosingDialog
        open={openDialogId === "ceftaroline-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Ceftaroline PK")}
      />
      <KethoxalRnaQcDialog
        open={openDialogId === "kethoxal-rna-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Kethoxal-seq QC")}
      />
      <PentamidinePkDosingDialog
        open={openDialogId === "pentamidine-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Pentamidine PK")}
      />
      <HiclipRnaQcDialog
        open={openDialogId === "hiclip-rna-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("hiCLIP QC")}
      />
      <AtovaquonePkDosingDialog
        open={openDialogId === "atovaquone-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Atovaquone PK")}
      />
      <BlessDsbQcDialog
        open={openDialogId === "bless-dsb-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("BLESS DSB QC")}
      />
      <PyrimethaminePkDosingDialog
        open={openDialogId === "pyrimethamine-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Pyrimethamine PK")}
      />
      <GuideSeqOfftargetQcDialog
        open={openDialogId === "guide-seq-offtarget-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("GUIDE-seq QC")}
      />
      <DapsonePkDosingDialog
        open={openDialogId === "dapsone-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Dapsone PK")}
      />
      <DigenomeSeqQcDialog
        open={openDialogId === "digenome-seq-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Digenome-seq QC")}
      />
      <PrimaquinePkDosingDialog
        open={openDialogId === "primaquine-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Primaquine PK")}
      />
      <CircleSeqQcDialog
        open={openDialogId === "circle-seq-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("CIRCLE-seq QC")}
      />
      <ArtesunatePkDosingDialog
        open={openDialogId === "artesunate-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Artesunate PK")}
      />
      <DiscoverSeqQcDialog
        open={openDialogId === "discover-seq-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("DISCOVER-seq QC")}
      />
      <MefloquinePkDosingDialog
        open={openDialogId === "mefloquine-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Mefloquine PK")}
      />
      <SiteSeqOfftargetQcDialog
        open={openDialogId === "site-seq-offtarget-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("SITE-seq QC")}
      />
      <PraziquantelPkDosingDialog
        open={openDialogId === "praziquantel-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Praziquantel PK")}
      />
      <SblissDsbQcDialog
        open={openDialogId === "sbliss-dsb-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("sBLISS DSB QC")}
      />
      <AlbendazolePkDosingDialog
        open={openDialogId === "albendazole-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Albendazole PK")}
      />
      <HtgtsTranslocQcDialog
        open={openDialogId === "htgts-transloc-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("LAM-HTGTS QC")}
      />
      <IvermectinPkDosingDialog
        open={openDialogId === "ivermectin-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Ivermectin PK")}
      />
      <DsbcaptureSeqQcDialog
        open={openDialogId === "dsbcapture-seq-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("DSBCapture QC")}
      />
      <NitazoxanidePkDosingDialog
        open={openDialogId === "nitazoxanide-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Nitazoxanide PK")}
      />
      <BreakSeqDsbQcDialog
        open={openDialogId === "break-seq-dsb-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Break-seq QC")}
      />
      <MiltefosinePkDosingDialog
        open={openDialogId === "miltefosine-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Miltefosine PK")}
      />
      <GotisOfftargetQcDialog
        open={openDialogId === "gotis-offtarget-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("GOTI QC")}
      />
      <BenznidazolePkDosingDialog
        open={openDialogId === "benznidazole-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Benznidazole PK")}
      />
      <UditasEditQcDialog
        open={openDialogId === "uditas-edit-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("UDiTaS QC")}
      />
      <NifurtimoxPkDosingDialog
        open={openDialogId === "nifurtimox-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Nifurtimox PK")}
      />
      <CastSeqOfftargetQcDialog
        open={openDialogId === "cast-seq-offtarget-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("CAST-Seq QC")}
      />
      <TriclabendazolePkDosingDialog
        open={openDialogId === "triclabendazole-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Triclabendazole PK")}
      />
      <PemSeqDsbQcDialog
        open={openDialogId === "pem-seq-dsb-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("PEM-seq QC")}
      />
      <ParomomycinPkDosingDialog
        open={openDialogId === "paromomycin-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Paromomycin PK")}
      />
      <IdlvCaptureQcDialog
        open={openDialogId === "idlv-capture-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("IDLV Capture QC")}
      />
      <SuraminPkDosingDialog
        open={openDialogId === "suramin-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Suramin PK")}
      />
      <TagSeqOfftargetQcDialog
        open={openDialogId === "tag-seq-offtarget-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("TAG-seq QC")}
      />
      <TinidazolePkDosingDialog
        open={openDialogId === "tinidazole-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Tinidazole PK")}
      />
      <ChangeSeqOfftargetQcDialog
        open={openDialogId === "change-seq-offtarget-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("CHANGE-seq QC")}
      />
      <MebendazolePkDosingDialog
        open={openDialogId === "mebendazole-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Mebendazole PK")}
      />
      <OneSeqOfftargetQcDialog
        open={openDialogId === "one-seq-offtarget-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("ONE-seq QC")}
      />
      <SecnidazolePkDosingDialog
        open={openDialogId === "secnidazole-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Secnidazole PK")}
      />
      <TtissOfftargetQcDialog
        open={openDialogId === "ttiss-offtarget-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("TTISS QC")}
      />
      <PyrantelPkDosingDialog
        open={openDialogId === "pyrantel-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Pyrantel PK")}
      />
      <RhampseqEditQcDialog
        open={openDialogId === "rhampseq-edit-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("rhAmpSeq QC")}
      />
      <EflornithinePkDosingDialog
        open={openDialogId === "eflornithine-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Eflornithine PK")}
      />
      <EndSeqDsbQcDialog
        open={openDialogId === "end-seq-dsb-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("END-seq QC")}
      />
      <FexinidazolePkDosingDialog
        open={openDialogId === "fexinidazole-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Fexinidazole PK")}
      />
      <T7e1MismatchQcDialog
        open={openDialogId === "t7e1-mismatch-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("T7E1 QC")}
      />
      <DiethylcarbamazinePkDosingDialog
        open={openDialogId === "diethylcarbamazine-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("DEC PK")}
      />
      <CutTagChromatinQcDialog
        open={openDialogId === "cut-tag-chromatin-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("CUT&Tag QC")}
      />
      <NiclosamidePkDosingDialog
        open={openDialogId === "niclosamide-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Niclosamide PK")}
      />
      <CutRunChromatinQcDialog
        open={openDialogId === "cut-run-chromatin-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("CUT&RUN QC")}
      />
      <ArtemetherLumefantrinePkDosingDialog
        open={openDialogId === "artemether-lumefantrine-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Artemether-Lumefantrine PK")}
      />
      <MicroCChromatinQcDialog
        open={openDialogId === "micro-c-chromatin-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Micro-C QC")}
      />
      <StibogluconatePkDosingDialog
        open={openDialogId === "stibogluconate-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Stibogluconate PK")}
      />
      <HiChipLoopQcDialog
        open={openDialogId === "hi-chip-loop-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("HiChIP QC")}
      />
      <MelarsoprolPkDosingDialog
        open={openDialogId === "melarsoprol-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Melarsoprol PK")}
      />
      <ChiaPetLoopQcDialog
        open={openDialogId === "chia-pet-loop-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("ChIA-PET QC")}
      />
      <MeglumineAntimoniatePkDialog
        open={openDialogId === "meglumine-antimoniate-pk"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Meglumine Antimoniate PK")}
      />
      <PlacSeqLoopQcDialog
        open={openDialogId === "plac-seq-loop-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("PLAC-Seq QC")}
      />
      <ChloroquinePkDosingDialog
        open={openDialogId === "chloroquine-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Chloroquine PK")}
      />
      <CaptureCTargetQcDialog
        open={openDialogId === "capture-c-target-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Capture-C QC")}
      />
      <TafenoquinePkDosingDialog
        open={openDialogId === "tafenoquine-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Tafenoquine PK")}
      />
      <ThreeCQpcrLoopQcDialog
        open={openDialogId === "three-c-qpcr-loop-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("3C-qPCR QC")}
      />
      <QuininePkDosingDialog
        open={openDialogId === "quinine-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Quinine PK")}
      />
      <Gam3dCryosectionQcDialog
        open={openDialogId === "gam-3d-cryosection-qc"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("GAM 3D QC")}
      />
      <AmodiaquinePkDosingDialog
        open={openDialogId === "amodiaquine-pk-dosing"}
        onClose={() => setOpenDialogId(null)}
        onCreateTable={createTable("Amodiaquine PK")}
      />
    </>
  );
}
