// Opening a `.hlx` without freezing the window: the duplicate-id scan +
// JSON.parse + validation (parseProjectText) run in a Web Worker for
// large files, and the validated payload streams back in row chunks so
// no single main-thread step blocks for long (the whole-object transfer
// of a 500k-row project costs ~170-290ms in one structured-clone block;
// chunked, each piece is a few ms). Small files keep the synchronous
// path — below the threshold the worker spin-up and transfer cost more
// than the parse they would move. Any worker failure (unavailable,
// crashed, hung) falls back to the synchronous parse, which is the same
// code and therefore the same result; the worker never changes what a
// file means, only where it is parsed.
//
// The streaming core (`parseProjectTextMessages` + `assembleParseStream`)
// is shared verbatim by the worker entry (project-parse.worker.ts) and
// the test-suite differential pin, so the protocol node tests exercise
// is the one the app runs; only the postMessage hop differs.

import { parseProjectText, type ProjectFilePayload } from "./project-file";
import { countProjectDataRows, recordLargeOpen } from "./telemetry-reliability";
import type { ProjectNode } from "../store/types";

export type ParseProjectTextResult = ReturnType<typeof parseProjectText>;
/** The issues array element type (`ProjectIssue` is not exported from
 *  project-file.ts; derive it from the result instead of touching that file). */
type ParseSuccess = Extract<ParseProjectTextResult, { project: ProjectFilePayload }>;
type ProjectIssue = ParseSuccess["issues"][number];

/** Texts at or above this many characters parse in the worker. Sized by
 *  measured synchronous block: ~2M chars ≈ 50k rows ≈ 30ms of frozen UI
 *  (the parse legs scale linearly with text length); below that the
 *  worker spin-up + transfer overhead outweighs the block removed. */
export const PARSE_WORKER_MIN_CHARS = 2_000_000;

/** Rows per streamed chunk: a chunk's clone/decode is a few ms at this
 *  size, well inside one frame's budget. */
export const PARSE_STREAM_CHUNK_ROWS = 8192;

/** Whether `text` is worth handing to the worker (size only — the
 *  availability check is `shouldParseInWorker`). */
export function parseWorthWorker(text: string): boolean {
  return text.length >= PARSE_WORKER_MIN_CHARS;
}

/** Whether this environment can run the parse worker at all. */
export function shouldParseInWorker(text: string): boolean {
  return parseWorthWorker(text) && typeof Worker !== "undefined";
}

// ── Row-holder streaming ────────────────────────────────────────────────
// A table's rows live at node.data.rows; frozen snapshots add
// node.frozenData.rows and the frozenDataByTable/ByGraph records. Those
// four locations are the only row arrays a validated payload carries.

const CELL_SEP = "^_";
const ROW_SEP = "^^";
const NULL_CELL = "^@";

type RowsHolder = { path: string[]; rows: (string | null)[][] };

function holdersOf(node: ProjectNode): RowsHolder[] {
  const out: RowsHolder[] = [];
  const add = (path: string[], owner: { rows?: unknown } | undefined) => {
    if (owner && Array.isArray(owner.rows)) out.push({ path, rows: owner.rows as (string | null)[][] });
  };
  add(["data"], node.data);
  add(["frozenData"], node.frozenData);
  if (node.frozenDataByTable)
    for (const [id, t] of Object.entries(node.frozenDataByTable)) add(["frozenDataByTable", id], t);
  if (node.frozenDataByGraph)
    for (const [id, t] of Object.entries(node.frozenDataByGraph)) add(["frozenDataByGraph", id], t);
  return out;
}

/** The node as streamed first: same object with each holder's rows emptied
 *  (they follow as row chunks). Shallow copies only — postMessage clones
 *  the rest either way. */
function headOf(node: ProjectNode, holders: RowsHolder[]): ProjectNode {
  const head: ProjectNode = { ...node };
  for (const { path } of holders) {
    if (path.length === 1) {
      const key = path[0] as "data" | "frozenData";
      const owner = head[key];
      if (owner) head[key] = { ...owner, rows: [] };
    } else {
      const key = path[0] as "frozenDataByTable" | "frozenDataByGraph";
      const record = head[key];
      const owner = record?.[path[1]];
      if (record && owner) head[key] = { ...record, [path[1]]: { ...owner, rows: [] } };
    }
  }
  return head;
}

/** Whether rows can ride the joined-text fast path: every cell null
 *  (encoded as NULL_CELL) or a non-empty string free of the separator
 *  characters. `""` is excluded too — joined, it reads back as an empty
 *  row. A cell ending in "^" is excluded as well (sweep 139): joined,
 *  its trailing caret fuses with the next separator's leading "^"
 *  into ROW_SEP, so decode would split the row in two. Anything else
 *  takes the cloned-rows path, which needs no encoding assumptions.
 *  (Validated rows hold only string|null cells with no "" — readData
 *  blanks those to null — so the fast path is the norm.) */
function joinable(rows: (string | null)[][]): boolean {
  for (const row of rows)
    for (const cell of row)
      if (
        cell !== null &&
        (typeof cell !== "string" ||
          cell === "" ||
          cell.endsWith("^") ||
          cell.includes(CELL_SEP) ||
          cell.includes(ROW_SEP) ||
          cell.includes(NULL_CELL))
      )
        return false;
  return true;
}

function joinRows(rows: (string | null)[][]): string {
  return rows.map((r) => r.map((c) => (c === null ? NULL_CELL : c)).join(CELL_SEP)).join(ROW_SEP);
}

function decodeJoined(text: string, into: (string | null)[][]): void {
  // Slices are never empty (the streamer only slices a holder it still
  // has rows for), so "" is exactly one empty row: joinRows([[]]) === "".
  // Returning without pushing would silently drop that row — the final
  // chunk of a holder with row count ≡ 1 (mod chunk size) ending in [].
  if (text === "") {
    into.push([]);
    return;
  }
  for (const line of text.split(ROW_SEP)) {
    if (line === "") {
      into.push([]);
      continue;
    }
    into.push(line.split(CELL_SEP).map((c) => (c === NULL_CELL ? null : c)));
  }
}

// ── Stream protocol ─────────────────────────────────────────────────────

export type ParseStreamMessage =
  | { kind: "error"; error: string }
  | {
      kind: "meta";
      /** Every payload field except `nodes` (unknown-key carry-through
       *  included — the assembler must not drop forward-compat keys). */
      meta: Record<string, unknown>;
      issues: ProjectIssue[];
      updated: boolean;
      rowsTotal: number;
    }
  | {
      kind: "node";
      nodeId: string;
      head: ProjectNode;
      holders: { path: string[]; rows: number; mode: "joined" | "cloned" }[];
    }
  | { kind: "rows"; nodeId: string; path: string[]; mode: "joined"; data: string }
  | { kind: "rows"; nodeId: string; path: string[]; mode: "cloned"; data: (string | null)[][] }
  | { kind: "done" };

/** The messages that carry one synchronous parse result to the main
 *  thread. Holders at or below the chunk size ride inside the head
 *  (no streaming ceremony for small tables); larger ones announce
 *  their mode and stream in slices. */
export function* streamParsedProject(result: ParseSuccess): Generator<ParseStreamMessage> {
  const { nodes, ...meta } = result.project;
  let rowsTotal = 0;
  const perNode: { nodeId: string; head: ProjectNode; holders: RowsHolder[] }[] = [];
  for (const [nodeId, node] of Object.entries(nodes)) {
    const holders = holdersOf(node).filter((h) => h.rows.length > PARSE_STREAM_CHUNK_ROWS);
    rowsTotal += holders.reduce((n, h) => n + h.rows.length, 0);
    perNode.push({ nodeId, head: holders.length ? headOf(node, holders) : node, holders });
  }
  yield { kind: "meta", meta, issues: result.issues, updated: result.updated, rowsTotal };
  for (const { nodeId, head, holders } of perNode) {
    const streamed = holders.map((h) => ({
      path: h.path,
      rows: h.rows.length,
      mode: (joinable(h.rows) ? "joined" : "cloned") as "joined" | "cloned",
    }));
    yield { kind: "node", nodeId, head, holders: streamed };
    for (let k = 0; k < holders.length; k++) {
      const h = holders[k];
      const mode = streamed[k].mode;
      for (let at = 0; at < h.rows.length; at += PARSE_STREAM_CHUNK_ROWS) {
        const slice = h.rows.slice(at, at + PARSE_STREAM_CHUNK_ROWS);
        yield (
          mode === "joined"
            ? { kind: "rows", nodeId, path: h.path, mode, data: joinRows(slice) }
            : { kind: "rows", nodeId, path: h.path, mode, data: slice }
        ) as ParseStreamMessage;
      }
    }
  }
  yield { kind: "done" };
}

/** Parse + stream, in one: the worker entry's whole job. Identical
 *  results to `parseProjectText` by construction (it calls it). */
export function* parseProjectTextMessages(
  text: string,
  opts?: { allowEmpty?: boolean },
): Generator<ParseStreamMessage> {
  const result = parseProjectText(text, opts);
  if ("error" in result) {
    yield { kind: "error", error: result.error };
    return;
  }
  yield* streamParsedProject(result);
}

// ── Assembly (main thread) ──────────────────────────────────────────────

function holderRows(node: ProjectNode, path: string[]): (string | null)[][] {
  let owner: unknown = node;
  for (const key of path) owner = (owner as Record<string, unknown> | undefined)?.[key];
  const rows = (owner as { rows?: unknown } | undefined)?.rows;
  if (!Array.isArray(rows)) throw new Error(`parse stream: missing rows holder ${path.join(".")}`);
  return rows as (string | null)[][];
}

/** Rebuilds the parse result from its stream. Throws on any protocol
 *  inconsistency (the caller falls back to the synchronous parse). */
export async function assembleParseStream(
  messages: AsyncIterable<ParseStreamMessage>,
  hooks?: { onProgress?: (fraction: number) => void },
): Promise<ParseProjectTextResult> {
  let meta: Record<string, unknown> | null = null;
  let issues: ProjectIssue[] = [];
  let updated = false;
  let rowsTotal = 0;
  let rowsSeen = 0;
  const nodes: Record<string, ProjectNode> = {};
  // Announced streamed holders, keyed by node + path: the rows each
  // promised in its node message vs the rows actually received. A
  // mismatch at `done` (or over-delivery mid-stream) throws, so the
  // caller falls back to the synchronous parse rather than opening a
  // table that silently lost (or gained) rows in transfer.
  const announced = new Map<string, { label: string; mode: "joined" | "cloned"; rows: number; received: number }>();
  const holderKey = (nodeId: string, path: string[]) => JSON.stringify([nodeId, path]);
  for await (const msg of messages) {
    if (msg.kind === "error") return { error: msg.error };
    if (msg.kind === "meta") {
      // One meta only: a second would silently replace the payload
      // fields/issues/rowsTotal the first announced (and could make a
      // short stream's totals agree after the fact).
      if (meta !== null) throw new Error("parse stream: duplicate meta");
      meta = msg.meta;
      issues = msg.issues;
      updated = msg.updated;
      rowsTotal = msg.rowsTotal;
      continue;
    }
    if (meta === null) throw new Error("parse stream: message before meta");
    if (msg.kind === "node") {
      // One head per node: a second would overwrite the first while
      // its announced holders stay live. defineProperty so even a
      // "__proto__" id (rejected upstream, but this assembler throws on
      // any protocol inconsistency) becomes an own entry instead of
      // silently setting the record's prototype and vanishing.
      if (Object.prototype.hasOwnProperty.call(nodes, msg.nodeId))
        throw new Error(`parse stream: duplicate node ${msg.nodeId}`);
      Object.defineProperty(nodes, msg.nodeId, {
        value: msg.head,
        enumerable: true,
        writable: true,
        configurable: true,
      });
      for (const h of msg.holders) {
        if (h.mode !== "joined" && h.mode !== "cloned")
          throw new Error(`parse stream: unknown rows mode ${String(h.mode)} for ${msg.nodeId}.${h.path.join(".")}`);
        const key = holderKey(msg.nodeId, h.path);
        if (announced.has(key))
          throw new Error(`parse stream: rows holder ${msg.nodeId}.${h.path.join(".")} announced twice`);
        announced.set(key, {
          label: `${msg.nodeId}.${h.path.join(".")}`,
          mode: h.mode,
          rows: h.rows,
          received: 0,
        });
      }
      continue;
    }
    if (msg.kind === "rows") {
      const node = Object.prototype.hasOwnProperty.call(nodes, msg.nodeId) ? nodes[msg.nodeId] : undefined;
      if (!node) throw new Error(`parse stream: rows for unknown node ${msg.nodeId}`);
      const holder = announced.get(holderKey(msg.nodeId, msg.path));
      if (!holder)
        throw new Error(`parse stream: rows for unannounced holder ${msg.nodeId}.${msg.path.join(".")}`);
      if (holder.mode !== msg.mode)
        throw new Error(`parse stream: rows mode ${msg.mode} for ${holder.label}, announced ${holder.mode}`);
      const into = holderRows(node, msg.path);
      const before = into.length;
      if (msg.mode === "joined") decodeJoined(msg.data, into);
      else into.push(...msg.data);
      const got = into.length - before;
      holder.received += got;
      rowsSeen += got;
      if (holder.received > holder.rows)
        throw new Error(
          `parse stream: rows over-delivered for ${holder.label}: ${holder.received} received, ${holder.rows} announced`,
        );
      if (rowsTotal > 0) hooks?.onProgress?.(Math.min(1, rowsSeen / rowsTotal));
      continue;
    }
    // done: every announced holder must have received exactly its
    // announced rows, and the total must match the meta rowsTotal.
    let announcedTotal = 0;
    for (const holder of announced.values()) {
      announcedTotal += holder.rows;
      if (holder.received !== holder.rows)
        throw new Error(
          `parse stream: rows short for ${holder.label}: ${holder.received} received, ${holder.rows} announced`,
        );
    }
    if (rowsSeen !== rowsTotal || announcedTotal !== rowsTotal)
      throw new Error(
        `parse stream: rows total mismatch: ${rowsSeen} received, ${announcedTotal} announced, rowsTotal ${rowsTotal}`,
      );
    const project = { ...meta, nodes } as unknown as ProjectFilePayload;
    return { project, issues, updated };
  }
  throw new Error("parse stream ended without done");
}

// ── Worker glue ─────────────────────────────────────────────────────────

let worker: Worker | null = null;
let nextRequestId = 1;
const pending = new Map<number, { worker: Worker; push: (m: ParseStreamMessage) => void; fail: (e: Error) => void }>();

/** No message for this long means the worker is hung (a wedged bundle
 *  load, say) — fall back rather than wait forever. Generous: the
 *  slowest legitimate gap is the parse itself on a huge file. */
const WORKER_INACTIVITY_TIMEOUT_MS = 30_000;

function ensureWorker(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL("./project-parse.worker.ts", import.meta.url), { type: "module" });
  w.onmessage = (e: MessageEvent) => {
    const data = e.data as { id: number; kind: ParseStreamMessage["kind"] | "worker-failure" };
    if (data.kind === "worker-failure") {
      pending.get(data.id)?.fail(new Error("parse worker failed"));
      return;
    }
    pending.get(data.id)?.push(data as ParseStreamMessage);
  };
  w.onerror = () => {
    // A crashed worker loses every in-flight parse; drop it so the next
    // call builds a fresh one, and fail ITS pending parses (callers fall
    // back to the synchronous path). Sweep 134: only this worker's —
    // a stale worker erroring after a replacement was built nulled the
    // new singleton and failed the new worker's parses too.
    if (worker === w) worker = null;
    const err = new Error("parse worker crashed");
    for (const [pid, p] of pending) {
      if (p.worker !== w) continue;
      pending.delete(pid);
      p.fail(err);
    }
  };
  worker = w;
  return w;
}

async function parseViaWorker(
  text: string,
  opts: { allowEmpty?: boolean } | undefined,
  hooks?: { signal?: AbortSignal; onProgress?: (fraction: number) => void },
): Promise<ParseProjectTextResult> {
  const signal = hooks?.signal;
  if (signal?.aborted) throw new DOMException("parse aborted", "AbortError");
  const w = ensureWorker();
  const id = nextRequestId++;
  const queue: ParseStreamMessage[] = [];
  let finished = false;
  let failure: Error | null = null;
  let wake: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const poke = () => {
    wake?.();
    wake = null;
  };
  const armTimer = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      failure = new Error("parse worker timed out");
      // Discard the wedged worker (Low#43): keeping it in the singleton
      // would make every later large open reuse the unresponsive worker
      // and pay the same inactivity timeout before falling back.
      // Terminate it, clear the singleton so the next call builds a fresh
      // worker, and fail every other in-flight parse the same way (they
      // fall back to the synchronous path too). Idempotent when a second
      // request's timer fires after the first discard: the singleton no
      // longer points at w and pending is already settled.
      if (worker === w) worker = null;
      w.terminate();
      // Sweep 134: fail only THIS worker's parses. A second old timer
      // firing after a replacement worker started used to fail (and
      // unregister) the new worker's in-flight parses as well.
      for (const [pid, p] of pending) {
        if (p.worker !== w) continue;
        pending.delete(pid);
        p.fail(failure);
      }
      poke();
    }, WORKER_INACTIVITY_TIMEOUT_MS);
  };
  pending.set(id, {
    worker: w,
    push: (m) => {
      queue.push(m);
      armTimer();
      poke();
    },
    fail: (e) => {
      failure = e;
      poke();
    },
  });
  const cleanup = () => {
    pending.delete(id);
    if (timer) clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  };
  const onAbort = () => {
    try {
      w.postMessage({ kind: "cancel", id });
    } catch {
      // The worker is already gone; the rejection below is what matters.
    }
    failure = new DOMException("parse aborted", "AbortError") as unknown as Error;
    // Queued chunks (even `done`) must not outrun the abort: an abort
    // that lands after the worker finished still rejects.
    queue.length = 0;
    poke();
  };
  signal?.addEventListener("abort", onAbort, { once: true });
  armTimer();
  try {
    w.postMessage({ kind: "parse", id, text, opts });
  } catch (e) {
    cleanup();
    throw e instanceof Error ? e : new Error(String(e));
  }
  const stream: AsyncIterable<ParseStreamMessage> = {
    [Symbol.asyncIterator]() {
      return {
        async next(): Promise<IteratorResult<ParseStreamMessage>> {
          for (;;) {
            // Abort wins over anything already queued; other failures
            // (timeout, worker crash) still drain queued heads first.
            if (failure?.name === "AbortError") throw failure;
            const head = queue.shift();
            if (head) {
              if (head.kind === "done" || head.kind === "error") finished = true;
              return { value: head, done: false };
            }
            if (failure) throw failure;
            if (finished) return { value: undefined, done: true };
            await new Promise<void>((resolve) => {
              wake = resolve;
            });
          }
        },
      };
    },
  };
  try {
    return await assembleParseStream(stream, hooks);
  } finally {
    cleanup();
  }
}

/** Parses `.hlx` text, in the worker when the text is large enough for
 *  the freeze to matter and a Worker exists, synchronously otherwise.
 *  Worker failures (unavailable, crashed, hung, protocol mismatch)
 *  fall back to the synchronous parse — same code, same result — so
 *  opening never breaks because of the worker. An abort `signal`
 *  rejects with an AbortError instead of falling back. */
export async function parseProjectTextAsync(
  text: string,
  opts?: { allowEmpty?: boolean },
  hooks?: { signal?: AbortSignal; onProgress?: (fraction: number) => void },
): Promise<ParseProjectTextResult> {
  if (hooks?.signal?.aborted) throw new DOMException("parse aborted", "AbortError");
  // Reliability telemetry (Round 10 Lane C): a completed open's total
  // duration × project rows-bucket, recorded on completion below.
  // Consent-checked/fail-silent inside the recorder; failed parses
  // (error results, aborts) are not opens and record nothing.
  const startedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
  const finish = (result: ParseProjectTextResult): ParseProjectTextResult => {
    try {
      if (!("error" in result)) {
        const elapsed = (typeof performance !== "undefined" ? performance.now() : Date.now()) - startedAt;
        recordLargeOpen(countProjectDataRows(result.project), elapsed);
      }
    } catch {
      // Telemetry must never break an open.
    }
    return result;
  };
  if (!shouldParseInWorker(text)) return finish(parseProjectText(text, opts));
  try {
    return finish(await parseViaWorker(text, opts, hooks));
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    console.warn("[titer] project parse worker failed; falling back to synchronous parse", err);
    return finish(parseProjectText(text, opts));
  }
}
