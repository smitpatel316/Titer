// A1 table formula engine (seq 944, phase 1): per-cell spreadsheet formulas
// (`=B2+C2`, `=SUM(B2:B5)`) over a table's grid. The tokenizer/parser shape,
// A1 addressing with `$` absolutes, range enumeration, the dependency graph
// with dependents-driven recalculation, and shift-on-fill reference rewriting
// are adapted from Graphitix's formula engine (js/shared/formulaEngine.js,
// MIT, © 2026 Michel Wassef, https://github.com/michelwassef/Graphitix at
// 6cd6fe88f7b9cd31f741fef3007a01912e0b64fa); the code here is a clean-room
// TypeScript rewrite of that structure for Titer's TableData, under Titer's
// own rules where they differ (numbers are the exact doubles, as a calculated
// variable's are — no 15-significant-digit snap; AVERAGE of nothing is
// #DIV/0!, not 0; a range used as an arithmetic operand is #VALUE!; a
// reference past the table's edge is #REF! and text in arithmetic is
// #VALUE!, never a silent 0 — plane31 lane B). The
// dependency graph is explicit (dependenciesOf / dependentsOf / cycleCells /
// lastRecalculated) so a cycle is named loudly instead of spinning.
// Graphitix's vendored xlsx/pako blobs and test fixtures are NOT included.
// Full MIT attribution: THIRD-PARTY-NOTICES.md.
//
// Addressing on a Titer table (the phase-1 convention, pinned by tests):
// the matrix is [column names, ...rows], A1 counts data rows only — B2 is
// the first data column's second row (column A is the Title column, row 1
// is the first data row), i.e. headerRows 1 with a1RowOffset 1 below. A
// formula stored in cellFormulas keeps its leading `=` (unlike a calculated
// variable's `formula`, which drops it). Values are materialized into the
// rows by `resolveCellFormulas`, so analyses and graphs read an A1 formula
// cell exactly like a typed one.
import { formatCellNumber, parseCell } from "./numeric";
import type { TableData } from "../store/types";

/** A physical grid position (0-based into the matrix a model was built on). */
export interface CellRef {
  row: number;
  col: number;
}

/** The formula error values a cell can resolve to. `#REF!` (plane31 lane B)
 *  names a reference to a cell outside the table — bad refs fail loudly in
 *  the cell instead of silently reading as the blank-cell 0. */
export type FormulaError = "#ERROR!" | "#DIV/0!" | "#NAME?" | "#CYCLE!" | "#VALUE!" | "#REF!";
const FORMULA_ERRORS: ReadonlySet<string> = new Set(["#ERROR!", "#DIV/0!", "#NAME?", "#CYCLE!", "#VALUE!", "#REF!"]);
export const isFormulaError = (v: string): boolean => FORMULA_ERRORS.has(v);

const cellKey = (row: number, col: number): string => `${row},${col}`;
const keyRef = (key: string): CellRef => {
  const [r, c] = key.split(",").map(Number);
  return { row: r, col: c };
};
const byRef = (a: CellRef, b: CellRef): number => a.row - b.row || a.col - b.col;

// ── A1 addressing ──────────────────────────────────────────────────────

/** The spreadsheet column letters for a 0-based column index (0 → "A"). */
export function colToLabel(col: number): string {
  let n = Number(col);
  if (!Number.isInteger(n) || n < 0) return "A";
  let out = "";
  while (n >= 0) {
    out = String.fromCharCode((n % 26) + 65) + out;
    n = Math.floor(n / 26) - 1;
  }
  return out;
}

/** The 0-based column index for column letters ("A" → 0), or null. */
export function labelToCol(label: string): number | null {
  const source = String(label || "")
    .trim()
    .toUpperCase();
  if (!source || !/^[A-Z]+$/.test(source)) return null;
  let col = 0;
  for (let i = 0; i < source.length; i++) col = col * 26 + (source.charCodeAt(i) - 64);
  return col - 1;
}

const CELL_REF_RE = /^\$?([A-Za-z]+)\$?(\d+)$/;

/** Parses an A1 reference (`B2`, `$B$2`) to a 0-based {row, col}, or null. */
export function parseA1(ref: string): CellRef | null {
  const m = String(ref || "")
    .trim()
    .toUpperCase()
    .match(CELL_REF_RE);
  if (!m) return null;
  const col = labelToCol(m[1]);
  const row = Number(m[2]) - 1;
  if (col == null || !Number.isInteger(row) || row < 0) return null;
  return { row, col };
}

/** The A1 reference for a physical position, or null when it has none
 *  (a header row under an offset). `a1RowOffset` shifts A1 row 1 onto the
 *  physical row below the header, Graphitix's convention. */
export function toA1(row: number, col: number, options: { a1RowOffset?: number } = {}): string | null {
  const r = Number(row);
  const c = Number(col);
  if (!Number.isInteger(r) || r < 0 || !Number.isInteger(c) || c < 0) return null;
  const offset = Math.max(0, Number(options.a1RowOffset) || 0);
  const a1Row = r - offset + 1;
  if (!Number.isInteger(a1Row) || a1Row < 1) return null;
  return `${colToLabel(c)}${a1Row}`;
}

/** Rewrites a formula's references for a fill/move by (rowDelta, colDelta):
 *  relative parts shift, `$`-absolute parts stay (the spreadsheet fill rule).
 *  Bounds clamp at the grid edge unless `clampToBounds` is false, in which
 *  case an out-of-bounds shift leaves that reference untouched. Only cell
 *  references rewrite — numbers (`1E5`), names and text are copied whole. */
export function shiftFormulaReferences(
  rawFormula: string,
  options: { rowDelta?: number; colDelta?: number; clampToBounds?: boolean } = {},
): string {
  const source = String(rawFormula ?? "");
  const rowDelta = Number.isInteger(Number(options.rowDelta)) ? Number(options.rowDelta) : 0;
  const colDelta = Number.isInteger(Number(options.colDelta)) ? Number(options.colDelta) : 0;
  if (!rowDelta && !colDelta) return source;
  const clamp = options.clampToBounds !== false;
  const lead = (/^\s*/.exec(source) ?? [""])[0];
  const rest = source.slice(lead.length);
  if (!rest.startsWith("=")) return source;
  const body = rest.slice(1);
  const isWord = (ch: string): boolean => /[A-Za-z0-9_]/.test(ch);
  const readRefAt = (text: string, index: number): { end: number; token: string } | null => {
    let i = index;
    let absCol = false;
    if (text[i] === "$") {
      absCol = true;
      i++;
    }
    const colStart = i;
    while (i < text.length && /[A-Za-z]/.test(text[i])) i++;
    if (i === colStart) return null;
    const letters = text.slice(colStart, i);
    let absRow = false;
    if (text[i] === "$") {
      absRow = true;
      i++;
    }
    const rowStart = i;
    while (i < text.length && /[0-9]/.test(text[i])) i++;
    if (i === rowStart) return null;
    const prev = index > 0 ? text[index - 1] : "";
    const next = i < text.length ? text[i] : "";
    if (isWord(prev) || isWord(next) || next === "(") return null;
    const parsedCol = labelToCol(letters);
    const parsedRow = Number(text.slice(rowStart, i)) - 1;
    if (parsedCol == null || parsedCol < 0 || !Number.isInteger(parsedRow) || parsedRow < 0) return null;
    let shiftedCol = absCol ? parsedCol : parsedCol + colDelta;
    let shiftedRow = absRow ? parsedRow : parsedRow + rowDelta;
    if (clamp) {
      shiftedCol = Math.max(0, shiftedCol);
      shiftedRow = Math.max(0, shiftedRow);
    } else if (shiftedCol < 0 || shiftedRow < 0) return null;
    return {
      end: i,
      token: `${absCol ? "$" : ""}${colToLabel(shiftedCol)}${absRow ? "$" : ""}${shiftedRow + 1}`,
    };
  };
  let out = "";
  for (let i = 0; i < body.length;) {
    const shifted = readRefAt(body, i);
    if (shifted) {
      out += shifted.token;
      i = shifted.end;
    } else {
      out += body[i];
      i++;
    }
  }
  return `${lead}=${out}`;
}

// ── Tokenizer and parser ───────────────────────────────────────────────

export type FormulaExpr =
  | { kind: "num"; value: number }
  | { kind: "cell"; ref: CellRef }
  | { kind: "range"; start: CellRef; end: CellRef }
  | { kind: "unary"; op: "+" | "-"; expr: FormulaExpr }
  | { kind: "binary"; op: "+" | "-" | "*" | "/"; left: FormulaExpr; right: FormulaExpr }
  | { kind: "call"; name: string; args: FormulaExpr[] };

type Token =
  | { type: "number"; value: number }
  | { type: "ident"; value: string }
  | { type: "+" | "-" | "*" | "/" | "(" | ")" | "," | ":"; value: string };

const NUMBER_TOKEN_RE = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/;

/** Splits a formula body (no leading `=`) into tokens, or throws why not. */
function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if ("()+-*/,:;".includes(ch)) {
      tokens.push({ type: ch === ";" ? "," : (ch as Token["type"]), value: ch } as Token);
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      const m = NUMBER_TOKEN_RE.exec(source.slice(i));
      if (!m) throw new Error("Invalid number literal");
      const value = Number(m[0]);
      if (!Number.isFinite(value)) throw new Error("Invalid number literal");
      tokens.push({ type: "number", value });
      i += m[0].length;
      continue;
    }
    if (ch === "$" || /[A-Za-z_]/.test(ch)) {
      if (ch !== "_") {
        const m = /^\$?[A-Za-z]+\$?\d+/.exec(source.slice(i));
        if (m) {
          const prev = i > 0 ? source[i - 1] : "";
          const next = source[i + m[0].length] ?? "";
          if (!/[A-Za-z0-9_]/.test(prev) && !/[A-Za-z0-9_]/.test(next)) {
            tokens.push({ type: "ident", value: m[0].toUpperCase() });
            i += m[0].length;
            continue;
          }
        }
      }
      if (ch === "$") throw new Error("Unexpected token '$'");
      const start = i;
      i++;
      while (i < source.length && /[A-Za-z0-9_]/.test(source[i])) i++;
      tokens.push({ type: "ident", value: source.slice(start, i).toUpperCase() });
      continue;
    }
    throw new Error(`Unexpected token '${ch}'`);
  }
  return tokens;
}

/** Parses a formula body (no leading `=`) into an expression tree whose cell
 *  references are PHYSICAL positions: an A1 row maps through `a1RowOffset`
 *  (physical row = A1 row − 1 + offset), Graphitix's convention. */
export function parseFormulaBody(
  body: string,
  options: { a1RowOffset?: number } = {},
): { ast: FormulaExpr } | { error: string } {
  const offset = Math.max(0, Number(options.a1RowOffset) || 0);
  const parseRef = (ref: string): CellRef | null => {
    const parsed = parseA1(ref);
    return parsed ? { row: parsed.row + offset, col: parsed.col } : null;
  };
  try {
    const tokens = tokenize(body);
    if (!tokens.length) throw new Error("Unexpected end of expression");
    let index = 0;
    const peek = (): Token | null => tokens[index] ?? null;
    const consume = (): Token | null => tokens[index++] ?? null;
    const expect = (type: Token["type"]): Token => {
      const t = consume();
      if (!t || t.type !== type) throw new Error(`Expected '${type}'`);
      return t;
    };
    const parseExpression = (): FormulaExpr => parseAddSub();
    const parseAddSub = (): FormulaExpr => {
      let node = parseMulDiv();
      for (;;) {
        const t = peek();
        if (!t || (t.type !== "+" && t.type !== "-")) return node;
        consume();
        node = { kind: "binary", op: t.type, left: node, right: parseMulDiv() };
      }
    };
    const parseMulDiv = (): FormulaExpr => {
      let node = parseUnary();
      for (;;) {
        const t = peek();
        if (!t || (t.type !== "*" && t.type !== "/")) return node;
        consume();
        node = { kind: "binary", op: t.type, left: node, right: parseUnary() };
      }
    };
    const parseUnary = (): FormulaExpr => {
      const t = peek();
      if (t && (t.type === "+" || t.type === "-")) {
        consume();
        return { kind: "unary", op: t.type, expr: parseUnary() };
      }
      return parsePrimary();
    };
    const parseArgs = (): FormulaExpr[] => {
      const args: FormulaExpr[] = [];
      if (peek()?.type === ")") {
        consume();
        return args;
      }
      for (;;) {
        args.push(parseExpression());
        const t = peek();
        if (!t) throw new Error("Expected )");
        if (t.type === ")") {
          consume();
          return args;
        }
        if (t.type !== ",") throw new Error("Expected , or )");
        consume();
      }
    };
    const parsePrimary = (): FormulaExpr => {
      const t = consume();
      if (!t) throw new Error("Unexpected end of expression");
      if (t.type === "number") return { kind: "num", value: t.value };
      if (t.type === "(") {
        const expr = parseExpression();
        expect(")");
        return expr;
      }
      if (t.type === "ident") {
        if (peek()?.type === "(") {
          consume();
          return { kind: "call", name: t.value, args: parseArgs() };
        }
        const asCell = parseRef(t.value);
        if (asCell) {
          if (peek()?.type === ":") {
            consume();
            const endToken = consume();
            if (!endToken || endToken.type !== "ident") throw new Error("Expected range end");
            const endCell = parseRef(endToken.value);
            if (!endCell) throw new Error("Invalid range end");
            return { kind: "range", start: asCell, end: endCell };
          }
          return { kind: "cell", ref: asCell };
        }
        throw new Error(`Unknown identifier ${t.value}`);
      }
      throw new Error(`Unexpected token ${t.type}`);
    };
    const ast = parseExpression();
    if (index < tokens.length) throw new Error("Unexpected trailing expression");
    return { ast };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

/** Every cell/range a parsed formula reads, in reading order (ranges once,
 *  as their bounding box — expansion happens against a model's bounds). */
export function collectReferences(ast: FormulaExpr): { start: CellRef; end: CellRef }[] {
  const out: { start: CellRef; end: CellRef }[] = [];
  const walk = (e: FormulaExpr): void => {
    if (e.kind === "cell") out.push({ start: e.ref, end: e.ref });
    else if (e.kind === "range") out.push({ start: e.start, end: e.end });
    else if (e.kind === "binary") {
      walk(e.left);
      walk(e.right);
    } else if (e.kind === "unary") walk(e.expr);
    else if (e.kind === "call") e.args.forEach(walk);
  };
  walk(ast);
  return out;
}

/** The references a `=` formula reads, as physical bounding boxes — the
 *  [] for a non-formula or one that does not parse. */
export function extractReferences(
  rawFormula: string,
  options: { a1RowOffset?: number } = {},
): { start: CellRef; end: CellRef }[] {
  const source = String(rawFormula ?? "").trim();
  if (!source.startsWith("=")) return [];
  const body = source.slice(1);
  if (!body.trim()) return [];
  const parsed = parseFormulaBody(body, options);
  return "ast" in parsed ? collectReferences(parsed.ast) : [];
}

/** The cells of a bounding box, row-major, clipped to [0,rowMax)×[0,colMax)
 *  when bounds are given — a range past the grid reads only what is there,
 *  and can never enumerate the spreadsheet. */
export function enumerateRange(start: CellRef, end: CellRef, rowMax?: number, colMax?: number): CellRef[] {
  const r0 = Math.max(0, Math.min(start.row, end.row));
  const r1 = Math.min(start.row, end.row) === start.row ? end.row : start.row;
  const c0 = Math.max(0, Math.min(start.col, end.col));
  const c1 = Math.max(start.col, end.col);
  const hiR = rowMax === undefined ? r1 : Math.min(r1, rowMax - 1);
  const hiC = colMax === undefined ? c1 : Math.min(c1, colMax - 1);
  const out: CellRef[] = [];
  for (let r = r0; r <= hiR; r++) for (let c = c0; c <= hiC; c++) out.push({ row: r, col: c });
  return out;
}

function collectDependencyKeys(ast: FormulaExpr, rowMax: number, colMax: number): Set<string> {
  const out = new Set<string>();
  for (const { start, end } of collectReferences(ast))
    for (const cell of enumerateRange(start, end, rowMax, colMax)) out.add(cellKey(cell.row, cell.col));
  return out;
}

function astHasReference(ast: FormulaExpr): boolean {
  return collectReferences(ast).length > 0;
}

// ── The model: raw cells, the dependency graph, recalculation ──────────

export interface FormulaModelOptions {
  /** Physical rows at the top that never hold formulas (a header row). */
  headerRows?: number;
  /** A1 row 1 maps to this physical row (see parseFormulaBody). */
  a1RowOffset?: number;
  /** Called after every recalculation with the formula cells evaluated,
   *  in dependency order (dependencies first). */
  onRecalculate?: (info: { evaluated: CellRef[] }) => void;
}

type EvalValue = number | string;
type FormulaEntry = { ast: FormulaExpr | null; error: FormulaError | null };

/** A spreadsheet of raw text cells with `=` formulas resolved through a
 *  dependency graph — Graphitix's `createModel`, rewritten in TypeScript.
 *  A cell resolves to a number, its raw text, or a formula error value;
 *  circular cells (and anything depending on them) resolve to #CYCLE!. */
export class FormulaModel {
  private readonly headerRows: number;
  private readonly a1RowOffset: number;
  private readonly onRecalculate: ((info: { evaluated: CellRef[] }) => void) | null;
  private raw = new Map<string, string>();
  private resolved = new Map<string, EvalValue>();
  private formulas = new Map<string, FormulaEntry>();
  private dependencies = new Map<string, Set<string>>();
  private dependents = new Map<string, Set<string>>();
  private cycleSet = new Set<string>();
  /** cycleSet plus every formula cell that depends on it (transitively):
   *  those resolve to #CYCLE! by propagation and have no evaluation order. */
  private taintedSet = new Set<string>();
  rowCount = 0;
  colCount = 0;
  /** Grid bounds the dependency edges were last wired against: a range's
   *  edges are clipped to the bounds, so growing the grid must rewire. */
  private wiredRowCount = 0;
  private wiredColCount = 0;
  /** The formula cells the last recalculation evaluated, dependencies
   *  first — the chain order a dependent formula recomputes in. */
  lastRecalculated: CellRef[] = [];

  constructor(options: FormulaModelOptions = {}) {
    this.headerRows = Math.max(0, Number(options.headerRows) || 0);
    this.a1RowOffset = Math.max(0, Number(options.a1RowOffset) || 0);
    this.onRecalculate = typeof options.onRecalculate === "function" ? options.onRecalculate : null;
  }

  private static key(row: number, col: number): string {
    return cellKey(row, col);
  }

  private isFormulaText(value: string): boolean {
    return value.trim().startsWith("=");
  }

  private parseFormula(rawValue: string): FormulaEntry {
    const body = rawValue.trim().slice(1);
    if (!body) return { ast: null, error: "#ERROR!" };
    const parsed = parseFormulaBody(body, { a1RowOffset: this.a1RowOffset });
    return "ast" in parsed ? { ast: parsed.ast, error: null } : { ast: null, error: "#ERROR!" };
  }

  private addDependentEdge(fromKey: string, toKey: string): void {
    let set = this.dependents.get(fromKey);
    if (!set) {
      set = new Set();
      this.dependents.set(fromKey, set);
    }
    set.add(toKey);
  }

  private removeDependencyEdges(key: string): void {
    const previous = this.dependencies.get(key);
    if (!previous) return;
    for (const dep of previous) {
      const set = this.dependents.get(dep);
      if (set) {
        set.delete(key);
        if (!set.size) this.dependents.delete(dep);
      }
    }
    this.dependencies.delete(key);
  }

  /** Parses one cell's formula (when it is one) and wires its edges. */
  private wireFormula(key: string, row: number, value: string): void {
    this.removeDependencyEdges(key);
    if (row < this.headerRows || !this.isFormulaText(value)) {
      this.formulas.delete(key);
      return;
    }
    const entry = this.parseFormula(value);
    this.formulas.set(key, entry);
    const refs = entry.ast ? collectDependencyKeys(entry.ast, this.rowCount, this.colCount) : new Set<string>();
    this.dependencies.set(key, refs);
    for (const dep of refs) this.addDependentEdge(dep, key);
  }

  /** The formula cells that sit on a dependency cycle, sorted. A cell that
   *  merely depends on a cycle is not in it — it resolves to #CYCLE! by
   *  propagation, which keeps the two failures distinguishable. */
  cycleCells(): CellRef[] {
    return [...this.cycleSet].map(keyRef).sort(byRef);
  }

  private refreshCycles(): void {
    const state = new Map<string, 1 | 2>(); // 1 visiting, 2 done
    const onCycle = new Set<string>();
    const stack: string[] = [];
    const visit = (key: string): void => {
      state.set(key, 1);
      stack.push(key);
      for (const dep of this.dependencies.get(key) ?? []) {
        if (!this.formulas.has(dep)) continue;
        if (state.get(dep) === 1) {
          for (let i = stack.indexOf(dep); i < stack.length; i++) onCycle.add(stack[i]);
        } else if (!state.has(dep)) visit(dep);
      }
      stack.pop();
      state.set(key, 2);
    };
    for (const key of this.formulas.keys()) if (!state.has(key)) visit(key);
    this.cycleSet = onCycle;
    const tainted = new Set(onCycle);
    const queue = [...onCycle];
    while (queue.length) {
      const key = queue.shift()!;
      for (const dependent of this.dependents.get(key) ?? []) {
        if (!tainted.has(dependent)) {
          tainted.add(dependent);
          queue.push(dependent);
        }
      }
    }
    this.taintedSet = tainted;
  }

  /** Every formula cell, dependencies first (parse failures included —
   *  they have no dependencies; cycle-tainted cells excluded, they have
   *  no order). Repeated passes, like the calculated-variable recompute. */
  evaluationOrder(): CellRef[] {
    const done = new Set<string>();
    const order: string[] = [];
    const pending = new Set([...this.formulas.keys()].filter((k) => !this.taintedSet.has(k)));
    for (;;) {
      let moved = false;
      for (const key of [...pending]) {
        const deps = [...(this.dependencies.get(key) ?? [])].filter((d) => this.formulas.has(d));
        if (deps.every((d) => done.has(d))) {
          pending.delete(key);
          done.add(key);
          order.push(key);
          moved = true;
        }
      }
      if (!moved || pending.size === 0) break;
    }
    return order.map(keyRef);
  }

  /** The cells a formula cell reads (ranges expanded to the grid bounds),
   *  sorted — [] for a plain cell or a formula that does not parse. */
  dependenciesOf(row: number, col: number): CellRef[] {
    const deps = this.dependencies.get(FormulaModel.key(row, col));
    return deps ? [...deps].map(keyRef).sort(byRef) : [];
  }

  /** The formula cells that read this cell, sorted. */
  dependentsOf(row: number, col: number): CellRef[] {
    const deps = this.dependents.get(FormulaModel.key(row, col));
    return deps ? [...deps].map(keyRef).sort(byRef) : [];
  }

  /** Whether a cell holds a formula (a parse failure counts: it resolves
   *  to #ERROR! rather than reading as its typed text). */
  isFormulaAt(row: number, col: number): boolean {
    return this.formulas.has(FormulaModel.key(row, col));
  }

  /** The raw stored text of a cell ("" when never written). */
  getRawAt(row: number, col: number): string {
    return this.raw.get(FormulaModel.key(row, col)) ?? "";
  }

  /** A cell's resolved value: a number for a formula that computes, a
   *  formula error value for one that cannot, and the raw text for a
   *  plain cell. */
  getResolvedAt(row: number, col: number): EvalValue {
    const key = FormulaModel.key(row, col);
    if (this.resolved.has(key)) return this.resolved.get(key)!;
    if (!this.formulas.has(key)) return this.getRawAt(row, col);
    const value = this.evaluateFormulaCell(key, new Map());
    this.resolved.set(key, value);
    return value;
  }

  private evaluateFormulaCell(key: string, cache: Map<string, EvalValue>): EvalValue {
    if (cache.has(key)) return cache.get(key)!;
    const put = (v: EvalValue): EvalValue => {
      cache.set(key, v);
      return v;
    };
    if (this.taintedSet.has(key)) return put("#CYCLE!");
    const entry = this.formulas.get(key);
    if (!entry) return put(this.raw.get(key) ?? "");
    if (!entry.ast) return put(entry.error ?? "#ERROR!");
    const value = this.evaluateNode(entry.ast, (r, c) => this.readCellValue(r, c, cache));
    // A bare range as the whole formula (`=B2:B5`) has no single value.
    return put(Array.isArray(value) ? "#VALUE!" : value);
  }

  /** What a reference reads: a formula cell's computed value (number or
   *  error), else the cell's number when it parses as one (Titer's single
   *  numeric rule, parseCell — a header cell's "10" included), else its
   *  raw text. */
  private readCellValue(row: number, col: number, cache: Map<string, EvalValue>): EvalValue {
    const key = FormulaModel.key(row, col);
    if (row >= this.headerRows && this.formulas.has(key)) return this.evaluateFormulaCell(key, cache);
    const text = this.raw.get(key) ?? "";
    return parseCell(text) ?? text;
  }

  private evaluateNode(node: FormulaExpr, readCell: (row: number, col: number) => EvalValue): EvalValue | EvalValue[] {
    if (node.kind === "num") return node.value;
    if (node.kind === "cell") {
      // A reference past the table's edge is a bad ref: #REF!, loudly in
      // the cell, never the silent 0 a blank in-bounds cell reads as. It
      // heals on its own if the grid later grows to hold the cell (the
      // store funnel re-resolves against the new bounds).
      if (node.ref.row >= this.rowCount || node.ref.col >= this.colCount) return "#REF!";
      return readCell(node.ref.row, node.ref.col);
    }
    if (node.kind === "range") {
      const cells = enumerateRange(node.start, node.end, this.rowCount, this.colCount);
      // A range reaching past the edge clips to the grid (seq 944), but a
      // range lying wholly outside it names no cell there is: #REF!.
      if (!cells.length) return "#REF!";
      return cells.map((c) => readCell(c.row, c.col));
    }
    // Arithmetic operands: a number, or a blank reads as 0 (seq 944); any
    // other text is #VALUE! — a text cell in `+`/`*` must fail loudly
    // rather than silently contribute 0. Aggregates keep seq 944's rule
    // (text in a range is skipped) in the call branch below.
    const operand = (v: EvalValue): number | "#VALUE!" =>
      typeof v === "number" ? v : v === "" ? 0 : "#VALUE!";
    if (node.kind === "unary") {
      const value = this.evaluateNode(node.expr, readCell);
      if (typeof value === "string" && isFormulaError(value)) return value;
      if (Array.isArray(value)) return "#VALUE!";
      const n = operand(value);
      return n === "#VALUE!" ? "#VALUE!" : node.op === "-" ? -n : n;
    }
    if (node.kind === "binary") {
      const left = this.evaluateNode(node.left, readCell);
      if (typeof left === "string" && isFormulaError(left)) return left;
      const right = this.evaluateNode(node.right, readCell);
      if (typeof right === "string" && isFormulaError(right)) return right;
      if (Array.isArray(left) || Array.isArray(right)) return "#VALUE!";
      const l = operand(left);
      if (l === "#VALUE!") return "#VALUE!";
      const r = operand(right);
      if (r === "#VALUE!") return "#VALUE!";
      if (node.op === "+") return l + r;
      if (node.op === "-") return l - r;
      if (node.op === "*") return l * r;
      return r === 0 ? "#DIV/0!" : l / r;
    }
    // call: SUM / AVERAGE (AVG) / COUNT / MIN / MAX over scalars and ranges;
    // the first error met in reading order propagates. An unknown function
    // names itself (#NAME?) before its arguments are even read.
    if (!["SUM", "AVERAGE", "AVG", "COUNT", "MIN", "MAX"].includes(node.name)) return "#NAME?";
    const flat: EvalValue[] = [];
    for (const arg of node.args) {
      const value = this.evaluateNode(arg, readCell);
      if (Array.isArray(value)) flat.push(...value);
      else flat.push(value);
    }
    for (const v of flat) if (typeof v === "string" && isFormulaError(v)) return v;
    const nums = flat.filter((v): v is number => typeof v === "number");
    switch (node.name) {
      case "SUM":
        return nums.reduce((a, n) => a + n, 0);
      case "AVERAGE":
      case "AVG":
        return nums.length ? nums.reduce((a, n) => a + n, 0) / nums.length : "#DIV/0!";
      case "MIN":
        return nums.length ? Math.min(...nums) : 0;
      case "MAX":
        return nums.length ? Math.max(...nums) : 0;
      case "COUNT":
        return nums.length;
      default:
        return "#NAME?";
    }
  }

  /** Re-evaluates the changed cells and every formula cell downstream of
   *  them, dependencies first. Cycle-tainted cells resolve to #CYCLE!. */
  private recalculate(changedKeys: string[]): void {
    const affected = new Set<string>(changedKeys);
    if (this.wiredRowCount !== this.rowCount || this.wiredColCount !== this.colCount) {
      // The grid grew (a write past its old edge): ranges that were
      // clipped to the old bounds now reach further, so rewire every
      // formula and recalculate any whose dependency set changed —
      // otherwise the new cells are invisible to SUM(A1:A999)-style
      // formulas and their resolved values stay stale.
      for (const key of [...this.formulas.keys()]) {
        const before = this.dependencies.get(key);
        const { row } = keyRef(key);
        this.wireFormula(key, row, this.raw.get(key) ?? "");
        const after = this.dependencies.get(key);
        const changed =
          !before || !after || before.size !== after.size || [...after].some((d) => !before.has(d));
        if (changed) affected.add(key);
      }
      this.wiredRowCount = this.rowCount;
      this.wiredColCount = this.colCount;
      this.refreshCycles();
    }
    // Seed with every affected cell, not just the changed ones: a
    // formula the rewire above added to `affected` (its range grew)
    // is already in the set, so seeding only `changedKeys` would
    // never traverse ITS dependents — a chain downstream of a
    // rewired formula kept its stale resolved value (sweep 140).
    const queue = [...affected];
    while (queue.length) {
      const key = queue.shift()!;
      for (const dependent of this.dependents.get(key) ?? []) {
        if (!affected.has(dependent)) {
          affected.add(dependent);
          queue.push(dependent);
        }
      }
    }
    const cache = new Map<string, EvalValue>();
    const evaluated: CellRef[] = [];
    for (const ref of this.evaluationOrder()) {
      const key = FormulaModel.key(ref.row, ref.col);
      if (!affected.has(key)) continue;
      this.resolved.set(key, this.evaluateFormulaCell(key, cache));
      evaluated.push(ref);
    }
    const tainted = [...this.taintedSet]
      .filter((k) => affected.has(k))
      .map(keyRef)
      .sort(byRef);
    for (const ref of tainted) {
      this.resolved.set(FormulaModel.key(ref.row, ref.col), "#CYCLE!");
      evaluated.push(ref);
    }
    for (const key of affected) {
      if (!this.formulas.has(key)) this.resolved.set(key, this.raw.get(key) ?? "");
    }
    this.lastRecalculated = evaluated;
    if (this.onRecalculate && evaluated.length) this.onRecalculate({ evaluated });
  }

  private setCellRawInternal(
    row: number,
    col: number,
    input: string | number | null | undefined,
    recalculateAfter: boolean,
  ): string | null {
    if (!Number.isInteger(row) || row < 0 || !Number.isInteger(col) || col < 0) return null;
    const key = FormulaModel.key(row, col);
    const normalized =
      input === null || input === undefined
        ? ""
        : typeof input === "number"
          ? Number.isFinite(input)
            ? String(input)
            : ""
          : String(input);
    this.rowCount = Math.max(this.rowCount, row + 1);
    this.colCount = Math.max(this.colCount, col + 1);
    const previous = this.raw.get(key) ?? "";
    if (previous === normalized && !this.formulas.has(key)) return null;
    this.raw.set(key, normalized);
    this.resolved.delete(key);
    this.wireFormula(key, row, normalized);
    this.refreshCycles();
    if (recalculateAfter) this.recalculate([key]);
    return key;
  }

  /** Writes one cell's raw text and recalculates it and its dependents. */
  setCellRaw(row: number, col: number, value: string | number | null): void {
    this.setCellRawInternal(row, col, value, true);
  }

  /** Writes several cells, then recalculates once for the whole batch. */
  setCellsRaw(entries: { row: number; col: number; value: string | number | null }[]): void {
    const changed: string[] = [];
    const seen = new Set<string>();
    for (const entry of entries) {
      const key = this.setCellRawInternal(entry.row, entry.col, entry.value, false);
      if (key && !seen.has(key)) {
        seen.add(key);
        changed.push(key);
      }
    }
    if (changed.length) this.recalculate(changed);
  }

  /** Replaces the whole grid: every cell re-read, every formula re-wired,
   *  everything re-evaluated in dependency order. */
  rebuildFromMatrix(matrix: readonly (readonly (string | number | null)[])[]): void {
    this.raw.clear();
    this.resolved.clear();
    this.formulas.clear();
    this.dependencies.clear();
    this.dependents.clear();
    this.cycleSet.clear();
    this.taintedSet.clear();
    this.rowCount = matrix.length;
    this.colCount = matrix.reduce((w, row) => Math.max(w, row.length), 0);
    const keys: string[] = [];
    matrix.forEach((rowData, row) => {
      rowData.forEach((cell, col) => {
        const value =
          cell === null || cell === undefined
            ? ""
            : typeof cell === "number"
              ? Number.isFinite(cell)
                ? String(cell)
                : ""
              : String(cell);
        this.raw.set(FormulaModel.key(row, col), value);
        keys.push(FormulaModel.key(row, col));
      });
    });
    for (const key of keys) {
      const { row } = keyRef(key);
      this.wireFormula(key, row, this.raw.get(key) ?? "");
    }
    this.refreshCycles();
    this.recalculate(keys);
  }
}

/** A fresh model — the Graphitix-shaped factory twin of the class. */
export function createFormulaModel(options: FormulaModelOptions = {}): FormulaModel {
  return new FormulaModel(options);
}

// ── TableData adapter ──────────────────────────────────────────────────

/** The header rows / A1 offset a Titer table reads under (see the header
 *  note): matrix row 0 is the column names, A1 row 1 the first data row. */
export const TABLE_A1_HEADER_ROWS = 1;
export const TABLE_A1_ROW_OFFSET = 1;

/** A data row's cell-formula map key: `${row},${col}` over DATA rows and
 *  columns (the excluded/cellBackgrounds convention — row 0 is the first
 *  data row, col 0 the Title column). */
export const cellFormulaKey = (row: number, col: number): string => cellKey(row, col);

/** The formula stored at a data cell, with its leading `=`, if any. */
export function cellFormulaAt(data: TableData, row: number, col: number): string | undefined {
  return data.cellFormulas?.[cellFormulaKey(row, col)];
}

/** Whether a data column is a calculated variable (its values belong to
 *  the named-formula engine; an A1 formula there would fight it). */
function isCalculatedColumnName(data: TableData, col: number): boolean {
  const name = data.columns[col];
  return name !== undefined && (data.calculated ?? []).some((v) => v.name === name);
}

/** The matrix a table reads as: [column names, ...rows], rows padded to
 *  the table width (a hand-edited file can hold shorter rows). */
export function tableMatrix(data: TableData): string[][] {
  const width = data.columns.length;
  return [[...data.columns], ...data.rows.map((row) => Array.from({ length: width }, (_, c) => row[c] ?? ""))];
}

/** Normalizes formula text to its stored form: trimmed, leading `=`. */
function normalizeStoredFormula(text: string): string | null {
  const trimmed = String(text ?? "").trim();
  if (!trimmed) return null;
  const withEquals = trimmed.startsWith("=") ? trimmed : `=${trimmed}`;
  return withEquals.slice(1).trim() ? withEquals : null;
}

/** Parses a cell formula (with or without the leading `=`) under the table
 *  addressing, or names why it cannot be read. */
export function parseCellFormula(text: string): { ast: FormulaExpr } | { error: string } {
  const body = String(text ?? "")
    .trim()
    .replace(/^=/, "");
  if (!body.trim()) return { error: "the formula is empty — write values and cell references after the “=”." };
  const parsed = parseFormulaBody(body, { a1RowOffset: TABLE_A1_ROW_OFFSET });
  if ("error" in parsed) return { error: `“=${body.trim()}” could not be read as a formula: ${parsed.error}.` };
  return parsed;
}

/** Whether typed text (leading `=` included) is an A1 cell formula this
 *  engine runs: it parses, and either reads a cell/range or is a plain
 *  numeric expression (`=1+2`). A named calculated-variable formula
 *  (`=A + B`, `=SUM(Response)`) does not parse here — bare names are not
 *  cell references — so the grid's two `=` gestures never claim each
 *  other's text. */
export function isA1FormulaText(text: string): boolean {
  const trimmed = String(text ?? "").trim();
  if (!trimmed.startsWith("=") || trimmed.length < 2) return false;
  const parsed = parseCellFormula(trimmed);
  if ("error" in parsed) return false;
  if (astHasReference(parsed.ast)) return true;
  // A plain aggregate of literals (=SUM(1,2)) is this engine's too; a
  // named calculated-variable call (=SUM(Response)) never parses here.
  return /^[0-9.+\-(]/.test(trimmed.slice(1).trim()) || /^[+-]?\s*(SUM|AVERAGE|AVG|COUNT|MIN|MAX)\s*\(/i.test(trimmed.slice(1).trim());
}

/** A table's valid cell formulas: keys on a stored cell naming text that
 *  parses under the table addressing. Anything else (a hand-edited file)
 *  is dropped on its own. */
function validCellFormulas(data: TableData): { row: number; col: number; formula: string }[] {
  const byCell = new Map<string, { row: number; col: number; formula: string }>();
  const out: { row: number; col: number; formula: string }[] = [];
  for (const [key, value] of Object.entries(data.cellFormulas ?? {})) {
    if (!/^\d+,\d+$/.test(key)) continue;
    const [row, col] = key.split(",").map(Number);
    if (row >= data.rows.length || col >= data.columns.length) continue;
    const formula = typeof value === "string" ? normalizeStoredFormula(value) : null;
    if (!formula) continue;
    if ("error" in parseCellFormula(formula)) continue;
    byCell.set(cellKey(row, col), { row, col, formula });
  }
  out.push(...byCell.values());
  return out.sort((a, b) => a.row - b.row || a.col - b.col);
}

/** Materializes every A1 formula cell's value into the table's rows (an
 *  error value, like `#DIV/0!`, as its text), so analyses and graphs read
 *  formula cells exactly like typed ones. The same TableData back when the
 *  table holds no valid cell formula or nothing changes — the store's
 *  edit funnel runs this beside the calculated-variable recompute, and a
 *  formula cell in a calculated column (impossible through the grid) is
 *  skipped rather than fighting that column's own engine. */
export function resolveCellFormulas(data: TableData): TableData {
  const entries = validCellFormulas(data).filter((e) => !isCalculatedColumnName(data, e.col));
  if (!entries.length) return data;
  const matrix = tableMatrix(data);
  for (const e of entries) matrix[e.row + 1][e.col] = e.formula;
  const model = new FormulaModel({
    headerRows: TABLE_A1_HEADER_ROWS,
    a1RowOffset: TABLE_A1_ROW_OFFSET,
  });
  model.rebuildFromMatrix(matrix);
  const rows = data.rows.map((row, r) => {
    let next: (string | null)[] | null = null;
    for (const e of entries) {
      if (e.row !== r) continue;
      const resolved = model.getResolvedAt(r + 1, e.col);
      const text = typeof resolved === "number" ? formatCellNumber(resolved) : resolved === "" ? null : resolved;
      if ((row[e.col] ?? null) !== text) {
        next ??= [...row];
        while (next.length <= e.col) next.push(null);
        next[e.col] = text;
      }
    }
    return next ?? row;
  });
  if (rows.every((row, r) => row === data.rows[r])) return data;
  return { ...data, rows };
}

/** Sets (or replaces) the A1 formula at a data cell and materializes its
 *  value. Refused loudly — an error string, no change — when the text
 *  does not parse, when the column is a calculated variable, or when the
 *  formula would depend on itself through any chain of formula cells:
 *  the circular cells are named. A row past the stored rows grows the
 *  table with blank rows, as typing there does. */
export function setCellFormula(
  data: TableData,
  row: number,
  col: number,
  text: string,
): { data: TableData } | { error: string } {
  if (!Number.isInteger(row) || row < 0 || !Number.isInteger(col) || col < 0 || col >= data.columns.length)
    return { error: "that cell is outside the table." };
  if (isCalculatedColumnName(data, col))
    return {
      error: `“${data.columns[col]}” is a calculated variable — edit its named formula instead of putting an A1 formula in its cells.`,
    };
  const formula = normalizeStoredFormula(text);
  if (!formula) return { error: "the formula is empty — write values and cell references after the “=”." };
  const parsed = parseCellFormula(formula);
  if ("error" in parsed) return { error: parsed.error };
  const rows =
    row < data.rows.length
      ? data.rows
      : [
          ...data.rows,
          ...Array.from({ length: row - data.rows.length + 1 }, () =>
            Array<string | null>(data.columns.length).fill(null),
          ),
        ];
  const candidate: TableData = {
    ...data,
    rows,
    cellFormulas: { ...(data.cellFormulas ?? {}), [cellFormulaKey(row, col)]: formula },
  };
  const matrix = tableMatrix(candidate);
  for (const e of validCellFormulas(candidate)) matrix[e.row + 1][e.col] = e.formula;
  const model = new FormulaModel({
    headerRows: TABLE_A1_HEADER_ROWS,
    a1RowOffset: TABLE_A1_ROW_OFFSET,
  });
  model.rebuildFromMatrix(matrix);
  const cycle = model.cycleCells();
  if (cycle.some((c) => c.row === row + 1 && c.col === col)) {
    const names = cycle
      .map((c) => toA1(c.row, c.col, { a1RowOffset: TABLE_A1_ROW_OFFSET }) ?? `${c.row},${c.col}`)
      .join(", ");
    return {
      error: `“${formula}” creates a circular reference (${names}) — a formula cell cannot depend on itself, directly or through other formula cells.`,
    };
  }
  return { data: resolveCellFormulas(candidate) };
}

/** Removes a cell's formula and blanks its (computed) value. The same
 *  TableData back when the cell holds no formula. */
export function clearCellFormula(data: TableData, row: number, col: number): TableData {
  const key = cellFormulaKey(row, col);
  if (!data.cellFormulas || !(key in data.cellFormulas)) return data;
  const { [key]: _dropped, ...rest } = data.cellFormulas;
  const rows = data.rows.map((r, i) =>
    i === row && (r[col] ?? null) !== null ? r.map((v, c) => (c === col ? null : v)) : r,
  );
  // Dependents of the cleared cell re-derive at once: leaving their
  // materialized values standing would keep quoting the cleared cell.
  return resolveCellFormulas({
    ...data,
    rows,
    cellFormulas: Object.keys(rest).length ? rest : undefined,
  });
}

/** Where a formula cell's value comes from, for display (the grid cell's
 *  title, beside the calculated-variable header's): the formula as
 *  written plus the A1 references it reads — `Formula: =B2+C2 (depends
 *  on B2, C2)`. Null for a cell with no formula. */
export function formulaProvenance(data: TableData, row: number, col: number): string | null {
  const formula = cellFormulaAt(data, row, col);
  if (!formula) return null;
  const refs = extractReferences(formula, { a1RowOffset: TABLE_A1_ROW_OFFSET });
  const label = (ref: CellRef): string =>
    toA1(ref.row, ref.col, { a1RowOffset: TABLE_A1_ROW_OFFSET }) ?? `${ref.row},${ref.col}`;
  const deps: string[] = [];
  for (const { start, end } of refs) {
    const text = start.row === end.row && start.col === end.col ? label(start) : `${label(start)}:${label(end)}`;
    if (!deps.includes(text)) deps.push(text);
  }
  return deps.length ? `Formula: ${formula} (depends on ${deps.join(", ")})` : `Formula: ${formula}`;
}

/** Moves cell formulas through `fn` (null drops a formula) — the
 *  `cellFormulas` twin of the excluded/backgrounds remaps, so every
 *  structural edit carries a formula with the cell it sits in. References
 *  inside a moved formula keep their written addresses (phase 1: an
 *  insert/delete does not rewrite them, as a spreadsheet would). */
export function remapCellFormulas(
  data: TableData,
  fn: (r: number, c: number) => [number, number] | null,
): Record<string, string> | undefined {
  if (!data.cellFormulas) return undefined;
  const out: Record<string, string> = {};
  for (const [key, formula] of Object.entries(data.cellFormulas)) {
    const [r, c] = key.split(",").map(Number);
    const moved = fn(r, c);
    if (moved) out[cellKey(moved[0], moved[1])] = formula;
  }
  return Object.keys(out).length ? out : undefined;
}

/** A file's cell formulas, put straight: entries naming a stored cell
 *  with text that parses under the table addressing survive (normalized
 *  to the stored form); anything else is dropped, never trusted. Values
 *  are re-derived by `resolveCellFormulas` on load, exactly as a
 *  calculated variable's are. */
export function readCellFormulas(raw: unknown, rowCount: number, colCount: number): Record<string, string> | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!/^\d+,\d+$/.test(key)) continue;
    const [r, c] = key.split(",").map(Number);
    if (r >= rowCount || c >= colCount) continue;
    if (typeof value !== "string") continue;
    const formula = normalizeStoredFormula(value);
    if (!formula || "error" in parseCellFormula(formula)) continue;
    // Canonical key: a hand-edited "01,2" must land where cellFormulaAt
    // looks ("1,2"), not in a parallel entry nothing reads.
    out[cellKey(r, c)] = formula;
  }
  return Object.keys(out).length ? out : undefined;
}
