/* global console, process */
// Pin-effectiveness (mutation) audit — seq 922 (Round 27 Lane D).
//
// A pin that passes on deliberately broken code is vacuous: it spends
// gate time without guarding anything. This harness samples pins across
// suites, applies one semantic mutant per pin to the code the pin
// guards in a detached worktree, and requires the pin to FAIL there
// (and pass unmutated). Escapes are classified:
//
//   killed              pin fails on the mutant — effective
//   escaped-behavioral  behavioral pin passes on the mutant — VACUOUS
//   escaped-source-only source-text pin passes on a behavioral mutant —
//                       expected for wiring pins, but counted: they are
//                       blind to behavior by construction
//   harness-error       timeout / mutant did not apply exactly once /
//                       control run failed (sample or setup is wrong)
//
// It also reports the source-only share of the sample against a cap
// (sample curation: at most one third of sampled pins may be
// source-only) and, informationally, the source-only share of the
// registered checks in tests/checks/*.ts by the same static rule
// (block reads source files and never imports the module it guards).
//
// Usage:
//   node scripts/pin-mutation-audit.mjs [--write-report <path>] [--only <ids csv>]
// The detached worktree is created under the OS temp dir, node_modules
// and webr-repo are symlinked read-only from this checkout, every
// mutant is restored with `git checkout` after its run, and the
// worktree is removed at the end. Exit 1 on any escaped-behavioral,
// sample-cap breach, or harness-error.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const node = process.execPath;
const SAMPLE_SOURCE_ONLY_CAP = 1 / 3;

const TSX = ["--import", "tsx"];
// Each entry: one pin (or, for whole-file suites, one pin whose mutant
// must turn the file red — attribution is file-level there and the
// report says so). `find` must occur exactly once in `file`.
const SAMPLE = [
  {
    id: "A1-priority-order",
    suite: "checks.ts (CHECK-filtered)",
    pin: "launch dialog queue (seq 693): priority order, one at a time",
    command: [...TSX, "tests/checks.ts"],
    env: { CHECK: "launch dialog queue (seq 693): priority order", TITER_ALLOW_CHECK_FILTER: "1" },
    kindPinFile: "tests/checks/launch-dialog.ts",
    mutant: {
      file: "src/lib/launch-dialog-queue.ts",
      find: '  "whats-new",\n  "update",\n];',
      replace: '  "update",\n  "whats-new",\n];',
      why: "update (last) presented first; priority literal and grant order both break",
    },
  },
  {
    id: "A2-pending-blocks",
    suite: "checks.ts (CHECK-filtered)",
    pin: "launch dialog queue (seq 693): pending higher priority blocks, withdraw unblocks, no preemption",
    command: [...TSX, "tests/checks.ts"],
    env: {
      CHECK: "launch dialog queue (seq 693): pending higher priority blocks",
      TITER_ALLOW_CHECK_FILTER: "1",
    },
    kindPinFile: "tests/checks/launch-dialog.ts",
    mutant: {
      file: "src/lib/launch-dialog-queue.ts",
      find: "if (now < expiresAt && (earliestExpiry === null || expiresAt < earliestExpiry)) {",
      replace: "if (now >= expiresAt && (earliestExpiry === null || expiresAt < earliestExpiry)) {",
      why: "a fresh pending declaration no longer blocks lower-priority ready dialogs",
    },
  },
  {
    id: "A3-wiring-surfaces",
    suite: "checks.ts (CHECK-filtered)",
    pin: "launch dialog queue (seq 693): every auto-show surface goes through the queue",
    command: [...TSX, "tests/checks.ts"],
    env: {
      CHECK: "launch dialog queue (seq 693): every auto-show surface goes through the queue",
      TITER_ALLOW_CHECK_FILTER: "1",
    },
    kindPinFile: "tests/checks/launch-dialog.ts",
    mutant: {
      file: "src/lib/launch-dialog-queue.ts",
      find: "if (now < expiresAt && (earliestExpiry === null || expiresAt < earliestExpiry)) {",
      replace: "if (now >= expiresAt && (earliestExpiry === null || expiresAt < earliestExpiry)) {",
      why: "same behavioral mutant as A2: this pin reads .tsx wiring text only, never the queue",
    },
  },
  {
    id: "A4-manual-opens",
    suite: "checks.ts (CHECK-filtered)",
    pin: "launch dialog queue (seq 693): manual Welcome/guide opens are not converted to queued auto-shows",
    command: [...TSX, "tests/checks.ts"],
    env: {
      CHECK: "launch dialog queue (seq 693): manual Welcome/guide opens are not converted",
      TITER_ALLOW_CHECK_FILTER: "1",
    },
    kindPinFile: "tests/checks/launch-dialog.ts",
    mutant: {
      file: "src/lib/launch-dialog-queue.ts",
      find: "if (now < expiresAt && (earliestExpiry === null || expiresAt < earliestExpiry)) {",
      replace: "if (now >= expiresAt && (earliestExpiry === null || expiresAt < earliestExpiry)) {",
      why: "same behavioral mutant as A2: this pin regexes use-document.ts text only",
    },
  },
  {
    id: "B1-is-label-variable",
    suite: "plane24/b.ts (whole file)",
    pin: "B6 isLabelVariable is true only for the label type",
    command: [...TSX, "tests/plane24/b.ts"],
    mutant: {
      file: "src/lib/dataset.ts",
      find: 'column.variableType === "label";',
      replace: 'column.variableType !== "label";',
      why: "inverted label test",
    },
  },
  {
    id: "B2-order-levels",
    suite: "plane24/b.ts (whole file)",
    pin: "B4 orderLevels ranks named levels first, unknowns after in discovery order",
    command: [...TSX, "tests/plane24/b.ts"],
    mutant: {
      file: "src/lib/dataset.ts",
      find: "    if (pa === undefined) return 1;",
      replace: "    if (pa === undefined) return -1;",
      why: "unknown levels sort before named ones",
    },
  },
  {
    id: "B3-prism-cap",
    suite: "plane24/b.ts (whole file)",
    pin: "A1 MAX_PRISM_ZIP_ENTRY_BYTES is the 256 MiB entry cap",
    command: [...TSX, "tests/plane24/b.ts"],
    mutant: {
      file: "src/lib/prism.ts",
      find: "export const MAX_PRISM_ZIP_ENTRY_BYTES = 256 * 1024 * 1024;",
      replace: "export const MAX_PRISM_ZIP_ENTRY_BYTES = 128 * 1024 * 1024;",
      why: "halved .prism zip entry cap",
    },
  },
  {
    id: "C1-consent-storage-sync",
    suite: "sweep131/ui-dialogs.ts (whole file)",
    pin: "4: storage event for a consent key re-dispatches consent-changed",
    command: [...TSX, "tests/sweep131/ui-dialogs.ts"],
    mutant: {
      file: "src/lib/telemetry-consent.ts",
      find: "key === null || key === TELEMETRY_USAGE_KEY ||",
      replace: 'key === null || key === "titer.telemetry-never" ||',
      why: "usage-key storage events no longer re-dispatch consent-changed (heard 3 of 4)",
    },
  },
  {
    id: "C2-xwindow-render-waits",
    suite: "sweep131/ui-dialogs.ts (whole file)",
    pin: "1: cross-window render waits for the other window's dialog",
    command: [...TSX, "tests/sweep131/ui-dialogs.ts"],
    mutant: {
      file: "src/lib/dialog-gate.ts",
      find: "    if (this.showing === null && this.queue.length === 0) {\n      this.countBusy(window, label, false);",
      replace: "    if (true) {\n      this.countBusy(window, label, false);",
      why: "SharedProcessGate grants render spans under a showing dialog (seq 750 overlap)",
    },
  },
  {
    id: "C3-backend-fail-closed",
    suite: "sweep131/ui-dialogs.ts (whole file)",
    pin: "8: backend begin failure fails closed — fn never runs",
    command: [...TSX, "tests/sweep131/ui-dialogs.ts"],
    mutant: {
      file: "src/lib/dialog-gate.ts",
      find: "for (let attempt = 0; attempt <= this.retryDelaysMs.length; attempt++) {",
      replace: "for (let attempt = 0; attempt < this.retryDelaysMs.length; attempt++) {",
      why: "one fewer backend begin retry (beginCalls 2 of 3)",
    },
  },
  {
    id: "D1-wsp-sample-name",
    suite: "plane25/b.ts (whole file)",
    pin: "D3 a sample with neither name nor path is named by position (Sample 1)",
    command: [...TSX, "tests/plane25/b.ts"],
    mutant: {
      file: "src/flow/wsp-reader.ts",
      find: "`Sample ${index + 1}`;",
      replace: "`Sample ${index}`;",
      why: "positional sample name off by one (Sample 0)",
    },
  },
  {
    // Companion to D2: the strengthened lane pin (plane27/d.ts E1/E2)
    // must kill the same mutant D2's pin escaped. An escaped-behavioral
    // entry is "addressed" when another sampled entry with the same
    // mutant (file + find) is killed.
    id: "E1-hex-ref-letters",
    suite: "plane27/d.ts (whole file)",
    pin: "E1 hex character references with a-f digits decode (upper and lower case)",
    command: [...TSX, "tests/plane27/d.ts"],
    mutant: {
      file: "src/flow/wsp-reader.ts",
      find: "s.replace(/&(#x[0-9a-fA-F]+|#\\d+|quot|apos|gt|lt|amp);/g,",
      replace: "s.replace(/&(#x[0-9]+|#\\d+|quot|apos|gt|lt|amp);/g,",
      why: "same mutant as D2: hex references with a-f digits no longer decode",
    },
  },
  {
    id: "D2-wsp-hex-ref",
    suite: "plane25/b.ts (whole file)",
    pin: "A3 hex character reference in an attribute decodes",
    command: [...TSX, "tests/plane25/b.ts"],
    mutant: {
      file: "src/flow/wsp-reader.ts",
      find: "s.replace(/&(#x[0-9a-fA-F]+|#\\d+|quot|apos|gt|lt|amp);/g,",
      replace: "s.replace(/&(#x[0-9]+|#\\d+|quot|apos|gt|lt|amp);/g,",
      why: "hex references with a-f digits no longer decode",
    },
  },
];

function sh(command, args, opts = {}) {
  const started = Date.now();
  const result = spawnSync(command, args, {
    cwd: opts.cwd ?? repoRoot,
    env: { ...process.env, ...(opts.env ?? {}) },
    encoding: "utf8",
    timeout: opts.timeoutMs ?? 180000,
    maxBuffer: 32 * 1024 * 1024,
  });
  const timedOut = result.error?.code === "ETIMEDOUT";
  return {
    exit: timedOut ? -1 : (result.status ?? -1),
    signal: result.signal ?? null,
    errorCode: result.error?.code ?? null,
    timedOut,
    ms: Date.now() - started,
    tail: ((result.stdout ?? "") + (result.stderr ?? "")).trim().split("\n").slice(-4).join("\n"),
  };
}

function git(args, cwd) {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${(r.stderr ?? "").trim()}`);
  return (r.stdout ?? "").trim();
}

/** Static kind for checks.ts-registered pins: source-only when the
 *  block only reads source text and never dynamically imports src. */
function classifyChecksPin(pinName, pinFileRel) {
  const src = readFileSync(join(repoRoot, pinFileRel), "utf8");
  const at = src.indexOf(`check("${pinName}"`);
  // Sweep 138: a pin the classifier cannot find is a sample error,
  // not silently "behavioral" (which would mislabel its escape).
  if (at < 0) throw new Error(`classifyChecksPin: pin not found in ${pinFileRel}: ${pinName}`);
  // Bound the block at the next registered check so a following
  // pin's imports/reads cannot reclassify this one.
  const next = src.indexOf('\n  check("', at + 1);
  const block = src.slice(at, next < 0 ? at + 4000 : Math.min(next, at + 4000));
  const readsSource = /readFileSync\(|readRust|readFormatSections|readMcpDispatch|readUseDocument/.test(block);
  const importsBehavior = /await import\(|from "\.\.\/\.\.\/src\//.test(block);
  return readsSource && !importsBehavior ? "source-only" : "behavioral";
}

function corpusSourceOnlyShare() {
  const dir = join(repoRoot, "tests/checks");
  const files = readdirSync(dir).filter((f) => f.endsWith(".ts")).sort();
  let total = 0;
  let sourceOnly = 0;
  const perFile = {};
  for (const f of files) {
    const src = readFileSync(join(dir, f), "utf8");
    const blocks = src.split(/\n {2}check\("/).slice(1);
    let t = 0;
    let s = 0;
    for (const block of blocks) {
      t++;
      const readsSource = /readFileSync\(|readRust|readFormatSections|readMcpDispatch|readUseDocument/.test(block);
      const importsBehavior = /await import\(|from "\.\.\/\.\.\/src\//.test(block);
      if (readsSource && !importsBehavior) s++;
    }
    perFile[f] = { total: t, sourceOnly: s };
    total += t;
    sourceOnly += s;
  }
  return { total, sourceOnly, share: total ? sourceOnly / total : 0, perFile };
}

function countOccurrences(haystack, needle) {
  return haystack.split(needle).length - 1;
}

function main() {
  const args = process.argv.slice(2);
  // CodeRabbit #393 (4975923057), still valid on main: a present flag
  // with an empty/missing value used to mean "no report" / "full
  // sample" instead of being refused. Reject both shapes (and a
  // following flag taken as the value) before any audit work starts.
  // Sweep 140: unknown/duplicated flags refuse too — a typo'd
  // --onyl or an unsupported --only=<ids> used to be ignored, so
  // the audit silently ran the full sample (or skipped the report).
  let writeAt = null;
  let onlyAt = null;
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (flag !== "--write-report" && flag !== "--only")
      throw new Error(`unknown argument: ${flag} (usage: [--write-report <path>] [--only <ids csv>])`);
    if ((flag === "--write-report" ? writeAt : onlyAt) !== null)
      throw new Error(`${flag} given more than once`);
    const value = args[++i];
    if (value === undefined || value.trim() === "" || value.startsWith("--"))
      throw new Error(`${flag} needs a nonempty value`);
    if (flag === "--write-report") writeAt = value;
    else onlyAt = value;
  }
  const onlyIds = onlyAt ? onlyAt.split(",").filter(Boolean) : null;
  if (onlyIds) {
    const unknown = onlyIds.filter((id) => !SAMPLE.some((e) => e.id === id));
    if (unknown.length) throw new Error(`--only names unknown sample ids: ${unknown.join(",")}`);
  }
  const sample = onlyIds ? SAMPLE.filter((e) => onlyIds.includes(e.id)) : SAMPLE;
  if (onlyAt && sample.length === 0) throw new Error(`--only matched no sample ids: ${onlyAt}`);

  const baseSha = git(["rev-parse", "HEAD"], repoRoot);
  const mutDir = join(tmpdir(), `titer-pin-mut-${process.pid}`);
  if (existsSync(mutDir)) throw new Error(`mutation worktree already exists: ${mutDir}`);
  console.log(`pin-mutation audit: base ${baseSha.slice(0, 12)}, ${sample.length} pins, worktree ${mutDir}`);
  mkdirSync(dirname(mutDir), { recursive: true });

  const results = [];
  try {
    git(["worktree", "add", "--detach", mutDir, "HEAD"], repoRoot);
    for (const name of ["node_modules", "webr-repo"]) {
      const link = join(mutDir, name);
      const target = join(repoRoot, name);
      if (existsSync(target)) symlinkSync(target, link, "dir");
    }

    for (const entry of sample) {
      const kind = entry.kindPinFile ? classifyChecksPin(entry.pin, entry.kindPinFile) : "behavioral";
      const record = {
        id: entry.id,
        suite: entry.suite,
        pin: entry.pin,
        kind,
        mutant: { file: entry.mutant.file, find: entry.mutant.find, replace: entry.mutant.replace, why: entry.mutant.why },
        attribution: entry.suite.includes("whole file") ? "file-level (whole suite file must go red)" : "pin-level (CHECK filter)",
      };
      // Control: the pin must pass on unmutated code.
      const control = sh(node, [entry.command[0], entry.command[1], entry.command[2]], {
        cwd: mutDir,
        env: entry.env,
      });
      record.control = { exit: control.exit, signal: control.signal, errorCode: control.errorCode, ms: control.ms };
      if (control.exit !== 0) {
        record.outcome = "harness-error";
        record.escapeClass = "control-failed";
        record.detail = control.tail;
        results.push(record);
        console.log(`ERR  ${entry.id} control run failed (exit ${control.exit}) — sample/setup wrong`);
        continue;
      }
      // Apply the mutant: exactly one occurrence, or the sample is wrong.
      const targetPath = join(mutDir, entry.mutant.file);
      const original = readFileSync(targetPath, "utf8");
      const occurrences = countOccurrences(original, entry.mutant.find);
      if (occurrences !== 1) {
        record.outcome = "harness-error";
        record.escapeClass = "mutant-not-unique";
        record.detail = `${entry.mutant.file}: find occurs ${occurrences}x (need exactly 1)`;
        results.push(record);
        console.log(`ERR  ${entry.id} mutant find occurs ${occurrences}x in ${entry.mutant.file}`);
        continue;
      }
      writeFileSync(targetPath, original.replace(entry.mutant.find, entry.mutant.replace));
      let mutantRun;
      try {
        mutantRun = sh(node, [entry.command[0], entry.command[1], entry.command[2]], {
          cwd: mutDir,
          env: entry.env,
        });
      } finally {
        git(["checkout", "HEAD", "--", entry.mutant.file], mutDir);
      }
      record.mutantRun = { exit: mutantRun.exit, signal: mutantRun.signal, errorCode: mutantRun.errorCode, timedOut: mutantRun.timedOut, ms: mutantRun.ms };
      if (mutantRun.timedOut) {
        record.outcome = "harness-error";
        record.escapeClass = "mutant-timeout";
        record.detail = mutantRun.tail;
      } else if (mutantRun.signal || mutantRun.errorCode) {
        record.outcome = "harness-error";
        record.escapeClass = "mutant-abnormal-exit";
        record.detail = `signal=${mutantRun.signal ?? "none"} error=${mutantRun.errorCode ?? "none"}; ${mutantRun.tail}`;
      } else if (mutantRun.exit !== 0) {
        record.outcome = "killed";
        record.escapeClass = "none";
      } else if (kind === "source-only") {
        record.outcome = "escaped-source-only";
        record.escapeClass = "source-only (behavior-blind wiring pin)";
        record.detail = mutantRun.tail;
      } else {
        record.outcome = "escaped-behavioral";
        record.escapeClass = "VACUOUS (behavioral pin passed on broken code)";
        record.detail = mutantRun.tail;
      }
      results.push(record);
      console.log(
        `${record.outcome === "killed" ? "KILL" : record.outcome === "escaped-source-only" ? "ESC " : record.outcome === "escaped-behavioral" ? "VAC " : "ERR "} ${entry.id} (${kind}) control ${control.ms}ms, mutant exit ${mutantRun.exit} ${mutantRun.ms}ms`,
      );
    }
  } finally {
    // Remove symlinks first so worktree removal can never follow them
    // into this checkout's node_modules / webr-repo.
    for (const name of ["node_modules", "webr-repo"]) rmSync(join(mutDir, name), { force: true });
    spawnSync("git", ["worktree", "remove", "--force", mutDir], { cwd: repoRoot, encoding: "utf8" });
    rmSync(mutDir, { recursive: true, force: true });
  }

  const killed = results.filter((r) => r.outcome === "killed").length;
  const escapedBehavioral = results.filter((r) => r.outcome === "escaped-behavioral");
  // Sweep 138: "addressed" requires the SAME mutant (file + find +
  // replace) killed elsewhere — same find with a different replace
  // is a different break and proves nothing about this escape.
  const mutantKey = (r) => `${r.mutant.file}\n${r.mutant.find}\n${r.mutant.replace}`;
  const killedMutants = new Set(results.filter((r) => r.outcome === "killed").map(mutantKey));
  const addressed = escapedBehavioral.filter((r) => killedMutants.has(mutantKey(r)));
  const unaddressed = escapedBehavioral.filter((r) => !killedMutants.has(mutantKey(r)));
  const escapedSourceOnly = results.filter((r) => r.outcome === "escaped-source-only").length;
  const errors = results.filter((r) => r.outcome === "harness-error");
  const sourceOnlyCount = results.filter((r) => r.kind === "source-only").length;
  const sourceOnlyShare = results.length ? sourceOnlyCount / results.length : 0;
  const capPass = sourceOnlyShare <= SAMPLE_SOURCE_ONLY_CAP;
  const corpus = corpusSourceOnlyShare();

  const report = {
    tool: "scripts/pin-mutation-audit.mjs",
    seq: 922,
    generatedAt: new Date().toISOString(),
    baseSha,
    sampleSize: results.length,
    suites: [...new Set(results.map((r) => r.suite))],
    results,
    summary: {
      killed,
      escapedBehavioral: escapedBehavioral.map((r) => r.id),
      escapedBehavioralAddressed: addressed.map((r) => r.id),
      escapedBehavioralUnaddressed: unaddressed.map((r) => r.id),
      escapedSourceOnly,
      harnessErrors: errors.map((r) => r.id),
      sourceOnlyInSample: sourceOnlyCount,
      sourceOnlyShare: Number(sourceOnlyShare.toFixed(4)),
      sampleCap: { limit: SAMPLE_SOURCE_ONLY_CAP, pass: capPass },
      corpusRegisteredChecks: corpus,
    },
    verdict:
      unaddressed.length || errors.length || !capPass
        ? "FAIL (see escapedBehavioralUnaddressed / harness-error / sample cap)"
        : "PASS (every behavioral escape is addressed by a sampled lane pin killing the same mutant; source-only escapes are wiring pins, counted above)",
  };

  console.log("\nsummary:");
  console.log(`  killed:              ${killed}/${results.length}`);
  console.log(`  escaped-behavioral:  ${escapedBehavioral.map((r) => r.id).join(", ") || "none"}`);
  console.log(`    addressed by lane pin killing same mutant: ${addressed.map((r) => r.id).join(", ") || "none"}`);
  console.log(`    UNADDRESSED: ${unaddressed.map((r) => r.id).join(", ") || "none"}`);
  console.log(`  escaped-source-only: ${escapedSourceOnly} (counted, expected for wiring pins)`);
  console.log(`  harness-errors:      ${errors.map((r) => r.id).join(", ") || "none"}`);
  console.log(
    `  source-only share:   ${sourceOnlyCount}/${results.length} = ${sourceOnlyShare.toFixed(3)} (cap ${SAMPLE_SOURCE_ONLY_CAP.toFixed(3)}: ${capPass ? "pass" : "BREACH"})`,
  );
  console.log(
    `  corpus (tests/checks/*.ts, informational): ${corpus.sourceOnly}/${corpus.total} source-only = ${corpus.share.toFixed(3)}`,
  );

  if (writeAt) {
    const out = resolve(repoRoot, writeAt);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
    console.log(`report written: ${writeAt}`);
  }
  if (unaddressed.length || errors.length || !capPass) process.exitCode = 1;
}

try {
  main();
} catch (error) {
  console.error(`pin-mutation audit failed: ${error.message}`);
  process.exitCode = 1;
}
