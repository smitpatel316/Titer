// MCP adapter for the Scientific Workbench calculators (post-2.25.0).
// One read-only MCP tool dispatches to the same pure engines the hub
// panels/dialogs use; input is a JSON object whose fields mirror each
// engine's TypeScript input (see WORKBENCH_MCP_EXAMPLES).
import { WORKBENCH_TOOLS } from "./lab-workbench-registry";
import { analyzeEnzymeKinetics } from "../stats/xy/enzyme-kinetics-summary";
import { computeChengPrusoff, computeSchildRegression } from "../stats/xy/receptor-binding-summary";
import { analyzeExponentialGrowth } from "../stats/xy/growth-kinetics";
import { computeBioequivalence } from "../stats/xy/bioequivalence";
import { fitAndInterpolateElisa4pl } from "./elisa-standard-curve";
import { fitDoseResponse4PL } from "../stats/xy/dose-response-quick";
import { analyzeProteinAssay } from "./protein-assay";
import { computeBufferRecipe } from "./buffer-calculator";
import { analyzeOligo, computePcrMasterMix, convertNucleicAcid } from "./oligo-pcr-calc";
import { computeCellSeedingPlan } from "./cell-seeding";
import { buildSerialDilutionRecipe } from "./serial-dilution";
import { computeStockMassMg, convertConcentration, solveC1V1 } from "./bio-unit-converter";
import { computeQpcrDdct } from "./qpcr-ddct";
import { normalizeWesternBlot } from "./western-blot-norm";
import { assignWellRole, createPlateLayout, fillSerialDilutionStandards, plateLayoutToTableData, summarizePlateLayout } from "./plate-layout-designer";
import { runPassingBablok } from "../stats/xy/passing-bablok";
import { computeMethodAgreement } from "../stats/column/method-agreement";
import { analyzeRocCutoffs, comparePairedRocCurves } from "../stats/column/roc-cutoff";
import { computeDiagnosticAccuracy } from "../stats/contingency/diagnostic-accuracy";
import { computeContingencyRiskMetrics } from "../stats/contingency/risk-ratios";
import { runNonInferiorityTost } from "../stats/column/noninferiority-tost";
import { computePowerSuite } from "../stats/column/power-suite";
import { computeSurvivalPowerForEvents, computeSurvivalSampleSize } from "../stats/survival/survival-power";
import { computeNntFromRates, computeTwoGroupEffectSizes } from "../stats/column/effect-sizes";
import { computeBootstrapCi, runTwoGroupPermutationTest } from "../stats/column/bootstrap-ci";
import { compareSurvivalLogRank, computeKaplanMeier } from "../stats/survival/km-logrank";
import { computeMetaDiagnostics } from "../stats/column/meta-diagnostics";
import { classifyVolcanoHits } from "../stats/column/multiple-testing";
import { detectOutliers } from "../stats/column/outlier-suite";
import { computePlateQc } from "./plate-qc";
import { formatManuscriptStats } from "./manuscript-stats-format";
import { runCochransQ, runMcNemarTest } from "../stats/contingency/paired-proportions";
import { runAssumptionDiagnostics } from "../stats/column/assumption-diagnostics";
import { simulatePkDosing } from "../stats/xy/pk-dosing-sim";
import { computeLigationPlan, computeTransformationEfficiency } from "./cloning-calculator";
import { runMannWhitneySuite, runWilcoxonSignedRank } from "../stats/column/nonparam-rank-suite";
import { analyzeCalibrationCurve } from "../stats/xy/calibration-lod";
import { computeCronbachAlpha, computeFleissKappa } from "../stats/column/reliability-suite";
import { analyzeNucleicAcidUv, computeBeerLambert, convertCentrifuge } from "./bench-biophysics";
import { runKruskalDunn } from "../stats/column/kruskal-dunn-suite";
import { computeCorrelationMatrix, computePartialCorrelation } from "../stats/xy/correlation-suite";
import { computeProportionCis, runCochranArmitageTrend } from "../stats/contingency/proportion-trend";
import { generateRandomizationPlan } from "./randomization-blinding";
import { runWelchAnovaSuite } from "../stats/column/welch-anova-suite";
import { runJzsBayesTTest } from "../stats/column/bayes-t-suite";
import { comparePoissonRates, computeSinglePoissonRate } from "../stats/contingency/poisson-rates";
import { analyzeViabilityAssay } from "./viability-assay";
import { runFriedmanPostHoc } from "../stats/column/friedman-posthoc";
import { analyzeContingencyTable, runGoodnessOfFit } from "../stats/contingency/chisq-table-suite";
import { fitExponentialDecay } from "../stats/xy/exp-decay-quick";
import { computeCfuTiter, computeMoiPlan, computeReedMuenchTcid50 } from "./microbiology-titer";
import { fitLogisticQuick } from "../stats/xy/logistic-quick";
import { runTwoWayAnovaSuite } from "../stats/grouped/two-way-anova-suite";
import { computeReferenceIntervals } from "../stats/column/reference-intervals";
import { computeDegreeOfLabeling, computeFret, computeMicroscopyResolution } from "./spectroscopy-optics";
import { runAncovaSuite } from "../stats/column/ancova-suite";
import { computeChengPrusoffKi, fitHillCooperativity, fitSchildRegression } from "../stats/xy/hill-schild-pd";
import { fitParametricSurvival } from "../stats/survival/parametric-survival";
import { computeChromatographyPeak, computeInjectionRsd, computePeakResolution } from "./chromatography-qc";
import { runRmSphericitySuite } from "../stats/column/rm-sphericity-suite";
import { runTrendChangePointSuite } from "../stats/xy/trend-changepoint";
import { runHotellingMahalanobis } from "../stats/multiple/hotelling-mahalanobis";
import { computeIsotopeDecay, computeSpecificActivity, convertRadioactivity } from "./radioisotope-decay";
// Sweep 179 (#681-#688; #676 wires #645-#680, union = 71 tools).
import { runMantelHaenszel } from "../stats/contingency/mantel-haenszel";
import { runCircularStats } from "../stats/column/circular-stats";
import { fitPolynomialModelSelect } from "../stats/xy/polynomial-model-select";
import { computeAgaroseGelRecipe, computeSdsPageRecipe, fitGelLadder } from "./gel-electrophoresis";
import { computeToleranceIntervals } from "../stats/column/tolerance-intervals";
import { runIccRepeatability } from "../stats/column/icc-repeatability";
import { fitPoissonRegressionQuick } from "../stats/xy/poisson-regression-quick";
import { computeCryoMediaMix, computeIncubatorGas, computeSolutionOsmolarity } from "./cell-media-osmolarity";
import { runWestgardSpc } from "../stats/column/westgard-spc";
import { computeLinkageDisequilibrium, testHardyWeinberg, testSnpAssociation } from "../stats/contingency/hardy-weinberg-ld";
import { fitProbitLd50 } from "../stats/xy/probit-ld50";
import { computeNernstGhk, fitArrhenius, fitVantHoff } from "./biophysics-thermo";
import { computeSpilloverFromControls } from "../flow/comp-controls";
import { computeWeightedKappa } from "../stats/contingency/weighted-kappa";
import { computeFdrSuite } from "../stats/column/fdr-qvalue-suite";
import { computeDemingRegression } from "../stats/xy/deming-method-suite";
import { computeEnzymeActivity, computeEnzymeDilution, computeSaturationPlan } from "./enzyme-assay-prep";

// Post-2.28.0 wiring (84 engines).
import { computeConjugationReaction, computeHicWeightedDar, computeUvVisDar } from "./adc-dar-calculator";
import { computeBrothMicrodilution, computeFiciSynergy, computeMbcMicRatio } from "./antimicrobial-mic-fic";
import { computeAutocorrelation } from "../stats/column/autocorrelation-suite";
import { analyzeBayesAbBeta } from "../stats/contingency/bayes-ab-beta-suite";
import { analyzeBenfordAudit } from "../stats/column/benford-digit-audit";
import { computeParallelLinePotency } from "../stats/xy/bioassay-potency";
import { computeBioreactorGrowth, computeOxygenTransfer, computeSpecificProductivity } from "./bioprocess-bioreactor";
import { fitPowerTransform } from "../stats/xy/box-cox-yeo-johnson";
import { analyzeBrunnerMunzel } from "../stats/column/brunner-munzel-suite";
import { analyzeCalibrationBrier } from "../stats/column/calibration-brier-suite";
import { fitCanonicalCorrelation } from "../stats/multiple/canonical-correlation-suite";
import { computeCarTDoseHarvest, computeCellExpansion, computeEtCoCulture } from "./cell-therapy-expansion";
import { computeRcfRpm, computeRotorKFactor, computeSucroseGradient } from "./centrifugation-rotor";
import { fitCircularLinear } from "../stats/xy/circular-linear-regression";
import { computeCrtBinary, computeCrtContinuous, computeSteppedWedgeDeff } from "../stats/column/cluster-trial-power";
import { computeBowkerSymmetry, computeCochranQ } from "../stats/contingency/cochran-bowker-suite";
import { analyzeCompositionalClr } from "../stats/multiple/compositional-clr-suite";
import { compareDependentCorrelations, compareIndependentCorrelations, correctAttenuation } from "../stats/xy/correlation-compare-suite";
import { fitCosinor } from "../stats/xy/cosinor-rhythm";
import { computeCountOverdispersion } from "../stats/column/count-overdispersion";
import { fitCoxSchoenfeldTest } from "../stats/survival/cox-ph-schoenfeld-test";
import { computeClonalScreening, computeEditingOutcomes, computeRnpComplex } from "./crispr-editing-calc";
import { analyzeCrossoverBioequivalence } from "../stats/grouped/crossover-bioequivalence-suite";
import { computeCryoFreezeMix, computeLyoCake, computePostThawRecovery } from "./cryo-lyo-formulation";
import { computeDdpcrCnv, computeDdpcrConcentration, computeRareMutationFa } from "./ddpcr-poisson-calc";
import { analyzeDecisionCurve } from "../stats/column/decision-curve-suite";
import { compareRocDeLong } from "../stats/column/delong-roc-compare";
import { computeDistributionDistance } from "../stats/column/distribution-distance";
import { computeDlsPdi, computeStokesEinstein, computeZetaPotential } from "./dls-zeta-calc";
import { analyzeDoeFactorial } from "../stats/grouped/doe-factorial-suite";
import { fitElasticNet } from "../stats/multiple/elastic-net-regression";
import { computeCableTheory, computeMembraneRC, computeVoltageClampError } from "./electrophysiology-patch";
import { computePoissonExactCi, computeProportionCis as computeProportionCisWb } from "../stats/contingency/exact-ci-suite";
import { fitGpdPwm } from "../stats/column/extreme-value-gpd-suite";
import { computeExponentialFeed, computeIvcdQp, computeOsmolalityBalance } from "./fed-batch-bioreactor-calc";
import { fitGeeExchangeable } from "../stats/grouped/gee-exchangeable-suite";
import { runGrangerCausality } from "../stats/xy/granger-causality-suite";
import { computeGroupSequential } from "../stats/column/group-sequential";
import { computeHarrellCIndex } from "../stats/survival/harrell-c-index";
import { computeCryoVials, computeHemocytometer, computePassageSplit } from "./hemocytometer-culture";
import { computeDwellDelay, computeGeometricScale, computeUspSuitability } from "./hplc-method-transfer";
import { computeGmtCohort, computeNt50Interpolation, computeSerialDilutionPlan } from "./immunology-elisa-titer";
import { fitIsotonicPava } from "../stats/xy/isotonic-pava-suite";
import { analyzeKrippendorffAlpha } from "../stats/contingency/krippendorff-alpha-suite";
import { analyzeLandmarkHazard } from "../stats/survival/landmark-hazard-suite";
import { fitLinearDiscriminant } from "../stats/multiple/linear-discriminant-suite";
import { computeFourLipidMix, computeMicrofluidicMixing, computeNpRatio } from "./lipid-nanoparticle-formulation";
import { computeEsiAdducts, computeIsotopePattern } from "./mass-spec-isotopes";
import { computeChargeDeconvolution, computePeptideProperties, computePpmMassError } from "./mass-spec-peptide";
import { analyzeMediation } from "../stats/multiple/mediation-analysis";
import { fitMetaRegression } from "../stats/column/meta-regression-suite";
import { computeChannelShear, computePecletMixing, computeReynoldsFlow } from "./microfluidics-rheology-calc";
import { computeCameraSampling, computeImageSnr, computeOpticalResolution } from "./microscopy-imaging";
import { fitNegativeBinomialMle } from "../stats/column/negative-binomial-mle";
import { analyzeNetReclassification } from "../stats/contingency/net-reclassification-idi";
import { computeLibraryMolarity, computePoolBalance, computeSequencingCoverage } from "./ngs-sequencing-calc";
import { computeJonckheereTerpstra, computePageL } from "../stats/column/ordered-trend-suite";
import { computeGrowthTgi, computeMatrigelDomes, computeSpheroidVolume } from "./organoid-spheroid-calc";
import { fitPathAnalysis } from "../stats/multiple/path-analysis-sem";
import { analyzePermanova } from "../stats/multiple/permanova-distance-suite";
import { analyzePermutationTest } from "../stats/column/permutation-test-suite";
import { computeAllometricScaling, computeFdaHedMrsd, computeMabelDose } from "./pharmacokinetics-allometry";
import { fitPkTwoCompartment } from "../stats/xy/pk-two-compartment";
import { fitPlsRegression } from "../stats/multiple/pls-regression-suite";
import { fitPropensityIptw } from "../stats/multiple/propensity-iptw-suite";
import { computeArrheniusStability, computeGibbsHelmholtz, computeQ10ShelfLife } from "./protein-stability-arrhenius";
import { computeDiafiltration, computeProteinA280, computeUltrafiltration } from "./protein-tff-a280";
import { fitQuantileRegression } from "../stats/xy/quantile-regression";
import { computeChengPrusoff as computeChengPrusoffWb, computeScatchardLinear, computeSpecificActivityFmol } from "./radioligand-binding-calc";
import { computeRidgeCollinearity } from "../stats/multiple/ridge-collinearity";
import { computeRmstComparison } from "../stats/survival/rmst-suite";
import { fitRsmQuadratic } from "../stats/grouped/rsm-quadratic-suite";
import { decomposeSeasonalTrend } from "../stats/column/seasonal-trend-decomposition";
import { fitSegmentedRegression } from "../stats/xy/segmented-regression";
import { computeCaptureDoublets, computeRareCellPower, computeSequencingBudget } from "./single-cell-depth-calc";
import { computeAntibodyMasterMix, computeSpilloverSpread, computeStainIndex } from "./spectral-flow-panel-calc";
import { computeAssociationKinetics, computeSprAffinity, computeSprRmax } from "./spr-kinetic-binding";
import { computeReceptorOccupancy, computeTargetEngagementDose, computeTmddClearance } from "./tmdd-receptor-occupancy";
import { fitTobitLeftCensored } from "../stats/xy/tobit-censored-regression";
import { computeVarianceHomogeneity } from "../stats/column/variance-homogeneity";
import { computeAavQpcrTiter, computeInVivoDose, computeLentivirusFacsTiter } from "./viral-vector-titer";
import { fitWeibullReliability } from "../stats/survival/weibull-aft-reliability";
import { computeWlsRegression } from "../stats/xy/wls-heteroscedasticity";
import { fitZeroInflatedPoisson } from "../stats/column/zero-inflated-poisson";
import { fitBetaRegression } from "../stats/xy/beta-regression-suite";
import { computeCdMre, computeCdRatio222To208, computeHelixScholtzBaldwin } from "./cd-ellipticity-calc";
import { fitFirthLogistic } from "../stats/xy/firth-logistic-suite";
import { computeGibsonAssembly, computeGoldenGate, computeT4Ligation } from "./gibson-assembly-calc";
import { computeHitCalling, computeSsmd, computeZPrime } from "./hts-zprime-ssmd";
import { computeItcDilution, computeItcThermo, computeWisemanC } from "./itc-thermodynamics-calc";
import { runKalmanFilterSmoother } from "../stats/xy/kalman-filter-smoother";
import { analyzeMarkovChain } from "../stats/multiple/markov-chain-suite";
import { computeSpatialAutocorr } from "../stats/multiple/moran-spatial-autocorr";
import { fitOrdinalLogistic } from "../stats/xy/ordinal-logistic-suite";
import { computeA280Concentration, computeLysisYield, computePurificationTable } from "./protein-purification-table";
import { computeQnmrPotency, computeQnmrPurity, computeQnmrRelaxation } from "./qnmr-purity-calc";
import { computeMantelTest } from "../stats/multiple/mantel-matrix-test";
import { computeEmpiricalBayes } from "../stats/multiple/empirical-bayes-shrinkage";
import { computeDdctKnockdown, computePlasmidMasterMix, computeSirnaMasterMix } from "./transfection-ddct-calc";
import { computeHendersonHasselbalch, computeIonicStrength, computeTrisTemperature } from "./buffer-ionic-strength-calc";
import { computeWeightedKappaGwet } from "../stats/multiple/weighted-kappa-gwet";
import { computeCusumEwma } from "../stats/multiple/cusum-ewma-spc";
import { computeHurdlePoisson } from "../stats/multiple/hurdle-poisson";
import { computeDemingPassingBablok } from "../stats/multiple/deming-passing-bablok";
import { computeSpillover, computeStainingIndex } from "./flow-staining-spillover-calc";
import { computeDensitometry } from "./western-densitometry-calc";
import { computePrimerTm } from "./primer-tm-gc-calc";
import { computeChengPrusoff as computeKiChengPrusoff, computeMichaelisMenten } from "./michaelis-menten-ki-calc";
import { computeBlandAltman } from "../stats/multiple/bland-altman-proportional";
import { computeYoudenThreshold } from "../stats/multiple/youden-threshold-sweep";
import { computeZeroInflatedNb } from "../stats/multiple/zero-inflated-nb";
import { computeRidgeVif } from "../stats/multiple/ridge-trace-vif";
import { computeDilutionLinearity, computeElisaBackcalc } from "./elisa-4pl-backcalc-calc";
import { computeViabilityIc50 } from "./viability-ic50-calc";
import { computeLigation, computePlasmidCopy } from "./plasmid-copy-ligation-calc";
import { computeQpcrEfficiency } from "./qpcr-efficiency-calc";
import { fitMultinomialLogit } from "../stats/xy/multinomial-logit-suite";
import { fitBivariateCopulas } from "../stats/xy/bivariate-copula-kendall";
import { computeChargeLadder, computeMsAdducts, computePpmError } from "./maldi-ms-adduct-calc";
import { computeCpaOsmolality, computeStepwiseDilution, computeThawRecovery } from "./freeze-thaw-osmotic-calc";
import { decodeGaussianHmm2 } from "../stats/xy/hidden-markov-viterbi";
import { computeStratifiedLogRank } from "../stats/survival/stratified-logrank-suite";
import { computeEnzymeKcat, computeKcatFromSpecAct, computeMorrisonKi } from "./enzyme-turnover-kcat-calc";
import { computeNucleicAcidPurity, computePathlengthNorm, computeVierordtMix } from "./spectro-beer-mix-calc";
import { fitLogLogisticAft } from "../stats/survival/log-logistic-aft";
import { computeCompetingRisksCif } from "../stats/survival/competing-risks-cif";
import { computeSecCalibration, computeSecLoading, computeSecResolution } from "./sec-mw-calibration-calc";
import { computeBatchDialysis, computeDiafiltration as computeDialysisDiafiltration, computeMwcoRecommendation } from "./membrane-dialysis-calc";
import { computeDrugSynergy } from "../stats/xy/bliss-loewe-synergy";
import { detectChangepoints } from "../stats/xy/poisson-changepoint-pelt";
import { computeEncapsulationLoading, computeKorsmeyerPeppas, computeNanoparticleDose } from "./nanoparticle-encapsulation-calc";
import { computeAnisotropyPolarization, computePerrinHydrodynamics, fitAnisotropyKd } from "./fluorescence-anisotropy-calc";
import { computeClsiEp05Precision } from "../stats/grouped/clsi-ep05-precision";
import { computeFunnelPublicationBias } from "../stats/column/funnel-egger-bias";
import { computeIsrCompliance, computeLcmsCarryover, computeMatrixRecovery } from "./lcms-matrix-recovery-calc";
import { computeDwellVolume, computeGradientScale, computeMobilePhasePrep } from "./chromatography-gradient-calc";
import { computeClsiEp06Linearity } from "../stats/xy/clsi-ep06-linearity";
import { computePCurveEvidential } from "../stats/column/p-curve-evidential";
import { computeDeltaTmShift, computeDsfMeltTm, computeDsfVanthoff } from "./thermal-shift-dsf-calc";
import { computeFrictionalRatio, computeS20wCorrection, computeSvedbergMw } from "./auc-sedimentation-calc";
import { computeMantelCoxTrend } from "../stats/survival/mantel-cox-trend";
import { computeNonparamTost } from "../stats/column/nonparam-equivalence-tost";
import { computeCottrellDiffusion, computeCvReversibility, computeRandlesSevcik } from "./cyclic-voltammetry-calc";
import { computeInfusionCss, computeOsmoticFill, computePumpThermalRate } from "./osmotic-pump-dosing-calc";
import { computeClsiEp17LobLod } from "../stats/column/clsi-ep17-lob-lod";
import { computeGrimGrimmerAudit } from "../stats/column/grim-sprite-audit";
import { computeSilacIncorporation, computeTmtLabeling, computeTrypsinDigest } from "./silac-tmt-proteomics-calc";
import { computeAustinFuMic, computeMicrosomalClint, computeWellStirredCl } from "./in-vitro-clint-ivive-calc";
import { computeAttributeChart } from "../stats/column/shewhart-p-u-chart";
import { computeWaldSprt } from "../stats/column/sequential-sprt-wald";
import { computeCaco2Papp, computeTeerIntegrity, computeTranswellRecovery } from "./caco2-papp-efflux-calc";
import { computePeptideChargePi, computePeptideExtinction, computePeptideHydropathy } from "./isoelectric-charge-peptide-calc";
import { computeSimonTwoStage } from "../stats/column/simon-two-stage-trial";
import { computeNelsonAalen } from "../stats/survival/nelson-aalen-hazard";
import { computeCuvetteScaling, computeElectroporationField, computeElectroporationHeating } from "./electroporation-field-calc";
import { computeImpellerPower, computeOtrKla, computeScaleUpPv } from "./bioprocess-kla-otr-calc";
import { computeDunnettManyToOne } from "../stats/grouped/dunnett-many-to-one";
import { computeDtaMetaAnalysis } from "../stats/column/diagnostic-odds-bivariate";
import { computePcrAnnealing, computePcrMasterMix as computeTouchdownPcrMasterMix, computeTouchdownSchedule } from "./pcr-touchdown-annealing-calc";
import { computeLigandEfficiency, computeLogDAtPh, computePhSolubility } from "./lipophilicity-logd-pka-calc";
import { computeScheffeContrast, computeTukeyKramerHsd } from "../stats/grouped/scheffe-tukey-hsd";
import { computeFleissKappa as computeFleissKappaRater } from "../stats/column/fleiss-kappa-rater";
import { computeColumnBackpressure, computePurnellResolution, computeVanDeemter } from "./hplc-van-deemter-calc";
import { computeAucTargetDose, computeEgfrCkdEpi, computeRenalDoseAdjust } from "./renal-gfr-dose-adjust-calc";
import { computeLachinFoulkesAccrual } from "../stats/survival/kaplan-meier-sample-accrual";
import { computeTostBioequivN, computeTostParallelN, computeTostProportionN } from "../stats/column/power-equivalence-tost-n";
import { computeCfseProliferation, computePassageSchedule, computeSPhaseTransit } from "./cell-cycle-doubling-flow-calc";
import { computeExcipientOsmolality, computeFreezingPointTonicity, computeNaClEquivTonicity } from "./formulation-tonicity-osmol-calc";
import { computeBayesianFagan } from "../stats/column/bayesian-diagnostic-fagan";
import { computeNormalityBattery } from "../stats/column/anderson-darling-normality";
import { computeApparentInhibition, computeDixonKi, computeMixedVelocity } from "./michaelis-inhibition-types-calc";
import { computeMedianRatioSizeFactors, computeRnaSeqDepthTarget, computeTpmFpkmCpm } from "./rna-seq-tpm-fpkm-calc";
import { computeMannWhitneyHodges } from "../stats/column/mann-whitney-hodges-ci";
import { computePrecisionMeanN, computePrecisionPropN, computeTypeSMError } from "../stats/column/cohen-d-power-precision";
import { computeFdaHedMrsd as computeSpeciesFdaHedMrsd, computeHumanBsaDose, computeMabelStartingDose } from "./allometric-dose-hed-calc";
import { computeCsclDensityFromRi, computeKFactorRunTime, computeSucroseDensity } from "./centrifuge-sucrose-gradient-calc";
import { computeStuartMaxwell } from "../stats/column/mcnemar-stuart-maxwell";
import { computeCalibrationRecalibration } from "../stats/column/brier-net-benefit-dca";
import { computeBraggResolution, computeCryoEmGridDensity, computeMatthewsCoeff } from "./crystallography-matthews-calc";
import { computeBlackLeffResponse, computeFunctionalKb, computeSchildRegression as computeRadioligandSchild } from "./radioligand-cheng-ki-calc";
import { computeDirectStdRate, computePafLevin, computeSmrByar } from "../stats/column/poisson-smr-attributable";
import { computeBootstrapBcaRatio } from "../stats/column/bootstrap-bca-ratio";
import { computeNnDuplexThermo, computeOligoExtinction260, computeOwczarzySaltTm } from "./oligo-duplex-gibbs-calc";
import { computeHepaticWellStirred, computeOralBioavailability, computeRenalSecretion } from "./pk-renal-hepatic-clearance-calc";
import { computeGageRrAnova } from "../stats/column/gage-rr-measurement";
import { computeMetaHksjPrediction } from "../stats/column/meta-hksj-prediction";
import { computeAffinityKoff, computeAvidityCeff, computeFormatValency } from "./antibody-engineering-scfv-calc";
import { computeDscCooperativity, computeGibbsStability, computeLigandDtmKd } from "./biocalorimetry-dsc-tm-calc";
import { computeMixtureCureModel } from "../stats/survival/survival-cure-mixture";
import { computeExactPairedNonparam } from "../stats/column/exact-sign-wilcoxon-signed";
import { computeChemostatSteady, computeWashoutProductivity, computeYieldRqBalance } from "./fermentation-chemostat-monod-calc";
import { computeBolusPlusInfusion, computeInfusionProfile, computePostInfusionDecay } from "./iv-infusion-bolus-loading-calc";
import { computeWinRatioHierarchical } from "../stats/survival/win-ratio-hierarchical";
import { computeBinomialBf10, computeCorrelationBf10 } from "../stats/column/bayes-factor-proportion";
import { computeDetergentMicelle, computeLipidStockFilm, computeLiposomeLamellarity } from "./membrane-lipid-cmc-calc";
import { computeBatemanTmax, computeFlipFlopCheck, computeWagnerNelson } from "./bioavailability-flip-flop-calc";
import { computeNonoverlappingSteiger, computeOverlappingWilliams } from "../stats/column/steigers-dependent-corr";
import { computeScreeningNns, computeThresholdUtility } from "../stats/column/diagnostic-net-benefit-nnt";
import { computeChipFoldEnrichment, computeChipPercentInput, computeChipSpikeinScale } from "./chromatin-chip-enrichment-calc";
import { computeExposureMos, computeHergSafetyMargin, computeTiCsf } from "./toxicology-margin-ti-calc";
import { computeBlandAltmanReplicates } from "../stats/column/bland-altman-replicates";
import { computeManovaPower, computeManovaWilksPillai } from "../stats/column/multivariate-power-manova";
import { computeInnerFilter, computeQuantumYield, computeSternVolmer } from "./spectroscopy-circular-fluo-calc";
import { computeInjectableDoseVol, computeRossMintonVisc, computeSyringeGlideForce } from "./biologics-formulation-visc-calc";
import { computeRrEvalue, computeSmdHrEvalue } from "../stats/column/sensitivity-evalue-bias";
import { computeZeroTruncatedPoisson } from "../stats/column/zero-truncated-poisson";
import { computeDolSpectro, computeHydrolysisHalfLife, computeMolarExcessRxn } from "./protein-crosslink-nhs-calc";
import { computeR1Reversible, computeR2TdiMbi, computeR3Induction } from "./drug-interaction-ddi-static-calc";
import { computePairedTost } from "../stats/column/equivalence-paired-tost";
import { computeDixonQ, computeRosnerEsd } from "../stats/column/grubb-dixon-rosner";
import { computeDbcLoadSizing, computeIexResinPh, computeSaltGradientCv } from "./chromatography-ion-exchange-calc";
import { computeFurchgottKa, computePartialAgonistKp, computeReceptorReservePct } from "./receptor-reserve-furchgott-calc";
import { computeCronbachMcdonaldOmega } from "../stats/column/cronbach-mcdonald-omega";
import { computeKaplanMeierMedianCi } from "../stats/survival/kaplan-meier-median-ci";
import { computeCheckerboard2d, computeDoseSeriesStock, computePlateDeadVolume } from "./microplate-dilution-matrix-calc";
import { computeNcaExtrapQc, computeNcaLinLog, computeNcaSteadyState } from "./pk-noncompartmental-mrt-calc";
import { computeFarringtonManningNi } from "../stats/contingency/farrington-manning-ni";
import { computeGamesHowellPosthoc } from "../stats/column/games-howell-posthoc";
import { computeDigestMasterMix, computeFragmentPmolEnds, computeGlycerolStarCheck } from "./restriction-digest-mix-calc";
import { computeBiophaseKe0Lag, computeIndirectTurnoverPd, computePkpdDriverIndex } from "./pkpd-effect-compartment-calc";
import { computeFlemingHarringtonLogrank } from "../stats/survival/fleming-harrington-logrank";
import { computeProcessCapabilityCpk } from "../stats/column/process-capability-cpk";
import { computeGradientGelSolutions, computeResolvingStackingMix, computeTargetKdaSelector } from "./sdspage-gel-casting-calc";
import { computeBloodPlasmaRb, computeRedFuDilution, computeUnboundTargetMargin } from "./plasma-protein-binding-calc";
import { computeHarmanBartlettKmo } from "../stats/column/harman-bartlett-kmo";
import { computeCochranQRepeated } from "../stats/contingency/cochran-q-repeated";
import { computeGgCycleEfficiencyPlan, computeGgMultipartStoichiometry, computeGgReactionMasterMix } from "./golden-gate-assembly-calc";
import { computeBcsDoseNumber, computeFdaF1F2Similarity, computePeppasReleaseKinetics } from "./dissolution-f2-weibull-calc";
import { computeTimeDependentRoc } from "../stats/survival/time-dependent-roc";
import { computeMoodMedianFligner } from "../stats/column/mood-median-fligner";
import { computeAreaSafetyFactor, computeFluxPressureDrop, computeVmaxSizing } from "./sterile-filter-vmax-calc";
import { computeBsaOncologyDose, computeCalvertCarboplatin, computePediatricMaturation } from "./pediatric-bsa-dosing-calc";
import { computeHosmerLemeshowGof } from "../stats/contingency/hosmer-lemeshow-gof";
import { computeControlChartXbarR } from "../stats/column/control-chart-xbar-r";
import { computeBigDyeDilution, computeSangerPremix, computeSangerTilingCoverage } from "./sanger-sequencing-prep-calc";
import { computeFickSteadyFlux, computeLagTimeDiffusivity, computePottsGuyKp } from "./transdermal-fick-flux-calc";
import { computeSiegelTukeyAnsari } from "../stats/column/siegel-tukey-ansari";
import { computeMantelHaenszelRr } from "../stats/contingency/mantel-haenszel-rr";
import { computeCollectionTubeVol, computeDropletPoissonAbort, computeSortTimeYield } from "./cell-sorting-purity-calc";
import { computeEscalationCohorts, computeMabelRoDose, computeMrsdSafetyMargin } from "./first-in-human-mabel-calc";
import { computePageTrendRepeated } from "../stats/column/page-trend-repeated";
import { computeSomersDGoodmanKruskal } from "../stats/contingency/somers-d-goodman-kruskal";
import { computeAmsulfCutGrams, computeDialysisSaltDecay, computeTwoStepCutPlan } from "./protein-precip-amsulf-calc";
import { computeDoseNormalizedQc, computeMmSaturableCl, computePowerModelSmith } from "./dose-proportionality-pk-calc";
import { computeTrimmedYuenWelch } from "../stats/column/trimmed-yuen-welch";
import { computeNelsonRunsWaldWolfowitz } from "../stats/column/nelson-runs-wald-wolfowitz";
import { computeCapGtpStoich, computeMrnaA260Yield, computeT7IvtMastermix } from "./ivt-mrna-synthesis-calc";
import { computeDeliveredLungDose, computeMmadGsdFpf, computePulmonarySystemicRatio } from "./inhalation-lung-deposition-calc";
import { computeVanDerWaerdenRank } from "../stats/column/van-der-waerden-rank";
import { computeMultivariateMardiaSkew } from "../stats/column/multivariate-mardia-skew";
import { computeLibraryDiversityCov, computePanningEnrichment, computePhageA269Virions } from "./biopanning-phage-display-calc";
import { computeKinactKiHyperbolic, computePresteadyBurstSite, computeTimeDepIc50Shift } from "./covalent-kinact-ki-calc";
import { computePetoOddsMetaRare } from "../stats/contingency/peto-odds-meta-rare";
import { computeWilsonNewcombeDiff } from "../stats/contingency/wilson-newcombe-diff";
import { computeCleavedBandImac, computeTempTimeScaling, computeTevMolarRatio } from "./protease-cleavage-tev-calc";
import { computeInjectionVolSafety, computeTroughIntervalIc90, computeVitrealThalfMw } from "./ocular-intravitreal-pk-calc";
import { computeMantelProcrustesRv } from "../stats/multiple/mantel-procrustes-rv";
import { computeAcceptanceSamplingAql } from "../stats/contingency/acceptance-sampling-aql";
import { computeCfuEfficiencyLib, computeLiAcPegMix, computeOd600HarvestPrep } from "./yeast-transformation-liac-calc";
import { computeCvwrSampleSize, computeEmaWidenedLimits, computeFdaRsabeBound } from "./bioequivalence-rsabe-calc";
import { computeDurbinBibdRank } from "../stats/grouped/durbin-bibd-rank";
import { computeSpearmanBrownProphecy } from "../stats/column/spearman-brown-prophecy";
import { computeHarvestYieldQc, computeMoiVirusInoculum, computeSf9CultureSplit } from "./baculovirus-sf9-expression-calc";
import { computeAllostericEfficacyAb, computeAtcmAffinityShift, computeSchildCeilingAlpha } from "./allosteric-tern-modulator-calc";
import { computeLinConcordanceCcc } from "../stats/xy/lin-concordance-ccc";
import { computeCramerVonMisesKs } from "../stats/column/cramer-von-mises-ks";
import { computeDyeDolA280, computeHabaBiotinDol, computeNhsReagentExcess } from "./biotinylation-nhs-labeling-calc";
import { computeBiomarkerImaxShift, computeCavgToRoTarget, computeFreeDrugRo } from "./target-engagement-ro-pk-calc";
import { computeShannonSimpsonDiversity } from "../stats/contingency/shannon-simpson-diversity";
import { computeClsiEp12Qualitative } from "../stats/contingency/clsi-ep12-qualitative";
import { computeLentiVolumeMoi, computePoissonVcnSingle, computePuromycinKillSplit } from "./lentivirus-transduction-moi-calc";
import { computeHhPhSolubility, computePkaBcsDoseNumber, computeSaltScreenPhmax } from "./pka-henderson-solubility-calc";

import { computeBowleyMedcoupleSkew } from "../stats/column/bowley-medcouple-skew";
import { computeBeggMazumdarTrimFill } from "../stats/column/begg-mazumdar-trimfill";
import { computeCryoemParticleDensity, computeCryoemElectronDose, computeCtfNyquistPixel } from "./cryoem-grid-blotting-calc";
import { computePkAccumulationIndex, computePkPeakTroughFluctuation, computePkWashoutThreshold } from "./pk-accumulation-ss-index-calc";

import { computeSkillingsMack } from "../stats/grouped/skillings-mack-blocks";
import { computeGiniInequality } from "../stats/column/gini-inequality-suite";
import { computeSpriBeadRatio, computeSpriPegNaclFinal, computeSpriEthanolWash } from "./spri-bead-cleanup-calc";
import { computeDropEquilibration, computeReservoirDilution, computeCryoprotectantAddition } from "./protein-crystallization-screen-calc";

import { computeDistanceCorrelation } from "../stats/xy/distance-correlation-suite";
import { computeRosenbaumSensitivity } from "../stats/column/rosenbaum-sensitivity-bounds";
import { computeAavGenomeTiter, computeAavCapsidDose, computeAavEmptyFull } from "./aav-vector-genome-titer-calc";
import { computePlgaLoading, computePlgaHiguchiRelease, computePlgaDepotDose } from "./plga-microsphere-depot-calc";

import { computeVanElteren } from "../stats/grouped/van-elteren-stratified-wilcoxon";
import { computeQuadeRankAncova } from "../stats/grouped/quade-rank-ancova";
import { computeChipWallShear, computeChipResidenceTime, computeChipOxygenDelivery } from "./organ-chip-perfusion-calc";
import { computeDpiBlendRatio, computeDpiEmittedFineDose, computeUsp905AcceptanceValue } from "./inhaled-dry-powder-blending-calc";

import { computeCuzickTrend } from "../stats/grouped/cuzick-trend-test";
import { computeRepeatedMedian } from "../stats/xy/repeated-median-regression";
import { computeHydrogelSwelling, computeHydrogelCrosslink, computeHydrogelMesh } from "./hydrogel-swelling-mesh-calc";
import { computeAutoclaveF0, computeAutoclaveLogReduction, computeAutoclaveRequiredTime } from "./autoclave-f0-lethality-calc";

import { computeDissimilarity } from "../stats/column/bray-curtis-jaccard-dissimilarity";
import { computeRobustLocation } from "../stats/column/huber-biweight-location";
import { computeNozzleShear, computeFilamentDiameter, computePrintTime } from "./bioprinting-extrusion-flow-calc";
import { computeEndotoxinLimit, computeEndotoxinMvd, computeEndotoxinDilutionCheck } from "./endotoxin-mvd-lal-calc";

import { computeBoschloo } from "../stats/contingency/boschloo-exact-test";
import { computeReri } from "../stats/contingency/additive-interaction-reri";
import { computeFrapDiffusion, computeFrapMobileFraction, computeFrapRecovery } from "./frap-recovery-diffusion-calc";
import { computeSolventOption1Limit, computeSolventDoseLimit, computeSolventExposure } from "./residual-solvent-pde-limit-calc";

import { computeTotalDeviationIndex } from "../stats/grouped/total-deviation-index";
import { computeGumBudget } from "../stats/column/measurement-uncertainty-gum";
import { computeDeltaFF0, computeCalciumSnr, computeBleachCorrection } from "./calcium-imaging-dff-calc";
import { computeExosomeConcentration, computeExosomeRecovery, computeExosomePurity } from "./exosome-isolation-yield-calc";

import { computePetPeese } from "../stats/column/pet-peese-meta";
import { computeMendelianRandomization } from "../stats/column/mendelian-randomization-ivw";
import { computeQ3dLimit, computeQ3dExposure, computeQ3dMaxDose } from "./ich-q3d-elemental-pde-calc";
import { computeMaco, computeSwabLimit, computeRinseLimit } from "./cleaning-validation-maco-calc";

import { computeRubinPooling } from "../stats/column/rubin-mi-pooling";
import { computeCliffDelta } from "../stats/column/cliff-delta-vargha";
import { computeBubblePoint, computeDiffusiveFlowLimit, computePressureHoldLeak } from "./filter-integrity-test-calc";
import { computeStepLrv, computeMaxPostTiter, computeSpikeDilution } from "./viral-clearance-lrv-calc";

import { computeBreuschPaganWhite } from "../stats/xy/breusch-pagan-white";
import { computeJarqueBera } from "../stats/column/jarque-bera-normality";
import { computeEstimatedAverageGlucose, computeGmi, computeIfcc } from "./hba1c-eag-gmi-calc";
import { computeEgfrCreatinine, computeEgfrCystatin, computeAbsoluteGfr } from "./egfr-ckdepi-calc";

import { computeGseaEnrichment } from "../stats/column/gsea-enrichment-score";
import { computeDeseqSizeFactors } from "../stats/column/deseq-median-ratio";
import { computeHer2Ratio, computeHer2CopyBand, computeAmplifiedFraction } from "./her2-fish-ratio-calc";
import { computeSuv, computeSul, computePercistThreshold } from "./pet-suv-percist-calc";

import { computeLjungBoxArch } from "../stats/column/ljung-box-arch";
import { computeMethylationBetaM } from "../stats/column/dna-methylation-beta-mvalue";
import { computeContentUniformityAv, computeMaxSdForAv, computeUnitDeviation } from "./usp905-content-uniformity-calc";
import { computeMeld, computeMeldNa, computeChildPughClass } from "./child-pugh-meld-calc";

import { computeChowBreak } from "../stats/column/chow-structural-break";
import { computeVariantAlleleFrequency } from "../stats/column/variant-allele-frequency";
import { computeCarrHausner, computeAngleOfRepose, computeTappedFromCarr } from "./carr-hausner-flow-calc";
import { computeAnionGap, computeCalculatedOsmolality, computeOsmolalGap } from "./anion-osmolal-gap-calc";

import { computeDieboldMariano } from "../stats/column/diebold-mariano-forecast";
import { computeCopyNumberLog2 } from "../stats/column/copy-number-log2ratio";
import { computeFriability, computeTabletTensileStrength, computeTabletWeightDeviation } from "./tablet-friability-calc";
import { computeCorrectedSodium, computeCorrectedCalcium, computeFreeWaterDeficit } from "./corrected-electrolytes-calc";

import { computeHartungKnapp } from "../stats/column/hartung-knapp-meta";
import { computeFrip } from "../stats/column/atac-chip-frip";
import { computeLossOnDrying, computeDryBasisMoisture, computeWaterActivityBand } from "./moisture-water-activity-calc";
import { computeAaGradient, computePfRatio, computeOxygenationIndex } from "./aa-gradient-pf-calc";

import { computeTheilSen } from "../stats/column/theil-sen-slope";
import { computeChipQpcrPercentInput } from "../stats/column/chip-qpcr-percent-input";
import { computeHplcResolution, computeHplcPlates, computeUspTailing } from "./hplc-resolution-plates-calc";
import { computeGcsTotal, computeGcsSeverity, computeGcsAirway } from "./glasgow-coma-scale-calc";

import { computeJonckheereTerpstraTrend } from "../stats/column/jonckheere-terpstra-trend";
import { computeFragmentProfile } from "../stats/column/dna-fragment-size-profile";
import { computeDeliveredDose, computeFineParticleFraction, computeDoseUniformity } from "./inhaler-dose-uniformity-calc";
import { computeCha2ds2Risk, computeCha2ds2Band, computeCha2ds2AgePoints } from "./cha2ds2-vasc-risk-calc";

import { computeDagostinoPearson } from "../stats/column/dagostino-pearson-omnibus";
import { computeSupercoilFraction } from "../stats/column/plasmid-supercoil-fraction";
import { computeCoatingGain, computeCoatingMass, computeCoatingYield } from "./tablet-coating-weight-gain-calc";
import { computeCurb65Mortality, computeCurb65Band, computeCurb65Urea } from "./curb65-pneumonia-score-calc";

import { computeMetaHeterogeneity } from "../stats/column/meta-heterogeneity-i2";
import { computeTitrationStainIndex } from "../stats/column/antibody-titration-stain-index";
import { computeVisibleExposure, computeUvExposure, computeExposureTime } from "./photostability-ich-q1b-calc";
import { computeWellsTwoTier, computeWellsThreeTier, computeWellsCalf } from "./wells-dvt-score-calc";

import { computePredictionErrorMetrics } from "../stats/xy/prediction-error-metrics";
import { computeSeahorseOcr } from "../stats/column/seahorse-ocr-bioenergetics";
import { computeIsoClass05, computeIsoClass5, computeGmpGradeCfu } from "./cleanroom-iso-class-calc";
import { computeNews2Total, computeNews2RedFlag, computeNews2Monitoring } from "./news2-early-warning-calc";

import { computeMutualInformation } from "../stats/grouped/mutual-information-contingency";
import { computeDnaLibraryMolarityPanel } from "../stats/column/dna-library-molarity";
import { computeFtMic, computeAucMic, computeCmaxMic } from "./pkpd-target-attainment-calc";
import { computeFib4, computeApri, computeNfs } from "./liver-fibrosis-scores-calc";

import { computeEffectiveSampleSize } from "../stats/column/effective-sample-size-weights";
import { computeCfseDivisionIndex } from "../stats/column/cfse-division-index";
import { computeInsulinCorrectionFactor, computeInsulinCarbRatio, computeInsulinBasalShare } from "./insulin-tdd-rules-calc";
import { computePhq9, computeGad7, computePhq2 } from "./phq9-gad7-severity-calc";

import { computePartialCorrelationFromR } from "../stats/xy/partial-correlation";
import { computeAnnexinQuadrants } from "../stats/column/annexin-v-apoptosis-quadrants";
import { computeRumack4h, computeRumack8h, computeRumack12h } from "./acetaminophen-rumack-matthew-calc";
import { computeAbcd2, computeHasBled, computeCaprini } from "./abcd2-hasbled-caprini-calc";

import { computePointBiserial } from "../stats/grouped/point-biserial-correlation";
import { computeA260Purity } from "../stats/column/a260-purity-ratios";
import { computeQtcBand, computeQtcDelta, computeHeartRateFromRr } from "./qtc-correction-bands-calc";
import { computeQsofa, computeSirs, computeSofaTotal } from "./qsofa-sirs-sepsis-calc";

import { computeEtaOmega } from "../stats/grouped/eta-omega-squared";
import { computePcrMasterMixVolumes } from "../stats/column/pcr-master-mix";
import { computeMmeBand, computeOxycodoneMme, computeHydrocodoneMme } from "./opioid-mme-bands-calc";
import { computeCharlsonBand, computeCharlsonAgePoints, computeCharlsonSurvival } from "./charlson-comorbidity-calc";

import { computeCohenH } from "../stats/grouped/cohen-h-proportions";
import { computeBacterialTransformationEfficiency } from "../stats/column/bacterial-transformation-efficiency";
import { computeAtorvastatinIntensity, computeRosuvastatinIntensity, computeSimvastatinIntensity } from "./statin-intensity-bands-calc";
import { computeMmse, computeMoca, computeMiniCog } from "./mmse-moca-cognitive-calc";

import { computeNntArr } from "../stats/grouped/nnt-arr";
import { computeGlucoseLactateFlux } from "../stats/column/glucose-lactate-flux";
import { computeAlprazolamDiazepamEquiv, computeClonazepamDiazepamEquiv, computeLorazepamDiazepamEquiv } from "./benzodiazepine-equivalents-calc";
import { computeBarthel, computeKatzAdl, computeLawtonIadl } from "./barthel-adl-bands-calc";
import { computeKappasPrevalencePabak } from "../stats/contingency/kappas-prevalence-pabak";
import { computeKendallWConcordance } from "../stats/grouped/kendall-w-concordance";
import { computeKnockdownPctDdct, computeLipidRnaRatioPrep, computeSirnaStockNmMix } from "./sirna-knockdown-transfect-calc";
import { computeBbbEffluxErRisk, computeBrainKpuuUnbound, computePfizerCnsMpo } from "./cns-mpo-bbb-score-calc";
import { computeSavageExponentialScores } from "../stats/column/savage-exponential-scores";
import { computeClsiEp09BiasLimits } from "../stats/xy/clsi-ep09-bias-limits";
import { computeChoFeedEnhancer, computePeiDnaComplexMix, computeTiterSpecificQp } from "./mammalian-cho-transient-calc";
import { computeFitQualityFq, computeLeBeSeiMetrics, computeLleLipeLelp } from "./ligand-efficiency-metrics-calc";
import { computeHotellingT2PairedProfile } from "../stats/multiple/hotelling-t2-paired-profile";
import { computeSampleSizeIccPrecision } from "../stats/column/sample-size-icc-precision";
import { computeC18StageTipLoad, computeDttIaaAlkylation, computeTrypsinRatioPrep } from "./digestion-trypsin-proteomics-calc";
import { computeDialysisExtractionCl, computeFractionRemovedHd, computePostHdSupplement } from "./pk-renal-dialysis-extract-calc";
import { computeClsiEp15Verification } from "../stats/column/clsi-ep15-verification";
import { computeBartlettBoxMCov } from "../stats/multiple/bartlett-box-m-cov";
import { computeBeadSlurryCapacity, computeElutionLaemmliPrep, computeLysateInputScale } from "./immunoprecipitation-bead-calc";
import { computeFirstPassFhFg, computeParallelTubeClh, computeWellStirredClh } from "./pk-hepatic-well-stirred-calc";
import { computeMantelHaenszelBreslowDay } from "../stats/contingency/mantel-haenszel-breslow-day";
import { computeClsiEp28RefInterval } from "../stats/column/clsi-ep28-ref-interval";
import { computeInvasionIndexPct, computeTeerOhmCm2, computeTranswellSeedDensity } from "./cell-transwell-migration-calc";
import { computeFirstOrderKcatKm, computeLinearVelocityWindow, computeSubstrateDepletionPct } from "./enzyme-progress-integrated-calc";
import { computeMantelPartialThreeMatrix } from "../stats/multiple/mantel-partial-three-matrix";
import { computePowerTwoRatesPoisson } from "../stats/column/power-two-rates-poisson";
import { computeAntibodyCocktailMix, computeBeadEventsAcquisition, computeFmoTubeMatrix } from "./flow-comp-beads-fmo-calc";
import { computeAbsorptionLagProfile, computeBatemanTmaxCmax, computeOralAucClearance } from "./pk-oral-flipflop-ka-calc";
import { computeClsiEp07InterferenceBias } from "../stats/xy/clsi-ep07-interference-bias";
import { computeLepageLocationScale } from "../stats/column/lepage-location-scale";
import { computeDiafiltrationExchange, computeFoldConcentration, computeMwcoRetentionSizing } from "./ultrafiltration-mwco-conc-calc";
import { computeBiliaryClearance, computeEhrFractionAuc, computeSecondaryPeakRecirc } from "./pk-biliary-enterohepatic-calc";
import { computeClsiEp25ReagentStability } from "../stats/xy/clsi-ep25-reagent-stability";
import { computeCucconiLocationScale } from "../stats/column/cucconi-location-scale";
import { computeBlockSectionCount, computeBufferWashBatch, computeSlideAntibodyVolume } from "./cryostat-section-slide-plan-calc";
import { computeCsfUnboundRatio, computeKpTotalPartition, computeKpuuUnboundBrain } from "./pk-brain-kp-uu-unbound-calc";
import { computePowerNoninferiorityMeans } from "../stats/column/power-noninferiority-means";
import { computeConoverSquaredRanks } from "../stats/grouped/conover-squared-ranks";
import { computeBufferSaltRemoval, computeDesaltSampleLoad, computeDilutionRecoveryFactor } from "./gel-filtration-desalt-calc";
import { computeFineParticleDose, computeLungDepositedDose, computePulmonaryAbsorptionSplit } from "./pk-pulmonary-inhaled-fp-calc";
import { computeBartelsRankRandomness } from "../stats/column/bartels-rank-randomness";
import { computeClsiEp21TotalAnalyticalErr } from "../stats/xy/clsi-ep21-total-analytical-err";
import { computeChromatinInputScale, computeShearingYieldCheck, computeSonicationCycles } from "./chromatin-sonication-shearing-calc";
import { computeRenalClearanceAe, computeRenalFractionFe, computeSigmaMinusKe } from "./pk-urinary-excretion-fe-calc";
import { computePettittChangePointRank } from "../stats/column/pettitt-change-point-rank";
import { computeClsiEp34ExtendedDilution } from "../stats/xy/clsi-ep34-extended-dilution";
import { computeAtacPcrCycles, computeNucleiCountScale, computeTn5TagmentationMix } from "./atac-seq-tn5-transposase-calc";
import { computeDoseForTargetCss, computeNonlinearCss, computeVmaxKmTwoDose } from "./pk-michaelis-menten-nonlinear-calc";
import { computePowerDiagnosticSensSpec } from "../stats/column/power-diagnostic-sens-spec";
import { computeSteelDwassAllPairs } from "../stats/grouped/steel-dwass-all-pairs";
import { computeLipidEthanolMix, computeLnpNpRatio, computeMicrofluidicFrrMix } from "./liposome-lnp-np-ratio-calc";
import { computeDoseForTargetAuc, computeSawchukKeVd, computeTwoSampleAuc24 } from "./vancomycin-auc-sawchuk-calc";
import { computeCoxStuartTrendSign } from "../stats/column/cox-stuart-trend-sign";
import { computeClsiEp24CutoffUtility } from "../stats/contingency/clsi-ep24-cutoff-utility";
import { computeAiryPinholeUm, computeMandersOverlap, computeNyquistPixelNm } from "./immunofluorescence-coloc-calc";
import { computeAminoglycosideKeVd, computeHartfordDoseInterval, computePeakTroughPredict } from "./aminoglycoside-hartford-pk-calc";
import { computeFlignerPolicelloRank } from "../stats/column/fligner-policello-rank";
import { computeClsiEp35SampleMatrixEq } from "../stats/xy/clsi-ep35-sample-matrix-eq";
import { computeLibraryScreenCoverage, computeThreeAtTitration, computeY2hMatingEfficiency } from "./yeast-two-hybrid-mating-calc";
import { computePhenytoinFreeFraction, computeSheinerTozerCorrected, computeWinterTozerRenal } from "./phenytoin-sheiner-tozer-pk-calc";
import { computePowerAucHanleyMcneil } from "../stats/column/power-auc-hanley-mcneil";
import { computeBaumgartnerWeissSchindler } from "../stats/column/baumgartner-weiss-schindler";
import { computeCometMigrationIndex, computeCometTailDnaPct, computeOliveTailMoment } from "./comet-assay-dna-damage-calc";
import { computeDigoxinClearanceMaintenance, computeDigoxinCssPredict, computeDigoxinLoadingDose } from "./digoxin-jelliffe-dosing-calc";
import { computeEppsSingletonEdf } from "../stats/column/epps-singleton-edf";
import { computeClsiEp14Commutability } from "../stats/xy/clsi-ep14-commutability";
import { computeHybridizationWashSsc, computeProbeMeltingTemp, computeProbeSpecificActivity } from "./southern-northern-probe-calc";
import { computeLithiumMaintenanceDose, computeLithiumSteadyStateCss, computeLithiumZermattenCl } from "./lithium-pk-dosing-calc";
import { computePowerWilcoxonNoether } from "../stats/column/power-wilcoxon-noether";
import { computeClsiEp26LotReagentVerif } from "../stats/xy/clsi-ep26-lot-reagent-verif";
import { computePfgeAgarosePlugCells, computePfgeFieldGradient, computePfgeSwitchTime } from "./pulse-field-gel-pfge-calc";
import { computeAminophyllineSaltConv, computeTheophyllineInfusionRate, computeTheophyllineLoadingDose } from "./theophylline-pk-infusion-calc";
import { computePowerKappaDonner } from "../stats/contingency/power-kappa-donner";
import { computeClsiEp10PrelimEval } from "../stats/column/clsi-ep10-prelim-eval";
import { computeLampBstReactionSetup, computeLampColorimetricLod, computeLampPrimerMastermix } from "./isothermal-lamp-primer-mix-calc";
import { computeLeucovorinRescueDose, computeMtxEliminationHalfLife, computeMtxNomogramRisk } from "./methotrexate-leucovorin-pk-calc";
import { computeCochranCOutlierVar } from "../stats/column/cochran-c-outlier-var";
import { computeClsiEp27ErrorGrid } from "../stats/xy/clsi-ep27-error-grid";
import { computeEthanolDehydrationSeries, computeFormalinFixationTime, computeParaffinBlockTrimYield } from "./histology-paraffin-fixation-calc";
import { computeCbzInitialVsInducedCl, computeCbzMaintenanceDose, computeCbzSteadyStateCss } from "./carbamazepine-autoinduction-pk-calc";
import { computeWilcoxonPrattZero } from "../stats/column/wilcoxon-pratt-zero";
import { computeClsiEp23QcPlanRisk } from "../stats/column/clsi-ep23-qc-plan-risk";
import { computeEmsaApparentKdHill, computeEmsaBoundFraction, computeEmsaPolyDidcMix } from "./emsa-gel-shift-kd-calc";
import { computeValproateAlbuminAdjust, computeValproateFreeFraction, computeValproateLoadingDose } from "./valproate-free-fraction-pk-calc";
import { computeHartleyFmaxVariance } from "../stats/column/hartley-fmax-variance";
import { computeClsiEp37CommutableRm } from "../stats/xy/clsi-ep37-commutable-rm";
import { computeRiboFootprintRnaseDigest, computeRiboSucroseGradientPrep, computeRiboTranslationEfficiency } from "./ribosome-profiling-rpkm-calc";
import { computeTacrolimusAucTroughEst, computeTacrolimusDoseRatioAdj, computeTacrolimusWeightDose } from "./tacrolimus-trough-pk-calc";
import { computeBuishandRangeChangepoint } from "../stats/column/buishand-range-changepoint";
import { computeClsiC28PartitionHarris } from "../stats/column/clsi-c28-partition-harris";
import { computeScMultipletRate, computeScSequencingReadsBudget, computeScTargetLoadCells } from "./single-cell-multiplet-poisson-calc";
import { computeCsaAuc04C2Proxy, computeCsaC2AbsorptionAdj, computeCsaWeightDose } from "./cyclosporine-c0-c2-pk-calc";
import { computeSnQnRousseeuwScale } from "../stats/column/sn-qn-rousseeuw-scale";
import { computeClsiEp32MetrologicalTrace } from "../stats/column/clsi-ep32-metrological-trace";
import { computeTetradChi2Segregation, computeTetradMapDistance, computeTetradSporeViability } from "./yeast-tetrad-dissection-calc";
import { computeLmwhEnoxaparinRenal, computeUfhAntiXaTitration, computeUfhBolusInfusion } from "./heparin-anti-xa-dosing-calc";
import { computeTukeyTrimeanMidhinge } from "../stats/column/tukey-trimean-midhinge";
import { computeObrienRankSum } from "../stats/column/o-brien-rank-sum";
import { computeLambdaMoiLysatePrep, computeLambdaPackagingEfficiency, computeLambdaPfuTiter } from "./phage-lambda-packaging-calc";
import { computeWarfarinSplitDailyRegimen, computeWarfarinTtrRosendaal, computeWarfarinWeeklyAdjPct } from "./warfarin-inr-maintenance-calc";
import { computeKlotzNormalScoresScale } from "../stats/column/klotz-normal-scores-scale";
import { computeClsiEp30CommutableCal } from "../stats/column/clsi-ep30-commutable-cal";
import { computeDnaseTitrationDilution, computeFootprintingSpecificActivity, computeFootprintProtection } from "./dna-footprinting-dnase-calc";
import { computeMtorStartDose, computeMtorSteadyStateWashout, computeMtorTroughAdjust } from "./sirolimus-everolimus-pk-calc";
import { computeSpearmanFootrule } from "../stats/column/spearman-footrule-rank";
import { computeClsiEp29Traceability } from "../stats/column/clsi-ep29-traceability";
import { computePe3NickDistance, computePegRnaPbsRttTm, computePrimePlasmidRatio } from "./crispr-prime-peg-rna-calc";
import { computeVoriHepaticChildPugh, computeVoriStartDose, computeVoriTroughAdjust } from "./voriconazole-cyp2c19-pk-calc";
import { computeAbbeVonNeumannRatio } from "../stats/column/abbe-von-neumann-ratio";
import { computeBlomqvistBetaMedial } from "../stats/column/blomqvist-beta-medial";
import { computeCutRunLibraryNm, computeCutRunReactionMix, computeCutRunSpikeInScale } from "./cut-and-run-tag-calc";
import { computeBuAucAdjust, computeBuCumulativeExposure, computeBuStartDose } from "./busulfan-auc-conditioning-calc";
import { computeDoornikHansenNormality } from "../stats/column/doornik-hansen-normality";
import { computeClsiEp39SurrogateSample } from "../stats/column/clsi-ep39-surrogate-sample";
import { computeLongReadCoverage, computeLongReadLibraryPool, computeLongReadN50Summary } from "./long-read-n50-nanopore-calc";
import { computeLinezolidAucMic, computeLinezolidStartDose, computeLinezolidTroughAdjust } from "./linezolid-tdm-pk-calc";
import { computeKendallTauAExact } from "../stats/column/kendall-tau-a-exact";
import { computeClsiEp31Verification } from "../stats/column/clsi-ep31-verification";
import { computeIshFormamideTm, computeIshProbeDilution, computeIshSnr } from "./in-situ-hybridization-ish-calc";
import { computeMpaDoseAdjust, computeMpaLssAuc, computeMpaSaltConvert } from "./mycophenolate-mpa-auc-calc";
import { computeLillieforsKsNormal } from "../stats/column/lilliefors-ks-normal";
import { computeClsiEp16Uncertainty } from "../stats/column/clsi-ep16-uncertainty";
import { computeClipIpEnrichment, computeClipRnaseDilution, computeClipUvFluence } from "./clip-seq-crosslink-calc";
import { computeAmikCmaxMic, computeAmikStartDose, computeAmikTwoPointKe } from "./amikacin-interval-pk-calc";
import { computeKolmogorovSmirnovTwo } from "../stats/column/kolmogorov-smirnov-two";
import { computeClsiEp19MethodEval } from "../stats/column/clsi-ep19-method-eval";
import { computeHicCisTransQc, computeHicMatrixBins, computeHicReadDepth } from "./hi-c-contact-matrix-calc";
import { computeMeroFtMic, computeMeroInfusionRate, computeMeroRenalCrcl } from "./meropenem-extended-infusion-calc";
import { computeBrierSkillScore } from "../stats/column/brier-skill-score";
import { computeWestgardMultiRuleQc } from "../stats/column/westgard-multi-rule-qc";
import { computeVisiumReadBudget, computeVisiumSpotCoverage, computeVisiumTissueArea } from "./spatial-visium-spot-calc";
import { computeGancIvWeight, computeValganPediatricBsa, computeValganRenalCrcl } from "./ganciclovir-valganciclovir-pk-calc";
import { computeEwmaControlLimits } from "../stats/column/ewma-control-limits";
import { computeClsiEp22RiskMitigation } from "../stats/column/clsi-ep22-risk-mitigation";
import { computeRnaScopeHScore, computeRnaScopeNyquistZ, computeRnaScopeProbeMix } from "./rna-scope-smfish-calc";
import { computeColistinLoadCba, computeColistinMaintCrcl, computeColistinMuConvert } from "./colistin-cba-pk-dosing-calc";
import { computeTerryHoeffdingScores } from "../stats/column/terry-hoeffding-scores";
import { computeClsiEp18RiskControl } from "../stats/column/clsi-ep18-risk-control";
import { computeMerfishCodebook, computeMerfishImaging, computeMerfishStorage } from "./merfish-seqfish-panel-calc";
import { computePosaconazoleTrough, computePosaconazoleDoseAdj, computeItraconazoleSum } from "./posaconazole-itraconazole-pk-calc";
import { computeBowmanShentonNormality } from "../stats/column/bowman-shenton-normality";
import { computeTaroneWareLogrank } from "../stats/column/tarone-ware-logrank";
import { computeRiboseqFramePeriodicity, computeRiboseqPsiteCoverage, computeRiboseqTeRatio } from "./riboseq-codon-periodicity-calc";
import { computeCefepimeFtMic, computeCefepimeRenalRegimen, computeCefepimeNeurotoxTrough } from "./cefepime-pkpd-ft-mic-calc";
import { computeHenzeZirklerNormality } from "../stats/column/henze-zirkler-normality";
import { computePetoPrenticeLogrank } from "../stats/column/peto-prentice-logrank";
import { computeMnaseMonoFraction, computeMnaseNrlSpacing, computeMnaseEnzymeTitration } from "./mnase-seq-nucleosome-calc";
import { computeDaptomycinAucMic, computeDaptomycinWeightDose, computeDaptomycinCminCpk } from "./daptomycin-auc-pk-dosing-calc";
import { computeRoystonMvnNormality } from "../stats/column/royston-mvn-normality";
import { computeBhattacharyyaDistance } from "../stats/column/bhattacharyya-distance-calc";
import { computeGroPausingIndex, computeGroRunonRxn, computeGroAntisenseRatio } from "./gro-seq-nascent-rna-calc";
import { computePiptazoFtMic, computePiptazoRenalDose, computePiptazoInfusionRate } from "./piperacillin-tazo-pkpd-calc";
import { computeGehanBreslowWilcoxon } from "../stats/column/gehan-breslow-wilcoxon";
import { computeHellingerDistance } from "../stats/column/hellinger-distance-calc";
import { computeRipFoldEnrichment, computeRipPctInput, computeRipBeadAntibody } from "./rip-seq-rna-ip-calc";
import { computeFlucytosinePeakCheck, computeFlucytosineRenalInterval, computeFlucytosineWeightDose } from "./flucytosine-tdm-pk-calc";
import { computeWasserstein1dDistance } from "../stats/column/wasserstein-1d-distance";
import { computeClsiEp20ErrorBudget } from "../stats/column/clsi-ep20-error-budget";
import { computeProseqBiotinNtp, computeProseqSpikeinNorm, computeProseqPauseEscape } from "./pro-seq-runon-calc";
import { computeInhC2hrCheck, computeRifC2hrCheck, computeTbWeightBand } from "./isoniazid-rifampin-tdm-calc";
import { computeJensenShannonDivergence } from "../stats/column/jensen-shannon-divergence";
import { computeClsiEp33DriftVerify } from "../stats/column/clsi-ep33-drift-verify";
import { computeCageTssEnrichment, computeCageCapEfficiency, computeCagePromoterWidth } from "./cageseq-tss-enrichment-calc";
import { computeCazaviFtMic, computeCazaviRenalDose, computeCazaviAvibactamCt } from "./ceftazidime-avibactam-pk-calc";
import { computeEnergyDistanceTwoSample } from "../stats/column/energy-distance-two-sample";
import { computeTotalVariationDistance } from "../stats/column/total-variation-distance";
import { computeDamidEnrichment, computeDamidGatcDensity, computeDamidDpniDigest } from "./damid-seq-lamina-calc";
import { computeEmbC2hrCheck, computePzaC2hrCheck, computeEmbPzaWeightDose } from "./ethambutol-pyrazinamide-pk-calc";
import { computeKullbackLeiblerDiscrete } from "../stats/column/kullback-leibler-discrete";
import { computeMmdRbfTwoSample } from "../stats/column/mmd-rbf-two-sample";
import { computeRepliseqElRatio, computeRepliseqPulseLabel, computeRepliseqSphaseFractions } from "./brdu-seq-replication-calc";
import { computeAztreonamFtMic, computeAztreonamRenalDose, computeAztreonamInfusionMix } from "./aztreonam-renal-pkpd-calc";
import { computeCochranArmitageExact } from "../stats/column/cochran-armitage-exact";
import { computeChiSquareDivergence } from "../stats/column/chi-square-divergence";
import { computeChirpProbeTiling, computeChirpEvenOddQc, computeChirpCrosslinkMix } from "./chrip-seq-rna-chromatin-calc";
import { computeErtapenemFtMic, computeErtapenemRenalDose, computeErtapenemAlbuminFu } from "./ertapenem-renal-pkpd-calc";
import { computeRenyiEntropyDiscrete } from "../stats/column/renyi-entropy-discrete";
import { computeClsiEp08LinearityCheck } from "../stats/column/clsi-ep08-linearity-check";
import { computeDrbElongationRate, computeDrbTreatmentMix, computeDrbWashoutWindow } from "./drp-seq-rna-pol-calc";
import { computeCeftoloFtMic, computeCeftoloRenalDose, computeCeftoloInfusionRate } from "./ceftolozane-tazo-pkpd-calc";
import { computeTsallisEntropyDiscrete } from "../stats/column/tsallis-entropy-discrete";
import { computeJeffreysDivergence } from "../stats/column/jeffreys-divergence-calc";
import { computeTtseq4suPulse, computeTtseqSynthesisRate, computeTtseqHalflifeRatio } from "./tt-seq-nascent-calc";
import { computeTeicoLoadingDose, computeTeicoTroughTarget, computeTeicoRenalInterval } from "./teicoplanin-trough-pk-calc";
import { computeAlphaDivergenceDiscrete } from "../stats/column/alpha-divergence-discrete";
import { computeChao1Richness } from "../stats/column/chao1-richness-estimator";
import { computeSlam4suMix, computeSlamIaaAlkylation, computeSlamT2cHalflife } from "./slam-seq-t2c-calc";
import { computeMicafunginDose, computeMicafunginInfusion, computeMicafunginAucMic } from "./micafungin-pk-dosing-calc";
import { computeRenyiDivergenceDiscrete } from "../stats/column/renyi-divergence-discrete";
import { computeMorisitaHornOverlap } from "../stats/column/morisita-horn-overlap";
import { computeBruPulseMix, computeBruBeadCapture, computeBruElongationIndex } from "./bru-seq-pulse-calc";
import { computeAnidulafunginDose, computeAnidulafunginInfusion, computeAnidulafunginAucMic } from "./anidulafungin-pk-dosing-calc";
import { computeTsallisDivergenceDiscrete } from "../stats/column/tsallis-divergence-discrete";
import { computeGoodTuringCoverage } from "../stats/column/good-turing-coverage";
import { computeDripIpMix, computeDripRnasehEnrichment, computeDripGcSkew } from "./drip-seq-rloop-calc";
import { computeCaspofunginAdultDose, computeCaspofunginPedsBsa, computeCaspofunginInfusion } from "./caspofungin-pk-dosing-calc";
import { computeBergerParkerDominance } from "../stats/column/berger-parker-dominance";
import { computeCanberraDistance } from "../stats/column/canberra-distance-calc";
import { computeMedipAbMix, computeMedipSpikeEnrichment, computeMedipAdapterMolar } from "./medip-seq-ip-calc";
import { computeTmpSmxWeightDose, computeTmpSmxRenalBand, computeTmpSmxTablets } from "./trimethoprim-smx-pk-calc";
import { computePielouEvenness } from "../stats/column/pielou-evenness-calc";
import { computeCosineSimilarity } from "../stats/column/cosine-similarity-calc";
import { computeHmedipAbMix, computeHmedipCrossReactivity, computeHmedipShearDilution } from "./hmedip-seq-5hmc-calc";
import { computeMetroRegimen, computeMetroInfusionRate, computeMetroAucMic } from "./metronidazole-pk-dosing-calc";
import { computeMargalefMenhinick } from "../stats/column/margalef-menhinick-richness";
import { computeSorensenDiceOverlap } from "../stats/column/sorensen-dice-overlap";
import { computeEmseqMasterMix, computeEmseqLambdaQc, computeEmseqPuc19Qc } from "./em-seq-conversion-calc";
import { computeDoxyRegimen, computeDoxyIvConc, computeDoxyFaucMic } from "./doxycycline-pk-dosing-calc";
import { computeGiniSimpson } from "../stats/column/gini-simpson-index";
import { computeChebyshevDistance } from "../stats/column/chebyshev-distance-calc";
import { computeOxbsOxidationMix, computeOxbs5hmcSubtract, computeOxbsEfficiencyQc } from "./oxbs-seq-5mc-calc";
import { computeClindaDose, computeClindaIvConc, computeClindaInfusionRate } from "./clindamycin-pk-dosing-calc";
import { computeOchiaiSimilarity } from "../stats/column/ochiai-similarity-index";
import { computeKulczynskiSimilarity } from "../stats/column/kulczynski-similarity-calc";
import { computeRrbsMspiDigest, computeRrbsSizeWindow, computeRrbsBsQc } from "./rrbs-seq-digest-calc";
import { computeTigeRegimen, computeTigeInfusionRate, computeTigeFaucMic } from "./tigecycline-pk-dosing-calc";
import { computeSimpsonEvenness } from "../stats/column/simpson-evenness-calc";
import { computeManhattanDistance } from "../stats/column/manhattan-distance-calc";
import { computeWgbsReadsNeeded, computeWgbsDupEff, computeWgbsLambdaQc } from "./wgbs-seq-depth-calc";
import { computeTediRegimen, computeTediInfusionRate, computeTediFaucMic } from "./tedizolid-pk-dosing-calc";
import { computeBrillouinDiversity } from "../stats/column/brillouin-diversity-calc";
import { computeHeipEvenness } from "../stats/column/heip-evenness-calc";
import { computeTabseqBetaGtMix, computeTabseqTetOxMix, computeTabseqProtectionQc } from "./tab-seq-5hmc-calc";
import { computeMinoRegimen, computeMinoIvConc, computeMinoFaucMic } from "./minocycline-pk-dosing-calc";
import { computeMcIntoshDiversity } from "../stats/column/mcintosh-diversity-calc";
import { computeCamargoEvenness } from "../stats/column/camargo-evenness-calc";
import { computeParclip4suPulse, computeParclipUv365, computeParclipT2cQc } from "./par-clip-t2c-calc";
import { computeFidaxoRegimen, computeFidaxoCourseTabs, computeFidaxoFecalMic } from "./fidaxomicin-pk-dosing-calc";
import { computeRarefactionRichness } from "../stats/column/rarefaction-expected-richness";
import { computeJackknife1Richness } from "../stats/column/jackknife1-richness-est";
import { computeEclipUv254, computeEclipInputSplit, computeEclipEnrichFc } from "./eclip-seq-input-calc";
import { computeNitroRegimen, computeNitroCrclGate, computeNitroUrineMic } from "./nitrofurantoin-renal-pk-calc";
import { computeFisherAlpha } from "../stats/column/fisher-alpha-diversity";
import { computeChao2Richness } from "../stats/column/chao2-incidence-richness";
import { computeIclipUv254, computeIclipL3Ligation, computeIclipCircQc } from "./iclip-seq-cdna-calc";
import { computeFosfoRegimen, computeFosfoRenalGate, computeFosfoUrineMic } from "./fosfomycin-uti-pk-calc";
import { computeSmithWilsonEvenness } from "../stats/column/smith-wilson-evenness";
import { computeJackknife2Richness } from "../stats/column/jackknife2-richness-est";
import { computeNomeMcvipiMix, computeNomeBsConv, computeNomeGchWcg } from "./nomeseq-gpcc-calc";
import { computeDalbaRegimen, computeDalbaRenalGate, computeDalbaInfusion } from "./dalbavancin-pk-dosing-calc";
import { computeHurlbertPie } from "../stats/column/hurlbert-pie-calc";
import { computeAceRichness } from "../stats/column/ace-richness-est";
import { computeMeripFragMix, computeMeripIpSplit, computeMeripEnrichQc } from "./merip-m6a-peak-calc";
import { computeOritaRegimen, computeOritaInfusion, computeOritaFaucMic } from "./oritavancin-pk-dosing-calc";
import { computeBullaEvenness } from "../stats/column/bulla-evenness-calc";
import { computeIceRichness } from "../stats/column/ice-incidence-est";
import { computeAc4cRedMix, computeAc4cCtRate, computeAc4cDeltaQc } from "./ac4c-seq-red-calc";
import { computeRifaxRegimen, computeRifaxCourseTabs, computeRifaxFecalMic } from "./rifaximin-he-pk-calc";
import { computeSheldonEvenness } from "../stats/column/sheldon-evenness-calc";
import { computeWhittakerBeta } from "../stats/column/whittaker-beta-div";
import { computePsiCmcMix, computePsiAlkRev, computePsiRtStop } from "./psiseq-cmc-calc";
import { computeTelaWeightDose, computeTelaRenalGate, computeTelaInfusion } from "./telavancin-renal-pk-calc";
import { computeAlataloEvenness } from "../stats/column/alatalo-evenness-calc";
import { computeHarrisonBeta } from "../stats/column/harrison-beta-turn";
import { computeM1aDimrothMix, computeM1aRtMismatch, computeM1aAlkbDelta } from "./m1a-seq-rt-calc";
import { computePlazoDose, computePlazoRenalGate, computePlazoTroughTdm } from "./plazomicin-tdm-pk-calc";
import { computeMolinariEvenness } from "../stats/column/molinari-evenness-calc";
import { computeWilliamsBeta } from "../stats/column/williams-beta-turn";
import { computeM7gRedMix, computeM7gCleavageRate, computeM7gDeltaQc } from "./m7g-seq-alk-calc";
import { computeEravaDose, computeEravaCypGate, computeEravaInfusion } from "./eravacycline-pk-dosing-calc";
import { computeKvalsethEvenness } from "../stats/column/kvalseth-evenness-calc";
import { computeLennonBetaSim } from "../stats/column/lennon-beta-sim";
import { computeIceCyanoMix, computeIceAgRate, computeIceEditQc } from "./inosine-seq-ice-calc";
import { computeOmadaRegimen, computeOmadaCourseTabs, computeOmadaFastingGate } from "./omadacycline-pk-dosing-calc";
import { computeRoutledgeBeta } from "../stats/column/routledge-beta-div";
import { computeBaselgaBeta } from "../stats/column/baselga-beta-nes";
import { computeHm5cOxbsMix, computeHm5cDiffCalc, computeHm5cConvQc } from "./hm5c-seq-bs-calc";
import { computeLefaRegimen, computeLefaHepaticGate, computeLefaCourseUnits } from "./lefamulin-pk-dosing-calc";
import { computeCodyBeta } from "../stats/column/cody-beta-turn";
import { computePiankaOverlap } from "../stats/column/pianka-niche-overlap";
import { computeM6amFtoMix, computeM6amCapRatio, computeM6amDeltaQc } from "./m6am-seq-calc";
import { computeBedaqRegimen, computeBedaqCourseTabs, computeBedaqQtcfGate } from "./bedaquiline-pk-dosing-calc";
import { computeSchoenerOverlap } from "../stats/column/schoener-niche-overlap";
import { computeRenkonenSim } from "../stats/column/renkonen-percent-sim";
import { computeF5cRedbsMix, computeF5cCtRate, computeF5cSpikeQc } from "./f5c-seq-red-calc";
import { computeDelaRegimen, computeDelaCourseTabs, computeDelaAlbuminGate } from "./delamanid-pk-dosing-calc";
import { computeSteinhausSim } from "../stats/column/steinhaus-sim-calc";
import { computePattenEvenness } from "../stats/column/patten-evenness-calc";
import { computeF5uLabelMix, computeF5uEnrichRatio, computeF5uBgQc } from "./f5u-seq-calc";
import { computePretoRegimen, computePretoCourseTabs, computePretoAltGate } from "./pretomanid-pk-dosing-calc";
import { computeChordDistance } from "../stats/column/chord-distance-calc";
import { computeRuzickaSim } from "../stats/column/ruzicka-sim-calc";
import { computeTapsBoraneMix, computeTapsCtRate, computeTapsSpikeQc } from "./taps-seq-5mc-calc";
import { computeClofaRegimen, computeClofaCourseCaps, computeClofaQtcfGate } from "./clofazimine-pk-dosing-calc";
import { computeTanimotoSim } from "../stats/column/tanimoto-sim-calc";
import { computeCzekanowskiSim } from "../stats/column/czekanowski-sim-calc";
import { computeGlcBgtMix, computeGlcProtPct, computeGlcSpikeQc } from "./glc-seq-5hmc-calc";
import { computeCycWeightDose, computeCycRenalGate, computeCycPeakTdm } from "./cycloserine-pk-dosing-calc";
import { computeMagurranQ } from "../stats/column/magurran-alpha-div";
import { computeSimberloffRarefaction } from "../stats/column/simberloff-rarefaction";
import { computeDnamIpMix, computeDnamFoldEnrich, computeDnamBgQc } from "./dnam-mod-enrichment-calc";
import { computeEthWeightDose, computeEthTabCount, computeEthTshLftGate } from "./ethionamide-pk-dosing-calc";
import { computeRaoQ } from "../stats/column/rao-quadratic-entropy";
import { computeJaccardBeta } from "../stats/column/jaccard-beta-turn";
import { computeBisConvMix, computeBisLambdaConv, computeBisCpgQc } from "./bis-seq-methyl-qc-calc";
import { computeProWeightDose, computeProTabCourse, computeProSafetyGate } from "./prothionamide-pk-dosing-calc";
import { computeHornOverlap } from "../stats/column/horn-overlap-index";
import { computeSoergelDist } from "../stats/column/soergel-distance-calc";
import { computeDipLabelMix, computeDipEnrichRatio, computeDipBgQc } from "./dip-seq-5hmc-calc";
import { computeTrzWeightDose, computeTrzRenalGate, computeTrzPeakTdm } from "./terizidone-pk-dosing-calc";
import { computeKulczynskiDist } from "../stats/column/kulczynski-dist-calc";
import { computeMountfordSim } from "../stats/column/mountford-sim-calc";
import { computeSmfMtaseMix, computeSmfMethPct, computeSmfCooccQc } from "./smf-seq-footprint-calc";
import { computeCapWeightDose, computeCapRenalGate, computeCapSafetyGate } from "./capreomycin-pk-dosing-calc";
import { computeBrayCurtis } from "../stats/column/bray-curtis-dissim";
import { computeSorensenBeta } from "../stats/column/sorensen-beta-turn";
import { computeExoDigestMix, computeExoPeakRatio, computeExoBgQc } from "./chip-exo-peak-calc";
import { computeKanWeightDose, computeKanRenalGate, computeKanPeakTdm } from "./kanamycin-tb-pk-dosing-calc";
import { computeDiceDistance } from "../stats/column/dice-distance-calc";
import { computeGowerDist } from "../stats/column/gowers-distance-calc";
import { computeDamDpniMix, computeDamLog2Ratio, computeDamGatcQc } from "./damid-seq-enrich-calc";
import { computePasPacketDose, computePasRenalGate, computePasTshGiGate } from "./pas-tb-pk-dosing-calc";
import { computeRogersTanimoto } from "../stats/column/rogers-tanimoto-sim";
import { computeRusselRao } from "../stats/column/russel-rao-sim";
import { computeMnaseDigestMix, computeMnaseMonoPct, computeMnaseFragQc } from "./mnase-seq-nuc-calc";
import { computeMoxTbRegimen, computeMoxFaucMic, computeMoxQtcfGate } from "./moxifloxacin-tb-pk-dosing-calc";
import { computeSokalMichener } from "../stats/column/sokal-michener-sim";
import { computeYuleQ } from "../stats/column/yule-q-association";
import { computeChipIpMix, computeChipFripPct, computeChipNscRscQc } from "./chip-seq-peak-qc-calc";
import { computeLevTbRegimen, computeLevRenalGate, computeLevFaucMic } from "./levofloxacin-tb-pk-dosing-calc";
import { computeSokalSneath } from "../stats/column/sokal-sneath-sim";
import { computePhiBinary } from "../stats/column/phi-binary-corr";
import { computeCntTagMix, computeCntFripPct, computeCntSpikeScale } from "./cutntag-peak-qc-calc";
import { computePyzWeightDose, computePyzRenalGate, computePyzAltUricGate } from "./pyz-tb-pk-dosing-calc";
import { computeBubSim } from "../stats/column/baroni-urbani-buser";
import { computeHamannSim } from "../stats/column/hamann-sim-calc";
import { computeFairePcMix, computeFaireEnrichRatio, computeFaireXlinkQc } from "./faire-seq-enrich-calc";
import { computeRbtCypDose, computeRbtCbcGate, computeRbtPeakTdm } from "./rifabutin-tb-pk-dosing-calc";
import { computeOchiaiBinary } from "../stats/column/ochiai-binary-sim";
import { computeJaccardBinary } from "../stats/column/jaccard-binary-dist";
import { computeDhsDigestMix, computeDhsSpotPct, computeDhsLadderQc } from "./dnase-hs-peak-qc-calc";
import { computeRpnRegimen, computeRpnMealCheck, computeRpnLftGate } from "./rifapentine-tb-pk-dosing-calc";
import { computeYuleY } from "../stats/column/yule-y-colligation";
import { computeSokalSneath2 } from "../stats/column/sokal-sneath2-sim";
import { computeAtmTn5Mix, computeAtmMitoPct, computeAtmTssQc } from "./atac-mito-qc-calc-calc";
import { computeEmbWeightDose, computeEmbRenalGate, computeEmbOpticGate } from "./ethambutol-tb-pk-dosing-calc";
import { computeKulczynskiBinary } from "../stats/column/kulczynski-binary-sim";
import { computeBraunBlanquet } from "../stats/column/braun-blanquet-sim";
import { computePrpRunonMix, computePrpPauseIdx, computePrpSpikeQc } from "./pro-seq-pause-qc-calc";
import { computeInhWeightDose, computeInhPeakTdm, computeInhSafetyGate } from "./isoniazid-tb-pk-dosing-calc";
import { computeSimpsonBeta } from "../stats/column/simpson-beta-div";
import { computeAnderbergDissim } from "../stats/column/anderberg-dissim";
import { computeGroRunonMix, computeGroBrduQc, computeGroStrandQc } from "./gro-seq-runon-qc-calc";
import { computeRifWeightDose, computeRifPeakTdm, computeRifDdiGate } from "./rifampin-tb-pk-dosing-calc";
import { computeForbesAssoc } from "../stats/column/forbes-assoc-index";
import { computeSokalSneath4 } from "../stats/column/sokal-sneath4-sim";
import { computeTts4suMix, computeTtsCaptureQc, computeTtsIntronQc } from "./tt-seq-labeling-qc-calc";
import { computeStmWeightDose, computeStmRenalGate, computeStmOtoGate } from "./streptomycin-tb-pk-dosing-calc";
import { computeMichaelBinary } from "../stats/column/michael-binary-sim";
import { computeColeAssoc } from "../stats/column/cole-assoc-index";
import { computeNetIpMix, computeNetLinkerQc, computeNetSpliceQc } from "./net-seq-pol2-qc-calc";
import { computeAmkNtmDose, computeAmkTdmGate, computeAmkSafetyGate } from "./amikacin-ntm-pk-dosing-calc";
import { computeSokalSneath5 } from "../stats/column/sokal-sneath5-sim";
import { computePeirceSkill } from "../stats/column/peirce-skill-index";
import { computeSlmIaaMix, computeSlmTcQc, computeSlmBgQc } from "./slam-seq-conv-qc-calc";
import { computeClrNtmDose, computeClrRenalGate, computeClrQtcGate } from "./clarithromycin-ntm-pk-dosing-calc";
import { computeGilbertSkill } from "../stats/column/gilbert-skill-index";
import { computeHeidkeSkill } from "../stats/column/heidke-skill-index";
import { computeIcsNaiMix, computeIcsClickQc, computeIcsRtStopQc } from "./icshape-rna-qc-calc";
import { computeAzmNtmDose, computeAzmQtcGate, computeAzmOtoGiGate } from "./azithromycin-ntm-pk-dosing-calc";
import { computeDoolittleSkill } from "../stats/column/doolittle-skill-index";
import { computeSokalSneath3 } from "../stats/column/sokal-sneath3-sim";
import { computeStsPrepMix, computeStsDecapQc, computeStsTssQc } from "./start-seq-tss-qc-calc";
import { computeIpmNtmDose, computeIpmRenalGate, computeIpmCnsGate } from "./imipenem-ntm-pk-dosing-calc";
import { computePipAccuracy, computePipCorrection } from "./pipette-accuracy-qc-calc";
import { computeAliPlan, computeAliThawGate } from "./aliquot-freeze-thaw-planner-calc";
import { computeConTds, computeConUltrapureGate } from "./conductivity-tds-water-qc-calc";
import { computeBalMinWeight, computeBalWeighingGate } from "./balance-minimum-weight-qc-calc";
import { computeAucFromDose, computeAucClearance } from "./auc-dose-clearance-check-calc";
import { computeTabSplitDose, computeTabSupply } from "./tablet-splitting-dose-check-calc";
import { computeBanNearest, computeBanDeviationGate } from "./dose-banding-check-calc";
import { computeViaVials, computeViaWasteGate } from "./vial-wastage-check-calc";
import { computeMapCalc, computeMapShockIndex } from "./mean-arterial-pressure-check-calc";
import { computeUriRate, computeUriTarget } from "./urine-output-oliguria-check-calc";
import { computeBmiCalc, computeBmiHealthyRange } from "./bmi-adult-class-check-calc";
import { computeOxySfRatio, computeOxyIndex } from "./oxygenation-index-check-calc";
import { computeDlrRatios, computeDlrPosttest } from "./diagnostic-likelihood-ratio-check-calc";
import { computeCvvCv, computeCvvSem } from "./coefficient-variation-check-calc";
import { computePcfChange, computePcfReverse } from "./percent-change-fold-check-calc";
import { computeZscZ, computeZscValue } from "./zscore-reference-check-calc";
import { computeAgcCfu, computeAgcColonies } from "./agar-plate-colony-count-check-calc";
import { computeStkVolume, computeStkFactor } from "./stock-solution-dilution-check-calc";
import { computeSmmMass, computeSmmMolarity } from "./solute-molarity-mass-check-calc";
import { computePswMgMl, computePswGrams } from "./percent-solution-wv-check-calc";
import { computeDrpDrops, computeDrpRate } from "./drop-factor-check-calc";
import { computeHldRemaining, computeHldTime } from "./half-life-decay-check-calc";
import { computeLdvDose, computeLdvTarget } from "./loading-dose-vd-check-calc";
import { computeMdrRate, computeMdrTarget } from "./maintenance-dose-rate-check-calc";
import { computeBsaMosteller, computeBsaDose } from "./body-surface-area-check-calc";
import { computeIbwDevine, computeIbwAdjusted } from "./ideal-body-weight-check-calc";
import { computeWhtRatio, computeWhtMax } from "./waist-height-ratio-check-calc";
import { computeBmrMifflin, computeBmrTdee } from "./basal-metabolic-rate-check-calc";
import { computeOrrOr, computeOrrRisk } from "./odds-ratio-2x2-check-calc";
import { computeRdnRd, computeRdnNnt } from "./risk-difference-nnt-check-calc";
import { computePlvPooled, computePlvD } from "./pooled-variance-check-calc";
import { computeCimCi, computeCimMargin } from "./confidence-interval-mean-check-calc";
import { computeCrcRcf, computeCrcRpm } from "./centrifuge-rcf-rpm-check-calc";
import { computeBlaAbs, computeBlaConc } from "./beer-lambert-absorbance-check-calc";
import { computePmvTotal, computePmvReactions } from "./pcr-mastermix-volume-check-calc";
import { computeTitMolarity, computeTitVolume } from "./titration-molarity-check-calc";
import { computeIfrRate, computeIfrDuration } from "./infusion-rate-mlhr-check-calc";
import { computeDpkTotal, computeDpkPerKg } from "./dose-per-kg-check-calc";
import { computeExrRatio, computeExrOutlet } from "./extraction-ratio-check-calc";
import { computeThiIndex, computeThiEd50 } from "./therapeutic-index-check-calc";
import { computeCcaCorrected, computeCcaMeasured } from "./corrected-calcium-check-calc";
import { computeCsnCorrected, computeCsnGlucose } from "./corrected-sodium-glucose-check-calc";
import { computeCosOutput, computeCosStroke } from "./cardiac-output-stroke-volume-check-calc";
import { computeThrTarget, computeThrIntensity } from "./target-heart-rate-check-calc";
import { computeSemSem, computeSemSd } from "./standard-error-mean-check-calc";
import { computePerError, computePerTrue } from "./percent-error-check-calc";
import { computeWmeMean, computeWmeValue2 } from "./weighted-mean-check-calc";
import { computeLinY, computeLinX } from "./linear-interpolation-check-calc";
import { computeCsdCells, computeCsdDensity } from "./cell-seeding-density-check-calc";
import { computeDapPmol, computeDapNg } from "./dna-amount-pmol-check-calc";
import { computeGamMass, computeGamPercent } from "./gel-agarose-mass-check-calc";
import { computeAsvVolume, computeAsvConc } from "./antibiotic-stock-volume-check-calc";
import { computeFdcFree, computeFdcTotal } from "./free-drug-concentration-check-calc";
import { computeRcpOcc, computeRcpLigand } from "./receptor-occupancy-check-calc";
import { computeSscCss, computeSscRate } from "./steady-state-concentration-check-calc";
import { computePihPercent, computePihTreated } from "./percent-inhibition-check-calc";
import { computeBcrRatio, computeBcrBun } from "./bun-creatinine-ratio-check-calc";
import { computeUorRate, computeUorVolume } from "./urine-output-rate-check-calc";
import { computeShiIndex, computeShiHr } from "./shock-index-check-calc";
import { computeWcpPercent, computeWcpFinal } from "./weight-change-percent-check-calc";
import { computeGmeMean, computeGmeValue2 } from "./geometric-mean-check-calc";
import { computeHmeMean, computeHmeValue2 } from "./harmonic-mean-check-calc";
import { computeRmsValue, computeRmsValue2 } from "./root-mean-square-check-calc";
import { computeCodR2, computeCodR } from "./coefficient-determination-check-calc";
import { computeCmvTotal, computeCmvPerWell } from "./culture-media-volume-check-calc";
import { computeGspVolume, computeGspPercent } from "./glycerol-stock-percent-check-calc";
import { computePlmMass, computePlmVolume } from "./protein-loading-mass-check-calc";
import { computeGldDye, computeGldSample } from "./gel-loading-dye-volume-check-calc";
import { computeDifPerDay, computeDifInterval } from "./dose-interval-frequency-check-calc";
import { computeTtdTotal, computeTtdStrength } from "./tablet-total-dose-check-calc";
import { computeCucUgPerMl, computeCucMgPerMl } from "./mgml-ugml-concentration-check-calc";
import { computeDdaTotal, computeDdaPerDose } from "./daily-dose-total-check-calc";
import { computeFbnNet, computeFbnIntake } from "./fluid-balance-net-check-calc";
import { computeRpePeriod, computeRpeRate } from "./respiratory-period-check-calc";
import { computeTfcCelsius, computeTfcFahrenheit } from "./temperature-fahrenheit-celsius-check-calc";
import { computeScdDistance, computeScdStride } from "./step-count-distance-check-calc";
import { computeMidValue, computeMidMaximum } from "./midrange-check-calc";
import { computeRgwWidth, computeRgwMaximum } from "./range-width-check-calc";
import { computeOfpOdds, computeOfpProbability } from "./odds-from-probability-check-calc";
import { computeIqrValue, computeIqrQ3 } from "./interquartile-range-check-calc";
import { computeCsusVolume, computeCsusConcentration } from "./cell-suspension-volume-check-calc";
import { computeSdfFactor, computeSdfInitial } from "./sample-dilution-factor-check-calc";
import { computeGwvTotal, computeGwvPerWell } from "./gel-well-volume-check-calc";
import { computeRypYield, computeRypTotal } from "./rna-yield-per-million-cells-check-calc";
import { computeItvTotal, computeItvRate } from "./infusion-total-volume-check-calc";
import { computeSadtTotal, computeSadtPerM2 } from "./surface-area-dose-total-check-calc";
import { computeAtsSegment, computeAtsAverage } from "./auc-trapezoid-segment-check-calc";
import { computePrcPercent, computePrcRemaining } from "./percent-remaining-check-calc";
import { computeHrpPeriod, computeHrpRate } from "./heart-rate-period-check-calc";
import { computePcgGrams, computePcgPercent } from "./protein-calorie-grams-check-calc";
import { computeScyDuration, computeScyCycle } from "./sleep-cycle-duration-check-calc";
import { computeHydRate, computeHydTotal } from "./hydration-rate-check-calc";
import { computeSdvVariance, computeSdvSd } from "./sd-variance-check-calc";
import { computePpcPercent, computePpcTotal } from "./proportion-percent-check-calc";
import { computeSsmMean, computeSsmSs } from "./sum-of-squares-mean-check-calc";
import { computeEcpExpected, computeEcpProportion } from "./expected-count-proportion-check-calc";
import { computeItdTotal, computeItdPerCycle } from "./incubation-total-duration-check-calc";
import { computeCvpPercent, computeCvpTotal } from "./cell-viability-percent-check-calc";
import { computeDcaConcentration, computeDcaAbsorbance } from "./dna-concentration-a260-check-calc";
import { computeGrdDistance, computeGrdRate } from "./gel-run-distance-check-calc";
import { computeVodVolume, computeVodConcentration } from "./volume-distribution-check-calc";
import { computeErkRate, computeErkHalfLife } from "./elimination-rate-constant-check-calc";
import { computeBavPercent, computeBavOralAuc } from "./bioavailability-percent-check-calc";
import { computePtrRatio, computePtrTrough } from "./peak-trough-ratio-check-calc";
import { computePprPulse, computePprSystolic } from "./pulse-pressure-check-calc";
import { computeMvnVentilation, computeMvnTidal } from "./minute-ventilation-check-calc";
import { computeWipPerKg, computeWipTotal } from "./water-intake-per-kg-check-calc";
import { computeSepPercent, computeSepInBed } from "./sleep-efficiency-percent-check-calc";
import { computeFrvRatio, computeFrvVariance } from "./f-ratio-variances-check-calc";
import { computeDftDegrees, computeDftSecond } from "./degrees-freedom-two-sample-check-calc";
import { computeStgTotal, computeStgPerGroup } from "./sample-total-groups-check-calc";
import { computeVmrRatio, computeVmrVariance } from "./variance-mean-ratio-check-calc";
import { computeAlqCount, computeAlqTotal } from "./aliquot-count-check-calc";
import { computeGbvTotal, computeGbvGels } from "./gel-buffer-volume-check-calc";
import { computePylPerLitre, computePylTotal } from "./protein-yield-per-litre-check-calc";
import { computePmaPerReaction, computePmaTotal } from "./plasmid-mass-per-reaction-check-calc";
import { computeHlcCount, computeHlcElapsed } from "./half-life-count-check-calc";
import { computeDavAmount, computeDavConcentration } from "./drug-amount-per-vial-check-calc";
import { computeCdoCumulative, computeCdoCycles } from "./cumulative-dose-check-calc";
import { computeWbiRate, computeWbiDoseRate } from "./weight-based-infusion-rate-check-calc";
import { computeAbiIndex, computeAbiAnkle } from "./ankle-brachial-index-check-calc";
import { computeWhrRatio, computeWhrWaist } from "./waist-hip-ratio-check-calc";
import { computeHrrReserve, computeHrrMaximum } from "./heart-rate-reserve-check-calc";
import { computeEfpPercent, computeEfpStroke } from "./ejection-fraction-percent-check-calc";
import { computeMoeMargin, computeMoeStandardError } from "./margin-of-error-check-calc";
import { computeVomVarianceMean, computeVomVariance } from "./variance-of-mean-check-calc";
import { computePrkPercent, computePrkCountBelow } from "./percentile-rank-percent-check-calc";
import { computeTsmStatistic, computeTsmDifference } from "./t-statistic-mean-difference-check-calc";

import { computeCfcCount, computeCfcTotal } from "./culture-flask-count-check-calc";
import { computeDmlMass, computeDmlConcentration } from "./dna-mass-per-lane-check-calc";
import { computeEurUnits, computeEurActivity } from "./enzyme-units-per-reaction-check-calc";
import { computeAmsMass, computeAmsVolume } from "./antibody-mass-per-sample-check-calc";
import { computeEpdExposure, computeEpdAuc } from "./exposure-per-dose-check-calc";
import { computeMcdDays, computeMcdTablets } from "./medication-course-days-check-calc";
import { computeIbcCount, computeIbcTotal } from "./infusion-bag-count-check-calc";
import { computeCpkPerKg, computeCpkTotal } from "./clearance-per-kg-check-calc";
import { computeBfmMass, computeBfmPercent } from "./body-fat-mass-check-calc";
import { computeCdtTotal, computeCdtDays } from "./calorie-deficit-total-check-calc";
import { computeEstTotal, computeEstSessions } from "./exercise-session-total-duration-check-calc";
import { computePikPerKg, computePikTotal } from "./protein-intake-per-kg-check-calc";
import { computeMftMean, computeMftTotal } from "./mean-from-total-check-calc";
import { computeCiwWidth, computeCiwUpper } from "./confidence-interval-width-check-calc";
import { computeRvcResidual, computeRvcObserved } from "./residual-value-check-calc";
import { computeSrrSlope, computeSrrRise } from "./slope-rise-run-check-calc";
import { computePmrMass, computePmrConcentration } from "./primer-mass-per-reaction-check-calc";
import { computeCtcCount, computeCtcTotal } from "./centrifuge-tube-count-check-calc";
import { computeStbTotal, computeStbCount } from "./sequencing-total-bases-check-calc";
import { computeBsmMass, computeBsmVolume } from "./buffer-salt-mass-check-calc";
import { computeIduDuration, computeIduTotal } from "./infusion-duration-check-calc";
import { computeTtsTotal, computeTtsCount } from "./tablet-total-strength-check-calc";
import { computeDicCount, computeDicCourse } from "./dose-interval-count-check-calc";
import { computeBioAbsorbed, computeBioPercent } from "./bioavailability-absorbed-dose-check-calc";
import { computeLmfLean, computeLmfFat } from "./lean-mass-from-fat-check-calc";
import { computeStpDistance, computeStpCount } from "./step-total-distance-check-calc";
import { computeStmTotal, computeStmNights } from "./sleep-total-minutes-check-calc";
import { computeFipPerKg, computeFipTotal } from "./fluid-intake-per-kg-check-calc";
import { computeVsdVariance, computeVsdSd } from "./variance-from-standard-deviation-check-calc";
import { computeRfeRange, computeRfeMaximum } from "./range-from-extremes-check-calc";
import { computeSesSe, computeSesSd } from "./standard-error-from-sd-check-calc";
import { computeZsvZ, computeZsvValue } from "./z-score-value-check-calc";
import { computeFaithBinary } from "../stats/column/faith-binary-sim";
import { computeDennisAssoc } from "../stats/column/dennis-assoc-index";
import { computeDmsProbeMix, computeDmsAcQc, computeDmsGuQc } from "./dms-mapseq-qc-calc";
import { computeCfxNtmDose, computeCfxRenalGate, computeCfxSafetyGate } from "./cefoxitin-ntm-pk-dosing-calc";
import { computeFossumAssoc } from "../stats/column/fossum-assoc-index";
import { computeDigbyTet } from "../stats/column/digby-tet-assoc";
import { computeParAmtMix, computeParGelQc, computeParChimQc } from "./paris-duplex-qc-calc";
import { computeCptIndDose, computeCptRenalGate, computeCptSafetyGate } from "./ceftaroline-pk-dosing-calc";
import { computeEyraudAssoc } from "../stats/column/eyraud-assoc-index";
import { computeTetrachoricApprox } from "../stats/column/tetrachoric-approx-binary";
import { computeKetProbeMix, computeKetClickQc, computeKetSsgQc } from "./kethoxal-rna-qc-calc";
import { computePtmIvDose, computePtmRenalGate, computePtmSafetyGate } from "./pentamidine-pk-dosing-calc";
import { computeHammingBinary } from "../stats/column/hamming-binary-dist";
import { computeHolleyGuilford } from "../stats/column/holley-guilford-g";
import { computeHicLigMix, computeHicHybQc, computeHicUvQc } from "./hiclip-rna-qc-calc";
import { computeAtqIndDose, computeAtqMealGate, computeAtqDdiGate } from "./atovaquone-pk-dosing-calc";
import { computeScottPi } from "../stats/column/scott-pi-binary";
import { computeBennettS } from "../stats/column/bennett-s-agreement";
import { computeBlsBluntMix, computeBlsCapQc, computeBlsSnrQc } from "./bless-dsb-qc-calc";
import { computePyrWeightDose, computePyrLeucoCheck, computePyrCbcGate } from "./pyrimethamine-pk-dosing-calc";
import { computeStilesAssoc } from "../stats/column/stiles-assoc-index";
import { computeTarwidAssoc } from "../stats/column/tarwid-binary-assoc";
import { computeGdsOdnMix, computeGdsOntargetQc, computeGdsSpecQc } from "./guide-seq-offtarget-qc-calc";
import { computeDapIndDose, computeDapG6pdGate, computeDapMethbGate } from "./dapsone-pk-dosing-calc";
import { computeMcConnaughey } from "../stats/column/mcconnaughey-sim";
import { computeAustinColwell } from "../stats/column/austin-colwell-sim";
import { computeDigCleaveMix, computeDigDepthQc, computeDigScoreQc } from "./digenome-seq-qc-calc";
import { computePrqIndDose, computePrqG6pdGate, computePrqMethbGate } from "./primaquine-pk-dosing-calc";
import { computeSorgenfrei } from "../stats/column/sorgenfrei-binary-sim";
import { computeBangdiwalaB } from "../stats/column/bangdiwala-b-agreement";
import { computeCirLigMix, computeCirExoQc, computeCirEnrichQc } from "./circle-seq-qc-calc";
import { computeArtWtDose, computeArtParaQc, computeArtPadhGate } from "./artesunate-pk-dosing-calc";
import { computeLoevingerH } from "../stats/column/loevinger-h-assoc";
import { computeFagerMcGowan } from "../stats/column/fager-mcgowan-sim";
import { computeDisChipMix, computeDisEnrichQc, computeDisBlenderQc } from "./discover-seq-qc-calc";
import { computeMefIndDose, computeMefNeuroGate, computeMefQtcGate } from "./mefloquine-pk-dosing-calc";
import { computeTverskySim } from "../stats/column/tversky-binary-sim";
import { computeKuderRichardson20 } from "../stats/column/kuder-richardson-kr20";
import { computeSitRnpMix, computeSitEnrichQc, computeSitReproQc } from "./site-seq-offtarget-qc-calc";
import { computePzqWtDose, computePzqDdiGate, computePzqSafetyGate } from "./praziquantel-pk-dosing-calc";
import { computeRogotGoldberg } from "../stats/column/rogot-goldberg-agreement";
import { computeKuderRichardson21 } from "../stats/column/kuder-richardson-kr21";
import { computeSblLinkMix, computeSblIvtQc, computeSblUmiQc } from "./sbliss-dsb-qc-calc";
import { computeAlbWtDose, computeAlbMealQc, computeAlbLabGate } from "./albendazole-pk-dosing-calc";
import { computeGowerLegendre } from "../stats/column/gower-legendre-sim";
import { computeCicchettiFeinstein } from "../stats/column/cicchetti-feinstein-ppos";
import { computeHtgLamMix, computeHtgJuncQc, computeHtgCompQc } from "./htgts-transloc-qc-calc";
import { computeIvmWtDose, computeIvmLoaGate, computeIvmWtGate } from "./ivermectin-pk-dosing-calc";
import { computePearsonHeronCos } from "../stats/column/pearson-heron-cos";
import { computeJoreskogRho } from "../stats/column/joreskog-rho-rel";
import { computeDscTailMix, computeDscCapQc, computeDscPrecQc } from "./dsbcapture-seq-qc-calc";
import { computeNtzAgeDose, computeNtzFoodQc, computeNtzDdiGate } from "./nitazoxanide-pk-dosing-calc";
import { computeFlanaganRulon } from "../stats/column/flanagan-rulon-rel";
import { computeKristofThreePart } from "../stats/column/kristof-three-part-rel";
import { computeBrkPlugMix, computeBrkDinQc, computeBrkOvlpQc } from "./break-seq-dsb-qc-calc";
import { computeMltWtDose, computeMltPregGate, computeMltOrganGate } from "./miltefosine-pk-dosing-calc";
import { computeLivingstonK2 } from "../stats/column/livingston-k2-rel";
import { computeHolstiAgree } from "../stats/column/holsti-coder-agree";
import { computeGotInjMix, computeGotFacsQc, computeGotSnvQc } from "./gotis-offtarget-qc-calc";
import { computeBnzWtDose, computeBnzToxGate, computeBnzEtohGate } from "./benznidazole-pk-dosing-calc";
import { computeRajuBeta } from "../stats/column/raju-beta-rel";
import { computePerreaultLeigh } from "../stats/column/perreault-leigh-ir";
import { computeUdiTn5Mix, computeUdiSvQc, computeUdiUmiQc } from "./uditas-edit-qc-calc";
import { computeNfxWtDose, computeNfxNeuroGate, computeNfxContraGate } from "./nifurtimox-pk-dosing-calc";
import { computeMosierComposite } from "../stats/column/mosier-composite-rel";
import { computeSwaminathanK } from "../stats/column/swaminathan-hambleton-k";
import { computeCstLmpcrMix, computeCstHotQc, computeCstSensQc } from "./cast-seq-offtarget-qc-calc";
import { computeTcbWtDose, computeTcbQtcGate, computeTcbBiliaryGate } from "./triclabendazole-pk-dosing-calc";
import { computeAngoffSplit } from "../stats/column/angoff-split-rel";
import { computeGilmerFeldt } from "../stats/column/gilmer-feldt-rel";
import { computePemExtMix, computePemRatioQc, computePemRmbQc } from "./pem-seq-dsb-qc-calc";
import { computePrmWtDose, computePrmUlcerGate, computePrmRenalGate } from "./paromomycin-pk-dosing-calc";
import { computeJamesDemareeRwg } from "../stats/column/james-demaree-rwg";
import { computeBrownHauensteinAwg } from "../stats/column/brown-hauenstein-awg";
import { computeIdlvClisQc, computeIdlvLampcrQc, computeIdlvTransduction } from "./idlv-capture-qc-calc";
import { computeSurOnchoGate, computeSurRenalGate, computeSurStage1Dose } from "./suramin-pk-dosing-calc";
import { computeKelleyTrueScore } from "../stats/column/kelley-true-score";
import { computeLordBinomialSem } from "../stats/column/lord-binomial-sem";
import { computeTagNucleofection, computeTagSpecQc, computeTagStrandQc } from "./tag-seq-offtarget-qc-calc";
import { computeTnzAlcoholGate, computeTnzIndicationDose, computeTnzOrganGate } from "./tinidazole-pk-dosing-calc";
import { computeCongerMultiKappa } from "../stats/column/conger-multi-kappa";
import { computeSubkoviakSingleAdmin } from "../stats/column/subkoviak-single-admin";
import { computeChgCircleMix, computeChgCleavageQc, computeChgJunctionQc } from "./change-seq-offtarget-qc-calc";
import { computeMbzFoodDdiGate, computeMbzHemeHepGate, computeMbzIndicationDose } from "./mebendazole-pk-dosing-calc";
import { computeLindellRwgStar } from "../stats/column/lindell-rwg-star";
import { computeFinnRAgreement } from "../stats/column/finn-r-agreement";
import { computeOneCleavageMix, computeOneLibraryQc, computeOneScoreQc } from "./one-seq-offtarget-qc-calc";
import { computeSecSafetyDdiGate, computeSecSingleDose, computeSecWindowGate } from "./secnidazole-pk-dosing-calc";
import { computeCohenQCorrDiff } from "../stats/column/cohen-q-corr-diff";
import { computeMengDepCorr } from "../stats/column/meng-dep-corr";
import { computeTtissBalanceQc, computeTtissGuideSpec, computeTtissPoolMix } from "./ttiss-offtarget-qc-calc";
import { computePyrAntagGate, computePyrBaseDose, computePyrHouseholdGate } from "./pyrantel-pk-dosing-calc";
import { computeZouCorrDiffCi } from "../stats/column/zou-corr-diff-ci";
import { computeBrennanPhiDependability } from "../stats/column/brennan-phi-dependability";
import { computeRhampEditQc, computeRhampPcrMix, computeRhampUniformityQc } from "./rhampseq-edit-qc-calc";
import { computeEflHatDose, computeEflHemeNeuroGate, computeEflRenalGate } from "./eflornithine-pk-dosing-calc";
import { computeTschuprowT } from "../stats/column/tschuprow-t-contingency";
import { computeOrwinFailsafeN } from "../stats/column/orwin-failsafe-n";
import { computeEndPlugMix, computeEndResectionQc, computeEndStrandQc } from "./end-seq-dsb-qc-calc";
import { computeFexMealVomitGate, computeFexQtcCsfGate, computeFexTierDose } from "./fexinidazole-pk-dosing-calc";
import { computeFreemanTheta } from "../stats/column/freeman-theta-ordinal";
import { computeRosenthalBesd } from "../stats/column/rosenthal-besd-effect";
import { computeT7e1DigestMix, computeT7e1IndelCalc, computeT7e1WtQc } from "./t7e1-mismatch-qc-calc";
import { computeDecFilariaDose, computeDecLoaloaGate, computeDecOnchoUrineGate } from "./diethylcarbamazine-pk-dosing-calc";
import { computeCohenWChiEffect } from "../stats/column/cohen-w-chi-effect";
import { computeHerfindahlHhi } from "../stats/column/herfindahl-hhi-conc";
import { computeCutTagFripQc, computeCutTagMix, computeCutTagSpikeQc } from "./cut-tag-chromatin-qc-calc";
import { computeNicCestodeDose, computeNicCounselGate, computeNicCysticercosisGate } from "./niclosamide-pk-dosing-calc";
import { computeTheilU } from "../stats/column/theil-u-uncertainty";
import { computeCohenFAnova } from "../stats/column/cohen-f-anova-effect";
import { computeCutRunDigestMix, computeCutRunFragQc, computeCutRunSpikeQc } from "./cut-run-chromatin-qc-calc";
import { computeAlFoodVomitGate, computeAlQtcDdiGate, computeAlWeightBand } from "./artemether-lumefantrine-pk-dosing-calc";
import { computeGoodmanKruskalTau } from "../stats/column/goodman-kruskal-tau-nom";
import { computeRosenbergFailsafeN } from "../stats/column/rosemberg-failsafe-n";
import { computeMicroCContactQc, computeMicroCDinucQc, computeMicroCMix } from "./micro-c-chromatin-qc-calc";
import { computeSsgEcgGate, computeSsgPancreasGate, computeSsgSbvDose } from "./stibogluconate-pk-dosing-calc";
import { computeMinkowskiLp } from "../stats/column/minkowski-lp-dist";
import { computeCohenF2LocalReg } from "../stats/column/cohen-f2-local-reg";
import { computeHiChipArtifactQc, computeHiChipEnrichQc, computeHiChipMix } from "./hi-chip-loop-qc-calc";
import { computeMel10dDose, computeMelEncephGate, computeMelSteroidPlan } from "./melarsoprol-pk-dosing-calc";
import { computeTuckerCongruence } from "../stats/column/tucker-congruence-phi";
import { computeFowlkesMallows } from "../stats/column/fowlkes-mallows-index";
import { computeChiaPetAnchorQc, computeChiaPetMix, computeChiaPetPetQc } from "./chia-pet-loop-qc-calc";
import { computeMaOrganGate, computeMaQtcGate, computeMaSbvDose } from "./meglumine-antimoniate-pk-calc";
import { computeCalinskiHarabasz } from "../stats/column/calinski-harabasz-idx";
import { computeVMeasure } from "../stats/column/v-measure-cluster";
import { computePlacCisQc, computePlacDupQc, computePlacMix } from "./plac-seq-loop-qc-calc";
import { computeCqMalariaDose, computeCqProphylaxis, computeCqSafetyGate } from "./chloroquine-pk-dosing-calc";
import { computeDaviesBouldin } from "../stats/column/davies-bouldin-index";
import { computeFBetaScore } from "../stats/column/f-beta-precision-recall";
import { computeCaptureCDupQc, computeCaptureCOligoMix, computeCaptureCOnTarget } from "./capture-c-target-qc-calc";
import { computeTqG6pdGate, computeTqProphylaxis, computeTqRadicalCure } from "./tafenoquine-pk-dosing-calc";
import { computeSilhouetteCluster } from "../stats/column/silhouette-cluster-score";
import { computeCopheneticCorr } from "../stats/column/cophenetic-corr-tree";
import { computeThreeCBacNorm, computeThreeCDigestQc, computeThreeCLoopFold } from "./three-c-qpcr-loop-qc-calc";
import { computeQnIvSevere, computeQnOralUncomp, computeQnSafetyGate } from "./quinine-pk-dosing-calc";
import { computeDunnCluster } from "../stats/column/dunn-cluster-index";
import { computeClarkEvans } from "../stats/column/clark-evans-nn-index";
import { computeGamLdQc, computeGamNpPlan, computeGamWindowQc } from "./gam-3d-cryosection-qc-calc";
import { computeAqSafetyGate, computeAqSupply, computeAqWhoBand } from "./amodiaquine-pk-dosing-calc";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- JSON boundary; engines validate fields
type Obj = Record<string, any>;
const obj = (v: unknown): Obj => {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("input must be a JSON object");
  return v as Obj;
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- JSON boundary; engines validate fields
const arr = (v: unknown, name: string): any[] => {
  if (!Array.isArray(v)) throw new Error(`input.${name} must be an array`);
  return v;
};

export const WORKBENCH_MCP_EXAMPLES: Record<string, Obj> = {
  "enzyme-kinetics": { points: [0,5,10,20,40].map((substrate) => ({ substrate, velocity: substrate === 0 ? 0 : 120 * substrate / (15 + substrate) })), enzymeConc: 2 },
  "receptor-binding": { mode: "cheng-prusoff", ic50M: 1e-7, ligandConcM: 1e-8, kdM: 1e-8 },
  "growth-kinetics": { points: [{ time: 0, value: 100 }, { time: 24, value: 200 }, { time: 48, value: 400 }] },
  "bioequivalence": { parameterName: "AUC", testValues: [100, 110, 95, 105], referenceValues: [100, 105, 98, 102] },
  "elisa-4pl": { standards: [{ concentration: 0, signals: [0.05] }, { concentration: 1, signals: [0.12] }, { concentration: 10, signals: [0.55] }, { concentration: 100, signals: [1.8] }, { concentration: 500, signals: [2.45] }], unknowns: [{ sample: "A", group: "Ctrl", dilutionFactor: 1, signals: [0.62] }] },
  "dose-response-quick": { points: [{ conc: 0.1, response: 5 }, { conc: 1, response: 20 }, { conc: 10, response: 55 }, { conc: 100, response: 90 }, { conc: 1000, response: 98 }], useLogX: false },
  "protein-assay": { standards: [{ concentration: 0, od: 0.02 }, { concentration: 0.5, od: 0.32 }, { concentration: 1, od: 0.62 }], unknowns: [{ name: "A", od: 0.42, dilutionFactor: 1 }] },
  "buffer-calculator": { presetId: "tris", targetPh: 7.5, concentrationMm: 50, volumeMl: 500 },
  "oligo-pcr": { mode: "oligo", sequence: "ACGTACGTACGTACGTACGT", saltMm: 50 },
  "cell-seeding": { liveCounts: [90, 95], deadCounts: [5, 5], dilutionFactor: 2, stockVolumeMl: 5, targetCellsPerWell: 10000, wellCount: 96, wellVolumeUl: 100 },
  "serial-dilution": { topConcentration: 100, unit: "uM", stockConcentration: 1000, dilutionFactor: 3, steps: 8, replicates: 2, wellVolumeUl: 100 },
  "bio-unit-converter": { mode: "convert", value: 1, from: "uM", to: "nM" },
  "qpcr-ddct": { samples: [{ sample: "C1", group: "Control", targetCts: [25], referenceCts: [18] }, { sample: "T1", group: "Treated", targetCts: [23], referenceCts: [18] }], options: { controlGroup: "Control" } },
  "western-blot": { lanes: [{ lane: "1", group: "Control", targetIntensity: 100, loadingIntensity: 50 }, { lane: "2", group: "Treated", targetIntensity: 200, loadingIntensity: 50 }], options: { controlGroup: "Control" } },
  "plate-layout": { format: 96, excludeEdgeWells: false, assignments: [{ wells: ["A1"], role: "blank" }] },
  "passing-bablok": { x: [1, 2, 3], y: [1.1, 2.1, 3.1] },
  "method-agreement": { reference: [1, 2, 3], candidate: [1.1, 2.1, 3.1] },
  "roc-cutoff": { pairs: [{ score: 5, label: "Case" }, { score: 2, label: "Control" }, { score: 6, label: "Case" }, { score: 3, label: "Control" }], positive: "Case" },
  "diagnostic-accuracy": { tp: 40, fp: 10, fn: 5, tn: 45 },
  "risk-ratios": { exposedEvent: 20, exposedNoEvent: 80, unexposedEvent: 10, unexposedNoEvent: 90 },
  "noninferiority-tost": { design: "one-sample", mode: "equivalence", testValues: [0.1, -0.1, 0.2, 0], marginLow: -1, marginHigh: 1 },
  "power-suite": { kind: "one-way-anova", groupsK: 3, cohensF: 0.25 },
  "survival-power": { hazardRatio: 0.5, alpha: 0.05, power: 0.8, method: "schoenfeld" },
  "effect-sizes": { n1: 20, mean1: 10, sd1: 2, n2: 20, mean2: 12, sd2: 2 },
  "bootstrap-ci": { values: [1, 2, 3, 4], seed: 42 },
  "km-logrank": { groupA: [{ time: 5, event: true }], groupB: [{ time: 8, event: true }] },
  "meta-diagnostics": { studies: [{ label: "A", effect: 0.5, se: 0.2 }, { label: "B", effect: 0.3, se: 0.25 }, { label: "C", effect: 0.7, se: 0.3 }], method: "reml" },
  "volcano-hits": { features: [{ feature: "Gene A", log2Fc: 2, pValue: 0.001 }], method: "bh", alpha: 0.05, fcThreshold: 1 },
  "outlier-suite": { values: [1, 2, 3, 100], method: "grubbs" },
  "plate-qc": { positiveControls: [100, 105], negativeControls: [5, 6] },
  "manuscript-stats": { comparisons: [{ id: "c1", groupA: "A", groupB: "B", pValue: 0.01 }], adjustment: "bh" },
  "paired-proportions": { bothPos: 20, posToNeg: 15, negToPos: 3, bothNeg: 42 },
  "assumption-diagnostics": { groups: [{ name: "A", values: [10.1, 9.8, 10.3, 10.0, 9.9, 10.2, 10.4, 9.7] }, { name: "B", values: [12.2, 11.9, 12.1, 12.4, 12.0, 11.8, 12.3, 12.1] }] },
  "pk-dosing": { route: "iv-bolus", doseMg: 100, vdL: 20, clLPerHr: 2, tauHr: 12, nDoses: 8 },
  "cloning-calculator": { vectorBp: 4000, vectorMassNg: 50, vectorConcNgUl: 50, totalVolumeUl: 20, inserts: [{ name: "GFP", lengthBp: 1000, molarRatio: 3, concNgUl: 25 }] },
  "nonparam-rank": { a: [10, 12, 11, 13, 12, 14], b: [2, 3, 4, 2, 5, 3] },
  "calibration-lod": { standards: [{ conc: 0, response: 1 }, { conc: 10, response: 21 }, { conc: 20, response: 41 }, { conc: 50, response: 101 }, { conc: 100, response: 201 }], options: { weighting: "none", blankSd: 0.4, unknownResponse: 61 } },
  "reliability-suite": { matrix: [[5, 5, 4, 5], [4, 4, 4, 5], [2, 2, 1, 2], [3, 3, 2, 3], [5, 4, 5, 5], [1, 2, 1, 1]] },
  "bench-biophysics": { radiusCm: 8.5, rpm: 10000 },
  "kruskal-dunn": { groups: [{ name: "Control", values: [1, 2, 3, 2, 4] }, { name: "Low", values: [6, 7, 8, 9, 7] }, { name: "High", values: [15, 16, 18, 17, 19] }], options: { adjustment: "holm" } },
  "correlation-suite": { variables: [{ name: "X", values: [1, 2, 3, 4, 5, 6] }, { name: "Y", values: [2, 4, 6, 8, 10, 12] }, { name: "Z", values: [12, 10, 8, 6, 4, 2] }], method: "pearson" },
  "proportion-trend": { successes: 15, trials: 20, nullP: 0.5 },
  "randomization-blinding": { arms: ["Control", "Treated"], strata: ["Female", "Male"], nPerArm: 6, seed: 42 },
  "welch-anova": { groups: [{ name: "Control", values: [10.1, 9.8, 10.2, 10.0, 9.9] }, { name: "Low", values: [12.5, 13.8, 11.2, 14.0, 12.1] }, { name: "High", values: [18.0, 21.5, 16.2, 23.1, 19.4] }], options: { adjustment: "holm" } },
  "bayes-t": { design: "two-sample", groupA: [10.2, 11.1, 10.8, 12.0, 11.5, 10.9, 11.8, 11.2], groupB: [8.1, 8.9, 8.4, 9.2, 8.7, 8.5, 9.0, 8.6] },
  "poisson-rates": { eventsA: 24, exposureA: 100, eventsB: 10, exposureB: 100 },
  "viability-assay": { blankControls: [100, 104, 96, 100], vehicleControls: [1000, 1020, 980, 1000], samples: [{ name: "Drug 1uM", readings: [540, 560, 550] }] },
  "friedman-posthoc": { matrix: [[1, 3, 5], [2, 4, 6], [1, 2, 5], [2, 5, 7], [3, 4, 8], [1, 3, 6]], options: { conditionNames: ["Pre", "Mid", "Post"] } },
  "chisq-table": { table: [[30, 10, 5], [10, 20, 25], [5, 15, 30]] },
  "exp-decay": { points: [0, 1, 2, 4, 6, 10, 16].map((time) => ({ time, value: 10 + 100 * Math.exp(-0.4 * time) })) },
  "microbiology-titer": { plates: [{ dilutionFactor: 1e-4, volumePlatedMl: 0.1, colonies: 185 }, { dilutionFactor: 1e-4, volumePlatedMl: 0.1, colonies: 195 }, { dilutionFactor: 1e-5, volumePlatedMl: 0.1, colonies: 20 }] },
  "logistic-quick": { rows: [{ x: 0, events: 1, trials: 20 }, { x: 1, events: 3, trials: 20 }, { x: 2, events: 10, trials: 20 }, { x: 3, events: 17, trials: 20 }, { x: 4, events: 19, trials: 20 }] },
  "two-way-anova": { cells: [{ factorA: "Control", factorB: "Low", values: [10, 11, 12] }, { factorA: "Control", factorB: "High", values: [12, 13, 14] }, { factorA: "Treated", factorB: "Low", values: [14, 15, 16] }, { factorA: "Treated", factorB: "High", values: [24, 25, 26] }] },
  "reference-intervals": { values: [98, 102, 95, 110, 88, 120, 105, 99, 101, 97, 103, 108, 92, 115, 100, 106, 94, 111, 89, 118, 104, 96, 109, 93, 112, 107, 90, 116, 102, 99] },
  "spectroscopy-optics": { mode: "distance", rNm: 4.9, r0Nm: 4.9 },
  "ancova-suite": { groups: [{ name: "Control", points: [{ x: 1, y: 13 }, { x: 2, y: 13 }, { x: 3, y: 15 }, { x: 4, y: 19 }] }, { name: "Drug A", points: [{ x: 2, y: 21 }, { x: 3, y: 22 }, { x: 4, y: 25 }, { x: 5, y: 27 }] }] },
  "hill-schild-pd": { ic50: 100, ligandConc: 10, kd: 10, unit: "nM" },
  "parametric-survival": { observations: [{ time: 2, event: 1 }, { time: 5, event: 1 }, { time: 8, event: 0 }, { time: 10, event: 1 }, { time: 15, event: 1 }] },
  "chromatography-qc": { tR: 10.0, t0: 1.0, widthMethod: "half-height", width: 0.2, frontWidth05: 0.2, tailWidth05: 0.24, columnLengthMm: 150 },
  "rm-sphericity": { matrix: [[10.2, 14, 18], [12, 16.2, 20], [11, 15, 19.2], [13.8, 18, 22], [13, 16.8, 21], [9, 13, 16.8]], options: { conditionNames: ["Pre", "Mid", "Post"] } },
  "trend-changepoint": { points: [{ x: 1, y: 7 }, { x: 2, y: 9 }, { x: 3, y: 11 }, { x: 4, y: 13 }, { x: 5, y: 15 }, { x: 6, y: 17 }, { x: 7, y: 19 }, { x: 8, y: 21 }] },
  "hotelling-mahalanobis": { groupA: [[5, 1], [6, 2], [4, 2], [5, 3], [6, 1]], groupB: [[1, 1], [2, 2], [0, 2], [1, 3], [2, 1]], options: { featureNames: ["X", "Y"] } },
  "radioisotope-decay": { initialActivity: 10, elapsedHours: 342.432, halfLifeHours: 342.432 },
  "mantel-haenszel": { strata: [{ name: "Site 1", a: 20, b: 10, c: 10, d: 20 }, { name: "Site 2", a: 40, b: 20, c: 10, d: 20 }, { name: "Site 3", a: 16, b: 8, c: 12, d: 24 }] },
  "circular-stats": { angles: [350, 355, 0, 5, 10, 358, 2, 352, 8, 0], options: { unit: "degrees", expectedAngle: 0, compareAngles: [170, 175, 180, 185, 190] } },
  "polynomial-model-select": { points: [0, 1, 2, 3, 4, 5, 6, 7].map((x) => ({ x, y: 2 + 3 * x + 0.5 * x * x })), options: { maxDegree: 3 } },
  "gel-electrophoresis": { ladder: [{ distanceMm: 10, size: 100 }, { distanceMm: 20, size: 50 }, { distanceMm: 30, size: 25 }, { distanceMm: 40, size: 12.5 }], unknowns: [25], unit: "kDa" },
  "tolerance-intervals": { values: [97, 98, 98, 99, 100, 100, 101, 102, 102, 103], options: { coverageP: 0.95, confidence: 0.95, sided: "two-sided" } },
  "icc-repeatability": { matrix: [[9, 2, 5, 8], [6, 1, 3, 2], [8, 4, 6, 8], [7, 1, 2, 6], [10, 5, 6, 9], [6, 2, 4, 7]] },
  "poisson-regression-quick": { rows: [{ x: 0, count: 5, exposure: 1 }, { x: 1, count: 10, exposure: 1 }, { x: 2, count: 20, exposure: 1 }, { x: 3, count: 40, exposure: 1 }, { x: 4, count: 80, exposure: 1 }] },
  "cell-media-osmolarity": { solutes: [{ name: "NaCl", molarityM: 0.14, dissociationI: 2 }, { name: "KCl", molarityM: 0.005, dissociationI: 2 }, { name: "Glucose", molarityM: 0.01, dissociationI: 1 }] },
  "westgard-spc": { values: [99, 101, 100, 99.5, 100.5, 100.2, 99.8], options: { targetMean: 100, targetSd: 2, lsl: 92, usl: 108 } },
  "hardy-weinberg-ld": { nAA: 25, nAB: 50, nBB: 25 },
  "probit-ld50": { rows: [{ dose: 10, dead: 1, total: 20 }, { dose: 31.62, dead: 4, total: 20 }, { dose: 100, dead: 10, total: 20 }, { dose: 316.23, dead: 16, total: 20 }, { dose: 1000, dead: 19, total: 20 }] },
  "biophysics-thermo": { points: [{ tempC: 15, rateK: 0.001 }, { tempC: 25, rateK: 0.002 }, { tempC: 35, rateK: 0.0038 }, { tempC: 45, rateK: 0.007 }] },
  "flow-comp-controls": {"fluorochromes": ["FITC", "PE"], "tubes": [{"fluorochrome": "FITC", "channels": {"FITC": [900, 910, 920, 930, 940, 950, 960, 970, 980, 990, 1000, 1010, 1020, 1030, 1040, 1050, 1060, 1070, 1080, 1090], "PE": [90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109]}}, {"fluorochrome": "PE", "channels": {"FITC": [45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64], "PE": [900, 910, 920, 930, 940, 950, 960, 970, 980, 990, 1000, 1010, 1020, 1030, 1040, 1050, 1060, 1070, 1080, 1090]}}]},
  "weighted-kappa": { matrix: [[15, 1, 0], [2, 20, 1], [0, 1, 10]], weighting: "quadratic" },
  "fdr-qvalue": { rows: [{ feature: "G1", log2Fc: 2.0, pValue: 0.001 }, { feature: "G2", log2Fc: -1.8, pValue: 0.008 }, { feature: "G3", log2Fc: 1.2, pValue: 0.039 }, { feature: "G4", log2Fc: -1.1, pValue: 0.041 }, { feature: "G5", log2Fc: 0.2, pValue: 0.42 }], method: "bh", fdrAlpha: 0.05, fcCutoff: 1.0 },
  "deming-method": { pairs: [{ x: 1, y: 5.1 }, { x: 2, y: 7.0 }, { x: 3, y: 9.2 }, { x: 4, y: 10.9 }, { x: 5, y: 13.1 }, { x: 6, y: 15.0 }] },
  "enzyme-assay-prep": { deltaAbsPerMin: 0.0622, extinctionM: 6220, pathLengthCm: 1, assayVolumeMl: 1, enzymeVolumeMl: 0.05, proteinMgPerMl: 0.5, mwKda: 60 },
  "adc-dar": {
  mabMassMg: 15,
  mabMwKda: 150,
  payloadEquiv: 6,
  payloadStockMm: 10,
  reactionVolMl: 1, mode: "conjugation-reaction" },
  "antimicrobial-mic-fic": { topConcUgMl: 64, steps: 8, finalWellVolUl: 100, replicates: 3, mode: "broth-microdilution" },
  "autocorrelation": { series: [1.0, 1.9, 2.7, 3.4, 3.9, 4.2, 4.3, 4.1, 3.6, 2.9, 2.1, 1.3, 0.7, 0.3, 0.2, 0.5], maxLag: 5 },
  "bayes-ab-beta": { kA: 0, nA: 1, kB: 1, nB: 1, alpha0: 1, beta0: 1 },
  "benford-digit": { values: Array.from({ length: 100 }, (_, i) => 100 * Math.pow(10, i / 100)) },
  "bioassay-potency": {
    standard: [
      { dose: 1, response: 19.5 },
      { dose: 1, response: 20.6 },
      { dose: 3, response: 38.6 },
      { dose: 3, response: 39.8 },
      { dose: 10, response: 59.3 },
      { dose: 10, response: 60.8 },
      { dose: 30, response: 78.4 },
      { dose: 30, response: 79.8 },
    ],
    test: [
      { dose: 1, response: 26.8 },
      { dose: 1, response: 27.4 },
      { dose: 3, response: 45.6 },
      { dose: 3, response: 46.7 },
      { dose: 10, response: 66.5 },
      { dose: 10, response: 67.6 },
      { dose: 30, response: 85.4 },
      { dose: 30, response: 86.7 },
    ],
  },
  "bioprocess-bioreactor": { vcd0: 0.5, vcd1: 4.0, dtHours: 72, mode: "bioreactor-growth" },
  "box-cox": { values: [
  1.1, 1.4, 1.8, 2.2, 2.7, 3.1, 3.8, 4.5, 5.4, 6.8,
  8.2, 10.5, 13.4, 17.9, 24.6, 33.1, 48.2, 71.0, 104.5, 152.3,
], method: "box-cox" },
  "brunner-munzel": { groupX: [1, 2, 2, 3], groupY: [2, 3, 4, 5] },
  "calibration-brier": { rows: [
  { y: 0, p: 0.05 }, { y: 0, p: 0.08 }, { y: 0, p: 0.1 }, { y: 0, p: 0.15 }, { y: 0, p: 0.18 },
  { y: 0, p: 0.22 }, { y: 1, p: 0.25 }, { y: 0, p: 0.3 }, { y: 0, p: 0.35 }, { y: 0, p: 0.42 },
  { y: 1, p: 0.5 }, { y: 1, p: 0.58 }, { y: 1, p: 0.65 }, { y: 0, p: 0.72 }, { y: 1, p: 0.78 },
  { y: 1, p: 0.82 }, { y: 1, p: 0.86 }, { y: 1, p: 0.9 }, { y: 1, p: 0.93 }, { y: 1, p: 0.96 },
], nBins: 5 },
  "canonical-correlation": { matrix: [
  [-1.8, -0.5, -1.6, -1.2],
  [-1.3, 0.4, -1.0, -0.8],
  [-0.9, -0.7, -1.1, -0.9],
  [-0.5, 0.8, -0.2, -0.1],
  [-0.2, -0.4, -0.3, -0.5],
  [0.1, 0.6, 0.3, 0.4],
  [0.5, -0.8, 0.1, 0.0],
  [0.8, 0.3, 0.9, 0.7],
  [1.2, -0.2, 1.0, 1.1],
  [1.6, 0.9, 1.8, 1.5],
  [1.9, -0.5, 1.5, 1.2],
  [0.3, 0.1, 0.4, 0.2],
] },
  "cell-therapy-expansion": {
  totalViableCells: 5e8,
  carPositivePct: 40,
  targetCarCellsPerKg: 2e6,
  patientWeightKg: 70, mode: "car-t-dose-harvest" },
  "centrifugation-rotor": { mode: "rpm-to-rcf", value: 10000, radiusMaxCm: 10, radiusMinCm: 5 },
  "circular-linear": { pairs: [{"angle":0,"y":12},{"angle":30,"y":13.464102},{"angle":60,"y":14},{"angle":90,"y":13.464102},{"angle":120,"y":12},{"angle":150,"y":10},{"angle":180,"y":8},{"angle":210,"y":6.535898},{"angle":240,"y":6},{"angle":270,"y":6.535898},{"angle":300,"y":8},{"angle":330,"y":10}], unit: "deg" },
  "cluster-trial-power": { p1: 0.3, p2: 0.45, clusterSizeM: 25, icc: 0.05, mode: "crt-binary" },
  "cochran-bowker": {
    matrix: [
      [10, 15],
      [3, 12],
    ], mode: "bowker-symmetry" },
  "compositional-clr": {
    matrix: [
      [10, 20, 30, 40],
      [1000, 2000, 3000, 4000],
      [50, 10, 20, 20],
    ],
  },
  "correlation-compare": { r12: 0.8, r13: 0.5, r23: 0.6, n: 60, mode: "compare-dependent-correlations" },
  "cosinor-rhythm": { points: [0, 3, 6, 9, 12, 15, 18, 21].map((time) => ({ time, value: 10 + 5 * Math.cos((2 * Math.PI * (time - 6)) / 24) })), period: 24 },
  "count-overdispersion": { counts: [1, 2, 2, 3, 3, 3, 4, 4, 5, 3, 2, 4, 3, 2, 4] },
  "cox-ph-schoenfeld": { rows: [
  { time: 2, event: 1, x: 1 }, { time: 4, event: 1, x: 1 },
  { time: 5, event: 1, x: 0 }, { time: 6, event: 1, x: 1 },
  { time: 8, event: 1, x: 1 }, { time: 10, event: 0, x: 1 },
  { time: 12, event: 1, x: 0 }, { time: 15, event: 1, x: 0 },
  { time: 18, event: 1, x: 1 }, { time: 22, event: 1, x: 0 },
  { time: 26, event: 0, x: 0 }, { time: 30, event: 1, x: 0 },
] },
  "crispr-editing": { targetClonePct: 10, confidencePct: 95, mode: "clonal-screening" },
  "crossover-bioequivalence": { rows: [
  { sequence: "RT", p1: 102.4, p2: 105.1 },
  { sequence: "RT", p1: 95.8, p2: 92.3 },
  { sequence: "RT", p1: 118.2, p2: 121.0 },
  { sequence: "RT", p1: 88.5, p2: 90.2 },
  { sequence: "TR", p1: 104.0, p2: 101.8 },
  { sequence: "TR", p1: 93.2, p2: 95.6 },
  { sequence: "TR", p1: 120.5, p2: 118.1 },
  { sequence: "TR", p1: 89.7, p2: 88.0 },
] },
  "cryo-lyo-formulation": {
  cellSuspensionMl: 10,
  targetFinalDmsoPct: 10,
  stockDmsoPct: 100, mode: "cryo-freeze-mix" },
  "ddpcr-poisson": { targetCopiesUl: 300, refCopiesUl: 200, refPloidy: 2, mode: "ddpcr-cnv" },
  "decision-curve": { rows: [
    ...Array.from({ length: 6 }, () => ({ y: 0, p: 0.05 })),
    ...Array.from({ length: 4 }, () => ({ y: 1, p: 0.95 })),
  ], focusThreshold: 0.2 },
  "delong-roc-compare": { rows: [
  { label: 0, scoreA: 0.12, scoreB: 0.62 }, { label: 0, scoreA: 0.18, scoreB: 0.35 },
  { label: 0, scoreA: 0.25, scoreB: 0.71 }, { label: 0, scoreA: 0.21, scoreB: 0.44 },
  { label: 0, scoreA: 0.30, scoreB: 0.58 }, { label: 0, scoreA: 0.15, scoreB: 0.29 },
  { label: 0, scoreA: 0.28, scoreB: 0.66 }, { label: 0, scoreA: 0.22, scoreB: 0.41 },
  { label: 1, scoreA: 0.82, scoreB: 0.55 }, { label: 1, scoreA: 0.76, scoreB: 0.42 },
  { label: 1, scoreA: 0.91, scoreB: 0.63 }, { label: 1, scoreA: 0.85, scoreB: 0.38 },
  { label: 1, scoreA: 0.79, scoreB: 0.51 }, { label: 1, scoreA: 0.88, scoreB: 0.47 },
  { label: 1, scoreA: 0.93, scoreB: 0.69 }, { label: 1, scoreA: 0.74, scoreB: 0.45 },
] },
  "distribution-distance": { sampleA: [1, 2, 3, 4, 5, 6], sampleB: [1, 2, 3, 4, 5, 6] },
  "dls-zeta": { zAvgNm: 100, peakSdNm: 25, mode: "dls-pdi" },
  "doe-factorial": { runs: [
    { levels: [-1, -1], response: 20 - 5 - 2 - 1 },
    { levels: [1, -1], response: 20 + 5 - 2 + 1 },
    { levels: [-1, 1], response: 20 - 5 + 2 + 1 },
    { levels: [1, 1], response: 20 + 5 + 2 - 1 },
    { levels: [0, 0], response: 20 },
  ] },
  "elastic-net": { X: [[1,0.2],[2,1.1],[3,0.4],[4,2.0],[5,1.3],[6,2.6],[7,1.9],[8,3.2]], y: [3.1,5.2,7.0,9.3,11.1,13.4,15.0,17.3], lambda: 0.1, alpha: 0.5 },
  "electrophysiology-patch": {
    diameterUm: 2.0,
    rmSpecificOhmCm2: 20000,
    riSpecificOhmCm: 150,
    distanceUm: 200, mode: "cable-theory" },
  "exact-ci": { events: 0, exposure: 1, multiplier: 1, alpha: 0.05, mode: "poisson-exact-ci" },
  "extreme-value-gpd": { values: [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
  11.5, 13.0, 14.8, 17.5, 21.0, 26.5, 35.0, 49.0, 74.0, 125.0,
], threshold: 10, period: 100 },
  "fed-batch-bioreactor": {
  x0GL: 2,
  v0L: 10,
  muPerHr: 0.05,
  yieldGPerG: 0.5,
  feedConcGL: 200,
  durationHr: 20, mode: "exponential-feed" },
  "gee-exchangeable": { rows: [
  { cluster: "C1", x: 0, y: 12.1 }, { cluster: "C1", x: 1, y: 14.0 }, { cluster: "C1", x: 2, y: 16.2 },
  { cluster: "C2", x: 0, y: 8.2 }, { cluster: "C2", x: 1, y: 10.1 }, { cluster: "C2", x: 2, y: 11.9 },
  { cluster: "C3", x: 0, y: 10.0 }, { cluster: "C3", x: 1, y: 12.2 }, { cluster: "C3", x: 2, y: 14.1 },
  { cluster: "C4", x: 0, y: 14.1 }, { cluster: "C4", x: 1, y: 16.0 }, { cluster: "C4", x: 2, y: 17.9 },
  { cluster: "C5", x: 0, y: 6.1 }, { cluster: "C5", x: 1, y: 8.0 }, { cluster: "C5", x: 2, y: 10.2 },
  { cluster: "C6", x: 0, y: 11.2 }, { cluster: "C6", x: 1, y: 13.0 }, { cluster: "C6", x: 2, y: 15.1 },
] },
  "granger-causality": { x: [0.5,-0.3,0.8,0.1,-0.6,0.9,0.2,-0.4,0.7,0.0,-0.8,0.6,0.3,-0.2,0.9,0.4], y: [0.1,0.4,-0.2,0.7,0.3,-0.5,0.8,0.4,-0.3,0.6,0.2,-0.7,0.5,0.4,-0.1,0.8], lag: 1 },
  "group-sequential": { fractions: [0.5, 1.0], alpha: 0.05, spending: "obf" },
  "harrell-c-index": { rows: [
  { time: 1, event: 1, risk: 5 },
  { time: 2, event: 1, risk: 4 },
  { time: 3, event: 1, risk: 3 },
  { time: 4, event: 1, risk: 2 },
  { time: 5, event: 1, risk: 1 },
] },
  "hemocytometer-culture": {
    totalLiveCells: 1e7,
    cellsPerVial: 2e6,
    volumePerVialMl: 1.0,
    dmsoPct: 10, mode: "cryo-vials" },
  "hplc-method-transfer": {
  lengthMm: 150,
  diameterMm: 4.6,
  porosity: 0.68,
  flowMlMin: 1.0,
  dwellVolMl: 1.2, mode: "dwell-delay" },
  "immunology-elisa-titer": {
  preTiters: [20, 40, 20, 80],
  postTiters: [80, 160, 40, 320],
  seroconvFold: 4, mode: "gmt-cohort" },
  "isotonic-pava": { points: [
    { x: 1, y: 1 },
    { x: 2, y: 4 },
    { x: 3, y: 2 },
    { x: 4, y: 5 },
  ], direction: "increasing", nPerm: 500 },
  "krippendorff-alpha": { matrix: [
  ["1", "1", "1"],
  ["2", "2", null],
  ["3", "3", "3"],
  ["1", "2", null],
  ["2", "3", "2"],
  ["1", null, "1"],
], metric: "nominal", nBoot: 500 },
  "landmark-hazard": { obs: [
    { time: 2, event: 1 },
    { time: 4, event: 0 },
    { time: 6, event: 1 },
    { time: 8, event: 1 },
    { time: 10, event: 0 },
    { time: 12, event: 1 },
  ], landmarkT1: 4, targetT2: 12 },
  "linear-discriminant": { rows: [
  { label: "Ctrl", features: [1.2, 2.1] },
  { label: "Ctrl", features: [1.8, 1.9] },
  { label: "Ctrl", features: [2.0, 2.4] },
  { label: "Ctrl", features: [1.5, 2.8] },
  { label: "Ctrl", features: [2.3, 2.0] },
  { label: "Ctrl", features: [1.7, 2.3] },
  { label: "Treat", features: [4.8, 5.2] },
  { label: "Treat", features: [5.2, 4.9] },
  { label: "Treat", features: [4.5, 5.6] },
  { label: "Treat", features: [5.4, 5.1] },
  { label: "Treat", features: [4.9, 4.7] },
  { label: "Treat", features: [5.1, 5.5] },
], featureNames: ["A", "B"] },
  "lipid-nanoparticle": {
  ionizableNmol: 1800,
  molPctIonizable: 50,
  molPctHelper: 10,
  molPctChol: 38.5,
  molPctPeg: 1.5,
  stockConcMm: 10, mode: "four-lipid-mix" },
  "mass-spec-isotopes": { neutralMass: 180.0634, mode: "esi-adducts" },
  "mass-spec-peptide": { mzHigh: 1001.0073, mzLow: 910.0982, mode: "charge-deconvolution" },
  "mediation-analysis": { rows: Array.from({ length: 24 }, (_, i) => ({ x: i + 1, m: 0.6 * (i + 1) + ((i % 5) - 2), y: 2 + 0.4 * (i + 1) + 0.8 * (0.6 * (i + 1) + ((i % 5) - 2)) + ((i % 3) - 1) })), nBoot: 200, seed: 42 },
  "meta-regression": { studies: [
    { yi: 0.15, sei: 0.12, xi: 1 },
    { yi: 0.32, sei: 0.1, xi: 2 },
    { yi: 0.48, sei: 0.11, xi: 3 },
    { yi: 0.72, sei: 0.12, xi: 4 },
    { yi: 0.88, sei: 0.1, xi: 5 },
    { yi: 1.12, sei: 0.13, xi: 6 },
    { yi: 1.3, sei: 0.11, xi: 7 },
    { yi: 1.54, sei: 0.12, xi: 8 },
  ] },
  "microfluidics-rheology": {
  widthUm: 1000,
  heightUm: 100,
  flowRateUlMin: 60,
  viscosityCp: 1, mode: "channel-shear" },
  "microscopy-imaging": {
    cameraPixelUm: 6.5,
    objectiveMag: 60,
    tubeLensFactor: 1.0,
    sensorWidthPx: 2048,
    sensorHeightPx: 2048,
    targetNyquistNm: 93, mode: "camera-sampling" },
  "negative-binomial": { counts: [0, 0, 1, 2, 1, 0, 3, 18, 25, 4, 0, 2, 12, 31, 1, 0, 7, 15, 2, 0] },
  "net-reclassification": { rows: [
    ...Array.from({ length: 6 }, (_, i) => ({ y: 0, pOld: 0.1 + i * 0.05, pNew: 0.1 + i * 0.05 })),
    ...Array.from({ length: 6 }, (_, i) => ({ y: 1, pOld: 0.4 + i * 0.08, pNew: 0.4 + i * 0.08 })),
  ], cutoff: 0.3 },
  "ngs-sequencing": {
    concNgPerUl: 13.2,
    fragmentBp: 400,
    targetNm: 4,
    targetVolUl: 25, mode: "library-molarity" },
  "ordered-trend": { groups: [
    { name: "Low", values: [1, 2, 3] },
    { name: "Mid", values: [4, 5, 6] },
    { name: "High", values: [7, 8, 9] },
  ], mode: "jonckheere-terpstra" },
  "organoid-spheroid": {
  treatedV0: 100,
  treatedVf: 200,
  controlV0: 100,
  controlVf: 300,
  days: 7, mode: "growth-tgi" },
  "path-analysis": { matrix: [[-0.99,-1.37,-0.99,-1.16],[-0.5,-1.06,-0.92,-1.12],[1.5,1.89,2.01,1.83],[0.57,0.96,0.9,0.48],[-1.44,-0.52,0.18,0.24],[0.2,-0.29,-0.16,-0.29],[1.77,1.87,1.01,1.34],[-0.13,-0.72,-1.25,-0.99],[1.32,1.54,1.48,1.29],[0.34,0.55,0.74,0.81],[1.96,1.5,0.64,0.56],[-0.21,-0.69,-0.18,-0.1],[1.22,0.82,0.26,0.21],[-1.92,-1.85,-1.71,-1.35],[1.82,1.03,1.34,1.41],[-0.65,-0.78,-1.14,-0.63]], mode: "serial" },
  "permanova-distance": { samples: [
    { group: "Ctrl", values: [10, 2, 1] }, { group: "Ctrl", values: [12, 3, 1] },
    { group: "Ctrl", values: [11, 2, 2] }, { group: "Ctrl", values: [9, 3, 1] },
    { group: "Treat", values: [2, 10, 12] }, { group: "Treat", values: [1, 12, 11] },
    { group: "Treat", values: [2, 11, 13] }, { group: "Treat", values: [1, 9, 10] },
  ], metric: "bray-curtis", nPerm: 499 },
  "permutation-test": {
    mode: "two-sample",
    statistic: "mean",
    groupA: [1, 2, 3, 4],
    groupB: [10, 11, 12, 13],
  },
  "pharmacokinetics-allometry": { speciesPoints: [
    { name: "mouse", weightKg: 0.02, value: 10 * Math.pow(0.02, 0.75) },
    { name: "rat", weightKg: 0.25, value: 10 * Math.pow(0.25, 0.75) },
    { name: "dog", weightKg: 10, value: 10 * Math.pow(10, 0.75) },
  ], humanWeightKg: 70, mode: "allometric-scaling" },
  "pk-two-compartment": { dose: 100, points: [0.25, 0.5, 1, 2, 4, 8, 12, 24].map((time) => ({
    time,
    conc: 80 * Math.exp(-time) + 20 * Math.exp(-0.1 * time),
  })) },
  "pls-regression": { xMatrix: [
    [1, 2.1, 3.4], [2, 4.0, 1.2], [3, 5.9, 4.8], [4, 8.2, 2.1],
    [5, 9.8, 0.9], [6, 12.1, 4.1], [7, 14.0, 1.7], [8, 15.9, 3.9],
  ], y: [10.2, 20.1, 29.8, 40.3, 49.9, 60.2, 69.7, 80.1], varNames: ["X1", "X2", "Noise"], nComp: 1 },
  "propensity-iptw": { rows: [
  { treat: 0, outcome: 7.1, covariates: [-1.6] },
  { treat: 0, outcome: 8.2, covariates: [-1.2] },
  { treat: 0, outcome: 8.8, covariates: [-0.9] },
  { treat: 0, outcome: 9.4, covariates: [-0.7] },
  { treat: 0, outcome: 10.1, covariates: [-0.4] },
  { treat: 0, outcome: 10.9, covariates: [-0.1] },
  { treat: 0, outcome: 11.4, covariates: [0.2] },
  { treat: 0, outcome: 12.1, covariates: [0.5] },
  { treat: 0, outcome: 12.8, covariates: [0.9] },
  { treat: 1, outcome: 10.4, covariates: [-0.8] },
  { treat: 1, outcome: 11.1, covariates: [-0.4] },
  { treat: 1, outcome: 11.9, covariates: [-0.1] },
  { treat: 1, outcome: 12.6, covariates: [0.2] },
  { treat: 1, outcome: 13.3, covariates: [0.5] },
  { treat: 1, outcome: 13.9, covariates: [0.8] },
  { treat: 1, outcome: 14.7, covariates: [1.1] },
  { treat: 1, outcome: 15.3, covariates: [1.4] },
  { treat: 1, outcome: 15.8, covariates: [1.7] },
], covNames: ["age_z"] },
  "protein-stability-arrhenius": {
  eaKjMol: 80,
  tRefC: 5,
  tAccC: 25,
  accTimeDays: 90,
  kRefPerDay: 0.0002, mode: "arrhenius-stability" },
  "protein-tff-a280": { v0Ml: 50, diavolumes: 5, sievingCoeff: 1, targetClearancePct: 99, mode: "diafiltration" },
  "quantile-regression": { points: [1,2,3,4,5,6,7,8,9,10].map((x) => ({ x, y: 2 * x + (x % 3) })), tau: 0.5, nBoot: 200, seed: 11 },
  "radioligand-binding": { ic50Nm: 30, radioligandNm: 2, kdNm: 1, mode: "cheng-prusoff" },
  "ridge-collinearity": { y: [3,5,7,9,11,13,15,17], x: [[1,1.1],[2,1.9],[3,3.2],[4,3.8],[5,5.1],[6,5.9],[7,7.2],[8,7.8]] },
  "rmst-suite": { armA: [
    { time: 5, event: 1 },
    ...Array.from({ length: 9 }, () => ({ time: 10, event: 0 })),
  ], armB: [
    { time: 5, event: 1 },
    ...Array.from({ length: 9 }, () => ({ time: 10, event: 0 })),
  ], tau: 10 },
  "rsm-quadratic": { runs: [{x1:-1,x2:-1,y:10},{x1:1,x2:-1,y:12},{x1:-1,x2:1,y:14},{x1:1,x2:1,y:16},{x1:0,x2:0,y:13},{x1:0,x2:0,y:13.2},{x1:-1.4,x2:0,y:11},{x1:1.4,x2:0,y:15},{x1:0,x2:-1.4,y:12},{x1:0,x2:1.4,y:14}] },
  "seasonal-trend": { values: [10,12,14,11,11,13,15,12,12,14,16,13], period: 4, mode: "additive" },
  "segmented-regression": { points: [1,2,3,4,5,6,7,8,9,10].map((x) => ({ x, y: x <= 5 ? x : 5 + 3 * (x - 5) })) },
  "single-cell-depth": {
  targetRecoveredCells: 10_000,
  captureEfficiencyPct: 65,
  doubletRatePer1kPct: 0.8, mode: "capture-doublets" },
  "spectral-flow-panel": {
  samples: 10,
  volumePerTestUl: 100,
  abVolPerTestUl: 5,
  overagePct: 10, mode: "antibody-master-mix" },
  "spr-kinetic-binding": { konPerMSec: 1e6, koffPerSec: 0.001, concNm: 10, mode: "association-kinetics" },
  "tmdd-receptor-occupancy": { totalDrugNm: 10, totalTargetNm: 5, kdNm: 1, mode: "receptor-occupancy" },
  "tobit-regression": { xs: [1,2,3,4,5,6,7,8], ys: [0,0,1,2,3,4,5,6], threshold: 0.5 },
  "variance-homogeneity": { groupsInput: [
    { name: "A", values: [1, 2, 3, 4, 5, 6] },
    { name: "B", values: [11, 12, 13, 14, 15, 16] },
  ] },
  "viral-vector-titer": {
  copiesPerReaction: 1e6,
  templateVolUl: 5,
  dilutionFactor: 1000,
  genomeType: "ssAAV", mode: "aav-qpcr-titer" },
  "weibull-aft": { rows: [
  15, 21, 25, 28, 31, 34, 36, 39, 42, 45, 49, 53,
].map((t) => ({ time: t, event: 1 })) },
  "wls-heteroscedasticity": { pairs: [
    { x: 1, y: 10.2 },
    { x: 5, y: 51.0 },
    { x: 10, y: 98.5 },
    { x: 50, y: 512.0 },
    { x: 100, y: 965.0 },
    { x: 500, y: 5210.0 },
    { x: 1000, y: 10450.0 },
  ], weighting: "ols" },
  "zero-inflated-poisson": { counts: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 3, 4, 3, 5, 4, 2, 3, 6, 4, 3, 5, 4, 3] },
  "ordinal-logistic": { xs: [0,0,0,0.5,0.5,0.5,1,1,1,1.5,1.5,1.5,2,2,2,2.5,2.5,2.5,3,3,3,3.5,3.5,3.5,4,4,4,4.5,4.5,4.5,5,5,5,5.5,5.5,5.5], ys: [0,0,0,0,0,1,0,0,1,0,1,1,0,1,1,1,1,1,1,1,1,1,1,2,1,1,2,1,2,2,1,2,2,2,2,2] },
  "beta-regression": { xs: [-2,-1.5,-1,-0.5,0,0.5,1,1.5,2,2.5], ys: [0.08,0.12,0.21,0.3,0.42,0.56,0.68,0.78,0.86,0.91] },
  "kalman-filter": { observations: [0.2,1.1,1.8,2.6,2.9,2.4,1.6,0.7,-0.3,-1.2,-1.9,-2.4], processVariance: 0.25, observationVariance: 1.0 },
  "markov-chain": { matrix: [[0.7,0.2,0.1],[0.3,0.4,0.3],[0.2,0.3,0.5]], steps: 30 },
  "moran-spatial": { xs: [0,1,2,3,0,1,2,3,0,1,2,3,0,1,2,3], ys: [0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3], values: [1,1,9,9,1,1,9,9,1,1,9,9,1,1,9,9], power: 1 },
  "firth-logistic": { xs: [1,1.5,2,2.5,3,3.5,4,4.5,5,5.5], ys: [0,0,0,0,0,1,1,1,1,1] },
  "qnmr-purity": { ix: 2.0, istd: 2.0, nX: 1, nStd: 2, mwX: 250, mwStd: 100, massXMg: 10, massStdMg: 2, purityStdPct: 99, mode: "purity" },
  "cd-ellipticity": { thetaMdeg: -22, mwDa: 11000, nResidues: 100, concMgMl: 0.1, pathCm: 0.1, mode: "mre" },
  "hts-zprime-ssmd": { pos: [102,98,100,101,99], neg: [11,9,10,12,8], mode: "zprime" },
  "protein-purification": { text: "Crude lysate, 100, 10.0, 20.0\nAffinity, 10, 4.0, 120.0\nSEC polish, 5, 2.0, 200.0", mode: "table" },
  "gibson-assembly": { vectorBp: 5000, vectorNg: 100, insertBps: [1200,800], molarRatio: 2, mode: "gibson" },
  "itc-thermodynamics": { kdNm: 100, deltaHKjMol: -45, tempC: 25, mode: "thermo" },
  "mantel-matrix": { matrixA: [[0,1,4,5,9],[1,0,3,4,8],[4,3,0,1,5],[5,4,1,0,4],[9,8,5,4,0]], matrixB: [[0,2,5,6,10],[2,0,4,5,9],[5,4,0,2,6],[6,5,2,0,5],[10,9,6,5,0]], method: "pearson", permutations: 999, seed: 42 },
  "empirical-bayes": { estimates: [0.2,0.55,-0.1,0.9,0.35,0.05,0.6,0.3], ses: [0.1,0.15,0.12,0.3,0.08,0.2,0.25,0.1] },
  "transfection-ddct": { finalNm: 25, volumeMlPerWell: 0.5, stockUm: 20, wells: 24, overagePct: 10, mode: "sirna" },
  "buffer-ionic-strength": { ions: [{ name: "Na+", concMm: 150, charge: 1 }, { name: "Cl-", concMm: 150, charge: -1 }], tempC: 25, mode: "ionic" },
  "weighted-kappa-gwet": { table: [[45,5,0],[6,30,4],[0,5,25]] },
  "cusum-ewma-spc": { values: [10.1,9.9,10.2,10.0,9.8,10.1,10.3,10.6,10.8,11.0,11.2,11.1,11.3,11.5], target: 10, sigma: 0.3 },
  "hurdle-poisson": { counts: [0,0,0,0,0,0,1,2,1,3,2,4,1,2,5,3,2,1,6,3] },
  "deming-passing-bablok": { xs: [1,2,3,4,5,6,7,8,9,10], ys: [1.2,2.1,3.4,4.2,5.6,6.4,7.7,8.5,9.8,10.6] },
  "flow-staining-spillover": { posMedian: 5000, negMedian: 200, negRsd: 80, mode: "staining" },
  "western-densitometry": { lanes: [{ name: "Ctrl 1", target: 1200, loading: 1000, control: true }, { name: "Treat A", target: 2400, loading: 1050 }], background: 100 },
  "primer-tm-gc": { sequence: "ATGGCTAGCTAGCTACGATCG", naMm: 50, mgMm: 1.5, primerNm: 250 },
  "michaelis-menten-ki": { vmax: 100, km: 50, substrate: 50, mode: "mm" },
  "bland-altman-proportional": { xs: [10,12,8,15,20,6,18,11,14,9], ys: [10.4,12.9,8.2,16.1,21.8,6.1,19.4,11.6,15.0,9.3] },
  "youden-threshold": { positive: [8.1,7.4,9.2,6.8,8.8,7.9,9.5,6.5,8.3,7.1], negative: [4.2,5.1,3.8,5.6,4.9,6.1,3.5,5.3,4.6,5.9] },
  "zero-inflated-nb": { counts: [0,0,0,0,0,0,0,0,1,2,1,3,0,5,2,8,1,4,12,3,0,2,6,1,9,2] },
  "ridge-trace-vif": { predictors: [[1,1.1,5],[2,1.9,3],[3,3.2,8],[4,3.8,2],[5,5.1,9],[6,5.9,4],[7,7.2,7],[8,7.8,1],[9,9.1,6],[10,9.9,10]], y: [3.1,4.0,6.2,6.9,9.3,10.1,12.4,13.0,15.2,16.1] },
  "elisa-4pl-backcalc": { bottom: 0.05, top: 2.5, ec50: 100, hill: 1.1, signals: [0.4,0.9,1.6], dilutionFactor: 10, mode: "backcalc" },
  "viability-ic50": { points: [{dose:0.1,response:99},{dose:0.1,response:97},{dose:1,response:92},{dose:1,response:90},{dose:10,response:68},{dose:10,response:71},{dose:100,response:35},{dose:100,response:38},{dose:1000,response:12},{dose:1000,response:10},{dose:10000,response:4},{dose:10000,response:5}] },
  "plasmid-copy-ligation": { ng: 100, lengthBp: 5000, volumeUl: 10, mode: "copy" },
  "qpcr-efficiency": { standards: [{log10Qty:6,ct:15.1},{log10Qty:5,ct:18.4},{log10Qty:4,ct:21.8},{log10Qty:3,ct:25.1},{log10Qty:2,ct:28.5},{log10Qty:1,ct:31.8}], mode: "standards" },
  "multinomial-logit": { xs: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5], ys: [0, 0, 1, 0, 1, 1, 2, 1, 2, 2, 1, 2] },
  "bivariate-copula": { xs: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], ys: [1.1, 2.0, 3.2, 3.9, 5.1, 6.0, 7.1, 8.9, 8.2, 10.1] },
  "maldi-ms-adduct": { mode: "ladder", neutralMassDa: 1000, polarity: "positive" },
  "freeze-thaw-osmotic": { mode: "cpa", agent: "dmso", concPct: 10, baseOsmMosmKg: 300 },
  "hidden-markov-viterbi": { observations: [0.1, -0.2, 0.3, 0.0, 5.1, 4.9, 5.2, 4.8, 0.2, -0.1], mu0: 0, sd0: 0.5, mu1: 5, sd1: 0.5, p00: 0.9, p11: 0.9 },
  "stratified-logrank": { rows: [
    { time: 4, event: 1, group: 0, stratum: "A" },
    { time: 7, event: 1, group: 0, stratum: "A" },
    { time: 9, event: 0, group: 0, stratum: "A" },
    { time: 10, event: 1, group: 1, stratum: "A" },
    { time: 12, event: 1, group: 1, stratum: "A" },
    { time: 15, event: 0, group: 1, stratum: "A" },
    { time: 3, event: 1, group: 0, stratum: "B" },
    { time: 5, event: 1, group: 0, stratum: "B" },
    { time: 8, event: 0, group: 0, stratum: "B" },
    { time: 9, event: 1, group: 1, stratum: "B" },
    { time: 11, event: 0, group: 1, stratum: "B" },
    { time: 14, event: 1, group: 1, stratum: "B" },
  ] },
  "enzyme-turnover-kcat": { mode: "kcat", vmaxUmPerMin: 12, enzymeNm: 50, kmUm: 25 },
  "spectro-beer-mix": { mode: "mix", a1: 0.85, a2: 0.62, eA1: 0.04, eB1: 0.01, eA2: 0.015, eB2: 0.035, pathCm: 1 },
  "log-logistic-aft": { rows: [
    { time: 4.2, event: 1, x: 0 }, { time: 5.1, event: 1, x: 0 },
    { time: 6.0, event: 1, x: 0 }, { time: 7.3, event: 1, x: 0 },
    { time: 8.4, event: 0, x: 0 }, { time: 9.8, event: 1, x: 1 },
    { time: 12.4, event: 1, x: 1 }, { time: 15.1, event: 1, x: 1 },
    { time: 18.0, event: 0, x: 1 },
  ] },
  "competing-risks-cif": { horizon: 15, rows: [
    { time: 3, status: 1, group: 0 }, { time: 5, status: 1, group: 0 },
    { time: 7, status: 2, group: 0 }, { time: 10, status: 0, group: 0 },
    { time: 12, status: 1, group: 0 }, { time: 4, status: 2, group: 1 },
    { time: 6, status: 2, group: 1 }, { time: 9, status: 1, group: 1 },
    { time: 13, status: 0, group: 1 }, { time: 15, status: 1, group: 1 },
  ] },
  "sec-mw-calibration": { mode: "calibrate", voidVolMl: 8, totalVolMl: 24, unknownVeMl: 13, standards: [
    { veMl: 9.5, mwKda: 669 }, { veMl: 11, mwKda: 440 },
    { veMl: 13, mwKda: 158 }, { veMl: 15, mwKda: 44 },
  ] },
  "membrane-dialysis": { mode: "batch", sampleVolMl: 10, bathVolMl: 90, initialConcMm: 500, exchanges: 3, targetConcMm: 1 },
  "bliss-loewe-synergy": { rows: [
    { doseA: 1, doseB: 1, effA: 0.2, effB: 0.25, effAB: 0.58 },
    { doseA: 1, doseB: 5, effA: 0.2, effB: 0.45, effAB: 0.74 },
    { doseA: 5, doseB: 1, effA: 0.4, effB: 0.25, effAB: 0.72 },
    { doseA: 5, doseB: 5, effA: 0.4, effB: 0.45, effAB: 0.88 },
  ] },
  "poisson-changepoint": { values: [3, 2, 4, 3, 2, 3, 14, 16, 15, 13, 17, 15], model: "poisson", minSegLen: 3 },
  "nanoparticle-encapsulation": { mode: "ee-dl", totalDrugMg: 10, freeDrugMg: 1.5, carrierMg: 76.5 },
  "fluorescence-anisotropy": { mode: "anisotropy", iParallel: 1500, iPerp: 1000, gFactor: 1, rFree: 0.04, rBound: 0.2 },
  "clsi-ep05-precision": { rows: [
    { day: "D1", value: 100.2 }, { day: "D1", value: 101.1 },
    { day: "D2", value: 102.4 }, { day: "D2", value: 101.9 },
    { day: "D3", value: 98.7 }, { day: "D3", value: 99.5 },
  ] },
  "funnel-egger-bias": { studies: [
    { study: "S1", effect: 0.12, se: 0.08 }, { study: "S2", effect: 0.15, se: 0.10 },
    { study: "S3", effect: 0.22, se: 0.14 }, { study: "S4", effect: 0.35, se: 0.20 },
    { study: "S5", effect: 0.58, se: 0.28 },
  ] },
  "lcms-matrix-recovery": { mode: "matrix-recovery", neatArea: 10000, postSpikeArea: 8500, preSpikeArea: 6800 },
  "chromatography-gradient": { mode: "scale", len1Mm: 150, id1Mm: 4.6, dp1Um: 5, flow1MlMin: 1, gradTime1Min: 20, injVol1Ul: 20, len2Mm: 50, id2Mm: 2.1, dp2Um: 1.7 },
  "clsi-ep06-linearity": { adlPct: 10, rows: [
    { x: 10, y: 10.2 }, { x: 20, y: 19.8 }, { x: 40, y: 40.3 },
    { x: 60, y: 59.7 }, { x: 80, y: 80.5 }, { x: 100, y: 99.6 },
  ] },
  "p-curve-evidential": { pValues: [0.001, 0.002, 0.004, 0.007, 0.009, 0.015, 0.021, 0.038] },
  "thermal-shift-dsf": { mode: "delta-tm", apoTmC: 55, ligandTmC: 60.5, ligandConcUm: 10 },
  "auc-sedimentation": { mode: "s20w", sObsS: 6.2, bufferDensityGMl: 1.005, bufferViscCp: 1.02, vbarMlG: 0.73 },
  "mantel-cox-trend": { rows: [
    { time: 20, event: 1, score: 0 }, { time: 24, event: 1, score: 0 }, { time: 28, event: 0, score: 0 },
    { time: 10, event: 1, score: 1 }, { time: 14, event: 1, score: 1 }, { time: 18, event: 1, score: 1 },
    { time: 3, event: 1, score: 2 }, { time: 5, event: 1, score: 2 }, { time: 7, event: 1, score: 2 },
  ] },
  "nonparam-equivalence-tost": { groupA: [10, 10.1, 9.9, 10.2, 10, 9.8], groupB: [10.1, 10, 10.2, 9.9, 10.1, 10], margin: 0.5 },
  "cyclic-voltammetry": { mode: "randles-sevcik", peakCurrentUa: 15, electronsN: 1, areaCm2: 0.0707, concMm: 1, scanRateVs: 0.1 },
  "osmotic-pump-dosing": { mode: "fill-conc", targetDoseMgKgDay: 10, bodyMassG: 25, pumpRateUlHr: 0.25, reservoirUl: 100, nPumps: 10 },
  "clsi-ep17-lob-lod": {
    blankValues: [0.10, 0.12, 0.08, 0.11, 0.09, 0.13, 0.10, 0.11, 0.09, 0.12],
    lowSamples: [
      { sample: "L1", value: 0.32 }, { sample: "L1", value: 0.35 }, { sample: "L1", value: 0.31 },
      { sample: "L2", value: 0.45 }, { sample: "L2", value: 0.48 }, { sample: "L2", value: 0.44 },
    ],
  },
  "grim-sprite-audit": { mean: 3.45, sd: 1.2, n: 20, decimals: 2, items: 1 },
  "silac-tmt-proteomics": { mode: "silac", heavyIntensity: 960, lightIntensity: 40 },
  "in-vitro-clint-ivive": { mode: "clint", halfLifeMin: 20, proteinMgMl: 0.5, fuInc: 0.8 },
  "shewhart-p-u-chart": {
    chartType: "p",
    rows: [
      { label: "S1", count: 4, sampleSize: 100 },
      { label: "S2", count: 6, sampleSize: 120 },
      { label: "S3", count: 5, sampleSize: 100 },
      { label: "S4", count: 18, sampleSize: 100 },
    ],
  },
  "sequential-sprt-wald": {
    model: "binomial",
    values: [1, 1, 0, 1, 1, 1, 1, 1, 0, 1, 1, 1],
    h0: 0.2,
    h1: 0.5,
    alpha: 0.05,
    beta: 0.1,
  },
  "caco2-papp-efflux": {
    mode: "papp",
    receiverVolMl: 0.6,
    areaCm2: 0.33,
    c0DonorUm: 10,
    slopeAbUmPerMin: 0.015,
    slopeBaUmPerMin: 0.045,
  },
  "isoelectric-charge-peptide": {
    mode: "charge",
    sequence: "ACDEFGHIKLMNPQRSTVWY",
    ph: 7.4,
  },
  "simon-two-stage-trial": { p0: 0.2, p1: 0.4, alpha: 0.05, beta: 0.2, maxN: 60 },
  "nelson-aalen-hazard": {
    rows: [
      { time: 2, event: 1 },
      { time: 4, event: 0 },
      { time: 5, event: 1 },
      { time: 7, event: 1 },
      { time: 9, event: 0 },
      { time: 11, event: 1 },
    ],
    horizon: 6,
  },
  "electroporation-field": {
    mode: "field-tau",
    voltageV: 1800,
    gapMm: 1,
    capacitanceUf: 25,
    resistanceOhm: 200,
  },
  "bioprocess-kla-otr": {
    mode: "otr",
    klaPerHr: 120,
    cStarMgL: 7.0,
    cLiquidMgL: 2.0,
  },
  "dunnett-many-to-one": {
    groups: [
      { name: "Ctrl", values: [10.1, 9.8, 10.5, 10.0, 9.6] },
      { name: "Low", values: [11.2, 11.5, 10.9, 11.4, 11.1] },
      { name: "High", values: [14.2, 14.5, 13.9, 14.4, 14.0] },
    ],
    controlIndex: 0,
    alpha: 0.05,
    alternative: "two-sided",
  },
  "diagnostic-odds-bivariate": {
    studies: [
      { name: "Alpha", tp: 42, fp: 8, fn: 6, tn: 94 },
      { name: "Beta", tp: 35, fp: 10, fn: 5, tn: 80 },
      { name: "Gamma", tp: 50, fp: 12, fn: 8, tn: 110 },
    ],
  },
  "pcr-touchdown-annealing": {
    mode: "annealing",
    tmFwdC: 62,
    tmRevC: 60,
    polymerase: "q5",
    mismatches: 0,
  },
  "lipophilicity-logd-pka": {
    mode: "logd",
    logP: 3.2,
    pka: 5.4,
    ph: 7.4,
    ionClass: "acid",
  },
  "scheffe-tukey-hsd": {
    mode: "tukey-kramer",
    groups: [
      { name: "Ctrl", values: [10.1, 9.8, 10.5, 10.0, 9.6] },
      { name: "Low", values: [11.2, 11.5, 10.9, 11.4, 11.1] },
      { name: "High", values: [14.2, 14.5, 13.9, 14.4, 14.0] },
    ],
    alpha: 0.05,
  },
  "fleiss-kappa-rater": {
    counts: [
      [0, 0, 5],
      [1, 4, 0],
      [0, 5, 0],
      [4, 1, 0],
      [0, 0, 5],
    ],
  },
  "hplc-van-deemter": {
    mode: "van-deemter",
    aUm: 2.5,
    bUmMmS: 4.0,
    cS: 0.5,
    linearVelMmS: 2.0,
    columnLengthMm: 150,
  },
  "renal-gfr-dose-adjust": {
    mode: "egfr",
    scrMgDl: 1.2,
    ageYears: 55,
    sex: "male",
    weightKg: 75,
  },
  "kaplan-meier-sample-accrual": {
    medianControl: 12,
    hazardRatio: 0.7,
    accrualMonths: 24,
    followUpMonths: 12,
    alpha: 0.05,
    power: 0.8,
  },
  "power-equivalence-tost-n": {
    mode: "parallel-mean",
    sd: 10,
    margin: 5,
    trueDiff: 0,
    alpha: 0.05,
    power: 0.8,
  },
  "cell-cycle-doubling-flow": {
    mode: "cfse-index",
    genCounts: [1000, 1200, 2400, 1600, 400],
  },
  "formulation-tonicity-osmol": {
    mode: "nacl-equiv",
    drugMassG: 1.0,
    eValue: 0.2,
    volumeMl: 100,
  },
  "bayesian-diagnostic-fagan": {
    preTestProb: 0.1,
    tests: [
      { name: "Screen", sensitivity: 0.9, specificity: 0.85, result: "positive" },
      { name: "Confirm", sensitivity: 0.88, specificity: 0.96, result: "positive" },
    ],
  },
  "anderson-darling-normality": {
    values: [2.1, 1.9, 2.4, 2.0, 1.8, 2.2, 2.3, 2.0, 1.9, 2.1, 2.5, 1.7],
    alpha: 0.05,
  },
  "michaelis-inhibition-types": {
    mode: "apparent-km-vmax",
    vmax: 100,
    km: 20,
    inhibitorConc: 10,
    ki: 5,
    mechanism: "competitive",
  },
  "rna-seq-tpm-fpkm": {
    mode: "tpm-fpkm",
    genes: [
      { gene: "G1", counts: 1000, lengthBp: 2000 },
      { gene: "G2", counts: 500, lengthBp: 1000 },
      { gene: "G3", counts: 250, lengthBp: 500 },
    ],
  },
  "mann-whitney-hodges-ci": {
    groupA: [12.1, 13.4, 14.0, 13.4, 15.2],
    groupB: [9.8, 10.2, 11.0, 10.5, 9.9],
  },
  "cohen-d-power-precision": {
    mode: "ci-width-mean",
    sd: 10,
    halfWidth: 3,
  },
  "allometric-dose-hed": {
    mode: "fda-hed-mrsd",
    species: "rat",
    noaelMgKg: 10,
    safetyFactor: 10,
  },
  "centrifuge-sucrose-gradient": {
    mode: "sucrose-density",
    pctWw: 20,
  },
  "mcnemar-stuart-maxwell": {
    matrix: [[20, 5, 1], [2, 18, 4], [0, 3, 22]],
  },
  "brier-net-benefit-dca": {
    pairs: [
      { prob: 0.1, outcome: 0 }, { prob: 0.2, outcome: 0 }, { prob: 0.25, outcome: 0 },
      { prob: 0.3, outcome: 1 }, { prob: 0.4, outcome: 0 }, { prob: 0.55, outcome: 1 },
      { prob: 0.65, outcome: 1 }, { prob: 0.7, outcome: 0 }, { prob: 0.8, outcome: 1 },
      { prob: 0.9, outcome: 1 },
    ],
  },
  "crystallography-matthews": {
    mode: "matthews-vm",
    unitCellVolumeA3: 500000,
    zSymmetryOps: 4,
    mwDa: 50000,
    copiesInAsu: 1,
  },
  "radioligand-cheng-ki": {
    mode: "schild-pa2",
    points: [
      { concM: 1e-9, doseRatio: 2 },
      { concM: 1e-8, doseRatio: 11 },
      { concM: 1e-7, doseRatio: 101 },
    ],
  },
  "poisson-smr-attributable": {
    mode: "smr-byar",
    observed: 15,
    expected: 10,
  },
  "bootstrap-bca-ratio": {
    control: [10, 12, 9, 11, 10, 13],
    treated: [20, 22, 19, 24, 21, 23],
    stat: "mean-ratio",
    nBoot: 1000,
    seed: 42,
  },
  "oligo-duplex-gibbs": {
    mode: "nn-duplex",
    sequence: "ATGCGTACGCAT",
    naMm: 50,
  },
  "pk-renal-hepatic-clearance": {
    mode: "hepatic-well-stirred",
    qhMlMin: 1500,
    fuPlasma: 0.1,
    clIntMlMin: 15000,
  },
  "gage-rr-measurement": {
    tolerance: 15,
    obs: [
      { part: "P1", operator: "A", value: 10.1 }, { part: "P1", operator: "A", value: 10.3 },
      { part: "P1", operator: "B", value: 10.2 }, { part: "P1", operator: "B", value: 10.0 },
      { part: "P2", operator: "A", value: 15.0 }, { part: "P2", operator: "A", value: 15.2 },
      { part: "P2", operator: "B", value: 15.1 }, { part: "P2", operator: "B", value: 14.9 },
      { part: "P3", operator: "A", value: 20.1 }, { part: "P3", operator: "A", value: 19.9 },
      { part: "P3", operator: "B", value: 20.0 }, { part: "P3", operator: "B", value: 20.2 },
    ],
  },
  "meta-hksj-prediction": {
    estimator: "paule-mandel",
    studies: [
      { study: "S1", effect: 0.2, se: 0.1 },
      { study: "S2", effect: 0.5, se: 0.12 },
      { study: "S3", effect: 0.35, se: 0.11 },
      { study: "S4", effect: 0.6, se: 0.15 },
    ],
  },
  "antibody-engineering-scfv": {
    mode: "format-valency",
    format: "IgG",
    concMgMl: 1.5,
  },
  "biocalorimetry-dsc-tm": {
    mode: "dsc-cooperativity",
    tmC: 65,
    deltaHCalKcalMol: 100,
    cpMaxKcalMolK: 11,
  },
  "survival-cure-mixture": {
    distribution: "weibull",
    landmarkTime: 20,
    obs: [
      { time: 2, event: 1 }, { time: 4, event: 1 }, { time: 6, event: 1 }, { time: 8, event: 1 },
      { time: 12, event: 0 }, { time: 18, event: 0 }, { time: 24, event: 0 }, { time: 30, event: 0 },
    ],
  },
  "exact-sign-wilcoxon-signed": {
    pairs: [
      { pre: 10, post: 13 }, { pre: 12, post: 15 }, { pre: 9, post: 14 }, { pre: 11, post: 12 },
      { pre: 14, post: 19 }, { pre: 8, post: 12 }, { pre: 13, post: 18 }, { pre: 10, post: 16 },
    ],
  },
  "fermentation-chemostat-monod": {
    mode: "chemostat-steady",
    muMaxPerH: 0.6,
    ksGL: 0.2,
    sInGL: 10,
    dilutionRatePerH: 0.3,
    yieldXS: 0.5,
  },
  "iv-infusion-bolus-loading": {
    mode: "infusion-profile",
    rateMgPerH: 100,
    clLPerH: 5,
    vdL: 50,
    timeH: 10,
  },
  "win-ratio-hierarchical": {
    patients: [
      { arm: "T", tier1Time: 24, tier1Event: 0, tier2Score: 8 },
      { arm: "T", tier1Time: 20, tier1Event: 0, tier2Score: 7 },
      { arm: "T", tier1Time: 9, tier1Event: 1, tier2Score: 6 },
      { arm: "C", tier1Time: 10, tier1Event: 1, tier2Score: 4 },
      { arm: "C", tier1Time: 22, tier1Event: 0, tier2Score: 5 },
      { arm: "C", tier1Time: 8, tier1Event: 1, tier2Score: 2 },
    ],
  },
  "bayes-factor-proportion": {
    mode: "binomial-bf10",
    k: 15,
    n: 20,
    p0: 0.5,
  },
  "membrane-lipid-cmc": {
    mode: "detergent-micelle",
    preset: "DDM",
    totalConcMm: 2,
  },
  "bioavailability-flip-flop": {
    mode: "bateman-tmax",
    doseMg: 100,
    fBio: 0.8,
    vdL: 20,
    kaPerH: 1.2,
    kePerH: 0.2,
  },
  "steigers-dependent-corr": {
    mode: "overlapping-williams",
    rjk: 0.7,
    rjh: 0.45,
    rkh: 0.5,
    n: 100,
  },
  "diagnostic-net-benefit-nnt": {
    mode: "screening-nns",
    prevalence: 0.05,
    sensitivity: 0.9,
    specificity: 0.85,
  },
  "chromatin-chip-enrichment": {
    mode: "percent-input",
    ctIp: 24,
    ctInput: 22,
    inputFractionPct: 1,
  },
  "toxicology-margin-ti": {
    mode: "ti-csf",
    td50: 100,
    ed50: 10,
  },
  "bland-altman-replicates": {
    rows: [
      { subject: "S1", methodA: 10.2, methodB: 10.0 },
      { subject: "S1", methodA: 10.4, methodB: 10.1 },
      { subject: "S2", methodA: 15.1, methodB: 14.8 },
      { subject: "S2", methodA: 15.3, methodB: 15.0 },
      { subject: "S3", methodA: 20.0, methodB: 19.7 },
      { subject: "S3", methodA: 20.2, methodB: 19.8 },
    ],
  },
  "multivariate-power-manova": {
    mode: "wilks-pillai-f",
    eigenvalues: [0.45, 0.12],
    pOutcomes: 3,
    gGroups: 3,
    totalN: 60,
  },
  "spectroscopy-circular-fluo": {
    mode: "quantum-yield",
    phiRef: 0.54,
    areaSample: 1200,
    areaRef: 1000,
    absSample: 0.05,
    absRef: 0.05,
  },
  "biologics-formulation-visc": {
    mode: "syringe-glide-force",
    needleGauge: "27G",
    viscosityCp: 10,
    volumeMl: 1.0,
    injectionTimeS: 10,
  },
  "sensitivity-evalue-bias": {
    mode: "rr-evalue",
    rr: 2.5,
    ciLimit: 1.5,
  },
  "zero-truncated-poisson": {
    counts: [1, 1, 1, 2, 2, 3, 1, 2, 4, 1, 2, 3],
  },
  "protein-crosslink-nhs": {
    mode: "molar-excess-rxn",
    proteinMg: 1,
    proteinMwKda: 150,
    rxnVolMl: 1,
    molarExcess: 10,
    reagentStockMm: 10,
  },
  "drug-interaction-ddi-static": {
    mode: "r1-reversible",
    iMaxUM: 0.2,
    kiUM: 5,
    iGutUM: 100,
  },
  "equivalence-paired-tost": {
    scale: "ratio",
    pairs: [
      { ref: 10.0, test: 10.2 }, { ref: 12.0, test: 11.9 }, { ref: 15.0, test: 15.3 },
      { ref: 18.0, test: 17.8 }, { ref: 20.0, test: 20.2 }, { ref: 14.0, test: 14.1 },
    ],
  },
  "grubb-dixon-rosner": {
    mode: "rosner-esd",
    values: [10, 11, 10.5, 10.2, 10.8, 10.4, 9.9, 10.1, 25.0],
    maxOutliers: 2,
  },
  "chromatography-ion-exchange": {
    mode: "iex-resin-ph",
    proteinPi: 6.0,
    bufferPh: 8.0,
  },
  "receptor-reserve-furchgott": {
    mode: "furchgott-ka",
    slope: 2,
    intercept: 1e7,
  },
  "cronbach-mcdonald-omega": {
    matrix: [
      [4, 4, 5, 4],
      [2, 3, 2, 2],
      [5, 4, 5, 5],
      [3, 3, 2, 3],
      [4, 5, 4, 4],
      [1, 2, 1, 2],
    ],
    itemNames: ["Q1", "Q2", "Q3", "Q4"],
  },
  "kaplan-meier-median-ci": {
    rows: [
      { time: 2, event: 1, group: "Control" },
      { time: 4, event: 1, group: "Control" },
      { time: 5, event: 0, group: "Control" },
      { time: 7, event: 1, group: "Control" },
      { time: 9, event: 1, group: "Control" },
      { time: 12, event: 1, group: "Control" },
    ],
  },
  "microplate-dilution-matrix": {
    mode: "checkerboard-2d",
    rows: 8,
    cols: 12,
    topConcA: 64,
    topConcB: 32,
    foldA: 2,
    foldB: 2,
    wellVolumeUl: 100,
    micAAlone: 16,
    micBAlone: 8,
    comboConcA: 2,
    comboConcB: 1,
  },
  "pk-noncompartmental-mrt": {
    mode: "nca-lin-log",
    dose: 100,
    route: "iv-bolus",
    terminalPoints: 3,
    points: [
      { time: 0, conc: 100 },
      { time: 1, conc: 75 },
      { time: 2, conc: 56 },
      { time: 4, conc: 32 },
      { time: 8, conc: 10 },
      { time: 12, conc: 3.2 },
    ],
  },
  "farrington-manning-ni": {
    x1: 84,
    n1: 100,
    x2: 82,
    n2: 100,
    metric: "risk-difference",
    hypothesis: "non-inferiority",
    margin: 0.1,
  },
  "games-howell-posthoc": {
    groups: [
      { name: "Ctrl", values: [10, 12, 11, 9, 13] },
      { name: "Low", values: [11, 14, 15, 13, 12] },
      { name: "High", values: [22, 28, 25, 31, 24] },
    ],
  },
  "restriction-digest-mix": {
    mode: "digest-master-mix",
    dnaMassNg: 1000,
    dnaConcNgUl: 200,
    enzyme1Units: 10,
    enzyme1StockUUl: 20,
    reactionVolUl: 20,
    replicates: 2,
    overagePct: 10,
  },
  "pkpd-effect-compartment": {
    mode: "biophase-ke0-lag",
    c0: 100,
    ke: 0.2,
    ke0: 0.5,
    ec50: 25,
    hillN: 1.5,
    timeH: 2,
  },
  "fleming-harrington-logrank": {
    rho: 0,
    gamma: 1,
    rows: [
      { time: 2, event: 1, group: "Ctrl" },
      { time: 4, event: 1, group: "Ctrl" },
      { time: 6, event: 1, group: "Ctrl" },
      { time: 3, event: 1, group: "IO" },
      { time: 9, event: 0, group: "IO" },
      { time: 14, event: 1, group: "IO" },
    ],
  },
  "process-capability-cpk": {
    values: [99.8, 100.2, 100.1, 99.9, 100.3, 99.7, 100.0],
    lsl: 98.5,
    usl: 101.5,
  },
  "sdspage-gel-casting": {
    mode: "resolving-stacking-mix",
    gelCount: 2,
    resolvingVolPerGelMl: 7.5,
    stackingVolPerGelMl: 2.5,
    resolvingPct: 12,
    stockAcrylamidePct: 30,
  },
  "plasma-protein-binding": {
    mode: "red-fu-dilution",
    cBuffer: 10,
    cPlasma: 90,
    cInitial: 100,
    dilutionFactor: 2,
  },
  "harman-bartlett-kmo": {
    matrix: [
      [10, 12, 21, 20],
      [14, 15, 29, 31],
      [11, 10, 23, 21],
      [18, 20, 35, 38],
      [15, 17, 30, 32],
      [9, 8, 18, 17],
      [21, 22, 40, 42],
    ],
    varNames: ["X1", "X2", "X3", "X4"],
  },
  "cochran-q-repeated": {
    matrix: [
      [0, 1, 1],
      [0, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
      [0, 0, 1],
      [0, 1, 0],
    ],
    condNames: ["Base", "Wk4", "Wk8"],
  },
  "golden-gate-assembly": {
    mode: "multipart-stoichiometry",
    backboneBp: 4000,
    backboneConcNgUl: 100,
    targetFmol: 50,
    insertRatio: 2,
    insertBps: [800, 1200],
    insertConcsNgUl: [50, 60],
  },
  "dissolution-f2-weibull": {
    mode: "fda-f1-f2-similarity",
    refPct: [15, 35, 58, 76, 89],
    testPct: [18, 38, 56, 74, 88],
  },
  "time-dependent-roc": {
    horizon: 10,
    rows: [
      { time: 2, event: 1, marker: 8.5 },
      { time: 4, event: 1, marker: 7.2 },
      { time: 6, event: 1, marker: 6.8 },
      { time: 11, event: 0, marker: 3.2 },
      { time: 14, event: 0, marker: 2.4 },
    ],
  },
  "mood-median-fligner": {
    groups: [
      { name: "A", values: [10, 12, 11, 9, 13] },
      { name: "B", values: [15, 22, 18, 25, 20] },
      { name: "C", values: [11, 14, 13, 12, 15] },
    ],
  },
  "sterile-filter-vmax": {
    mode: "vmax-sizing",
    time1Min: 5,
    vol1Ml: 200,
    time2Min: 15,
    vol2Ml: 450,
    testAreaCm2: 10,
    batchVolL: 100,
  },
  "pediatric-bsa-dosing": {
    mode: "bsa-oncology-dose",
    heightCm: 175,
    weightKg: 70,
    doseMgM2: 100,
  },
  "hosmer-lemeshow-gof": {
    groups: 4,
    rows: [
      { y: 0, prob: 0.08 }, { y: 0, prob: 0.12 }, { y: 0, prob: 0.18 }, { y: 0, prob: 0.22 }, { y: 0, prob: 0.31 },
      { y: 1, prob: 0.42 }, { y: 0, prob: 0.48 }, { y: 1, prob: 0.61 }, { y: 1, prob: 0.72 }, { y: 1, prob: 0.85 },
    ],
  },
  "control-chart-xbar-r": {
    subgroups: [
      [10.1, 10.0, 10.2, 9.9],
      [10.0, 10.1, 9.8, 10.1],
      [10.2, 10.3, 10.0, 10.1],
      [9.9, 10.0, 9.8, 10.0],
    ],
  },
  "sanger-sequencing-prep": {
    mode: "sanger-premix",
    templateType: "plasmid",
    ampliconOrPlasmidBp: 5000,
    templateConcNgUl: 100,
    primerStockUm: 10,
  },
  "transdermal-fick-flux": {
    mode: "fick-steady-flux",
    amountSlopeMgH: 0.25,
    areaCm2: 1.5,
    donorConcMgMl: 10,
  },
  "siegel-tukey-ansari": {
    x: [9.8, 10.0, 10.1, 10.2, 9.9, 10.0],
    y: [7.5, 12.8, 8.2, 11.9, 6.9, 13.1],
  },
  "mantel-haenszel-rr": {
    strata: [
      { name: "Site1", a: 12, b: 38, c: 20, d: 30 },
      { name: "Site2", a: 8, b: 42, c: 15, d: 35 },
      { name: "Site3", a: 15, b: 35, c: 24, d: 26 },
    ],
  },
  "cell-sorting-purity": {
    mode: "droplet-poisson-abort",
    eventRatePerSec: 5000,
    dropDriveHz: 30000,
    envelopeDrops: 1.5,
  },
  "first-in-human-mabel": {
    mode: "mabel-ro-dose",
    targetRoPct: 10,
    kdNm: 1,
    mwKda: 150,
    vdMlKg: 50,
    bodyWeightKg: 70,
  },
  "page-trend-repeated": {
    matrix: [[1, 2, 3, 4], [1, 3, 2, 4], [2, 2, 3, 5], [1, 2, 4, 5]],
    condNames: ["D0", "D1", "D2", "D3"],
  },
  "somers-d-goodman-kruskal": {
    table: [[18, 6, 2], [5, 16, 7], [1, 5, 20]],
  },
  "protein-precip-amsulf": {
    mode: "amsulf-cut-grams",
    initialPct: 20,
    targetPct: 60,
    volumeMl: 100,
    tempC: 0,
  },
  "dose-proportionality-pk": {
    mode: "power-model-smith",
    doses: [10, 30, 100, 300],
    aucs: [102, 295, 990, 3040],
  },
  "trimmed-yuen-welch": {
    x: [10, 11, 12, 11, 10, 13, 11, 50],
    y: [18, 19, 20, 21, 19, 20, 22, 18],
    trim: 0.2,
  },
  "nelson-runs-wald-wolfowitz": {
    values: [10.1, 9.8, 10.4, 9.6, 10.2, 9.9, 10.5, 9.7],
  },
  "ivt-mrna-synthesis": {
    mode: "t7-ivt-mastermix",
    reactionVolUl: 20,
    templateMassNg: 1000,
    templateConcNgUl: 250,
    replicates: 2,
    overagePct: 10,
  },
  "inhalation-lung-deposition": {
    mode: "mmad-gsd-fpf",
    mmadUm: 3.2,
    gsd: 2.0,
  },
  "van-der-waerden-rank": {
    groups: [
      { name: "Ctrl", values: [10, 11, 12, 9, 11] },
      { name: "Low", values: [14, 15, 13, 16, 15] },
      { name: "High", values: [21, 24, 22, 20, 23] },
    ],
  },
  "multivariate-mardia-skew": {
    matrix: [[1.0, 2.1], [2.1, 3.9], [2.8, 6.2], [4.2, 7.9], [5.0, 10.1], [3.5, 6.8], [1.8, 3.4], [4.6, 9.2]],
  },
  "biopanning-phage-display": {
    mode: "library-diversity-cov",
    libraryDiversity: 1e9,
    inputTiterCfuMl: 1e11,
    volumeMl: 1,
  },
  "covalent-kinact-ki": {
    mode: "kinact-ki-hyperbolic",
    kInactPerSec: 0.01,
    kiUm: 0.5,
    concUm: 1,
  },
  "peto-odds-meta-rare": {
    studies: [
      { name: "TrialA", a: 2, n1: 100, c: 6, n0: 100 },
      { name: "TrialB", a: 0, n1: 80, c: 3, n0: 80 },
      { name: "TrialC", a: 1, n1: 120, c: 5, n0: 120 },
    ],
  },
  "wilson-newcombe-diff": {
    x1: 42,
    n1: 60,
    x2: 28,
    n2: 60,
  },
  "protease-cleavage-tev": {
    mode: "tev-molar-ratio",
    substrateMg: 10,
    substrateMwKda: 50,
    proteaseStockMgMl: 2,
  },
  "ocular-intravitreal-pk": {
    mode: "vitreal-thalf-mw",
    mwKda: 150,
    species: "human",
  },
  "mantel-procrustes-rv": {
    x: [[1, 2], [2, 4], [3, 6], [4, 8], [5, 9]],
    y: [[1.1, 0.5], [1.9, 1.2], [3.1, 1.8], [3.8, 2.5], [5.2, 3.1]],
  },
  "acceptance-sampling-aql": {
    n: 80,
    c: 2,
    aqlPct: 1.0,
    ltpdPct: 6.5,
  },
  "yeast-transformation-liac": {
    mode: "liac-peg-mix",
    reactions: 6,
    overagePct: 10,
  },
  "bioequivalence-rsabe": {
    mode: "fda-rsabe-bound",
    gmrPct: 98,
    ci90LoPct: 86,
    ci90HiPct: 112,
    sWr: 0.35,
  },
  "durbin-bibd-rank": {
    observations: [
      { block: "B1", treatment: "A", value: 2 }, { block: "B1", treatment: "B", value: 5 }, { block: "B1", treatment: "C", value: 8 },
      { block: "B2", treatment: "A", value: 3 }, { block: "B2", treatment: "B", value: 6 }, { block: "B2", treatment: "D", value: 9 },
      { block: "B3", treatment: "A", value: 1 }, { block: "B3", treatment: "C", value: 7 }, { block: "B3", treatment: "D", value: 10 },
      { block: "B4", treatment: "B", value: 4 }, { block: "B4", treatment: "C", value: 6 }, { block: "B4", treatment: "D", value: 11 },
    ],
  },
  "spearman-brown-prophecy": {
    r1: 0.7,
    kFactor: 3,
    targetR: 0.9,
    rxyObs: 0.55,
  },
  "baculovirus-sf9-expression": {
    mode: "moi-virus-inoculum",
    cultureVolMl: 500,
    cellDensityMPerMl: 2,
    targetMoi: 2,
    virusTiterPfuPerMl: 1e8,
  },
  "allosteric-tern-modulator": {
    mode: "atcm-affinity-shift",
    kdANm: 50,
    kbNm: 100,
    modulatorConcNm: 500,
    alpha: 10,
  },
  "lin-concordance-ccc": {
    x: [10, 15, 20, 25, 30, 35],
    y: [10.2, 14.8, 20.5, 24.9, 30.4, 34.7],
  },
  "cramer-von-mises-ks": {
    a: [1.1, 1.4, 1.9, 2.1, 2.4, 2.8],
    b: [2.3, 2.7, 3.1, 3.6, 4.0, 4.5],
  },
  "biotinylation-nhs-labeling": {
    mode: "nhs-reagent-excess",
    proteinMg: 2,
    proteinMwKda: 150,
  },
  "target-engagement-ro-pk": {
    mode: "free-drug-ro",
    freeConcNm: 45,
    kdNm: 5,
  },
  "shannon-simpson-diversity": {
    counts: [45, 32, 18, 12, 2, 1, 1],
  },
  "clsi-ep12-qualitative": {
    tp: 48,
    fp: 3,
    fn: 2,
    tn: 57,
  },
  "lentivirus-transduction-moi": {
    mode: "lenti-volume-moi",
    cellCount: 1e6,
    targetMoi: 0.3,
    titerTuPerMl: 1e7,
  },
  "pka-henderson-solubility": {
    mode: "hh-ph-solubility",
    s0MgMl: 0.05,
    pKa: 8.0,
    pH: 6.5,
    ionType: "base",
  },
  "bowley-medcouple-skew": { values: [1.2, 1.5, 1.7, 1.9, 2.1, 2.4, 2.9, 3.8, 5.6, 9.2] },
  "begg-mazumdar-trimfill": { effects: [0.82, 0.64, 0.55, 0.48, 0.41, 0.35, 0.30, 0.22], ses: [0.30, 0.26, 0.22, 0.20, 0.18, 0.16, 0.15, 0.14] },
  "cryoem-grid-blotting": { mode: "particle-density", concMgMl: 1.0, mwKda: 500, iceThicknessNm: 50 },
  "pk-accumulation-ss-index": { mode: "accumulation-index", halfLifeH: 12, tauH: 24 },
  "skillings-mack-blocks": { blocks: [[5.1, 6.2, 7.4, null], [4.8, 6.0, null, 8.1], [5.5, null, 7.1, 8.4], [5.0, 6.4, 7.0, 8.0], [5.3, 6.1, 7.6, null], [4.9, null, 7.2, 8.2]] },
  "gini-inequality-suite": { values: [12, 18, 22, 25, 30, 38, 45, 60, 85, 140] },
  "spri-bead-cleanup": { mode: "bead-ratio", sampleVolUl: 50, ratio: 0.8 },
  "protein-crystallization-screen": { mode: "drop-equilibration", proteinStockMgMl: 10, proteinVolUl: 1, reservoirVolUl: 1 },
  "distance-correlation-suite": { x: [-3,-2,-1,0,1,2,3], y: [9,4,1,0,1,4,9] },
  "rosenbaum-sensitivity-bounds": { differences: [2.1,1.4,0.8,3.2,1.1,-0.4,2.6,1.9,0.6,2.8,1.3,0.9], gamma: 1.5 },
  "aav-vector-genome-titer": { mode: "genome-titer", copiesPerUl: 850, dilutionFactor: 10000 },
  "plga-microsphere-depot": { mode: "loading", drugMg: 50, polymerMg: 450, actualLoadingPct: 8 },
  "van-elteren-stratified-wilcoxon": { strata: [{ a: [5.1,5.4,5.2,5.6], b: [6.1,6.4,6.2,6.6] }, { a: [7.0,7.3,7.1], b: [8.0,8.2,8.4] }] },
  "quade-rank-ancova": { groups: ['A','A','A','A','B','B','B','B'], x: [1,2,3,4,1,2,3,4], y: [2.1,3.0,4.2,5.1,4.0,5.2,6.1,7.3] },
  "organ-chip-perfusion": { mode: "wall-shear", flowUlMin: 60, widthMm: 1, heightUm: 100 },
  "inhaled-dry-powder-blending": { mode: "blend-ratio", doseMg: 25, drugPct: 4 },
  "cuzick-trend-test": { groups: [{ score: 0, values: [1,2,3] }, { score: 1, values: [4,5,6] }, { score: 2, values: [7,8,9] }] },
  "repeated-median-regression": { x: [1,2,3,4,5], y: [3,5,7,9,100] },
  "hydrogel-swelling-mesh": { mode: "swelling", swollenMassG: 5, dryMassG: 0.5 },
  "autoclave-f0-lethality": { mode: "f0", tempC: 121.1, minutes: 15 },
  "bray-curtis-jaccard-dissimilarity": { a: [10,0,5], b: [5,5,5] },
  "huber-biweight-location": { values: [1,2,3,4,100] },
  "bioprinting-extrusion-flow": { mode: "nozzle-shear", flowUlMin: 10 },
  "endotoxin-mvd-lal": { mode: "limit", maxDoseMgKgH: 10 },
  "boschloo-exact-test": { a: 8, b: 2, c: 3, d: 7 },
  "additive-interaction-reri": { groups: { '00': { cases: 10, total: 1000 }, '10': { cases: 30, total: 1000 }, '01': { cases: 40, total: 1000 }, '11': { cases: 100, total: 1000 } } },
  "frap-recovery-diffusion": { mode: "diffusion", halfTimeS: 5 },
  "residual-solvent-pde-limit": { mode: "option1-limit", pdeMgDay: 8.9 },
  "total-deviation-index": { x: [10,20,30,40,50,60,70,80,90,100], y: [10.5,19,31.5,39.5,52,58,71,78.5,90,103], delta: 2 },
  "measurement-uncertainty-gum": { components: [{ name: 'repeatability', value: 0.3 }, { name: 'calibration', value: 0.4 }] },
  "calcium-imaging-dff": { mode: "dff", fluorescence: 150 },
  "exosome-isolation-yield": { mode: "concentration", measuredPerMl: 1000000000 },
  "pet-peese-meta": { studies: [{ effect: 0.5, se: 0.05 }, { effect: 0.45, se: 0.1 }, { effect: 0.4, se: 0.15 }, { effect: 0.35, se: 0.2 }, { effect: 0.3, se: 0.25 }] },
  "mendelian-randomization-ivw": { variants: [{ bx: 0.1, by: 0.05, sy: 0.02 }, { bx: 0.2, by: 0.1, sy: 0.03 }, { bx: 0.3, by: 0.15, sy: 0.04 }, { bx: 0.15, by: 0.075, sy: 0.025 }, { bx: 0.25, by: 0.125, sy: 0.035 }] },
  "ich-q3d-elemental-pde": { mode: "limit", dailyDoseG: 2 },
  "cleaning-validation-maco": { mode: "maco", nextBatchKg: 100 },
  "rubin-mi-pooling": { imputations: [{ estimate: 1.0, se: 0.2 }, { estimate: 1.2, se: 0.2 }, { estimate: 0.8, se: 0.2 }, { estimate: 1.1, se: 0.2 }, { estimate: 0.9, se: 0.2 }] },
  "cliff-delta-vargha": { a: [5, 6, 7, 8, 9], b: [1, 2, 3, 4, 5] },
  "filter-integrity-test": { mode: "bubble-point", poreUm: 0.22 },
  "viral-clearance-lrv": { mode: "lrv", postLog10: 2 },
  "breusch-pagan-white": { x: [1,2,3,4,5,6,7,8,9,10], y: [1.1,1.8,3.3,3.6,5.5,5.4,7.7,7.2,9.9,9] },
  "jarque-bera-normality": { values: [1,1,1,1,1,1,1,1,2,3,5,10] },
  "hba1c-eag-gmi": { mode: "eag", hba1cPct: 7 },
  "egfr-ckdepi": { mode: "creatinine", scrMgDl: 1 },
  "gsea-enrichment-score": { genes: [{ score: 5, inSet: true }, { score: 4, inSet: true }, { score: 3, inSet: true }, { score: 2, inSet: false }, { score: 1, inSet: false }, { score: 0.5, inSet: false }, { score: 0, inSet: false }, { score: -1, inSet: false }, { score: -2, inSet: false }, { score: -3, inSet: false }] },
  "deseq-median-ratio": { counts: [[100, 200], [50, 100], [10, 20], [1000, 2000]] },
  "her2-fish-ratio": { mode: "ratio", her2PerCell: 6 },
  "pet-suv-percist": { mode: "suv", activityKbqMl: 10 },
  "ljung-box-arch": { values: [0.42,-0.18,0.31,-0.55,0.12,0.68,-0.24,0.05,-0.37,0.49,-0.61,0.22,0.14,-0.08,0.53,-0.44,0.29,-0.16,0.71,-0.33,0.09,-0.27,0.46,-0.52] },
  "dna-methylation-beta-mvalue": { sites: [{ caseBeta: 0.8, controlBeta: 0.2 }, { caseBeta: 0.75, controlBeta: 0.25 }, { caseBeta: 0.3, controlBeta: 0.32 }, { caseBeta: 0.1, controlBeta: 0.6 }] },
  "usp905-content-uniformity": { mode: "acceptance-value", meanPct: 100 },
  "child-pugh-meld": { mode: "meld", bilirubinMgDl: 2 },
  "chow-structural-break": { points: [{x:1,y:2.1,regime:0},{x:2,y:3.9,regime:0},{x:3,y:6.2,regime:0},{x:4,y:7.8,regime:0},{x:5,y:10.1,regime:0},{x:1,y:5.2,regime:1},{x:2,y:7.1,regime:1},{x:3,y:8.9,regime:1},{x:4,y:11.2,regime:1},{x:5,y:12.8,regime:1}] },
  "variant-allele-frequency": { variants: [{ alt: 25, ref: 75 }, { alt: 48, ref: 52 }, { alt: 5, ref: 95 }] },
  "carr-hausner-flow": { mode: "carr-hausner", tappedDensity: 0.625 },
  "anion-osmolal-gap": { mode: "anion-gap", sodium: 140 },
  "diebold-mariano-forecast": { values: [0.21,0.18,0.25,0.12,0.3,0.16,0.22,0.19,0.27,0.14,0.24,0.2,0.17,0.26,0.13,0.23,0.21,0.15,0.28,0.18] },
  "copy-number-log2ratio": { segments: [{ log2Ratio: 1.4, lengthKb: 500 }, { log2Ratio: 0.05, lengthKb: 2000 }, { log2Ratio: -1.2, lengthKb: 300 }, { log2Ratio: 0.4, lengthKb: 800 }] },
  "tablet-friability-qc": { mode: "friability", finalWeightG: 6.45 },
  "corrected-electrolytes": { mode: "corrected-sodium", sodium: 130 },
  "hartung-knapp-meta": { studies: [{ effect: 0.5, se: 0.1 }, { effect: 0.3, se: 0.15 }, { effect: 0.7, se: 0.2 }, { effect: 0.45, se: 0.12 }, { effect: 0.6, se: 0.18 }] },
  "atac-chip-frip": { samples: [{ readsInPeaks: 8000000, totalReads: 20000000 }, { readsInPeaks: 6000000, totalReads: 18000000 }] },
  "moisture-water-activity": { mode: "loss-on-drying", finalWeightG: 9.8 },
  "aa-gradient-pf-ratio": { mode: "aa-gradient", pao2MmHg: 80 },
  "theil-sen-slope": { points: [{ x: 0, y: 1 }, { x: 1, y: 3 }, { x: 2, y: 5 }, { x: 3, y: 7 }] },
  "chip-qpcr-percent-input": { sites: [{ ctIp: 28, ctInput: 30, ctIgg: 34 }] },
  "hplc-resolution-plates": { mode: "resolution", retentionDiffMin: 0.6 },
  "glasgow-coma-scale": { mode: "total", eye: 4 },
  "jonckheere-terpstra-trend": { groups: [[1, 2], [3, 4], [5, 6]] },
  "dna-fragment-size-profile": { bins: [{ sizeBp: 200, mass: 10 }, { sizeBp: 1500, mass: 60 }] },
  "inhaler-dose-uniformity": { mode: "delivered", deliveredMcg: 85 },
  "cha2ds2-vasc-risk": { mode: "risk", score: 2 },
  "dagostino-pearson-omnibus": { values: [0.2, -0.4, 0.1, 0.9, -1.2, 0.3, 0.5, -0.7, 1.1, -0.2, 0.4, -0.9, 0.8, -0.1, 0.6, -0.5, 1.3, -1.0, 0.0, 0.7] },
  "plasmid-supercoil-fraction": { rows: [{ supercoiled: 80, nicked: 15, linear: 5 }] },
  "tablet-coating-weight-gain": { mode: "gain", coatedMg: 515 },
  "curb65-pneumonia-score": { mode: "mortality", score: 2 },
  "meta-heterogeneity-i2": { studies: [{ effect: 0.2, se: 0.1 }, { effect: 0.5, se: 0.15 }, { effect: 0.1, se: 0.2 }] },
  "antibody-titration-stain-index": { points: [{ concentration: 1, mfiPositive: 1000, mfiNegative: 100, sdNegative: 50 }, { concentration: 0.5, mfiPositive: 600, mfiNegative: 90, sdNegative: 30 }] },
  "photostability-ich-q1b": { mode: "visible", luxHours: 600000 },
  "wells-dvt-score": { mode: "two-tier", score: 2 },
  "prediction-error-metrics": { pairs: [{ observed: 1, predicted: 1 }, { observed: 2, predicted: 2 }, { observed: 3, predicted: 4 }] },
  "seahorse-ocr-bioenergetics": { phases: [100, 40, 180, 10] },
  "cleanroom-iso-class": { mode: "iso05", particlesPerM3: 3520 },
  "news2-early-warning": { mode: "total", score: 7 },
  "mutual-information-contingency": { counts: [[10, 0], [0, 10]] },
  "dna-library-molarity": { libraries: [{ concNgUl: 10, sizeBp: 500 }, { concNgUl: 5, sizeBp: 250 }] },
  "pkpd-target-attainment": { mode: "ft-mic", pctFreeTimeAboveMic: 60 },
  "liver-fibrosis-scores": { mode: "fib4", fib4: 1.2 },
  "effective-sample-size-weights": { weights: [3, 1, 1, 1] },
  "cfse-division-index": { generations: [{ generation: 0, count: 100 }, { generation: 1, count: 100 }, { generation: 2, count: 100 }] },
  "insulin-tdd-rules": { mode: "correction", tddUnits: 50 },
  "phq9-gad7-severity": { mode: "phq9", score: 12 },
  "partial-correlation-r": { rxy: 0.5, rxz: 0, ryz: 0, n: 103 },
  "annexin-v-apoptosis-quadrants": { counts: [700, 150, 100, 50] },
  "acetaminophen-rumack-matthew": { mode: "4h", levelMcgMl: 200 },
  "abcd2-hasbled-caprini": { mode: "abcd2", score: 5 },
  "point-biserial-correlation": { rows: [{ group: 0, value: 1 }, { group: 0, value: 2 }, { group: 1, value: 3 }, { group: 1, value: 4 }] },
  "a260-purity-ratios": { samples: [{ a260: 0.9, a280: 0.5, a230: 0.45 }] },
  "qtc-correction-bands": { mode: "band", qtcMs: 480 },
  "qsofa-sirs-sepsis": { mode: "qsofa", score: 2 },
  "eta-omega-squared": { fStat: 4, df1: 2, df2: 57 },
  "pcr-master-mix": { reactions: 24, overagePct: 10, volumesUl: [12.5, 1, 1, 9.5] },
  "opioid-mme-bands": { mode: "band", mmePerDay: 60 },
  "charlson-comorbidity": { mode: "band", score: 3 },
  "cohen-h-proportions": { p1: 0.5, p2: 0.3 },
  "bacterial-transformation-efficiency": { rows: [{ colonies: 200, dnaUg: 0.0001, platedFraction: 0.1 }] },
  "statin-intensity-bands": { mode: "atorvastatin", mgPerDay: 40 },
  "mmse-moca-cognitive": { mode: "mmse", score: 22 },
  "nnt-arr": { controlRate: 0.2, experimentalRate: 0.1 },
  "glucose-lactate-flux": { rows: [{ glucoseConsumedMm: 5, lactateProducedMm: 8 }] },
  "benzodiazepine-equivalents": { mode: "alprazolam", mgPerDay: 1 },
  "barthel-adl-bands": { mode: "barthel", score: 60 },
  "kappas-prevalence-pabak": { a: 85, b: 5, c: 4, d: 6 },
  "kendall-w-concordance": { matrix: [[1, 2, 1], [2, 1, 2], [3, 3, 4], [4, 5, 3], [5, 4, 5], [6, 6, 6]] },
  "sirna-knockdown-transfect": { mode: "sirna-stock-nm-mix", finalNm: 25, wellVolMl: 0.5, wells: 12 },
  "cns-mpo-bbb-score": { mode: "pfizer-cns-mpo", clogP: 2.5, clogD: 1.8, mw: 350, tpsa: 65, hbd: 1, pKa: 7.5 },
  "savage-exponential-scores": { a: [1.2, 2.4, 3.1, 4.5, 5.2], b: [4.8, 6.9, 8.3, 11.2, 15.7] },
  "clsi-ep09-bias-limits": { ref: [50, 80, 100, 125, 160, 200], test: [51, 82, 103, 127, 165, 204], mdl: 125, cvPct: 3, teaPct: 15 },
  "mammalian-cho-transient": { mode: "pei-dna-complex-mix", cultureVolL: 1 },
  "ligand-efficiency-metrics": { mode: "le-be-sei-metrics", pIc50: 7.5, heavyAtoms: 25, mwDa: 350, tpsaA2: 75 },
  "hotelling-t2-paired-profile": { matrix: [[10, 14, 19], [12, 15, 21], [9, 13, 18], [11, 16, 22], [13, 17, 24], [10, 15, 20], [14, 18, 25]] },
  "sample-size-icc-precision": { iccTarget: 0.8, kRaters: 3, ciWidth: 0.2, iccNull: 0.5 },
  "digestion-trypsin-proteomics": { mode: "trypsin-ratio-prep", proteinUg: 100 },
  "pk-renal-dialysis-extract": { mode: "dialysis-extraction-cl", bloodFlowMlMin: 300, cArterial: 100, cVenous: 65 },
  "clsi-ep15-verification": { sRObs: 1.8, sRClaim: 1.5, sWlObs: 2.6, sWlClaim: 2.2, dfR: 20, dfWl: 20 },
  "bartlett-box-m-cov": {
    groups: [
      { name: "A", rows: [[1.0, 2.0], [1.2, 2.3], [0.9, 1.8], [1.1, 2.2], [1.3, 2.5]] },
      { name: "B", rows: [[2.0, 3.0], [2.4, 3.8], [1.8, 2.7], [2.2, 3.4], [2.5, 4.1]] },
    ],
  },
  "immunoprecipitation-bead-calc": { mode: "bead-slurry-capacity", antibodyUg: 4, capacityUgPerUlBeads: 2, slurryPct: 50 },
  "pk-hepatic-well-stirred": { mode: "well-stirred-clh", qhMlMinKg: 21, fuBlood: 0.1, clIntMlMinKg: 100 },
  "mantel-haenszel-breslow-day": {
    strata: [
      { name: "C1", a: 12, b: 8, c: 6, d: 14 },
      { name: "C2", a: 18, b: 12, c: 9, d: 21 },
      { name: "C3", a: 10, b: 15, c: 12, d: 5 },
    ],
  },
  "clsi-ep28-ref-interval": {
    values: [4.2, 4.5, 4.6, 4.8, 4.9, 5.0, 5.1, 5.1, 5.2, 5.3, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 6.0, 6.2, 6.8],
    refLow: 4.3,
    refHigh: 6.5,
  },
  "cell-transwell-migration": { mode: "transwell-seed-density", targetDensityPerCm2: 100000, stockCellsPerMl: 1000000 },
  "enzyme-progress-integrated": { mode: "substrate-depletion-pct", s0Um: 100, productFormedUm: 8 },
  "mantel-partial-three-matrix": {
    matrixA: [[0, 1, 2, 3], [1, 0, 1, 2], [2, 1, 0, 1], [3, 2, 1, 0]],
    matrixB: [[0, 1.2, 2.1, 2.9], [1.2, 0, 0.8, 2.2], [2.1, 0.8, 0, 1.1], [2.9, 2.2, 1.1, 0]],
    matrixC: [[0, 3, 1, 4], [3, 0, 2, 1], [1, 2, 0, 3], [4, 1, 3, 0]],
  },
  "power-two-rates-poisson": { lambda1: 0.5, lambda2: 0.8, alpha: 0.05, power: 0.8 },
  "flow-comp-beads-fmo": { mode: "antibody-cocktail-mix", samples: 10, ulPerTest: 5 },
  "pk-oral-flipflop-ka": { mode: "bateman-tmax-cmax", doseMg: 100, vdL: 20, kaPerHr: 1.2, kePerHr: 0.2 },
  "clsi-ep07-interference-bias": {
    pairs: [{ test: 10.2, control: 10.0 }, { test: 10.3, control: 10.1 }, { test: 9.9, control: 10.0 }, { test: 10.1, control: 10.0 }, { test: 10.0, control: 9.9 }],
    dMax: 0.5,
  },
  "lepage-location-scale": { x: [1, 2, 3, 4, 5, 6], y: [10, 11, 12, 13, 14, 15] },
  "ultrafiltration-mwco-conc": { mode: "fold-concentration", initialVolMl: 10, finalVolMl: 2, initialConcMgMl: 1 },
  "pk-biliary-enterohepatic": { mode: "ehr-fraction-auc", fractionBiliary: 0.5, fractionReabsorbed: 0.5 },
  "clsi-ep25-reagent-stability": {
    points: [{ time: 0, response: 100 }, { time: 3, response: 99.5 }, { time: 6, response: 99.1 }, { time: 9, response: 98.4 }, { time: 12, response: 97.9 }],
    driftLimit: 5,
    tTarget: 12,
  },
  "cucconi-location-scale": { x: [1, 2, 3, 4, 5, 6], y: [10, 11, 12, 13, 14, 15] },
  "cryostat-section-slide-plan": { mode: "block-section-count", blockDepthUm: 300 },
  "pk-brain-kp-uu-unbound": { mode: "kp-total-partition", aucBrain: 200, aucPlasma: 100 },
  "power-noninferiority-means": { sd: 10, marginDelta: 5, trueDiff: 0, alpha: 0.025, power: 0.8 },
  "conover-squared-ranks": { groups: [[10, 10.1, 9.9, 10.2, 9.8, 10], [1, 5, 10, 15, 20, 25]] },
  "gel-filtration-desalt-calc": { mode: "desalt-sample-load", sampleVolMl: 2 },
  "pk-pulmonary-inhaled-fp": { mode: "fine-particle-dose", emittedDoseUg: 100, fpfPct: 40 },
  "bartels-rank-randomness": { values: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
  "clsi-ep21-total-analytical-err": {
    pairs: Array.from({ length: 12 }, (_, i) => ({ candidate: 100 + (i % 3) - 1, comparative: 100 })),
    teaLimit: 2,
    mode: "absolute",
  },
  "chromatin-sonication-shearing": { mode: "sonication-cycles", cycles: 10 },
  "pk-urinary-excretion-fe": { mode: "renal-fraction-fe", aeInfMg: 60, doseMg: 100 },
  "pettitt-change-point-rank": { values: [1, 2, 1, 2, 1, 2, 10, 11, 10, 11, 10, 11] },
  "clsi-ep34-extended-dilution": {
    points: [{ observed: 98, expected: 100 }, { observed: 101, expected: 100 }, { observed: 99, expected: 100 }, { observed: 102, expected: 100 }],
    dilutionFactor: 10,
  },
  "atac-seq-tn5-transposase": { mode: "nuclei-count-scale", stockNucleiPerUl: 2500 },
  "pk-michaelis-menten-nonlinear": { mode: "nonlinear-css", doseRateMgDay: 300, vmaxMgDay: 500, kmMgL: 4 },
  "power-diagnostic-sens-spec": { sens: 0.9, spec: 0.85, prevalence: 0.2, halfWidth: 0.05 },
  "steel-dwass-all-pairs": { groups: [[1, 2, 3, 4, 5], [6, 7, 8, 9, 10], [20, 21, 22, 23, 24]] },
  "liposome-lnp-np-ratio-calc": { mode: "lnp-np-ratio", mrnaMassUg: 100, ionizableLipidMassUg: 1200, ionizableLipidMw: 660 },
  "vancomycin-auc-sawchuk": { mode: "sawchuk-ke-vd", doseMg: 1000, c1MgL: 30, c2MgL: 15, deltaTHr: 8 },
  "cox-stuart-trend-sign": { values: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] },
  "clsi-ep24-cutoff-utility": { tp: 90, fp: 10, fn: 10, tn: 90 },
  "immunofluorescence-coloc-calc": { mode: "airy-pinhole-um", wavelengthEmNm: 520, na: 1.4 },
  "aminoglycoside-hartford-pk": { mode: "hartford-dose-interval", weightKg: 70, crclMlMin: 80 },
  "fligner-policello-rank": { x: [1, 2, 3, 4, 6, 7], y: [5, 8, 9, 10, 11, 12] },
  "clsi-ep35-sample-matrix-eq": { pairs: [{ alternate: 101, reference: 100 }, { alternate: 99, reference: 100 }, { alternate: 100.5, reference: 100 }, { alternate: 99.5, reference: 100 }, { alternate: 100, reference: 100 }], allowablePct: 5 },
  "yeast-two-hybrid-mating": { mode: "y2h-mating-efficiency", diploidsPerMl: 5e6, baitPerMl: 1e8, preyPerMl: 5e7 },
  "phenytoin-sheiner-tozer-pk": { mode: "sheiner-tozer-corrected", measuredTotalMcgMl: 10, albuminGDl: 2.0 },
  "power-auc-hanley-mcneil": { auc0: 0.5, auc1: 0.75, ratio: 1 },
  "baumgartner-weiss-schindler": { x: [1.2, 1.8, 2.1, 2.4, 2.9, 3.1], y: [3.5, 4.0, 4.4, 4.9, 5.2, 5.8] },
  "comet-assay-dna-damage": { mode: "comet-tail-dna-pct", headIntensity: 750, tailIntensity: 250 },
  "digoxin-jelliffe-dosing": { mode: "digoxin-loading-dose", ibwKg: 70, crclMlMin: 60 },
  "epps-singleton-edf": { x: [1, 2, 3, 4, 5, 6, 7, 8], y: [10, 11, 12, 13, 14, 15, 16, 17] },
  "clsi-ep14-commutability": { pairs: [{ x: 10, y: 10.2 }, { x: 20, y: 19.8 }, { x: 30, y: 30.5 }, { x: 40, y: 39.6 }, { x: 50, y: 50.1 }, { x: 60, y: 60.4 }, { x: 70, y: 69.5 }, { x: 80, y: 80.3 }, { x: 90, y: 89.7 }, { x: 100, y: 100.2 }], xRm: 55, yRm: 55.2 },
  "southern-northern-probe-calc": { mode: "probe-melting-temp", gcPct: 50, lengthBp: 500 },
  "lithium-pk-dosing": { mode: "lithium-zermatten-cl", crclMlMin: 80 },
  "power-wilcoxon-noether": { pSuperiority: 0.7, ratio: 1 },
  "clsi-ep26-lot-reagent-verif": { pairs: [{ oldLot: 100, newLot: 100.8 }, { oldLot: 120, newLot: 120.5 }, { oldLot: 140, newLot: 141.1 }, { oldLot: 160, newLot: 160.2 }, { oldLot: 180, newLot: 180.9 }], criticalDiff: 5, repeatabilitySd: 1 },
  "pulse-field-gel-pfge-calc": { mode: "pfge-switch-time", minSizeKb: 40, maxSizeKb: 600 },
  "theophylline-pk-infusion": { mode: "theophylline-loading-dose", weightKg: 70 },
  "power-kappa-donner": { kappa0: 0.4, kappa1: 0.7, prevalence: 0.5 },
  "clsi-ep10-prelim-eval": { runs: [[50.1, 100.2, 10.1, 50.0, 49.9, 10.0, 9.9, 100.1, 99.8, 50.2]], lowTarget: 10, midTarget: 50, highTarget: 100 },
  "isothermal-lamp-primer-mix": { mode: "lamp-primer-mastermix", nReactions: 10 },
  "methotrexate-leucovorin-pk": { mode: "mtx-elimination-half-life", c1Um: 10, c2Um: 1, deltaTHr: 24 },
  "cochran-c-outlier-var": { groups: [[10, 11, 10, 9], [12, 11, 13, 12], [2, 10, 18, 26]] },
  "clsi-ep27-error-grid": { pairs: [{ ref: 65, test: 62 }, { ref: 95, test: 102 }, { ref: 140, test: 135 }, { ref: 210, test: 225 }, { ref: 300, test: 280 }] },
  "histology-paraffin-fixation": { mode: "formalin-fixation-time", thicknessMm: 4 },
  "carbamazepine-autoinduction-pk": { mode: "cbz-initial-vs-induced-cl", weightKg: 70 },
  "wilcoxon-pratt-zero": { pairs: [{ x: 10, y: 10 }, { x: 12, y: 10 }, { x: 15, y: 10 }, { x: 11, y: 10 }, { x: 14, y: 10 }, { x: 10, y: 10 }, { x: 13, y: 10 }] },
  "clsi-ep23-qc-plan-risk": { teaPct: 10, biasPct: 1, cvPct: 1.5 },
  "emsa-gel-shift-kd-calc": { mode: "emsa-bound-fraction", shiftedIntensity: 600, freeIntensity: 400 },
  "valproate-free-fraction-pk": { mode: "valproate-free-fraction", freeMcgMl: 10, totalMcgMl: 80 },
  "hartley-fmax-variance": { groups: [[10, 11, 10, 9], [12, 11, 13, 12], [2, 10, 18, 26]] },
  "clsi-ep37-commutable-rm": { pairs: [{ x: 10, y: 10.2 }, { x: 20, y: 19.8 }, { x: 30, y: 30.3 }, { x: 40, y: 39.7 }, { x: 50, y: 50.1 }, { x: 60, y: 60.2 }, { x: 70, y: 69.8 }, { x: 80, y: 80.1 }, { x: 90, y: 89.9 }, { x: 100, y: 100.2 }], xRm: 50, yRm: 50.3, maxAllowableC: 2 },
  "ribosome-profiling-rpkm": { mode: "ribo-translation-efficiency", rpfRpkm: 120, rnaRpkm: 40 },
  "tacrolimus-trough-pk": { mode: "tacrolimus-weight-dose", weightKg: 70 },
  "buishand-range-changepoint": { values: [10, 10.5, 9.8, 10.2, 10.1, 15.1, 14.9, 15.3, 15.0, 14.8] },
  "clsi-c28-partition-harris": { x: [10.0, 10.2, 9.8, 10.1, 9.9], y: [15.0, 15.3, 14.8, 15.2, 14.9] },
  "single-cell-multiplet-poisson": { mode: "sc-multiplet-rate", cellsLoaded: 10000 },
  "cyclosporine-c0-c2-pk": { mode: "csa-weight-dose", weightKg: 70 },
  "sn-qn-rousseeuw-scale": { values: [10, 11, 10.5, 9.8, 10.2, 10.1, 10.4, 9.9, 100] },
  "clsi-ep32-metrological-trace": { uCalPct: 1, uBiasPct: 0.5, uRwPct: 1.2 },
  "yeast-tetrad-dissection-calc": { mode: "tetrad-map-distance", pd: 60, npd: 4, t: 36 },
  "heparin-anti-xa-dosing": { mode: "ufh-bolus-infusion", weightKg: 70 },
  "tukey-trimean-midhinge": { values: [10, 12, 14, 16, 18, 20, 22, 24, 100] },
  "o-brien-rank-sum": {
    rows: [
      { group: 0, endpoints: [1, 2] },
      { group: 0, endpoints: [2, 1] },
      { group: 0, endpoints: [3, 3] },
      { group: 0, endpoints: [2, 2] },
      { group: 1, endpoints: [10, 12] },
      { group: 1, endpoints: [11, 10] },
      { group: 1, endpoints: [9, 13] },
      { group: 1, endpoints: [12, 11] },
    ],
  },
  "phage-lambda-packaging-calc": { mode: "lambda-pfu-titer", plaques: 120, dilutionFactor: 1e6 },
  "warfarin-inr-maintenance": { mode: "warfarin-weekly-adj-pct", currentWeeklyMg: 35, measuredInr: 1.7 },
  "klotz-normal-scores-scale": { groupX: [9.8, 10.0, 10.1, 9.9, 10.2, 10.0], groupY: [2.0, 18.0, 4.0, 16.0, 1.0, 19.0] },
  "clsi-ep30-commutable-cal": { calTarget: 100, calMeasured: 101.2, predFromPatients: 100.5, uCal: 0.4, allowableBias: 2.0 },
  "dna-footprinting-dnase-calc": { mode: "probe-specific-activity", countsCpm: 200000, probeFmol: 100 },
  "sirolimus-everolimus-pk": { mode: "mtor-start-dose", weightKg: 70 },
  "spearman-footrule-rank": { x: [1, 2, 3, 4, 5, 6, 7, 8], y: [1, 2, 3, 4, 5, 6, 7, 8] },
  "clsi-ep29-traceability": { uRw: 1.5, uCal: 0.8, uBias: 0.6, tea: 5.0 },
  "crispr-prime-peg-rna-calc": { mode: "pegrna-pbs-rtt-tm", pbsLen: 13, pbsGcPct: 50, rttLen: 16 },
  "voriconazole-cyp2c19-pk": { mode: "vori-start-dose", weightKg: 70 },
  "abbe-von-neumann-ratio": { values: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
  "blomqvist-beta-medial": { x: [1, 2, 3, 4, 5, 6, 7, 8], y: [2, 3, 4, 5, 6, 7, 8, 9] },
  "cut-and-run-tag-calc": { mode: "cutrun-reaction-mix", samples: 8 },
  "busulfan-auc-conditioning": { mode: "bu-start-dose", weightKg: 70 },
  "doornik-hansen-normality": { values: [1, 1, 1, 1, 2, 2, 3, 10, 25, 50] },
  "clsi-ep39-surrogate-sample": { nativePredicted: 100, surrogateMeasured: 102.5, allowablePctBias: 5.0 },
  "long-read-n50-nanopore": { mode: "longread-n50-summary", lengthsBp: [1000, 2000, 5000, 8000, 12000] },
  "linezolid-tdm-pk": { mode: "lzd-start-dose", weightKg: 70 },
  "kendall-tau-a-exact": { x: [1, 2, 3, 4, 5, 6, 7, 8], y: [2, 4, 5, 7, 9, 11, 13, 15] },
  "clsi-ep31-verification": { ref: [100, 120, 140, 160, 180, 200], test: [101, 119, 142, 161, 179, 202] },
  "in-situ-hybridization-ish": { mode: "ish-probe-dilution", stockNm: 1000, targetNm: 50, finalVolUl: 200 },
  "mycophenolate-mpa-auc": { mode: "mpa-lss-auc", c0MgL: 2.0, c05MgL: 8.0, c2MgL: 6.0 },
  "lilliefors-ks-normal": { values: [1, 1, 1, 2, 2, 2, 3, 10, 40, 100] },
  "clsi-ep16-uncertainty": { cvI: 5.0, cvG: 10.0, teaPct: 15.0, measuredCv: 2.0, measuredBiasPct: 1.5 },
  "clip-seq-crosslink-calc": { mode: "clip-rnase-dilution", stockUnitsPerUl: 100, targetUnitsPerUl: 0.5 },
  "amikacin-interval-pk": { mode: "amik-start-dose", weightKg: 70 },
  "kolmogorov-smirnov-two": { groupX: [1, 2, 3, 4, 5, 6], groupY: [10, 11, 12, 13, 14, 15] },
  "clsi-ep19-method-eval": { measuredMean: 102, referenceMean: 100, sd: 2.0, teaPct: 10.0 },
  "hi-c-contact-matrix-calc": { mode: "hic-matrix-bins", genomeMb: 3000, binKb: 100 },
  "meropenem-extended-infusion": { mode: "mero-ft-mic", doseMg: 1000 },
  "brier-skill-score": { probs: [0.9, 0.8, 0.7, 0.2, 0.1, 0.3], outcomes: [1, 1, 1, 0, 0, 0] },
  "westgard-multi-rule-qc": { zScores: [0.2, -0.5, 1.1, 2.3, 2.5, -0.1] },
  "spatial-visium-spot-calc": { mode: "visium-spot-coverage", tissueAreaMm2: 25 },
  "ganciclovir-valganciclovir-pk": { mode: "ganc-iv-weight", weightKg: 70 },
  "ewma-control-limits": { values: [10, 10.2, 10.5, 11.2, 12.8, 14.5, 15.0] },
  "clsi-ep22-risk-mitigation": { severity: 4, occurrence: 4, detection: 3, occMitigated: 2, detMitigated: 2 },
  "rna-scope-smfish-calc": { mode: "rnascope-probe-mix", slides: 8 },
  "colistin-cba-pk-dosing": { mode: "colistin-load-cba", weightKg: 70 },
  "terry-hoeffding-scores": { groupA: [10.2, 11.4, 12.1, 13.0, 13.8], groupB: [7.5, 8.1, 8.9, 9.2, 9.8] },
  "clsi-ep18-risk-control": { severity: 4, occurrenceProb: 0.2, harmProb: 0.5, detectionEfficacy: 0.8 },
  "merfish-seqfish-panel": { mode: "merfish-codebook", nBits: 16, targetGenes: 50 },
  "posaconazole-itraconazole-pk": { mode: "posaconazole-trough", cminMgL: 1.2, indication: "treatment" },
  "bowman-shenton-normality": { values: [1.2, 1.8, 2.1, 2.0, 2.3, 1.9, 2.2, 2.4, 1.7, 2.5] },
  "tarone-ware-logrank": { rows: [{ time: 2, status: 1, group: 0 }, { time: 4, status: 1, group: 0 }, { time: 5, status: 1, group: 0 }, { time: 6, status: 0, group: 0 }, { time: 8, status: 1, group: 1 }, { time: 10, status: 1, group: 1 }, { time: 12, status: 0, group: 1 }, { time: 14, status: 1, group: 1 }] },
  "riboseq-codon-periodicity": { mode: "riboseq-frame-periodicity", frame0: 720, frame1: 150, frame2: 130 },
  "cefepime-pkpd-ft-mic": { mode: "cefepime-ft-mic", doseMg: 2000, intervalHr: 8, infusionHr: 3, crclMlMin: 80, weightKg: 70, micMgL: 8 },
  "henze-zirkler-normality": { matrix: [[1.2, 2.1], [1.5, 2.4], [1.8, 2.9], [2.1, 3.0], [2.4, 3.5], [1.9, 2.7], [2.6, 3.8], [1.4, 2.0]] },
  "peto-prentice-logrank": { rows: [{ time: 2, status: 1, group: 0 }, { time: 4, status: 1, group: 0 }, { time: 5, status: 1, group: 0 }, { time: 6, status: 0, group: 0 }, { time: 8, status: 1, group: 1 }, { time: 10, status: 1, group: 1 }, { time: 12, status: 0, group: 1 }, { time: 14, status: 1, group: 1 }] },
  "mnase-seq-nucleosome": { mode: "mnase-mono-fraction", monoReads: 7500, totalReads: 10000 },
  "daptomycin-auc-pk-dosing": { mode: "daptomycin-auc-mic", c1MgL: 60, c2MgL: 20, deltaTHr: 12, micMgL: 0.5 },
  "royston-mvn-normality": { matrix: [[1.2, 2.1], [1.5, 2.4], [1.8, 2.9], [2.1, 3.0], [2.4, 3.5], [1.9, 2.7], [2.6, 3.8], [1.4, 2.0]] },
  "bhattacharyya-distance-calc": { groupA: [10.0, 10.5, 11.2, 10.8, 11.0], groupB: [13.0, 13.4, 12.8, 13.6, 13.1] },
  "gro-seq-nascent-rna": { mode: "gro-pausing-index", promoterRpkm: 18, bodyRpkm: 4 },
  "piperacillin-tazo-pkpd": { mode: "piptazo-ft-mic", doseG: 4.5, intervalHr: 8, infusionHr: 4, crclMlMin: 80, weightKg: 70, micMgL: 16 },
  "gehan-breslow-wilcoxon": { rows: [{ time: 2, status: 1, group: 0 }, { time: 4, status: 1, group: 0 }, { time: 5, status: 1, group: 0 }, { time: 6, status: 0, group: 0 }, { time: 8, status: 1, group: 1 }, { time: 10, status: 1, group: 1 }, { time: 12, status: 0, group: 1 }, { time: 14, status: 1, group: 1 }] },
  "hellinger-distance-calc": { distP: [10, 20, 30, 40], distQ: [40, 30, 20, 10] },
  "rip-seq-rna-ip-calc": { mode: "rip-fold-enrichment", ipSignal: 80, iggSignal: 10 },
  "flucytosine-tdm-pk": { mode: "flucytosine-peak-check", peakMgL: 55 },
  "wasserstein-1d-distance": { groupA: [1, 2, 3, 4, 5], groupB: [4, 5, 6, 7, 8] },
  "clsi-ep20-error-budget": { teaPct: 10, cvPct: 2, biasPct: 1.5, preAnalyticPct: 1 },
  "pro-seq-runon-calc": { mode: "proseq-biotin-ntp", nReactions: 6 },
  "isoniazid-rifampin-tdm": { mode: "inh-c2hr-check", c2hrMgL: 4.5 },
  "jensen-shannon-divergence": { distP: [10, 20, 30, 40], distQ: [40, 30, 20, 10] },
  "clsi-ep33-drift-verify": { values: [100, 100.5, 101, 101.2, 101.8, 102] },
  "cageseq-tss-enrichment": { mode: "cage-tss-enrichment", promoterDensity: 25, bgDensity: 4 },
  "ceftazidime-avibactam-pk": { mode: "cazavi-ft-mic", doseG: 2.5, intervalHr: 8, infusionHr: 2, crclMlMin: 70, weightKg: 70, micMgL: 8 },
  "energy-distance-two-sample": { groupA: [1, 2, 3, 4, 5], groupB: [5, 6, 7, 8, 9] },
  "total-variation-distance": { distP: [10, 20, 30, 40], distQ: [40, 30, 20, 10] },
  "damid-seq-lamina-calc": { mode: "damid-enrichment", damPoi: 40, damOnly: 10 },
  "ethambutol-pyrazinamide-pk": { mode: "emb-c2hr-check", c2hrMgL: 4 },
  "kullback-leibler-discrete": { distP: [10, 20, 30, 40], distQ: [40, 30, 20, 10] },
  "mmd-rbf-two-sample": { groupA: [1, 2, 3, 4, 5], groupB: [5, 6, 7, 8, 9] },
  "brdu-seq-replication-calc": { mode: "repliseq-el-ratio", earlyReads: 400, lateReads: 100 },
  "aztreonam-renal-pkpd": { mode: "aztreonam-ft-mic", doseG: 2, intervalHr: 8, infusionHr: 2, crclMlMin: 70, weightKg: 70, micMgL: 4 },
  "cochran-armitage-exact": { rows: [{ score: 0, cases: 5, controls: 45 }, { score: 1, cases: 12, controls: 38 }, { score: 2, cases: 22, controls: 28 }, { score: 3, cases: 30, controls: 20 }] },
  "chi-square-divergence": { distP: [10, 20, 30, 40], distQ: [40, 30, 20, 10] },
  "chrip-seq-rna-chromatin": { mode: "chirp-probe-tiling", rnaLengthNt: 2000 },
  "ertapenem-renal-pkpd": { mode: "ertapenem-ft-mic", doseMg: 1000, intervalHr: 24, infusionHr: 0.5, crclMlMin: 60, weightKg: 70, micMgL: 0.5 },
  "renyi-entropy-discrete": { weights: [10, 20, 30, 40], alpha: 2 },
  "clsi-ep08-linearity-check": { pairs: [{ x: 10, y: 20.1 }, { x: 20, y: 40.0 }, { x: 40, y: 79.8 }, { x: 80, y: 160.2 }] },
  "drp-seq-rna-pol-calc": { mode: "drb-elongation-rate", distanceKb: 60, timeMin: 20 },
  "ceftolozane-tazo-pkpd": { mode: "ceftolo-ft-mic", doseG: 3, intervalHr: 8, infusionHr: 1, crclMlMin: 70, weightKg: 70, micMgL: 4 },
  "tsallis-entropy-discrete": { weights: [10, 20, 30, 40], q: 1.5 },
  "jeffreys-divergence-calc": { distP: [10, 20, 30, 40], distQ: [40, 30, 20, 10] },
  "tt-seq-nascent-calc": { mode: "ttseq-4su-pulse", cultureMl: 10 },
  "teicoplanin-trough-pk": { mode: "teico-loading-dose", weightKg: 70 },
  "alpha-divergence-discrete": { distP: [10, 20, 30, 40], distQ: [25, 25, 25, 25], alpha: 0.5 },
  "chao1-richness-estimator": { counts: [1, 1, 1, 1, 2, 2, 5, 12, 28] },
  "slam-seq-t2c-calc": { mode: "slam-4su-mix", cultureMl: 10 },
  "micafungin-pk-dosing": { mode: "micafungin-indication-dose", weightKg: 70 },
  "renyi-divergence-discrete": { distP: [10, 20, 30, 40], distQ: [25, 25, 25, 25], alpha: 2 },
  "morisita-horn-overlap": { sampleA: [10, 20, 30, 40], sampleB: [12, 18, 32, 38] },
  "bru-seq-pulse-calc": { mode: "bru-pulse-mix", cultureMl: 10 },
  "anidulafungin-pk-dosing": { mode: "anidulafungin-dose", indication: "candidemia" },
  "tsallis-divergence-discrete": { distP: [10, 20, 30, 40], distQ: [25, 25, 25, 25], q: 1.5 },
  "good-turing-coverage": { counts: [1, 1, 2, 5, 11, 30, 50] },
  "drip-seq-rloop-calc": { mode: "drip-ip-mix", dnaUg: 4.4 },
  "caspofungin-pk-dosing": { mode: "caspofungin-adult-dose", childPugh: "A" },
  "berger-parker-dominance": { counts: [50, 20, 15, 10, 5] },
  "canberra-distance-calc": { vecA: [1, 2, 3, 0], vecB: [2, 2, 6, 0] },
  "medip-seq-ip-calc": { mode: "medip-ab-mix", dnaUg: 1 },
  "trimethoprim-smx-pk": { mode: "tmpsmx-weight-dose", weightKg: 64 },
  "pielou-evenness-calc": { counts: [25, 25, 25, 25] },
  "cosine-similarity-calc": { vecA: [1, 2, 3], vecB: [2, 4, 6] },
  "hmedip-seq-5hmc-calc": { mode: "hmedip-ab-mix", dnaUg: 2 },
  "metronidazole-pk-dosing": { mode: "metro-regimen", indication: "anaerobic" },
  "margalef-menhinick-richness": { counts: [10, 20, 30, 40] },
  "sorensen-dice-overlap": { sampleA: [10, 20, 0, 10], sampleB: [10, 10, 20, 0] },
  "em-seq-conversion-calc": { mode: "emseq-master-mix", nSamples: 10 },
  "doxycycline-pk-dosing": { mode: "doxy-regimen", indication: "adult" },
  "gini-simpson-index": { counts: [25, 25, 25, 25] },
  "chebyshev-distance-calc": { vecA: [1, 2, 3], vecB: [1, 5, 2] },
  "oxbs-seq-5mc-calc": { mode: "oxbs-oxidation-mix", nSamples: 10 },
  "clindamycin-pk-dosing": { mode: "clinda-dose", weightKg: 70 },
  "ochiai-similarity-index": { sampleA: [1, 1, 0, 1], sampleB: [1, 0, 1, 1] },
  "kulczynski-similarity-calc": { sampleA: [10, 20, 0], sampleB: [10, 10, 20] },
  "rrbs-seq-digest-calc": { mode: "rrbs-mspi-digest", dnaNg: 1000 },
  "tigecycline-pk-dosing": { mode: "tige-regimen", modeName: "standard" },
  "simpson-evenness-calc": { counts: [25, 25, 25, 25] },
  "manhattan-distance-calc": { vecA: [1, 2, 3], vecB: [2, 4, 6] },
  "wgbs-seq-depth-calc": { mode: "wgbs-reads-needed", targetCov: 30 },
  "tedizolid-pk-dosing": { mode: "tedi-regimen", route: "iv" },
  "brillouin-diversity-calc": { counts: [10, 10, 10, 10] },
  "heip-evenness-calc": { counts: [25, 25, 25, 25] },
  "tab-seq-5hmc-calc": { mode: "tabseq-beta-gt-mix", nSamples: 10 },
  "minocycline-pk-dosing": { mode: "mino-regimen", indication: "standard" },
  "mcintosh-diversity-calc": { counts: [25, 25, 25, 25] },
  "camargo-evenness-calc": { counts: [25, 25, 25, 25] },
  "par-clip-t2c-calc": { mode: "parclip-4su-pulse", cultureMl: 10 },
  "fidaxomicin-pk-dosing": { mode: "fidaxo-regimen", regimen: "standard" },
  "rarefaction-expected-richness": { counts: [10, 20, 30, 40], subsampleM: 50 },
  "jackknife1-richness-est": { counts: [1, 1, 2, 5, 10], nSamples: 10 },
  "eclip-seq-input-calc": { mode: "eclip-uv-254", targetMjCm2: 400 },
  "nitrofurantoin-renal-pk": { mode: "nitro-regimen", formulation: "macrobid" },
  "fisher-alpha-diversity": { counts: [40, 20, 10, 5, 3, 2] },
  "chao2-incidence-richness": { sObs: 20, q1: 6, q2: 2, nSamples: 10 },
  "iclip-seq-cdna-calc": { mode: "iclip-uv-254", targetMjCm2: 150 },
  "fosfomycin-uti-pk": { mode: "fosfo-regimen", regimen: "oral_single" },
  "smith-wilson-evenness": { abundances: [10, 10, 10, 10] },
  "jackknife2-richness-est": { sObs: 20, q1: 6, q2: 2, nSamples: 10 },
  "nomeseq-gpcc-calc": { mode: "nome-mcvipi-mix", nSamples: 4 },
  "dalbavancin-pk-dosing": { mode: "dalba-regimen", regimen: "single_dose" },
  "hurlbert-pie-calc": { counts: [10, 20, 30, 40] },
  "ace-richness-est": { counts: [1, 1, 2, 2, 3, 5, 12, 25, 40] },
  "merip-m6a-peak-calc": { mode: "merip-frag-mix", nSamples: 4 },
  "oritavancin-pk-dosing": { mode: "orita-regimen", product: "orbactiv" },
  "bulla-evenness-calc": { abundances: [10, 10, 10, 10] },
  "ice-incidence-est": { incidences: [1, 1, 2, 2, 3, 5, 11, 12], nSamples: 12 },
  "ac4c-seq-red-calc": { mode: "ac4c-red-mix", nSamples: 4 },
  "rifaximin-he-pk": { mode: "rifax-regimen", indication: "he" },
  "sheldon-evenness-calc": { abundances: [10, 10, 10, 10] },
  "whittaker-beta-div": { gamma: 24, siteAlphas: [10, 12, 14] },
  "psiseq-cmc-calc": { mode: "psi-cmc-mix", nSamples: 4 },
  "telavancin-renal-pk": { mode: "tela-weight-dose", weightKg: 75 },
  "alatalo-evenness-calc": { abundances: [10, 10, 10, 10] },
  "harrison-beta-turn": { gamma: 24, siteAlphas: [10, 12, 14] },
  "m1a-seq-rt-calc": { mode: "m1a-dimroth-mix", nSamples: 4 },
  "plazomicin-tdm-pk": { mode: "plazo-dose", weightKg: 70 },
  "molinari-evenness-calc": { abundances: [10, 10, 10, 10] },
  "williams-beta-turn": { gamma: 24, siteAlphas: [10, 12, 14] },
  "m7g-seq-alk-calc": { mode: "m7g-red-mix", nSamples: 4 },
  "eravacycline-pk-dosing": { mode: "erava-dose", weightKg: 70 },
  "kvalseth-evenness-calc": { abundances: [10, 10, 10, 10] },
  "lennon-beta-sim": { aShared: 6, bUnique: 2, cUnique: 4 },
  "inosine-seq-ice-calc": { mode: "ice-cyano-mix", nSamples: 4 },
  "omadacycline-pk-dosing": { mode: "omada-regimen", regimen: "absssi_po_only" },
  "routledge-beta-div": { totalSpeciesS: 10, overlapPairsR: 15 },
  "baselga-beta-nes": { aShared: 6, bUnique: 2, cUnique: 6 },
  "hm5c-seq-bs-calc": { mode: "hm5c-oxbs-mix", nSamples: 4 },
  "lefamulin-pk-dosing": { mode: "lefa-regimen", route: "iv_cabp" },
  "cody-beta-turn": { gains: 6, losses: 4 },
  "pianka-niche-overlap": { groupA: [10, 20, 30], groupB: [10, 20, 30] },
  "m6am-seq-calc": { mode: "m6am-fto-mix", nSamples: 4 },
  "bedaquiline-pk-dosing": { mode: "bedaq-regimen", phase: "loading" },
  "schoener-niche-overlap": { groupA: [10, 20, 30], groupB: [10, 20, 30] },
  "renkonen-percent-sim": { groupA: [10, 20, 30], groupB: [10, 20, 30] },
  "f5c-seq-red-calc": { mode: "f5c-redbs-mix", nSamples: 4 },
  "delamanid-pk-dosing": { mode: "dela-regimen", band: "adult" },
  "steinhaus-sim-calc": { groupA: [10, 20, 30], groupB: [10, 20, 30] },
  "patten-evenness-calc": { counts: [10, 10, 10, 10] },
  "f5u-seq-calc": { mode: "f5u-label-mix", nSamples: 4 },
  "pretomanid-pk-dosing": { mode: "preto-regimen", regimen: "bpal" },
  "chord-distance-calc": { groupA: [10, 20, 30], groupB: [10, 20, 30] },
  "ruzicka-sim-calc": { groupA: [10, 20, 30], groupB: [10, 20, 30] },
  "taps-seq-5mc-calc": { mode: "taps-borane-mix", nSamples: 4 },
  "clofazimine-pk-dosing": { mode: "clofa-regimen", indication: "mdr_tb" },
  "tanimoto-sim-calc": { groupA: [10, 20, 30], groupB: [10, 20, 30] },
  "czekanowski-sim-calc": { groupA: [10, 20, 30], groupB: [10, 20, 30] },
  "glc-seq-5hmc-calc": { mode: "glc-bgt-mix", nSamples: 4 },
  "cycloserine-pk-dosing": { mode: "cyc-weight-dose", weightKg: 60 },
  "magurran-alpha-div": { counts: [2, 5, 10, 20, 40, 80] },
  "simberloff-rarefaction": { counts: [50, 30, 15, 5], m: 40 },
  "dnam-mod-enrichment": { mode: "dnam-ip-mix", nSamples: 4 },
  "ethionamide-pk-dosing": { mode: "eth-weight-dose", weightKg: 60 },
  "rao-quadratic-entropy": { abundances: [10, 20, 30] },
  "jaccard-beta-turn": { sharedA: 10, uniqueB: 4, uniqueC: 2 },
  "bis-seq-methyl-qc": { mode: "bis-conv-mix", nSamples: 4 },
  "prothionamide-pk-dosing": { mode: "pro-weight-dose", weightKg: 60 },
  "horn-overlap-index": { groupA: [10, 20, 30], groupB: [10, 20, 30] },
  "soergel-distance-calc": { groupA: [10, 20, 30], groupB: [10, 20, 30] },
  "dip-seq-5hmc-calc": { mode: "dip-label-mix", nSamples: 4 },
  "terizidone-pk-dosing": { mode: "trz-weight-dose", weightKg: 60 },
  "kulczynski-dist-calc": { groupA: [10, 20, 30], groupB: [10, 20, 30] },
  "mountford-sim-calc": { a: 10, b: 8, j: 4 },
  "smf-seq-footprint-calc": { mode: "smf-mtase-mix", nSamples: 4 },
  "capreomycin-pk-dosing": { mode: "cap-weight-dose", weightKg: 60 },
  "bray-curtis-dissim": { groupA: [10, 20, 30], groupB: [10, 20, 30] },
  "sorensen-beta-turn": { sharedA: 10, uniqueB: 4, uniqueC: 2 },
  "chip-exo-peak-calc": { mode: "exo-digest-mix", nSamples: 4 },
  "kanamycin-tb-pk-dosing": { mode: "kan-weight-dose", weightKg: 60 },
  "dice-distance-calc": { sharedA: 10, uniqueB: 2, uniqueC: 4 },
  "gowers-distance-calc": { groupA: [10, 20, 30], groupB: [12, 24, 25], ranges: [20, 40, 50] },
  "damid-seq-enrich-calc": { mode: "dam-dpni-mix", nSamples: 4 },
  "pas-tb-pk-dosing": { mode: "pas-packet-dose", weightKg: 60 },
  "rogers-tanimoto-sim": { a: 10, b: 2, c: 2, d: 6 },
  "russel-rao-sim": { a: 10, b: 2, c: 2, d: 6 },
  "mnase-seq-nuc-calc": { mode: "mnase-digest-mix", nSamples: 4 },
  "moxifloxacin-tb-pk-dosing": { mode: "mox-tb-regimen", doseMg: 400 },
  "sokal-michener-sim": { a: 10, b: 2, c: 2, d: 6 },
  "yule-q-association": { a: 10, b: 2, c: 2, d: 6 },
  "chip-seq-peak-qc": { mode: "chip-ip-mix", nSamples: 4 },
  "levofloxacin-tb-pk-dosing": { mode: "lev-tb-regimen", weightKg: 60 },
  "sokal-sneath-sim": { a: 10, b: 2, c: 3 },
  "phi-binary-corr": { a: 10, b: 2, c: 2, d: 6 },
  "cutntag-peak-qc": { mode: "cnt-tag-mix", nSamples: 4 },
  "pyz-tb-pk-dosing": { mode: "pyz-weight-dose", weightKg: 60 },
  "baroni-urbani-buser": { a: 10, b: 2, c: 2, d: 6 },
  "hamann-sim-calc": { a: 10, b: 2, c: 2, d: 6 },
  "faire-seq-enrich-calc": { mode: "faire-pc-mix", nSamples: 4 },
  "rifabutin-tb-pk-dosing": { mode: "rbt-cyp-dose", cypMode: "none" },
  "ochiai-binary-sim": { a: 9, b: 7, c: 7 },
  "jaccard-binary-dist": { a: 10, b: 4, c: 6 },
  "dnase-hs-peak-qc": { mode: "dhs-digest-mix", nSamples: 4 },
  "rifapentine-tb-pk-dosing": { mode: "rpn-regimen", regimen: "3hp" },
  "yule-y-colligation": { a: 9, b: 1, c: 1, d: 9 },
  "sokal-sneath2-sim": { a: 8, b: 2, c: 2, d: 6 },
  "atac-mito-qc-calc": { mode: "atm-tn5-mix", nSamples: 4 },
  "ethambutol-tb-pk-dosing": { mode: "emb-weight-dose", weightKg: 60 },
  "kulczynski-binary-sim": { a: 12, b: 4, c: 8 },
  "braun-blanquet-sim": { a: 12, b: 4, c: 8 },
  "pro-seq-pause-qc": { mode: "prp-runon-mix", nSamples: 4 },
  "isoniazid-tb-pk-dosing": { mode: "inh-weight-dose", weightKg: 60 },
  "simpson-beta-div": { a: 8, b: 2, c: 6 },
  "anderberg-dissim": { a: 12, b: 2, c: 2 },
  "gro-seq-runon-qc": { mode: "gro-runon-mix", nSamples: 4 },
  "rifampin-tb-pk-dosing": { mode: "rif-weight-dose", weightKg: 60 },
  "forbes-assoc-index": { a: 12, b: 4, c: 4, d: 20 },
  "sokal-sneath4-sim": { a: 9, b: 1, c: 1, d: 9 },
  "tt-seq-labeling-qc": { mode: "tts-4su-mix", nSamples: 4 },
  "streptomycin-tb-pk-dosing": { mode: "stm-weight-dose", weightKg: 60 },
  "michael-binary-sim": { a: 10, b: 2, c: 2, d: 10 },
  "cole-assoc-index": { a: 9, b: 1, c: 1, d: 9 },
  "net-seq-pol2-qc": { mode: "net-ip-mix", nSamples: 4 },
  "amikacin-ntm-pk-dosing": { mode: "amk-ntm-dose", weightKg: 60 },
  "sokal-sneath5-sim": { a: 9, b: 1, c: 1, d: 9 },
  "peirce-skill-index": { a: 18, b: 2, c: 2, d: 18 },
  "slam-seq-conv-qc": { mode: "slm-iaa-mix", nSamples: 4 },
  "clarithromycin-ntm-pk-dosing": { mode: "clr-ntm-dose", weightKg: 65 },
  "gilbert-skill-index": { a: 18, b: 2, c: 2, d: 18 },
  "heidke-skill-index": { a: 18, b: 2, c: 2, d: 18 },
  "icshape-rna-qc": { mode: "ics-nai-mix", nSamples: 4 },
  "azithromycin-ntm-pk-dosing": { mode: "azm-ntm-dose", regimen: "tiw" },
  "doolittle-skill-index": { a: 18, b: 2, c: 2, d: 18 },
  "sokal-sneath3-sim": { a: 16, b: 2, c: 2, d: 16 },
  "start-seq-tss-qc": { mode: "sts-prep-mix", nSamples: 4 },
  "imipenem-ntm-pk-dosing": { mode: "ipm-ntm-dose", doseLevel: "1000mg_q12h" },
  "pipette-accuracy-qc": { mode: "pip-accuracy", nominalUl: 100, meanUl: 99.2, sdUl: 0.4, tolerancePct: 1 },
  "aliquot-freeze-thaw-planner": { mode: "ali-plan", totalMl: 10, aliquotMl: 0.5, overagePct: 10 },
  "conductivity-tds-water-qc": { mode: "con-tds", conductivityUsCm: 2, tdsFactor: 0.5 },
  "balance-minimum-weight-qc": { mode: "bal-min-weight", repeatabilitySdMg: 0.1, tolerancePct: 0.1 },
  "auc-dose-clearance-check": { mode: "auc-from-dose", doseMg: 500, clearanceLh: 5 },
  "tablet-splitting-dose-check": { mode: "tab-split-dose", tabletMg: 10, fraction: 0.5, targetMg: 5 },
  "dose-banding-check": { mode: "ban-nearest", calculatedMg: 725, bandStepMg: 50 },
  "vial-wastage-check": { mode: "via-vials", doseMg: 350, vialMg: 500, patients: 4 },
  "mean-arterial-pressure-check": { mode: "map-calc", systolicMmHg: 120, diastolicMmHg: 80 },
  "urine-output-oliguria-check": { mode: "uri-rate", volumeMl: 240, hours: 6, weightKg: 70 },
  "bmi-adult-class-check": { mode: "bmi-calc", weightKg: 70, heightCm: 175 },
  "oxygenation-index-check": { mode: "oxy-sf-ratio", spo2Pct: 94, fio2Pct: 40 },
  "diagnostic-likelihood-ratio-check": { mode: "dlr-ratios", sensitivityPct: 90, specificityPct: 95 },
  "coefficient-variation-check": { mode: "cvv-cv", mean: 100, sd: 5 },
  "percent-change-fold-check": { mode: "pcf-change", baseline: 50, followUp: 75 },
  "zscore-reference-check": { mode: "zsc-z", value: 115, referenceMean: 100, referenceSd: 15 },
  "agar-plate-colony-count-check": { mode: "agc-cfu", colonies: 85, dilutionFactor: 10000, volumeMl: 0.1 },
  "stock-solution-dilution-check": { mode: "stk-volume", stockConc: 100, targetConc: 10, targetVolumeMl: 50 },
  "solute-molarity-mass-check": { mode: "smm-mass", molarityMolL: 0.1, molecularWeight: 58.44, volumeL: 1 },
  "percent-solution-wv-check": { mode: "psw-mgml", percentWv: 5 },
  "drop-factor-check": { mode: "drp-drops", volumeMl: 500, hours: 4, dropFactor: 20 },
  "half-life-decay-check": { mode: "hld-remaining", initialAmount: 100, halfLifeHours: 6, elapsedHours: 12 },
  "loading-dose-vd-check": { mode: "ldv-dose", vdL: 50, targetMgL: 10 },
  "maintenance-dose-rate-check": { mode: "mdr-rate", clearanceLh: 5, targetMgL: 10 },
  "body-surface-area-check": { mode: "bsa-mosteller", heightCm: 175, weightKg: 70 },
  "ideal-body-weight-check": { mode: "ibw-devine", heightCm: 175, baseKg: 50 },
  "waist-height-ratio-check": { mode: "wht-ratio", waistCm: 80, heightCm: 175 },
  "basal-metabolic-rate-check": { mode: "bmr-mifflin", weightKg: 70, heightCm: 175, ageYears: 30, sexConstant: 5 },
  "odds-ratio-2x2-check": { mode: "orr-or", a: 30, b: 70, c: 20, d: 80 },
  "risk-difference-nnt-check": { mode: "rdn-rd", controlPct: 20, treatmentPct: 10 },
  "pooled-variance-check": { mode: "plv-pooled", sd1: 10, n1: 30, sd2: 12, n2: 30 },
  "confidence-interval-mean-check": { mode: "cim-ci", mean: 100, sd: 15, n: 36, zValue: 1.96 },
  "centrifuge-rcf-rpm-check": { mode: "crc-rcf", radiusCm: 10, rpm: 3000 },
  "beer-lambert-absorbance-check": { mode: "bla-abs", molarAbsorptivity: 10000, concentrationM: 0.00005, pathLengthCm: 1 },
  "pcr-mastermix-volume-check": { mode: "pmv-total", volumePerReactionUl: 20, reactions: 24, overagePercent: 10 },
  "titration-molarity-check": { mode: "tit-molarity", titrantMolarity: 0.1, titrantVolumeMl: 25, analyteVolumeMl: 20 },
  "infusion-rate-mlhr-check": { mode: "ifr-rate", volumeMl: 500, durationHours: 4 },
  "dose-per-kg-check": { mode: "dpk-total", doseMgPerKg: 15, weightKg: 70 },
  "extraction-ratio-check": { mode: "exr-ratio", inletConcentration: 100, outletConcentration: 40 },
  "therapeutic-index-check": { mode: "thi-index", td50: 100, ed50: 10 },
  "corrected-calcium-check": { mode: "cca-corrected", measuredCalciumMgDl: 8.5, albuminGDl: 2.5 },
  "corrected-sodium-glucose-check": { mode: "csn-corrected", measuredSodiumMeqL: 130, glucoseMgDl: 400 },
  "cardiac-output-stroke-volume-check": { mode: "cos-output", strokeVolumeMl: 70, heartRateBpm: 72 },
  "target-heart-rate-check": { mode: "thr-target", ageYears: 40, intensityPercent: 70 },
  "standard-error-mean-check": { mode: "sem-sem", standardDeviation: 15, sampleSize: 25 },
  "percent-error-check": { mode: "per-error", experimentalValue: 95, trueValue: 100 },
  "weighted-mean-check": { mode: "wme-mean", value1: 80, weight1: 2, value2: 90, weight2: 3 },
  "linear-interpolation-check": { mode: "lin-y", x1: 0, y1: 10, x2: 10, y2: 30, x: 5 },
  "cell-seeding-density-check": { mode: "csd-cells", densityCellsPerCm2: 20000, areaCm2: 9.6 },
  "dna-amount-pmol-check": { mode: "dap-pmol", massNg: 100, lengthBp: 1000 },
  "gel-agarose-mass-check": { mode: "gam-mass", percentWv: 1, volumeMl: 100 },
  "antibiotic-stock-volume-check": { mode: "asv-volume", targetUgPerMl: 100, finalVolumeMl: 500, stockMgPerMl: 50 },
  "free-drug-concentration-check": { mode: "fdc-free", totalConcentration: 100, freeFractionPercent: 5 },
  "receptor-occupancy-check": { mode: "rcp-occ", ligandConcentration: 10, kd: 10 },
  "steady-state-concentration-check": { mode: "ssc-css", doseRateMgPerHour: 10, clearanceLPerHour: 5 },
  "percent-inhibition-check": { mode: "pih-percent", controlSignal: 100, treatedSignal: 25 },
  "bun-creatinine-ratio-check": { mode: "bcr-ratio", bunMgDl: 20, creatinineMgDl: 1 },
  "urine-output-rate-check": { mode: "uor-rate", urineVolumeMl: 720, weightKg: 60, hours: 12 },
  "shock-index-check": { mode: "shi-index", heartRateBpm: 90, systolicBpMmHg: 120 },
  "weight-change-percent-check": { mode: "wcp-percent", initialWeightKg: 80, finalWeightKg: 76 },
  "geometric-mean-check": { mode: "gme-mean", value1: 4, value2: 9 },
  "harmonic-mean-check": { mode: "hme-mean", value1: 4, value2: 12 },
  "root-mean-square-check": { mode: "rms-value", value1: 3, value2: 4 },
  "coefficient-determination-check": { mode: "cod-r2", correlationR: 0.8 },
  "culture-media-volume-check": { mode: "cmv-total", volumePerWellMl: 2, wells: 24, overagePercent: 10 },
  "glycerol-stock-percent-check": { mode: "gsp-volume", finalVolumeMl: 10, glycerolPercent: 15 },
  "protein-loading-mass-check": { mode: "plm-mass", concentrationMgPerMl: 2, volumeUl: 15 },
  "gel-loading-dye-volume-check": { mode: "gld-dye", sampleVolumeUl: 25, dyeFold: 6 },
  "dose-interval-frequency-check": { mode: "dif-per-day", intervalHours: 8 },
  "tablet-total-dose-check": { mode: "ttd-total", tabletCount: 2, strengthMgPerTablet: 250 },
  "mgml-ugml-concentration-check": { mode: "cuc-ug", mgPerMl: 1.5 },
  "daily-dose-total-check": { mode: "dda-total", doseMgPerAdministration: 250, administrationsPerDay: 3 },
  "fluid-balance-net-check": { mode: "fbn-net", intakeMl: 2500, outputMl: 2000 },
  "respiratory-period-check": { mode: "rpe-period", ratePerMin: 15 },
  "temperature-fahrenheit-celsius-check": { mode: "tfc-celsius", fahrenheit: 98.6 },
  "step-count-distance-check": { mode: "scd-distance", steps: 10000, strideLengthM: 0.75 },
  "midrange-check": { mode: "mid-value", minimum: 2, maximum: 10 },
  "range-width-check": { mode: "rgw-width", minimum: 2, maximum: 10 },
  "odds-from-probability-check": { mode: "ofp-odds", probability: 0.75 },
  "interquartile-range-check": { mode: "iqr-value", firstQuartile: 5, thirdQuartile: 9 },
  "cell-suspension-volume-check": { mode: "csus-volume", totalCellsMillion: 10, concentrationMillionPerMl: 2 },
  "sample-dilution-factor-check": { mode: "sdf-factor", finalVolumeMl: 50, initialVolumeMl: 5 },
  "gel-well-volume-check": { mode: "gwv-total", wellCount: 12, volumePerWellUl: 20 },
  "rna-yield-per-million-cells-check": { mode: "ryp-yield", totalRnaUg: 30, cellCountMillion: 5 },
  "infusion-total-volume-check": { mode: "itv-total", rateMlPerHour: 25, durationHours: 8 },
  "surface-area-dose-total-check": { mode: "sadt-total", doseMgPerM2: 75, bodySurfaceAreaM2: 1.8 },
  "auc-trapezoid-segment-check": { mode: "ats-segment", averageConcentration: 4, timeIntervalHours: 2 },
  "percent-remaining-check": { mode: "prc-percent", remainingAmount: 30, initialAmount: 200 },
  "heart-rate-period-check": { mode: "hrp-period", heartRateBpm: 60 },
  "protein-calorie-grams-check": { mode: "pcg-grams", totalCaloriesKcal: 2000, proteinPercent: 20 },
  "sleep-cycle-duration-check": { mode: "scy-duration", cycleCount: 5, cycleMinutes: 90 },
  "hydration-rate-check": { mode: "hyd-rate", totalVolumeMl: 2400, durationHours: 12 },
  "sd-variance-check": { mode: "sdv-variance", standardDeviation: 3 },
  "proportion-percent-check": { mode: "ppc-percent", successes: 45, totalCount: 60 },
  "sum-of-squares-mean-check": { mode: "ssm-mean", sumOfSquares: 120, degreesOfFreedom: 12 },
  "expected-count-proportion-check": { mode: "ecp-expected", totalCount: 200, proportion: 0.25 },
  "incubation-total-duration-check": { mode: "itd-total", cycleCount: 30, minutesPerCycle: 2 },
  "cell-viability-percent-check": { mode: "cvp-percent", viableCells: 90, totalCells: 100 },
  "dna-concentration-a260-check": { mode: "dca-concentration", absorbance260: 0.8, dilutionFactor: 10 },
  "gel-run-distance-check": { mode: "grd-distance", rateMmPerMinute: 2.5, durationMinutes: 40 },
  "volume-distribution-check": { mode: "vod-volume", doseMg: 500, concentrationMgPerL: 10 },
  "elimination-rate-constant-check": { mode: "erk-rate", halfLifeHours: 6 },
  "bioavailability-percent-check": { mode: "bav-percent", oralAuc: 80, intravenousAuc: 100 },
  "peak-trough-ratio-check": { mode: "ptr-ratio", peakConcentration: 40, troughConcentration: 10 },
  "pulse-pressure-check": { mode: "ppr-pulse", systolicMmHg: 120, diastolicMmHg: 80 },
  "minute-ventilation-check": { mode: "mvn-ventilation", tidalVolumeMl: 500, breathsPerMinute: 12 },
  "water-intake-per-kg-check": { mode: "wip-per-kg", totalWaterMl: 2100, bodyWeightKg: 70 },
  "sleep-efficiency-percent-check": { mode: "sep-percent", minutesAsleep: 420, minutesInBed: 480 },
  "f-ratio-variances-check": { mode: "frv-ratio", firstVariance: 18, secondVariance: 9 },
  "degrees-freedom-two-sample-check": { mode: "dft-degrees", firstSampleSize: 12, secondSampleSize: 14 },
  "sample-total-groups-check": { mode: "stg-total", groupCount: 4, perGroupCount: 25 },
  "variance-mean-ratio-check": { mode: "vmr-ratio", variance: 30, mean: 10 },
  "aliquot-count-check": { mode: "alq-count", totalVolumeUl: 1000, aliquotVolumeUl: 50 },
  "gel-buffer-volume-check": { mode: "gbv-total", bufferPerGelMl: 500, gelCount: 4 },
  "protein-yield-per-litre-check": { mode: "pyl-per-litre", totalProteinMg: 250, cultureVolumeL: 0.5 },
  "plasmid-mass-per-reaction-check": { mode: "pma-per-reaction", totalPlasmidNg: 500, reactionCount: 10 },
  "half-life-count-check": { mode: "hlc-count", elapsedHours: 24, halfLifeHours: 6 },
  "drug-amount-per-vial-check": { mode: "dav-amount", concentrationMgPerMl: 10, vialVolumeMl: 20 },
  "cumulative-dose-check": { mode: "cdo-cumulative", dosePerCycleMg: 75, cycleCount: 6 },
  "weight-based-infusion-rate-check": { mode: "wbi-rate", doseRateMcgPerKgMin: 5, bodyWeightKg: 70 },
  "ankle-brachial-index-check": { mode: "abi-index", ankleSystolicMmHg: 120, brachialSystolicMmHg: 125 },
  "waist-hip-ratio-check": { mode: "whr-ratio", waistCm: 84, hipCm: 100 },
  "heart-rate-reserve-check": { mode: "hrr-reserve", maxHeartRateBpm: 180, restingHeartRateBpm: 60 },
  "ejection-fraction-percent-check": { mode: "efp-percent", strokeVolumeMl: 60, endDiastolicVolumeMl: 120 },
  "margin-of-error-check": { mode: "moe-margin", zScore: 1.96, standardError: 2.5 },
  "variance-of-mean-check": { mode: "vom-variance-mean", variance: 36, sampleSize: 9 },
  "percentile-rank-percent-check": { mode: "prk-percent", countBelow: 45, totalCount: 60 },
  "t-statistic-mean-difference-check": { mode: "tsm-statistic", meanDifference: 2, standardError: 0.5 },
  "culture-flask-count-check": { mode: "cfc-count", totalMediaMl: 2000, mediaPerFlaskMl: 500 },
  "dna-mass-per-lane-check": { mode: "dml-mass", dnaConcentrationNgPerUl: 50, loadingVolumeUl: 10 },
  "enzyme-units-per-reaction-check": { mode: "eur-units", enzymeActivityUnitsPerUl: 5, enzymeVolumeUl: 2 },
  "antibody-mass-per-sample-check": { mode: "ams-mass", antibodyConcentrationUgPerMl: 20, sampleVolumeMl: 0.5 },
  "exposure-per-dose-check": { mode: "epd-exposure", aucMgHourPerL: 120, doseMg: 30 },
  "medication-course-days-check": { mode: "mcd-days", totalTabletCount: 84, tabletsPerDay: 2 },
  "infusion-bag-count-check": { mode: "ibc-count", totalInfusionVolumeMl: 3000, volumePerBagMl: 1000 },
  "clearance-per-kg-check": { mode: "cpk-per-kg", totalClearanceMlPerMin: 420, bodyWeightKg: 70 },
  "body-fat-mass-check": { mode: "bfm-mass", bodyFatPercent: 20, bodyWeightKg: 70 },
  "calorie-deficit-total-check": { mode: "cdt-total", dailyDeficitKcal: 500, dayCount: 14 },
  "exercise-session-total-duration-check": { mode: "est-total", sessionCount: 12, minutesPerSession: 45 },
  "protein-intake-per-kg-check": { mode: "pik-per-kg", totalProteinG: 140, bodyWeightKg: 70 },
  "mean-from-total-check": { mode: "mft-mean", totalValue: 240, sampleCount: 12 },
  "confidence-interval-width-check": { mode: "ciw-width", upperBound: 12, lowerBound: 7 },
  "residual-value-check": { mode: "rvc-residual", observedValue: 12, predictedValue: 10 },
  "slope-rise-run-check": { mode: "srr-slope", riseValue: 6, runValue: 3 },
  "primer-mass-per-reaction-check": { mode: "pmr-mass", primerConcentrationNgPerUl: 10, primerVolumeUl: 2 },
  "centrifuge-tube-count-check": { mode: "ctc-count", totalSampleMl: 300, volumePerTubeMl: 50 },
  "sequencing-total-bases-check": { mode: "stb-total", readCount: 1000000, readLengthBp: 150 },
  "buffer-salt-mass-check": { mode: "bsm-mass", saltConcentrationMgPerMl: 50, bufferVolumeMl: 100 },
  "infusion-duration-check": { mode: "idu-duration", totalInfusionMl: 1000, infusionRateMlPerHour: 125 },
  "tablet-total-strength-check": { mode: "tts-total", tabletCount: 30, strengthPerTabletMg: 500 },
  "dose-interval-count-check": { mode: "dic-count", courseDurationHours: 72, doseIntervalHours: 8 },
  "bioavailability-absorbed-dose-check": { mode: "bav-absorbed", administeredDoseMg: 200, bioavailabilityPercent: 75 },
  "lean-mass-from-fat-check": { mode: "lmf-lean", bodyWeightKg: 70, bodyFatMassKg: 14 },
  "step-total-distance-check": { mode: "stp-distance", stepCount: 10000, strideLengthM: 0.75 },
  "sleep-total-minutes-check": { mode: "stm-total", nightCount: 7, minutesPerNight: 480 },
  "fluid-intake-per-kg-check": { mode: "fip-per-kg", totalFluidMl: 2100, bodyWeightKg: 70 },
  "variance-from-standard-deviation-check": { mode: "vsd-variance", standardDeviation: 4 },
  "range-from-extremes-check": { mode: "rfe-range", maximumValue: 20, minimumValue: 5 },
  "standard-error-from-sd-check": { mode: "ses-se", standardDeviation: 12, sampleCount: 36 },
  "z-score-value-check": { mode: "zsv-z", observedValue: 85, meanValue: 70, standardDeviation: 10 },
  "faith-binary-sim": { a: 12, b: 4, c: 4, d: 12 },
  "dennis-assoc-index": { a: 12, b: 4, c: 4, d: 16 },
  "dms-mapseq-qc": { mode: "dms-probe-mix", nSamples: 4 },
  "cefoxitin-ntm-pk-dosing": { mode: "cfx-ntm-dose", weightKg: 60 },
  "fossum-assoc-index": { a: 8, b: 2, c: 2, d: 8 },
  "digby-tet-assoc": { a: 16, b: 1, c: 1, d: 16 },
  "paris-duplex-qc": { mode: "par-amt-mix", nSamples: 4 },
  "ceftaroline-pk-dosing": { mode: "cpt-ind-dose", indication: "absssi_cap" },
  "eyraud-assoc-index": { a: 9, b: 1, c: 1, d: 9 },
  "tetrachoric-approx-binary": { a: 9, b: 1, c: 1, d: 9 },
  "kethoxal-rna-qc": { mode: "ket-probe-mix", nSamples: 4 },
  "pentamidine-pk-dosing": { mode: "ptm-iv-dose", weightKg: 65 },
  "hamming-binary-dist": { a: 16, b: 2, c: 2, d: 20 },
  "holley-guilford-g": { a: 18, b: 2, c: 2, d: 18 },
  "hiclip-rna-qc": { mode: "hic-lig-mix", nSamples: 4 },
  "atovaquone-pk-dosing": { mode: "atq-ind-dose", indication: "pcp_tx" },
  "scott-pi-binary": { a: 18, b: 2, c: 2, d: 18 },
  "bennett-s-agreement": { matches: 36, total: 40, categories: 2 },
  "bless-dsb-qc": { mode: "bls-blunt-mix", nSamples: 4 },
  "pyrimethamine-pk-dosing": { mode: "pyr-weight-dose", weightKg: 65 },
  "stiles-assoc-index": { a: 18, b: 2, c: 2, d: 18 },
  "tarwid-binary-assoc": { a: 18, b: 2, c: 2, d: 18 },
  "guide-seq-offtarget-qc": { mode: "gds-odn-mix", nSamples: 4 },
  "dapsone-pk-dosing": { mode: "dap-ind-dose", indication: "pcp_ppx" },
  "mcconnaughey-sim": { a: 18, b: 2, c: 2, d: 18 },
  "austin-colwell-sim": { a: 18, b: 2, c: 2, d: 18 },
  "digenome-seq-qc": { mode: "dig-cleave-mix", nSamples: 4 },
  "primaquine-pk-dosing": { mode: "prq-ind-dose", regimen: "vivax_high" },
  "sorgenfrei-binary-sim": { a: 18, b: 2, c: 2, d: 18 },
  "bangdiwala-b-agreement": { a: 18, b: 2, c: 2, d: 18 },
  "circle-seq-qc": { mode: "cir-lig-mix", nSamples: 4 },
  "artesunate-pk-dosing": { mode: "art-wt-dose", weightKg: 70 },
  "loevinger-h-assoc": { a: 18, b: 2, c: 2, d: 18 },
  "fager-mcgowan-sim": { a: 18, b: 2, c: 2, d: 18 },
  "discover-seq-qc": { mode: "dis-chip-mix", nSamples: 4 },
  "mefloquine-pk-dosing": { mode: "mef-ind-dose", indication: "ppx" },
  "tversky-binary-sim": { a: 18, b: 2, c: 2, alpha: 0.5, beta: 0.5 },
  "kuder-richardson-kr20": { itemProbs: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], totalVariance: 10 },
  "site-seq-offtarget-qc": { mode: "sit-rnp-mix", nSamples: 4 },
  "praziquantel-pk-dosing": { mode: "pzq-wt-dose", weightKg: 60, species: "mansoni_haematobium" },
  "rogot-goldberg-agreement": { a: 18, b: 2, c: 2, d: 18 },
  "kuder-richardson-kr21": { kItems: 10, meanScore: 5, totalVariance: 10 },
  "sbliss-dsb-qc": { mode: "sbl-link-mix", nSamples: 4 },
  "albendazole-pk-dosing": { mode: "alb-wt-dose", weightKg: 65 },
  "gower-legendre-sim": { a: 18, b: 2, c: 2, d: 18, theta: 1.5 },
  "cicchetti-feinstein-ppos": { a: 85, b: 5, c: 5, d: 5 },
  "htgts-transloc-qc": { mode: "htg-lam-mix", nSamples: 4 },
  "ivermectin-pk-dosing": { mode: "ivm-wt-dose", weightKg: 60, indication: "strongyloidiasis" },
  "pearson-heron-cos": { a: 18, b: 2, c: 2, d: 18 },
  "joreskog-rho-rel": { loadings: [0.8, 0.8, 0.8, 0.8] },
  "dsbcapture-seq-qc": { mode: "dsc-tail-mix", nSamples: 4 },
  "nitazoxanide-pk-dosing": { mode: "ntz-age-dose", ageYears: 30 },
  "flanagan-rulon-rel": { varDiff: 4, varTotal: 25 },
  "kristof-three-part-rel": { c12: 4, c13: 4, c23: 4, varTotal: 45 },
  "break-seq-dsb-qc": { mode: "brk-plug-mix", nSamples: 4 },
  "miltefosine-pk-dosing": { mode: "mlt-wt-dose", weightKg: 55 },
  "livingston-k2-rel": { rxx: 0.8, varX: 16, meanX: 80, cutoffC: 76 },
  "holsti-coder-agree": { matches: 40, n1: 45, n2: 55 },
  "gotis-offtarget-qc": { mode: "got-inj-mix", nSamples: 4 },
  "benznidazole-pk-dosing": { mode: "bnz-wt-dose", weightKg: 60, mgPerKgDay: 5 },
  "raju-beta-rel": { subtestLengths: [10, 20, 30], subtestVariances: [2, 6, 10], varTotal: 40 },
  "perreault-leigh-ir": { matches: 36, total: 40, categories: 2 },
  "uditas-edit-qc": { mode: "udi-tn5-mix", nSamples: 4 },
  "nifurtimox-pk-dosing": { mode: "nfx-wt-dose", weightKg: 50 },
  "mosier-composite-rel": { weights: [1, 1], variances: [4, 4], reliabilities: [0.8, 0.8], compositeVariance: 16 },
  "swaminathan-hambleton-k": { mm: 70, mn: 5, nm: 5, nn: 20 },
  "cast-seq-offtarget-qc": { mode: "cst-lmpcr-mix", nSamples: 4 },
  "triclabendazole-pk-dosing": { mode: "tcb-wt-dose", weightKg: 62.5 },
  "angoff-split-rel": { var1: 9, var2: 16, cov12: 10 },
  "gilmer-feldt-rel": { covMatrix: [[2, 2, 3], [2, 6, 6], [3, 6, 10]] },
  "pem-seq-dsb-qc": { mode: "pem-ext-mix", nSamples: 4 },
  "paromomycin-pk-dosing": { mode: "prm-wt-dose", weightKg: 60, mgPerKgDay: 30 },
  "james-demaree-rwg": { itemVariances: [0.45, 0.52, 0.38, 0.41], scalePoints: 5 },
  "brown-hauenstein-awg": { ratings: [4, 4, 5, 4, 3, 4], scaleMin: 1, scaleMax: 5 },
  "idlv-capture-qc": { mode: "idlv-transduction", cellCount: 200000, targetMoi: 10, stockTiterTuPerMl: 50000000, reactionVolUl: 500, replicates: 3, overagePct: 10 },
  "suramin-pk-dosing": { mode: "sur-stage1-dose", weightKg: 65, patientGroup: "adult", vialStrengthMg: 1000 },
  "kelley-true-score": { observedScore: 118, groupMean: 100, groupSd: 15, reliability: 0.88, confidenceLevel: "0.95" },
  "lord-binomial-sem": { rawScore: 38, itemCount: 50, confidenceLevel: "0.95" },
  "tag-seq-offtarget-qc": { mode: "tag-nucleofection", cas9Pmol: 20, sgrnaToCas9Ratio: 1.5, dsodnPmol: 10, replicates: 3, overagePct: 10 },
  "tinidazole-pk-dosing": { mode: "tnz-indication-dose", indication: "giardiasis", patientGroup: "adult", tabletStrengthMg: 500 },
  "conger-multi-kappa": { ratings: [["A", "A", "A"], ["A", "A", "B"], ["B", "B", "B"], ["C", "C", "C"]] },
  "subkoviak-single-admin": { scores: [14, 18, 22, 25, 27, 19, 16, 24], itemCount: 30, cutScore: 21, reliability: 0.82 },
  "change-seq-offtarget-qc": { mode: "chg-circle-mix", gdnaNgPerRxn: 1000, tn5UlPerRxn: 5, ligaseMixUlPerRxn: 50, replicates: 4, overagePct: 10 },
  "mebendazole-pk-dosing": { mode: "mbz-indication-dose", indication: "trichuriasis", tabletStrengthMg: 100 },
  "lindell-rwg-star": { itemVariances: [0.42, 0.55, 0.39, 0.48], scalePoints: 5 },
  "finn-r-agreement": { ratings: [[4, 4, 5, 4], [4, 5, 4, 4], [4, 4, 4, 5]], scalePoints: 5 },
  "one-seq-offtarget-qc": { mode: "one-cleavage-mix", oligoPoolNgPerRxn: 30, rnpNmFinal: 200, rxnVolUl: 50, replicates: 3, overagePct: 10 },
  "secnidazole-pk-dosing": { mode: "sec-single-dose", indication: "bacterial-vaginosis", patientAgeYears: 28, partnerTreatmentCount: 1 },
  "cohen-q-corr-diff": { r1: 0.65, n1: 80, r2: 0.35, n2: 75, confidenceLevel: "0.95" },
  "meng-dep-corr": { rYx1: 0.68, rYx2: 0.48, rX1x2: 0.55, n: 100, confidenceLevel: "0.95" },
  "ttiss-offtarget-qc": { mode: "ttiss-pool-mix", guideCount: 24, ngPerGuidePlasmid: 50, cas9PlasmidNg: 1500, dsodnPmol: 25, replicates: 3, overagePct: 10 },
  "pyrantel-pk-dosing": { mode: "pyr-base-dose", indication: "enterobiasis", weightKg: 65, suspensionMgBasePerMl: 50 },
  "zou-corr-diff-ci": { design: "independent", r1: 0.68, r2: 0.42, n1: 90, n2: 85, confidenceLevel: "0.95" },
  "brennan-phi-dependability": { varPerson: 2.4, varItem: 0.8, varResidual: 3.6, dStudyItems: 10, cutOffset: 0.5 },
  "rhampseq-edit-qc": { mode: "rhamp-pcr-mix", sampleCount: 24, pcr1VolUl: 20, gdnaNgPerSample: 20, overagePct: 10 },
  "eflornithine-pk-dosing": { mode: "efl-hat-dose", regimen: "nect", weightKg: 60, vialGrams: 20 },
  "tschuprow-t-contingency": { counts: [[30, 12, 8], [10, 28, 22]] },
  "orwin-failsafe-n": { studyCount: 18, observedMeanEffect: 0.55, criterionEffect: 0.20, missingStudyEffect: 0 },
  "end-seq-dsb-qc": { mode: "end-plug-mix", plugCount: 6, cellsPerPlugMillions: 10, plugVolUl: 100, bluntingRxnUl: 150, overagePct: 10 },
  "fexinidazole-pk-dosing": { mode: "fex-tier-dose", weightKg: 55, ageYears: 24 },
  "freeman-theta-ordinal": { counts: [[18, 8, 2], [6, 14, 10], [2, 7, 21]] },
  "rosenthal-besd-effect": { inputType: "pearson-r", value: 0.32 },
  "t7e1-mismatch-qc": { mode: "t7e1-indel-calc", uncutBandIntensity: 6400, cutBand1Intensity: 2200, cutBand2Intensity: 1400 },
  "diethylcarbamazine-pk-dosing": { mode: "dec-filaria-dose", indication: "lymphatic-filariasis-12d", weightKg: 65, tabletStrengthMg: 50 },
  "cohen-w-chi-effect": { p0: [0.25, 0.25, 0.25, 0.25], p1: [0.40, 0.25, 0.20, 0.15], sampleSizeN: 120 },
  "herfindahl-hhi-conc": { values: [420, 280, 150, 90, 60] },
  "cut-tag-chromatin-qc": { mode: "ct-mix", sampleCount: 12, cellsPerRxn: 100000, conABeadsUlPerRxn: 10, paTn5MixUlPerRxn: 100, overagePct: 10 },
  "niclosamide-pk-dosing": { mode: "nic-cestode-dose", species: "taenia-saginata", weightKg: 65, patientGroup: "adult" },
  "theil-u-uncertainty": { counts: [[40, 8, 2], [5, 32, 13], [1, 6, 38]] },
  "cohen-f-anova-effect": { mode: "from-eta2", partialEtaSq: 0.14, totalN: 80 },
  "cut-run-chromatin-qc": { mode: "cr-digest-mix", sampleCount: 10, cellsPerRxn: 250000, pagMnaseUlPerRxn: 2.5, cacl2VolUlPerRxn: 2, overagePct: 10 },
  "artemether-lumefantrine-pk-dosing": { mode: "al-weight-band", weightKg: 65 },
  "goodman-kruskal-tau-nom": { counts: [[35, 10, 5], [8, 30, 12], [2, 10, 38]] },
  "rosemberg-failsafe-n": { studies: [{ effect: 0.45, variance: 0.04 }, { effect: 0.32, variance: 0.05 }, { effect: 0.58, variance: 0.06 }], alpha: "0.05" },
  "micro-c-chromatin-qc": { mode: "mc-crosslink-mix", sampleCount: 4, cellsPerSampleMillions: 5, dsgFinalMm: 3, rxnVolMl: 1, overagePct: 10 },
  "stibogluconate-pk-dosing": { mode: "ssg-sbv-dose", indication: "visceral-28d", weightKg: 65, applyWho850MgCap: "no" },
  "minkowski-lp-dist": { x: [1, 2.5, 8, 0], y: [4, 6.5, 3, 2], p: 3 },
  "cohen-f2-local-reg": { r2Reduced: 0.22, r2Full: 0.36, basePredictors: 3, addedPredictors: 2, totalN: 120 },
  "hi-chip-loop-qc": { mode: "hc-ligation-mix", sampleCount: 4, cellsPerRxnMillions: 5, mboiUnitsPerRxn: 375, antibodyUgPerRxn: 7.5, overagePct: 10 },
  "melarsoprol-pk-dosing": { mode: "mel-10d-dose", weightKg: 65 },
  "tucker-congruence-phi": { x: [0.82, 0.75, 0.68, 0.15, -0.1, 0.61], y: [0.79, 0.72, 0.7, 0.12, -0.08, 0.65] },
  "fowlkes-mallows-index": { counts: [[42, 3, 1], [2, 38, 4], [1, 5, 44]] },
  "chia-pet-loop-qc": { mode: "cp-ligation-mix", sampleCount: 2, cellsPerRxnMillions: 20, bridgeLinkerPmolPerRxn: 200, antibodyUgPerRxn: 20, overagePct: 10 },
  "meglumine-antimoniate-pk": { mode: "ma-sbv-dose", indication: "visceral-28d", weightKg: 65, applyWho850MgCap: "no" },
  "calinski-harabasz-idx": { groups: [[1.2, 1.5, 1.1, 1.4, 1.3], [5.1, 5.4, 4.9, 5.2, 5.0], [9.3, 8.9, 9.5, 9.1, 9.2]] },
  "v-measure-cluster": { counts: [[40, 2, 0], [1, 35, 3], [0, 2, 42]], beta: 1 },
  "plac-seq-loop-qc": { mode: "ps-ligation-mix", sampleCount: 4, cellsPerRxnMillions: 2, mboiUnitsPerRxn: 100, antibodyUgPerRxn: 5, overagePct: 10 },
  "chloroquine-pk-dosing": { mode: "cq-malaria-dose", weightKg: 65, applyAdultCaps: "yes" },
  "davies-bouldin-index": { groups: [[1.0, 1.3, 1.1, 1.4, 1.2], [5.1, 5.4, 4.9, 5.2, 5.0], [9.2, 8.9, 9.4, 9.1, 9.0]], scatterMode: "mad" },
  "f-beta-precision-recall": { tp: 84, fp: 12, fn: 16, tn: 188, beta: 2 },
  "capture-c-target-qc": { mode: "cc-oligo-mix", viewpointCount: 40, probesPerViewpoint: 2, libraryCount: 6, libUgPerHyb: 2, overagePct: 10 },
  "tafenoquine-pk-dosing": { mode: "tq-radical-cure", weightKg: 65, ageYears: 30 },
  "silhouette-cluster-score": { groups: [[1.0, 1.2, 1.4, 1.1], [5.0, 5.3, 5.1, 5.2], [9.2, 9.0, 9.4, 9.1]] },
  "cophenetic-corr-tree": { originalDistances: [0.12, 0.45, 0.82, 0.36, 0.78, 0.65], copheneticDistances: [0.14, 0.48, 0.79, 0.4, 0.79, 0.62] },
  "three-c-qpcr-loop-qc": { mode: "3c-digest-qc", ctCutSiteDigested: 27.5, ctCutSiteUndigested: 24.0, ctControlDigested: 23.2, ctControlUndigested: 23.0 },
  "quinine-pk-dosing": { mode: "qn-iv-severe", weightKg: 65, priorQuinineOrMefloquine24h: "no", after48hWithRenalOrSevereDysfunction: "no" },
  "dunn-cluster-index": { groups: [[1.0, 1.3, 1.1, 1.4], [5.1, 5.5, 5.2, 5.3], [9.2, 8.9, 9.4, 9.1]], linkageMode: "single" },
  "clark-evans-nn-index": { meanObservedDist: 4.2, pointCount: 64, studyArea: 10000, perimeter: 400 },
  "gam-3d-cryosection-qc": { mode: "gam-np-plan", npCount: 480, sliceThicknessNm: 220, nuclearDiameterUm: 9, readsPerNpThousands: 500 },
  "amodiaquine-pk-dosing": { mode: "aq-who-band", weightKg: 60 },
};

/** Sweep 179 A4: adapter-level mode fields are validated here, not
 *  by the engines — an unknown mode used to fall through to a
 *  default calculator and return success for the wrong computation.
 *  An omitted mode keeps the historical default. */
/** Sweep 180 (extends sweep 179 A4 to the 2.27.0 cases): adapter-level
 *  mode fields are validated here, not by the engines — an unknown mode
 *  used to fall through to a default calculator and return success for
 *  the wrong computation. An omitted mode keeps the historical default. */
function modeOf(input: Obj, allowed: readonly string[], fallback: string): string {
  const mode = input.mode;
  if (mode === undefined || mode === null) return fallback;
  if (typeof mode !== "string" || !allowed.includes(mode))
    throw new Error(
      `input.mode must be one of ${allowed.map((m) => JSON.stringify(m)).join(", ")}; got ${JSON.stringify(mode)}.`,
    );
  return mode;
}

export function runWorkbenchCalculator(toolId: string, rawInput: unknown): unknown {
  const input = obj(rawInput ?? {});
  const known = WORKBENCH_TOOLS.some((t) => t.id === toolId);
  if (!known) {
    return { error: `Unknown workbench tool "${toolId}". Tools: ${WORKBENCH_TOOLS.map((t) => t.id).join(", ")}` };
  }
  try {
    switch (toolId) {
      case "enzyme-kinetics": return analyzeEnzymeKinetics(arr(input.points, "points"), input);
      case "receptor-binding":
        return modeOf(input, ["cheng-prusoff", "schild"], "cheng-prusoff") === "schild"
          ? computeSchildRegression(arr(input.points, "points"), input)
          : computeChengPrusoff(input as never);
      case "growth-kinetics": return analyzeExponentialGrowth(arr(input.points, "points"), input);
      case "bioequivalence": return computeBioequivalence(input as never);
      case "elisa-4pl": return fitAndInterpolateElisa4pl(arr(input.standards, "standards"), arr(input.unknowns ?? [], "unknowns"), input.options);
      case "dose-response-quick": return fitDoseResponse4PL(arr(input.points, "points"), input);
      case "protein-assay": return analyzeProteinAssay(arr(input.standards, "standards"), arr(input.unknowns ?? [], "unknowns"), input.options);
      case "buffer-calculator": return computeBufferRecipe(input as never);
      case "oligo-pcr": {
        const mode = modeOf(input, ["oligo", "convert", "pcr-mix"], "oligo");
        if (mode === "convert") return convertNucleicAcid(input as never);
        if (mode === "pcr-mix") return computePcrMasterMix(input as never);
        return analyzeOligo(String(input.sequence ?? ""), input.saltMm);
      }
      case "cell-seeding": return computeCellSeedingPlan(input as never);
      case "serial-dilution": return buildSerialDilutionRecipe(input as never);
      case "bio-unit-converter": {
        const mode = modeOf(input, ["convert", "stock-mass", "c1v1"], "convert");
        if (mode === "stock-mass") return computeStockMassMg(input.targetConc, input.concUnit, input.volumeMl, input.mwDa);
        if (mode === "c1v1") return solveC1V1(input as never);
        return { value: convertConcentration(input.value, input.from, input.to, input.mwDa), from: input.from, to: input.to };
      }
      case "qpcr-ddct": return computeQpcrDdct(arr(input.samples, "samples"), input.options ?? {});
      case "western-blot": return normalizeWesternBlot(arr(input.lanes, "lanes"), input.options ?? {});
      case "plate-layout": {
        // Sweep 179 A4: format 999 used to become 96 and the string
        // "false" became true via Boolean().
        if (input.format !== undefined && input.format !== 96 && input.format !== 384)
          throw new Error(`input.format must be 96 or 384; got ${JSON.stringify(input.format)}.`);
        if (input.excludeEdgeWells !== undefined && typeof input.excludeEdgeWells !== "boolean")
          throw new Error(
            `input.excludeEdgeWells must be a boolean; got ${JSON.stringify(input.excludeEdgeWells)}.`,
          );
        let layout = createPlateLayout(input.format ?? 96, input.excludeEdgeWells ?? false);
        for (const a of arr(input.assignments ?? [], "assignments")) {
          layout = assignWellRole(layout, arr(a.wells, "assignments[].wells"), a.role, a.label ?? "");
        }
        if (input.serialStandards) {
          const filled = fillSerialDilutionStandards(layout, input.serialStandards);
          if ("error" in filled) return filled;
          layout = filled;
        }
        return { layout, summary: summarizePlateLayout(layout), table: plateLayoutToTableData(layout) };
      }
      case "passing-bablok": return runPassingBablok(arr(input.x, "x"), arr(input.y, "y"), input);
      case "method-agreement": return computeMethodAgreement(arr(input.reference, "reference"), arr(input.candidate, "candidate"), input);
      case "roc-cutoff":
        return modeOf(input, ["single", "paired-delong"], "single") === "paired-delong"
          ? comparePairedRocCurves(arr(input.labels, "labels"), arr(input.scoresA, "scoresA"), arr(input.scoresB, "scoresB"), input.positive, input.alpha)
          : analyzeRocCutoffs(arr(input.pairs, "pairs"), input.positive, input.options ?? input);
      case "diagnostic-accuracy": return computeDiagnosticAccuracy(input as never, input.options ?? input);
      case "risk-ratios": return computeContingencyRiskMetrics(input as never, input.options ?? input);
      case "noninferiority-tost":
        // Sweep 181: mode was passed through unvalidated; a typo
        // silently ran the noninferiority branch (179 A4 pattern).
        return runNonInferiorityTost({ ...input, mode: modeOf(input, ["equivalence", "noninferiority"], "noninferiority") } as never);
      case "power-suite": return computePowerSuite(input as never);
      case "survival-power":
        return modeOf(input, ["sample-size", "power-for-events"], "sample-size") === "power-for-events"
          ? { power: computeSurvivalPowerForEvents(input.events, input.hazardRatio, input) }
          : computeSurvivalSampleSize(input as never);
      case "effect-sizes":
        return modeOf(input, ["two-group", "nnt"], "two-group") === "nnt"
          ? computeNntFromRates(input.controlRate, input.treatmentRate)
          : computeTwoGroupEffectSizes(input as never);
      case "bootstrap-ci":
        return modeOf(input, ["bootstrap", "bootstrap-ci", "permutation"], "bootstrap") === "permutation"
          ? runTwoGroupPermutationTest(arr(input.groupA, "groupA"), arr(input.groupB, "groupB"), input)
          : computeBootstrapCi(arr(input.values, "values"), input);
      case "km-logrank":
        return input.groupB
          ? compareSurvivalLogRank(arr(input.groupA, "groupA"), arr(input.groupB, "groupB"), input.alpha)
          : computeKaplanMeier(arr(input.groupA ?? input.observations, "groupA"), input.alpha);
      case "meta-diagnostics": return computeMetaDiagnostics(arr(input.studies, "studies"), input.method ?? "reml", input.options ?? input);
      case "volcano-hits": return classifyVolcanoHits(arr(input.features, "features"), input);
      case "outlier-suite": return detectOutliers(arr(input.values, "values"), input);
      case "plate-qc": return computePlateQc(input as never);
      case "manuscript-stats": return formatManuscriptStats(arr(input.comparisons, "comparisons"), input.options ?? input);
      case "paired-proportions":
        return modeOf(input, ["mcnemar", "cochran-q"], "mcnemar") === "cochran-q"
          ? runCochransQ(arr(input.matrix, "matrix"), input.conditionNames, input.alpha)
          : runMcNemarTest(input as never);
      case "assumption-diagnostics": return runAssumptionDiagnostics(arr(input.groups, "groups"), input.options);
      case "pk-dosing": return simulatePkDosing(input as never);
      case "cloning-calculator":
        return modeOf(input, ["ligation", "transformation"], "ligation") === "transformation" ? computeTransformationEfficiency(input as never) : computeLigationPlan(input as never);
      case "nonparam-rank":
        return modeOf(input, ["mann-whitney", "wilcoxon"], "mann-whitney") === "wilcoxon"
          ? runWilcoxonSignedRank(arr(input.before ?? input.a, "before"), arr(input.after ?? input.b, "after"), input.alpha)
          : runMannWhitneySuite(arr(input.a, "a"), arr(input.b, "b"), input.alpha);
      case "calibration-lod": return analyzeCalibrationCurve(arr(input.standards, "standards"), input.options ?? {});
      case "reliability-suite":
        return modeOf(input, ["cronbach-alpha", "fleiss-kappa"], "cronbach-alpha") === "fleiss-kappa"
          ? computeFleissKappa(arr(input.matrix, "matrix"), input.alpha)
          : computeCronbachAlpha(arr(input.matrix, "matrix"));
      case "bench-biophysics": {
        const mode = modeOf(input, ["centrifuge", "uv", "beer-lambert"], "centrifuge");
        if (mode === "uv") return analyzeNucleicAcidUv(input as never);
        if (mode === "beer-lambert") return computeBeerLambert(input as never);
        return convertCentrifuge(input as never);
      }
      case "kruskal-dunn": return runKruskalDunn(arr(input.groups, "groups"), input.options ?? {});
      case "correlation-suite":
        return modeOf(input, ["matrix", "partial"], "matrix") === "partial"
          ? computePartialCorrelation(arr(input.x, "x"), arr(input.y, "y"), arr(input.zControl ?? input.z, "zControl"))
          : computeCorrelationMatrix(arr(input.variables, "variables"), input.method ?? "pearson");
      case "proportion-trend":
        return modeOf(input, ["proportion-cis", "trend"], "proportion-cis") === "trend"
          ? runCochranArmitageTrend(arr(input.groups, "groups"), input.alpha)
          : computeProportionCis(input as never);
      case "randomization-blinding": return generateRandomizationPlan(input as never);
      case "welch-anova": return runWelchAnovaSuite(arr(input.groups, "groups"), input.options ?? {});
      case "bayes-t": return runJzsBayesTTest(input as never);
      case "poisson-rates":
        return modeOf(input, ["compare", "single"], "compare") === "single" ? computeSinglePoissonRate(input as never) : comparePoissonRates(input as never);
      case "viability-assay": return analyzeViabilityAssay(input as never);
      case "friedman-posthoc": return runFriedmanPostHoc(arr(input.matrix, "matrix"), input.options ?? {});
      case "chisq-table":
        return modeOf(input, ["contingency", "goodness-of-fit"], "contingency") === "goodness-of-fit"
          ? runGoodnessOfFit(arr(input.observed, "observed"), arr(input.expectedWeights, "expectedWeights"), input.alpha)
          : analyzeContingencyTable(arr(input.table, "table"));
      case "exp-decay": return fitExponentialDecay(arr(input.points, "points"), input.options ?? {});
      case "microbiology-titer": {
        const mode = modeOf(input, ["cfu", "tcid50", "moi"], "cfu");
        if (mode === "tcid50") return computeReedMuenchTcid50(arr(input.dilutions, "dilutions"), input.inoculumMl);
        if (mode === "moi") return computeMoiPlan(input as never);
        return computeCfuTiter(arr(input.plates, "plates"));
      }
      case "logistic-quick": return fitLogisticQuick(arr(input.rows, "rows"), input.options ?? {});
      case "two-way-anova": return runTwoWayAnovaSuite(arr(input.cells, "cells"), input.options ?? {});
      case "reference-intervals": return computeReferenceIntervals(arr(input.values, "values"), input.options ?? {});
      case "spectroscopy-optics": {
        const mode = modeOf(input, ["distance", "resolution", "dol"], "distance");
        if (mode === "resolution") return computeMicroscopyResolution(input as never);
        if (mode === "dol") return computeDegreeOfLabeling(input as never);
        return computeFret(input as never);
      }
      case "ancova-suite": return runAncovaSuite(arr(input.groups, "groups"), input.options ?? {});
      case "hill-schild-pd": {
        const mode = modeOf(input, ["cheng-prusoff", "schild", "hill"], "cheng-prusoff");
        if (mode === "schild") return fitSchildRegression(arr(input.points, "points"), input.options ?? {});
        if (mode === "hill") return fitHillCooperativity(arr(input.points, "points"), input.options ?? {});
        return computeChengPrusoffKi(input as never);
      }
      case "parametric-survival": return fitParametricSurvival(arr(input.observations, "observations"), input.options ?? {});
      case "chromatography-qc": {
        const mode = modeOf(input, ["peak", "resolution", "rsd"], "peak");
        if (mode === "resolution") return computePeakResolution(input as never);
        if (mode === "rsd") return computeInjectionRsd(input as never);
        return computeChromatographyPeak(input as never);
      }
      case "rm-sphericity": return runRmSphericitySuite(arr(input.matrix, "matrix"), input.options ?? {});
      case "trend-changepoint": return runTrendChangePointSuite(arr(input.points, "points"), input.options ?? {});
      case "hotelling-mahalanobis": return runHotellingMahalanobis(arr(input.groupA, "groupA"), arr(input.groupB, "groupB"), input.options ?? {});
      case "radioisotope-decay": {
        const mode = modeOf(input, ["decay", "convert", "specific-activity"], "decay");
        if (mode === "convert") return convertRadioactivity(input.value, input.unit);
        if (mode === "specific-activity") return computeSpecificActivity(input as never);
        return computeIsotopeDecay(input as never);
      }
      case "mantel-haenszel": return runMantelHaenszel(arr(input.strata, "strata"), input.options ?? {});
      case "circular-stats": return runCircularStats(arr(input.angles, "angles"), input.options ?? {});
      case "polynomial-model-select": return fitPolynomialModelSelect(arr(input.points, "points"), input.options ?? {});
      case "gel-electrophoresis": {
        const mode = modeOf(input, ["ladder", "sds-page", "agarose"], "ladder");
        if (mode === "sds-page") return computeSdsPageRecipe(input as never);
        if (mode === "agarose") return computeAgaroseGelRecipe(input as never);
        return fitGelLadder(input as never);
      }
      case "tolerance-intervals": return computeToleranceIntervals(arr(input.values, "values"), input.options ?? {});
      case "icc-repeatability": return runIccRepeatability(arr(input.matrix, "matrix"), input.options ?? {});
      case "poisson-regression-quick": return fitPoissonRegressionQuick(arr(input.rows, "rows"), input.options ?? {});
      case "cell-media-osmolarity": {
        const mode = modeOf(input, ["osmolarity", "cryo", "gas"], "osmolarity");
        if (mode === "cryo") return computeCryoMediaMix(input as never);
        if (mode === "gas") return computeIncubatorGas(input as never);
        return computeSolutionOsmolarity(arr(input.solutes, "solutes"));
      }
      case "westgard-spc": return runWestgardSpc(arr(input.values, "values"), input.options ?? {});
      case "hardy-weinberg-ld": {
        const mode = modeOf(input, ["hwe", "ld", "snp"], "hwe");
        if (mode === "ld") return computeLinkageDisequilibrium(input as never);
        if (mode === "snp") return testSnpAssociation(input as never);
        return testHardyWeinberg(input as never);
      }
      case "probit-ld50": return fitProbitLd50(arr(input.rows, "rows"), input.options ?? {});
      case "biophysics-thermo": {
        const mode = modeOf(input, ["arrhenius", "vant-hoff", "nernst-ghk"], "arrhenius");
        if (mode === "vant-hoff") return fitVantHoff(arr(input.points, "points"));
        if (mode === "nernst-ghk") return computeNernstGhk(input as never);
        return fitArrhenius(arr(input.points, "points"));
      }
      case "flow-comp-controls":
        return computeSpilloverFromControls(arr(input.tubes, "tubes"), {
          fluorochromes: arr(input.fluorochromes, "fluorochromes"),
          ...(input.unstained ? { unstained: input.unstained } : {}),
          ...(input.method ? { method: input.method } : {}),
        });
      case "weighted-kappa": return computeWeightedKappa(input as never);
      case "fdr-qvalue": return computeFdrSuite(input as never);
      case "deming-method": return computeDemingRegression(input as never);
      case "enzyme-assay-prep": {
        const mode = modeOf(input, ["activity", "saturation", "dilution"], "activity");
        if (mode === "saturation") return computeSaturationPlan(input as never);
        if (mode === "dilution") return computeEnzymeDilution(input as never);
        return computeEnzymeActivity(input as never);
      }
      case "adc-dar": {
        const mode = modeOf(input, ["conjugation-reaction", "hic-weighted-dar", "uv-vis-dar"], "conjugation-reaction");
        if (mode === "hic-weighted-dar") return computeHicWeightedDar(arr(input.peaks, "peaks"));
        if (mode === "uv-vis-dar") return computeUvVisDar(input as never);
        return computeConjugationReaction(input as never);
      }
      case "antimicrobial-mic-fic": {
        const mode = modeOf(input, ["broth-microdilution", "fici-synergy", "mbc-mic-ratio"], "broth-microdilution");
        if (mode === "fici-synergy") return computeFiciSynergy(input as never);
        if (mode === "mbc-mic-ratio") return computeMbcMicRatio(input as never);
        return computeBrothMicrodilution(input as never);
      }
      case "autocorrelation": return computeAutocorrelation(input as never);
      case "bayes-ab-beta": return analyzeBayesAbBeta(input as never);
      case "benford-digit": return analyzeBenfordAudit(input as never);
      case "bioassay-potency": return computeParallelLinePotency(input as never);
      case "bioprocess-bioreactor": {
        const mode = modeOf(input, ["bioreactor-growth", "oxygen-transfer", "specific-productivity"], "bioreactor-growth");
        if (mode === "oxygen-transfer") return computeOxygenTransfer(input as never);
        if (mode === "specific-productivity") return computeSpecificProductivity(input as never);
        return computeBioreactorGrowth(input as never);
      }
      case "box-cox": return fitPowerTransform(arr(input.values, "values"), input.method);
      case "brunner-munzel": return analyzeBrunnerMunzel(input as never);
      case "calibration-brier": return analyzeCalibrationBrier(input as never);
      case "canonical-correlation": return fitCanonicalCorrelation(arr(input.matrix, "matrix"));
      case "cell-therapy-expansion": {
        const mode = modeOf(input, ["car-t-dose-harvest", "cell-expansion", "et-co-culture"], "car-t-dose-harvest");
        if (mode === "cell-expansion") return computeCellExpansion(input as never);
        if (mode === "et-co-culture") return computeEtCoCulture(input as never);
        return computeCarTDoseHarvest(input as never);
      }
      case "centrifugation-rotor": {
        const mode = modeOf(input, ["rcf-rpm", "rpm-to-rcf", "rcf-to-rpm", "rotor-k-factor", "sucrose-gradient"], "rpm-to-rcf");
        if (mode === "rotor-k-factor") return computeRotorKFactor(input as never);
        if (mode === "sucrose-gradient") return computeSucroseGradient(input as never);
        return computeRcfRpm({ ...input, mode: mode === "rcf-rpm" ? "rpm-to-rcf" : mode } as never);
      }
      case "circular-linear": return fitCircularLinear(arr(input.pairs, "pairs"), input.unit);
      case "cluster-trial-power": {
        const mode = modeOf(input, ["crt-binary", "crt-continuous", "stepped-wedge-deff"], "crt-binary");
        if (mode === "crt-continuous") return computeCrtContinuous(input as never);
        if (mode === "stepped-wedge-deff") return computeSteppedWedgeDeff(input as never);
        return computeCrtBinary(input as never);
      }
      case "cochran-bowker": {
        const mode = modeOf(input, ["bowker-symmetry", "cochran-q"], "bowker-symmetry");
        if (mode === "cochran-q") return computeCochranQ(input as never);
        return computeBowkerSymmetry(input as never);
      }
      case "compositional-clr": return analyzeCompositionalClr(input as never);
      case "correlation-compare": {
        const mode = modeOf(input, ["compare-dependent-correlations", "compare-independent-correlations", "correct-attenuation"], "compare-dependent-correlations");
        if (mode === "compare-independent-correlations") return compareIndependentCorrelations(input as never);
        if (mode === "correct-attenuation") return correctAttenuation(input as never);
        return compareDependentCorrelations(input as never);
      }
      case "cosinor-rhythm": return fitCosinor(input as never);
      case "count-overdispersion": return computeCountOverdispersion(arr(input.counts, "counts"));
      case "cox-ph-schoenfeld": return fitCoxSchoenfeldTest(arr(input.rows, "rows"));
      case "crispr-editing": {
        const mode = modeOf(input, ["clonal-screening", "editing-outcomes", "rnp-complex"], "clonal-screening");
        if (mode === "editing-outcomes") return computeEditingOutcomes(input as never);
        if (mode === "rnp-complex") return computeRnpComplex(input as never);
        return computeClonalScreening(input as never);
      }
      case "crossover-bioequivalence": return analyzeCrossoverBioequivalence(arr(input.rows, "rows"));
      case "cryo-lyo-formulation": {
        const mode = modeOf(input, ["cryo-freeze-mix", "lyo-cake", "post-thaw-recovery"], "cryo-freeze-mix");
        if (mode === "lyo-cake") return computeLyoCake(input as never);
        if (mode === "post-thaw-recovery") return computePostThawRecovery(input as never);
        return computeCryoFreezeMix(input as never);
      }
      case "ddpcr-poisson": {
        const mode = modeOf(input, ["ddpcr-cnv", "ddpcr-concentration", "rare-mutation-fa"], "ddpcr-cnv");
        if (mode === "ddpcr-concentration") return computeDdpcrConcentration(input as never);
        if (mode === "rare-mutation-fa") return computeRareMutationFa(input as never);
        return computeDdpcrCnv(input as never);
      }
      case "decision-curve": return analyzeDecisionCurve(input as never);
      case "delong-roc-compare": return compareRocDeLong(arr(input.rows, "rows"));
      case "distribution-distance": return computeDistributionDistance(arr(input.sampleA, "sampleA"), arr(input.sampleB, "sampleB"));
      case "dls-zeta": {
        const mode = modeOf(input, ["dls-pdi", "stokes-einstein", "zeta-potential"], "dls-pdi");
        if (mode === "stokes-einstein") return computeStokesEinstein(input as never);
        if (mode === "zeta-potential") return computeZetaPotential(input as never);
        return computeDlsPdi(input as never);
      }
      case "doe-factorial": return analyzeDoeFactorial(input as never);
      case "elastic-net": return fitElasticNet(arr(input.X, "X"), arr(input.y, "y"), input.lambda, input.alpha);
      case "electrophysiology-patch": {
        const mode = modeOf(input, ["cable-theory", "membrane-r-c", "voltage-clamp-error"], "cable-theory");
        if (mode === "membrane-r-c") return computeMembraneRC(input as never);
        if (mode === "voltage-clamp-error") return computeVoltageClampError(input as never);
        return computeCableTheory(input as never);
      }
      case "exact-ci": {
        const mode = modeOf(input, ["poisson-exact-ci", "proportion-cis"], "poisson-exact-ci");
        if (mode === "proportion-cis") return computeProportionCisWb(input as never);
        return computePoissonExactCi(input as never);
      }
      case "extreme-value-gpd": return fitGpdPwm(arr(input.values, "values"), input.threshold, input.period);
      case "fed-batch-bioreactor": {
        const mode = modeOf(input, ["exponential-feed", "ivcd-qp", "osmolality-balance"], "exponential-feed");
        if (mode === "ivcd-qp") return computeIvcdQp(arr(input.points, "points"), input.finalTiterMgL);
        if (mode === "osmolality-balance") return computeOsmolalityBalance(input as never);
        return computeExponentialFeed(input as never);
      }
      case "gee-exchangeable": return fitGeeExchangeable(arr(input.rows, "rows"));
      case "granger-causality": return runGrangerCausality(arr(input.x, "x"), arr(input.y, "y"), input.lag);
      case "group-sequential": return computeGroupSequential(input as never);
      case "harrell-c-index": return computeHarrellCIndex(arr(input.rows, "rows"));
      case "hemocytometer-culture": {
        const mode = modeOf(input, ["cryo-vials", "hemocytometer", "passage-split"], "cryo-vials");
        if (mode === "hemocytometer") return computeHemocytometer(input as never);
        if (mode === "passage-split") return computePassageSplit(input as never);
        return computeCryoVials(input as never);
      }
      case "hplc-method-transfer": {
        const mode = modeOf(input, ["dwell-delay", "geometric-scale", "usp-suitability"], "dwell-delay");
        if (mode === "geometric-scale") return computeGeometricScale(input as never);
        if (mode === "usp-suitability") return computeUspSuitability(input as never);
        return computeDwellDelay(input as never);
      }
      case "immunology-elisa-titer": {
        const mode = modeOf(input, ["gmt-cohort", "nt50-interpolation", "serial-dilution-plan"], "gmt-cohort");
        if (mode === "nt50-interpolation") return computeNt50Interpolation(arr(input.points, "points"));
        if (mode === "serial-dilution-plan") return computeSerialDilutionPlan(input as never);
        return computeGmtCohort(input as never);
      }
      case "isotonic-pava": return fitIsotonicPava(input as never);
      case "krippendorff-alpha": return analyzeKrippendorffAlpha(input as never);
      case "landmark-hazard": return analyzeLandmarkHazard(input as never);
      case "linear-discriminant": return fitLinearDiscriminant(arr(input.rows, "rows"), arr(input.featureNames, "featureNames"));
      case "lipid-nanoparticle": {
        const mode = modeOf(input, ["four-lipid-mix", "microfluidic-mixing", "np-ratio"], "four-lipid-mix");
        if (mode === "microfluidic-mixing") return computeMicrofluidicMixing(input as never);
        if (mode === "np-ratio") return computeNpRatio(input as never);
        return computeFourLipidMix(input as never);
      }
      case "mass-spec-isotopes": {
        const mode = modeOf(input, ["esi-adducts", "isotope-pattern"], "esi-adducts");
        if (mode === "isotope-pattern") return computeIsotopePattern(input.formulaRaw);
        return computeEsiAdducts(input.neutralMass);
      }
      case "mass-spec-peptide": {
        const mode = modeOf(input, ["charge-deconvolution", "peptide-properties", "ppm-mass-error"], "charge-deconvolution");
        if (mode === "peptide-properties") return computePeptideProperties(input as never);
        if (mode === "ppm-mass-error") return computePpmMassError(input as never);
        return computeChargeDeconvolution(input as never);
      }
      case "mediation-analysis": return analyzeMediation(input as never);
      case "meta-regression": return fitMetaRegression(input as never);
      case "microfluidics-rheology": {
        const mode = modeOf(input, ["channel-shear", "peclet-mixing", "reynolds-flow"], "channel-shear");
        if (mode === "peclet-mixing") return computePecletMixing(input as never);
        if (mode === "reynolds-flow") return computeReynoldsFlow(input as never);
        return computeChannelShear(input as never);
      }
      case "microscopy-imaging": {
        const mode = modeOf(input, ["camera-sampling", "image-snr", "optical-resolution"], "camera-sampling");
        if (mode === "image-snr") return computeImageSnr(input as never);
        if (mode === "optical-resolution") return computeOpticalResolution(input as never);
        return computeCameraSampling(input as never);
      }
      case "negative-binomial": return fitNegativeBinomialMle(arr(input.counts, "counts"));
      case "net-reclassification": return analyzeNetReclassification(input as never);
      case "ngs-sequencing": {
        const mode = modeOf(input, ["library-molarity", "pool-balance", "sequencing-coverage"], "library-molarity");
        if (mode === "pool-balance") return computePoolBalance(input as never);
        if (mode === "sequencing-coverage") return computeSequencingCoverage(input as never);
        return computeLibraryMolarity(input as never);
      }
      case "ordered-trend": {
        const mode = modeOf(input, ["jonckheere-terpstra", "page-l"], "jonckheere-terpstra");
        if (mode === "page-l") return computePageL(arr(input.matrix, "matrix"));
        return computeJonckheereTerpstra(arr(input.groups, "groups"));
      }
      case "organoid-spheroid": {
        const mode = modeOf(input, ["growth-tgi", "matrigel-domes", "spheroid-volume"], "growth-tgi");
        if (mode === "matrigel-domes") return computeMatrigelDomes(input as never);
        if (mode === "spheroid-volume") return computeSpheroidVolume(input as never);
        return computeGrowthTgi(input as never);
      }
      case "path-analysis":
        // Sweep 181: a typo mode fit the serial model with
        // saturated df (neither branch matched).
        return fitPathAnalysis(arr(input.matrix, "matrix"), modeOf(input, ["serial", "saturated"], "serial") as never);
      case "permanova-distance": return analyzePermanova(input as never);
      case "permutation-test":
        return analyzePermutationTest({ ...input, mode: modeOf(input, ["two-sample", "paired"], "paired") } as never);
      case "pharmacokinetics-allometry": {
        const mode = modeOf(input, ["allometric-scaling", "fda-hed-mrsd", "mabel-dose"], "allometric-scaling");
        if (mode === "fda-hed-mrsd") return computeFdaHedMrsd(input as never);
        if (mode === "mabel-dose") return computeMabelDose(input as never);
        return computeAllometricScaling(input as never);
      }
      case "pk-two-compartment": return fitPkTwoCompartment(input as never);
      case "pls-regression": return fitPlsRegression(input as never);
      case "propensity-iptw": return fitPropensityIptw(arr(input.rows, "rows"), arr(input.covNames, "covNames"));
      case "protein-stability-arrhenius": {
        const mode = modeOf(input, ["arrhenius-stability", "gibbs-helmholtz", "q10-shelf-life"], "arrhenius-stability");
        if (mode === "gibbs-helmholtz") return computeGibbsHelmholtz(input as never);
        if (mode === "q10-shelf-life") return computeQ10ShelfLife(input as never);
        return computeArrheniusStability(input as never);
      }
      case "protein-tff-a280": {
        const mode = modeOf(input, ["diafiltration", "protein-a280", "ultrafiltration"], "diafiltration");
        if (mode === "protein-a280") return computeProteinA280(input as never);
        if (mode === "ultrafiltration") return computeUltrafiltration(input as never);
        return computeDiafiltration(input as never);
      }
      case "quantile-regression": return fitQuantileRegression(input as never);
      case "radioligand-binding": {
        const mode = modeOf(input, ["cheng-prusoff", "scatchard-linear", "specific-activity-fmol"], "cheng-prusoff");
        if (mode === "scatchard-linear") return computeScatchardLinear(arr(input.points, "points"));
        if (mode === "specific-activity-fmol") return computeSpecificActivityFmol(input as never);
        return computeChengPrusoffWb(input as never);
      }
      case "ridge-collinearity": return computeRidgeCollinearity(input as never);
      case "rmst-suite": return computeRmstComparison(input as never);
      case "rsm-quadratic": return fitRsmQuadratic(input as never);
      case "seasonal-trend":
        return decomposeSeasonalTrend({ ...input, mode: modeOf(input, ["additive", "multiplicative"], "additive") } as never);
      case "segmented-regression": return fitSegmentedRegression(input as never);
      case "single-cell-depth": {
        const mode = modeOf(input, ["capture-doublets", "rare-cell-power", "sequencing-budget"], "capture-doublets");
        if (mode === "rare-cell-power") return computeRareCellPower(input as never);
        if (mode === "sequencing-budget") return computeSequencingBudget(input as never);
        return computeCaptureDoublets(input as never);
      }
      case "spectral-flow-panel": {
        const mode = modeOf(input, ["antibody-master-mix", "spillover-spread", "stain-index"], "antibody-master-mix");
        if (mode === "spillover-spread") return computeSpilloverSpread(input as never);
        if (mode === "stain-index") return computeStainIndex(input as never);
        return computeAntibodyMasterMix(input as never);
      }
      case "spr-kinetic-binding": {
        const mode = modeOf(input, ["association-kinetics", "spr-affinity", "spr-rmax"], "association-kinetics");
        if (mode === "spr-affinity") return computeSprAffinity(input as never);
        if (mode === "spr-rmax") return computeSprRmax(input as never);
        return computeAssociationKinetics(input as never);
      }
      case "tmdd-receptor-occupancy": {
        const mode = modeOf(input, ["receptor-occupancy", "target-engagement-dose", "tmdd-clearance"], "receptor-occupancy");
        if (mode === "target-engagement-dose") return computeTargetEngagementDose(input as never);
        if (mode === "tmdd-clearance") return computeTmddClearance(input as never);
        return computeReceptorOccupancy(input as never);
      }
      case "tobit-regression": return fitTobitLeftCensored(arr(input.xs, "xs"), arr(input.ys, "ys"), input.threshold);
      case "variance-homogeneity": return computeVarianceHomogeneity(arr(input.groupsInput, "groupsInput"));
      case "viral-vector-titer": {
        const mode = modeOf(input, ["aav-qpcr-titer", "in-vivo-dose", "lentivirus-facs-titer"], "aav-qpcr-titer");
        if (mode === "in-vivo-dose") return computeInVivoDose(input as never);
        if (mode === "lentivirus-facs-titer") return computeLentivirusFacsTiter(input as never);
        return computeAavQpcrTiter(input as never);
      }
      case "weibull-aft": return fitWeibullReliability(arr(input.rows, "rows"));
      case "wls-heteroscedasticity": return computeWlsRegression(input as never);
      case "zero-inflated-poisson": return fitZeroInflatedPoisson(arr(input.counts, "counts"));
      case "ordinal-logistic": return fitOrdinalLogistic(arr(input.xs, "xs"), arr(input.ys, "ys"));
      case "beta-regression": return fitBetaRegression(arr(input.xs, "xs"), arr(input.ys, "ys"));
      case "kalman-filter": return runKalmanFilterSmoother(arr(input.observations, "observations"), input.processVariance, input.observationVariance);
      case "markov-chain": return analyzeMarkovChain(arr(input.matrix, "matrix"), input.steps ?? 20);
      case "moran-spatial": return computeSpatialAutocorr(arr(input.xs, "xs"), arr(input.ys, "ys"), arr(input.values, "values"), input.power ?? 1);
      case "firth-logistic": return fitFirthLogistic(arr(input.xs, "xs"), arr(input.ys, "ys"));
      case "qnmr-purity": {
        const mode = modeOf(input, ["purity", "potency", "relaxation"], "purity");
        if (mode === "potency") return computeQnmrPotency(input as never);
        if (mode === "relaxation") return computeQnmrRelaxation(input as never);
        return computeQnmrPurity(input as never);
      }
      case "cd-ellipticity": {
        const mode = modeOf(input, ["mre", "helix", "ratio"], "mre");
        if (mode === "helix") return computeHelixScholtzBaldwin(input as never);
        if (mode === "ratio") return computeCdRatio222To208(input as never);
        return computeCdMre(input as never);
      }
      case "hts-zprime-ssmd": {
        const mode = modeOf(input, ["zprime", "ssmd", "hit-calling"], "zprime");
        if (mode === "ssmd") return computeSsmd(arr(input.pos, "pos"), arr(input.neg, "neg"));
        if (mode === "hit-calling") return computeHitCalling(arr(input.values, "values"), input.threshold ?? 3, input.direction ?? "high");
        return computeZPrime(arr(input.pos, "pos"), arr(input.neg, "neg"));
      }
      case "protein-purification": {
        const mode = modeOf(input, ["table", "lysis", "a280"], "table");
        if (mode === "lysis") return computeLysisYield(input as never);
        if (mode === "a280") return computeA280Concentration(input as never);
        return computePurificationTable(String(input.text ?? ""));
      }
      case "gibson-assembly": {
        const mode = modeOf(input, ["gibson", "golden-gate", "t4-ligation"], "gibson");
        if (mode === "golden-gate") return computeGoldenGate(input as never);
        if (mode === "t4-ligation") return computeT4Ligation(input as never);
        return computeGibsonAssembly(input as never);
      }
      case "itc-thermodynamics": {
        const mode = modeOf(input, ["thermo", "wiseman", "dilution"], "thermo");
        if (mode === "wiseman") return computeWisemanC(input as never);
        if (mode === "dilution") return computeItcDilution(input as never);
        return computeItcThermo(input as never);
      }
      case "mantel-matrix": return computeMantelTest(arr(input.matrixA, "matrixA"), arr(input.matrixB, "matrixB"), { method: input.method, permutations: input.permutations, seed: input.seed });
      case "empirical-bayes": return computeEmpiricalBayes(arr(input.estimates, "estimates"), arr(input.ses, "ses"));
      case "transfection-ddct": {
        const mode = modeOf(input, ["sirna", "plasmid", "ddct"], "sirna");
        if (mode === "plasmid") return computePlasmidMasterMix(input as never);
        if (mode === "ddct") return computeDdctKnockdown(input as never);
        return computeSirnaMasterMix(input as never);
      }
      case "buffer-ionic-strength": {
        const mode = modeOf(input, ["ionic", "henderson-hasselbalch", "tris"], "ionic");
        if (mode === "henderson-hasselbalch") return computeHendersonHasselbalch(input as never);
        if (mode === "tris") return computeTrisTemperature(input as never);
        return computeIonicStrength(arr(input.ions, "ions"), input.tempC ?? 25);
      }
      case "weighted-kappa-gwet": return computeWeightedKappaGwet(arr(input.table, "table"));
      case "cusum-ewma-spc": return computeCusumEwma(arr(input.values, "values"), { target: input.target, sigma: input.sigma, k: input.k, h: input.h, lambda: input.lambda, L: input.L });
      case "hurdle-poisson": return computeHurdlePoisson(arr(input.counts, "counts"));
      case "deming-passing-bablok": return computeDemingPassingBablok(arr(input.xs, "xs"), arr(input.ys, "ys"), input.lambdas);
      case "flow-staining-spillover": {
        const mode = modeOf(input, ["staining", "spillover"], "staining");
        if (mode === "spillover") return computeSpillover(input as never);
        return computeStainingIndex(input as never);
      }
      case "western-densitometry": return computeDensitometry(input as never);
      case "primer-tm-gc": return computePrimerTm(input as never);
      case "michaelis-menten-ki": {
        const mode = modeOf(input, ["mm", "ki"], "mm");
        if (mode === "ki") return computeKiChengPrusoff(input as never);
        return computeMichaelisMenten(input as never);
      }
      case "bland-altman-proportional": return computeBlandAltman(arr(input.xs, "xs"), arr(input.ys, "ys"));
      case "youden-threshold": return computeYoudenThreshold(arr(input.positive, "positive"), arr(input.negative, "negative"));
      case "zero-inflated-nb": return computeZeroInflatedNb(arr(input.counts, "counts"));
      case "ridge-trace-vif": return computeRidgeVif(arr(input.predictors, "predictors"), arr(input.y, "y"), input.lambdas);
      case "elisa-4pl-backcalc": {
        const mode = modeOf(input, ["backcalc", "linearity"], "backcalc");
        if (mode === "linearity") return computeDilutionLinearity(input as never);
        return computeElisaBackcalc(input as never);
      }
      case "viability-ic50": return computeViabilityIc50(input as never);
      case "plasmid-copy-ligation": {
        const mode = modeOf(input, ["copy", "ligation"], "copy");
        if (mode === "ligation") return computeLigation(input as never);
        return computePlasmidCopy(input as never);
      }
      case "qpcr-efficiency": {
        const mode = modeOf(input, ["standards", "slope"], "standards");
        if (mode === "slope") return computeQpcrEfficiency({ slope: input.slope });
        return computeQpcrEfficiency({ standards: arr(input.standards, "standards") });
      }
      case "multinomial-logit": return fitMultinomialLogit(arr(input.xs, "xs"), arr(input.ys, "ys"));
      case "bivariate-copula": return fitBivariateCopulas(arr(input.xs, "xs"), arr(input.ys, "ys"));
      case "maldi-ms-adduct": {
        const mode = modeOf(input, ["ladder", "adducts", "ppm"], "ladder");
        if (mode === "adducts") return computeMsAdducts(input as never);
        if (mode === "ppm") return computePpmError(input as never);
        return computeChargeLadder(input as never);
      }
      case "freeze-thaw-osmotic": {
        const mode = modeOf(input, ["cpa", "dilution", "recovery"], "cpa");
        if (mode === "dilution") return computeStepwiseDilution(input as never);
        if (mode === "recovery") return computeThawRecovery(input as never);
        return computeCpaOsmolality(input as never);
      }
      case "hidden-markov-viterbi": return decodeGaussianHmm2(input as never);
      case "stratified-logrank": return computeStratifiedLogRank(arr(input.rows, "rows"));
      case "enzyme-turnover-kcat": {
        const mode = modeOf(input, ["kcat", "specact", "morrison"], "kcat");
        if (mode === "specact") return computeKcatFromSpecAct(input as never);
        if (mode === "morrison") return computeMorrisonKi(input as never);
        return computeEnzymeKcat(input as never);
      }
      case "spectro-beer-mix": {
        const mode = modeOf(input, ["mix", "purity", "path"], "mix");
        if (mode === "purity") return computeNucleicAcidPurity(input as never);
        if (mode === "path") return computePathlengthNorm(input as never);
        return computeVierordtMix(input as never);
      }
      case "log-logistic-aft": return fitLogLogisticAft(arr(input.rows, "rows"));
      case "competing-risks-cif": return computeCompetingRisksCif(input as never);
      case "sec-mw-calibration": {
        const mode = modeOf(input, ["calibrate", "resolution", "loading"], "calibrate");
        if (mode === "resolution") return computeSecResolution(input as never);
        if (mode === "loading") return computeSecLoading(input as never);
        return computeSecCalibration(input as never);
      }
      case "membrane-dialysis": {
        const mode = modeOf(input, ["batch", "diafiltration", "mwco"], "batch");
        if (mode === "diafiltration") return computeDialysisDiafiltration(input as never);
        if (mode === "mwco") return computeMwcoRecommendation(input as never);
        return computeBatchDialysis(input as never);
      }
      case "bliss-loewe-synergy": return computeDrugSynergy(arr(input.rows, "rows"));
      case "poisson-changepoint": return detectChangepoints(input as never);
      case "nanoparticle-encapsulation": {
        const mode = modeOf(input, ["ee-dl", "release", "dose"], "ee-dl");
        if (mode === "release") return computeKorsmeyerPeppas(input as never);
        if (mode === "dose") return computeNanoparticleDose(input as never);
        return computeEncapsulationLoading(input as never);
      }
      case "fluorescence-anisotropy": {
        const mode = modeOf(input, ["anisotropy", "kd-fit", "perrin"], "anisotropy");
        if (mode === "kd-fit") return fitAnisotropyKd(input as never);
        if (mode === "perrin") return computePerrinHydrodynamics(input as never);
        return computeAnisotropyPolarization(input as never);
      }
      case "clsi-ep05-precision": return computeClsiEp05Precision(arr(input.rows, "rows"));
      case "funnel-egger-bias": return computeFunnelPublicationBias(arr(input.studies, "studies"));
      case "lcms-matrix-recovery": {
        const mode = modeOf(input, ["matrix-recovery", "carryover", "isr"], "matrix-recovery");
        if (mode === "carryover") return computeLcmsCarryover(input as never);
        if (mode === "isr") return computeIsrCompliance(input as never);
        return computeMatrixRecovery(input as never);
      }
      case "chromatography-gradient": {
        const mode = modeOf(input, ["scale", "dwell", "mobile-phase"], "scale");
        if (mode === "dwell") return computeDwellVolume(input as never);
        if (mode === "mobile-phase") return computeMobilePhasePrep(input as never);
        return computeGradientScale(input as never);
      }
      case "clsi-ep06-linearity": return computeClsiEp06Linearity(input as never);
      case "p-curve-evidential": return computePCurveEvidential(arr(input.pValues, "pValues"));
      case "thermal-shift-dsf": {
        const mode = modeOf(input, ["melt-tm", "delta-tm", "vanthoff"], "melt-tm");
        if (mode === "delta-tm") return computeDeltaTmShift(input as never);
        if (mode === "vanthoff") return computeDsfVanthoff(input as never);
        return computeDsfMeltTm(input as never);
      }
      case "auc-sedimentation": {
        const mode = modeOf(input, ["s20w", "svedberg-mw", "frictional"], "s20w");
        if (mode === "svedberg-mw") return computeSvedbergMw(input as never);
        if (mode === "frictional") return computeFrictionalRatio(input as never);
        return computeS20wCorrection(input as never);
      }
      case "mantel-cox-trend": return computeMantelCoxTrend(arr(input.rows, "rows"));
      case "nonparam-equivalence-tost": return computeNonparamTost(input as never);
      case "cyclic-voltammetry": {
        const mode = modeOf(input, ["randles-sevcik", "reversibility", "cottrell"], "randles-sevcik");
        if (mode === "reversibility") return computeCvReversibility(input as never);
        if (mode === "cottrell") return computeCottrellDiffusion(input as never);
        return computeRandlesSevcik(input as never);
      }
      case "osmotic-pump-dosing": {
        const mode = modeOf(input, ["fill-conc", "steady-state", "stability"], "fill-conc");
        if (mode === "steady-state") return computeInfusionCss(input as never);
        if (mode === "stability") return computePumpThermalRate(input as never);
        return computeOsmoticFill(input as never);
      }
      case "clsi-ep17-lob-lod": return computeClsiEp17LobLod(input as never);
      case "grim-sprite-audit": return computeGrimGrimmerAudit(input as never);
      case "silac-tmt-proteomics": {
        const mode = modeOf(input, ["silac", "tmt", "digest"], "silac");
        if (mode === "tmt") return computeTmtLabeling(input as never);
        if (mode === "digest") return computeTrypsinDigest(input as never);
        return computeSilacIncorporation(input as never);
      }
      case "in-vitro-clint-ivive": {
        const mode = modeOf(input, ["clint", "well-stirred", "fu-inc"], "clint");
        if (mode === "well-stirred") return computeWellStirredCl(input as never);
        if (mode === "fu-inc") return computeAustinFuMic(input as never);
        return computeMicrosomalClint(input as never);
      }
      case "shewhart-p-u-chart": return computeAttributeChart(input as never);
      case "sequential-sprt-wald": return computeWaldSprt(input as never);
      case "caco2-papp-efflux": {
        const mode = modeOf(input, ["papp", "recovery", "teer"], "papp");
        if (mode === "recovery") return computeTranswellRecovery(input as never);
        if (mode === "teer") return computeTeerIntegrity(input as never);
        return computeCaco2Papp(input as never);
      }
      case "isoelectric-charge-peptide": {
        const mode = modeOf(input, ["charge", "extinction", "hydropathy"], "charge");
        if (mode === "extinction") return computePeptideExtinction(input as never);
        if (mode === "hydropathy") return computePeptideHydropathy(input as never);
        return computePeptideChargePi(input as never);
      }
      case "simon-two-stage-trial": return computeSimonTwoStage(input as never);
      case "nelson-aalen-hazard": return computeNelsonAalen(input as never);
      case "electroporation-field": {
        const mode = modeOf(input, ["field-tau", "energy", "cuvette-scale"], "field-tau");
        if (mode === "energy") return computeElectroporationHeating(input as never);
        if (mode === "cuvette-scale") return computeCuvetteScaling(input as never);
        return computeElectroporationField(input as never);
      }
      case "bioprocess-kla-otr": {
        const mode = modeOf(input, ["otr", "power", "scale-up"], "otr");
        if (mode === "power") return computeImpellerPower(input as never);
        if (mode === "scale-up") return computeScaleUpPv(input as never);
        return computeOtrKla(input as never);
      }
      case "dunnett-many-to-one": return computeDunnettManyToOne(input as never);
      case "diagnostic-odds-bivariate": return computeDtaMetaAnalysis(input as never);
      case "pcr-touchdown-annealing": {
        const mode = modeOf(input, ["annealing", "touchdown", "master-mix"], "annealing");
        if (mode === "touchdown") return computeTouchdownSchedule(input as never);
        if (mode === "master-mix") return computeTouchdownPcrMasterMix(input as never);
        return computePcrAnnealing(input as never);
      }
      case "lipophilicity-logd-pka": {
        const mode = modeOf(input, ["logd", "solubility-ph", "ligand-efficiency"], "logd");
        if (mode === "solubility-ph") return computePhSolubility(input as never);
        if (mode === "ligand-efficiency") return computeLigandEfficiency(input as never);
        return computeLogDAtPh(input as never);
      }
      case "scheffe-tukey-hsd": {
        const mode = modeOf(input, ["tukey-kramer", "scheffe-contrast"], "tukey-kramer");
        if (mode === "scheffe-contrast") return computeScheffeContrast(input as never);
        return computeTukeyKramerHsd(input as never);
      }
      case "fleiss-kappa-rater": return computeFleissKappaRater(input as never);
      case "hplc-van-deemter": {
        const mode = modeOf(input, ["van-deemter", "purnell-rs", "backpressure"], "van-deemter");
        if (mode === "purnell-rs") return computePurnellResolution(input as never);
        if (mode === "backpressure") return computeColumnBackpressure(input as never);
        return computeVanDeemter(input as never);
      }
      case "renal-gfr-dose-adjust": {
        const mode = modeOf(input, ["egfr", "renal-adjust", "auc-dosing"], "egfr");
        if (mode === "renal-adjust") return computeRenalDoseAdjust(input as never);
        if (mode === "auc-dosing") return computeAucTargetDose(input as never);
        return computeEgfrCkdEpi(input as never);
      }
      case "kaplan-meier-sample-accrual": return computeLachinFoulkesAccrual(input as never);
      case "power-equivalence-tost-n": {
        const mode = modeOf(input, ["parallel-mean", "crossover-be", "two-proportion"], "parallel-mean");
        if (mode === "crossover-be") return computeTostBioequivN(input as never);
        if (mode === "two-proportion") return computeTostProportionN(input as never);
        return computeTostParallelN(input as never);
      }
      case "cell-cycle-doubling-flow": {
        const mode = modeOf(input, ["cfse-index", "s-phase-transit", "passage-schedule"], "cfse-index");
        if (mode === "s-phase-transit") return computeSPhaseTransit(input as never);
        if (mode === "passage-schedule") return computePassageSchedule(input as never);
        return computeCfseProliferation(input as never);
      }
      case "formulation-tonicity-osmol": {
        const mode = modeOf(input, ["nacl-equiv", "freezing-point", "excipient-osmol"], "nacl-equiv");
        if (mode === "freezing-point") return computeFreezingPointTonicity(input as never);
        if (mode === "excipient-osmol") return computeExcipientOsmolality(input as never);
        return computeNaClEquivTonicity(input as never);
      }
      case "bayesian-diagnostic-fagan": return computeBayesianFagan(input as never);
      case "anderson-darling-normality": return computeNormalityBattery(input as never);
      case "michaelis-inhibition-types": {
        const mode = modeOf(input, ["apparent-km-vmax", "dixon-ki", "mixed-inhibition"], "apparent-km-vmax");
        if (mode === "dixon-ki") return computeDixonKi(input as never);
        if (mode === "mixed-inhibition") return computeMixedVelocity(input as never);
        return computeApparentInhibition(input as never);
      }
      case "rna-seq-tpm-fpkm": {
        const mode = modeOf(input, ["tpm-fpkm", "size-factors", "library-depth"], "tpm-fpkm");
        if (mode === "size-factors") return computeMedianRatioSizeFactors(input as never);
        if (mode === "library-depth") return computeRnaSeqDepthTarget(input as never);
        return computeTpmFpkmCpm(input as never);
      }
      case "mann-whitney-hodges-ci": return computeMannWhitneyHodges(input as never);
      case "cohen-d-power-precision": {
        const mode = modeOf(input, ["ci-width-mean", "ci-width-prop", "type-s-m-error"], "ci-width-mean");
        if (mode === "ci-width-prop") return computePrecisionPropN(input as never);
        if (mode === "type-s-m-error") return computeTypeSMError(input as never);
        return computePrecisionMeanN(input as never);
      }
      case "allometric-dose-hed": {
        const mode = modeOf(input, ["fda-hed-mrsd", "bsa-dose", "mabel-dose"], "fda-hed-mrsd");
        if (mode === "bsa-dose") return computeHumanBsaDose(input as never);
        if (mode === "mabel-dose") return computeMabelStartingDose(input as never);
        return computeSpeciesFdaHedMrsd(input as never);
      }
      case "centrifuge-sucrose-gradient": {
        const mode = modeOf(input, ["sucrose-density", "cscl-ri", "k-factor-scale"], "sucrose-density");
        if (mode === "cscl-ri") return computeCsclDensityFromRi(input as never);
        if (mode === "k-factor-scale") return computeKFactorRunTime(input as never);
        return computeSucroseDensity(input as never);
      }
      case "mcnemar-stuart-maxwell": return computeStuartMaxwell(input as never);
      case "brier-net-benefit-dca": return computeCalibrationRecalibration(input as never);
      case "crystallography-matthews": {
        const mode = modeOf(input, ["matthews-vm", "bragg-resolution", "cryoem-grid"], "matthews-vm");
        if (mode === "bragg-resolution") return computeBraggResolution(input as never);
        if (mode === "cryoem-grid") return computeCryoEmGridDensity(input as never);
        return computeMatthewsCoeff(input as never);
      }
      case "radioligand-cheng-ki": {
        const mode = modeOf(input, ["schild-pa2", "functional-kb", "black-leff"], "schild-pa2");
        if (mode === "functional-kb") return computeFunctionalKb(input as never);
        if (mode === "black-leff") return computeBlackLeffResponse(input as never);
        return computeRadioligandSchild(input as never);
      }
      case "poisson-smr-attributable": {
        const mode = modeOf(input, ["smr-byar", "paf-levin", "direct-std-rate"], "smr-byar");
        if (mode === "paf-levin") return computePafLevin(input as never);
        if (mode === "direct-std-rate") return computeDirectStdRate(input as never);
        return computeSmrByar(input as never);
      }
      case "bootstrap-bca-ratio": return computeBootstrapBcaRatio(input as never);
      case "oligo-duplex-gibbs": {
        const mode = modeOf(input, ["nn-duplex", "salt-correction", "extinction-260"], "nn-duplex");
        if (mode === "salt-correction") return computeOwczarzySaltTm(input as never);
        if (mode === "extinction-260") return computeOligoExtinction260(input as never);
        return computeNnDuplexThermo(input as never);
      }
      case "pk-renal-hepatic-clearance": {
        const mode = modeOf(input, ["hepatic-well-stirred", "oral-bioavailability", "renal-secretion"], "hepatic-well-stirred");
        if (mode === "oral-bioavailability") return computeOralBioavailability(input as never);
        if (mode === "renal-secretion") return computeRenalSecretion(input as never);
        return computeHepaticWellStirred(input as never);
      }
      case "gage-rr-measurement": return computeGageRrAnova(input as never);
      case "meta-hksj-prediction": return computeMetaHksjPrediction(input as never);
      case "antibody-engineering-scfv": {
        const mode = modeOf(input, ["format-valency", "avidity-ceff", "affinity-koff"], "format-valency");
        if (mode === "avidity-ceff") return computeAvidityCeff(input as never);
        if (mode === "affinity-koff") return computeAffinityKoff(input as never);
        return computeFormatValency(input as never);
      }
      case "biocalorimetry-dsc-tm": {
        const mode = modeOf(input, ["dsc-cooperativity", "gibbs-stability", "ligand-dtm-kd"], "dsc-cooperativity");
        if (mode === "gibbs-stability") return computeGibbsStability(input as never);
        if (mode === "ligand-dtm-kd") return computeLigandDtmKd(input as never);
        return computeDscCooperativity(input as never);
      }
      case "survival-cure-mixture": return computeMixtureCureModel(input as never);
      case "exact-sign-wilcoxon-signed": return computeExactPairedNonparam(input as never);
      case "fermentation-chemostat-monod": {
        const mode = modeOf(input, ["chemostat-steady", "washout-productivity", "yield-rq-balance"], "chemostat-steady");
        if (mode === "washout-productivity") return computeWashoutProductivity(input as never);
        if (mode === "yield-rq-balance") return computeYieldRqBalance(input as never);
        return computeChemostatSteady(input as never);
      }
      case "iv-infusion-bolus-loading": {
        const mode = modeOf(input, ["infusion-profile", "bolus-plus-infusion", "post-infusion-decay"], "infusion-profile");
        if (mode === "bolus-plus-infusion") return computeBolusPlusInfusion(input as never);
        if (mode === "post-infusion-decay") return computePostInfusionDecay(input as never);
        return computeInfusionProfile(input as never);
      }
      case "win-ratio-hierarchical": return computeWinRatioHierarchical(input as never);
      case "bayes-factor-proportion": {
        const mode = modeOf(input, ["binomial-bf10", "correlation-bf10"], "binomial-bf10");
        if (mode === "correlation-bf10") return computeCorrelationBf10(input as never);
        return computeBinomialBf10(input as never);
      }
      case "membrane-lipid-cmc": {
        const mode = modeOf(input, ["detergent-micelle", "liposome-lamellarity", "lipid-stock-film"], "detergent-micelle");
        if (mode === "liposome-lamellarity") return computeLiposomeLamellarity(input as never);
        if (mode === "lipid-stock-film") return computeLipidStockFilm(input as never);
        return computeDetergentMicelle(input as never);
      }
      case "bioavailability-flip-flop": {
        const mode = modeOf(input, ["bateman-tmax", "flip-flop-check", "wagner-nelson"], "bateman-tmax");
        if (mode === "flip-flop-check") return computeFlipFlopCheck(input as never);
        if (mode === "wagner-nelson") return computeWagnerNelson(input as never);
        return computeBatemanTmax(input as never);
      }
      case "steigers-dependent-corr": {
        const mode = modeOf(input, ["overlapping-williams", "nonoverlapping-steiger"], "overlapping-williams");
        if (mode === "nonoverlapping-steiger") return computeNonoverlappingSteiger(input as never);
        return computeOverlappingWilliams(input as never);
      }
      case "diagnostic-net-benefit-nnt": {
        const mode = modeOf(input, ["screening-nns", "threshold-utility"], "screening-nns");
        if (mode === "threshold-utility") return computeThresholdUtility(input as never);
        return computeScreeningNns(input as never);
      }
      case "chromatin-chip-enrichment": {
        const mode = modeOf(input, ["percent-input", "fold-enrichment", "spikein-scale"], "percent-input");
        if (mode === "fold-enrichment") return computeChipFoldEnrichment(input as never);
        if (mode === "spikein-scale") return computeChipSpikeinScale(input as never);
        return computeChipPercentInput(input as never);
      }
      case "toxicology-margin-ti": {
        const mode = modeOf(input, ["ti-csf", "exposure-mos", "herg-safety-margin"], "ti-csf");
        if (mode === "exposure-mos") return computeExposureMos(input as never);
        if (mode === "herg-safety-margin") return computeHergSafetyMargin(input as never);
        return computeTiCsf(input as never);
      }
      case "bland-altman-replicates": return computeBlandAltmanReplicates(input as never);
      case "multivariate-power-manova": {
        const mode = modeOf(input, ["wilks-pillai-f", "manova-power"], "wilks-pillai-f");
        if (mode === "manova-power") return computeManovaPower(input as never);
        return computeManovaWilksPillai(input as never);
      }
      case "spectroscopy-circular-fluo": {
        const mode = modeOf(input, ["quantum-yield", "stern-volmer", "inner-filter"], "quantum-yield");
        if (mode === "stern-volmer") return computeSternVolmer(input as never);
        if (mode === "inner-filter") return computeInnerFilter(input as never);
        return computeQuantumYield(input as never);
      }
      case "biologics-formulation-visc": {
        const mode = modeOf(input, ["syringe-glide-force", "ross-minton-visc", "injectable-dose-vol"], "syringe-glide-force");
        if (mode === "ross-minton-visc") return computeRossMintonVisc(input as never);
        if (mode === "injectable-dose-vol") return computeInjectableDoseVol(input as never);
        return computeSyringeGlideForce(input as never);
      }
      case "sensitivity-evalue-bias": {
        const mode = modeOf(input, ["rr-evalue", "smd-hr-evalue"], "rr-evalue");
        if (mode === "smd-hr-evalue") return computeSmdHrEvalue(input as never);
        return computeRrEvalue(input as never);
      }
      case "zero-truncated-poisson": return computeZeroTruncatedPoisson(input as never);
      case "protein-crosslink-nhs": {
        const mode = modeOf(input, ["molar-excess-rxn", "dol-spectro", "hydrolysis-half-life"], "molar-excess-rxn");
        if (mode === "dol-spectro") return computeDolSpectro(input as never);
        if (mode === "hydrolysis-half-life") return computeHydrolysisHalfLife(input as never);
        return computeMolarExcessRxn(input as never);
      }
      case "drug-interaction-ddi-static": {
        const mode = modeOf(input, ["r1-reversible", "r2-tdi-mbi", "r3-induction"], "r1-reversible");
        if (mode === "r2-tdi-mbi") return computeR2TdiMbi(input as never);
        if (mode === "r3-induction") return computeR3Induction(input as never);
        return computeR1Reversible(input as never);
      }
      case "equivalence-paired-tost": return computePairedTost(input as never);
      case "grubb-dixon-rosner": {
        const mode = modeOf(input, ["rosner-esd", "dixon-q"], "rosner-esd");
        if (mode === "dixon-q") return computeDixonQ(input as never);
        return computeRosnerEsd(input as never);
      }
      case "chromatography-ion-exchange": {
        const mode = modeOf(input, ["iex-resin-ph", "salt-gradient-cv", "dbc-load-sizing"], "iex-resin-ph");
        if (mode === "salt-gradient-cv") return computeSaltGradientCv(input as never);
        if (mode === "dbc-load-sizing") return computeDbcLoadSizing(input as never);
        return computeIexResinPh(input as never);
      }
      case "receptor-reserve-furchgott": {
        const mode = modeOf(input, ["furchgott-ka", "receptor-reserve-pct", "partial-agonist-kp"], "furchgott-ka");
        if (mode === "receptor-reserve-pct") return computeReceptorReservePct(input as never);
        if (mode === "partial-agonist-kp") return computePartialAgonistKp(input as never);
        return computeFurchgottKa(input as never);
      }
      case "cronbach-mcdonald-omega": return computeCronbachMcdonaldOmega(input as never);
      case "kaplan-meier-median-ci": return computeKaplanMeierMedianCi(input as never);
      case "microplate-dilution-matrix": {
        const mode = modeOf(input, ["checkerboard-2d", "dose-series-stock", "plate-dead-volume"], "checkerboard-2d");
        if (mode === "dose-series-stock") return computeDoseSeriesStock(input as never);
        if (mode === "plate-dead-volume") return computePlateDeadVolume(input as never);
        return computeCheckerboard2d(input as never);
      }
      case "pk-noncompartmental-mrt": {
        const mode = modeOf(input, ["nca-lin-log", "nca-steady-state", "nca-extrap-qc"], "nca-lin-log");
        if (mode === "nca-steady-state") return computeNcaSteadyState(input as never);
        if (mode === "nca-extrap-qc") return computeNcaExtrapQc(input as never);
        return computeNcaLinLog(input as never);
      }
      case "farrington-manning-ni": return computeFarringtonManningNi(input as never);
      case "games-howell-posthoc": return computeGamesHowellPosthoc(input as never);
      case "restriction-digest-mix": {
        const mode = modeOf(input, ["digest-master-mix", "glycerol-star-check", "fragment-pmol-ends"], "digest-master-mix");
        if (mode === "glycerol-star-check") return computeGlycerolStarCheck(input as never);
        if (mode === "fragment-pmol-ends") return computeFragmentPmolEnds(input as never);
        return computeDigestMasterMix(input as never);
      }
      case "pkpd-effect-compartment": {
        const mode = modeOf(input, ["biophase-ke0-lag", "indirect-turnover-pd", "pkpd-driver-index"], "biophase-ke0-lag");
        if (mode === "indirect-turnover-pd") return computeIndirectTurnoverPd(input as never);
        if (mode === "pkpd-driver-index") return computePkpdDriverIndex(input as never);
        return computeBiophaseKe0Lag(input as never);
      }
      case "fleming-harrington-logrank": return computeFlemingHarringtonLogrank(input as never);
      case "process-capability-cpk": return computeProcessCapabilityCpk(input as never);
      case "sdspage-gel-casting": {
        const mode = modeOf(input, ["resolving-stacking-mix", "target-kda-selector", "gradient-gel-solutions"], "resolving-stacking-mix");
        if (mode === "target-kda-selector") return computeTargetKdaSelector(input as never);
        if (mode === "gradient-gel-solutions") return computeGradientGelSolutions(input as never);
        return computeResolvingStackingMix(input as never);
      }
      case "plasma-protein-binding": {
        const mode = modeOf(input, ["red-fu-dilution", "blood-plasma-rb", "unbound-target-margin"], "red-fu-dilution");
        if (mode === "blood-plasma-rb") return computeBloodPlasmaRb(input as never);
        if (mode === "unbound-target-margin") return computeUnboundTargetMargin(input as never);
        return computeRedFuDilution(input as never);
      }
      case "harman-bartlett-kmo": return computeHarmanBartlettKmo(input as never);
      case "cochran-q-repeated": return computeCochranQRepeated(input as never);
      case "golden-gate-assembly": {
        const mode = modeOf(input, ["multipart-stoichiometry", "reaction-master-mix", "cycle-efficiency-plan"], "multipart-stoichiometry");
        if (mode === "reaction-master-mix") return computeGgReactionMasterMix(input as never);
        if (mode === "cycle-efficiency-plan") return computeGgCycleEfficiencyPlan(input as never);
        return computeGgMultipartStoichiometry(input as never);
      }
      case "dissolution-f2-weibull": {
        const mode = modeOf(input, ["fda-f1-f2-similarity", "peppas-release-kinetics", "bcs-dose-number"], "fda-f1-f2-similarity");
        if (mode === "peppas-release-kinetics") return computePeppasReleaseKinetics(input as never);
        if (mode === "bcs-dose-number") return computeBcsDoseNumber(input as never);
        return computeFdaF1F2Similarity(input as never);
      }
      case "time-dependent-roc": return computeTimeDependentRoc(input as never);
      case "mood-median-fligner": return computeMoodMedianFligner(input as never);
      case "sterile-filter-vmax": {
        const mode = modeOf(input, ["vmax-sizing", "area-safety-factor", "flux-pressure-drop"], "vmax-sizing");
        if (mode === "area-safety-factor") return computeAreaSafetyFactor(input as never);
        if (mode === "flux-pressure-drop") return computeFluxPressureDrop(input as never);
        return computeVmaxSizing(input as never);
      }
      case "pediatric-bsa-dosing": {
        const mode = modeOf(input, ["bsa-oncology-dose", "calvert-carboplatin", "pediatric-maturation"], "bsa-oncology-dose");
        if (mode === "calvert-carboplatin") return computeCalvertCarboplatin(input as never);
        if (mode === "pediatric-maturation") return computePediatricMaturation(input as never);
        return computeBsaOncologyDose(input as never);
      }
      case "hosmer-lemeshow-gof": return computeHosmerLemeshowGof(input as never);
      case "control-chart-xbar-r": return computeControlChartXbarR(input as never);
      case "sanger-sequencing-prep": {
        const mode = modeOf(input, ["sanger-premix", "bigdye-dilution", "sanger-tiling"], "sanger-premix");
        if (mode === "bigdye-dilution") return computeBigDyeDilution(input as never);
        if (mode === "sanger-tiling") return computeSangerTilingCoverage(input as never);
        return computeSangerPremix(input as never);
      }
      case "transdermal-fick-flux": {
        const mode = modeOf(input, ["fick-steady-flux", "potts-guy-kp", "lag-time-diffusivity"], "fick-steady-flux");
        if (mode === "potts-guy-kp") return computePottsGuyKp(input as never);
        if (mode === "lag-time-diffusivity") return computeLagTimeDiffusivity(input as never);
        return computeFickSteadyFlux(input as never);
      }
      case "siegel-tukey-ansari": return computeSiegelTukeyAnsari(input as never);
      case "mantel-haenszel-rr": return computeMantelHaenszelRr(input as never);
      case "cell-sorting-purity": {
        const mode = modeOf(input, ["droplet-poisson-abort", "sort-time-yield", "collection-tube-vol"], "droplet-poisson-abort");
        if (mode === "sort-time-yield") return computeSortTimeYield(input as never);
        if (mode === "collection-tube-vol") return computeCollectionTubeVol(input as never);
        return computeDropletPoissonAbort(input as never);
      }
      case "first-in-human-mabel": {
        const mode = modeOf(input, ["mabel-ro-dose", "mrsd-safety-margin", "escalation-cohorts"], "mabel-ro-dose");
        if (mode === "mrsd-safety-margin") return computeMrsdSafetyMargin(input as never);
        if (mode === "escalation-cohorts") return computeEscalationCohorts(input as never);
        return computeMabelRoDose(input as never);
      }
      case "page-trend-repeated": return computePageTrendRepeated(input as never);
      case "somers-d-goodman-kruskal": return computeSomersDGoodmanKruskal(input as never);
      case "protein-precip-amsulf": {
        const mode = modeOf(input, ["amsulf-cut-grams", "two-step-cut-plan", "dialysis-salt-decay"], "amsulf-cut-grams");
        if (mode === "two-step-cut-plan") return computeTwoStepCutPlan(input as never);
        if (mode === "dialysis-salt-decay") return computeDialysisSaltDecay(input as never);
        return computeAmsulfCutGrams(input as never);
      }
      case "dose-proportionality-pk": {
        const mode = modeOf(input, ["power-model-smith", "dose-normalized-qc", "mm-saturable-cl"], "power-model-smith");
        if (mode === "dose-normalized-qc") return computeDoseNormalizedQc(input as never);
        if (mode === "mm-saturable-cl") return computeMmSaturableCl(input as never);
        return computePowerModelSmith(input as never);
      }
      case "trimmed-yuen-welch": return computeTrimmedYuenWelch(input as never);
      case "nelson-runs-wald-wolfowitz": return computeNelsonRunsWaldWolfowitz(input as never);
      case "ivt-mrna-synthesis": {
        const mode = modeOf(input, ["t7-ivt-mastermix", "cap-gtp-stoich", "mrna-a260-yield"], "t7-ivt-mastermix");
        if (mode === "cap-gtp-stoich") return computeCapGtpStoich(input as never);
        if (mode === "mrna-a260-yield") return computeMrnaA260Yield(input as never);
        return computeT7IvtMastermix(input as never);
      }
      case "inhalation-lung-deposition": {
        const mode = modeOf(input, ["mmad-gsd-fpf", "delivered-lung-dose", "pulmonary-systemic-ratio"], "mmad-gsd-fpf");
        if (mode === "delivered-lung-dose") return computeDeliveredLungDose(input as never);
        if (mode === "pulmonary-systemic-ratio") return computePulmonarySystemicRatio(input as never);
        return computeMmadGsdFpf(input as never);
      }
      case "van-der-waerden-rank": return computeVanDerWaerdenRank(input as never);
      case "multivariate-mardia-skew": return computeMultivariateMardiaSkew(input as never);
      case "biopanning-phage-display": {
        const mode = modeOf(input, ["library-diversity-cov", "panning-enrichment", "phage-a269-virions"], "library-diversity-cov");
        if (mode === "panning-enrichment") return computePanningEnrichment(input as never);
        if (mode === "phage-a269-virions") return computePhageA269Virions(input as never);
        return computeLibraryDiversityCov(input as never);
      }
      case "covalent-kinact-ki": {
        const mode = modeOf(input, ["kinact-ki-hyperbolic", "presteady-burst-site", "time-dep-ic50-shift"], "kinact-ki-hyperbolic");
        if (mode === "presteady-burst-site") return computePresteadyBurstSite(input as never);
        if (mode === "time-dep-ic50-shift") return computeTimeDepIc50Shift(input as never);
        return computeKinactKiHyperbolic(input as never);
      }
      case "peto-odds-meta-rare": return computePetoOddsMetaRare(input as never);
      case "wilson-newcombe-diff": return computeWilsonNewcombeDiff(input as never);
      case "protease-cleavage-tev": {
        const mode = modeOf(input, ["tev-molar-ratio", "temp-time-scaling", "cleaved-band-imac"], "tev-molar-ratio");
        if (mode === "temp-time-scaling") return computeTempTimeScaling(input as never);
        if (mode === "cleaved-band-imac") return computeCleavedBandImac(input as never);
        return computeTevMolarRatio(input as never);
      }
      case "ocular-intravitreal-pk": {
        const mode = modeOf(input, ["vitreal-thalf-mw", "trough-interval-ic90", "injection-vol-safety"], "vitreal-thalf-mw");
        if (mode === "trough-interval-ic90") return computeTroughIntervalIc90(input as never);
        if (mode === "injection-vol-safety") return computeInjectionVolSafety(input as never);
        return computeVitrealThalfMw(input as never);
      }
      case "mantel-procrustes-rv": return computeMantelProcrustesRv(input as never);
      case "acceptance-sampling-aql": return computeAcceptanceSamplingAql(input as never);
      case "yeast-transformation-liac": {
        const mode = modeOf(input, ["liac-peg-mix", "od600-harvest-prep", "cfu-efficiency-lib"], "liac-peg-mix");
        if (mode === "od600-harvest-prep") return computeOd600HarvestPrep(input as never);
        if (mode === "cfu-efficiency-lib") return computeCfuEfficiencyLib(input as never);
        return computeLiAcPegMix(input as never);
      }
      case "bioequivalence-rsabe": {
        const mode = modeOf(input, ["fda-rsabe-bound", "ema-widened-limits", "cvwr-sample-size"], "fda-rsabe-bound");
        if (mode === "ema-widened-limits") return computeEmaWidenedLimits(input as never);
        if (mode === "cvwr-sample-size") return computeCvwrSampleSize(input as never);
        return computeFdaRsabeBound(input as never);
      }
      case "durbin-bibd-rank": return computeDurbinBibdRank(input as never);
      case "spearman-brown-prophecy": return computeSpearmanBrownProphecy(input as never);
      case "baculovirus-sf9-expression": {
        const mode = modeOf(input, ["moi-virus-inoculum", "sf9-culture-split", "harvest-yield-qc"], "moi-virus-inoculum");
        if (mode === "sf9-culture-split") return computeSf9CultureSplit(input as never);
        if (mode === "harvest-yield-qc") return computeHarvestYieldQc(input as never);
        return computeMoiVirusInoculum(input as never);
      }
      case "allosteric-tern-modulator": {
        const mode = modeOf(input, ["atcm-affinity-shift", "schild-ceiling-alpha", "allosteric-efficacy-ab"], "atcm-affinity-shift");
        if (mode === "schild-ceiling-alpha") return computeSchildCeilingAlpha(input as never);
        if (mode === "allosteric-efficacy-ab") return computeAllostericEfficacyAb(input as never);
        return computeAtcmAffinityShift(input as never);
      }
      case "lin-concordance-ccc": return computeLinConcordanceCcc(input as never);
      case "cramer-von-mises-ks": return computeCramerVonMisesKs(input as never);
      case "biotinylation-nhs-labeling": {
        const mode = modeOf(input, ["nhs-reagent-excess", "haba-biotin-dol", "dye-dol-a280"], "nhs-reagent-excess");
        if (mode === "haba-biotin-dol") return computeHabaBiotinDol(input as never);
        if (mode === "dye-dol-a280") return computeDyeDolA280(input as never);
        return computeNhsReagentExcess(input as never);
      }
      case "target-engagement-ro-pk": {
        const mode = modeOf(input, ["free-drug-ro", "cavg-to-ro-target", "biomarker-imax-shift"], "free-drug-ro");
        if (mode === "cavg-to-ro-target") return computeCavgToRoTarget(input as never);
        if (mode === "biomarker-imax-shift") return computeBiomarkerImaxShift(input as never);
        return computeFreeDrugRo(input as never);
      }
      case "shannon-simpson-diversity": return computeShannonSimpsonDiversity(input as never);
      case "clsi-ep12-qualitative": return computeClsiEp12Qualitative(input as never);
      case "lentivirus-transduction-moi": {
        const mode = modeOf(input, ["lenti-volume-moi", "poisson-vcn-single", "puromycin-kill-split"], "lenti-volume-moi");
        if (mode === "poisson-vcn-single") return computePoissonVcnSingle(input as never);
        if (mode === "puromycin-kill-split") return computePuromycinKillSplit(input as never);
        return computeLentiVolumeMoi(input as never);
      }
      case "pka-henderson-solubility": {
        const mode = modeOf(input, ["hh-ph-solubility", "bcs-dose-number", "salt-screen-phmax"], "hh-ph-solubility");
        if (mode === "bcs-dose-number") return computePkaBcsDoseNumber(input as never);
        if (mode === "salt-screen-phmax") return computeSaltScreenPhmax(input as never);
        return computeHhPhSolubility(input as never);
      }
      case "bowley-medcouple-skew": return computeBowleyMedcoupleSkew(input as never);
      case "begg-mazumdar-trimfill": {
        // Sweep 186 lane A: Kendall pair loop is O(k^2); cap like the
        // Bowley/distance kernels (engine/panel cap still owed).
        if (Array.isArray(input.effects) && input.effects.length > 2000)
          throw new Error("Begg-Mazumdar pair kernel is O(k^2); provide at most 2000 studies.");
        return computeBeggMazumdarTrimFill(input as never);
      }
      case "cryoem-grid-blotting": {
        const mode = modeOf(input, ["particle-density", "electron-dose", "ctf-nyquist"], "particle-density");
        if (mode === "electron-dose") return computeCryoemElectronDose(input as never);
        if (mode === "ctf-nyquist") return computeCtfNyquistPixel(input as never);
        return computeCryoemParticleDensity(input as never);
      }
      case "pk-accumulation-ss-index": {
        const mode = modeOf(input, ["accumulation-index", "peak-trough-fluctuation", "washout-threshold"], "accumulation-index");
        if (mode === "peak-trough-fluctuation") return computePkPeakTroughFluctuation(input as never);
        if (mode === "washout-threshold") return computePkWashoutThreshold(input as never);
        return computePkAccumulationIndex(input as never);
      }
      case "skillings-mack-blocks": {
        // Sweep 186 lane A: covariance is k x k with an O(k^3) inverse
        // (k = treatments); a sparse 2000-treatment design fits the MCP
        // payload cap and would hang. Cap treatments and total cells
        // (engine/panel cap still owed).
        const blocks = input.blocks;
        if (Array.isArray(blocks) && Array.isArray(blocks[0])) {
          const treatments = blocks[0].length;
          if (treatments > 200)
            throw new Error("Skillings-Mack covariance inverse is O(k^3); provide at most 200 treatments.");
          if (blocks.length * treatments > 50000)
            throw new Error("Skillings-Mack design too large; provide at most 50000 block-treatment cells.");
        }
        return computeSkillingsMack(input as never);
      }
      case "gini-inequality-suite": return computeGiniInequality(input as never);
      case "spri-bead-cleanup": {
        const mode = modeOf(input, ["bead-ratio", "peg-nacl-final", "ethanol-wash"], "bead-ratio");
        if (mode === "peg-nacl-final") return computeSpriPegNaclFinal(input as never);
        if (mode === "ethanol-wash") return computeSpriEthanolWash(input as never);
        return computeSpriBeadRatio(input as never);
      }
      case "protein-crystallization-screen": {
        const mode = modeOf(input, ["drop-equilibration", "reservoir-dilution", "cryoprotectant"], "drop-equilibration");
        if (mode === "reservoir-dilution") return computeReservoirDilution(input as never);
        if (mode === "cryoprotectant") return computeCryoprotectantAddition(input as never);
        return computeDropEquilibration(input as never);
      }
      case "distance-correlation-suite": return computeDistanceCorrelation(input as never);
      case "rosenbaum-sensitivity-bounds": return computeRosenbaumSensitivity(input as never);
      case "aav-vector-genome-titer": {
        const mode = modeOf(input, ["genome-titer", "capsid-dose", "empty-full"], "genome-titer");
        if (mode === "capsid-dose") return computeAavCapsidDose(input as never);
        if (mode === "empty-full") return computeAavEmptyFull(input as never);
        return computeAavGenomeTiter(input as never);
      }
      case "plga-microsphere-depot": {
        const mode = modeOf(input, ["loading", "higuchi-release", "depot-dose"], "loading");
        if (mode === "higuchi-release") return computePlgaHiguchiRelease(input as never);
        if (mode === "depot-dose") return computePlgaDepotDose(input as never);
        return computePlgaLoading(input as never);
      }
      case "van-elteren-stratified-wilcoxon": return computeVanElteren(input as never);
      case "quade-rank-ancova": return computeQuadeRankAncova(input as never);
      case "organ-chip-perfusion": {
        const mode = modeOf(input, ["wall-shear", "residence-time", "oxygen-delivery"], "wall-shear");
        if (mode === "residence-time") return computeChipResidenceTime(input as never);
        if (mode === "oxygen-delivery") return computeChipOxygenDelivery(input as never);
        return computeChipWallShear(input as never);
      }
      case "inhaled-dry-powder-blending": {
        const mode = modeOf(input, ["blend-ratio", "emitted-fine-dose", "usp905-acceptance"], "blend-ratio");
        if (mode === "emitted-fine-dose") return computeDpiEmittedFineDose(input as never);
        if (mode === "usp905-acceptance") return computeUsp905AcceptanceValue(input as never);
        return computeDpiBlendRatio(input as never);
      }
      case "cuzick-trend-test": return computeCuzickTrend(input as never);
      case "repeated-median-regression": return computeRepeatedMedian(input as never);
      case "hydrogel-swelling-mesh": {
        const mode = modeOf(input, ["swelling", "crosslink", "mesh-size"], "swelling");
        if (mode === "crosslink") return computeHydrogelCrosslink(input as never);
        if (mode === "mesh-size") return computeHydrogelMesh(input as never);
        return computeHydrogelSwelling(input as never);
      }
      case "autoclave-f0-lethality": {
        const mode = modeOf(input, ["f0", "log-reduction", "required-time"], "f0");
        if (mode === "log-reduction") return computeAutoclaveLogReduction(input as never);
        if (mode === "required-time") return computeAutoclaveRequiredTime(input as never);
        return computeAutoclaveF0(input as never);
      }
      case "bray-curtis-jaccard-dissimilarity": return computeDissimilarity(input as never);
      case "huber-biweight-location": return computeRobustLocation(input as never);
      case "bioprinting-extrusion-flow": {
        const mode = modeOf(input, ["nozzle-shear", "filament", "print-time"], "nozzle-shear");
        if (mode === "filament") return computeFilamentDiameter(input as never);
        if (mode === "print-time") return computePrintTime(input as never);
        return computeNozzleShear(input as never);
      }
      case "endotoxin-mvd-lal": {
        const mode = modeOf(input, ["limit", "mvd", "dilution-check"], "limit");
        if (mode === "mvd") return computeEndotoxinMvd(input as never);
        if (mode === "dilution-check") return computeEndotoxinDilutionCheck(input as never);
        return computeEndotoxinLimit(input as never);
      }
      case "boschloo-exact-test": return computeBoschloo(input as never);
      case "additive-interaction-reri": return computeReri(input as never);
      case "frap-recovery-diffusion": {
        const mode = modeOf(input, ["diffusion", "mobile-fraction", "recovery-curve"], "diffusion");
        if (mode === "mobile-fraction") return computeFrapMobileFraction(input as never);
        if (mode === "recovery-curve") return computeFrapRecovery(input as never);
        return computeFrapDiffusion(input as never);
      }
      case "residual-solvent-pde-limit": {
        const mode = modeOf(input, ["option1-limit", "dose-limit", "exposure"], "option1-limit");
        if (mode === "dose-limit") return computeSolventDoseLimit(input as never);
        if (mode === "exposure") return computeSolventExposure(input as never);
        return computeSolventOption1Limit(input as never);
      }
      case "total-deviation-index": return computeTotalDeviationIndex(input as never);
      case "measurement-uncertainty-gum": return computeGumBudget(input as never);
      case "calcium-imaging-dff": {
        const mode = modeOf(input, ["dff", "snr", "bleach-correction"], "dff");
        if (mode === "snr") return computeCalciumSnr(input as never);
        if (mode === "bleach-correction") return computeBleachCorrection(input as never);
        return computeDeltaFF0(input as never);
      }
      case "exosome-isolation-yield": {
        const mode = modeOf(input, ["concentration", "recovery", "purity"], "concentration");
        if (mode === "recovery") return computeExosomeRecovery(input as never);
        if (mode === "purity") return computeExosomePurity(input as never);
        return computeExosomeConcentration(input as never);
      }
      case "pet-peese-meta": return computePetPeese(input as never);
      case "mendelian-randomization-ivw": return computeMendelianRandomization(input as never);
      case "ich-q3d-elemental-pde": {
        const mode = modeOf(input, ["limit", "exposure", "max-dose"], "limit");
        if (mode === "exposure") return computeQ3dExposure(input as never);
        if (mode === "max-dose") return computeQ3dMaxDose(input as never);
        return computeQ3dLimit(input as never);
      }
      case "cleaning-validation-maco": {
        const mode = modeOf(input, ["maco", "swab", "rinse"], "maco");
        if (mode === "swab") return computeSwabLimit(input as never);
        if (mode === "rinse") return computeRinseLimit(input as never);
        return computeMaco(input as never);
      }
      case "rubin-mi-pooling": return computeRubinPooling(input as never);
      case "cliff-delta-vargha": return computeCliffDelta(input as never);
      case "filter-integrity-test": {
        const mode = modeOf(input, ["bubble-point", "diffusive-flow", "pressure-hold"], "bubble-point");
        if (mode === "diffusive-flow") return computeDiffusiveFlowLimit(input as never);
        if (mode === "pressure-hold") return computePressureHoldLeak(input as never);
        return computeBubblePoint(input as never);
      }
      case "viral-clearance-lrv": {
        const mode = modeOf(input, ["lrv", "max-post", "spike"], "lrv");
        if (mode === "max-post") return computeMaxPostTiter(input as never);
        if (mode === "spike") return computeSpikeDilution(input as never);
        return computeStepLrv(input as never);
      }
      case "breusch-pagan-white": return computeBreuschPaganWhite(input as never);
      case "jarque-bera-normality": return computeJarqueBera(input as never);
      case "hba1c-eag-gmi": {
        const mode = modeOf(input, ["eag", "gmi", "ifcc"], "eag");
        if (mode === "gmi") return computeGmi(input as never);
        if (mode === "ifcc") return computeIfcc(input as never);
        return computeEstimatedAverageGlucose(input as never);
      }
      case "egfr-ckdepi": {
        const mode = modeOf(input, ["creatinine", "cystatin", "absolute"], "creatinine");
        if (mode === "cystatin") return computeEgfrCystatin(input as never);
        if (mode === "absolute") return computeAbsoluteGfr(input as never);
        return computeEgfrCreatinine(input as never);
      }
      case "gsea-enrichment-score": return computeGseaEnrichment(input as never);
      case "deseq-median-ratio": return computeDeseqSizeFactors(input as never);
      case "her2-fish-ratio": {
        const mode = modeOf(input, ["ratio", "copy-band", "fraction"], "ratio");
        if (mode === "copy-band") return computeHer2CopyBand(input as never);
        if (mode === "fraction") return computeAmplifiedFraction(input as never);
        return computeHer2Ratio(input as never);
      }
      case "pet-suv-percist": {
        const mode = modeOf(input, ["suv", "sul", "percist"], "suv");
        if (mode === "sul") return computeSul(input as never);
        if (mode === "percist") return computePercistThreshold(input as never);
        return computeSuv(input as never);
      }
      case "ljung-box-arch": return computeLjungBoxArch(input as never);
      case "dna-methylation-beta-mvalue": return computeMethylationBetaM(input as never);
      case "usp905-content-uniformity": {
        const mode = modeOf(input, ["acceptance-value", "max-sd", "unit-deviation"], "acceptance-value");
        if (mode === "max-sd") return computeMaxSdForAv(input as never);
        if (mode === "unit-deviation") return computeUnitDeviation(input as never);
        return computeContentUniformityAv(input as never);
      }
      case "child-pugh-meld": {
        const mode = modeOf(input, ["meld", "meld-na", "child-pugh"], "meld");
        if (mode === "meld-na") return computeMeldNa(input as never);
        if (mode === "child-pugh") return computeChildPughClass(input as never);
        return computeMeld(input as never);
      }
      case "chow-structural-break": return computeChowBreak(input as never);
      case "variant-allele-frequency": return computeVariantAlleleFrequency(input as never);
      case "carr-hausner-flow": {
        const mode = modeOf(input, ["carr-hausner", "angle-of-repose", "tapped-from-carr"], "carr-hausner");
        if (mode === "angle-of-repose") return computeAngleOfRepose(input as never);
        if (mode === "tapped-from-carr") return computeTappedFromCarr(input as never);
        return computeCarrHausner(input as never);
      }
      case "anion-osmolal-gap": {
        const mode = modeOf(input, ["anion-gap", "calculated-osmolality", "osmolal-gap"], "anion-gap");
        if (mode === "calculated-osmolality") return computeCalculatedOsmolality(input as never);
        if (mode === "osmolal-gap") return computeOsmolalGap(input as never);
        return computeAnionGap(input as never);
      }
      case "diebold-mariano-forecast": return computeDieboldMariano(input as never);
      case "copy-number-log2ratio": return computeCopyNumberLog2(input as never);
      case "tablet-friability-qc": {
        const mode = modeOf(input, ["friability", "tensile-strength", "weight-deviation"], "friability");
        if (mode === "tensile-strength") return computeTabletTensileStrength(input as never);
        if (mode === "weight-deviation") return computeTabletWeightDeviation(input as never);
        return computeFriability(input as never);
      }
      case "corrected-electrolytes": {
        const mode = modeOf(input, ["corrected-sodium", "corrected-calcium", "water-deficit"], "corrected-sodium");
        if (mode === "corrected-calcium") return computeCorrectedCalcium(input as never);
        if (mode === "water-deficit") return computeFreeWaterDeficit(input as never);
        return computeCorrectedSodium(input as never);
      }
      case "hartung-knapp-meta": return computeHartungKnapp(input as never);
      case "atac-chip-frip": return computeFrip(input as never);
      case "moisture-water-activity": {
        const mode = modeOf(input, ["loss-on-drying", "dry-basis", "water-activity"], "loss-on-drying");
        if (mode === "dry-basis") return computeDryBasisMoisture(input as never);
        if (mode === "water-activity") return computeWaterActivityBand(input as never);
        return computeLossOnDrying(input as never);
      }
      case "aa-gradient-pf-ratio": {
        const mode = modeOf(input, ["aa-gradient", "pf-ratio", "oxygenation-index"], "aa-gradient");
        if (mode === "pf-ratio") return computePfRatio(input as never);
        if (mode === "oxygenation-index") return computeOxygenationIndex(input as never);
        return computeAaGradient(input as never);
      }
      case "theil-sen-slope": return computeTheilSen(input as never);
      case "chip-qpcr-percent-input": return computeChipQpcrPercentInput(input as never);
      case "hplc-resolution-plates": {
        const mode = modeOf(input, ["resolution", "plates", "tailing"], "resolution");
        if (mode === "plates") return computeHplcPlates(input as never);
        if (mode === "tailing") return computeUspTailing(input as never);
        return computeHplcResolution(input as never);
      }
      case "glasgow-coma-scale": {
        const mode = modeOf(input, ["total", "severity", "airway"], "total");
        if (mode === "severity") return computeGcsSeverity(input as never);
        if (mode === "airway") return computeGcsAirway(input as never);
        return computeGcsTotal(input as never);
      }
      case "jonckheere-terpstra-trend": return computeJonckheereTerpstraTrend(input as never);
      case "dna-fragment-size-profile": return computeFragmentProfile(input as never);
      case "inhaler-dose-uniformity": {
        const mode = modeOf(input, ["delivered", "fine-particle", "uniformity"], "delivered");
        if (mode === "fine-particle") return computeFineParticleFraction(input as never);
        if (mode === "uniformity") return computeDoseUniformity(input as never);
        return computeDeliveredDose(input as never);
      }
      case "cha2ds2-vasc-risk": {
        const mode = modeOf(input, ["risk", "band", "age-points"], "risk");
        if (mode === "band") return computeCha2ds2Band(input as never);
        if (mode === "age-points") return computeCha2ds2AgePoints(input as never);
        return computeCha2ds2Risk(input as never);
      }
      case "dagostino-pearson-omnibus": return computeDagostinoPearson(input as never);
      case "plasmid-supercoil-fraction": return computeSupercoilFraction(input as never);
      case "tablet-coating-weight-gain": {
        const mode = modeOf(input, ["gain", "mass", "yield"], "gain");
        if (mode === "mass") return computeCoatingMass(input as never);
        if (mode === "yield") return computeCoatingYield(input as never);
        return computeCoatingGain(input as never);
      }
      case "curb65-pneumonia-score": {
        const mode = modeOf(input, ["mortality", "band", "urea"], "mortality");
        if (mode === "band") return computeCurb65Band(input as never);
        if (mode === "urea") return computeCurb65Urea(input as never);
        return computeCurb65Mortality(input as never);
      }
      case "meta-heterogeneity-i2": return computeMetaHeterogeneity(input as never);
      case "antibody-titration-stain-index": return computeTitrationStainIndex(input as never);
      case "photostability-ich-q1b": {
        const mode = modeOf(input, ["visible", "uv", "time"], "visible");
        if (mode === "uv") return computeUvExposure(input as never);
        if (mode === "time") return computeExposureTime(input as never);
        return computeVisibleExposure(input as never);
      }
      case "wells-dvt-score": {
        const mode = modeOf(input, ["two-tier", "three-tier", "calf"], "two-tier");
        if (mode === "three-tier") return computeWellsThreeTier(input as never);
        if (mode === "calf") return computeWellsCalf(input as never);
        return computeWellsTwoTier(input as never);
      }
      case "prediction-error-metrics": return computePredictionErrorMetrics(input as never);
      case "seahorse-ocr-bioenergetics": return computeSeahorseOcr(input as never);
      case "cleanroom-iso-class": {
        const mode = modeOf(input, ["iso05", "iso5", "gmp"], "iso05");
        if (mode === "iso5") return computeIsoClass5(input as never);
        if (mode === "gmp") return computeGmpGradeCfu(input as never);
        return computeIsoClass05(input as never);
      }
      case "news2-early-warning": {
        const mode = modeOf(input, ["total", "red-flag", "monitoring"], "total");
        if (mode === "red-flag") return computeNews2RedFlag(input as never);
        if (mode === "monitoring") return computeNews2Monitoring(input as never);
        return computeNews2Total(input as never);
      }
      case "mutual-information-contingency": return computeMutualInformation(input as never);
      case "dna-library-molarity": return computeDnaLibraryMolarityPanel(input as never);
      case "pkpd-target-attainment": {
        const mode = modeOf(input, ["ft-mic", "auc-mic", "cmax-mic"], "ft-mic");
        if (mode === "auc-mic") return computeAucMic(input as never);
        if (mode === "cmax-mic") return computeCmaxMic(input as never);
        return computeFtMic(input as never);
      }
      case "liver-fibrosis-scores": {
        const mode = modeOf(input, ["fib4", "apri", "nfs"], "fib4");
        if (mode === "apri") return computeApri(input as never);
        if (mode === "nfs") return computeNfs(input as never);
        return computeFib4(input as never);
      }
      case "effective-sample-size-weights": return computeEffectiveSampleSize(input as never);
      case "cfse-division-index": return computeCfseDivisionIndex(input as never);
      case "insulin-tdd-rules": {
        const mode = modeOf(input, ["correction", "carb", "basal"], "correction");
        if (mode === "carb") return computeInsulinCarbRatio(input as never);
        if (mode === "basal") return computeInsulinBasalShare(input as never);
        return computeInsulinCorrectionFactor(input as never);
      }
      case "phq9-gad7-severity": {
        const mode = modeOf(input, ["phq9", "gad7", "phq2"], "phq9");
        if (mode === "gad7") return computeGad7(input as never);
        if (mode === "phq2") return computePhq2(input as never);
        return computePhq9(input as never);
      }
      case "partial-correlation-r": return computePartialCorrelationFromR(input as never);
      case "annexin-v-apoptosis-quadrants": return computeAnnexinQuadrants(input as never);
      case "acetaminophen-rumack-matthew": {
        const mode = modeOf(input, ["4h", "8h", "12h"], "4h");
        if (mode === "8h") return computeRumack8h(input as never);
        if (mode === "12h") return computeRumack12h(input as never);
        return computeRumack4h(input as never);
      }
      case "abcd2-hasbled-caprini": {
        const mode = modeOf(input, ["abcd2", "has-bled", "caprini"], "abcd2");
        if (mode === "has-bled") return computeHasBled(input as never);
        if (mode === "caprini") return computeCaprini(input as never);
        return computeAbcd2(input as never);
      }
      case "point-biserial-correlation": return computePointBiserial(input as never);
      case "a260-purity-ratios": return computeA260Purity(input as never);
      case "qtc-correction-bands": {
        const mode = modeOf(input, ["band", "delta", "rr"], "band");
        if (mode === "delta") return computeQtcDelta(input as never);
        if (mode === "rr") return computeHeartRateFromRr(input as never);
        return computeQtcBand(input as never);
      }
      case "qsofa-sirs-sepsis": {
        const mode = modeOf(input, ["qsofa", "sirs", "sofa"], "qsofa");
        if (mode === "sirs") return computeSirs(input as never);
        if (mode === "sofa") return computeSofaTotal(input as never);
        return computeQsofa(input as never);
      }
      case "eta-omega-squared": return computeEtaOmega(input as never);
      case "pcr-master-mix": return computePcrMasterMixVolumes(input as never);
      case "opioid-mme-bands": {
        const mode = modeOf(input, ["band", "oxycodone", "hydrocodone"], "band");
        if (mode === "oxycodone") return computeOxycodoneMme(input as never);
        if (mode === "hydrocodone") return computeHydrocodoneMme(input as never);
        return computeMmeBand(input as never);
      }
      case "charlson-comorbidity": {
        const mode = modeOf(input, ["band", "age", "survival"], "band");
        if (mode === "age") return computeCharlsonAgePoints(input as never);
        if (mode === "survival") return computeCharlsonSurvival(input as never);
        return computeCharlsonBand(input as never);
      }
      case "cohen-h-proportions": return computeCohenH(input as never);
      case "bacterial-transformation-efficiency": return computeBacterialTransformationEfficiency(input as never);
      case "statin-intensity-bands": {
        const mode = modeOf(input, ["atorvastatin", "rosuvastatin", "simvastatin"], "atorvastatin");
        if (mode === "rosuvastatin") return computeRosuvastatinIntensity(input as never);
        if (mode === "simvastatin") return computeSimvastatinIntensity(input as never);
        return computeAtorvastatinIntensity(input as never);
      }
      case "mmse-moca-cognitive": {
        const mode = modeOf(input, ["mmse", "moca", "mini-cog"], "mmse");
        if (mode === "moca") return computeMoca(input as never);
        if (mode === "mini-cog") return computeMiniCog(input as never);
        return computeMmse(input as never);
      }
      case "nnt-arr": return computeNntArr(input as never);
      case "glucose-lactate-flux": return computeGlucoseLactateFlux(input as never);
      case "benzodiazepine-equivalents": {
        const mode = modeOf(input, ["alprazolam", "clonazepam", "lorazepam"], "alprazolam");
        if (mode === "clonazepam") return computeClonazepamDiazepamEquiv(input as never);
        if (mode === "lorazepam") return computeLorazepamDiazepamEquiv(input as never);
        return computeAlprazolamDiazepamEquiv(input as never);
      }
      case "barthel-adl-bands": {
        const mode = modeOf(input, ["barthel", "katz", "lawton"], "barthel");
        if (mode === "katz") return computeKatzAdl(input as never);
        if (mode === "lawton") return computeLawtonIadl(input as never);
        return computeBarthel(input as never);
      }
      case "kappas-prevalence-pabak": return computeKappasPrevalencePabak(input as never);
      case "kendall-w-concordance": return computeKendallWConcordance(input as never);
      case "sirna-knockdown-transfect": {
        const mode = modeOf(input, ["sirna-stock-nm-mix", "lipid-rna-ratio-prep", "knockdown-pct-ddct"], "sirna-stock-nm-mix");
        if (mode === "lipid-rna-ratio-prep") return computeLipidRnaRatioPrep(input as never);
        if (mode === "knockdown-pct-ddct") return computeKnockdownPctDdct(input as never);
        return computeSirnaStockNmMix(input as never);
      }
      case "cns-mpo-bbb-score": {
        const mode = modeOf(input, ["pfizer-cns-mpo", "brain-kpuu-unbound", "bbb-efflux-er-risk"], "pfizer-cns-mpo");
        if (mode === "brain-kpuu-unbound") return computeBrainKpuuUnbound(input as never);
        if (mode === "bbb-efflux-er-risk") return computeBbbEffluxErRisk(input as never);
        return computePfizerCnsMpo(input as never);
      }
      case "savage-exponential-scores": return computeSavageExponentialScores(input as never);
      case "clsi-ep09-bias-limits": return computeClsiEp09BiasLimits(input as never);
      case "mammalian-cho-transient": {
        const mode = modeOf(input, ["pei-dna-complex-mix", "cho-feed-enhancer", "titer-specific-qp"], "pei-dna-complex-mix");
        if (mode === "cho-feed-enhancer") return computeChoFeedEnhancer(input as never);
        if (mode === "titer-specific-qp") return computeTiterSpecificQp(input as never);
        return computePeiDnaComplexMix(input as never);
      }
      case "ligand-efficiency-metrics": {
        const mode = modeOf(input, ["le-be-sei-metrics", "lle-lipe-lelp", "fit-quality-fq"], "le-be-sei-metrics");
        if (mode === "lle-lipe-lelp") return computeLleLipeLelp(input as never);
        if (mode === "fit-quality-fq") return computeFitQualityFq(input as never);
        return computeLeBeSeiMetrics(input as never);
      }
      case "hotelling-t2-paired-profile": return computeHotellingT2PairedProfile(input as never);
      case "sample-size-icc-precision": return computeSampleSizeIccPrecision(input as never);
      case "digestion-trypsin-proteomics": {
        const mode = modeOf(input, ["trypsin-ratio-prep", "dtt-iaa-alkylation", "c18-stage-tip-load"], "trypsin-ratio-prep");
        if (mode === "dtt-iaa-alkylation") return computeDttIaaAlkylation(input as never);
        if (mode === "c18-stage-tip-load") return computeC18StageTipLoad(input as never);
        return computeTrypsinRatioPrep(input as never);
      }
      case "pk-renal-dialysis-extract": {
        const mode = modeOf(input, ["dialysis-extraction-cl", "fraction-removed-hd", "post-hd-supplement"], "dialysis-extraction-cl");
        if (mode === "fraction-removed-hd") return computeFractionRemovedHd(input as never);
        if (mode === "post-hd-supplement") return computePostHdSupplement(input as never);
        return computeDialysisExtractionCl(input as never);
      }
      case "clsi-ep15-verification": return computeClsiEp15Verification(input as never);
      case "bartlett-box-m-cov": return computeBartlettBoxMCov(input as never);
      case "immunoprecipitation-bead-calc": {
        const mode = modeOf(input, ["bead-slurry-capacity", "lysate-input-scale", "elution-laemmli-prep"], "bead-slurry-capacity");
        if (mode === "lysate-input-scale") return computeLysateInputScale(input as never);
        if (mode === "elution-laemmli-prep") return computeElutionLaemmliPrep(input as never);
        return computeBeadSlurryCapacity(input as never);
      }
      case "pk-hepatic-well-stirred": {
        const mode = modeOf(input, ["well-stirred-clh", "parallel-tube-clh", "first-pass-fh-fg"], "well-stirred-clh");
        if (mode === "parallel-tube-clh") return computeParallelTubeClh(input as never);
        if (mode === "first-pass-fh-fg") return computeFirstPassFhFg(input as never);
        return computeWellStirredClh(input as never);
      }
      case "mantel-haenszel-breslow-day": return computeMantelHaenszelBreslowDay(input as never);
      case "clsi-ep28-ref-interval": return computeClsiEp28RefInterval(input as never);
      case "cell-transwell-migration": {
        const mode = modeOf(input, ["transwell-seed-density", "invasion-index-pct", "teer-ohm-cm2"], "transwell-seed-density");
        if (mode === "invasion-index-pct") return computeInvasionIndexPct(input as never);
        if (mode === "teer-ohm-cm2") return computeTeerOhmCm2(input as never);
        return computeTranswellSeedDensity(input as never);
      }
      case "enzyme-progress-integrated": {
        const mode = modeOf(input, ["substrate-depletion-pct", "linear-velocity-window", "first-order-kcat-km"], "substrate-depletion-pct");
        if (mode === "linear-velocity-window") return computeLinearVelocityWindow(input as never);
        if (mode === "first-order-kcat-km") return computeFirstOrderKcatKm(input as never);
        return computeSubstrateDepletionPct(input as never);
      }
      case "mantel-partial-three-matrix": return computeMantelPartialThreeMatrix(input as never);
      case "power-two-rates-poisson": return computePowerTwoRatesPoisson(input as never);
      case "flow-comp-beads-fmo": {
        const mode = modeOf(input, ["antibody-cocktail-mix", "fmo-tube-matrix", "bead-events-acquisition"], "antibody-cocktail-mix");
        if (mode === "fmo-tube-matrix") return computeFmoTubeMatrix(input as never);
        if (mode === "bead-events-acquisition") return computeBeadEventsAcquisition(input as never);
        return computeAntibodyCocktailMix(input as never);
      }
      case "pk-oral-flipflop-ka": {
        const mode = modeOf(input, ["bateman-tmax-cmax", "oral-auc-clearance", "absorption-lag-profile"], "bateman-tmax-cmax");
        if (mode === "oral-auc-clearance") return computeOralAucClearance(input as never);
        if (mode === "absorption-lag-profile") return computeAbsorptionLagProfile(input as never);
        return computeBatemanTmaxCmax(input as never);
      }
      case "clsi-ep07-interference-bias": return computeClsiEp07InterferenceBias(input as never);
      case "lepage-location-scale": return computeLepageLocationScale(input as never);
      case "ultrafiltration-mwco-conc": {
        const mode = modeOf(input, ["fold-concentration", "diafiltration-exchange", "mwco-retention-sizing"], "fold-concentration");
        if (mode === "diafiltration-exchange") return computeDiafiltrationExchange(input as never);
        if (mode === "mwco-retention-sizing") return computeMwcoRetentionSizing(input as never);
        return computeFoldConcentration(input as never);
      }
      case "pk-biliary-enterohepatic": {
        const mode = modeOf(input, ["ehr-fraction-auc", "biliary-clearance", "secondary-peak-recirc"], "ehr-fraction-auc");
        if (mode === "biliary-clearance") return computeBiliaryClearance(input as never);
        if (mode === "secondary-peak-recirc") return computeSecondaryPeakRecirc(input as never);
        return computeEhrFractionAuc(input as never);
      }
      case "clsi-ep25-reagent-stability": return computeClsiEp25ReagentStability(input as never);
      case "cucconi-location-scale": return computeCucconiLocationScale(input as never);
      case "cryostat-section-slide-plan": {
        const mode = modeOf(input, ["block-section-count", "slide-antibody-volume", "buffer-wash-batch"], "block-section-count");
        if (mode === "slide-antibody-volume") return computeSlideAntibodyVolume(input as never);
        if (mode === "buffer-wash-batch") return computeBufferWashBatch(input as never);
        return computeBlockSectionCount(input as never);
      }
      case "pk-brain-kp-uu-unbound": {
        const mode = modeOf(input, ["kp-total-partition", "kpuu-unbound-brain", "csf-unbound-ratio"], "kp-total-partition");
        if (mode === "kpuu-unbound-brain") return computeKpuuUnboundBrain(input as never);
        if (mode === "csf-unbound-ratio") return computeCsfUnboundRatio(input as never);
        return computeKpTotalPartition(input as never);
      }
      case "power-noninferiority-means": return computePowerNoninferiorityMeans(input as never);
      case "conover-squared-ranks": return computeConoverSquaredRanks(input as never);
      case "gel-filtration-desalt-calc": {
        const mode = modeOf(input, ["desalt-sample-load", "dilution-recovery-factor", "buffer-salt-removal"], "desalt-sample-load");
        if (mode === "dilution-recovery-factor") return computeDilutionRecoveryFactor(input as never);
        if (mode === "buffer-salt-removal") return computeBufferSaltRemoval(input as never);
        return computeDesaltSampleLoad(input as never);
      }
      case "pk-pulmonary-inhaled-fp": {
        const mode = modeOf(input, ["fine-particle-dose", "lung-deposited-dose", "pulmonary-absorption-split"], "fine-particle-dose");
        if (mode === "lung-deposited-dose") return computeLungDepositedDose(input as never);
        if (mode === "pulmonary-absorption-split") return computePulmonaryAbsorptionSplit(input as never);
        return computeFineParticleDose(input as never);
      }
      case "bartels-rank-randomness": return computeBartelsRankRandomness(input as never);
      case "clsi-ep21-total-analytical-err": {
        const mode = modeOf(input, ["absolute", "percent"], "absolute");
        return computeClsiEp21TotalAnalyticalErr({ ...(input as Record<string, unknown>), mode } as never);
      }
      case "chromatin-sonication-shearing": {
        const mode = modeOf(input, ["sonication-cycles", "chromatin-input-scale", "shearing-yield-check"], "sonication-cycles");
        if (mode === "chromatin-input-scale") return computeChromatinInputScale(input as never);
        if (mode === "shearing-yield-check") return computeShearingYieldCheck(input as never);
        return computeSonicationCycles(input as never);
      }
      case "pk-urinary-excretion-fe": {
        const mode = modeOf(input, ["renal-fraction-fe", "renal-clearance-ae", "sigma-minus-ke"], "renal-fraction-fe");
        if (mode === "renal-clearance-ae") return computeRenalClearanceAe(input as never);
        if (mode === "sigma-minus-ke") return computeSigmaMinusKe(input as never);
        return computeRenalFractionFe(input as never);
      }
      case "pettitt-change-point-rank": return computePettittChangePointRank(input as never);
      case "clsi-ep34-extended-dilution": return computeClsiEp34ExtendedDilution(input as never);
      case "atac-seq-tn5-transposase": {
        const mode = modeOf(input, ["nuclei-count-scale", "tn5-tagmentation-mix", "atac-pcr-cycles"], "nuclei-count-scale");
        if (mode === "tn5-tagmentation-mix") return computeTn5TagmentationMix(input as never);
        if (mode === "atac-pcr-cycles") return computeAtacPcrCycles(input as never);
        return computeNucleiCountScale(input as never);
      }
      case "pk-michaelis-menten-nonlinear": {
        const mode = modeOf(input, ["nonlinear-css", "dose-for-target-css", "vmax-km-two-dose"], "nonlinear-css");
        if (mode === "dose-for-target-css") return computeDoseForTargetCss(input as never);
        if (mode === "vmax-km-two-dose") return computeVmaxKmTwoDose(input as never);
        return computeNonlinearCss(input as never);
      }
      case "power-diagnostic-sens-spec": return computePowerDiagnosticSensSpec(input as never);
      case "steel-dwass-all-pairs": return computeSteelDwassAllPairs(input as never);
      case "liposome-lnp-np-ratio-calc": {
        const mode = modeOf(input, ["lnp-np-ratio", "lipid-ethanol-mix", "microfluidic-frr-mix"], "lnp-np-ratio");
        if (mode === "lipid-ethanol-mix") return computeLipidEthanolMix(input as never);
        if (mode === "microfluidic-frr-mix") return computeMicrofluidicFrrMix(input as never);
        return computeLnpNpRatio(input as never);
      }
      case "vancomycin-auc-sawchuk": {
        const mode = modeOf(input, ["sawchuk-ke-vd", "two-sample-auc24", "dose-for-target-auc"], "sawchuk-ke-vd");
        if (mode === "two-sample-auc24") return computeTwoSampleAuc24(input as never);
        if (mode === "dose-for-target-auc") return computeDoseForTargetAuc(input as never);
        return computeSawchukKeVd(input as never);
      }
      case "cox-stuart-trend-sign": return computeCoxStuartTrendSign(input as never);
      case "clsi-ep24-cutoff-utility": return computeClsiEp24CutoffUtility(input as never);
      case "immunofluorescence-coloc-calc": {
        const mode = modeOf(input, ["airy-pinhole-um", "nyquist-pixel-nm", "manders-overlap"], "airy-pinhole-um");
        if (mode === "nyquist-pixel-nm") return computeNyquistPixelNm(input as never);
        if (mode === "manders-overlap") return computeMandersOverlap(input as never);
        return computeAiryPinholeUm(input as never);
      }
      case "aminoglycoside-hartford-pk": {
        const mode = modeOf(input, ["hartford-dose-interval", "aminoglycoside-ke-vd", "peak-trough-predict"], "hartford-dose-interval");
        if (mode === "aminoglycoside-ke-vd") return computeAminoglycosideKeVd(input as never);
        if (mode === "peak-trough-predict") return computePeakTroughPredict(input as never);
        return computeHartfordDoseInterval(input as never);
      }
      case "fligner-policello-rank": return computeFlignerPolicelloRank(input as never);
      case "clsi-ep35-sample-matrix-eq": return computeClsiEp35SampleMatrixEq(input as never);
      case "yeast-two-hybrid-mating": {
        const mode = modeOf(input, ["y2h-mating-efficiency", "library-screen-coverage", "three-at-titration"], "y2h-mating-efficiency");
        if (mode === "library-screen-coverage") return computeLibraryScreenCoverage(input as never);
        if (mode === "three-at-titration") return computeThreeAtTitration(input as never);
        return computeY2hMatingEfficiency(input as never);
      }
      case "phenytoin-sheiner-tozer-pk": {
        const mode = modeOf(input, ["sheiner-tozer-corrected", "winter-tozer-renal", "phenytoin-free-fraction"], "sheiner-tozer-corrected");
        if (mode === "winter-tozer-renal") return computeWinterTozerRenal(input as never);
        if (mode === "phenytoin-free-fraction") return computePhenytoinFreeFraction(input as never);
        return computeSheinerTozerCorrected(input as never);
      }
      case "power-auc-hanley-mcneil": return computePowerAucHanleyMcneil(input as never);
      case "baumgartner-weiss-schindler": return computeBaumgartnerWeissSchindler(input as never);
      case "comet-assay-dna-damage": {
        const mode = modeOf(input, ["comet-tail-dna-pct", "olive-tail-moment", "comet-migration-index"], "comet-tail-dna-pct");
        if (mode === "olive-tail-moment") return computeOliveTailMoment(input as never);
        if (mode === "comet-migration-index") return computeCometMigrationIndex(input as never);
        return computeCometTailDnaPct(input as never);
      }
      case "digoxin-jelliffe-dosing": {
        const mode = modeOf(input, ["digoxin-loading-dose", "digoxin-clearance-maintenance", "digoxin-css-predict"], "digoxin-loading-dose");
        if (mode === "digoxin-clearance-maintenance") return computeDigoxinClearanceMaintenance(input as never);
        if (mode === "digoxin-css-predict") return computeDigoxinCssPredict(input as never);
        return computeDigoxinLoadingDose(input as never);
      }
      case "epps-singleton-edf": return computeEppsSingletonEdf(input as never);
      case "clsi-ep14-commutability": return computeClsiEp14Commutability(input as never);
      case "southern-northern-probe-calc": {
        const mode = modeOf(input, ["probe-melting-temp", "probe-specific-activity", "hybridization-wash-ssc"], "probe-melting-temp");
        if (mode === "probe-specific-activity") return computeProbeSpecificActivity(input as never);
        if (mode === "hybridization-wash-ssc") return computeHybridizationWashSsc(input as never);
        return computeProbeMeltingTemp(input as never);
      }
      case "lithium-pk-dosing": {
        const mode = modeOf(input, ["lithium-zermatten-cl", "lithium-maintenance-dose", "lithium-steady-state-css"], "lithium-zermatten-cl");
        if (mode === "lithium-maintenance-dose") return computeLithiumMaintenanceDose(input as never);
        if (mode === "lithium-steady-state-css") return computeLithiumSteadyStateCss(input as never);
        return computeLithiumZermattenCl(input as never);
      }
      case "power-wilcoxon-noether": return computePowerWilcoxonNoether(input as never);
      case "clsi-ep26-lot-reagent-verif": return computeClsiEp26LotReagentVerif(input as never);
      case "pulse-field-gel-pfge-calc": {
        const mode = modeOf(input, ["pfge-switch-time", "pfge-agarose-plug-cells", "pfge-field-gradient"], "pfge-switch-time");
        if (mode === "pfge-agarose-plug-cells") return computePfgeAgarosePlugCells(input as never);
        if (mode === "pfge-field-gradient") return computePfgeFieldGradient(input as never);
        return computePfgeSwitchTime(input as never);
      }
      case "theophylline-pk-infusion": {
        const mode = modeOf(input, ["theophylline-loading-dose", "theophylline-infusion-rate", "aminophylline-salt-conv"], "theophylline-loading-dose");
        if (mode === "theophylline-infusion-rate") return computeTheophyllineInfusionRate(input as never);
        if (mode === "aminophylline-salt-conv") return computeAminophyllineSaltConv(input as never);
        return computeTheophyllineLoadingDose(input as never);
      }
      case "power-kappa-donner": return computePowerKappaDonner(input as never);
      case "clsi-ep10-prelim-eval": return computeClsiEp10PrelimEval(input as never);
      case "isothermal-lamp-primer-mix": {
        const mode = modeOf(input, ["lamp-primer-mastermix", "lamp-bst-reaction-setup", "lamp-colorimetric-lod"], "lamp-primer-mastermix");
        if (mode === "lamp-bst-reaction-setup") return computeLampBstReactionSetup(input as never);
        if (mode === "lamp-colorimetric-lod") return computeLampColorimetricLod(input as never);
        return computeLampPrimerMastermix(input as never);
      }
      case "methotrexate-leucovorin-pk": {
        const mode = modeOf(input, ["mtx-elimination-half-life", "mtx-nomogram-risk", "leucovorin-rescue-dose"], "mtx-elimination-half-life");
        if (mode === "mtx-nomogram-risk") return computeMtxNomogramRisk(input as never);
        if (mode === "leucovorin-rescue-dose") return computeLeucovorinRescueDose(input as never);
        return computeMtxEliminationHalfLife(input as never);
      }
      case "cochran-c-outlier-var": return computeCochranCOutlierVar(input as never);
      case "clsi-ep27-error-grid": return computeClsiEp27ErrorGrid(input as never);
      case "histology-paraffin-fixation": {
        const mode = modeOf(input, ["formalin-fixation-time", "ethanol-dehydration-series", "paraffin-block-trim-yield"], "formalin-fixation-time");
        if (mode === "ethanol-dehydration-series") return computeEthanolDehydrationSeries(input as never);
        if (mode === "paraffin-block-trim-yield") return computeParaffinBlockTrimYield(input as never);
        return computeFormalinFixationTime(input as never);
      }
      case "carbamazepine-autoinduction-pk": {
        const mode = modeOf(input, ["cbz-initial-vs-induced-cl", "cbz-maintenance-dose", "cbz-steady-state-css"], "cbz-initial-vs-induced-cl");
        if (mode === "cbz-maintenance-dose") return computeCbzMaintenanceDose(input as never);
        if (mode === "cbz-steady-state-css") return computeCbzSteadyStateCss(input as never);
        return computeCbzInitialVsInducedCl(input as never);
      }
      case "wilcoxon-pratt-zero": return computeWilcoxonPrattZero(input as never);
      case "clsi-ep23-qc-plan-risk": return computeClsiEp23QcPlanRisk(input as never);
      case "emsa-gel-shift-kd-calc": {
        const mode = modeOf(input, ["emsa-bound-fraction", "emsa-apparent-kd-hill", "emsa-poly-didc-mix"], "emsa-bound-fraction");
        if (mode === "emsa-apparent-kd-hill") return computeEmsaApparentKdHill(input as never);
        if (mode === "emsa-poly-didc-mix") return computeEmsaPolyDidcMix(input as never);
        return computeEmsaBoundFraction(input as never);
      }
      case "valproate-free-fraction-pk": {
        const mode = modeOf(input, ["valproate-free-fraction", "valproate-albumin-adjust", "valproate-loading-dose"], "valproate-free-fraction");
        if (mode === "valproate-albumin-adjust") return computeValproateAlbuminAdjust(input as never);
        if (mode === "valproate-loading-dose") return computeValproateLoadingDose(input as never);
        return computeValproateFreeFraction(input as never);
      }
      case "hartley-fmax-variance": return computeHartleyFmaxVariance(input as never);
      case "clsi-ep37-commutable-rm": return computeClsiEp37CommutableRm(input as never);
      case "ribosome-profiling-rpkm": {
        const mode = modeOf(input, ["ribo-translation-efficiency", "ribo-footprint-rnase-digest", "ribo-sucrose-gradient-prep"], "ribo-translation-efficiency");
        if (mode === "ribo-footprint-rnase-digest") return computeRiboFootprintRnaseDigest(input as never);
        if (mode === "ribo-sucrose-gradient-prep") return computeRiboSucroseGradientPrep(input as never);
        return computeRiboTranslationEfficiency(input as never);
      }
      case "tacrolimus-trough-pk": {
        const mode = modeOf(input, ["tacrolimus-weight-dose", "tacrolimus-dose-ratio-adj", "tacrolimus-auc-trough-est"], "tacrolimus-weight-dose");
        if (mode === "tacrolimus-dose-ratio-adj") return computeTacrolimusDoseRatioAdj(input as never);
        if (mode === "tacrolimus-auc-trough-est") return computeTacrolimusAucTroughEst(input as never);
        return computeTacrolimusWeightDose(input as never);
      }
      case "buishand-range-changepoint": return computeBuishandRangeChangepoint(input as never);
      case "clsi-c28-partition-harris": return computeClsiC28PartitionHarris(input as never);
      case "single-cell-multiplet-poisson": {
        const mode = modeOf(input, ["sc-multiplet-rate", "sc-target-load-cells", "sc-sequencing-reads-budget"], "sc-multiplet-rate");
        if (mode === "sc-target-load-cells") return computeScTargetLoadCells(input as never);
        if (mode === "sc-sequencing-reads-budget") return computeScSequencingReadsBudget(input as never);
        return computeScMultipletRate(input as never);
      }
      case "cyclosporine-c0-c2-pk": {
        const mode = modeOf(input, ["csa-weight-dose", "csa-c2-absorption-adj", "csa-auc04-c2-proxy"], "csa-weight-dose");
        if (mode === "csa-c2-absorption-adj") return computeCsaC2AbsorptionAdj(input as never);
        if (mode === "csa-auc04-c2-proxy") return computeCsaAuc04C2Proxy(input as never);
        return computeCsaWeightDose(input as never);
      }
      case "sn-qn-rousseeuw-scale": return computeSnQnRousseeuwScale(input as never);
      case "clsi-ep32-metrological-trace": return computeClsiEp32MetrologicalTrace(input as never);
      case "yeast-tetrad-dissection-calc": {
        const mode = modeOf(input, ["tetrad-map-distance", "tetrad-spore-viability", "tetrad-chi2-segregation"], "tetrad-map-distance");
        if (mode === "tetrad-spore-viability") return computeTetradSporeViability(input as never);
        if (mode === "tetrad-chi2-segregation") return computeTetradChi2Segregation(input as never);
        return computeTetradMapDistance(input as never);
      }
      case "heparin-anti-xa-dosing": {
        const mode = modeOf(input, ["ufh-bolus-infusion", "ufh-anti-xa-titration", "lmwh-enoxaparin-renal"], "ufh-bolus-infusion");
        if (mode === "ufh-anti-xa-titration") return computeUfhAntiXaTitration(input as never);
        if (mode === "lmwh-enoxaparin-renal") return computeLmwhEnoxaparinRenal(input as never);
        return computeUfhBolusInfusion(input as never);
      }
      case "tukey-trimean-midhinge": return computeTukeyTrimeanMidhinge(input as never);
      case "o-brien-rank-sum": return computeObrienRankSum(input as never);
      case "phage-lambda-packaging-calc": {
        const mode = modeOf(input, ["lambda-pfu-titer", "lambda-packaging-efficiency", "lambda-moi-lysate-prep"], "lambda-pfu-titer");
        if (mode === "lambda-packaging-efficiency") return computeLambdaPackagingEfficiency(input as never);
        if (mode === "lambda-moi-lysate-prep") return computeLambdaMoiLysatePrep(input as never);
        return computeLambdaPfuTiter(input as never);
      }
      case "warfarin-inr-maintenance": {
        const mode = modeOf(input, ["warfarin-weekly-adj-pct", "warfarin-split-daily-regimen", "warfarin-ttr-rosendaal"], "warfarin-weekly-adj-pct");
        if (mode === "warfarin-split-daily-regimen") return computeWarfarinSplitDailyRegimen(input as never);
        if (mode === "warfarin-ttr-rosendaal") return computeWarfarinTtrRosendaal(input as never);
        return computeWarfarinWeeklyAdjPct(input as never);
      }
      case "klotz-normal-scores-scale": return computeKlotzNormalScoresScale(input as never);
      case "clsi-ep30-commutable-cal": return computeClsiEp30CommutableCal(input as never);
      case "dna-footprinting-dnase-calc": {
        const mode = modeOf(input, ["probe-specific-activity", "dnase-titration-dilution", "footprint-protection"], "probe-specific-activity");
        if (mode === "dnase-titration-dilution") return computeDnaseTitrationDilution(input as never);
        if (mode === "footprint-protection") return computeFootprintProtection(input as never);
        return computeFootprintingSpecificActivity(input as never);
      }
      case "sirolimus-everolimus-pk": {
        const mode = modeOf(input, ["mtor-start-dose", "mtor-trough-adjust", "mtor-steady-state-washout"], "mtor-start-dose");
        if (mode === "mtor-trough-adjust") return computeMtorTroughAdjust(input as never);
        if (mode === "mtor-steady-state-washout") return computeMtorSteadyStateWashout(input as never);
        return computeMtorStartDose(input as never);
      }
      case "spearman-footrule-rank": return computeSpearmanFootrule(input as never);
      case "clsi-ep29-traceability": return computeClsiEp29Traceability(input as never);
      case "crispr-prime-peg-rna-calc": {
        const mode = modeOf(input, ["pegrna-pbs-rtt-tm", "pe3-nick-distance", "prime-plasmid-ratio"], "pegrna-pbs-rtt-tm");
        if (mode === "pe3-nick-distance") return computePe3NickDistance(input as never);
        if (mode === "prime-plasmid-ratio") return computePrimePlasmidRatio(input as never);
        return computePegRnaPbsRttTm(input as never);
      }
      case "voriconazole-cyp2c19-pk": {
        const mode = modeOf(input, ["vori-start-dose", "vori-trough-adjust", "vori-hepatic-child-pugh"], "vori-start-dose");
        if (mode === "vori-trough-adjust") return computeVoriTroughAdjust(input as never);
        if (mode === "vori-hepatic-child-pugh") return computeVoriHepaticChildPugh(input as never);
        return computeVoriStartDose(input as never);
      }
      case "abbe-von-neumann-ratio": return computeAbbeVonNeumannRatio(input as never);
      case "blomqvist-beta-medial": return computeBlomqvistBetaMedial(input as never);
      case "cut-and-run-tag-calc": {
        const mode = modeOf(input, ["cutrun-reaction-mix", "cutrun-spikein-scale", "cutrun-library-nm"], "cutrun-reaction-mix");
        if (mode === "cutrun-spikein-scale") return computeCutRunSpikeInScale(input as never);
        if (mode === "cutrun-library-nm") return computeCutRunLibraryNm(input as never);
        return computeCutRunReactionMix(input as never);
      }
      case "busulfan-auc-conditioning": {
        const mode = modeOf(input, ["bu-start-dose", "bu-auc-adjust", "bu-cumulative-exposure"], "bu-start-dose");
        if (mode === "bu-auc-adjust") return computeBuAucAdjust(input as never);
        if (mode === "bu-cumulative-exposure") return computeBuCumulativeExposure(input as never);
        return computeBuStartDose(input as never);
      }
      case "doornik-hansen-normality": return computeDoornikHansenNormality(input as never);
      case "clsi-ep39-surrogate-sample": return computeClsiEp39SurrogateSample(input as never);
      case "long-read-n50-nanopore": {
        const mode = modeOf(input, ["longread-n50-summary", "longread-coverage", "longread-library-pool"], "longread-n50-summary");
        if (mode === "longread-coverage") return computeLongReadCoverage(input as never);
        if (mode === "longread-library-pool") return computeLongReadLibraryPool(input as never);
        return computeLongReadN50Summary(input as never);
      }
      case "linezolid-tdm-pk": {
        const mode = modeOf(input, ["lzd-start-dose", "lzd-trough-adjust", "lzd-auc-mic"], "lzd-start-dose");
        if (mode === "lzd-trough-adjust") return computeLinezolidTroughAdjust(input as never);
        if (mode === "lzd-auc-mic") return computeLinezolidAucMic(input as never);
        return computeLinezolidStartDose(input as never);
      }
      case "kendall-tau-a-exact": return computeKendallTauAExact(input as never);
      case "clsi-ep31-verification": return computeClsiEp31Verification(input as never);
      case "in-situ-hybridization-ish": {
        const mode = modeOf(input, ["ish-probe-dilution", "ish-formamide-tm", "ish-snr-calc"], "ish-probe-dilution");
        if (mode === "ish-formamide-tm") return computeIshFormamideTm(input as never);
        if (mode === "ish-snr-calc") return computeIshSnr(input as never);
        return computeIshProbeDilution(input as never);
      }
      case "mycophenolate-mpa-auc": {
        const mode = modeOf(input, ["mpa-lss-auc", "mpa-dose-adjust", "mpa-salt-convert"], "mpa-lss-auc");
        if (mode === "mpa-dose-adjust") return computeMpaDoseAdjust(input as never);
        if (mode === "mpa-salt-convert") return computeMpaSaltConvert(input as never);
        return computeMpaLssAuc(input as never);
      }
      case "lilliefors-ks-normal": return computeLillieforsKsNormal(input as never);
      case "clsi-ep16-uncertainty": return computeClsiEp16Uncertainty(input as never);
      case "clip-seq-crosslink-calc": {
        const mode = modeOf(input, ["clip-rnase-dilution", "clip-uv-fluence", "clip-ip-enrichment"], "clip-rnase-dilution");
        if (mode === "clip-uv-fluence") return computeClipUvFluence(input as never);
        if (mode === "clip-ip-enrichment") return computeClipIpEnrichment(input as never);
        return computeClipRnaseDilution(input as never);
      }
      case "amikacin-interval-pk": {
        const mode = modeOf(input, ["amik-start-dose", "amik-two-point-ke", "amik-cmax-mic"], "amik-start-dose");
        if (mode === "amik-two-point-ke") return computeAmikTwoPointKe(input as never);
        if (mode === "amik-cmax-mic") return computeAmikCmaxMic(input as never);
        return computeAmikStartDose(input as never);
      }
      case "kolmogorov-smirnov-two": return computeKolmogorovSmirnovTwo(input as never);
      case "clsi-ep19-method-eval": return computeClsiEp19MethodEval(input as never);
      case "hi-c-contact-matrix-calc": {
        const mode = modeOf(input, ["hic-matrix-bins", "hic-read-depth", "hic-cis-trans-qc"], "hic-matrix-bins");
        if (mode === "hic-read-depth") return computeHicReadDepth(input as never);
        if (mode === "hic-cis-trans-qc") return computeHicCisTransQc(input as never);
        return computeHicMatrixBins(input as never);
      }
      case "meropenem-extended-infusion": {
        const mode = modeOf(input, ["mero-ft-mic", "mero-renal-crcl", "mero-infusion-rate"], "mero-ft-mic");
        if (mode === "mero-renal-crcl") return computeMeroRenalCrcl(input as never);
        if (mode === "mero-infusion-rate") return computeMeroInfusionRate(input as never);
        return computeMeroFtMic(input as never);
      }
      case "brier-skill-score": return computeBrierSkillScore(input as never);
      case "westgard-multi-rule-qc": return computeWestgardMultiRuleQc(input as never);
      case "spatial-visium-spot-calc": {
        const mode = modeOf(input, ["visium-spot-coverage", "visium-read-budget", "visium-tissue-area"], "visium-spot-coverage");
        if (mode === "visium-read-budget") return computeVisiumReadBudget(input as never);
        if (mode === "visium-tissue-area") return computeVisiumTissueArea(input as never);
        return computeVisiumSpotCoverage(input as never);
      }
      case "ganciclovir-valganciclovir-pk": {
        const mode = modeOf(input, ["ganc-iv-weight", "valgan-renal-crcl", "valgan-pediatric-bsa"], "ganc-iv-weight");
        if (mode === "valgan-renal-crcl") return computeValganRenalCrcl(input as never);
        if (mode === "valgan-pediatric-bsa") return computeValganPediatricBsa(input as never);
        return computeGancIvWeight(input as never);
      }
      case "ewma-control-limits": return computeEwmaControlLimits(input as never);
      case "clsi-ep22-risk-mitigation": return computeClsiEp22RiskMitigation(input as never);
      case "rna-scope-smfish-calc": {
        const mode = modeOf(input, ["rnascope-probe-mix", "rnascope-hscore", "rnascope-nyquist-z"], "rnascope-probe-mix");
        if (mode === "rnascope-hscore") return computeRnaScopeHScore(input as never);
        if (mode === "rnascope-nyquist-z") return computeRnaScopeNyquistZ(input as never);
        return computeRnaScopeProbeMix(input as never);
      }
      case "colistin-cba-pk-dosing": {
        const mode = modeOf(input, ["colistin-load-cba", "colistin-maint-crcl", "colistin-mu-convert"], "colistin-load-cba");
        if (mode === "colistin-maint-crcl") return computeColistinMaintCrcl(input as never);
        if (mode === "colistin-mu-convert") return computeColistinMuConvert(input as never);
        return computeColistinLoadCba(input as never);
      }
      case "terry-hoeffding-scores": return computeTerryHoeffdingScores(input as never);
      case "clsi-ep18-risk-control": return computeClsiEp18RiskControl(input as never);
      case "merfish-seqfish-panel": {
        const mode = modeOf(input, ["merfish-codebook", "merfish-imaging", "merfish-storage"], "merfish-codebook");
        if (mode === "merfish-imaging") return computeMerfishImaging(input as never);
        if (mode === "merfish-storage") return computeMerfishStorage(input as never);
        return computeMerfishCodebook(input as never);
      }
      case "posaconazole-itraconazole-pk": {
        const mode = modeOf(input, ["posaconazole-trough", "posaconazole-dose-adj", "itraconazole-sum"], "posaconazole-trough");
        if (mode === "posaconazole-dose-adj") return computePosaconazoleDoseAdj(input as never);
        if (mode === "itraconazole-sum") return computeItraconazoleSum(input as never);
        return computePosaconazoleTrough(input as never);
      }
      case "bowman-shenton-normality": return computeBowmanShentonNormality(input as never);
      case "tarone-ware-logrank": return computeTaroneWareLogrank(input as never);
      case "riboseq-codon-periodicity": {
        const mode = modeOf(input, ["riboseq-frame-periodicity", "riboseq-psite-coverage", "riboseq-te-ratio"], "riboseq-frame-periodicity");
        if (mode === "riboseq-psite-coverage") return computeRiboseqPsiteCoverage(input as never);
        if (mode === "riboseq-te-ratio") return computeRiboseqTeRatio(input as never);
        return computeRiboseqFramePeriodicity(input as never);
      }
      case "cefepime-pkpd-ft-mic": {
        const mode = modeOf(input, ["cefepime-ft-mic", "cefepime-renal-regimen", "cefepime-neurotox-trough"], "cefepime-ft-mic");
        if (mode === "cefepime-renal-regimen") return computeCefepimeRenalRegimen(input as never);
        if (mode === "cefepime-neurotox-trough") return computeCefepimeNeurotoxTrough(input as never);
        return computeCefepimeFtMic(input as never);
      }
      case "henze-zirkler-normality": return computeHenzeZirklerNormality(input as never);
      case "peto-prentice-logrank": return computePetoPrenticeLogrank(input as never);
      case "mnase-seq-nucleosome": {
        const mode = modeOf(input, ["mnase-mono-fraction", "mnase-nrl-spacing", "mnase-enzyme-titration"], "mnase-mono-fraction");
        if (mode === "mnase-nrl-spacing") return computeMnaseNrlSpacing(input as never);
        if (mode === "mnase-enzyme-titration") return computeMnaseEnzymeTitration(input as never);
        return computeMnaseMonoFraction(input as never);
      }
      case "daptomycin-auc-pk-dosing": {
        const mode = modeOf(input, ["daptomycin-auc-mic", "daptomycin-weight-dose", "daptomycin-cmin-cpk"], "daptomycin-auc-mic");
        if (mode === "daptomycin-weight-dose") return computeDaptomycinWeightDose(input as never);
        if (mode === "daptomycin-cmin-cpk") return computeDaptomycinCminCpk(input as never);
        return computeDaptomycinAucMic(input as never);
      }
      case "royston-mvn-normality": return computeRoystonMvnNormality(input as never);
      case "bhattacharyya-distance-calc": return computeBhattacharyyaDistance(input as never);
      case "gro-seq-nascent-rna": {
        const mode = modeOf(input, ["gro-pausing-index", "gro-runon-rxn", "gro-antisense-ratio"], "gro-pausing-index");
        if (mode === "gro-runon-rxn") return computeGroRunonRxn(input as never);
        if (mode === "gro-antisense-ratio") return computeGroAntisenseRatio(input as never);
        return computeGroPausingIndex(input as never);
      }
      case "piperacillin-tazo-pkpd": {
        const mode = modeOf(input, ["piptazo-ft-mic", "piptazo-renal-dose", "piptazo-infusion-rate"], "piptazo-ft-mic");
        if (mode === "piptazo-renal-dose") return computePiptazoRenalDose(input as never);
        if (mode === "piptazo-infusion-rate") return computePiptazoInfusionRate(input as never);
        return computePiptazoFtMic(input as never);
      }
      case "gehan-breslow-wilcoxon": return computeGehanBreslowWilcoxon(input as never);
      case "hellinger-distance-calc": return computeHellingerDistance(input as never);
      case "rip-seq-rna-ip-calc": {
        const mode = modeOf(input, ["rip-fold-enrichment", "rip-pct-input", "rip-bead-antibody"], "rip-fold-enrichment");
        if (mode === "rip-pct-input") return computeRipPctInput(input as never);
        if (mode === "rip-bead-antibody") return computeRipBeadAntibody(input as never);
        return computeRipFoldEnrichment(input as never);
      }
      case "flucytosine-tdm-pk": {
        const mode = modeOf(input, ["flucytosine-peak-check", "flucytosine-renal-interval", "flucytosine-weight-dose"], "flucytosine-peak-check");
        if (mode === "flucytosine-renal-interval") return computeFlucytosineRenalInterval(input as never);
        if (mode === "flucytosine-weight-dose") return computeFlucytosineWeightDose(input as never);
        return computeFlucytosinePeakCheck(input as never);
      }
      case "wasserstein-1d-distance": return computeWasserstein1dDistance(input as never);
      case "clsi-ep20-error-budget": return computeClsiEp20ErrorBudget(input as never);
      case "pro-seq-runon-calc": {
        const mode = modeOf(input, ["proseq-biotin-ntp", "proseq-spikein-norm", "proseq-pause-escape"], "proseq-biotin-ntp");
        if (mode === "proseq-spikein-norm") return computeProseqSpikeinNorm(input as never);
        if (mode === "proseq-pause-escape") return computeProseqPauseEscape(input as never);
        return computeProseqBiotinNtp(input as never);
      }
      case "isoniazid-rifampin-tdm": {
        const mode = modeOf(input, ["inh-c2hr-check", "rif-c2hr-check", "tb-weight-band"], "inh-c2hr-check");
        if (mode === "rif-c2hr-check") return computeRifC2hrCheck(input as never);
        if (mode === "tb-weight-band") return computeTbWeightBand(input as never);
        return computeInhC2hrCheck(input as never);
      }
      case "jensen-shannon-divergence": return computeJensenShannonDivergence(input as never);
      case "clsi-ep33-drift-verify": return computeClsiEp33DriftVerify(input as never);
      case "cageseq-tss-enrichment": {
        const mode = modeOf(input, ["cage-tss-enrichment", "cage-cap-efficiency", "cage-promoter-width"], "cage-tss-enrichment");
        if (mode === "cage-cap-efficiency") return computeCageCapEfficiency(input as never);
        if (mode === "cage-promoter-width") return computeCagePromoterWidth(input as never);
        return computeCageTssEnrichment(input as never);
      }
      case "ceftazidime-avibactam-pk": {
        const mode = modeOf(input, ["cazavi-ft-mic", "cazavi-renal-dose", "cazavi-avibactam-ct"], "cazavi-ft-mic");
        if (mode === "cazavi-renal-dose") return computeCazaviRenalDose(input as never);
        if (mode === "cazavi-avibactam-ct") return computeCazaviAvibactamCt(input as never);
        return computeCazaviFtMic(input as never);
      }
      case "energy-distance-two-sample": return computeEnergyDistanceTwoSample(input as never);
      case "total-variation-distance": return computeTotalVariationDistance(input as never);
      case "damid-seq-lamina-calc": {
        const mode = modeOf(input, ["damid-enrichment", "damid-gatc-density", "damid-dpni-digest"], "damid-enrichment");
        if (mode === "damid-gatc-density") return computeDamidGatcDensity(input as never);
        if (mode === "damid-dpni-digest") return computeDamidDpniDigest(input as never);
        return computeDamidEnrichment(input as never);
      }
      case "ethambutol-pyrazinamide-pk": {
        const mode = modeOf(input, ["emb-c2hr-check", "pza-c2hr-check", "emb-pza-weight-dose"], "emb-c2hr-check");
        if (mode === "pza-c2hr-check") return computePzaC2hrCheck(input as never);
        if (mode === "emb-pza-weight-dose") return computeEmbPzaWeightDose(input as never);
        return computeEmbC2hrCheck(input as never);
      }
      case "kullback-leibler-discrete": return computeKullbackLeiblerDiscrete(input as never);
      case "mmd-rbf-two-sample": return computeMmdRbfTwoSample(input as never);
      case "brdu-seq-replication-calc": {
        const mode = modeOf(input, ["repliseq-el-ratio", "repliseq-pulse-label", "repliseq-sphase-fractions"], "repliseq-el-ratio");
        if (mode === "repliseq-pulse-label") return computeRepliseqPulseLabel(input as never);
        if (mode === "repliseq-sphase-fractions") return computeRepliseqSphaseFractions(input as never);
        return computeRepliseqElRatio(input as never);
      }
      case "aztreonam-renal-pkpd": {
        const mode = modeOf(input, ["aztreonam-ft-mic", "aztreonam-renal-dose", "aztreonam-infusion-mix"], "aztreonam-ft-mic");
        if (mode === "aztreonam-renal-dose") return computeAztreonamRenalDose(input as never);
        if (mode === "aztreonam-infusion-mix") return computeAztreonamInfusionMix(input as never);
        return computeAztreonamFtMic(input as never);
      }
      case "cochran-armitage-exact": return computeCochranArmitageExact(input as never);
      case "chi-square-divergence": return computeChiSquareDivergence(input as never);
      case "chrip-seq-rna-chromatin": {
        const mode = modeOf(input, ["chirp-probe-tiling", "chirp-even-odd-qc", "chirp-crosslink-mix"], "chirp-probe-tiling");
        if (mode === "chirp-even-odd-qc") return computeChirpEvenOddQc(input as never);
        if (mode === "chirp-crosslink-mix") return computeChirpCrosslinkMix(input as never);
        return computeChirpProbeTiling(input as never);
      }
      case "ertapenem-renal-pkpd": {
        const mode = modeOf(input, ["ertapenem-ft-mic", "ertapenem-renal-dose", "ertapenem-albumin-fu"], "ertapenem-ft-mic");
        if (mode === "ertapenem-renal-dose") return computeErtapenemRenalDose(input as never);
        if (mode === "ertapenem-albumin-fu") return computeErtapenemAlbuminFu(input as never);
        return computeErtapenemFtMic(input as never);
      }
      case "renyi-entropy-discrete": return computeRenyiEntropyDiscrete(input as never);
      case "clsi-ep08-linearity-check": return computeClsiEp08LinearityCheck(input as never);
      case "drp-seq-rna-pol-calc": {
        const mode = modeOf(input, ["drb-elongation-rate", "drb-treatment-mix", "drb-washout-window"], "drb-elongation-rate");
        if (mode === "drb-treatment-mix") return computeDrbTreatmentMix(input as never);
        if (mode === "drb-washout-window") return computeDrbWashoutWindow(input as never);
        return computeDrbElongationRate(input as never);
      }
      case "ceftolozane-tazo-pkpd": {
        const mode = modeOf(input, ["ceftolo-ft-mic", "ceftolo-renal-dose", "ceftolo-infusion-rate"], "ceftolo-ft-mic");
        if (mode === "ceftolo-renal-dose") return computeCeftoloRenalDose(input as never);
        if (mode === "ceftolo-infusion-rate") return computeCeftoloInfusionRate(input as never);
        return computeCeftoloFtMic(input as never);
      }
      case "tsallis-entropy-discrete": return computeTsallisEntropyDiscrete(input as never);
      case "jeffreys-divergence-calc": return computeJeffreysDivergence(input as never);
      case "tt-seq-nascent-calc": {
        const mode = modeOf(input, ["ttseq-4su-pulse", "ttseq-synthesis-rate", "ttseq-halflife-ratio"], "ttseq-4su-pulse");
        if (mode === "ttseq-synthesis-rate") return computeTtseqSynthesisRate(input as never);
        if (mode === "ttseq-halflife-ratio") return computeTtseqHalflifeRatio(input as never);
        return computeTtseq4suPulse(input as never);
      }
      case "teicoplanin-trough-pk": {
        const mode = modeOf(input, ["teico-loading-dose", "teico-trough-target", "teico-renal-interval"], "teico-loading-dose");
        if (mode === "teico-trough-target") return computeTeicoTroughTarget(input as never);
        if (mode === "teico-renal-interval") return computeTeicoRenalInterval(input as never);
        return computeTeicoLoadingDose(input as never);
      }
      case "alpha-divergence-discrete": return computeAlphaDivergenceDiscrete(input as never);
      case "chao1-richness-estimator": return computeChao1Richness(input as never);
      case "slam-seq-t2c-calc": {
        const mode = modeOf(input, ["slam-4su-mix", "slam-iaa-alkylation", "slam-t2c-halflife"], "slam-4su-mix");
        if (mode === "slam-iaa-alkylation") return computeSlamIaaAlkylation(input as never);
        if (mode === "slam-t2c-halflife") return computeSlamT2cHalflife(input as never);
        return computeSlam4suMix(input as never);
      }
      case "micafungin-pk-dosing": {
        const mode = modeOf(input, ["micafungin-indication-dose", "micafungin-infusion-rate", "micafungin-auc-mic"], "micafungin-indication-dose");
        if (mode === "micafungin-infusion-rate") return computeMicafunginInfusion(input as never);
        if (mode === "micafungin-auc-mic") return computeMicafunginAucMic(input as never);
        return computeMicafunginDose(input as never);
      }
      case "renyi-divergence-discrete": return computeRenyiDivergenceDiscrete(input as never);
      case "morisita-horn-overlap": return computeMorisitaHornOverlap(input as never);
      case "bru-seq-pulse-calc": {
        const mode = modeOf(input, ["bru-pulse-mix", "bru-bead-capture", "bru-elongation-index"], "bru-pulse-mix");
        if (mode === "bru-bead-capture") return computeBruBeadCapture(input as never);
        if (mode === "bru-elongation-index") return computeBruElongationIndex(input as never);
        return computeBruPulseMix(input as never);
      }
      case "anidulafungin-pk-dosing": {
        const mode = modeOf(input, ["anidulafungin-dose", "anidulafungin-infusion-rate", "anidulafungin-auc-mic"], "anidulafungin-dose");
        if (mode === "anidulafungin-infusion-rate") return computeAnidulafunginInfusion(input as never);
        if (mode === "anidulafungin-auc-mic") return computeAnidulafunginAucMic(input as never);
        return computeAnidulafunginDose(input as never);
      }
      case "tsallis-divergence-discrete": return computeTsallisDivergenceDiscrete(input as never);
      case "good-turing-coverage": return computeGoodTuringCoverage(input as never);
      case "drip-seq-rloop-calc": {
        const mode = modeOf(input, ["drip-ip-mix", "drip-rnaseh-enrichment", "drip-gc-skew"], "drip-ip-mix");
        if (mode === "drip-rnaseh-enrichment") return computeDripRnasehEnrichment(input as never);
        if (mode === "drip-gc-skew") return computeDripGcSkew(input as never);
        return computeDripIpMix(input as never);
      }
      case "caspofungin-pk-dosing": {
        const mode = modeOf(input, ["caspofungin-adult-dose", "caspofungin-peds-bsa", "caspofungin-infusion-rate"], "caspofungin-adult-dose");
        if (mode === "caspofungin-peds-bsa") return computeCaspofunginPedsBsa(input as never);
        if (mode === "caspofungin-infusion-rate") return computeCaspofunginInfusion(input as never);
        return computeCaspofunginAdultDose(input as never);
      }
      case "berger-parker-dominance": return computeBergerParkerDominance(input as never);
      case "canberra-distance-calc": return computeCanberraDistance(input as never);
      case "medip-seq-ip-calc": {
        const mode = modeOf(input, ["medip-ab-mix", "medip-spike-enrichment", "medip-adapter-molar"], "medip-ab-mix");
        if (mode === "medip-spike-enrichment") return computeMedipSpikeEnrichment(input as never);
        if (mode === "medip-adapter-molar") return computeMedipAdapterMolar(input as never);
        return computeMedipAbMix(input as never);
      }
      case "trimethoprim-smx-pk": {
        const mode = modeOf(input, ["tmpsmx-weight-dose", "tmpsmx-renal-band", "tmpsmx-tablets"], "tmpsmx-weight-dose");
        if (mode === "tmpsmx-renal-band") return computeTmpSmxRenalBand(input as never);
        if (mode === "tmpsmx-tablets") return computeTmpSmxTablets(input as never);
        return computeTmpSmxWeightDose(input as never);
      }
      case "pielou-evenness-calc": return computePielouEvenness(input as never);
      case "cosine-similarity-calc": return computeCosineSimilarity(input as never);
      case "hmedip-seq-5hmc-calc": {
        const mode = modeOf(input, ["hmedip-ab-mix", "hmedip-cross-reactivity", "hmedip-shear-dilution"], "hmedip-ab-mix");
        if (mode === "hmedip-cross-reactivity") return computeHmedipCrossReactivity(input as never);
        if (mode === "hmedip-shear-dilution") return computeHmedipShearDilution(input as never);
        return computeHmedipAbMix(input as never);
      }
      case "metronidazole-pk-dosing": {
        const mode = modeOf(input, ["metro-regimen", "metro-infusion-rate", "metro-auc-mic"], "metro-regimen");
        if (mode === "metro-infusion-rate") return computeMetroInfusionRate(input as never);
        if (mode === "metro-auc-mic") return computeMetroAucMic(input as never);
        return computeMetroRegimen(input as never);
      }
      case "margalef-menhinick-richness": return computeMargalefMenhinick(input as never);
      case "sorensen-dice-overlap": return computeSorensenDiceOverlap(input as never);
      case "em-seq-conversion-calc": {
        const mode = modeOf(input, ["emseq-master-mix", "emseq-lambda-qc", "emseq-puc19-qc"], "emseq-master-mix");
        if (mode === "emseq-lambda-qc") return computeEmseqLambdaQc(input as never);
        if (mode === "emseq-puc19-qc") return computeEmseqPuc19Qc(input as never);
        return computeEmseqMasterMix(input as never);
      }
      case "doxycycline-pk-dosing": {
        const mode = modeOf(input, ["doxy-regimen", "doxy-iv-conc", "doxy-fauc-mic"], "doxy-regimen");
        if (mode === "doxy-iv-conc") return computeDoxyIvConc(input as never);
        if (mode === "doxy-fauc-mic") return computeDoxyFaucMic(input as never);
        return computeDoxyRegimen(input as never);
      }
      case "gini-simpson-index": return computeGiniSimpson(input as never);
      case "chebyshev-distance-calc": return computeChebyshevDistance(input as never);
      case "oxbs-seq-5mc-calc": {
        const mode = modeOf(input, ["oxbs-oxidation-mix", "oxbs-5hmc-subtract", "oxbs-efficiency-qc"], "oxbs-oxidation-mix");
        if (mode === "oxbs-5hmc-subtract") return computeOxbs5hmcSubtract(input as never);
        if (mode === "oxbs-efficiency-qc") return computeOxbsEfficiencyQc(input as never);
        return computeOxbsOxidationMix(input as never);
      }
      case "clindamycin-pk-dosing": {
        const mode = modeOf(input, ["clinda-dose", "clinda-iv-conc", "clinda-infusion-rate"], "clinda-dose");
        if (mode === "clinda-iv-conc") return computeClindaIvConc(input as never);
        if (mode === "clinda-infusion-rate") return computeClindaInfusionRate(input as never);
        return computeClindaDose(input as never);
      }
      case "ochiai-similarity-index": return computeOchiaiSimilarity(input as never);
      case "kulczynski-similarity-calc": return computeKulczynskiSimilarity(input as never);
      case "rrbs-seq-digest-calc": {
        const mode = modeOf(input, ["rrbs-mspi-digest", "rrbs-size-window", "rrbs-bs-qc"], "rrbs-mspi-digest");
        if (mode === "rrbs-size-window") return computeRrbsSizeWindow(input as never);
        if (mode === "rrbs-bs-qc") return computeRrbsBsQc(input as never);
        return computeRrbsMspiDigest(input as never);
      }
      case "tigecycline-pk-dosing": {
        const mode = modeOf(input, ["tige-regimen", "tige-infusion-rate", "tige-fauc-mic"], "tige-regimen");
        if (mode === "tige-infusion-rate") return computeTigeInfusionRate(input as never);
        if (mode === "tige-fauc-mic") return computeTigeFaucMic(input as never);
        return computeTigeRegimen(input as never);
      }
      case "simpson-evenness-calc": return computeSimpsonEvenness(input as never);
      case "manhattan-distance-calc": return computeManhattanDistance(input as never);
      case "wgbs-seq-depth-calc": {
        const mode = modeOf(input, ["wgbs-reads-needed", "wgbs-dup-eff", "wgbs-lambda-qc"], "wgbs-reads-needed");
        if (mode === "wgbs-dup-eff") return computeWgbsDupEff(input as never);
        if (mode === "wgbs-lambda-qc") return computeWgbsLambdaQc(input as never);
        return computeWgbsReadsNeeded(input as never);
      }
      case "tedizolid-pk-dosing": {
        const mode = modeOf(input, ["tedi-regimen", "tedi-infusion-rate", "tedi-fauc-mic"], "tedi-regimen");
        if (mode === "tedi-infusion-rate") return computeTediInfusionRate(input as never);
        if (mode === "tedi-fauc-mic") return computeTediFaucMic(input as never);
        return computeTediRegimen(input as never);
      }
      case "brillouin-diversity-calc": return computeBrillouinDiversity(input as never);
      case "heip-evenness-calc": return computeHeipEvenness(input as never);
      case "tab-seq-5hmc-calc": {
        const mode = modeOf(input, ["tabseq-beta-gt-mix", "tabseq-tet-ox-mix", "tabseq-protection-qc"], "tabseq-beta-gt-mix");
        if (mode === "tabseq-tet-ox-mix") return computeTabseqTetOxMix(input as never);
        if (mode === "tabseq-protection-qc") return computeTabseqProtectionQc(input as never);
        return computeTabseqBetaGtMix(input as never);
      }
      case "minocycline-pk-dosing": {
        const mode = modeOf(input, ["mino-regimen", "mino-iv-conc", "mino-fauc-mic"], "mino-regimen");
        if (mode === "mino-iv-conc") return computeMinoIvConc(input as never);
        if (mode === "mino-fauc-mic") return computeMinoFaucMic(input as never);
        return computeMinoRegimen(input as never);
      }
      case "mcintosh-diversity-calc": return computeMcIntoshDiversity(input as never);
      case "camargo-evenness-calc": return computeCamargoEvenness(input as never);
      case "par-clip-t2c-calc": {
        const mode = modeOf(input, ["parclip-4su-pulse", "parclip-uv-365", "parclip-t2c-qc"], "parclip-4su-pulse");
        if (mode === "parclip-uv-365") return computeParclipUv365(input as never);
        if (mode === "parclip-t2c-qc") return computeParclipT2cQc(input as never);
        return computeParclip4suPulse(input as never);
      }
      case "fidaxomicin-pk-dosing": {
        const mode = modeOf(input, ["fidaxo-regimen", "fidaxo-course-tabs", "fidaxo-fecal-mic"], "fidaxo-regimen");
        if (mode === "fidaxo-course-tabs") return computeFidaxoCourseTabs(input as never);
        if (mode === "fidaxo-fecal-mic") return computeFidaxoFecalMic(input as never);
        return computeFidaxoRegimen(input as never);
      }
      case "rarefaction-expected-richness": return computeRarefactionRichness(input as never);
      case "jackknife1-richness-est": return computeJackknife1Richness(input as never);
      case "eclip-seq-input-calc": {
        const mode = modeOf(input, ["eclip-uv-254", "eclip-input-split", "eclip-enrich-fc"], "eclip-uv-254");
        if (mode === "eclip-input-split") return computeEclipInputSplit(input as never);
        if (mode === "eclip-enrich-fc") return computeEclipEnrichFc(input as never);
        return computeEclipUv254(input as never);
      }
      case "nitrofurantoin-renal-pk": {
        const mode = modeOf(input, ["nitro-regimen", "nitro-crcl-gate", "nitro-urine-mic"], "nitro-regimen");
        if (mode === "nitro-crcl-gate") return computeNitroCrclGate(input as never);
        if (mode === "nitro-urine-mic") return computeNitroUrineMic(input as never);
        return computeNitroRegimen(input as never);
      }
      case "fisher-alpha-diversity": return computeFisherAlpha(input as never);
      case "chao2-incidence-richness": return computeChao2Richness(input as never);
      case "iclip-seq-cdna-calc": {
        const mode = modeOf(input, ["iclip-uv-254", "iclip-l3-ligation", "iclip-circ-qc"], "iclip-uv-254");
        if (mode === "iclip-l3-ligation") return computeIclipL3Ligation(input as never);
        if (mode === "iclip-circ-qc") return computeIclipCircQc(input as never);
        return computeIclipUv254(input as never);
      }
      case "fosfomycin-uti-pk": {
        const mode = modeOf(input, ["fosfo-regimen", "fosfo-renal-gate", "fosfo-urine-mic"], "fosfo-regimen");
        if (mode === "fosfo-renal-gate") return computeFosfoRenalGate(input as never);
        if (mode === "fosfo-urine-mic") return computeFosfoUrineMic(input as never);
        return computeFosfoRegimen(input as never);
      }
      case "smith-wilson-evenness": return computeSmithWilsonEvenness(input as never);
      case "jackknife2-richness-est": return computeJackknife2Richness(input as never);
      case "nomeseq-gpcc-calc": {
        const mode = modeOf(input, ["nome-mcvipi-mix", "nome-bs-conv", "nome-gch-wcg"], "nome-mcvipi-mix");
        if (mode === "nome-bs-conv") return computeNomeBsConv(input as never);
        if (mode === "nome-gch-wcg") return computeNomeGchWcg(input as never);
        return computeNomeMcvipiMix(input as never);
      }
      case "dalbavancin-pk-dosing": {
        const mode = modeOf(input, ["dalba-regimen", "dalba-renal-gate", "dalba-infusion-rate"], "dalba-regimen");
        if (mode === "dalba-renal-gate") return computeDalbaRenalGate(input as never);
        if (mode === "dalba-infusion-rate") return computeDalbaInfusion(input as never);
        return computeDalbaRegimen(input as never);
      }
      case "hurlbert-pie-calc": return computeHurlbertPie(input as never);
      case "ace-richness-est": return computeAceRichness(input as never);
      case "merip-m6a-peak-calc": {
        const mode = modeOf(input, ["merip-frag-mix", "merip-ip-split", "merip-enrich-qc"], "merip-frag-mix");
        if (mode === "merip-ip-split") return computeMeripIpSplit(input as never);
        if (mode === "merip-enrich-qc") return computeMeripEnrichQc(input as never);
        return computeMeripFragMix(input as never);
      }
      case "oritavancin-pk-dosing": {
        const mode = modeOf(input, ["orita-regimen", "orita-infusion-rate", "orita-fauc-mic"], "orita-regimen");
        if (mode === "orita-infusion-rate") return computeOritaInfusion(input as never);
        if (mode === "orita-fauc-mic") return computeOritaFaucMic(input as never);
        return computeOritaRegimen(input as never);
      }
      case "bulla-evenness-calc": return computeBullaEvenness(input as never);
      case "ice-incidence-est": return computeIceRichness(input as never);
      case "ac4c-seq-red-calc": {
        const mode = modeOf(input, ["ac4c-red-mix", "ac4c-ct-rate", "ac4c-delta-qc"], "ac4c-red-mix");
        if (mode === "ac4c-ct-rate") return computeAc4cCtRate(input as never);
        if (mode === "ac4c-delta-qc") return computeAc4cDeltaQc(input as never);
        return computeAc4cRedMix(input as never);
      }
      case "rifaximin-he-pk": {
        const mode = modeOf(input, ["rifax-regimen", "rifax-course-tabs", "rifax-fecal-mic"], "rifax-regimen");
        if (mode === "rifax-course-tabs") return computeRifaxCourseTabs(input as never);
        if (mode === "rifax-fecal-mic") return computeRifaxFecalMic(input as never);
        return computeRifaxRegimen(input as never);
      }
      case "sheldon-evenness-calc": return computeSheldonEvenness(input as never);
      case "whittaker-beta-div": return computeWhittakerBeta(input as never);
      case "psiseq-cmc-calc": {
        const mode = modeOf(input, ["psi-cmc-mix", "psi-alk-rev", "psi-rt-stop"], "psi-cmc-mix");
        if (mode === "psi-alk-rev") return computePsiAlkRev(input as never);
        if (mode === "psi-rt-stop") return computePsiRtStop(input as never);
        return computePsiCmcMix(input as never);
      }
      case "telavancin-renal-pk": {
        const mode = modeOf(input, ["tela-weight-dose", "tela-renal-gate", "tela-infusion-rate"], "tela-weight-dose");
        if (mode === "tela-renal-gate") return computeTelaRenalGate(input as never);
        if (mode === "tela-infusion-rate") return computeTelaInfusion(input as never);
        return computeTelaWeightDose(input as never);
      }
      case "alatalo-evenness-calc": return computeAlataloEvenness(input as never);
      case "harrison-beta-turn": return computeHarrisonBeta(input as never);
      case "m1a-seq-rt-calc": {
        const mode = modeOf(input, ["m1a-dimroth-mix", "m1a-rt-mismatch", "m1a-alkb-delta"], "m1a-dimroth-mix");
        if (mode === "m1a-rt-mismatch") return computeM1aRtMismatch(input as never);
        if (mode === "m1a-alkb-delta") return computeM1aAlkbDelta(input as never);
        return computeM1aDimrothMix(input as never);
      }
      case "plazomicin-tdm-pk": {
        const mode = modeOf(input, ["plazo-dose", "plazo-renal-gate", "plazo-trough-tdm"], "plazo-dose");
        if (mode === "plazo-renal-gate") return computePlazoRenalGate(input as never);
        if (mode === "plazo-trough-tdm") return computePlazoTroughTdm(input as never);
        return computePlazoDose(input as never);
      }
      case "molinari-evenness-calc": return computeMolinariEvenness(input as never);
      case "williams-beta-turn": return computeWilliamsBeta(input as never);
      case "m7g-seq-alk-calc": {
        const mode = modeOf(input, ["m7g-red-mix", "m7g-cleavage-rate", "m7g-delta-qc"], "m7g-red-mix");
        if (mode === "m7g-cleavage-rate") return computeM7gCleavageRate(input as never);
        if (mode === "m7g-delta-qc") return computeM7gDeltaQc(input as never);
        return computeM7gRedMix(input as never);
      }
      case "eravacycline-pk-dosing": {
        const mode = modeOf(input, ["erava-dose", "erava-cyp-gate", "erava-infusion-rate"], "erava-dose");
        if (mode === "erava-cyp-gate") return computeEravaCypGate(input as never);
        if (mode === "erava-infusion-rate") return computeEravaInfusion(input as never);
        return computeEravaDose(input as never);
      }
      case "kvalseth-evenness-calc": return computeKvalsethEvenness(input as never);
      case "lennon-beta-sim": return computeLennonBetaSim(input as never);
      case "inosine-seq-ice-calc": {
        const mode = modeOf(input, ["ice-cyano-mix", "ice-ag-rate", "ice-edit-qc"], "ice-cyano-mix");
        if (mode === "ice-ag-rate") return computeIceAgRate(input as never);
        if (mode === "ice-edit-qc") return computeIceEditQc(input as never);
        return computeIceCyanoMix(input as never);
      }
      case "omadacycline-pk-dosing": {
        const mode = modeOf(input, ["omada-regimen", "omada-course-tabs", "omada-fasting-gate"], "omada-regimen");
        if (mode === "omada-course-tabs") return computeOmadaCourseTabs(input as never);
        if (mode === "omada-fasting-gate") return computeOmadaFastingGate(input as never);
        return computeOmadaRegimen(input as never);
      }
      case "routledge-beta-div": return computeRoutledgeBeta(input as never);
      case "baselga-beta-nes": return computeBaselgaBeta(input as never);
      case "hm5c-seq-bs-calc": {
        const mode = modeOf(input, ["hm5c-oxbs-mix", "hm5c-diff-calc", "hm5c-conv-qc"], "hm5c-oxbs-mix");
        if (mode === "hm5c-diff-calc") return computeHm5cDiffCalc(input as never);
        if (mode === "hm5c-conv-qc") return computeHm5cConvQc(input as never);
        return computeHm5cOxbsMix(input as never);
      }
      case "lefamulin-pk-dosing": {
        const mode = modeOf(input, ["lefa-regimen", "lefa-hepatic-gate", "lefa-course-units"], "lefa-regimen");
        if (mode === "lefa-hepatic-gate") return computeLefaHepaticGate(input as never);
        if (mode === "lefa-course-units") return computeLefaCourseUnits(input as never);
        return computeLefaRegimen(input as never);
      }
      case "cody-beta-turn": return computeCodyBeta(input as never);
      case "pianka-niche-overlap": return computePiankaOverlap(input as never);
      case "m6am-seq-calc": {
        const mode = modeOf(input, ["m6am-fto-mix", "m6am-cap-ratio", "m6am-delta-qc"], "m6am-fto-mix");
        if (mode === "m6am-cap-ratio") return computeM6amCapRatio(input as never);
        if (mode === "m6am-delta-qc") return computeM6amDeltaQc(input as never);
        return computeM6amFtoMix(input as never);
      }
      case "bedaquiline-pk-dosing": {
        const mode = modeOf(input, ["bedaq-regimen", "bedaq-course-tabs", "bedaq-qtcf-gate"], "bedaq-regimen");
        if (mode === "bedaq-course-tabs") return computeBedaqCourseTabs(input as never);
        if (mode === "bedaq-qtcf-gate") return computeBedaqQtcfGate(input as never);
        return computeBedaqRegimen(input as never);
      }
      case "schoener-niche-overlap": return computeSchoenerOverlap(input as never);
      case "renkonen-percent-sim": return computeRenkonenSim(input as never);
      case "f5c-seq-red-calc": {
        const mode = modeOf(input, ["f5c-redbs-mix", "f5c-ct-rate", "f5c-spike-qc"], "f5c-redbs-mix");
        if (mode === "f5c-ct-rate") return computeF5cCtRate(input as never);
        if (mode === "f5c-spike-qc") return computeF5cSpikeQc(input as never);
        return computeF5cRedbsMix(input as never);
      }
      case "delamanid-pk-dosing": {
        const mode = modeOf(input, ["dela-regimen", "dela-course-tabs", "dela-albumin-gate"], "dela-regimen");
        if (mode === "dela-course-tabs") return computeDelaCourseTabs(input as never);
        if (mode === "dela-albumin-gate") return computeDelaAlbuminGate(input as never);
        return computeDelaRegimen(input as never);
      }
      case "steinhaus-sim-calc": return computeSteinhausSim(input as never);
      case "patten-evenness-calc": return computePattenEvenness(input as never);
      case "f5u-seq-calc": {
        const mode = modeOf(input, ["f5u-label-mix", "f5u-enrich-ratio", "f5u-bg-qc"], "f5u-label-mix");
        if (mode === "f5u-enrich-ratio") return computeF5uEnrichRatio(input as never);
        if (mode === "f5u-bg-qc") return computeF5uBgQc(input as never);
        return computeF5uLabelMix(input as never);
      }
      case "pretomanid-pk-dosing": {
        const mode = modeOf(input, ["preto-regimen", "preto-course-tabs", "preto-alt-gate"], "preto-regimen");
        if (mode === "preto-course-tabs") return computePretoCourseTabs(input as never);
        if (mode === "preto-alt-gate") return computePretoAltGate(input as never);
        return computePretoRegimen(input as never);
      }
      case "chord-distance-calc": return computeChordDistance(input as never);
      case "ruzicka-sim-calc": return computeRuzickaSim(input as never);
      case "taps-seq-5mc-calc": {
        const mode = modeOf(input, ["taps-borane-mix", "taps-ct-rate", "taps-spike-qc"], "taps-borane-mix");
        if (mode === "taps-ct-rate") return computeTapsCtRate(input as never);
        if (mode === "taps-spike-qc") return computeTapsSpikeQc(input as never);
        return computeTapsBoraneMix(input as never);
      }
      case "clofazimine-pk-dosing": {
        const mode = modeOf(input, ["clofa-regimen", "clofa-course-caps", "clofa-qtcf-gate"], "clofa-regimen");
        if (mode === "clofa-course-caps") return computeClofaCourseCaps(input as never);
        if (mode === "clofa-qtcf-gate") return computeClofaQtcfGate(input as never);
        return computeClofaRegimen(input as never);
      }
      case "tanimoto-sim-calc": return computeTanimotoSim(input as never);
      case "czekanowski-sim-calc": return computeCzekanowskiSim(input as never);
      case "glc-seq-5hmc-calc": {
        const mode = modeOf(input, ["glc-bgt-mix", "glc-prot-pct", "glc-spike-qc"], "glc-bgt-mix");
        if (mode === "glc-prot-pct") return computeGlcProtPct(input as never);
        if (mode === "glc-spike-qc") return computeGlcSpikeQc(input as never);
        return computeGlcBgtMix(input as never);
      }
      case "cycloserine-pk-dosing": {
        const mode = modeOf(input, ["cyc-weight-dose", "cyc-renal-gate", "cyc-peak-tdm"], "cyc-weight-dose");
        if (mode === "cyc-renal-gate") return computeCycRenalGate(input as never);
        if (mode === "cyc-peak-tdm") return computeCycPeakTdm(input as never);
        return computeCycWeightDose(input as never);
      }
      case "magurran-alpha-div": return computeMagurranQ(input as never);
      case "simberloff-rarefaction": return computeSimberloffRarefaction(input as never);
      case "dnam-mod-enrichment": {
        const mode = modeOf(input, ["dnam-ip-mix", "dnam-fold-enrich", "dnam-bg-qc"], "dnam-ip-mix");
        if (mode === "dnam-fold-enrich") return computeDnamFoldEnrich(input as never);
        if (mode === "dnam-bg-qc") return computeDnamBgQc(input as never);
        return computeDnamIpMix(input as never);
      }
      case "ethionamide-pk-dosing": {
        const mode = modeOf(input, ["eth-weight-dose", "eth-tab-count", "eth-tsh-lft-gate"], "eth-weight-dose");
        if (mode === "eth-tab-count") return computeEthTabCount(input as never);
        if (mode === "eth-tsh-lft-gate") return computeEthTshLftGate(input as never);
        return computeEthWeightDose(input as never);
      }
      case "rao-quadratic-entropy": return computeRaoQ(input as never);
      case "jaccard-beta-turn": return computeJaccardBeta(input as never);
      case "bis-seq-methyl-qc": {
        const mode = modeOf(input, ["bis-conv-mix", "bis-lambda-conv", "bis-cpg-qc"], "bis-conv-mix");
        if (mode === "bis-lambda-conv") return computeBisLambdaConv(input as never);
        if (mode === "bis-cpg-qc") return computeBisCpgQc(input as never);
        return computeBisConvMix(input as never);
      }
      case "prothionamide-pk-dosing": {
        const mode = modeOf(input, ["pro-weight-dose", "pro-tab-course", "pro-safety-gate"], "pro-weight-dose");
        if (mode === "pro-tab-course") return computeProTabCourse(input as never);
        if (mode === "pro-safety-gate") return computeProSafetyGate(input as never);
        return computeProWeightDose(input as never);
      }
      case "horn-overlap-index": return computeHornOverlap(input as never);
      case "soergel-distance-calc": return computeSoergelDist(input as never);
      case "dip-seq-5hmc-calc": {
        const mode = modeOf(input, ["dip-label-mix", "dip-enrich-ratio", "dip-bg-qc"], "dip-label-mix");
        if (mode === "dip-enrich-ratio") return computeDipEnrichRatio(input as never);
        if (mode === "dip-bg-qc") return computeDipBgQc(input as never);
        return computeDipLabelMix(input as never);
      }
      case "terizidone-pk-dosing": {
        const mode = modeOf(input, ["trz-weight-dose", "trz-renal-gate", "trz-peak-tdm"], "trz-weight-dose");
        if (mode === "trz-renal-gate") return computeTrzRenalGate(input as never);
        if (mode === "trz-peak-tdm") return computeTrzPeakTdm(input as never);
        return computeTrzWeightDose(input as never);
      }
      case "kulczynski-dist-calc": return computeKulczynskiDist(input as never);
      case "mountford-sim-calc": return computeMountfordSim(input as never);
      case "smf-seq-footprint-calc": {
        const mode = modeOf(input, ["smf-mtase-mix", "smf-meth-pct", "smf-coocc-qc"], "smf-mtase-mix");
        if (mode === "smf-meth-pct") return computeSmfMethPct(input as never);
        if (mode === "smf-coocc-qc") return computeSmfCooccQc(input as never);
        return computeSmfMtaseMix(input as never);
      }
      case "capreomycin-pk-dosing": {
        const mode = modeOf(input, ["cap-weight-dose", "cap-renal-gate", "cap-safety-gate"], "cap-weight-dose");
        if (mode === "cap-renal-gate") return computeCapRenalGate(input as never);
        if (mode === "cap-safety-gate") return computeCapSafetyGate(input as never);
        return computeCapWeightDose(input as never);
      }
      case "bray-curtis-dissim": return computeBrayCurtis(input as never);
      case "sorensen-beta-turn": return computeSorensenBeta(input as never);
      case "chip-exo-peak-calc": {
        const mode = modeOf(input, ["exo-digest-mix", "exo-peak-ratio", "exo-bg-qc"], "exo-digest-mix");
        if (mode === "exo-peak-ratio") return computeExoPeakRatio(input as never);
        if (mode === "exo-bg-qc") return computeExoBgQc(input as never);
        return computeExoDigestMix(input as never);
      }
      case "kanamycin-tb-pk-dosing": {
        const mode = modeOf(input, ["kan-weight-dose", "kan-renal-gate", "kan-peak-tdm"], "kan-weight-dose");
        if (mode === "kan-renal-gate") return computeKanRenalGate(input as never);
        if (mode === "kan-peak-tdm") return computeKanPeakTdm(input as never);
        return computeKanWeightDose(input as never);
      }
      case "dice-distance-calc": return computeDiceDistance(input as never);
      case "gowers-distance-calc": return computeGowerDist(input as never);
      case "damid-seq-enrich-calc": {
        const mode = modeOf(input, ["dam-dpni-mix", "dam-log2-ratio", "dam-gatc-qc"], "dam-dpni-mix");
        if (mode === "dam-log2-ratio") return computeDamLog2Ratio(input as never);
        if (mode === "dam-gatc-qc") return computeDamGatcQc(input as never);
        return computeDamDpniMix(input as never);
      }
      case "pas-tb-pk-dosing": {
        const mode = modeOf(input, ["pas-packet-dose", "pas-renal-gate", "pas-tsh-gi-gate"], "pas-packet-dose");
        if (mode === "pas-renal-gate") return computePasRenalGate(input as never);
        if (mode === "pas-tsh-gi-gate") return computePasTshGiGate(input as never);
        return computePasPacketDose(input as never);
      }
      case "rogers-tanimoto-sim": return computeRogersTanimoto(input as never);
      case "russel-rao-sim": return computeRusselRao(input as never);
      case "mnase-seq-nuc-calc": {
        const mode = modeOf(input, ["mnase-digest-mix", "mnase-mono-pct", "mnase-frag-qc"], "mnase-digest-mix");
        if (mode === "mnase-mono-pct") return computeMnaseMonoPct(input as never);
        if (mode === "mnase-frag-qc") return computeMnaseFragQc(input as never);
        return computeMnaseDigestMix(input as never);
      }
      case "moxifloxacin-tb-pk-dosing": {
        const mode = modeOf(input, ["mox-tb-regimen", "mox-fauc-mic", "mox-qtcf-gate"], "mox-tb-regimen");
        if (mode === "mox-fauc-mic") return computeMoxFaucMic(input as never);
        if (mode === "mox-qtcf-gate") return computeMoxQtcfGate(input as never);
        return computeMoxTbRegimen(input as never);
      }
      case "sokal-michener-sim": return computeSokalMichener(input as never);
      case "yule-q-association": return computeYuleQ(input as never);
      case "chip-seq-peak-qc": {
        const mode = modeOf(input, ["chip-ip-mix", "chip-frip-pct", "chip-nsc-rsc-qc"], "chip-ip-mix");
        if (mode === "chip-frip-pct") return computeChipFripPct(input as never);
        if (mode === "chip-nsc-rsc-qc") return computeChipNscRscQc(input as never);
        return computeChipIpMix(input as never);
      }
      case "levofloxacin-tb-pk-dosing": {
        const mode = modeOf(input, ["lev-tb-regimen", "lev-renal-gate", "lev-fauc-mic"], "lev-tb-regimen");
        if (mode === "lev-renal-gate") return computeLevRenalGate(input as never);
        if (mode === "lev-fauc-mic") return computeLevFaucMic(input as never);
        return computeLevTbRegimen(input as never);
      }
      case "sokal-sneath-sim": return computeSokalSneath(input as never);
      case "phi-binary-corr": return computePhiBinary(input as never);
      case "cutntag-peak-qc": {
        const mode = modeOf(input, ["cnt-tag-mix", "cnt-frip-pct", "cnt-spike-scale"], "cnt-tag-mix");
        if (mode === "cnt-frip-pct") return computeCntFripPct(input as never);
        if (mode === "cnt-spike-scale") return computeCntSpikeScale(input as never);
        return computeCntTagMix(input as never);
      }
      case "pyz-tb-pk-dosing": {
        const mode = modeOf(input, ["pyz-weight-dose", "pyz-renal-gate", "pyz-alt-uric-gate"], "pyz-weight-dose");
        if (mode === "pyz-renal-gate") return computePyzRenalGate(input as never);
        if (mode === "pyz-alt-uric-gate") return computePyzAltUricGate(input as never);
        return computePyzWeightDose(input as never);
      }
      case "baroni-urbani-buser": return computeBubSim(input as never);
      case "hamann-sim-calc": return computeHamannSim(input as never);
      case "faire-seq-enrich-calc": {
        const mode = modeOf(input, ["faire-pc-mix", "faire-enrich-ratio", "faire-xlink-qc"], "faire-pc-mix");
        if (mode === "faire-enrich-ratio") return computeFaireEnrichRatio(input as never);
        if (mode === "faire-xlink-qc") return computeFaireXlinkQc(input as never);
        return computeFairePcMix(input as never);
      }
      case "rifabutin-tb-pk-dosing": {
        const mode = modeOf(input, ["rbt-cyp-dose", "rbt-cbc-gate", "rbt-peak-tdm"], "rbt-cyp-dose");
        if (mode === "rbt-cbc-gate") return computeRbtCbcGate(input as never);
        if (mode === "rbt-peak-tdm") return computeRbtPeakTdm(input as never);
        return computeRbtCypDose(input as never);
      }
      case "ochiai-binary-sim": return computeOchiaiBinary(input as never);
      case "jaccard-binary-dist": return computeJaccardBinary(input as never);
      case "dnase-hs-peak-qc": {
        const mode = modeOf(input, ["dhs-digest-mix", "dhs-spot-pct", "dhs-ladder-qc"], "dhs-digest-mix");
        if (mode === "dhs-spot-pct") return computeDhsSpotPct(input as never);
        if (mode === "dhs-ladder-qc") return computeDhsLadderQc(input as never);
        return computeDhsDigestMix(input as never);
      }
      case "rifapentine-tb-pk-dosing": {
        const mode = modeOf(input, ["rpn-regimen", "rpn-meal-check", "rpn-lft-gate"], "rpn-regimen");
        if (mode === "rpn-meal-check") return computeRpnMealCheck(input as never);
        if (mode === "rpn-lft-gate") return computeRpnLftGate(input as never);
        return computeRpnRegimen(input as never);
      }
      case "yule-y-colligation": return computeYuleY(input as never);
      case "sokal-sneath2-sim": return computeSokalSneath2(input as never);
      case "atac-mito-qc-calc": {
        const mode = modeOf(input, ["atm-tn5-mix", "atm-mito-pct", "atm-tss-qc"], "atm-tn5-mix");
        if (mode === "atm-mito-pct") return computeAtmMitoPct(input as never);
        if (mode === "atm-tss-qc") return computeAtmTssQc(input as never);
        return computeAtmTn5Mix(input as never);
      }
      case "ethambutol-tb-pk-dosing": {
        const mode = modeOf(input, ["emb-weight-dose", "emb-renal-gate", "emb-optic-gate"], "emb-weight-dose");
        if (mode === "emb-renal-gate") return computeEmbRenalGate(input as never);
        if (mode === "emb-optic-gate") return computeEmbOpticGate(input as never);
        return computeEmbWeightDose(input as never);
      }
      case "kulczynski-binary-sim": return computeKulczynskiBinary(input as never);
      case "braun-blanquet-sim": return computeBraunBlanquet(input as never);
      case "pro-seq-pause-qc": {
        const mode = modeOf(input, ["prp-runon-mix", "prp-pause-idx", "prp-spike-qc"], "prp-runon-mix");
        if (mode === "prp-pause-idx") return computePrpPauseIdx(input as never);
        if (mode === "prp-spike-qc") return computePrpSpikeQc(input as never);
        return computePrpRunonMix(input as never);
      }
      case "isoniazid-tb-pk-dosing": {
        const mode = modeOf(input, ["inh-weight-dose", "inh-peak-tdm", "inh-safety-gate"], "inh-weight-dose");
        if (mode === "inh-peak-tdm") return computeInhPeakTdm(input as never);
        if (mode === "inh-safety-gate") return computeInhSafetyGate(input as never);
        return computeInhWeightDose(input as never);
      }
      case "simpson-beta-div": return computeSimpsonBeta(input as never);
      case "anderberg-dissim": return computeAnderbergDissim(input as never);
      case "gro-seq-runon-qc": {
        const mode = modeOf(input, ["gro-runon-mix", "gro-brdu-qc", "gro-strand-qc"], "gro-runon-mix");
        if (mode === "gro-brdu-qc") return computeGroBrduQc(input as never);
        if (mode === "gro-strand-qc") return computeGroStrandQc(input as never);
        return computeGroRunonMix(input as never);
      }
      case "rifampin-tb-pk-dosing": {
        const mode = modeOf(input, ["rif-weight-dose", "rif-peak-tdm", "rif-ddi-gate"], "rif-weight-dose");
        if (mode === "rif-peak-tdm") return computeRifPeakTdm(input as never);
        if (mode === "rif-ddi-gate") return computeRifDdiGate(input as never);
        return computeRifWeightDose(input as never);
      }
      case "forbes-assoc-index": return computeForbesAssoc(input as never);
      case "sokal-sneath4-sim": return computeSokalSneath4(input as never);
      case "tt-seq-labeling-qc": {
        const mode = modeOf(input, ["tts-4su-mix", "tts-capture-qc", "tts-intron-qc"], "tts-4su-mix");
        if (mode === "tts-capture-qc") return computeTtsCaptureQc(input as never);
        if (mode === "tts-intron-qc") return computeTtsIntronQc(input as never);
        return computeTts4suMix(input as never);
      }
      case "streptomycin-tb-pk-dosing": {
        const mode = modeOf(input, ["stm-weight-dose", "stm-renal-gate", "stm-oto-gate"], "stm-weight-dose");
        if (mode === "stm-renal-gate") return computeStmRenalGate(input as never);
        if (mode === "stm-oto-gate") return computeStmOtoGate(input as never);
        return computeStmWeightDose(input as never);
      }
      case "michael-binary-sim": return computeMichaelBinary(input as never);
      case "cole-assoc-index": return computeColeAssoc(input as never);
      case "net-seq-pol2-qc": {
        const mode = modeOf(input, ["net-ip-mix", "net-linker-qc", "net-splice-qc"], "net-ip-mix");
        if (mode === "net-linker-qc") return computeNetLinkerQc(input as never);
        if (mode === "net-splice-qc") return computeNetSpliceQc(input as never);
        return computeNetIpMix(input as never);
      }
      case "amikacin-ntm-pk-dosing": {
        const mode = modeOf(input, ["amk-ntm-dose", "amk-tdm-gate", "amk-safety-gate"], "amk-ntm-dose");
        if (mode === "amk-tdm-gate") return computeAmkTdmGate(input as never);
        if (mode === "amk-safety-gate") return computeAmkSafetyGate(input as never);
        return computeAmkNtmDose(input as never);
      }
      case "sokal-sneath5-sim": return computeSokalSneath5(input as never);
      case "peirce-skill-index": return computePeirceSkill(input as never);
      case "slam-seq-conv-qc": {
        const mode = modeOf(input, ["slm-iaa-mix", "slm-tc-qc", "slm-bg-qc"], "slm-iaa-mix");
        if (mode === "slm-tc-qc") return computeSlmTcQc(input as never);
        if (mode === "slm-bg-qc") return computeSlmBgQc(input as never);
        return computeSlmIaaMix(input as never);
      }
      case "clarithromycin-ntm-pk-dosing": {
        const mode = modeOf(input, ["clr-ntm-dose", "clr-renal-gate", "clr-qtc-gate"], "clr-ntm-dose");
        if (mode === "clr-renal-gate") return computeClrRenalGate(input as never);
        if (mode === "clr-qtc-gate") return computeClrQtcGate(input as never);
        return computeClrNtmDose(input as never);
      }
      case "gilbert-skill-index": return computeGilbertSkill(input as never);
      case "heidke-skill-index": return computeHeidkeSkill(input as never);
      case "icshape-rna-qc": {
        const mode = modeOf(input, ["ics-nai-mix", "ics-click-qc", "ics-rtstop-qc"], "ics-nai-mix");
        if (mode === "ics-click-qc") return computeIcsClickQc(input as never);
        if (mode === "ics-rtstop-qc") return computeIcsRtStopQc(input as never);
        return computeIcsNaiMix(input as never);
      }
      case "azithromycin-ntm-pk-dosing": {
        const mode = modeOf(input, ["azm-ntm-dose", "azm-qtc-gate", "azm-oto-gi-gate"], "azm-ntm-dose");
        if (mode === "azm-qtc-gate") return computeAzmQtcGate(input as never);
        if (mode === "azm-oto-gi-gate") return computeAzmOtoGiGate(input as never);
        return computeAzmNtmDose(input as never);
      }
      case "doolittle-skill-index": return computeDoolittleSkill(input as never);
      case "sokal-sneath3-sim": return computeSokalSneath3(input as never);
      case "start-seq-tss-qc": {
        const mode = modeOf(input, ["sts-prep-mix", "sts-decap-qc", "sts-tss-qc"], "sts-prep-mix");
        if (mode === "sts-decap-qc") return computeStsDecapQc(input as never);
        if (mode === "sts-tss-qc") return computeStsTssQc(input as never);
        return computeStsPrepMix(input as never);
      }
      case "imipenem-ntm-pk-dosing": {
        const mode = modeOf(input, ["ipm-ntm-dose", "ipm-renal-gate", "ipm-cns-gate"], "ipm-ntm-dose");
        if (mode === "ipm-renal-gate") return computeIpmRenalGate(input as never);
        if (mode === "ipm-cns-gate") return computeIpmCnsGate(input as never);
        return computeIpmNtmDose(input as never);
      }
      case "pipette-accuracy-qc": {
        const mode = modeOf(input, ["pip-accuracy", "pip-correction"], "pip-accuracy");
        if (mode === "pip-correction") return computePipCorrection(input as never);
        return computePipAccuracy(input as never);
      }
      case "aliquot-freeze-thaw-planner": {
        const mode = modeOf(input, ["ali-plan", "ali-thaw-gate"], "ali-plan");
        if (mode === "ali-thaw-gate") return computeAliThawGate(input as never);
        return computeAliPlan(input as never);
      }
      case "conductivity-tds-water-qc": {
        const mode = modeOf(input, ["con-tds", "con-ultrapure-gate"], "con-tds");
        if (mode === "con-ultrapure-gate") return computeConUltrapureGate(input as never);
        return computeConTds(input as never);
      }
      case "balance-minimum-weight-qc": {
        const mode = modeOf(input, ["bal-min-weight", "bal-weighing-gate"], "bal-min-weight");
        if (mode === "bal-weighing-gate") return computeBalWeighingGate(input as never);
        return computeBalMinWeight(input as never);
      }
      case "auc-dose-clearance-check": {
        const mode = modeOf(input, ["auc-from-dose", "auc-clearance"], "auc-from-dose");
        if (mode === "auc-clearance") return computeAucClearance(input as never);
        return computeAucFromDose(input as never);
      }
      case "tablet-splitting-dose-check": {
        const mode = modeOf(input, ["tab-split-dose", "tab-supply"], "tab-split-dose");
        if (mode === "tab-supply") return computeTabSupply(input as never);
        return computeTabSplitDose(input as never);
      }
      case "dose-banding-check": {
        const mode = modeOf(input, ["ban-nearest", "ban-deviation-gate"], "ban-nearest");
        if (mode === "ban-deviation-gate") return computeBanDeviationGate(input as never);
        return computeBanNearest(input as never);
      }
      case "vial-wastage-check": {
        const mode = modeOf(input, ["via-vials", "via-waste-gate"], "via-vials");
        if (mode === "via-waste-gate") return computeViaWasteGate(input as never);
        return computeViaVials(input as never);
      }
      case "mean-arterial-pressure-check": {
        const mode = modeOf(input, ["map-calc", "map-shock-index"], "map-calc");
        if (mode === "map-shock-index") return computeMapShockIndex(input as never);
        return computeMapCalc(input as never);
      }
      case "urine-output-oliguria-check": {
        const mode = modeOf(input, ["uri-rate", "uri-target"], "uri-rate");
        if (mode === "uri-target") return computeUriTarget(input as never);
        return computeUriRate(input as never);
      }
      case "bmi-adult-class-check": {
        const mode = modeOf(input, ["bmi-calc", "bmi-healthy-range"], "bmi-calc");
        if (mode === "bmi-healthy-range") return computeBmiHealthyRange(input as never);
        return computeBmiCalc(input as never);
      }
      case "oxygenation-index-check": {
        const mode = modeOf(input, ["oxy-sf-ratio", "oxy-index"], "oxy-sf-ratio");
        if (mode === "oxy-index") return computeOxyIndex(input as never);
        return computeOxySfRatio(input as never);
      }
      case "diagnostic-likelihood-ratio-check": {
        const mode = modeOf(input, ["dlr-ratios", "dlr-posttest"], "dlr-ratios");
        if (mode === "dlr-posttest") return computeDlrPosttest(input as never);
        return computeDlrRatios(input as never);
      }
      case "coefficient-variation-check": {
        const mode = modeOf(input, ["cvv-cv", "cvv-sem"], "cvv-cv");
        if (mode === "cvv-sem") return computeCvvSem(input as never);
        return computeCvvCv(input as never);
      }
      case "percent-change-fold-check": {
        const mode = modeOf(input, ["pcf-change", "pcf-reverse"], "pcf-change");
        if (mode === "pcf-reverse") return computePcfReverse(input as never);
        return computePcfChange(input as never);
      }
      case "zscore-reference-check": {
        const mode = modeOf(input, ["zsc-z", "zsc-value"], "zsc-z");
        if (mode === "zsc-value") return computeZscValue(input as never);
        return computeZscZ(input as never);
      }
      case "agar-plate-colony-count-check": {
        const mode = modeOf(input, ["agc-cfu", "agc-colonies"], "agc-cfu");
        if (mode === "agc-colonies") return computeAgcColonies(input as never);
        return computeAgcCfu(input as never);
      }
      case "stock-solution-dilution-check": {
        const mode = modeOf(input, ["stk-volume", "stk-factor"], "stk-volume");
        if (mode === "stk-factor") return computeStkFactor(input as never);
        return computeStkVolume(input as never);
      }
      case "solute-molarity-mass-check": {
        const mode = modeOf(input, ["smm-mass", "smm-molarity"], "smm-mass");
        if (mode === "smm-molarity") return computeSmmMolarity(input as never);
        return computeSmmMass(input as never);
      }
      case "percent-solution-wv-check": {
        const mode = modeOf(input, ["psw-mgml", "psw-grams"], "psw-mgml");
        if (mode === "psw-grams") return computePswGrams(input as never);
        return computePswMgMl(input as never);
      }
      case "drop-factor-check": {
        const mode = modeOf(input, ["drp-drops", "drp-rate"], "drp-drops");
        if (mode === "drp-rate") return computeDrpRate(input as never);
        return computeDrpDrops(input as never);
      }
      case "half-life-decay-check": {
        const mode = modeOf(input, ["hld-remaining", "hld-time"], "hld-remaining");
        if (mode === "hld-time") return computeHldTime(input as never);
        return computeHldRemaining(input as never);
      }
      case "loading-dose-vd-check": {
        const mode = modeOf(input, ["ldv-dose", "ldv-target"], "ldv-dose");
        if (mode === "ldv-target") return computeLdvTarget(input as never);
        return computeLdvDose(input as never);
      }
      case "maintenance-dose-rate-check": {
        const mode = modeOf(input, ["mdr-rate", "mdr-target"], "mdr-rate");
        if (mode === "mdr-target") return computeMdrTarget(input as never);
        return computeMdrRate(input as never);
      }
      case "body-surface-area-check": {
        const mode = modeOf(input, ["bsa-mosteller", "bsa-dose"], "bsa-mosteller");
        if (mode === "bsa-dose") return computeBsaDose(input as never);
        return computeBsaMosteller(input as never);
      }
      case "ideal-body-weight-check": {
        const mode = modeOf(input, ["ibw-devine", "ibw-adjusted"], "ibw-devine");
        if (mode === "ibw-adjusted") return computeIbwAdjusted(input as never);
        return computeIbwDevine(input as never);
      }
      case "waist-height-ratio-check": {
        const mode = modeOf(input, ["wht-ratio", "wht-max"], "wht-ratio");
        if (mode === "wht-max") return computeWhtMax(input as never);
        return computeWhtRatio(input as never);
      }
      case "basal-metabolic-rate-check": {
        const mode = modeOf(input, ["bmr-mifflin", "bmr-tdee"], "bmr-mifflin");
        if (mode === "bmr-tdee") return computeBmrTdee(input as never);
        return computeBmrMifflin(input as never);
      }
      case "odds-ratio-2x2-check": {
        const mode = modeOf(input, ["orr-or", "orr-risk"], "orr-or");
        if (mode === "orr-risk") return computeOrrRisk(input as never);
        return computeOrrOr(input as never);
      }
      case "risk-difference-nnt-check": {
        const mode = modeOf(input, ["rdn-rd", "rdn-nnt"], "rdn-rd");
        if (mode === "rdn-nnt") return computeRdnNnt(input as never);
        return computeRdnRd(input as never);
      }
      case "pooled-variance-check": {
        const mode = modeOf(input, ["plv-pooled", "plv-d"], "plv-pooled");
        if (mode === "plv-d") return computePlvD(input as never);
        return computePlvPooled(input as never);
      }
      case "confidence-interval-mean-check": {
        const mode = modeOf(input, ["cim-ci", "cim-margin"], "cim-ci");
        if (mode === "cim-margin") return computeCimMargin(input as never);
        return computeCimCi(input as never);
      }
      case "centrifuge-rcf-rpm-check": {
        const mode = modeOf(input, ["crc-rcf", "crc-rpm"], "crc-rcf");
        if (mode === "crc-rpm") return computeCrcRpm(input as never);
        return computeCrcRcf(input as never);
      }
      case "beer-lambert-absorbance-check": {
        const mode = modeOf(input, ["bla-abs", "bla-conc"], "bla-abs");
        if (mode === "bla-conc") return computeBlaConc(input as never);
        return computeBlaAbs(input as never);
      }
      case "pcr-mastermix-volume-check": {
        const mode = modeOf(input, ["pmv-total", "pmv-reactions"], "pmv-total");
        if (mode === "pmv-reactions") return computePmvReactions(input as never);
        return computePmvTotal(input as never);
      }
      case "titration-molarity-check": {
        const mode = modeOf(input, ["tit-molarity", "tit-volume"], "tit-molarity");
        if (mode === "tit-volume") return computeTitVolume(input as never);
        return computeTitMolarity(input as never);
      }
      case "infusion-rate-mlhr-check": {
        const mode = modeOf(input, ["ifr-rate", "ifr-duration"], "ifr-rate");
        if (mode === "ifr-duration") return computeIfrDuration(input as never);
        return computeIfrRate(input as never);
      }
      case "dose-per-kg-check": {
        const mode = modeOf(input, ["dpk-total", "dpk-perkg"], "dpk-total");
        if (mode === "dpk-perkg") return computeDpkPerKg(input as never);
        return computeDpkTotal(input as never);
      }
      case "extraction-ratio-check": {
        const mode = modeOf(input, ["exr-ratio", "exr-outlet"], "exr-ratio");
        if (mode === "exr-outlet") return computeExrOutlet(input as never);
        return computeExrRatio(input as never);
      }
      case "therapeutic-index-check": {
        const mode = modeOf(input, ["thi-index", "thi-ed50"], "thi-index");
        if (mode === "thi-ed50") return computeThiEd50(input as never);
        return computeThiIndex(input as never);
      }
      case "corrected-calcium-check": {
        const mode = modeOf(input, ["cca-corrected", "cca-measured"], "cca-corrected");
        if (mode === "cca-measured") return computeCcaMeasured(input as never);
        return computeCcaCorrected(input as never);
      }
      case "corrected-sodium-glucose-check": {
        const mode = modeOf(input, ["csn-corrected", "csn-glucose"], "csn-corrected");
        if (mode === "csn-glucose") return computeCsnGlucose(input as never);
        return computeCsnCorrected(input as never);
      }
      case "cardiac-output-stroke-volume-check": {
        const mode = modeOf(input, ["cos-output", "cos-stroke"], "cos-output");
        if (mode === "cos-stroke") return computeCosStroke(input as never);
        return computeCosOutput(input as never);
      }
      case "target-heart-rate-check": {
        const mode = modeOf(input, ["thr-target", "thr-intensity"], "thr-target");
        if (mode === "thr-intensity") return computeThrIntensity(input as never);
        return computeThrTarget(input as never);
      }
      case "standard-error-mean-check": {
        const mode = modeOf(input, ["sem-sem", "sem-sd"], "sem-sem");
        if (mode === "sem-sd") return computeSemSd(input as never);
        return computeSemSem(input as never);
      }
      case "percent-error-check": {
        const mode = modeOf(input, ["per-error", "per-true"], "per-error");
        if (mode === "per-true") return computePerTrue(input as never);
        return computePerError(input as never);
      }
      case "weighted-mean-check": {
        const mode = modeOf(input, ["wme-mean", "wme-value2"], "wme-mean");
        if (mode === "wme-value2") return computeWmeValue2(input as never);
        return computeWmeMean(input as never);
      }
      case "linear-interpolation-check": {
        const mode = modeOf(input, ["lin-y", "lin-x"], "lin-y");
        if (mode === "lin-x") return computeLinX(input as never);
        return computeLinY(input as never);
      }
      case "cell-seeding-density-check": {
        const mode = modeOf(input, ["csd-cells", "csd-density"], "csd-cells");
        if (mode === "csd-density") return computeCsdDensity(input as never);
        return computeCsdCells(input as never);
      }
      case "dna-amount-pmol-check": {
        const mode = modeOf(input, ["dap-pmol", "dap-ng"], "dap-pmol");
        if (mode === "dap-ng") return computeDapNg(input as never);
        return computeDapPmol(input as never);
      }
      case "gel-agarose-mass-check": {
        const mode = modeOf(input, ["gam-mass", "gam-percent"], "gam-mass");
        if (mode === "gam-percent") return computeGamPercent(input as never);
        return computeGamMass(input as never);
      }
      case "antibiotic-stock-volume-check": {
        const mode = modeOf(input, ["asv-volume", "asv-conc"], "asv-volume");
        if (mode === "asv-conc") return computeAsvConc(input as never);
        return computeAsvVolume(input as never);
      }
      case "free-drug-concentration-check": {
        const mode = modeOf(input, ["fdc-free", "fdc-total"], "fdc-free");
        if (mode === "fdc-total") return computeFdcTotal(input as never);
        return computeFdcFree(input as never);
      }
      case "receptor-occupancy-check": {
        const mode = modeOf(input, ["rcp-occ", "rcp-ligand"], "rcp-occ");
        if (mode === "rcp-ligand") return computeRcpLigand(input as never);
        return computeRcpOcc(input as never);
      }
      case "steady-state-concentration-check": {
        const mode = modeOf(input, ["ssc-css", "ssc-rate"], "ssc-css");
        if (mode === "ssc-rate") return computeSscRate(input as never);
        return computeSscCss(input as never);
      }
      case "percent-inhibition-check": {
        const mode = modeOf(input, ["pih-percent", "pih-treated"], "pih-percent");
        if (mode === "pih-treated") return computePihTreated(input as never);
        return computePihPercent(input as never);
      }
      case "bun-creatinine-ratio-check": {
        const mode = modeOf(input, ["bcr-ratio", "bcr-bun"], "bcr-ratio");
        if (mode === "bcr-bun") return computeBcrBun(input as never);
        return computeBcrRatio(input as never);
      }
      case "urine-output-rate-check": {
        const mode = modeOf(input, ["uor-rate", "uor-volume"], "uor-rate");
        if (mode === "uor-volume") return computeUorVolume(input as never);
        return computeUorRate(input as never);
      }
      case "shock-index-check": {
        const mode = modeOf(input, ["shi-index", "shi-hr"], "shi-index");
        if (mode === "shi-hr") return computeShiHr(input as never);
        return computeShiIndex(input as never);
      }
      case "weight-change-percent-check": {
        const mode = modeOf(input, ["wcp-percent", "wcp-final"], "wcp-percent");
        if (mode === "wcp-final") return computeWcpFinal(input as never);
        return computeWcpPercent(input as never);
      }
      case "geometric-mean-check": {
        const mode = modeOf(input, ["gme-mean", "gme-value2"], "gme-mean");
        if (mode === "gme-value2") return computeGmeValue2(input as never);
        return computeGmeMean(input as never);
      }
      case "harmonic-mean-check": {
        const mode = modeOf(input, ["hme-mean", "hme-value2"], "hme-mean");
        if (mode === "hme-value2") return computeHmeValue2(input as never);
        return computeHmeMean(input as never);
      }
      case "root-mean-square-check": {
        const mode = modeOf(input, ["rms-value", "rms-value2"], "rms-value");
        if (mode === "rms-value2") return computeRmsValue2(input as never);
        return computeRmsValue(input as never);
      }
      case "coefficient-determination-check": {
        const mode = modeOf(input, ["cod-r2", "cod-r"], "cod-r2");
        if (mode === "cod-r") return computeCodR(input as never);
        return computeCodR2(input as never);
      }
      case "culture-media-volume-check": {
        const mode = modeOf(input, ["cmv-total", "cmv-per-well"], "cmv-total");
        if (mode === "cmv-per-well") return computeCmvPerWell(input as never);
        return computeCmvTotal(input as never);
      }
      case "glycerol-stock-percent-check": {
        const mode = modeOf(input, ["gsp-volume", "gsp-percent"], "gsp-volume");
        if (mode === "gsp-percent") return computeGspPercent(input as never);
        return computeGspVolume(input as never);
      }
      case "protein-loading-mass-check": {
        const mode = modeOf(input, ["plm-mass", "plm-volume"], "plm-mass");
        if (mode === "plm-volume") return computePlmVolume(input as never);
        return computePlmMass(input as never);
      }
      case "gel-loading-dye-volume-check": {
        const mode = modeOf(input, ["gld-dye", "gld-sample"], "gld-dye");
        if (mode === "gld-sample") return computeGldSample(input as never);
        return computeGldDye(input as never);
      }
      case "dose-interval-frequency-check": {
        const mode = modeOf(input, ["dif-per-day", "dif-interval"], "dif-per-day");
        if (mode === "dif-interval") return computeDifInterval(input as never);
        return computeDifPerDay(input as never);
      }
      case "tablet-total-dose-check": {
        const mode = modeOf(input, ["ttd-total", "ttd-strength"], "ttd-total");
        if (mode === "ttd-strength") return computeTtdStrength(input as never);
        return computeTtdTotal(input as never);
      }
      case "mgml-ugml-concentration-check": {
        const mode = modeOf(input, ["cuc-ug", "cuc-mg"], "cuc-ug");
        if (mode === "cuc-mg") return computeCucMgPerMl(input as never);
        return computeCucUgPerMl(input as never);
      }
      case "daily-dose-total-check": {
        const mode = modeOf(input, ["dda-total", "dda-per-dose"], "dda-total");
        if (mode === "dda-per-dose") return computeDdaPerDose(input as never);
        return computeDdaTotal(input as never);
      }
      case "fluid-balance-net-check": {
        const mode = modeOf(input, ["fbn-net", "fbn-intake"], "fbn-net");
        if (mode === "fbn-intake") return computeFbnIntake(input as never);
        return computeFbnNet(input as never);
      }
      case "respiratory-period-check": {
        const mode = modeOf(input, ["rpe-period", "rpe-rate"], "rpe-period");
        if (mode === "rpe-rate") return computeRpeRate(input as never);
        return computeRpePeriod(input as never);
      }
      case "temperature-fahrenheit-celsius-check": {
        const mode = modeOf(input, ["tfc-celsius", "tfc-fahrenheit"], "tfc-celsius");
        if (mode === "tfc-fahrenheit") return computeTfcFahrenheit(input as never);
        return computeTfcCelsius(input as never);
      }
      case "step-count-distance-check": {
        const mode = modeOf(input, ["scd-distance", "scd-stride"], "scd-distance");
        if (mode === "scd-stride") return computeScdStride(input as never);
        return computeScdDistance(input as never);
      }
      case "midrange-check": {
        const mode = modeOf(input, ["mid-value", "mid-maximum"], "mid-value");
        if (mode === "mid-maximum") return computeMidMaximum(input as never);
        return computeMidValue(input as never);
      }
      case "range-width-check": {
        const mode = modeOf(input, ["rgw-width", "rgw-maximum"], "rgw-width");
        if (mode === "rgw-maximum") return computeRgwMaximum(input as never);
        return computeRgwWidth(input as never);
      }
      case "odds-from-probability-check": {
        const mode = modeOf(input, ["ofp-odds", "ofp-probability"], "ofp-odds");
        if (mode === "ofp-probability") return computeOfpProbability(input as never);
        return computeOfpOdds(input as never);
      }
      case "interquartile-range-check": {
        const mode = modeOf(input, ["iqr-value", "iqr-q3"], "iqr-value");
        if (mode === "iqr-q3") return computeIqrQ3(input as never);
        return computeIqrValue(input as never);
      }
      case "cell-suspension-volume-check": {
        const mode = modeOf(input, ["csus-volume", "csus-concentration"], "csus-volume");
        if (mode === "csus-concentration") return computeCsusConcentration(input as never);
        return computeCsusVolume(input as never);
      }
      case "sample-dilution-factor-check": {
        const mode = modeOf(input, ["sdf-factor", "sdf-initial"], "sdf-factor");
        if (mode === "sdf-initial") return computeSdfInitial(input as never);
        return computeSdfFactor(input as never);
      }
      case "gel-well-volume-check": {
        const mode = modeOf(input, ["gwv-total", "gwv-per-well"], "gwv-total");
        if (mode === "gwv-per-well") return computeGwvPerWell(input as never);
        return computeGwvTotal(input as never);
      }
      case "rna-yield-per-million-cells-check": {
        const mode = modeOf(input, ["ryp-yield", "ryp-total"], "ryp-yield");
        if (mode === "ryp-total") return computeRypTotal(input as never);
        return computeRypYield(input as never);
      }
      case "infusion-total-volume-check": {
        const mode = modeOf(input, ["itv-total", "itv-rate"], "itv-total");
        if (mode === "itv-rate") return computeItvRate(input as never);
        return computeItvTotal(input as never);
      }
      case "surface-area-dose-total-check": {
        const mode = modeOf(input, ["sadt-total", "sadt-per-m2"], "sadt-total");
        if (mode === "sadt-per-m2") return computeSadtPerM2(input as never);
        return computeSadtTotal(input as never);
      }
      case "auc-trapezoid-segment-check": {
        const mode = modeOf(input, ["ats-segment", "ats-average"], "ats-segment");
        if (mode === "ats-average") return computeAtsAverage(input as never);
        return computeAtsSegment(input as never);
      }
      case "percent-remaining-check": {
        const mode = modeOf(input, ["prc-percent", "prc-remaining"], "prc-percent");
        if (mode === "prc-remaining") return computePrcRemaining(input as never);
        return computePrcPercent(input as never);
      }
      case "heart-rate-period-check": {
        const mode = modeOf(input, ["hrp-period", "hrp-rate"], "hrp-period");
        if (mode === "hrp-rate") return computeHrpRate(input as never);
        return computeHrpPeriod(input as never);
      }
      case "protein-calorie-grams-check": {
        const mode = modeOf(input, ["pcg-grams", "pcg-percent"], "pcg-grams");
        if (mode === "pcg-percent") return computePcgPercent(input as never);
        return computePcgGrams(input as never);
      }
      case "sleep-cycle-duration-check": {
        const mode = modeOf(input, ["scy-duration", "scy-cycle"], "scy-duration");
        if (mode === "scy-cycle") return computeScyCycle(input as never);
        return computeScyDuration(input as never);
      }
      case "hydration-rate-check": {
        const mode = modeOf(input, ["hyd-rate", "hyd-total"], "hyd-rate");
        if (mode === "hyd-total") return computeHydTotal(input as never);
        return computeHydRate(input as never);
      }
      case "sd-variance-check": {
        const mode = modeOf(input, ["sdv-variance", "sdv-sd"], "sdv-variance");
        if (mode === "sdv-sd") return computeSdvSd(input as never);
        return computeSdvVariance(input as never);
      }
      case "proportion-percent-check": {
        const mode = modeOf(input, ["ppc-percent", "ppc-total"], "ppc-percent");
        if (mode === "ppc-total") return computePpcTotal(input as never);
        return computePpcPercent(input as never);
      }
      case "sum-of-squares-mean-check": {
        const mode = modeOf(input, ["ssm-mean", "ssm-ss"], "ssm-mean");
        if (mode === "ssm-ss") return computeSsmSs(input as never);
        return computeSsmMean(input as never);
      }
      case "expected-count-proportion-check": {
        const mode = modeOf(input, ["ecp-expected", "ecp-proportion"], "ecp-expected");
        if (mode === "ecp-proportion") return computeEcpProportion(input as never);
        return computeEcpExpected(input as never);
      }
      case "incubation-total-duration-check": {
        const mode = modeOf(input, ["itd-total", "itd-per-cycle"], "itd-total");
        if (mode === "itd-per-cycle") return computeItdPerCycle(input as never);
        return computeItdTotal(input as never);
      }
      case "cell-viability-percent-check": {
        const mode = modeOf(input, ["cvp-percent", "cvp-total"], "cvp-percent");
        if (mode === "cvp-total") return computeCvpTotal(input as never);
        return computeCvpPercent(input as never);
      }
      case "dna-concentration-a260-check": {
        const mode = modeOf(input, ["dca-concentration", "dca-absorbance"], "dca-concentration");
        if (mode === "dca-absorbance") return computeDcaAbsorbance(input as never);
        return computeDcaConcentration(input as never);
      }
      case "gel-run-distance-check": {
        const mode = modeOf(input, ["grd-distance", "grd-rate"], "grd-distance");
        if (mode === "grd-rate") return computeGrdRate(input as never);
        return computeGrdDistance(input as never);
      }
      case "volume-distribution-check": {
        const mode = modeOf(input, ["vod-volume", "vod-concentration"], "vod-volume");
        if (mode === "vod-concentration") return computeVodConcentration(input as never);
        return computeVodVolume(input as never);
      }
      case "elimination-rate-constant-check": {
        const mode = modeOf(input, ["erk-rate", "erk-half-life"], "erk-rate");
        if (mode === "erk-half-life") return computeErkHalfLife(input as never);
        return computeErkRate(input as never);
      }
      case "bioavailability-percent-check": {
        const mode = modeOf(input, ["bav-percent", "bav-oral-auc"], "bav-percent");
        if (mode === "bav-oral-auc") return computeBavOralAuc(input as never);
        return computeBavPercent(input as never);
      }
      case "peak-trough-ratio-check": {
        const mode = modeOf(input, ["ptr-ratio", "ptr-trough"], "ptr-ratio");
        if (mode === "ptr-trough") return computePtrTrough(input as never);
        return computePtrRatio(input as never);
      }
      case "pulse-pressure-check": {
        const mode = modeOf(input, ["ppr-pulse", "ppr-systolic"], "ppr-pulse");
        if (mode === "ppr-systolic") return computePprSystolic(input as never);
        return computePprPulse(input as never);
      }
      case "minute-ventilation-check": {
        const mode = modeOf(input, ["mvn-ventilation", "mvn-tidal"], "mvn-ventilation");
        if (mode === "mvn-tidal") return computeMvnTidal(input as never);
        return computeMvnVentilation(input as never);
      }
      case "water-intake-per-kg-check": {
        const mode = modeOf(input, ["wip-per-kg", "wip-total"], "wip-per-kg");
        if (mode === "wip-total") return computeWipTotal(input as never);
        return computeWipPerKg(input as never);
      }
      case "sleep-efficiency-percent-check": {
        const mode = modeOf(input, ["sep-percent", "sep-in-bed"], "sep-percent");
        if (mode === "sep-in-bed") return computeSepInBed(input as never);
        return computeSepPercent(input as never);
      }
      case "f-ratio-variances-check": {
        const mode = modeOf(input, ["frv-ratio", "frv-variance"], "frv-ratio");
        if (mode === "frv-variance") return computeFrvVariance(input as never);
        return computeFrvRatio(input as never);
      }
      case "degrees-freedom-two-sample-check": {
        const mode = modeOf(input, ["dft-degrees", "dft-second-sample"], "dft-degrees");
        if (mode === "dft-second-sample") return computeDftSecond(input as never);
        return computeDftDegrees(input as never);
      }
      case "sample-total-groups-check": {
        const mode = modeOf(input, ["stg-total", "stg-per-group"], "stg-total");
        if (mode === "stg-per-group") return computeStgPerGroup(input as never);
        return computeStgTotal(input as never);
      }
      case "variance-mean-ratio-check": {
        const mode = modeOf(input, ["vmr-ratio", "vmr-variance"], "vmr-ratio");
        if (mode === "vmr-variance") return computeVmrVariance(input as never);
        return computeVmrRatio(input as never);
      }
      case "aliquot-count-check": {
        const mode = modeOf(input, ["alq-count", "alq-total"], "alq-count");
        if (mode === "alq-total") return computeAlqTotal(input as never);
        return computeAlqCount(input as never);
      }
      case "gel-buffer-volume-check": {
        const mode = modeOf(input, ["gbv-total", "gbv-gels"], "gbv-total");
        if (mode === "gbv-gels") return computeGbvGels(input as never);
        return computeGbvTotal(input as never);
      }
      case "protein-yield-per-litre-check": {
        const mode = modeOf(input, ["pyl-per-litre", "pyl-total"], "pyl-per-litre");
        if (mode === "pyl-total") return computePylTotal(input as never);
        return computePylPerLitre(input as never);
      }
      case "plasmid-mass-per-reaction-check": {
        const mode = modeOf(input, ["pma-per-reaction", "pma-total"], "pma-per-reaction");
        if (mode === "pma-total") return computePmaTotal(input as never);
        return computePmaPerReaction(input as never);
      }
      case "half-life-count-check": {
        const mode = modeOf(input, ["hlc-count", "hlc-elapsed"], "hlc-count");
        if (mode === "hlc-elapsed") return computeHlcElapsed(input as never);
        return computeHlcCount(input as never);
      }
      case "drug-amount-per-vial-check": {
        const mode = modeOf(input, ["dav-amount", "dav-concentration"], "dav-amount");
        if (mode === "dav-concentration") return computeDavConcentration(input as never);
        return computeDavAmount(input as never);
      }
      case "cumulative-dose-check": {
        const mode = modeOf(input, ["cdo-cumulative", "cdo-cycles"], "cdo-cumulative");
        if (mode === "cdo-cycles") return computeCdoCycles(input as never);
        return computeCdoCumulative(input as never);
      }
      case "weight-based-infusion-rate-check": {
        const mode = modeOf(input, ["wbi-rate", "wbi-dose-rate"], "wbi-rate");
        if (mode === "wbi-dose-rate") return computeWbiDoseRate(input as never);
        return computeWbiRate(input as never);
      }
      case "ankle-brachial-index-check": {
        const mode = modeOf(input, ["abi-index", "abi-ankle"], "abi-index");
        if (mode === "abi-ankle") return computeAbiAnkle(input as never);
        return computeAbiIndex(input as never);
      }
      case "waist-hip-ratio-check": {
        const mode = modeOf(input, ["whr-ratio", "whr-waist"], "whr-ratio");
        if (mode === "whr-waist") return computeWhrWaist(input as never);
        return computeWhrRatio(input as never);
      }
      case "heart-rate-reserve-check": {
        const mode = modeOf(input, ["hrr-reserve", "hrr-maximum"], "hrr-reserve");
        if (mode === "hrr-maximum") return computeHrrMaximum(input as never);
        return computeHrrReserve(input as never);
      }
      case "ejection-fraction-percent-check": {
        const mode = modeOf(input, ["efp-percent", "efp-stroke"], "efp-percent");
        if (mode === "efp-stroke") return computeEfpStroke(input as never);
        return computeEfpPercent(input as never);
      }
      case "margin-of-error-check": {
        const mode = modeOf(input, ["moe-margin", "moe-standard-error"], "moe-margin");
        if (mode === "moe-standard-error") return computeMoeStandardError(input as never);
        return computeMoeMargin(input as never);
      }
      case "variance-of-mean-check": {
        const mode = modeOf(input, ["vom-variance-mean", "vom-variance"], "vom-variance-mean");
        if (mode === "vom-variance") return computeVomVariance(input as never);
        return computeVomVarianceMean(input as never);
      }
      case "percentile-rank-percent-check": {
        const mode = modeOf(input, ["prk-percent", "prk-count-below"], "prk-percent");
        if (mode === "prk-count-below") return computePrkCountBelow(input as never);
        return computePrkPercent(input as never);
      }
      case "t-statistic-mean-difference-check": {
        const mode = modeOf(input, ["tsm-statistic", "tsm-difference"], "tsm-statistic");
        if (mode === "tsm-difference") return computeTsmDifference(input as never);
        return computeTsmStatistic(input as never);
      }
      case "culture-flask-count-check": {
        const mode = modeOf(input, ["cfc-count", "cfc-total"], "cfc-count");
        if (mode === "cfc-total") return computeCfcTotal(input as never);
        return computeCfcCount(input as never);
      }
      case "dna-mass-per-lane-check": {
        const mode = modeOf(input, ["dml-mass", "dml-concentration"], "dml-mass");
        if (mode === "dml-concentration") return computeDmlConcentration(input as never);
        return computeDmlMass(input as never);
      }
      case "enzyme-units-per-reaction-check": {
        const mode = modeOf(input, ["eur-units", "eur-activity"], "eur-units");
        if (mode === "eur-activity") return computeEurActivity(input as never);
        return computeEurUnits(input as never);
      }
      case "antibody-mass-per-sample-check": {
        const mode = modeOf(input, ["ams-mass", "ams-volume"], "ams-mass");
        if (mode === "ams-volume") return computeAmsVolume(input as never);
        return computeAmsMass(input as never);
      }
      case "exposure-per-dose-check": {
        const mode = modeOf(input, ["epd-exposure", "epd-auc"], "epd-exposure");
        if (mode === "epd-auc") return computeEpdAuc(input as never);
        return computeEpdExposure(input as never);
      }
      case "medication-course-days-check": {
        const mode = modeOf(input, ["mcd-days", "mcd-tablets"], "mcd-days");
        if (mode === "mcd-tablets") return computeMcdTablets(input as never);
        return computeMcdDays(input as never);
      }
      case "infusion-bag-count-check": {
        const mode = modeOf(input, ["ibc-count", "ibc-total"], "ibc-count");
        if (mode === "ibc-total") return computeIbcTotal(input as never);
        return computeIbcCount(input as never);
      }
      case "clearance-per-kg-check": {
        const mode = modeOf(input, ["cpk-per-kg", "cpk-total"], "cpk-per-kg");
        if (mode === "cpk-total") return computeCpkTotal(input as never);
        return computeCpkPerKg(input as never);
      }
      case "body-fat-mass-check": {
        const mode = modeOf(input, ["bfm-mass", "bfm-percent"], "bfm-mass");
        if (mode === "bfm-percent") return computeBfmPercent(input as never);
        return computeBfmMass(input as never);
      }
      case "calorie-deficit-total-check": {
        const mode = modeOf(input, ["cdt-total", "cdt-days"], "cdt-total");
        if (mode === "cdt-days") return computeCdtDays(input as never);
        return computeCdtTotal(input as never);
      }
      case "exercise-session-total-duration-check": {
        const mode = modeOf(input, ["est-total", "est-sessions"], "est-total");
        if (mode === "est-sessions") return computeEstSessions(input as never);
        return computeEstTotal(input as never);
      }
      case "protein-intake-per-kg-check": {
        const mode = modeOf(input, ["pik-per-kg", "pik-total"], "pik-per-kg");
        if (mode === "pik-total") return computePikTotal(input as never);
        return computePikPerKg(input as never);
      }
      case "mean-from-total-check": {
        const mode = modeOf(input, ["mft-mean", "mft-total"], "mft-mean");
        if (mode === "mft-total") return computeMftTotal(input as never);
        return computeMftMean(input as never);
      }
      case "confidence-interval-width-check": {
        const mode = modeOf(input, ["ciw-width", "ciw-upper"], "ciw-width");
        if (mode === "ciw-upper") return computeCiwUpper(input as never);
        return computeCiwWidth(input as never);
      }
      case "residual-value-check": {
        const mode = modeOf(input, ["rvc-residual", "rvc-observed"], "rvc-residual");
        if (mode === "rvc-observed") return computeRvcObserved(input as never);
        return computeRvcResidual(input as never);
      }
      case "slope-rise-run-check": {
        const mode = modeOf(input, ["srr-slope", "srr-rise"], "srr-slope");
        if (mode === "srr-rise") return computeSrrRise(input as never);
        return computeSrrSlope(input as never);
      }
      case "primer-mass-per-reaction-check": {
        const mode = modeOf(input, ["pmr-mass", "pmr-concentration"], "pmr-mass");
        if (mode === "pmr-concentration") return computePmrConcentration(input as never);
        return computePmrMass(input as never);
      }
      case "centrifuge-tube-count-check": {
        const mode = modeOf(input, ["ctc-count", "ctc-total"], "ctc-count");
        if (mode === "ctc-total") return computeCtcTotal(input as never);
        return computeCtcCount(input as never);
      }
      case "sequencing-total-bases-check": {
        const mode = modeOf(input, ["stb-total", "stb-count"], "stb-total");
        if (mode === "stb-count") return computeStbCount(input as never);
        return computeStbTotal(input as never);
      }
      case "buffer-salt-mass-check": {
        const mode = modeOf(input, ["bsm-mass", "bsm-volume"], "bsm-mass");
        if (mode === "bsm-volume") return computeBsmVolume(input as never);
        return computeBsmMass(input as never);
      }
      case "infusion-duration-check": {
        const mode = modeOf(input, ["idu-duration", "idu-total"], "idu-duration");
        if (mode === "idu-total") return computeIduTotal(input as never);
        return computeIduDuration(input as never);
      }
      case "tablet-total-strength-check": {
        const mode = modeOf(input, ["tts-total", "tts-count"], "tts-total");
        if (mode === "tts-count") return computeTtsCount(input as never);
        return computeTtsTotal(input as never);
      }
      case "dose-interval-count-check": {
        const mode = modeOf(input, ["dic-count", "dic-course"], "dic-count");
        if (mode === "dic-course") return computeDicCourse(input as never);
        return computeDicCount(input as never);
      }
      case "bioavailability-absorbed-dose-check": {
        const mode = modeOf(input, ["bav-absorbed", "bav-percent"], "bav-absorbed");
        if (mode === "bav-percent") return computeBioPercent(input as never);
        return computeBioAbsorbed(input as never);
      }
      case "lean-mass-from-fat-check": {
        const mode = modeOf(input, ["lmf-lean", "lmf-fat"], "lmf-lean");
        if (mode === "lmf-fat") return computeLmfFat(input as never);
        return computeLmfLean(input as never);
      }
      case "step-total-distance-check": {
        const mode = modeOf(input, ["stp-distance", "stp-count"], "stp-distance");
        if (mode === "stp-count") return computeStpCount(input as never);
        return computeStpDistance(input as never);
      }
      case "sleep-total-minutes-check": {
        const mode = modeOf(input, ["stm-total", "stm-nights"], "stm-total");
        if (mode === "stm-nights") return computeStmNights(input as never);
        return computeStmTotal(input as never);
      }
      case "fluid-intake-per-kg-check": {
        const mode = modeOf(input, ["fip-per-kg", "fip-total"], "fip-per-kg");
        if (mode === "fip-total") return computeFipTotal(input as never);
        return computeFipPerKg(input as never);
      }
      case "variance-from-standard-deviation-check": {
        const mode = modeOf(input, ["vsd-variance", "vsd-sd"], "vsd-variance");
        if (mode === "vsd-sd") return computeVsdSd(input as never);
        return computeVsdVariance(input as never);
      }
      case "range-from-extremes-check": {
        const mode = modeOf(input, ["rfe-range", "rfe-maximum"], "rfe-range");
        if (mode === "rfe-maximum") return computeRfeMaximum(input as never);
        return computeRfeRange(input as never);
      }
      case "standard-error-from-sd-check": {
        const mode = modeOf(input, ["ses-se", "ses-sd"], "ses-se");
        if (mode === "ses-sd") return computeSesSd(input as never);
        return computeSesSe(input as never);
      }
      case "z-score-value-check": {
        const mode = modeOf(input, ["zsv-z", "zsv-value"], "zsv-z");
        if (mode === "zsv-value") return computeZsvValue(input as never);
        return computeZsvZ(input as never);
      }
      case "faith-binary-sim": return computeFaithBinary(input as never);
      case "dennis-assoc-index": return computeDennisAssoc(input as never);
      case "dms-mapseq-qc": {
        const mode = modeOf(input, ["dms-probe-mix", "dms-ac-qc", "dms-gu-qc"], "dms-probe-mix");
        if (mode === "dms-ac-qc") return computeDmsAcQc(input as never);
        if (mode === "dms-gu-qc") return computeDmsGuQc(input as never);
        return computeDmsProbeMix(input as never);
      }
      case "cefoxitin-ntm-pk-dosing": {
        const mode = modeOf(input, ["cfx-ntm-dose", "cfx-renal-gate", "cfx-safety-gate"], "cfx-ntm-dose");
        if (mode === "cfx-renal-gate") return computeCfxRenalGate(input as never);
        if (mode === "cfx-safety-gate") return computeCfxSafetyGate(input as never);
        return computeCfxNtmDose(input as never);
      }
      case "fossum-assoc-index": return computeFossumAssoc(input as never);
      case "digby-tet-assoc": return computeDigbyTet(input as never);
      case "paris-duplex-qc": {
        const mode = modeOf(input, ["par-amt-mix", "par-gel-qc", "par-chim-qc"], "par-amt-mix");
        if (mode === "par-gel-qc") return computeParGelQc(input as never);
        if (mode === "par-chim-qc") return computeParChimQc(input as never);
        return computeParAmtMix(input as never);
      }
      case "ceftaroline-pk-dosing": {
        const mode = modeOf(input, ["cpt-ind-dose", "cpt-renal-gate", "cpt-safety-gate"], "cpt-ind-dose");
        if (mode === "cpt-renal-gate") return computeCptRenalGate(input as never);
        if (mode === "cpt-safety-gate") return computeCptSafetyGate(input as never);
        return computeCptIndDose(input as never);
      }
      case "eyraud-assoc-index": return computeEyraudAssoc(input as never);
      case "tetrachoric-approx-binary": return computeTetrachoricApprox(input as never);
      case "kethoxal-rna-qc": {
        const mode = modeOf(input, ["ket-probe-mix", "ket-click-qc", "ket-ssg-qc"], "ket-probe-mix");
        if (mode === "ket-click-qc") return computeKetClickQc(input as never);
        if (mode === "ket-ssg-qc") return computeKetSsgQc(input as never);
        return computeKetProbeMix(input as never);
      }
      case "pentamidine-pk-dosing": {
        const mode = modeOf(input, ["ptm-iv-dose", "ptm-renal-gate", "ptm-safety-gate"], "ptm-iv-dose");
        if (mode === "ptm-renal-gate") return computePtmRenalGate(input as never);
        if (mode === "ptm-safety-gate") return computePtmSafetyGate(input as never);
        return computePtmIvDose(input as never);
      }
      case "hamming-binary-dist": return computeHammingBinary(input as never);
      case "holley-guilford-g": return computeHolleyGuilford(input as never);
      case "hiclip-rna-qc": {
        const mode = modeOf(input, ["hic-lig-mix", "hic-hyb-qc", "hic-uv-qc"], "hic-lig-mix");
        if (mode === "hic-hyb-qc") return computeHicHybQc(input as never);
        if (mode === "hic-uv-qc") return computeHicUvQc(input as never);
        return computeHicLigMix(input as never);
      }
      case "atovaquone-pk-dosing": {
        const mode = modeOf(input, ["atq-ind-dose", "atq-meal-gate", "atq-ddi-gate"], "atq-ind-dose");
        if (mode === "atq-meal-gate") return computeAtqMealGate(input as never);
        if (mode === "atq-ddi-gate") return computeAtqDdiGate(input as never);
        return computeAtqIndDose(input as never);
      }
      case "scott-pi-binary": return computeScottPi(input as never);
      case "bennett-s-agreement": return computeBennettS(input as never);
      case "bless-dsb-qc": {
        const mode = modeOf(input, ["bls-blunt-mix", "bls-cap-qc", "bls-snr-qc"], "bls-blunt-mix");
        if (mode === "bls-cap-qc") return computeBlsCapQc(input as never);
        if (mode === "bls-snr-qc") return computeBlsSnrQc(input as never);
        return computeBlsBluntMix(input as never);
      }
      case "pyrimethamine-pk-dosing": {
        const mode = modeOf(input, ["pyr-weight-dose", "pyr-leuco-check", "pyr-cbc-gate"], "pyr-weight-dose");
        if (mode === "pyr-leuco-check") return computePyrLeucoCheck(input as never);
        if (mode === "pyr-cbc-gate") return computePyrCbcGate(input as never);
        return computePyrWeightDose(input as never);
      }
      case "stiles-assoc-index": return computeStilesAssoc(input as never);
      case "tarwid-binary-assoc": return computeTarwidAssoc(input as never);
      case "guide-seq-offtarget-qc": {
        const mode = modeOf(input, ["gds-odn-mix", "gds-ontarget-qc", "gds-spec-qc"], "gds-odn-mix");
        if (mode === "gds-ontarget-qc") return computeGdsOntargetQc(input as never);
        if (mode === "gds-spec-qc") return computeGdsSpecQc(input as never);
        return computeGdsOdnMix(input as never);
      }
      case "dapsone-pk-dosing": {
        const mode = modeOf(input, ["dap-ind-dose", "dap-g6pd-gate", "dap-methb-gate"], "dap-ind-dose");
        if (mode === "dap-g6pd-gate") return computeDapG6pdGate(input as never);
        if (mode === "dap-methb-gate") return computeDapMethbGate(input as never);
        return computeDapIndDose(input as never);
      }
      case "mcconnaughey-sim": return computeMcConnaughey(input as never);
      case "austin-colwell-sim": return computeAustinColwell(input as never);
      case "digenome-seq-qc": {
        const mode = modeOf(input, ["dig-cleave-mix", "dig-depth-qc", "dig-score-qc"], "dig-cleave-mix");
        if (mode === "dig-depth-qc") return computeDigDepthQc(input as never);
        if (mode === "dig-score-qc") return computeDigScoreQc(input as never);
        return computeDigCleaveMix(input as never);
      }
      case "primaquine-pk-dosing": {
        const mode = modeOf(input, ["prq-ind-dose", "prq-g6pd-gate", "prq-methb-gate"], "prq-ind-dose");
        if (mode === "prq-g6pd-gate") return computePrqG6pdGate(input as never);
        if (mode === "prq-methb-gate") return computePrqMethbGate(input as never);
        return computePrqIndDose(input as never);
      }
      case "sorgenfrei-binary-sim": return computeSorgenfrei(input as never);
      case "bangdiwala-b-agreement": return computeBangdiwalaB(input as never);
      case "circle-seq-qc": {
        const mode = modeOf(input, ["cir-lig-mix", "cir-exo-qc", "cir-enrich-qc"], "cir-lig-mix");
        if (mode === "cir-exo-qc") return computeCirExoQc(input as never);
        if (mode === "cir-enrich-qc") return computeCirEnrichQc(input as never);
        return computeCirLigMix(input as never);
      }
      case "artesunate-pk-dosing": {
        const mode = modeOf(input, ["art-wt-dose", "art-para-qc", "art-padh-gate"], "art-wt-dose");
        if (mode === "art-para-qc") return computeArtParaQc(input as never);
        if (mode === "art-padh-gate") return computeArtPadhGate(input as never);
        return computeArtWtDose(input as never);
      }
      case "loevinger-h-assoc": return computeLoevingerH(input as never);
      case "fager-mcgowan-sim": return computeFagerMcGowan(input as never);
      case "discover-seq-qc": {
        const mode = modeOf(input, ["dis-chip-mix", "dis-enrich-qc", "dis-blender-qc"], "dis-chip-mix");
        if (mode === "dis-enrich-qc") return computeDisEnrichQc(input as never);
        if (mode === "dis-blender-qc") return computeDisBlenderQc(input as never);
        return computeDisChipMix(input as never);
      }
      case "mefloquine-pk-dosing": {
        const mode = modeOf(input, ["mef-ind-dose", "mef-neuro-gate", "mef-qtc-gate"], "mef-ind-dose");
        if (mode === "mef-neuro-gate") return computeMefNeuroGate(input as never);
        if (mode === "mef-qtc-gate") return computeMefQtcGate(input as never);
        return computeMefIndDose(input as never);
      }
      case "tversky-binary-sim": return computeTverskySim(input as never);
      case "kuder-richardson-kr20": return computeKuderRichardson20(input as never);
      case "site-seq-offtarget-qc": {
        const mode = modeOf(input, ["sit-rnp-mix", "sit-enrich-qc", "sit-repro-qc"], "sit-rnp-mix");
        if (mode === "sit-enrich-qc") return computeSitEnrichQc(input as never);
        if (mode === "sit-repro-qc") return computeSitReproQc(input as never);
        return computeSitRnpMix(input as never);
      }
      case "praziquantel-pk-dosing": {
        const mode = modeOf(input, ["pzq-wt-dose", "pzq-ddi-gate", "pzq-safety-gate"], "pzq-wt-dose");
        if (mode === "pzq-ddi-gate") return computePzqDdiGate(input as never);
        if (mode === "pzq-safety-gate") return computePzqSafetyGate(input as never);
        return computePzqWtDose(input as never);
      }
      case "rogot-goldberg-agreement": return computeRogotGoldberg(input as never);
      case "kuder-richardson-kr21": return computeKuderRichardson21(input as never);
      case "sbliss-dsb-qc": {
        const mode = modeOf(input, ["sbl-link-mix", "sbl-ivt-qc", "sbl-umi-qc"], "sbl-link-mix");
        if (mode === "sbl-ivt-qc") return computeSblIvtQc(input as never);
        if (mode === "sbl-umi-qc") return computeSblUmiQc(input as never);
        return computeSblLinkMix(input as never);
      }
      case "albendazole-pk-dosing": {
        const mode = modeOf(input, ["alb-wt-dose", "alb-meal-qc", "alb-lab-gate"], "alb-wt-dose");
        if (mode === "alb-meal-qc") return computeAlbMealQc(input as never);
        if (mode === "alb-lab-gate") return computeAlbLabGate(input as never);
        return computeAlbWtDose(input as never);
      }
      case "gower-legendre-sim": return computeGowerLegendre(input as never);
      case "cicchetti-feinstein-ppos": return computeCicchettiFeinstein(input as never);
      case "htgts-transloc-qc": {
        const mode = modeOf(input, ["htg-lam-mix", "htg-junc-qc", "htg-comp-qc"], "htg-lam-mix");
        if (mode === "htg-junc-qc") return computeHtgJuncQc(input as never);
        if (mode === "htg-comp-qc") return computeHtgCompQc(input as never);
        return computeHtgLamMix(input as never);
      }
      case "ivermectin-pk-dosing": {
        const mode = modeOf(input, ["ivm-wt-dose", "ivm-loa-gate", "ivm-wt-gate"], "ivm-wt-dose");
        if (mode === "ivm-loa-gate") return computeIvmLoaGate(input as never);
        if (mode === "ivm-wt-gate") return computeIvmWtGate(input as never);
        return computeIvmWtDose(input as never);
      }
      case "pearson-heron-cos": return computePearsonHeronCos(input as never);
      case "joreskog-rho-rel": return computeJoreskogRho(input as never);
      case "dsbcapture-seq-qc": {
        const mode = modeOf(input, ["dsc-tail-mix", "dsc-cap-qc", "dsc-prec-qc"], "dsc-tail-mix");
        if (mode === "dsc-cap-qc") return computeDscCapQc(input as never);
        if (mode === "dsc-prec-qc") return computeDscPrecQc(input as never);
        return computeDscTailMix(input as never);
      }
      case "nitazoxanide-pk-dosing": {
        const mode = modeOf(input, ["ntz-age-dose", "ntz-food-qc", "ntz-ddi-gate"], "ntz-age-dose");
        if (mode === "ntz-food-qc") return computeNtzFoodQc(input as never);
        if (mode === "ntz-ddi-gate") return computeNtzDdiGate(input as never);
        return computeNtzAgeDose(input as never);
      }
      case "flanagan-rulon-rel": return computeFlanaganRulon(input as never);
      case "kristof-three-part-rel": return computeKristofThreePart(input as never);
      case "break-seq-dsb-qc": {
        const mode = modeOf(input, ["brk-plug-mix", "brk-din-qc", "brk-ovlp-qc"], "brk-plug-mix");
        if (mode === "brk-din-qc") return computeBrkDinQc(input as never);
        if (mode === "brk-ovlp-qc") return computeBrkOvlpQc(input as never);
        return computeBrkPlugMix(input as never);
      }
      case "miltefosine-pk-dosing": {
        const mode = modeOf(input, ["mlt-wt-dose", "mlt-preg-gate", "mlt-organ-gate"], "mlt-wt-dose");
        if (mode === "mlt-preg-gate") return computeMltPregGate(input as never);
        if (mode === "mlt-organ-gate") return computeMltOrganGate(input as never);
        return computeMltWtDose(input as never);
      }
      case "livingston-k2-rel": return computeLivingstonK2(input as never);
      case "holsti-coder-agree": return computeHolstiAgree(input as never);
      case "gotis-offtarget-qc": {
        const mode = modeOf(input, ["got-inj-mix", "got-facs-qc", "got-snv-qc"], "got-inj-mix");
        if (mode === "got-facs-qc") return computeGotFacsQc(input as never);
        if (mode === "got-snv-qc") return computeGotSnvQc(input as never);
        return computeGotInjMix(input as never);
      }
      case "benznidazole-pk-dosing": {
        const mode = modeOf(input, ["bnz-wt-dose", "bnz-tox-gate", "bnz-etoh-gate"], "bnz-wt-dose");
        if (mode === "bnz-tox-gate") return computeBnzToxGate(input as never);
        if (mode === "bnz-etoh-gate") return computeBnzEtohGate(input as never);
        return computeBnzWtDose(input as never);
      }
      case "raju-beta-rel": return computeRajuBeta(input as never);
      case "perreault-leigh-ir": return computePerreaultLeigh(input as never);
      case "uditas-edit-qc": {
        const mode = modeOf(input, ["udi-tn5-mix", "udi-sv-qc", "udi-umi-qc"], "udi-tn5-mix");
        if (mode === "udi-sv-qc") return computeUdiSvQc(input as never);
        if (mode === "udi-umi-qc") return computeUdiUmiQc(input as never);
        return computeUdiTn5Mix(input as never);
      }
      case "nifurtimox-pk-dosing": {
        const mode = modeOf(input, ["nfx-wt-dose", "nfx-neuro-gate", "nfx-contra-gate"], "nfx-wt-dose");
        if (mode === "nfx-neuro-gate") return computeNfxNeuroGate(input as never);
        if (mode === "nfx-contra-gate") return computeNfxContraGate(input as never);
        return computeNfxWtDose(input as never);
      }
      case "mosier-composite-rel": return computeMosierComposite(input as never);
      case "swaminathan-hambleton-k": return computeSwaminathanK(input as never);
      case "cast-seq-offtarget-qc": {
        const mode = modeOf(input, ["cst-lmpcr-mix", "cst-hot-qc", "cst-sens-qc"], "cst-lmpcr-mix");
        if (mode === "cst-hot-qc") return computeCstHotQc(input as never);
        if (mode === "cst-sens-qc") return computeCstSensQc(input as never);
        return computeCstLmpcrMix(input as never);
      }
      case "triclabendazole-pk-dosing": {
        const mode = modeOf(input, ["tcb-wt-dose", "tcb-qtc-gate", "tcb-biliary-gate"], "tcb-wt-dose");
        if (mode === "tcb-qtc-gate") return computeTcbQtcGate(input as never);
        if (mode === "tcb-biliary-gate") return computeTcbBiliaryGate(input as never);
        return computeTcbWtDose(input as never);
      }
      case "angoff-split-rel": return computeAngoffSplit(input as never);
      case "gilmer-feldt-rel": return computeGilmerFeldt(input as never);
      case "pem-seq-dsb-qc": {
        const mode = modeOf(input, ["pem-ext-mix", "pem-ratio-qc", "pem-rmb-qc"], "pem-ext-mix");
        if (mode === "pem-ratio-qc") return computePemRatioQc(input as never);
        if (mode === "pem-rmb-qc") return computePemRmbQc(input as never);
        return computePemExtMix(input as never);
      }
      case "paromomycin-pk-dosing": {
        const mode = modeOf(input, ["prm-wt-dose", "prm-ulcer-gate", "prm-renal-gate"], "prm-wt-dose");
        if (mode === "prm-ulcer-gate") return computePrmUlcerGate(input as never);
        if (mode === "prm-renal-gate") return computePrmRenalGate(input as never);
        return computePrmWtDose(input as never);
      }
      case "james-demaree-rwg": return computeJamesDemareeRwg(input as never);
      case "brown-hauenstein-awg": return computeBrownHauensteinAwg(input as never);
      case "idlv-capture-qc": {
        const mode = modeOf(input, ["idlv-transduction", "idlv-clis-qc", "idlv-lampcr-qc"], "idlv-transduction");
        if (mode === "idlv-clis-qc") return computeIdlvClisQc(input as never);
        if (mode === "idlv-lampcr-qc") return computeIdlvLampcrQc(input as never);
        return computeIdlvTransduction(input as never);
      }
      case "suramin-pk-dosing": {
        const mode = modeOf(input, ["sur-stage1-dose", "sur-renal-gate", "sur-oncho-gate"], "sur-stage1-dose");
        if (mode === "sur-renal-gate") return computeSurRenalGate(input as never);
        if (mode === "sur-oncho-gate") return computeSurOnchoGate(input as never);
        return computeSurStage1Dose(input as never);
      }
      case "kelley-true-score": return computeKelleyTrueScore(input as never);
      case "lord-binomial-sem": return computeLordBinomialSem(input as never);
      case "tag-seq-offtarget-qc": {
        const mode = modeOf(input, ["tag-nucleofection", "tag-spec-qc", "tag-strand-qc"], "tag-nucleofection");
        if (mode === "tag-spec-qc") return computeTagSpecQc(input as never);
        if (mode === "tag-strand-qc") return computeTagStrandQc(input as never);
        return computeTagNucleofection(input as never);
      }
      case "tinidazole-pk-dosing": {
        const mode = modeOf(input, ["tnz-indication-dose", "tnz-alcohol-gate", "tnz-organ-gate"], "tnz-indication-dose");
        if (mode === "tnz-alcohol-gate") return computeTnzAlcoholGate(input as never);
        if (mode === "tnz-organ-gate") return computeTnzOrganGate(input as never);
        return computeTnzIndicationDose(input as never);
      }
      case "conger-multi-kappa": return computeCongerMultiKappa(input as never);
      case "subkoviak-single-admin": return computeSubkoviakSingleAdmin(input as never);
      case "change-seq-offtarget-qc": {
        const mode = modeOf(input, ["chg-circle-mix", "chg-cleavage-qc", "chg-junction-qc"], "chg-circle-mix");
        if (mode === "chg-cleavage-qc") return computeChgCleavageQc(input as never);
        if (mode === "chg-junction-qc") return computeChgJunctionQc(input as never);
        return computeChgCircleMix(input as never);
      }
      case "mebendazole-pk-dosing": {
        const mode = modeOf(input, ["mbz-indication-dose", "mbz-food-ddi-gate", "mbz-heme-hep-gate"], "mbz-indication-dose");
        if (mode === "mbz-food-ddi-gate") return computeMbzFoodDdiGate(input as never);
        if (mode === "mbz-heme-hep-gate") return computeMbzHemeHepGate(input as never);
        return computeMbzIndicationDose(input as never);
      }
      case "lindell-rwg-star": return computeLindellRwgStar(input as never);
      case "finn-r-agreement": return computeFinnRAgreement(input as never);
      case "one-seq-offtarget-qc": {
        const mode = modeOf(input, ["one-cleavage-mix", "one-score-qc", "one-library-qc"], "one-cleavage-mix");
        if (mode === "one-score-qc") return computeOneScoreQc(input as never);
        if (mode === "one-library-qc") return computeOneLibraryQc(input as never);
        return computeOneCleavageMix(input as never);
      }
      case "secnidazole-pk-dosing": {
        const mode = modeOf(input, ["sec-single-dose", "sec-window-gate", "sec-safety-gate"], "sec-single-dose");
        if (mode === "sec-window-gate") return computeSecWindowGate(input as never);
        if (mode === "sec-safety-gate") return computeSecSafetyDdiGate(input as never);
        return computeSecSingleDose(input as never);
      }
      case "cohen-q-corr-diff": return computeCohenQCorrDiff(input as never);
      case "meng-dep-corr": return computeMengDepCorr(input as never);
      case "ttiss-offtarget-qc": {
        const mode = modeOf(input, ["ttiss-pool-mix", "ttiss-guide-spec", "ttiss-balance-qc"], "ttiss-pool-mix");
        if (mode === "ttiss-guide-spec") return computeTtissGuideSpec(input as never);
        if (mode === "ttiss-balance-qc") return computeTtissBalanceQc(input as never);
        return computeTtissPoolMix(input as never);
      }
      case "pyrantel-pk-dosing": {
        const mode = modeOf(input, ["pyr-base-dose", "pyr-antag-gate", "pyr-household-gate"], "pyr-base-dose");
        if (mode === "pyr-antag-gate") return computePyrAntagGate(input as never);
        if (mode === "pyr-household-gate") return computePyrHouseholdGate(input as never);
        return computePyrBaseDose(input as never);
      }
      case "zou-corr-diff-ci": return computeZouCorrDiffCi(input as never);
      case "brennan-phi-dependability": return computeBrennanPhiDependability(input as never);
      case "rhampseq-edit-qc": {
        const mode = modeOf(input, ["rhamp-pcr-mix", "rhamp-edit-qc", "rhamp-uniformity-qc"], "rhamp-pcr-mix");
        if (mode === "rhamp-edit-qc") return computeRhampEditQc(input as never);
        if (mode === "rhamp-uniformity-qc") return computeRhampUniformityQc(input as never);
        return computeRhampPcrMix(input as never);
      }
      case "eflornithine-pk-dosing": {
        const mode = modeOf(input, ["efl-hat-dose", "efl-renal-gate", "efl-heme-neuro-gate"], "efl-hat-dose");
        if (mode === "efl-renal-gate") return computeEflRenalGate(input as never);
        if (mode === "efl-heme-neuro-gate") return computeEflHemeNeuroGate(input as never);
        return computeEflHatDose(input as never);
      }
      case "tschuprow-t-contingency": return computeTschuprowT(input as never);
      case "orwin-failsafe-n": return computeOrwinFailsafeN(input as never);
      case "end-seq-dsb-qc": {
        const mode = modeOf(input, ["end-plug-mix", "end-resection-qc", "end-strand-qc"], "end-plug-mix");
        if (mode === "end-resection-qc") return computeEndResectionQc(input as never);
        if (mode === "end-strand-qc") return computeEndStrandQc(input as never);
        return computeEndPlugMix(input as never);
      }
      case "fexinidazole-pk-dosing": {
        const mode = modeOf(input, ["fex-tier-dose", "fex-meal-gate", "fex-qtc-csf-gate"], "fex-tier-dose");
        if (mode === "fex-meal-gate") return computeFexMealVomitGate(input as never);
        if (mode === "fex-qtc-csf-gate") return computeFexQtcCsfGate(input as never);
        return computeFexTierDose(input as never);
      }
      case "freeman-theta-ordinal": return computeFreemanTheta(input as never);
      case "rosenthal-besd-effect": return computeRosenthalBesd(input as never);
      case "t7e1-mismatch-qc": {
        const mode = modeOf(input, ["t7e1-indel-calc", "t7e1-digest-mix", "t7e1-wt-qc"], "t7e1-indel-calc");
        if (mode === "t7e1-digest-mix") return computeT7e1DigestMix(input as never);
        if (mode === "t7e1-wt-qc") return computeT7e1WtQc(input as never);
        return computeT7e1IndelCalc(input as never);
      }
      case "diethylcarbamazine-pk-dosing": {
        const mode = modeOf(input, ["dec-filaria-dose", "dec-loaloa-gate", "dec-oncho-urine-gate"], "dec-filaria-dose");
        if (mode === "dec-loaloa-gate") return computeDecLoaloaGate(input as never);
        if (mode === "dec-oncho-urine-gate") return computeDecOnchoUrineGate(input as never);
        return computeDecFilariaDose(input as never);
      }
      case "cohen-w-chi-effect": return computeCohenWChiEffect(input as never);
      case "herfindahl-hhi-conc": return computeHerfindahlHhi(input as never);
      case "cut-tag-chromatin-qc": {
        const mode = modeOf(input, ["ct-mix", "ct-frip-qc", "ct-spike-qc"], "ct-mix");
        if (mode === "ct-frip-qc") return computeCutTagFripQc(input as never);
        if (mode === "ct-spike-qc") return computeCutTagSpikeQc(input as never);
        return computeCutTagMix(input as never);
      }
      case "niclosamide-pk-dosing": {
        const mode = modeOf(input, ["nic-cestode-dose", "nic-cyst-gate", "nic-counsel-gate"], "nic-cestode-dose");
        if (mode === "nic-cyst-gate") return computeNicCysticercosisGate(input as never);
        if (mode === "nic-counsel-gate") return computeNicCounselGate(input as never);
        return computeNicCestodeDose(input as never);
      }
      case "theil-u-uncertainty": return computeTheilU(input as never);
      case "cohen-f-anova-effect": {
        const mode = modeOf(input, ["from-eta2", "from-f-stat"], "from-eta2");
        return computeCohenFAnova({ ...(input as never as Record<string, unknown>), mode } as never);
      }
      case "cut-run-chromatin-qc": {
        const mode = modeOf(input, ["cr-digest-mix", "cr-frag-qc", "cr-spike-qc"], "cr-digest-mix");
        if (mode === "cr-frag-qc") return computeCutRunFragQc(input as never);
        if (mode === "cr-spike-qc") return computeCutRunSpikeQc(input as never);
        return computeCutRunDigestMix(input as never);
      }
      case "artemether-lumefantrine-pk-dosing": {
        const mode = modeOf(input, ["al-weight-band", "al-food-gate", "al-qtc-ddi-gate"], "al-weight-band");
        if (mode === "al-food-gate") return computeAlFoodVomitGate(input as never);
        if (mode === "al-qtc-ddi-gate") return computeAlQtcDdiGate(input as never);
        return computeAlWeightBand(input as never);
      }
      case "goodman-kruskal-tau-nom": return computeGoodmanKruskalTau(input as never);
      case "rosemberg-failsafe-n": return computeRosenbergFailsafeN(input as never);
      case "micro-c-chromatin-qc": {
        const mode = modeOf(input, ["mc-crosslink-mix", "mc-contact-qc", "mc-dinuc-qc"], "mc-crosslink-mix");
        if (mode === "mc-contact-qc") return computeMicroCContactQc(input as never);
        if (mode === "mc-dinuc-qc") return computeMicroCDinucQc(input as never);
        return computeMicroCMix(input as never);
      }
      case "stibogluconate-pk-dosing": {
        const mode = modeOf(input, ["ssg-sbv-dose", "ssg-ecg-gate", "ssg-pancreas-gate"], "ssg-sbv-dose");
        if (mode === "ssg-ecg-gate") return computeSsgEcgGate(input as never);
        if (mode === "ssg-pancreas-gate") return computeSsgPancreasGate(input as never);
        return computeSsgSbvDose(input as never);
      }
      case "minkowski-lp-dist": return computeMinkowskiLp(input as never);
      case "cohen-f2-local-reg": return computeCohenF2LocalReg(input as never);
      case "hi-chip-loop-qc": {
        const mode = modeOf(input, ["hc-ligation-mix", "hc-enrich-qc", "hc-artifact-qc"], "hc-ligation-mix");
        if (mode === "hc-enrich-qc") return computeHiChipEnrichQc(input as never);
        if (mode === "hc-artifact-qc") return computeHiChipArtifactQc(input as never);
        return computeHiChipMix(input as never);
      }
      case "melarsoprol-pk-dosing": {
        const mode = modeOf(input, ["mel-10d-dose", "mel-steroid-plan", "mel-enceph-gate"], "mel-10d-dose");
        if (mode === "mel-steroid-plan") return computeMelSteroidPlan(input as never);
        if (mode === "mel-enceph-gate") return computeMelEncephGate(input as never);
        return computeMel10dDose(input as never);
      }
      case "tucker-congruence-phi": return computeTuckerCongruence(input as never);
      case "fowlkes-mallows-index": return computeFowlkesMallows(input as never);
      case "chia-pet-loop-qc": {
        const mode = modeOf(input, ["cp-ligation-mix", "cp-pet-qc", "cp-anchor-qc"], "cp-ligation-mix");
        if (mode === "cp-pet-qc") return computeChiaPetPetQc(input as never);
        if (mode === "cp-anchor-qc") return computeChiaPetAnchorQc(input as never);
        return computeChiaPetMix(input as never);
      }
      case "meglumine-antimoniate-pk": {
        const mode = modeOf(input, ["ma-sbv-dose", "ma-qtc-gate", "ma-organ-gate"], "ma-sbv-dose");
        if (mode === "ma-qtc-gate") return computeMaQtcGate(input as never);
        if (mode === "ma-organ-gate") return computeMaOrganGate(input as never);
        return computeMaSbvDose(input as never);
      }
      case "calinski-harabasz-idx": return computeCalinskiHarabasz(input as never);
      case "v-measure-cluster": return computeVMeasure(input as never);
      case "plac-seq-loop-qc": {
        const mode = modeOf(input, ["ps-ligation-mix", "ps-cis-qc", "ps-dup-qc"], "ps-ligation-mix");
        if (mode === "ps-cis-qc") return computePlacCisQc(input as never);
        if (mode === "ps-dup-qc") return computePlacDupQc(input as never);
        return computePlacMix(input as never);
      }
      case "chloroquine-pk-dosing": {
        const mode = modeOf(input, ["cq-malaria-dose", "cq-prophylaxis", "cq-safety-gate"], "cq-malaria-dose");
        if (mode === "cq-prophylaxis") return computeCqProphylaxis(input as never);
        if (mode === "cq-safety-gate") return computeCqSafetyGate(input as never);
        return computeCqMalariaDose(input as never);
      }
      case "davies-bouldin-index": return computeDaviesBouldin(input as never);
      case "f-beta-precision-recall": return computeFBetaScore(input as never);
      case "capture-c-target-qc": {
        const mode = modeOf(input, ["cc-oligo-mix", "cc-ontarget-qc", "cc-dup-qc"], "cc-oligo-mix");
        if (mode === "cc-ontarget-qc") return computeCaptureCOnTarget(input as never);
        if (mode === "cc-dup-qc") return computeCaptureCDupQc(input as never);
        return computeCaptureCOligoMix(input as never);
      }
      case "tafenoquine-pk-dosing": {
        const mode = modeOf(input, ["tq-radical-cure", "tq-prophylaxis", "tq-g6pd-gate"], "tq-radical-cure");
        if (mode === "tq-prophylaxis") return computeTqProphylaxis(input as never);
        if (mode === "tq-g6pd-gate") return computeTqG6pdGate(input as never);
        return computeTqRadicalCure(input as never);
      }
      case "silhouette-cluster-score": return computeSilhouetteCluster(input as never);
      case "cophenetic-corr-tree": return computeCopheneticCorr(input as never);
      case "three-c-qpcr-loop-qc": {
        const mode = modeOf(input, ["3c-digest-qc", "3c-bac-norm", "3c-loop-fold"], "3c-digest-qc");
        if (mode === "3c-bac-norm") return computeThreeCBacNorm(input as never);
        if (mode === "3c-loop-fold") return computeThreeCLoopFold(input as never);
        return computeThreeCDigestQc(input as never);
      }
      case "quinine-pk-dosing": {
        const mode = modeOf(input, ["qn-iv-severe", "qn-oral-uncomp", "qn-safety-gate"], "qn-iv-severe");
        if (mode === "qn-oral-uncomp") return computeQnOralUncomp(input as never);
        if (mode === "qn-safety-gate") return computeQnSafetyGate(input as never);
        return computeQnIvSevere(input as never);
      }
      case "dunn-cluster-index": return computeDunnCluster(input as never);
      case "clark-evans-nn-index": return computeClarkEvans(input as never);
      case "gam-3d-cryosection-qc": {
        const mode = modeOf(input, ["gam-np-plan", "gam-window-qc", "gam-ld-qc"], "gam-np-plan");
        if (mode === "gam-window-qc") return computeGamWindowQc(input as never);
        if (mode === "gam-ld-qc") return computeGamLdQc(input as never);
        return computeGamNpPlan(input as never);
      }
      case "amodiaquine-pk-dosing": {
        const mode = modeOf(input, ["aq-who-band", "aq-tablet-supply", "aq-safety-gate"], "aq-who-band");
        if (mode === "aq-tablet-supply") return computeAqSupply(input as never);
        if (mode === "aq-safety-gate") return computeAqSafetyGate(input as never);
        return computeAqWhoBand(input as never);
      }
      default: return { error: `Workbench tool "${toolId}" has no MCP adapter yet.` };
    }
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
