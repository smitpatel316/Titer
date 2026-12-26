// `.hlx` → `.prism` writer (in-app).
//
// Builds a Prism 10 `.prism` file (a ZIP of JSON + CSVs) from a Titer
// project: data tables with their values, and the analyses Titer offers,
// with their parameters. Graphs and layouts are NEVER written — Prism
// stores them in an undocumented binary blob (`graphs/<uid>/data.bin`,
// PCFFGRA4 in the corpus), and writing a fake `data.bin` is forbidden;
// the write report names every graph/layout not written instead, and a
// graphless project gets no such warning (seq 289). Fitted results are
// never written either: Titer stores params, never results, and whether
// Prism recomputes on
// open is unknown until a Prism/Viewer read-back (test C-07, still open).
//
// Multiple t tests (`MULTIPLE_TWO_SAMPLE_TESTS`, seq 289 / 1.8 M1) are
// written the same params-only way: the test + correction Prism recomputes
// per row (t, df, p) on open. The mapping is corpus-verified (11 real
// Prism 10 files, 12 analyses — test-corpus, never Mansi's files):
// paired → MULTIPLE_PAIRED_TWO_SAMPLE_TESTS; unpaired Welch (Titer's
// default) → MULTIPLE_UNPAIRED_TWO_SAMPLE_EQUAL_SD_TESTS, the only
// unpaired-parametric value ever observed, whose stored results in both
// files carrying it are Welch-computed (fractional Welch–Satterthwaite
// df, re-derived from the raw data); Wilcoxon → MULTIPLE_WILCOXON_TESTS;
// Mann-Whitney → MULTIPLE_MANN_WHITNEY_TESTS. The multipleComparisons
// block is verbatim from those files (all three sub-blocks present, only
// `type` varies). Two substitutions, disclosed in the save report:
// Prism offers no plain-Holm option, so Holm is written as Holm-Šídák
// (GraphPad's recommended closest); Titer's FDR is Benjamini-Hochberg,
// written as Prism's recommended two-stage Benjamini-Krieger-Yekutieli
// (the only fdr.test observed). Two gaps cannot be represented and are
// registered, not guessed: a pooled SD across all rows (no Prism test
// value observed for the single-pooled-variance choice — EQUAL_SD's
// stored results are per-row Welch, not pooled), and no correction (no
// multipleComparisons type value observed for "do not correct").
//
// The spec is the vault note `Research/.prism write spec (1C).md` — this
// file implements it. Anything the spec marks unknown is left out, never
// guessed. Clean-room: written from files Prism wrote, never from Prism's
// program. Every UUID is fresh per write; `createdBy.name` is honestly
// "Titer", never "Prism".
//
// Table emission is the reverse of src/lib/prism.ts's import mapping:
//   xy         → format "xy", X dataset + Y datasets (replicates regrouped
//                 from `T_1…T_n` names; summary suffixes → summary formats)
//   column     → format "column", one y_single dataset per column
//   grouped    → format "grouped", one y_replicates dataset per group
//   contingency→ format "contingency", one y_single dataset per column
//   parts-of-whole → format "parts_of_whole", one y_single dataset per column
//   survival   → format "survival", X = time, one dataset per group
//   nested        → format "nested", one y_replicates dataset per group,
//                 replicatesCount = subcolumns per dataset (seq 303) —
//                 when the columns form uniform replicate groups. The
//                 layout is verified, not guessed: the 1.8.0 re-proof
//                 opened the syn-nested-a layout in real Prism 11 and
//                 the nested table presented with all 6 subcolumns
//                 reachable; the writer emits that same shape (format +
//                 dataFormat + replicatesCount + one range per run). A
//                 nested table whose columns do NOT form uniform
//                 replicate groups still flattens to Column with the
//                 seq 162 warning (W15 pins that fallback).
//   multiple      → format "multivariable", dataFormat "y_single", one
//                 VariableDataSet per variable with its currentType —
//                 the seq701 Prism 11 specimen shape (sweep 161; the
//                 importer already maps "multivariable" back to a
//                 Multiple Variables table). Only when every dataset
//                 is a single y_single variable: an MV table whose
//                 columns group into replicates/summaries has no
//                 specimen shape, so it still flattens to Column with
//                 the seq 162 warning, and its MLR/correlation-matrix
//                 analyses register instead of pointing at a
//                 column-format table Prism would not read as MV.

import JSZip from "jszip";
import type { ProjectFilePayload } from "./project-file";
import type { NonlinearModel } from "../stats/types";
import { groupRuns, pairOf } from "./columns";
import { parseCell } from "./numeric";
import { detectVariableType } from "./variable-types";
import { isoDateOf, prismUnits, xZeroMs, type XConversion } from "./date-time";
import { summaryFormatDef, summaryFormatOf, type SummaryFormat } from "./summary-format";
import {
  collectGraphsLayoutsNotWritten,
  formatWriteReport,
  graphsLayoutsWarning,
  unwrittenGraphNames,
  type PrismWriteIssue,
  type PrismWriteReport,
  type PrismWriteResult,
} from "./prism-write-report";

export { formatWriteReport, type PrismWriteIssue, type PrismWriteReport, type PrismWriteResult };

/** Prism nonlinear equation name → Titer model is in src/lib/prism.ts
 *  (NONLINEAR_MODELS); this is the reverse map, for writing. Only models
 *  whose Prism equation + definition + parameters were seen in a real file
 *  (demo or corpus) are here. The log-X definition is Prism's
 *  Y=Bottom+(Top-Bottom)/(1+10^((LogEC50-X)*HillSlope)) — the same fit the
 *  importer maps from log(agonist)/log(inhibitor) files. The classic-curve
 *  entries use the Curve Fitting Guide definitions, each the same formula
 *  the importer's comment checks against modelSpec: Gaussian
 *  Y=Amplitude*exp(-0.5*((X-Mean)/SD)^2); Boltzmann sigmoid
 *  Y=Bottom+(Top-Bottom)/(1+exp((V50-X)/Slope)); Lorentzian
 *  Y=Amplitude/(1+((X-Center)/Width)^2); sine wave (nonzero-baseline form)
 *  Y=Amplitude*sin((2*pi*X/Wavelength)+PhaseShift)+Baseline; two-phase
 *  decay Y=Plateau+Span1*exp(-K1*X)+Span2*exp(-K2*X) (Prism 8's classic
 *  "Two phase exponential decay"; Prism 10's built-in spells the spans
 *  SpanFast/SpanSlow, same curve family). The written name is the guide's
 *  — "Two phase decay", unhyphenated — and the importer accepts the
 *  hyphenated spelling too, so either round-trips. */
/** Build a PRISM_EQUATION entry with the proven *YMIN/*YMAX/X_AT_YMID
 *  initial-value rule atoms (seq 247 P2): Bottom/Plateau/Baseline/B0 start
 *  at YMIN, midpoints at X_AT_YMID, everything else at YMAX. */
const prismEquation = (
  name: string,
  definition: string,
  parameters: string[],
  // Per-model overrides where the default rule makes the starting curve
  // undefined (CodeRabbit #449): beta Te/Tm must differ (Te-Tm divides),
  // lognormal GeoSD must not start at 1 (log(GeoSD) divides).
  overrides: Record<string, { value: number; rule: string }> = {},
) => ({
  name,
  definition,
  parameters,
  initialValueRules: Object.fromEntries(
    parameters.map((param) => [
      param,
      overrides[param] ?? {
        value: 1.0,
        rule: /^(Bottom|Plateau|Baseline|B0|Dip)$/.test(param)
          ? "*YMIN"
          : /^(LogEC50|LogIC50|EC50|IC50|V50)(_[12])?$/.test(param)
            ? "X_AT_YMID"
            : "*YMAX",
      },
    ]),
  ),
});

const PRISM_EQUATION: Partial<
  Record<
    NonlinearModel,
    {
      name: string;
      definition: string;
      parameters: string[];
      /** One initial-value rule per parameter — Prism REQUIRES these on
       *  every equation (seq 247, P2): an equation block without
       *  initialValueRules fails open with "Cannot open file… structure
       *  has been corrupted". The 4PL rules are verbatim from the real
       *  demo file; the others use the same *YMIN/*YMAX rule atoms,
       *  which P2 proved load clean for one-phase decay. */
      initialValueRules: Record<string, { value: number; rule: string }>;
    }
  >
> = {
  "sigmoidal-4pl-x": {
    name: "Sigmoidal, 4PL, X is concentration",
    definition: "Y=Bottom + (Top-Bottom)/(1+(IC50/X)^HillSlope)",
    parameters: ["Bottom", "Top", "IC50", "HillSlope"],
    initialValueRules: {
      Bottom: { value: 1.0, rule: "*YMIN" },
      HillSlope: { value: 1.0, rule: "SIGN(YatXMax - YatXMin)" },
      IC50: { value: 1.0, rule: "X_AT_YMID" },
      Top: { value: 1.0, rule: "*YMAX" },
    },
  },
  "sigmoidal-4pl-logx": {
    name: "Sigmoidal, 4PL, X is log(concentration)",
    definition: "Y=Bottom + (Top-Bottom)/(1+10^((LogEC50-X)*HillSlope))",
    parameters: ["Bottom", "Top", "LogEC50", "HillSlope"],
    initialValueRules: {
      Bottom: { value: 1.0, rule: "*YMIN" },
      HillSlope: { value: 1.0, rule: "SIGN(YatXMax - YatXMin)" },
      LogEC50: { value: 1.0, rule: "X_AT_YMID" },
      Top: { value: 1.0, rule: "*YMAX" },
    },
  },
  "one-phase-decay": {
    name: "One phase decay",
    definition: "Y=(Y0-Plateau)*exp(-K*X)+Plateau",
    parameters: ["Y0", "Plateau", "K"],
    initialValueRules: {
      Y0: { value: 1.0, rule: "*YMAX" },
      Plateau: { value: 1.0, rule: "*YMIN" },
      K: { value: 1.0, rule: "*YMAX" },
    },
  },
  line: {
    name: "Line",
    definition: "Y=YIntercept+X*Slope",
    parameters: ["YIntercept", "Slope"],
    initialValueRules: {
      YIntercept: { value: 1.0, rule: "*YMIN" },
      Slope: { value: 1.0, rule: "*YMAX" },
    },
  },
  quadratic: {
    name: "Second order polynomial (quadratic)",
    definition: "Y=B0+B1*X+B2*X^2",
    parameters: ["B0", "B1", "B2"],
    initialValueRules: {
      B0: { value: 1.0, rule: "*YMIN" },
      B1: { value: 1.0, rule: "*YMAX" },
      B2: { value: 1.0, rule: "*YMAX" },
    },
  },
  gaussian: {
    name: "Gaussian",
    definition: "Y=Amplitude*exp(-0.5*((X-Mean)/SD)^2)",
    parameters: ["Amplitude", "Mean", "SD"],
    initialValueRules: {
      Amplitude: { value: 1.0, rule: "*YMAX" },
      Mean: { value: 1.0, rule: "*YMAX" },
      SD: { value: 1.0, rule: "*YMAX" },
    },
  },
  "boltzmann-sigmoid": {
    name: "Boltzmann sigmoid",
    definition: "Y=Bottom+(Top-Bottom)/(1+exp((V50-X)/Slope))",
    parameters: ["Bottom", "Top", "V50", "Slope"],
    initialValueRules: {
      Bottom: { value: 1.0, rule: "*YMIN" },
      Top: { value: 1.0, rule: "*YMAX" },
      V50: { value: 1.0, rule: "X_AT_YMID" },
      Slope: { value: 1.0, rule: "*YMAX" },
    },
  },
  lorentzian: {
    name: "Lorentzian",
    definition: "Y=Amplitude/(1+((X-Center)/Width)^2)",
    parameters: ["Amplitude", "Center", "Width"],
    initialValueRules: {
      Amplitude: { value: 1.0, rule: "*YMAX" },
      Center: { value: 1.0, rule: "*YMAX" },
      Width: { value: 1.0, rule: "*YMAX" },
    },
  },
  "sine-wave": {
    name: "Sine wave",
    definition: "Y=Amplitude*sin((2*pi*X/Wavelength)+PhaseShift)+Baseline",
    parameters: ["Amplitude", "Wavelength", "PhaseShift", "Baseline"],
    initialValueRules: {
      Amplitude: { value: 1.0, rule: "*YMAX" },
      Wavelength: { value: 1.0, rule: "*YMAX" },
      PhaseShift: { value: 1.0, rule: "*YMAX" },
      Baseline: { value: 1.0, rule: "*YMIN" },
    },
  },
  "two-phase-decay": {
    name: "Two phase decay",
    definition: "Y=Plateau+Span1*exp(-K1*X)+Span2*exp(-K2*X)",
    parameters: ["Plateau", "Span1", "K1", "Span2", "K2"],
    initialValueRules: {
      Plateau: { value: 1.0, rule: "*YMIN" },
      Span1: { value: 1.0, rule: "*YMAX" },
      K1: { value: 1.0, rule: "*YMAX" },
      Span2: { value: 1.0, rule: "*YMAX" },
      // Sweep 155: K1=K2 identical phases leave Span1/Span2 unidentifiable.
      K2: { value: 2.0, rule: "*YMAX" },
    },
  },
  // Ideation round post-2.14.0 (seq 289 remainder): every model below
  // already round-trips on IMPORT (name verbatim in prism.ts
  // NONLINEAR_MODELS) and its definition is the exact curve modelSpec
  // fits, so writing it can no longer silently drop the analysis.
  "cubic": prismEquation("Third order polynomial (cubic)", "Y=B0+B1*X+B2*X^2+B3*X^3", ["B0", "B1", "B2", "B3"]),
  "quartic": prismEquation("Fourth order polynomial", "Y=B0+B1*X+B2*X^2+B3*X^3+B4*X^4", ["B0", "B1", "B2", "B3", "B4"]),
  "quintic": prismEquation("Fifth order polynomial", "Y=B0+B1*X+B2*X^2+B3*X^3+B4*X^4+B5*X^5", ["B0", "B1", "B2", "B3", "B4", "B5"]),
  "sextic": prismEquation("Sixth order polynomial", "Y=B0+B1*X+B2*X^2+B3*X^3+B4*X^4+B5*X^5+B6*X^6", ["B0", "B1", "B2", "B3", "B4", "B5", "B6"]),
  "hyperbola": prismEquation("Hyperbola (X is concentration)", "Y=Bmax*X/(Kd+X)", ["Bmax", "Kd"], { Kd: { value: 1.0, rule: "X_AT_YMID" } }),
  "agonist-3pl-logx": prismEquation("log(agonist) vs. response (three parameters)", "Y=Bottom+(Top-Bottom)/(1+10^(LogEC50-X))", ["Bottom", "Top", "LogEC50"], { LogEC50: { value: 1.0, rule: "X_AT_YMID" } }),
  "inhibitor-3pl-logx": prismEquation("log(inhibitor) vs. response (three parameters)", "Y=Bottom+(Top-Bottom)/(1+10^(X-LogIC50))", ["Bottom", "Top", "LogIC50"], { LogIC50: { value: 1.0, rule: "X_AT_YMID" } }),
  "inhibitor-3pl-x": prismEquation("[Inhibitor] vs. response (three parameters)", "Y=Bottom+(Top-Bottom)/(1+X/IC50)", ["Bottom", "Top", "IC50"], { IC50: { value: 1.0, rule: "X_AT_YMID" } }),
  "asymmetric-5pl-logx": prismEquation("Asymmetric Sigmoidal, 5PL, X is log(concentration)", "Y=Bottom+(Top-Bottom)/(1+10^((LogEC50+log10(2^(1/S)-1)/HillSlope-X)*HillSlope))^S", ["Bottom", "Top", "LogEC50", "HillSlope", "S"], { LogEC50: { value: 1.0, rule: "X_AT_YMID" }, HillSlope: { value: 1.0, rule: "SIGN(YatXMax - YatXMin)" } }),
  "three-phase-decay": prismEquation("Three phase decay", "Y=Plateau+Span1*exp(-K1*X)+Span2*exp(-K2*X)+Span3*exp(-K3*X)", ["Plateau", "Span1", "K1", "Span2", "K2", "Span3", "K3"], { K2: { value: 2.0, rule: "*YMAX" }, K3: { value: 4.0, rule: "*YMAX" } }),
  "one-phase-association": prismEquation("One phase association", "Y=Y0+(Plateau-Y0)*(1-exp(-K*X))", ["Y0", "Plateau", "K"]),
  "two-phase-association": prismEquation("Two phase association", "Y=Y0+Span1*(1-exp(-K1*X))+Span2*(1-exp(-K2*X))", ["Y0", "Span1", "K1", "Span2", "K2"], { K2: { value: 2.0, rule: "*YMAX" } }),
  "exponential-growth": prismEquation("Exponential growth equation", "Y=Y0*exp(K*X)", ["Y0", "K"]),
  "logistic-growth": prismEquation("Logistic growth", "Y=YM*Y0/((YM-Y0)*exp(-K*X)+Y0)", ["Y0", "YM", "K"]),
  "gompertz-growth": prismEquation("Gompertz growth", "Y=YM*(Y0/YM)^exp(-K*X)", ["Y0", "YM", "K"]),
  "michaelis-menten": prismEquation("Michaelis-Menten", "Y=Vmax*X/(Km+X)", ["Vmax", "Km"], { Km: { value: 1.0, rule: "X_AT_YMID" } }),
  "allosteric-sigmoidal": prismEquation("Allosteric sigmoidal", "Y=Vmax*X^HillSlope/(Khalf^HillSlope+X^HillSlope)", ["Vmax", "Khalf", "HillSlope"], { Khalf: { value: 1.0, rule: "X_AT_YMID" }, HillSlope: { value: 1.0, rule: "SIGN(YatXMax - YatXMin)" } }),
  "substrate-inhibition": prismEquation("Substrate inhibition", "Y=Vmax*X/(Km+X+X^2/Ki)", ["Vmax", "Km", "Ki"], { Km: { value: 1.0, rule: "X_AT_YMID" } }),
  "pade-11": prismEquation("Pade (1,1) approximant", "Y=(A0+A1*X)/(1+B1*X)", ["A0", "A1", "B1"]),
  "power-series": prismEquation("Power series: Y=A*X^B + C*X^D", "Y=A*X^B+C*X^D", ["A", "B", "C", "D"]),
  "exponential-plateau": prismEquation("Exponential plateau", "Y=YM-(YM-Y0)*exp(-K*X)", ["Y0", "YM", "K"]),
  "beta-growth-decay": prismEquation("Beta growth then decay", "Y=Wmax*(1+(Te-X)/(Te-Tm))*(X/Te)^(Te/(Te-Tm))", ["Wmax", "Te", "Tm"], { Te: { value: 2.0, rule: "*YMAX" } }),
  "sum-of-two-gaussians": prismEquation("Sum of two Gaussians", "Y=Amplitude1*exp(-0.5*((X-Mean1)/SD1)^2)+Amplitude2*exp(-0.5*((X-Mean2)/SD2)^2)", ["Amplitude1", "Mean1", "SD1", "Amplitude2", "Mean2", "SD2"], { Mean2: { value: 2.0, rule: "*YMAX" }, SD2: { value: 2.0, rule: "*YMAX" } }),
  "sum-of-two-lorentzians": prismEquation("Sum of two Lorentzians", "Y=Amplitude1/(1+((X-Center1)/Width1)^2)+Amplitude2/(1+((X-Center2)/Width2)^2)", ["Amplitude1", "Center1", "Width1", "Amplitude2", "Center2", "Width2"], { Center2: { value: 2.0, rule: "*YMAX" }, Width2: { value: 2.0, rule: "*YMAX" } }),
  "lognormal": prismEquation("Lognormal", "Y=(A/X)*exp(-0.5*(log(X/GeoMean)/log(GeoSD))^2)", ["A", "GeoMean", "GeoSD"], { GeoSD: { value: 2.0, rule: "*YMAX" } }),
  "standard-sine-wave": prismEquation("Standard sine wave", "Y=Amplitude*sin((2*pi*X/Wavelength)+PhaseShift)", ["Amplitude", "Wavelength", "PhaseShift"]),
  // Ideation tranche 2 (post-2.15.0, seq 289 remainder): same import-name +
  // modelSpec-formula rule as tranche 1.
  "agonist-3pl-x": prismEquation("[Agonist] vs. response (three parameters)", "Y=Bottom+(Top-Bottom)/(1+EC50/X)", ["Bottom", "Top", "EC50"], { EC50: { value: 1.0, rule: "X_AT_YMID" } }),
  "damped-sine-wave": prismEquation("Damped sine wave", "Y=Amplitude*exp(-K*X)*sin((2*pi*X/Wavelength)+PhaseShift)", ["Amplitude", "Wavelength", "PhaseShift", "K"]),
  "sinc": prismEquation("Sinc()", "Y=Amplitude*sin(2*pi*X/Wavelength)/(2*pi*X/Wavelength)", ["Amplitude", "Wavelength"]),
  "line-through-origin": prismEquation("Line through origin", "Y=Slope*X", ["Slope"]),
  "horizontal-line": prismEquation("Horizontal line", "Y=Mean", ["Mean"]),
  // Ideation tranche 3 (post-2.15.1, seq 289 remainder): same import-name +
  // modelSpec-formula rule. Definitions are the exact curves modelSpec
  // fits (biphasic/bell/absolute-IC50 comments in nonlinear-models.ts).
  // Paired-phase symmetry (biphasic/bell) is broken via the nH2 value
  // multiplier (2.0*YMAX vs nH1 1.0*YMAX, beta Te precedent): identical
  // phases leave biphasic Frac unidentifiable and bell flat at the start.
  // S/Frac/nH magnitude + midpoint separation still need a real-Prism
  // read-back before inventing constant rules (owed).
  "asymmetric-5pl-x": prismEquation("Asymmetric Sigmoidal, 5PL, X is concentration", "Y=Bottom+(Top-Bottom)/(1+(EC50*(2^(1/S)-1)^(1/HillSlope)/X)^HillSlope)^S", ["Bottom", "Top", "EC50", "HillSlope", "S"], { EC50: { value: 1.0, rule: "X_AT_YMID" }, HillSlope: { value: 1.0, rule: "SIGN(YatXMax - YatXMin)" } }),
  // Sweep 156/157: at the usual negative (molar-scale) log-x midpoints
  // a 2.0x multiplier put LogEC50_2 below LogEC50_1 (inverted phases);
  // 1.1/0.9 keeps _1 < _2 there (two-site Hi/Lo precedent). The ordering
  // holds only while X_AT_YMID < 0: at 0 both starts are 0 (identical),
  // and at a positive midpoint (e.g. +2 -> 2.2 vs 1.8) they invert
  // again. No multiplier pair orders both signs, and a sign-aware start
  // rule needs a real-Prism read-back before inventing one (owed) — the
  // molar-scale ordering is the accepted trade-off. Concentration-x
  // EC50_2=2.0x is ordered (concentrations are positive).
  "biphasic-logx": prismEquation("Biphasic, X is log(concentration)", "Y=Bottom+(Top-Bottom)*Frac/(1+10^((LogEC50_1-X)*nH1))+(Top-Bottom)*(1-Frac)/(1+10^((LogEC50_2-X)*nH2))", ["Bottom", "Top", "LogEC50_1", "LogEC50_2", "nH1", "nH2", "Frac"], { LogEC50_1: { value: 1.1, rule: "X_AT_YMID" }, LogEC50_2: { value: 0.9, rule: "X_AT_YMID" }, nH2: { value: 2.0, rule: "*YMAX" } }),
  "biphasic-x": prismEquation("Biphasic, X is concentration", "Y=Bottom+(Top-Bottom)*Frac/(1+(EC50_1/X)^nH1)+(Top-Bottom)*(1-Frac)/(1+(EC50_2/X)^nH2)", ["Bottom", "Top", "EC50_1", "EC50_2", "nH1", "nH2", "Frac"], { EC50_1: { value: 1.0, rule: "X_AT_YMID" }, EC50_2: { value: 2.0, rule: "X_AT_YMID" }, nH2: { value: 2.0, rule: "*YMAX" } }),
  "bell-shaped-logx": prismEquation("Bell-shaped, X is log(concentration)", "Y=Dip+(Plateau1-Dip)/(1+10^((LogEC50_1-X)*nH1))+(Plateau2-Dip)/(1+10^((X-LogEC50_2)*nH2))", ["Plateau1", "Plateau2", "Dip", "LogEC50_1", "LogEC50_2", "nH1", "nH2"], { LogEC50_1: { value: 1.1, rule: "X_AT_YMID" }, LogEC50_2: { value: 0.9, rule: "X_AT_YMID" }, nH2: { value: 2.0, rule: "*YMAX" } }),
  "bell-shaped-x": prismEquation("Bell-shaped, X is concentration", "Y=Dip+(Plateau1-Dip)/(1+(EC50_1/X)^nH1)+(Plateau2-Dip)/(1+(X/EC50_2)^nH2)", ["Plateau1", "Plateau2", "Dip", "EC50_1", "EC50_2", "nH1", "nH2"], { EC50_1: { value: 1.0, rule: "X_AT_YMID" }, EC50_2: { value: 2.0, rule: "X_AT_YMID" }, nH2: { value: 2.0, rule: "*YMAX" } }),
  "absolute-ic50-logx": prismEquation("Absolute IC50, X is log(concentration)", "Y=Bottom+(Top-Bottom)/(1+10^((LogEC50-X)*HillSlope))", ["Bottom", "Top", "LogEC50", "HillSlope"], { LogEC50: { value: 1.0, rule: "X_AT_YMID" }, HillSlope: { value: 1.0, rule: "SIGN(YatXMax - YatXMin)" } }),
  "absolute-ic50-x": prismEquation("Absolute IC50, X is concentration", "Y=Bottom+(Top-Bottom)/(1+(EC50/X)^HillSlope)", ["Bottom", "Top", "EC50", "HillSlope"], { EC50: { value: 1.0, rule: "X_AT_YMID" }, HillSlope: { value: 1.0, rule: "SIGN(YatXMax - YatXMin)" } }),
  // Ideation tranche 4 (post-2.15.2, seq 289 remainder): same import-name +
  // modelSpec-formula rule. Normalized forms are the Bottom=0/Top=100
  // curves modelSpec fits (X=0 guard is the limit of the written form).
  "agonist-3pl-normalized-logx": prismEquation("log(agonist) vs. normalized response", "Y=100/(1+10^(LogEC50-X))", ["LogEC50"], { LogEC50: { value: 1.0, rule: "X_AT_YMID" } }),
  "agonist-4pl-normalized-logx": prismEquation("log(agonist) vs. normalized response -- Variable slope", "Y=100/(1+10^((LogEC50-X)*HillSlope))", ["LogEC50", "HillSlope"], { LogEC50: { value: 1.0, rule: "X_AT_YMID" }, HillSlope: { value: 1.0, rule: "SIGN(YatXMax - YatXMin)" } }),
  "agonist-3pl-normalized-x": prismEquation("[Agonist] vs. normalized response", "Y=100/(1+EC50/X)", ["EC50"], { EC50: { value: 1.0, rule: "X_AT_YMID" } }),
  "agonist-4pl-normalized-x": prismEquation("[Agonist] vs. normalized response -- Variable slope", "Y=100/(1+(EC50/X)^HillSlope)", ["EC50", "HillSlope"], { EC50: { value: 1.0, rule: "X_AT_YMID" }, HillSlope: { value: 1.0, rule: "SIGN(YatXMax - YatXMin)" } }),
  "inhibitor-3pl-normalized-logx": prismEquation("log(inhibitor) vs. normalized response", "Y=100/(1+10^(X-LogIC50))", ["LogIC50"], { LogIC50: { value: 1.0, rule: "X_AT_YMID" } }),
  "inhibitor-4pl-normalized-logx": prismEquation("log(inhibitor) vs. normalized response -- Variable slope", "Y=100/(1+10^((X-LogIC50)*HillSlope))", ["LogIC50", "HillSlope"], { LogIC50: { value: 1.0, rule: "X_AT_YMID" }, HillSlope: { value: 1.0, rule: "SIGN(YatXMin - YatXMax)" } }),
  "inhibitor-3pl-normalized-x": prismEquation("[Inhibitor] vs. normalized response", "Y=100/(1+X/IC50)", ["IC50"], { IC50: { value: 1.0, rule: "X_AT_YMID" } }),
  "inhibitor-4pl-normalized-x": prismEquation("[Inhibitor] vs. normalized response -- Variable slope", "Y=100/(1+(X/IC50)^HillSlope)", ["IC50", "HillSlope"], { IC50: { value: 1.0, rule: "X_AT_YMID" }, HillSlope: { value: 1.0, rule: "SIGN(YatXMin - YatXMax)" } }),
  // Ideation tranche 5 (post-2.15.3, seq 289 remainder): linear-quadratic
  // cell-death family, exact modelSpec forms. A/B are killing rates
  // (modelSpec starts A=0.1, B=0.01 at every Y scale), so the *YMAX
  // multipliers are per-variant (sweep 155): fraction YMAX~1, percent
  // YMAX~100, count YMAX=Total (~10^3 nominal). One shared multiplier
  // made percent starts 10x modelSpec and count starts flat zero
  // (exp(-(A*X+B*X^2)) with A=0.01*Total). A constant-rule start still
  // needs a real-Prism read-back (owed).
  "lq-fraction-surviving": prismEquation("Linear quadratic cell death (Y is fraction of cells surviving)", "Y=exp(-(A*X+B*X^2))", ["A", "B"], { A: { value: 0.1, rule: "*YMAX" }, B: { value: 0.01, rule: "*YMAX" } }),
  "lq-percent-surviving": prismEquation("Linear quadratic survival (Y is percentage)", "Y=100*exp(-(A*X+B*X^2))", ["A", "B"], { A: { value: 0.001, rule: "*YMAX" }, B: { value: 0.0001, rule: "*YMAX" } }),
  "lq-fraction-dead": prismEquation("Linear quadratic cell death (Y is fraction of dead cells)", "Y=1-exp(-(A*X+B*X^2))", ["A", "B"], { A: { value: 0.1, rule: "*YMAX" }, B: { value: 0.01, rule: "*YMAX" } }),
  "lq-percent-dead": prismEquation("Linear quadratic survival (Y is percentage cells dead)", "Y=100*(1-exp(-(A*X+B*X^2)))", ["A", "B"], { A: { value: 0.001, rule: "*YMAX" }, B: { value: 0.0001, rule: "*YMAX" } }),
  "lq-count-alive": prismEquation("Linear quadratic survival (Y is # alive cells)", "Y=Total*exp(-(A*X+B*X^2))", ["A", "B", "Total"], { A: { value: 0.0001, rule: "*YMAX" }, B: { value: 0.00001, rule: "*YMAX" } }),
  "lq-count-dead": prismEquation("Linear quadratic survival (Y is # dead cells)", "Y=Total*(1-exp(-(A*X+B*X^2)))", ["A", "B", "Total"], { A: { value: 0.0001, rule: "*YMAX" }, B: { value: 0.00001, rule: "*YMAX" } }),
  // Ideation tranche 6 (post-2.15.4, seq 289 remainder): semilog/log-log
  // lines (exact lm forms modelSpec fits; ln() because Prism log() is
  // base-10 — CodeRabbit #456) and
  // two-site competition. FractionHi keeps the biphasic Frac *YMAX start
  // precedent — a constant 0.5 rule needs a real-Prism read-back (owed).
  // Log-Y Intercept/Slope are ln-scale/rate parameters inside exp(), so
  // they start at unit SIGN like HillSlope (sweep 155): the default
  // *YMAX start is exp(YMAX) — overflow for count/population Y — while
  // semilog-line's Intercept/Slope are Y-scale and keep *YMAX. Two-site
  // midpoints start distinct (1.1/0.9 x X_AT_YMID, Hi below Lo only for
  // the usual negative, molar-scale log-concentrations; identical at 0
  // and inverted at positive midpoints — sweep 157, biphasic/bell
  // comment above): identical midpoints make the phases identical and
  // FractionHi unidentifiable (biphasic precedent).
  // Still unwritten: centered polynomials, segmental, plateau-decay/
  // association, cumulative Gaussian, homologous, two-site-competition-x
  // — each needs Prism syntax/constant read-back before writing
  // (seq 289 remainder).
  "semilog-line": prismEquation("Semilog line -- X is log, Y is linear", "Y=Intercept+Slope*ln(X)", ["Intercept", "Slope"]),
  "semilog-y-log": prismEquation("Semilog line -- X is linear,  Y is log", "Y=exp(Intercept+Slope*X)", ["Intercept", "Slope"], { Intercept: { value: 1.0, rule: "SIGN(YatXMax - YatXMin)" }, Slope: { value: 1.0, rule: "SIGN(YatXMax - YatXMin)" } }),
  "log-log-line": prismEquation("Log-log line -- X and Y both log", "Y=exp(Intercept)*X^Slope", ["Intercept", "Slope"], { Intercept: { value: 1.0, rule: "SIGN(YatXMax - YatXMin)" }, Slope: { value: 1.0, rule: "SIGN(YatXMax - YatXMin)" } }),
  "exponential-growth-log": prismEquation("Exponential growth with log(population)", "Y=exp(Intercept+Slope*X)", ["Intercept", "Slope"], { Intercept: { value: 1.0, rule: "SIGN(YatXMax - YatXMin)" }, Slope: { value: 1.0, rule: "SIGN(YatXMax - YatXMin)" } }),
  "two-site-competition-logx": prismEquation("Two site competition", "Y=Bottom+(Top-Bottom)*(FractionHi/(1+10^(X-LogIC50Hi))+(1-FractionHi)/(1+10^(X-LogIC50Lo)))", ["Bottom", "Top", "LogIC50Hi", "LogIC50Lo", "FractionHi"], { LogIC50Hi: { value: 1.1, rule: "X_AT_YMID" }, LogIC50Lo: { value: 0.9, rule: "X_AT_YMID" } }),
};

/** Summary subcolumn shapes, by the Titer column-name suffixes the importer
 *  produces for them (src/lib/prism.ts SUBCOLUMN_SUFFIXES). A group of
 *  columns sharing a base with exactly these suffixes becomes one dataset
 *  in that dataFormat; anything else is replicates or singles. */
const SUMMARY_FORMATS: { suffixes: string[]; dataFormat: string }[] = [
  { suffixes: ["_MEAN", "_SD", "_N"], dataFormat: "y_sd_n" },
  { suffixes: ["_MEAN", "_SEM", "_N"], dataFormat: "y_se_n" },
  { suffixes: ["_MEAN", "_CV", "_N"], dataFormat: "y_cv_n" },
  { suffixes: ["_MEAN", "_SD"], dataFormat: "y_sd" },
  { suffixes: ["_MEAN", "_SE"], dataFormat: "y_se" },
  { suffixes: ["_MEAN", "_CV"], dataFormat: "y_cv" },
  // y_plus_minus and y_high_low share the importer's column names; the
  // writer emits y_plus_minus (the importer reads both back the same way).
  { suffixes: ["_MEAN", "_PLUSERROR", "_MINUSERROR"], dataFormat: "y_plus_minus" },
];

/** One Titer data column's values, as text, per row. */
interface WriteColumn {
  name: string;
  values: (string | null)[];
}

/** A dataset to emit: its title, its columns' CSV positions, and the
 *  dataFormat the importer reads back from it. */
interface WriteSet {
  title: string;
  /** Indices into the table's CSV data columns (X excluded). */
  columns: number[];
  dataFormat: string;
  /** Replicate subcolumns (y_replicates only). */
  replicatesCount?: number;
}

const csvEncode = (rows: (string | null)[][]): string =>
  rows
    .map((row) =>
      row
        .map((cell) => {
          const v = cell ?? "";
          return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
        })
        .join(","),
    )
    .join("\n") + (rows.length ? "\n" : "");

/** A dataset's positional letter for an analysis inputDataSets `idx`:
 *  A…Z, then AA, AB… — real Prism 11.2.0 rejects a numeric idx (seq 247,
 *  J6), and a naive charCode past Z emits "[", "\\", "]" instead of
 *  letters (R2-26). */
const datasetLetterIdx = (i: number): string => {
  let n = i + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

/** Split Titer Y columns into Prism datasets. `columns` are the data columns
 *  (Title and X already removed). Grouping rules, in order:
 *  0. Titer colon groups ("A:Y1"… / "A:Mean", "A:SD", "A:N"): native XY
 *     tables name subcolumns after the group, split at the LAST ":";
 *  1. summary suffix groups (`T_MEAN`/`T_SD`/`T_N` → one y_sd_n dataset);
 *  2. replicate groups (`T_1`…`T_n` → one y_replicates dataset);
 *  3. anything left is one y_single dataset per column. */
function groupDatasets(columns: WriteColumn[], format?: SummaryFormat): WriteSet[] {
  const sets: WriteSet[] = [];
  const used = new Set<number>();
  // 0. Titer colon groups: a summary set's suffixes are the summary
  // format's subcolumn labels (the same labels summary-format.ts defines);
  // replicates are "Y1"…"Yn" consecutive from 1. A lone "A:Y1" stays a
  // single, like a lone "Base_1".
  const colonSummary: { suffixes: string[]; dataFormat: string }[] = [
    { suffixes: [":Mean", ":SD", ":N"], dataFormat: "y_sd_n" },
    { suffixes: [":Mean", ":SEM", ":N"], dataFormat: "y_se_n" },
    { suffixes: [":Mean", ":CV", ":N"], dataFormat: "y_cv_n" },
    { suffixes: [":Mean", ":SD"], dataFormat: "y_sd" },
    { suffixes: [":Mean", ":SEM"], dataFormat: "y_se" },
    { suffixes: [":Mean", ":CV"], dataFormat: "y_cv" },
    { suffixes: [":Mean", ":+error", ":−error"], dataFormat: "y_plus_minus" },
    { suffixes: [":Mean", ":Upper limit", ":Lower limit"], dataFormat: "y_plus_minus" },
  ];
  for (let i = 0; i < columns.length; i++) {
    if (used.has(i)) continue;
    const sep = columns[i].name.lastIndexOf(":");
    if (sep <= 0) continue;
    const base = columns[i].name.slice(0, sep);
    const first = columns[i].name.slice(sep + 1);
    if (first === "") continue;
    let matched = false;
    for (const { suffixes, dataFormat } of colonSummary) {
      if (suffixes[0].slice(1) !== first) continue;
      const group = suffixes.map((s) => columns.findIndex((c, j) => !used.has(j) && c.name === base + s));
      if (group.every((g) => g >= 0)) {
        group.forEach((g) => used.add(g));
        sets.push({ title: base, columns: group, dataFormat });
        matched = true;
        break;
      }
    }
    if (matched) continue;
    // 0b. The model's declared format (Med #55, seq804): a renamed
    // subcolumn ("A:Average") matches no canonical suffix above, but a
    // consecutive run sharing this base at the format's width — and not
    // canonical replicate names — is the summary set.
    if (format && format !== "replicates") {
      const def = summaryFormatDef(format);
      const w = def.subcolumns.length;
      const run = columns.slice(i, i + w);
      const sameBase =
        run.length === w &&
        run.every((c, k) => !used.has(i + k) && c.name.slice(0, c.name.lastIndexOf(":")) === base);
      const replicateNamed = run.every((c, k) => c.name.slice(c.name.lastIndexOf(":") + 1) === `Y${k + 1}`);
      if (sameBase && !replicateNamed && def.dataFormat) {
        const group = run.map((_, k) => i + k);
        group.forEach((g) => used.add(g));
        sets.push({ title: base, columns: group, dataFormat: def.dataFormat });
        continue;
      }
    }
    if (first !== "Y1") continue;
    const group = [i];
    for (let n = 2; ; n++) {
      const j = columns.findIndex((c, k) => !used.has(k) && c.name === `${base}:Y${n}`);
      if (j < 0) break;
      group.push(j);
    }
    if (group.length > 1) {
      group.forEach((g) => used.add(g));
      sets.push({ title: base, columns: group, dataFormat: "y_replicates", replicatesCount: group.length });
    }
  }
  // 1. Summary groups: exact suffix sets, same base.
  for (let i = 0; i < columns.length; i++) {
    if (used.has(i)) continue;
    for (const { suffixes, dataFormat } of SUMMARY_FORMATS) {
      if (!columns[i].name.endsWith(suffixes[0])) continue;
      const base = columns[i].name.slice(0, -suffixes[0].length);
      const group = suffixes.map((s) => columns.findIndex((c, j) => !used.has(j) && c.name === base + s));
      if (group.every((g) => g >= 0)) {
        group.forEach((g) => used.add(g));
        sets.push({ title: base, columns: group, dataFormat });
        break;
      }
    }
  }
  // 2. Replicate groups: `Base_1`…`Base_n`, consecutive from 1.
  for (let i = 0; i < columns.length; i++) {
    if (used.has(i)) continue;
    const m = /^([\s\S]*)_1$/.exec(columns[i].name); // base may hold line breaks (sweep136 8c)
    if (!m) continue;
    const base = m[1];
    const group = [i];
    for (let n = 2; ; n++) {
      const j = columns.findIndex((c, k) => !used.has(k) && c.name === `${base}_${n}`);
      if (j < 0) break;
      group.push(j);
    }
    if (group.length > 1) {
      group.forEach((g) => used.add(g));
      sets.push({ title: base, columns: group, dataFormat: "y_replicates", replicatesCount: group.length });
    }
  }
  // 3. Singles, in column order.
  for (let i = 0; i < columns.length; i++) {
    if (used.has(i)) continue;
    used.add(i);
    sets.push({ title: columns[i].name, columns: [i], dataFormat: "y_single" });
  }
  sets.sort((a, b) => Math.min(...a.columns) - Math.min(...b.columns));
  return sets;
}

/** Excluded rows as Prism `cellAttributes` entries: maximal runs of
 *  consecutive rows, "N" or "N~M", each flagged EXCLUDED — the
 *  representation real Prism writes (BUG-10). Empty when nothing is
 *  excluded, so the key is omitted entirely. */
const excludedCellAttributes = (rows: Set<number> | undefined): { rows: string; attributes: string[] }[] => {
  if (!rows || rows.size === 0) return [];
  const sorted = [...rows].sort((a, b) => a - b);
  const entries: { rows: string; attributes: string[] }[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  const flush = () =>
    entries.push({ rows: start === prev ? String(start) : `${start}~${prev}`, attributes: ["EXCLUDED"] });
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === prev + 1) {
      prev = sorted[i];
      continue;
    }
    flush();
    start = prev = sorted[i];
  }
  flush();
  return entries;
};

// seq 289: firstRow is a real parameter now, not a hardcoded 0 — a
// replicate range's [firstRow, lastRow] is exactly the rows where its
// subcolumns hold values, and a wholly-blank run gets the sentinel
// firstRow -1, lastRow -1 (real Prism's rule; copy_2 violated it in 32
// of 58 grouped ranges and Prism 11 refuses the file). The string
// variant is the row-titles replicate: real files carry exactly one
// DriverReplicate there (valueType "string", decimalsLength 15).
const replicateEntry = (
  firstRow: number,
  lastRow: number,
  cellAttributes?: { rows: string; attributes: string[] }[],
  valueType: "real" | "string" = "real",
) => ({
  "@class": "DriverReplicate",
  valueType,
  commonAttributes: ["NUMERIC"],
  decimalsLength: valueType === "string" ? 15 : 1,
  significantDigitsCount: 7,
  lastRow,
  firstRow,
  ...(cellAttributes && cellAttributes.length ? { cellAttributes } : {}),
});

export async function writePrism(project: ProjectFilePayload, appVersion: string): Promise<PrismWriteResult> {
  const issues: PrismWriteIssue[] = [];
  const report: PrismWriteReport = {
    tables: [],
    analyses: [],
    analysesNotWritten: [],
    // Seq 289 remainder: graphs/layouts are never written (undocumented
    // binary blob), so every one is named in the report — collected up
    // front so even a graph under a skipped table is accounted for.
    ...collectGraphsLayoutsNotWritten(project),
    infoSheets: [],
    issues,
  };
  const zip = new JSZip();
  const setJson = (path: string, value: unknown) => zip.file(path, JSON.stringify(value, null, 2));

  const dataSheetUids: string[] = [];
  const analysisUids: string[] = [];
  const titles: Record<string, { title: string }> = {};
  // Table node id → { sheetUid, tableUid, datasetUidByTitle, datasetTitles, datasetUids }.
  // datasetUids is parallel to datasetTitles (positional) — the title-keyed
  // map collapses duplicate titles to ONE uid, and Prism then sees
  // repeated input uids (seq 247: F0's three "Y" datasets share uid
  // 02BD7CFB). Inputs are matched to datasets by position, never by title.
  const tableInfo = new Map<
    string,
    {
      sheetUid: string;
      tableUid: string;
      datasetUidByTitle: Map<string, string>;
      datasetTitles: string[];
      datasetUids: string[];
      // Per-dataset data-column indexes (X first, Title excluded) — the
      // space params.yColumn pins into, so a same-titled dataset resolves
      // by position, never by first title match (sweep 159).
      datasetColumns: number[][];
      // The .prism table format actually emitted ("multivariable" vs a
      // flattened "column", …) — MLR/correlation-matrix sheets only
      // write onto the multivariable shape (sweep 161).
      format: string;
      // Seq963 ROC split: derived Control/Patient dataset titles
      // appended to this table's written form, and the per-analysis
      // split plan (or its register reasons) computed while the
      // table was emitted — the analysis loop cannot add columns.
      rocDerivedTitles: string[];
      rocPlans: Map<string, { reasons: string[]; controlTitle?: string; patientTitle?: string; positiveLabel?: string; negativeLabel?: string; auc?: number }>;
    }
  >();

  const tables = project.rootOrder.map((id) => project.nodes[id]).filter((n) => n?.type === "table");
  if (tables.length === 0) {
    throw new Error("This project has no data tables to write — a .prism file with no tables isn't a Prism file.");
  }

  const visitedTableIds = new Set<string>();
  for (const table of tables) {
    visitedTableIds.add(table.id);
    const name = table.name;
    const displayName = `“${name}”`;
    const data = table.data;
    if (!data || data.columns.length < 2) {
      issues.push({ severity: "warning", message: `${displayName} holds no data columns; it was left out.` });
      continue;
    }
    const tableType = table.tableType ?? "column";
    // Presentation/metadata the .prism shape cannot carry is named, never
    // dropped silently: cell background colors, per-column display decimals
    // and grouped factor-C row bands stay in Titer; every value is written.
    const cellBackgroundCount = data.cellBackgrounds ? Object.keys(data.cellBackgrounds).length : 0;
    if (cellBackgroundCount > 0) {
      issues.push({
        severity: "warning",
        message: `${displayName} has ${cellBackgroundCount} cell background color${cellBackgroundCount === 1 ? "" : "s"} — cell colors are not written to .prism; every value, colored cells included, is written.`,
      });
    }
    if (data.decimals && Object.keys(data.decimals).length > 0) {
      issues.push({
        severity: "warning",
        message: `${displayName} has per-column decimal places (${Object.keys(data.decimals).join(", ")}) — display decimals are not written to .prism; values are written at full precision.`,
      });
    }
    if (data.rowGroups && data.rowGroups.length > 0) {
      issues.push({
        severity: "warning",
        message: `${displayName} has factor-C row bands (${data.rowGroups.map((g) => g.name).join(", ")}) — Titer's writer does not write row bands to .prism, so the table was written without them; re-create the bands in Prism.`,
      });
    }
    // Line breaks in a value or title are written verbatim (CSV-quoted /
    // JSON string), but Prism labels are single-line: reading the file
    // back collapses each break (and its surrounding whitespace) to one
    // space (prism.ts cleanText — Prism's own model). Name it at write
    // time so the coming-back-different value is never a surprise
    // (fuzz/770).
    // The row-title heading (columns[0]) is not written — the reader
    // restores "Title" — so its break is never counted as written
    // (Low#208); it gets its own sentence below. A value holding only
    // breaks/whitespace cleans to "" and reads back empty, not a
    // space (Low#209, prism.ts cleanText/csvCol), so blanks are named.
    const hasBreak = (v: unknown) => typeof v === "string" && /[\r\n]/.test(v);
    const breakOnly = (v: unknown) => hasBreak(v) && (v as string).replace(/\s/g, "") === "";
    if (hasBreak(data.columns[0])) {
      issues.push({
        severity: "warning",
        message: `${displayName} row-title heading has a line break — the heading is not written to .prism, so it reads back as “Title”.`,
      });
    }
    // Titles and cells read back differently when break-only: a blank
    // cell becomes empty, but the reader substitutes a fallback name
    // for a blank title ("Y" for a data set, "Imported table" for the
    // table — prism.ts). Count and report them separately so the
    // warning never claims a title reads back blank.
    const titleValues = [name, ...data.columns.slice(1)];
    const cellValues = data.rows.flat();
    const writtenValues = [...titleValues, ...cellValues];
    const breakCount = writtenValues.filter(hasBreak).length;
    const blankCells = cellValues.filter(breakOnly).length;
    const blankTitles = titleValues.filter(breakOnly).length;
    if (breakCount > 0) {
      issues.push({
        severity: "warning",
        message: `${displayName} has ${breakCount} value${breakCount === 1 ? "" : "s"} with a line break — Prism labels are single-line, so each break becomes one space when the file is read back. The breaks were written as-is.${blankCells > 0 ? ` ${blankCells} value${blankCells === 1 ? "" : "s"} holding only line breaks read${blankCells === 1 ? "s" : ""} back blank instead of a space.` : ""}${blankTitles > 0 ? ` ${blankTitles} title${blankTitles === 1 ? "" : "s"} holding only line breaks take${blankTitles === 1 ? "s" : ""} the reader's fallback name (“Y” for a data set, “Imported table” for the table) instead.` : ""}`,
      });
    }
    // A day-first date X reading has no .prism home: the dates are written
    // verbatim and the units/zero date ARE carried (dateTimeConversion
    // below), but an ambiguous slash date re-reads month-first on open.
    if (tableType === "xy" && data.xFormat === "date" && data.xConversion?.dayFirst === true) {
      issues.push({
        severity: "warning",
        message: `${displayName} reads its date X day-first — that reading is not written to .prism, so ambiguous slash dates may read month-first when the file is opened; the units and zero date are written.`,
      });
    }
    // Remaining Titer-only table state with no .prism home: a linked
    // paste's live link (values written static), a simulation spec and
    // provenance note, custom column widths, a frozen title column, an
    // SD error format (SEM is the default on open) and a custom
    // row-title heading; a computed (transform) table is written with
    // its current values as a static table. Every value is written —
    // name whichever is present so nothing vanishes unnamed. (Integer-
    // only columns and hidden row titles joined the list in the
    // round-trip audit: both editing/display state the .prism shape
    // cannot carry, and both used to vanish unnamed.)
    const droppedTableBits: string[] = [];
    if (data.linkedPaste) droppedTableBits.push("its linked-paste link (values are written as static values)");
    if (data.simulation) droppedTableBits.push("its simulation spec");
    if (data.notes) droppedTableBits.push("its provenance note");
    if (data.widths && Object.keys(data.widths).length > 0) droppedTableBits.push("custom column widths");
    if (data.freezeTitle) droppedTableBits.push("its frozen title column");
    if (data.integerColumns && Object.keys(data.integerColumns).length > 0) {
      droppedTableBits.push(`its integer-only columns (${Object.keys(data.integerColumns).join(", ")})`);
    }
    if (data.hideRowTitles) droppedTableBits.push("its hidden row titles");
    if (data.errorFormat === "sd") droppedTableBits.push("its SD error format (the SEM default applies on open)");
    // The row-title heading is not written (the reader restores "Title"):
    // named whether it lives in rowTitleHeader (the imported-heading
    // sentinel under a "Title" columns[0]) or in a renamed columns[0] —
    // the sentinel-only check used to let a renamed heading vanish
    // unnamed (mirrors the .pzfx writer).
    const rowTitleHeading = data.columns[0] === "Title" ? data.rowTitleHeader : data.columns[0];
    if (rowTitleHeading && rowTitleHeading !== "Title") {
      droppedTableBits.push(`its row-title heading “${rowTitleHeading}”`);
    }
    if (table.transform) droppedTableBits.push("its transform link (written with its current values as a static table)");
    if (droppedTableBits.length) {
      issues.push({
        severity: "warning",
        message: `${displayName} has ${droppedTableBits.join("; ")} — not written to .prism; every value is written.`,
      });
    }
    // A nested table warns only if it actually flattens (seq 303): the
    // warning lives in the format arm below, after the datasets are
    // computed — a genuine nested shape writes as format "nested" with
    // no warning at all.
    const rowCount = data.rows.length;
    const rowTitles = data.rows.map((r) => r[0]);
    const hasRowTitles = rowTitles.some((v) => v !== null && v !== "");
    const sheetUid = crypto.randomUUID().toUpperCase();
    const tableUid = crypto.randomUUID().toUpperCase();
    dataSheetUids.push(sheetUid);
    titles[sheetUid] = { title: name };

    // Columns after Title: X first for xy/survival, then Y columns.
    const allColumns: WriteColumn[] = data.columns.slice(1).map((colName, i) => ({
      name: colName,
      values: data.rows.map((r) => r[i + 1] ?? null),
    }));
    const isXY = tableType === "xy" || tableType === "survival";
    const xColumn = isXY ? allColumns[0] : null;
    const yColumns = isXY ? allColumns.slice(1) : allColumns;
    // Seq963 ROC split-on-write: Prism's ROC_CURVE reads Control-vs-
    // Patient score columns, Titer's roc-curve a truth/score pair.
    // A writable ROC on a column table therefore appends two derived
    // score columns (Control = negative-class scores, Patient =
    // positive-class scores, specimen titles) to the written table;
    // the truth/score columns stay, so nothing is lost, and the
    // analysis loop names the derived columns in the report. The
    // plan (or its register reasons) is computed here because the
    // analysis loop runs after every table is emitted.
    const rocDerivedTitles: string[] = [];
    const rocPlans = new Map<string, { reasons: string[]; controlTitle?: string; patientTitle?: string; positiveLabel?: string; negativeLabel?: string; auc?: number }>();
    for (const childId of project.childOrder[table.id] ?? []) {
      const child = project.nodes[childId];
      if (child?.type !== "analysis" || child.analysisType !== "roc-curve") continue;
      const reasons: string[] = [];
      const params = (child.analysisParams ?? {}) as Record<string, unknown>;
      if (tableType !== "column")
        reasons.push(`its table “${name}” is not a column table — only the column-table ROC shape was captured`);
      const dataNames = data.columns.slice(1);
      const truthName = typeof params.truth === "string" ? params.truth : dataNames[0];
      const scoreName = typeof params.score === "string" ? params.score : dataNames[1];
      if (params.truth !== undefined && typeof params.truth !== "string") reasons.push("its truth column is malformed");
      if (params.score !== undefined && typeof params.score !== "string") reasons.push("its score column is malformed");
      const truthIdx = truthName ? data.columns.indexOf(truthName) : -1;
      const scoreIdx = scoreName ? data.columns.indexOf(scoreName) : -1;
      if (truthIdx < 1) reasons.push(`its truth column “${String(truthName)}” is not in table “${name}”`);
      if (scoreIdx < 1) reasons.push(`its score column “${String(scoreName)}” is not in table “${name}”`);
      if (truthIdx >= 1 && truthIdx === scoreIdx) reasons.push("its truth and score columns are the same column");
      if (params.sets !== undefined) {
        if (!Array.isArray(params.sets) || !params.sets.every((x) => typeof x === "string"))
          reasons.push("its dataset list (sets) is malformed");
        else if (truthName && scoreName && (!(params.sets as string[]).includes(truthName) || !(params.sets as string[]).includes(scoreName)))
          reasons.push("its truth/score columns lie outside its dataset list (sets)");
      }
      const labelOf = (cell: string | null): string | null => {
        if (cell === null || String(cell).trim() === "") return null;
        const text = String(cell).trim();
        const n = Number(text);
        return Number.isFinite(n) ? String(n) : text;
      };
      const pairs: { label: string; score: number; text: string }[] = [];
      if (truthIdx >= 1 && scoreIdx >= 1 && truthIdx !== scoreIdx) {
        const excludedCells = new Set(data.excluded ?? []);
        data.rows.forEach((row, r) => {
          if (excludedCells.has(`${r},${truthIdx}`) || excludedCells.has(`${r},${scoreIdx}`)) return;
          const label = labelOf(row[truthIdx] ?? null);
          const raw = row[scoreIdx];
          // parseCell, as the runner reads scores (sweep 163):
          // Number() also accepts "0x10" as 16, which the runner
          // drops as text — the split must drop it too.
          const score = parseCell(raw ?? null);
          if (label !== null && score !== null) pairs.push({ label, score, text: String(raw) });
        });
      }
      const labels = [...new Set(pairs.map((x) => x.label))];
      if (reasons.length === 0 && labels.length !== 2)
        reasons.push(`its truth column holds ${labels.length} value${labels.length === 1 ? "" : "s"} with scores — ROC needs exactly two classes`);
      let positiveLabel: string | undefined;
      if (labels.length === 2) {
        if (params.positive !== undefined && typeof params.positive !== "string" && typeof params.positive !== "number")
          reasons.push("its positive value is malformed");
        else if (params.positive !== undefined) {
          positiveLabel = labelOf(String(params.positive)) ?? undefined;
          if (!positiveLabel || !labels.includes(positiveLabel))
            reasons.push(`its positive value “${String(params.positive)}” is not in the truth column`);
        } else {
          const nums = labels.map(Number);
          positiveLabel = nums.every(Number.isFinite)
            ? String(Math.max(...nums))
            : [...labels].sort().at(-1);
        }
      }
      if (reasons.length > 0 || !positiveLabel) {
        rocPlans.set(child.id, { reasons: reasons.length ? reasons : ["its ROC split could not be planned"] });
        continue;
      }
      const negativeLabel = labels.find((l) => l !== positiveLabel)!;
      const taken = new Set([...data.columns, ...rocDerivedTitles]);
      const derivedTitle = (base: string): string => {
        // Also avoid a title that dataset grouping would claim as a
        // replicate/summary base ("Control_1"/"Control:Y1" already in
        // the table would make two datasets titled "Control").
        const claimed = (title: string) =>
          taken.has(title) ||
          data.columns.some((c) => c.startsWith(`${title}_`) || c.startsWith(`${title}:`));
        let title = base;
        while (claimed(title)) title = `${title} (ROC)`;
        taken.add(title);
        return title;
      };
      const controlTitle = derivedTitle("Control");
      const patientTitle = derivedTitle("Patient");
      const controlScores = pairs.filter((x) => x.label === negativeLabel);
      const patientScores = pairs.filter((x) => x.label === positiveLabel);
      const pad = (scores: typeof pairs): (string | null)[] =>
        Array.from({ length: data.rows.length }, (_, i) => scores[i]?.text ?? null);
      yColumns.push({ name: controlTitle, values: pad(controlScores) });
      yColumns.push({ name: patientTitle, values: pad(patientScores) });
      rocDerivedTitles.push(controlTitle, patientTitle);
      const auc =
        patientScores.reduce(
          (sum, x) => sum + controlScores.reduce((s2, q) => s2 + (x.score > q.score ? 1 : x.score === q.score ? 0.5 : 0), 0),
          0,
        ) / (patientScores.length * controlScores.length);
      rocPlans.set(child.id, { reasons: [], controlTitle, patientTitle, positiveLabel, negativeLabel, auc });
    }
    // A yColumn's index in allColumns (the X column sits first for xy /
    // survival) — used to look up that column's excluded rows below.
    const yColToAll = (i: number) => (isXY ? i + 1 : i);
    // Excluded cells (BUG-10): data.excluded keys are "row,col" full-grid
    // coords (col 0 = row titles, never excluded); allColumns[i] is full
    // col i+1. Rows past the table are dropped — they can't be cells.
    const excludedByColumn = new Map<number, Set<number>>();
    for (const key of data.excluded ?? []) {
      const m = /^(\d+),(\d+)$/.exec(key);
      if (!m) continue;
      const col = Number(m[2]) - 1;
      const row = Number(m[1]);
      if (col < 0 || col >= allColumns.length || row >= rowCount) continue;
      const rows = excludedByColumn.get(col) ?? new Set<number>();
      rows.add(row);
      excludedByColumn.set(col, rows);
    }

    // CSV column order: [row titles?] + [X subcolumns] + [dataset subcolumns…].
    // The writer emits one subcolumn per dataset, except y_replicates
    // (n subcolumns) — so the CSV order follows the dataset order below.
    let format: string;
    let dataFormat: string;
    let replicatesCount: number | undefined;
    let sets: WriteSet[];
    if (tableType === "grouped") {
      format = "grouped";
      // Columns are "Group:Mean"… or "Group:Y1"… — regroup by the part before
      // the last ":". Groups are RUNS (src/lib/columns.ts `groupRuns`, split
      // at the last ":"): two same-named groups ("Group:Y1"… twice) are two
      // datasets, and merging them by name would write one 20-replicate
      // dataset whose values shift columns on read-back. A summary table
      // emits one dataset per group in its matching dataFormat (y_sd_n,
      // y_se_n, …); a replicates table one y_replicates dataset per group,
      // as before.
      const splitLast = (name: string): [string, string] => {
        const sep = name.lastIndexOf(":");
        return sep >= 0 ? [name.slice(0, sep), name.slice(sep + 1)] : [name, name];
      };
      const groups = groupRuns(
        yColumns.map((c) => c.name),
        splitLast,
      ).map((r) => ({ title: r.name, columns: r.columns }));
      // The model's format (stored, or a table of summaries' derived one)
      // is the identity; the suffixes are display text (Med #55, seq804) —
      // a renamed subcolumn ("A:Mean" → "A:Average") keeps its format.
      const declaredFormat = summaryFormatOf(data);
      const def = declaredFormat !== "replicates" ? summaryFormatDef(declaredFormat) : null;
      // A summary dataFormat only when the columns hold that width without
      // being canonical replicate names (the project reader's rule) — a
      // mismatched table writes as replicates instead of claiming a
      // format its columns don't hold.
      // Every group must hold the declared width — checking only the
      // first let a ragged later group write under a summary dataFormat
      // whose subcolumn count it does not have.
      const suffixesMatch =
        def !== null &&
        groups.length > 0 &&
        groups.every(
          (g) =>
            g.columns.length === def.subcolumns.length &&
            !g.columns.every(
              (ci, k) => yColumns[ci].name.slice(yColumns[ci].name.lastIndexOf(":") + 1) === `Y${k + 1}`,
            ),
        );
      const summaryDataFormat = suffixesMatch ? (def!.dataFormat ?? "y_replicates") : "y_replicates";
      if (def !== null && !suffixesMatch) {
        // The declared summary format's width is not what the columns
        // hold, so the table writes as replicates — name the fallback
        // instead of letting the declared format vanish silently.
        issues.push({
          severity: "warning",
          message: `${displayName} declares the ${declaredFormat} summary format, but its columns do not hold ${def.subcolumns.join("/")} — it was written as replicates (y_replicates) with all values preserved; the declared format itself is not carried.`,
        });
      }
      sets = groups.map(({ title, columns: cols }) => ({
        title,
        columns: cols,
        dataFormat: summaryDataFormat,
        ...(summaryDataFormat === "y_replicates" ? { replicatesCount: cols.length } : {}),
      }));
      dataFormat = summaryDataFormat;
      replicatesCount =
        summaryDataFormat === "y_replicates"
          ? data.groups !== undefined && data.replicates !== undefined
            ? data.replicates
            : Math.max(...sets.map((s) => s.columns.length))
          : undefined;
    } else {
      const declared = summaryFormatOf(data);
      sets = groupDatasets(yColumns, declared !== "replicates" ? declared : undefined);
      // The table's dataFormat is its datasets' format when they agree
      // (the usual case — e.g. a y_sd_n table); otherwise y_replicates
      // when any dataset replicates, else y_single.
      const uniform = sets.length > 0 && sets.every((s) => s.dataFormat === sets[0].dataFormat);
      if (tableType === "xy") {
        format = "xy";
        dataFormat = uniform
          ? sets[0].dataFormat
          : sets.some((s) => s.dataFormat === "y_replicates")
            ? "y_replicates"
            : "y_single";
        if (dataFormat === "y_replicates") {
          replicatesCount = Math.max(
            ...sets.filter((s) => s.dataFormat === "y_replicates").map((s) => s.columns.length),
          );
        }
      } else if (tableType === "survival") {
        format = "survival";
        dataFormat = "y_single";
      } else if (tableType === "contingency") {
        format = "contingency";
        dataFormat = "y_single";
      } else if (tableType === "parts-of-whole") {
        format = "parts_of_whole";
        // The table-level format is its datasets' format when they agree
        // (a y_sd_n Parts-of-Whole table declares y_sd_n, as a Column
        // table does — real Prism stores the specific statistic there);
        // otherwise y_single, and the reader names subcolumns from each
        // dataset's own format (W7/BUG-9).
        dataFormat = uniform ? sets[0].dataFormat : "y_single";
      } else if (tableType === "nested") {
        // seq 303: a genuine nested shape — every dataset a y_replicates
        // group with the same subcolumn count — writes as format "nested"
        // with replicatesCount = that count, the layout real Prism 11
        // verified in the 1.8.0 re-proof (one y_replicates dataset per
        // group; the dataset structure comes from groupDatasets above,
        // unchanged). replicatesCount comes from the emitted datasets,
        // not the model metadata, so a stale data.replicates can't
        // misdescribe the file. Anything else (summary columns, singles,
        // mixed widths) is not a nested shape Prism would read as one:
        // it flattens to Column with the seq 162 warning, as before.
        const nestedShape =
          sets.length > 0 &&
          sets.every((s) => s.dataFormat === "y_replicates") &&
          sets.every((s) => s.columns.length === sets[0].columns.length);
        if (nestedShape) {
          format = "nested";
          dataFormat = "y_replicates";
          replicatesCount = sets[0].columns.length;
        } else {
          format = "column";
          dataFormat = uniform ? sets[0].dataFormat : "y_single";
          issues.push({
            severity: "warning",
            message: `${displayName} is a Nested table — its columns do not form uniform replicate groups, so no verified .prism representation of this table exists; it was written as a Column table with all values and column names preserved; re-create the group/subgroup nesting in Prism.`,
          });
        }
      } else if (tableType === "multiple") {
        // Sweep 161: the seq701 specimen's MV table is format
        // "multivariable" / dataFormat "y_single" with one
        // VariableDataSet per variable (currentType carried below).
        // That shape only fits single-variable datasets; grouped
        // replicate/summary columns keep the seq 162 Column flattening.
        const mvShape =
          sets.length > 0 && sets.every((set) => set.dataFormat === "y_single" && set.columns.length === 1);
        if (mvShape) {
          format = "multivariable";
          dataFormat = "y_single";
        } else {
          format = "column";
          dataFormat = uniform ? sets[0].dataFormat : "y_single";
          issues.push({
            severity: "warning",
            message: `${displayName} is a Multiple variables table — its columns do not form single-variable datasets, so no verified .prism representation of this table exists; it was written as a Column table with all values and column names preserved; re-create it as a Multiple Variables table in Prism.`,
          });
        }
        // MV-only extras with no .prism home even in the multivariable
        // shape: calculated formulas (values are materialized into
        // rows), categorical level orders and the label-variable choice
        // (the label column's currentType IS written). Per-column
        // variable types ride as currentType only in the multivariable
        // shape; flattened to Column they are lost too. Name whichever
        // is present, never silently.
        const mvBits: string[] = [];
        if (data.calculated?.length) {
          mvBits.push(
            `calculated variables (${data.calculated.map((c) => c.name).join(", ")}) — their values are written, their formulas are not`,
          );
        }
        if (format !== "multivariable" && data.variableTypes && Object.keys(data.variableTypes).length > 0)
          mvBits.push("per-column variable types");
        if (data.levelOrder && Object.keys(data.levelOrder).length > 0) mvBits.push("categorical level orders");
        if (data.labelVariable) mvBits.push(`its label variable “${data.labelVariable}”`);
        if (mvBits.length) {
          issues.push({
            severity: "warning",
            message: `${displayName} is a Multiple variables table and also loses ${mvBits.join("; ")} — not written to .prism.`,
          });
        }
      } else {
        format = "column";
        dataFormat = uniform ? sets[0].dataFormat : "y_single";
        // Seq 963 round-trip: a Prism nested table imports as Column
        // (convert-back is a user step), so its nested t / nested
        // ANOVA child would have no writable shape and register
        // not-written forever. When such an analysis sits on a
        // column table whose datasets already form uniform
        // y_replicates groups — exactly the imported nested shape —
        // write the table in Prism's nested format (the seq963b
        // specimen shape) so the analysis writes with it. Named in
        // the report, never silent; a column table without a nested
        // analysis is untouched.
        // Sweep 171: only children in childOrder write — an orphaned
        // nested analysis (parentId set, absent from childOrder)
        // must not trigger the column->nested conversion.
        const childIds = new Set(project.childOrder[table.id] ?? []);
        const nestedChildren = Object.values(project.nodes).filter(
          (n) =>
            childIds.has(n.id) &&
            n.type === "analysis" &&
            n.parentId === table.id &&
            (n.analysisType === "nested-t-test" || n.analysisType === "nested-anova"),
        );
        const nestedShape =
          sets.length >= 2 &&
          sets.every((set) => set.dataFormat === "y_replicates" && set.columns.length >= 2) &&
          sets.every((set) => set.columns.length === sets[0].columns.length);
        // Sweep 170: convert only when a nested analysis would
        // actually write on the nested shape. Converting for one
        // that registers anyway (selected comparison scope, chosen
        // pairs, unresolved/duplicate sets, wrong group count,
        // uncaptured post-hoc/FDR/Dunnett control) changed the
        // table format for nothing and broke the column shape a
        // correlation-matrix on the same table needs. This mirrors
        // the nested writer's register reasons below, minus the
        // format reason the conversion itself satisfies; keep the
        // two in step.
        const nestedWouldWrite = (child: (typeof nestedChildren)[number]): boolean => {
          const params = (child.analysisParams ?? {}) as Record<string, unknown>;
          if (
            params.sets !== undefined &&
            !(Array.isArray(params.sets) && params.sets.every((x) => typeof x === "string"))
          )
            return false;
          const titles = sets.map((set) => set.title);
          const wanted =
            (params.sets as string[] | undefined) ??
            titles.filter((t) => !rocDerivedTitles.includes(t));
          const positions: number[] = [];
          for (const title of wanted) {
            const exact = titles.indexOf(title);
            const pos = exact >= 0 ? exact : titles.findIndex((t) => t.startsWith(title + ":"));
            if (pos < 0) return false;
            positions.push(pos);
          }
          if (new Set(positions).size !== positions.length) return false;
          const excludedCells = new Set(data.excluded ?? []);
          const numeric = positions.filter((pos) =>
            sets[pos].columns.some((c) =>
              (yColumns[c]?.values ?? []).some(
                (v, r) => !excludedCells.has(`${r},${c + 1}`) && parseCell(v) !== null,
              ),
            ),
          );
          if (child.analysisType === "nested-t-test") return numeric.length === 2;
          if (numeric.length < 3) return false;
          if (params.posthoc !== undefined && typeof params.posthoc !== "string") return false;
          const posthoc = typeof params.posthoc === "string" ? params.posthoc : "none";
          const scope = typeof params.comparisonScope === "string" ? params.comparisonScope : "all";
          if (scope === "selected" || (scope !== "all" && !(scope === "control" && posthoc === "dunnett")))
            return false;
          if (
            params.compared !== undefined &&
            !(Array.isArray(params.compared) && params.compared.every((x) => typeof x === "string"))
          )
            return false;
          if (Array.isArray(params.compared) && params.compared.length) return false;
          if (posthoc === "dunnett") {
            const controlTitle = typeof params.control === "string" ? params.control : undefined;
            if (!numeric.some((pos) => titles[pos] === controlTitle)) return false;
          }
          const fdrMethod = typeof params.fdrMethod === "string" ? params.fdrMethod : "bh";
          const fdrQ = typeof params.fdrQ === "number" ? params.fdrQ : 5;
          if (
            posthoc === "fdr" &&
            (!["bh", "bky", "by"].includes(fdrMethod) || !Number.isFinite(fdrQ) || fdrQ < 0.01 || fdrQ > 50)
          )
            return false;
          if (
            posthoc !== "none" &&
            posthoc !== "lsd" &&
            posthoc !== "fdr" &&
            !["tukey", "bonferroni", "sidak", "holm-sidak", "dunnett", "games-howell"].includes(posthoc)
          )
            return false;
          return true;
        };
        if (tableType === "column" && nestedShape && nestedChildren.some(nestedWouldWrite)) {
          format = "nested";
          dataFormat = "y_replicates";
          replicatesCount = sets[0].columns.length;
          // Sweep 170: name the other analyses the format change
          // registers — a correlation-matrix on this table needs
          // the column shape and will not write on the nested one.
          const brokenByFormat = Object.values(project.nodes).filter(
            (n) =>
              childIds.has(n.id) &&
              n.type === "analysis" &&
              n.parentId === table.id &&
              n.analysisType === "correlation-matrix",
          );
          issues.push({
            severity: "warning",
            message:
              `${displayName} is a Column table carrying a nested analysis — its uniform replicate groups were written in Prism's nested table format so the nested analysis writes with it (the imported-nested-table shape, seq963b).` +
              (brokenByFormat.length
                ? ` ${brokenByFormat.map((n) => `“${n.name}”`).join(", ")} (correlation-matrix) needs the column shape and will not write on the nested shape — registered not-written.`
                : ""),
          });
        }
      }
    }

    // Dataset JSONs + CSV column layout, in dataset order.
    const csvCols: (string | null)[][] = [];
    const datasetUidByTitle = new Map<string, string>();
    const datasetTitles: string[] = [];
    const setUids: string[] = [];
    let xUid: string | undefined;
    if (xColumn) {
      // A date/elapsed X column (seq 332) keeps its format in the file, so
      // a .prism round-trip preserves it. The CSV column still holds the raw
      // date/elapsed text, and the importer re-reads the format from here.
      // An elapsed X's "elapsed" format spelling is Titer's own — real
      // Prism's acceptance of it is unverified, so the round-trip pin is
      // the proof for the format string itself.
      const xIsDate = tableType === "xy" && data.xFormat === "date";
      const xIsElapsed = tableType === "xy" && data.xFormat === "elapsed";
      const xConversion: XConversion = data.xConversion ?? { units: "days" };
      const xZeroDate = xIsDate ? isoDateOf(xZeroMs(xColumn.values, xConversion)) : undefined;
      xUid = crypto.randomUUID().toUpperCase();
      setJson(`data/sets/${xUid}.json`, {
        "@class": "DataSet",
        uid: xUid,
        format: xIsDate ? "date" : xIsElapsed ? "elapsed" : "y_single",
        title: xColumn.name,
        attributes: ["DS_ATTR_X"],
        ...(xIsDate || xIsElapsed
          ? {
              dateTimeConversion: {
                units: prismUnits(xConversion.units),
                ...(xZeroDate === undefined ? {} : { zeroDate: xZeroDate }),
              },
            }
          : {}),
        replicates: [
          {
            ...replicateEntry(0, rowCount - 1, excludedCellAttributes(excludedByColumn.get(0))),
            commonAttributes: ["NUMERIC", "NOTCONV"],
          },
        ],
      });
      csvCols.push(xColumn.values);
    }
    for (const set of sets) {
      const setUid = crypto.randomUUID().toUpperCase();
      setUids.push(setUid);
      datasetTitles.push(set.title);
      datasetUidByTitle.set(set.title, setUid);
      const lastRow = rowCount - 1;
      if (set.dataFormat === "y_replicates") {
        // One replicate range per maximal run of consecutive subcolumns
        // sharing the same excluded-row set — Prism stores one replicate
        // (with its cellAttributes) per run, and a run's EXCLUDED rows
        // apply to every subcolumn it covers, so subcolumns with
        // different exclusions must not share a run (BUG-10: Ya_1+Ya_2
        // excluded at row 1, Yb_1 excluded but Yb_2 live, must not become
        // one "0~1" range with EXCLUDED row 1).
        //
        // The run ALSO breaks where the row-occupancy pattern changes
        // (seq 289): a range's [firstRow, lastRow] is exactly the rows
        // where its subcolumns hold values, so consecutive subcolumns
        // sharing the same occupied-row set form one range with
        // firstRow/lastRow = min/max of that set, and a wholly-blank set
        // gets the sentinel firstRow -1, lastRow -1. The old writer
        // emitted one range spanning all rows for every dataset, claiming
        // rows that hold no data — Prism 11 refuses the file. The two
        // splits compose (a run breaks where either pattern changes),
        // neither replaces the other.
        const isBlank = (v: string | null) => v === null || v.trim() === "";
        const keyOf = (rows: Set<number>) => [...rows].sort((a, b) => a - b).join(",");
        const runs: { start: number; end: number; key: string; rows: Set<number>; occupied: Set<number> }[] = [];
        for (let k = 0; k < set.columns.length; k++) {
          const rows = excludedByColumn.get(yColToAll(set.columns[k])) ?? new Set<number>();
          const occupied = new Set<number>();
          for (let r = 0; r < rowCount; r++) {
            if (!isBlank(yColumns[set.columns[k]].values[r])) occupied.add(r);
          }
          const key = `${keyOf(rows)}|${keyOf(occupied)}`;
          const last = runs[runs.length - 1];
          if (last && last.key === key) last.end = k;
          else runs.push({ start: k, end: k, key, rows, occupied });
        }
        setJson(`data/sets/${setUid}.json`, {
          "@class": "DataSet",
          uid: setUid,
          format: "y_replicates",
          title: set.title,
          attributes: ["DS_ATTR_Y"],
          "replicate ranges": runs.map(({ start, end, rows, occupied }) => {
            // BUG-60: `occupied` is a per-row set — spreading it into
            // Math.min/Math.max overflows the call stack above ~125k
            // occupied rows. A loop has no argument-count limit.
            let firstOccupied = -1;
            let lastOccupied = -1;
            for (const r of occupied) {
              if (firstOccupied < 0 || r < firstOccupied) firstOccupied = r;
              if (r > lastOccupied) lastOccupied = r;
            }
            return {
              range: start === end ? String(start) : `${start}~${end}`,
              replicate: replicateEntry(
                firstOccupied,
                lastOccupied,
                excludedCellAttributes(rows),
              ),
            };
          }),
        });
      } else if (format === "multivariable") {
        // Sweep 161: a multivariable dataset is a VariableDataSet
        // carrying its currentType (seq701 specimen: continuous /
        // categorical / label, isManual on a hand-set type, and the
        // real/integer/text cell counts). The stored type wins (own
        // property only — a column named "constructor" must not read
        // Object.prototype); an untyped column detects from its cells,
        // as the MV reader does. The label variable is a label
        // whatever its stored entry says.
        const values = yColumns[set.columns[0]].values;
        const stored =
          data.variableTypes && Object.hasOwn(data.variableTypes, set.title)
            ? data.variableTypes[set.title]
            : undefined;
        const currentType =
          data.labelVariable === set.title
            ? "label"
            : stored && ["continuous", "categorical", "label"].includes(stored.type)
              ? stored.type
              : detectVariableType(values);
        let realsCount = 0;
        let integersCount = 0;
        let textsCount = 0;
        for (const v of values) {
          if (v === null || String(v).trim() === "") continue;
          const n = parseCell(v);
          if (n === null) textsCount++;
          else if (Number.isInteger(n)) integersCount++;
          else realsCount++;
        }
        setJson(`data/sets/${setUid}.json`, {
          "@class": "VariableDataSet",
          $id: "sheets/data_sheet/data_table/data_set.schema.json",
          uid: setUid,
          format: set.dataFormat,
          title: set.title,
          attributes: ["DS_ATTR_Y"],
          replicates: set.columns.map((colIdx) =>
            replicateEntry(0, lastRow, excludedCellAttributes(excludedByColumn.get(yColToAll(colIdx)))),
          ),
          currentType,
          ...(stored?.manual ? { isManual: true } : {}),
          realsCount,
          integersCount,
          textsCount,
        });
      } else {
        setJson(`data/sets/${setUid}.json`, {
          "@class": "DataSet",
          uid: setUid,
          format: set.dataFormat,
          title: set.title,
          attributes: ["DS_ATTR_Y"],
          replicates: set.columns.map((colIdx) =>
            replicateEntry(0, lastRow, excludedCellAttributes(excludedByColumn.get(yColToAll(colIdx)))),
          ),
        });
      }
      for (const colIdx of set.columns) csvCols.push(yColumns[colIdx].values);
    }
    let rowTitlesUid: string | undefined;
    if (hasRowTitles) {
      rowTitlesUid = crypto.randomUUID().toUpperCase();
      setJson(`data/sets/${rowTitlesUid}.json`, {
        "@class": "DataSet",
        uid: rowTitlesUid,
        format: "text",
        title: "Row titles",
        attributes: ["DS_ATTR_RT"],
        // seq 289: real Prism files carry exactly one string
        // DriverReplicate here (firstRow 0, lastRow <last> — the
        // original's 38/38, corpus 95/95); the empty array Titer wrote
        // is a plausible unconditional-deref crash, same family as
        // BUG-20 / seq 175.
        replicates: [replicateEntry(0, rowCount - 1, undefined, "string")],
      });
    }

    // CSV: [row titles?] + [X] + [datasets in order].
    const csvRows: (string | null)[][] = Array.from({ length: rowCount }, (_, r) => [
      ...(hasRowTitles ? [rowTitles[r]] : []),
      ...csvCols.map((col) => col[r] ?? null),
    ]);
    const csvWidth = (hasRowTitles ? 1 : 0) + csvCols.length;
    zip.file(`data/tables/${tableUid}/data.csv`, csvEncode(csvRows));
    setJson(`data/tables/${tableUid}/content.json`, {
      numberOfColumns: csvWidth,
      numberOfRows: rowCount,
      version: 1,
    });
    setJson(`data/sheets/${sheetUid}/sheet.json`, {
      "@class": "DataSheet",
      // seq 302: identity fields Prism requires to list the table in the
      // navigator — without uid/$id/fenID Prism opens the file but hides
      // the data table (the table is in the file, just unreachable in the
      // UI). Values mirror the info-sheet writer: uid is the sheet id,
      // $id the data-sheet schema, fenID the sheet position (real Prism
      // files carry distinct per-sheet fenIDs; MTT note above: fenID is
      // sheet position, not class). The nested table object carries its
      // own $id, verbatim from a real Prism file.
      $id: "sheets/data_sheet/data_sheet.schema.json",
      uid: sheetUid,
      fenID: dataSheetUids.length - 1,
      title: name,
      table: {
        // BUG-20: real Prism's reader dispatches on table["@class"] and
        // dereferences it unconditionally — omitting it crashes Prism
        // 11.2.0 on open (SIGSEGV in NSDocument init). Real files write
        // "XYDataTable" for xy/survival tables, "DataTable" otherwise.
        "@class": isXY ? "XYDataTable" : "DataTable",
        $id: "sheets/data_sheet/data_table/data_table.schema.json",
        uid: tableUid,
        format,
        dataFormat,
        ...(replicatesCount !== undefined ? { replicatesCount } : {}),
        dataSets: setUids,
        ...(xUid ? { xDataSetFormat: "y_single", xDataSet: xUid } : {}),
        ...(rowTitlesUid ? { rowTitlesDataSet: rowTitlesUid } : {}),
      },
    });
    tableInfo.set(table.id, {
      sheetUid,
      tableUid,
      datasetUidByTitle,
      datasetTitles,
      datasetUids: setUids,
      datasetColumns: sets.map((s) => s.columns.map((c) => yColToAll(c))),
      format,
      rocDerivedTitles,
      rocPlans,
    });
    report.tables.push(name);
  }

  if (report.tables.length === 0) {
    throw new Error("This project has no data tables Titer can write — nothing was written.");
  }

  // Analyses: one Prism analysis per Titer node (the importer splits one
  // Prism 4PL analysis over two datasets into two Titer nodes; the writer
  // reverses per node — the report says the written file has one analysis
  // per node, not per source analysis).
  // Multiple-t-tests correction substitutions (seq 289): Prism has no
  // plain-Holm and no observed Benjamini-Hochberg fdr.test, so Holm is
  // written as Holm-Šídák and FDR as Benjamini-Krieger-Yekutieli — the
  // names are collected here and disclosed as one warning each below.
  const holmSidakWritten: string[] = [];
  const bkyWritten: string[] = [];
  // Analyses the table loop reaches (written or registered not-written) and
  // those actually written — the sweep after the loop names every analysis
  // the loop never reached (orphaned at the root, or under a table that was
  // left out) instead of dropping it silently, and reports written-but-frozen
  // sheets whose freeze state .prism cannot carry.
  const visitedAnalysisIds = new Set<string>();
  const writtenAnalysisIds = new Set<string>();
  // Seq 289: every analysis sheet gets a DISTINCT fenID, allocated here.
  // fenID is sheet position, not class (real Prism files never duplicate
  // one) — and Prism 11.2.0 SIGABRTs (uncaught ObjC exception) on Results
  // navigation when 2+ multiple-t-tests analyses share fenID 0 (Dec 4,
  // 2026, live proof: the 5-analysis file crashed 3/3, the unpaired+paired
  // pair 1x, each analysis alone computes VALID, and the same 5 analyses
  // with distinct fenIDs 2–6 open clean). Data sheets take 0..n-1 and info
  // sheets 0, 2, 4, …, so analyses take the smallest integers neither uses.
  const infoNodes = project.rootOrder.map((id) => project.nodes[id]).filter((n) => n?.type === "info");
  const usedFenIDs = new Set<number>();
  for (let i = 0; i < dataSheetUids.length; i++) usedFenIDs.add(i);
  infoNodes.forEach((_n, i) => usedFenIDs.add(i * 2));
  let nextFenID = 0;
  const allocAnalysisFenID = () => {
    while (usedFenIDs.has(nextFenID)) nextFenID++;
    const fenID = nextFenID++;
    usedFenIDs.add(fenID);
    return fenID;
  };
  const seenAnalysisIds = new Set<string>();
  for (const table of tables) {
    const info = tableInfo.get(table.id);
    const children = (project.childOrder[table.id] ?? [])
      .map((id) => project.nodes[id])
      .filter((n) => n?.type === "analysis");
    if (!info) {
      // The table was left out (no data columns): its analyses cannot be
      // written either, and are named — never silently dropped (seq 289).
      for (const node of children) {
        seenAnalysisIds.add(node.id);
        report.analysesNotWritten.push(
          `${node.name} (${node.pluginAnalysisId ?? node.analysisType} — its table “${table.name}” was not written)`,
        );
      }
      continue;
    }
    // Default inputs never include the derived ROC score columns
    // appended to the written table (seq963 split) — they are not
    // datasets the user analyzed, in ANY branch (sweep 163: the
    // exclusion used to live only in the seq963 branch, so a default
    // multiple-t-tests / one-sample / ANOVA sheet on an ROC table
    // picked up Control/Patient). Explicit sets naming them still
    // resolve — only defaults exclude them.
    const defaultDatasetEntries = info.datasetTitles
      .map((title, i) => ({ title, i }))
      .filter(({ title }) => !info.rocDerivedTitles.includes(title));
    const defaultTitles = defaultDatasetEntries.map((e) => e.title);
    for (const node of children) {
      seenAnalysisIds.add(node.id);
      visitedAnalysisIds.add(node.id);
      const params = (node.analysisParams ?? {}) as Record<string, unknown>;
      if (node.analysisType === "nonlinear-regression" && typeof params.model === "string") {
        const model = params.model as NonlinearModel;
        const equation = PRISM_EQUATION[model];
        if (!equation) {
          report.analysesNotWritten.push(
            `${node.name} (nonlinear model “${params.model}” — not yet supported in Prism)`,
          );
          continue;
        }
        const analysisUid = crypto.randomUUID().toUpperCase();
        analysisUids.push(analysisUid);
        const yTitle = typeof params.y === "string" ? params.y : undefined;
        // The importer names per-dataset nodes "<title> (<dataset>)" — the
        // Prism analysis title is the base name, so strip that suffix back
        // off on write, or the name doubles on every round trip.
        const baseName =
          yTitle && node.name.endsWith(` (${yTitle})`) ? node.name.slice(0, -(yTitle.length + 3)) : node.name;
        titles[analysisUid] = { title: baseName };
        // Input `idx` is a LETTER (A, B, C… by position), never a number:
        // real Prism 11.2.0 rejects a numeric idx with "damaged or
        // truncated" (seq 247, J6). Input uids are positional too — the
        // title-keyed map collapses duplicate titles to one uid.
        // params.y names the dataset's GROUP ("A"), but the written
        // datasets can be titled with their subcolumns ("A:Y1"…) — match
        // the group title exactly, or as the prefix before the first ":"
        // (R2-26). The matched dataset keeps its positional letter,
        // never a hardcoded "A".
        const yPos = yTitle
          ? info.datasetTitles.indexOf(yTitle) >= 0
            ? info.datasetTitles.indexOf(yTitle)
            : info.datasetTitles.findIndex((t) => t.startsWith(yTitle + ":"))
          : -1;
        const inputDataSets =
          yTitle && yPos >= 0
            ? [{ uid: info.datasetUids[yPos] ?? "", title: yTitle, idx: datasetLetterIdx(yPos) }]
            : defaultDatasetEntries.map(({ title, i }) => ({
                uid: info.datasetUids[i] ?? "",
                title,
                idx: datasetLetterIdx(i),
              }));
        const is4PLx = model === "sigmoidal-4pl-x";
        setJson(`analyses/${analysisUid}/sheet.json`, {
          "@class": "AnalysisSheet",
          analysisClass: "NONLINEAR_REGRESSION",
          // Identity fields Prism requires on an analysis sheet (seq 247,
          // L1/L2): without uid/fenID/$id/minRequiredVersion the file
          // SIGSEGVs on load. MRV is verbatim from a real NLREG sheet
          // (8.2.0.0); fenID is allocated distinct per analysis (seq 289).
          uid: analysisUid,
          fenID: allocAnalysisFenID(),
          $id: "analyses/sheet.schema.json",
          minRequiredVersion: { major: 8, minor: 2, subminor: 0, build: 0 },
          title: baseName,
          inputSheets: [{ uid: info.sheetUid, title: table.name }],
          inputDataSets,
          resultSheets: [],
          isCalculated: false,
        });
        // Variable-slope settings round-trip (Dec 25, 2026): fixed
        // parameters and one-sided bounds are Prism constraints
        // (CONST / GREATER / LESS — the exact shape the importer
        // reads back), replicates-as-means is handleReplicatesAs
        // AVERAGE, and the fit X-range is data.range. Writing
        // constraints: {} unconditionally silently dropped a fixed
        // HillSlope (and every other constraint) on the way to Prism.
        // Term names map onto the equation's parameters (the 4PL-x
        // equation names its midpoint IC50; Titer fits EC50).
        const prismTerm = (term: string): string | null => {
          if (equation.parameters.includes(term)) return term;
          const alias = term === "EC50" ? "IC50" : term === "LogEC50" ? "LogIC50" : null;
          return alias && equation.parameters.includes(alias) ? alias : null;
        };
        const constraints: Record<string, { type: string; value: number }> = {};
        const unwrittenConstraints: string[] = [];
        const fixedParams = (params.fixed ?? {}) as Record<string, unknown>;
        for (const [term, value] of Object.entries(fixedParams)) {
          const key = prismTerm(term);
          if (key && typeof value === "number" && Number.isFinite(value)) {
            constraints[key] = { type: "CONST", value };
          } else unwrittenConstraints.push(term);
        }
        const boundParams = (params.bounds ?? {}) as Record<string, unknown>;
        for (const [term, bound] of Object.entries(boundParams)) {
          const key = prismTerm(term);
          const pair = Array.isArray(bound) ? bound : [];
          const lo = typeof pair[0] === "number" && Number.isFinite(pair[0]) ? pair[0] : null;
          const hi = typeof pair[1] === "number" && Number.isFinite(pair[1]) ? pair[1] : null;
          if (!key || (lo === null && hi === null) || constraints[key]) {
            unwrittenConstraints.push(term);
          } else if (lo !== null && hi !== null) {
            // One constraint slot per parameter in the format the
            // importer reads: a two-sided bound cannot round-trip
            // whole, so it is named in the warning below instead of
            // silently keeping one side.
            unwrittenConstraints.push(term);
          } else if (lo !== null) constraints[key] = { type: "GREATER", value: lo };
          else constraints[key] = { type: "LESS", value: hi! };
        }
        const fitXMin = typeof params.fitXMin === "number" && Number.isFinite(params.fitXMin) ? params.fitXMin : undefined;
        const fitXMax = typeof params.fitXMax === "number" && Number.isFinite(params.fitXMax) ? params.fitXMax : undefined;
        setJson(`analyses/${analysisUid}/parameters.json`, {
          "@class": "AnalysisParameters",
          analysisClass: "NONLINEAR_REGRESSION",
          $id: "analyses/nonlinear_regression/parameters.schema.json",
          version: "0.0.0",
          content: {
            data: {
              handleReplicatesAs: params.replicates === "means" ? "AVERAGE" : "INDIVIDUAL",
              range: {
                minX: fitXMin !== undefined ? { enabled: true, value: fitXMin } : { enabled: false, value: "undefined" },
                maxX: fitXMax !== undefined ? { enabled: true, value: fitXMax } : { enabled: false, value: "undefined" },
              },
            },
            model: {
              equation: {
                name: equation.name,
                definition: equation.definition,
                parameters: equation.parameters,
                intermediateVariables: [],
                // Initial-value rules are REQUIRED on every equation
                // (seq 247, P2) — omitting them fails open with
                // "Cannot open file… structure has been corrupted".
                // Transforms are 4PL-x only (real file); other equations
                // never had them and O1 proved they load without.
                initialValueRules: equation.initialValueRules,
                ...(is4PLx
                  ? {
                      transforms: [
                        { name: "logIC50", definition: "log(IC50)", ciMethod: "ASYMMETRICAL" },
                        { name: "Span", definition: "Top-Bottom", ciMethod: "SYMMETRICAL" },
                      ],
                    }
                  : {}),
              },
              constraints,
              initialValues: {},
            },
            // Seq 705: the Confidence tab's CI method round-trips.
            ...(params.ciMethod === "profile" || params.ciMethod === "wald"
              ? {
                  confidence: {
                    calcCI: true,
                    calcSE: params.ciMethod === "wald",
                    ciMethod: params.ciMethod === "profile" ? "PROFILE_LIKELIHOOD" : "WALD",
                    confidenceLevel: 95.0,
                    ciOutputFormat: "RANGE",
                    calcCIForAmbiguous: false,
                    ambiguityTestMethod: "CONDITION_NUMBER",
                  },
                }
              : {}),
          },
        });
        setJson(`analyses/${analysisUid}/constants.json`, { "@class": "AnalysisConstants", version: "0.0.0" });
        report.analyses.push(node.name);
        writtenAnalysisIds.add(node.id);
        // The written .prism analysis carries the model, its input data and
        // (seq 705) the CI method only — every other wizard setting the
        // user chose is dropped. Name the non-default ones present so a
        // "written" analysis never silently loses its fitting choices.
        const nlregBits: string[] = [];
        if (typeof params.x === "string") nlregBits.push(`its X variable “${params.x}”`);
        if (Array.isArray(params.ys) && params.ys.length) nlregBits.push("its extra Y data sets");
        if (typeof params.compareWith === "string") nlregBits.push(`its comparison with “${params.compareWith}”`);
        if (typeof params.compare === "string") nlregBits.push("its curve comparison");
        if (params.interpolate === true) nlregBits.push("its interpolate-unknowns setting");
        if (typeof params.weights === "string" && params.weights !== "none") nlregBits.push(`its weights (${params.weights})`);
        if (params.weightExponent !== undefined) nlregBits.push(`its weight exponent (${String(params.weightExponent)})`);
        if (params.maxIterations !== undefined) nlregBits.push(`its maximum iterations (${String(params.maxIterations)})`);
        if (typeof params.convergence === "string" && params.convergence !== "medium") nlregBits.push(`its convergence criterion (${params.convergence})`);
        if (params.cleanedData === true) nlregBits.push("its cleaned-data table setting");
        if (params.dontFit === true) nlregBits.push("its don't-fit setting");
        if (unwrittenConstraints.length) nlregBits.push(`its constraints on ${unwrittenConstraints.join(", ")} (not representable as Prism constraints)`);
        if (params.fixedConstants && typeof params.fixedConstants === "object" && Object.keys(params.fixedConstants).length) nlregBits.push("its fixed-parameter info-constant hooks");
        if (params.boundsConstants && typeof params.boundsConstants === "object" && Object.keys(params.boundsConstants).length) nlregBits.push("its bounds info-constant hooks");
        if (typeof params.compareModel === "string") nlregBits.push("its model comparison");
        if (Array.isArray(params.compareModels) && params.compareModels.length) nlregBits.push("its model comparisons");
        if (params.centered === true) nlregBits.push("its centered-polynomial setting");
        if (typeof params.fitMethod === "string" && params.fitMethod !== "least-squares") nlregBits.push(`its fit method (${params.fitMethod})`);
        if (typeof params.difficultFitHandling === "string" && params.difficultFitHandling !== "unstable") nlregBits.push(`its difficult-fit handling (${params.difficultFitHandling})`);
        if (params.reportDependency === true) nlregBits.push("its parameter-dependency reporting");
        if (Array.isArray(params.globalY) && params.globalY.length) nlregBits.push("its shared (global) fit series");
        if (Array.isArray(params.sharedParams)) nlregBits.push("its shared-parameter choice");
        if (params.ligandConcentration !== undefined) nlregBits.push(`its ligand concentration (${String(params.ligandConcentration)})`);
        if (params.ligandKd !== undefined) nlregBits.push(`its ligand Kd (${String(params.ligandKd)})`);
        if (typeof params.ligandConcentrationConstant === "string") nlregBits.push("its ligand-concentration constant hook");
        if (typeof params.ligandKdConstant === "string") nlregBits.push("its ligand-Kd constant hook");
        if (params.fitKi === true) nlregBits.push("its Ki reporting");
        if (params.rout === true) nlregBits.push(params.q !== undefined ? `its ROUT outlier removal (q=${String(params.q)}%)` : "its ROUT outlier removal");
        if (params.ecx !== undefined) nlregBits.push(`its ECx reporting (${String(params.ecx)}%)`);
        if (typeof params.customEquation === "string") nlregBits.push("its user-defined equation text");
        if (nlregBits.length) {
          issues.push({
            severity: "warning",
            message: `“${node.name}” was written without ${nlregBits.join("; ")} — the .prism analysis carries the model and its input data only, so those settings are not written; re-apply them in Prism.`,
          });
        }
      } else if (node.analysisType === "survival") {
        const analysisUid = crypto.randomUUID().toUpperCase();
        analysisUids.push(analysisUid);
        titles[analysisUid] = { title: node.name };
        setJson(`analyses/${analysisUid}/sheet.json`, {
          "@class": "AnalysisSheet",
          analysisClass: "SURVIVAL",
          // Identity fields, verbatim from a real survival sheet
          // (MRV 0.0.0.0) — see the NLREG note above (seq 247); fenID is
          // allocated distinct per analysis (seq 289).
          uid: analysisUid,
          fenID: allocAnalysisFenID(),
          $id: "analyses/sheet.schema.json",
          minRequiredVersion: { major: 0, minor: 0, subminor: 0, build: 0 },
          title: node.name,
          inputSheets: [{ uid: info.sheetUid, title: table.name }],
          inputDataSets: defaultDatasetEntries.map(({ title, i }) => ({
            uid: info.datasetUids[i] ?? "",
            title,
            idx: datasetLetterIdx(i),
          })),
          resultSheets: [],
          isCalculated: false,
        });
        setJson(`analyses/${analysisUid}/parameters.json`, {
          "@class": "AnalysisParameters",
          analysisClass: "SURVIVAL",
          $id: "analyses/survival/parameters.schema.json",
          version: "0.0.0",
          content: {
            data: { eventCode: 1, censorCode: 0 },
            calc: {
              twoGroupsLogrankTest: true,
              twoGroupsGehanBreslowWilcoxonTest: true,
              logrankTest: true,
              logrankTestForTrend: true,
              gehanBreslowWilcoxonTest: true,
              logrankTestMethod: "RECOMMENDED",
              logrankTestForTrendMethod: "RECOMMENDED",
              tabulate: "EVENT",
              probabilityAs: "PERCENTAGE",
              ciMethod: "ASYMMETRICAL",
            },
            graph: { showCensoredSubjects: true, errorBars: "NONE" },
            output: {
              significantDigitCount: 4,
              pValueStyle: { type: "P_VALUE_STYLE_GP", decimalDigitCount: 6 },
            },
          },
        });
        setJson(`analyses/${analysisUid}/constants.json`, { "@class": "AnalysisConstants", version: "0.0.0" });
        report.analyses.push(node.name);
        writtenAnalysisIds.add(node.id);
        // The written survival analysis enables every survival test with
        // Prism's own defaults — the Titer wizard's curve-test and
        // correction choices (and any Multiple Variables time/status/group
        // variables) are not carried. Name them so the widening is never
        // silent.
        const survBits: string[] = [];
        if (typeof params.curveTest === "string") survBits.push(`its curve-test choice (${params.curveTest})`);
        if (typeof params.correction === "string") survBits.push(`its correction choice (${params.correction})`);
        if (typeof params.time === "string") survBits.push(`its follow-up-time variable “${params.time}”`);
        if (typeof params.status === "string") survBits.push(`its event-status variable “${params.status}”`);
        if (typeof params.groupBy === "string") survBits.push(`its grouping variable “${params.groupBy}”`);
        if (survBits.length) {
          issues.push({
            severity: "warning",
            message: `“${node.name}” was written with every survival test enabled — ${survBits.join("; ")} ${survBits.length === 1 ? "is" : "are"} not written to .prism, so Prism applies its own defaults on open.`,
          });
        }
      } else if (node.analysisType === "multiple-t-tests") {
        // Multiple t tests → MULTIPLE_TWO_SAMPLE_TESTS, params-only like
        // NLREG/survival: isCalculated false, resultSheets [], no
        // results.json — Prism recomputes t, df and p per row on open.
        // Params default as the runner does (multiple-t-tests.ts
        // DEFAULTS): unpaired, Gaussian, no pooled SD, Holm.
        const paired = params.paired === true;
        const gaussian = params.gaussian !== false;
        const pooledSd = params.pooledSd === true;
        const correction = typeof params.correction === "string" ? params.correction : "holm";
        const reasons: string[] = [];
        let test: string | undefined;
        if (gaussian && paired) test = "MULTIPLE_PAIRED_TWO_SAMPLE_TESTS";
        else if (gaussian && !paired && !pooledSd) test = "MULTIPLE_UNPAIRED_TWO_SAMPLE_EQUAL_SD_TESTS";
        else if (gaussian && !paired && pooledSd)
          reasons.push(
            "pooled SD across rows (one shared SD for every row) — no Prism test value was observed for the single-pooled-variance choice, and MULTIPLE_UNPAIRED_TWO_SAMPLE_EQUAL_SD_TESTS stores per-row Welch results, not pooled ones",
          );
        else if (!gaussian && paired) test = "MULTIPLE_WILCOXON_TESTS";
        else if (!gaussian && !paired) test = "MULTIPLE_MANN_WHITNEY_TESTS";
        // Prism's correction options (GraphPad Statistics Guide, "Options
        // for multiple t tests"): statistical — Holm-Šídák (recommended),
        // Šídák-Bonferroni, Bonferroni-Dunn, or none; FDR — BKY
        // (recommended), Benjamini-Hochberg, or Benjamini-Yekutieli. The
        // corpus shows only HOLM_SIDAK and BENJAMINI_KRIEGER_YEKUTIELI,
        // so Titer's Holm and Benjamini-Hochberg are written as those
        // nearest Prism methods and disclosed in the report below — never
        // silently, and never as a guessed enum. "none" has no observed
        // multipleComparisons type value (FDR and STATISTICAL only), and
        // omitting the block would let Prism apply its own default
        // correction, so it is registered, not written.
        let mcType: "STATISTICAL" | "FDR" | undefined;
        if (correction === "holm") mcType = "STATISTICAL";
        else if (correction === "fdr") mcType = "FDR";
        else if (correction === "none")
          reasons.push(
            "no correction — no multipleComparisons type value was observed for “do not correct” (FDR and STATISTICAL only)",
          );
        else reasons.push(`correction “${correction}” — unknown correction`);
        // The two compared datasets: the wizard's `sets` ([set1, set2])
        // when the table has more than two groups, else every dataset
        // (the usual two-group table). Idx is a LETTER by position among
        // ALL datasets (seq 247, J6) — real files skip letters for
        // datasets outside the analysis (Low A, High C), so the position
        // is looked up in the full list, never among the inputs.
        const setsParam =
          Array.isArray(params.sets) && params.sets.every((s) => typeof s === "string")
            ? (params.sets as string[])
            : undefined;
        const inputTitles = setsParam ?? defaultTitles;
        if (inputTitles.length !== 2) reasons.push(`needs exactly 2 input datasets, found ${inputTitles.length}`);
        const inputs: { uid: string; title: string; idx: string }[] = [];
        for (const title of inputTitles) {
          const pos = info.datasetTitles.indexOf(title);
          if (pos < 0) {
            reasons.push(`dataset “${title}” is not in table “${table.name}”`);
            continue;
          }
          inputs.push({ uid: info.datasetUids[pos] ?? "", title, idx: datasetLetterIdx(pos) });
        }
        if (inputs.length === 2 && inputs[0].uid === inputs[1].uid)
          reasons.push(`datasets “${inputTitles[0]}” and “${inputTitles[1]}” resolve to the same dataset`);
        if (reasons.length > 0) {
          report.analysesNotWritten.push(`${node.name} (multiple-t-tests — ${reasons.join("; ")})`);
          continue;
        }
        const analysisUid = crypto.randomUUID().toUpperCase();
        analysisUids.push(analysisUid);
        titles[analysisUid] = { title: node.name };
        setJson(`analyses/${analysisUid}/sheet.json`, {
          "@class": "AnalysisSheet",
          analysisClass: "MULTIPLE_TWO_SAMPLE_TESTS",
          // Identity fields, as NLREG (seq 247): fenID has no per-class
          // constant in real MTT files (18, 17, 24, 25, 19, 53, 54, 39,
          // 38, 1, 9 — sheet position, not class), so it is allocated
          // distinct per analysis (seq 289 — sharing fenID 0 across 2+
          // analyses crashes Prism 11.2.0 on Results navigation);
          // minRequiredVersion 10.0.0.0 is the majority observed value
          // (8 of 11 real files; the rest 9.0.0.0).
          uid: analysisUid,
          fenID: allocAnalysisFenID(),
          $id: "analyses/sheet.schema.json",
          minRequiredVersion: { major: 10, minor: 0, subminor: 0, build: 0 },
          title: node.name,
          inputSheets: [{ uid: info.sheetUid, title: table.name }],
          inputDataSets: inputs,
          resultSheets: [],
          isCalculated: false,
        });
        setJson(`analyses/${analysisUid}/parameters.json`, {
          "@class": "AnalysisParameters",
          $id: "analyses/multiple_two_sample_tests/parameters.schema.json",
          version: "0.0.0",
          content: {
            test,
            // The multipleComparisons block is verbatim from real files:
            // all three sub-blocks are always present and only `type`
            // selects one. discoveryLevel 1.0 and significanceLevel 0.05
            // are the uniform observed values; pValueStyle
            // FULL_SINGLE_ASTERISK is the majority (8 of 11).
            multipleComparisons: {
              type: mcType,
              statistical: {
                test: "HOLM_SIDAK",
                report: { adjustedPValues: true },
                options: { significanceLevel: 0.05 },
              },
              fdr: {
                test: "BENJAMINI_KRIEGER_YEKUTIELI",
                options: { discoveryLevel: 1.0 },
              },
              noCorrection: { options: { significanceLevel: 0.05 } },
            },
            report: { negLog10: false, negLog2: false },
            graph: { volcanoPlot: true },
            options: { swapDirection: false },
            output: {
              significantDigitCount: 4,
              pValueStyle: { type: "P_VALUE_STYLE_FULL_SINGLE_ASTERISK", decimalDigitCount: 6 },
            },
          },
        });
        setJson(`analyses/${analysisUid}/constants.json`, { "@class": "AnalysisConstants", version: "0.0.0" });
        if (mcType === "STATISTICAL") holmSidakWritten.push(node.name);
        else bkyWritten.push(node.name);
        report.analyses.push(node.name);
        writtenAnalysisIds.add(node.id);
        if (params.q !== undefined) {
          issues.push({
            severity: "warning",
            message: `“${node.name}” was written without its desired FDR q (${String(params.q)}%) — the .prism file carries the corpus discovery level instead, and Prism recomputes the q-values on open.`,
          });
        }
      } else if (node.analysisType === "linear-regression") {
        // Simple linear regression → SIMPLE_LINEAR_REGRESSION (seq 963
        // tranche): params-only like NLREG. Shape verbatim from the
        // public corpus specimen (dilution-analysis, Prism 10):
        // data.handleReplicatesAs, model.constrainLineToFixedPoint +
        // fixedPoint, calc xCI/yCI/interpolation/modelComparisonTest/
        // departureFromLinearityTest, graph + output blocks. Prism
        // offers it on XY tables only, so any other table registers.
        const reasons: string[] = [];
        if (table.tableType !== "xy") reasons.push(`its table “${table.name}” is not an XY table`);
        // Sweep 159: params.x names Multiple Variables variables — the
        // runner then fits named columns, not this XY table's X/Y datasets,
        // so writing an XY analysis would silently change the fit.
        if (params.x !== undefined)
          reasons.push(
            `its X variable ${typeof params.x === "string" ? `“${params.x}”` : "(malformed)"} — a Multiple Variables fit has no XY-table representation`,
          );
        const yTitle = typeof params.y === "string" ? params.y : undefined;
        if (params.y !== undefined && yTitle === undefined) reasons.push("its Y dataset name is malformed");
        const ysTitles =
          Array.isArray(params.ys) && params.ys.every((t) => typeof t === "string") && params.ys.length
            ? (params.ys as string[])
            : undefined;
        if (params.ys !== undefined && !(Array.isArray(params.ys) && params.ys.every((t) => typeof t === "string")))
          reasons.push("its Y dataset list (ys) is malformed");
        const resolveTitle = (title: string): number => {
          const exact = info.datasetTitles.indexOf(title);
          return exact >= 0 ? exact : info.datasetTitles.findIndex((t) => t.startsWith(title + ":"));
        };
        // Sweep 159: a yColumn pin is the dataset's identity (duplicate
        // titles resolve by position, as xyDataSetAt does in the runner);
        // an unresolvable/moved pin registers, never first-title-matches.
        const resolvePin = (): number => {
          const pin = params.yColumn;
          const colName =
            typeof pin === "number" && Number.isInteger(pin) && pin >= 1
              ? table.data?.columns[pin + 1]
              : undefined;
          const pos =
            colName !== undefined ? info.datasetColumns.findIndex((cols) => cols.includes(pin as number)) : -1;
          if (pos < 0) {
            reasons.push(`its pinned Y column (${String(pin)}) does not resolve to a dataset in table “${table.name}”`);
            return -1;
          }
          if (
            yTitle !== undefined &&
            info.datasetTitles[pos] !== yTitle &&
            colName !== yTitle &&
            !colName!.startsWith(yTitle + ":") &&
            !colName!.startsWith(yTitle + "_")
          ) {
            reasons.push(
              `its pinned Y column is now “${colName}”, not “${yTitle}” — the source column moved`,
            );
            return -1;
          }
          // xyDataSetAt's stale-column guard: a pin onto `y_1` beside a
          // bare `y` column is unresolvable unless the recorded replicate
          // extent proves the family (Low#45).
          if (yTitle !== undefined && colName === `${yTitle}_1` && table.data?.columns.slice(2).includes(yTitle)) {
            const extent = params.yReplicates;
            const validExtent =
              typeof extent === "number" &&
              Number.isInteger(extent) &&
              extent >= 2 &&
              extent <= (table.data?.columns.length ?? 1) - 1 - (pin as number);
            if (!validExtent) {
              reasons.push(
                `its pinned Y column “${colName}” beside a bare “${yTitle}” column does not resolve to a dataset`,
              );
              return -1;
            }
          }
          return pos;
        };
        // Inputs mirror the runner: ys (multi-Y) else the pinned/single y
        // else the FIRST Y dataset only — never every dataset, and zero
        // Y datasets registers instead of writing a zero-input analysis.
        let inputPositions: number[] = [];
        if (ysTitles) {
          for (const title of ysTitles) {
            const pos = resolveTitle(title);
            if (pos < 0) reasons.push(`dataset “${title}” is not in table “${table.name}”`);
            else inputPositions.push(pos);
          }
          if (new Set(inputPositions).size !== inputPositions.length)
            reasons.push("its Y dataset list resolves to the same dataset more than once");
        } else if (params.yColumn !== undefined) {
          const pos = resolvePin();
          if (pos >= 0) inputPositions = [pos];
        } else if (yTitle !== undefined) {
          const pos = resolveTitle(yTitle);
          if (pos < 0) reasons.push(`dataset “${yTitle}” is not in table “${table.name}”`);
          else inputPositions = [pos];
        } else if (info.datasetTitles.length > 0) {
          inputPositions = [0];
        } else {
          reasons.push(`table “${table.name}” has no Y datasets`);
        }
        // Sweep 159: fixedPoint wins over forceOrigin (runner
        // fixedPointOf); a present-but-non-finite/missing coordinate or
        // interpolation value registers — never invented 0, never JSON
        // null from NaN/Infinity.
        let fixed: { x: number; y: number } | undefined;
        if (params.fixedPoint !== undefined) {
          const fp = params.fixedPoint as { x?: unknown; y?: unknown } | null;
          if (fp && typeof fp === "object" && Number.isFinite(fp.x) && Number.isFinite(fp.y))
            fixed = { x: fp.x as number, y: fp.y as number };
          else reasons.push("its fixed point needs finite X and Y values");
        } else if (params.forceOrigin === true) {
          fixed = { x: 0, y: 0 };
        }
        if (params.interpolateX !== undefined && !Number.isFinite(params.interpolateX))
          reasons.push("its X interpolation value is not a finite number");
        if (params.interpolateY !== undefined && !Number.isFinite(params.interpolateY))
          reasons.push("its Y interpolation value is not a finite number");
        if (reasons.length > 0) {
          report.analysesNotWritten.push(`${node.name} (linear-regression — ${reasons.join("; ")})`);
          continue;
        }
        const baseName =
          !ysTitles && yTitle && node.name.endsWith(` (${yTitle})`)
            ? node.name.slice(0, -(yTitle.length + 3))
            : node.name;
        const inputs = inputPositions.map((pos) => ({
          uid: info.datasetUids[pos] ?? "",
          title: info.datasetTitles[pos],
          idx: datasetLetterIdx(pos),
        }));
        const analysisUid = crypto.randomUUID().toUpperCase();
        analysisUids.push(analysisUid);
        titles[analysisUid] = { title: baseName };
        setJson(`analyses/${analysisUid}/sheet.json`, {
          "@class": "AnalysisSheet",
          analysisClass: "SIMPLE_LINEAR_REGRESSION",
          uid: analysisUid,
          fenID: allocAnalysisFenID(),
          $id: "analyses/sheet.schema.json",
          minRequiredVersion: { major: 0, minor: 0, subminor: 0, build: 0 },
          title: baseName,
          inputSheets: [{ uid: info.sheetUid, title: table.name }],
          inputDataSets: inputs,
          resultSheets: [],
          isCalculated: false,
        });
        setJson(`analyses/${analysisUid}/parameters.json`, {
          "@class": "AnalysisParameters",
          $id: "analyses/simple_linear_regression/parameters.schema.json",
          version: "0.0.0",
          analysisClass: "SIMPLE_LINEAR_REGRESSION",
          content: {
            data: { handleReplicatesAs: params.replicates === "means" ? "AVERAGE" : "INDIVIDUAL" },
            model: {
              constrainLineToFixedPoint: fixed !== undefined,
              fixedPoint: fixed ?? { x: 0, y: 0 },
            },
            calc: {
              xCI: {
                enabled: Number.isFinite(params.interpolateY),
                y: Number.isFinite(params.interpolateY) ? (params.interpolateY as number) : 0,
              },
              yCI: {
                enabled: Number.isFinite(params.interpolateX),
                x: Number.isFinite(params.interpolateX) ? (params.interpolateX as number) : 0,
              },
              interpolation: false,
              modelComparisonTest: false,
              departureFromLinearityTest: params.runsTest === true,
            },
            graph: {
              residualPlot: false,
              regressionLineRange: {
                minX: { isAuto: true, value: 0 },
                maxX: { isAuto: true, value: 0 },
              },
              regressionLineBands: { type: "NONE", level: 95.0 },
            },
            output: {
              significantDigitCount: 4,
              pValueStyle: { type: "P_VALUE_STYLE_GP", decimalDigitCount: 6 },
            },
          },
        });
        setJson(`analyses/${analysisUid}/constants.json`, { "@class": "AnalysisConstants", version: "0.0.0" });
        report.analyses.push(node.name);
        writtenAnalysisIds.add(node.id);
        // Sweep 159: weights / slope comparison have no written
        // representation — name them (as the NLREG branch does) instead
        // of silently dropping the fitting choices.
        const linregBits: string[] = [];
        if (params.weights !== undefined && params.weights !== "none")
          linregBits.push(`its weights (${String(params.weights)})`);
        if (params.compareSlopes !== undefined && params.compareSlopes !== false)
          linregBits.push("its slope comparison");
        if (linregBits.length) {
          issues.push({
            severity: "warning",
            message: `“${node.name}” was written without ${linregBits.join("; ")} — the .prism analysis carries its input data and line constraint only, so those settings are not written; re-apply them in Prism.`,
          });
        }
      } else if (node.analysisType === "compare-two-groups") {
        // Compare two groups → T_TESTS_AND_NONPARAMETRIC (seq 963
        // tranche): design enum is the reverse of the import mapping;
        // parameters block verbatim from the public corpus specimen
        // (figure-s6 paired t test, Prism 10). swapDirection false:
        // Titer's sets order is first − second and Prism must present
        // the same sign (import flips when swapDirection is true).
        // One-tailed, ratio/lognormal, Bayes/TOST and Multiple
        // Variables response/groupBy have no observed corpus value —
        // registered, never guessed.
        const paired = params.paired === true;
        const gaussian = params.gaussian !== false;
        const equalVariance = params.equalVariance !== false;
        const reasons: string[] = [];
        let design: string | undefined;
        if (gaussian && paired) design = "PAIRED_T_TEST";
        else if (gaussian && !paired) design = equalVariance ? "UNPAIRED_T_TEST" : "WELCH_T_TEST";
        else if (!gaussian && paired) design = "WILCOXON_TEST";
        else design = "MANN_WHITNEY_TEST";
        if (typeof params.tails === "string" && params.tails !== "two-sided")
          reasons.push(`its one-tailed P value (${params.tails}) — no one-tailed pValueTailType value was observed in the corpus`);
        // Sweep 159: gate each extra on the runner's applicability, so an
        // inert flag (ratio unpaired/non-Gaussian, lognormal
        // paired/non-Gaussian, Bayes outside pooled-Student two-sided,
        // TOST non-Gaussian) does not over-refuse a writable analysis.
        const twoSided = params.tails === undefined || params.tails === "two-sided";
        if (params.ratio === true && paired && gaussian)
          reasons.push("its ratio (log-transformed) comparison");
        if (params.lognormal === true && !paired && gaussian)
          reasons.push("its lognormal (geometric-mean) comparison");
        if (params.bayesFactor === true && gaussian && twoSided && (paired || equalVariance))
          reasons.push("its Bayes factor reporting");
        if (
          (params.equivalenceLower !== undefined || params.equivalenceUpper !== undefined) &&
          gaussian
        )
          reasons.push("its TOST equivalence bounds");
        if (typeof params.response === "string" || typeof params.groupBy === "string")
          reasons.push("its Multiple Variables response/grouping variables");
        // Sweep 159: a malformed sets list registers — silently falling
        // back to the first two datasets could compare the wrong groups.
        const setsMalformed =
          params.sets !== undefined &&
          !(Array.isArray(params.sets) && params.sets.every((x) => typeof x === "string"));
        if (setsMalformed) reasons.push("its dataset list (sets) is malformed");
        const setsParam =
          Array.isArray(params.sets) && params.sets.every((x) => typeof x === "string")
            ? (params.sets as string[])
            : undefined;
        const inputTitles = setsMalformed ? [] : (setsParam ?? defaultTitles.slice(0, 2));
        if (!setsMalformed && inputTitles.length !== 2)
          reasons.push(`needs exactly 2 input datasets, found ${inputTitles.length}`);
        const inputs: { uid: string; title: string; idx: string }[] = [];
        for (const title of inputTitles) {
          const pos = info.datasetTitles.indexOf(title);
          if (pos < 0) {
            reasons.push(`dataset “${title}” is not in table “${table.name}”`);
            continue;
          }
          inputs.push({ uid: info.datasetUids[pos] ?? "", title, idx: datasetLetterIdx(pos) });
        }
        if (inputs.length === 2 && inputs[0].uid === inputs[1].uid)
          reasons.push(`datasets “${inputTitles[0]}” and “${inputTitles[1]}” resolve to the same dataset`);
        if (reasons.length > 0) {
          report.analysesNotWritten.push(`${node.name} (compare-two-groups — ${reasons.join("; ")})`);
          continue;
        }
        const analysisUid = crypto.randomUUID().toUpperCase();
        analysisUids.push(analysisUid);
        titles[analysisUid] = { title: node.name };
        setJson(`analyses/${analysisUid}/sheet.json`, {
          "@class": "AnalysisSheet",
          analysisClass: "T_TESTS_AND_NONPARAMETRIC",
          uid: analysisUid,
          fenID: allocAnalysisFenID(),
          $id: "analyses/sheet.schema.json",
          minRequiredVersion: { major: 0, minor: 0, subminor: 0, build: 0 },
          title: node.name,
          inputSheets: [{ uid: info.sheetUid, title: table.name }],
          inputDataSets: inputs,
          resultSheets: [],
          isCalculated: false,
        });
        setJson(`analyses/${analysisUid}/parameters.json`, {
          "@class": "AnalysisParameters",
          $id: "analyses/two_sample_tests/parameters.schema.json",
          version: "0.0.0",
          analysisClass: "T_TESTS_AND_NONPARAMETRIC",
          content: {
            experimentalDesign: design,
            calc: {
              modelComparisonAIC: false,
              ciOfDifferenceBetweenMedians: false,
              ciOfMedianOfDifferences: false,
              usePrattMethod: false,
            },
            residuals: {
              diagnostics: { normalityTests: false },
              graphs: {
                residualsPlot: false,
                homoscedasticityPlot: false,
                qqPlot: false,
                heatMapPlot: false,
              },
            },
            report: {
              descriptiveStatistics: true,
              // Runner default is true and the importer reads absent as
              // false — write it explicitly (sweep 159).
              effectSizes: params.effectSizes !== false,
            },
            graph: { differences: false, correlation: false, ranks: false, confidenceInterval: false },
            options: {
              swapDirection: false,
              pValueTailType: "P_VALUE_TWO_TAILED",
              significanceLevel: 0.05,
            },
            output: {
              significantDigitCount: 4,
              pValueStyle: { type: "P_VALUE_STYLE_GP", decimalDigitCount: 6 },
            },
          },
        });
        setJson(`analyses/${analysisUid}/constants.json`, { "@class": "AnalysisConstants", version: "0.0.0" });
        report.analyses.push(node.name);
        writtenAnalysisIds.add(node.id);
      } else if (
        node.analysisType === "anova" ||
        node.analysisType === "kruskal-wallis" ||
        node.analysisType === "one-sample-t"
      ) {
        // One-way ANOVA / Kruskal–Wallis → ONE_WAY_ANOVA and one-sample
        // t / Wilcoxon → ONE_SAMPLE_TESTS (seq 963 tranche): params-only
        // like the tranches above, shapes verbatim from the synthetic
        // Prism 11.2 specimens in qa/prism-11/seq701 (ordinary /
        // Brown-Forsythe / Kruskal-Wallis sheets with Tukey / Dunnett T3
        // / Dunn post-tests; one-sample t and Wilcoxon sheets). The
        // post-hoc enum is the reverse of the import mapping; anything
        // with no observed corpus value (lognormal/trend ANOVA, Dunn
        // correction variants, one-tailed / lognormal / Bayes / TOST
        // one-sample) registers, never guesses.
        const kind = node.analysisType;
        const reasons: string[] = [];
        // Sweep 160: a malformed sets list registers — silently using
        // every dataset could compare the wrong groups (compare branch).
        const setsMalformed =
          params.sets !== undefined &&
          !(Array.isArray(params.sets) && params.sets.every((x) => typeof x === "string"));
        if (setsMalformed) reasons.push("its dataset list (sets) is malformed");
        const setsParam =
          Array.isArray(params.sets) && params.sets.every((x) => typeof x === "string")
            ? (params.sets as string[])
            : undefined;
        const inputTitles = setsMalformed ? [] : (setsParam ?? defaultTitles);
        const minSets = kind === "one-sample-t" ? 1 : 2;
        if (!setsMalformed && inputTitles.length < minSets)
          reasons.push(`needs at least ${minSets} input dataset${minSets === 1 ? "" : "s"}, found ${inputTitles.length}`);
        const inputs: { uid: string; title: string; idx: string; pos: number }[] = [];
        for (const title of inputTitles) {
          const pos =
            info.datasetTitles.indexOf(title) >= 0
              ? info.datasetTitles.indexOf(title)
              : info.datasetTitles.findIndex((t) => t.startsWith(title + ":"));
          if (pos < 0) {
            reasons.push(`dataset “${title}” is not in table “${table.name}”`);
            continue;
          }
          inputs.push({ uid: info.datasetUids[pos] ?? "", title: info.datasetTitles[pos], idx: datasetLetterIdx(pos), pos });
        }
        if (new Set(inputs.map((i) => i.uid)).size !== inputs.length)
          reasons.push("two of its data sets resolve to the same dataset");
        const colOf = (i: { uid: string; title: string; pos: number }) => ({
          col: { idx: i.pos, title: i.title, uid: i.uid },
        });
        let design: string | undefined;
        let postTests: Record<string, unknown> | undefined;
        if (kind === "one-sample-t") {
          const hypothetical = typeof params.hypotheticalValue === "number" ? params.hypotheticalValue : 0;
          if (params.hypotheticalValue !== undefined && typeof params.hypotheticalValue !== "number")
            reasons.push("its hypothetical value is not a number");
          else if (!Number.isFinite(hypothetical))
            reasons.push("its hypothetical value is not a finite number");
          if (typeof params.tails === "string" && params.tails !== "two-sided")
            reasons.push(`its one-tailed P value (${params.tails}) — no one-tailed value was observed in the corpus`);
          // Sweep 160: the runner gates lognormal/Bayes/TOST on the
          // Gaussian test, so they are inert on a Wilcoxon sheet.
          const gaussian = params.gaussian !== false;
          if (params.lognormal === true && gaussian) reasons.push("its lognormal (geometric-mean) test");
          if (params.bayesFactor === true && gaussian) reasons.push("its Bayes factor reporting");
          if (
            (params.equivalenceLower !== undefined || params.equivalenceUpper !== undefined) &&
            gaussian
          )
            reasons.push("its TOST equivalence bounds");
          if (typeof params.response === "string" || typeof params.groupBy === "string")
            reasons.push("its Multiple Variables response/grouping variables");
          design = params.gaussian === false ? "WILCOXON_SIGNED_RANK_TEST" : "ONE_SAMPLE_T_TEST";
          if (reasons.length > 0) {
            report.analysesNotWritten.push(`${node.name} (${kind} — ${reasons.join("; ")})`);
            continue;
          }
          const analysisUid = crypto.randomUUID().toUpperCase();
          analysisUids.push(analysisUid);
          titles[analysisUid] = { title: node.name };
          setJson(`analyses/${analysisUid}/sheet.json`, {
            "@class": "AnalysisSheet",
            analysisClass: "ONE_SAMPLE_TESTS",
            uid: analysisUid,
            fenID: allocAnalysisFenID(),
            $id: "analyses/sheet.schema.json",
            minRequiredVersion: { major: 8, minor: 0, subminor: 0, build: 0 },
            title: node.name,
            inputSheets: [{ uid: info.sheetUid, title: table.name }],
            inputDataSets: inputs.map(({ uid, title, idx }) => ({ uid, title, idx })),
            resultSheets: [],
            isCalculated: false,
          });
          setJson(`analyses/${analysisUid}/parameters.json`, {
            "@class": "AnalysisParameters",
            $id: "analyses/one_sample_tests/parameters.schema.json",
            version: "0.0.0",
            analysisClass: "ONE_SAMPLE_TESTS",
            content: {
              data: { handleReplicatesAs: "AVERAGE" },
              experimentalDesign: design,
              calc: {
                hypotheticalValue: hypothetical,
                ciOfDifferenceBetweenMedians: false,
                usePrattMethod: false,
              },
              options: { significanceLevel: 0.05 },
              output: {
                significantDigitCount: 4,
                pValueStyle: { type: "P_VALUE_STYLE_GP", decimalDigitCount: 6 },
              },
            },
          });
          setJson(`analyses/${analysisUid}/constants.json`, { "@class": "AnalysisConstants", version: "0.0.0" });
          report.analyses.push(node.name);
          writtenAnalysisIds.add(node.id);
          continue;
        }
        // anova / kruskal-wallis share the ONE_WAY_ANOVA sheet.
        if (params.posthoc !== undefined && typeof params.posthoc !== "string")
          reasons.push("its post-hoc test is malformed");
        const posthoc = typeof params.posthoc === "string" ? params.posthoc : "none";
        if (kind === "anova") {
          if (params.lognormal === true) reasons.push("its lognormal (geometric-mean) ANOVA");
          if (params.trend === true) reasons.push("its test for linear trend");
          design = params.equalSd === false ? "BROWN_FORSYTHE_ANOVA" : "ORDINARY_ANOVA";
        } else {
          design = "KRUSKAL_WALLIS_TEST";
          if (posthoc === "dunn-sidak" || posthoc === "dunn-holm-sidak")
            reasons.push(`its Dunn correction variant (${posthoc}) — only plain Dunn was observed in the corpus`);
        }
        // Sweep 160: a post-hoc from the other kind's list (ANOVA_POSTHOCS
        // vs RANK_POSTHOCS) registers instead of writing the wrong test,
        // and Games-Howell / Dunnett's T3 assume unequal SDs — the runner
        // refuses them on the ordinary ANOVA, so register that too.
        if (kind === "anova" && ["dunn", "dunn-sidak", "dunn-holm-sidak"].includes(posthoc))
          reasons.push(`post-hoc test “${posthoc}” is a Kruskal–Wallis post-hoc, not an ANOVA one`);
        if (
          kind === "kruskal-wallis" &&
          ["tukey", "bonferroni", "sidak", "holm-sidak", "lsd", "dunnett", "games-howell", "t3", "fdr"].includes(posthoc)
        )
          reasons.push(`post-hoc test “${posthoc}” is an ANOVA post-hoc, not a Kruskal–Wallis one`);
        if (kind === "anova" && (posthoc === "t3" || posthoc === "games-howell") && params.equalSd !== false)
          reasons.push(
            `its ${posthoc === "t3" ? "Dunnett's T3" : "Games-Howell"} comparisons assume unequal SDs (equalSd is not false)`,
          );
        const statisticalTest: Record<string, string> = {
          tukey: "TUKEY",
          bonferroni: "BONFERRONI",
          sidak: "BONFERRONI_SIDAK",
          "holm-sidak": "HOLM_SIDAK",
          dunnett: "DUNNETT",
          t3: "DUNNET_T3",
          "games-howell": "GAMES_HOWELL",
          dunn: "DUNN",
        };
        const mcBlock = (type: string, test: string) => ({
          type,
          statistical: {
            test,
            report: { adjustedPValues: true },
            options: { significanceLevel: 0.05 },
          },
          fdr: {
            test: type === "FDR" ? "BENJAMINI_HOCHBERG" : "BENJAMINI_KRIEGER_YEKUTIELI",
            options: { discoveryLevel: 0.05 },
          },
          noCorrection: { options: { significanceLevel: 0.05 } },
        });
        if (
          params.compared !== undefined &&
          !(Array.isArray(params.compared) && params.compared.every((x) => typeof x === "string"))
        )
          reasons.push("its chosen comparison pairs (compared) are malformed");
        const compared =
          Array.isArray(params.compared) && params.compared.every((x) => typeof x === "string")
            ? (params.compared as string[])
            : undefined;
        // PAIR_CORRECTIONS (src/stats/types.ts): the only post-hocs whose
        // runner honours chosen pairs; the rest compare every pair (or,
        // for Dunnett, against the control) and ignore `compared`.
        const pairCorrections = ["bonferroni", "sidak", "holm-sidak", "lsd", "fdr"];
        const controlTitle = typeof params.control === "string" ? params.control : undefined;
        if (posthoc === "none") {
          postTests = {
            type: "NO_TESTS",
            pairwiseTests: {
              pairwiseDesign: {
                type: "NO_TESTS",
                ...(inputs[0] ? { controlID: colOf(inputs[0]) } : {}),
                selectedPairIDList: [],
              },
              multipleComparisons: mcBlock("STATISTICAL", kind === "kruskal-wallis" ? "DUNN" : "TUKEY"),
              graph: { differences: false, confidenceIntervals: false },
              options: { swapDirection: false },
            },
          };
        } else if (posthoc === "lsd" || posthoc === "fdr" || Object.hasOwn(statisticalTest, posthoc)) {
          let pairwiseDesign: Record<string, unknown> = {
            type: "ALL_VS_ALL",
            ...(inputs[0] ? { controlID: colOf(inputs[0]) } : {}),
            selectedPairIDList: [],
          };
          if (posthoc === "dunnett") {
            const control = inputs.find((i) => i.title === controlTitle || i.title.startsWith((controlTitle ?? "") + ":"));
            if (!controlTitle || !control) reasons.push("its Dunnett control group is not among its data sets");
            else pairwiseDesign = { type: "ALL_VS_CONTROL", controlID: colOf(control), selectedPairIDList: [] };
          } else if (compared?.length && pairCorrections.includes(posthoc)) {
            const pairs: { first: unknown; second: unknown }[] = [];
            for (const key of compared) {
              // Canonical pairKey is NUL-joined (columns.ts); a key that
              // does not split into exactly two names is malformed and
              // registers below via the not-among-its-data-sets reason.
              const parts = pairOf(key);
              const [a, b] = parts.length === 2 ? parts : [undefined, undefined];
              const ia = inputs.find((i) => i.title === a || i.title.startsWith((a ?? "") + ":"));
              const ib = inputs.find((i) => i.title === b || i.title.startsWith((b ?? "") + ":"));
              if (!ia || !ib || ia.uid === ib.uid) {
                reasons.push(`compared pair “${a}” / “${b}” is not among its data sets`);
                continue;
              }
              pairs.push({ first: colOf(ia), second: colOf(ib) });
            }
            pairwiseDesign = {
              type: "SELECTED_PAIRS",
              ...(inputs[0] ? { controlID: colOf(inputs[0]) } : {}),
              selectedPairIDList: pairs,
            };
          }
          postTests = {
            type: "PAIRWISE_TESTS",
            pairwiseTests: {
              pairwiseDesign,
              multipleComparisons:
                posthoc === "lsd"
                  ? mcBlock("NO_CORRECTION", "TUKEY")
                  : posthoc === "fdr"
                    ? mcBlock("FDR", "TUKEY")
                    : mcBlock("STATISTICAL", statisticalTest[posthoc]),
              graph: { differences: false, confidenceIntervals: false },
              options: { swapDirection: false },
            },
          };
        } else if (posthoc !== "dunn-sidak" && posthoc !== "dunn-holm-sidak") {
          reasons.push(`post-hoc test “${posthoc}” — no Prism value was observed for it`);
        }
        if (reasons.length > 0) {
          report.analysesNotWritten.push(`${node.name} (${kind} — ${reasons.join("; ")})`);
          continue;
        }
        const analysisUid = crypto.randomUUID().toUpperCase();
        analysisUids.push(analysisUid);
        titles[analysisUid] = { title: node.name };
        setJson(`analyses/${analysisUid}/sheet.json`, {
          "@class": "AnalysisSheet",
          analysisClass: "ONE_WAY_ANOVA",
          uid: analysisUid,
          fenID: allocAnalysisFenID(),
          $id: "analyses/sheet.schema.json",
          // Specimen MRVs: ordinary/Kruskal 6.0.0.0, Brown-Forsythe 8.0.0.0.
          minRequiredVersion:
            design === "BROWN_FORSYTHE_ANOVA"
              ? { major: 8, minor: 0, subminor: 0, build: 0 }
              : { major: 6, minor: 0, subminor: 0, build: 0 },
          title: node.name,
          inputSheets: [{ uid: info.sheetUid, title: table.name }],
          inputDataSets: inputs.map(({ uid, title, idx }) => ({ uid, title, idx })),
          resultSheets: [],
          isCalculated: false,
        });
        setJson(`analyses/${analysisUid}/parameters.json`, {
          "@class": "AnalysisParameters",
          $id: "analyses/one_way_anova/parameters.schema.json",
          version: "0.0.2",
          analysisClass: "ONE_WAY_ANOVA",
          content: {
            experimentalDesign: design,
            calc: { modelComparisonAIC: false },
            repeatedMeasures: {
              method: "OPTIONAL",
              dfMethod: "LEGACY",
              assumeSphericity: false,
              zeroRandomEffect: "DO_NOT_OMIT_FROM_MODEL",
              useInitialValuesFromGLM: true,
              removeNonPositiveRandomEffects: false,
            },
            postTests,
            residuals: {
              diagnostics: { normalityTests: false, heteroscedasticityTests: true },
              graphs: {
                residualsPlot: false,
                homoscedasticityPlot: false,
                qqPlot: false,
                heatMapPlot: false,
              },
            },
            report: {
              descriptiveStatistics: false,
              goodnessOfFit: false,
              // Runner default is true and the wizard never emits it —
              // write it explicitly (sweep 160, mirrors compare).
              effectSizes: params.effectSizes !== false,
            },
            graph: { ranks: false },
            output: {
              significantDigitCount: 4,
              pValueStyle: { type: "P_VALUE_STYLE_GP", decimalDigitCount: 6 },
            },
          },
        });
        setJson(`analyses/${analysisUid}/constants.json`, { "@class": "AnalysisConstants", version: "0.0.0" });
        report.analyses.push(node.name);
        writtenAnalysisIds.add(node.id);
      } else if (
        node.analysisType === "two-way-anova" ||
        node.analysisType === "chi-square" ||
        node.analysisType === "correlation" ||
        node.analysisType === "correlation-matrix" ||
        node.analysisType === "multiple-regression" ||
        node.analysisType === "multiple-logistic-regression" ||
        node.analysisType === "descriptive-statistics" ||
        node.analysisType === "roc-curve" ||
        node.analysisType === "nested-t-test" ||
        node.analysisType === "nested-anova" ||
        node.analysisType === "bland-altman" ||
        node.analysisType === "deming-regression" ||
        node.analysisType === "area-under-curve"
      ) {
        // Seq 963 tranches: two-way ANOVA (TWO_WAY_ANOVA),
        // contingency (CONTINGENCY_TABLE), correlation (CORRELATION),
        // multiple linear regression (MULTIPLE_LINEAR_REGRESSION),
        // descriptive statistics (DESCRIPTIVE_STATISTICS) and ROC
        // (ROC_CURVE), params-only like the tranches above, shapes
        // verbatim from the synthetic Prism 11.2 specimens in
        // qa/prism-11/seq701 and qa/prism-11/seq963 (descriptive
        // defaults + all-options, ROC control/patient + swapped/
        // fraction, Spearman control-vs-all, Yates, trend, RM
        // two-way rows-matched; seq963b addendum: descriptive on
        // grouped/XY/nested, ROC on grouped, RM post-tests, nested
        // t / nested ANOVA). Anything with no observed corpus
        // value (nonparametric two-way, Kendall — which does not
        // exist in Prism 11.2 — categorical predictors, cells/
        // marginal-mean post-hoc targets, selected-pairs two-way
        // or nested comparisons, descriptive SUB_COLUMN/COLUMN
        // semantics, ROC Wilson/Clopper-Pearson writing)
        // registers, never guesses.
        const kind = node.analysisType;
        const reasons: string[] = [];
        const resolveSet = (title: string): number => {
          const exact = info.datasetTitles.indexOf(title);
          if (exact >= 0) return exact;
          const prefixed = info.datasetTitles.findIndex((t) => t.startsWith(title + ":"));
          if (prefixed >= 0) return prefixed;
          // Sweep 170: no subcolumn fallback here. "Alpha_1" naming a
          // replicate group "Alpha" silently widened correlation /
          // two-way / contingency / nested / multiple-regression
          // inputs from one subcolumn to the whole dataset. The one
          // legitimate collapse — descriptive statistics, whose
          // imported sets name every subcolumn — strips the suffix
          // itself below before resolving, so it still works; every
          // other kind registers the subcolumn name not-written.
          return -1;
        };
        const inputOf = (pos: number): { uid: string; title: string; idx: string; pos: number } => ({
          uid: info.datasetUids[pos] ?? "",
          title: info.datasetTitles[pos],
          idx: datasetLetterIdx(pos),
          pos,
        });
        const colOf = (i: { uid: string; title: string; pos: number }) => ({
          col: { idx: i.pos, title: i.title, uid: i.uid },
        });
        const mcBlock963 = (type: string, test: string, fdrTest: string, discoveryLevel: number) => ({
          type,
          statistical: {
            test,
            report: { adjustedPValues: true },
            options: { significanceLevel: 0.05 },
          },
          fdr: { test: fdrTest, options: { discoveryLevel } },
          noCorrection: { options: { significanceLevel: 0.05 } },
        });
        const emit963 = (
          analysisClass: string,
          schema: string,
          version: string,
          minRequiredVersion: { major: number; minor: number; subminor: number; build: number },
          inputs: { uid: string; title: string; idx: string }[],
          content: Record<string, unknown>,
          minRecommendedVersion?: { major: number; minor: number; subminor: number; build: number },
        ) => {
          const analysisUid = crypto.randomUUID().toUpperCase();
          analysisUids.push(analysisUid);
          titles[analysisUid] = { title: node.name };
          setJson(`analyses/${analysisUid}/sheet.json`, {
            "@class": "AnalysisSheet",
            analysisClass,
            uid: analysisUid,
            fenID: allocAnalysisFenID(),
            $id: "analyses/sheet.schema.json",
            minRequiredVersion,
            ...(minRecommendedVersion ? { minRecommendedVersion } : {}),
            title: node.name,
            inputSheets: [{ uid: info.sheetUid, title: table.name }],
            inputDataSets: inputs,
            resultSheets: [],
            isCalculated: false,
          });
          setJson(`analyses/${analysisUid}/parameters.json`, {
            "@class": "AnalysisParameters",
            $id: schema,
            version,
            analysisClass,
            content,
          });
          setJson(`analyses/${analysisUid}/constants.json`, { "@class": "AnalysisConstants", version: "0.0.0" });
          report.analyses.push(node.name);
          writtenAnalysisIds.add(node.id);
        };
        const output963 = {
          significantDigitCount: 4,
          pValueStyle: { type: "P_VALUE_STYLE_GP", decimalDigitCount: 6 },
        };
        // Sweep 161 shared helpers: params.sets resolution (malformed /
        // unresolved / duplicate register, as the two-way writer already
        // did) and data-bearing readings over the written datasets.
        // Excluded cells are not data (the runner nulls them on read).
        type Input963 = ReturnType<typeof inputOf>;
        const setsParam963 = (): string[] | undefined => {
          if (params.sets === undefined) return undefined;
          if (Array.isArray(params.sets) && params.sets.every((x) => typeof x === "string"))
            return params.sets as string[];
          reasons.push("its dataset list (sets) is malformed");
          return undefined;
        };
        const resolveInputs963 = (titles: string[]): Input963[] => {
          const inputs: Input963[] = [];
          for (const title of titles) {
            const pos = resolveSet(title);
            if (pos < 0) {
              reasons.push(`dataset “${title}” is not in table “${table.name}”`);
              continue;
            }
            inputs.push(inputOf(pos));
          }
          if (new Set(inputs.map((i) => i.uid)).size !== inputs.length)
            reasons.push("two of its data sets resolve to the same dataset");
          return inputs;
        };
        const excludedFull963 = new Set(table.data?.excluded ?? []);
        const cell963 = (allCol: number, row: number): string | null =>
          excludedFull963.has(`${row},${allCol + 1}`) ? null : (table.data?.rows[row]?.[allCol + 1] ?? null);
        const rowCount963All = table.data?.rows.length ?? 0;
        const subcolumnNumeric963 = (allCol: number): boolean => {
          for (let r = 0; r < rowCount963All; r++) if (parseCell(cell963(allCol, r)) !== null) return true;
          return false;
        };
        const datasetHasNumeric963 = (pos: number): boolean =>
          (info.datasetColumns[pos] ?? []).some((c) => subcolumnNumeric963(c));
        const datasetHasText963 = (pos: number): boolean =>
          (info.datasetColumns[pos] ?? []).some((c) => {
            for (let r = 0; r < rowCount963All; r++) {
              const v = cell963(c, r);
              if (v !== null && String(v).trim() !== "" && parseCell(v) === null) return true;
            }
            return false;
          });
        const datasetLevels963 = (pos: number): Set<string> => {
          const levels = new Set<string>();
          for (const c of info.datasetColumns[pos] ?? [])
            for (let r = 0; r < rowCount963All; r++) {
              const v = cell963(c, r);
              if (v !== null && String(v).trim() !== "") levels.add(String(v).trim().toLowerCase());
            }
          return levels;
        };
        // The stored MV variable type for a dataset title (own property
        // only); the label variable is a label whatever is stored.
        const defaultTitles963 = defaultTitles;
        const variableType963 = (title: string): string | undefined => {
          if (table.data?.labelVariable === title) return "label";
          const stored =
            table.data?.variableTypes && Object.hasOwn(table.data.variableTypes, title)
              ? table.data.variableTypes[title]
              : undefined;
          return stored && ["continuous", "categorical", "label"].includes(stored.type) ? stored.type : undefined;
        };

        if (kind === "two-way-anova") {
          if (table.tableType !== "grouped")
            reasons.push(`its table “${table.name}” is not a grouped table`);
          if (params.design !== undefined && typeof params.design !== "string")
            reasons.push("its design is malformed");
          const design = typeof params.design === "string" ? params.design : "ordinary";
          if (design !== "ordinary" && design !== "repeated-measures")
            reasons.push(
              design === "nonparametric"
                ? "its nonparametric design — a nonparametric two-way ANOVA does not exist in Prism 11.2 (Analyze search “Scheirer”/“Friedman”: no matching items; seq963b)"
                : `its ${design} design — only ordinary and repeated-measures (rows matched) two-way ANOVA were observed in the corpus`,
            );
          if (params.sphericity !== undefined && typeof params.sphericity !== "boolean")
            reasons.push("its sphericity setting is malformed");
          // Sphericity (sweep 161): the Geisser–Greenhouse correction is
          // a repeated-measures setting — on the ordinary design the
          // runner ignores sphericity:false, so it must not register an
          // ordinary sheet. A repeated-measures design already
          // registers above.
          const inputTitles = setsParam963() ?? defaultTitles963;
          if (inputTitles.length < 2)
            reasons.push(`needs at least 2 input datasets, found ${inputTitles.length}`);
          const inputs = resolveInputs963(inputTitles);
          if (params.posthoc !== undefined && typeof params.posthoc !== "string")
            reasons.push("its post-hoc test is malformed");
          const posthoc = typeof params.posthoc === "string" ? params.posthoc : "none";
          if (params.posthocTarget !== undefined && typeof params.posthocTarget !== "string")
            reasons.push("its post-hoc target is malformed");
          const target = typeof params.posthocTarget === "string" ? params.posthocTarget : "groups";
          if (!["groups", "rows", "cells", "group-means", "row-means"].includes(target))
            reasons.push(`its post-hoc target “${target}” is not a two-way comparison scope`);
          else if (posthoc !== "none" && target !== "groups" && target !== "rows")
            reasons.push(`its ${target} post-hoc target — only comparing cells by columns within rows / by rows within columns was observed in the corpus`);
          if (
            params.posthocFamily !== undefined &&
            params.posthocFamily !== "split" &&
            params.posthocFamily !== "single"
          )
            reasons.push(`its post-hoc family “${String(params.posthocFamily)}” is not a comparison family grouping`);
          const family = params.posthocFamily === "single" ? "single" : "split";
          // Seq963b RM post-test specimens: cells by columns within
          // rows as ONE family, and cells by rows within columns as
          // SEPARATE families (Šídák both). The other two family
          // combinations were not captured under RM — register,
          // never guess the suffix.
          if (
            design === "repeated-measures" &&
            posthoc !== "none" &&
            !((target === "groups" && family === "single") || (target === "rows" && family === "split"))
          )
            reasons.push(
              `its ${target === "rows" ? "single-family row" : "separate-family group"} post-hoc comparisons — only single-family group comparisons and separate-family row comparisons were captured under repeated measures (seq963b)`,
            );
          // Single-family combos the runner refuses (sweep 161): Tukey /
          // Games-Howell / Dunnett cannot merge families across
          // rows/groups, and one family needs comparisons at all.
          if (family === "single" && ["tukey", "games-howell", "dunnett", "none"].includes(posthoc))
            reasons.push(
              posthoc === "none"
                ? "its single comparison family with no post-hoc test — one family needs parametric multiple comparisons"
                : `its single-family ${posthoc} comparisons — the runner refuses a single family for ${posthoc}`,
            );
          if (
            params.compared !== undefined &&
            !(Array.isArray(params.compared) && params.compared.every((x) => typeof x === "string"))
          )
            reasons.push("its chosen comparison pairs (compared) are malformed");
          const compared =
            Array.isArray(params.compared) && params.compared.every((x) => typeof x === "string")
              ? (params.compared as string[])
              : undefined;
          if (compared?.length)
            reasons.push("its chosen comparison pairs — selected-pairs two-way comparisons were not observed in the corpus");
          const statisticalTest: Record<string, string> = {
            tukey: "TUKEY",
            bonferroni: "BONFERRONI",
            sidak: "BONFERRONI_SIDAK",
            "holm-sidak": "HOLM_SIDAK",
            dunnett: "DUNNETT",
            "games-howell": "GAMES_HOWELL",
          };
          const meansDesignType =
            (target === "rows"
              ? "COMPARE_CELLS_BY_ROWS_WITHIN_COLUMNS"
              : "COMPARE_CELLS_BY_COLUMNS_WITHIN_ROWS") +
            (family === "single"
              ? "_SINGLE_FAMILY"
              : design === "repeated-measures" && target === "rows"
                ? "_SEPARATE_FAMILIES"
                : "");
          // Seq963b rows specimen: the pairwise control is a ROW
          // ({row:{idx,title}}), not a dataset column.
          const firstRowTitle =
            table.data?.rows.find((r) => r[0] !== null && String(r[0]).trim() !== "")?.[0] ?? null;
          const pairwiseControl963 =
            target === "rows" && design === "repeated-measures"
              ? { row: { idx: 0, title: firstRowTitle === null ? "" : String(firstRowTitle) } }
              : inputs[0]
                ? colOf(inputs[0])
                : undefined;
          let postTests: Record<string, unknown> | undefined;
          if (posthoc === "none") {
            postTests = {
              type: "NO_TESTS",
              pairwiseTests: {
                meansDesignType,
                pairwiseDesign: {
                  type: "NO_TESTS",
                  ...(pairwiseControl963 ? { controlID: pairwiseControl963 } : {}),
                  selectedPairIDList: [],
                },
                multipleComparisons: mcBlock963("STATISTICAL", "BONFERRONI_SIDAK", "BENJAMINI_KRIEGER_YEKUTIELI", 0.05),
                graph: { confidenceIntervals: false },
                options: { swapDirection: false },
              },
            };
          } else if (posthoc === "lsd" || posthoc === "fdr" || Object.hasOwn(statisticalTest, posthoc)) {
            let pairwiseDesign: Record<string, unknown> = {
              type: "ALL_VS_ALL",
              ...(pairwiseControl963 ? { controlID: pairwiseControl963 } : {}),
              selectedPairIDList: [],
            };
            if (posthoc === "dunnett") {
              const controlTitle = typeof params.control === "string" ? params.control : undefined;
              const control =
                target === "groups"
                  ? inputs.find((i) => i.title === controlTitle)
                  : undefined;
              if (!controlTitle || !control)
                reasons.push(
                  target === "groups"
                    ? "its Dunnett control group is not among its data sets"
                    : "its Dunnett control row — a row control has no dataset identity in the corpus shape",
                );
              else pairwiseDesign = { type: "ALL_VS_CONTROL", controlID: colOf(control), selectedPairIDList: [] };
            }
            const fdrTests: Record<string, string> = {
              bh: "BENJAMINI_HOCHBERG",
              bky: "BENJAMINI_KRIEGER_YEKUTIELI",
              by: "BENJAMINI_YEKUTIELI",
            };
            if (posthoc === "fdr" && params.fdrMethod !== undefined && typeof params.fdrMethod !== "string")
              reasons.push("its FDR method is malformed");
            const fdrMethod = typeof params.fdrMethod === "string" ? params.fdrMethod : "bh";
            if (posthoc === "fdr" && params.fdrQ !== undefined && typeof params.fdrQ !== "number")
              reasons.push("its FDR Q is not a number");
            const fdrQ = typeof params.fdrQ === "number" ? params.fdrQ : 5;
            // Floor 0.01 mirrors the runner's fdrQError (sweep 161);
            // Object.hasOwn so "constructor" is not an FDR method.
            if (
              posthoc === "fdr" &&
              (!Object.hasOwn(fdrTests, fdrMethod) || !Number.isFinite(fdrQ) || fdrQ < 0.01 || fdrQ > 50)
            )
              reasons.push("its FDR method or Q — outside the observed discovery-level range");
            postTests = {
              type: "PAIRWISE_TESTS",
              pairwiseTests: {
                meansDesignType,
                pairwiseDesign,
                multipleComparisons:
                  posthoc === "lsd"
                    ? mcBlock963("NO_CORRECTION", "BONFERRONI_SIDAK", "BENJAMINI_KRIEGER_YEKUTIELI", 0.05)
                    : posthoc === "fdr"
                      ? mcBlock963("FDR", "BONFERRONI_SIDAK", Object.hasOwn(fdrTests, fdrMethod) ? fdrTests[fdrMethod] : "BENJAMINI_HOCHBERG", fdrQ / 100)
                      : mcBlock963("STATISTICAL", statisticalTest[posthoc], "BENJAMINI_KRIEGER_YEKUTIELI", 0.05),
                graph: { confidenceIntervals: false },
                options: { swapDirection: false },
              },
            };
          } else {
            reasons.push(`post-hoc test “${posthoc}” — no Prism value was observed for it`);
          }
          if (reasons.length > 0) {
            report.analysesNotWritten.push(`${node.name} (${kind} — ${reasons.join("; ")})`);
            continue;
          }
          emit963(
            "TWO_WAY_ANOVA",
            "analyses/two_way_anova/parameters.schema.json",
            "0.0.2",
            // RM specimen sheet minRequiredVersion is 11.2.0; the
            // ordinary seq701 sheet's is 6.0.0.
            design === "repeated-measures"
              ? { major: 11, minor: 2, subminor: 0, build: 0 }
              : { major: 6, minor: 0, subminor: 0, build: 0 },
            inputs.map(({ uid, title, idx }) => ({ uid, title, idx })),
            {
              experimentalDesign:
                design === "repeated-measures" ? "REPEATED_MEASURES_BY_ROWS" : "ORDINARY_ANOVA",
              factorNames: {
                colFactor: "Column Factor",
                // Seq963/963b: Prism's rows-matched default row factor
                // is "Time"; the ordinary default is "Row Factor".
                rowFactor: design === "repeated-measures" ? "Time" : "Row Factor",
                matchedFactor: "Subject",
              },
              repeatedMeasures: {
                method: "OPTIONAL",
                dfMethod: "LEGACY",
                // Absent sphericity means assumed in Titer's saved
                // files; explicit false is the GG correction the
                // seq963 specimen carries.
                assumeSphericity: design === "repeated-measures" ? params.sphericity !== false : false,
                zeroRandomEffect: "DO_NOT_OMIT_FROM_MODEL",
                useInitialValuesFromGLM: true,
                removeNonPositiveRandomEffects: false,
              },
              postTests,
              residuals: {
                diagnostics: { normalityTests: false, heteroscedasticityTests: false },
                graphs: { residualsPlot: false, homoscedasticityPlot: false, qqPlot: false },
              },
              report: {
                means: false,
                goodnessOfFit: false,
                // Runner default is true (only === false omits the
                // effect-size table); === true inverted the default
                // for every wizard sheet that never emits the param
                // (sweep 161, mirrors one-way ANOVA).
                effectSizes: params.effectSizes !== false,
                narrativeResults: false,
              },
              options: { includeInteractionTerm: true },
              output: output963,
            },
          );
        } else if (kind === "chi-square") {
          if (table.tableType !== "contingency")
            reasons.push(`its table “${table.name}” is not a contingency table`);
          // Sets subset (sweep 161): the sheet's inputs are the chosen
          // datasets, not every dataset in the table.
          const resolvedChi963 = resolveInputs963(setsParam963() ?? defaultTitles963);
          // The runner's matrix reads data-bearing columns only; an
          // empty/text dataset is not an input to the test, so it is
          // not an input to the sheet either (named below, not silent).
          const inputs = resolvedChi963.filter((i) => datasetHasNumeric963(i.pos));
          const excludedChi963 = resolvedChi963.filter((i) => !datasetHasNumeric963(i.pos));
          // Effective shape (sweep 161): complete rows × data-bearing
          // columns among the inputs — the contingency runner's matrix
          // (contingency/common.ts: dataGroups + complete rows), not
          // rows.length × dataset titles. An empty/text column and an
          // incomplete row do not make the table bigger than the test.
          const subcols963 = inputs.flatMap((i) => info.datasetColumns[i.pos] ?? []);
          const dataCols963 = subcols963.filter((c) => subcolumnNumeric963(c));
          let completeRows963 = 0;
          for (let r = 0; r < rowCount963All; r++)
            if (dataCols963.length > 0 && dataCols963.every((c) => parseCell(cell963(c, r)) !== null))
              completeRows963++;
          const is2x2_963 = completeRows963 === 2 && dataCols963.length === 2;
          if (params.test !== undefined && typeof params.test !== "string")
            reasons.push("its test is malformed");
          const testParam = typeof params.test === "string" ? params.test : undefined;
          if (testParam !== undefined && !["fisher", "yates", "chi-square", "trend"].includes(testParam))
            reasons.push(`its test “${testParam}” is not a chi-square test`);
          // Runner default: Fisher's on an effective 2 × 2, else chi-square.
          const test = testParam ?? (is2x2_963 ? "fisher" : "chi-square");
          const method =
            test === "fisher"
              ? "FISHER_EXACT_TEST"
              : test === "chi-square"
                ? "CHI_SQUARE_TEST"
                : test === "yates"
                  ? "YATES_CONTINUITY_CORRECTED_CHI_SQUARE_TEST"
                  : test === "trend"
                    ? "CHI_SQUARE_TEST_FOR_TREND"
                    : undefined;
          // Yates is 2×2-only and trend needs a 2×k/k×2 shape with
          // the ordering confirmation (seq963 specimens; the runner
          // gates both the same way).
          if (test === "yates" && !is2x2_963)
            reasons.push(
              `its Yates' corrected chi-square on an effective ${completeRows963} × ${dataCols963.length} table — Yates' correction is for a 2 × 2 table`,
            );
          const trendShapeW = dataCols963.length === 2 && completeRows963 >= 3;
          // Sweep 163: the transposed 2 × k orientation was never
          // observed in Prism (MANIFEST: trend requires ≥3 rows;
          // specimen 3 × 2) — register it by name instead of writing
          // a sheet whose orientation Prism may not read as trend.
          if (test === "trend" && completeRows963 === 2 && dataCols963.length >= 3)
            reasons.push(
              `its chi-square test for trend on an effective 2 × ${dataCols963.length} table — the transposed orientation (2 rows, ${dataCols963.length} columns) was not observed in Prism; the captured trend shape is 3 or more rows by 2 columns, so transpose the table to write it`,
            );
          else if (test === "trend" && !trendShapeW)
            reasons.push(
              `its chi-square test for trend on an effective ${completeRows963} × ${dataCols963.length} table — trend needs 2 columns and 3 rows or more`,
            );
          if (test === "trend" && params.trendOrdered !== true)
            reasons.push("its trend test without the ordered-categories confirmation — the runner does not run trend without it");
          // Fisher's exact (and the Baptista–Pike odds ratio) are 2 × 2
          // only in the runner; off an effective 2 × 2 they register
          // instead of writing a sheet Prism recomputes differently.
          if (test === "fisher" && !is2x2_963)
            reasons.push(
              `its Fisher's exact test on an effective ${completeRows963} × ${dataCols963.length} table — Fisher's exact is for a 2 × 2 table`,
            );
          if (params.oddsRatio !== undefined && typeof params.oddsRatio !== "string")
            reasons.push("its odds-ratio method is malformed");
          if (
            typeof params.oddsRatio === "string" &&
            !["fisher", "baptista-pike"].includes(params.oddsRatio)
          )
            reasons.push(`its odds-ratio method “${params.oddsRatio}” is not an odds-ratio interval method`);
          if (params.oddsRatio === "baptista-pike" && !is2x2_963)
            reasons.push(
              `its Baptista–Pike odds ratio on an effective ${completeRows963} × ${dataCols963.length} table — the odds ratio is for a 2 × 2 table`,
            );
          if (dataCols963.length < 2)
            reasons.push(`needs at least 2 data-bearing input columns, found ${dataCols963.length}`);
          if (completeRows963 < 2)
            reasons.push(`needs at least 2 complete rows, found ${completeRows963}`);
          if (reasons.length > 0) {
            report.analysesNotWritten.push(`${node.name} (${kind} — ${reasons.join("; ")})`);
            continue;
          }
          if (excludedChi963.length) {
            issues.push({
              severity: "warning",
              message: `“${node.name}” was written without ${excludedChi963.map((i) => `“${i.title}”`).join(", ")} — ${excludedChi963.length === 1 ? "it holds" : "they hold"} no counts, so the contingency test does not read ${excludedChi963.length === 1 ? "it" : "them"}.`,
            });
          }
          emit963(
            "CONTINGENCY_TABLE",
            "analyses/contingency/parameters.schema.json",
            "0.0.0",
            { major: 0, minor: 0, subminor: 0, build: 0 },
            inputs.map(({ uid, title, idx }) => ({ uid, title, idx })),
            {
              calc: {
                method,
                relativeRisk: { calculate: false, ciMethod: "CI_RELATIVE_RISK_METHOD_KOOPMAN" },
                differenceBetweenProportions: {
                  calculate: false,
                  ciMethod: "CI_PROPORTIONS_DIFFERENCE_METHOD_NEWCOMBE_WILSON_CC",
                },
                oddsRatio: {
                  // Only the Baptista–Pike odds ratio was observed
                  // calculated; Titer's Fisher-conditional interval has
                  // no observed ciMethod, so it is named, not guessed.
                  calculate: params.oddsRatio === "baptista-pike",
                  ciMethod: "CI_ODDS_RATIO_METHOD_BAPTISTA_PIKE",
                },
                proportions: { calculate: false, ciMethod: "CI_PROPORTION_METHOD_WILSON_BROWN" },
                associationMeasures: {
                  calculate: false,
                  ciMethod: "CI_ASSOCIATION_MEASURE_CRAMERS_V_ANALYTICAL_CHI_SQUARE_METHOD",
                },
              },
              options: { pValueTailType: "P_VALUE_TWO_TAILED", significanceLevel: 0.05 },
              output: output963,
            },
          );
          const contBits: string[] = [];
          if (params.oddsRatio !== "baptista-pike" && is2x2_963)
            contBits.push("its Fisher-conditional odds-ratio interval");
          // Effect-size CIs default ON in the runner (only === false
          // omits them), so warn whenever they are not off (sweep 161).
          if (params.effectSizes !== false) contBits.push("its effect-size confidence intervals");
          // The trend confirmation is inert off a trend shape (2 × k /
          // k × 2, k ≥ 3) — name it only where the runner would run it.
          const trendShape963 =
            (dataCols963.length === 2 && completeRows963 >= 3) ||
            (completeRows963 === 2 && dataCols963.length >= 3);
          if (params.trendOrdered === true && trendShape963 && test !== "trend")
            contBits.push("its ordered-rows trend confirmation");
          if (contBits.length) {
            issues.push({
              severity: "warning",
              message: `“${node.name}” was written without ${contBits.join("; ")} — no .prism value for them was observed in the corpus, so Prism recomputes the test itself on open; re-apply them in Prism.`,
            });
          }
        } else if (kind === "correlation" || kind === "correlation-matrix") {
          if (params.method !== undefined && typeof params.method !== "string")
            reasons.push("its method is malformed");
          const method = typeof params.method === "string" ? params.method : "pearson";
          if (!["pearson", "spearman", "kendall"].includes(method))
            reasons.push(`its method “${method}” is not a correlation method`);
          else if (method === "kendall")
            reasons.push("its kendall method — Kendall does not exist in Prism 11.2, so it is Titer-only and cannot be written");
          if (params.mode !== undefined && typeof params.mode !== "string")
            reasons.push("its mode is malformed");
          const mode = typeof params.mode === "string" ? params.mode : undefined;
          if (mode !== undefined && !["x-vs-every-y", "two-datasets", "matrix"].includes(mode))
            reasons.push(`its mode “${mode}” is not a correlation mode`);
          // Semantics (sweep 161): the specimen CORRELATION sheet is an
          // ALL_VS_ALL matrix over multivariable datasets — Titer's
          // correlation-matrix type, on a Multiple Variables table
          // only. Plain correlation is the XY runner (default
          // x-vs-every-y, which the ALL_VS_ALL shape does not express);
          // only its matrix mode over an XY table's Y datasets matches
          // the observed shape. Everything else registers instead of
          // writing a sheet that recomputes a different correlation.
          if (kind === "correlation-matrix") {
            if (mode !== undefined)
              reasons.push(`its ${mode} mode — a correlation matrix has no XY mode`);
            // Seq963 Spearman specimen sits on a column table; the
            // seq701 Pearson matrix on a multivariable one. Both
            // written formats carry the CORRELATION sheet.
            if (table.tableType !== "multiple" && table.tableType !== "column")
              reasons.push(`its table “${table.name}” is not a Multiple Variables or Column table`);
            else if (table.tableType === "multiple" && info.format !== "multivariable")
              reasons.push(
                `its table “${table.name}” was written as a ${info.format} table, not multivariable — a correlation-matrix sheet needs the multivariable shape`,
              );
            else if (table.tableType === "column" && info.format !== "column")
              reasons.push(
                `its table “${table.name}” was written as a ${info.format} table, not column — a correlation-matrix sheet needs the column shape`,
              );
          } else if (table.tableType !== "xy" || mode !== "matrix") {
            reasons.push(
              table.tableType === "xy"
                ? `its ${mode ?? "x-vs-every-y"} mode — only the matrix mode matches the observed ALL_VS_ALL correlation sheet`
                : `its table “${table.name}” is not an XY table — plain correlation on a ${table.tableType ?? "column"} table does not match the observed ALL_VS_ALL sheet (a Multiple Variables matrix is correlation-matrix)`,
            );
          }
          // Sets subset + text/empty inputs (sweep 161): the matrix
          // runner reads data-bearing variables only (dataGroups), so
          // a text/empty dataset is excluded from the sheet and named,
          // never written as a variable Prism would correlate as text.
          const resolvedCorr963 = resolveInputs963(setsParam963() ?? defaultTitles963);
          const inputs = resolvedCorr963.filter((i) => datasetHasNumeric963(i.pos));
          const excludedCorr963 = resolvedCorr963.filter((i) => !datasetHasNumeric963(i.pos));
          if (inputs.length < 2)
            reasons.push(`needs at least 2 data-bearing input datasets, found ${inputs.length}`);
          if (reasons.length > 0) {
            report.analysesNotWritten.push(`${node.name} (${kind} — ${reasons.join("; ")})`);
            continue;
          }
          if (excludedCorr963.length) {
            issues.push({
              severity: "warning",
              message: `“${node.name}” was written without ${excludedCorr963.map((i) => `“${i.title}”`).join(", ")} — ${excludedCorr963.length === 1 ? "it holds" : "they hold"} no numbers, so the correlation does not read ${excludedCorr963.length === 1 ? "it" : "them"}.`,
            });
          }
          if (params.effectSizes === false) {
            issues.push({
              severity: "warning",
              message: `“${node.name}” was written without its effectSizes: false setting — no .prism value for hiding each r's confidence interval was observed in the corpus, so Prism reports the 95% confidence intervals on open.`,
            });
          }
          emit963(
            "CORRELATION",
            "analyses/correlation/parameters.schema.json",
            "0.0.0",
            { major: 0, minor: 0, subminor: 0, build: 0 },
            inputs.map(({ uid, title, idx }) => ({ uid, title, idx })),
            {
              // Spearman is NONPARAMETRIC (seq963 specimen, there
              // CONTROL_VS_ALL); the matrix keeps ALL_VS_ALL so every
              // pair Titer reports is a pair Prism recomputes.
              experimentalDesign: method === "spearman" ? "NONPARAMETRIC" : "PARAMETRIC",
              pairwiseDesign: {
                type: "ALL_VS_ALL",
                controlID: colOf(inputs[0]),
                // The specimen carries the first pair here even under
                // ALL_VS_ALL — mirrored verbatim.
                selectedPairID: [colOf(inputs[0]), colOf(inputs[1])],
              },
              graph: { heatMap: true },
              options: {
                excludeIncompleteRows: false,
                pValueTailType: "P_VALUE_TWO_TAILED",
                confidenceLevel: 95.0,
              },
              output: output963,
            },
            { major: 8, minor: 0, subminor: 0, build: 0 },
          );
        } else if (kind === "descriptive-statistics") {
          // Seq963 specimens: column table, defaults Mean/SD/SEM +
          // min/max/range, all-options every calc boolean on,
          // handleReplicatesAs AVERAGE, percentile 90, CI 95. The
          // written calc set is the set Titer's runner reports (each
          // boolean observed true in all-options, false in defaults);
          // harmonic/quadratic means, the percentile and the
          // median/geometric/harmonic/quadratic CIs are false because
          // Titer does not compute them — nothing is lost.
          // Seq963b: the same DESCRIPTIVE_STATISTICS shape sits on
          // grouped (replicates and summary), XY and nested tables —
          // Prism averages replicates per row (handleReplicatesAs
          // AVERAGE, its default; SUB_COLUMN/COLUMN are import-side
          // variants Titer has no parameter for). Summary subcolumns
          // are treated by Prism as replicates (specimen: Mean/SD/N
          // averaged), named below, never silently.
          if (!["column", "grouped", "xy", "nested"].includes(table.tableType ?? "column"))
            reasons.push(
              `its table “${table.name}” is a ${table.tableType} table — descriptive statistics were captured on column, grouped, XY and nested tables (seq963b)`,
            );
          else if (!["column", "grouped", "xy", "nested"].includes(info.format))
            reasons.push(
              `its table “${table.name}” was written as a ${info.format} table — a descriptive-statistics sheet needs a column, grouped, XY or nested shape (seq963b)`,
            );
          // Sweep 167: an imported XY/nested descriptive names every
          // subcolumn (Alpha_1, Alpha_2) — those collapse back to
          // their one written dataset here, instead of registering
          // as unresolved/duplicate. A repeated identical title
          // still registers.
          const descTitles963 = setsParam963() ?? defaultTitles963;
          const resolvedDesc963: Input963[] = [];
          {
            const seenTitles = new Set<string>();
            const seenPos = new Set<number>();
            for (const title of descTitles963) {
              if (seenTitles.has(title)) {
                reasons.push("two of its data sets resolve to the same dataset");
                continue;
              }
              seenTitles.add(title);
              let pos = resolveSet(title);
              if (pos < 0) pos = resolveSet(title.replace(/(_\d+|:Y\d+|_MEAN)$/, ""));
              if (pos < 0) {
                reasons.push(`dataset “${title}” is not in table “${table.name}”`);
                continue;
              }
              if (seenPos.has(pos)) continue;
              seenPos.add(pos);
              resolvedDesc963.push(inputOf(pos));
            }
          }
          const inputs = resolvedDesc963.filter((i) => datasetHasNumeric963(i.pos));
          const excludedDesc963 = resolvedDesc963.filter((i) => !inputs.includes(i));
          if (inputs.length < 1)
            reasons.push(`needs at least 1 data-bearing input dataset, found ${inputs.length}`);
          if (reasons.length > 0) {
            report.analysesNotWritten.push(`${node.name} (${kind} — ${reasons.join("; ")})`);
            continue;
          }
          const emptyDesc963 = excludedDesc963;
          if (emptyDesc963.length) {
            issues.push({
              severity: "warning",
              message: `“${node.name}” was written without ${emptyDesc963.map((i) => `“${i.title}”`).join(", ")} — ${emptyDesc963.length === 1 ? "it holds" : "they hold"} no numbers, so the descriptive statistics do not read ${emptyDesc963.length === 1 ? "it" : "them"}.`,
            });
          }
          emit963(
            "DESCRIPTIVE_STATISTICS",
            "analyses/descriptive_statistics/parameters.schema.json",
            "0.0.0",
            { major: 8, minor: 0, subminor: 0, build: 0 },
            inputs.map(({ uid, title, idx }) => ({ uid, title, idx })),
            {
              data: { handleReplicatesAs: "AVERAGE" },
              calc: {
                sum: true,
                mean: true,
                meanCI: true,
                coefficientOfVariation: true,
                skewnessAndKurtosis: true,
                minMaxRange: true,
                median: true,
                medianCI: false,
                percentiles: false,
                geometricMean: true,
                geometricMeanCI: false,
                harmonicMean: false,
                harmonicMeanCI: false,
                quadraticMean: false,
                quadraticMeanCI: false,
              },
              options: { confidenceLevel: 95.0, percentileLevel: 90.0 },
              output: output963,
            },
          );
          // Sweep 163: Prism's geometric-mean option also reports
          // the geometric SD factor, which Titer does not compute —
          // name it, as the importer names it on the way in.
          issues.push({
            severity: "warning",
            message: `“${node.name}” was written with the geometric mean calculated — Prism also reports the geometric SD factor, which Titer does not compute, so that factor appears in Prism with no Titer counterpart.`,
          });
          // Sweep 167: handleReplicatesAs AVERAGE diverges from
          // Titer whenever an input dataset holds more than one
          // subcolumn (grouped/XY/nested replicates, or summary
          // subcolumns) — Prism descriptives run on the per-row
          // mean of the subcolumns, Titer reports each subcolumn
          // separately. The comment above claimed this was named;
          // no warning was actually emitted.
          const multiDesc963 = inputs.filter((i) => (info.datasetColumns[i.pos] ?? []).length > 1);
          if (multiDesc963.length) {
            const summaryDesc963 =
              (table.data !== undefined && summaryFormatOf(table.data) !== "replicates") ||
              multiDesc963.some((i) =>
                (info.datasetColumns[i.pos] ?? []).some((c) =>
                  /(_MEAN|:Mean)$/.test(table.data?.columns[c + 1] ?? ""),
                ),
              );
            issues.push({
              severity: "warning",
              message:
                `“${node.name}” was written with handleReplicatesAs AVERAGE over ${multiDesc963.map((i) => `“${i.title}”`).join(", ")} — Prism averages the subcolumns in each row before computing descriptives, while Titer reports each subcolumn separately, so Prism's row-mean descriptives can differ from Titer's per-subcolumn values.` +
                (summaryDesc963
                  ? " These are summary subcolumns (Mean/SD/N-style): Prism treats them as replicates and averages them too, so its descriptives are of the averaged Mean/SD/N values, not of the underlying data."
                  : ""),
            });
          }
        } else if (kind === "roc-curve") {
          // Seq963 specimens: ROC_CURVE over Control/Patient score
          // columns (defaults Percentage, Wilson/Brown, 95%). The
          // split plan was computed while the table was emitted
          // (derived score columns appended to the written table);
          // here the sheet points at those datasets.
          const plan = info.rocPlans.get(node.id);
          if (!plan || plan.reasons.length > 0 || !plan.controlTitle || !plan.patientTitle) {
            report.analysesNotWritten.push(
              `${node.name} (${kind} — ${(plan?.reasons.length ? plan.reasons : ["its ROC split could not be planned"]).join("; ")})`,
            );
            continue;
          }
          const controlInput = inputOf(info.datasetTitles.indexOf(plan.controlTitle));
          const patientInput = inputOf(info.datasetTitles.indexOf(plan.patientTitle));
          emit963(
            "ROC_CURVE",
            "analyses/roc_curve/parameters.schema.json",
            "0.0.0",
            { major: 8, minor: 0, subminor: 0, build: 0 },
            [controlInput, patientInput].map(({ uid, title, idx }) => ({ uid, title, idx })),
            {
              data: { controlID: colOf(controlInput), patientID: colOf(patientInput) },
              options: {
                reportResultsAs: "PERCENTAGE",
                confidenceMethod: "WILSON_BROWN",
                confidenceLevel: 95.0,
              },
              output: output963,
            },
          );
          issues.push({
            severity: "warning",
            message:
              `“${node.name}” was written as Prism's Control-vs-Patient ROC: two derived score columns “${plan.controlTitle}” (${plan.negativeLabel} scores) and “${plan.patientTitle}” (${plan.positiveLabel} scores) were added to table “${table.name}” in the .prism file — the truth/score columns are written too. ` +
              "Prism's ROC standard error and sensitivity/specificity intervals (Wilson/Brown) can differ slightly from Titer's DeLong AUC interval." +
              (plan.auc !== undefined && plan.auc < 0.5
                ? ` Prism orients the curve so the AUC is at least 0.5, so it will display ${(1 - plan.auc).toFixed(4)} where Titer reports ${plan.auc.toFixed(4)}.`
                : ""),
          });
        } else if (kind === "nested-t-test" || kind === "nested-anova") {
          // Seq963b specimens: NESTED_T_TEST (defaults: difference
          // second − first via swapDirection true, Kenward-Roger,
          // zero random effect restricted) and ONE_WAY_NESTED_ANOVA
          // (Šídák all-vs-all captured; NO_TESTS by the corpus
          // postTests shape) on a nested table, one y_replicates
          // dataset per group.
          if (info.format !== "nested")
            reasons.push(
              `its table “${table.name}” was written as a ${info.format} table, not nested, so a nested analysis sheet has no verified shape on it`,
            );
          const resolvedNested963 = resolveInputs963(setsParam963() ?? defaultTitles963);
          const inputs = resolvedNested963.filter((i) => datasetHasNumeric963(i.pos));
          // Sweep 167: an empty (no-numbers) group dropped from the
          // inputs is named, as descriptive already did — silently
          // writing a 3-group ANOVA for a 4-group analysis hid it.
          const droppedNested963 = resolvedNested963.filter((i) => !inputs.includes(i));
          const warnDroppedNested963 = () => {
            if (!droppedNested963.length) return;
            issues.push({
              severity: "warning",
              message: `“${node.name}” was written without ${droppedNested963.map((i) => `“${i.title}”`).join(", ")} — ${droppedNested963.length === 1 ? "it holds" : "they hold"} no numbers, so the nested analysis does not read ${droppedNested963.length === 1 ? "it" : "them"}.`,
            });
          };
          if (kind === "nested-t-test" && inputs.length !== 2)
            reasons.push(`needs exactly 2 input datasets, found ${inputs.length}`);
          if (kind === "nested-anova" && inputs.length < 3)
            reasons.push(`needs at least 3 input datasets, found ${inputs.length}`);
          if (kind === "nested-anova") {
            if (params.posthoc !== undefined && typeof params.posthoc !== "string")
              reasons.push("its post-hoc test is malformed");
            const posthoc = typeof params.posthoc === "string" ? params.posthoc : "none";
            const statisticalTest: Record<string, string> = {
              tukey: "TUKEY",
              bonferroni: "BONFERRONI",
              sidak: "BONFERRONI_SIDAK",
              "holm-sidak": "HOLM_SIDAK",
              dunnett: "DUNNETT",
              "games-howell": "GAMES_HOWELL",
            };
            const scope = typeof params.comparisonScope === "string" ? params.comparisonScope : "all";
            // Sweep 167: selected-pairs registers whatever the
            // post-hoc — `posthoc !== "dunnett"` let selected +
            // Dunnett (with no compared list) write ALL_VS_CONTROL,
            // silently converting the chosen pairs to a control
            // design. Only all-vs-all, and control scope with
            // Dunnett, were captured.
            if (scope === "selected" || (scope !== "all" && !(scope === "control" && posthoc === "dunnett")))
              reasons.push(`its ${scope} comparison scope — only all-vs-all nested comparisons were captured (seq963b)`);
            if (
              params.compared !== undefined &&
              !(Array.isArray(params.compared) && params.compared.every((x) => typeof x === "string"))
            )
              reasons.push("its chosen comparison pairs (compared) are malformed");
            else if (Array.isArray(params.compared) && params.compared.length)
              reasons.push("its chosen comparison pairs — selected-pairs nested comparisons were not captured (seq963b)");
            let pairwiseDesign: Record<string, unknown> = {
              type: posthoc === "none" ? "NO_TESTS" : "ALL_VS_ALL",
              ...(inputs[0] ? { controlID: colOf(inputs[0]) } : {}),
              selectedPairIDList: [],
            };
            if (posthoc === "dunnett") {
              const controlTitle = typeof params.control === "string" ? params.control : undefined;
              const control = inputs.find((i) => i.title === controlTitle);
              if (!control) reasons.push("its Dunnett control group is not among its data sets");
              else pairwiseDesign = { type: "ALL_VS_CONTROL", controlID: colOf(control), selectedPairIDList: [] };
            }
            const fdrTests: Record<string, string> = {
              bh: "BENJAMINI_HOCHBERG",
              bky: "BENJAMINI_KRIEGER_YEKUTIELI",
              by: "BENJAMINI_YEKUTIELI",
            };
            const fdrMethod = typeof params.fdrMethod === "string" ? params.fdrMethod : "bh";
            const fdrQ = typeof params.fdrQ === "number" ? params.fdrQ : 5;
            if (posthoc === "fdr" && (!Object.hasOwn(fdrTests, fdrMethod) || !Number.isFinite(fdrQ) || fdrQ < 0.01 || fdrQ > 50))
              reasons.push("its FDR method or Q — outside the observed discovery-level range");
            if (posthoc !== "none" && posthoc !== "lsd" && posthoc !== "fdr" && !Object.hasOwn(statisticalTest, posthoc))
              reasons.push(`post-hoc test “${posthoc}” — no Prism value was observed for it`);
            if (reasons.length > 0) {
              report.analysesNotWritten.push(`${node.name} (${kind} — ${reasons.join("; ")})`);
              continue;
            }
            warnDroppedNested963();
            emit963(
              "ONE_WAY_NESTED_ANOVA",
              "analyses/nested_one_way_anova/parameters.schema.json",
              "0.0.2",
              { major: 11, minor: 2, subminor: 0, build: 0 },
              inputs.map(({ uid, title, idx }) => ({ uid, title, idx })),
              {
                postTests: {
                  type: posthoc === "none" ? "NO_TESTS" : "PAIRWISE_TESTS",
                  pairwiseTests: {
                    pairwiseDesign,
                    multipleComparisons:
                      posthoc === "lsd"
                        ? mcBlock963("NO_CORRECTION", "BONFERRONI_SIDAK", "BENJAMINI_KRIEGER_YEKUTIELI", 0.05)
                        : posthoc === "fdr"
                          ? mcBlock963("FDR", "BONFERRONI_SIDAK", Object.hasOwn(fdrTests, fdrMethod) ? fdrTests[fdrMethod] : "BENJAMINI_HOCHBERG", fdrQ / 100)
                          : mcBlock963("STATISTICAL", statisticalTest[posthoc] ?? "BONFERRONI_SIDAK", "BENJAMINI_KRIEGER_YEKUTIELI", 0.05),
                    graph: { confidenceIntervals: false },
                    options: { swapDirection: false },
                  },
                },
                residuals: { graphs: { residualsPlot: false, homoscedasticityPlot: false, qqPlot: false } },
                report: { goodnessOfFit: false },
                graph: { confidenceIntervals: false },
                options: { zeroRandomEffect: "DO_NOT_OMIT_FROM_MODEL", dfMethod: "KENWARD_ROGER" },
                output: output963,
              },
            );
          } else {
            if (reasons.length > 0) {
              report.analysesNotWritten.push(`${node.name} (${kind} — ${reasons.join("; ")})`);
              continue;
            }
            warnDroppedNested963();
            emit963(
              "NESTED_T_TEST",
              "analyses/nested_t_test/parameters.schema.json",
              "0.0.2",
              { major: 11, minor: 2, subminor: 0, build: 0 },
              inputs.map(({ uid, title, idx }) => ({ uid, title, idx })),
              {
                residuals: { graphs: { residualsPlot: false, homoscedasticityPlot: false, qqPlot: false } },
                report: { goodnessOfFit: false },
                graph: { confidenceInterval: false },
                options: {
                  zeroRandomEffect: "DO_NOT_OMIT_FROM_MODEL",
                  dfMethod: "KENWARD_ROGER",
                  swapDirection: true,
                  significanceLevel: 0.05,
                },
                output: output963,
              },
            );
          }
        } else if (kind === "bland-altman" || kind === "deming-regression" || kind === "area-under-curve") {
          // Seq963d specimens captured Dec 25 2026 in real Prism 11.2
          // (r1 starter): BLAND_ALTMAN A_MINUS_B, DEMING_REGRESSION
          // EQUAL_SD / DIFFERENT_SD, AREA_UNDER_CURVE baseline +
          // peak height % + calcPositivePeaksOnly true/false.
          if (kind === "bland-altman") {
            if (table.tableType !== "column" && table.tableType !== "xy")
              reasons.push(`its table “${table.name}” is not a Column or XY table`);
            const titles = setsParam963() ?? defaultTitles963.slice(0, 2);
            if (titles.length !== 2) reasons.push(`needs exactly 2 data sets, found ${titles.length}`);
            const inputs = resolveInputs963(titles);
            if (reasons.length > 0) {
              report.analysesNotWritten.push(`${node.name} (${kind} — ${reasons.join("; ")})`);
              continue;
            }
            emit963(
              "BLAND_ALTMAN",
              "analyses/bland_altman/parameters.schema.json",
              "0.0.0",
              { major: 0, minor: 0, subminor: 0, build: 0 },
              inputs.map(({ uid, title, idx }) => ({ uid, title, idx })),
              {
                data: { methodAID: colOf(inputs[0]), methodBID: colOf(inputs[1]) },
                calc: { type: "A_MINUS_B" },
                graph: { create: true },
                output: output963,
              },
            );
          } else if (kind === "deming-regression") {
            if (table.tableType !== "xy") reasons.push(`its table “${table.name}” is not an XY table`);
            if (params.lambda !== undefined && typeof params.lambda !== "number")
              reasons.push("its error-variance ratio (lambda) is malformed");
            const lambda = typeof params.lambda === "number" ? params.lambda : 1;
            if (!Number.isFinite(lambda) || lambda <= 0) reasons.push("its error-variance ratio (lambda) must be a finite number greater than 0");
            const yTitle = typeof params.y === "string" ? params.y : undefined;
            if (params.y !== undefined && yTitle === undefined) reasons.push("its Y dataset name is malformed");
            const inputs = resolveInputs963(yTitle ? [yTitle] : defaultTitles963.slice(0, 1));
            if (!inputs.length && reasons.length === 0) reasons.push(`table “${table.name}” has no Y datasets`);
            // Regression line range: specimen carries the X data range.
            // Loop for min/max: Math.min(...xVals) spread throws
            // RangeError on ~200k-row tables, aborting the export (E13).
            let xMin: number | undefined;
            let xMax: number | undefined;
            for (let r = 0; r < rowCount963All; r++) {
              const v = parseCell(cell963(0, r));
              if (v === null) continue;
              if (xMin === undefined || v < xMin) xMin = v;
              if (xMax === undefined || v > xMax) xMax = v;
            }
            if (reasons.length > 0) {
              report.analysesNotWritten.push(`${node.name} (${kind} — ${reasons.join("; ")})`);
              continue;
            }
            emit963(
              "DEMING_REGRESSION",
              "analyses/deming_regression/parameters.schema.json",
              "0.0.0",
              { major: 0, minor: 0, subminor: 0, build: 0 },
              inputs.map(({ uid, title, idx }) => ({ uid, title, idx })),
              {
                data: { handleReplicatesAs: "INDIVIDUAL" },
                model:
                  lambda === 1
                    ? { sdType: "EQUAL_SD", xSD: 1.0, ySD: 1.0 }
                    : { sdType: "DIFFERENT_SD", xSD: 1.0, ySD: Math.sqrt(lambda) },
                calc: {
                  yCI: { enabled: true, x: 0.0 },
                  interpolation: false,
                  modelComparisonTest: false,
                  departureFromLinearityTest: false,
                },
                graph: {
                  regressionLineRange: {
                    minX: { isAuto: true, value: xMin ?? 0 },
                    maxX: { isAuto: true, value: xMax ?? 0 },
                  },
                },
                output: output963,
              },
            );
          } else {
            if (table.tableType !== "xy") reasons.push(`its table “${table.name}” is not an XY table`);
            if (params.baseline !== undefined && typeof params.baseline !== "number")
              reasons.push("its baseline is malformed");
            const baseline = typeof params.baseline === "number" ? params.baseline : 0;
            if (!Number.isFinite(baseline)) reasons.push("its baseline must be a finite number");
            if (params.ignorePeaksBelow !== undefined && typeof params.ignorePeaksBelow !== "number")
              reasons.push("its ignore-peaks threshold is malformed");
            if (params.peaksAboveBaselineOnly !== undefined && typeof params.peaksAboveBaselineOnly !== "boolean")
              reasons.push("its peaks-above-baseline setting is malformed");
            const ignore = typeof params.ignorePeaksBelow === "number" ? params.ignorePeaksBelow : 0;
            if (!Number.isFinite(ignore) || ignore < 0 || ignore > 100)
              reasons.push("its ignore-peaks threshold must be between 0 and 100% of the Y range");
            const inputs = resolveInputs963(setsParam963() ?? defaultTitles963);
            if (!inputs.length && reasons.length === 0) reasons.push(`table “${table.name}” has no Y datasets`);
            if (reasons.length > 0) {
              report.analysesNotWritten.push(`${node.name} (${kind} — ${reasons.join("; ")})`);
              continue;
            }
            emit963(
              "AREA_UNDER_CURVE",
              "analyses/area_under_curve/parameters.schema.json",
              "0.0.0",
              { major: 0, minor: 0, subminor: 0, build: 0 },
              inputs.map(({ uid, title, idx }) => ({ uid, title, idx })),
              {
                calc: {
                  baseline: { useSpecificValue: true, value: baseline, firstRowsMeanCount: 1, lastRowsMeanCount: 0 },
                  peak: {
                    height: {
                      definePeakByAmplitudePercentage: true,
                      minimumAmplitudePercentage: ignore,
                      minimumYUnitCount: 0.0,
                    },
                    width: { ignoreNarrowPeak: false, adjacentPointCount: 2 },
                    calcPositivePeaksOnly: params.peaksAboveBaselineOnly === true,
                  },
                },
                output: output963,
              },
            );
          }
        } else {
          // multiple-regression / multiple-logistic-regression
          // (logistic shape: seq963d specimen captured Dec 25 2026 in
          // real Prism 11.2 — MULTIPLE_LOGISTIC_REGRESSION, outcome
          // 0/1, profile-likelihood CI default, diagnostics/graph
          // defaults verbatim from that specimen).
          // Table shape (sweep 161): the specimen MLR sheet sits on a
          // multivariable table; on any other written format it
          // registers instead of pointing at a table Prism would not
          // read as Multiple Variables.
          // Logistic exception (seq963d specimen): Prism runs
          // multiple logistic regression on a Column table, so that
          // shape writes too; MLR needs the multivariable shape.
          const logisticColumn963 =
            kind === "multiple-logistic-regression" && table.tableType === "column" && info.format === "column";
          if (table.tableType !== "multiple" && !logisticColumn963)
            reasons.push(`its table “${table.name}” is not a Multiple Variables table`);
          else if (info.format !== "multivariable" && !logisticColumn963)
            reasons.push(
              `its table “${table.name}” was written as a ${info.format} table, not multivariable — a ${kind} sheet needs the multivariable shape`,
            );
          const dependent = typeof params.dependent === "string" ? params.dependent : undefined;
          if (!dependent) reasons.push("its dependent variable is not named");
          const predictorsParam =
            Array.isArray(params.predictors) && params.predictors.every((x) => typeof x === "string")
              ? (params.predictors as string[])
              : undefined;
          if (params.predictors !== undefined && !predictorsParam)
            reasons.push("its predictor list is malformed");
          // Sets scope (sweep 161): params.sets limits the columns the
          // runner sees, so the dependent and every predictor must lie
          // inside it, and the fallback predictor list is drawn from
          // it — not from every dataset in the table.
          const setsTitles963 = setsParam963();
          const scopeInputs963 = setsTitles963 ? resolveInputs963(setsTitles963) : undefined;
          const scopePos963 = scopeInputs963 ? new Set(scopeInputs963.map((i) => i.pos)) : undefined;
          const depPos = dependent ? resolveSet(dependent) : -1;
          if (dependent && depPos < 0) reasons.push(`dependent variable “${dependent}” is not in table “${table.name}”`);
          if (depPos >= 0 && scopePos963 && !scopePos963.has(depPos))
            reasons.push(`its dependent variable “${dependent}” is outside its dataset list (sets)`);
          const explicit963 = !!(predictorsParam && predictorsParam.length);
          // Fallback (sweep 161, mirroring selectPredictors): every
          // other data-bearing variable in scope, excluding label and
          // empty columns (a label never enters a fit; an empty column
          // holds nothing to fit) and single-level categoricals (the
          // runner leaves those out of the default model). A
          // multi-level categorical stays in — and registers below,
          // because only CONTINUOUS variableInfo was observed.
          const fallbackTitles963 = (): string[] => {
            const candidates = scopeInputs963 ?? defaultDatasetEntries.map(({ i }) => inputOf(i));
            return candidates
              .filter((i) => i.pos !== depPos)
              .filter((i) => variableType963(i.title) !== "label")
              .filter((i) => datasetHasNumeric963(i.pos) || datasetHasText963(i.pos))
              .filter(
                (i) =>
                  !(
                    (variableType963(i.title) === "categorical" ||
                      (!datasetHasNumeric963(i.pos) && datasetHasText963(i.pos))) &&
                    datasetLevels963(i.pos).size <= 1
                  ),
              )
              .map((i) => i.title);
          };
          const predictorTitles = explicit963 ? predictorsParam! : fallbackTitles963();
          const predInputs: Input963[] = [];
          for (const title of predictorTitles) {
            const pos = resolveSet(title);
            if (pos < 0) {
              reasons.push(`predictor “${title}” is not in table “${table.name}”`);
              continue;
            }
            if (pos === depPos) {
              reasons.push(`predictor “${title}” is also the dependent variable`);
              continue;
            }
            if (scopePos963 && !scopePos963.has(pos)) {
              reasons.push(`its predictor “${title}” is outside its dataset list (sets)`);
              continue;
            }
            predInputs.push(inputOf(pos));
          }
          if (new Set(predInputs.map((i) => i.uid)).size !== predInputs.length)
            reasons.push("two of its predictors resolve to the same dataset");
          if (predInputs.length === 0 && reasons.length === 0)
            reasons.push("it has no predictors");
          // Only CONTINUOUS variableInfo was observed. The stored
          // variable type decides (sweep 161): a numeric-coded
          // categorical (1/2/3 levels) is categorical even though its
          // cells are numbers, and a label never enters a fit. A text
          // column with no stored type is categorical from its cells.
          // An empty dependent/predictor holds no data to fit.
          const checkVar963 = (pos: number, title: string, role: string) => {
            const type = variableType963(title);
            if (type === "label")
              reasons.push(`its ${role} “${title}” is a label variable — label variables never enter a fit`);
            else if (type === "categorical")
              reasons.push(`its categorical ${role} “${title}” — only continuous variables were observed in the corpus`);
            else if (!datasetHasNumeric963(pos)) {
              if (datasetHasText963(pos))
                reasons.push(
                  role === "dependent variable"
                    ? `its dependent variable “${title}” holds text — only continuous variables were observed in the corpus`
                    : `its categorical predictor “${title}” — only continuous variables were observed in the corpus`,
                );
              else reasons.push(`its ${role} “${title}” holds no data`);
            }
          };
          if (depPos >= 0) checkVar963(depPos, info.datasetTitles[depPos], "dependent variable");
          for (const pred of predInputs) checkVar963(pred.pos, pred.title, "predictor");
          if (kind === "multiple-logistic-regression") {
            if (
              params.ciMethod !== undefined &&
              params.ciMethod !== "profile" &&
              params.ciMethod !== "wald"
            )
              reasons.push(`its confidence-interval method “${String(params.ciMethod)}” is malformed`);
            // The sheet hardcodes outcome0/outcome1 as "0"/"1": a
            // dependent holding 1/2, 0/1/2, or a single class would
            // make Prism fit a different (or empty) model silently
            // (E4). Both 0 and 1 must be present, nothing else.
            if (depPos >= 0) {
              const outcomeLevels = new Set<number>();
              for (const c of info.datasetColumns[depPos] ?? [])
                for (let r = 0; r < rowCount963All; r++) {
                  const v = parseCell(cell963(c, r));
                  if (v !== null) outcomeLevels.add(v);
                }
              if (!(outcomeLevels.size === 2 && outcomeLevels.has(0) && outcomeLevels.has(1)))
                reasons.push(
                  `its outcome variable “${info.datasetTitles[depPos]}” must hold only 0 and 1 values, both present (found ${[...outcomeLevels].sort((a, b) => a - b).join(", ") || "none"})`,
                );
            }
          }
          if (reasons.length > 0) {
            report.analysesNotWritten.push(`${node.name} (${kind} — ${reasons.join("; ")})`);
            continue;
          }
          const dep = inputOf(depPos);
          const vars = [dep, ...predInputs];
          if (kind === "multiple-logistic-regression") {
            emit963(
              "MULTIPLE_LOGISTIC_REGRESSION",
              "analyses/multiple_logistic_regression/parameters.schema.json",
              "0.1.0",
              { major: 8, minor: 3, subminor: 0, build: 0 },
              vars.map(({ uid, title, idx }) => ({ uid, title, idx })),
              {
                model: {
                  dependentVariable: colOf(dep),
                  modelDef: [
                    { componentType: "INTERCEPT", variables: [] },
                    ...predInputs.map((p) => ({ componentType: "ADDITIVE", variables: [colOf(p)] })),
                  ],
                  variableInfo: vars.map((v) => ({ variable: colOf(v), variableType: "CONTINUOUS" })),
                  outcome0: { value: "0", label: "0" },
                  outcome1: { value: "1", label: "1" },
                  updateAutoReferenceLevels: true,
                },
                modelComparison: { method: "NO", alpha: 0.05 },
                confidence: {
                  calcCI: true,
                  ciMethod: params.ciMethod === "profile" ? "PROFILE_LIKELIHOOD" : "WALD",
                  calcSE: true,
                  confidenceLevel: 95.0,
                  ciOutputFormat: "RANGE",
                },
                diagnostics: {
                  oddsRatio: true,
                  parSignificanceTest: false,
                  parCorrelation: false,
                  parMulticollinearity: false,
                  r2MF: false,
                  r2CS: false,
                  r2NA: false,
                  r2TJ: true,
                  logLikelihood: false,
                  deviance: false,
                  aicc: true,
                  hlTest: true,
                  likelihoodRatioTest: false,
                  classificationTable: true,
                  rowClassification: true,
                  classificationCutoff: 0.5,
                  roc: true,
                  alpha: 0.05,
                },
                graph: {
                  curveBands: { type: "NONE", level: 95.0 },
                  plots: ["PREDICTED_VS_OBSERVED", "LOGISTIC_PLOT", "ROC_CURVE_PLOT"],
                },
                output: output963,
              },
            );
            continue;
          }
          emit963(
            "MULTIPLE_LINEAR_REGRESSION",
            "analyses/multiple_linear_regression/parameters.schema.json",
            "0.1.0",
            { major: 8, minor: 0, subminor: 0, build: 0 },
            vars.map(({ uid, title, idx }) => ({ uid, title, idx })),
            {
              model: {
                regressionType: "LS",
                dependentVariable: colOf(dep),
                modelDef: [
                  { componentType: "INTERCEPT", variables: [] },
                  ...predInputs.map((p) => ({ componentType: "ADDITIVE", variables: [colOf(p)] })),
                ],
                weighting: { type: "NO_WEIGHTING", k: 2.0 },
                variableInfo: vars.map((v) => ({ variable: colOf(v), variableType: "CONTINUOUS" })),
                updateAutoReferenceLevels: true,
              },
              modelComparison: { method: "NO", alpha: 0.05 },
              interpolation: { fromData: true, fromList: false, calcCI: false, pointsList: [] },
              confidence: {
                calcCI: true,
                ciMethod: "PROFILE_LIKELIHOOD",
                calcSE: true,
                confidenceLevel: 95.0,
                ciOutputFormat: "RANGE",
              },
              diagnostics: {
                parSignificanceTest: true,
                parCorrelation: true,
                parMulticollinearity: true,
                r2: true,
                adjR2: false,
                multipleR: false,
                ss: false,
                syx: false,
                rmse: false,
                aicc: false,
                normalityTestDP: true,
                normalityTestSW: true,
                normalityTestKS: true,
                normalityTestAD: true,
                alpha: 0.05,
              },
              graph: { plots: ["ACTUAL_VS_PREDICTED", "Y_VS_RESIDUAL"] },
              output: output963,
            },
            { major: 9, minor: 0, subminor: 0, build: 0 },
          );
        }
      } else {
        // Plugin analyses carry no analysisType — name the plugin id, not
        // "undefined", so the registry entry says what was dropped.
        report.analysesNotWritten.push(
          `${node.name} (${node.pluginAnalysisId ?? node.analysisType ?? "analysis"} — not yet supported in Prism)`,
        );
      }
    }
  }

  // Every analysis must be accounted for: nodes the loop never reached —
  // orphaned analyses at the project root, and analyses under a table that
  // was left out (no data columns) — are registered here, never dropped
  // silently. Written-but-frozen sheets are named too: their freeze state
  // has no .prism representation, so they are live again on open.
  for (const node of Object.values(project.nodes)) {
    if (node.type !== "analysis" || visitedAnalysisIds.has(node.id)) continue;
    const label = node.pluginAnalysisId ?? node.analysisType ?? "analysis";
    const parent = node.parentId ? project.nodes[node.parentId] : undefined;
    const reason = node.orphaned
      ? "orphaned (its source table was deleted) — not written"
      : parent?.type === "table" && !tableInfo.has(parent.id)
        ? `its table “${parent.name}” was left out — not written`
        : "it is not under any written table — not written";
    report.analysesNotWritten.push(`${node.name} (${label} — ${reason})`);
  }
  const frozenWritten: string[] = [];
  for (const t of tables) if (t.frozen && tableInfo.has(t.id)) frozenWritten.push(t.name);
  for (const node of Object.values(project.nodes)) {
    if (node.type === "analysis" && node.frozen && writtenAnalysisIds.has(node.id)) frozenWritten.push(node.name);
  }
  for (const infoNode of infoNodes) if (infoNode.frozen) frozenWritten.push(infoNode.name);
  if (frozenWritten.length) {
    issues.push({
      severity: "warning",
      message: `Frozen sheets were written without their freeze state (${frozenWritten.length}): ${frozenWritten.join("; ")} — a .prism file does not carry Titer's freeze state, so these sheets are live again on open.`,
    });
  }

  // Titer-local presentation on a sheet — the user's note on it, its
  // tags, its Navigator highlight, floating sticky notes — has no
  // .prism home, on tables, analyses and info sheets alike. Graphs,
  // figures and flow samples are already named as not written below, so
  // they are excluded here. Name the categories present (never the
  // note content); written-on-open values are unaffected. Colored
  // result cells on a written analysis are likewise presentation-only.
  for (const node of Object.values(project.nodes)) {
    if (node.type === "graph" || node.type === "figure" || node.type === "sample") continue;
    const bits: string[] = [];
    if (node.notes) bits.push("its note");
    if (node.tags?.length) bits.push(`its tags (${node.tags.join(", ")})`);
    if (node.highlight) bits.push("its highlight");
    if (node.floatingNotes?.length) {
      bits.push(`${node.floatingNotes.length} floating note${node.floatingNotes.length === 1 ? "" : "s"}`);
    }
    if (bits.length) {
      issues.push({
        severity: "warning",
        message: `“${node.name}” has ${bits.join("; ")} — not written to .prism.`,
      });
    }
  }
  for (const node of Object.values(project.nodes)) {
    if (node.type !== "analysis" || !writtenAnalysisIds.has(node.id)) continue;
    const resultColorCount = node.resultCellBackgrounds ? Object.keys(node.resultCellBackgrounds).length : 0;
    if (resultColorCount > 0) {
      issues.push({
        severity: "warning",
        message: `“${node.name}” has ${resultColorCount} colored result cell${resultColorCount === 1 ? "" : "s"} — result cell colors are not written to .prism.`,
      });
    }
  }
  // Tables and info sheets the root-order loops never reached (missing
  // from rootOrder) are left out entirely — name them, like the
  // unvisited analyses above, instead of dropping them silently.
  const writtenInfoIds = new Set(infoNodes.map((n) => n.id));
  for (const node of Object.values(project.nodes)) {
    if (node.type === "table" && !visitedTableIds.has(node.id)) {
      issues.push({
        severity: "warning",
        message: `“${node.name}” is missing from the project order — the table was left out and not written to .prism.`,
      });
    }
    if (node.type === "info" && !writtenInfoIds.has(node.id)) {
      issues.push({
        severity: "warning",
        message: `“${node.name}” is missing from the project order — the info sheet was left out and not written to .prism.`,
      });
    }
  }

  // One Prism analysis per Titer node, not per source analysis (the importer
  // splits one Prism 4PL over two datasets into two nodes) — say so plainly.
  const analysisNodes = report.analyses.length;
  if (analysisNodes > 0) {
    issues.push({
      severity: "warning",
      message: `Analyses are written one per Titer node (${analysisNodes} written) — a Prism analysis over two datasets becomes two Titer nodes on import, and each writes back as its own analysis.`,
    });
  }
  // Multiple-t-tests correction substitutions (seq 289): Prism has no
  // plain-Holm option and no observed Benjamini-Hochberg fdr.test, so the
  // written file uses Prism's nearest methods and Prism recomputes the
  // adjusted p-values on open — they will differ slightly from Titer's.
  if (holmSidakWritten.length) {
    issues.push({
      severity: "warning",
      message: `Multiple t tests with Holm correction (${holmSidakWritten.length} written) use Prism's Holm-Šídák method instead — Prism offers no plain-Holm option, so the adjusted p-values Prism computes on open will differ slightly from Titer's Holm values.`,
    });
  }
  if (bkyWritten.length) {
    issues.push({
      severity: "warning",
      message: `Multiple t tests with FDR correction (${bkyWritten.length} written) use Prism's two-stage Benjamini-Krieger-Yekutieli method instead of Titer's Benjamini-Hochberg — the q-values Prism computes on open will differ from Titer's.`,
    });
  }
  const graphsWarning = graphsLayoutsWarning(
    report,
    "Prism stores them in a binary format it does not document.",
    unwrittenGraphNames(project),
  );
  if (graphsWarning) issues.push(graphsWarning);
  // The graphs/layouts warning above already names every graph and
  // figure once (its labelled detail list) — no per-kind restatement
  // here, or each is named two to three times in one report. What it
  // does not cover still gets named item by item: flow samples, saved
  // layout style presets and project scripts are none of them written,
  // and none of them may vanish unnamed. Naming follows seq 289 /
  // PR #42: a Titer figure node is a Prism "layout" (its
  // `layoutsNotWritten`), while `savedLayouts` are Titer's own
  // graph-style presets — never just "layouts", so the two are not
  // conflated when both warnings appear.
  const allNodes = Object.values(project.nodes);
  const sampleNames = allNodes.filter((n) => n.type === "sample").map((n) => n.name);
  if (sampleNames.length) {
    issues.push({
      severity: "warning",
      message: `Flow samples not written (${sampleNames.length}): ${sampleNames.join("; ")} — a .prism file carries no flow samples.`,
    });
  }
  // Saved layout style presets are named once, by the structured
  // `savedLayoutsNotWritten` field the formatters/loss report render
  // (sweep 159, mirroring folders) — a writer issue here named every
  // preset twice.
  // Table folders are named once, by the structured
  // `foldersNotWritten` field the formatters/loss report render
  // (sweep 158) — a writer issue here named every folder twice.
  if (project.scripts?.length) {
    issues.push({
      severity: "warning",
      message: `Project scripts not written (${project.scripts.length}): ${project.scripts.map((s) => s.name).join("; ")} — .prism does not carry Titer scripts.`,
    });
  }
  // Project-level blocks with no .prism home — the template envelope, the
  // project name and any forward-compat unknown keys — are named too, so
  // exporting never silently strips them.
  if (project.template) {
    issues.push({
      severity: "warning",
      message: `Template details not written: “${project.template.name ?? "(unnamed)"}” (${project.template.kind}) — a .prism file carries no template block, so the sheets were written as a plain project.`,
    });
  }
  if (project.projectName) {
    issues.push({
      severity: "warning",
      message: `Project name not written: “${project.projectName}” — a .prism file carries no project name in Titer's verified file corpus.`,
    });
  }
  const unknownKeys = [...Object.keys(project.fileUnknowns ?? {}), ...Object.keys(project.projectUnknowns ?? {})];
  if (unknownKeys.length) {
    issues.push({
      severity: "warning",
      message: `Unknown file/project keys not written (${unknownKeys.length}): ${unknownKeys.join(", ")} — future-version data a .prism file cannot carry.`,
    });
  }

  // Info sheets: one `info/<uid>/sheet.json` each, listed in document.json's
  // sheets.info — the shape the importer reads (an InfoSheet with title,
  // notesText and name/value constants). The trailing empty constant Prism
  // writes is a new-row placeholder Titer doesn't emit. `selectedCellsRange`
  // is REQUIRED, not cosmetic: real Prism 11.2.0 dereferences it
  // unconditionally on open, so omitting it crashes Prism (EXC_BAD_ACCESS /
  // SIGSEGV, KERN_INVALID_ADDRESS at 0x0 — seq 175, regression on 1.6.2).
  // Bisection (Nov 18, 24 files in real Prism 11.2.0) proved the field
  // alone is sufficient: a selectedCellsRange-only variant opens clean,
  // while uiState-only still crashes. Value is the real-Prism default.
  const infoUids: string[] = [];
  for (const [infoIdx, infoNode] of infoNodes.entries()) {
    const infoUid = crypto.randomUUID().toUpperCase();
    infoUids.push(infoUid);
    titles[infoUid] = { title: infoNode.name };
    if (infoNode.info?.linkedTableId) {
      issues.push({
        severity: "warning",
        message: `“${infoNode.name}” is linked to one table — the link is not written to .prism (info sheets are project-level there), so it comes back unlinked; its constants and sheet notes are written.`,
      });
    }
    // A constant's own notes (script-only, seq 228) are NOT written: no
    // verified Prism file carries a `notes` field on an info constant
    // (real Prism 11 corpus constants are name + value only), and writing
    // an invented field into a .prism file risks Prism rejecting or
    // silently discarding it. Name the constants instead of dropping
    // their notes silently; names, values and the sheet notes are written.
    // A nameless constant can't be hooked by name and Titer's own importer
    // drops it on open — leave it out here (mirroring .pzfx) and name the
    // loss, instead of writing a constant that vanishes on the way back.
    const blankConstants = (infoNode.info?.constants ?? []).filter((c) => c.name.trim() === "");
    if (blankConstants.length) {
      issues.push({
        severity: "warning",
        message: `“${infoNode.name}” has ${blankConstants.length} info constant${blankConstants.length === 1 ? "" : "s"} with no name — left out of the .prism file; a nameless constant can't be referenced or re-imported.`,
      });
    }
    const notedConstants = (infoNode.info?.constants ?? []).filter((c) => c.notes);
    if (notedConstants.length) {
      issues.push({
        severity: "warning",
        message: `“${infoNode.name}” has notes on ${notedConstants.length} info constant${notedConstants.length === 1 ? "" : "s"} (${notedConstants.map((c) => c.name).join(", ")}) — constant notes are not written to .prism, so they stay in Titer; the constant names and values and the sheet notes are written.`,
      });
    }
    setJson(`info/${infoUid}/sheet.json`, {
      "@class": "InfoSheet",
      $id: "sheets/info_sheet/info_sheet.schema.json",
      uid: infoUid,
      // seq 289: info sheets get distinct fenIDs (0, 2, … — the
      // original's pattern: "Project info 1" 0, "*Project info 1" 2);
      // the hardcoded 0 on every info sheet duplicated the id.
      fenID: infoIdx * 2,
      title: infoNode.name,
      notesText: infoNode.info?.notes ?? "",
      selectedCellsRange: {
        endCell: { row: 0, column: 0 },
        startCell: { row: 0, column: 0 },
      },
      // Name + value only — the verified Prism constant shape. A
      // constant's own notes are warned about above, never written as an
      // invented `notes` field Prism has not been verified to accept.
      constants: (infoNode.info?.constants ?? [])
        .filter((c) => c.name.trim() !== "")
        .map((c) => ({ name: c.name, value: c.value })),
    });
    report.infoSheets.push(infoNode.name);
  }

  setJson("document.json", {
    "@class": "Document",
    creationDate: new Date().toISOString(),
    createdBy: { name: "Titer", version: appVersion },
    formatVersion: "1-4-1",
    minFormatVersion: "1-4-0",
    minPrismVersion: "10.3.0",
    sheets: {
      graphs: [],
      layouts: [],
      analyses: analysisUids,
      info: infoUids,
      data: dataSheetUids,
    },
    sheetAttributesMap: titles,
  });

  const bytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  return { bytes, report };
}
