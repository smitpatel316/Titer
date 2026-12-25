// Shared types, option tables, and tiny helper rows for the Format panel's Statistics, Data, and Style sections.
import * as React from "react";
import { Button, Select } from "../../ui/controls";
import { Row } from "../../components/inspector";
import type { AnalysisPickerValue, AnalysisType } from "../../stats/types";
import { analysisLabel } from "../analyses";
import type {
  GraphOptions,
  GraphType,
  ProjectNode,
  TableType,
} from "../../store/types";
import type { SummaryFormat } from "../../lib/summary-format";
import type { SigComparison } from "./significance-overlay";
import type { SetOptions } from "./panel-controls";

export interface SectionContext {
  graphType: GraphType;
  tableType?: TableType;
  options: GraphOptions;
  set: SetOptions;
  /** The analyses of the graph's table: sources for significance stars and fitted lines. */
  analyses: ProjectNode[];
  /** Every analysis in the project: a grouped-scatter's significance can
   *  come from copy tables, not just its own. */
  allAnalyses?: ProjectNode[];
  /** Each analysis's parent table name, for the multi-source picker. */
  analysisTables?: Record<string, string>;
  /** The chosen analysis's pairs; null while it runs. */
  comparisons: SigComparison[] | null;
  seriesNames: string[];
  /** The data sets it can show or leave out (`choosableSets`). */
  sets: string[];
  /** The tables this graph plots (#48): the primary first, then the
   *  extra sources — with the tables that could still be added, and the
   *  add/remove handlers. Omitted outside the graph view. */
  sourceTables?: { id: string; name: string; primary: boolean }[];
  availableSourceTables?: { id: string; name: string }[];
  onAddSourceTable?: (id: string) => void;
  onRemoveSourceTable?: (id: string) => void;
  /** Volcano on a grouped table: the groups it can compare (Titer computes the DEGs). */
  volcanoGroups?: string[];
  /** FlowJo (seq 450): the samples / parameters / populations the Data
   *  section's flow pickers offer, for a flow graph. Absent otherwise. */
  flow?: {
    /** The project's samples, in outline order. */
    samples: { id: string; name: string }[];
    /** Parameters of the chosen sample. */
    params: string[];
    /** Populations of the chosen sample's gating tree. */
    populations: { id: string; name: string }[];
    /** Whether the chosen sample's events are loaded in the viewer store. */
    loaded: boolean;
  };
  /** Its rows holding values of the two groups compared that gave no gene. */
  volcanoLeftOut: number;
  /** A volcano's P values under 0, which it can't draw. */
  volcanoBelowZero: number;
  /** The values at or under 0 a log axis can't show, on X, on Y, and on the right Y. */
  logLeftOut: { x: number; y: number; y2: number };
  /** Each axis's title as drawn, so Text shows a title given by default. */
  drawnTitles?: Partial<Record<"x" | "y" | "y2", string>>;
  /** Every row holding data is titled by a number: connected lines can stand at them. */
  atValues: boolean;
  /** A histogram's typed bin width makes too many bins (its automatic ones are drawn). */
  binsTooMany: boolean;
  /** An XY table whose data sets hold replicates. */
  replicates: boolean;
  /** The table's sub-column format ("replicates", or the summaries its
   *  sub-columns hold) — only the summary-conditional Data choices read it. */
  summary?: SummaryFormat;
  /** ROC curve: the truth column's distinct values, the Data section's
   *  Positive-class choices. Absent unless the graph is an ROC curve. */
  rocTruthValues?: string[];
  numericNames: string[];
  allNames: string[];
  /** The chosen regression's failure, when it couldn't be fitted. */
  fitError: string | null;
  /** Starts `test` (its wizard), or with none opens the New Analysis picker; on `sets`
   *  (their wizard question answered) when given. */
  onNewAnalysis: (test?: AnalysisPickerValue, sets?: string[]) => void;
  /** Volcano: selects the genes named (comma-separated); returns the names no gene has. */
  onFindGenes: (query: string) => string[];
}

// The analyses whose results name pairs of columns with a P value.
export const SIGNIFICANCE_SOURCES = new Set<AnalysisType | undefined>([
  "compare-two-groups",
  "anova",
  "kruskal-wallis",
  "rm-anova",
  "friedman",
]);

/** A grouped graph's: comparisons between its cells. */
export const GROUPED_SOURCES = new Set<AnalysisType | undefined>(["two-way-anova", "multiple-t-tests"]);

export const CENTER_ITEMS = [
  { value: "mean" as const, label: "Mean" },
  { value: "median" as const, label: "Median" },
  { value: "geomean" as const, label: "Geometric mean" },
];
// The graphs that draw a center with error bars; Individual values and Interleaved
// scatter draw it as a short line, styled with them.
export const WITH_ERROR_BARS = new Set<GraphType>([
  "individual",
  "mean-error",
  "column-hbars",
  "grouped-bars",
  "grouped-hbars",
  "grouped-scatter",
  "grouped-lines",
]);
export const WITH_CENTER_LINE = new Set<GraphType>(["individual", "grouped-scatter"]);

export const ERROR_ITEMS = [
  { value: "none" as const, label: "None" },
  { value: "sd" as const, label: "SD" },
  { value: "sem" as const, label: "SEM" },
  { value: "ci" as const, label: "95% CI" },
  { value: "range" as const, label: "Range" },
  { value: "iqr" as const, label: "Interquartile range" },
  { value: "geosd" as const, label: "Geometric SD" },
  { value: "geoci" as const, label: "Geometric 95% CI" },
];

/** Names in a sentence: “A”, “B” and “C”. */
export const listOf = (names: string[]) => {
  const quoted = names.map((n) => `“${n}”`);
  return quoted.length > 1 ? `${quoted.slice(0, -1).join(", ")} and ${quoted.at(-1)}` : (quoted[0] ?? "");
};

export function NoAnalysis({
  test,
  onNewAnalysis,
  children,
}: {
  test?: AnalysisPickerValue;
  onNewAnalysis: (test?: AnalysisPickerValue) => void;
  children: React.ReactNode;
}) {
  return (
    <>
      <p className="text-small text-secondary">{children}</p>
      <Button className="self-start" onClick={() => onNewAnalysis(test)}>
        New {test ? analysisLabel(test) : "Analysis"}…
      </Button>
    </>
  );
}

export function AnalysisRow({
  analyses,
  value,
  onChange,
  label = "Analysis",
}: {
  analyses: ProjectNode[];
  value: string | undefined;
  onChange: (id: string | undefined) => void;
  label?: string;
}) {
  return (
    <Row label={label}>
      <Select
        value={value ?? ""}
        onChange={(v) => onChange(v || undefined)}
        placeholder="None"
        options={analyses.map((a) => ({ value: a.id, label: a.name }))}
      />
    </Row>
  );
}

export function CoxControls({ analyses, options, set }: { analyses: ProjectNode[]; options: GraphOptions; set: SetOptions }) {
  return (
    <AnalysisRow
      analyses={analyses}
      value={options.coxAnalysisId}
      onChange={(coxAnalysisId) => set({ coxAnalysisId })}
    />
  );
}
