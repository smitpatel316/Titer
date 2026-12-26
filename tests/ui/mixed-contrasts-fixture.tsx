import { createRoot } from "react-dom/client";
import { AnalysisResultsView } from "../../src/views/analyses/analysis-results-view";
import type { AnalysisResult } from "../../src/stats/types";

const sampleResult: AnalysisResult = {
  testType: "mixed-effects",
  subtitle: "Mixed-effects model (random intercept)",
  equation: "y ~ T + (1 | subject)",
  stats: [
    { label: "Observations used", value: 21 },
    { label: "Subjects (groups)", value: 6 },
  ],
  groups: [
    { name: "T0", n: 6, mean: 10.92, sd: 0.85, sem: 0.35, median: 10.95, q1: 10.2, q3: 11.5, min: 9.8, max: 12.1 },
    { name: "T1", n: 5, mean: 13.4, sd: 0.99, sem: 0.44, median: 13.1, q1: 12.8, q3: 14.0, min: 12.3, max: 14.8 },
  ],
  notes: "Post-hoc contrasts fit a factor-coded model across 4 T levels (Kenward-Roger denominator DF, Tukey multiplicity adjustment).",
  coefficients: [
    { term: "Intercept", estimate: 10.92, stdError: 0.35, t: 31.2, p: 0.0001, df: 10.5 },
  ],
  varianceComponents: [
    { group: "Subject", component: "Intercept", variance: 0.4, sd: 0.63 },
    { group: "Residual", component: "Residual", variance: 0.3, sd: 0.55 },
  ],
  comparisonsLabel: "Post-hoc contrasts across T — Tukey (Kenward-Roger DF)",
  comparisons: [
    {
      group1: "T0",
      group2: "T1",
      diff: -2.48,
      low: -3.95,
      high: -1.01,
      t: -5.42,
      df: 12.34,
      rawP: 0.0002,
      p: 0.0009,
    },
    {
      group1: "T0",
      group2: "T2",
      diff: -4.84,
      low: -6.31,
      high: -3.37,
      t: -10.58,
      df: 12.34,
      rawP: 0.00001,
      p: 0.00005,
    },
  ],
};

createRoot(document.getElementById("root")!).render(<AnalysisResultsView result={sampleResult} />);
