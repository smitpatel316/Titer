// Pure contextual AI analysis serializer and single-undo turn snapshot/diff (Roadmap A5-2).
//
// Builds concise, token-bounded prompts from structured AnalysisResult objects
// (never dumps raw table cell arrays) and captures immutable project snapshots
// so multi-tool AI turns can be summarized as clickable node pills and reverted
// in one click.
import type { AnalysisParams, AnalysisResult } from "../stats/types";
import type { ProjectNode } from "../store/types";

export type AiInterpretationFocus = "interpret" | "assumptions" | "methods";

export interface BuildInterpretationPromptOptions {
  nodeName: string;
  result: AnalysisResult;
  params?: AnalysisParams;
  focus?: AiInterpretationFocus;
  maxChars?: number;
}

const DEFAULT_MAX_CHARS = 4000;
const MAX_GROUPS = 12;
const MAX_COMPARISONS = 12;
const MAX_COEFFICIENTS = 15;

const FOCUS_INSTRUCTIONS: Record<AiInterpretationFocus, string> = {
  interpret:
    "Interpret the statistical findings clearly for a bench scientist: highlight effect size, precision/CI, statistical vs practical significance, and what the result does and does not show.",
  assumptions:
    "Audit the statistical assumptions of this test based on the reported diagnostics and notes. Flag any potential violations (normality, equal variance, missingness, sample size) and suggest appropriate alternatives if warranted.",
  methods:
    "Draft a concise, publication-ready Methods & Results sentence reporting the test, software details if present, test statistic, degrees of freedom, and P value accurately.",
};

function fmtVal(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "—";
  if (v === 0) return "0";
  if (Math.abs(v) < 0.001 || Math.abs(v) >= 1e5) return v.toExponential(3);
  return String(Number(v.toPrecision(4)));
}

/** Build a deterministic, token-bounded prompt for interpreting an analysis result. */
export function buildAnalysisInterpretationPrompt(opts: BuildInterpretationPromptOptions): string {
  const focus: AiInterpretationFocus = opts.focus ?? "interpret";
  const maxChars = Math.max(200, opts.maxChars ?? DEFAULT_MAX_CHARS);
  const { result, nodeName } = opts;

  const lines: string[] = [
    FOCUS_INSTRUCTIONS[focus],
    "",
    `Analysis: ${nodeName} (${result.testType}${result.subtitle ? ` — ${result.subtitle}` : ""})`,
  ];

  if (result.equation) {
    lines.push(`Equation: ${result.equation}`);
  }
  if (opts.params) {
    const paramSummary = Object.entries(opts.params)
      .filter(([, v]) => v !== undefined && (typeof v === "string" || typeof v === "number" || typeof v === "boolean"))
      .map(([k, v]) => `${k}=${String(v)}`)
      .slice(0, 12);
    if (paramSummary.length > 0) {
      lines.push(`Parameters: ${paramSummary.join(", ")}`);
    }
  }

  if (result.stats.length > 0) {
    lines.push("", "Key statistics:");
    for (const s of result.stats.slice(0, 20)) {
      const val = typeof s.value === "number" ? fmtVal(s.value) : String(s.value ?? "—");
      lines.push(`- ${s.label}: ${val}`);
    }
    if (result.stats.length > 20) lines.push(`- (+${result.stats.length - 20} more statistics omitted)`);
  }

  if (result.groups && result.groups.length > 0) {
    lines.push("", "Group summaries:");
    for (const g of result.groups.slice(0, MAX_GROUPS)) {
      lines.push(`- ${g.name}: n=${g.n}, mean=${fmtVal(g.mean)}, SD=${fmtVal(g.sd)}, SEM=${fmtVal(g.sem)}`);
    }
    if (result.groups.length > MAX_GROUPS) lines.push(`- (+${result.groups.length - MAX_GROUPS} more groups omitted)`);
  }

  if (result.coefficients && result.coefficients.length > 0) {
    lines.push("", "Model coefficients:");
    for (const c of result.coefficients.slice(0, MAX_COEFFICIENTS)) {
      lines.push(
        `- ${c.term}: est=${fmtVal(c.estimate)}, SE=${fmtVal(c.stdError)}, t=${fmtVal(c.t)}, df=${fmtVal(c.df)}, P=${fmtVal(c.p)}`,
      );
    }
    if (result.coefficients.length > MAX_COEFFICIENTS) {
      lines.push(`- (+${result.coefficients.length - MAX_COEFFICIENTS} more coefficients omitted)`);
    }
  }

  if (result.comparisons && result.comparisons.length > 0) {
    const label = result.comparisonsLabel ?? "Multiple comparisons";
    lines.push("", `${label}:`);
    for (const c of result.comparisons.slice(0, MAX_COMPARISONS)) {
      const pair = c.group2 ? `${c.group1} vs. ${c.group2}` : c.group1;
      const pLabel = result.comparisonsQValues ? "q" : "adj P";
      const ci = c.low != null && c.high != null ? `, 95% CI [${fmtVal(c.low)}, ${fmtVal(c.high)}]` : "";
      lines.push(`- ${pair}: diff=${fmtVal(c.diff)}${ci}, ${pLabel}=${fmtVal(c.p)}`);
    }
    if (result.comparisons.length > MAX_COMPARISONS) {
      lines.push(`- (+${result.comparisons.length - MAX_COMPARISONS} more comparisons omitted)`);
    }
  }

  if (result.notes?.trim()) {
    lines.push("", `Notes: ${result.notes.trim()}`);
  }

  const full = lines.join("\n");
  if (full.length <= maxChars) return full;
  const suffix = "\n… [truncated to stay within prompt budget]";
  return `${full.slice(0, Math.max(0, maxChars - suffix.length))}${suffix}`;
}

export interface AiTurnDocumentState {
  nodes: Record<string, ProjectNode>;
  rootOrder: string[];
  childOrder: Record<string, string[]>;
  activeNodeId: string | null;
}

export interface AiTurnSnapshot {
  readonly state: AiTurnDocumentState;
  readonly capturedAt: number;
}

export interface AiTurnNodeRef {
  id: string;
  name: string;
  type: ProjectNode["type"];
}

export interface AiTurnDiff {
  added: AiTurnNodeRef[];
  modified: AiTurnNodeRef[];
  removed: AiTurnNodeRef[];
  totalChanges: number;
}

function deepClone<T>(value: T): T {
  if (typeof structuredClone === "function") return structuredClone(value);
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Capture an immutable snapshot of project document state prior to an AI turn. */
export function captureAiTurnSnapshot(doc: AiTurnDocumentState): AiTurnSnapshot {
  return { state: deepClone(doc), capturedAt: Date.now() };
}

/** Restore a fresh deep clone of the state captured by `captureAiTurnSnapshot`. */
export function restoreAiTurnSnapshot(snapshot: AiTurnSnapshot): AiTurnDocumentState {
  return deepClone(snapshot.state);
}

/** Compute added, modified, and removed nodes between two document states. */
export function summarizeAiTurnDiff(before: AiTurnDocumentState, after: AiTurnDocumentState): AiTurnDiff {
  const added: AiTurnNodeRef[] = [];
  const modified: AiTurnNodeRef[] = [];
  const removed: AiTurnNodeRef[] = [];

  for (const [id, node] of Object.entries(after.nodes)) {
    const prev = before.nodes[id];
    if (!prev) {
      added.push({ id, name: node.name, type: node.type });
    } else if (JSON.stringify(prev) !== JSON.stringify(node)) {
      modified.push({ id, name: node.name, type: node.type });
    }
  }
  for (const [id, node] of Object.entries(before.nodes)) {
    if (!after.nodes[id]) {
      removed.push({ id, name: node.name, type: node.type });
    }
  }

  return {
    added,
    modified,
    removed,
    totalChanges: added.length + modified.length + removed.length,
  };
}
