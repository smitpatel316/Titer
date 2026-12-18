/// <reference types="node" />
// Plane 30 lane B (CodeRabbit burn-down 2, seq789-921 remainder): the
// still-valid-on-main findings from the landed coderabbitai reviews on
// PRs #380/#381/#393, fixed in this lane's own PR off origin/main.
//
//   node --import tsx tests/plane30/cr-burndown-2.ts
//
// Exits 1 on any failure. On the base commit (e2fc5b48) the NEW checks
// fail: checkOutcome accepts a kind-fieldless check silently, the
// pin-mutation audit treats `--only ""` as "audit everything", and the
// mac gate launches Vite without NO_COLOR. Presence pins at the end
// pass on both base and head and say so.
//
// Clean-room note: findings were verified against this repo's own code
// only; no upstream source, text or fixtures were read or copied.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { ok, strictEqual } from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkOutcome, type Outcome } from "../plane27/headless-harness";

const checks: [string, () => void | Promise<void>][] = [];
const check = (name: string, fn: () => void | Promise<void>) => checks.push([name, fn]);
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

// Fabricated outcome: comp A-vs-B diff 3 / p 0.01, group A mean 3 sd 1,
// stat t = 1.5, coefficient Intercept estimate 2.
const res = {
  comparisons: [{ group1: "A", group2: "B", diff: 3, p: 0.01 }],
  groups: [{ name: "A", mean: 3, sd: 1, n: 5 }],
  stats: [{ label: "t", value: 1.5 }],
  coefficients: [{ term: "Intercept", estimate: 2 }],
} as unknown as Outcome;

const throwsVacuous = (fn: () => void): Error => {
  try {
    fn();
  } catch (e) {
    return e instanceof Error ? e : new Error(String(e));
  }
  throw new Error("checkOutcome accepted a kind-fieldless check without throwing (vacuous pass)");
};

// --- CR #393 4975923075: validate expected fields for the selected kind
check("cr-burndown-2: a comp check carrying only `mean` is refused, not vacuously passed", () => {
  const e = throwsVacuous(() => checkOutcome(res, { kind: "comp", g1: "A", g2: "B", mean: 3 }));
  ok(/vacuous numeric check/.test(e.message) && /comp/.test(e.message), `unexpected refusal: ${e.message}`);
});

check("cr-burndown-2: a group check carrying only `diff` is refused", () => {
  const e = throwsVacuous(() => checkOutcome(res, { kind: "group", name: "A", diff: 1 }));
  ok(/vacuous numeric check/.test(e.message) && /group/.test(e.message), `unexpected refusal: ${e.message}`);
});

check("cr-burndown-2: a stat check carrying only `mean` is refused as vacuous (not as a value mismatch)", () => {
  const e = throwsVacuous(() => checkOutcome(res, { kind: "stat", label: "t", mean: 3 }));
  ok(/vacuous numeric check/.test(e.message), `unexpected refusal: ${e.message}`);
});

check("cr-burndown-2: a fitRange check with only `lo` is refused (the branch compares both ends)", () => {
  const e = throwsVacuous(() => checkOutcome(res, { kind: "fitRange", label: "Kd", lo: 1 }));
  ok(/vacuous numeric check/.test(e.message), `unexpected refusal: ${e.message}`);
});

check("cr-burndown-2: kind-correct checks still compare and pass (comp diff/p, group mean, stat value, coef estimate)", () => {
  checkOutcome(res, { kind: "comp", g1: "A", g2: "B", diff: 3, p: 0.01 });
  checkOutcome(res, { kind: "group", name: "A", mean: 3 });
  checkOutcome(res, { kind: "stat", label: "t", value: 1.5 });
  checkOutcome(res, { kind: "coef", term: "Intercept", estimate: 2 });
});

// --- CR #393 4975923057: pin-mutation audit rejects empty flag values
// Behavioral: run the real CLI. A correct refusal exits 1 at once with
// "needs a nonempty value" and never prints the audit-start line. The
// unfixed script proceeds into the full audit; kill it the moment the
// audit-start line appears so the pin stays bounded, and remove the
// mutation worktree it just created.
const runAuditReject = (argv: string[]): Promise<{ code: number | null; out: string }> =>
  new Promise((resolvePin, rejectPin) => {
    // Detached process group (CodeRabbit on #397): SIGKILL to the audit
    // parent alone can leave its git subprocess registering the mutation
    // worktree, and rmSync would leave that registration prunable in
    // `git worktree list`. Kill the whole group, await close, then remove
    // the worktree through Git.
    const child = spawn("node", [join(root, "scripts/pin-mutation-audit.mjs"), ...argv], {
      cwd: root,
      detached: true,
    });
    let out = "";
    let settled = false;
    const killTree = () => {
      try {
        if (child.pid) process.kill(-child.pid, "SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
    };
    const cleanupWorktree = () => {
      const m = out.match(/worktree (\S+)/);
      if (!m) return;
      const mutDir = m[1];
      // Only ever remove the audit's own named mutation worktree.
      if (!/titer-pin-mut-\d+$/.test(mutDir)) return;
      try {
        execFileSync("git", ["worktree", "remove", "--force", mutDir], { cwd: root, stdio: "ignore" });
      } catch {
        if (existsSync(mutDir)) rmSync(mutDir, { recursive: true, force: true });
        try {
          execFileSync("git", ["worktree", "prune"], { cwd: root, stdio: "ignore" });
        } catch {
          /* registration already gone */
        }
      }
    };
    const timer = setTimeout(() => {
      killTree();
      rejectPin(new Error(`pin-mutation audit did not refuse ${JSON.stringify(argv)} within 30s; output so far:\n${out}`));
    }, 30000);
    const onData = (d: Buffer) => {
      out += d.toString();
      if (!settled && out.includes("pin-mutation audit: base")) {
        settled = true;
        clearTimeout(timer);
        killTree();
        // Resolve from the close handler, after the tree is down and the
        // worktree registration is removed through Git.
        child.once("close", () => {
          cleanupWorktree();
          resolvePin({ code: 0, out });
        });
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.once("error", (e) => {
      clearTimeout(timer);
      rejectPin(e);
    });
    child.once("close", (code) => {
      if (settled) return;
      clearTimeout(timer);
      cleanupWorktree();
      resolvePin({ code, out });
    });
  });

check('cr-burndown-2: pin-mutation audit refuses --only "" instead of auditing the full sample', async () => {
  const r = await runAuditReject(["--only", ""]);
  ok(r.out.includes("--only needs a nonempty value"), `expected an empty-value refusal, got (exit ${r.code}):\n${r.out}`);
  ok(!r.out.includes("pin-mutation audit: base"), "the audit must refuse before starting any audit work");
});

check('cr-burndown-2: pin-mutation audit refuses --write-report "" instead of silently skipping the report', async () => {
  const r = await runAuditReject(["--write-report", ""]);
  ok(r.out.includes("--write-report needs a nonempty value"), `expected an empty-value refusal, got (exit ${r.code}):\n${r.out}`);
  ok(!r.out.includes("pin-mutation audit: base"), "the audit must refuse before starting any audit work");
});

check("cr-burndown-2: pin-mutation audit refuses a trailing --only with no value", async () => {
  const r = await runAuditReject(["--only"]);
  ok(r.out.includes("--only needs a nonempty value"), `expected a missing-value refusal, got (exit ${r.code}):\n${r.out}`);
});

// --- CR #393 4975923051: mac gate keeps Vite's log free of ANSI colour
// Wiring pin (the gate script itself is a native Mac leg, not run here):
// the Vite launch line must pin NO_COLOR so a localhost:1420 log match
// can never be split by a bold port.
check("cr-burndown-2: mac-gate launches Vite with NO_COLOR=1 so ANSI cannot split the URL log line", () => {
  const sh = readFileSync(join(root, "scripts/mac-gate.sh"), "utf8");
  ok(
    /NO_COLOR=1\s+"\$WT\/node_modules\/\.bin\/vite"/.test(sh),
    'mac-gate.sh must launch Vite as: NO_COLOR=1 "$WT/node_modules/.bin/vite"',
  );
});

// Presence pins (pass on base and head — counted, labelled):
check("cr-burndown-2 presence pin: pin-mutation audit still refuses an unknown --only id by name (pre-existing behaviour)", async () => {
  const r = await runAuditReject(["--only", "no-such-sample-id-zzz"]);
  // Sweep 138 (merged on main) strengthened this to name the unknown
  // id; either refusal shape proves the audit does not run.
  ok(
    r.out.includes("--only matched no sample ids") ||
      r.out.includes("--only names unknown sample ids: no-such-sample-id-zzz"),
    `expected an unknown-id refusal, got (exit ${r.code}):\n${r.out}`,
  );
});

check("cr-burndown-2 presence pin: mac-gate still verdicts Vite by curl 200 + live pid (pre-existing behaviour)", () => {
  const sh = readFileSync(join(root, "scripts/mac-gate.sh"), "utf8");
  ok(
    sh.includes('kill -0 "$VITE_PID"') && sh.includes("http://localhost:1420/"),
    "the curl-200 + pid-alive Vite verdict must remain",
  );
  strictEqual(typeof checkOutcome, "function");
});

let failed = 0;
for (const [name, fn] of checks) {
  try {
    await fn();
    console.log(`ok - ${name}`);
  } catch (e) {
    failed++;
    console.error(`FAIL - ${name}\n  ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
  }
}
console.log(`cr-burndown-2: ${checks.length - failed}/${checks.length} checks passed`);
process.exitCode = failed ? 1 : 0;
