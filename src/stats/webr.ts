// WebR engine — R compiled to WASM, running in a Web Worker so the UI never
// blocks. The app has ONE: it lives in a hidden window (engine.ts), and project
// windows send it their R code (`connectR`). Tests and `npm run web` run R here.
// The WebR library is loaded only when R starts, so project windows never carry it.
// R packages (plan 00): base R alone cannot run Cox, ROC, mixed-effects,
// Anderson–Darling, Grubbs, Deming or Dunnett. `ensurePackages` below is the
// one way analyses get a package: it installs the named packages from the
// bundled, version-pinned repo (see scripts/build-webr-repo.sh) into this
// engine and verifies each one loads. No analysis calls `library()` inline —
// analyses use `pkg::fn` after `ensurePackages`, or `runAnalysis` ensures
// the analysis's `requiredPackages` first (src/stats/index.ts).
import type { WebR } from "webr";
import { scanPluginRCodeRuntime } from "../plugins/gates";
import {
  binaryBytesFor,
  binaryPayloadsFor,
  binaryPlaceholders,
  expandBinaryInline,
  isBinTransferError,
  poisonBinaryVectorForError,
  resetBinaryVectorSent,
  verifyBinaryPayload,
  BIN_FAILED_MARKER,
  type BinVectorPayload,
} from "./binary-vectors";

/** An R result: a named numeric vector, non-finite values as `null`. */
export type RVector = Record<string, number | null>;

let engine: Promise<WebR> | null = null;
/** The booted R, while one is live in this window — what `interruptR` talks to. */
let liveWebR: WebR | null = null;

/** Binary vectors resident in this window's engine filesystem, by
 *  content hash → byte size (binary-vectors.ts). Only the engine
 *  window (or a local test engine) ever holds any; a project window's
 *  map stays empty. Insertion order is eviction order. */
const residentVectors = new Map<string, number>();
let residentVectorBytes = 0;
/** The `.__titer_bin__` reader has been defined in the live engine. */
let binFunctionReady: Promise<void> | null = null;

/** The R engine's boot state, for the UI: a failed boot used to be swallowed
 *  (`startR().catch(() => {})` in the engine window) with nothing to show
 *  for it until an analysis ran and failed (CC-m7). `booting` until the
 *  first boot settles — and again after `resetR()` abandons the engine, so
 *  the next evaluation's re-boot starts from there; `failed` carries the
 *  boot error; `ready` once an R is live. The engine window publishes
 *  changes to project windows (see `publishEngineBootStatus`); tests and
 *  `npm run web` read this same state in this window. */
export type EngineBootStatus = { state: "booting" | "ready" | "failed"; error?: string };
let bootStatus: EngineBootStatus = { state: "booting" };
const bootStatusListeners = new Set<(status: EngineBootStatus) => void>();
export function getEngineBootStatus(): EngineBootStatus {
  return bootStatus;
}
export function onEngineBootStatus(handler: (status: EngineBootStatus) => void): () => void {
  bootStatusListeners.add(handler);
  return () => {
    bootStatusListeners.delete(handler);
  };
}
function setEngineBootStatus(status: EngineBootStatus): void {
  bootStatus = status;
  for (const listener of bootStatusListeners) listener(status);
}
let remote: ((code: string, vectors?: BinVectorPayload[]) => Promise<RVector>) | null = null;
/** Stops the in-flight remote evaluation (the app's engine window), if one is wired. */
let remoteCancel: (() => Promise<void>) | null = null;

/** The baseUrl the last engine that booted successfully used — the re-boot
 *  location. A fresh boot after `resetR()` (or a failed boot) used to fall
 *  back to the app default "/webr/", which only exists in the Tauri
 *  webview: in tests and `npm run web` the worker file is not there, so
 *  the re-boot died with `Cannot find module '/webr/webr-worker.js'` and
 *  killed the process (R3-MAC-PACKAGES: R3-26 threads the caller's short
 *  timeout into the install eval, so P-12's 2 s timeout fires the eval
 *  watchdog, the grace expires, `resetR()` abandons the engine, and the
 *  next bare `startR()` re-booted from "/webr/"). The remembered URL is
 *  only updated by a boot that actually succeeded — a failed boot (e.g.
 *  the hung-boot probe's stub worker) must not overwrite the last good
 *  location — and `resetR()` deliberately leaves it alone: the engine is
 *  gone, the location is not. */
let bootBaseUrl: string | null = null;

/** Start (or reuse) the R runtime. A failed boot is retried on the next call.
 *  `baseUrl` locates the R files: served by the app, or a folder when run by the tests.
 *  A bare call re-boots from where the engine last booted successfully (see
 *  `bootBaseUrl` above); an explicit `baseUrl` always wins for that boot.
 *  The boot races its watchdog (`BOOT_TIMEOUT_MS`): a hung WASM load used to
 *  leave `engine` pending forever, stranding every later evaluation — and, in
 *  `runAnalysis`, the cached run itself (M15) — because the boot is awaited
 *  before the evaluation watchdog starts. A timed-out boot is abandoned (the
 *  WASM load cannot be cancelled) and the memo reset, so the next call boots
 *  fresh; the caller gets a timeout error, which `runAnalysis` surfaces and
 *  evicts from its cache, so a retry works. */
export function startR(baseUrl?: string, opts?: { timeoutMs?: number }): Promise<WebR> {
  const timeoutMs = opts?.timeoutMs ?? BOOT_TIMEOUT_MS;
  const url = baseUrl ?? bootBaseUrl ?? "/webr/";
  return (engine ??= (async () => {
    setEngineBootStatus({ state: "booting" });
    const { WebR } = await import("webr");
    const webR = new WebR({ baseUrl: url });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        webR.init(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () =>
              reject(
                new BootTimeoutError(
                  `R took longer than ${formatBudget(timeoutMs)} to start and was stopped. Try running the analysis again.`,
                ),
              ),
            timeoutMs,
          );
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
    // The boot succeeded: this is the location a later bare re-boot reuses.
    bootBaseUrl = url;
    liveWebR = webR;
    setEngineBootStatus({ state: "ready" });
    return webR;
  })().catch((err) => {
    engine = null;
    liveWebR = null;
    setEngineBootStatus({ state: "failed", error: err instanceof Error ? err.message : String(err) });
    throw err;
  }));
}

/** From now on, `evalNamedVector` hands its code to `evaluate` (the app's engine).
 *  Binary vector payloads the code references (binary-vectors.ts) travel
 *  with it. `cancel` stops the in-flight remote evaluation (the engine
 *  window's R). */
export function connectR(
  evaluate: (code: string, vectors?: BinVectorPayload[]) => Promise<RVector>,
  cancel?: () => Promise<void>,
) {
  remote = evaluate;
  remoteCancel = cancel ?? null;
}

/** Test support: drop a `connectR` evaluator (a test stub) so later
 *  evaluations use the real in-process engine again. The app never calls
 *  this — its remote engine lives for the session. `resetR()` deliberately
 *  does NOT do this: restarting the engine must not silently switch the
 *  app's evals to a second in-process R. A stub-leaving check calls this
 *  at the end: without it the stub stays installed for every later check
 *  (r2-89-closeout used to leave its stub in place, so the seq 200 fits
 *  after it ran against the stub, read `{}`, and came back all-null). */
export function disconnectR(): void {
  remote = null;
  remoteCancel = null;
}

// ── Watchdog: no R evaluation runs forever ────────────────────────────────
// A hung R call used to strand the analysis on "Running…" forever, the only
// recovery a restart. Every evaluation below now races its watchdog budget:
// on a timeout (or a cancel) R is interrupted, and if the interrupt does not
// free it within the grace, the engine is abandoned for a fresh one.

/** How long one R calculation may run before the watchdog stops it. Five
 *  minutes: every analysis in the suite finishes in seconds, and the slowest
 *  measured provisioning batch (a 21-package install) takes ~71 s — a single
 *  calculation past this is hung, not slow. A caller with a legitimately
 *  longer calculation passes `timeoutMs`. */
export const EVAL_TIMEOUT_MS = 300_000;
/** How long the watchdog waits for the interrupt to free R before giving up
 *  on the engine and restarting it. */
export const INTERRUPT_GRACE_MS = 5_000;

/** The watchdog stopped a calculation that ran past its budget. */
export class EvalTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EvalTimeoutError";
  }
}

/** How long an R boot may take before it is treated as hung. Five minutes,
 *  like `EVAL_TIMEOUT_MS`: a cold boot measured 29.6 s on this host
 *  (2026-11-12, loaded box) — a boot past this is hung, not slow. A caller
 *  that must wait longer passes `timeoutMs` to `startR`. */
export const BOOT_TIMEOUT_MS = 300_000;

/** The watchdog stopped an R boot that ran past its budget. */
export class BootTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BootTimeoutError";
  }
}

/** The user cancelled a running calculation. */
export class EvalCancelledError extends Error {
  constructor(message = "The calculation was cancelled.") {
    super(message);
    this.name = "EvalCancelledError";
  }
}

/** Per-evaluation options: a watchdog budget, and a signal that cancels it. */
export interface EvalOptions {
  /** Watchdog budget in ms (default `EVAL_TIMEOUT_MS`). */
  timeoutMs?: number;
  /** Grace after the interrupt before the engine is restarted (default `INTERRUPT_GRACE_MS`). */
  graceMs?: number;
  /** Aborting this cancels the evaluation. */
  signal?: AbortSignal;
}

/**
 * Interrupt the R running in this window's engine, if one is live. Best
 * effort, never throws: webR's `interrupt()` only works on its
 * SharedArrayBuffer channel — on the PostMessage fallback (a Tauri webview
 * without cross-origin isolation) it logs and does nothing, which is why a
 * stuck evaluation escalates to restarting the engine (see `onEngineStuck`).
 */
export function interruptR(): void {
  try {
    liveWebR?.interrupt();
  } catch {
    // No live R, or the channel cannot be interrupted — the watchdog's
    // escalation below is the recovery.
  }
}

/** Drop the cached engine, so the next evaluation boots a fresh R. The
 *  wedged worker is terminated with it (L7, checks-memory: merely dropping
 *  the references leaked the worker thread with its whole WASM heap and
 *  installed packages, so every reset + reboot added a live worker and
 *  ~0.3 GB RSS for the life of the process — the full suite's ~10 resets
 *  accumulated ~10 engines on its way to an 11.5 GB peak; in the app the
 *  engine window reloads so it dies too (see `onEngineStuck`).
 *
 *  A fresh engine has an empty VFS, so every package state is void with
 *  the old one (R3-02): installed packages are cleared back to
 *  `not-loaded`, or the next `ensurePackages` would see them `ready` and
 *  skip the install — and the analysis would fail with `there is no
 *  package called '…'` in the fresh engine. An install still in flight is
 *  cancelled (its late completion must write no states for an engine that
 *  no longer exists) and its packages are marked `failed`, so a caller
 *  waiting on that batch gets a provisioning error it can retry from,
 *  instead of a silent success followed by the same `no package` failure
 *  when the analysis runs. The remembered boot location (`bootBaseUrl`)
 *  is deliberately left alone: the engine is gone, the location is not,
 *  and the next bare `startR()` must re-boot from it. */
export function resetR(): void {
  // Terminate the abandoned worker before dropping it (L7): `close()`
  // ends the worker thread and frees its WASM heap — without it the
  // engine stayed resident after this function returned. Best effort: a
  // close failure must never skip the state cleanup below, which the next
  // boot depends on. A null `liveWebR` (never booted, or already reset)
  // is a no-op, and a second `resetR()` in a row sees null too.
  try {
    liveWebR?.close();
  } catch {
    // Already closed, or never booted — the engine is gone either way.
  }
  engine = null;
  liveWebR = null;
  // The resident binary vectors die with the engine (its filesystem is
  // gone), and in a project window this same reset is the news that the
  // engine restarted: either way, no vector may be referenced by hash
  // alone until it has been re-sent (binary-vectors.ts). The
  // missing-marker retry would recover anyway; this avoids paying it.
  residentVectors.clear();
  residentVectorBytes = 0;
  binFunctionReady = null;
  resetBinaryVectorSent();
  // No live engine any more: the next evaluation boots a fresh R, so the
  // boot state goes back to pending (CC-m7).
  setEngineBootStatus({ state: "booting" });
  const installing = [...inflight.keys()];
  for (const ticket of inflight.values()) {
    ticket.cancel.current = true;
    ticket.releaseGate();
  }
  inflight.clear();
  states.clear();
  // The claims die with the engine: a fresh engine has empty
  // `.helix_install_claims` / `.helix_install_claim_tokens`, so tokens
  // recorded against the old engine could never match anything again —
  // and a retry must mint fresh ones, never reclaim a dead claim.
  claimTokens.clear();
  for (const name of installing) {
    states.set(name, {
      status: "failed",
      error: `The R engine was restarted while “${name}” was installing — try running the analysis again.`,
      kind: "install-failed",
    });
  }
}

/** Called when an evaluation stays stuck after the interrupt — the engine
 *  needs restarting, not another interrupt. The engine window registers a
 *  handler that drops the shell's waiting requests and reloads itself; tests
 *  and `npm run web` register none, and the next evaluation simply boots a
 *  fresh R (`resetR` above). */
let engineStuckHandler: (() => void) | null = null;
export function onEngineStuck(handler: (() => void) | null): void {
  engineStuckHandler = handler;
}

/** Every evaluation in flight in this window, each with its own abort. */
const liveEvals = new Set<{ controller: AbortController }>();

/** Cancel every evaluation in flight in this window. The app's one R serves
 *  every window, but a cancel only stops this window's own work (FL-F14):
 *  the shell drops only this window's waiting requests and the engine
 *  dequeues them; R is interrupted only if the evaluation now running is
 *  one of this window's — a queued check's cancel no longer kills another
 *  window's in-flight install. A cancelled run is not cached, so asking
 *  again retries it. */
export function cancelActiveEvals(): void {
  for (const { controller } of liveEvals) controller.abort();
}

function formatBudget(ms: number): string {
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds} second${seconds === 1 ? "" : "s"}`;
  const minutes = Math.round(seconds / 60);
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}

/**
 * Race an R evaluation against its watchdog budget and an abort signal. On
 * a timeout or a cancel, R is interrupted (`onTrigger` — `interruptR` for a
 * local engine, the remote cancel for the app's engine window) and the
 * evaluation gets `graceMs` to die; a calculation that outlives the grace
 * means the interrupt did not free R, so the engine is abandoned (`resetR`)
 * and the registered stuck-engine recovery runs. The caller's error is a
 * timeout/cancel error either way — never a raw R interrupt, and never a
 * hang. The underlying evaluation promise may stay pending forever (as with
 * `ensurePackages`' install race); it is abandoned with the engine.
 */
async function withEvalWatchdog<T>(
  task: Promise<T>,
  opts: { timeoutMs: number; graceMs: number; signal?: AbortSignal; onTrigger: () => void },
): Promise<T> {
  const entry = { controller: new AbortController() };
  liveEvals.add(entry);
  const onExternalAbort = () => entry.controller.abort();
  opts.signal?.addEventListener("abort", onExternalAbort, { once: true });

  let timer: ReturnType<typeof setTimeout> | undefined;
  let graceTimer: ReturnType<typeof setTimeout> | undefined;
  let triggered: "timeout" | "cancelled" | null = null;
  let taskSettled = false;
  let error: Error = new EvalTimeoutError("");
  const guarded = task.then(
    (value) => {
      taskSettled = true;
      return value;
    },
    (err) => {
      taskSettled = true;
      throw err instanceof Error ? err : new Error(String(err));
    },
  );

  const cleanup = () => {
    clearTimeout(timer);
    clearTimeout(graceTimer);
    opts.signal?.removeEventListener("abort", onExternalAbort);
    liveEvals.delete(entry);
  };

  try {
    return await new Promise<T>((resolve, reject) => {
      let done = false;
      const settle = (fn: () => void) => {
        if (done) return;
        done = true;
        fn();
      };
      guarded.then(
        (value) => settle(() => (triggered ? reject(error) : resolve(value))),
        (err) => settle(() => reject(triggered ? error : err)),
      );
      const trigger = (kind: "timeout" | "cancelled") => {
        if (triggered) return;
        triggered = kind;
        error =
          kind === "timeout"
            ? new EvalTimeoutError(
                `The calculation took longer than ${formatBudget(opts.timeoutMs)} and was stopped. Try running it again.`,
              )
            : new EvalCancelledError();
        opts.onTrigger();
        graceTimer = setTimeout(() => {
          if (!taskSettled) {
            // The interrupt did not free R: abandon this engine so the next
            // calculation boots a fresh one.
            resetR();
            engineStuckHandler?.();
            if (kind === "timeout") {
              error = new EvalTimeoutError(
                `The calculation took longer than ${formatBudget(opts.timeoutMs)} and was stopped — the R engine was restarted. Try running it again.`,
              );
            }
          }
          settle(() => reject(error));
        }, opts.graceMs);
      };
      timer = setTimeout(() => trigger("timeout"), opts.timeoutMs);
      entry.controller.signal.addEventListener("abort", () => trigger("cancelled"), { once: true });
    });
  } finally {
    cleanup();
  }
}

/**
 * The R string literal holding `code` as a single braced expression.
 * First-party code is built by joining fragments with `;`, and a
 * missing fragment leaves a double separator (`;;` — the RM-ANOVA head
 * is `${a};${gg or ""};${ec}`). At the top level of `parse(text=…)` a
 * `;;` is a parse error (`unexpected ';'`), while inside braces it is
 * an empty statement, exactly as the old `local({…})` form parsed it —
 * so the text is braced. The braces also close on their own line, so a
 * trailing `#` comment in the code cannot swallow the closing brace.
 */
function bracedCodeLiteral(code: string): string {
  return JSON.stringify(`{\n${code}\n}`);
}

/**
 * R source that evaluates `code` inside a fresh child environment of the
 * global environment — the replacement for the old `local()` template
 * interpolation. Two properties matter, and both are security properties
 * (Round 2 Issue 6, seq 470):
 *
 * 1. The code travels as DATA, not as code: it is embedded as a
 *    JSON-escaped string literal and parsed inside R (`parse(text=…)`).
 *    A `})` in the code can no longer close the surrounding expression
 *    and inject further R — the old form interpolated the code straight
 *    into the `local({…})` template, so plugin code could break out of
 *    the block entirely.
 * 2. The code runs in a FRESH environment (`new.env(parent=globalenv())`),
 *    so bindings it creates never land in the shared evaluation
 *    environment, while attached packages stay visible through the
 *    global environment's parent chain — the same name resolution
 *    `local()` gave, without sharing the environment itself.
 */
function freshEnvEvalExpression(code: string): string {
  return `eval(parse(text=${bracedCodeLiteral(code)}), envir=new.env(parent=globalenv()))`;
}

/**
 * R source that evaluates PLUGIN `code` inside its own fresh environment
 * with the shared global environment shadowed: `.GlobalEnv` inside the
 * plugin environment is bound to a throwaway empty environment (and the
 * binding is locked), so plugin code that assigns into `.GlobalEnv` —
 * the shared-engine escape — writes into the void instead of the
 * engine's global environment, and the binding itself cannot be
 * rebound. The plugin's own bindings still land in its private
 * environment, and attached packages stay visible through the parent
 * chain (Round 2 Issue 6, seq 470). The static gates (gates.ts) reject
 * `.GlobalEnv` / `globalenv()` / `parent.env()` in plugin code at
 * install time; this is the runtime backstop for code that reaches the
 * engine anyway.
 *
 * The backstop also shadows the escape routes inside the plugin
 * environment, so code that reaches the engine ungated still cannot
 * escape (Round 2 Issue 6 remainder):
 *
 * - `assign` is replaced by a wrapper that always assigns into the
 *   plugin environment and rejects `pos=` (which would write into the
 *   search path — pos 1 is the shared global environment) and any
 *   `envir=` that is not the plugin environment itself — except the
 *   decoy `.GlobalEnv` shadow, which is a throwaway: an assign into
 *   `.GlobalEnv` writes into the decoy and the run continues, which is
 *   the behaviour the r2-6 webr pin expects. Plain `assign("x", 1)`
 *   keeps working, landing in the plugin env.
 * - Every other escape-route name is bound to a function that throws:
 *   the global-environment reachers (`pos.to.env`, `as.environment`,
 *   `parent.env`, `parent.frame`, `sys.frame`, `unlockBinding`,
 *   `attach`), the superassignment operator `<<-` (verified in webR:
 *   binding `<<-` in the environment intercepts it), and the
 *   code/file/package escapes the gates deny (`eval`, `system`, `load`,
 *   `getFromNamespace`, `readRDS`, `.Internal`, …). The shadows only
 *   affect name lookup from plugin code — package functions resolve in
 *   their own namespaces, so first-party analyses are untouched.
 *   `globalenv` is deliberately NOT shadowed: the r2-6 webr pin probes
 *   the real global environment from inside plugin code
 *   (`exists(..., envir=globalenv())`) and expects it to work — writes
 *   into it are still blocked, because the assign wrapper above only
 *   allows the plugin environment and the decoy.
 *
 * Two routes are NOT shadowed here, deliberately: `->>` cannot be
 * intercepted — binding it in the environment does not stop the
 * evaluator (verified in webR: the superassignment still lands in
 * .GlobalEnv), so the static gate is its control (gates.ts rejects
 * `<<-`/`->>` outright). And `::` cannot be shadowed usefully — a
 * namespace-qualified call resolves straight into the namespace — so the
 * gates reject `pkg::assign()` outright, and the other `pkg::name`
 * spellings are already caught by the name patterns (`\b` matches after
 * `::`). A plain `pkg::assign("x", 1)` with no `pos=` is harmless in
 * practice (verified in webR: it lands in the plugin environment, the
 * current evaluation environment, not .GlobalEnv), and the `pos=` form
 * is caught by the gates twice over.
 *
 * 2.0.17 Issue 6 follow-ups (L6): both unshadowable routes ARE now
 * intercepted before eval — `evalPluginNamedVector` runs
 * `scanPluginRCodeRuntime` (gates.ts) on the plugin code first, which
 * flags superassignment and any denied name reached through `::`/`:::`.
 * A real R `::` wrapper was considered and rejected: it would sit on
 * every legitimate `pkg::fn` call in plugin code, `::` is a special
 * form whose arguments are unevaluated promises, and its `:::`
 * sibling and loading behaviour would need separate handling — the
 * pre-eval check achieves the same interception with zero R-semantics
 * risk, since only denied names after `::`/`:::` trip it.
 *
 * L5 follow-up: the resolver family (get/get0/mget/match.fun/do.call)
 * and rm() aimed at an explicit environment resolved straight past
 * these shadows into the shared global environment — writes, deletes,
 * and real denied functions, all reachable with paste-constructed
 * spellings no static pattern can see. They now get safe wrappers
 * beside `assign`'s (explicit envir must be the plugin env or the
 * decoy; a resolved deny-listed name stops), the JS bridge names
 * (eval_js/ffi_eval_js) and the missed connection/filesystem
 * primitives join the plain shadows, and the runtime scan flags the
 * envir=/pos= and environment<- spellings before eval (gates.ts).
 *
 * L5 fix-first (review of PR #55): the shadows/wrappers themselves
 * were removable — `rm(list="system")` deleted the shadow and the
 * next lookup resolved the real base function through the global
 * environment (lockBinding alone does NOT stop rm(): a locked
 * binding can still be removed, verified in webR). Every shadow and
 * wrapper binding is now locked AND the safe rm/remove refuse
 * protected names in the plugin environment. The unguarded siblings
 * join the wrappers: remove() (rm's alias), delayedAssign() and
 * makeActiveBinding() aimed at the global environment,
 * as.function(envir=...) minting a function whose lookup chain skips
 * the shadows, rm(inherits=TRUE) deleting through the parent chain,
 * and ls(envir=globalenv()) enumerating shared state. The wrappers
 * also resolve a missing envir in the CALLER's frame like base R
 * (get()/rm() of a function-local variable, do.call(quote=TRUE)
 * symbols, mget()'s ifnotfound, match.fun()'s descend/mode="function"
 * search), and an explicit envir is allowed when it is the plugin
 * environment, the decoy, or a descendant of the plugin environment
 * (a plugin function's frame, a plugin-created child environment) —
 * never an environment whose chain reaches the global environment
 * without passing the plugin environment first.
 */
function pluginEvalExpression(code: string): string {
  // Names the runtime denies inside the plugin environment. Mirrors the
  // gate denylist (gates.ts) minus the dynamic dispatchers the gates
  // allow with safe names (do.call/get/get0/mget/match.fun), minus
  // `assign`, which gets the safe wrapper below instead of a throw, and
  // minus `globalenv` (see the note below — the r2-6 webr pin probes it).
  // `->>` is absent on purpose: binding it does not intercept the
  // evaluator (verified in webR), so the static gate is its control.
  const denied = [
    "eval",
    "system",
    "shell",
    "system2",
    "pipe",
    "source",
    "library",
    "require",
    "download.file",
    "url",
    "socketConnection",
    "readLines",
    "read.csv",
    "read.table",
    "scan",
    "file",
    "list.files",
    "dir",
    "unlink",
    "file.create",
    "file.remove",
    "file.rename",
    "file.copy",
    "write.csv",
    "write.table",
    "writeLines",
    "saveRDS",
    "save",
    "install.packages",
    "install_github",
    "dyn.load",
    "library.dynam",
    "load",
    ".Call",
    ".External",
    ".C",
    // `globalenv` is deliberately NOT shadowed: the r2-6 webr pin probes
    // the real global env from inside plugin code (exists(...,
    // envir=globalenv())) and expects it to work — writes into it are
    // still blocked, because the assign wrapper below only allows the
    // plugin env and the decoy.
    "parent.env",
    "parent.frame",
    "sys.frame",
    "unlockBinding",
    "attach",
    "detach",
    "as.environment",
    "pos.to.env",
    "getFromNamespace",
    "getExportedValue",
    "evalq",
    "eval.parent",
    "readRDS",
    "readBin",
    "writeBin",
    "loadNamespace",
    "requireNamespace",
    ".Internal",
    ".Primitive",
    ".Fortran",
    ".External2",
    "<<-",
    // The binary-vector reader (binary-vectors.ts) lives in the global
    // environment so first-party placeholders resolve through the fresh
    // env's parent chain; plugin code must not read another analysis's
    // resident column data through it.
    ".__titer_bin__",
    // L5: connection/filesystem primitives the deny list missed
    // (`file.exists(` is not `file(`), function-environment
    // reassignment, and the webR JS bridge (`webr::eval_js` runs
    // arbitrary JavaScript in the worker — fetch/WebSocket included —
    // outside the manifest permission model). `get`/`get0`/`mget`/
    // `match.fun`/`do.call`/`rm`/`remove`/`delayedAssign`/
    // `makeActiveBinding`/`as.function`/`ls`/`objects` are NOT here:
    // they get safe wrappers below instead of a plain throw, like
    // `assign`.
    "openConnection",
    "gzfile",
    "bzfile",
    "xzfile",
    "fifo",
    "file.exists",
    "file.info",
    "file.access",
    "dir.exists",
    "list.dirs",
    "Sys.glob",
    "getwd",
    "setwd",
    "sink",
    "sys.source",
    "eval_js",
    "ffi_eval_js",
    "environment<-",
    // L5 fix-first: parent.env<- is environment<-'s twin (reparenting
    // an environment out from under the shadows), and
    // lockBinding()/lockEnvironment() aimed at the shared global
    // environment would freeze first-party state — the unlockBinding
    // shadow's siblings, denied outright (plugin code has no
    // legitimate need to lock bindings).
    "parent.env<-",
    "lockBinding",
    "lockEnvironment",
  ];
  // Names bound to safe wrappers in the plugin environment (below).
  // Together with the denied shadows and the `.GlobalEnv` decoy these
  // are the protected bindings: locked after installation, and the
  // safe rm/remove refuse to delete them from the plugin environment
  // (a locked binding can still be rm()'d — verified in webR — so
  // the lock alone would leave `rm(list="system")` deleting the
  // shadow and the next lookup resolving real base::system).
  const wrapperNames = [
    "assign",
    "get",
    "get0",
    "mget",
    "match.fun",
    "do.call",
    "rm",
    "remove",
    "delayedAssign",
    "makeActiveBinding",
    "as.function",
    "ls",
    "objects",
  ];
  // R vector literal, not JSON: R has no `[...]` literal (that was a
  // parse error — the whole plugin eval failed before any shadow ran).
  const deniedLiteral = `c(${denied.map((n) => JSON.stringify(n)).join(", ")})`;
  const protectedLiteral = `c(${[...denied, ...wrapperNames, ".GlobalEnv"].map((n) => JSON.stringify(n)).join(", ")})`;
  return (
    `local({` +
    ` .__titer_plugin_env__ <- new.env(parent=globalenv());` +
    ` .__titer_decoy_env__ <- new.env(parent=emptyenv());` +
    ` assign(".GlobalEnv", .__titer_decoy_env__, envir=.__titer_plugin_env__);` +
    ` lockBinding(".GlobalEnv", .__titer_plugin_env__);` +
    // Escape-route shadows (Round 2 Issue 6 remainder). The deny factory
    // and the assign wrapper close over the local block, so they can name
    // the plugin environment; the shadows themselves live in the plugin
    // environment, so only plugin code's lookups see them.
    ` .__titer_deny_fn__ <- function(nm) { force(nm); function(...) stop(paste0(nm, " is not available to plugin code")) };` +
    // L5 fix-first environment rule, shared by every wrapper below: an
    // environment is plugin-owned when it is the decoy, the plugin
    // environment, or a descendant of it (a plugin function's frame —
    // its parent chain passes the plugin environment — or a
    // plugin-created child environment). The shared global
    // environment, package/namespace environments, and any
    // environment reparented onto them reach emptyenv() without ever
    // passing the plugin environment, so they are refused. A missing
    // envir resolves in the caller's frame, exactly like base R, so
    // get()/rm()/mget() of function-local variables keep working.
    ` .__titer_env_ok__ <- function(e) {` +
    ` if (!is.environment(e)) return(FALSE);` +
    ` if (identical(e, .__titer_decoy_env__)) return(TRUE);` +
    ` cur <- e;` +
    ` while (!identical(cur, emptyenv())) { if (identical(cur, .__titer_plugin_env__)) return(TRUE); cur <- parent.env(cur) };` +
    ` FALSE` +
    ` };` +
    ` .__titer_check_env__ <- function(e, what) {` +
    ` if (!.__titer_env_ok__(e)) stop(paste0(what, " outside the plugin environment is not available to plugin code"));` +
    ` e` +
    ` };` +
    ` .__titer_check_protected__ <- function(nms, e) {` +
    ` if (identical(e, .__titer_plugin_env__) && any(nms %in% ${protectedLiteral})) stop(paste0(nms[which(nms %in% ${protectedLiteral})[1]], " is not available to plugin code"))` +
    ` };` +
    ` .__titer_safe_assign__ <- function(x, value, pos, envir, inherits=FALSE, immediate=TRUE) {` +
    ` if (!missing(pos)) stop("assign(..., pos=...) is not available to plugin code");` +
    ` if (isTRUE(inherits)) stop("assign(..., inherits=TRUE) is not available to plugin code");` +
    ` if (missing(envir)) envir <- parent.frame();` +
    ` .__titer_check_env__(envir, "assign(..., envir=...)");` +
    ` .__titer_check_protected__(x, envir);` +
    ` base::assign(x, value, envir=envir, inherits=FALSE, immediate=immediate)` +
    ` };` +
    // L5 safe resolvers, the assign wrapper's siblings: get/get0/mget/
    // match.fun/do.call/rm aimed at an explicit environment resolve
    // straight past the plugin-env shadows into the shared global
    // environment (get("assign", envir=globalenv()) writes it; rm(...,
    // envir=...) deletes from it), and a paste-constructed name
    // (get(paste0("sys","tem"), envir=ge)) hides the spelling from
    // every static pattern. The wrappers see the EVALUATED arguments:
    // an explicit envir must be plugin-owned (above), a resolved name
    // on the deny list stops, and a missing envir is the caller's
    // frame — so plain get("g0")/do.call("mean", ...) and their
    // function-local forms keep working.
    ` .__titer_safe_get__ <- function(x, envir, mode = "any", inherits = TRUE) {` +
    ` if (missing(envir)) envir <- parent.frame();` +
    ` .__titer_check_env__(envir, "get(..., envir=...)");` +
    ` if (is.character(x) && length(x) == 1 && x %in% ${deniedLiteral}) stop(paste0(x, " is not available to plugin code"));` +
    ` base::get(x, envir = envir, mode = mode, inherits = inherits)` +
    ` };` +
    ` .__titer_safe_get0__ <- function(x, envir, mode = "any", inherits = TRUE, ifnotfound = NULL) {` +
    ` if (missing(envir)) envir <- parent.frame();` +
    ` .__titer_check_env__(envir, "get0(..., envir=...)");` +
    ` if (is.character(x) && length(x) == 1 && x %in% ${deniedLiteral}) stop(paste0(x, " is not available to plugin code"));` +
    ` base::get0(x, envir = envir, mode = mode, inherits = inherits, ifnotfound = ifnotfound)` +
    ` };` +
    ` .__titer_safe_mget__ <- function(x, envir, mode = "any", ifnotfound, inherits = FALSE) {` +
    ` if (missing(envir)) envir <- parent.frame();` +
    ` .__titer_check_env__(envir, "mget(..., envir=...)");` +
    ` if (any(x %in% ${deniedLiteral})) stop(paste0(x[which(x %in% ${deniedLiteral})[1]], " is not available to plugin code"));` +
    ` if (missing(ifnotfound)) base::mget(x, envir = envir, mode = mode, inherits = inherits) else base::mget(x, envir = envir, mode = mode, inherits = inherits, ifnotfound = ifnotfound)` +
    ` };` +
    // match.fun keeps base semantics: descend=TRUE searches the
    // calling frames (plugin-owned frames only — first-party frames
    // above the plugin eval are skipped) for a FUNCTION of that name,
    // so a function-local helper is found and a non-function variable
    // shadowing a base function is skipped (mode="function").
    // descend=FALSE instead resolves in the caller's caller (mode="any",
    // plugin-owned frames only) and errors on a non-function there, as
    // base R does. The
    // envir= form is not base R; it is guarded like the other
    // resolvers so the spelling the gates flag cannot resolve past
    // the shadows either.
    ` .__titer_safe_match_fun__ <- function(FUN, descend = TRUE, envir) {` +
    ` if (is.function(FUN)) return(FUN);` +
    ` if (!is.character(FUN) || length(FUN) != 1) stop("'FUN' must be a function or a string");` +
    ` if (FUN %in% ${deniedLiteral}) stop(paste0(FUN, " is not available to plugin code"));` +
    ` if (!missing(envir)) { .__titer_check_env__(envir, "match.fun(..., envir=...)"); return(base::get(FUN, envir = envir, mode = "function", inherits = TRUE)) };` +
    ` if (!isTRUE(descend)) { cc <- tryCatch(parent.frame(2), error=function(e) NULL); if (!is.null(cc) && .__titer_env_ok__(cc) && exists(FUN, envir = cc, mode = "any", inherits = FALSE)) { v <- base::get(FUN, envir = cc, mode = "any", inherits = FALSE); if (!is.function(v)) stop(paste0("'", FUN, "' is not a function")); return(v) } };` +
    ` if (isTRUE(descend)) { for (frame in rev(sys.frames())) { if (.__titer_env_ok__(frame) && exists(FUN, envir = frame, mode = "function", inherits = FALSE)) return(base::get(FUN, envir = frame, mode = "function", inherits = FALSE)) } };` +
    ` base::get(FUN, envir = parent.frame(), mode = "function", inherits = TRUE)` +
    ` };` +
    ` .__titer_safe_do_call__ <- function(what, args = list(), quote = FALSE, envir) {` +
    ` if (missing(envir)) envir <- parent.frame();` +
    ` .__titer_check_env__(envir, "do.call(..., envir=...)");` +
    ` if (is.character(what) && length(what) == 1 && what %in% ${deniedLiteral}) stop(paste0(what, " is not available to plugin code"));` +
    ` base::do.call(what, args, quote = quote, envir = envir)` +
    ` };` +
    // rm/remove: pos= and inherits=TRUE reach the shared global
    // environment through the search path / parent chain, an explicit
    // envir must be plugin-owned, and protected names (the shadows
    // and wrappers themselves) cannot be deleted from the plugin
    // environment — deleting one would let the next lookup resolve
    // the real base function. A same-named function-local variable
    // can still be removed from its own frame.
    ` .__titer_safe_rm__ <- function(..., list, pos, envir, inherits = FALSE) {` +
    ` if (!missing(pos)) stop("rm(..., pos=...) is not available to plugin code");` +
    ` if (isTRUE(inherits)) stop("rm(..., inherits=TRUE) is not available to plugin code");` +
    ` if (missing(envir)) envir <- parent.frame();` +
    ` .__titer_check_env__(envir, "rm(..., envir=...)");` +
    ` dots <- match.call(expand.dots = FALSE)$...;` +
    ` targets <- character(0);` +
    ` for (d in dots) targets <- c(targets, if (is.symbol(d)) as.character(d) else if (is.character(d)) d else stop("rm() arguments must be names"));` +
    ` if (!missing(list)) targets <- c(targets, list);` +
    ` .__titer_check_protected__(targets, envir);` +
    ` if (length(targets) > 0) base::rm(list = targets, envir = envir, inherits = FALSE);` +
    ` invisible(NULL)` +
    ` };` +
    // delayedAssign/makeActiveBinding write a binding into an
    // explicit environment — aimed at the global environment they
    // plant first-party state (and a promise evaluated there resolves
    // denied names past the shadows). Both environments must be
    // plugin-owned; the call is rewritten onto base::delayedAssign
    // so `value` stays an unevaluated promise.
    ` .__titer_safe_delayed_assign__ <- function(x, value, eval.env, assign.env) {` +
    ` if (missing(eval.env)) eval.env <- parent.frame();` +
    ` if (missing(assign.env)) assign.env <- parent.frame();` +
    ` .__titer_check_env__(eval.env, "delayedAssign(..., eval.env=...)");` +
    ` .__titer_check_env__(assign.env, "delayedAssign(..., assign.env=...)");` +
    ` x <- force(x);` +
    ` .__titer_check_protected__(x, assign.env);` +
    ` mc <- match.call(); mc[[1]] <- quote(base::delayedAssign); mc$x <- x; mc$eval.env <- eval.env; mc$assign.env <- assign.env; eval(mc, envir = parent.frame())` +
    ` };` +
    ` .__titer_safe_make_active_binding__ <- function(sym, fun, env) {` +
    ` if (missing(env)) env <- parent.frame();` +
    ` .__titer_check_env__(env, "makeActiveBinding(..., env=...)");` +
    ` .__titer_check_protected__(sym, env);` +
    ` base::makeActiveBinding(sym, fun, env)` +
    ` };` +
    // as.function(x, envir=globalenv()) mints a function whose lookup
    // chain skips every shadow; the environment must be plugin-owned
    // (a missing envir is the caller's frame, like base).
    ` .__titer_safe_as_function__ <- function(x, envir) {` +
    ` if (missing(envir)) envir <- parent.frame();` +
    ` .__titer_check_env__(envir, "as.function(..., envir=...)");` +
    ` base::as.function(x, envir = envir)` +
    ` };` +
    // ls/objects(envir=globalenv()) enumerates shared first-party
    // state; pos=/a character name enumerates the search path. The
    // environment must be plugin-owned (missing = caller's frame).
    ` .__titer_safe_ls__ <- function(name, pos, envir, all.names = FALSE, pattern, sorted = TRUE) {` +
    ` if (!missing(pos)) stop("ls(..., pos=...) is not available to plugin code");` +
    ` if (!missing(name)) { if (is.environment(name)) { if (missing(envir)) envir <- name else stop("ls() takes one environment, not two") } else stop("ls(name=...) outside the plugin environment is not available to plugin code") };` +
    ` if (missing(envir)) envir <- parent.frame();` +
    ` .__titer_check_env__(envir, "ls(..., envir=...)");` +
    ` if (missing(pattern)) base::ls(envir = envir, all.names = all.names, sorted = sorted) else base::ls(envir = envir, all.names = all.names, pattern = pattern, sorted = sorted)` +
    ` };` +
    ` for (.__titer_nm__ in ${deniedLiteral}) assign(.__titer_nm__, .__titer_deny_fn__(.__titer_nm__), envir=.__titer_plugin_env__);` +
    ` assign("assign", .__titer_safe_assign__, envir=.__titer_plugin_env__);` +
    ` assign("get", .__titer_safe_get__, envir=.__titer_plugin_env__);` +
    ` assign("get0", .__titer_safe_get0__, envir=.__titer_plugin_env__);` +
    ` assign("mget", .__titer_safe_mget__, envir=.__titer_plugin_env__);` +
    ` assign("match.fun", .__titer_safe_match_fun__, envir=.__titer_plugin_env__);` +
    ` assign("do.call", .__titer_safe_do_call__, envir=.__titer_plugin_env__);` +
    ` assign("rm", .__titer_safe_rm__, envir=.__titer_plugin_env__);` +
    ` assign("remove", .__titer_safe_rm__, envir=.__titer_plugin_env__);` +
    ` assign("delayedAssign", .__titer_safe_delayed_assign__, envir=.__titer_plugin_env__);` +
    ` assign("makeActiveBinding", .__titer_safe_make_active_binding__, envir=.__titer_plugin_env__);` +
    ` assign("as.function", .__titer_safe_as_function__, envir=.__titer_plugin_env__);` +
    ` assign("ls", .__titer_safe_ls__, envir=.__titer_plugin_env__);` +
    ` assign("objects", .__titer_safe_ls__, envir=.__titer_plugin_env__);` +
    // Lock every shadow/wrapper binding so plugin code cannot
    // overwrite one by assignment, assign(), delayedAssign(), or
    // makeActiveBinding(). (rm() can still remove a locked binding —
    // the safe rm/remove above refuse protected names for that.)
    ` for (.__titer_nm__ in ${protectedLiteral}) lockBinding(.__titer_nm__, .__titer_plugin_env__);` +
    ` eval(parse(text=${bracedCodeLiteral(code)}), envir=.__titer_plugin_env__)` +
    ` })`
  );
}

// ── Binary vectors (binary-vectors.ts) ──────────────────────────────────
// Large numeric vectors are spelled `.__titer_bin__("<hash>",n)` in
// analysis code instead of an inline `c(…)` literal R would have to
// parse. The reader below lives in the engine's global environment so
// placeholders resolve through each fresh eval env's parent chain; the
// bytes live as resident files in the webR filesystem, written by
// `materializeBinaryVectors` from payloads that travel with the eval.
// Plugin code can never call the reader (shadowed in
// `pluginEvalExpression`, gated in gates.ts), so one analysis's column
// data is not readable by another's plugin.

const BIN_DIR = "/tmp/titer-bin";
/** Resident caps: past these, oldest vectors are evicted (their next
 *  use re-sends the payload via the missing-marker retry). A single
 *  eval's batch is pinned against eviction and may exceed the caps
 *  transiently (sweep 121 L2). */
const RESIDENT_CAP_COUNT = 64;
const RESIDENT_CAP_BYTES = 256 * 1024 * 1024;

/** Define `.__titer_bin__` in the engine's global environment (once
 *  per engine incarnation) and make sure its directory exists. The
 *  reader validates the hash shape (no path traversal), reports a
 *  missing resident copy and a size mismatch as transfer markers, and
 *  otherwise returns exactly the doubles that were written. */
function ensureBinFunction(webR: WebR): Promise<void> {
  binFunctionReady ??= (async () => {
    await webR.FS.mkdir(BIN_DIR).catch(() => {});
    await webR.evalRVoid(
      `assign(".__titer_bin__", function(h, n) {` +
        ` if (!grepl("^[0-9a-f]{16}$", h)) stop("${BIN_FAILED_MARKER}bad-hash");` +
        ` p <- paste0("${BIN_DIR}/", h, ".f64");` +
        ` size <- file.info(p)$size;` +
        ` if (is.na(size)) stop(paste0("__titer_bin_missing__:", h));` +
        ` if (size != n * 8) stop(paste0("${BIN_FAILED_MARKER}", h));` +
        ` x <- readBin(p, "double", n = n, endian = "little");` +
        ` if (length(x) != n) stop(paste0("${BIN_FAILED_MARKER}", h));` +
        ` x }, envir = globalenv())`,
    );
  })().catch((err: unknown) => {
    binFunctionReady = null;
    throw err;
  });
  return binFunctionReady;
}

/**
 * Write received binary payloads resident in this window's engine,
 * verifying each one first (strict base64, exact length, content hash
 * — `verifyBinaryPayload`). A payload for an already-resident hash is
 * compared byte-for-byte with the resident file and never overwrites
 * different content: that is the cross-window hash-collision guard,
 * and it fails as a transfer marker so the sender falls back to the
 * inline literal instead of reading (or clobbering) another column.
 * `trustResident` is for the local path, where the payload was built
 * from this same process's registry and resident presence is already
 * proof of identical content. Any failure throws a
 * `__titer_bin_failed__` marker; nothing partial is left resident
 * under a hash it does not match.
 */
async function materializeBinaryVectors(vectors: BinVectorPayload[]): Promise<void> {
  // Verify every payload before writing any of them resident.
  const entries = vectors.map((payload) => ({
    hash: payload.hash,
    bytes: verifyBinaryPayload(payload),
  }));
  await materializeBinaryEntries(entries, false);
}

async function materializeBinaryEntries(
  entries: { hash: string; bytes: Uint8Array }[],
  trustResident: boolean,
  protect: Iterable<string> = [],
): Promise<void> {
  // Sweep 121 L2: every vector this batch carries — plus any the caller
  // knows the pending eval references — is pinned against eviction
  // while the batch materialises. Protecting only the vector just
  // written let one eval referencing more vectors than the resident
  // caps (65+ distinct, or >256 MB) evict its own earlier vectors
  // before it ran: missing marker, forced re-send evicting the next,
  // inline fallback, repeated on every run. A batch may exceed the
  // caps transiently; the next materialise trims back to them.
  const pinned = new Set([...protect, ...entries.map((e) => e.hash)]);
  const webR = await startR();
  try {
    await ensureBinFunction(webR);
  } catch {
    throw new Error(`${BIN_FAILED_MARKER}reader`);
  }
  for (const payload of entries) {
    const bytes = payload.bytes;
    const path = `${BIN_DIR}/${payload.hash}.f64`;
    if (residentVectors.has(payload.hash)) {
      if (trustResident) continue;
      const existing = await webR.FS.readFile(path).catch(() => null);
      if (existing && existing.length === bytes.length && existing.every((b, i) => b === bytes[i])) {
        // Same content already resident: refresh eviction recency.
        const size = residentVectors.get(payload.hash)!;
        residentVectors.delete(payload.hash);
        residentVectors.set(payload.hash, size);
        continue;
      }
      if (existing) throw new Error(`${BIN_FAILED_MARKER}${payload.hash}`);
      // Resident bookkeeping outlived the file (evicted underneath
      // us): fall through and write it again.
      residentVectorBytes -= residentVectors.get(payload.hash) ?? 0;
      residentVectors.delete(payload.hash);
    }
    try {
      await webR.FS.writeFile(path, bytes);
    } catch {
      throw new Error(`${BIN_FAILED_MARKER}${payload.hash}`);
    }
    residentVectors.set(payload.hash, bytes.length);
    residentVectorBytes += bytes.length;
    // Evict oldest past the caps, never a vector pinned for this batch.
    for (const [hash, size] of residentVectors) {
      if (residentVectors.size <= RESIDENT_CAP_COUNT && residentVectorBytes <= RESIDENT_CAP_BYTES) break;
      if (pinned.has(hash)) continue;
      residentVectors.delete(hash);
      residentVectorBytes -= size;
      void webR.FS.unlink(`${BIN_DIR}/${hash}.f64`).catch(() => {});
    }
  }
}

/**
 * Run a local eval whose code may reference binary vectors: materialise
 * the payloads this engine has not been sent, run, and on a transfer
 * marker re-send everything once, then fall back to the inline
 * literal. Non-marker errors (including watchdog timeout/cancel)
 * propagate untouched — the analysis is never silently re-run.
 */
async function withLocalBinary<T>(code: string, run: (code: string) => Promise<T>): Promise<T> {
  if (!code.includes(".__titer_bin__")) return run(code);
  // Every vector the eval references is pinned while its batch
  // materialises, including ones already resident (sweep 121 L2).
  const referenced = binaryPlaceholders(code).map((p) => p.hash);
  const inlineFallback = async (err: unknown): Promise<T> => {
    const inline = expandBinaryInline(code);
    if (inline === null) throw err;
    return run(inline);
  };
  try {
    await materializeBinaryEntries(binaryBytesFor(code, false), true, referenced);
  } catch (err) {
    if (!isBinTransferError(err)) throw err;
    poisonBinaryVectorForError(err);
    return inlineFallback(err);
  }
  try {
    return await run(code);
  } catch (err) {
    if (!isBinTransferError(err)) throw err;
    poisonBinaryVectorForError(err);
    try {
      await materializeBinaryEntries(binaryBytesFor(code, true), true, referenced);
      return await run(code);
    } catch (err2) {
      if (!isBinTransferError(err2)) throw err2;
      poisonBinaryVectorForError(err2);
      return inlineFallback(err2);
    }
  }
}

/**
 * Run a remote eval (project window → engine window) whose code may
 * reference binary vectors: carry the payloads the engine has not
 * been sent, and on a transfer marker re-send everything once, then
 * fall back to the inline literal. `wrap` spells the (possibly
 * expanded) code for the engine; non-marker errors propagate.
 */
async function remoteWithBinary(
  code: string,
  opts: { timeoutMs: number; graceMs: number; signal?: AbortSignal },
  wrap: (code: string) => string,
): Promise<RVector> {
  const run = (wrapped: string, vectors?: BinVectorPayload[]) =>
    withEvalWatchdog(remote!(wrapped, vectors), {
      ...opts,
      onTrigger: () => {
        void remoteCancel?.();
      },
    });
  if (!code.includes(".__titer_bin__")) return run(wrap(code));
  try {
    return await run(wrap(code), binaryPayloadsFor(code, false));
  } catch (err) {
    if (!isBinTransferError(err)) throw err;
    // Sweep 121 L3: a failed marker naming a hash poisons it in this
    // window, so a cross-window collision can never turn into silently
    // reading the other window's bytes after an eviction.
    poisonBinaryVectorForError(err);
    try {
      return await run(wrap(code), binaryPayloadsFor(code, true));
    } catch (err2) {
      if (!isBinTransferError(err2)) throw err2;
      poisonBinaryVectorForError(err2);
      const inline = expandBinaryInline(code);
      if (inline === null) throw err2;
      return run(wrap(inline));
    }
  }
}

/**
 * Evaluate R code that returns an unnamed numeric vector, marshalled to a JS
 * array in order. The vector twin of `evalNamedVector` — what lets an
 * analysis return per-point results (fitted values, a dense curve).
 * Non-finite entries come back as NaN, so positions (and lengths) are
 * preserved. In a project window the code runs in the engine window, which
 * only serves named vectors: the entries are named v1..vn in R and read
 * back in that order.
 */
export async function evalNumericVector(code: string, opts?: EvalOptions): Promise<number[]> {
  const timeoutMs = opts?.timeoutMs ?? EVAL_TIMEOUT_MS;
  const graceMs = opts?.graceMs ?? INTERRUPT_GRACE_MS;
  if (remote) {
    const named = await remoteWithBinary(code, { timeoutMs, graceMs, signal: opts?.signal }, (c) =>
      // R evaluation is the feature here: app-generated analysis code runs
      // in the webR WASM sandbox in a fresh env, passed as data through
      // bracedCodeLiteral's JSON string literal (see freshEnvEvalExpression).
      // codeql[js/bad-code-sanitization]
      `v<-eval(parse(text=${bracedCodeLiteral(c)}), envir=new.env(parent=globalenv()));names(v)<-paste0("v",seq_along(v));v`,
    );
    return Object.keys(named)
      .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))
      .map((k) => named[k] ?? NaN);
  }
  const webR = await startR();
  const shelter = await new webR.Shelter();
  try {
    const values = await withLocalBinary(code, (c) =>
      withEvalWatchdog(
        (async () => {
          const result = await shelter.evalR(freshEnvEvalExpression(c)).catch((err: unknown) => {
            // R says "Error in `call`: reason". The call is our generated code: keep the reason.
            throw new Error(String(err instanceof Error ? err.message : err).replace(/^Error in `[^`]*`\s*:\s*/, ""));
          });
          const { values } = (await result.toJs()) as { values: number[] };
          return values;
        })(),
        { timeoutMs, graceMs, signal: opts?.signal, onTrigger: interruptR },
      ),
    );
    return values.map((v) => (Number.isFinite(v) ? v : NaN));
  } finally {
    // Best effort, never awaited and never allowed to throw (L7): the
    // engine may have been closed by resetR() while this eval was in
    // flight, and purge() then rejects on the closed channel — the R
    // objects die with the engine, so there is nothing left to free.
    // An unhandled rejection here used to crash the process outright
    // (the post-fix full suite died in a normality check this way).
    try {
      shelter.purge().catch(() => {});
    } catch {
      // purge() itself threw (channel already closed) — nothing to free.
    }
  }
}

/**
 * Evaluate R code that returns a named numeric vector, marshalled to a plain
 * `{ name: value }` map. The single primitive every analysis builds on. The
 * code runs in a fresh environment (see `freshEnvEvalExpression`), so
 * analyses can never read each other's variables — or each other's
 * bindings in the shared engine.
 */
export async function evalNamedVector(code: string, opts?: EvalOptions): Promise<RVector> {
  return evalNamedVectorIn(code, opts, false);
}

/**
 * Evaluate PLUGIN R code that returns a named numeric vector — the only
 * path plugin compute code may take into the shared engine (registry.ts).
 * Plugin code runs in its own environment with `.GlobalEnv` shadowed
 * (see `pluginEvalExpression`): it can neither read nor write the
 * engine's global environment, and it cannot break out of the evaluation
 * by closing a brace — the code travels as a string literal, never
 * interpolated as R source (Round 2 Issue 6, seq 470).
 */
export async function evalPluginNamedVector(code: string, opts?: EvalOptions): Promise<RVector> {
  return evalNamedVectorIn(code, opts, true);
}

/**
 * The engine window's entry point (`serveR` in native.ts): evaluate code
 * a project window sent, first writing any binary vector payloads it
 * carried resident in this engine. A payload that fails verification
 * throws a transfer marker before anything runs, so the sender can
 * fall back to the inline literal; a placeholder whose resident copy
 * is missing fails the same way from inside R. The code arrives
 * already wrapped by the sender's `evalNamedVector` and is evaluated
 * as-is (wrapped once more by the local path, as before).
 */
export async function evalNamedVectorWithVectors(
  code: string,
  vectors?: BinVectorPayload[],
  signal?: AbortSignal,
): Promise<RVector> {
  if (vectors?.length) await materializeBinaryVectors(vectors);
  else if (code.includes(".__titer_bin__")) await materializeBinaryEntries([], false);
  return evalNamedVectorIn(code, undefined, false, true, signal);
}

async function evalNamedVectorIn(
  code: string,
  opts: EvalOptions | undefined,
  plugin: boolean,
  materialized = false,
  queueSignal?: AbortSignal,
): Promise<RVector> {
  if (plugin) {
    // Runtime interception for the routes the plugin-environment shadows
    // cannot cover (2.0.17 Issue 6 follow-ups, L6): superassignment
    // (`->>` cannot be shadow-bound) and any denied name reached through
    // `::`/`:::` (which resolves straight into the namespace). This runs
    // before the code is wrapped or evaluated, so a `pkg::<denied>` or
    // `->>` that reaches the engine ungated is rejected here instead of
    // executing. It is deliberately narrow — direct calls are left to
    // the runtime shadows below — and it only ever sees plugin code:
    // first-party analyses use `pkg::fn` legitimately everywhere.
    const unshadowable = scanPluginRCodeRuntime(code);
    if (unshadowable.length > 0) throw new Error(unshadowable[0]!.message);
  }
  const timeoutMs = opts?.timeoutMs ?? EVAL_TIMEOUT_MS;
  const graceMs = opts?.graceMs ?? INTERRUPT_GRACE_MS;
  if (remote && !materialized) {
    // Plugin code never carries binary placeholders (its groups are
    // declared inline by the registry, sweep 121 M1): it takes the
    // plain remote path, and the reader is shadowed inside its
    // environment.
    if (plugin) {
      return withEvalWatchdog(remote(pluginEvalExpression(code)), {
        timeoutMs,
        graceMs,
        signal: opts?.signal,
        onTrigger: () => {
          void remoteCancel?.();
        },
      });
    }
    return remoteWithBinary(code, { timeoutMs, graceMs, signal: opts?.signal }, freshEnvEvalExpression);
  }
  const webR = await startR();
  // Cancelled while the boot was in flight (the engine queue recorded it on
  // this request's signal): no watchdog entry existed yet for the interrupt
  // path to abort, so skip the evaluation entirely instead of running a
  // calculation whose caller already gave up — and blocking the queue
  // behind it until it finishes or times out.
  if (queueSignal?.aborted) throw new EvalCancelledError();
  const shelter = await new webR.Shelter();
  try {
    const evaluate = (c: string) =>
      withEvalWatchdog(
        (async () => {
          const wrapped = plugin ? pluginEvalExpression(c) : freshEnvEvalExpression(c);
          const result = await shelter.evalR(wrapped).catch((err: unknown) => {
            // R says "Error in `call`: reason". The call is our generated code: keep the reason.
            throw new Error(String(err instanceof Error ? err.message : err).replace(/^Error in `[^`]*`\s*:\s*/, ""));
          });
          return (await result.toJs()) as { names: string[] | null; values: number[] };
        })(),
        { timeoutMs, graceMs, signal: queueSignal ?? opts?.signal, onTrigger: interruptR },
      );
    // `materialized` code came from a project window with its payloads
    // already written resident; its placeholders are inside the wrapped
    // string literal and resolve in R, so no local handling applies.
    const { names, values } =
      plugin || materialized ? await evaluate(code) : await withLocalBinary(code, evaluate);
    const out: RVector = {};
    (names ?? []).forEach((name, i) => {
      out[name] = Number.isFinite(values[i]) ? values[i] : null;
    });
    return out;
  } finally {
    // Best effort, never awaited and never allowed to throw (L7): the
    // engine may have been closed by resetR() while this eval was in
    // flight, and purge() then rejects on the closed channel — the R
    // objects die with the engine, so there is nothing left to free.
    // An unhandled rejection here used to crash the process outright
    // (the post-fix full suite died in a normality check this way).
    try {
      shelter.purge().catch(() => {});
    } catch {
      // purge() itself threw (channel already closed) — nothing to free.
    }
  }
}

// ── R package provisioning (plan 00) ────────────────────────────────────

/** The webR release this repo is built against (package.json pins it exactly). */
export const WEBR_VERSION = "0.6.0";
/** The R release webR 0.6.0 ships (verified: `R.version.string`). */
export const R_VERSION = "4.6.0";
/** The repo layout's major.minor dir (repo.r-wasm.org uses 4.6, not 4.6.0). */
export const R_MAJOR_MINOR = "4.6";
/** The CDN repo root webR installs from when no bundled repo is configured. */
export const CDN_REPO_URL = "https://repo.r-wasm.org";
/** The bundled repo, served from the app bundle (vite copies webr-repo/). */
export const BUNDLED_REPO_URL = "/webr-repo";

/** One pinned package: CRAN version (as in PACKAGES), CRAN license, and
 *  which plans need it. Versions are pinned, never "latest": a parity result
 *  proven against survival 3.8-12 is not proven against 3.8-13. */
export interface PackageEntry {
  name: string;
  /** CRAN form, e.g. "3.8-12" (R reports it dotted: "3.8.12"). */
  version: string;
  license: string;
  /** Dependent plan numbers, e.g. ["10", "27"]. */
  plans: string[];
  /** What the dependent analyses use it for. */
  uses: string;
}

export const PACKAGE_REGISTRY: PackageEntry[] = [
  { name: "survival", version: "3.8-12", license: "LGPL (>= 2)", plans: ["10", "27"], uses: "Cox regression (coxph), log-rank (survdiff), Kaplan-Meier (survfit)" },
  { name: "pROC", version: "1.19.1", license: "GPL (>= 3)", plans: ["05"], uses: "ROC curves (roc, auc, ci.auc, coords)" },
  { name: "lme4", version: "2.0-6", license: "GPL (>= 2)", plans: ["14", "20"], uses: "Mixed-effects models (lmer); nested-test v2" },
  { name: "lmerTest", version: "3.2-1", license: "GPL (>= 2)", plans: ["20"], uses: "Satterthwaite p-values for lmer fits (lmer wrapper)" },
  { name: "pbkrtest", version: "0.5.5", license: "GPL (>= 2)", plans: ["20"], uses: "Kenward-Roger denominator DF for lmer fits (vcovAdj, get_Lb_ddf)" },
  { name: "multcomp", version: "1.4-32", license: "GPL-2", plans: ["25"], uses: "Dunnett multiple comparisons (glht)" },
  { name: "mvtnorm", version: "1.2-4", license: "GPL-2", plans: ["25"], uses: "Multivariate t/normal probabilities under multcomp::glht" },
  { name: "nortest", version: "1.0-4", license: "GPL (>= 2)", plans: ["23"], uses: "Anderson–Darling (ad.test); NOT D'Agostino–Pearson — nortest::pearson.test is a binned chi-square goodness-of-fit test, not the omnibus K2 (plan 23 implements K2 in TypeScript)" },
  { name: "outliers", version: "0.15", license: "GPL (>= 2)", plans: ["24"], uses: "Grubbs' outlier test (grubbs.test)" },
  { name: "deming", version: "1.4-1", license: "LGPL (>= 2)", plans: ["13"], uses: "Deming regression (deming); cross-check for the closed-form path" },
  { name: "MethComp", version: "1.30.2", license: "GPL (>= 2)", plans: ["13"], uses: "Deming regression alternative (Deming)" },
  { name: "nlme", version: "3.1-171", license: "GPL (>= 2)", plans: ["14", "20"], uses: "Mixed-effects alternative (lme); Deming via MethComp's dependency" },
];

const registryByName = new Map(PACKAGE_REGISTRY.map((p) => [p.name, p]));

/** A package's install state in this engine's lifetime. Installs are NOT
 *  persisted: webR mounts packages into the in-memory filesystem, so an app
 *  restart re-installs lazily, per analysis — never all at startup. */
export type PackageStatus = "not-loaded" | "loading" | "ready" | "failed";

export type PackageErrorKind =
  | "not-in-registry"
  | "not-in-repo"
  | "network"
  | "install-failed"
  | "load-failed"
  | "timeout";

/** A typed provisioning failure: `kind` decides the user-facing message and
 *  whether a retry can help; `message` is the plain-language detail. */
export class PackageError extends Error {
  constructor(
    readonly kind: PackageErrorKind,
    readonly packageName: string,
    message: string,
  ) {
    super(message);
    this.name = "PackageError";
  }
}

interface PackageState {
  status: PackageStatus;
  /** Last failure's message, while `failed`. */
  error?: string;
  /** Last failure's kind, while `failed`. */
  kind?: PackageErrorKind;
  /** Where the installed copy came from, while `ready`. */
  source?: "bundled" | "cdn";
}

const states = new Map<string, PackageState>();
/** One in-flight install batch, per package it installs. `batch` is the
 *  promise the batch settles on; `cancel` is set by a timeout eviction (B2)
 *  so a batch that outlives its caller never starts a queued install and
 *  its late completion writes no states; `releaseGate` frees the chain
 *  gate so the next batch can start even while this one is still hung. */
interface InstallTicket {
  batch: Promise<void>;
  cancel: { current: boolean };
  releaseGate: () => void;
}
const inflight = new Map<string, InstallTicket>();
/** Serialises install batches: two batches never download at once. Each
 *  batch owns a gate promise; the gate resolves when the batch settles OR
 *  when a timeout evicts it (B2) — so a hung batch can never wedge the
 *  chain: eviction, not the batch's own settlement, advances it. */
let chain: Promise<void> = Promise.resolve();
/** How many install batches actually started (P-08: concurrent calls install once). */
let installsStarted = 0;

const stateOf = (name: string): PackageState =>
  states.get(name) ?? { status: "not-loaded" };

/** The repo installs read from: the bundled repo by default. Tests point it
 *  at a localhost server for the same directory. `null` means webR's default
 *  (the CDN repo root). Never a user-supplied URL. The CDN fallback is OFF
 *  by default (B-64): a bundled-repo failure must fail loudly rather than
 *  silently install whatever "latest" the CDN now serves. A caller may opt
 *  in explicitly, and even then a CDN install is accepted only at the exact
 *  version pinned in `PACKAGE_REGISTRY` (see `installBatch`). Tests set
 *  this explicitly (false, with a localhost bundled repo). */
let repoUrl: string = BUNDLED_REPO_URL;
let allowCdnFallback = false;

export function setPackageRepo(url: string | null, opts?: { allowCdnFallback?: boolean }) {
  repoUrl = url ?? CDN_REPO_URL;
  if (opts?.allowCdnFallback !== undefined) allowCdnFallback = opts.allowCdnFallback;
}

export function packageRepoSource(): { url: string; allowCdnFallback: boolean } {
  return { url: repoUrl, allowCdnFallback };
}

/** One package's status, for wizards (grey out / explain) and Settings. */
export function packageStatus(name: string): {
  status: PackageStatus;
  version?: string;
  error?: string;
  source?: "bundled" | "cdn";
} {
  const entry = registryByName.get(name);
  const state = stateOf(name);
  return {
    status: state.status,
    version: entry?.version,
    error: state.error,
    source: state.source,
  };
}

/** Diagnostics for tests and Settings: installs started, and every known
 *  package's status. */
export function packageDiagnostics(): {
  installsStarted: number;
  packages: Record<string, { status: PackageStatus; error?: string; source?: "bundled" | "cdn" }>;
} {
  const packages: Record<string, { status: PackageStatus; error?: string; source?: "bundled" | "cdn" }> = {};
  for (const name of new Set([...registryByName.keys(), ...states.keys()])) {
    const s = stateOf(name);
    packages[name] = { status: s.status, error: s.error, source: s.source };
  }
  return { installsStarted, packages };
}

/** The installed version of every `ready` package, for the Settings row.
 *  Versions cross the `evalNamedVector` boundary as numbers: each package
 *  contributes `<name>_n` (component count) + `<name>_1..k` (components),
 *  reassembled here into "3.8.12". A package installed from the bundled repo
 *  is necessarily the pinned version; a CDN install reports what it got. */
export async function installedPackageVersions(): Promise<Record<string, string>> {
  const ready = PACKAGE_REGISTRY.filter((p) => stateOf(p.name).status === "ready").map((p) => p.name);
  if (!ready.length) return {};
  const parts = ready.flatMap((n) => [
    `${JSON.stringify(`${n}_n`)}=length(unlist(packageVersion(${JSON.stringify(n)})))`,
    `${JSON.stringify(`${n}_1`)}=unlist(packageVersion(${JSON.stringify(n)}))[1]`,
    `${JSON.stringify(`${n}_2`)}=unlist(packageVersion(${JSON.stringify(n)}))[2]`,
    `${JSON.stringify(`${n}_3`)}=unlist(packageVersion(${JSON.stringify(n)}))[3]`,
    `${JSON.stringify(`${n}_4`)}=unlist(packageVersion(${JSON.stringify(n)}))[4]`,
    `${JSON.stringify(`${n}_5`)}=unlist(packageVersion(${JSON.stringify(n)}))[5]`,
  ]);
  const out = await evalNamedVector(`c(${parts.join(",")})`);
  const versions: Record<string, string> = {};
  for (const name of ready) {
    const n = out[`${name}_n`];
    if (n == null) continue;
    const comps: number[] = [];
    for (let i = 1; i <= n; i++) {
      const v = out[`${name}_${i}`];
      if (v == null) break;
      comps.push(v);
    }
    if (comps.length === n) versions[name] = comps.join(".");
  }
  return versions;
}

/** `ensurePackages` rejects when the install runs past this long. A timed-out
 *  call EVICTS the stuck batch (B2): its packages leave `inflight`, are
 *  marked `failed` with kind `timeout`, and the chain gate is released, so a
 *  later call starts a fresh install instead of queueing behind the dead
 *  one. The underlying R call itself keeps running in the engine — webR
 *  cannot cancel it — but it can no longer poison anything: a batch evicted
 *  while queued never starts, and its late completion writes no states, so
 *  the retry's install is the one that counts. If the engine itself is
 *  wedged, the retry's install queues behind the hung call in the worker
 *  and times out the same way, bounded, until the engine frees up.
 *
 *  360 s, re-measured 2026-11-12 (B2) — not a guess. The 2026-11-09
 *  120 s budget no longer holds on this host: the largest single batch,
 *  lme4 + lmerTest (21 packages / 27 MB, because lmerTest Imports
 *  ggplot2), now takes 213.6 s cold end to end (base code, fresh engine,
 *  scratch probe `scratch-time-lme4.ts`, shared host at load 6–9 with
 *  other lanes contending) — up from the 71 s worst case measured
 *  2026-11-09. With a 120 s cap the reference suite's mixed-effects
 *  analyses fail even though the install is healthy and progressing;
 *  worse, under B2 eviction the retry then queues behind the still-running
 *  first install in the worker and times out too, so one slow batch fails
 *  twice. The seconds go to WASM-side work, not the network: every .tgz
 *  arrives from localhost in <0.1 s, then R spends ~1–6 s per package
 *  unpacking it and building its lazy-load database, single-threaded,
 *  while the shared host runs at load 6–9. No code change can shrink
 *  that — the closure is the pinned hard-dependency set, and webR cannot
 *  parallelise installs (no fork under Emscripten). 360 s covers the
 *  worst measured batch (213.6 s) with ~1.7x headroom, the same rule the
 *  old 120 s cap used; if the closure grows, re-measure before touching
 *  this again. (A hung install still evicts on timeout — the B2 fix —
 *  it just takes up to 360 s for the caller to learn the install is hung
 *  rather than slow.) */
export const PACKAGE_INSTALL_TIMEOUT_MS = 360_000;

// ── M16 — cross-window install dedup ────────────────────────────────────
// `states`/`inflight`/`chain` above are module-level per project window,
// but installs execute in the one shared engine window — so two windows
// running a package-dependent analysis at once both saw "not-loaded" and
// both started an install batch (measured 2026-11-12: each window's batch
// ran, `installsStarted` counted 2; the second batch's `webr::install` was
// a 0.3 s no-op only because webR skips already-installed packages — the
// redundant batch, the divergent states, and the spurious timeout when one
// window's call outlived the other's install were the real defect, not a
// double 48 s install). The engine's R session is the one shared truth
// every window already reaches (via `evalNamedVector`), and it is
// single-threaded — so the claim lives there, not in JS: one R eval,
// atomic in the worker, claims the missing packages (or reports them
// installed / claimed by another window). No new channel, no Rust change.

/** A claim older than this is treated as abandoned (its holder died or its
 *  install was evicted) and may be stolen. Longer than the install timeout
 *  (360 s) so a live holder is never robbed mid-install. */
export const CLAIM_STALE_MS = 400_000;

/** This window's claim tokens: package -> the unique token this window won
 *  the engine-side install claim with (see `claimInstallCode`). The token
 *  is the ownership proof that lets a later call in this window RECLAIM its
 *  own abandoned claim: a timed-out call's claim can outlive it in the
 *  engine — the fire-and-forget release meant to clear it is dropped by
 *  webR's interrupt (see below) — and the retry must be able to tell "my
 *  own dead claim" from "another window's live install". A token only ever
 *  matches the one claim this window won with it; a live holder in another
 *  window has a different token, so a reclaim can never rob it. Per window
 *  (module-level, like `states`): a second window imports a second module
 *  record with its own empty map, so P-13 dedup is unaffected.
 *
 *  Tokens are cleared when the claim they prove is provably moot — the
 *  package reports installed (install completion), the install fails
 *  terminally (the failed path in `ensurePackages` releases the claim
 *  first, then clears — `installBatch` never clears on failure, so the
 *  token is still there for the failed path to read), a release is issued
 *  for the package, or the engine is reset (the claims die with the
 *  engine). Every clear is compare-before-delete on a token the clearing
 *  attempt owns (see `dropClaimToken`, BUG-REPORT #89 closeout): an
 *  unconditional delete would wipe a racing retry's fresh token, or the
 *  timeout-reclaim token below. One deliberate exception: a TIMEOUT eviction
 *  keeps the token. The timeout release is best-effort and usually never
 *  lands (see `releaseClaimCode`), so the retry reclaims with this token
 *  instead — that is the P-12 recovery, and clearing here would strand
 *  the retry on code 0 until the 400 s steal window. The token is safe to
 *  keep: exact equality means a stale token can only ever match the one
 *  claim it won, never another window's live claim — and every reclaim
 *  re-win stores a FRESH token (see `claimInstallCode`), so a late
 *  release keyed to the old token is a harmless no-op. */
const claimTokens = new Map<string, string>();

/** One fresh claim token per claim attempt: wall-clock + a per-window
 *  counter + randomness, so two windows (separate module records, separate
 *  counters) can never mint the same token, and two attempts in this
 *  window never reuse one. Characters are R-string-safe (no quotes). */
let claimTokenCounter = 0;
function newClaimToken(): string {
  claimTokenCounter += 1;
  return `c${Date.now().toString(36)}-${claimTokenCounter.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Drop the window-level claim token for `name` only if it is still the
 *  token this attempt owns (BUG-REPORT #89 closeout): `claimTokens` is
 *  shared by every concurrent call in this window, so an unconditional
 *  delete wipes whatever a racing retry stored since this attempt last
 *  looked — the retry's fresh token, or the timeout-reclaim token a
 *  timed-out win kept for P-12 recovery. The engine-side claim is
 *  unaffected (releases are already exact-token conditional); only this
 *  window's record of who owns it is at stake. Every token drop in this
 *  file goes through here — there is no other `claimTokens.delete` call. */
function dropClaimToken(name: string, owned: string | undefined): void {
  if (owned !== undefined && claimTokens.get(name) === owned) claimTokens.delete(name);
}

/** R code: for each wanted package, 2 = installed at the pinned version,
 *  1 = this caller wins the claim, 0 = another window holds the claim.
 *  One eval, atomic in the single-threaded worker.
 *
 *  Ownership is an exact unique TOKEN, never a timestamp tolerance
 *  (BUG-REPORT Round 2 #89): the engine stores two parallel lists,
 *  `.helix_install_claims` (the win's `Sys.time()`, for the staleness
 *  check only) and `.helix_install_claim_tokens` (the winning token).
 *  `reclaim` (package -> token this window won with) lets a caller
 *  re-win its OWN abandoned claim at once: the stored token matches
 *  exactly, so the claim is dead — its holder timed out and evicted —
 *  not another window's live install (which holds a different token,
 *  and exact `==` can never confuse the two, however close in time the
 *  wins were). `fresh` (package -> a token minted for this attempt) is
 *  what a win STORES: a reclaim re-win rotates to a fresh token, so a
 *  late conditional release keyed to the old token cannot drop the
 *  retry's live claim. Without a reclaim token the slot is won only
 *  when empty or stale, exactly as before. Callers pass a reclaim token
 *  only for packages whose local state is `failed` (a live batch in
 *  this window shows `loading`, and a concurrent same-window caller
 *  must never reclaim it). */
export function claimInstallCode(
  names: string[],
  reclaim?: Map<string, string>,
  fresh?: Map<string, string>,
): string {
  const pkgs = `c(${names.map((n) => JSON.stringify(n)).join(",")})`;
  const vers = `c(${names.map((n) => JSON.stringify(registryByName.get(n)!.version)).join(",")})`;
  const mine = `c(${names.map((n) => JSON.stringify(reclaim?.get(n) ?? "")).join(",")})`;
  const store = `c(${names.map((n) => JSON.stringify(fresh?.get(n) ?? "")).join(",")})`;
  return (
    `pkgs<-${pkgs};vers<-${vers};mine<-${mine};store<-${store};` +
    `claims<-get0(".helix_install_claims",envir=.GlobalEnv,ifnotfound=list());` +
    `tokens<-get0(".helix_install_claim_tokens",envir=.GlobalEnv,ifnotfound=list());` +
    `now<-as.numeric(Sys.time());codes<-numeric(length(pkgs));` +
    `for(i in seq_along(pkgs)){p<-pkgs[i];` +
    `ok<-requireNamespace(p,quietly=TRUE)&&packageVersion(p)==package_version(vers[i]);` +
    `if(ok){codes[i]<-2}else{held<-claims[[p]];heldTok<-tokens[[p]];` +
    `if(is.null(held)||now-held>${CLAIM_STALE_MS / 1000}||(mine[i]!=""&&!is.null(heldTok)&&heldTok==mine[i])){claims[[p]]<-now;tokens[[p]]<-store[i];codes[i]<-1}else{codes[i]<-0}}};` +
    `assign(".helix_install_claims",claims,envir=.GlobalEnv);` +
    `assign(".helix_install_claim_tokens",tokens,envir=.GlobalEnv);` +
    `setNames(codes,pkgs)`
  );
}

/** R code: drop this caller's claims (on failure, so another window's retry
 *  can claim at once instead of waiting out the steal window). Best effort.
 *  CONDITIONAL on the exact token, always — there is no unconditional form
 *  (BUG-REPORT Round 2 #96): a claim is cleared only if the stored token
 *  still equals the one this caller won with. A release eval that lands
 *  late — after a retry reclaimed the package and started a fresh install
 *  under a rotated token — must not drop the retry's live claim, so the
 *  token mismatch makes it a no-op. The same exact-token rule covers the
 *  timeout path: a caller whose claim eval never answered still passes
 *  the tokens that abandoned eval would store on a late win, so the
 *  release queued behind it clears only that zombie win, never another
 *  window's live claim. Packages without a recorded token are left alone:
 *  this caller never owned them.
 *
 *  Why the release cannot be trusted to land at all (measured 2026-11-26,
 *  scratch probe #5): a release eval issued while the engine is busy
 *  queues its Shelter-creation message behind the hung install, and the
 *  hung install's watchdog interrupt calls webR's
 *  `SharedBufferChannelMain.interrupt()`, which does
 *  `inputQueue.reset()` — discarding every queued message. The release's
 *  promise then pends forever (its parked resolver is discarded with the
 *  message) and the claim is never cleared. That is the P-12 root cause:
 *  the owner's deming claim, taken at engine start, was still held —
 *  timestamp unchanged — 44 s after the owner's timeout, while the
 *  engine answered other evals promptly, so the retry spun on code 0
 *  until its watchdog. The reclaim above is the fix: the retry re-wins
 *  its own abandoned claim without depending on a release ever landing.
 *  (Old code recovered by accident: its doubled budgets let the
 *  watchdog grace expire before the repo was released, so `resetR`
 *  wiped the engine — claims included. R2-66's shorter budgets removed
 *  that accidental recovery and exposed the broken release.) */
export function releaseClaimCode(names: string[], tokens: Map<string, string>): string {
  const clears = names
    .filter((n) => tokens.has(n))
    .map(
      (n) =>
        `heldTok<-tokens[[${JSON.stringify(n)}]];` +
        `if(!is.null(heldTok)&&heldTok==${JSON.stringify(tokens.get(n))}){claims[[${JSON.stringify(n)}]]<-NULL;tokens[[${JSON.stringify(n)}]]<-NULL;};`,
    )
    .join("");
  return (
    `claims<-get0(".helix_install_claims",envir=.GlobalEnv,ifnotfound=list());` +
    `tokens<-get0(".helix_install_claim_tokens",envir=.GlobalEnv,ifnotfound=list());` +
    clears +
    `assign(".helix_install_claims",claims,envir=.GlobalEnv);` +
    `assign(".helix_install_claim_tokens",tokens,envir=.GlobalEnv);c(released=1)`
  );
}

/** The timeout PackageError, shared by the claim wait and the install race. */
function timeoutError(names: string[], timeoutMs: number): PackageError {
  return new PackageError(
    "timeout",
    names.join(", "),
    `Installing ${names.map((n) => `“${n}”`).join(", ")} timed out after ${Math.round(timeoutMs / 1000)} seconds — the attempt was abandoned. Try again to start a fresh install.`,
  );
}

/** Resolve the wanted packages against the engine's R: installed ones are
 *  marked ready locally; won ones are left for the batch step below;
 *  ones another window is installing are re-claimed until they resolve.
 *  Returns the packages this caller won the claim for, plus any the engine
 *  never answered for. A claim eval that cannot even start — its Shelter
 *  queues behind a hung install in the single-threaded engine, so the
 *  eval's own watchdog never gets a chance to fire — must never block the
 *  B2 timeout path: on expiry those packages fall back to the per-window
 *  install below instead of throwing, so the batch still starts and times
 *  out on the caller's own timer. The abandoned eval may still win a claim
 *  once the engine frees, so a release is queued behind it (same engine
 *  queue order) to drop whatever it won, instead of poisoning a retry.
 *  Throws a timeout PackageError (and marks the unresolved failed) if the
 *  caller's budget runs out while another window's install is still going
 *  and the engine IS answering.
 *  A win records this window's claim token (see `claimTokens`); a retry
 *  reclaims with it, and the win stores a fresh token (see
 *  `claimInstallCode`). Returns the tokens this call won, so the caller's
 *  timeout release can prove ownership (a token is per call: the
 *  window-level map may since have been overwritten by a later win). */
async function resolveInEngine(
  names: string[],
  deadline: number,
  timeoutMs: number,
): Promise<{ won: string[]; wonTokens: Map<string, string>; unresolved: string[] }> {
  const won: string[] = [];
  const wonTokens = new Map<string, string>();
  let pending = [...names];
  while (pending.length) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      const error = timeoutError(pending, timeoutMs);
      for (const n of pending) states.set(n, { status: "failed", error: error.message, kind: "timeout" });
      throw error;
    }
    let codes: RVector | null;
    // One fresh token per package per attempt: a win stores this token
    // (never the reclaim token — see `claimInstallCode`), and the
    // abandoned-eval release below is keyed to it, so it can only ever
    // clear this attempt's own late win (R2-96).
    const attemptTokens = new Map<string, string>();
    // Hoisted out of the try: the code-2 branch below drops only the
    // reclaim token this attempt read, so it must stay in scope after the
    // eval returns (BUG-REPORT #89 closeout).
    const reclaim = new Map<string, string>();
    try {
      // Reclaim only what this window previously won AND already failed
      // here: a package `loading` in this window has a live batch, and a
      // concurrent same-window caller must wait for it, never steal it.
      for (const n of pending) {
        if (stateOf(n).status === "failed" && claimTokens.has(n)) reclaim.set(n, claimTokens.get(n)!);
        attemptTokens.set(n, newClaimToken());
      }
      codes = await claimEvalWithBudget(pending, remaining, reclaim, attemptTokens);
    } catch (err) {
      if (err instanceof EvalTimeoutError) {
        const error = timeoutError(pending, timeoutMs);
        for (const n of pending) states.set(n, { status: "failed", error: error.message, kind: "timeout" });
        throw error;
      }
      throw err;
    }
    if (codes === null) {
      // The engine never answered within budget (its worker is busy behind
      // a hung install): fall back to the per-window install below — the
      // B2 batch must start and time out on the caller's own timer, not
      // hang here. Queue a release behind the abandoned eval so a claim
      // it wins later cannot poison a retry — conditional on THIS
      // attempt's own tokens (R2-96): never an unconditional deletion,
      // so another window's live claim is never wiped.
      void evalNamedVector(releaseClaimCode(pending, attemptTokens), { timeoutMs: PACKAGE_INSTALL_TIMEOUT_MS }).catch(() => {});
      return { won, wonTokens, unresolved: pending };
    }
    const next: string[] = [];
    for (const n of pending) {
      if (codes[n] === 2) {
        states.set(n, { status: "ready" });
        // Installed: the claim is moot — but drop only the reclaim token
        // THIS attempt read (BUG-REPORT #89 closeout): a racing retry may
        // have stored a fresh token since, and that token is not ours.
        dropClaimToken(n, reclaim.get(n));
      } else if (codes[n] === 1) {
        won.push(n);
        const token = attemptTokens.get(n)!;
        wonTokens.set(n, token);
        claimTokens.set(n, token);
      } else next.push(n);
    }
    pending = next;
    if (pending.length) await new Promise((r) => setTimeout(r, 1000));
  }
  return { won, wonTokens, unresolved: [] };
}

/** One claim eval, raced against the caller's remaining budget. The eval
 *  itself has a watchdog, but that only starts once its Shelter is built —
 *  and Shelter creation queues behind a hung install in the engine, so
 *  without this race the wait would be unbounded. `null` = the engine
 *  never answered; the eval stays queued and is abandoned. */
function claimEvalWithBudget(names: string[], budgetMs: number, reclaim?: Map<string, string>, fresh?: Map<string, string>): Promise<RVector | null> {
  return Promise.race([
    evalNamedVector(claimInstallCode(names, reclaim, fresh), { timeoutMs: budgetMs }),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), budgetMs)),
  ]);
}

/**
 * Guarantee the named packages are installed and loadable in this engine,
 * then resolve. Concurrent calls for the same package join the one in-flight
 * install; a second call after success is a no-op; a call after failure
 * retries the install — including after a timeout (B2): a timed-out call
 * evicts the stuck batch, so the retry starts a fresh install instead of
 * joining the dead one. Unknown names reject at once with `not-in-registry`
 * and are recorded `failed` — a typo never triggers a download.
 *
 * Installs run through the same `evalNamedVector` path analyses use, so in a
 * project window they execute in the engine window, exactly like R code.
 * Installs read from the bundled repo; they do NOT fall back to the CDN by
 * default (B-64) — a bundled-repo failure surfaces loudly instead of
 * silently installing an unpinned CDN "latest". Only when a caller has
 * explicitly opted in (`setPackageRepo(..., { allowCdnFallback: true })`)
 * does a network/unreachable error fall back once to the CDN, and even
 * then a CDN copy is accepted only at the registry-pinned version. A
 * package missing from the bundled repo is a build error and never falls
 * back, so versions cannot drift silently.
 *
 * Two project windows share the one engine, so before starting a batch the
 * caller claims the missing packages in the engine's R (M16): a package
 * already installed at the pinned version resolves at once, a package
 * another window is installing waits for it, and only the claim's winner
 * installs — the per-window `states`/`inflight` above cannot see the
 * other window, but the engine's R can. The claim is best-effort: if the
 * engine never answers it (its worker is busy behind a hung install),
 * the caller installs anyway — the claim must never block B2's timeout
 * and eviction path.
 */
export async function ensurePackages(names: string[], opts?: { timeoutMs?: number }): Promise<void> {
  const wanted = [...new Set(names)];
  for (const name of wanted) {
    if (!/^[A-Za-z0-9.]+$/.test(name) || !registryByName.has(name)) {
      const error = new PackageError(
        "not-in-registry",
        name,
        `The R package “${name}” is not in this build's package registry — no such analysis exists.`,
      );
      states.set(name, { status: "failed", error: error.message, kind: "not-in-registry" });
      throw error;
    }
  }
  if (!wanted.length) return;
  const timeoutMs = opts?.timeoutMs ?? PACKAGE_INSTALL_TIMEOUT_MS;
  const deadline = Date.now() + timeoutMs;
  // M16: resolve against the engine before deciding what's missing — the
  // local state above cannot see another window's install. Installed ones
  // come back marked ready; won ones are left for the batch below.
  const toResolve = wanted.filter((n) => stateOf(n).status !== "ready" && !inflight.has(n));
  // Unresolved packages (the engine never answered the claim eval) fall
  // through to the batch below exactly like won ones — the claim is
  // best-effort and never gates the install.
  const {
    wonTokens,
  }: { won: string[]; wonTokens: Map<string, string>; unresolved: string[] } = toResolve.length
    ? await resolveInEngine(toResolve, deadline, timeoutMs)
    : { won: [], wonTokens: new Map(), unresolved: [] };
  // The timeout covers EVERYTHING this call waits on — the installs it
  // joined as well as its own batch. (Before B2, a caller that only joined
  // a hung install awaited it before the race and hung forever with no
  // timeout at all.)
  //
  // Time this call out: release the claims it won and evict the stuck
  // batch. The claims must go on the timeout path too — the release below
  // only runs when the race resolves, so a timed-out winner would
  // otherwise hold its claim until the steal window and a retry would spin
  // on it (P-12: the deming retry never got past the claim loop). The
  // release eval is best-effort and fire-and-forget: it queues behind the
  // hung install and runs when the engine frees, ahead of the retry's
  // claim. Only this caller's won claims — never another window's live one:
  // the release is conditional on this call's own token, so a release
  // that lands late (after a retry reclaimed the package) is a harmless
  // no-op instead of dropping the retry's live claim — the reclaim
  // re-win rotates to a fresh token, so the old token cannot match it.
  // And the release may never land at all (webR's interrupt drops queued
  // evals — see `releaseClaimCode`); the retry does not depend on it, it
  // reclaims with the recorded token instead. The window-level token is
  // deliberately KEPT on this timeout path (see `claimTokens`): clearing
  // it would strand the retry on code 0 until the steal window.
  const releaseAndEvict = (error: PackageError): void => {
    const toRelease = wanted.filter((n) => wonTokens.has(n));
    if (toRelease.length) {
      void evalNamedVector(releaseClaimCode(toRelease, wonTokens), { timeoutMs: PACKAGE_INSTALL_TIMEOUT_MS }).catch(() => {});
    }
    evictTimedOut(wanted, error);
  };
  // Join in-flight installs, then install what's still missing — all decided
  // synchronously, before the first await, so concurrent callers cannot
  // start a second install of the same package.
  //
  // BUG-REPORT Round 2 #90 (closeout): the join/install/wait below
  // repeats until every package is `ready` (or a terminal `failed` /
  // the deadline throws). The wait can end with a package back at
  // `not-loaded` — `resetR()` clears `states`, and a second `resetR()`
  // (a second stuck-eval grace expiry, a repeated engine-restart
  // broadcast) wipes even the `failed` marking the first one left, so
  // a caller resuming after its batch settled finds its package idle:
  // not `ready`, not `failed`, not `loading`, no batch in flight. The
  // old loop had no branch for that state and polled 100 ms until the
  // deadline. Re-deciding here treats an idle package as `missing`
  // again and starts a fresh install for it, bounded by the same
  // deadline.
  for (;;) {
    const joined = wanted.filter((n) => inflight.has(n)).map((n) => inflight.get(n)!.batch);
    const missing = wanted.filter((n) => stateOf(n).status !== "ready" && !inflight.has(n));
    let batch: Promise<void> | null = null;
    if (missing.length) {
      for (const n of missing) states.set(n, { status: "loading" });
      // The gate resolves when this batch settles OR when a timeout evicts it
      // (B2): the next batch is released by eviction, not by the hung batch.
      const cancel = { current: false };
      let releaseGate!: () => void;
      const gate = new Promise<void>((resolve) => {
        releaseGate = resolve;
      });
      batch = chain.then(() => {
        // Evicted while queued behind a hung batch: never start the install —
        // a zombie install would only contend with the retry that replaced it.
        if (cancel.current) return;
        // BUG-REPORT Round 2 #66: the claim phase above already spent part of
        // this call's budget — the install gets only what is left of the
        // deadline, not a fresh full timeout, or the call's total budget
        // doubles. Nothing left means the call has run out of budget: the
        // batch must fail as a timeout, not return as if the install had
        // run — a bare return resolves the batch, so the caller reports
        // success and the packages stay `loading` forever (P-12: a queued
        // batch after eviction, and a joiner arriving after eviction).
        const remaining = deadline - Date.now();
        if (remaining <= 0) throw timeoutError(missing, timeoutMs);
        return installBatch(missing, cancel, remaining, wonTokens);
      });
      batch.then(
        () => releaseGate(),
        () => releaseGate(),
      );
      chain = gate;
      const ticket: InstallTicket = { batch, cancel, releaseGate };
      for (const n of missing) inflight.set(n, ticket);
      const done = batch.then(
        () => {
          for (const n of missing) if (inflight.get(n)?.batch === batch) inflight.delete(n);
        },
        () => {
          for (const n of missing) if (inflight.get(n)?.batch === batch) inflight.delete(n);
        },
      );
      void done;
    }
    // The deadline is already spent and the packages are not all ready: fail
    // now instead of racing a 0 ms timer against the joined batch — the
    // batch promise resolves first (a microtask beats the timer), so the call
    // would resolve successfully for packages that never installed (P-12
    // joiner). A call whose packages are all ready resolves normally.
    if (deadline - Date.now() <= 0 && !wanted.every((n) => stateOf(n).status === "ready")) {
      const error = timeoutError(wanted, timeoutMs);
      releaseAndEvict(error);
      throw error;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;
    try {
      await Promise.race([
        Promise.all([...joined.map((p) => p.catch(() => {})), ...(batch ? [batch] : [])]),
        new Promise<never>((_, reject) => {
          // BUG-REPORT Round 2 #66: the race is bounded by the same deadline
          // as the claim phase above, not a fresh full timeoutMs — otherwise
          // the call waits out the claim budget and then a whole second
          // timeout. The message still names the full budget: that is what
          // the whole call was allowed.
          timer = setTimeout(() => {
            timedOut = true;
            reject(timeoutError(wanted, timeoutMs));
          }, Math.max(0, deadline - Date.now()));
        }),
      ]);
    } catch (err) {
      // A timeout — from the wait race (`timedOut`) or from a batch that ran
      // out of budget before it could start — evicts the stuck batch and
      // releases this caller's claims (see releaseAndEvict above). Any other
      // rejection is not a timeout and evicts nothing.
      if (timedOut || (err instanceof PackageError && err.kind === "timeout")) {
        releaseAndEvict(err as PackageError);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
    // BUG-REPORT Round 2 #90: a joined batch settling proves nothing —
    // only `ready` is success. An evicted joined batch settles (its
    // install eval times out and the cancelled batch resolves void) while
    // a retry has already flipped the packages back to `loading`: the old
    // code checked only `failed` here and resolved as success, so the
    // downstream `library(...)` failed. Loop until every wanted package
    // is `ready`, joining whatever batch owns the still-`loading` ones
    // (the retry's), and throw only on a terminal `failed` or when the
    // deadline expires — never on a mere "not failed". A package back at
    // `not-loaded` breaks out below (`idle`) so the repeat loop starts a
    // fresh install for it instead of polling to the deadline.
    let idle = false;
    while (!wanted.every((n) => stateOf(n).status === "ready")) {
      const failed = wanted.filter((n) => stateOf(n).status === "failed");
      if (failed.length) {
        // M16: release the claims this caller won (or still holds a token
        // for, from an earlier timed-out win on an unresolved package), so
        // another window's retry can claim at once instead of waiting out
        // the steal window. Awaited briefly (a prompt retry must see it);
        // if the engine is busy the steal window is the backstop. Only
        // this caller's own claims — never another window's live claim
        // (the release is conditional on this call's exact token). The
        // window-level tokens go with the release: the claim is gone.
        const releaseTokens = new Map<string, string>();
        for (const n of failed) {
          const token = wonTokens.get(n) ?? claimTokens.get(n);
          if (token) releaseTokens.set(n, token);
        }
        if (releaseTokens.size) {
          await Promise.race([
            evalNamedVector(releaseClaimCode([...releaseTokens.keys()], releaseTokens), { timeoutMs: PACKAGE_INSTALL_TIMEOUT_MS }).catch(() => {}),
            new Promise((r) => setTimeout(r, 2000)),
          ]);
          for (const n of releaseTokens.keys()) dropClaimToken(n, releaseTokens.get(n));
        }
        const first = failed[0];
        const state = stateOf(first);
        throw new PackageError(
          state.kind ?? "install-failed",
          first,
          state.error ?? `The R package “${first}” could not be installed.`,
        );
      }
      if (Date.now() >= deadline) {
        const error = timeoutError(wanted, timeoutMs);
        releaseAndEvict(error);
        throw error;
      }
      const stillLoading = wanted.filter((n) => stateOf(n).status === "loading");
      const live = [...new Set(stillLoading.filter((n) => inflight.has(n)).map((n) => inflight.get(n)!.batch))];
      if (live.length) {
        await Promise.race([
          Promise.all(live.map((p) => p.catch(() => {}))),
          new Promise((r) => setTimeout(r, Math.max(0, deadline - Date.now()))),
        ]);
      } else if (wanted.some((n) => stateOf(n).status === "not-loaded")) {
        // BUG-REPORT Round 2 #90 (closeout): idle — no batch owns these
        // packages and nothing failed: the install they were waiting on
        // is gone (see the note above the repeat loop), so break out and
        // start a fresh install for them instead of polling to the
        // deadline.
        idle = true;
        break;
      } else {
        // Loading with no in-flight batch (transient: an eviction racing a
        // retry's start) — poll briefly and re-check; the deadline check
        // above bounds the wait.
        await new Promise((r) => setTimeout(r, Math.min(100, Math.max(0, deadline - Date.now()))));
      }
    }
    if (!idle) return;
  }
}

/** B2 — evict every package this call was waiting on after a timeout, so a
 *  hung batch can never poison a later install:
 *  - the batch is cancelled: a queued start is skipped, and a late
 *    completion writes no states (the retry's install is the one that
 *    counts — even if the evicted attempt eventually succeeds, its
 *    packages stay `failed` until the retry installs them);
 *  - the chain gate is released, so the next batch starts instead of
 *    queueing behind the dead one;
 *  - the packages leave `inflight` and are marked `failed`/`timeout`
 *    (only while still `loading` — a package that already resolved `ready`
 *    is never clobbered).
 *  Idempotent: a second caller evicting the same packages finds no ticket
 *  and does nothing, so the owning caller's own timeout is a harmless no-op.
 *  One exception: a batch that threw before its install started (its budget
 *  was already spent) settles — and its ticket is cleaned up — before the
 *  catch runs, so a package can be `loading` with no ticket. That package
 *  still failed by timeout and is marked so; a package that is already
 *  `failed` or `ready` is never touched. */
function evictTimedOut(names: string[], error: PackageError): void {
  for (const name of names) {
    const ticket = inflight.get(name);
    if (!ticket) {
      if (stateOf(name).status === "loading") {
        states.set(name, { status: "failed", error: error.message, kind: "timeout" });
      }
      continue;
    }
    ticket.cancel.current = true;
    ticket.releaseGate();
    inflight.delete(name);
    if (stateOf(name).status === "loading") {
      states.set(name, { status: "failed", error: error.message, kind: "timeout" });
    }
  }
}

/** One install batch: `webr::install` from a repo, then prove each package
 *  loads (`requireNamespace`). Never throws — failures land in `states`.
 *  A batch evicted by a timeout (`cancel.current`) writes no states at all:
 *  the retry owns the packages now. `ownedTokens` is the caller's won
 *  tokens: the batch drops a token only on completion, and only its own
 *  (BUG-REPORT #89 closeout) — on terminal failure it drops nothing, so
 *  `ensurePackages`' failed path can still read the token and release the
 *  claim with it. */
async function installBatch(
  names: string[],
  cancel: { current: boolean },
  timeoutMs: number,
  ownedTokens: Map<string, string>,
): Promise<void> {
  installsStarted++;
  const attempts: { repos: string | null; source: "bundled" | "cdn" }[] =
    repoUrl === CDN_REPO_URL
      ? [{ repos: null, source: "cdn" }]
      : [
          { repos: repoUrl, source: "bundled" },
          ...(allowCdnFallback ? [{ repos: null as string | null, source: "cdn" as const }] : []),
        ];
  let lastError: PackageError | null = null;
  for (const { repos, source } of attempts) {
    const code =
      `webr::install(c(${names.map((n) => JSON.stringify(n)).join(",")})` +
      `${repos === null ? "" : `, repos=${JSON.stringify(repos)}`}, quiet=TRUE);` +
      `c(${names
        .map(
          (n) =>
            `${JSON.stringify(n)}=as.numeric(requireNamespace(${JSON.stringify(n)}, quietly=TRUE)),` +
            `${JSON.stringify(`${n}_pin`)}=as.numeric(requireNamespace(${JSON.stringify(n)}, quietly=TRUE)&&packageVersion(${JSON.stringify(n)})==package_version(${JSON.stringify(registryByName.get(n)!.version)}))`,
        )
        .join(",")})`;
    try {
      // The install eval carries the install budget (BUG-REPORT #26): the
      // default EVAL_TIMEOUT_MS (300 s) used to abort installs before
      // PACKAGE_INSTALL_TIMEOUT_MS (360 s), and classifyInstallError then
      // misread the EvalTimeoutError as "install-failed".
      const loaded = await evalNamedVector(code, { timeoutMs });
      const unloaded = names.filter((n) => loaded[n] !== 1);
      if (!unloaded.length && source === "cdn") {
        // B-64: a CDN install serves "latest" — accept it only at the exact
        // registry-pinned version. Anything else fails loudly (and is NOT
        // marked ready at the wrong version) instead of drifting silently
        // away from the parity-pinned registry.
        const unpinned = names.filter((n) => loaded[`${n}_pin`] !== 1);
        if (unpinned.length) {
          lastError = new PackageError(
            "install-failed",
            unpinned.join(", "),
            `${unpinned.map((n) => `“${n}”`).join(", ")} could not be installed at the pinned version ` +
              `${unpinned.map((n) => `${n} ${registryByName.get(n)!.version}`).join(", ")} from the download repository — ` +
              `refusing an unpinned copy. The analyses that need ${unpinned.length > 1 ? "them" : "it"} cannot run until it is available at that version.`,
          );
          break;
        }
      }
      if (!unloaded.length) {
        // Evicted while this install was running (B2): the retry owns these
        // packages now — write nothing, even on success.
        if (!cancel.current) {
          for (const n of names) {
            states.set(n, { status: "ready", source });
            // Install completed: the claim is moot — drop only this
            // attempt's own won token (BUG-REPORT #89 closeout): a racing
            // retry may have stored a fresh token since, and that token
            // is not ours to drop.
            dropClaimToken(n, ownedTokens.get(n));
          }
        }
        return;
      }
      // Installed (or partially) but the namespace will not load. Diagnose
      // why: the repo may be unreachable, the package absent from it, or a
      // dependency broken. A network diagnosis retries with the CDN below.
      lastError = await diagnoseLoadFailure(unloaded, repos);
      if (lastError.kind === "network" && repos !== null && allowCdnFallback) continue;
      break; // a load failure will not fix itself from another repo
    } catch (err) {
      lastError = classifyInstallError(err, names);
      if (lastError.kind === "network" && repos !== null && allowCdnFallback) continue;
      break;
    }
  }
  const message = lastError?.message ?? `The R packages ${names.map((n) => `“${n}”`).join(", ")} could not be installed.`;
  // As above: an evicted batch never overwrites the retry's states.
  if (!cancel.current) {
    for (const n of names) {
      states.set(n, { status: "failed", error: message, kind: lastError?.kind ?? "install-failed" });
      // Terminal failure: the token is deliberately NOT dropped here
      // (BUG-REPORT #89 closeout) — `ensurePackages`' failed path still
      // has to read it (the fallback for a package this call never won,
      // holding an earlier timed-out win's token) to release the claim
      // with it, and a racing retry may have stored a fresh token since.
      // The failed path releases, then drops only the token it released.
      // (An evicted batch keeps it as before: the retry reclaims with it.
      // See `claimTokens`.)
    }
  }
}

/** An R/eval error while installing: network (retryable, CDN fallback) or a
 *  hard install failure. */
function classifyInstallError(err: unknown, names: string[]): PackageError {
  const detail = err instanceof Error ? err.message : String(err);
  if (/download|unable to access index|Failed to fetch|fetch failed|ECONNREFUSED|ENOTFOUND|NetworkError|network|timed? ?out|TLS|certificate/i.test(detail)) {
    return new PackageError(
      "network",
      names.join(", "),
      `${names.map((n) => `“${n}”`).join(", ")} need${names.length > 1 ? "" : "s"} to be downloaded once — no network connection was found. Check your connection and retry.`,
    );
  }
  return new PackageError(
    "install-failed",
    names.join(", "),
    `Installing ${names.map((n) => `“${n}”`).join(", ")} failed: ${detail}`,
  );
}

/** `requireNamespace` is false after install: is the repo unreachable (the
 *  index cannot even be read — a network error, retryable with the CDN), the
 *  package absent from the repo index (a build error — never fall back), or
 *  present but unloadable (a broken transitive dependency)? */
async function diagnoseLoadFailure(names: string[], repos: string | null): Promise<PackageError> {
  const indexUrl = `${repos ?? CDN_REPO_URL}/bin/emscripten/contrib/${R_MAJOR_MINOR}/PACKAGES`;
  let indexText: string | null = null;
  try {
    const res = await fetch(indexUrl, { signal: AbortSignal.timeout(10_000) });
    if (res.ok) indexText = await res.text();
  } catch {
    // The index could not be read at all: the repo is unreachable.
  }
  if (indexText === null) {
    return new PackageError(
      "network",
      names.join(", "),
      `${names.map((n) => `“${n}”`).join(", ")} need${names.length > 1 ? "" : "s"} to be downloaded once — no network connection was found. Check your connection and retry.`,
    );
  }
  const absent = names.filter((n) => !new RegExp(`^Package: ${n}$`, "m").test(indexText));
  if (absent.length) {
    return new PackageError(
      "not-in-repo",
      absent.join(", "),
      `${absent.map((n) => `“${n}”`).join(", ")} ${absent.length > 1 ? "are" : "is"} not in this build's package library — the app was built without ${absent.length > 1 ? "them" : "it"}. The analyses that need ${absent.length > 1 ? "them" : "it"} cannot run in this build.`,
    );
  }
  return new PackageError(
    "load-failed",
    names.join(", "),
    `The R package${names.length > 1 ? "s" : ""} ${names.map((n) => `“${n}”`).join(", ")} installed but could not be loaded — a dependency it needs is missing from this build.`,
  );
}

/** The user-facing message for a provisioning failure: never a raw R error. */
export function packageErrorMessage(err: unknown): string {
  if (err instanceof PackageError) return err.message;
  return `Could not install the R packages this test needs: ${err instanceof Error ? err.message : String(err)}`;
}
