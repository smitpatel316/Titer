import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const node = process.execPath;
const legs = new Map([
  ["types", [npm, "run", "check"]],
  ["checks", [node, "--import", "tsx", "tests/checks.ts"]],
  ["cloud", [node, "--import", "tsx", "tests/cloud.ts"]],
  ["prism", [node, "--import", "tsx", "tests/prism.ts"]],
  ["prism-regen", [node, "--import", "tsx", "tests/prism-regen.ts"]],
  ["prism-write", [node, "--import", "tsx", "tests/prism-write.ts"]],
  ["pzfx-write", [node, "--import", "tsx", "tests/pzfx-write.ts"]],
  ["reference", [node, "--import", "tsx", "tests/reference.ts"]],
  ["parity", [node, "--import", "tsx", "tests/parity.ts"]],
  ["packages", [node, "--import", "tsx", "tests/packages.ts"]],
  ["mcp-coverage", [node, "--import", "tsx", "tests/mcp-coverage-180.ts"]],
  ["sample-size", [node, "--import", "tsx", "tests/sample-size-power.ts"]],
  ["sweep-128-lib-import", [node, "--import", "tsx", "tests/sweep-128-lib-import.ts"]],
  ["sweep129-graphs-export", [node, "--import", "tsx", "tests/sweep129-graphs-export.ts"]],
  ["sweep129-store-ui", [node, "--import", "tsx", "tests/sweep129-store-ui.ts"]],
  ["sweep-129-lib-flow", [node, "--import", "tsx", "tests/sweep-129-lib-flow.ts"]],
  ["a11y-docs-truth", [node, "--import", "tsx", "tests/a11y-docs-truth.ts"]],
  ["seq758-mcp-stale", [node, "--import", "tsx", "tests/seq758-mcp-stale.ts"]],
  ["workflows", [npm, "run", "test:workflows"]],
  ["equiv", [npm, "run", "test:equiv"]],
  ["converter", [npm, "run", "test:converter"]],
  ["updates", [npm, "run", "test:updates"]],
  ["parity2", [npm, "run", "test:parity2"]],
  ["stress", [npm, "run", "test:stress"]],
  ["plane", [npm, "run", "test:plane"]],
  ["plane2", [npm, "run", "test:plane2"]],
  ["plane3", [npm, "run", "test:plane3"]],
  ["plane4", [npm, "run", "test:plane4"]],
  ["plane5", [npm, "run", "test:plane5"]],
  ["plane6", [npm, "run", "test:plane6"]],
  ["parity-mediums", [npm, "run", "test:parity-mediums"]],
  ["sweep127", [npm, "run", "test:sweep127"]],
  ["plane7", [npm, "run", "test:plane7"]],
  ["plane8", [npm, "run", "test:plane8"]],
  ["plane9", [npm, "run", "test:plane9"]],
  ["plane10", [npm, "run", "test:plane10"]],
  ["plane11", [npm, "run", "test:plane11"]],
  ["plane12", [npm, "run", "test:plane12"]],
  ["plane13", [npm, "run", "test:plane13"]],
  ["plane14", [npm, "run", "test:plane14"]],
  ["plane15", [npm, "run", "test:plane15"]],
  ["plane19", [npm, "run", "test:plane19"]],
  ["sweep131", [npm, "run", "test:sweep131"]],
  ["sweep132", [npm, "run", "test:sweep132"]],
  ["sweep133", [npm, "run", "test:sweep133"]],
  ["sweep134", [npm, "run", "test:sweep134"]],
  ["sweep135", [npm, "run", "test:sweep135"]],
  ["sweep136", [npm, "run", "test:sweep136"]],
  ["sweep137", [npm, "run", "test:sweep137"]],
  ["sweep138", [npm, "run", "test:sweep138"]],
  ["sweep139", [npm, "run", "test:sweep139"]],
  ["sweep140", [npm, "run", "test:sweep140"]],
  ["sweep142", [npm, "run", "test:sweep142"]],
  ["sweep144", [npm, "run", "test:sweep144"]],
  ["sweep146", [npm, "run", "test:sweep146"]],
  ["sweep147", [npm, "run", "test:sweep147"]],
  ["sweep152", [npm, "run", "test:sweep152"]],
  ["sweep167", [npm, "run", "test:sweep167"]],
  ["plane16", [npm, "run", "test:plane16"]],
  ["plane16b", [npm, "run", "test:plane16b"]],
  ["plane17", [npm, "run", "test:plane17"]],
  ["plane18", [npm, "run", "test:plane18"]],
  ["plane20", [npm, "run", "test:plane20"]],
  ["plane21", [npm, "run", "test:plane21"]],
  ["plane22", [npm, "run", "test:plane22"]],
  ["plane23", [npm, "run", "test:plane23"]],
  ["plane24", [npm, "run", "test:plane24"]],
  ["plane25", [npm, "run", "test:plane25"]],
  ["plane26", [npm, "run", "test:plane26"]],
  ["plane27", [npm, "run", "test:plane27"]],
  ["plane28", [npm, "run", "test:plane28"]],
  ["plane29", [npm, "run", "test:plane29"]],
  ["plane30", [npm, "run", "test:plane30"]],
  ["plane31", [npm, "run", "test:plane31"]],
  ["fcs-open", [npm, "run", "test:fcs-open"]],
  ["meta-nca-wiring", [npm, "run", "test:meta-nca-wiring"]],
  ["batch7-wiring", [npm, "run", "test:batch7-wiring"]],
  ["bioequivalence", [npm, "run", "test:bioequivalence"]],
  ["elisa-curve", [npm, "run", "test:elisa-curve"]],
  ["diagnostic-accuracy", [npm, "run", "test:diagnostic-accuracy"]],
  ["multiple-testing", [npm, "run", "test:multiple-testing"]],
  ["serial-dilution", [npm, "run", "test:serial-dilution"]],
  ["sweep175", [npm, "run", "test:sweep175"]],
  ["noninferiority-tost", [npm, "run", "test:noninferiority-tost"]],
  ["passing-bablok", [npm, "run", "test:passing-bablok"]],
  ["roc-cutoff", [npm, "run", "test:roc-cutoff"]],
  ["buffer-calculator", [npm, "run", "test:buffer-calculator"]],
  ["protein-assay", [npm, "run", "test:protein-assay"]],
  ["power-suite", [npm, "run", "test:power-suite"]],
  ["manuscript-stats", [npm, "run", "test:manuscript-stats"]],
  ["oligo-pcr", [npm, "run", "test:oligo-pcr"]],
  ["lab-workbench", [npm, "run", "test:lab-workbench"]],
  ["sweep180", [npm, "run", "test:sweep180"]],
  ["sweep181", [npm, "run", "test:sweep181"]],
  ["app-state-dialogs", [npm, "run", "test:app-state-dialogs"]],
  ["ordinal-logistic-suite", [npm, "run", "test:ordinal-logistic-suite"]],
  ["beta-regression-suite", [npm, "run", "test:beta-regression-suite"]],
  ["qnmr-purity-calc", [npm, "run", "test:qnmr-purity-calc"]],
  ["cd-ellipticity-calc", [npm, "run", "test:cd-ellipticity-calc"]],
  ["kalman-filter-smoother", [npm, "run", "test:kalman-filter-smoother"]],
  ["markov-chain-suite", [npm, "run", "test:markov-chain-suite"]],
  ["hts-zprime-ssmd", [npm, "run", "test:hts-zprime-ssmd"]],
  ["protein-purification-table", [npm, "run", "test:protein-purification-table"]],
  ["firth-logistic-suite", [npm, "run", "test:firth-logistic-suite"]],
  ["moran-spatial-autocorr", [npm, "run", "test:moran-spatial-autocorr"]],
  ["gibson-assembly-calc", [npm, "run", "test:gibson-assembly-calc"]],
  ["itc-thermodynamics-calc", [npm, "run", "test:itc-thermodynamics-calc"]],
  ["sweep182", [npm, "run", "test:sweep182"]],
  ["sweep183", [npm, "run", "test:sweep183"]],
  ["mantel-matrix-test", [npm, "run", "test:mantel-matrix-test"]],
  ["empirical-bayes-shrinkage", [npm, "run", "test:empirical-bayes-shrinkage"]],
  ["transfection-ddct-calc", [npm, "run", "test:transfection-ddct-calc"]],
  ["buffer-ionic-strength-calc", [npm, "run", "test:buffer-ionic-strength-calc"]],
  ["weighted-kappa-gwet", [npm, "run", "test:weighted-kappa-gwet"]],
  ["cusum-ewma-spc", [npm, "run", "test:cusum-ewma-spc"]],
  ["hurdle-poisson", [npm, "run", "test:hurdle-poisson"]],
  ["deming-passing-bablok", [npm, "run", "test:deming-passing-bablok"]],
  ["flow-staining-spillover-calc", [npm, "run", "test:flow-staining-spillover-calc"]],
  ["western-densitometry-calc", [npm, "run", "test:western-densitometry-calc"]],
  ["primer-tm-gc-calc", [npm, "run", "test:primer-tm-gc-calc"]],
  ["michaelis-menten-ki-calc", [npm, "run", "test:michaelis-menten-ki-calc"]],
  ["bland-altman-proportional", [npm, "run", "test:bland-altman-proportional"]],
  ["youden-threshold-sweep", [npm, "run", "test:youden-threshold-sweep"]],
  ["zero-inflated-nb", [npm, "run", "test:zero-inflated-nb"]],
  ["ridge-trace-vif", [npm, "run", "test:ridge-trace-vif"]],
  ["elisa-4pl-backcalc-calc", [npm, "run", "test:elisa-4pl-backcalc-calc"]],
  ["viability-ic50-calc", [npm, "run", "test:viability-ic50-calc"]],
  ["plasmid-copy-ligation-calc", [npm, "run", "test:plasmid-copy-ligation-calc"]],
  ["qpcr-efficiency-calc", [npm, "run", "test:qpcr-efficiency-calc"]],
  ["multinomial-logit-suite", [npm, "run", "test:multinomial-logit-suite"]],
  ["bivariate-copula-kendall", [npm, "run", "test:bivariate-copula-kendall"]],
  ["maldi-ms-adduct-calc", [npm, "run", "test:maldi-ms-adduct-calc"]],
  ["freeze-thaw-osmotic-calc", [npm, "run", "test:freeze-thaw-osmotic-calc"]],
  ["hidden-markov-viterbi", [npm, "run", "test:hidden-markov-viterbi"]],
  ["stratified-logrank-suite", [npm, "run", "test:stratified-logrank-suite"]],
  ["enzyme-turnover-kcat-calc", [npm, "run", "test:enzyme-turnover-kcat-calc"]],
  ["spectro-beer-mix-calc", [npm, "run", "test:spectro-beer-mix-calc"]],
  ["log-logistic-aft", [npm, "run", "test:log-logistic-aft"]],
  ["competing-risks-cif", [npm, "run", "test:competing-risks-cif"]],
  ["sec-mw-calibration-calc", [npm, "run", "test:sec-mw-calibration-calc"]],
  ["membrane-dialysis-calc", [npm, "run", "test:membrane-dialysis-calc"]],
  ["bliss-loewe-synergy", [npm, "run", "test:bliss-loewe-synergy"]],
  ["poisson-changepoint-pelt", [npm, "run", "test:poisson-changepoint-pelt"]],
  ["nanoparticle-encapsulation-calc", [npm, "run", "test:nanoparticle-encapsulation-calc"]],
  ["fluorescence-anisotropy-calc", [npm, "run", "test:fluorescence-anisotropy-calc"]],
  ["clsi-ep05-precision", [npm, "run", "test:clsi-ep05-precision"]],
  ["funnel-egger-bias", [npm, "run", "test:funnel-egger-bias"]],
  ["lcms-matrix-recovery-calc", [npm, "run", "test:lcms-matrix-recovery-calc"]],
  ["chromatography-gradient-calc", [npm, "run", "test:chromatography-gradient-calc"]],
  ["clsi-ep06-linearity", [npm, "run", "test:clsi-ep06-linearity"]],
  ["p-curve-evidential", [npm, "run", "test:p-curve-evidential"]],
  ["thermal-shift-dsf-calc", [npm, "run", "test:thermal-shift-dsf-calc"]],
  ["auc-sedimentation-calc", [npm, "run", "test:auc-sedimentation-calc"]],
  ["mantel-cox-trend", [npm, "run", "test:mantel-cox-trend"]],
  ["nonparam-equivalence-tost", [npm, "run", "test:nonparam-equivalence-tost"]],
  ["cyclic-voltammetry-calc", [npm, "run", "test:cyclic-voltammetry-calc"]],
  ["osmotic-pump-dosing-calc", [npm, "run", "test:osmotic-pump-dosing-calc"]],
  ["clsi-ep17-lob-lod", [npm, "run", "test:clsi-ep17-lob-lod"]],
  ["grim-sprite-audit", [npm, "run", "test:grim-sprite-audit"]],
  ["silac-tmt-proteomics-calc", [npm, "run", "test:silac-tmt-proteomics-calc"]],
  ["in-vitro-clint-ivive-calc", [npm, "run", "test:in-vitro-clint-ivive-calc"]],
  ["shewhart-p-u-chart", [npm, "run", "test:shewhart-p-u-chart"]],
  ["sequential-sprt-wald", [npm, "run", "test:sequential-sprt-wald"]],
  ["caco2-papp-efflux-calc", [npm, "run", "test:caco2-papp-efflux-calc"]],
  ["isoelectric-charge-peptide-calc", [npm, "run", "test:isoelectric-charge-peptide-calc"]],
  ["simon-two-stage-trial", [npm, "run", "test:simon-two-stage-trial"]],
  ["nelson-aalen-hazard", [npm, "run", "test:nelson-aalen-hazard"]],
  ["electroporation-field-calc", [npm, "run", "test:electroporation-field-calc"]],
  ["bioprocess-kla-otr-calc", [npm, "run", "test:bioprocess-kla-otr-calc"]],
  ["dunnett-many-to-one", [npm, "run", "test:dunnett-many-to-one"]],
  ["diagnostic-odds-bivariate", [npm, "run", "test:diagnostic-odds-bivariate"]],
  ["pcr-touchdown-annealing-calc", [npm, "run", "test:pcr-touchdown-annealing-calc"]],
  ["lipophilicity-logd-pka-calc", [npm, "run", "test:lipophilicity-logd-pka-calc"]],
  ["scheffe-tukey-hsd", [npm, "run", "test:scheffe-tukey-hsd"]],
  ["fleiss-kappa-rater", [npm, "run", "test:fleiss-kappa-rater"]],
  ["hplc-van-deemter-calc", [npm, "run", "test:hplc-van-deemter-calc"]],
  ["renal-gfr-dose-adjust-calc", [npm, "run", "test:renal-gfr-dose-adjust-calc"]],
  ["kaplan-meier-sample-accrual", [npm, "run", "test:kaplan-meier-sample-accrual"]],
  ["power-equivalence-tost-n", [npm, "run", "test:power-equivalence-tost-n"]],
  ["cell-cycle-doubling-flow-calc", [npm, "run", "test:cell-cycle-doubling-flow-calc"]],
  ["formulation-tonicity-osmol-calc", [npm, "run", "test:formulation-tonicity-osmol-calc"]],
  ["bayesian-diagnostic-fagan", [npm, "run", "test:bayesian-diagnostic-fagan"]],
  ["anderson-darling-normality", [npm, "run", "test:anderson-darling-normality"]],
  ["michaelis-inhibition-types-calc", [npm, "run", "test:michaelis-inhibition-types-calc"]],
  ["rna-seq-tpm-fpkm-calc", [npm, "run", "test:rna-seq-tpm-fpkm-calc"]],
  ["mann-whitney-hodges-ci", [npm, "run", "test:mann-whitney-hodges-ci"]],
  ["cohen-d-power-precision", [npm, "run", "test:cohen-d-power-precision"]],
  ["allometric-dose-hed-calc", [npm, "run", "test:allometric-dose-hed-calc"]],
  ["centrifuge-sucrose-gradient-calc", [npm, "run", "test:centrifuge-sucrose-gradient-calc"]],
  ["mcnemar-stuart-maxwell", [npm, "run", "test:mcnemar-stuart-maxwell"]],
  ["brier-net-benefit-dca", [npm, "run", "test:brier-net-benefit-dca"]],
  ["crystallography-matthews-calc", [npm, "run", "test:crystallography-matthews-calc"]],
  ["radioligand-cheng-ki-calc", [npm, "run", "test:radioligand-cheng-ki-calc"]],
  ["poisson-smr-attributable", [npm, "run", "test:poisson-smr-attributable"]],
  ["bootstrap-bca-ratio", [npm, "run", "test:bootstrap-bca-ratio"]],
  ["oligo-duplex-gibbs-calc", [npm, "run", "test:oligo-duplex-gibbs-calc"]],
  ["pk-renal-hepatic-clearance-calc", [npm, "run", "test:pk-renal-hepatic-clearance-calc"]],
  ["gage-rr-measurement", [npm, "run", "test:gage-rr-measurement"]],
  ["meta-hksj-prediction", [npm, "run", "test:meta-hksj-prediction"]],
  ["antibody-engineering-scfv-calc", [npm, "run", "test:antibody-engineering-scfv-calc"]],
  ["biocalorimetry-dsc-tm-calc", [npm, "run", "test:biocalorimetry-dsc-tm-calc"]],
  ["survival-cure-mixture", [npm, "run", "test:survival-cure-mixture"]],
  ["exact-sign-wilcoxon-signed", [npm, "run", "test:exact-sign-wilcoxon-signed"]],
  ["fermentation-chemostat-monod-calc", [npm, "run", "test:fermentation-chemostat-monod-calc"]],
  ["iv-infusion-bolus-loading-calc", [npm, "run", "test:iv-infusion-bolus-loading-calc"]],
  ["win-ratio-hierarchical", [npm, "run", "test:win-ratio-hierarchical"]],
  ["bayes-factor-proportion", [npm, "run", "test:bayes-factor-proportion"]],
  ["membrane-lipid-cmc-calc", [npm, "run", "test:membrane-lipid-cmc-calc"]],
  ["bioavailability-flip-flop-calc", [npm, "run", "test:bioavailability-flip-flop-calc"]],
  ["steigers-dependent-corr", [npm, "run", "test:steigers-dependent-corr"]],
  ["diagnostic-net-benefit-nnt", [npm, "run", "test:diagnostic-net-benefit-nnt"]],
  ["chromatin-chip-enrichment-calc", [npm, "run", "test:chromatin-chip-enrichment-calc"]],
  ["toxicology-margin-ti-calc", [npm, "run", "test:toxicology-margin-ti-calc"]],
  ["bland-altman-replicates", [npm, "run", "test:bland-altman-replicates"]],
  ["multivariate-power-manova", [npm, "run", "test:multivariate-power-manova"]],
  ["spectroscopy-circular-fluo-calc", [npm, "run", "test:spectroscopy-circular-fluo-calc"]],
  ["biologics-formulation-visc-calc", [npm, "run", "test:biologics-formulation-visc-calc"]],
  ["sensitivity-evalue-bias", [npm, "run", "test:sensitivity-evalue-bias"]],
  ["zero-truncated-poisson", [npm, "run", "test:zero-truncated-poisson"]],
  ["protein-crosslink-nhs-calc", [npm, "run", "test:protein-crosslink-nhs-calc"]],
  ["drug-interaction-ddi-static-calc", [npm, "run", "test:drug-interaction-ddi-static-calc"]],
  ["equivalence-paired-tost", [npm, "run", "test:equivalence-paired-tost"]],
  ["grubb-dixon-rosner", [npm, "run", "test:grubb-dixon-rosner"]],
  ["chromatography-ion-exchange-calc", [npm, "run", "test:chromatography-ion-exchange-calc"]],
  ["receptor-reserve-furchgott-calc", [npm, "run", "test:receptor-reserve-furchgott-calc"]],
  ["cronbach-mcdonald-omega", [npm, "run", "test:cronbach-mcdonald-omega"]],
  ["kaplan-meier-median-ci", [npm, "run", "test:kaplan-meier-median-ci"]],
  ["microplate-dilution-matrix-calc", [npm, "run", "test:microplate-dilution-matrix-calc"]],
  ["pk-noncompartmental-mrt-calc", [npm, "run", "test:pk-noncompartmental-mrt-calc"]],
  ["farrington-manning-ni", [npm, "run", "test:farrington-manning-ni"]],
  ["games-howell-posthoc", [npm, "run", "test:games-howell-posthoc"]],
  ["restriction-digest-mix-calc", [npm, "run", "test:restriction-digest-mix-calc"]],
  ["pkpd-effect-compartment-calc", [npm, "run", "test:pkpd-effect-compartment-calc"]],
  ["fleming-harrington-logrank", [npm, "run", "test:fleming-harrington-logrank"]],
  ["process-capability-cpk", [npm, "run", "test:process-capability-cpk"]],
  ["sdspage-gel-casting-calc", [npm, "run", "test:sdspage-gel-casting-calc"]],
  ["plasma-protein-binding-calc", [npm, "run", "test:plasma-protein-binding-calc"]],
  ["harman-bartlett-kmo", [npm, "run", "test:harman-bartlett-kmo"]],
  ["cochran-q-repeated", [npm, "run", "test:cochran-q-repeated"]],
  ["golden-gate-assembly-calc", [npm, "run", "test:golden-gate-assembly-calc"]],
  ["dissolution-f2-weibull-calc", [npm, "run", "test:dissolution-f2-weibull-calc"]],
  ["time-dependent-roc", [npm, "run", "test:time-dependent-roc"]],
  ["mood-median-fligner", [npm, "run", "test:mood-median-fligner"]],
  ["sterile-filter-vmax-calc", [npm, "run", "test:sterile-filter-vmax-calc"]],
  ["pediatric-bsa-dosing-calc", [npm, "run", "test:pediatric-bsa-dosing-calc"]],
  ["hosmer-lemeshow-gof", [npm, "run", "test:hosmer-lemeshow-gof"]],
  ["control-chart-xbar-r", [npm, "run", "test:control-chart-xbar-r"]],
  ["sanger-sequencing-prep-calc", [npm, "run", "test:sanger-sequencing-prep-calc"]],
  ["transdermal-fick-flux-calc", [npm, "run", "test:transdermal-fick-flux-calc"]],
  ["siegel-tukey-ansari", [npm, "run", "test:siegel-tukey-ansari"]],
  ["mantel-haenszel-rr", [npm, "run", "test:mantel-haenszel-rr"]],
  ["cell-sorting-purity-calc", [npm, "run", "test:cell-sorting-purity-calc"]],
  ["first-in-human-mabel-calc", [npm, "run", "test:first-in-human-mabel-calc"]],
  ["page-trend-repeated", [npm, "run", "test:page-trend-repeated"]],
  ["somers-d-goodman-kruskal", [npm, "run", "test:somers-d-goodman-kruskal"]],
  ["protein-precip-amsulf-calc", [npm, "run", "test:protein-precip-amsulf-calc"]],
  ["dose-proportionality-pk-calc", [npm, "run", "test:dose-proportionality-pk-calc"]],
  ["trimmed-yuen-welch", [npm, "run", "test:trimmed-yuen-welch"]],
  ["nelson-runs-wald-wolfowitz", [npm, "run", "test:nelson-runs-wald-wolfowitz"]],
  ["ivt-mrna-synthesis-calc", [npm, "run", "test:ivt-mrna-synthesis-calc"]],
  ["inhalation-lung-deposition-calc", [npm, "run", "test:inhalation-lung-deposition-calc"]],
  ["van-der-waerden-rank", [npm, "run", "test:van-der-waerden-rank"]],
  ["multivariate-mardia-skew", [npm, "run", "test:multivariate-mardia-skew"]],
  ["biopanning-phage-display-calc", [npm, "run", "test:biopanning-phage-display-calc"]],
  ["covalent-kinact-ki-calc", [npm, "run", "test:covalent-kinact-ki-calc"]],
  ["adc-dar-calculator", [npm, "run", "test:adc-dar-calculator"]],
  ["antimicrobial-mic-fic", [npm, "run", "test:antimicrobial-mic-fic"]],
  ["box-cox-yeo-johnson", [npm, "run", "test:box-cox-yeo-johnson"]],
  ["canonical-correlation-suite", [npm, "run", "test:canonical-correlation-suite"]],
  ["cell-therapy-expansion", [npm, "run", "test:cell-therapy-expansion"]],
  ["circular-linear-regression", [npm, "run", "test:circular-linear-regression"]],
  ["cluster-trial-power", [npm, "run", "test:cluster-trial-power"]],
  ["cox-ph-schoenfeld-test", [npm, "run", "test:cox-ph-schoenfeld-test"]],
  ["crispr-editing-calc", [npm, "run", "test:crispr-editing-calc"]],
  ["crossover-bioequivalence-suite", [npm, "run", "test:crossover-bioequivalence-suite"]],
  ["cryo-lyo-formulation", [npm, "run", "test:cryo-lyo-formulation"]],
  ["ddpcr-poisson-calc", [npm, "run", "test:ddpcr-poisson-calc"]],
  ["delong-roc-compare", [npm, "run", "test:delong-roc-compare"]],
  ["dls-zeta-calc", [npm, "run", "test:dls-zeta-calc"]],
  ["elastic-net-regression", [npm, "run", "test:elastic-net-regression"]],
  ["extreme-value-gpd-suite", [npm, "run", "test:extreme-value-gpd-suite"]],
  ["fed-batch-bioreactor-calc", [npm, "run", "test:fed-batch-bioreactor-calc"]],
  ["gee-exchangeable-suite", [npm, "run", "test:gee-exchangeable-suite"]],
  ["granger-causality-suite", [npm, "run", "test:granger-causality-suite"]],
  ["harrell-c-index", [npm, "run", "test:harrell-c-index"]],
  ["hplc-method-transfer", [npm, "run", "test:hplc-method-transfer"]],
  ["immunology-elisa-titer", [npm, "run", "test:immunology-elisa-titer"]],
  ["linear-discriminant-suite", [npm, "run", "test:linear-discriminant-suite"]],
  ["lipid-nanoparticle-formulation", [npm, "run", "test:lipid-nanoparticle-formulation"]],
  ["mass-spec-isotopes", [npm, "run", "test:mass-spec-isotopes"]],
  ["meta-regression-suite", [npm, "run", "test:meta-regression-suite"]],
  ["microfluidics-rheology-calc", [npm, "run", "test:microfluidics-rheology-calc"]],
  ["negative-binomial-mle", [npm, "run", "test:negative-binomial-mle"]],
  ["net-reclassification-idi", [npm, "run", "test:net-reclassification-idi"]],
  ["organoid-spheroid-calc", [npm, "run", "test:organoid-spheroid-calc"]],
  ["path-analysis-sem", [npm, "run", "test:path-analysis-sem"]],
  ["permanova-distance-suite", [npm, "run", "test:permanova-distance-suite"]],
  ["pls-regression-suite", [npm, "run", "test:pls-regression-suite"]],
  ["propensity-iptw-suite", [npm, "run", "test:propensity-iptw-suite"]],
  ["protein-stability-arrhenius", [npm, "run", "test:protein-stability-arrhenius"]],
  ["radioligand-binding-calc", [npm, "run", "test:radioligand-binding-calc"]],
  ["seasonal-trend-decomposition", [npm, "run", "test:seasonal-trend-decomposition"]],
  ["single-cell-depth-calc", [npm, "run", "test:single-cell-depth-calc"]],
  ["spectral-flow-panel-calc", [npm, "run", "test:spectral-flow-panel-calc"]],
  ["tmdd-receptor-occupancy", [npm, "run", "test:tmdd-receptor-occupancy"]],
  ["tobit-censored-regression", [npm, "run", "test:tobit-censored-regression"]],
  ["viral-vector-titer", [npm, "run", "test:viral-vector-titer"]],
  ["weibull-aft-reliability", [npm, "run", "test:weibull-aft-reliability"]],
  ["zero-inflated-poisson", [npm, "run", "test:zero-inflated-poisson"]],
  ["workbench-calculator-mcp", [npm, "run", "test:workbench-calculator-mcp"]],
  ["weighted-kappa", [npm, "run", "test:weighted-kappa"]],
  ["fdr-qvalue-suite", [npm, "run", "test:fdr-qvalue-suite"]],
  ["deming-method-suite", [npm, "run", "test:deming-method-suite"]],
  ["enzyme-assay-prep", [npm, "run", "test:enzyme-assay-prep"]],
  ["sweep179-stats-b", [npm, "run", "test:sweep179-stats-b"]],
  ["kruskal-dunn-suite", [npm, "run", "test:kruskal-dunn-suite"]],
  ["correlation-suite", [npm, "run", "test:correlation-suite"]],
  ["proportion-trend", [npm, "run", "test:proportion-trend"]],
  ["randomization-blinding", [npm, "run", "test:randomization-blinding"]],
  ["welch-anova-suite", [npm, "run", "test:welch-anova-suite"]],
  ["bayes-t-suite", [npm, "run", "test:bayes-t-suite"]],
  ["poisson-rates", [npm, "run", "test:poisson-rates"]],
  ["viability-assay", [npm, "run", "test:viability-assay"]],
  ["friedman-posthoc", [npm, "run", "test:friedman-posthoc"]],
  ["chisq-table-suite", [npm, "run", "test:chisq-table-suite"]],
  ["exp-decay-quick", [npm, "run", "test:exp-decay-quick"]],
  ["microbiology-titer", [npm, "run", "test:microbiology-titer"]],
  // Sweep 179 E4: legs for #668-#688 (first 12 also in #676; dedupe at drain).
  ["logistic-quick", [npm, "run", "test:logistic-quick"]],
  ["two-way-anova-suite", [npm, "run", "test:two-way-anova-suite"]],
  ["reference-intervals", [npm, "run", "test:reference-intervals"]],
  ["spectroscopy-optics", [npm, "run", "test:spectroscopy-optics"]],
  ["ancova-suite", [npm, "run", "test:ancova-suite"]],
  ["hill-schild-pd", [npm, "run", "test:hill-schild-pd"]],
  ["parametric-survival", [npm, "run", "test:parametric-survival"]],
  ["chromatography-qc", [npm, "run", "test:chromatography-qc"]],
  ["rm-sphericity", [npm, "run", "test:rm-sphericity"]],
  ["trend-changepoint", [npm, "run", "test:trend-changepoint"]],
  ["hotelling-mahalanobis", [npm, "run", "test:hotelling-mahalanobis"]],
  ["radioisotope-decay", [npm, "run", "test:radioisotope-decay"]],
  ["mantel-haenszel", [npm, "run", "test:mantel-haenszel"]],
  ["circular-stats", [npm, "run", "test:circular-stats"]],
  ["polynomial-model-select", [npm, "run", "test:polynomial-model-select"]],
  ["gel-electrophoresis", [npm, "run", "test:gel-electrophoresis"]],
  ["tolerance-intervals", [npm, "run", "test:tolerance-intervals"]],
  ["icc-repeatability", [npm, "run", "test:icc-repeatability"]],
  ["poisson-regression-quick", [npm, "run", "test:poisson-regression-quick"]],
  ["cell-media-osmolarity", [npm, "run", "test:cell-media-osmolarity"]],
  ["westgard-spc", [npm, "run", "test:westgard-spc"]],
  ["hardy-weinberg-ld", [npm, "run", "test:hardy-weinberg-ld"]],
  ["probit-ld50", [npm, "run", "test:probit-ld50"]],
  ["biophysics-thermo", [npm, "run", "test:biophysics-thermo"]],
  ["group-sequential", [npm, "run", "test:group-sequential"]],
  ["count-overdispersion", [npm, "run", "test:count-overdispersion"]],
  ["centrifugation-rotor", [npm, "run", "test:centrifugation-rotor"]],
  ["rmst-suite", [npm, "run", "test:rmst-suite"]],
  ["exact-ci-suite", [npm, "run", "test:exact-ci-suite"]],
  ["autocorrelation-suite", [npm, "run", "test:autocorrelation-suite"]],
  ["microscopy-imaging", [npm, "run", "test:microscopy-imaging"]],
  ["wls-heteroscedasticity", [npm, "run", "test:wls-heteroscedasticity"]],
  ["variance-homogeneity", [npm, "run", "test:variance-homogeneity"]],
  ["cochran-bowker-suite", [npm, "run", "test:cochran-bowker-suite"]],
  ["pk-two-compartment", [npm, "run", "test:pk-two-compartment"]],
  ["hemocytometer-culture", [npm, "run", "test:hemocytometer-culture"]],
  ["ordered-trend-suite", [npm, "run", "test:ordered-trend-suite"]],
  ["bioassay-potency", [npm, "run", "test:bioassay-potency"]],
  ["ridge-collinearity", [npm, "run", "test:ridge-collinearity"]],
  ["electrophysiology-patch", [npm, "run", "test:electrophysiology-patch"]],
  ["distribution-distance", [npm, "run", "test:distribution-distance"]],
  ["cosinor-rhythm", [npm, "run", "test:cosinor-rhythm"]],
  ["mass-spec-peptide", [npm, "run", "test:mass-spec-peptide"]],
  ["doe-factorial-suite", [npm, "run", "test:doe-factorial-suite"]],
  ["permutation-test-suite", [npm, "run", "test:permutation-test-suite"]],
  ["rsm-quadratic-suite", [npm, "run", "test:rsm-quadratic-suite"]],
  ["mediation-analysis", [npm, "run", "test:mediation-analysis"]],
  ["ngs-sequencing-calc", [npm, "run", "test:ngs-sequencing-calc"]],
  ["segmented-regression", [npm, "run", "test:segmented-regression"]],
  ["quantile-regression", [npm, "run", "test:quantile-regression"]],
  ["krippendorff-alpha-suite", [npm, "run", "test:krippendorff-alpha-suite"]],
  ["bioprocess-bioreactor", [npm, "run", "test:bioprocess-bioreactor"]],
  ["correlation-compare-suite", [npm, "run", "test:correlation-compare-suite"]],
  ["calibration-brier-suite", [npm, "run", "test:calibration-brier-suite"]],
  ["bayes-ab-beta-suite", [npm, "run", "test:bayes-ab-beta-suite"]],
  ["protein-tff-a280", [npm, "run", "test:protein-tff-a280"]],
  ["landmark-hazard-suite", [npm, "run", "test:landmark-hazard-suite"]],
  ["decision-curve-suite", [npm, "run", "test:decision-curve-suite"]],
  ["benford-digit-audit", [npm, "run", "test:benford-digit-audit"]],
  ["spr-kinetic-binding", [npm, "run", "test:spr-kinetic-binding"]],
  ["brunner-munzel-suite", [npm, "run", "test:brunner-munzel-suite"]],
  ["isotonic-pava-suite", [npm, "run", "test:isotonic-pava-suite"]],
  ["compositional-clr-suite", [npm, "run", "test:compositional-clr-suite"]],
  ["pharmacokinetics-allometry", [npm, "run", "test:pharmacokinetics-allometry"]],
  ["paired-proportions", [npm, "run", "test:paired-proportions"]],
  ["assumption-diagnostics", [npm, "run", "test:assumption-diagnostics"]],
  ["pk-dosing-sim", [npm, "run", "test:pk-dosing-sim"]],
  ["cloning-calculator", [npm, "run", "test:cloning-calculator"]],
  ["nonparam-rank-suite", [npm, "run", "test:nonparam-rank-suite"]],
  ["calibration-lod", [npm, "run", "test:calibration-lod"]],
  ["reliability-suite", [npm, "run", "test:reliability-suite"]],
  ["bench-biophysics", [npm, "run", "test:bench-biophysics"]],
  ["dose-response-quick", [npm, "run", "test:dose-response-quick"]],
  ["km-logrank", [npm, "run", "test:km-logrank"]],
  ["plate-layout-designer", [npm, "run", "test:plate-layout-designer"]],
  ["enzyme-kinetics", [npm, "run", "test:enzyme-kinetics"]],
  ["survival-power", [npm, "run", "test:survival-power"]],
  ["bio-unit-converter", [npm, "run", "test:bio-unit-converter"]],
  ["method-agreement", [npm, "run", "test:method-agreement"]],
  ["receptor-binding", [npm, "run", "test:receptor-binding"]],
  ["growth-kinetics", [npm, "run", "test:growth-kinetics"]],
  ["effect-sizes", [npm, "run", "test:effect-sizes"]],
  ["western-blot", [npm, "run", "test:western-blot"]],
  ["outlier-suite", [npm, "run", "test:outlier-suite"]],
  ["bootstrap-ci", [npm, "run", "test:bootstrap-ci"]],
  ["risk-ratios", [npm, "run", "test:risk-ratios"]],
  ["cell-seeding", [npm, "run", "test:cell-seeding"]],
  ["qpcr-ddct", [npm, "run", "test:qpcr-ddct"]],
  ["meta-diagnostics", [npm, "run", "test:meta-diagnostics"]],
  ["plate-qc", [npm, "run", "test:plate-qc"]],
  ["hybrid-export-dialog", [npm, "run", "test:hybrid-export-dialog"]],
  ["mv-role-picker", [npm, "run", "test:mv-role-picker"]],
  ["redacted-diag-dialog", [npm, "run", "test:redacted-diag-dialog"]],
  ["flow-batch-dialog", [npm, "run", "test:flow-batch-dialog"]],
  ["r-script-dialog", [npm, "run", "test:r-script-dialog"]],
  ["style-preset-picker", [npm, "run", "test:style-preset-picker"]],
  ["ro-crate-ui", [npm, "run", "test:ro-crate-ui"]],
  ["office-relink-ui", [npm, "run", "test:office-relink-ui"]],
  ["validation-parity", [npm, "run", "test:validation-parity"]],
  ["linked-sheet-refresh", [npm, "run", "test:linked-sheet-refresh"]],
  ["figure-baselines", [npm, "run", "test:figure-baselines"]],
  ["flow-comp-qc", [npm, "run", "test:flow-comp-qc"]],
  ["table-undo-patch", [npm, "run", "test:table-undo-patch"]],
  ["i18n-format", [npm, "run", "test:i18n-format"]],
  ["graph-export-preflight", [npm, "run", "test:graph-export-preflight"]],
  ["domain-samples-picker", [npm, "run", "test:domain-samples-picker"]],
  ["community-templates", [npm, "run", "test:community-templates"]],
  ["script-drafter", [npm, "run", "test:script-drafter"]],
  ["headless-runner", [npm, "run", "test:headless-runner"]],
  ["plate-import-dialog", [npm, "run", "test:plate-import-dialog"]],
  ["ai-chat-context", [npm, "run", "test:ai-chat-context"]],
  ["synergy-heatmap", [npm, "run", "test:synergy-heatmap"]],
  ["vector-preflight", [npm, "run", "test:vector-preflight"]],
  ["mixed-contrasts", [npm, "run", "test:mixed-contrasts"]],
  ["domain-samples", [npm, "run", "test:domain-samples"]],
  ["i18n", [npm, "run", "test:i18n"]],
  ["flow-axis-gate", [npm, "run", "test:flow-axis-gate"]],
  ["fcs-lane-a", [npm, "run", "test:fcs-lane-a"]],
  ["fcs-lane-c", [npm, "run", "test:fcs-lane-c"]],
  ["plane32", [npm, "run", "test:plane32"]],
  ["plane33", [npm, "run", "test:plane33"]],
  ["plane34", [npm, "run", "test:plane34"]],
  ["plane35", [npm, "run", "test:plane35"]],
  ["plane36", [npm, "run", "test:plane36"]],
  ["plane37", [npm, "run", "test:plane37"]],
  ["helix118", [npm, "run", "test:helix118"]],
  ["nested-reml", [npm, "run", "test:nested-reml"]],
  ["coverage-diff", [npm, "run", "test:coverage-diff"]],
  ["headless-e2e", [npm, "run", "test:e2e:headless"]],
  ["coverage", [npm, "run", "test:coverage"]],
  ["gate-surface", [npm, "run", "test:gate-surface"]],
  ["gate-speedup", [node, "--import", "tsx", "tests/gate-speedup.ts"]],
  ["graph-a11y-summary", [npm, "run", "test:graph-a11y-summary"]],
  ["script-preview", [npm, "run", "test:script-preview"]],
  ["mv-adapter", [npm, "run", "test:mv-adapter"]],
  ["project-diff", [npm, "run", "test:project-diff"]],
  ["flow-comp-controls", [npm, "run", "test:flow-comp-controls"]],
  ["meta-analysis", [npm, "run", "test:meta-analysis"]],
  ["ro-crate", [npm, "run", "test:ro-crate"]],
  ["pharma-nca-synergy", [npm, "run", "test:pharma-nca-synergy"]],
  ["figure-journal", [npm, "run", "test:figure-journal"]],
  ["graph-style-presets", [npm, "run", "test:graph-style-presets"]],
  ["plate-reader-multi", [npm, "run", "test:plate-reader-multi"]],
  ["citation", [npm, "run", "test:citation"]],
  ["r-script-export", [npm, "run", "test:r-script-export"]],
  ["office-relink", [npm, "run", "test:office-relink"]],
  ["xlsx-multisheet", [npm, "run", "test:xlsx-multisheet"]],
  ["publish-failloud", [npm, "run", "test:publish-failloud"]],
  ["tabbar-double-click", [node, "--import", "tsx", "tests/tabbar-double-click.ts"]],
  ["marketplace-index-fetch", [node, "--import", "tsx", "tests/marketplace-index-fetch.ts"]],
  ["nonlinear-4pl-canonical", [node, "--import", "tsx", "tests/nonlinear-4pl-canonical.ts"]],
  ["prism-4pl-settings-roundtrip", [node, "--import", "tsx", "tests/prism-4pl-settings-roundtrip.ts"]],
  ["b1-lane2", [npm, "run", "test:b1-lane2"]],
  ["sweep173", [npm, "run", "test:sweep173"]],
  ["sweep173-ui", [npm, "run", "test:sweep173-ui"]],
  ["b1-wiring", [npm, "run", "test:b1-wiring"]],
  ["plugin-reference-examples", [npm, "run", "test:plugin-reference-examples"]],
  ["hybrid-svg-export", [npm, "run", "test:hybrid-svg-export"]],
  ["columnar-table", [npm, "run", "test:columnar-table"]],
  ["redacted-diag", [npm, "run", "test:redacted-diag"]],
  ["lane-g-grouped-convert", [node, "--import", "tsx", "tests/lane-g-grouped-convert.ts"]],
  ["browser", [npm, "run", "test:ui"]],
  ["cargo-check", ["cargo", "check", "--locked", "--tests", "--manifest-path", "src-tauri/Cargo.toml"]],
  ["cargo-test", ["cargo", "test", "--locked", "--manifest-path", "src-tauri/Cargo.toml"]],
]);
const native = ["cargo-check", "cargo-test"];

function run(command, ...args) {
  const result = spawnSync(command, args, { stdio: "inherit", shell: process.platform === "win32" && command === npm });
  if (result.error) throw result.error;
  if (result.signal) throw new Error(`${command} exited on ${result.signal}`);
  if (result.status !== 0) throw new Error(`${command} exited with code ${result.status}`);
}

// Reuse results only for local, deterministic legs on an unchanged tree.
const cacheable = new Set(["workflows", "converter"]);

function cacheFor(names) {
  const path = process.env.TITER_SCOPED_GATE_CACHE;
  if (!path || !names.some((name) => cacheable.has(name))) return null;
  const show = (...args) => spawnSync("git", args, { encoding: "utf8" });
  const status = show("status", "--porcelain", "--untracked-files=all", "--", ".", ":(exclude)webr-repo");
  const revision = show("rev-parse", "HEAD");
  if (status.status !== 0 || status.stdout.trim() || revision.status !== 0) return null;
  const installedLock = "node_modules/.package-lock.json";
  if (!existsSync(installedLock)) return null;
  // Bind receipts to npm's installed lock and the Node binary/runtime.
  const fingerprint = createHash("sha256")
    .update(revision.stdout)
    .update(readFileSync(installedLock))
    .update(JSON.stringify([process.execPath, process.version, process.platform, process.arch]))
    .digest("hex");
  const directory = resolve(path, fingerprint);
  mkdirSync(directory, { recursive: true });
  return { directory, fingerprint };
}

/** Sweep 173 D10: a cache receipt counts only if its CONTENT parses
 *  and binds this leg + fingerprint — same rule as gate.mjs
 *  receiptValid. Existence alone used to PASS: any stray/truncated
 *  file in the cache dir read as a passing leg. */
function receiptValid(contents, leg, fingerprint) {
  try {
    const r = JSON.parse(contents);
    return r?.leg === leg && r?.fingerprint === fingerprint &&
      Number.isFinite(r?.secs) && r.secs >= 0 && typeof r?.at === "string" && r.at.length > 0;
  } catch { return false; }
}

function gate(requested) {
  // Sweep 167: --list anywhere used to list-and-PASS, swallowing
  // unknown legs beside it and running nothing. Alone or never.
  if (requested.length === 1 && requested[0] === "--list") {
    console.log("npm run gate:scope -- <leg> [<leg> …]");
    console.log([...legs.keys()].join(", "));
    return;
  }
  // Sweep 171: an empty invocation PASSed running nothing — a
  // mistyped/empty leg list in a gate script read as green.
  if (!requested.length) {
    throw new Error("no gate leg requested — pass at least one leg (or --list)");
  }
  for (const name of requested) {
    if (!legs.has(name)) throw new Error(`Unknown gate leg: ${name}`);
  }
  if (requested.includes("checks") && process.env.CHECK) {
    throw new Error("Unset CHECK for a scoped gate. Run tests/checks.ts directly for filtered checks.");
  }

  const selected = [...new Set(requested)];
  const heavy = selected.filter((name) => native.includes(name));
  const order = [...heavy, ...selected.filter((name) => !native.includes(name))];
  const lock = heavy.length && process.env.TITER_HEAVY_GATE_CLAIM ? resolve(process.env.TITER_HEAVY_GATE_CLAIM) : null;
  if (heavy.length) run("cargo", "--version");
  if (lock) {
    try {
      mkdirSync(lock);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      throw new Error(`A native gate already holds ${lock}`);
    }
  }
  const completed = [];
  const cached = [];
  try {
    const cache = cacheFor(order);
    for (const name of order) {
      const receipt = cache && cacheable.has(name) ? resolve(cache.directory, `${name}.json`) : null;
      if (receipt && existsSync(receipt) &&
          receiptValid(readFileSync(receipt, "utf8"), name, cache.fingerprint)) {
        console.log(`[gate] ${name} reused a passing result for this commit`);
        cached.push(name);
        continue;
      }
      console.log(`\n[gate] ${name}`);
      const started = Date.now();
      run(...legs.get(name));
      if (receipt) {
        writeFileSync(receipt, JSON.stringify({
          leg: name,
          secs: (Date.now() - started) / 1000,
          at: new Date().toISOString(),
          fingerprint: cache.fingerprint,
        }));
      }
      completed.push(name);
    }
  } finally {
    if (lock) rmdirSync(lock);
    console.log(`[gate] Passed: ${completed.join(", ") || "none"}`);
    if (cached.length) console.log(`[gate] Reused: ${cached.join(", ")}`);
    const outstanding = order.filter((name) => !completed.includes(name) && !cached.includes(name));
    if (outstanding.length) console.error(`[gate] Did not pass: ${outstanding.join(", ")}`);
  }
}

try {
  gate(process.argv.slice(2));
} catch (error) {
  console.error(`[gate] ${error.message}`);
  process.exitCode = 1;
}
