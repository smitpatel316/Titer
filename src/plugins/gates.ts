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
  {
    // Dot-aware prefix, as for .Call above: the reader's name starts
    // with a dot, so \b can never match where R puts it.
    pattern: /(^|[^A-Za-z0-9_.])\.__titer_bin__\s*\(/,
    message: "must not read resident analysis data (.__titer_bin__())",
  },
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
  // 2.0.17 Issue 6 follow-ups (L6): detach() unhooks a package from the
  // shared search path, and getExportedValue() is the programmatic form
  // of `pkg::name` — resolving either by name must trip the same way.
  "detach",
  "getExportedValue",
  // The binary-vector reader (stats/binary-vectors.ts) reads another
  // analysis's resident column data out of the engine filesystem.
  ".__titer_bin__",
  // L5: the webR JS bridge (webr::eval_js executes arbitrary JavaScript
  // in the worker — fetch/WebSocket included — entirely outside the
  // manifest permission model), connection/file primitives the base
  // patterns missed (file.exists/file.info are not `file(`), and rm()
  // (the detach() twin for the shared global environment).
  // L5 fix-first: rm()'s alias remove(), the binding writers
  // delayedAssign()/makeActiveBinding(), as.function() (mints a
  // function in an explicit environment), ls()/objects()
  // (enumerates an explicit environment), the reparenting
  // assignment operators, and lockBinding()/lockEnvironment() join
  // them — resolving any by name or through a namespace must trip
  // the same way; their direct forms get safe wrappers in webr.ts.
  "eval_js",
  "ffi_eval_js",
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
  "rm",
  "remove",
  "delayedAssign",
  "makeActiveBinding",
  "as.function",
  "ls",
  "objects",
  "environment<-",
  "parent.env<-",
  "lockBinding",
  "lockEnvironment",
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
    pattern: /\b(unlockBinding|lockBinding|lockEnvironment)\s*\(/,
    message: "must not lock or unlock bindings (lockBinding()/unlockBinding()/lockEnvironment())",
  },
  {
    pattern: /\battach\s*\(/,
    message: "must not modify the search path (attach())",
  },
  {
    // 2.0.17 Issue 6 follow-ups (L6): detach() is attach()'s twin —
    // `detach("package:stats")` unhooks a package from the SHARED search
    // path in the shared webR engine, breaking every subsequent
    // first-party analysis. Plugins never detach: packages come from
    // requiredPackages, they are not managed by plugin code.
    pattern: /\bdetach\s*\(/,
    message: "must not modify the search path (detach())",
  },
  {
    // 2.0.17 Issue 6 follow-ups (L6): getExportedValue() is the
    // programmatic form of `pkg::name` — `getExportedValue("base",
    // "eval")` resolves eval without any `name(` in call position, so
    // no name pattern can see it. Deny it as a call head, like
    // getFromNamespace() above it.
    pattern: /\bgetExportedValue\s*\(/,
    message:
      "must not resolve functions across namespaces (getExportedValue()) — plugin code reaches packages only through pkg::name",
  },
  {
    // 2.0.17 Issue 6 follow-ups (L6): a namespace-qualified name taken
    // as a VALUE (`f <- base::eval; f(...)`) has no `name(` in call
    // position either, so the name patterns can never see it — and the
    // runtime shadows cannot intercept `::` at all. Flag the value
    // position here; the call position is already caught by the name
    // patterns, and the negative lookahead keeps one spelling reporting
    // once. The same names feed the runtime check below, so the gate
    // and the runtime check can never drift apart.
    pattern: new RegExp(
      // (?![A-Za-z0-9_.]) instead of \b: environment<-/parent.env<-
      // end in `-`, where \b can never match before `(`/space.
      `:{2,3}\\s*(${dynamicNameAlt}|assign|detach|getExportedValue|get0?|mget|match\\.fun|do\\.call)(?![A-Za-z0-9_.])(?!\\s*\\()`,
    ),
    message: "must not resolve a forbidden function through a namespace (pkg::name) — namespace-qualified access does not exempt it",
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
    // defaults to pos 1 — the shared global environment. The same
    // holds for every safe-wrapper name (L5 fix-first: base::rm()
    // deletes shadows, base::get()/do.call() resolve denied names,
    // base::ls() enumerates): any namespace-qualified wrapper call is
    // unsafe, whatever its args — the unqualified form is the wrapper.
    pattern:
      /::+\s*(assign|get0?|mget|match\.fun|do\.call|rm|remove|delayedAssign|makeActiveBinding|as\.function|ls|objects)\s*\(/,
    message:
      "must not call a guarded function through a namespace (pkg::assign()/pkg::get()/pkg::rm()/...) — plugin code resolves through the plugin environment only",
  },
  {
    // `pos.to.env(1)` IS the shared global environment as a value.
    pattern: /\bpos\.to\.env\s*\(/,
    message: "must not reach an environment by search-path position (pos.to.env()) — plugin code runs in its own environment",
  },
  // L5: resolvers and rm() aimed at an explicit environment or search
  // position (`get("assign", envir=ge)`, `rm(..., envir=ge)`,
  // `do.call(..., envir=ge)`) reach straight past the plugin-env
  // shadows — the runtime counterparts are the safe wrappers in
  // webr.ts. One parenthesis level is tolerated inside the arguments
  // (`get(paste0("sys","tem"), envir=ge)`); deeper nesting is left to
  // the wrappers, which see the evaluated arguments. L5 fix-first
  // adds the unguarded siblings: remove() (rm's alias),
  // delayedAssign()/makeActiveBinding() (write a binding into an
  // explicit environment), as.function() (mints a function there),
  // and ls()/objects() (enumerates it).
  {
    pattern:
      /\b(get0?|mget|match\.fun|do\.call|rm|remove|ls|objects|as\.function|delayedAssign|makeActiveBinding)\s*\((?:[^()]|\([^()]*\))*?\b(envir|pos|eval\.env|assign\.env|env)\s*=/,
    message:
      "must not resolve, write, delete, or enumerate through an explicit environment or search-path position (get()/get0()/mget()/match.fun()/do.call()/rm()/remove()/ls()/objects()/as.function()/delayedAssign()/makeActiveBinding() with envir=/pos=/env=) — plugin code resolves through the plugin environment only",
  },
  {
    // rm/remove/assign with inherits=TRUE walk the parent chain into
    // the shared global environment (delete/modify first-party
    // state); the wrappers refuse the evaluated value, this flags
    // the literal spelling.
    pattern: /\b(rm|remove|assign)\s*\((?:[^()]|\([^()]*\))*?\binherits\s*=\s*(TRUE|T)\b/,
    message:
      "must not delete or assign through enclosing environments (rm()/remove()/assign() with inherits=TRUE) — plugin code works in its own environment",
  },
  {
    // Reparenting a function (`environment(f) <- globalenv()`) moves the
    // function's lookup chain out of the plugin environment, so every
    // shadow stops applying to its body. parent.env(e) <- ... is the
    // same move for an environment itself.
    pattern: /\b(environment|parent\.env)\s*(?:\([^()]*\))?\s*<-\s*/,
    message:
      "must not reassign a function's or environment's parent (environment(f) <- ... / parent.env(e) <- ...) — plugin functions stay in the plugin environment",
  },
  {
    // The webR JS bridge: `webr::eval_js("...")` runs arbitrary
    // JavaScript in the worker (fetch and WebSocket included) with no
    // manifest permission consulted — the exact path the capability
    // boundary exists to close.
    pattern: /\b(eval_js|ffi_eval_js)\s*\(/,
    message: "must not execute JavaScript through the webR bridge (eval_js()/ffi_eval_js()) — plugin R code reaches JavaScript only through declared titer.* commands",
  },
  {
    // Connection and filesystem primitives the base patterns missed:
    // `file.exists(` is not `file(`, and openConnection()/gzfile() open
    // the same files and sockets readLines()/url() would.
    pattern:
      /\b(openConnection|gzfile|bzfile|xzfile|fifo|file\.exists|file\.info|file\.access|dir\.exists|list\.dirs|Sys\.glob|getwd|setwd|sink|sys\.source)\s*\(/,
    message:
      "must not touch the filesystem or connections (openConnection()/gzfile()/file.exists()/Sys.glob()/getwd()/setwd()/sink()/sys.source()) — plugin code works on the groups it is handed",
  },
];

/** The full R denylist: the groundwork base plus the M3 extensions. */
export const R_DENYLIST: readonly RPattern[] = [...BASE_R_PATTERNS, ...EXTENDED_R_PATTERNS];

const lineOf = (code: string, index: number): number => code.slice(0, index).split("\n").length;

/** Strip R string literals and `#` comments from `code`, returning a
 *  string of the SAME length with newlines preserved — so every match
 *  index and reported line number is unchanged. A gate pattern can then
 *  never match inside a string or a comment (2.0.17 Issue 6
 *  follow-ups, L6): a plugin that merely MENTIONS a forbidden call in a
 *  message, a note, or a comment used to fail the gate.
 *
 *  This is an exact lexer for R's lexical structure, not a regex:
 *  `"..."` / `'...'` (with `\` escapes, multi-line), raw strings
 *  (`r"(...)"`, `r"[...]"`, `r"{...}"`, quote-delimited), backtick
 *  names (passed through as code — a `#` inside backticks is NOT a
 *  comment start), and `#` comments. Two kinds of string are NOT
 *  blanked, because their content IS code:
 *  - a call-head string (`"eval"(...)`, `'system'(...)`): in R a string
 *    in function position calls the function of that name, so the
 *    quotes are removed and the bare name is kept;
 *  - a string that is the first argument of a dynamic dispatcher
 *    (`do.call("eval", ...)`, `get("system")`, `match.fun("eval")`):
 *    the forbidden name IS the string argument, so it is preserved
 *    verbatim — the dispatcher patterns below need it.
 *  Everything else is replaced by spaces (never newlines). */
function stripRStringsAndComments(code: string): string {
  const chars = code.split("");
  const n = chars.length;
  const blank = (from: number, to: number): void => {
    for (let i = from; i < to; i++) if (chars[i] !== "\n") chars[i] = " ";
  };
  // Is the string starting at `start` the first argument of a dynamic
  // dispatcher — i.e. does the code before it end with `do.call(`,
  // `get(`/`get0(`, `mget(` or `match.fun(`?
  const isDispatcherFirstArg = (start: number): boolean =>
    /(?:^|[^A-Za-z0-9_.])(do\.call|get0?|mget|match\.fun)\s*\($/.test(code.slice(0, start).replace(/\s+$/, ""));
  const bareName = (s: string): boolean => /^[A-Za-z_.][A-Za-z0-9_.]*$/.test(s);
  // After a string ending at `end`, is the next non-whitespace character
  // `(` — i.e. is the string a call head?
  const followedByParen = (end: number): boolean => {
    let k = end;
    while (k < n && /\s/.test(code[k])) k++;
    return k < n && code[k] === "(";
  };

  let i = 0;
  while (i < n) {
    const c = code[i];
    if (c === "#") {
      const start = i;
      while (i < n && code[i] !== "\n") i++;
      blank(start, i);
      continue;
    }
    if (c === "`") {
      // Backtick-quoted name: code, not a string — copy through to the
      // closing backtick (a `#` or quote inside it is part of the name).
      i++;
      while (i < n && code[i] !== "`") i++;
      if (i < n) i++;
      continue;
    }
    if (c === '"' || c === "'") {
      const quote = c;
      const start = i;
      i++;
      let j = i;
      while (j < n) {
        if (code[j] === "\\") {
          j += 2;
          continue;
        }
        if (code[j] === quote) break;
        j++;
      }
      const terminated = j < n;
      const end = terminated ? j + 1 : n;
      const content = code.slice(start + 1, j);
      if (isDispatcherFirstArg(start)) {
        i = end;
        continue;
      }
      if (terminated && bareName(content) && followedByParen(end)) {
        // Call head: unwrap — blank the quotes, keep the name.
        chars[start] = " ";
        chars[j] = " ";
      } else {
        blank(start, end);
      }
      i = end;
      continue;
    }
    if (c === "r" && (code[i + 1] === '"' || code[i + 1] === "'") && (i === 0 || !/[A-Za-z0-9_.]/.test(code[i - 1]))) {
      // Raw string: `r"..."` — after the quote, an optional bracket
      // delimiter (`(`, `[`, `{`) whose matching closer ends the
      // literal; raw strings have no escapes. In valid R an identifier
      // directly followed by a string literal can only be a raw string,
      // so the token-boundary check above is enough.
      const quote = code[i + 1];
      let j = i + 2;
      let closer = quote;
      if (j < n && "([{".includes(code[j])) {
        closer = { "(": ")", "[": "]", "{": "}" }[code[j] as "(" | "[" | "{"] + quote;
        j++;
      }
      const contentStart = j;
      let found = -1;
      for (let k = j; k < n; k++) {
        if (code[k] === closer[0] && (closer.length === 1 || code[k + 1] === closer[1])) {
          found = k;
          break;
        }
      }
      const end = found >= 0 ? found + closer.length : n;
      const content = code.slice(contentStart, found >= 0 ? found : n);
      if (isDispatcherFirstArg(i)) {
        i = end;
        continue;
      }
      if (found >= 0 && bareName(content) && followedByParen(end)) {
        // Raw call head (`r"(eval)"(...)`): unwrap like a plain one.
        blank(i, contentStart);
        blank(found, end);
      } else {
        blank(i, end);
      }
      i = end;
      continue;
    }
    i++;
  }
  return chars.join("");
}

/** The normalized form every R scan runs on: strings and comments
 *  stripped (see above), then backtick-quoted and string-quoted call
 *  heads unwrapped. The stripper already unwraps call-head strings, so
 *  the quoted-head regex below is a backstop; the backtick regex still
 *  does real work (backtick names pass through the stripper untouched).
 *  Unwrapping only removes quote characters, never newlines, so reported
 *  line numbers are unaffected. */
function normalizeRCode(code: string): string {
  return stripRStringsAndComments(code)
    .replace(/`([A-Za-z_.][A-Za-z0-9_.]*)`/g, "$1")
    .replace(/["']([A-Za-z_.][A-Za-z0-9_.]*)["'](?=\s*\()/g, "$1");
}

/** The routes the plugin-environment shadows in `webr.ts` CANNOT cover
 *  (2.0.17 Issue 6 follow-ups, L6), so they are intercepted before eval
 *  instead — see `evalPluginNamedVector` in `src/stats/webr.ts`, which
 *  runs this on plugin code and throws on any finding:
 *  - superassignment (`<<-`/`->>`): `->>` cannot be intercepted by
 *    binding it in the environment (verified in webR — the evaluator
 *    special-cases it), so the gate alone was its control;
 *  - a denied name reached through `::`/`:::` (`base::eval(...)`,
 *    `f <- base::eval`): `::` resolves straight into the namespace,
 *    bypassing every shadow in the plugin environment.
 *  This is deliberately NARROW — it does not re-run the full denylist.
 *  A direct call (`eval(...)`, `assign(..., envir=.GlobalEnv)`) is
 *  already intercepted by the runtime shadows, and the existing webr
 *  pin proves that path by running such code through the engine.
 *  L5 adds the resolver/rm envir= spellings and function-environment
 *  reassignment (environment(f) <- ...), which likewise bypass the
 *  shadows; the safe wrappers in webr.ts are their backstop. L5
 *  fix-first extends both to the unguarded siblings (remove(),
 *  delayedAssign(), makeActiveBinding(), as.function(), ls()/
 *  objects(), parent.env<- , rm(inherits=TRUE)). */
export function scanPluginRCodeRuntime(code: string): GateFinding[] {
  const normalized = normalizeRCode(code);
  const findings: GateFinding[] = [];
  const superMatch = /<<-|->>/.exec(normalized);
  if (superMatch) {
    findings.push({
      severity: "error",
      line: lineOf(code, superMatch.index),
      pattern: "<<-|->>",
      message:
        "Plugin R code must not superassign (<<-/->>) — plugin code runs in its own environment and cannot write to the shared global environment.",
    });
  }
  const nsMatch = new RegExp(
    // (?![A-Za-z0-9_.]) instead of \b: environment<-/parent.env<-
    // end in `-`, where \b can never match before `(`/space.
    `:{2,3}\\s*(${dynamicNameAlt}|assign|detach|getExportedValue|get0?|mget|match\\.fun|do\\.call)(?![A-Za-z0-9_.])`,
  ).exec(normalized);
  if (nsMatch) {
    findings.push({
      severity: "error",
      line: lineOf(code, nsMatch.index),
      pattern: nsMatch[0],
      message: `Plugin R code must not reach ${nsMatch[1]} through a namespace (pkg::${nsMatch[1]}) — namespace-qualified access resolves straight into the namespace and bypasses the plugin environment.`,
    });
  }
  // L5: resolvers/rm() aimed at an explicit environment (`get("assign",
  // envir=ge)`) resolve straight past the plugin-env shadows, and
  // reparenting a function (`environment(f) <- ...`) moves its lookup
  // chain out of the plugin environment entirely. Same spellings as the
  // EXTENDED install patterns (L5 fix-first adds remove(),
  // delayedAssign(), makeActiveBinding(), as.function(), ls()/
  // objects(), parent.env<- , and rm/remove/assign inherits=TRUE);
  // the webr.ts wrappers are the backstop for nestings these regexes
  // cannot see.
  const resolverEnvMatch =
    /\b(get0?|mget|match\.fun|do\.call|rm|remove|ls|objects|as\.function|delayedAssign|makeActiveBinding)\s*\((?:[^()]|\([^()]*\))*?\b(envir|pos|eval\.env|assign\.env|env)\s*=/.exec(
      normalized,
    );
  if (resolverEnvMatch) {
    findings.push({
      severity: "error",
      line: lineOf(code, resolverEnvMatch.index),
      pattern: resolverEnvMatch[0],
      message:
        "Plugin R code must not resolve, write, delete, or enumerate through an explicit environment or search-path position (get()/get0()/mget()/match.fun()/do.call()/rm()/remove()/ls()/objects()/as.function()/delayedAssign()/makeActiveBinding() with envir=/pos=/env=) — plugin code resolves through the plugin environment only.",
    });
  }
  const inheritsMatch = /\b(rm|remove|assign)\s*\((?:[^()]|\([^()]*\))*?\binherits\s*=\s*(TRUE|T)\b/.exec(normalized);
  if (inheritsMatch) {
    findings.push({
      severity: "error",
      line: lineOf(code, inheritsMatch.index),
      pattern: inheritsMatch[0],
      message:
        "Plugin R code must not delete or assign through enclosing environments (rm()/remove()/assign() with inherits=TRUE) — plugin code works in its own environment.",
    });
  }
  const envAssignMatch = /\b(environment|parent\.env)\s*(?:\([^()]*\))?\s*<-\s*/.exec(normalized);
  if (envAssignMatch) {
    findings.push({
      severity: "error",
      line: lineOf(code, envAssignMatch.index),
      pattern: envAssignMatch[0],
      message:
        "Plugin R code must not reassign a function's or environment's parent (environment(f) <- ... / parent.env(e) <- ...) — plugin functions stay in the plugin environment.",
    });
  }
  return findings;
}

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
 *  untouched. */
export function scanPluginRCodeExtended(code: string, file?: string): GateFinding[] {
  const findings: GateFinding[] = [];
  const normalized = normalizeRCode(code);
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

/** Strip JS/TS string literals and comments from `code`, returning a
 *  string of the SAME length with newlines preserved — so every match
 *  index and reported line number is unchanged. A gate pattern can then
 *  never match inside a string or a comment: a plugin that merely
 *  MENTIONS a forbidden call in a message, a note, or a comment used to
 *  fail the gate (the same defect class the R scan fixed in the 2.0.17
 *  L6 follow-ups with `stripRStringsAndComments`).
 *
 *  This is an exact lexer for JS/TS lexical structure, not a regex:
 *  `'...'` / `"..."` (with `\` escapes), template literals (`` `...` ``
 *  — the literal text is blanked but `${...}` interpolations are lexed
 *  as code, since an interpolation CAN call a forbidden function), and
 *  `//` / `/* ... *\/` comments. One kind of string is NOT blanked,
 *  because its content IS the check: a module specifier — the argument
 *  of `require(...)` / `import(...)`, or after `from` — since the
 *  child_process / fs / http / @tauri-apps/api patterns match the
 *  specifier itself (mirroring how the R stripper preserves a dynamic
 *  dispatcher's first argument). Everything else is replaced by spaces
 *  (never newlines).
 *
 *  Regex literals are lexed, not stripped: a `/` that can open a regex
 *  — previous significant token an operator, an opener, a keyword such
 *  as `return`, or start of file (the standard division-vs-regex
 *  heuristic) — is scanned as a literal, with `\` escapes and `[...]`
 *  classes, so a quote or `//` inside it can no longer open a phantom
 *  string or comment that blanks a real call; the literal itself is
 *  left in place, so a regex that mentions a forbidden call still
 *  trips, exactly as before. A `/` after `}` follows the brace: an
 *  object literal (or destructuring pattern) makes it division, a
 *  block makes it a possible regex — the lexer tracks `{`-kinds on a
 *  stack, decided from the previous significant token — and a `/`
 *  after a number ending in `.` (`1. / 2`) is division. Known limit
 *  of the heuristic (it is not full parsing): a `/` after `)`, `]`,
 *  or an operand is read as division, so a regex statement starting
 *  there — `if (x) /re/.test(y)` — can still mislex, and the brace
 *  decision is approximate where `:` is concerned (a block after `:`,
 *  e.g. a switch `case 1: {}` or a label, is read as an object
 *  literal, so a regex directly after its `}` is read as division). */
function stripJsStringsAndComments(code: string): string {
  const chars = code.split("");
  const n = chars.length;
  const blank = (from: number, to: number): void => {
    for (let i = from; i < to; i++) if (chars[i] !== "\n") chars[i] = " ";
  };
  // Previous-significant-token state for telling a regex literal from
  // division (the standard heuristic): a `/` opens a regex when the
  // previous significant token is an operator, an opener, a keyword
  // after which an expression can start, or nothing at all — and is
  // division after an operand (identifier, number, string/template/
  // regex literal, `)`, `]`, or the `}` of an object literal). The
  // state is shared by the main loop and scanInterpolation, which lex
  // the same code; a `${...}` resets the previous-token state, since
  // it opens a fresh expression — but not the brace stack, whose
  // entries inside an interpolation are balanced (depth-counted) and
  // so push/pop on top of the outer entries.
  const REGEX_AFTER_KEYWORDS = new Set([
    "return", "typeof", "case", "delete", "void", "in", "of",
    "instanceof", "new", "throw", "else", "do", "yield", "await",
    "default",
  ]);
  let prevOperand = false;
  let prevWord = "";
  let curWord = "";
  let wordIsProperty = false;
  // Last significant punctuation character ("" when the last
  // significant token was a word, an operand, or nothing at all),
  // and a stack of `{`-kinds — true for an object literal (or a
  // destructuring pattern, which behaves like one for the `/` after
  // its `}`), false for a block / class body — for deciding whether
  // the `/` after a `}` is division or a regex. `exprStart` is true
  // only until the first significant token after a `${...}` reset:
  // there a `{` with no previous token is an object literal (a fresh
  // expression), while at the top level it is a block.
  let prevPunct = "";
  const braceStack: boolean[] = [];
  let exprStart = false;
  // Is the `{` at `pos` an object literal (or destructuring pattern)
  // rather than a block / class body? Decided from the previous
  // significant token: `word` is a word ending right at the `{`
  // ("" when none), `wordIsProperty` whether that word is a property
  // name after `.`. Expression positions (`= ( , : [` and operators,
  // `return` and the other expression keywords) take an object;
  // statement positions (`)` `;` `{` `}` start-of-file, `else`/`do`,
  // other identifiers and keywords) take a block. `=>` is the one
  // operator-looking case that takes a block (an arrow-function
  // body), told apart from a comparison by the `=` directly before
  // the `>`.
  const isObjectBrace = (word: string, wordIsProperty: boolean, pos: number, prevWordAtBrace: string, atExprStart: boolean): boolean => {
    const wordKind = (w: string): boolean | null => {
      if (REGEX_AFTER_KEYWORDS.has(w)) return w !== "else" && w !== "do";
      if (w === "let" || w === "const" || w === "var") return true;
      return null; // identifier or other keyword: a block, decided below
    };
    if (word) {
      if (wordIsProperty) return false;
      return wordKind(word) ?? false;
    }
    if (prevWordAtBrace) return wordKind(prevWordAtBrace) ?? false;
    if (prevPunct) {
      if (prevPunct === ">") {
        // Arrow body `() => {}` is a block; a comparison `a > {}`
        // is an object literal on the right-hand side.
        let k = pos - 1;
        while (k >= 0 && /\s/.test(code[k])) k--;
        if (code[k] === ">" && code[k - 1] === "=") return false;
        return true;
      }
      if (prevPunct === "=" || prevPunct === "(" || prevPunct === "," || prevPunct === ":" || prevPunct === "[") return true;
      if ("+-*/%!~&|^?<>".includes(prevPunct)) return true;
      return false;
    }
    if (prevOperand) return false;
    // No previous significant token: a block at the top level, but an
    // object literal inside a `${...}` (a fresh expression).
    return atExprStart;
  };
  // The last significant token was an operand (a string, template or
  // regex literal just ended): a `/` after it is division.
  const noteOperand = (): void => {
    prevOperand = true;
    prevWord = "";
    curWord = "";
    wordIsProperty = false;
    prevPunct = "";
    exprStart = false;
  };
  // Record one significant code character for the regex heuristic.
  // Whitespace only ends a pending word; it never changes the token.
  const noteCodeChar = (c: string, pos: number): void => {
    if (/[A-Za-z0-9_$]/.test(c)) {
      curWord += c;
      return;
    }
    // A `{` opens an object literal or a block, and the matching `}`
    // closes it: track the kind on a stack so the `/` after a `}` is
    // division after an object literal and a possible regex after a
    // block. The word ending at the brace (if any) is part of the
    // decision — `return{` is an object, `else{` a block.
    if (c === "{" || c === "}") {
      const word = curWord;
      const prop = wordIsProperty;
      // Capture the decision inputs BEFORE clearing them: a `{` at the
      // start of a `${...}` expression is an object literal, and
      // isObjectBrace reads prevWord/exprStart to decide that.
      const prev = prevWord;
      const atStart = exprStart;
      curWord = "";
      wordIsProperty = false;
      prevWord = "";
      exprStart = false;
      if (c === "{") {
        braceStack.push(isObjectBrace(word, prop, pos, prev, atStart));
        prevOperand = false;
        prevPunct = "{";
      } else {
        prevOperand = braceStack.pop() ?? false;
        prevPunct = "}";
      }
      return;
    }
    if (curWord) {
      // A word just ended: it is an operand — unless it is a keyword
      // the heuristic treats as an operator, or a property name after
      // `.` (which is never a keyword: `obj.return / 2` is division).
      const endedWord = curWord;
      prevWord = wordIsProperty ? "" : curWord;
      wordIsProperty = false;
      curWord = "";
      prevOperand = true;
      if (/\s/.test(c)) return;
      prevWord = "";
      prevOperand = c === ")" || c === "]";
      // The word ended at this punctuation: it is the previous
      // significant token now (a nested `{a:1, b:{c:2}}` needs the
      // `:` here, not the stale `{` from the outer literal).
      prevPunct = c;
      if (c === ".") {
        wordIsProperty = true;
        // A word of digits ending at `.` is a number literal with a
        // trailing dot (`1.`), so the `/` after it is division.
        if (/^\d+$/.test(endedWord)) prevOperand = true;
      }
      return;
    }
    if (/\s/.test(c)) return;
    // A `.` after a word of digits that ended at whitespace (`1 .`)
    // is the same trailing-dot number literal.
    const prev = prevWord;
    prevWord = "";
    // A `++` / `--` with no space between the signs is a postfix
    // operator, so a `/` after it is division, not a regex.
    if ((c === "+" || c === "-") && code[pos - 1] === c) {
      prevOperand = true;
      prevPunct = c;
      return;
    }
    prevOperand = c === ")" || c === "]";
    prevPunct = c;
    if (c === ".") {
      wordIsProperty = true;
      if (/^\d+$/.test(prev)) prevOperand = true;
    }
  };
  // Can a `/` here open a regex literal? Finalizes any pending word
  // first (a word may end right at the `/`: `return /re/`).
  const regexCanStart = (): boolean => {
    if (curWord) {
      prevWord = wordIsProperty ? "" : curWord;
      wordIsProperty = false;
      curWord = "";
      prevOperand = true;
    }
    return !prevOperand || REGEX_AFTER_KEYWORDS.has(prevWord);
  };
  // Is the string starting at `start` a module specifier — i.e. does the
  // code before it end with `require(`, `from`, or `import` / `import(`?
  const isModuleSpecifier = (start: number): boolean =>
    /(?:^|[^A-Za-z0-9_$])(?:require\s*\(|from|import(?:\s*\()?)$/.test(code.slice(0, start).replace(/\s+$/, ""));
  // A quoted string starting at `start`: blank it (unless it is a module
  // specifier) and return the index just past its closing quote.
  const scanString = (start: number): number => {
    const quote = code[start];
    let j = start + 1;
    while (j < n) {
      if (code[j] === "\\") {
        j += 2;
        continue;
      }
      if (code[j] === quote) break;
      j++;
    }
    const end = j < n ? j + 1 : n;
    if (!isModuleSpecifier(start)) blank(start, end);
    noteOperand();
    return end;
  };
  // A template literal starting just after its opening backtick: blank
  // the literal text, lex `${...}` interpolations as code, and return the
  // index just past the closing backtick (or n at EOF).
  const scanTemplate = (start: number): number => {
    let j = start;
    let litStart = start;
    while (j < n) {
      const c = code[j];
      if (c === "\\") {
        j += 2;
        continue;
      }
      if (c === "`") {
        blank(litStart, j);
        noteOperand();
        return j + 1;
      }
      if (c === "$" && code[j + 1] === "{") {
        blank(litStart, j);
        j = scanInterpolation(j + 2);
        litStart = j;
        continue;
      }
      j++;
    }
    blank(litStart, n);
    noteOperand();
    return n;
  };
  // A regex literal starting at `start`: scan it — `\` escapes and
  // `[...]` classes included, so a quote, `//` or `/` inside the
  // literal (or a class) can never open a phantom string or comment —
  // and leave it UNblanked, so a regex mentioning a forbidden call
  // still trips, exactly as before. Returns the index just past the
  // closing `/` and its flags (or the newline / EOF for an unterminated
  // literal, which real JS rejects outright — the scan just stops
  // there, blanking nothing).
  const scanRegex = (start: number): number => {
    let j = start + 1;
    let inClass = false;
    while (j < n) {
      const c = code[j];
      if (c === "\\") {
        j += 2;
        continue;
      }
      if (c === "\n") break;
      if (c === "[") inClass = true;
      else if (c === "]") inClass = false;
      else if (c === "/" && !inClass) {
        j++;
        while (j < n && /[A-Za-z]/.test(code[j])) j++;
        noteOperand();
        return j;
      }
      j++;
    }
    noteOperand();
    return j;
  };
  // Code inside a `${...}` interpolation starting at `start`: lex it the
  // same way as top-level code (strings, comments and nested templates
  // stripped) and return the index just past the matching `}`.
  const scanInterpolation = (start: number): number => {
    // A `${...}` opens a fresh expression: the previous significant
    // token is nothing at all, so a `/` here can open a regex — and a
    // `{` here is an object literal, not a block (see `exprStart`).
    // The brace stack is NOT reset: braces inside the interpolation
    // are balanced, so they push/pop on top of the outer entries.
    prevOperand = false;
    prevWord = "";
    curWord = "";
    wordIsProperty = false;
    prevPunct = "";
    exprStart = true;
    let j = start;
    let depth = 1;
    while (j < n) {
      const c = code[j];
      if (c === "{") {
        depth++;
        noteCodeChar(c, j);
        j++;
        continue;
      }
      if (c === "}") {
        depth--;
        if (depth === 0) {
          j++;
          return j;
        }
        noteCodeChar(c, j);
        j++;
        continue;
      }
      if (c === "/") {
        if (code[j + 1] === "/") {
          const s = j;
          while (j < n && code[j] !== "\n") j++;
          blank(s, j);
          continue;
        }
        if (code[j + 1] === "*") {
          const s = j;
          j += 2;
          while (j < n && !(code[j] === "*" && code[j + 1] === "/")) j++;
          if (j < n) j += 2;
          blank(s, j);
          continue;
        }
        if (regexCanStart()) {
          j = scanRegex(j);
          continue;
        }
        noteCodeChar(c, j);
        j++;
        continue;
      }
      if (c === '"' || c === "'") {
        j = scanString(j);
        continue;
      }
      if (c === "`") {
        j = scanTemplate(j + 1);
        continue;
      }
      if (!/\s/.test(c)) noteCodeChar(c, j);
      j++;
    }
    return n;
  };

  let i = 0;
  while (i < n) {
    const c = code[i];
    if (c === "/") {
      if (code[i + 1] === "/") {
        const start = i;
        while (i < n && code[i] !== "\n") i++;
        blank(start, i);
        continue;
      }
      if (code[i + 1] === "*") {
        const start = i;
        i += 2;
        while (i < n && !(code[i] === "*" && code[i + 1] === "/")) i++;
        if (i < n) i += 2;
        blank(start, i);
        continue;
      }
      if (regexCanStart()) {
        i = scanRegex(i);
        continue;
      }
      noteCodeChar(c, i);
      i++;
      continue;
    }
    if (c === '"' || c === "'") {
      i = scanString(i);
      continue;
    }
    if (c === "`") {
      i = scanTemplate(i + 1);
      continue;
    }
    if (!/\s/.test(c)) noteCodeChar(c, i);
    i++;
  }
  return chars.join("");
}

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
  // Strings and comments are stripped first (same length, newlines
  // preserved), so a plugin that merely mentions a forbidden call in a
  // message or a note no longer fails the gate — the R scan does the
  // same (stripRStringsAndComments).
  const stripped = stripJsStringsAndComments(code);
  for (const { pattern, name, message, network } of JS_PATTERNS) {
    const match = pattern.exec(stripped);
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
