// FlowJo track, seq 447 (F2a): spillover-matrix compensation.
//
// Compensation is the inverse of the spillover matrix, multiplied per
// event as a row vector: compensated = observed x S^-1. In the FCS /
// FlowJo convention S rows are source fluorochromes and columns are
// detectors: S[i][j] is the spill of fluorochrome i into detector j.
// Real-data validation (FlowKit 8-color ICS, LSRII) proved the earlier
// column-vector reading transposed every asymmetric matrix; the
// corrected convention is pinned by `flow-f2a`.
//
// Channels outside the fluorochrome list pass through unchanged — the FCS
// 3.1 sparse-matrix guidance: for multi-measurement types (height vs
// area) the writer uses a sparse matrix with zeros between measurement
// types, and readers make no assumptions about measurement types. A
// sample's raw columns are never mutated: applying compensation
// materialises a new compensated copy, so re-applying with an edited
// matrix recomputes from RAW (never double compensation), and clearing
// swaps the readable columns back to raw.
//
// Matrix sources: the file's $SPILLOVER/$SPILL/$COMP keyword (parsed by
// `parseSpilloverKeyword`), a FlowJo-style CSV/TSV matrix text
// (`parseSpilloverCsv`), or an explicit nested array (MCP args).
// Per-sample matrix editing is re-applying with a new matrix.

/** Largest spillover matrix read: the same 512-parameter limit the
 *  Gating-ML and FlowJo workspace readers enforce (sweep 146 — these
 *  parsers previously had no size cap of their own). */
export const MAX_SPILLOVER_PARAMETERS = 512;

/** Where a compensation matrix came from. */
export type CompensationSource = "file" | "csv" | "manual";

/** A spillover matrix: fluorochromes in row/column order + the matrix. */
export interface SpilloverMatrix {
  fluorochromes: string[];
  matrix: number[][];
}

/** Input to a store apply: the matrix + its provenance. */
export interface ApplyCompensationInput {
  fluorochromes: readonly string[];
  matrix: readonly (readonly number[])[];
  source: CompensationSource;
}

/** A sample's compensation state, as the store reports it. `spillover` is
 *  the matrix as applied (the editable source of truth); `inverse` is the
 *  matrix actually multiplied. After `clearCompensation` the last matrix
 *  is kept with `applied: false`. */
export interface FlowCompensationState {
  fluorochromes: string[];
  spillover: number[][];
  inverse: number[][];
  source: CompensationSource;
  applied: boolean;
}

/** The unapplied state for a sample that never had compensation. */
export function unappliedCompensationState(): FlowCompensationState {
  return { fluorochromes: [], spillover: [], inverse: [], source: "file", applied: false };
}

/** Invert a square matrix (f64 Gauss-Jordan with partial pivoting).
 *  Refuses non-square, non-finite and singular matrices. */
export function invertMatrix(matrix: readonly (readonly number[])[]): number[][] {
  const n = matrix.length;
  if (n === 0) throw new Error("A compensation matrix must not be empty.");
  for (const row of matrix) {
    if (row.length !== n) {
      throw new Error(`A compensation matrix must be square: got a ${n}x${row.length} matrix.`);
    }
    for (const v of row) {
      if (!Number.isFinite(v)) throw new Error("A compensation matrix must hold only finite numbers.");
    }
  }
  // Column scales for the relative pivot test below (bug16-C5): the
  // old absolute 1e-12 threshold refused uniformly tiny but perfectly
  // conditioned matrices ([[1e-13,0],[0,1e-13]]) as "singular" while
  // passing ill-scaled ones whose elimination overflowed. A pivot is
  // singular only relative to its own column's scale.
  const colScale: number[] = Array.from({ length: n }, (_, j) =>
    Math.max(...matrix.map((row) => Math.abs(row[j]))),
  );
  // Augment with the identity; row-reduce to the inverse.
  const aug: number[][] = matrix.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);
  for (let col = 0; col < n; col++) {
    // Partial pivot: the largest remaining entry in this column.
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(aug[r][col]) > Math.abs(aug[pivot][col])) pivot = r;
    }
    if (Math.abs(aug[pivot][col]) <= 1e-12 * colScale[col]) {
      throw new Error("A compensation matrix must not be singular: it has no inverse.");
    }
    if (pivot !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivot];
      aug[pivot] = tmp;
    }
    const divisor = aug[col][col];
    for (let j = 0; j < 2 * n; j++) aug[col][j] /= divisor;
    // Ill-scaled elimination overflows here first (bug16-C5): refuse
    // by the finite name before a later pivot test can misname the
    // same matrix "singular" (Rust #135 parity).
    if (aug[col].some((v) => !Number.isFinite(v))) {
      throw new Error(
        "A compensation matrix must invert to finite numbers: it is too ill-scaled to invert safely.",
      );
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      if (factor === 0) continue;
      for (let j = 0; j < 2 * n; j++) aug[r][j] -= factor * aug[col][j];
    }
  }
  const inverse = aug.map((row) => row.slice(n));
  // Bug16-C5 (Rust #135 parity, flow_store.rs): ill-scaled finite
  // matrices can overflow mid-elimination — the inverse must be
  // finite, or Inf/NaN coefficients poison every compensated event
  // downstream (Float32Array stores them silently).
  if (inverse.some((row) => row.some((v) => !Number.isFinite(v)))) {
    throw new Error(
      "A compensation matrix must invert to finite numbers: it is too ill-scaled to invert safely.",
    );
  }
  return inverse;
}

/** Validate a spillover matrix against a sample's parameters: the
 *  fluorochrome list must be non-empty and duplicate-free, the matrix
 *  square over it, every fluorochrome a parameter of the sample, and
 *  every entry finite. Throws with a plain message on the first failure. */
export function validateSpillover(
  fluorochromes: readonly string[],
  matrix: readonly (readonly number[])[],
  paramNames: readonly string[],
): void {
  if (fluorochromes.length === 0) {
    throw new Error("A compensation matrix needs at least one fluorochrome.");
  }
  if (new Set(fluorochromes).size !== fluorochromes.length) {
    throw new Error("A compensation matrix must not repeat a fluorochrome.");
  }
  if (matrix.length !== fluorochromes.length) {
    throw new Error(
      `A compensation matrix must be square over its ${fluorochromes.length} fluorochromes: got ${matrix.length} rows.`,
    );
  }
  for (const fluor of fluorochromes) {
    if (!paramNames.includes(fluor)) {
      throw new Error(`Fluorochrome “${fluor}” is not a parameter of this sample.`);
    }
  }
  // invertMatrix refuses non-square rows, non-finite entries and
  // singular matrices — call it for validation even though the caller
  // inverts again; the matrix is at most 40x40, so the cost is nil.
  invertMatrix(matrix);
}

/** Compensate ONLY the fluorochrome columns: one Float32Array per
 *  fluorochrome, in `fluorochromes` order, computed from the RAW columns
 *  (f64 accumulation, stored f32). Non-fluorochrome parameters are not
 *  in the result — they pass through unchanged by the caller. */
export function compensateFluorochromeColumns(
  columns: readonly (Float32Array | readonly number[])[],
  paramNames: readonly string[],
  fluorochromes: readonly string[],
  matrix: readonly (readonly number[])[],
): Float32Array[] {
  validateSpillover(fluorochromes, matrix, paramNames);
  const inverse = invertMatrix(matrix);
  const rawIndex = fluorochromes.map((f) => paramNames.indexOf(f));
  // Plane16b-C: the event count is the fluorochrome columns' own
  // length, not columns[0]'s (which may be a shorter non-fluorochrome
  // column), and every fluorochrome column must share it — ragged
  // columns read past the short end as undefined and silently
  // produced NaN events / truncated the result.
  for (let j = 0; j < rawIndex.length; j++) {
    if (columns[rawIndex[j]] === undefined) {
      throw new Error(
        `Compensation needs a column for fluorochrome “${fluorochromes[j]}” — ${columns.length} column(s) supplied for ${paramNames.length} parameter(s).`,
      );
    }
  }
  const eventCount = rawIndex.length ? columns[rawIndex[0]].length : 0;
  for (let j = 1; j < rawIndex.length; j++) {
    if (columns[rawIndex[j]].length !== eventCount) {
      throw new Error(
        `Compensation columns must all hold the same number of events: “${fluorochromes[0]}” holds ${eventCount} but “${fluorochromes[j]}” holds ${columns[rawIndex[j]].length}.`,
      );
    }
  }
  const out = fluorochromes.map(() => new Float32Array(eventCount));
  for (let e = 0; e < eventCount; e++) {
    for (let i = 0; i < fluorochromes.length; i++) {
      let sum = 0;
      for (let j = 0; j < fluorochromes.length; j++) {
        sum += columns[rawIndex[j]][e] * inverse[j][i];
      }
      out[i][e] = sum;
    }
  }
  return out;
}

/** Compensate a whole sample: every parameter's column, in `paramNames`
 *  order — compensated fluorochromes + bit-identical passthrough copies
 *  for everything else. The input columns are never mutated.
 *
 *  Sweep 133: the whole-sample form promises one output column per
 *  parameter, so EVERY parameter's column must be present and hold
 *  the same number of events — a ragged non-fluorochrome column
 *  previously passed through at its own length (silently dropping
 *  events from the sample shape), a missing one threw a raw
 *  TypeError, and duplicate parameter names aliased onto one
 *  compensated column. Refuse all three by name here; the
 *  fluorochrome-only form above keeps its narrower contract. */
export function compensateColumns(
  columns: readonly (Float32Array | readonly number[])[],
  paramNames: readonly string[],
  fluorochromes: readonly string[],
  matrix: readonly (readonly number[])[],
): Float32Array[] {
  // Sweep 134: more columns than parameters silently dropped the
  // extras — the whole-sample form returns one column per parameter,
  // so a surplus column is a caller misalignment, named like the
  // missing-column case below.
  if (columns.length > paramNames.length) {
    throw new Error(
      `Compensation got ${columns.length} column(s) for ${paramNames.length} parameter(s) — extra columns would be dropped.`,
    );
  }
  const seenNames = new Set<string>();
  for (const name of paramNames) {
    if (seenNames.has(name)) {
      throw new Error(
        `Compensation parameter names must not repeat: “${name}” appears more than once, so its columns would alias.`,
      );
    }
    seenNames.add(name);
  }
  let eventCount: number | undefined;
  for (let i = 0; i < paramNames.length; i++) {
    const column = columns[i] as Float32Array | readonly number[] | undefined | null;
    if (column === undefined || column === null) {
      throw new Error(
        `Compensation needs a column for parameter “${paramNames[i]}” — ${columns.length} column(s) supplied for ${paramNames.length} parameter(s).`,
      );
    }
    if (eventCount === undefined) {
      eventCount = column.length;
    } else if (column.length !== eventCount) {
      throw new Error(
        `Compensation columns must all hold the same number of events: “${paramNames[0]}” holds ${eventCount} but “${paramNames[i]}” holds ${column.length}.`,
      );
    }
  }
  const compensated = compensateFluorochromeColumns(columns, paramNames, fluorochromes, matrix);
  const fluorSet = new Set(fluorochromes);
  return paramNames.map((name, i) => {
    if (!fluorSet.has(name)) {
      const raw = columns[i];
      return raw instanceof Float32Array ? Float32Array.from(raw) : Float32Array.from(raw);
    }
    return compensated[fluorochromes.indexOf(name)];
  });
}

/** Parse the $SPILLOVER flat form: `n,fluor1,…,fluorN,v11,v12,…,vNN`
 *  (row-major, n rows of n). The same shape $SPILL/$COMP carry. */
export function parseSpilloverKeyword(value: string): SpilloverMatrix {
  const parts = value.split(",").map((p) => p.trim());
  const nRaw = parts[0] ?? "";
  if (!/^\d+$/.test(nRaw)) {
    throw new Error(`A $SPILLOVER value must start with its size: got “${nRaw}”.`);
  }
  const n = parseInt(nRaw, 10);
  if (Number.isInteger(n) && n > MAX_SPILLOVER_PARAMETERS) {
    throw new Error(
      `A $SPILLOVER value names ${n} fluorochromes — over the ${MAX_SPILLOVER_PARAMETERS}-parameter limit Titer reads. Refused.`,
    );
  }
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error(`A $SPILLOVER value must start with its size: got “${nRaw}”.`);
  }
  if (parts.length !== 1 + n + n * n) {
    throw new Error(
      `A $SPILLOVER value for ${n} fluorochromes must hold ${1 + n + n * n} comma-separated fields: got ${parts.length}.`,
    );
  }
  const fluorochromes = parts.slice(1, 1 + n);
  if (fluorochromes.some((f) => !f)) {
    throw new Error("A $SPILLOVER value must not hold a blank fluorochrome name.");
  }
  if (new Set(fluorochromes).size !== fluorochromes.length) {
    throw new Error("A $SPILLOVER value must not repeat a fluorochrome.");
  }
  const valueParts = parts.slice(1 + n);
  if (valueParts.some((p) => p === "")) {
    throw new Error("A $SPILLOVER value must not hold a blank value.");
  }
  const values = valueParts.map((p) => Number(p));
  if (values.some((v) => !Number.isFinite(v))) {
    throw new Error("A $SPILLOVER value must hold only finite numbers.");
  }
  const matrix: number[][] = [];
  for (let i = 0; i < n; i++) matrix.push(values.slice(i * n, (i + 1) * n));
  return { fluorochromes, matrix };
}

/** Parse a FlowJo-style matrix text. Two shapes occur in the wild:
 *  (1) a header row (first cell blank, then the fluorochromes) plus one
 *  row per fluorochrome, each starting with its row label; and (2) the
 *  header-comment shape FlowKit/FlowJo exports use — `# FL1,FL2` plus
 *  bare numeric rows with no row labels. Comma- or tab-separated; when
 *  row labels are present they must match the header, in order. */
export function parseSpilloverCsv(text: string): SpilloverMatrix {
  // Never trim whole lines: a FlowJo TSV matrix starts with a blank
  // top-left corner cell, i.e. a leading tab. Only strip a trailing \r
  // and skip lines that are blank once trimmed, then trim cells
  // individually after splitting.
  const rows = text
    .split(/\r?\n/)
    .map((line) => line.replace(/\r$/, ""))
    .filter((line) => line.trim().length > 0)
    .map((line) => line.split(line.includes("\t") ? "\t" : ",").map((cell) => cell.trim()));
  if (rows.length < 2) {
    throw new Error("A compensation matrix text needs a header row and at least one data row.");
  }
  // Header-comment shape: first header cell carries a leading `#`
  // (`# TNFa FITC FLR-A,CD8 …`) and data rows are bare numbers. A plain
  // header with bare numeric rows of the same width is the same shape
  // without the comment marker. Anything else is the labelled shape.
  const header = [...rows[0]];
  const commented = header[0]?.startsWith("#") ?? false;
  if (commented) header[0] = header[0].replace(/^#\s*/, "");
  const bareRows =
    rows.length - 1 === header.length &&
    rows.slice(1).every((row) => row.length === header.length && row.every((cell) => cell !== "" && Number.isFinite(Number(cell))));
  const labelled = !commented && !bareRows;
  const fluorochromes = labelled ? header.slice(1) : header;
  if (fluorochromes.length > MAX_SPILLOVER_PARAMETERS) {
    throw new Error(
      `A compensation matrix text names ${fluorochromes.length} fluorochromes — over the ${MAX_SPILLOVER_PARAMETERS}-parameter limit Titer reads. Refused.`,
    );
  }
  if (fluorochromes.length === 0 || fluorochromes.some((f) => !f)) {
    throw new Error("A compensation matrix text needs fluorochrome names in its header row.");
  }
  if (new Set(fluorochromes).size !== fluorochromes.length) {
    throw new Error("A compensation matrix text must not repeat a fluorochrome.");
  }
  if (rows.length - 1 !== fluorochromes.length) {
    throw new Error(
      `A compensation matrix text for ${fluorochromes.length} fluorochromes needs ${fluorochromes.length} data rows: got ${rows.length - 1}.`,
    );
  }
  const matrix: number[][] = [];
  for (let i = 0; i < fluorochromes.length; i++) {
    const row = rows[i + 1];
    if (labelled && row[0] !== fluorochromes[i]) {
      throw new Error(
        `A compensation matrix text's row labels must match the header: row ${i + 1} is “${row[0] ?? ""}”, expected “${fluorochromes[i]}”.`,
      );
    }
    const cells = labelled ? row.slice(1) : row;
    if (cells.some((cell) => cell === "")) {
      throw new Error(`A compensation matrix text's row “${fluorochromes[i]}” must not hold a blank value.`);
    }
    const values = cells.map((cell) => Number(cell));
    if (values.length !== fluorochromes.length) {
      throw new Error(
        `A compensation matrix text's row “${fluorochromes[i]}” must hold ${fluorochromes.length} values: got ${values.length}.`,
      );
    }
    if (values.some((v) => !Number.isFinite(v))) {
      throw new Error(`A compensation matrix text's row “${fluorochromes[i]}” must hold only finite numbers.`);
    }
    matrix.push(values);
  }
  return { fluorochromes, matrix };
}

/** One single-stain compensation control, already gated to its positive
 *  (bead/cell) population: the fluorochrome it stains for, and its event
 *  columns aligned to the fluorochrome list passed to
 *  `estimateSpilloverFromControls` (one column per detector, same order). */
export interface CompensationControl {
  fluorochrome: string;
  columns: readonly (readonly number[] | Float32Array)[];
}

function medianOf(values: readonly number[] | Float32Array): number {
  const finite = Array.from(values).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!finite.length) throw new Error("A compensation control column holds no finite events.");
  const mid = Math.floor(finite.length / 2);
  if (finite.length % 2) return finite[mid];
  // Overflow-safe midpoint (Low38): MAX_VALUE + MAX_VALUE is Infinity,
  // which poisoned the estimator's primary signal into NaN. The plain
  // sum stays bit-identical for ordinary values; only an overflowing
  // sum (same-sign extremes) takes the halved route.
  const sum = finite[mid - 1] + finite[mid];
  return Number.isFinite(sum) ? sum / 2 : finite[mid - 1] / 2 + finite[mid] / 2;
}

/** Estimate a spillover matrix from single-stain controls (seq 708) —
 *  the FlowJo compensation calculation: for the control stained with
 *  fluorochrome i, S[i][j] = (median in detector j − unstained median
 *  in j) / (median in detector i − unstained median in i), so the
 *  diagonal is 1 and each row is that fluorochrome's spill into every
 *  detector. `unstained` (same column alignment) is optional; without
 *  it the background is taken as 0, which overstates spill for dim
 *  controls — pass it when the experiment has an unstained control.
 *  Controls must be gated to their positive population first (the
 *  median of an ungated control is the negative population, not the
 *  stain). Throws on a missing/duplicate control, misaligned columns,
 *  or a control whose primary signal does not clear the unstained
 *  background (a failed stain would otherwise produce a garbage row). */
export function estimateSpilloverFromControls(
  fluorochromes: readonly string[],
  controls: readonly CompensationControl[],
  unstained?: readonly (readonly number[] | Float32Array)[],
): SpilloverMatrix {
  if (!fluorochromes.length) {
    throw new Error("Estimating compensation needs at least one fluorochrome.");
  }
  if (new Set(fluorochromes).size !== fluorochromes.length) {
    throw new Error("Estimating compensation must not repeat a fluorochrome.");
  }
  const background = fluorochromes.map((_, j) => {
    if (!unstained) return 0;
    if (unstained.length !== fluorochromes.length) {
      throw new Error(
        `The unstained control needs ${fluorochromes.length} columns (one per fluorochrome): got ${unstained.length}.`,
      );
    }
    return medianOf(unstained[j]);
  });
  const byFluor = new Map<string, CompensationControl>();
  for (const control of controls) {
    if (!fluorochromes.includes(control.fluorochrome)) {
      throw new Error(`Compensation control “${control.fluorochrome}” is not in the fluorochrome list.`);
    }
    if (byFluor.has(control.fluorochrome)) {
      throw new Error(`Two compensation controls stain for “${control.fluorochrome}” — keep one per fluorochrome.`);
    }
    byFluor.set(control.fluorochrome, control);
  }
  const matrix: number[][] = [];
  for (let i = 0; i < fluorochromes.length; i++) {
    const control = byFluor.get(fluorochromes[i]);
    if (!control) {
      throw new Error(`No compensation control stains for “${fluorochromes[i]}” — every fluorochrome needs its single-stain control.`);
    }
    if (control.columns.length !== fluorochromes.length) {
      throw new Error(
        `The “${fluorochromes[i]}” control needs ${fluorochromes.length} columns (one per fluorochrome): got ${control.columns.length}.`,
      );
    }
    const medians = control.columns.map((col) => medianOf(col));
    const primary = medians[i] - background[i];
    if (!(primary > 0) || !Number.isFinite(primary)) {
      throw new Error(
        `The “${fluorochromes[i]}” control's primary signal (median ${medians[i]}) does not clear the unstained background (${background[i]}) — check the stain and the positive gate.`,
      );
    }
    const row = medians.map((m, j) => (m - background[j]) / primary);
    if (row.some((v) => !Number.isFinite(v))) {
      throw new Error(
        `The “${fluorochromes[i]}” control would produce a non-finite spillover coefficient — its medians overflow against the unstained background. Refused, never a non-finite matrix.`,
      );
    }
    matrix.push(row);
  }
  return { fluorochromes: [...fluorochromes], matrix };
}
