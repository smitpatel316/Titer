// Trust & safety gates — marketplace M3 (seq 435).
//
// Every plugin submission/install runs these gates before anything of the
// plugin's runs: (a) manifest validation, (b) a static scan for dangerous
// patterns in R and in JS/TS, (c) the plugin's own suite must pass
// (CRAN-style: it must pass its own checks), (d) the license is recorded
// verbatim, never judged (Q7 open — no allowlist, no paid handling).
//
// The scan is a tripwire, not a sandbox proof — the containment is webR
// (R cannot touch the filesystem or the network except through the host
// bridge) plus the capability boundary (capabilities.ts, enforced at the
// IPC layer by ipc-guard.ts). The scan only fails a plugin early with a
// clear message instead of letting it reach the engine.
//
// One source of truth for the R denylist: BASE_R_PATTERNS below starts
// from the exact groundwork patterns (analysis-spec.ts, 7b5d9be, verbatim)
// and EXTENDED_R_PATTERNS adds process/file-write/package-install/native
// calls. analysis-spec.ts `scanPluginRCode` delegates to
// `scanPluginRCodeExtended` here, so load-time validation and the gates
// can never drift apart.

import { validatePluginManifest, type PluginManifest, type PluginPermission } from "./manifest";

/** One static-scan hit: where it is, what pattern tripped, and why. */
export interface GateFinding {
  severity: "error" | "warning";
  file?: string;
  line?: number;
  pattern: string;
  message: string;
}

/** One gate's outcome. A gate passes when it has no error findings. */
export interface GateResult {
  id: "manifest" | "static-scan" | "own-suite" | "license";
  label: string;
  passed: boolean;
  findings: GateFinding[];
  detail: string;
}

/** The whole gate run for one plugin package. */
export interface GateReport {
  pluginId: string | null;
  pluginName: string | null;
  passed: boolean;
  /** The license string, recorded verbatim (never judged). */
  license: string | null;
  gates: GateResult[];
}

/** What a plugin's own suite returns — the shape of the hello fixture's
 *  `verifyHelloPlugin()` (examples/hello-analysis): one line per check
 *  plus an overall verdict. */
export interface OwnSuiteResult {
  ok: boolean;
  checks: string[];
}

/** The plugin's verify entry point, supplied by the caller: the fixture
 *  passes `verifyHelloPlugin`; a submitted package passes its own
 *  `verify` export (run by the M5 Isolation host, which never executes
 *  plugin code without the capability boundary in place). */
export type OwnSuiteRunner = () => Promise<OwnSuiteResult> | OwnSuiteResult;

/** What the gates run over: the parsed plugin.json plus the package's
 *  text files (name → content). */
export interface GateInput {
  manifestJson: unknown;
  files: ReadonlyMap<string, string>;
  runOwnSuite?: OwnSuiteRunner;
}

// ── R static scan ──────────────────────────────────────────────────────────
// Base: the groundwork denylist (analysis-spec.ts, verbatim patterns and
// messages). Extensions: process/file writes, package installs, and
// native-code calls — all things an R plugin must never do (packages come
// from the vendored repo via `ensurePackages`; there is no native code).

interface RPattern {
  pattern: RegExp;
  message: string;
}

const BASE_R_PATTERNS: RPattern[] = [
  { pattern: /\b(system|shell)\s*\(/, message: "must not run shell commands (system()/shell())" },
  {
    pattern: /\b(library|require)\s*\(/,
    message: "must not load packages inline (library()/require()) — declare them in requiredPackages",
  },
  { pattern: /\bsource\s*\(/, message: "must not source files (source())" },
  {
    pattern: /\b(download\.file|url|socketConnection)\s*\(/,
    message: "must not reach the network (download.file()/url()/socketConnection())",
  },
  {
    pattern: /\b(readLines|read\.csv|read\.table|scan)\s*\(/,
    message: "must not read files (readLines()/read.csv()/read.table()/scan())",
  },
  { pattern: /\b(file|list\.files|dir)\s*\(/, message: "must not touch the filesystem (file()/list.files()/dir())" },
  { pattern: /\beval\s*\(/, message: "must not evaluate generated code (eval())" },
];

/** Names the R denylist forbids — for the dynamic-dispatch patterns
 *  below. `do.call("eval", …)`, `get("system")(…)`, `match.fun("eval")`
 *  resolve the callee at runtime, so the `name(` patterns can never see
 *  them; the first argument names the forbidden function instead
 *  (Round 2 Issue 6, seq 470). A bare-name form (`do.call(eval, …)`) is
 *  covered too. A variable callee (`do.call(fn, …)`) cannot be caught by
 *  a static scan — the tripwire catches the literal spellings. */
const DYNAMIC_R_NAMES = [
  "system",
  "shell",
  "system2",
  "pipe",
  "source",
  "eval",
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
  // Round 2 Issue 6 remainder: the direct equivalents below are denylisted
  // as call heads too, so resolving them by name must trip the same way.
  "getFromNamespace",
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
];
const dynamicNameAlt = DYNAMIC_R_NAMES.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");

const EXTENDED_R_PATTERNS: RPattern[] = [
  { pattern: /\b(system2|pipe)\s*\(/, message: "must not run shell commands (system2()/pipe())" },
  {
    pattern: /\b(unlink|file\.create|file\.remove|file\.rename|file\.copy)\s*\(/,
    message: "must not change files (unlink()/file.create()/file.remove()/file.rename()/file.copy())",
  },
  {
    pattern: /\b(write\.csv|write\.table|writeLines|saveRDS|save)\s*\(/,
    message: "must not write files (write.csv()/write.table()/save()/saveRDS())",
  },
  {
    pattern: /\b(install\.packages|install_github)\s*\(/,
    message: "must not install packages (install.packages()) — declare them in requiredPackages",
  },
  {
    pattern: /\b(dyn\.load|library\.dynam)\s*\(/,
    message: "must not call native code (dyn.load()/library.dynam()) — plugins are R + JS/TS only",
  },
  {
    // `.Call`/`.External`/`.C` start with a dot, so `\b` can never match
    // where R puts them (line start, after whitespace or an operator:
    // `x <- .Call("f")`) — the old combined `\b(...|\.Call|...)` pattern
    // silently missed every real native call (market-gates-dotcall40,
    // cycle 40). Match them only when the dot is NOT part of a longer
    // dotted name: a preceding word char or dot means the call is to a
    // function literally named e.g. `foo.Call`, not to `.Call` — that
    // case matched before via the same broken `\b` path and no longer
    // trips, deliberately. `(` may follow whitespace (`a <- .Call ("g")`).
    pattern: /(^|[^A-Za-z0-9_.])(\.Call|\.External|\.C)\s*\(/,
    message: "must not call native code (.Call()/.External()/.C()) — plugins are R + JS/TS only",
  },
  { pattern: /\bload\s*\(/, message: "must not load saved workspaces (load())" },
  // Round 2 Issue 6 remainder: the direct equivalents of the denylisted
  // functions. Each is another spelling of something already forbidden:
  // getFromNamespace() resolves by name across namespaces, evalq() /
  // eval.parent() evaluate generated code in another frame, readRDS() /
  // readBin() read files, writeBin() writes them, loadNamespace() /
  // requireNamespace() load packages inline, webr::install() installs
  // them, and .Internal() / .Primitive() / .Fortran() / .External2()
  // call straight into R internals and native code.
  {
    pattern: /\b(getFromNamespace|evalq|eval\.parent|readRDS|readBin|writeBin|loadNamespace|requireNamespace)\s*\(/,
    message:
      "must not reach around the sandbox (getFromNamespace()/evalq()/eval.parent()/readRDS()/readBin()/writeBin()/loadNamespace()/requireNamespace())",
  },
  {
    pattern: /\bwebr\s*::\s*install\s*\(/,
    message: "must not install packages (webr::install()) — declare them in requiredPackages",
  },
  {
    // `.Internal`/`.Primitive`/`.Fortran`/`.External2` start with a dot,
    // so `\b` can never match where R puts them — the same dot-aware
    // prefix as the .Call pattern above (market-gates-dotcall40).
    pattern: /(^|[^A-Za-z0-9_.])(\.Internal|\.Primitive|\.Fortran|\.External2)\s*\(/,
    message: "must not call R internals (.Internal()/.Primitive()/.Fortran()/.External2()) — plugins are R + JS/TS only",
  },
  {
    pattern: new RegExp(`\\bdo\\.call\\s*\\(\\s*["'](${dynamicNameAlt})["']`),
    message: "must not call a forbidden function through do.call() — resolving it by name does not exempt it",
  },
  {
    pattern: new RegExp(`\\bdo\\.call\\s*\\(\\s*(${dynamicNameAlt})\\b`),
    message: "must not call a forbidden function through do.call() — resolving it by name does not exempt it",
  },
  {
    pattern: new RegExp(`\\b(?:get0?|mget)\\s*\\(\\s*["'](${dynamicNameAlt})["']`),
    message: "must not resolve a forbidden function by name (get()/get0()/mget())",
  },
  {
    pattern: new RegExp(`\\bmatch\\.fun\\s*\\(\\s*["'](${dynamicNameAlt})["']`),
    message: "must not resolve a forbidden function by name (match.fun())",
  },
  {
    // Unquoted match.fun: match.fun() accepts a function OBJECT, so
    // `match.fun(eval)` resolves eval with no quotes at all (Round 2
    // Issue 6 remainder) — the quoted pattern above can never see it.
    pattern: new RegExp(`\\bmatch\\.fun\\s*\\(\\s*(${dynamicNameAlt})\\b`),
    message: "must not resolve a forbidden function by name (match.fun())",
  },
  // The shared-engine escape routes (Round 2 Issue 6, seq 470): plugin R
  // runs in its own environment inside the shared webR engine (webr.ts),
  // and `.GlobalEnv` is shadowed there — but the gate rejects reaching
  // for it in the first place, so a plugin that tries fails at install
  // instead of at run time.
  {
    pattern: /\.GlobalEnv\b/,
    message: "must not reach the shared global environment (.GlobalEnv) — plugin code runs in its own environment",
  },
  {
    pattern: /\bglobalenv\s*\(/,
    message: "must not reach the shared global environment (globalenv())",
  },
  {
    pattern: /\bparent\.env\s*\(/,
    message: "must not walk out of the plugin environment (parent.env())",
  },
  {
    pattern: /\bparent\.frame\s*\(/,
    message: "must not walk out of the plugin environment (parent.frame())",
  },
  {
    pattern: /\bsys\.frame\s*\(/,
    message: "must not walk out of the plugin environment (sys.frame())",
  },
  {
    pattern: /\bunlockBinding\s*\(/,
    message: "must not unlock bindings (unlockBinding())",
  },
  {
    pattern: /\battach\s*\(/,
    message: "must not modify the search path (attach())",
  },
  {
    pattern: /\bas\.environment\s*\(/,
    message: "must not reach an environment by position or name (as.environment())",
  },
  {
    // Superassignment walks the enclosing environments and lands in the
    // shared global environment — the plugin-env escape (Round 2 Issue 6
    // remainder): `t.test <<- ...` would overwrite a base function, and a
    // new variable superassigned from plugin code lands in .GlobalEnv.
    pattern: /<<-|->>/,
    message: "must not superassign (<<-/->>) — plugin code runs in its own environment and cannot write to the shared global environment",
  },
  {
    // `assign()` with `pos` writes into the search path (pos 1 is the
    // shared global environment), not the plugin environment — the same
    // escape as `envir=.GlobalEnv`, which the .GlobalEnv pattern catches.
    pattern: /\bassign\s*\([^)]*?\bpos\s*=/,
    message: "must not assign by search-path position (assign(..., pos=...)) — plugin code runs in its own environment",
  },
  {
    // A namespace-qualified `pkg::assign()` bypasses the runtime assign
    // wrapper (webr.ts shadows `assign` in the plugin environment, but
    // `::` resolves straight into the namespace), and plain `assign()`
    // defaults to pos 1 — the shared global environment. Any
    // namespace-qualified assign is therefore unsafe, whatever its args.
    pattern: /::+\s*assign\s*\(/,
    message: "must not call assign() through a namespace (pkg::assign()) — plugin code assigns through the plugin environment only",
  },
  {
    // `pos.to.env(1)` IS the shared global environment as a value.
    pattern: /\bpos\.to\.env\s*\(/,
    message: "must not reach an environment by search-path position (pos.to.env()) — plugin code runs in its own environment",
  },
];

/** The full R denylist: the groundwork base plus the M3 extensions. */
export const R_DENYLIST: readonly RPattern[] = [...BASE_R_PATTERNS, ...EXTENDED_R_PATTERNS];

const lineOf = (code: string, index: number): number => code.slice(0, index).split("\n").length;

/** The forbidden-pattern findings in R code (empty: clean). Each finding
 *  names the pattern that tripped and the line it is on. Backtick-quoted
 *  names are unwrapped first: R lets any function be called through
 *  backticks (`` `eval`(…) ``), which the `name\s*\(` patterns can never
 *  see (Round 2 Issue 6, seq 470). String-quoted call heads are unwrapped
 *  the same way: R lets any function be called through a string
 *  (`"eval"(…)`, `'system'(…)`), which the patterns can never see either
 *  (Round 2 Issue 6 remainder). A quoted name is only unwrapped when it
 *  is immediately followed by `(` — that is exactly the call-head
 *  position, so a string that is merely an argument (`system("ls")`) is
 *  untouched. Unwrapping only removes quote characters, never newlines,
 *  so reported line numbers are unaffected. */
export function scanPluginRCodeExtended(code: string, file?: string): GateFinding[] {
  const findings: GateFinding[] = [];
  const normalized = code
    .replace(/`([A-Za-z_.][A-Za-z0-9_.]*)`/g, "$1")
    .replace(/["']([A-Za-z_.][A-Za-z0-9_.]*)["'](?=\s*\()/g, "$1");
  for (const { pattern, message } of R_DENYLIST) {
    const match = pattern.exec(normalized);
    if (match) {
      findings.push({
        severity: "error",
        ...(file ? { file } : {}),
        line: lineOf(code, match.index),
        pattern: pattern.source,
        message: `Plugin R code ${message}.`,
      });
    }
  }
  return findings;
}

// ── JS/TS static scan ──────────────────────────────────────────────────────
// Plugin JS/TS is scanned as text (it is never executed by the gates).
// Network use is an error only when the manifest does not declare the
// `network` permission; when declared it is a warning — the user must
// still grant it at the enable review step (review.ts / loader.ts).

interface JsPattern {
  pattern: RegExp;
  name: string;
  message: string;
  network?: boolean;
}

const JS_PATTERNS: JsPattern[] = [
  { pattern: /\beval\s*\(/, name: "eval", message: "must not evaluate generated code (eval())" },
  {
    pattern: /\bnew\s+Function\s*\(/,
    name: "Function",
    message: "must not build functions from strings (new Function())",
  },
  {
    // `Function()` without `new` is the same constructor call — the old
    // scan only caught the `new` spelling (Round 2 Issue 6, seq 470).
    // The lookbehind keeps `new Function(` on the pattern above, so one
    // spelling reports once.
    pattern: /(?<!new\s+)\bFunction\s*\(/,
    name: "Function",
    message: "must not build functions from strings (Function())",
  },
  {
    pattern: /require\s*\(\s*["'](node:)?child_process["']\s*\)|from\s+["'](node:)?child_process["']/,
    name: "child_process",
    message: "must not spawn processes (child_process)",
  },
  {
    pattern: /require\s*\(\s*["'](node:)?fs(\/promises)?["']\s*\)|from\s+["'](node:)?fs(\/promises)?["']/,
    name: "fs",
    message: "must not touch the filesystem directly (fs) — save and export only through Titer",
  },
  {
    pattern: /\bfetch\s*\(/,
    name: "fetch",
    message: "reaches the network (fetch())",
    network: true,
  },
  {
    pattern: /\bnew\s+XMLHttpRequest\s*\(/,
    name: "XMLHttpRequest",
    message: "reaches the network (XMLHttpRequest)",
    network: true,
  },
  {
    pattern: /\bnew\s+WebSocket\s*\(/,
    name: "WebSocket",
    message: "reaches the network (WebSocket)",
    network: true,
  },
  {
    pattern: /require\s*\(\s*["'](node:)?https?["']\s*\)|from\s+["'](node:)?https?["']/,
    name: "http",
    message: "reaches the network (node http/https)",
    network: true,
  },
  {
    // The Tauri v2 global is `__TAURI_INTERNALS__` (one trailing
    // double-underscore). The old spelling matched `__TAURI__` or the
    // global with FOUR trailing underscores, never the real global
    // (Round 2 Issue 6, seq 470) — the `(_INTERNALS)` group was written
    // with its closing underscores inside the group.
    pattern: /__TAURI(_INTERNALS)?__/,
    name: "tauri",
    message: "must not call Tauri directly — plugin code reaches the app only through titer.* commands",
  },
  {
    pattern: /from\s+["']@tauri-apps\/api[^"']*["']/,
    name: "tauri",
    message: "must not call Tauri directly — plugin code reaches the app only through titer.* commands",
  },
  {
    pattern: /\bprocess\.(env|exit)\b/,
    name: "process",
    message: "must not reach the host process (process.env/process.exit())",
  },
];

/** The forbidden-pattern findings in JS/TS plugin code (empty: clean).
 *  Network findings are errors when the `network` permission is not
 *  declared, warnings when it is (the grant still happens at enable). */
export function scanPluginJsCode(
  code: string,
  file: string,
  declaredPermissions: readonly PluginPermission[],
): GateFinding[] {
  const findings: GateFinding[] = [];
  const networkDeclared = declaredPermissions.includes("network");
  for (const { pattern, name, message, network } of JS_PATTERNS) {
    const match = pattern.exec(code);
    if (!match) continue;
    if (network) {
      findings.push({
        severity: networkDeclared ? "warning" : "error",
        file,
        line: lineOf(code, match.index),
        pattern: name,
        message: networkDeclared
          ? `Plugin JS code ${message} — the manifest declares the network permission, which the user must still grant at the enable review step.`
          : `Plugin JS code ${message} — that needs the “network” permission, which this plugin does not declare.`,
      });
    } else {
      findings.push({
        severity: "error",
        file,
        line: lineOf(code, match.index),
        pattern: name,
        message: `Plugin JS code ${message}.`,
      });
    }
  }
  return findings;
}

// ── Gate run ───────────────────────────────────────────────────────────────

const gate = (id: GateResult["id"], label: string, findings: GateFinding[], detail: string): GateResult => ({
  id,
  label,
  passed: !findings.some((f) => f.severity === "error"),
  findings,
  detail,
});

/**
 * Run all four gates over a plugin package. The manifest gate reuses the
 * groundwork validation; the scan gate covers R files, R compute code in
 * plugin.json analyses, and JS/TS files; the own-suite gate runs the
 * plugin's verify entry point (a plugin with no verify entry point, no
 * checks, or failing checks fails); the license gate records the license
 * verbatim and never judges it.
 */
export async function runPluginGates(input: GateInput): Promise<GateReport> {
  const manifestResult = validatePluginManifest(input.manifestJson);
  const manifestErrors = "errors" in manifestResult ? manifestResult.errors : ([] as string[]);
  const manifest: PluginManifest | null = "manifest" in manifestResult ? manifestResult.manifest : null;

  const manifestGate = gate(
    "manifest",
    "Manifest",
    manifestErrors.map((message) => ({ severity: "error" as const, pattern: "manifest", message })),
    manifest ? `Manifest for “${manifest.name}” ${manifest.version} is valid.` : "The manifest is invalid.",
  );

  // Static scan: R files, R compute code carried in plugin.json, JS/TS.
  const scanFindings: GateFinding[] = [];
  const declared: readonly PluginPermission[] = manifest?.permissions ?? [];
  if (manifest) {
    const raw = input.manifestJson as Record<string, unknown>;
    const analyses = Array.isArray(raw.analyses) ? raw.analyses : [];
    for (const specValue of analyses) {
      const spec = specValue as Record<string, unknown>;
      const compute = spec.compute as Record<string, unknown> | undefined;
      if (compute?.kind === "r" && typeof compute.code === "string") {
        const id = typeof spec.id === "string" ? spec.id : "?";
        scanFindings.push(...scanPluginRCodeExtended(compute.code, `plugin.json › analysis “${id}” compute`));
      }
    }
  }
  for (const [name, content] of input.files) {
    if (/\.r$/i.test(name)) scanFindings.push(...scanPluginRCodeExtended(content, name));
    if (/\.(js|mjs|ts)$/i.test(name)) scanFindings.push(...scanPluginJsCode(content, name, declared));
  }
  const errorCount = scanFindings.filter((f) => f.severity === "error").length;
  const scanGate = gate(
    "static-scan",
    "Static scan",
    scanFindings,
    errorCount === 0
      ? scanFindings.length === 0
        ? "No dangerous patterns found."
        : "No blocking patterns found (warnings only — see the findings)."
      : `${errorCount} dangerous pattern${errorCount === 1 ? "" : "s"} found.`,
  );

  // Own suite: the plugin must expose a verify entry point and pass it.
  const suiteFindings: GateFinding[] = [];
  let suiteDetail: string;
  if (!input.runOwnSuite) {
    suiteFindings.push({
      severity: "error",
      pattern: "own-suite",
      message: "This plugin exposes no verify entry point — a plugin must pass its own checks before it can be listed.",
    });
    suiteDetail = "No verify entry point — the plugin's own checks were not run.";
  } else {
    try {
      const result = await input.runOwnSuite();
      if (!result.ok) {
        suiteFindings.push({
          severity: "error",
          pattern: "own-suite",
          message: `The plugin's own checks failed: ${result.checks.join(" ")}`,
        });
        suiteDetail = "The plugin's own checks failed.";
      } else if (result.checks.length === 0) {
        suiteFindings.push({
          severity: "error",
          pattern: "own-suite",
          message: "The plugin's own suite passed but ran no checks — a suite with no checks fails the gate.",
        });
        suiteDetail = "The plugin's own suite ran no checks.";
      } else {
        suiteDetail = `The plugin's own checks passed (${result.checks.length} check${result.checks.length === 1 ? "" : "s"}).`;
      }
    } catch (err) {
      suiteFindings.push({
        severity: "error",
        pattern: "own-suite",
        message: `The plugin's own checks threw: ${err instanceof Error ? err.message : String(err)}`,
      });
      suiteDetail = "The plugin's own checks threw an error.";
    }
  }
  const suiteGate = gate("own-suite", "Own suite", suiteFindings, suiteDetail);

  // License: recorded verbatim, never judged. It passes whenever the
  // manifest is valid (validation already requires a non-empty string).
  const license = manifest?.license ?? null;
  const licenseGate = gate(
    "license",
    "License",
    manifest
      ? []
      : [{ severity: "error" as const, pattern: "license", message: "No license recorded — the manifest is invalid." }],
    license === null
      ? "No license recorded."
      : `License recorded verbatim: “${license}” — Titer does not judge licenses.`,
  );

  const gates = [manifestGate, scanGate, suiteGate, licenseGate];
  return {
    pluginId: manifest?.id ?? null,
    pluginName: manifest?.name ?? null,
    passed: gates.every((g) => g.passed),
    license,
    gates,
  };
}
