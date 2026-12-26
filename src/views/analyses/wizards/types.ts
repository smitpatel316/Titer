// Types, input validators, and analysis-to-wizard mapping for analysis wizards.
import type { Dataset } from "../../../lib/dataset";
import type { TableType, RowGroup } from "../../../store/types";
import type { AnalysisParams, AnalysisPickerValue, AnalysisType, SelectTransformKind } from "../../../stats/types";
import { constantRefName, isConstantRef } from "../../../lib/info-sheets";

export type Answer = string | number | string[];
export type Answers = Record<string, Answer | undefined>;

export type Question = { id: string; ask: string } & (
  | {
      kind: "choice";
      options: { value: string; label: string }[];
      /** Adds "Not sure — check for normality first", answered "yes" or "no" by Shapiro-Wilk. */
      normality?: boolean;
      /** What the wizard says when this choice has no options (M18): the step
       *  is blocked with this message instead of throwing. */
      emptyMessage?: string;
    }
  | {
      kind: "number";
      label: string;
      initial: number;
      min?: number;
      max?: number;
      step?: number;
      validate?: (value: number) => string | undefined;
    }
  /** Several of `options`, all ticked at first unless `initial` names the
   *  starting selection (an optional `min: 0` question may start empty):
   *  at least `min` (1 by default), at most `max` when given (sweep 176
   *  C17 — meta-analysis takes exactly an effect and an SE column). */
  | { kind: "names"; options: string[]; min?: number; max?: number; initial?: string[] }
  /** Free text, a single line — the answer is the raw string. `parse` checks
   *  it before Next is allowed (blank counts as valid when `parse` says so);
   *  without it, the text must parse as comma-separated numbers. */
  | { kind: "text"; label: string; initial: string; placeholder?: string; parse?: (text: string) => { error?: string } }
);

/** Parse a comma-separated list of numbers (the default check for a `text`
 *  question without its own `parse` — see analysis-wizard.tsx).
 *  Empty entries are ignored; a non-numeric entry, or an empty list, is an
 *  error naming the problem. */
export function parseUnknowns(text: string): { values: number[]; error?: string } {
  const entries = text
    .split(",")
    .map((e) => e.trim())
    .filter((e) => e !== "");
  if (!entries.length) return { values: [], error: "Enter at least one unknown Y value." };
  const bad = entries.find((e) => !Number.isFinite(Number(e)));
  if (bad !== undefined)
    return { values: [], error: `“${bad}” is not a number — enter unknown Y values separated by commas.` };
  return { values: entries.map(Number) };
}

/** Parse a comma-separated list of expected values (chi-square goodness of
 *  fit): every entry a finite number above 0 — a category the theory says
 *  never occurs can't be tested this way (the runner says so too, and also
 *  checks the counts add up to the observed total, the percentages to 100). */
export function parseExpectedValues(text: string): { values: number[]; error?: string } {
  const entries = text
    .split(",")
    .map((e) => e.trim())
    .filter((e) => e !== "");
  if (!entries.length)
    return { values: [], error: "Enter the expected values, one per category, separated by commas." };
  const bad = entries.find((e) => !Number.isFinite(Number(e)));
  if (bad !== undefined)
    return { values: [], error: `“${bad}” is not a number — enter the expected values separated by commas.` };
  const values = entries.map(Number);
  if (values.some((v) => v <= 0)) return { values: [], error: "Every expected value must be above 0." };
  return { values };
}

/** Parse the spline's spar field: blank = automatic (GCV), otherwise a number
 *  in 0–1.5. `value` is null when blank; `error` is set (and `value` null) when
 *  the text is neither — the runner re-checks, so a bad value passed straight
 *  to `runAnalysis` still fails clearly. */
export function parseSpar(text: string): { value: number | null; error?: string } {
  const t = text.trim();
  if (t === "") return { value: null };
  const v = Number(t);
  if (!Number.isFinite(v))
    return {
      value: null,
      error: `“${t}” is not a number — enter a smoothing parameter between 0 and 1.5, or leave it blank.`,
    };
  if (v < 0 || v > 1.5) return { value: null, error: "The smoothing parameter (spar) must be between 0 and 1.5." };
  return { value: v };
}

/** Parse an optional positive number (the binding kinetics constants):
 *  blank = not supplied, otherwise a number > 0. `value` is undefined when
 *  blank; `error` is set (and `value` undefined) when the text is neither —
 *  the runner re-checks, so a bad value passed straight to `runAnalysis`
 *  still fails clearly. */
export function parseOptionalPositive(text: string, label: string): { value?: number; error?: string } {
  const t = text.trim();
  if (t === "") return {};
  const v = Number(t);
  if (!Number.isFinite(v)) return { error: `“${t}” is not a number — enter a ${label}, or leave it blank.` };
  if (v <= 0) return { error: `The ${label} must be greater than 0.` };
  return { value: v };
}

/** Parse an optional number (a fixed parameter, plan 26): blank = fit it,
 *  otherwise a finite number. `value` is undefined when blank; `error` is
 *  set (and `value` undefined) when the text is neither — the runner
 *  re-checks, so a bad value passed straight to `runAnalysis` still fails
 *  clearly. */
export function parseOptionalNumber(text: string, label: string): { value?: number; error?: string } {
  const t = text.trim();
  if (t === "") return {};
  const v = Number(t);
  if (!Number.isFinite(v)) return { error: `“${t}” is not a number — enter a ${label}, or leave it blank to fit it.` };
  return { value: v };
}

/** Parse an optional positive whole number (nonlinear regression's maximum
 *  iterations): blank = default, otherwise a whole number of at least 1.
 *  `value` is undefined when blank; `error` is set (and `value` undefined)
 *  when the text is neither — the runner re-checks, so a bad value passed
 *  straight to `runAnalysis` still fails clearly. */
export function parseOptionalPositiveInteger(text: string, label: string): { value?: number; error?: string } {
  const t = text.trim();
  if (t === "") return {};
  const v = Number(t);
  if (!Number.isInteger(v) || v < 1)
    return {
      error: `“${t}” is not a whole number of at least 1 — enter a ${label}, or leave it blank.`,
    };
  return { value: v };
}

/** A `{{Name}}` reference is valid wherever a number is asked — an
 *  info-constant hook. The wizard stores the raw text and `finish` separates
 *  hooks from numbers, so a hooked value resolves live at run time. Blank
 *  stays valid for optional fields. */
export function parseHookableNumber(text: string, label: string): { error?: string } {
  const t = text.trim();
  if (t === "" || isConstantRef(t)) return {};
  return parseOptionalNumber(t, label);
}

/** A number that must be supplied, or a `{{Name}}` hook. */
export function parseHookableRequiredNumber(text: string, label: string): { error?: string } {
  const t = text.trim();
  if (isConstantRef(t)) return {};
  if (t === "") return { error: `Enter a ${label} — or {{Constant name}} from an info sheet.` };
  return parseOptionalNumber(t, label);
}

/** Bounds "lower, upper" where either side may be a `{{Name}}` hook. */
export function parseHookableBounds(text: string, label: string): { error?: string } {
  const t = text.trim();
  if (t === "") return {};
  const parts = t.split(",").map((p) => p.trim());
  if (parts.length !== 2)
    return { error: `Enter ${label} bounds as “lower, upper” (e.g. “0, 2”), or leave it blank for unbounded.` };
  for (const side of parts) {
    if (side === "" || isConstantRef(side) || Number.isFinite(Number(side))) continue;
    return { error: `“${side}” is not a number or a {{Constant name}} — enter bounds as “lower, upper”.` };
  }
  return {};
}

/** A required positive number, or a `{{Name}}` hook. */
export function parseHookableRequiredPositive(text: string, label: string): { error?: string } {
  const t = text.trim();
  if (isConstantRef(t)) return {};
  return parseRequiredPositive(t, label);
}

/** A wizard's constant answer (a number, or a `{{Name}}` hook) as params:
 *  the hook field when it names a constant, else the number. */
export function constantParam(raw: unknown): { constant?: number; constantHook?: string } {
  const hook = constantRefName(String(raw ?? ""));
  if (hook) return { constantHook: hook };
  const n = Number(raw);
  return Number.isFinite(n) ? { constant: n } : {};
}
export function zeroConstantParam(raw: unknown): { zeroConstant?: number; zeroConstantHook?: string } {
  const hook = constantRefName(String(raw ?? ""));
  if (hook) return { zeroConstantHook: hook };
  const n = Number(raw);
  return Number.isFinite(n) ? { zeroConstant: n } : {};
}
export function hundredConstantParam(raw: unknown): { hundredConstant?: number; hundredConstantHook?: string } {
  const hook = constantRefName(String(raw ?? ""));
  if (hook) return { hundredConstantHook: hook };
  const n = Number(raw);
  return Number.isFinite(n) ? { hundredConstant: n } : {};
}

/** Parse a required positive number (association-then-dissociation's
 *  HotNM / Time0): blank is an error — the wizard must not proceed without it. */
export function parseRequiredPositive(text: string, label: string): { value?: number; error?: string } {
  const t = text.trim();
  if (t === "") return { error: `Enter a ${label} — it is required for this model.` };
  const parsed = parseOptionalPositive(t, label);
  return parsed.error ? parsed : { value: parsed.value };
}

/** Parse a required non-negative number (an inhibitor concentration — 0 is
 *  the uninhibited series): blank is an error — the wizard must not
 *  proceed without it. */
export function parseRequiredNonNegative(text: string, label: string): { value?: number; error?: string } {
  const t = text.trim();
  if (t === "") return { error: `Enter a ${label} — it is required.` };
  const v = Number(t);
  if (!Number.isFinite(v)) return { error: `“${t}” is not a number — enter a ${label}.` };
  if (v < 0) return { error: `The ${label} cannot be negative.` };
  return { value: v };
}

/** Split a comma-separated per-row group-level list (the mixed-effects
 *  subject factor): one level per table row, in row order. */
export function splitGroupLevels(text: string): string[] {
  return text.split(",").map((e) => e.trim());
}

/** Validate a per-row group-level list against the table's row count: blank
 *  is an error (the wizard must not proceed without it), as is a count that
 *  does not match the rows, a blank level, or a single distinct level. */
export function parseGroupLevels(text: string, rowCount: number): { values: string[]; error?: string } {
  const levels = splitGroupLevels(text);
  if (levels.length === 1 && levels[0] === "") {
    return { values: [], error: `Enter one group level per row (${rowCount} rows), separated by commas.` };
  }
  if (levels.length !== rowCount) {
    return {
      values: [],
      error: `Enter one group level per row — found ${levels.length} for ${rowCount} rows.`,
    };
  }
  const blank = levels.findIndex((l) => l === "");
  if (blank !== -1) {
    return { values: [], error: `Every row needs a group level — row ${blank + 1} is blank.` };
  }
  if (new Set(levels).size < 2) {
    return { values: [], error: `The group factor needs at least two levels — all rows are “${levels[0]}”.` };
  }
  return { values: levels };
}

/** Parse a "Name = formula" equation answer (select-transform): blank = no
 *  equation; otherwise both sides must be there (the runner re-checks the
 *  formula itself, so a bad formula still fails clearly at run time). */
export function parseSelectTransformEquation(text: string): { error?: string } {
  const t = text.trim();
  if (t === "") return {};
  const eq = t.indexOf("=");
  if (eq <= 0 || eq === t.length - 1)
    return {
      error: `“${t}” needs a name and a formula — write it as “Name = formula”, e.g. “BMI = Weight / Height^2”.`,
    };
  return {};
}

/** Split a validated "Name = formula" equation answer into its two sides. */
export const splitSelectTransformEquation = (text: string): { name: string; formula: string } => {
  const eq = text.indexOf("=");
  return { name: text.slice(0, eq).trim(), formula: text.slice(eq + 1).trim() };
};

/** What the wizard calls each select-transform kind. */
export const selectTransformKindLabel = (kind: SelectTransformKind): string => {
  switch (kind) {
    case "log10":
      return "Logarithm, base 10";
    case "ln":
      return "Natural logarithm (ln)";
    case "log2":
      return "Logarithm, base 2";
    case "reciprocal":
      return "Reciprocal (1/Y)";
    case "sqrt":
      return "Square root";
    case "square":
      return "Square (Y²)";
    case "exp":
      return "e^Y";
    case "pow10":
      return "10^Y";
    case "negate":
      return "Negate (−Y)";
    case "abs":
      return "Absolute value (|Y|)";
    case "multiply":
      return "Multiply by K (Y×K)";
    case "divide":
      return "Divide by K (Y/K)";
    case "add":
      return "Add K (Y+K)";
    case "subtract":
      return "Subtract K (Y−K)";
    case "power":
      return "Raise to the power K (Y^K)";
    case "round":
      return "Round to K decimal places";
    case "min":
      return "Minimum of the variable";
    case "max":
      return "Maximum of the variable";
    case "mean":
      return "Mean of the variable";
    case "stdev":
      return "Standard deviation of the variable";
    case "stderr":
      return "Standard error of the variable";
  }
};


export interface Wizard {
  /** Every question, given the answers so far (false: not asked with these answers).
   *  `tableType` scopes the questions to the table's kind (the Monte Carlo
   *  wizard offers different targets for Column and XY tables); wizards that
   *  don't need it ignore it, and callers without a table pass none.
   *  `rowGroups` is a grouped table's third-factor bands (the three-way ANOVA's
   *  factor C): only the three-way wizard needs it, for its Dunnett-control options. */
  questions: (a: Answers, table: Dataset, tableType?: TableType, rowGroups?: RowGroup[]) => (Question | false)[];
  /** The test to create, once every question is answered. */
  finish: (a: Answers, table: Dataset, tableType?: TableType) => { type: AnalysisType; params?: AnalysisParams };
  /** The assumptions checklist for the test this wizard is building, given
   *  the answers so far — so the checklist follows the branch taken (a
   *  parametric answer gets the t-test checklist, a non-parametric one the
   *  rank-test checklist). Absent: the wizard has no checklist yet, and the
   *  setup shows none. */
  checklist?: (a: Answers, table: Dataset, tableType?: TableType) => AnalysisChecklist | undefined;
}

/** One line of an analysis checklist: an assumption to check before running
 *  the test, and what it means (or what to do instead) when it does not hold.
 *  Content is written from the statistical definitions, in our own words. */
export interface ChecklistItem {
  /** The assumption or condition, in plain words. */
  assumption: string;
  /** What it means / what to do instead when it does not hold. */
  ifNot?: string;
}

/** A checklist for one analysis: when the test is the right one, and the
 *  assumptions to check before running it. Shown in the setup wizard,
 *  alongside the questions — not buried in the results. */
export interface AnalysisChecklist {
  /** Short heading, e.g. "One-sample t test — checklist". */
  title: string;
  /** When this test is the right one. */
  whenToUse: string;
  items: ChecklistItem[];
}


/** The wizard that edits an existing analysis's parameters, if one can: the
 *  picker value whose `finish` makes this type. `compare-many-groups` is
 *  the one wizard for four types (it resolves the type from the answers);
 *  `interpolate` is the nonlinear-regression wizard for a standard curve
 *  (`interpolate: true`). Null when no wizard can re-open the type. */
export function wizardForAnalysis(
  type: AnalysisType | undefined,
  params?: AnalysisParams,
): AnalysisPickerValue | null {
  if (!type) return null;
  switch (type) {
    case "anova":
    case "kruskal-wallis":
    case "rm-anova":
    case "friedman":
      return "compare-many-groups";
    case "nonlinear-regression":
      return (params as { interpolate?: unknown } | undefined)?.interpolate === true ? "interpolate" : null;
    // No wizard asks these, so there is nothing to re-open them in: a
    // Kolmogorov-Smirnov node comes from the Shapiro-Wilk wizard's test
    // choice (its own wizard keeps its type), transpose is a table
    // operation, and the rest have no inverse mapping yet.
    case "kolmogorov-smirnov":
    case "transpose":
    case "monte-carlo":
    case "plot-function":
    case "extract-rearrange":
    case "select-transform":
      return null;
    default:
      return type;
  }
}
