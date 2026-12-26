// Clean-room validation parity catalog referencing repo-verified test suites (Roadmap S2-6).
// Every entry cites an actual test file on disk — zero unverified claims.
// Sweep 175 E10: tested library only — the viewer component is not
// yet wired into the app or the validation site; do not claim it is.

export type ParityOracle = "Prism 11.2" | "NIST StRD" | "R / CRAN" | "Analytic (closed-form)";
export type ParityStatus = "exact-match" | "tolerance-match" | "documented-divergence";

export interface ValidationParityEntry {
  id: string;
  analysis: string;
  oracle: ParityOracle;
  metric: string;
  tolerance: string;
  status: ParityStatus;
  testFile: string;
  notes: string;
}

export const VALIDATION_PARITY_CATALOG: readonly ValidationParityEntry[] = [
  {
    id: "nested-t-reml",
    analysis: "Nested t test (REML)",
    oracle: "Prism 11.2",
    metric: "t = 3.011, df = 4, F = 9.065, P = 0.0395",
    tolerance: "4 sig figs",
    status: "exact-match",
    testFile: "tests/nested-reml.ts",
    notes: "Matches real Prism 11.2 specimen seq963b-nested-t.prism with zero-clamped subcolumn variance.",
  },
  {
    id: "nested-anova-reml",
    analysis: "Nested one-way ANOVA (REML)",
    oracle: "Prism 11.2",
    metric: "F = 56.40, df = (2, 6), P = 0.0001 + Šídák adj P",
    tolerance: "4 sig figs",
    status: "exact-match",
    testFile: "tests/nested-reml.ts",
    notes: "Matches real Prism 11.2 specimen seq963b-nested-anova.prism.",
  },
  {
    id: "mixed-effects-satt",
    analysis: "Mixed-effects post-hoc (Satterthwaite)",
    oracle: "R / CRAN",
    metric: "diff, t, df, raw P vs lmerTest::contest1D",
    tolerance: "1e-8 abs",
    status: "tolerance-match",
    testFile: "tests/mixed-contrasts.ts",
    notes: "Unbalanced repeated-measures factor-coded contrast parity verified in webR.",
  },
  {
    id: "mixed-effects-kr",
    analysis: "Mixed-effects post-hoc (Kenward-Roger)",
    oracle: "R / CRAN",
    metric: "diff, t, df, raw P vs pbkrtest::vcovAdj + get_Lb_ddf",
    tolerance: "1e-8 abs",
    status: "tolerance-match",
    testFile: "tests/mixed-contrasts.ts",
    notes: "Unbalanced repeated-measures KR contrast parity verified in webR.",
  },
  {
    id: "meta-analysis-rma",
    analysis: "Meta-analysis (FE, DL, REML)",
    oracle: "R / CRAN",
    metric: "Pooled effect, Q, I², τ² vs metafor::rma (BCG dataset)",
    tolerance: "1e-6 abs",
    status: "tolerance-match",
    testFile: "tests/meta-analysis.ts",
    notes: "Log-RR and log-OR binary 2×2 synthesis cross-checked against metafor.",
  },
  {
    id: "nca-pk",
    analysis: "Non-Compartmental PK (NCA)",
    oracle: "Analytic (closed-form)",
    metric: "Cmax, AUC, AUMC, MRTinf, Vss, λz",
    tolerance: "1e-6 rel",
    status: "tolerance-match",
    testFile: "tests/pharma-nca-synergy.ts",
    notes: "Exact 1-compartment IV bolus and oral linear-up/log-down trapezoidal checks against closed-form values; no CRAN package is compared.",
  },
  {
    id: "drug-synergy",
    analysis: "Drug Synergy (Bliss, HSA, Loewe, ZIP)",
    oracle: "Analytic (closed-form)",
    metric: "Bliss independence, sham Loewe invariance, identifiability",
    tolerance: "1e-4 abs",
    status: "tolerance-match",
    testFile: "tests/pharma-nca-synergy.ts",
    notes: "Analytic invariance/identifiability checks only; no CRAN package is compared. Refuses sparse <3 positive-dose grids loudly for Loewe/ZIP.",
  },
  {
    id: "anova-effect-sizes",
    analysis: "ANOVA family (ω², η², post-hoc)",
    oracle: "R / CRAN",
    metric: "Omega² / partial ω², Dunnett, Games-Howell",
    tolerance: "1e-6 abs",
    status: "tolerance-match",
    testFile: "tests/parity2/anova-family.ts",
    notes: "One-way, RM, two-way, three-way, nested, and multifactor ANOVA pins.",
  },
  {
    id: "nonlinear-4pl-nist",
    analysis: "Nonlinear regression & NIST StRD",
    oracle: "NIST StRD",
    metric: "Certified parameter estimates & residual SD",
    tolerance: "dataset pin",
    status: "tolerance-match",
    testFile: "tests/reference.ts",
    notes: "Canonical reference corpus spanning NIST StRD and core R-backed analyses.",
  },
  {
    id: "mixed-dunnett-sidak-label",
    analysis: "Mixed-effects vs-control post-hoc",
    oracle: "Prism 11.2",
    metric: "Šídák-adjusted vs-control family (no mvtnorm)",
    tolerance: "documented",
    status: "documented-divergence",
    testFile: "tests/mixed-contrasts.ts",
    notes: "Explicitly labeled 'vs <control> (Šídák-adjusted)' rather than claiming multivariate-t Dunnett.",
  },
];

export function filterParityCatalog(
  entries: readonly ValidationParityEntry[],
  opts?: { oracle?: ParityOracle | "all"; query?: string },
): ValidationParityEntry[] {
  const oracle = opts?.oracle ?? "all";
  const q = opts?.query?.trim().toLowerCase() ?? "";
  return entries.filter((e) => {
    if (oracle !== "all" && e.oracle !== oracle) return false;
    if (!q) return true;
    return `${e.analysis} ${e.oracle} ${e.metric} ${e.notes} ${e.testFile}`.toLowerCase().includes(q);
  });
}

export function summarizeParityCatalog(entries: readonly ValidationParityEntry[]) {
  return {
    total: entries.length,
    exactMatch: entries.filter((e) => e.status === "exact-match").length,
    toleranceMatch: entries.filter((e) => e.status === "tolerance-match").length,
    documentedDivergence: entries.filter((e) => e.status === "documented-divergence").length,
  };
}

export function formatParityCatalogMarkdown(entries: readonly ValidationParityEntry[]): string {
  const lines = [
    "| Analysis | Oracle | Metric | Tolerance | Status | Test |",
    "| :--- | :--- | :--- | :--- | :--- | :--- |",
  ];
  const cell = (v: string) => v.replace(/\|/g, "\\|").replace(/[\r\n]+/g, " ");
  for (const e of entries) {
    lines.push(
      `| ${cell(e.analysis)} | ${cell(e.oracle)} | ${cell(e.metric)} | ${cell(e.tolerance)} | ${cell(e.status)} | \`${cell(e.testFile)}\` |`,
    );
  }
  return lines.join("\n");
}
